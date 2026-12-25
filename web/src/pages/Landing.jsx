import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useApp } from '../lib/context.jsx';
import { Link } from '../lib/router.jsx';
import { Brand } from '../components/Shell.jsx';
import { ThemeButton } from '../components/ui.jsx';
import { PILLARS, Rosette } from '../components/Rosette.jsx';

const TOUR = [
  ['overview', 'See the whole picture', 'Net worth counts what you own and what you owe. A health score shows which of five habits needs work, and the next three steps are listed in order of urgency.'],
  ['simulator', 'Practise with play money', 'Copy your finances into a practice world. Invest, set monthly plans, fund goals and live through booms, crashes and surprise bills. Your real records stay untouched.'],
  ['explore', 'Compare before you choose', 'Put indexes, ETFs, baskets and companies from India and the United States side by side: growth, yearly swing and worst fall.'],
];

const FEATURES = [
  ['Portfolio', 'Positions, gains and XIRR worked out from your trades. Import a broker’s trade file.'],
  ['Cashflow', 'Budgets, income, repeating entries and CSV import.'],
  ['Goals', 'What to set aside each month to arrive on time.'],
  ['Calculators', 'Loan EMI, debt payoff order, SIP, fees, inflation and independence.'],
  ['Advisor', 'Ask about your own figures, with or without an AI key.'],
  ['Learn', 'Short guides and a glossary in plain language.'],
];

const FAQ = [
  ['Where is my data?', 'In one SQLite file on the server you run. Passwords are hashed with scrypt, and you can export or delete everything yourself. Optional AI services, if switched on, receive the figures needed to answer your question.'],
  ['Do I link a bank account?', 'No. You enter balances, trades and expenses yourself, or import them from CSV files.'],
  ['Are the prices real?', 'When the server can reach Yahoo Finance’s public feed for shares and funds, and CoinGecko for crypto, you see market prices, possibly delayed. Otherwise FinIQ shows sample figures and labels them.'],
  ['Can the simulator lose my money?', 'No. It works on a copy and places no real orders. Its future prices are invented by a model and predict nothing.'],
  ['Is this financial advice?', 'No. Suggestions follow general rules of thumb. A registered adviser can weigh your full circumstances.'],
];

/** A real screenshot, swapped to match the theme. */
function Shot({ name, alt }) {
  return (
    <figure className="shot">
      <img className="shot-light" src={`/shots/${name}-light.png`} alt={alt} width="1200" height="800" loading="lazy" />
      <img className="shot-dark" src={`/shots/${name}-dark.png`} alt={alt} width="1200" height="800" loading="lazy" />
    </figure>
  );
}

function Demo() {
  const [pillars, setPillars] = useState({ savings: 72, cushion: 45, spread: 80, progress: 38, debt: 90 });
  const [focus, setFocus] = useState(null);
  const score = Math.round(Object.values(pillars).reduce((a, b) => a + b, 0) / 5);
  return (
    <div className="demo">
      <Rosette pillars={pillars} score={score} focus={focus} size={380} />
      <div className="demo-sliders">
        <p className="muted">This seal is drawn from your health score. Move a slider and watch its ring change.</p>
        {Object.entries(PILLARS).map(([key, p]) => (
          <label key={key} className="slider">
            <span>{p.name}<strong>{pillars[key]}</strong></span>
            <input type="range" min="0" max="100" value={pillars[key]} onFocus={() => setFocus(key)} onBlur={() => setFocus(null)}
              onPointerEnter={() => setFocus(key)} onPointerLeave={() => setFocus(null)}
              onChange={(e) => setPillars((v) => ({ ...v, [key]: Number(e.target.value) }))} />
          </label>
        ))}
      </div>
    </div>
  );
}

export function Landing() {
  const { user, server, signIn, toast } = useApp();
  useEffect(() => { document.title = 'FinIQ: your private money ledger'; }, []);
  const demo = () => api.post('/auth/demo').then(signIn).catch((e) => toast(e.message, 'error'));
  const jump = (id) => () => document.getElementById(id).scrollIntoView();

  return (
    <div className="landing">
      <header className="landing-nav">
        <Brand />
        <nav aria-label="Sections">
          <button className="btn btn-quiet" onClick={jump('tour')}>What it does</button>
          <button className="btn btn-quiet" onClick={jump('faq')}>Questions</button>
        </nav>
        <ThemeButton />
        {user ? <Link className="btn btn-primary" to="/overview">Open my ledger</Link> : <Link className="btn" to="/signin">Sign in</Link>}
      </header>

      <main>
        <section className="landing-hero">
          <div>
            <h1>Know your money. Try before you invest.</h1>
            <p>FinIQ brings tracking, planning, market comparison and a practice simulator into one private app that runs on your own server.</p>
            <div className="cta">
              <Link className="btn btn-primary btn-large" to="/register">Create an account</Link>
              {server.demo && <button className="btn btn-large" onClick={demo}>Explore with sample data</button>}
            </div>
          </div>
          <Demo />
        </section>

        <section id="tour" className="landing-section">
          {TOUR.map(([name, title, text]) => (
            <div key={name} className="tour">
              <div><h2>{title}</h2><p>{text}</p></div>
              <Shot name={name} alt={`The ${name} screen of FinIQ`} />
            </div>
          ))}
        </section>

        <section className="landing-section">
          <h2>Also in the box</h2>
          <ul className="feature-grid">
            {FEATURES.map(([name, text]) => <li key={name}><h3 className="serif">{name}</h3><p className="muted">{text}</p></li>)}
          </ul>
        </section>

        <section className="landing-section landing-close">
          <h2>Start with what you have</h2>
          <p className="muted">Four short steps set up your ledger.</p>
          <Link className="btn btn-primary btn-large" to="/register">Create an account</Link>
        </section>

        <section id="faq" className="landing-section">
          <h2>Questions</h2>
          <div className="faq">
            {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
          </div>
        </section>
      </main>
      <footer className="landing-foot"><Brand /><p className="muted">General information, not regulated financial advice.</p></footer>
    </div>
  );
}
