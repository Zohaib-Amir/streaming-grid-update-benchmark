import type { GridApi } from 'ag-grid-community';
import { FIELDS, type Field, formatCell } from './columns';
import { PROBE_ID, type Row, type SimulatedFeed, startFeed, type Tick } from './feed';
import type { Strategy } from './strategies';

export type FinalState = ReturnType<typeof checkFinalState>;
export type RunResult = Awaited<ReturnType<typeof run>>;
declare global {
  interface Window {
    bench?: ReturnType<typeof benchApi>;
  }
}

interface Deps {
  api: GridApi<Row>;
  feed: SimulatedFeed;
  strategy: Strategy;
  rate: number;
  gridUpdates: () => number;
}

const p95 = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.ceil(s.length * 0.95) - 1] : NaN;
};
const waitUntil = (t: number) => new Promise((r) => setTimeout(r, Math.max(0, t - performance.now())));
const afterNextPaint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));

/** Compares the grid's row model and every rendered cell with the feed's latest state. */
export function checkFinalState(api: GridApi<Row>, truth: Map<string, Row>) {
  const mismatches: string[] = [];
  const differs = (a: Row, b: Row) => FIELDS.find((f) => a[f] !== b[f]);
  let rowsChecked = 0;
  api.forEachNode(({ id, data }) => {
    rowsChecked++;
    const want = truth.get(id!);
    if (!want) mismatches.push(`${id}: should have been removed`);
    else if (data && differs(data, want)) mismatches.push(`${id}.${differs(data, want)}: stale in row model`);
  });
  for (const id of truth.keys()) if (!api.getRowNode(id)) mismatches.push(`${id}: missing`);

  let cellsChecked = 0;
  for (const rowEl of document.querySelectorAll('.ag-row[row-id]')) {
    const id = rowEl.getAttribute('row-id')!;
    const want = truth.get(id);
    if (!want) mismatches.push(`${id}: removed row still rendered`);
    for (const cell of rowEl.querySelectorAll('.ag-cell[col-id]')) {
      const field = cell.getAttribute('col-id') as Field;
      cellsChecked++;
      if (want && cell.textContent !== formatCell(field, want)) {
        mismatches.push(`${id}.${field}: screen shows "${cell.textContent}", model has "${formatCell(field, want)}"`);
      }
    }
  }
  return { ok: mismatches.length === 0 && cellsChecked > 0, rowsChecked, cellsChecked, mismatches };
}

/**
 * Calls onFrame with each rAF timestamp and beforePaint once per frame after layout.
 * ResizeObserver callbacks run after layout and just before paint, so reading the DOM
 * there shows what this frame puts on screen; resizing a 1px box keeps it firing.
 */
function watchFrames(onFrame: (ts: number) => void, beforePaint: () => void) {
  const box = document.body.appendChild(document.createElement('div'));
  box.style.cssText = 'position:fixed;top:0;left:0;height:1px;width:1px;opacity:0;pointer-events:none';
  const ro = new ResizeObserver(beforePaint);
  ro.observe(box);
  let raf = 0;
  const loop = (ts: number) => {
    onFrame(ts);
    box.style.width = box.style.width === '2px' ? '1px' : '2px';
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    box.remove();
  };
}

async function run({ api, feed, strategy, rate, gridUpdates }: Deps, durationMs: number, warmupMs: number) {
  const longTasks: PerformanceEntry[] = [];
  const observer = new PerformanceObserver((list) => longTasks.push(...list.getEntries()));
  observer.observe({ type: 'longtask' });

  const frames: number[] = [];
  const probes: Tick[] = [];
  const delays: { at: number; ms: number }[] = [];
  const stopWatching = watchFrames(
    (ts) => frames.push(ts),
    () => {
      const cell = document.querySelector(`.ag-row[row-id="${PROBE_ID}"] .ag-cell[col-id="seq"]`);
      const shown = cell?.textContent ? Number(cell.textContent) : -1;
      const now = performance.now();
      // A probe tick reaches the screen when its value, or a newer one, is painted.
      while (delays.length < probes.length && probes[delays.length].row.seq <= shown) {
        const { at } = probes[delays.length];
        delays.push({ at, ms: now - at });
      }
    },
  );

  const feedRun = startFeed(feed, rate, (tick) => {
    if (tick.row.id === PROBE_ID) probes.push(tick);
    strategy.onTick(tick);
  });
  const from = feedRun.start + warmupMs;
  const to = from + durationMs;
  await waitUntil(from);
  const [t0, u0] = [performance.now(), gridUpdates()];
  await waitUntil(to);
  const [t1, u1] = [performance.now(), gridUpdates()];
  const [delivered, scheduled] = feedRun.stop();

  strategy.flush();
  for (let i = 0; i < 3; i++) await afterNextPaint();
  stopWatching();
  longTasks.push(...observer.takeRecords());
  observer.disconnect();

  const inWindow = (t: number) => t >= from && t <= to;
  const intervals = frames.filter(inWindow).flatMap((t, i, a) => (i ? [t - a[i - 1]] : []));
  const probeDelays = delays.filter((d) => inWindow(d.at)).map((d) => d.ms);
  const overlap = (e: PerformanceEntry) =>
    Math.max(0, Math.min(e.startTime + e.duration, to) - Math.max(e.startTime, from));
  return {
    delivered,
    scheduled,
    longTaskMs: longTasks.reduce((sum, e) => sum + overlap(e), 0),
    p95FrameMs: p95(intervals),
    p95TickToScreenMs: p95(probeDelays),
    probeSamples: probeDelays.length,
    gridUpdatesPerSec: ((u1 - u0) * 1000) / (t1 - t0),
    finalState: checkFinalState(api, feed.truth),
  };
}

const benchApi = (deps: Deps) => ({
  run: (durationMs: number, warmupMs: number) => run(deps, durationMs, warmupMs),
  check: () => checkFinalState(deps.api, deps.feed.truth),
  /** Test hook: puts a wrong price on the probe row so the check has something to catch. */
  injectStaleRow() {
    const probe = deps.feed.truth.get(PROBE_ID)!;
    deps.api.applyTransaction({ update: [{ ...probe, last: probe.last + 1 }] });
  },
});

/** Exposes the benchmark to the Playwright scripts as window.bench. */
export function installBench(deps: Deps) {
  window.bench = benchApi(deps);
}
