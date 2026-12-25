import { Link } from '../lib/router.jsx';
import { Empty } from './ui.jsx';

/** Suggestions in order of urgency; numbered because the order matters. */
export function Steps({ steps }) {
  if (!steps.length) return <Empty title="Nothing urgent">Keep your balances current and look again next month.</Empty>;
  return (
    <ol className="steps">
      {steps.map((s) => (
        <li key={s.id}>
          <Link to={s.to}><strong>{s.title}</strong><span className="muted">{s.why}</span></Link>
        </li>
      ))}
    </ol>
  );
}
