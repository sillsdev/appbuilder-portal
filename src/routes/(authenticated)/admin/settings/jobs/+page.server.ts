import { fail } from '@sveltejs/kit';
import { superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters';
import * as v from 'valibot';
import type { Actions, PageServerLoad } from './$types';
import { JobType, QueueName } from '$lib/bullmq';
import { getQueues } from '$lib/server/bullmq';
import { allWorkers } from '$lib/server/bullmq/BullMQ';
import { requiredString } from '$lib/valibot';

const schema = v.object({
  queue: v.enum(QueueName),
  jobId: requiredString
});

export const load = (async ({ depends, locals }) => {
  locals.security.requireSuperAdmin();

  const form = await superValidate(valibot(schema));

  return { form, queues: Object.keys(getQueues()) };
}) satisfies PageServerLoad;

export const actions = {
  async find({ request, locals }) {
    locals.security.requireSuperAdmin();
    const form = await superValidate(request, valibot(schema));
    if (!form.valid) {
      return fail(400, { form, ok: false });
    }

    const queue = Object.values(getQueues()).find((q) => q.name === form.data.queue);
    const job = await queue?.getJob(form.data.jobId);

    if (!job) {
      return fail(404, { form, ok: false });
    }

    return {
      ok: true,
      form,
      query: {
        data: job.data as Record<string, unknown>,
        status: await job.getState(),
        name: job.name,
        progress: job.progress,
        created: job.timestamp,
        started: job.processedOn
      }
    };
  },
  async cancel({ request, locals }) {
    locals.security.requireSuperAdmin();
    const form = await superValidate(request, valibot(schema));
    if (!form.valid) {
      return fail(400, { form, ok: false });
    }

    const queue = Object.values(getQueues()).find((q) => q.name === form.data.queue);
    const job = await queue?.getJob(form.data.jobId);

    const worker = allWorkers.find((w) => w.queue === queue?.name);

    if (!(queue && job && worker?.worker)) {
      return fail(404, { form, ok: false });
    }

    if (job.data['type'] !== JobType.System_RefreshLangTags) {
      return fail(400, { form, ok: false });
    }

    const cancelled = worker.worker.cancelJob(
      form.data.jobId,
      `Canceled in UI by User #${locals.security.userId}`
    );

    return {
      ok: true,
      form,
      query: {
        cancelled
      }
    };
  }
} satisfies Actions;
