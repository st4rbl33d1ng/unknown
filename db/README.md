# Base de datos D1

El esquema vive en `db/migrations`. Wrangler conserva el registro de migraciones
aplicadas para que repetir el comando no vuelva a ejecutar una migración.

## Desarrollo local

Desde la raíz del repositorio:

```powershell
npm run db:migrate:local
npm run db:query:local
```

La segunda orden comprueba que existan dos llaves, tres publicaciones y sus
relaciones. Wrangler guarda el SQLite local en `api/.wrangler/`, ignorado por
Git.

## Base remota

La base Cloudflare se llama `unknown-db`. La persona propietaria debe iniciar la
sesión de Wrangler con `npx wrangler login` si aún no lo hizo. Después se puede
aplicar y consultar con:

```powershell
npm run db:migrate:remote
npm run db:query:remote
```

Los datos de semilla son ficticios. Sus respuestas se guardan solo como PBKDF2
con sal; no hay respuestas en texto plano en SQL. No se debe reutilizar estas
llaves como secretos reales.
