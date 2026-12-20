# Decisiones técnicas

## Fase 0 — Preparación
- La página inicial de aceptación será un `index.html` estático mínimo, apto para GitHub Pages y en escala de grises. Es provisional y no fija la elección de framework de la Fase 1.
- Se añadirá un flujo de GitHub Actions para publicar la raíz del repositorio en GitHub Pages al hacer push. La activación en la configuración del repositorio requiere que este exista en GitHub.
- No se guardan credenciales ni secretos en el repositorio. La cuenta y los recursos de Cloudflare se configuran en la cuenta del dueño.
- El repositorio remoto de la Fase 0 se creó como público con el nombre `unknow`; Pages requiere que la página de hola sea accesible públicamente para esta aceptación.
- GitHub Pages se configuró con fuente GitHub Actions y el workflow `.github/workflows/pages.yml`. La URL inicial verificada es `https://st4rbl33d1ng.github.io/unknow/`.
- La identidad de autor de Git se configuró solo en este repositorio usando el nombre de usuario de GitHub y su dirección `users.noreply.github.com`; no se modificó configuración global.
- El dueño completó el alta de Cloudflare y eligió iniciar sesión con GitHub. Las credenciales y la sesión permanecen fuera del repositorio.
