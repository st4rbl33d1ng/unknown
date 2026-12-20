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
token HMAC-SHA-256 de siete días si coincide. El token se presenta como
`Authorization: Bearer <token>` para leer `GET /api/posts/:slug`.

Cinco respuestas incorrectas activan una espera de 15 minutos; el siguiente
intento recibe 429. La huella de limitación se calcula con HMAC del secreto de
rate limit, la IP efímera recibida por Cloudflare y la llave. D1 guarda solo esa
huella y tiempos, nunca la IP.

La API permite CORS solo desde `https://st4rbl33d1ng.github.io`; el entorno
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
