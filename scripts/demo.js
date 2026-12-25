// Starts the server with the one-click demo button enabled.
process.env.DEMO_MODE = 'true';
await import('../server/index.js');
