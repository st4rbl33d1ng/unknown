# Revisión de seguridad — Fase 9

Comprobaciones locales y de producción realizadas el 2026-12-21. Esta lista documenta las pruebas ejecutadas; no sustituye una auditoría independiente.

## Pruebas ejecutadas

| Prueba                                                                        | Resultado                                                                                                                                                     |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pedir un post directamente sin token                                          | 401; el contenido no se devuelve y la respuesta incluye `no-store`.                                                                                           |
| Consultar el índice público                                                   | 200; el esquema contiene solo la colección pública de posts; en la comprobación actual la colección está vacía. Nunca incluye Markdown.                       |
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

La lista pública de producción respondió 200 con `posts: []` durante esta comprobación; por ello no se afirma que ahora haya títulos publicados. Las rutas por ID/slug siguen verificando autorización antes de leer el contenido. La revisión de experiencia móvil y Lighthouse corresponde a Fase 10. No se efectuó una prueba XSS destructiva ni se alteraron comentarios reales en producción; los controles de texto plano y renderizado con `textContent` se comprobaron en fases anteriores en local.

## Fase 10 — Pruebas y pulido (2026-12-21)

- Se restauraron de forma idempotente las tres publicaciones de demostración previstas por la migración `0002_test_seed.sql`. En D1 seguían las dos llaves de prueba, pero se habían borrado los posts y sus relaciones; tras restaurarlas, el índice público volvió a listar los tres títulos y preguntas. Las respuestas siguen almacenadas como hashes con sal.
- `npm test` crea una llave y un post locales con una respuesta aleatoria solo en memoria, inicia Wrangler y elimina el fixture al finalizar. Ocho pruebas pasan: listado sin Markdown, contenido/comentarios sin credencial y token falsificado, desbloqueo correcto y caducidad de 24 horas, deduplicación de visitas, rechazo de token Turnstile vacío, límite de cuerpo, mismo rechazo para respuesta errónea/slug inexistente, sanitización de Markdown hostil y render literal de comentarios HTML. El test XSS carga el JavaScript real del lector en un DOM simulado. El workflow de Pages ejecuta la suite antes de compilar y desplegar.
- `npm run check` pasó (build, tipos, ESLint, Prettier); `npm audit --omit=dev` registró cero vulnerabilidades.
- Lighthouse móvil y escritorio: accesibilidad 1.00, buenas prácticas 1.00, sin errores de consola. Rendimiento inicial 0.99 en móvil y 0.82 en escritorio; el CLS alto en escritorio coincidía con el ancho de párrafo basado en `ch`, que varía cuando se cargan las fuentes. Se cambió a un ancho en `rem` para estabilizarlo; repetir la medición tras publicar el ajuste. `noindex` es intencional y Lighthouse lo clasifica como bloqueo de rastreo, conforme a la decisión de privacidad.
- En navegador, el índice y sus tres tarjetas se revisaron en escritorio y emulación de dispositivo de 375 px; no se observó desbordamiento horizontal. El flujo con llave y comentarios requiere recorrerlo desde un teléfono físico antes de cerrar toda la aceptación de Fase 10.
