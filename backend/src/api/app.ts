import { randomUUID } from 'node:crypto';
import {
  ApplicationFailure,
  CancelledFailure,
  TimeoutFailure,
  WorkflowFailedError,
  type Client,
  type WorkflowHandle,
} from '@temporalio/client';
import express, { type NextFunction, type Request, type Response } from 'express';
import { ALL_SUPPLIERS_FAILED, TASK_QUEUE } from '../domain.js';
import type { searchHotelsWorkflow } from '../temporal/workflows.js';
import { isPastDate, parseSearchQuery } from '../validation.js';

const START_DEADLINE_MS = 5_000;

export function createApiApp(client: Client, taskQueue = TASK_QUEUE) {
  const app = express();
  app.use(express.json());

  app.post('/api/search-hotels', async (req, res) => {
    const parsed = parseSearchQuery(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    if (isPastDate(parsed.query.checkIn)) {
      res.status(400).json({ error: 'Check-in cannot be in the past' });
      return;
    }

    // If the browser goes away (Cancel button, closed tab), stop the workflow too.
    let clientGone = false;
    let handle: WorkflowHandle<typeof searchHotelsWorkflow> | undefined;
    const cancelWorkflow = () =>
      handle?.cancel().catch((err) => console.error('Could not cancel workflow', handle?.workflowId, err));
    res.on('close', () => {
      if (res.writableFinished) return;
      clientGone = true;
      void cancelWorkflow();
    });

    try {
      handle = await client.withDeadline(Date.now() + START_DEADLINE_MS, () =>
        client.workflow.start<typeof searchHotelsWorkflow>('searchHotelsWorkflow', {
          taskQueue,
          workflowId: `hotel-search-${randomUUID()}`,
          args: [parsed.query],
          // Ends the search with an error if, for example, no worker is running.
          workflowExecutionTimeout: '30s',
        }),
      );
    } catch (err) {
      console.error('Could not start workflow', err);
      res.status(503).json({ error: 'The search service is unavailable. Please try again shortly.' });
      return;
    }
    if (clientGone) void cancelWorkflow();

    try {
      res.json(await handle.result());
    } catch (err) {
      if (clientGone) return;
      const { status, error } = describeFailure(err);
      if (status === 500) console.error('Search failed', handle.workflowId, err);
      res.status(status).json({ error });
    }
  });

  // Express's default error page is HTML; the client expects JSON.
  app.use((err: { status?: number }, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    const badRequest = err.status !== undefined && err.status >= 400 && err.status < 500;
    if (!badRequest) console.error(err);
    res.status(badRequest ? err.status! : 500).json({ error: badRequest ? 'Invalid request' : 'Something went wrong' });
  });

  return app;
}

function describeFailure(err: unknown): { status: number; error: string } {
  const cause = err instanceof WorkflowFailedError ? err.cause : undefined;
  if (cause instanceof ApplicationFailure && cause.type === ALL_SUPPLIERS_FAILED) {
    return { status: 502, error: 'Both suppliers are unavailable right now. Please try again.' };
  }
  if (cause instanceof TimeoutFailure) {
    return { status: 504, error: 'The search took too long. Please try again.' };
  }
  if (cause instanceof CancelledFailure) {
    return { status: 409, error: 'The search was cancelled.' };
  }
  return { status: 500, error: 'Something went wrong. Please try again.' };
}
