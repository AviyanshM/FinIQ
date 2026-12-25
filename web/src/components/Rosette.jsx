/**
 * The health seal: an engraved guilloché like those on share certificates.
 * Each of the five rings is one pillar of the health score. A strong pillar
 * draws a deep, dense wave; a weak or unknown one stays almost a plain circle.
 */
export const PILLARS = {
  savings: { name: 'Savings rate', petals: 32, radius: 94, help: 'Share of income you keep. 40% or more scores 100.' },
  cushion: { name: 'Emergency cushion', petals: 26, radius: 81, help: 'Months of spending you could pay from cash and deposits. Nine months scores 100.' },
  spread: { name: 'Diversification', petals: 20, radius: 68, help: 'How many holdings and asset types share your money. About ten even holdings across four types scores 100.' },
  progress: { name: 'Goal progress', petals: 16, radius: 56, help: 'Average funding across your open goals.' },
  debt: { name: 'Debt load', petals: 12, radius: 44, help: 'Repayments against income, with a penalty for debt at 12% or more. No debt scores 100.' },
};

function ring({ radius, petals }, strength, phase) {
  const amplitude = 0.7 + (strength / 100) * 4.6;
  const steps = petals * 16;
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r = radius + amplitude * Math.sin(petals * a + phase);
    d += `${i ? 'L' : 'M'}${(r * Math.cos(a)).toFixed(2)},${(r * Math.sin(a)).toFixed(2)}`;
  }
  return `${d}Z`;
}

export function Rosette({ pillars, score, focus, size = 300 }) {
  return (
    <svg className="rosette" viewBox="-106 -106 212 212" width={size} height={size} role="img"
      aria-label={score == null ? 'Health score not available yet' : `Financial health score ${score} out of 100`}>
      {Object.entries(PILLARS).map(([key, spec]) => (
        <g key={key} fill="none" stroke="var(--accent)" strokeWidth="0.55"
          opacity={focus && focus !== key ? 0.15 : pillars[key] == null ? 0.35 : 1}>
          {[0, 1, 2].map((k) => <path key={k} d={ring(spec, pillars[key] ?? 0, (k * Math.PI * 2) / 3)} />)}
        </g>
      ))}
      <text y="9" textAnchor="middle" className="rosette-score">{score ?? '–'}</text>
      <text y="23" textAnchor="middle" className="rosette-caption">of 100</text>
    </svg>
  );
}
