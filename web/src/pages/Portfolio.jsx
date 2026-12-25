import { useRef, useState } from 'react';
import { ASSET_TYPES } from '../../../shared/constants.js';
import { toCsv } from '../../../shared/csv.js';
import { toDay } from '../../../shared/dates.js';
import { api, download } from '../lib/api.js';
import { useAction, useApp, useResource } from '../lib/context.jsx';
import { useAddParam } from '../lib/hooks.js';
import { Money, fullDay, percent, tone, useMoney } from '../lib/money.jsx';
import { Confirm, Dialog, Empty, Field, Form, Input, Loading, PageHead, Panel, Segmented, Select } from '../components/ui.jsx';
import { Sparkline } from '../components/charts.jsx';
import { Allocation } from '../components/Allocation.jsx';
import { Icon } from '../components/icons.jsx';

function TradeDialog({ initial, onClose }) {
  const money = useMoney();
  const { refresh, toast } = useApp();
  const instruments = useResource('/portfolio/instruments').data ?? [];
  const [side, setSide] = useState(initial.side ?? 'BUY');
  const [symbol, setSymbol] = useState(initial.symbol ?? '');
  const [price, setPrice] = useState(initial.price ? money.fromInr(initial.price) : '');
  const known = instruments.find((i) => i.symbol === symbol);

  const choose = (value) => {
    const next = value.toUpperCase();
    setSymbol(next);
    const match = instruments.find((i) => i.symbol === next);
    if (match) setPrice(money.fromInr(match.price));
  };

  return (
    <Dialog title="Record a trade" onClose={onClose}>
      <Form submitLabel={side === 'BUY' ? 'Save purchase' : 'Save sale'} onCancel={onClose}
        onSubmit={async (data) => {
          await api.post('/portfolio/trades', { ...data, side, price: money.toInr(data.price) });
          refresh();
          toast(side === 'BUY' ? 'Purchase saved' : 'Sale saved');
          onClose();
        }}>
        <Segmented label="Side" options={[['BUY', 'Buy'], ['SELL', 'Sell']]} value={side} onChange={setSide} />
        <Field label="Symbol" hint={known ? known.name : 'Pick from the list, or type a new one to track it yourself.'}>
          <Input name="symbol" list="symbols" required value={symbol} onChange={(e) => choose(e.target.value)} autoComplete="off" />
          <datalist id="symbols">{instruments.map((i) => <option key={i.id} value={i.symbol}>{i.name}</option>)}</datalist>
        </Field>
        {!known && symbol && side === 'BUY' && (
          <div className="form-row">
            <Field label="Name"><Input name="name" required /></Field>
            <Field label="Type"><Select name="type" options={ASSET_TYPES} /></Field>
          </div>
        )}
        <div className="form-row">
          <Field label="Quantity"><Input name="quantity" type="number" min="0" step="any" required /></Field>
          <Field label={`Price per unit (${money.symbol})`}>
            <Input name="price" type="number" min="0" step="any" required value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
          <Field label="Date"><Input name="day" type="date" max={toDay()} defaultValue={toDay()} required /></Field>
        </div>
      </Form>
    </Dialog>
  );
}

function RepriceDialog({ holding, onClose }) {
  const money = useMoney();
  const run = useAction();
  return (
    <Dialog title={`Update ${holding.symbol}`} onClose={onClose}>
      <Form submitLabel="Update price" onCancel={onClose}
        onSubmit={async (data) => {
          await run(() => api.put(`/portfolio/instruments/${holding.instrumentId}/price`, { price: money.toInr(data.price) }), 'Price updated');
          onClose();
        }}>
        <Field label={`Current price (${money.symbol})`} hint="You track this symbol yourself, so its price changes only when you update it.">
          <Input name="price" type="number" min="0" step="any" required defaultValue={money.fromInr(holding.price)} />
        </Field>
      </Form>
    </Dialog>
  );
}

const COLUMNS = [['name', 'Holding'], ['value', 'Value'], ['dayChange', 'Today'], ['gainPercent', 'Gain']];

