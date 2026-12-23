# Worker API

## Secretos locales

`wrangler dev` lee `api/.dev.vars`. Copia `.dev.vars.example` como `.dev.vars` y
genera valores aleatorios e independientes de al menos 32 caracteres para
`TOKEN_SECRET` y `RATE_LIMIT_SECRET`. `.dev.vars` está ignorado por Git. En
Cloudflare estos valores se configurarán con `wrangler secret put`; nunca se
guardan en archivos versionados.

## Puerta de acceso

`POST /api/unlock` recibe `{ "slug": "...", "answer": "..." }`. Normaliza
minúsculas, acentos y espacios, compara PBKDF2-SHA-256 con sal y devuelve un
token HMAC-SHA-256 de 24 horas si coincide. El token se presenta como
`Authorization: Bearer <token>` para leer `GET /api/posts/:slug`.

Cinco respuestas incorrectas activan una espera de 15 minutos; el siguiente
intento recibe 429. La huella de limitación se calcula con HMAC del secreto de
rate limit, la IP efímera recibida por Cloudflare y la llave. D1 guarda solo esa
huella y tiempos, nunca la IP.

La API permite CORS desde `https://st4rbl33d1ng.github.io` durante la migración y `https://unknow-9ns.pages.dev`; el entorno
local usa `http://127.0.0.1:4321`. Para conectar Pages a una API desplegada,
configura la variable de GitHub Actions `PUBLIC_API_BASE_URL` con el origen del
Worker, por ejemplo `https://unknow-api.<subdominio>.workers.dev`.

## Comentarios

`GET` y `POST /api/posts/:slug/comments` exigen una llave activa del post.
Los comentarios se publican al instante como texto plano, con alias opcional,
Turnstile verificado en el servidor, honeypot y límite de tres envíos por llave
y huella HMAC de IP en diez minutos. La API nunca guarda la IP. El secreto real
se configura como `TURNSTILE_SECRET_KEY` en Cloudflare; el sitekey público se
configura como `PUBLIC_TURNSTILE_SITE_KEY` en GitHub Actions. Los valores de
`.env.example` son únicamente las claves de prueba oficiales de Cloudflare.

## Administración

El panel se sirve en `https://unknow-api.<subdominio>.workers.dev/admin` y
usa `/api/admin/*` en el mismo origen. En producción, crea dos aplicaciones de
Cloudflare Access para los patrones `/admin*` y `/api/admin*` del hostname del
Worker, ambas con una política Allow para el correo exacto del dueño. Configura
el mismo correo como secreto `ADMIN_OWNER_EMAIL` del Worker. El Worker también
comprueba la identidad validada por `ctx.access`, así que las rutas fallan de
forma cerrada mientras Access o el correo no estén configurados.

En desarrollo, `.dev.vars` puede usar el correo ficticio
`owner@localhost.invalid`; `wrangler.jsonc` simula esa identidad únicamente en
`wrangler dev`. Las respuestas de las llaves se normalizan y se guardan como
PBKDF2-SHA-256 con sal aleatoria, nunca en texto plano. La carga administrativa
comprime imágenes permitidas a WebP y las guarda en el bucket privado `IMAGES`;
la API pública solo entrega un archivo después de verificar el token del post.
El router administrativo aplica los límites de cuerpo (128 KB para JSON y
4,1 MB para la carga de imágenes) después de validar identidad y origen, tanto
en el Worker público como en `unknow-admin`. El respaldo semanal a un
repositorio privado se configura en `.github/workflows/backup-weekly.yml`.
