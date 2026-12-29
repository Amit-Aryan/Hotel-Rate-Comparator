import { Client, Connection } from '@temporalio/client';
import { config } from '../config.js';
import { createApiApp } from './app.js';

// Lazy, so the API starts without Temporal and answers 503 until it is reachable.
const connection = Connection.lazy({ address: config.temporalAddress });
const client = new Client({ connection, namespace: config.temporalNamespace });

createApiApp(client).listen(config.apiPort, (err) => {
  if (err) throw err;
  console.log(`API listening on http://localhost:${config.apiPort}`);
});
