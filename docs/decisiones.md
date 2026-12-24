# Decisiones técnicas

## Fase 0 — Preparación

- La página inicial de aceptación será un `index.html` estático mínimo, apto para GitHub Pages y en escala de grises. Es provisional y no fija la elección de framework de la Fase 1.
- Se añadirá un flujo de GitHub Actions para publicar la raíz del repositorio en GitHub Pages al hacer push. La activación en la configuración del repositorio requiere que este exista en GitHub.
- No se guardan credenciales ni secretos en el repositorio. La cuenta y los recursos de Cloudflare se configuran en la cuenta del dueño.
- El repositorio remoto de la Fase 0 se creó como público con el nombre `unknow`; Pages requiere que la página de hola sea accesible públicamente para esta aceptación.
- GitHub Pages se configuró con fuente GitHub Actions y el workflow `.github/workflows/pages.yml`. La URL inicial verificada es `https://st4rbl33d1ng.github.io/unknow/`.
- La identidad de autor de Git se configuró solo en este repositorio usando el nombre de usuario de GitHub y su dirección `users.noreply.github.com`; no se modificó configuración global.
- El dueño completó el alta de Cloudflare y eligió iniciar sesión con GitHub. Las credenciales y la sesión permanecen fuera del repositorio.

## Fase 1 — Esqueleto del proyecto

- Se eligió Astro para el frontend estático.
- Se usa npm workspaces para mantener `web` y `api` en un único repositorio y un comando raíz para desarrollo, comprobaciones y despliegue.
- La auditoría detectó vulnerabilidades en Astro 5.18.2 y herramientas de desarrollo. Para corregirlas se actualizó el entorno desde Node 20.18.1 a Node 22.24.0 LTS (OpenJS/Node.js oficial) y se actualizaron Astro a 7.5.2, Hono a 5.0.3, Wrangler a 4.176.0, ESLint a 10.17.0 y el plugin Astro de Prettier a 1.1.2.
- Astro se declara como dependencia de desarrollo porque solo genera el sitio estático; el despliegue contiene únicamente `web/dist`. El workflow de Pages instala dependencias y construye ese directorio con la versión fijada en `.nvmrc` antes de publicarlo.
- SVGO aún dependía de versiones vulnerables de `css-select` y `css-what`; se fijaron las versiones corregidas 7.0.0 y 8.1.0 en el workspace. La compilación y la auditoría completa se validan después del ajuste.
- El lockfile npm generado en Windows omitió el binario Linux opcional de Rolldown. Se añadió `@rolldown/binding-linux-x64-gnu` como dependencia opcional raíz para que aparezca en el lockfile y `npm ci` pueda instalarlo tanto en Windows como en GitHub Actions Linux.
- El comando raíz `npm run dev` levanta Astro y Wrangler juntos. `npm run deploy` compila, despliega el Worker con Wrangler y hace push para activar el despliegue de Pages por GitHub Actions. Wrangler requiere una sesión local iniciada con `npx wrangler login`.

- GitHub Actions Linux reveló bindings nativos opcionales que el lockfile creado en Windows no instalaba. Se fijaron explícitamente en `optionalDependencies` los paquetes Linux GNU para Rolldown, Satteri y el compilador Astro para que el lockfile incluya los artefactos requeridos en CI.

## Fase 2 — Sistema de diseño

- Se centralizaron los tonos negro, blanco y grises, espaciados y bordes en `web/src/styles/global.css`; las únicas fuentes autoalojadas son VT323 para interfaz y Special Elite para texto.
- Se añadieron componentes estáticos de botón biselado, campo etiquetado, hoja de cuaderno, marquesina, odómetro y divisor. La página `/components/` enseña el conjunto y la portada enlaza a ella.
- El cuaderno usa líneas, margen, perforaciones y pliegue de hoja con CSS. La marquesina se detiene bajo `prefers-reduced-motion`, los controles tienen foco visible y el layout se adapta con rejilla fluida.

## Fase 3 — Base de datos

- Se eligió una migración SQL versionada con tablas para posts, llaves, relaciones, visitas, huellas diarias anónimas, comentarios, etiquetas e imágenes. D1 registra migraciones aplicadas y cada semilla usa `INSERT OR IGNORE` para tolerar reejecución.
- Las llaves de prueba guardan respuesta PBKDF2-SHA-256, sal aleatoria y número de iteraciones. Son hashes de prueba; no se guardan respuestas en texto plano ni se usan como secretos reales.
- Se creó la base remota `unknow-db` en Cloudflare (región WNAM), se configuró el binding `DB` de Wrangler y se añadieron comandos separados para migrar y consultar D1 local/remota.
- Las migraciones se aplicaron dos veces localmente (la segunda informó que no había pendientes). La consulta local y remota devolvió 2 llaves, 3 posts, 3 relaciones post-llave y 3 contadores. El ID de D1 queda en `api/wrangler.jsonc`; la sesión OAuth de Wrangler permanece fuera del repositorio.

## Fase 4 — API de acceso

