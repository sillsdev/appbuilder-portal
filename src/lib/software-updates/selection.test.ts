import { describe, expect, it } from 'vitest';
import { ChecklistSelection } from './selection.svelte';

describe('ChecklistSelection', () => {
  it('starts with everything checked, including items added later', () => {
    const s = new ChecklistSelection<number>();
    expect(s.state([1, 2, 3])).toBe('all');
    expect(s.has(99)).toBe(true);
  });

  it('reports a mixture when some are unchecked', () => {
    const s = new ChecklistSelection<number>();
    s.set(2, false);
    expect(s.state([1, 2, 3])).toBe('some');
    expect(s.unchecked([1, 2, 3])).toEqual(new Set([2]));
  });

  it('unchecks all, and items added later start unchecked', () => {
    const s = new ChecklistSelection<number>();
    s.set(2, false);
    s.setAll(false);
    expect(s.state([1, 2, 3])).toBe('none');
    expect(s.has(99)).toBe(false);
  });

  it('checks individual items after unchecking all', () => {
    const s = new ChecklistSelection<number>();
    s.setAll(false);
    s.set(2, true);
    expect(s.state([1, 2, 3])).toBe('some');
    expect(s.unchecked([1, 2, 3])).toEqual(new Set([1, 3]));
    s.set(2, false);
    expect(s.state([1, 2, 3])).toBe('none');
  });

  it('checks all again', () => {
    const s = new ChecklistSelection<number>();
    s.setAll(false);
    s.set(1, true);
    s.setAll(true);
    expect(s.state([1, 2, 3])).toBe('all');
    expect(s.has(99)).toBe(true);
  });
});
