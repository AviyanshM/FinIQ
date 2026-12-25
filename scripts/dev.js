// Rebuilds the web app on change and restarts the API on change, in one terminal.
import { spawn, spawnSync } from 'node:child_process';

// Build once first so the server finds the web app when it starts.
spawnSync(process.execPath, ['scripts/build.js'], { stdio: 'inherit' });

const run = (...args) => spawn(process.execPath, args, { stdio: 'inherit', env: { DEMO_MODE: 'true', ...process.env } });
const children = [
  run('scripts/build.js', '--watch'),
  run('--disable-warning=ExperimentalWarning', '--watch-path=server', '--watch-path=shared', 'server/index.js'),
];
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => children.forEach((c) => c.kill(signal)));
