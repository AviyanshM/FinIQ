import { useEffect, useState } from 'react';
import { useApp, useResource } from '../lib/context.jsx';
import { Link } from '../lib/router.jsx';
import { Icon } from './icons.jsx';
import { ThemeButton, Dialog } from './ui.jsx';
import { CommandPalette } from './CommandPalette.jsx';

const GROUPS = [
  ['Your money', [
    ['/overview', 'Overview', 'overview'],
    ['/networth', 'Net worth', 'networth'],
    ['/cashflow', 'Cashflow', 'cashflow'],
    ['/portfolio', 'Portfolio', 'portfolio'],
    ['/goals', 'Goals', 'goals'],
  ]],
  ['Plan ahead', [
    ['/plan', 'Next steps', 'plan'],
    ['/forecast', 'Forecast', 'forecast'],
    ['/calculators', 'Calculators', 'calculators'],
    ['/advisor', 'Advisor', 'advisor'],
  ]],
  ['Explore', [
    ['/explore', 'Compare markets', 'explore'],
    ['/simulator', 'Simulator', 'simulator'],
    ['/learn', 'Learn', 'learn'],
  ]],
  ['Account', [
    ['/alerts', 'Alerts', 'alerts'],
    ['/settings', 'Settings', 'settings'],
  ]],
];
const TABS = ['/overview', '/cashflow', '/portfolio', '/goals'];

export const Brand = () => (
  <span className="brand"><img src="/favicon.svg" alt="" width="28" height="28" />FinIQ</span>
);

export function Shell({ path, children }) {
  const { user, privacy, setPrivacy, signOut } = useApp();
  const [palette, setPalette] = useState(false);
  const [more, setMore] = useState(false);
  const unread = useResource('/alerts/unread').data?.count ?? 0;
  const groups = user.role === 'ADMIN'
    ? GROUPS.map(([title, items]) => [title, title === 'Account' ? [...items, ['/admin', 'Admin', 'admin']] : items])
    : GROUPS;
  const nav = groups.flatMap(([, items]) => items);

  useEffect(() => {
    const onKey = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPalette((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const item = ([to, name, icon]) => (
    <li key={to}>
      <Link to={to} aria-current={path === to ? 'page' : undefined} onClick={() => setMore(false)}>
        <Icon name={icon} /><span>{name}</span>
      </Link>
    </li>
  );

  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <nav className="rail" aria-label="Main">
        <Link to="/overview"><Brand /></Link>
        <div className="rail-groups">
          {groups.map(([title, items]) => (
            <div key={title}>
              <p className="rail-title">{title}</p>
              <ul>{items.map(item)}</ul>
            </div>
          ))}
        </div>
        <div className="rail-user">
          <span className="avatar" aria-hidden="true">{user.name[0].toUpperCase()}</span>
          <div><strong>{user.name}</strong><span className="muted">{user.email}</span></div>
          <button className="btn btn-quiet btn-icon" onClick={signOut} aria-label="Sign out" title="Sign out"><Icon name="logout" /></button>
        </div>
      </nav>

      <div className="content">
        <header className="topbar">
          <Link to="/overview" className="topbar-brand"><Brand /></Link>
          <button className="search" onClick={() => setPalette(true)}>
            <Icon name="search" size={16} /><span>Search actions and pages</span><kbd>Ctrl K</kbd>
          </button>
          <button className="btn btn-quiet btn-icon" onClick={() => setPrivacy(!privacy)} aria-pressed={privacy}
            aria-label={privacy ? 'Show amounts' : 'Hide amounts'} title={privacy ? 'Show amounts' : 'Hide amounts'}>
            <Icon name={privacy ? 'eyeOff' : 'eye'} />
          </button>
          <ThemeButton />
          <Link to="/alerts" className="btn btn-quiet btn-icon" aria-label={`Alerts, ${unread} unread`}>
            <Icon name="alerts" />{unread > 0 && <span className="badge">{unread > 9 ? '9+' : unread}</span>}
          </Link>
        </header>
        <main id="main" className="page">{children}</main>
      </div>

      <nav className="tabbar" aria-label="Main">
        <ul>
          {TABS.map((to) => item(nav.find(([path_]) => path_ === to)))}
          <li><button onClick={() => setMore(true)}><Icon name="more" /><span>More</span></button></li>
        </ul>
      </nav>

      {more && (
        <Dialog title="More" onClose={() => setMore(false)}>
          <ul className="more-list">{nav.filter(([to]) => !TABS.includes(to)).map(item)}</ul>
          <button className="btn" onClick={signOut}><Icon name="logout" />Sign out</button>
        </Dialog>
      )}
      {palette && <CommandPalette pages={nav} onClose={() => setPalette(false)} />}
    </div>
  );
}
