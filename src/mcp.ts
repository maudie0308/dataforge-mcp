import { fileURLToPath } from 'node:url';
import express, { type ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { actions, descriptions, InputError, schemas, type Action } from './schemas.js';
import { execute } from './execute.js';

const info = { name: 'dataforge-mcp', version: '1.0.0' };
function message(error: unknown) {
  if (error instanceof ZodError)
    return error.issues
      .slice(0, 4)
      .map((i) => i.path.join('.') + ' ' + i.message)
      .join(', ');
  if (error instanceof InputError) return error.message;
  console.error('DataForge failed', error);
  return 'Unable to complete request';
}
export function createMcpServer(requestId?: string) {
  const server = new McpServer(info);
  for (const name of actions) {
    server.registerTool(
      name,
      { description: descriptions[name], inputSchema: schemas[name] },
      async (args: unknown) => {
        try {
          const result = await execute(name, args, { requestId });
          return {
            content: [{ type: 'text' as const, text: JSON.stringify(result) }],
            structuredContent: result,
          };
        } catch (error) {
          return { isError: true, content: [{ type: 'text' as const, text: message(error) }] };
        }
      },
    );
  }
  return server;
}
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.get(['/', '/health'], (_req, res) => {
    res.json({ status: 'ok', server: info.name, version: info.version, tools: actions });
  });
  app.get('/openapi.json', (_req, res) =>
    res.sendFile(fileURLToPath(new URL('../.actor/openapi.json', import.meta.url)), {
      dotfiles: 'allow',
    }),
  );
  app.use(express.json({ limit: '16mb' }));
  app.post('/api/tools/:toolName', async (req, res) => {
    const name = req.params.toolName as Action;
    if (!actions.includes(name)) {
      res.status(404).json({ error: 'Unknown tool' });
      return;
    }
    res.json(await execute(name, req.body, { requestId: req.get('X-Actor-Request-ID') }));
  });
  app.all('/mcp', async (req, res) => {
    if (!['POST', 'GET', 'DELETE'].includes(req.method)) {
      res.sendStatus(405);
      return;
    }
    const server = createMcpServer(req.get('X-Actor-Request-ID'));
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.once('close', () => {
      void server.close().catch(console.warn);
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  const handler: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (error.status === 413) {
      res.status(413).json({ error: 'Input exceeds 16 MB' });
      return;
    }
    if (error.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON' });
      return;
    }
    res
      .status(error instanceof InputError || error instanceof ZodError ? 400 : 500)
      .json({ error: message(error) });
  };
  app.use(handler);
  return app;
}
