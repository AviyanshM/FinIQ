import { useState } from 'react';
import { CLASS_NAMES, MIXES, QUESTIONS } from '../../../shared/advice.js';
import { BASKETS, BY_ID } from '../../../shared/catalog.js';
import { api } from '../lib/api.js';
import { useAction, useResource } from '../lib/context.jsx';
import { Link } from '../lib/router.jsx';
import { Loading, PageHead, Panel } from '../components/ui.jsx';
import { Steps } from '../components/Steps.jsx';

const IDEAS = {
  EQUITY: ['NIFTYBEES', 'JUNIORBEES', 'MON100'],
  DEBT: ['LIQUIDBEES'],
  GOLD: ['GOLDBEES'],
  CASH: ['LIQUIDBEES'],
};
const BASKET_FOR = { cautious: 'B_STEADY', balanced: 'B_ALLWEATHER', bold: 'B_GROWTH' };

function Quiz({ answers, onDone }) {
  const run = useAction();
  const [picked, setPicked] = useState(answers ?? {});
  const complete = QUESTIONS.every((q) => picked[q.id] != null);
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      if (await run(() => api.put('/plan', picked), 'Risk profile saved')) onDone();
    }}>
      {QUESTIONS.map((q) => (
        <fieldset key={q.id} className="question">
          <legend>{q.text}</legend>
          {q.options.map((option, i) => (
            <label key={option} className="choice">
              <input type="radio" name={q.id} checked={picked[q.id] === i} onChange={() => setPicked((p) => ({ ...p, [q.id]: i }))} />
              {option}
            </label>
          ))}
        </fieldset>
      ))}
      <button className="btn btn-primary" disabled={!complete}>Save answers</button>
    </form>
  );
}

function MixTable({ profile, mix }) {
  const target = MIXES[profile].mix;
  const classes = Object.keys(CLASS_NAMES).filter((k) => target[k] || mix?.[k]);
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Asset class</th><th className="num">You hold</th><th className="num">{MIXES[profile].name} mix</th></tr></thead>
        <tbody>
          {classes.map((k) => (
            <tr key={k}><td>{CLASS_NAMES[k]}</td><td className="num">{mix ? `${mix[k] ?? 0}%` : '–'}</td><td className="num">{target[k] ?? 0}%</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Places({ profile }) {
  const target = MIXES[profile].mix;
  const basket = BASKETS.find((b) => b.id === BASKET_FOR[profile]);
  return (
    <Panel title="Places to look" note="Examples that fit each part of the mix, to research rather than to buy on sight.">
      <ul className="feed">
        {Object.entries(target).map(([cls]) => (
          <li key={cls}>
            <span className="grow">{CLASS_NAMES[cls]}<span className="cell-sub block">{IDEAS[cls].map((id) => BY_ID[id].name).join(', ')}</span></span>
          </li>
        ))}
        <li>
          <span className="grow">{basket.name} basket<span className="cell-sub block">{basket.about}</span></span>
          <Link className="btn btn-small" to="/explore?view=BASKET">Compare</Link>
        </li>
      </ul>
    </Panel>
  );
}

export function Plan() {
  const resource = useResource('/plan');
  const [retake, setRetake] = useState(false);
  return (
    <>
      <PageHead title="Next steps" note="Suggestions drawn from your own figures, most urgent first." />
      <Loading resource={resource}>
        {({ steps, profile, mix, answers }) => (
          <div className="stack">
            <div className="grid-2">
              <Panel title="What to do now"><Steps steps={steps} /></Panel>
              {!profile || retake ? (
                <Panel title="How much risk suits you" note="Four questions.">
                  <Quiz answers={answers} onDone={() => setRetake(false)} />
                </Panel>
              ) : (
                <Panel title={`You look like a ${MIXES[profile].name.toLowerCase()} investor`} note={MIXES[profile].note}
                  action={<button className="btn btn-small" onClick={() => setRetake(true)}>Retake</button>}>
                  <MixTable profile={profile} mix={mix} />
                </Panel>
              )}
            </div>
            {profile && <Places profile={profile} />}
            <p className="fineprint">These are general rules of thumb, not personal advice from a registered adviser. Check fees, tax and suitability before you invest.</p>
          </div>
        )}
      </Loading>
    </>
  );
}
