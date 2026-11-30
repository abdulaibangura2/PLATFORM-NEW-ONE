import { useState } from 'react';
type Point = { month: string; value: number };
const defaultData: Point[] = [];
export function GrowthChart({
  data = defaultData,
  loading = false,
  unavailable = false
}: {
  data?: typeof defaultData;
  loading?: boolean;
  unavailable?: boolean;
}) {
  const [range, setRange] = useState<6 | 12>(12),
    [active, setActive] = useState<number | null>(null);
  const points = data.slice(-range);
  const w = 680,
    h = 300,
    left = 39,
    right = 20,
    top = 19,
    bottom = 43;
  const innerW = w - left - right,
    innerH = h - top - bottom;
  const x = (i: number) => left + i * innerW / Math.max(1, points.length - 1),
    y = (value: number) => top + innerH * (1 - value / Math.max(4, ...points.map(p => p.value)));
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(p.value)}`).join(' ');
  const area = `${line} L ${x(points.length - 1)} ${top + innerH} L ${left} ${top + innerH} Z`;
  return <section className="panel growth-panel" aria-labelledby="growth-title"><header className="panel-header"><h2 id="growth-title">Platform Activity</h2><div className="range-switch" role="group" aria-label="Chart time range">{([6, 12] as const).map(value => <button key={value} aria-pressed={range === value} className={range === value ? 'selected' : ''} onClick={() => {
          setRange(value);
          setActive(null);
        }}>{value}M</button>)}</div></header><div className="chart-wrap" aria-busy={loading}>{loading || unavailable ? <p className="loading-text" role="status">{loading ? 'Loading platform activity?' : 'Platform activity unavailable.'}</p> : <><svg viewBox={`0 0 ${w} ${h}`} role="group" aria-label={`Platform activity, last ${range} months. ${points.map(p => `${p.month}: ${p.value}`).join(', ')}`}><defs><linearGradient id="growth-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#61C78E" stopOpacity="0.30" /><stop offset="100%" stopColor="#E4F5EB" stopOpacity="0.12" /></linearGradient></defs>{[0, 1, 2, 3, 4].map(step => step * Math.max(4, ...points.map(p => p.value)) / 4).map(value => <g key={value}><line x1={left} x2={w - right} y1={y(value)} y2={y(value)} stroke="#f0f3fa" strokeDasharray="3 6" /><text x={left - 15} y={y(value) + 4} textAnchor="end" className="axis-label">{value}</text></g>)}<path d={area} fill="url(#growth-fill)" /><path d={line} fill="none" stroke="#25A86A" strokeWidth="2.4" strokeLinejoin="round" />{active !== null && <line x1={x(active)} x2={x(active)} y1={top} y2={top + innerH} stroke="#61C78E" strokeDasharray="4 5" />}{points.map((p, i) => <g key={p.month}><text x={x(i)} y={h - 15} textAnchor="middle" className="axis-label">{p.month}</text><circle cx={x(i)} cy={y(p.value)} r={active === i ? 6 : 4} fill="#25A86A" stroke="white" strokeWidth="1.5" tabIndex={0} role="button" aria-label={`${p.month}, events ${p.value}`} onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} onClick={() => setActive(active === i ? null : i)} onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              setActive(active === i ? null : i);
            }
          }} /></g>)}</svg>{active !== null && <div className="chart-tooltip" role="status"><span>{points[active].month}</span><strong>{points[active].value} events</strong></div>}</>}</div></section>;
}
