import * as esbuild from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';

const watch = process.argv.includes('--watch');

if (!watch) await rm('web/dist', { recursive: true, force: true });
await mkdir('web/dist', { recursive: true });
await cp('web/public', 'web/dist', { recursive: true });
await cp('web/index.html', 'web/dist/index.html');

const options = {
  entryPoints: { app: 'web/src/main.jsx', styles: 'web/src/styles/index.css' },
  outdir: 'web/dist',
  bundle: true,
  format: 'esm',
  target: 'es2022',
  jsx: 'automatic',
  minify: !watch,
  sourcemap: watch,
  define: { 'process.env.NODE_ENV': watch ? '"development"' : '"production"' },
  logLevel: 'info',
};

if (watch) await (await esbuild.context(options)).watch();
else await esbuild.build(options);
