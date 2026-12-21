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
- Access aún requiere activar Zero Trust Free desde el panel; el checkout pide aceptar los términos y permitir cargos mensuales si se supera el límite gratuito. El dueño dejó explícitamente esa activación pendiente. La prueba final con la identidad del dueño, el bloqueo externo mediante Access y la publicación desde teléfono permanecen pendientes; Fase 8 no se acepta hasta comprobarlas.
- Por instrucción del dueño se continuará con las fases restantes mientras la activación de Access queda pendiente. Esta excepción de secuencia no modifica los criterios de aceptación de Fase 8 ni la marca como completada.

## Fase 9 — Seguridad y endurecimiento

- Por decisión explícita del dueño, los tokens firmados duran 24 horas. Al desplegarlo, los tokens anteriores de siete días dejarán de ser válidos; el frontend debe pedir de nuevo la respuesta cuando expire la sesión.
- El Worker agrega `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` y HSTS a todas sus respuestas; las rutas API llevan además `Cache-Control: no-store`. El panel administrativo genera una CSP estricta con nonce aleatorio para sus estilos y script.
- La web estática incluye CSP, `noindex` y `robots.txt` con rastreo deshabilitado. Cloudflare Pages permite cabeceras HTTP mediante `web/public/_headers`; el workflow de GitHub Actions despliega el build. El nivel Free permite 500 builds mensuales y hasta 20 000 archivos por sitio (documentación consultada el 2026-12-20).
- Las solicitudes de escritura de la API se limitan a 128 KB cuando incluyen `Content-Length`; las etiquetas deben producir un slug válido y las claves de imágenes se limitan a 512 caracteres. Las respuestas API no se guardan en caché.
- La comprobación de producción no autoriza las rutas admin sin Cloudflare Access; el dueño dejó pendiente la activación de Zero Trust. Esa aceptación de Fase 8 continúa bloqueada.

- Por autorización del dueño, el frontend migra de GitHub Pages a Cloudflare Pages en el nivel gratuito. El proyecto `unknow` quedó publicado en `https://unknow-9ns.pages.dev` (subdominio asignado por Cloudflare), sale en raíz y publica CSP, HSTS, X-Frame-Options y demás encabezados desde `_headers`. El token que se expuso durante su alta fue revocado; se creó uno nuevo con alcance Pages: Edit y expiración anual, y se guardó como secreto `CLOUDFLARE_API_TOKEN` en GitHub Actions. La variable `CLOUDFLARE_ACCOUNT_ID` también está configurada. El workflow despliega por Wrangler en cada push a `main`. La API admite los orígenes del Pages anterior y nuevo hasta completar la migración. Falta añadir `unknow-9ns.pages.dev` a los dominios permitidos del widget Turnstile y confirmar el despliegue automático de GitHub Actions.
- La verificación del sitio publicado encontró que CSP bloqueaba los scripts inline. Al importar módulos pequeños, Astro todavía los dejaba inline; la solución es compilar los dos scripts a archivos estáticos con esbuild y referenciarlos con `src` explícito. La configuración del API y la sitekey de Turnstile se inyecta en metadatos de la página. El build local confirma que el HTML referencia el archivo externo. La comprobación HTTP del API confirmó que `/api/posts` y el preflight CORS permiten el host Pages; falta confirmar en el navegador que el índice renderice después de que Actions publique esta última corrección.
- La tarifa Free de Pages documenta 500 builds al mes y máximo de 20 000 archivos por sitio; no requiere cambiar el Worker ni D1 de plan. Referencias: https://developers.cloudflare.com/pages/platform/limits/ y https://developers.cloudflare.com/pages/configuration/headers/.
