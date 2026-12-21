import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wrangler = join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const backupOutput = process.env.BACKUP_OUTPUT_DIR;
const restoreOutput = process.env.RESTORE_STATE_DIR;
const backupDir = backupOutput ? resolve(backupOutput) : '';
const restoreState = restoreOutput ? resolve(restoreOutput) : '';
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const database = 'unknow-db';

if (!accountId || !backupOutput || !restoreOutput) {
  throw new Error('Faltan variables para el respaldo privado de D1.');
}
function isWithin(child, parent) {
  const path = relative(resolve(parent), resolve(child));
  return path !== '' && !path.startsWith('..') && !isAbsolute(path);
}

const runnerTemp = resolve(process.env.RUNNER_TEMP ?? root);
if (!isWithin(backupDir, runnerTemp)) {
  throw new Error(
    'La carpeta del respaldo debe estar dentro del área temporal.',
  );
}
if (!isWithin(restoreState, runnerTemp)) {
  throw new Error(
    'La restauración de prueba debe estar dentro del área temporal.',
  );
}

function runWrangler(args, label) {
  const result = spawnSync(process.execPath, [wrangler, ...args], {
    cwd: root,
    env: process.env,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.status !== 0) {
    // Wrangler's export output can contain a temporary signed download URL.
    // Never copy its captured output into CI logs.
    throw new Error(
      `${label} falló (código ${result.status ?? 'desconocido'}).`,
    );
  }
  return result.stdout;
}

function parseJsonOutput(output, label) {
  const start = output.search(/[\[{]/);
  if (start < 0) throw new Error(`${label}: respuesta JSON vacía.`);
  try {
    return JSON.parse(output.slice(start));
  } catch {
    throw new Error(`${label}: respuesta JSON inválida.`);
  }
}

const sqlFile = join(backupDir, 'database.sql');
const imagesFile = join(backupDir, 'images.json');
const manifestFile = join(backupDir, 'manifest.json');
const countsSql = `SELECT
  (SELECT COUNT(*) FROM posts) AS posts,
  (SELECT COUNT(*) FROM keys) AS keys,
  (SELECT COUNT(*) FROM post_keys) AS post_keys,
  (SELECT COUNT(*) FROM views) AS views,
  (SELECT COUNT(*) FROM daily_view_fingerprints) AS daily_view_fingerprints,
  (SELECT COUNT(*) FROM comments) AS comments,
  (SELECT COUNT(*) FROM tags) AS tags,
  (SELECT COUNT(*) FROM post_tags) AS post_tags,
  (SELECT COUNT(*) FROM images) AS images,
  (SELECT COUNT(*) FROM unlock_attempts) AS unlock_attempts,
  (SELECT COUNT(*) FROM comment_rate_limits) AS comment_rate_limits;`;

await mkdir(backupDir, { recursive: true });
await mkdir(restoreState, { recursive: true });

const remoteCountsOutput = runWrangler(
  [
    'd1',
    'execute',
    database,
    '--remote',
    '--config',
    'api/wrangler.jsonc',
    '--command',
    countsSql,
    '--json',
  ],
  'Lectura de verificación remota',
);
const remoteCounts = parseJsonOutput(remoteCountsOutput, 'Conteos remotos')?.[0]
  ?.results?.[0];
if (!remoteCounts) throw new Error('No se obtuvieron conteos de D1 remoto.');

runWrangler(
  [
    'd1',
    'export',
    database,
    '--remote',
    '--config',
    'api/wrangler.jsonc',
    '--output',
    sqlFile,
    '--skip-confirmation',
  ],
  'Exportación de D1',
);

const imagesSql = `SELECT i.id,i.post_id AS postId,p.slug AS postSlug,i.object_key AS objectKey,
  i.alt_text AS altText,i.created_at AS createdAt
  FROM images i JOIN posts p ON p.id=i.post_id ORDER BY i.created_at,i.id;`;
const imageOutput = runWrangler(
  [
    'd1',
    'execute',
    database,
    '--remote',
    '--config',
    'api/wrangler.jsonc',
    '--command',
    imagesSql,
    '--json',
  ],
  'Exportación de la lista de imágenes',
);
const images = parseJsonOutput(imageOutput, 'Lista de imágenes')?.[0]?.results;
if (!Array.isArray(images))
  throw new Error('No se pudo leer la lista de imágenes.');
if (images.length !== Number(remoteCounts.images)) {
  throw new Error('La lista exportada no coincide con la tabla de imágenes.');
}
await writeFile(imagesFile, `${JSON.stringify(images, null, 2)}\n`, {
  mode: 0o600,
});

runWrangler(
  [
    'd1',
    'execute',
    database,
    '--local',
    '--persist-to',
    restoreState,
    '--config',
    'api/wrangler.jsonc',
    '--file',
    sqlFile,
  ],
  'Restauración de prueba',
);
const localCountsOutput = runWrangler(
  [
    'd1',
    'execute',
    database,
    '--local',
    '--persist-to',
    restoreState,
    '--config',
    'api/wrangler.jsonc',
    '--command',
    countsSql,
    '--json',
  ],
  'Verificación de la base restaurada',
);
const localCounts = parseJsonOutput(
  localCountsOutput,
  'Conteos restaurados',
)?.[0]?.results?.[0];
if (!localCounts)
  throw new Error('No se obtuvieron conteos de la restauración.');
for (const [table, count] of Object.entries(remoteCounts)) {
  if (Number(localCounts[table]) !== Number(count)) {
    throw new Error(`La restauración no coincide en la tabla ${table}.`);
  }
}
const restoredImagesOutput = runWrangler(
  [
    'd1',
    'execute',
    database,
    '--local',
    '--persist-to',
    restoreState,
    '--config',
    'api/wrangler.jsonc',
    '--command',
    imagesSql,
    '--json',
  ],
  'Verificación de imágenes restauradas',
);
const restoredImages = parseJsonOutput(
  restoredImagesOutput,
  'Imágenes restauradas',
)?.[0]?.results;
if (JSON.stringify(restoredImages) !== JSON.stringify(images)) {
  throw new Error('La restauración perdió o alteró metadatos de imágenes.');
}

const foreignKeysOutput = runWrangler(
  [
    'd1',
    'execute',
    database,
    '--local',
    '--persist-to',
    restoreState,
    '--config',
    'api/wrangler.jsonc',
    '--command',
    'PRAGMA foreign_key_check;',
    '--json',
  ],
  'Comprobación de relaciones restauradas',
);
const foreignKeys = parseJsonOutput(
  foreignKeysOutput,
  'Relaciones restauradas',
);
if (foreignKeys.some((result) => (result.results ?? []).length > 0)) {
  throw new Error('La restauración contiene referencias rotas.');
}

const sql = await readFile(sqlFile);
const imageJson = await readFile(imagesFile);
const manifest = {
  createdAt: new Date().toISOString(),
  database: 'unknow-db',
  counts: remoteCounts,
  sha256: {
    database: createHash('sha256').update(sql).digest('hex'),
    images: createHash('sha256').update(imageJson).digest('hex'),
  },
  restoreVerified: true,
};
await writeFile(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`, {
  mode: 0o600,
});
console.log('Respaldo de D1 verificado; conteos y referencias coinciden.');
