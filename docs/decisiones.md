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
- El lockfile npm generado en Windows omitió los binarios opcionales de Rolldown para Linux y causó un fallo en GitHub Actions. En CI se usa `npm install --include=optional` para resolver el binario nativo de la plataforma de publicación; se conserva `package-lock.json` para fijar el resto de versiones.
- El comando raíz `npm run dev` levanta Astro y Wrangler juntos. `npm run deploy` compila, despliega el Worker con Wrangler y hace push para activar el despliegue de Pages por GitHub Actions. Wrangler requiere una sesión local iniciada con `npx wrangler login`.
