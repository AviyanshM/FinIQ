import { useEffect } from 'react';
import { useApp } from './lib/context.jsx';
import { navigate, usePath } from './lib/router.jsx';
import { Shell } from './components/Shell.jsx';
import { Toasts } from './components/ui.jsx';
import { Landing } from './pages/Landing.jsx';
import { Auth } from './pages/Auth.jsx';
import { Overview } from './pages/Overview.jsx';
import { Portfolio } from './pages/Portfolio.jsx';
import { Cashflow } from './pages/Cashflow.jsx';
import { Goals } from './pages/Goals.jsx';
import { Forecast } from './pages/Forecast.jsx';
import { Advisor } from './pages/Advisor.jsx';
import { Alerts } from './pages/Alerts.jsx';
import { Settings } from './pages/Settings.jsx';
import { Admin } from './pages/Admin.jsx';
import { NetWorth } from './pages/NetWorth.jsx';
import { Plan } from './pages/Plan.jsx';
import { Explore } from './pages/Explore.jsx';
import { Simulator } from './pages/Simulator.jsx';
import { Learn } from './pages/Learn.jsx';
import { Calculators } from './pages/Calculators.jsx';

const PRIVATE = {
  '/overview': Overview, '/portfolio': Portfolio, '/cashflow': Cashflow, '/goals': Goals,
  '/forecast': Forecast, '/advisor': Advisor, '/alerts': Alerts, '/settings': Settings, '/admin': Admin,
  '/networth': NetWorth, '/plan': Plan, '/explore': Explore, '/simulator': Simulator, '/learn': Learn,
  '/calculators': Calculators,
};

function Redirect({ to }) {
  useEffect(() => navigate(to, { replace: true }), [to]);
  return null;
}

function Route() {
  const path = usePath();
  const { user, ready } = useApp();
  if (!ready) return <div className="boot" aria-label="Loading"><img src="/favicon.svg" alt="" width="48" /></div>;

  const Page = PRIVATE[path];
  if (Page) {
    if (!user) return <Redirect to="/signin" />;
    if (path === '/admin' && user.role !== 'ADMIN') return <Redirect to="/overview" />;
    return <Shell path={path}><Page /></Shell>;
  }
  if (path === '/signin' || path === '/register') {
    return user ? <Redirect to="/overview" /> : <Auth key={path} mode={path.slice(1)} />;
  }
  return path === '/' ? <Landing /> : <Redirect to="/" />;
}

export function App() {
  return (
    <>
      <Route />
      <Toasts />
    </>
  );
}
