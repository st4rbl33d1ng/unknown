# Decisiones técnicas

## Fase 0 — Preparación
- La página inicial de aceptación será un `index.html` estático mínimo, apto para GitHub Pages y en escala de grises. Es provisional y no fija la elección de framework de la Fase 1.
- Se añadirá un flujo de GitHub Actions para publicar la raíz del repositorio en GitHub Pages al hacer push. La activación en la configuración del repositorio requiere que este exista en GitHub.
- No se guardan credenciales ni secretos en el repositorio. La cuenta y los recursos de Cloudflare se configuran en la cuenta del dueño.
