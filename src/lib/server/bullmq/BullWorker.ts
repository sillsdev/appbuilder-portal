import { type Span, SpanStatusCode, trace } from '@opentelemetry/api';
import type { Exception, Job } from 'bullmq';
import { Worker } from 'bullmq';
import * as Executor from '../job-executors';
import type { MigrationStep } from '../job-executors/system/migrate';
import { getQueues, getWorkerConfig } from './queues';
import * as BullMQ from './types';
import { building } from '$app/environment';
import { SSEPageUpdates } from '$lib/projects/listener';

const tracer = trace.getTracer('BullWorker');

/**
 * runs some code wrapped in OTEL exception logging. Optionally rethrows encountered error.
 */
function withExceptionLog<T>(
  spanName: string,
  rethrowError: true,
  exec: (span: Span) => Promise<T>
): Promise<T | never>;
function withExceptionLog<T>(
  spanName: string,
  rethrowError: false,
  exec: (span: Span) => Promise<T>
): Promise<T | undefined>;
function withExceptionLog<T>(
  spanName: string,
  rethrowError: boolean,
  exec: (span: Span) => Promise<T>
) {
  return tracer.startActiveSpan(spanName, async (span) => {
    try {
      return await exec(span);
    } catch (error) {
      span.recordException(error as Exception);
      span.setStatus({
        code: SpanStatusCode.ERROR, // Error
        message: (error as Error).message
      });
      console.error(spanName, error);
      if (rethrowError) {
        throw error;
      }
    } finally {
      span.end();
    }
  });
}

export abstract class BullWorker<T extends BullMQ.Job> {
  public worker?: Worker;
  constructor(public queue: BullMQ.QueueName) {
    if (!building)
      // Leaving out the bind here is the type of issue that TS unfortunately cannot catch
      this.worker = new Worker<T>(queue, this.runInternal.bind(this), getWorkerConfig());
  }
  private async runInternal(job: Job<T>, token?: string, signal?: AbortSignal) {
    return withExceptionLog(`${job.queueName} - ${job.data.type}`, true, async (span) => {
      span.setAttributes({
        'job.id': job.id,
        'job.name': job.name,
        'job.queueName': job.queueName,
        'job.type': job.data.type,
        'job.opts': JSON.stringify(job.opts),
        'job.data': JSON.stringify(job.data)
      });

      job.updateProgress(0);
      if (job.id && job.data.transition) {
        span.setAttribute(
          'job.record',
          `${encodeURIComponent(job.queueName)}/${encodeURIComponent(job.id)}`
        );
      }
      return await this.run(job, signal);
    });
  }
  abstract run(job: Job<T>, signal?: AbortSignal): Promise<unknown>;
}

export class Builds<J extends BullMQ.BuildJob> extends BullWorker<J> {
  constructor() {
    super(BullMQ.QueueName.Builds);
  }
  async run(job: Job<J>) {
    switch (job.data.type) {
      case BullMQ.JobType.Build_Product:
        return Executor.Build.product(job as Job<BullMQ.Build.Product>);
      case BullMQ.JobType.Build_PostProcess:
        return Executor.Build.postProcess(job as Job<BullMQ.Build.PostProcess>);
      case BullMQ.JobType.Build_Delete:
        return Executor.Build.deleteBuild(job as Job<BullMQ.Build.Delete>);
    }
  }
}

