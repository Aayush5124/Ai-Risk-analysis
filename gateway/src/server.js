import { createApp } from './app.js';
import { config } from './config.js';
import { closeDb, connect, storeKind } from './db/index.js';

await connect();
const server = createApp().listen(config.port, () => {
  console.log(`Ankur gateway on http://localhost:${config.port}  (store: ${storeKind()}, inference: ${config.inferenceUrl})`);
});

const shutdown = async () => {
  server.close();
  await closeDb();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