- `POST /api/unlock` recibe slug y respuesta, normaliza mayúsculas/minúsculas, acentos y espacios, y verifica PBKDF2-SHA-256 con sal de 16 bytes y hasta 100 000 iteraciones, límite del runtime de Cloudflare Workers. Slugs inexistentes ejecutan una verificación ficticia y responden igual que una respuesta incorrecta.
- El token contiene solo los IDs de llave, versión y caducidad; se firma con HMAC-SHA-256 y dura 24 horas, por decisión del dueño para cumplir el endurecimiento de Fase 9. `GET /api/posts/:slug` valida el portador y la relación con la llave antes de leer y devolver contenido.
- Se añadió una tabla de intentos con HMAC del IP efímero y la llave. No se escribe la IP en D1. Cinco fallos activan 15 minutos; el sexto intento recibe 429 y `Retry-After`.
- Los secretos de desarrollo están en `api/.dev.vars`, ignorado por Git. Se añadió una plantilla sin valores secretos y documentación para configurar secretos reales en Cloudflare más adelante.
- La migración de rate limit y llave única por post se aplicó en D1 local y remota. El flujo local comprobó: 401 sin token y sin contenido, mensaje idéntico para respuesta incorrecta y slug desconocido, bloqueo desde el sexto intento, normalización, token válido, lectura autorizada y rechazo de token alterado.

## Fase 5 — Frontend de lectura

- `GET /api/posts` devuelve solo título, pregunta y estado de desbloqueo. Excluye posts ocultos y no incluye Markdown.
- El índice muestra cada pregunta al expandir su título. La respuesta correcta guarda un token combinado en `localStorage` para reabrir y desbloquear más llaves; `/post/?slug=...` pide el Markdown al Worker y solo lo pinta después de sanearlo con DOMPurify.
- CORS se habilitó ahora, antes de la fase de endurecimiento, porque el frontend estático y el Worker viven en orígenes distintos. El origen de Pages está fijado y el desarrollo local usa su propio origen. GitHub Actions acepta la variable no secreta `PUBLIC_API_BASE_URL` para apuntar Pages al Worker cuando se despliegue.
- Se verificó localmente índice → pregunta → respuesta → post, respuesta incorrecta, contenido protegido sin token, y recarga del post con sesión persistente. El build estático no contiene cuerpos de posts.
- El Worker de producción se publicó en `https://unknow-api.aaronigruwu.workers.dev` después de registrar el subdominio de la cuenta. La variable no secreta `PUBLIC_API_BASE_URL` en GitHub Actions apunta a esa URL para construir Pages.
- Los secretos de producción `TOKEN_SECRET`, `RATE_LIMIT_SECRET` y `VIEW_FINGERPRINT_SECRET` se generaron aleatoriamente y se guardaron como secretos del Worker en Cloudflare; nunca se guardaron en Git.
- El flujo detallado y las visitas se validaron en local. En producción, `/api/health` respondió correctamente, la portada cargó tres títulos desde `/api/posts` y una petición directa a `/api/posts/primera-hoja` sin token recibió 401 sin contenido. La prueba pública de desbloqueo y conteo queda pendiente.
- La prueba pública encontró que Cloudflare Workers rechaza PBKDF2-SHA-256 por encima de 100 000 iteraciones. Con autorización del dueño, se fijó el factor en 100 000, se regeneraron solo los hashes de las llaves ficticias de prueba y se añadió una migración para D1 remoto. Se mantiene el límite de intentos por llave e IP efímera; nunca se guardan las respuestas.

## Fase 6 — Contador de visitas

- Un post autenticado suma una visita por día UTC y huella HMAC de IP efímera + user-agent. El hash incluye el día y se guarda junto con el ID del post; no se conserva IP ni user-agent. D1 ejecuta la deduplicación y el incremento en una transacción por lote.
- Se ignoran user-agents vacíos y señales comunes de bots o monitoreo. El post muestra el total en el odómetro. Los contadores ya están disponibles para el panel admin de la Fase 8.
- La prueba local abrió el post diez veces con la misma huella y mantuvo el total en 1; otro user-agent y otra IP subieron el total a 3; un Googlebot no lo cambió; sin token no sumó.
- El panel que liste los totales por post queda en Fase 8 junto con el admin; el contador individual ya se incluye en la respuesta protegida del post.

## Fase 7 — Comentarios

- Los endpoints de lectura y creación de comentarios requieren token activo para la llave del post. El alta guarda alias opcional, texto plano de hasta 2 000 caracteres y se publica al instante.
- El formulario muestra los comentarios con `textContent`; no interpreta etiquetas ni Markdown. Se añadieron honeypot, validación Turnstile en Siteverify y límite de tres comentarios por IP efímera y llave en diez minutos. D1 solo guarda una huella HMAC, nunca IP ni user-agent.
- En local se validaron lectura sin token (401), alta, alias vacío como «anónimo», rechazo de token Turnstile ausente (400), honeypot ignorado sin guardar el intento (202), bloqueo del cuarto comentario (429) y render literal de `<script>`.
- Se creó un widget Turnstile administrado para `st4rbl33d1ng.github.io`; la sitekey está en la variable `PUBLIC_TURNSTILE_SITE_KEY` de GitHub Actions y el secreto `TURNSTILE_SECRET_KEY` está en el Worker. La migración de límites se aplicó a D1 remota, se desplegó el Worker y Pages completó el despliegue del commit `ef1e0a3`.
- Producción verificó 401 al pedir comentarios sin token, 200 al desbloquear la hoja de prueba y leer comentarios con token, y cero comentarios expuestos antes del alta. La inspección visual mostró el estado exitoso del widget administrado (el árbol de accesibilidad no mostraba su contenido). Un token deliberadamente inválido recibe 400 y no guarda comentario. Finalmente, Turnstile pasó Siteverify en producción y el comentario de prueba «Prueba de Turnstile» se publicó y volvió a aparecer en la lista como «anónimo»; Fase 7 aceptada.

