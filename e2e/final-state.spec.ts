import { expect, type Page, test } from '@playwright/test';
import type { FinalState } from '../src/harness';
import { STRATEGIES } from '../src/strategies';

async function runFeed(page: Page, strategy: string) {
  await page.goto(`/?strategy=${strategy}&rate=10000&bench`);
  await page.waitForFunction(() => window.bench);
  return page.evaluate(() => window.bench!.run(1000, 200));
}

for (const strategy of STRATEGIES) {
  test(`${strategy}: every rendered cell matches the model after the feed stops`, async ({ page }) => {
    const result = await runFeed(page, strategy);
    expect(result.finalState.mismatches).toEqual([]);
    expect(result.finalState.ok).toBe(true);
    expect(result.finalState.cellsChecked).toBeGreaterThan(100); // ~27 rendered rows x 7 columns
    expect(result.delivered).toBeGreaterThan(1000);
  });
}

// Why raf trails replace by about a frame: AG Grid React writes cell text in a later task,
// so a transaction applied inside requestAnimationFrame misses that frame's paint.
test('a transaction applied inside requestAnimationFrame is not on screen in that frame', async ({ page }) => {
  await page.goto('/?strategy=raf&rate=1&bench');
  await page.waitForFunction(() => window.bench);
  const [before, sameFrame, later] = await page.evaluate(async () => {
    const cell = () => document.querySelector('.ag-row[row-id="SIM0000"] .ag-cell[col-id="last"]')!.textContent;
    const before = cell();
    // ResizeObserver callbacks run after layout, just before paint.
    const sameFrame = await new Promise((resolve) =>
      requestAnimationFrame(() => {
        window.bench!.injectStaleRow();
        const ro = new ResizeObserver(() => (ro.disconnect(), resolve(cell())));
        ro.observe(document.body.appendChild(document.createElement('div')));
      }),
    );
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50)));
    return [before, sameFrame, cell()];
  });
  expect(sameFrame).toBe(before);
  expect(later).not.toBe(before);
});

test('the check fails when a rendered cell is stale', async ({ page }) => {
  await runFeed(page, 'raf');
  await page.evaluate(() => window.bench!.injectStaleRow());
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50))));
  const state: FinalState = await page.evaluate(() => window.bench!.check());
  expect(state.ok).toBe(false);
  expect(state.mismatches).toContainEqual(expect.stringContaining('SIM0000.last: stale in row model'));
  expect(state.mismatches).toContainEqual(expect.stringContaining('SIM0000.last: screen shows'));
});
