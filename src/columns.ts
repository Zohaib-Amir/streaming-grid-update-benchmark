import type { ColDef } from 'ag-grid-community';
import type { Row } from './feed';

export type Field = Exclude<keyof Row, 'id'>;

const FORMAT: { [K in Field]: (v: Row[K]) => string } = {
  symbol: (v) => v,
  bid: (v) => v.toFixed(2),
  ask: (v) => v.toFixed(2),
  last: (v) => v.toFixed(2),
  chgPct: (v) => v.toFixed(2),
  size: (v) => String(v),
  seq: (v) => (v >= 0 ? String(v) : ''),
};
export const FIELDS = Object.keys(FORMAT) as Field[];

/** The grid and the final-state check both format cells with this. */
export const formatCell = (field: Field, row: Row) => (FORMAT[field] as (v: unknown) => string)(row[field]);

const col = (field: Field, headerName: string, flash = false): ColDef<Row> => ({
  field,
  headerName,
  enableCellChangeFlash: flash,
  valueFormatter: (p) => (p.data ? formatCell(field, p.data) : ''),
  ...(field === 'symbol' ? {} : { type: 'rightAligned' }),
});

export const COLUMNS: ColDef<Row>[] = [
  col('symbol', 'Symbol (simulated)'),
  col('bid', 'Bid', true),
  col('ask', 'Ask', true),
  col('last', 'Last', true),
  col('chgPct', 'Chg %', true),
  col('size', 'Size'),
  col('seq', 'Tick #'),
];
