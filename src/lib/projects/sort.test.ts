import { describe, expect, it } from 'vitest';
import {
  type ProductSortRow,
  compareVersions,
  parseProjectSort,
  serializeProjectSort,
  sortPageForDisplay,
  sortProjectsByProducts
} from './sort';

describe('compareVersions', () => {
  it('compares numeric parts numerically', () => {
    expect(compareVersions('12.10', '12.9')).toBeGreaterThan(0);
    expect(compareVersions('9.0', '12.0')).toBeLessThan(0);
    expect(compareVersions('12.3.1', '12.3')).toBeGreaterThan(0);
    expect(compareVersions('12.3', '12.3')).toBe(0);
  });

  it('ignores prefixes like v', () => {
    expect(compareVersions('v12.10', '12.9')).toBeGreaterThan(0);
  });
});

describe('parseProjectSort', () => {
  it('round-trips a valid value', () => {
    expect(parseProjectSort(serializeProjectSort('dateBuilt', 'desc'))).toEqual({
      sort: 'dateBuilt',
      sortDir: 'desc'
    });
  });

  it('falls back to name ascending for missing or invalid values', () => {
    const fallback = { sort: 'name', sortDir: 'asc' };
    expect(parseProjectSort(undefined)).toEqual(fallback);
    expect(parseProjectSort('bogus:desc')).toEqual(fallback);
    expect(parseProjectSort('owner:sideways')).toEqual(fallback);
  });
});

function row(
  Id: number,
  Name: string,
  products: [string | null, string | null][] = []
): ProductSortRow {
  return {
    Id,
    Name,
    Products: products.map(([date, version]) => ({
      DateBuilt: date ? new Date(date) : null,
      AppBuilderVersion: version
    }))
  };
}

describe('sortProjectsByProducts', () => {
  const rows = [
    row(1, 'Alpha', [
      ['2026-01-01', '12.9'],
      ['2026-06-01', '13.0']
    ]),
    row(2, 'Bravo', [['2026-03-01', '12.10']]),
    row(3, 'Charlie'), // no products
    row(4, 'Delta', [[null, null]]) // never built
  ];

  it('sorts by latest build date', () => {
    expect(sortProjectsByProducts(rows, 'dateBuilt', 'desc')).toEqual([1, 2, 3, 4]);
    expect(sortProjectsByProducts(rows, 'dateBuilt', 'asc')).toEqual([2, 1, 3, 4]);
  });

  it('sorts by highest version descending and lowest version ascending', () => {
    // Alpha's highest is 13.0, Bravo's is 12.10
    expect(sortProjectsByProducts(rows, 'appBuilderVersion', 'desc')).toEqual([1, 2, 3, 4]);
    // Alpha's lowest is 12.9, which is below Bravo's 12.10
    expect(sortProjectsByProducts(rows, 'appBuilderVersion', 'asc')).toEqual([1, 2, 3, 4]);
  });

  it('keeps projects without a value last, ordered by name', () => {
    const unbuilt = [row(5, 'Zulu'), row(6, 'Echo'), row(7, 'Mike', [['2026-01-01', '1.0']])];
    expect(sortProjectsByProducts(unbuilt, 'dateBuilt', 'asc')).toEqual([7, 6, 5]);
    expect(sortProjectsByProducts(unbuilt, 'dateBuilt', 'desc')).toEqual([7, 6, 5]);
  });
});

describe('sortPageForDisplay', () => {
  const p = (Id: number, Name: string, OwnerName: string | null = 'x') => ({
    Id,
    Name,
    Language: 'en',
    OwnerName,
    GroupName: 'g'
  });

  it('orders names by locale rather than byte order', () => {
    const page = [p(1, 'Banana'), p(2, 'apple'), p(3, 'Écoles')];
    expect(sortPageForDisplay(page, 'name', 'asc', 'en').map((x) => x.Id)).toEqual([2, 1, 3]);
    expect(sortPageForDisplay(page, 'name', 'desc', 'en').map((x) => x.Id)).toEqual([3, 1, 2]);
  });

  it('keeps unnamed owners last and breaks ties by project name', () => {
    const page = [p(1, 'B', 'zoe'), p(2, 'A', null), p(3, 'C', 'Adam'), p(4, 'A', 'zoe')];
    expect(sortPageForDisplay(page, 'owner', 'desc', 'en').map((x) => x.Id)).toEqual([4, 1, 3, 2]);
  });

  it('leaves non-text sorts in server order', () => {
    const page = [p(2, 'B'), p(1, 'A')];
    expect(sortPageForDisplay(page, 'dateBuilt', 'asc', 'en')).toBe(page);
  });
});