## Fase 8 — Panel de administración

- El panel y sus endpoints viven en el Worker. Cloudflare Access debe proteger solo `unknow-api.aaronigruwu.workers.dev/admin*` y `unknow-api.aaronigruwu.workers.dev/api/admin*`, con una política que permita el correo exacto del dueño. El Worker exige la identidad validada por `ctx.access` y su coincidencia con `ADMIN_OWNER_EMAIL`; sin Access o sin coincidencia responde 403. Para escrituras también comprueba el origen de la misma página y `X-Admin-Request`.
- El panel incluye editor Markdown con vista previa escapada y autoguardado de borradores, publicación/despublicación, llaves PBKDF2-SHA-256 con sal aleatoria (100 000 iteraciones), asignación de llaves y etiquetas, moderación de comentarios, estadísticas y CRUD de metadatos de imágenes. Los archivos y su carga privada a R2 quedan para Fase 10.1.
- En local se verificaron creación, edición y publicación de un borrador; asignación de llave y etiqueta; hash y sal sin respuesta en texto plano; cambio/restauración de estado de comentarios; estadísticas; CRUD de metadatos de imagen; vista previa que escapa etiquetas HTML; y respuestas 403 a `/admin` y `/api/admin` sin identidad mientras `/api/posts` siguió respondiendo 200. Se retiraron los datos temporales locales.
- La edición de etiquetas usa un formulario dentro del panel (sin diálogos del navegador) y el cambio de respuesta, pregunta y nota de una llave se realiza en una sola actualización D1. `npm run check` y `wrangler deploy --dry-run` pasaron después de estos ajustes.
- El Worker administrativo se desplegó en producción y el secreto `ADMIN_OWNER_EMAIL` quedó configurado. La comprobación remota dio 200 en `/api/health` y `/api/posts`, y 403 en `/admin` y `/api/admin/posts` mientras Access no esté activo.
- El dueño activó Zero Trust con tarjeta. El Worker aún no tiene confirmada una aplicación/política de Access para sus rutas administrativas: las comprobaciones en producción del 2026-12-21 siguen devolviendo 403 a `/admin` y `/api/admin/posts`, por lo que el panel permanece cerrado. La aceptación de Fase 8 exige validar la política de correo del dueño, el acceso al panel y su uso desde teléfono.
- Se continúa con las fases siguientes mientras queda pendiente esa comprobación de Access, por instrucción del dueño. Esto no marca la Fase 8 como completada.

## Fase 9 — Seguridad y endurecimiento

- Por decisión explícita del dueño, los tokens firmados duran 24 horas. Al desplegarlo, los tokens anteriores de siete días dejarán de ser válidos; el frontend debe pedir de nuevo la respuesta cuando expire la sesión.
- El Worker agrega `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` y HSTS a todas sus respuestas; las rutas API llevan además `Cache-Control: no-store`. El panel administrativo genera una CSP estricta con nonce aleatorio para sus estilos y script.
- La web estática incluye CSP, `noindex` y `robots.txt` con rastreo deshabilitado. Cloudflare Pages permite cabeceras HTTP mediante `web/public/_headers`; el workflow de GitHub Actions despliega el build. El nivel Free permite 500 builds mensuales y hasta 20 000 archivos por sitio (documentación consultada el 2026-12-20).
- Las solicitudes de escritura de la API se limitan a 128 KB cuando incluyen `Content-Length`; las etiquetas deben producir un slug válido y las claves de imágenes se limitan a 512 caracteres. Las respuestas API no se guardan en caché.
- Access se validó después en el Worker administrativo independiente `unknow-admin`; sin sesión redirige al login (302), y con la sesión del dueño se confirmó el panel. Ver estado actualizado al final de este documento.

- Por autorización del dueño, el frontend migró de GitHub Pages a Cloudflare Pages en el nivel gratuito. El proyecto `unknow` quedó publicado en `https://unknow-9ns.pages.dev` (subdominio asignado por Cloudflare), en la raíz, con CSP, HSTS, X-Frame-Options y demás encabezados desde `_headers`. El token expuesto durante su alta fue revocado; se creó otro con alcance Pages: Edit y expiración anual, guardado como secreto `CLOUDFLARE_API_TOKEN` en GitHub Actions. La variable `CLOUDFLARE_ACCOUNT_ID` también está configurada. El workflow publica automáticamente cada push a `main`; el run finalizó correctamente. Turnstile ahora permite el dominio anterior y el de Pages. La API permite ambos orígenes durante la migración.
- La primera comprobación del sitio reveló que CSP bloqueaba scripts inline. Astro seguía insertándolos inline al importar módulos; se decidió compilar los dos scripts a archivos estáticos con esbuild y referenciarlos con `src` explícito. La configuración del API y la sitekey se inyectan en metadatos HTML. El navegador confirmó la carga de los tres títulos y la presentación de la pregunta al seleccionar una hoja. Esta decisión mantiene `script-src 'self'` sin habilitar `unsafe-inline` para scripts.
- La tarifa Free de Pages documenta 500 builds al mes y máximo de 20 000 archivos por sitio; no requiere cambiar el Worker ni D1 de plan. Referencias: https://developers.cloudflare.com/pages/platform/limits/ y https://developers.cloudflare.com/pages/configuration/headers/.

