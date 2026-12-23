import { createMiddleware } from 'hono/factory';

export const MAX_API_BODY_BYTES = 128_000;
export const MAX_IMAGE_REQUEST_BYTES = 4_100_000;

function isImageUploadPath(pathname: string): boolean {
  try {
    return decodeURIComponent(pathname) === '/api/admin/images/upload';
  } catch {
    return pathname === '/api/admin/images/upload';
  }
}

export function maxRequestBodyBytes(pathname: string): number {
  return isImageUploadPath(pathname)
    ? MAX_IMAGE_REQUEST_BYTES
    : MAX_API_BODY_BYTES;
}

export const requestLimit = createMiddleware(async (context, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(context.req.method)) {
    return next();
  }
  const pathname = new URL(context.req.url).pathname;
  const maxBytes = maxRequestBodyBytes(pathname);
  const contentLength = context.req.header('Content-Length');
  if (contentLength !== undefined) {
    if (!/^\d+$/.test(contentLength)) {
      return context.json({ error: 'Content-Length inválido.' }, 400);
    }
    if (Number(contentLength) > maxBytes) {
      return context.json({ error: 'Solicitud demasiado grande.' }, 413);
    }
  }
  const body = context.req.raw.clone().body;
  if (body) {
    const reader = body.getReader();
    let totalBytes = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      totalBytes += chunk.value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return context.json({ error: 'Solicitud demasiado grande.' }, 413);
      }
    }
  }
  return next();
});
