#!/usr/bin/env node
/**
 * build:ascii — ingesta automática de obras ASCII.
 *
 * Lee el catálogo `web/src/data/ascii-posts.ts`, toma cada HTML original de
 * `web/src/ascii-works/<file>` y genera:
 *   - `web/public/ascii/<slug>.js`      scripts ejecutables, sin modificar su código
 *   - `web/src/generated/ascii/<slug>.json`  { bodyHtml, dataBlocksHtml, scopedCss, scriptSrc }
 *
 * El HTML interno del body se conserva tal cual (IDs, canvas, botones), los
 * bloques de datos `text/plain` / `application/json` se mantienen íntegros y el
 * CSS interno se encapsula bajo `.ascii-work[data-slug="<slug>"]` para que no
 * contamine `global.css` y para que no pueda redefinir los tokens del tema.
 */
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');
const catalogPath = path.join(webRoot, 'src', 'data', 'ascii-posts.ts');
const worksDir = path.join(webRoot, 'src', 'ascii-works');
const generatedDir = path.join(webRoot, 'src', 'generated', 'ascii');
const publicAsciiDir = path.join(webRoot, 'public', 'ascii');
const STATIC_PUBLIC_FILES = new Set(['gallery-nav.js']);

/** Tipos de <script> que son datos y no se ejecutan. */
const DATA_SCRIPT_TYPES = new Set(['text/plain', 'application/json']);

/** Tokens del tema que ninguna obra puede redefinir en su CSS encapsulado. */
const PROTECTED_TOKENS = new Set([
  '--bg',
  '--surface',
  '--border',
  '--text',
  '--text-secondary',
  '--text-muted',
  '--accent',
  '--font-mono',
  '--text-xs',
  '--text-sm',
  '--text-base',
  '--text-lg',
  '--text-xl',
  '--text-2xl',
  '--leading-tight',
  '--leading-base',
  '--space-1',
  '--space-2',
  '--space-3',
  '--space-4',
  '--space-5',
  '--space-6',
  '--radius-none',
  '--radius-sm',
  '--edge',
]);

/** At-rules con bloque cuyos hijos son reglas que también deben encapsularse. */
const GROUPING_AT_RULES = new Set([
  'media',
  'supports',
  'container',
  'layer',
  'document',
  '-moz-document',
  'scope',
  'starting-style',
]);

/** At-rules con bloque cuyo contenido no son selectores normales. */
const RAW_AT_RULES = new Set([
  'keyframes',
  '-webkit-keyframes',
  '-moz-keyframes',
  '-o-keyframes',
  'font-face',
  'property',
  'counter-style',
  'font-feature-values',
  'font-palette-values',
  'page',
]);

/* ------------------------------------------------------------------ */
/* Utilidades de lectura HTML                                          */
/* ------------------------------------------------------------------ */

function getAttribute(attrs, name) {
  const re = new RegExp(
    `(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`,
    'i',
  );
  const m = re.exec(attrs);
  if (!m) return null;
  return m[1] ?? m[2] ?? m[3] ?? '';
}

function extractBody(html) {
  const open = /<body\b[^>]*>/i.exec(html);
  if (!open) throw new Error('no se encontró <body>');
  const start = open.index + open[0].length;
  const close = html.toLowerCase().lastIndexOf('</body');
  if (close < start) throw new Error('no se encontró </body>');
  return { openTag: open[0], body: html.slice(start, close) };
}

/**
 * Extrae los <style> del documento completo y devuelve el CSS concatenado.
 */
function extractStyles(html) {
  const styles = [];
  const re = /<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) styles.push(m[1]);
  return styles.join('\n');
}

/**
 * Saca del body los <script>: los de datos se conservan tal cual en
 * `dataBlocks`; los ejecutables se acumulan en `executable`. Devuelve el body
 * sin etiquetas <script>.
 */
