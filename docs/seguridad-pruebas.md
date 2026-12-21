# Revisión de seguridad — Fase 9

Revisión local realizada sobre el Worker de desarrollo y el build estático. No incluye una prueba ofensiva externa ni sustituye una auditoría independiente.

## Pruebas ejecutadas

| Prueba                                                  | Resultado                                                                                                                      |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Pedir un post directamente sin token                    | 401; cuerpo no entregado y respuesta `no-store`.                                                                               |
| Consultar el índice público                             | 200; solo contiene slug, título, pregunta y estado de desbloqueo; no incluye Markdown.                                         |
| Enviar una respuesta incorrecta y un slug inexistente   | Ambos responden 401 con el mismo cuerpo.                                                                                       |
| Enviar un cuerpo API de más de 128 KB                   | 413.                                                                                                                           |
| Revisar encabezados del Worker                          | Incluye `nosniff`, `DENY`, HSTS, `no-referrer`, `Permissions-Policy` y `no-store` para API.                                    |
| Revisar CSP y caché del panel                           | CSP con nonce aleatorio, `default-src 'none'`, `frame-ancestors 'none'` y `no-store`.                                          |
| Verificar acceso administrativo sin identidad de Access | En producción responde 403 en `/admin` y `/api/admin/posts`; la prueba se hizo antes de los últimos encabezados.               |
| Revisar controles de entrada del admin                  | Nombres de etiquetas sin slug alfanumérico se rechazan; clave de imagen se limita a 512 caracteres y extensiones jpg/png/webp. |

## Límites y pendientes

- El build incluye `web/dist/_headers` con CSP, HSTS y demás cabeceras. Aún no se pudo crear/desplegar Pages ni verificar esas cabeceras en HTTP. La creación de un token Pages Edit está pendiente de completar su rotación segura; la aprobación del dueño ya fue solicitada.
- La activación de Cloudflare Access y la prueba con la identidad real del dueño siguen pendientes por la activación de Zero Trust que el dueño dejó en pausa. Los endpoints administrativos permanecen cerrados mientras tanto.
- El Worker actualizado se desplegó y la verificación de producción confirmó `/api/health` 200 con HSTS, `/api/posts` 200 con `no-store` y sin Markdown, lectura directa sin token 401, y `/admin` sin identidad de Access 403. La web estática con CSP meta y `robots.txt` está construida localmente; aún no se publicó un nuevo build de Pages.
- La revisión manual cubrió la barrera sin token y respuesta idéntica para slug inexistente/incorrecto; las fases 4 y 7 documentan el bloqueo por intentos y la representación literal de etiquetas en comentarios. Falta una revisión XSS completa en navegador y pruebas móviles de Fase 10.
