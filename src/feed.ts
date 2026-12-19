// Simulated price feed. Instruments, prices and sizes are generated from a seed;
// nothing here is market data.

export interface Row {
  id: string;
  symbol: string;
  bid: number;
  ask: number;
  last: number;
  chgPct: number;
  size: number;
  seq: number; // index of the tick that last touched this row
}

export type TickKind = 'add' | 'update' | 'remove';
export interface Tick {
  kind: TickKind;
  row: Row;
  at: number; // scheduled arrival time, performance.now() clock
}

export const INSTRUMENTS = 5000;
export const SEED = 42;
/** Row 0 never leaves the grid and gets every 20th tick, so it can be timed on screen. */
export const PROBE_ID = 'SIM0000';
export const PROBE_EVERY = 20;
const REMOVE_CHANCE = 0.002;

// mulberry32: a small, well-known seeded PRNG.
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Deterministic tick sequence: same seed, same ticks in the same order. */
export class SimulatedFeed {
  /** Latest state of every listed instrument: what the grid should end up showing. */
  readonly truth = new Map<string, Row>();
  private readonly ids: string[] = [];
  private readonly open = new Map<string, number>();
  private readonly rand: () => number;
  private seq = 0;

  constructor(seed = SEED, instruments = INSTRUMENTS) {
    this.rand = mulberry32(seed);
    for (let i = 0; i < instruments; i++) {
      const id = `SIM${String(i).padStart(4, '0')}`;
      const last = round2(10 + this.rand() * 490);
      this.ids.push(id);
      this.open.set(id, last);
      this.truth.set(id, this.price(id, last, -1));
    }
  }

  initialRows(): Row[] {
    return [...this.truth.values()];
  }

  next(): Omit<Tick, 'at'> {
    const seq = this.seq++;
    const id =
      seq % PROBE_EVERY === 0 ? PROBE_ID : this.ids[1 + Math.floor(this.rand() * (this.ids.length - 1))];
    const prev = this.truth.get(id);
    if (prev && id !== PROBE_ID && this.rand() < REMOVE_CHANCE) {
      this.truth.delete(id);
      return { kind: 'remove', row: prev };
    }
    // A delisted instrument that gets picked again is re-listed.
    const base = prev?.last ?? this.open.get(id)!;
    const row = this.price(id, round2(base * (1 + (this.rand() - 0.5) * 0.004)), seq);
    this.truth.set(id, row);
    return { kind: prev ? 'update' : 'add', row };
  }

  private price(id: string, last: number, seq: number): Row {
    const half = Math.max(0.01, round2(last * 0.0002));
    return {
      id,
      symbol: id,
      bid: round2(last - half),
      ask: round2(last + half),
      last,
      chgPct: (last / this.open.get(id)! - 1) * 100,
      size: 100 * (1 + Math.floor(this.rand() * 50)),
      seq,
    };
  }
}

/**
 * Delivers ticks at `rate` per second, one onTick call per tick, from a timer on the
 * main thread (like a socket handler would). Each wakeup delivers every tick that is
 * due, capped at 20 ms worth of feed; a strategy that cannot keep up falls behind and
 * its delivered count shows it.
 */
export function startFeed(feed: SimulatedFeed, rate: number, onTick: (t: Tick) => void) {
  const start = performance.now();
  const maxPerWakeup = Math.ceil(rate / 50);
  let sent = 0;
  let timer = 0;
  const pump = () => {
    const due = Math.floor(((performance.now() - start) * rate) / 1000);
    for (const end = Math.min(due, sent + maxPerWakeup); sent < end; sent++) {
      onTick({ ...feed.next(), at: start + (sent * 1000) / rate });
    }
    timer = window.setTimeout(pump, 0);
  };
  pump();
  return {
    start,
    /** Stops the feed; returns [delivered, scheduled] tick counts. */
    stop(): [number, number] {
      clearTimeout(timer);
      return [sent, Math.floor(((performance.now() - start) * rate) / 1000)];
    },
  };
}
