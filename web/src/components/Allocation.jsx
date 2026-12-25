import { ASSET_TYPES } from '../../../shared/constants.js';
import { Money } from '../lib/money.jsx';
import { Empty } from './ui.jsx';

// Colour follows the asset class, never its rank.
const COLORS = Object.fromEntries(Object.keys(ASSET_TYPES).map((k, i) => [k, `var(--series-${i + 1})`]));

export function Allocation({ allocation }) {
  const rows = Object.keys(ASSET_TYPES).filter((k) => allocation[k]);
  const total = rows.reduce((s, k) => s + allocation[k], 0);
  if (!total) return <Empty title="Nothing allocated">Record a trade to see your mix.</Empty>;
  return (
    <>
      <div className="allocation-bar" aria-hidden="true">
        {rows.map((k) => <span key={k} style={{ flexGrow: allocation[k], background: COLORS[k] }} />)}
      </div>
      <ul className="allocation-list">
        {rows.map((k) => (
          <li key={k}>
            <i className="swatch" style={{ background: COLORS[k] }} />
            <span>{ASSET_TYPES[k]}</span>
            <span className="push muted"><Money value={allocation[k]} style="compact" /></span>
            <strong>{((allocation[k] / total) * 100).toFixed(1)}%</strong>
          </li>
        ))}
      </ul>
    </>
  );
}