async function extractScripts(body, htmlPath) {
  const dataBlocks = [];
  const executable = [];
  const bodyHtml = body.replace(
    /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi,
    (full, attrs, inner) => {
      const type = (getAttribute(attrs, 'type') ?? '').trim().toLowerCase();
      if (DATA_SCRIPT_TYPES.has(type)) {
        dataBlocks.push(full);
        return '';
      }

      const src = getAttribute(attrs, 'src');
      if (src) {
        const trimmed = src.trim();
        if (
          /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(trimmed) ||
          /^data:/i.test(trimmed)
        ) {
          throw new Error(
            `<script src="${trimmed}"> externo no permitido por script-src 'self'`,
          );
        }
        const scriptPath = path.resolve(
          path.dirname(htmlPath),
          trimmed.split(/[?#]/)[0],
        );
        executable.push({ external: scriptPath });
        return '';
      }

      if (
        (getAttribute(attrs, 'type') ?? '').trim().toLowerCase() === 'module'
      ) {
        console.warn(
          `[build:ascii] aviso: ${path.basename(htmlPath)} contiene un <script type="module">; se publica como script clásico.`,
        );
      }
      executable.push({ code: inner });
      return '';
    },
  );

  const parts = [];
  for (const item of executable) {
    if ('code' in item) {
      parts.push(item.code);
      continue;
    }
    try {
      parts.push(await readFile(item.external, 'utf8'));
    } catch (error) {
      throw new Error(
        `no se pudo leer el script local ${item.external}: ${error.message}`,
      );
    }
  }

  return { bodyHtml, dataBlocks, script: parts.join('\n') };
}

/* ------------------------------------------------------------------ */
/* Escáner CSS mínimo (sin dependencias)                               */
/* ------------------------------------------------------------------ */

function skipString(css, i) {
  const quote = css[i];
  i += 1;
  while (i < css.length) {
    if (css[i] === '\\') {
      i += 2;
      continue;
    }
    if (css[i] === quote) return i + 1;
    i += 1;
  }
  return css.length;
}

function skipComment(css, i) {
  const end = css.indexOf('*/', i + 2);
  return end < 0 ? css.length : end + 2;
}

function findMatchingBrace(css, openIndex) {
  let depth = 1;
  let i = openIndex + 1;
  while (i < css.length) {
    const ch = css[i];
    if (ch === '/' && css[i + 1] === '*') {
      i = skipComment(css, i);
      continue;
    }
    if (ch === '"' || ch === "'") {
      i = skipString(css, i);
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }
  throw new Error('llave CSS sin cerrar');
}

/** Separa el espacio/comentarios iniciales del contenido útil de un preludio. */
function splitLeadingTrivia(text) {
  let i = 0;
  while (i < text.length) {
    if (/\s/.test(text[i])) {
      i += 1;
      continue;
    }
    if (text[i] === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 2;
      continue;
    }
    break;
  }
  return [text.slice(0, i), text.slice(i)];
}

function splitTopLevel(text, separator) {
  const parts = [];
  let start = 0;
  let paren = 0;
  let bracket = 0;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '/' && text[i + 1] === '*') {
      i = skipComment(text, i);
      continue;
    }
    if (ch === '"' || ch === "'") {
      i = skipString(text, i);
      continue;
    }
    if (ch === '(') paren += 1;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '[') bracket += 1;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === separator && paren === 0 && bracket === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
    i += 1;
  }
  parts.push(text.slice(start));
  return parts;
}

function isExternalImport(statement) {
  if (!/^@import\b/i.test(statement)) return false;
  return (
    /(?:https?:)?\/\//i.test(statement) ||
    /fonts\.(?:googleapis|gstatic)\.com/i.test(statement)
  );
}

/** Filtra declaraciones que intenten redefinir tokens del tema. */
function filterProtectedDeclarations(block) {
  let out = '';
  let start = 0;
  let paren = 0;
  let bracket = 0;
  let i = 0;

  const flush = (end, sep) => {
    const text = block.slice(start, end);
    const core = splitLeadingTrivia(text)[1];
    const propMatch = /^([-\w]+)\s*:/.exec(core);
    const prop = propMatch ? propMatch[1] : '';
    if (!PROTECTED_TOKENS.has(prop)) out += text + sep;
  };

  while (i < block.length) {
    const ch = block[i];
    if (ch === '/' && block[i + 1] === '*') {
      i = skipComment(block, i);
      continue;
    }
    if (ch === '"' || ch === "'") {
      i = skipString(block, i);
      continue;
    }
    if (ch === '(') paren += 1;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '[') bracket += 1;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === ';' && paren === 0 && bracket === 0) {
      flush(i, ';');
      start = i + 1;
    }
    i += 1;
  }
  if (start < block.length) flush(block.length, '');
  return out;
}

