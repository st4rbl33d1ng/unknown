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
- La comprobación de producción devolvió 200 para `/api/health` y `/api/posts`, y 401 sin contenido protegido para un post, comentarios e imágenes sin token.
- `npm audit --omit=dev` informó cero vulnerabilidades en dependencias de producción. `npm run check` pasó (compilación, tipos, lint y formato).
- La Fase 10 también requiere pruebas automáticas específicas de API, Lighthouse y revisión manual en móvil; `npm run check` valida compilación, tipos, lint y formato, pero no sustituye esas pruebas de aceptación.
- La Fase 10.1 está aceptada (2026-12-23): imágenes privadas desplegadas y probadas, y primer respaldo semanal verificado en `st4rbl33d1ng/unknow-backup` mediante GitHub Actions.

## Actualización de verificación — 2026-12-21

- `npm run check`: pasó (build estático, TypeScript, ESLint y Prettier).
- `npm audit --omit=dev`: cero vulnerabilidades de producción.
- Worker local: `/api/posts` devolvió únicamente slug, título, pregunta, etiquetas y estado de desbloqueo; `/api/rss` devolvió 200 y `application/rss+xml`, sin Markdown.
- El RSS y la búsqueda de títulos/etiquetas están desplegados en producción; el RSS contiene únicamente títulos, enlaces y fechas.
- Access ya está configurado en el Worker administrativo separado. Las pruebas HTTP confirmaron redirección al login en rutas admin sin sesión y respuesta 200 del índice público; el panel se abrió con la sesión del propietario.
- R2 y respaldo semanal eran alcance de Fase 10.1; en esa fecha aún no estaban implementados y se completaron el 2026-12-23 (ver Fase 10.1).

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
- `npm test` crea una llave y un post locales con una respuesta aleatoria solo en memoria, inicia Wrangler y elimina el fixture al finalizar. Doce pruebas pasan: listado sin Markdown, contenido/comentarios sin credencial y token falsificado, desbloqueo correcto y caducidad de 24 horas, deduplicación de visitas, rechazo de token Turnstile vacío, límite de cuerpo, mismo rechazo para respuesta errónea/slug inexistente, sanitización de Markdown hostil, render literal de comentarios HTML, límites de escritura del Worker administrativo, entrega de imágenes privadas con token, exclusión de hojas ocultas del índice y RSS con apertura por enlace directo, y rechazo administrativo de slugs ocultos de menos de 32 caracteres. El test XSS carga el JavaScript real del lector en un DOM simulado. El workflow de Pages ejecuta la suite antes de compilar y desplegar.
- `npm run check` pasó (build, tipos, ESLint, Prettier); `npm audit --omit=dev` registró cero vulnerabilidades.
- Lighthouse volvió a ejecutarse contra producción con emulación móvil (412 × 823) y escritorio (1350 × 940): rendimiento, accesibilidad y buenas prácticas 1.00 en ambos; CLS 0; TBT 0 ms; LCP/FCP ~1.0 s móvil y ~0.27 s escritorio; sin errores de consola. SEO 0.63 se debe al bloqueo de rastreo `noindex`, que es intencional por privacidad.
- La vista pública se revisó en navegador de escritorio y emulación móvil de 375 px, sin desbordamiento horizontal; la API respondió tres títulos y preguntas, y una petición directa del contenido sin token respondió 401 sin contenido. El recorrido visual en teléfono físico y el envío manual con Turnstile no se ejecutaron; siguen pendientes para confirmar toda la aceptación móvil.

## Fase 10.1 — Imágenes y respaldo (aceptada 2026-12-23)