## Fase 13 — Extras de experiencia (aceptada 2026-12-23)

- El índice permite buscar exclusivamente títulos y etiquetas. `GET /api/posts` añade etiquetas públicas, nunca Markdown.
- Se añadió `GET /api/rss`, que publica títulos, enlaces y fechas, sin contenido; los posts ocultos y borradores se excluyen. Para ocultar una hoja, el API exige un slug de al menos 32 caracteres.
- Se añadió una página 404 temática del cuaderno.
- Verificado localmente: índice 200 con títulos/preguntas/etiquetas; RSS 200 con tipo `application/rss+xml` y solo títulos/enlaces/fechas. El build, tipos, lint y formato pasan.
- La búsqueda y el RSS se desplegaron en producción con el commit c97bf81. El Worker respondió 200 para el índice y RSS, con RSS solo de títulos, y 401 al solicitar un post sin token.
- El 2026-12-23 se añadió una prueba de integración con una fila oculta dedicada en D1: la hoja no aparece en `/api/posts` ni en `/api/rss` (ni antes ni después de desbloquearla), se abre por enlace directo con su llave y el Worker administrativo rechaza slugs ocultos de menos de 32 caracteres. `npm test` pasa 12/12. **Fase 13 aceptada**.

## Estado y pendientes actualizados — 2026-12-21

- Fase 8: el Worker `unknow-admin` está desplegado y su app `unknow-admin` está protegida por Cloudflare Access. El destino es solo ese Worker; la política `unknow-admin-owner-only` permite exclusivamente la identidad del dueño. El correo real y el secreto del Worker están configurados en Cloudflare; no se guardan en el repositorio.
- La separación evita proteger las rutas públicas de `unknow-api`. Verificación sin sesión: `/admin` y `/api/admin/posts` en el Worker admin redirigen a Access (302); `GET /api/posts` en el Worker público responde 200. Con la sesión del dueño, el panel carga las tres publicaciones, estadísticas y moderación de comentarios.
- El panel incluye editor, vista previa, borradores y publicación; el flujo completo de crear/publicar desde un teléfono todavía requiere revisión manual en móvil antes de dar por aceptado ese criterio.
- Fase 10.1: se habilitó R2 con el bucket privado `unknow-images`; la subida comprime en el navegador a WebP y el Worker entrega imágenes solo tras validar el token del post. Se creó el destino privado `st4rbl33d1ng/unknow-backup` y se implementó el flujo semanal que restaura D1 en local, compara conteos y valida relaciones. Pruebas locales de imagen y restauración pasan. **Aceptada el 2026-12-23**: los secretos de Actions quedaron configurados y el primer respaldo en `st4rbl33d1ng/unknow-backup` se ejecutó y verificó (ver sección de aceptación al final). Queda habilitado el avance a Fase 11.
- Fase 9: endurecimiento de errores, token de 24 horas, cabeceras, CORS y controles de entrada completados; los resultados y límites de las pruebas ofensivas están en `docs/seguridad-pruebas.md`.
- Fase 10: pruebas de API y renderizado seguro añadidas al workflow de Pages; la ejecución más reciente en producción de Lighthouse dio rendimiento, accesibilidad y buenas prácticas 1.00 en escritorio y emulación móvil, CLS 0, TBT 0 y ninguna incidencia de consola. La aceptación de navegación visual completa desde un teléfono físico y un envío real mediante Turnstile sigue pendiente; la emulación del navegador no sustituye esa comprobación. Detalles en `docs/seguridad-pruebas.md`.
- Fase 11: aceptada el 2026-12-23; hoja real `Hoja cero` publicada con su llave de entrada, datos demo eliminados y respaldo verificado. Quedan pendientes las comprobaciones manuales en móvil y Turnstile de fases anteriores.
- Fase 12 es mantenimiento continuo.
- Fase 13: aceptada el 2026-12-23; búsqueda por títulos y etiquetas, RSS sin contenido, 404 temática y verificación de hojas ocultas con fila dedicada en D1 completados.

### Decisión técnica de Fase 8

