import * as v from 'valibot';

export const projectSortFields = [
  'name',
  'language',
  'owner',
  'group',
  'dateActive',
  'dateUpdated',
  'dateBuilt',
  'appBuilderVersion'
] as const;

export type ProjectSortField = (typeof projectSortFields)[number];
export type SortDirection = 'asc' | 'desc';

export const projectSortFieldSchema = v.picklist(projectSortFields);
export const sortDirectionSchema = v.picklist(['asc', 'desc']);

export const defaultProjectSort = { sort: 'name', sortDir: 'asc' } as const satisfies {
  sort: ProjectSortField;
  sortDir: SortDirection;
};

/** Fields that live on Products rather than Projects and can't be sorted by the database query */
export function isProductSortField(field: ProjectSortField) {
  return field === 'dateBuilt' || field === 'appBuilderVersion';
}

/** Name of the cookie that remembers the user's chosen sort on the project dashboard */
export const projectSortCookie = 'projectSort';

export function serializeProjectSort(sort: ProjectSortField, sortDir: SortDirection) {
  return `${sort}:${sortDir}`;
}

/** Parse the sort cookie, falling back to the default for missing or invalid values */
export function parseProjectSort(cookie: string | undefined): {
  sort: ProjectSortField;
  sortDir: SortDirection;
} {
  const [sort, sortDir] = (cookie ?? '').split(':');
  const parsedSort = v.safeParse(projectSortFieldSchema, sort);
  const parsedDir = v.safeParse(sortDirectionSchema, sortDir);
  return parsedSort.success && parsedDir.success
    ? { sort: parsedSort.output, sortDir: parsedDir.output }
    : { ...defaultProjectSort };
}

/**
 * Compare version strings by their numeric parts, so that 12.10 sorts after 12.9.
 * Non-numeric text is ignored except as a final tie-breaker.
 */
export function compareVersions(a: string, b: string): number {
  const pa = a.match(/\d+/g)?.map(Number) ?? [];
  const pb = b.match(/\d+/g)?.map(Number) ?? [];
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

export interface ProductSortRow {
  Id: number;
  Name: string;
  Products: { DateBuilt: Date | null; AppBuilderVersion: string | null }[];
}

/**
 * Sort projects by a value derived from their products.
 * - dateBuilt: the most recent build of any product
 * - appBuilderVersion: the highest version when descending, the lowest when ascending
 *
 * Projects without a value always go last. Ties are broken by Name, then Id.
 * Returns the project Ids in sorted order.
 */
export function sortProjectsByProducts(
  rows: ProductSortRow[],
  field: 'dateBuilt' | 'appBuilderVersion',
  dir: SortDirection
): number[] {
  const sign = dir === 'asc' ? 1 : -1;

  if (field === 'dateBuilt') {
    const keyed = rows.map((r) => {
      const times = r.Products.flatMap((p) => (p.DateBuilt ? [p.DateBuilt.getTime()] : []));
      return { row: r, key: times.length ? Math.max(...times) : null };
    });
    return keyed
      .sort((a, b) => nullsLast(a.key, b.key, (x, y) => sign * (x - y)) || tieBreak(a.row, b.row))
      .map((k) => k.row.Id);
  }

  const keyed = rows.map((r) => {
    const versions = r.Products.flatMap((p) => (p.AppBuilderVersion ? [p.AppBuilderVersion] : []));
    // pick the version that should represent this project in the chosen direction
    const key = versions.length
      ? versions.reduce((best, cur) => (sign * compareVersions(cur, best) < 0 ? cur : best))
      : null;
    return { row: r, key };
  });
  return keyed
    .sort(
      (a, b) =>
        nullsLast(a.key, b.key, (x, y) => sign * compareVersions(x, y)) || tieBreak(a.row, b.row)
    )
    .map((k) => k.row.Id);
}

function nullsLast<T>(a: T | null, b: T | null, cmp: (a: T, b: T) => number) {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return cmp(a, b);
}

function tieBreak(a: ProductSortRow, b: ProductSortRow) {
  return a.Name.localeCompare(b.Name) || a.Id - b.Id;
}

interface DisplayProject {
  Id: number;
  Name: string;
  Language: string;
  OwnerName: string | null;
  GroupName: string;
}

const textSortKeys: Partial<Record<ProjectSortField, (p: DisplayProject) => string | null>> = {
  name: (p) => p.Name,
  language: (p) => p.Language,
  owner: (p) => p.OwnerName,
  group: (p) => p.GroupName
};

/**
 * Re-sort one page of projects for display when sorted by a text field.
 *
 * The server pages using the database's collation, which may be byte order (case-sensitive,
 * accents out of place). Within the page, order text the way the user's locale expects.
 * Other fields are returned in server order unchanged.
 */
export function sortPageForDisplay<T extends DisplayProject>(
  projects: T[],
  field: ProjectSortField,
  dir: SortDirection,
  locale: string
): T[] {
  const key = textSortKeys[field];
  if (!key) return projects;
  const sign = dir === 'asc' ? 1 : -1;
  const byText = (a: string, b: string) => a.localeCompare(b, locale);
  return projects.toSorted((a, b) => {
    if (field === 'name') return sign * (byText(a.Name, b.Name) || a.Id - b.Id);
    return (
      nullsLast(key(a), key(b), (x, y) => sign * byText(x, y)) ||
      byText(a.Name, b.Name) ||
      a.Id - b.Id
    );
  });
}