export class SystemRecurring<J extends BullMQ.RecurringJob> extends BullWorker<J> {
  constructor() {
    super(BullMQ.QueueName.System_Recurring);
    withExceptionLog('SystemRecurring - Enqueue: Check System Statuses', false, () =>
      getQueues().SystemRecurring.upsertJobScheduler(
        BullMQ.JobSchedulerId.CheckSystemStatuses,
        {
          pattern: '*/5 * * * *', // every 5 minutes
          immediately: false
        },
        {
          name: 'Check System Statuses',
          data: {
            type: BullMQ.JobType.System_CheckEngineStatuses
          }
        }
      )
    );
    withExceptionLog('SystemRecurring - Enqueue: Refresh LangTags', false, () =>
      getQueues().SystemRecurring.upsertJobScheduler(
        BullMQ.JobSchedulerId.RefreshLangTags,
        {
          pattern: '@weekly', // every Sunday at midnight
          immediately: false
        },
        {
          name: 'Refresh LangTags',
          data: {
            type: BullMQ.JobType.System_RefreshLangTags
          }
        }
      )
    );
    const steps = [] satisfies MigrationStep[];
    if (steps.length) {
      withExceptionLog('SystemRecurring - Enqueue: Migrate Features', false, () =>
        getQueues().SystemRecurring.upsertJobScheduler(
          BullMQ.JobSchedulerId.MigrateChunks,
          {
            pattern: '*/15 * * * *', // every 15 minutes
            immediately: false
          },
          {
            name: 'Migrate Features (chunked)',
            data: {
              type: BullMQ.JobType.System_Migrate,
              steps
            }
          }
        )
      );
    }
    withExceptionLog('SystemRecurring - Enqueue: Rate-limit Pending Software Updates', false, () =>
      getQueues().SystemRecurring.upsertJobScheduler(
        BullMQ.JobSchedulerId.CheckPendingUpdates,
        {
          pattern: '*/5 * * * *', // every 5 minutes
          immediately: false
        },
        {
          name: 'Rate-limit Pending Software Updates',
          data: {
            type: BullMQ.JobType.System_CheckPendingUpdates
          }
        }
      )
    );
    withExceptionLog('SystemRecurring - Enqueue: Cleanup Old/Expired Data', false, () =>
      getQueues().SystemRecurring.upsertJobScheduler(
        BullMQ.JobSchedulerId.CleanupExpiredData,
        {
          pattern: '@daily',
          immediately: false
        },
        {
          name: 'Cleanup Old/Expired Data',
          data: {
            type: BullMQ.JobType.System_Cleanup
          }
        }
      )
    );
  }
  async run(job: Job<J>, signal?: AbortSignal) {
    switch (job.data.type) {
      case BullMQ.JobType.System_CheckEngineStatuses:
        return Executor.System.checkSystemStatuses(job as Job<BullMQ.System.CheckEngineStatuses>);
      case BullMQ.JobType.System_RefreshLangTags:
        return Executor.System.refreshLangTags(job as Job<BullMQ.System.RefreshLangTags>, signal);
      case BullMQ.JobType.System_Migrate:
        return Executor.System.lazyMigrate(job as Job<BullMQ.System.Migrate>);
      case BullMQ.JobType.System_CheckPendingUpdates:
        return Executor.System.checkPendingUpdates(job as Job<BullMQ.System.CheckPendingUpdates>);
      case BullMQ.JobType.System_Cleanup:
        return Executor.System.cleanup(job as Job<BullMQ.System.CleanupExpiredData>);
    }
  }
}