- Access no aceptó reglas de ruta en `workers.dev` como destino. Proteger el Worker público habría bloqueado también lectura, desbloqueo y comentarios.
- Con autorización del dueño, se separó el panel en `api/src/admin-worker.ts`, configurado por `api/wrangler-admin.jsonc`. Reutiliza el router administrativo, exige identidad de Cloudflare Access y valida el correo del dueño; rutas ajenas a `/admin` y `/api/admin*` responden 404.
- El Worker `unknow-admin` comparte D1 con la API, y su secreto `ADMIN_OWNER_EMAIL` está configurado fuera del repositorio. Los secretos locales de ejemplo no se usan para identificar al dueño en producción.
- `npm run check` pasó. Wrangler desplegó el Worker. El panel autenticado mostró publicaciones, visitas y comentarios; las rutas protegidas redirigieron sin sesión, mientras `/api/posts` permaneció público.

## Fase 10.1 — Imágenes y respaldo (avance 2026-12-22)

- Se centralizó el límite de cuerpo en `api/src/request-limit.ts` y se aplica dentro del router administrativo después de validar identidad y origen. Así el Worker `unknow-admin`, que sirve el panel real, rechaza con 413 las escrituras JSON de más de 128 KB y las cargas multipart de más de 4,1 MB; antes el límite solo estaba en el Worker público.
- `scripts/backup-d1.mjs` incluye `d1_migrations` en los conteos, ejecuta `PRAGMA integrity_check` sobre la base restaurada con `node:sqlite` y lo registra como `integrityVerified: true` en el manifiesto. El commit del snapshot semanal ahora es idempotente si se reejecuta el flujo sin cambios.
- El flujo remoto real se verificó desde la máquina local con la sesión OAuth de Wrangler, sin tocar GitHub Actions: exportó `unknow-db`, la restauró en D1 local aislada y confirmó 12 tablas con los mismos conteos, integridad `ok`, inventario de imágenes vacío y `foreign_key_check` sin referencias rotas. El manifiesto temporal no se versionó.
- En Chromium local se subió un PNG de 3000×2000 (812 KB) desde el panel: el navegador lo convirtió en WebP de 2400×1600 (17 KB), se guardó en R2 local, apareció en la lista y al borrarlo desaparecieron la fila D1 y el objeto. Las pruebas de API cubren ahora también el Worker administrativo (límites, subida y entrega con token): `npm test` pasa 10/10.
- Se desplegaron ambos Workers el 2026-12-22 (`unknow-api`, versión `766a4fe5-3b26-4f6b-a304-4f5dee2b8f4f`; `unknow-admin`, versión `9440b702-972c-45f7-9c49-15a7a0535b30`). La comprobación de producción devolvió 200 en `/api/health` y `/api/posts` con tres títulos, 401 con `no-store` en una imagen sin token, 302 a Access en `/admin` y `/api/admin/posts` del Worker administrativo y 200 en Pages.
- Sigue pendiente, y requiere credenciales del propietario: crear los secretos de GitHub Actions, ejecutar `Weekly private backup` y confirmar el snapshot en `st4rbl33d1ng/unknow-backup`. La Fase 10.1 no se marca aceptada hasta entonces.

## Fase 10.1 — Aceptación (2026-12-23)

