import { useEffect, useRef, useState } from 'react';
import { useMoney } from '../lib/money.jsx';

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** Rounds an axis maximum up to 1, 2, 2.5 or 5 times a power of ten. */
function niceTicks(min, max, count = 4) {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * power >= raw) * power;
  const ticks = [];
  for (let v = Math.floor(min / step) * step; v < max + step; v += step) ticks.push(v);
  return ticks;
}

const PAD = { left: 62, right: 10, top: 10, bottom: 24 };

/**
 * Line chart with an optional filled first series, an optional range band,
 * crosshair tooltip and keyboard navigation.
 */
export function TrendChart({ data, series, band, x, label, height = 240, zero = false, summary, format, area = true }) {
  const money = useMoney();
  const show = (value, style) => (format ? format(value) : money.format(value, style));
  const amount = format ? undefined : 'money';
  const [ref, width] = useWidth();
  const [active, setActive] = useState(null);

  const values = data.flatMap((d) => [...series.map((s) => d[s.key]), ...(band ? [d[band.low], d[band.high]] : [])]);
  const ticks = niceTicks(zero ? 0 : Math.min(...values) * 0.97, Math.max(...values, 1));
  const [lo, hi] = [ticks[0], ticks.at(-1)];
  const inner = Math.max(1, width - PAD.left - PAD.right);
  const px = (i) => PAD.left + (data.length === 1 ? inner / 2 : (i / (data.length - 1)) * inner);
  const py = (v) => PAD.top + (1 - (v - lo) / (hi - lo || 1)) * (height - PAD.top - PAD.bottom);
  const line = (key) => data.map((d, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${py(d[key]).toFixed(1)}`).join('');
  const xEvery = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(inner / 90))));

  const pick = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left - PAD.left) / inner;
    setActive(Math.min(data.length - 1, Math.max(0, Math.round(ratio * (data.length - 1)))));
  };
  const key = (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setActive((i) => Math.min(data.length - 1, Math.max(0, (i ?? data.length - 1) + step)));
  };

  return (
    <div className="chart" ref={ref}>
      {width > 0 && (
        <svg height={height} role="img" aria-label={summary} tabIndex={0}
          onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setActive(null)} onKeyDown={key} onBlur={() => setActive(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={PAD.left} x2={width - PAD.right} y1={py(t)} y2={py(t)} />
              <text className={amount} x={PAD.left - 8} y={py(t) + 4} textAnchor="end">{show(t, 'compact')}</text>
            </g>
          ))}
          {data.map((d, i) => i % xEvery === 0 && (
            <text key={i} x={px(i)} y={height - 4} textAnchor={i === 0 ? 'start' : 'middle'}>{label(d[x])}</text>
          ))}
          {band && (
            <path fill="var(--series-1)" opacity="0.14"
              d={`${line(band.high)}${data.map((d, i) => `L${px(i)},${py(d[band.low])}`).reverse().join('')}Z`} />
          )}
          {series.map((s, n) => (
            <g key={s.key}>
              {n === 0 && !band && area && <path d={`${line(s.key)}L${px(data.length - 1)},${py(lo)}L${px(0)},${py(lo)}Z`} fill={s.color} opacity="0.1" />}
              <path d={line(s.key)} fill="none" stroke={s.color} strokeWidth="2" strokeDasharray={s.dashed ? '5 4' : undefined} />
            </g>
          ))}
          {active != null && (
            <g>
              <line x1={px(active)} x2={px(active)} y1={PAD.top} y2={height - PAD.bottom} stroke="var(--line-strong)" />
              {series.map((s) => <circle key={s.key} cx={px(active)} cy={py(data[active][s.key])} r="4" fill={s.color} stroke="var(--surface)" strokeWidth="2" />)}
            </g>
          )}
        </svg>
      )}
      {active != null && data[active] && (
        <div className="tooltip" style={{ left: Math.min(Math.max(0, px(active) - 70), width - 170) }}>
          <span className="muted">{label(data[active][x], true)}</span>
          {[...series, ...(band ? [{ key: band.high, name: band.highName }, { key: band.low, name: band.lowName }] : [])].map((s) => (
            <div key={s.key}>{s.name} <strong className={amount}>{show(data[active][s.key])}</strong></div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Single-series columns; the selected column is solid, the rest recede. */
export function Columns({ data, label, selected, onSelect, height = 180, summary }) {
  const money = useMoney();
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const max = Math.max(...data.map((d) => d.total), 1);
  const slot = width / data.length;
  const barWidth = Math.min(34, slot - 8);
  return (
    <div className="chart" ref={ref}>
      {width > 0 && (
        <svg height={height} role="group" aria-label={summary}>
          <line className="grid" x1="0" x2={width} y1={height - 22} y2={height - 22} />
          {data.map((d, i) => {
            const h = (d.total / max) * (height - 34);
            const left = i * slot + (slot - barWidth) / 2;
            const r = Math.min(4, h);
            return (
              <g key={d.month} tabIndex={0} role="button" aria-label={`${label(d.month)}: ${money.format(d.total)}`}
                style={{ cursor: 'pointer' }} onClick={() => onSelect?.(d.month)}
                onKeyDown={(e) => e.key === 'Enter' && onSelect?.(d.month)}
                onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
                <rect x={i * slot} y="0" width={slot} height={height} fill="transparent" />
                {h > 0 && (
                  <path fill="var(--series-1)" opacity={d.month === selected || hover === i ? 1 : 0.38}
                    d={`M${left},${height - 22}v${-(h - r)}q0,${-r} ${r},${-r}h${barWidth - 2 * r}q${r},0 ${r},${r}v${h - r}z`} />
                )}
                <text x={left + barWidth / 2} y={height - 6} textAnchor="middle">{label(d.month)}</text>
              </g>
            );
          })}
        </svg>
      )}
      {hover != null && data[hover] && (
        <div className="tooltip" style={{ left: Math.min(Math.max(0, hover * slot - 40), width - 140) }}>
          <span className="muted">{label(data[hover].month, true)}</span>
          <strong className="money">{money.format(data[hover].total)}</strong>
        </div>
      )}
    </div>
  );
}

export function Sparkline({ values, up }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${(i / (values.length - 1)) * 76 + 2},${24 - ((v - min) / range) * 20}`).join('');
  return (
    <svg width="80" height="28" aria-hidden="true">
      <path d={d} fill="none" stroke={up ? 'var(--good)' : 'var(--bad)'} strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
