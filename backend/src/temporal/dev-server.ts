// Runs a local Temporal server (gRPC on 7233, web UI on 8233) without a separate
// install: the SDK downloads the Temporal CLI on first use. Set TEMPORAL_CLI_PATH
// to use a CLI that is already on this machine.
import { TestWorkflowEnvironment } from '@temporalio/testing';

const cliPath = process.env.TEMPORAL_CLI_PATH;

const env = await TestWorkflowEnvironment.createLocal({
  server: {
    ip: '127.0.0.1',
    port: 7233,
    ui: true,
    ...(cliPath && { executable: { type: 'existing-path', path: cliPath } }),
  },
});
console.log('Temporal is ready on localhost:7233. Web UI: http://localhost:8233');

const keepAlive = setInterval(() => {}, 60_000);
const stop = async () => {
  clearInterval(keepAlive);
  await env.teardown();
  process.exit(0);
};
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
