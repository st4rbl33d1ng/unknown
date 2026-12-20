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

- Se eligió Astro para el frontend estático. El entorno local usa Node.js 20.18.0; Astro 5 admite Node 20.3+, mientras que la versión principal actual requiere Node 22.23.4+. Por compatibilidad local se fija Astro 5.18.2.
- Se usa npm workspaces para mantener `web` y `api` en un único repositorio y un comando raíz para desarrollo, comprobaciones y despliegue.
- Se fija Wrangler 4.80.0, cuya versión mínima de Node es 20.3, para que el Worker local funcione con el Node instalado. Se fija Hono 4.13.27, compatible con Node 16+, para que la API también pueda ejecutarse en esta máquina y recoger correcciones recientes.
- El sistema local tiene Node 20.18.1. Se usa la compilación de Astro como comprobación del frontend; se omite `astro check` porque su dependencia más reciente requiere Node 20.19 y falla en este entorno. Se usa Prettier con `prettier-plugin-astro` 0.14.1 para dar formato a los archivos Astro con el Node disponible.
- Astro se declara como dependencia de desarrollo porque solo se usa para generar el sitio estático; el despliegue contiene únicamente `web/dist`. La auditoría de npm reporta avisos críticos en Astro 5.18.2, cuya corrección disponible requiere una versión principal posterior y Node 22. Se registra para actualizar el runtime y revisar la migración antes de usar Astro con entradas no confiables.
- El workflow de Pages construye `web/dist` con Node 22 en GitHub Actions antes de publicarlo; así el sitio se genera en CI desde el código fuente del frontend.
- El comando raíz `npm run dev` levanta Astro y Wrangler juntos. `npm run deploy` compila, despliega el Worker con Wrangler y hace push para activar el despliegue de Pages por GitHub Actions. Wrangler requiere una sesión local iniciada con `npx wrangler login`.