- Se habilitó R2 y se creó el bucket Standard `unknow-images`. Ambos Workers tienen un binding privado al bucket; no se configuró un dominio público para servir objetos.
- El panel administrativo ahora acepta JPG, PNG y WebP de hasta 8 MB, los reduce en el navegador a WebP de hasta 2400 px y 4 MB, y los sube a R2 con metadatos de alt en D1. La ruta de lectura comprueba el token y la relación post-llave antes de leer R2. El lector descarga el objeto con `Authorization` como un `blob:` local; CSP permite `blob:` solo para imágenes. Al borrar el post o la imagen se intenta eliminar también el objeto.
- Pruebas locales: carga y borrado de un WebP, 401 antes de autorizar y entrega idéntica del objeto con token. La API de producción ya tiene la ruta; una petición de imagen sin token devolvió 401 con `no-store`. No se agregó un archivo de prueba a datos reales.
- Se creó el repositorio privado `st4rbl33d1ng/unknow-backup` y la variable `BACKUP_REPOSITORY` del proyecto. `.github/workflows/backup-weekly.yml` respalda D1 cada domingo a las 09:00 UTC y permite ejecución manual. `scripts/backup-d1.mjs` exporta SQL e inventario de imágenes, restaura en D1 local aislada, compara conteos de todas las tablas, compara la lista completa de imágenes y ejecuta `PRAGMA foreign_key_check`. La exportación captura y descarta la salida de Wrangler para no escribir en los logs el URL temporal firmado del dump.
- La prueba local de exportación/restauración pasó: conteos iguales en todas las tablas y sin referencias rotas; después se añadió `d1_migrations` a los 12 conteos. En el D1 actual la tabla de imágenes está vacía; la carga con archivo se validó usando R2 local.
- Actualización 2026-12-22: el límite de cuerpo se centralizó en `api/src/request-limit.ts` y se aplica en el router administrativo después de identidad y CSRF. El Worker `unknow-admin` devuelve 413 a JSON de más de 128 KB y a multipart de más de 4,1 MB. `npm test` (10 pruebas) cubre ese Worker, la subida WebP y la entrega con token.
- La verificación real del respaldo con la sesión OAuth local pasó: 12 tablas con conteos idénticos (incluida `d1_migrations`), `PRAGMA integrity_check` = `ok`, sin referencias rotas y manifiesto con `restoreVerified` e `integrityVerified`. Es una validación del script contra D1 remoto, no sustituye la ejecución en GitHub Actions.
- Subida desde el panel en Chromium local: PNG de 3000×2000 (812 KB) → WebP de 2400×1600 (17 KB) en R2 local; el borrado eliminó la fila D1 y el objeto.
- Workers desplegados el 2026-12-22: `unknow-api` (versión `766a4fe5-3b26-4f6b-a304-4f5dee2b8f4f`) y `unknow-admin` (versión `9440b702-972c-45f7-9c49-15a7a0535b30`). En producción: `/api/health` 200, `/api/posts` 200 con tres títulos, `/api/images/<id>` sin token 401 con `no-store`, `/admin` y `/api/admin/posts` del Worker admin 302 a Access, y Pages 200.
- Aceptación 2026-12-23: el dueño configuró en GitHub `CLOUDFLARE_BACKUP_API_TOKEN` (solo D1 Edit, sin Pages/Workers/R2) y `BACKUP_REPOSITORY_TOKEN` (Contents read/write solo en `unknow-backup`); los valores no están en el repositorio. La prueba de integración se estabilizó en CI (`9ff5992`) y el workflow `Deploy to Cloudflare Pages` #37 desplegó correctamente. `Weekly private backup` se ejecutó manualmente (run `51241872752`, #1) y terminó en `success`; el snapshot quedó en `st4rbl33d1ng/unknow-backup` en `backups/2026-12-23-51241872752/` (commit `a9749ed`). Verificación independiente por API: `manifest.json` con `restoreVerified` e `integrityVerified` en `true`, 12 tablas con conteos coherentes, `database.sql` de 7123 bytes con SHA-256 `f7183927…` coincidente, e `images.json` (`[]`) con SHA-256 `37517e5f…` coincidente. Fase 10.1 aceptada; queda habilitado el avance a Fase 11.

## Fase 11 — Publicación real y aceptación (2026-12-23)

- Se publicó la primera hoja real `Hoja cero` (`hoja-cero`), con la etiqueta `Inicio` y la llave de entrada “¿Cuál es la frase que abre el cuaderno?”. La respuesta secreta se generó aleatoriamente, se guardó solo como PBKDF2-SHA-256 (100 000 iteraciones, sal de 16 bytes) y se entregó al dueño en un archivo local fuera del repositorio; no aparece en Git ni en esta documentación.
- Se eliminaron de producción `post-test-001` a `post-test-003`, `key-test-001`, `key-test-002`, la etiqueta `Prueba` y los registros de límites de intentos de prueba. La semilla local se mantiene para desarrollo.
- Verificación real en producción: `/api/posts` devuelve solo `hoja-cero`; `/api/rss` contiene solo ese título; una respuesta incorrecta devuelve 401; la respuesta correcta devuelve 200 y un token de 24 horas; `/api/posts/hoja-cero` devuelve 200 con el contenido; los comentarios devuelven 200 con 0 entradas; sin token, post, comentarios e imagen devuelven 401 con `no-store`; `/admin` y `/api/admin/posts` redirigen 302 a Access; Pages responde 200.
- Revisión final de producción: CORS limitado a `https://unknow-9ns.pages.dev`, cabeceras de seguridad presentes, bucket `unknow-images` privado y Workers con las versiones de Fase 10.1.
- Respaldo posterior a la publicación: `Weekly private backup` #2 (run `51243864281`) terminó en `success`; el snapshot `backups/2026-12-23-51243864281/` (commit `9a0aa88`) tiene `restoreVerified` e `integrityVerified` en `true`, SHA-256 de `database.sql` e `images.json` coincidentes con el manifiesto, conteos `posts=1`, `keys=1`, `tags=1`, `post_tags=1`, `post_keys=1`, `views=1`, `comments=0`, `images=0`, `d1_migrations=5`, `unlock_attempts=0`, `comment_rate_limits=0`, y no contiene datos demo.
- Fase 11 aceptada. Siguen pendientes de fases anteriores la prueba manual en un teléfono físico y el envío real de un comentario con Turnstile.

## Fase 13 — Extras de experiencia (aceptada 2026-12-23)

- Búsqueda en el índice limitada a títulos y etiquetas, `GET /api/rss` con títulos, enlaces y fechas sin contenido, y página 404 temática del cuaderno.
- Prueba de integración con una fila oculta dedicada en D1 local: la hoja oculta no aparece en `/api/posts` ni en `/api/rss` antes ni después de desbloquearla, se abre por enlace directo con su llave y el Worker administrativo rechaza slugs ocultos de menos de 32 caracteres. El RSS incluye la hoja visible y no filtra Markdown.
- `npm test` pasa 12/12 y `npm run check` pasa; las pruebas se ejecutan en el workflow de Pages antes de publicar.
