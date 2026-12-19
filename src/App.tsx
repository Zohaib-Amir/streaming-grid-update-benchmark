import { AllCommunityModule, colorSchemeDarkBlue, themeQuartz } from 'ag-grid-community';
import type { GetRowIdParams, GridReadyEvent } from 'ag-grid-community';
import { AgGridProvider, AgGridReact } from 'ag-grid-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { COLUMNS } from './columns';
import { PROBE_ID, type Row, SEED, SimulatedFeed, startFeed } from './feed';
import { installBench } from './harness';
import { DESCRIPTIONS, STRATEGIES, type StrategyName, createStrategy } from './strategies';

const params = new URLSearchParams(location.search);
const strategy = (STRATEGIES.find((s) => s === params.get('strategy')) ?? 'async') satisfies StrategyName;
const rate = Number(params.get('rate')) || 1000;
const benchMode = params.has('bench');

const modules = [AllCommunityModule];
const theme = themeQuartz.withPart(colorSchemeDarkBlue);
const getRowId = (p: GetRowIdParams<Row>) => p.data.id;
const counters = { ticks: 0, gridUpdates: 0, asyncTx: 0 };

export function App() {
  const [feed] = useState(() => new SimulatedFeed(SEED));
  // The replace strategy keeps its own copy of the rows and bumps `version` to re-render.
  const [model] = useState(() => new Map(feed.truth));
  const [version, setVersion] = useState(0);
  const rowData = useMemo(() => [...model.values()], [model, version]);

  const onGridReady = useCallback(
    ({ api }: GridReadyEvent<Row>) => {
      const s = createStrategy(strategy, api, model, () => setVersion((v) => v + 1));
      if (benchMode) installBench({ api, feed, strategy: s, rate, gridUpdates: () => counters.gridUpdates });
      else startFeed(feed, rate, (tick) => (counters.ticks++, s.onTick(tick)));
    },
    [feed, model],
  );

  return (
    <AgGridProvider modules={modules}>
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <header style={{ padding: '8px 12px', lineHeight: 1.7 }}>
          <strong>Streaming grid update benchmark</strong> · simulated data: seeded random walk over{' '}
          {feed.truth.size.toLocaleString('en-GB')} made-up instruments, not market prices.
          <br />
          Strategy:{' '}
          {STRATEGIES.map((s) => (
            <Link key={s} href={`?strategy=${s}&rate=${rate}`} active={s === strategy} label={s} />
          ))}{' '}
          · Rate:{' '}
          {[1000, 10000].map((r) => (
            <Link key={r} href={`?strategy=${strategy}&rate=${r}`} active={r === rate} label={`${r / 1000}k/s`} />
          ))}{' '}
          · {DESCRIPTIONS[strategy]} · probe row {PROBE_ID} gets every 20th tick
          {!benchMode && <Stats />}
        </header>
        <div style={{ flex: 1 }}>
          <AgGridReact<Row>
            theme={theme}
            rowData={rowData}
            columnDefs={COLUMNS}
            getRowId={getRowId}
            asyncTransactionWaitMillis={50}
            onRowDataUpdated={() => counters.gridUpdates++}
            onAsyncTransactionsFlushed={(e) => (counters.asyncTx += e.results.length)}
            onGridReady={onGridReady}
          />
        </div>
      </div>
    </AgGridProvider>
  );
}

function Link({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <a href={href} style={{ marginRight: 8, color: active ? '#fff' : '#88a', fontWeight: active ? 700 : 400 }}>
      {label}
    </a>
  );
}

function Stats() {
  const [rates, setRates] = useState({ ticks: 0, gridUpdates: 0, asyncTx: 0 });
  useEffect(() => {
    let last = { ...counters };
    const id = setInterval(() => {
      setRates({
        ticks: counters.ticks - last.ticks,
        gridUpdates: counters.gridUpdates - last.gridUpdates,
        asyncTx: counters.asyncTx - last.asyncTx,
      });
      last = { ...counters };
    }, 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      <br />
      Last second: {rates.ticks.toLocaleString('en-GB')} ticks delivered, {rates.gridUpdates} grid updates
      {rates.asyncTx > 0 && ` (${Math.round(rates.asyncTx / rates.gridUpdates)} transactions per async batch)`}
    </>
  );
}
