import { Hono } from 'hono';

const app = new Hono();

app.get('/api/health', (context) =>
  context.json({ ok: true, service: 'unknow-api' }),
);

app.notFound((context) => context.json({ error: 'Not found' }, 404));

export default app;
