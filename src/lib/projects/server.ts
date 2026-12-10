import type { Prisma } from '@prisma/client';
import { ProjectActionString, ProjectActionType, RoleId } from '$lib/prisma';
import {
  type ProjectForAction,
  type ProjectSearch,
  canClaimProject,
  projectSelect
} from '$lib/projects';
import {
  type ProjectSortField,
  type SortDirection,
  isProductSortField,
  sortProjectsByProducts
} from '$lib/projects/sort';
import { BullMQ, getQueues } from '$lib/server/bullmq';
import { DatabaseReads, DatabaseWrites } from '$lib/server/database';
import { isAdminForOrg } from '$lib/utils/roles';

export function projectFilter(args: ProjectSearch) {
  return {
    OrganizationId: args.organizationId !== null ? args.organizationId : undefined,
    Language: args.langCode ? args.langCode : undefined,
    Products:
      args.productDefinitionId !== null
        ? {
            some: {
              ProductDefinitionId: args.productDefinitionId
            }
          }
        : undefined,
    TypeId: args.appType ? args.appType : undefined,
    AND: [
      {
        OR:
          args.dateUpdatedRange && args.dateUpdatedRange[1]
            ? [
                { DateUpdated: null },
                {
                  DateUpdated: {
                    gt: args.dateUpdatedRange[0],
                    lt: args.dateUpdatedRange[1]
                  }
                }
              ]
            : undefined
      },
      {
        OR: args.search
          ? [
              {
                Name: {
                  contains: args.search,
                  mode: 'insensitive'
                }
              },
              {
                Language: {
                  contains: args.search,
                  mode: 'insensitive'
                }
              },
              {
                Owner: {
                  Name: {
                    contains: args.search,
                    mode: 'insensitive'
                  }
                }
              },
              {
                Organization: {
                  Name: {
                    contains: args.search,
                    mode: 'insensitive'
                  }
                }
              },
              {
                Group: {
                  Name: {
                    contains: args.search,
                    mode: 'insensitive'
                  }
                }
              },
              {
                Products: {
                  some: {
                    PackageName: {
                      contains: args.search,
                      mode: 'insensitive'
                    }
                  }
                }
              }
            ]
          : undefined
      }
    ]
  } satisfies Prisma.ProjectsWhereInput;
}

function projectOrderBy(
  sort: ProjectSortField,
  dir: SortDirection
): Prisma.ProjectsOrderByWithRelationInput[] {
  const tieBreak: Prisma.ProjectsOrderByWithRelationInput[] = [{ Name: 'asc' }, { Id: 'asc' }];
  switch (sort) {
    case 'language':
      return [{ Language: dir }, ...tieBreak];
    case 'owner':
      // Users.Name is nullable; Postgres puts NULLs first when descending
      return [{ Owner: { Name: { sort: dir, nulls: 'last' } } }, ...tieBreak];
    case 'group':
      return [{ Group: { Name: dir } }, ...tieBreak];
    case 'dateActive':
      return [{ DateActive: { sort: dir, nulls: 'last' } }, ...tieBreak];
    case 'dateUpdated':
      return [{ DateUpdated: { sort: dir, nulls: 'last' } }, ...tieBreak];
    default:
      return [{ Name: dir }, { Id: dir }];
  }
}

/**
 * Fetch one page of projects matching `where`, in the requested order.
 *
 * Build date and AppBuilder version belong to products, so the database can't order projects
 * by them. For those, fetch a light row for every matching project, sort in code, then fetch
 * full details for only the requested page.
 */
