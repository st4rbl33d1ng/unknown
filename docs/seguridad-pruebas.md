# Revisión de seguridad — Fase 9

Comprobaciones locales y de producción realizadas el 2026-12-21. Esta lista documenta las pruebas ejecutadas; no sustituye una auditoría independiente.

## Pruebas ejecutadas

| Prueba                                                                        | Resultado                                                                                                                                                     |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pedir un post directamente sin token                                          | 401; el contenido no se devuelve y la respuesta incluye `no-store`.                                                                                           |
| Consultar el índice público                                                   | 200; devuelve slug, título, pregunta, etiquetas y estado de desbloqueo, nunca Markdown. En la última comprobación incluye tres títulos demo.                  |
| Enviar una respuesta incorrecta y un slug inexistente                         | Ambos responden 401 con el mismo cuerpo.                                                                                                                      |
| Enviar un cuerpo de escritura superior a 128 KB, incluso sin `Content-Length` | 413.                                                                                                                                                          |
| CORS de la API                                                                | El preflight permite `https://unknow-9ns.pages.dev`; otros orígenes quedan fuera de la lista.                                                                 |
| Cabeceras del Worker                                                          | Incluye `nosniff`, `DENY`, HSTS, `no-referrer`, `Permissions-Policy` y `no-store` para la API.                                                                |
| CSP y caché del panel                                                         | CSP estricta con nonce aleatorio, `default-src 'none'`, `frame-ancestors 'none'` y `no-store`.                                                                |
| Rutas de administración sin sesión de Access                                  | En el Worker `unknow-admin`, `/admin` y `/api/admin/posts` redirigen a Access (302). Con la sesión del dueño, el panel carga publicaciones y secciones admin. |
| Controles de entrada del admin                                                | Slugs de etiqueta inválidos se rechazan; claves de imagen limitadas a 512 caracteres y extensiones jpg/png/webp.                                              |
| CSP del sitio público                                                         | Los módulos de lectura se sirven como archivos JS del mismo origen; la página no necesita `unsafe-inline` para scripts.                                       |
| Flujo público en navegador                                                    | El índice carga los tres títulos y al pulsar uno aparece su pregunta. No se abrió un post sin llave.                                                          |

## Estado y pendientes

- Cloudflare Pages está publicado en `https://unknow-9ns.pages.dev`. El workflow `Deploy to Cloudflare Pages` terminó correctamente y publica en cada push a `main`.
- El widget Turnstile permite ahora los hosts `st4rbl33d1ng.github.io` y `unknow-9ns.pages.dev`.
- Access protege el Worker independiente `unknow-admin` con una regla de permitir solo la identidad del propietario. Sin sesión, `/admin` y `/api/admin/posts` redirigen al inicio de sesión de Access (302); con la sesión del dueño se verificó el panel, las publicaciones, comentarios y estadísticas. `GET /api/posts` del Worker público sigue respondiendo 200.
- La comprobación de producción del 2026-12-21 devolvió 200 para `/api/health` y `/api/posts`, y 401 sin contenido protegido para un post y sus comentarios sin token. `/api/images/test` devuelve 404; la entrega de imágenes de la Fase 10.1 aún no está implementada.
- `npm audit --omit=dev` informó cero vulnerabilidades en dependencias de producción. `npm run check` pasó (compilación, tipos, lint y formato).
- La Fase 10 también requiere pruebas automáticas específicas de API, Lighthouse y revisión manual en móvil; `npm run check` valida compilación, tipos, lint y formato, pero no sustituye esas pruebas de aceptación.
- La Fase 10.1 sigue pendiente: no existe aún el binding/endpoint de carga privada de R2 ni el flujo de respaldo semanal a un repositorio privado.

## Actualización de verificación — 2026-12-21

- `npm run check`: pasó (build estático, TypeScript, ESLint y Prettier).
- `npm audit --omit=dev`: cero vulnerabilidades de producción.
- Worker local: `/api/posts` devolvió únicamente slug, título, pregunta, etiquetas y estado de desbloqueo; `/api/rss` devolvió 200 y `application/rss+xml`, sin Markdown.
- El RSS y la búsqueda de títulos/etiquetas están desplegados en producción; el RSS contiene únicamente títulos, enlaces y fechas.
- Access ya está configurado en el Worker administrativo separado. Las pruebas HTTP confirmaron redirección al login en rutas admin sin sesión y respuesta 200 del índice público; el panel se abrió con la sesión del propietario.
- R2 y respaldo semanal son alcance de Fase 10.1 y no están implementados.