- El dueño configuró los secretos `CLOUDFLARE_BACKUP_API_TOKEN` (solo D1 Edit, sin Pages/Workers/R2) y `BACKUP_REPOSITORY_TOKEN` (Contents read/write solo en `unknow-backup`); los valores no están en el repositorio.
- La prueba de integración se estabilizó en CI (`9ff5992`): el Worker administrativo se inicia después del público, espera hasta 60 s y muestra diagnóstico si no arranca. El workflow `Deploy to Cloudflare Pages` #37 desplegó ese commit correctamente.
- `Weekly private backup` se ejecutó manualmente el 2026-12-23 (run `51241872752`, #1) y terminó en `success`: exportó D1 remoto, lo restauró en una base local aislada, verificó conteos, integridad y `foreign_key_check`, y guardó el snapshot en el repositorio privado (commit `a9749ed`).
- Snapshot verificado de forma independiente vía API de GitHub: `backups/2026-12-23-51241872752/` contiene `manifest.json`, `database.sql` (7123 bytes) e `images.json` (`[]`). `restoreVerified=true`, `integrityVerified=true`; 12 tablas con conteos `posts=3`, `keys=2`, `post_keys=3`, `views=3`, `comments=0`, `tags=1`, `post_tags=3`, `images=0`, `unlock_attempts=3`, `comment_rate_limits=1`, `d1_migrations=5`, `daily_view_fingerprints=0`. Los SHA-256 de `database.sql` (`f71839274c309a2964483d143decdbb04a8b0c38a4e1fb602e8b805087979e61`) e `images.json` (`37517e5f3dc66819f61f5a7bb8ace1921282415f10551d2defa5c3eb0985b570`) coinciden con el manifiesto.
- La precisión de permisos se corrigió en `docs/seguridad-pruebas.md` (`1471f82`): el token de respaldo solo tiene D1 Edit, sin Pages/Workers/R2; el script opera únicamente sobre `unknow-db`. **Fase 10.1 aceptada**; se puede avanzar a Fase 11.

## Fase 11 — Publicación real y aceptación (2026-12-23)

- El dueño pidió que la primera hoja y la llave de entrada se crearan desde el repositorio. Se insertaron en D1 remoto generando el hash con los mismos parámetros que usa el panel (PBKDF2-SHA-256, 100 000 iteraciones, sal aleatoria de 16 bytes). La respuesta secreta no está en el repositorio ni en la documentación: se entregó al dueño en un archivo local fuera del repositorio.
- Contenido real publicado: hoja `Hoja cero` (slug `hoja-cero`, id `52d33a84-21c6-4908-b414-a4412bbefd1b`), etiqueta `Inicio` y llave de entrada con la pregunta `¿Cuál es la frase que abre el cuaderno?` (id `32256d2c-0b62-46ca-a873-9e8ca338998c`).
- Se eliminaron los datos demo de producción: hojas `post-test-001` a `post-test-003`, llaves `key-test-001`/`key-test-002`, etiqueta `Prueba` y los restos de límites de intentos de prueba. Las migraciones y la semilla local se mantienen para desarrollo.
- Verificación en producción: `/api/posts` devuelve solo `hoja-cero`; el índice y el RSS muestran únicamente ese título; una respuesta incorrecta devuelve 401; la respuesta correcta devuelve 200 con un token de 24 horas; la hoja se lee con 200 y los comentarios con 200 (0 comentarios); sin token siguen devolviendo 401 con `no-store`; el Worker admin sigue redirigiendo 302 a Access y Pages responde 200.
- Configuración final de producción revisada: versiones de Workers de Fase 10.1, CORS restringido, bucket R2 privado `unknow-images`, cabeceras de seguridad y Access en `unknow-admin`.
- `Weekly private backup` #2 (run `51243864281`) terminó en `success` y el snapshot `backups/2026-12-23-51243864281/` (commit `9a0aa88`) se verificó por API: `restoreVerified=true`, `integrityVerified=true`, `database.sql` de 6556 bytes con SHA-256 `68ee90c6…` coincidente, `images.json` (`[]`) coincidente, conteos `posts=1`, `keys=1`, `tags=1`, `post_tags=1`, `post_keys=1`, `views=1`, `comments=0`, `images=0`, `d1_migrations=5`, `unlock_attempts=0`, `comment_rate_limits=0`. El snapshot contiene la hoja real y ningún dato demo.
- **Fase 11 aceptada**. Quedan como comprobaciones manuales pendientes de fases anteriores la creación y publicación desde un teléfono físico y un comentario real con Turnstile; el resto de la configuración de producción está verificado. La Fase 12 es mantenimiento continuo.

## Rediseño unknown — Fase R0 (2026-12-23)

- Se creó la rama `rediseno-unknown` desde `main` (`8b1ee03`, Fase 13 aceptada) y la etiqueta anotada `pre-rediseno-unknown` para conservar el estado anterior. Todo el rediseño se trabaja en esa rama; `main` permanece como está hasta el lanzamiento.
- Decisiones del dueño:
  - Se mantiene Cloudflare como hosting. El link público pasará a `https://unknown.pages.dev` mediante un proyecto nuevo de Pages llamado `unknown`; se confirmará en R1 que Cloudflare asigna ese subdominio exacto. El link actual `unknow-9ns.pages.dev` dejará de usarse al cortar.
  - No se implementa modal ni texto de bienvenida en la primera visita.
  - Se confirma el crema `#E9DFBD` como único acento de la paleta; el resto de colores se limita a la sección 3 del roadmap.
- Alcance: solo presentación y cambio de nombre. No se modifican lógica de acceso, visitas, comentarios, base de datos ni el contenido de la hoja publicada.
- Inventario completo de referencias al nombre anterior, recursos de GitHub/Cloudflare y restos de estética Y2K en `docs/rediseno-inventario.md`. Los documentos históricos de `docs/` no se reescriben; los nombres activos y textos visibles se actualizan en R1–R7.
- Hallazgos de disponibilidad: el usuario de GitHub `unknown` pertenece a otra persona y `unknown.github.io` no está disponible; `unknown.xyz` ya está registrado; `unknown.pages.dev` no resuelve actualmente; el GitHub Pages antiguo `https://st4rbl33d1ng.github.io/unknown/` sigue activo (200) y debe retirarse o redirigirse en R1/R9.
- **Fase R0 aceptada**: rama y etiqueta creadas e inventario entregado. Siguiente fase: R1 (renombrado y link público).

## Rediseño unknown — Fase R2 (2026-12-23)

- Se sustituyeron las fuentes Y2K `@fontsource/vt323` y `@fontsource/special-elite` por una única familia monoespaciada autoalojada: **`@fontsource/jetbrains-mono`** (pesos `400` y `700`). Sin otras familias cargadas.
- Se reescribió `web/src/styles/global.css` con los tokens de diseño de la sección 3 del roadmap:
  - Paleta estricta: `--bg: #000000`, `--surface: #0a0a0a`, `--border: #1f1f1f`, `--text: #e8e8e8`, `--text-secondary: #8a8a8a`, `--text-muted: #4a4a4a`, `--accent: #e9dfbd`.
  - Espaciados (`--space-1` a `--space-6`), escala tipográfica (`--text-xs` a `--text-2xl`), bordes (`--edge`) y radios pequeños/cero (`--radius-none: 0`, `--radius-sm: 2px`).
  - Clase utilitaria `.error-text` en gris (`--text-secondary`) con texto tachado, sin rojo.
- Se retiraron los artefactos visuales Y2K: fondo de renglones, biseles `.bevel`, hoja perforada/esquina doblada `.sheet`, marquesina (`Marquee.astro` y animación `drift`), odómetro (`Odometer.astro`), filtro `grayscale(1)` en `post.astro` y arte ASCII en `404.astro`. Se actualizó `web/public/favicon.svg` a un ícono terminal mínimo (`u_`) usando solo la paleta R2 y se ajustó `theme-color` a `#000000`.
- Se añadieron las pruebas automáticas `tests/design-tokens.test.mjs` que validan: única dependencia `@fontsource/jetbrains-mono`, ausencia de colores hex/rgb/hsl fuera de la paleta R2 y ausencia de restos Y2K en `web/src`.
- No se modificó la lógica de acceso, tokens, visitas, comentarios ni base de datos. Siguiente fase: R3 (componentes: barra lateral, fila de post, modal, campo con prompt `>`, botones de texto, etiquetas y comentario estilo registro de terminal).

## Rediseño unknown — Fase R3 (2026-12-23)

- Se crearon los componentes reutilizables de la estética terminal en `web/src/components/`:
  - `Sidebar.astro`: barra lateral izquierda con logo `unknown_` (cursor `_` en crema `#E9DFBD`) y navegación (`posts`, `etiquetas`, `buscar`, `rss`, `acerca de`). En móvil (`<= 768px`) pasa a barra superior.
  - `PostRow.astro` + `VisitBar.astro`: fila densa con título, metadatos tenues (`etiqueta · estado`), barrita de visitas en `#E9DFBD`, contador tabular y fecha; la fila seleccionada se marca con borde izquierdo y texto en crema.
  - `TerminalModal.astro`: modal centrado con fondo oscurecido (`opacity` sobre `--bg`, sin `rgba()` para mantener el control estricto de paleta), cabecera con título a la izquierda y `[ESC]` a la derecha. En móvil ocupa toda la pantalla.
  - `TerminalInput.astro`: entrada con prompt `>` en `#E9DFBD` y estado de error en gris tachado (`.error-text`).
  - `TextButton.astro`: botón/enlace de texto con atajo entre corchetes (`[enter] abrir`).
  - `TagBadge.astro`: etiqueta plana (`#tag`) con estado activo en crema.
  - `CommentLog.astro`: comentario estilo registro de terminal (`[fecha] alias: mensaje`).
- Se añadieron los estilos y reglas responsivas en `web/src/styles/global.css` usando exclusivamente los tokens de R2.
- Se actualizó `web/src/pages/components.astro` para mostrar el catálogo completo con `app-frame` y barra lateral.
- No se modificó la lógica de acceso, visitas, comentarios ni base de datos. Siguiente fase: R4 (pantallas reales: index, modal de pregunta, post, buscador, etiquetas, acerca de, 404 y bloqueo por intentos; sin modal de bienvenida por decisión del dueño).

## Rediseño unknown — Fases R4, R5 y R6 (2026-12-23)

### Fase R4 — Pantallas

- **`index.astro` + `web/src/scripts/index.ts`:** layout `app-frame` con `Sidebar`, buscador con prompt `>`, chips de etiquetas generados desde `/api/posts`, lista de filas densas (`post-row`) y sección `#acerca` con enlaces a RSS y `/components/`. No se añade modal de bienvenida por decisión del dueño en R0.
- **Modal de pregunta y bloqueo:** usa `TerminalModal` con título a la izquierda, `[ESC]` a la derecha y entrada `>`. Los errores (401, red y bloqueo 429 por intentos) se muestran en gris tachado (`.error-text`).
- **`post.astro` + `web/src/scripts/post.ts`:** columna de lectura de `70ch`, barra de visitas con `#E9DFBD` y contador tabular, comentarios estilo registro de terminal (`[fecha] alias: mensaje` renderizado solo con `textContent`) y formulario con prompt `>` y Turnstile intacto.
- **`404.astro`:** integrado en `app-frame` con `Sidebar` y mensaje `unknown: comando no encontrado`.

### Fase R5 — Teclado y movimiento

- Atajos en el índice: `j`/`k` (y flechas abajo/arriba) para mover la fila seleccionada, `enter` para abrir la entrada o el modal de llave, `/` para enfocar el buscador y `esc` para cerrar el modal o salir del buscador. Se ignoran dentro de `<input>`/`<textarea>` salvo `esc`.
- En `post.astro`, `esc` vuelve al índice cuando el foco no está en un campo de texto.
- Pista de atajos visible en pantalla.
- Movimiento mínimo: cursor parpadeante `.cursor-blink` en el logo `unknown_` y efecto máquina de escribir en la pregunta del modal; ambos se desactivan con `prefers-reduced-motion: reduce`.

### Fase R6 — Imágenes con dithering

- El bucket privado R2 (`unknown-images`) conserva intacto el archivo original y sigue sirviendo imágenes exclusivamente con sesión válida (`Authorization: Bearer`).
- En el cliente (`web/src/scripts/post.ts`), tras descargar el blob autenticado, se aplica **dithering Floyd-Steinberg de 1 bit** en `<canvas>` con tinte crema `#E9DFBD` sobre fondo oscuro `#000000` (con `image-rendering: pixelated` y fallback seguro al blob original si el entorno no dispone de `createImageBitmap`/Canvas 2D).
- No se modificó la lógica de acceso, visitas, comentarios ni base de datos. Siguiente fase: R7 (panel admin).

## Rediseño unknown — Fases R7, R8 y R9 (2026-12-23)

### Fase R7 — Panel admin

- Se rediseñó `api/src/admin.ts` aplicando la paleta exacta de la sección 3 (`#000000`, `#0a0a0a`, `#1f1f1f`, `#e8e8e8`, `#8a8a8a`, `#4a4a4a`, `#e9dfbd`), superficies planas sin biseles ni renglones, foco visible en `#E9DFBD`, títulos y cabecera actualizados (`admin // unknown`, `unknown_ admin`) y copy actualizado (`entrada`/`entradas`).
- Se conserva la fuente monoespaciada del sistema (`ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace`) para mantener intacta la CSP estricta con nonce (`default-src 'none'; style-src 'nonce-...'`).
- No se modificó ninguna ruta administrativa, validación de identidad de Cloudflare Access, comprobación de origen, hash PBKDF2 ni operación D1/R2.

### Fase R8 — Móvil y accesibilidad

- En `web/src/styles/global.css` (`<= 768px`), se ampliaron los objetivos táctiles mínimos (`44px` en `.nav-link`, `.text-button`, `.post-row-button`; `36px` en `.tag-badge`), y se añadió `max-height: 100vh; overflow-y: auto` al modal en móvil para evitar cortes en preguntas largas.
- Se verificó contraste en textos principales (`#E8E8E8` sobre `#000000` ≈ 17:1, `#8A8A8A` ≈ 6.1:1, `#E9DFBD` ≈ 15.8:1) y foco visible en `#E9DFBD`. `#4A4A4A` se reserva únicamente a metadatos secundarios/hints según la paleta de la sección 3.

### Fase R9 — Verificación y pendientes de lanzamiento

- Se comprobaron compilación web, typecheck de API, ESLint, pruebas de tokens/paleta/Y2K (`tests/design-tokens.test.mjs`) y sanitización XSS (`tests/rendering.xss.test.mjs`).
- Cabeceras de seguridad (`_headers`) y `noindex` (`robots.txt` y `SiteLayout.astro`) siguen activos.
- Pendientes para publicar en producción: completar las referencias restantes de R1 (`web/public/_headers`, `api/src/index.ts`, `package.json`, `web/package.json`, `api/package.json`), revisión visual manual en escritorio y teléfono físico, prueba de imagen real con dithering, prueba de creación/publicación desde móvil en el admin, despliegue de Workers/Pages y retiro del link antiguo y de la rama `rediseno-unknown`.

### Decisión de alcance del renombrado (2026-12-23)

- Por decisión del dueño, el renombrado a `unknown` aplica **únicamente al link público (`https://unknown.pages.dev`) y a lo que el usuario ve** (interfaz, títulos, favicon, RSS y panel admin).
- El backend y sus recursos en Cloudflare conservan sus nombres originales (`unknow-api`, `unknow-admin`, `unknow-db`, `unknow-images`), evitando recrear secretos, migraciones o políticas de Access.
- `api/wrangler.jsonc` y `api/wrangler-admin.jsonc` apuntan a `unknow-db` con `"binding": "DB"` y `unknow-images`; `CORS_ORIGIN` incluye `https://unknown.pages.dev` y `_headers` mantiene `connect-src` hacia `https://unknow-api.aaronigruwu.workers.dev`.

## Animaciones del index — Fases M0–M7 (2026-12-23)

- **Configuración centralizada (`web/src/scripts/motion-config.ts`)**: todos los efectos (`boot`, `logo`, `rows`, `stars`, `unlock`) tienen interruptor individual, tiempos y posiciones configurables a ~10 FPS en un único reloj compartido (`web/src/scripts/motion.ts`) que se pausa cuando `document.hidden` y se desactiva bajo `prefers-reduced-motion: reduce`.
- **Pendientes resueltos por el dueño**:
  - **Estrellas ASCII**: 5 estrellas centradas horizontalmente (`xPct` entre `44%` y `56%`) en el espacio vacío bajo la lista, con parpadeo independiente (2.6–5.2 s), desplazamiento mínimo cada 10 s y paralaje + encendido en crema `#E9DFBD` en escritorio.
  - **Etiquetas en el index**: censuradas en reposo (`#███████` con parpadeo ocasional de un bloque) y reveladas mediante descifrado al pasar el cursor o enfocar la fila con teclado; el `aria-label` del botón conserva la descripción completa para lectores de pantalla.
- **Arranque y desbloqueo**: secuencia `> conectando...` solo en la primera visita de la sesión (`sessionStorage`), saltable con cualquier tecla o clic; barra `descifrando [▮▮▯▯▯▯]` al enviar la llave y revelado bloque por bloque (máx. 1.5 s) tras desbloquear.
- **Nota de Fase M0**: no se creó rama ni etiqueta Git porque `git` no está instalado en el `PATH` del entorno actual.
