import type { RowDataTransaction } from 'ag-grid-community';
import type { TickKind } from './feed';

type Merged = TickKind | 'drop' | 'invalid';

// MERGE[pending][incoming]: what the grid needs at the next flush.
const MERGE: Record<TickKind, Record<TickKind, Merged>> = {
  // The grid has not seen this row yet, so it stays an add, or never happens.
  add: { add: 'invalid', update: 'add', remove: 'drop' },
  update: { add: 'invalid', update: 'update', remove: 'remove' },
  // Removed and re-listed in one frame: the grid still has the row, so update it in place.
  remove: { add: 'update', update: 'invalid', remove: 'invalid' },
};

/**
 * Latest-wins merge of row changes between flushes: at most one add, update or
 * remove per row id. Right for a last-price display. Wrong for anything that must
 * show every event, such as time and sales.
 */
export class Coalescer<T> {
  private readonly pending = new Map<string, { kind: TickKind; row: T }>();

  constructor(private readonly idOf: (row: T) => string) {}

  get size() {
    return this.pending.size;
  }

  push(kind: TickKind, row: T): void {
    const id = this.idOf(row);
    const prev = this.pending.get(id);
    const merged = prev ? MERGE[prev.kind][kind] : kind;
    if (merged === 'invalid') throw new Error(`${kind} after ${prev!.kind} for row ${id}`);
    if (merged === 'drop') this.pending.delete(id);
    else this.pending.set(id, { kind: merged, row });
  }

  /** Returns one transaction for everything pending, or null, and clears the buffer. */
  drain(): RowDataTransaction<T> | null {
    if (this.pending.size === 0) return null;
    const tx: Record<TickKind, T[]> = { add: [], update: [], remove: [] };
    for (const { kind, row } of this.pending.values()) tx[kind].push(row);
    this.pending.clear();
    return tx;
  }
}
