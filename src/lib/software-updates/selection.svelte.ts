import { SvelteSet } from 'svelte/reactivity';

export type SelectAllState = 'all' | 'none' | 'some';

/**
 * Which items of a checklist are checked, where the items can change over time (e.g. via SSE).
 *
 * Items start checked. After "uncheck all" it switches to remembering the checked items instead,
 * so items that appear later start unchecked rather than slipping into the selection.
 */
export class ChecklistSelection<T> {
  /** false: `ids` are the unchecked items; true: `ids` are the checked items */
  #idsAreChecked = $state(false);
  #ids = new SvelteSet<T>();

  has(id: T) {
    return this.#idsAreChecked ? this.#ids.has(id) : !this.#ids.has(id);
  }

  set(id: T, checked: boolean) {
    if (checked === this.#idsAreChecked) {
      this.#ids.add(id);
    } else {
      this.#ids.delete(id);
    }
  }

  setAll(checked: boolean) {
    this.#idsAreChecked = !checked;
    this.#ids.clear();
  }

  /** The state of a "select all" checkbox over the given items */
  state(ids: T[]): SelectAllState {
    const checked = ids.filter((id) => this.has(id)).length;
    return checked === ids.length ? 'all' : checked === 0 ? 'none' : 'some';
  }

  /** The given items that are unchecked */
  unchecked(ids: T[]): Set<T> {
    return new Set(ids.filter((id) => !this.has(id)));
  }
}
