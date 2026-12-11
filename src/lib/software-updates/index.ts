import type { Prisma } from '@prisma/client';
import * as v from 'valibot';
import { compareVersions } from '$lib/projects/sort';
import { UUIDSchema } from '$lib/valibot';

export interface RebuildItem {
  Id: number;
  InitiatedBy: string | null;
  Comment: string;
  DateCreated: Date | null;
  DateCompleted: Date | null;
  Organizations: string[];
  OrganizationIds: number[];
  Projects: {
    Id: number;
    Name: string;
    TypeId: number;
  }[];
  _count: {
    Products: number;
    Projects: number;
  };
}
export type RebuildsTable = {
  complete: RebuildItem[];
  incomplete: RebuildItem[];
};

export type UpdateSummaryData = Prisma.SoftwareUpdatesGetPayload<{
  select: {
    Id: true;
    DateCompleted: true;
    InitiatedBy: { select: { Name: true } };
    Comment: true;
    _count: { select: { UpdatedProducts: true } };
  };
}> &
  (
    | Prisma.SoftwareUpdatesGetPayload<{
        select: {
          DateCreated: true;
        };
      }>
    | { DateCreated: null }
  ) & {
    _count: {
      Completed?: number;
      Failed?: number;
    };
  } & {
    Organizations: (Prisma.OrganizationsGetPayload<{
      select: {
        Id: true;
        Name: true;
      };
    }> & {
      Projects: (Prisma.ProjectsGetPayload<{
        select: {
          Id: true;
          Name: true;
          TypeId: true;
        };
      }> & {
        Products: (Prisma.ProductsGetPayload<{
          select: { Id: true; ProductDefinitionId: true };
        }> &
          Partial<
            Prisma.SoftwareUpdatesOnProductsGetPayload<{
              select: { PreviousVersion: true; Version: true; DateCompleted: true; Status: true };
            }>
          >)[];
      })[];
    } & {
      Versions: {
        ApplicationTypeId: number;
        Versions: string[];
      }[];
    })[];
  };

export type RebuildableProductsData = {
  organizations: (Prisma.OrganizationsGetPayload<{
    select: {
      Id: true;
      Name: true;
    };
  }> & {
    Versions?: Prisma.SystemVersionsGetPayload<{
      select: {
        ApplicationTypeId: true;
        Version: true;
      };
    }>[];
    Projects: (Prisma.ProjectsGetPayload<{
      select: {
        Id: true;
        Name: true;
        TypeId: true;
        Group: { select: { Id: true; Name: true } };
      };
    }> & {
      Products: (Prisma.ProductsGetPayload<{
        select: {
          Id: true;
          ProductDefinitionId: true;
        };
      }> & {
        PreviousVersion: string | null;
        Version: string;
      })[];
    })[];
  })[];
  presentAppTypes: Set<number>;
};

type FilterableOrg = {
  Projects: {
    TypeId: number;
    Group: { Id: number };
    Products: { ProductDefinitionId: number; PreviousVersion: string | null; Version: string }[];
  }[];
};

export interface UpdatableProductsFilter {
  /** Application types to include */
  applicationTypeIds: number[];
  /** Project groups to leave out */
  excludedGroupIds: Set<number>;
  /** Product definitions to leave out */
  excludedProductDefinitionIds: Set<number>;
  /**
   * Per application type: only include products whose current version is below this one.
   * No entry means no version limit for that application type.
   */
  belowVersion: Map<number, string>;
}

/**
 * Narrow the updatable products down to those matching the filters.
 * Projects left with no products, and organizations left with no projects, are dropped.
 */
export function filterUpdatableOrgs<O extends FilterableOrg>(
  organizations: O[],
  filter: UpdatableProductsFilter
): O[] {
  return organizations
    .map((o) => ({
      ...o,
      Projects: o.Projects.filter(
        (pj) =>
          filter.applicationTypeIds.includes(pj.TypeId) && !filter.excludedGroupIds.has(pj.Group.Id)
      )
        .map((pj) => {
          const below = filter.belowVersion.get(pj.TypeId);
          return {
            ...pj,
            Products: pj.Products.filter(
              (p) =>
                !filter.excludedProductDefinitionIds.has(p.ProductDefinitionId) &&
                (below === undefined ||
                  (!!p.PreviousVersion && compareVersions(p.PreviousVersion, below) < 0))
            )
          };
        })
        .filter((pj) => pj.Products.length)
    }))
    .filter((o) => o.Projects.length) as O[];
}

/**
 * The versions to offer in the version filter for one application type:
 * the current (target) version first, then the older versions present, newest first,
 * leaving out the oldest one.
 * When organizations target different versions, the newest target counts as current.
 *
 * `chosen` is the version the user has picked, if any. It is always kept in the list,
 * even when no product is on that version any more (e.g. after an SSE update), so the
 * user's limit stays visible and in force instead of silently turning off.
 */
export function versionOptions(
  organizations: FilterableOrg[],
  applicationTypeId: number,
  chosen?: string
): { current: string | undefined; options: string[] } {
  const products = organizations
    .flatMap((o) => o.Projects)
    .filter((pj) => pj.TypeId === applicationTypeId)
    .flatMap((pj) => pj.Products);
  const current = products
    .map((p) => p.Version)
    .sort((a, b) => compareVersions(b, a))
    .at(0);
  const previous = new Set(
    products
      .map((p) => p.PreviousVersion)
      .filter((v): v is string => !!v && (!current || compareVersions(v, current) < 0))
  );
  // The filter keeps only products strictly *below* the chosen version, so choosing the
  // oldest version present would always match nothing. Leave it out of the list.
  const older = Array.from(previous)
    .sort((a, b) => compareVersions(b, a))
    .slice(0, -1);
  if (chosen && chosen !== current && !older.includes(chosen)) {
    older.push(chosen);
    older.sort((a, b) => compareVersions(b, a));
  }
  return {
    current,
    options: [...(current ? [current] : []), ...older]
  };
}

export const startFormSchema = v.object({
  comment: v.pipe(v.string(), v.minLength(1)),
  products: v.pipe(v.array(UUIDSchema))
});
