import { describe, expect, it } from 'vitest';
import { filterUpdatableOrgs, versionOptions } from './index';

const SAB = 1;
const RAB = 2;

function product(Id: string, ProductDefinitionId: number, PreviousVersion: string | null) {
  return { Id, ProductDefinitionId, PreviousVersion, Version: TARGET[ProductDefinitionId] };
}
// Target version per product definition, for brevity: defs 1-2 are SAB, 3 is RAB
const TARGET: Record<number, string> = { 1: '12.5', 2: '12.5', 3: '11.0' };

const orgs = [
  {
    Id: 1,
    Projects: [
      {
        Id: 10,
        TypeId: SAB,
        Group: { Id: 100 },
        Products: [product('a', 1, '12.4'), product('b', 2, '12.10')]
      },
      { Id: 11, TypeId: RAB, Group: { Id: 101 }, Products: [product('c', 3, '10.2')] }
    ]
  },
  {
    Id: 2,
    Projects: [
      {
        Id: 20,
        TypeId: SAB,
        Group: { Id: 200 },
        Products: [product('d', 1, '12.9'), product('e', 1, null)]
      }
    ]
  }
];

const noFilter = {
  applicationTypeIds: [SAB, RAB],
  excludedGroupIds: new Set<number>(),
  excludedProductDefinitionIds: new Set<number>(),
  belowVersion: new Map<number, string>()
};

const ids = (result: typeof orgs) =>
  result.flatMap((o) => o.Projects.flatMap((pj) => pj.Products.map((p) => p.Id)));

describe('filterUpdatableOrgs', () => {
  it('keeps everything with no filters', () => {
    expect(ids(filterUpdatableOrgs(orgs, noFilter))).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('filters by application type and drops empty orgs', () => {
    const result = filterUpdatableOrgs(orgs, { ...noFilter, applicationTypeIds: [RAB] });
    expect(ids(result)).toEqual(['c']);
    expect(result.map((o) => o.Id)).toEqual([1]);
  });

  it('excludes project groups', () => {
    const result = filterUpdatableOrgs(orgs, { ...noFilter, excludedGroupIds: new Set([100]) });
    expect(ids(result)).toEqual(['c', 'd', 'e']);
  });

  it('excludes product types and drops empty projects', () => {
    const result = filterUpdatableOrgs(orgs, {
      ...noFilter,
      excludedProductDefinitionIds: new Set([1, 3])
    });
    expect(ids(result)).toEqual(['b']);
    expect(result.flatMap((o) => o.Projects.map((pj) => pj.Id))).toEqual([10]);
  });

  it('keeps only versions below the limit, per application type', () => {
    const result = filterUpdatableOrgs(orgs, {
      ...noFilter,
      belowVersion: new Map([[SAB, '12.9']])
    });
    // b (12.10) and d (12.9) are not below 12.9; e has no version; RAB is not limited
    expect(ids(result)).toEqual(['a', 'c']);
  });
});

describe('versionOptions', () => {
  const withVersions = (versions: (string | null)[]) => [
    {
      Projects: [
        {
          TypeId: SAB,
          Group: { Id: 1 },
          Products: versions.map((v) => ({
            ProductDefinitionId: 1,
            PreviousVersion: v,
            Version: '14.8'
          }))
        }
      ]
    }
  ];

  it('lists the current version first, then older versions newest first, without the oldest', () => {
    expect(versionOptions(withVersions(['13.3', '14.5', '12.9', '14.5', null]), SAB)).toEqual({
      current: '14.8',
      options: ['14.8', '14.5', '13.3']
    });
  });

  it('leaves out the oldest version, since nothing can be below it', () => {
    const options = versionOptions(withVersions(['13.3', '14.5']), SAB).options;
    expect(options).toEqual(['14.8', '14.5']);
    // every offered limit keeps at least one product
    for (const below of options) {
      expect(
        filterUpdatableOrgs(withVersions(['13.3', '14.5']), {
          applicationTypeIds: [SAB],
          excludedGroupIds: new Set(),
          excludedProductDefinitionIds: new Set(),
          belowVersion: new Map([[SAB, below]])
        }).length
      ).toBe(1);
    }
  });

  it('only offers the current version when all products are on one version', () => {
    expect(versionOptions(withVersions(['14.5', '14.5']), SAB).options).toEqual(['14.8']);
  });

  it('keeps a chosen version that no product is on any more', () => {
    // e.g. the last product on 14.5 went away via SSE
    expect(versionOptions(withVersions(['13.3', '14.0']), SAB, '14.5').options).toEqual([
      '14.8',
      '14.5',
      '14.0'
    ]);
  });

  it('does not repeat a chosen version that is already listed', () => {
    expect(versionOptions(withVersions(['13.3', '14.5']), SAB, '14.5').options).toEqual([
      '14.8',
      '14.5'
    ]);
  });

  it('only includes versions for the given application type', () => {
    expect(versionOptions(orgs, RAB)).toEqual({ current: '11.0', options: ['11.0'] });
  });

  it('is empty when the application type has no products', () => {
    expect(versionOptions(orgs, 99)).toEqual({ current: undefined, options: [] });
  });
});