function scopeSelector(selector, scope) {
  const sel = selector.trim();
  if (!sel) return sel;

  // :root → el propio contenedor de la obra
  if (/^:root(?![\w-])/i.test(sel)) {
    return scope + sel.slice(':root'.length);
  }

  // html / body iniciales → el propio contenedor de la obra
  let rest = sel;
  let strippedRoot = false;
  while (true) {
    const m = /^(?:html|body)(?![\w-])/i.exec(rest);
    if (!m) break;
    rest = rest.slice(m[0].length);
    strippedRoot = true;
    if (/^[.#[:]/.test(rest)) return scope + rest;
    const gap = /^\s*[>+~]?\s*/.exec(rest);
    if (gap && gap[0].length) rest = rest.slice(gap[0].length);
    if (!rest) return scope;
  }
  if (strippedRoot) {
    rest = rest.trimStart();
    return rest ? `${scope} ${rest}` : scope;
  }

  if (sel === '*') return `${scope} *`;
  return `${scope} ${sel}`;
}

function scopeSelectorList(list, scope) {
  const seen = new Set();
  const scoped = [];
  for (const part of splitTopLevel(list, ',')) {
    const value = scopeSelector(part, scope);
    if (value && !seen.has(value)) {
      seen.add(value);
      scoped.push(value);
    }
  }
  return scoped.join(', ');
}

function transformRules(css, scope) {
  let out = '';
  let i = 0;
  const n = css.length;

  while (i < n) {
    const start = i;
    let paren = 0;
    let bracket = 0;
    while (i < n) {
      const ch = css[i];
      if (ch === '/' && css[i + 1] === '*') {
        i = skipComment(css, i);
        continue;
      }
      if (ch === '"' || ch === "'") {
        i = skipString(css, i);
        continue;
      }
      if (ch === '(') paren += 1;
      else if (ch === ')') paren = Math.max(0, paren - 1);
      else if (ch === '[') bracket += 1;
      else if (ch === ']') bracket = Math.max(0, bracket - 1);
      else if (
        paren === 0 &&
        bracket === 0 &&
        (ch === '{' || ch === ';' || ch === '}')
      ) {
        break;
      }
      i += 1;
    }

    if (i >= n) {
      out += css.slice(start);
      break;
    }

    const prelude = css.slice(start, i);
    const [trivia, core] = splitLeadingTrivia(prelude);
    const ch = css[i];

    if (ch === ';') {
      i += 1;
      if (isExternalImport(core.trim())) {
        out += `${trivia.trimEnd()}\n`;
      } else {
        out += prelude + ';';
      }
      continue;
    }

    if (ch === '}') {
      out += prelude + '}';
      i += 1;
      continue;
    }

    // ch === '{'
    const blockEnd = findMatchingBrace(css, i);
    const block = css.slice(i + 1, blockEnd);
    i = blockEnd + 1;

    const trimmed = core.trim();
    if (!trimmed) {
      out += prelude + `{${block}}`;
      continue;
    }

    if (trimmed.startsWith('@')) {
      const nameMatch = /^@([-\w]+)/.exec(trimmed);
      const name = nameMatch ? nameMatch[1].toLowerCase() : '';
      if (RAW_AT_RULES.has(name)) {
        out += trivia + trimmed + `{${block}}`;
      } else if (name && GROUPING_AT_RULES.has(name)) {
        out += trivia + trimmed + `{${transformRules(block, scope)}}`;
      } else if (name) {
        out += trivia + trimmed + `{${transformRules(block, scope)}}`;
      } else {
        out += prelude + `{${block}}`;
      }
      continue;
    }

    const selector = scopeSelectorList(trimmed, scope);
    const declarations = filterProtectedDeclarations(block);
    out += `${trivia}${selector}{${declarations}}`;
  }

  return out;
}

function scopeCss(css, slug) {
  const trimmed = css.trim();
  if (!trimmed) return '';
  const scope = `.ascii-work[data-slug="${slug}"]`;
  return transformRules(trimmed, scope).trim() + '\n';
}

/* ------------------------------------------------------------------ */
/* Limpieza y proceso principal                                        */
/* ------------------------------------------------------------------ */

async function removeStaleFiles(dir, keep) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (keep.has(entry.name)) continue;
    await unlink(path.join(dir, entry.name));
  }
}

