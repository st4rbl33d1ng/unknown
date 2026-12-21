# Revisión de seguridad — Fase 9

Comprobaciones locales y de producción realizadas el 2026-12-20. Aún falta una revisión ofensiva completa y una comprobación en móvil; esta lista no sustituye una auditoría independiente.

## Pruebas ejecutadas

| Prueba                                                                        | Resultado                                                                                                                         |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Pedir un post directamente sin token                                          | 401; el contenido no se devuelve y la respuesta incluye `no-store`.                                                               |
| Consultar el índice público                                                   | 200; devuelve títulos y preguntas, sin Markdown. La página estática tampoco incorpora cuerpos de posts.                           |
| Enviar una respuesta incorrecta y un slug inexistente                         | Ambos responden 401 con el mismo cuerpo.                                                                                          |
| Enviar un cuerpo de escritura superior a 128 KB, incluso sin `Content-Length` | 413.                                                                                                                              |
| CORS de la API                                                                | El preflight permite `https://unknow-9ns.pages.dev`; otros orígenes quedan fuera de la lista.                                     |
| Cabeceras del Worker                                                          | Incluye `nosniff`, `DENY`, HSTS, `no-referrer`, `Permissions-Policy` y `no-store` para la API.                                    |
| CSP y caché del panel                                                         | CSP estricta con nonce aleatorio, `default-src 'none'`, `frame-ancestors 'none'` y `no-store`.                                    |
| Rutas de administración sin identidad de Access                               | `/admin` y `/api/admin/posts` responden 403 en producción. El cierre funciona; falta configurar y verificar la política de dueño. |
| Controles de entrada del admin                                                | Slugs de etiqueta inválidos se rechazan; claves de imagen limitadas a 512 caracteres y extensiones jpg/png/webp.                  |
| CSP del sitio público                                                         | Los módulos de lectura se sirven como archivos JS del mismo origen; la página no necesita `unsafe-inline` para scripts.           |
| Flujo público en navegador                                                    | El índice carga los tres títulos y al pulsar uno aparece su pregunta. No se abrió un post sin llave.                              |

## Estado y pendientes

- Cloudflare Pages está publicado en `https://unknow-9ns.pages.dev`. El workflow `Deploy to Cloudflare Pages` terminó correctamente y publica en cada push a `main`.
- El widget Turnstile permite ahora los hosts `st4rbl33d1ng.github.io` y `unknow-9ns.pages.dev`.
- El dueño activó Zero Trust. La comprobación de producción del 2026-12-21 confirmó que `/admin` y `/api/admin/posts` continúan cerradas con 403; falta configurar/verificar una política de Access para el correo del dueño y comprobar el panel con sesión.
- La comprobación de producción del 2026-12-21 devolvió 200 para `/api/health` y `/api/posts`, y 401 sin contenido protegido para un post y sus comentarios sin token. `/api/images/test` devuelve 404; la entrega de imágenes de la Fase 10.1 aún no está implementada.
- `npm audit --omit=dev` informó cero vulnerabilidades en dependencias de producción. `npm run check` pasó (compilación, tipos, lint y formato).
- Falta ejecutar la revisión ofensiva completa (bypass de llave, XSS en el navegador y navegación directa por ID) y revisar la experiencia en móvil. La Fase 9 no se marca como aceptada hasta completar esos puntos.
- La Fase 10 también requiere pruebas automáticas específicas de API, Lighthouse y revisión manual en móvil; `npm run check` valida compilación, tipos, lint y formato, pero no sustituye esas pruebas de aceptación.
- La Fase 10.1 sigue pendiente: no existe aún el binding/endpoint de carga privada de R2 ni el flujo de respaldo semanal a un repositorio privado.

## Actualización de verificación — 2026-12-21

- `npm run check`: pasó (build estático, TypeScript, ESLint y Prettier).
- `npm audit --omit=dev`: cero vulnerabilidades de producción.
- Worker local: `/api/posts` devolvió únicamente slug, título, pregunta, etiquetas y estado de desbloqueo; `/api/rss` devolvió 200 y `application/rss+xml`, sin Markdown.
- El RSS y la búsqueda de títulos/etiquetas están implementados localmente, pero todavía no se han desplegado.
- Intento de configuración de Access detenido antes de guardar: no hay evidencia de que Cloudflare acepte la forma de los destinos con rutas; no se aplicó una regla que pueda abarcar el Worker completo.
- R2 y respaldo semanal siguen bloqueados por permisos. No se probaron flujos inexistentes.