export class SystemStartup<J extends BullMQ.StartupJob> extends BullWorker<J> {
  private jobsLeft = 0;
  constructor() {
    super(BullMQ.QueueName.System_Startup);
    const startupJobs = [
      [
        'Migrate Features (Startup)',
        {
          type: BullMQ.JobType.System_Migrate
        }
      ],
      [
        'Check System Statuses (Startup)',
        {
          type: BullMQ.JobType.System_CheckEngineStatuses
        }
      ],
      [
        'Refresh LangTags (Startup)',
        {
          type: BullMQ.JobType.System_RefreshLangTags
        }
      ]
    ] as const;
    if (!building) {
      const queue = getQueues().SystemStartup;
      const worker = this.worker;
      const ts = new Date().toISOString();
      queue
        .drain(true)
        .then(() => queue.getActive())
        .then((active) =>
          Promise.allSettled(
            active
              .filter((j) => j.data['type'] === BullMQ.JobType.System_RefreshLangTags && j.id)
              .map((j) => worker?.cancelJob(j.id!, `New Startup Initiated ${ts}`))
          )
        )
        .then(() => {
          this.jobsLeft = startupJobs.length;
          startupJobs.forEach(([name, data]) => {
            getQueues().SystemStartup.add(name, data);
          });
        });
    }
  }
  async run(job: Job<J>, signal?: AbortSignal) {
    // Close the worker after running the startup jobs
    // This prevents this worker from taking startup jobs when a new instance is started
    // The worker will not actually be closed until all processing jobs are complete
    if (--this.jobsLeft === 0) this.worker?.close();
    switch (job.data.type) {
      case BullMQ.JobType.System_CheckEngineStatuses:
        return Executor.System.checkSystemStatuses(job as Job<BullMQ.System.CheckEngineStatuses>);
      case BullMQ.JobType.System_RefreshLangTags:
        return Executor.System.refreshLangTags(job as Job<BullMQ.System.RefreshLangTags>, signal);
      case BullMQ.JobType.System_Migrate:
        return Executor.System.migrate(job as Job<BullMQ.System.Migrate>);
    }
  }
}

export class Products<J extends BullMQ.ProductJob> extends BullWorker<J> {
  constructor() {
    super(BullMQ.QueueName.Products);
  }
  async run(job: Job<J>) {
    switch (job.data.type) {
      case BullMQ.JobType.Product_Create:
        return Executor.Product.create(job as Job<BullMQ.Product.Create>);
      case BullMQ.JobType.Product_Delete:
        return Executor.Product.deleteProduct(job as Job<BullMQ.Product.Delete>);
      case BullMQ.JobType.Product_GetVersionCode:
        return Executor.Product.getVersionCode(job as Job<BullMQ.Product.GetVersionCode>);
      case BullMQ.JobType.Product_CreateLocal:
        return Executor.Product.createLocal(job as Job<BullMQ.Product.CreateLocal>);
      case BullMQ.JobType.Product_UpdateStore:
        return Executor.Product.updateStore(job as Job<BullMQ.Product.UpdateStore>);
    }
  }
}

export class Projects<J extends BullMQ.ProjectJob> extends BullWorker<J> {
  constructor() {
    super(BullMQ.QueueName.Projects);
  }
  async run(job: Job<J>) {
    switch (job.data.type) {
      case BullMQ.JobType.Project_Create:
        return Executor.Project.create(job as Job<BullMQ.Project.Create>);
      case BullMQ.JobType.Project_ImportProducts:
        return Executor.Project.importProducts(job as Job<BullMQ.Project.ImportProducts>);
    }
  }
}

export class Publishing<J extends BullMQ.PublishJob> extends BullWorker<J> {
  constructor() {
    super(BullMQ.QueueName.Publishing);
  }
  async run(job: Job<J>) {
    switch (job.data.type) {
      case BullMQ.JobType.Publish_Product:
        return Executor.Publish.product(job as Job<BullMQ.Publish.Product>);
      case BullMQ.JobType.Publish_PostProcess:
        return Executor.Publish.postProcess(job as Job<BullMQ.Publish.PostProcess>);
      case BullMQ.JobType.Publish_Delete:
        return Executor.Publish.deleteRelease(job as Job<BullMQ.Publish.Delete>);
    }
  }
}

export class Polling<J extends BullMQ.PollJob> extends BullWorker<J> {
  constructor() {
    super(BullMQ.QueueName.Polling);
  }
  async run(job: Job<J>) {
    switch (job.data.type) {
      case BullMQ.JobType.Poll_Build:
        return Executor.Polling.build(job as Job<BullMQ.Polling.Build>);
      case BullMQ.JobType.Poll_Publish:
        return Executor.Polling.publish(job as Job<BullMQ.Polling.Publish>);
      case BullMQ.JobType.Poll_Project:
        return Executor.Polling.project(job as Job<BullMQ.Polling.Project>);
    }
  }
}

