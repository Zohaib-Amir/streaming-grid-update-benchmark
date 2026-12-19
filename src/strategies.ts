import type { GridApi } from 'ag-grid-community';
import { Coalescer } from './coalescer';
import type { Row, Tick } from './feed';

export const STRATEGIES = ['replace', 'sync', 'async', 'raf'] as const;
export type StrategyName = (typeof STRATEGIES)[number];

export const DESCRIPTIONS: Record<StrategyName, string> = {
  replace: 'new rowData array from React state, getRowId',
  sync: 'api.applyTransaction per tick',
  async: 'api.applyTransactionAsync per tick (50 ms batches)',
  raf: 'latest-wins coalescing, one applyTransaction per animation frame',
};

export interface Strategy {
  onTick(tick: Tick): void;
  /** Pushes anything still buffered into the grid. */
  flush(): void;
}

/**
 * `model` and `rerender` back the replace strategy: the app keeps its own rows and
 * React re-renders the grid with a fresh rowData array.
 */
export function createStrategy(
  name: StrategyName,
  api: GridApi<Row>,
  model: Map<string, Row>,
  rerender: () => void,
): Strategy {
  switch (name) {
    case 'replace':
      return {
        onTick({ kind, row }) {
          if (kind === 'remove') model.delete(row.id);
          else model.set(row.id, row);
          rerender(); // React batches these, so the grid gets one new array per render
        },
        flush() {},
      };
    case 'sync':
      return {
        onTick: ({ kind, row }) => void api.applyTransaction({ [kind]: [row] }),
        flush() {},
      };
    case 'async':
      return {
        onTick: ({ kind, row }) => api.applyTransactionAsync({ [kind]: [row] }),
        flush: () => api.flushAsyncTransactions(),
      };
    case 'raf': {
      const pending = new Coalescer<Row>((r) => r.id);
      let frame = 0;
      const flush = () => {
        cancelAnimationFrame(frame);
        frame = 0;
        const tx = pending.drain();
        if (tx) api.applyTransaction(tx);
      };
      return {
        onTick({ kind, row }) {
          pending.push(kind, row);
          if (!frame) frame = requestAnimationFrame(flush);
        },
        flush,
      };
    }
  }
}
