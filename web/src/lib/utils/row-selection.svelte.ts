import { SvelteSet } from 'svelte/reactivity';

/** Which rows of a list are selected, with shift-click ranges. */
export class RowSelection {
  active = $state(false);
  readonly ids = new SvelteSet<string>();

  /** Last row clicked, the fixed end of a shift-click range. */
  #anchor: string | null = null;

  get count(): number {
    return this.ids.size;
  }

  has(id: string): boolean {
    return this.ids.has(id);
  }

  toggleMode(): void {
    this.active = !this.active;
    if (!this.active) this.clear();
  }

  /**
   * Toggle one row, or — with shift held — every row between the last click and
   * this one. `within` is the ordered list the row belongs to, so a range never
   * spans two lists. The range takes its direction from the clicked row:
   * shift-clicking an unselected row selects the span, shift-clicking a selected
   * one clears it.
   */
  toggle(id: string, within: { id: string }[] = [], range = false): void {
    const anchor = this.#anchor;
    if (range && anchor !== null && anchor !== id) {
      const from = within.findIndex((e) => e.id === anchor);
      const to = within.findIndex((e) => e.id === id);
      if (from !== -1 && to !== -1) {
        const [lo, hi] = from < to ? [from, to] : [to, from];
        const select = !this.ids.has(id);
        for (let i = lo; i <= hi; i++) {
          if (select) {
            this.ids.add(within[i].id);
          } else {
            this.ids.delete(within[i].id);
          }
        }
        this.#anchor = id;
        return;
      }
    }

    if (this.ids.has(id)) {
      this.ids.delete(id);
    } else {
      this.ids.add(id);
    }
    this.#anchor = id;
  }

  /** Add every row in a group without disturbing selections elsewhere. */
  selectMany(rows: { id: string }[]): void {
    for (const r of rows) this.ids.add(r.id);
  }

  deselectMany(rows: { id: string }[]): void {
    for (const r of rows) this.ids.delete(r.id);
  }

  allSelected(rows: { id: string }[]): boolean {
    return rows.length > 0 && rows.every((r) => this.ids.has(r.id));
  }

  clear(): void {
    this.ids.clear();
    this.#anchor = null;
  }
}
