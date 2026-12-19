# streaming-grid-update-benchmark

Measures four ways to stream price ticks into a 5,000-row AG Grid Community 37 blotter (production build, headless Chromium). All data is simulated: a seeded random walk over made-up instruments `SIM0000`-`SIM4999`.

AG Grid's [high frequency updates page](https://www.ag-grid.com/react-data-grid/data-update-high-frequency/) recommends async transactions (batched every 50 ms by default) but gives no throughput figures. Strategies:

1. `replace`: new `rowData` array per React render, with `getRowId`
2. `sync`: `applyTransaction` per tick
3. `async`: `applyTransactionAsync` per tick
4. `raf`: latest-wins coalescing, one `applyTransaction` per animation frame

## Run

```sh
npm install && npx playwright install chromium
npm run bench                         # about 2 minutes, rewrites RESULTS.md
npm test                              # unit tests + Playwright final-state check
npm run preview -- --strategy=async   # live blotter URL
```

## What the output shows

[RESULTS.md](RESULTS.md) has medians of 3 runs per strategy at 1k and 10k ticks/s: long-task time, p95 frame interval, p95 tick-to-screen delay on a probe row, and whether every rendered cell matches the final model.

In the committed run, `sync` fell behind the feed at 10k ticks/s; the others kept frames smooth. `async` had the most delay of those, as batching predicts. `raf` trails `replace` by about a frame: AG Grid React writes cell text in a later task, so a flush inside `requestAnimationFrame` misses that frame's paint (a Playwright test checks this).

## Limits

- One machine, headless Chromium: relative differences only.
- Untested with sorting, filtering or grouping.
- Latest-wins coalescing suits last-price display, not feeds where every event matters, such as time and sales.
- The feed runs on the main thread, so tick-to-screen includes its timer delay.

Next, with real data: replay a recorded feed, add a `deltaSort` sorted view, move feed handling to a Web Worker.