export class UserTasks<J extends BullMQ.UserTasksJob> extends BullWorker<J> {
  constructor() {
    super(BullMQ.QueueName.UserTasks);
  }
  async run(job: Job<J>) {
    switch (job.data.type) {
      case BullMQ.JobType.UserTasks_Workflow:
        return Executor.UserTasks.workflow(job as Job<BullMQ.UserTasks.Workflow>);
      case BullMQ.JobType.UserTasks_DeleteRequest:
        return Executor.UserTasks.deleteRequest(job as Job<BullMQ.UserTasks.DeleteRequest>);
    }
  }
}

export class Emails<J extends BullMQ.EmailJob> extends BullWorker<J> {
  constructor() {
    super(BullMQ.QueueName.Emails);
  }
  async run(job: Job<J>) {
    switch (job.data.type) {
      case BullMQ.JobType.Email_InviteUser:
        return Executor.Email.inviteUser(job as Job<BullMQ.Email.InviteUser>);
      case BullMQ.JobType.Email_SendNotificationToUser:
        return Executor.Email.sendNotificationToUser(
          job as Job<BullMQ.Email.SendNotificationToUser>
        );
      case BullMQ.JobType.Email_SendNotificationToReviewers:
        return Executor.Email.sendNotificationToReviewers(
          job as Job<BullMQ.Email.SendNotificationToReviewers>
        );
      case BullMQ.JobType.Email_SendNotificationToOrgAdminsAndOwner:
        return Executor.Email.sendNotificationToOrgAdminsAndOwner(
          job as Job<BullMQ.Email.SendNotificationToOrgAdminsAndOwner>
        );
      case BullMQ.JobType.Email_SendBatchUserTaskNotifications:
        return Executor.Email.sendBatchUserTaskNotifications(
          job as Job<BullMQ.Email.SendBatchUserTaskNotifications>
        );
      case BullMQ.JobType.Email_NotifySuperAdminsOfNewOrganizationRequest:
        return Executor.Email.notifySuperAdminsOfNewOrganizationRequest(
          job as Job<BullMQ.Email.NotifySuperAdminsOfNewOrganizationRequest>
        );
      case BullMQ.JobType.Email_NotifySuperAdminsOfOfflineSystems:
        return Executor.Email.notifySuperAdminsOfOfflineSystems(
          job as Job<BullMQ.Email.NotifySuperAdminsOfOfflineSystems>
        );
      case BullMQ.JobType.Email_NotifySuperAdminsLowPriority:
        return Executor.Email.notifySuperAdminsLowPriority(
          job as Job<BullMQ.Email.NotifySuperAdminsLowPriority>
        );
      case BullMQ.JobType.Email_ProjectImportReport:
        return Executor.Email.reportProjectImport(job as Job<BullMQ.Email.ProjectImportReport>);
    }
  }
}

export class SvelteSSE<J extends BullMQ.SvelteSSEJob> extends BullWorker<J> {
  constructor() {
    super(BullMQ.QueueName.SvelteSSE);
  }
  async run(job: Job<J>) {
    switch (job.data.type) {
      case BullMQ.JobType.SvelteSSE_UpdateProject:
        SSEPageUpdates.emit('projectPage', job.data.projectIds);
        break;
      case BullMQ.JobType.SvelteSSE_UpdateUserTasks:
        SSEPageUpdates.emit('userTasksPage', job.data.userIds);
        break;
      case BullMQ.JobType.SvelteSSE_UpdateSoftwareUpdates:
        SSEPageUpdates.emit('softwareUpdates', job.data.orgIds);
        break;
      case BullMQ.JobType.SvelteSSE_UpdateUpdatableProducts:
        SSEPageUpdates.emit('updatableProducts', job.data.orgIds);
        break;
    }
  }
}