## Actualización — Fase 8

- El panel de Cloudflare Access muestra la aplicación `unknow-admin` con destino al Worker del mismo nombre y una sola política allow del correo del dueño.
- Sin autenticación: `/admin` y `/api/admin/posts` → 302 al login de Access. Sesión del dueño: panel → publicaciones, comentarios y visitas cargan. Worker público: `/api/posts` → 200.
- Pendiente para la aceptación completa de Fase 8: prueba manual en móvil creando y publicando una hoja de punta a punta.

## Fase 9 — Verificación ofensiva adicional (2026-12-21)

| Prueba                                                     | Resultado                                                                                                                             |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| GET directo a `/api/posts/primera-hoja` sin credencial     | 401; `Cache-Control: no-store`; no devuelve contenido.                                                                                |
| GET directo a comentarios de `primera-hoja` sin credencial | 401; no devuelve comentarios.                                                                                                         |
| GET de post con `Authorization: Bearer forged.token.value` | 401; no concede acceso.                                                                                                               |
| POST `/api/unlock` con cuerpo de 130 001 bytes             | 413.                                                                                                                                  |
| CORS preflight desde `https://unknow-9ns.pages.dev`        | 204 y `Access-Control-Allow-Origin` limitado a ese origen permitido.                                                                  |
| CORS preflight desde `https://attacker.example`            | Sin `Access-Control-Allow-Origin`; el navegador no puede leer la respuesta.                                                           |
| Páginas públicas: cabeceras                                | 200; CSP sin `unsafe-inline` para scripts, HSTS, `DENY`, `nosniff` y `X-Robots-Tag: noindex, nofollow`; `robots.txt` bloquea rastreo. |
| Excepciones no controladas en ambos Workers                | Se añadió captura genérica 500 con cabeceras de seguridad y sin exponer detalles internos.                                            |

En esta comprobación histórica el índice devolvió `posts: []`; en Fase 10 se restauraron de forma idempotente las tres filas de demostración que faltaban. La verificación posterior confirmó tres títulos y una petición directa a un post sin token devolvió 401, `no-store` y ningún contenido. No se efectuó una prueba XSS destructiva ni se alteraron comentarios reales en producción.

## Fase 10 — Pruebas y pulido (2026-12-21)

- Se restauraron de forma idempotente las tres publicaciones de demostración previstas por la migración `0002_test_seed.sql`. En D1 seguían las dos llaves de prueba, pero se habían borrado los posts y sus relaciones; tras restaurarlas, el índice público volvió a listar los tres títulos y preguntas. Las respuestas siguen almacenadas como hashes con sal.
- `npm test` crea una llave y un post locales con una respuesta aleatoria solo en memoria, inicia Wrangler y elimina el fixture al finalizar. Ocho pruebas pasan: listado sin Markdown, contenido/comentarios sin credencial y token falsificado, desbloqueo correcto y caducidad de 24 horas, deduplicación de visitas, rechazo de token Turnstile vacío, límite de cuerpo, mismo rechazo para respuesta errónea/slug inexistente, sanitización de Markdown hostil y render literal de comentarios HTML. El test XSS carga el JavaScript real del lector en un DOM simulado. El workflow de Pages ejecuta la suite antes de compilar y desplegar.
- `npm run check` pasó (build, tipos, ESLint, Prettier); `npm audit --omit=dev` registró cero vulnerabilidades.
- Lighthouse volvió a ejecutarse contra producción con emulación móvil (412 × 823) y escritorio (1350 × 940): rendimiento, accesibilidad y buenas prácticas 1.00 en ambos; CLS 0; TBT 0 ms; LCP/FCP ~1.0 s móvil y ~0.27 s escritorio; sin errores de consola. SEO 0.63 se debe al bloqueo de rastreo `noindex`, que es intencional por privacidad.
- La vista pública se revisó en navegador de escritorio y emulación móvil de 375 px, sin desbordamiento horizontal; la API respondió tres títulos y preguntas, y una petición directa del contenido sin token respondió 401 sin contenido. El recorrido visual en teléfono físico y el envío manual con Turnstile no se ejecutaron; siguen pendientes para confirmar toda la aceptación móvil.