function Holdings({ holdings, onTrade, onReprice }) {
  const [sort, setSort] = useState({ key: 'value', dir: -1 });
  const [filter, setFilter] = useState('');
  const rows = holdings
    .filter((h) => `${h.name} ${h.symbol}`.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => sort.dir * (typeof a[sort.key] === 'string' ? a[sort.key].localeCompare(b[sort.key]) : a[sort.key] - b[sort.key]));

  return (
    <Panel title="Holdings" action={<input className="input filter" placeholder="Filter" aria-label="Filter holdings" value={filter} onChange={(e) => setFilter(e.target.value)} />}>
      <div className="table-wrap">
        <table className="holdings-table">
          <thead>
            <tr>
              {COLUMNS.map(([key, name], i) => (
                <th key={key} className={i ? 'num' : ''} aria-sort={sort.key === key ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>
                  <button onClick={() => setSort({ key, dir: sort.key === key ? -sort.dir : -1 })}>
                    {name}{sort.key === key ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}
              <th>30 days</th>
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((h) => (
              <tr key={h.instrumentId}>
                <td>
                  <div className="cell-title">{h.name}</div>
                  <div className="cell-sub">
                    {+h.quantity.toFixed(6)} {h.symbol} at <Money value={h.averagePrice} />
                    {h.source === 'simulated' && <> <span className="tag">Sample price</span></>}
                  </div>
                </td>
                <td className="num">
                  <div className="cell-title"><Money value={h.value} /></div>
                  <div className="cell-sub"><Money value={h.price} /> each</div>
                </td>
                <td className={`num ${tone(h.dayChange)}`}>{percent(h.dayChange)}</td>
                <td className={`num ${tone(h.gain)}`}>
                  <div className="cell-title">{percent(h.gainPercent)}</div>
                  <div className="cell-sub"><Money value={h.gain} style="compact" signed /></div>
                </td>
                <td><Sparkline values={h.spark} up={h.spark.at(-1) >= h.spark[0]} /></td>
                <td className="num">
                  {h.custom && <button className="btn btn-quiet btn-small" onClick={() => onReprice(h)}>Set price</button>}
                  <button className="btn btn-small" onClick={() => onTrade({ symbol: h.symbol, price: h.price })}>Buy</button>{' '}
                  <button className="btn btn-small" onClick={() => onTrade({ symbol: h.symbol, price: h.price, side: 'SELL' })}>Sell</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export function Portfolio() {
  const resource = useResource('/portfolio');
  const run = useAction();
  const { toast } = useApp();
  const [adding, setAdding] = useAddParam();
  const [trade, setTrade] = useState(null);
  const [repricing, setRepricing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [all, setAll] = useState(false);

  const file = useRef(null);
  const importFile = async (event) => {
    const [chosen] = event.target.files;
    event.target.value = '';
    if (!chosen) return;
    const csv = await chosen.text();
    await run(async () => {
      const { imported } = await api.post('/portfolio/import', { csv });
      toast(`Imported ${imported} trades`);
    });
  };

  const exportTrades = (trades) => download('finiq-trades.csv',
    toCsv([['date', 'side', 'symbol', 'quantity', 'price_inr'], ...trades.map((t) => [t.day, t.side, t.symbol, t.quantity, t.price])]), 'text/csv');

  return (
    <>
      <PageHead title="Portfolio" note="Every position is calculated from your trades at average cost.">
        <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={importFile} />
        <button className="btn" onClick={() => file.current.click()} title="Broker trade book or FinIQ export: symbol, date, side, quantity, price">
          <Icon name="upload" />Import trades
        </button>
        <button className="btn btn-primary" onClick={() => setTrade({})}><Icon name="plus" />Record trade</button>
      </PageHead>
      <Loading resource={resource}>
        {({ holdings, totals, allocation, trades }) => !trades.length ? (
          <Panel><Empty title="Your portfolio is empty" action={<button className="btn btn-primary" onClick={() => setTrade({})}>Record your first trade</button>}>
            Add a purchase and FinIQ works out the value, gain and allocation.
          </Empty></Panel>
        ) : (
          <div className="stack">
            <dl className="stat-row">
              <div><dt>Market value</dt><dd><Money value={totals.value} style="compact" /></dd></div>
              <div><dt>Invested</dt><dd><Money value={totals.invested} style="compact" /></dd></div>
              <div><dt>Unrealised gain</dt><dd className={tone(totals.gain)}><Money value={totals.gain} style="compact" signed /></dd></div>
              <div><dt>Realised gain</dt><dd className={tone(totals.realised)}><Money value={totals.realised} style="compact" signed /></dd></div>
              <div><dt>Return a year (XIRR)</dt><dd className={tone(totals.xirr)}>{totals.xirr == null ? '–' : percent(totals.xirr)}</dd></div>
            </dl>
            <Holdings holdings={holdings} onTrade={setTrade} onReprice={setRepricing} />
            <div className="grid-side">
              <Panel title="Trades" action={<button className="btn btn-small" onClick={() => exportTrades(trades)}><Icon name="download" size={14} />Export CSV</button>}>
                <div className="table-wrap">
                  <table className="trades-table">
                    <thead><tr><th>Date</th><th>Trade</th><th className="num">Price</th><th className="num">Total</th><th><span className="sr-only">Delete</span></th></tr></thead>
                    <tbody>
                      {trades.slice(0, all ? undefined : 8).map((t) => (
                        <tr key={t.id}>
                          <td>{fullDay(t.day)}</td>
                          <td><span className={`tag ${t.side === 'BUY' ? '' : 'tag-bad'}`}>{t.side === 'BUY' ? 'Bought' : 'Sold'}</span> {+t.quantity.toFixed(6)} {t.symbol}</td>
                          <td className="num"><Money value={t.price} /></td>
                          <td className="num"><Money value={t.price * t.quantity} /></td>
                          <td className="num"><button className="btn btn-quiet btn-icon btn-small" aria-label={`Delete ${t.symbol} trade of ${fullDay(t.day)}`} onClick={() => setRemoving(t)}><Icon name="trash" size={15} /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {trades.length > 8 && <button className="btn btn-quiet" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${trades.length}`}</button>}
              </Panel>
              <Panel title="Allocation"><Allocation allocation={allocation} /></Panel>
            </div>
          </div>
        )}
      </Loading>
      {(trade || adding) && <TradeDialog initial={trade ?? {}} onClose={() => { setTrade(null); setAdding(false); }} />}
      {repricing && <RepriceDialog holding={repricing} onClose={() => setRepricing(null)} />}
      {removing && <Confirm title="Delete this trade?" confirmLabel="Delete trade" onClose={() => setRemoving(null)}
        message={`${removing.symbol} on ${fullDay(removing.day)}. Your holdings are recalculated without it.`}
        onConfirm={() => run(() => api.delete(`/portfolio/trades/${removing.id}`), 'Trade deleted')} />}
    </>
  );
}
