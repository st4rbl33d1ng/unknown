import { Hono } from 'hono';

type Bindings = {
  DB: D1Database;
};

const app = new Hono<{ Bindings: Bindings }>();

app.get('/api/health', (context) =>
  context.json({ ok: true, service: 'unknow-api' }),
);

app.notFound((context) => context.json({ error: 'Not found' }, 404));

export default app;
