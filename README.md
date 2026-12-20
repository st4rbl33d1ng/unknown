# unknow

Esqueleto inicial del blog privado. El frontend estático se encuentra en `web`,
la API Hono para Cloudflare Workers en `api`, las migraciones futuras de D1 en
`db` y las decisiones del proyecto en `docs`.

## Requisitos

- Node.js 20.18 o posterior (Astro 5; el despliegue de GitHub Actions usa Node 22).
- npm 10 o posterior.

## Desarrollo local

```sh
npm ci
npm run dev
```

Frontend: `http://127.0.0.1:4321/unknow/`  
API de prueba: `http://127.0.0.1:8787/api/health`

## Comprobaciones y compilación

```sh
npm run check
npm run build
```

## Despliegue

Inicia Wrangler una vez con `npx wrangler login`. Después de crear y confirmar
los cambios en Git, ejecuta:

```sh
npm run deploy
```

El comando compila el frontend, despliega la API en Cloudflare Workers y hace
push de la rama actual. GitHub Actions publica `web/dist` en GitHub Pages al
recibir ese push. No se guardan credenciales en el repositorio.