export async function findProjectsPage(
  where: Prisma.ProjectsWhereInput,
  {
    sort,
    sortDir,
    page
  }: { sort: ProjectSortField; sortDir: SortDirection; page: { page: number; size: number } }
) {
  const skip = page.size * page.page;
  const count = await DatabaseReads.projects.count({ where });

  if (!isProductSortField(sort)) {
    const projects = await DatabaseReads.projects.findMany({
      where,
      select: projectSelect,
      skip,
      take: page.size,
      orderBy: projectOrderBy(sort, sortDir)
    });
    return { projects, count };
  }

  const rows = await DatabaseReads.projects.findMany({
    where,
    select: {
      Id: true,
      Name: true,
      Products: {
        select: {
          DateBuilt: true,
          ProductBuilds: {
            select: { AppBuilderVersion: true },
            // skip builds still running or failed before a version was recorded
            where: { AppBuilderVersion: { not: null } },
            orderBy: { DateCreated: 'desc' },
            take: 1
          }
        }
      }
    }
  });
  const ids = sortProjectsByProducts(
    rows.map((r) => ({
      Id: r.Id,
      Name: r.Name,
      Products: r.Products.map((p) => ({
        DateBuilt: p.DateBuilt,
        AppBuilderVersion: p.ProductBuilds.at(0)?.AppBuilderVersion ?? null
      }))
    })),
    sort as 'dateBuilt' | 'appBuilderVersion',
    sortDir
  ).slice(skip, skip + page.size);

  // re-apply the access/filter predicate: a project may have changed since the rows were read
  const found = await DatabaseReads.projects.findMany({
    where: { AND: [where, { Id: { in: ids } }] },
    select: projectSelect
  });
  const byId = new Map(found.map((p) => [p.Id, p]));
  const projects = ids.flatMap((id) => byId.get(id) ?? []);
  return { projects, count };
}

export function verifyCanCreateProject(user: Security, orgId: number): boolean {
  // Creating a project is allowed if the user is an OrgAdmin or AppBuilder for the organization or a SuperAdmin
  return (
    isAdminForOrg(orgId, user.sessionForm.roles) ||
    !!user.roles.get(orgId)?.includes(RoleId.AppBuilder)
  );
}

export async function userGroupsForOrg(userId: number, orgId: number) {
  return await DatabaseReads.groups.findMany({
    where: {
      Users: { some: { Id: userId } },
      OwnerId: orgId
    },
    select: {
      Id: true
    }
  });
}

export async function doProjectAction(
  operation: string | null,
  project: Omit<ProjectForAction, 'Name'>,
  security: Security,
  groups: number[]
) {
  if (operation === 'archive' && !project?.DateArchived) {
    const timestamp = new Date();
    await DatabaseWrites.projects.update(project.Id, {
      DateArchived: timestamp
    });
    await DatabaseWrites.projectActions.create({
      ProjectId: project.Id,
      UserId: security.userId,
      DateAction: timestamp,
      ActionType: ProjectActionType.Archival,
      Action: ProjectActionString.Archive
    });
    await getQueues().UserTasks.add(`Delete UserTasks for Archived Project #${project.Id}`, {
      type: BullMQ.JobType.UserTasks_Workflow,
      scope: 'Project',
      projectId: project.Id,
      operation: {
        type: BullMQ.UserTasks.OpType.Delete
      }
    });
  } else if (operation === 'reactivate' && !!project?.DateArchived) {
    const timestamp = new Date();
    await DatabaseWrites.projects.update(project.Id, {
      DateArchived: null
    });
    await DatabaseWrites.projectActions.create({
      ProjectId: project.Id,
      UserId: security.userId,
      DateAction: timestamp,
      ActionType: ProjectActionType.Archival,
      Action: ProjectActionString.Reactivate
    });
    await getQueues().UserTasks.add(`Create UserTasks for Reactivated Project #${project.Id}`, {
      type: BullMQ.JobType.UserTasks_Workflow,
      scope: 'Project',
      projectId: project.Id,
      operation: {
        type: BullMQ.UserTasks.OpType.Create
      }
    });
  } else if (
    operation === 'claim' &&
    canClaimProject(
      security.sessionForm,
      project?.OwnerId,
      project.OrganizationId,
      project?.GroupId,
      groups
    )
  ) {
    const success = await DatabaseWrites.projects.update(project.Id, {
      OwnerId: security.userId
    });
    if (success) {
      await DatabaseWrites.projectActions.create({
        ProjectId: project.Id,
        UserId: security.userId,
        ActionType: ProjectActionType.OwnerGroup,
        Action: ProjectActionString.Claim,
        ExternalId: security.userId
      });
    }
  }
}

export function projectUrl(id: number) {
  const originUrl = process.env.ORIGIN || 'http://localhost:6173';
  return originUrl + '/projects/' + id;
}