function validateSlug(slug) {
  if (typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error(
      `slug inválido: ${JSON.stringify(slug)} (usa minúsculas, números y guiones)`,
    );
  }
}

async function processWork(post, index) {
  validateSlug(post.slug);
  if (typeof post.file !== 'string' || !post.file.trim()) {
    throw new Error(`la entrada ${post.slug} no define "file"`);
  }

  const htmlPath = path.resolve(worksDir, post.file);
  const worksRoot = path.resolve(worksDir) + path.sep;
  if (!htmlPath.startsWith(worksRoot)) {
    throw new Error(
      `el archivo de ${post.slug} debe estar dentro de src/ascii-works/`,
    );
  }

  let html;
  try {
    html = await readFile(htmlPath, 'utf8');
  } catch (error) {
    throw new Error(
      `no se pudo leer ${path.relative(webRoot, htmlPath)}: ${error.message}`,
    );
  }

  const { body } = extractBody(html);
  const css = extractStyles(html);
  const { bodyHtml, dataBlocks, script } = await extractScripts(body, htmlPath);

  // Red de seguridad: estilos o <link> externos que pudieran quedar en el body.
  const cleanBody = bodyHtml
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '')
    .replace(/<link\b[^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>/gi, '');

  const scopedCss = scopeCss(css, post.slug);
  const scriptSrc = `/ascii/${post.slug}.js`;

  const payload = {
    bodyHtml: cleanBody.trim(),
    dataBlocksHtml: dataBlocks.join('\n'),
    scopedCss,
    scriptSrc,
  };

  const jsonPath = path.join(generatedDir, `${post.slug}.json`);
  const jsPath = path.join(publicAsciiDir, `${post.slug}.js`);

  await writeFile(jsonPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  await writeFile(jsPath, script, 'utf8');

  const label = `${String(index + 1).padStart(2, '0')}. ${post.slug} ← ${post.file}`;
  const sizeKb = (Buffer.byteLength(script, 'utf8') / 1024).toFixed(1);
  console.log(
    `[build:ascii] ${label} (script ${sizeKb} KB, ${dataBlocks.length} bloque(s) de datos)`,
  );

  return { jsonName: `${post.slug}.json`, jsName: `${post.slug}.js` };
}

async function main() {
  const catalog = await import(pathToFileURL(catalogPath).href);
  const posts = catalog.ASCII_POSTS;
  if (!Array.isArray(posts) || posts.length === 0) {
    throw new Error('ASCII_POSTS debe ser un arreglo con al menos una obra');
  }

  const seen = new Set();
  for (const post of posts) {
    if (seen.has(post.slug))
      throw new Error(`slug duplicado en ASCII_POSTS: ${post.slug}`);
    seen.add(post.slug);
  }

  await mkdir(generatedDir, { recursive: true });
  await mkdir(publicAsciiDir, { recursive: true });

  const keepJson = new Set();
  const keepJs = new Set(STATIC_PUBLIC_FILES);

  for (let i = 0; i < posts.length; i += 1) {
    const { jsonName, jsName } = await processWork(posts[i], i);
    keepJson.add(jsonName);
    keepJs.add(jsName);
  }

  await removeStaleFiles(generatedDir, keepJson);
  await removeStaleFiles(publicAsciiDir, keepJs);
  console.log(`[build:ascii] ${posts.length} obra(s) lista(s).`);
}

main().catch((error) => {
  console.error(`[build:ascii] error: ${error.message}`);
  process.exitCode = 1;
});
