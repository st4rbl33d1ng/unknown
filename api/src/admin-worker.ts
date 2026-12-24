import { Hono } from 'hono';
import { createAdminRouter } from './admin.js';

type Bindings = {
  DB: D1Database;
  IMAGES: R2Bucket;
  ADMIN_OWNER_EMAIL?: string;
};

const verifiedIdentities = new WeakMap<Request, string>();
const app = new Hono<{ Bindings: Bindings }>();
app.route(
  '/',
  createAdminRouter((request) => verifiedIdentities.get(request)),
);
app.notFound((context) => context.json({ error: 'Not found' }, 404));

function secureResponse(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('Strict-Transport-Security', 'max-age=31536000');
  headers.set('Cache-Control', 'no-store');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(
    request: Request,
    environment: Bindings,
    executionContext: ExecutionContext,
  ): Promise<Response> {
    const pathname = new URL(request.url).pathname;
    try {
      if (pathname === '/') {
        return secureResponse(
          Response.redirect(new URL('/admin', request.url), 302),
        );
      }
      if (
        pathname !== '/admin' &&
        pathname !== '/api/admin' &&
        !pathname.startsWith('/api/admin/')
      ) {
        return secureResponse(
          Response.json({ error: 'Not found' }, { status: 404 }),
        );
      }
      const identity = await executionContext.access?.getIdentity();
      if (!identity?.email) {
        return secureResponse(
          Response.json(
            { error: 'Se requiere una sesión de Cloudflare Access.' },
            { status: 403 },
          ),
        );
      }
      verifiedIdentities.set(request, identity.email);
      return secureResponse(
        await app.fetch(request, environment, executionContext),
      );
    } catch {
      return secureResponse(
        Response.json(
          { error: 'Error interno del servidor.' },
          { status: 500 },
        ),
      );
    }
  },
};
