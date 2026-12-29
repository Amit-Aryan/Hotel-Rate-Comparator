import { fileURLToPath } from 'node:url';
import { NativeConnection, Worker } from '@temporalio/worker';
import { config } from '../config.js';
import { TASK_QUEUE } from '../domain.js';
import { createActivities } from './activities.js';

const CONNECT_ATTEMPTS = 60;

/** `npm run dev` starts everything at once, so the Temporal server may not be up yet. */
async function connect(): Promise<NativeConnection> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await NativeConnection.connect({ address: config.temporalAddress });
    } catch (err) {
      if (attempt >= CONNECT_ATTEMPTS) throw err;
      if (attempt === 1) console.log(`Waiting for Temporal at ${config.temporalAddress}...`);
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
}

const connection = await connect();
try {
  const worker = await Worker.create({
    connection,
    namespace: config.temporalNamespace,
    taskQueue: TASK_QUEUE,
    workflowsPath: fileURLToPath(new URL('./workflows.ts', import.meta.url)),
    activities: createActivities(config.supplierBaseUrl),
  });
  await worker.run();
} finally {
  await connection.close();
}
