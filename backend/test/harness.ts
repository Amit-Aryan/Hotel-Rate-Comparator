import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { Worker } from '@temporalio/worker';
import express, { type Express } from 'express';
import { createApiApp } from '../src/api/app.js';
import { TASK_QUEUE } from '../src/domain.js';
import { createSupplierApp } from '../src/suppliers/app.js';
import type { Behaviour, CityScenario } from '../src/suppliers/behaviours.js';
import { createActivities } from '../src/temporal/activities.js';

/** The real stack on random ports: Temporal dev server, worker, API and mock suppliers. */
export async function startHarness() {
  const cliPath = process.env.TEMPORAL_CLI_PATH;
  const env = await TestWorkflowEnvironment.createLocal(
    cliPath ? { server: { executable: { type: 'existing-path', path: cliPath } } } : undefined,
  );

  let scenario: CityScenario = { a: { kind: 'empty' }, b: { kind: 'empty' } };
  let calls: string[] = [];
  let aborted: string[] = [];

  const suppliers = express();
  suppliers.use((req, res, next) => {
    calls.push(req.path);
    res.on('close', () => {
      if (!res.writableFinished) aborted.push(req.path);
    });
    next();
  });
  suppliers.use(createSupplierApp(() => scenario));

  const supplierServer = await listen(suppliers);
  const apiServer = await listen(createApiApp(env.client));

  const worker = await Worker.create({
    connection: env.nativeConnection,
    taskQueue: TASK_QUEUE,
    workflowsPath: fileURLToPath(new URL('../src/temporal/workflows.ts', import.meta.url)),
    activities: createActivities(urlOf(supplierServer)),
  });
  const workerRun = worker.run();

  return {
    client: env.client,
    apiUrl: urlOf(apiServer),
    /** Sets how the suppliers behave from now on, and forgets earlier calls. */
    use(a: Behaviour, b: Behaviour) {
      scenario = { a, b };
      calls = [];
      aborted = [];
    },
    callsTo: (path: string) => calls.filter((call) => call === path).length,
    /** Requests the activity gave up on before the supplier answered. */
    abortedCallsTo: (path: string) => aborted.filter((call) => call === path).length,
    async stop() {
      worker.shutdown();
      await workerRun;
      for (const server of [apiServer, supplierServer]) {
        server.closeAllConnections();
        server.close();
      }
      await env.teardown();
    },
  };
}

async function listen(app: Express): Promise<Server> {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

function urlOf(server: Server): string {
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
