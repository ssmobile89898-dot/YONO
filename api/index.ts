import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../server.ts';

const app = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
