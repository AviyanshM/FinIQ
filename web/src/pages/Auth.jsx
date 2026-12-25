import { api } from '../lib/api.js';
import { useApp } from '../lib/context.jsx';
import { Link } from '../lib/router.jsx';
import { Brand } from '../components/Shell.jsx';
import { Field, Form, Input, ThemeButton } from '../components/ui.jsx';
import { Rosette } from '../components/Rosette.jsx';

export function Auth({ mode }) {
  const { server, signIn, toast } = useApp();
  const registering = mode === 'register';
  const demo = () => api.post('/auth/demo').then(signIn).catch((e) => toast(e.message, 'error'));

  return (
    <div className="auth">
      <aside className="auth-art" aria-hidden="true">
        <Rosette pillars={{ savings: 85, cushion: 65, spread: 90, progress: 55 }} score={74} size={420} />
        <p className="serif">A quiet, private ledger for everything you own, owe yourself and spend.</p>
      </aside>
      <main className="auth-main">
        <header><Link to="/"><Brand /></Link><ThemeButton /></header>
        <div className="auth-box">
          <h1>{registering ? 'Open your ledger' : 'Welcome back'}</h1>
          {registering && !server.registration ? (
            <p>Registration is closed on this server. Ask its administrator for an account.</p>
          ) : (
            <Form submitLabel={registering ? 'Create account' : 'Sign in'}
              onSubmit={async (data) => signIn(await api.post(`/auth/${registering ? 'register' : 'login'}`, data))}>
              {registering && <Field label="Name"><Input name="name" autoComplete="name" required /></Field>}
              <Field label="Email"><Input name="email" type="email" autoComplete="email" required /></Field>
              <Field label="Password" hint={registering ? 'At least 10 characters.' : undefined}>
                <Input name="password" type="password" required minLength={registering ? 10 : undefined} autoComplete={registering ? 'new-password' : 'current-password'} />
              </Field>
              {registering && <Field label="Monthly income in rupees" hint="Optional. You can change this and your currency later."><Input name="monthlyIncome" type="number" min="0" step="any" /></Field>}
            </Form>
          )}
          {server.demo && <button className="btn btn-large" onClick={demo}>Explore with sample data</button>}
          <p className="muted">
            {registering ? <>Already have an account? <Link to="/signin">Sign in</Link></>
              : <>New here? <Link to="/register">Create an account</Link></>}
          </p>
        </div>
      </main>
    </div>
  );
}
