import { describe, expect, it } from 'vitest';
import { Coalescer } from './coalescer';
import { type Row, SimulatedFeed } from './feed';

type R = { id: string; px: number };
const r = (id: string, px: number): R => ({ id, px });
const make = () => new Coalescer<R>((row) => row.id);

describe('Coalescer merge rules (one frame)', () => {
  it('keeps only the latest update per row', () => {
    const c = make();
    c.push('update', r('A', 1));
    c.push('update', r('A', 2));
    c.push('update', r('B', 5));
    expect(c.drain()).toEqual({ add: [], update: [r('A', 2), r('B', 5)], remove: [] });
  });

  it('update after add stays an add, with the latest values', () => {
    const c = make();
    c.push('add', r('A', 1));
    c.push('update', r('A', 2));
    expect(c.drain()).toEqual({ add: [r('A', 2)], update: [], remove: [] });
  });

  it('remove after update becomes a remove', () => {
    const c = make();
    c.push('update', r('A', 2));
    c.push('remove', r('A', 2));
    expect(c.drain()).toEqual({ add: [], update: [], remove: [r('A', 2)] });
  });

  it('add after remove becomes an update, because the grid still has the row', () => {
    const c = make();
    c.push('remove', r('A', 1));
    c.push('add', r('A', 3));
    expect(c.drain()).toEqual({ add: [], update: [r('A', 3)], remove: [] });
  });

  it('add then remove in the same frame sends nothing', () => {
    const c = make();
    c.push('add', r('A', 1));
    c.push('remove', r('A', 1));
    expect(c.drain()).toBeNull();
  });

  it('rejects sequences a correct feed cannot produce', () => {
    const c = make();
    c.push('update', r('A', 1));
    expect(() => c.push('add', r('A', 2))).toThrow('add after update');
    c.push('remove', r('A', 1));
    expect(() => c.push('update', r('A', 2))).toThrow('update after remove');
  });

  it('drain clears the buffer', () => {
    const c = make();
    c.push('update', r('A', 1));
    c.drain();
    expect(c.size).toBe(0);
    expect(c.drain()).toBeNull();
  });
});

describe('Coalescer on the simulated feed', () => {
  it('replaying coalesced batches gives the same rows as replaying every tick', () => {
    const feed = new SimulatedFeed(7, 200);
    const perTick = new Map(feed.truth);
    const batched = new Map(feed.truth);
    const c = new Coalescer<Row>((row) => row.id);
    for (let frame = 0; frame < 300; frame++) {
      for (let i = 0; i < 50; i++) {
        const { kind, row } = feed.next();
        if (kind === 'remove') perTick.delete(row.id);
        else perTick.set(row.id, row);
        c.push(kind, row);
      }
      const tx = c.drain();
      for (const row of tx?.remove ?? []) expect(batched.delete(row.id)).toBe(true);
      for (const row of tx?.update ?? []) expect(batched.has(row.id) && batched.set(row.id, row)).toBeTruthy();
      for (const row of tx?.add ?? []) expect(!batched.has(row.id) && batched.set(row.id, row)).toBeTruthy();
    }
    expect(batched).toEqual(perTick);
    expect(batched).toEqual(feed.truth);
  });

  it('the same seed gives the same tick sequence', () => {
    const a = new SimulatedFeed(42, 100);
    const b = new SimulatedFeed(42, 100);
    const take = (f: SimulatedFeed) => Array.from({ length: 1000 }, () => f.next());
    expect(take(a)).toEqual(take(b));
  });
});
