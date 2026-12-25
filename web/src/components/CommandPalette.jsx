import { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/context.jsx';
import { navigate } from '../lib/router.jsx';

/** Keyboard-first way to reach every screen and common action (Ctrl or ⌘ + K). */
export function CommandPalette({ pages, onClose }) {
  const { theme, setTheme, privacy, setPrivacy, signOut } = useApp();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const ref = useRef(null);
  useEffect(() => {
    ref.current.showModal();
    return () => ref.current?.close();
  }, []);

  const go = (to) => () => navigate(to);
  const commands = [
    ['Add an expense', go('/cashflow?add')],
    ['Record a trade', go('/portfolio?add')],
    ['Create a goal', go('/goals?add')],
    ['Add a bank balance, card or loan', go('/networth')],
    ['Practise in the money simulator', go('/simulator')],
    ...pages.map(([to, name]) => [`Go to ${name}`, go(to)]),
    [`Use ${theme === 'dark' ? 'light' : 'dark'} theme`, () => setTheme(theme === 'dark' ? 'light' : 'dark')],
    ['Follow the system theme', () => setTheme('system')],
    [privacy ? 'Show amounts' : 'Hide amounts', () => setPrivacy(!privacy)],
    ['Sign out', signOut],
  ];
  const matches = commands.filter(([name]) => name.toLowerCase().includes(query.trim().toLowerCase()));

  const run = (command) => {
    onClose();
    command?.[1]();
  };
  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setIndex((i) => (i + step + matches.length) % (matches.length || 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      run(matches[index]);
    }
  };

  return (
    <dialog ref={ref} className="dialog palette" aria-label="Command menu"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => e.target === ref.current && onClose()}>
      <input autoFocus className="input" placeholder="Search actions and pages" value={query}
        role="combobox" aria-expanded="true" aria-controls="commands" aria-activedescendant={`command-${index}`}
        onChange={(e) => { setQuery(e.target.value); setIndex(0); }} onKeyDown={onKeyDown} />
      <ul id="commands" role="listbox">
        {matches.map(([name], i) => (
          <li key={name} id={`command-${i}`} role="option" aria-selected={i === index}
            ref={(el) => i === index && el?.scrollIntoView({ block: 'nearest' })}
            onPointerMove={() => setIndex(i)} onClick={() => run(matches[i])}>{name}</li>
        ))}
        {!matches.length && <li className="muted">Nothing matches “{query}”.</li>}
      </ul>
    </dialog>
  );
}
