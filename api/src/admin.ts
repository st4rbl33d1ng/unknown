import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { hashAnswer, normalizeAnswer } from './access.js';
import { requestLimit } from './request-limit.js';

type AdminBindings = {
  DB: D1Database;
  IMAGES: R2Bucket;
  ADMIN_OWNER_EMAIL?: string;
};

type AdminVariables = {
  accessEmail?: string;
};

type AdminIdentity = (request: Request) => string | undefined;

type PostInput = {
  slug?: unknown;
  title?: unknown;
  content?: unknown;
  status?: unknown;
  hidden?: unknown;
  keyId?: unknown;
  tagIds?: unknown;
};

function jsonError(message: string, status = 400): Response {
  return Response.json({ error: message }, { status });
}

function isSlug(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 180 &&
    /^[a-z\d]+(?:-[a-z\d]+)*$/i.test(value)
  );
}

function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function pageHtml(email: string, nonce: string): string {
  const safeEmail = email.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character]!;
  });

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#000000">
<title>admin // unknown</title>
<style nonce="${nonce}">
:root{
  color-scheme:dark;
  --bg:#000000;
  --surface:#0a0a0a;
  --surface-2:#111111;
  --border:#1f1f1f;
  --border-strong:#333333;
  --text:#e8e8e8;
  --muted:#8a8a8a;
  --dim:#555555;
  --accent:#e9dfbd;
  --danger:#d97777;
  font:14px ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;
  background:var(--bg);
  color:var(--text);
}
*{box-sizing:border-box}
body{margin:0;min-width:320px;background:var(--bg);color:var(--text);line-height:1.55}
button,input,textarea,select{
  font:inherit;
  color:var(--text);
  background:var(--bg);
  border:1px solid var(--border);
  border-radius:2px;
  padding:.55rem .75rem;
  min-height:40px;
  transition:border-color .15s,color .15s,background .15s;
}
button{cursor:pointer;background:var(--surface);display:inline-flex;align-items:center;justify-content:center;gap:.4rem;white-space:nowrap}
button:hover:not(:disabled){border-color:var(--border-strong);color:var(--accent)}
button:disabled{opacity:.45;cursor:not-allowed}
input:focus-visible,textarea:focus-visible,select:focus-visible,button:focus-visible{outline:1px solid var(--accent);outline-offset:2px}
textarea{min-height:20rem;resize:vertical;line-height:1.65;width:100%}
.btn-primary{border-color:var(--accent);color:var(--accent);background:var(--surface-2);font-weight:700}
.btn-primary:hover:not(:disabled){background:var(--accent);color:var(--bg)}
.btn-danger{color:var(--muted);border-color:var(--border)}
.btn-danger:hover:not(:disabled){border-color:var(--danger);color:var(--danger)}
.btn-sm{min-height:32px;padding:.3rem .6rem;font-size:.8rem}
.shell{width:min(100% - 2rem,92rem);margin:auto;padding:1.25rem 0 2.5rem}
.top{display:flex;justify-content:space-between;align-items:center;gap:1rem;border-bottom:1px solid var(--border);padding-bottom:1rem}
.top-brand{display:flex;align-items:baseline;gap:.75rem}
.top h1{font-size:1.25rem;margin:0;font-weight:700;letter-spacing:.02em}
.cursor{color:var(--accent)}
.muted{color:var(--muted)}
.dim{color:var(--dim)}
.small{font-size:.8rem}
nav{display:flex;gap:.4rem;flex-wrap:wrap;margin:1rem 0 .75rem;border-bottom:1px solid var(--border);padding-bottom:.75rem}
.navbtn{background:transparent;border-color:transparent;color:var(--muted);padding:.45rem .8rem;min-height:38px}
.navbtn:hover{color:var(--text);border-color:var(--border)}
.navbtn[aria-current="true"]{color:var(--accent);border-color:var(--accent);background:var(--surface)}
.note{min-height:1.5rem;margin:0 0 .75rem;padding:0;color:var(--accent);font-size:.85rem}
.note.is-error{color:var(--danger)}
.panel{display:none}
.panel.active{display:block}
.layout{display:grid;grid-template-columns:minmax(17rem,22rem) minmax(0,1fr);gap:1.25rem;align-items:start}
.card{border:1px solid var(--border);background:var(--surface);padding:1.15rem}
.stack{display:grid;gap:1rem}
.stack-sm{display:grid;gap:.6rem}
.row{display:flex;gap:.65rem;align-items:center;flex-wrap:wrap}
.row-between{display:flex;justify-content:space-between;align-items:center;gap:.75rem;flex-wrap:wrap}
.field{display:grid;gap:.35rem;color:var(--muted);font-size:.82rem}
.field-head{display:flex;justify-content:space-between;align-items:center;gap:.5rem}
.grow{flex:1 1 14rem}
.list{display:grid;gap:.45rem;align-content:start;max-height:70vh;overflow:auto}
.post-item{
  display:grid;
  gap:.3rem;
  padding:.75rem;
  border:1px solid var(--border);
  text-align:left;
  width:100%;
  background:var(--bg);
  color:var(--text);
  justify-content:stretch;
  align-items:start;
  white-space:normal;
}
.post-item:hover{border-color:var(--border-strong);background:var(--surface-2)}
.post-item[aria-current="true"]{border-color:var(--border-strong);border-left:2px solid var(--accent);background:var(--surface-2)}
.post-item-title{font-weight:700;font-size:.9rem;color:var(--text);overflow-wrap:anywhere}
.post-item[aria-current="true"] .post-item-title{color:var(--accent)}
.post-item-meta{display:flex;gap:.45rem;align-items:center;flex-wrap:wrap;font-size:.75rem;color:var(--muted)}
.badge{display:inline-flex;align-items:center;padding:.1rem .45rem;border:1px solid var(--border);font-size:.72rem;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
.badge-pub{border-color:var(--accent);color:var(--accent)}
.badge-hid{border-color:var(--border-strong);color:var(--text)}
.editor-head{padding-bottom:.85rem;border-bottom:1px solid var(--border)}
.editor-section{border:1px solid var(--border);background:var(--bg);padding:1rem;display:grid;gap:.85rem}
.section-title{margin:0;font-size:.78rem;color:var(--muted);text-transform:uppercase;letter-spacing:.07em}
.tab-group{display:inline-flex;border:1px solid var(--border)}
.tab-btn{border:0;border-right:1px solid var(--border);min-height:32px;padding:.25rem .7rem;font-size:.8rem;background:var(--bg);color:var(--muted);border-radius:0}
.tab-btn:last-child{border-right:0}
.tab-btn[aria-selected="true"]{background:var(--surface-2);color:var(--accent)}
.preview-box{border:1px solid var(--border);background:var(--bg);padding:1rem;min-height:20rem;max-width:75ch;color:var(--text);overflow:auto}
.tag-pills{display:flex;flex-wrap:wrap;gap:.45rem}
.tag-pill{min-height:32px;padding:.25rem .65rem;font-size:.8rem;border:1px solid var(--border);background:var(--surface);color:var(--muted)}
.tag-pill[aria-pressed="true"]{border-color:var(--accent);color:var(--accent);background:var(--surface-2)}
.inline-box{border:1px dashed var(--border-strong);background:var(--surface);padding:.85rem;display:grid;gap:.65rem}
.check{display:flex;gap:.55rem;align-items:center;min-height:36px;color:var(--text);font-size:.85rem;cursor:pointer}
.check input{width:1.05rem;height:1.05rem;min-height:auto;padding:0;accent-color:var(--accent)}
.tablewrap{overflow:auto}
table{width:100%;border-collapse:collapse}
th,td{padding:.75rem .65rem;text-align:left;vertical-align:top;border-bottom:1px solid var(--border);font-size:.85rem}
th{color:var(--muted);font-weight:700;text-transform:uppercase;font-size:.73rem;letter-spacing:.06em}
.comment-cell{white-space:pre-wrap;overflow-wrap:anywhere;max-width:34rem}
.empty{padding:1.5rem;text-align:center;color:var(--muted);border:1px dashed var(--border);font-size:.85rem}
.hidden{display:none!important}
@media(max-width:860px){
  .layout{grid-template-columns:1fr}
  .list{max-height:16rem}
  .shell{width:min(100% - 1rem,92rem);padding:.9rem 0 2rem}
  .card{padding:.85rem}
  .top{align-items:flex-start;flex-direction:column}
  table{min-width:36rem}
}
</style>
</head>
<body>
<main class="shell">
  <header class="top">
    <div class="top-brand">
      <h1>unknown<span class="cursor" aria-hidden="true">_</span></h1>
      <span class="badge">admin</span>
    </div>
    <p class="muted small">${safeEmail}</p>
  </header>

  <nav aria-label="Secciones">${[
    'posts:Publicaciones',
    'keys:Llaves',
    'tags:Etiquetas',
    'comments:Comentarios',
    'stats:Visitas',
    'images:Imágenes',
    'galeria:Galería ASCII',
  ]
    .map((entry, index) => {
      const [id, label] = entry.split(':');
      return `<button class="navbtn" data-page="${id}" aria-current="${index === 0}">${label}</button>`;
    })
    .join('')}</nav>

  <p id="notice" class="note" role="status" aria-live="polite"></p>

  <section id="page-posts" class="panel active">
    <div class="layout">
      <aside class="card stack-sm">
        <div class="row">
          <button id="new-post" class="btn-primary grow" type="button">+ Nueva entrada</button>
          <button id="refresh-posts" type="button" title="Actualizar lista">↻</button>
        </div>
        <input id="post-filter" type="search" placeholder="Filtrar entradas…" aria-label="Filtrar entradas">
        <div id="post-list" class="list" aria-label="Publicaciones guardadas"></div>
      </aside>

      <form id="post-form" class="card stack">
        <input type="hidden" name="id">
        <input type="hidden" name="status" value="draft">

        <div class="row-between editor-head">
          <div class="row">
            <strong id="editor-mode">Nueva entrada</strong>
            <span id="editor-status-badge" class="badge">Borrador</span>
            <span id="autosave" class="muted small"></span>
          </div>
          <div class="row">
            <button type="button" id="save-draft">Guardar borrador</button>
            <button type="button" id="publish-post" class="btn-primary">Publicar</button>
            <button type="button" id="delete-post" class="btn-danger">Borrar</button>
          </div>
        </div>

        <div class="editor-section">
          <p class="section-title">1. Título y dirección</p>
          <div class="row">
            <label class="field grow">
              Título
              <input name="title" maxlength="160" placeholder="Ej. Notas de archivo" required>
            </label>
            <label class="field grow">
              <span class="field-head">
                <span>Slug (URL)</span>
                <button type="button" id="gen-slug" class="btn-sm">Slug secreto</button>
              </span>
              <input name="slug" maxlength="180" pattern="[A-Za-z0-9]+(-[A-Za-z0-9]+)*" placeholder="notas-de-archivo" required>
            </label>
          </div>
        </div>

        <div class="editor-section">
          <div class="row-between">
            <p class="section-title">2. Contenido (Markdown o HTML)</p>
            <div class="row">
              <input id="import-html-file" type="file" accept=".html,.htm,text/html" class="hidden">
              <button type="button" id="import-html-btn" class="btn-sm">+ Importar HTML</button>
              <button type="button" id="toggle-inline-image" class="btn-sm">+ Subir imagen</button>
              <div class="tab-group" role="tablist" aria-label="Modo de edición">
                <button type="button" class="tab-btn" data-tab="write" aria-selected="true">Escribir</button>
                <button type="button" class="tab-btn" data-tab="preview" aria-selected="false">Vista previa</button>
              </div>
            </div>
          </div>
          <div id="inline-image-box" class="inline-box hidden">
            <p class="section-title">Insertar imagen en esta entrada</p>
            <p class="muted small">JPG, PNG o WebP (máx. 8 MB). Se comprime a WebP y se inserta automáticamente en el texto.</p>
            <div class="row">
              <label class="field grow">Archivo<input id="inline-img-file" type="file" accept="image/jpeg,image/png,image/webp"></label>
              <label class="field grow">Texto alternativo<input id="inline-img-alt" maxlength="300" placeholder="Descripción (opcional)"></label>
            </div>
            <div class="row">
              <button type="button" id="inline-img-upload" class="btn-primary btn-sm">Subir e insertar</button>
              <button type="button" id="inline-img-cancel" class="btn-sm">Cancelar</button>
            </div>
          </div>
          <div id="write-pane">
            <textarea name="content" maxlength="100000" placeholder="Escribe en Markdown/HTML o importa un archivo .html…"></textarea>
          </div>
          <div id="preview-pane" class="hidden">
            <div id="preview" class="preview-box" aria-live="polite"></div>
          </div>
          <div id="post-images-wrap" class="stack-sm hidden">
            <p class="section-title">Imágenes de esta entrada</p>
            <div id="post-images-list" class="tag-pills"></div>
          </div>
        </div>

        <div class="editor-section">
          <p class="section-title">3. Llave de acceso y organización</p>
          <div class="field">
            <span class="field-head">
              <span>Llave (obligatoria para publicar)</span>
              <button type="button" id="toggle-quick-key" class="btn-sm">+ Crear llave aquí</button>
            </span>
            <select name="keyId">
              <option value="">Sin asignar</option>
            </select>
          </div>

          <div id="quick-key-box" class="inline-box hidden">
            <p class="section-title">Nueva llave rápida</p>
            <div class="row">
              <label class="field grow">Pregunta pública<input id="qk-question" maxlength="300" placeholder="¿Cuál es la palabra clave?"></label>
              <label class="field grow">Respuesta secreta<input id="qk-answer" maxlength="300" type="password" autocomplete="new-password"></label>
            </div>
            <div class="row">
              <button type="button" id="qk-save" class="btn-primary btn-sm">Crear y asignar</button>
              <button type="button" id="qk-cancel" class="btn-sm">Cancelar</button>
            </div>
          </div>

          <div class="field">
            <span>Etiquetas</span>
            <div class="row">
              <input id="quick-tag-input" class="grow" maxlength="50" placeholder="Escribe una etiqueta (ej. A) y pulsa Enter">
              <button type="button" id="quick-tag-add" class="btn-sm">+ Agregar</button>
            </div>
            <div id="post-tag-pills" class="tag-pills"></div>
          </div>

          <label class="check">
            <input name="hidden" type="checkbox">
            <span>Oculto del índice público (requiere slug de al menos 32 caracteres)</span>
          </label>
        </div>
      </form>
    </div>
  </section>

  <section id="page-keys" class="panel">
    <div class="layout">
      <aside class="card stack-sm">
        <button id="new-key" class="btn-primary" type="button">+ Nueva llave</button>
        <div id="key-list" class="list"></div>
      </aside>
      <form id="key-form" class="card stack">
        <input type="hidden" name="id">
        <div class="row-between editor-head">
          <strong id="key-mode">Nueva llave</strong>
          <button type="button" id="delete-key" class="btn-danger">Borrar llave</button>
        </div>
        <label class="field">Pregunta pública<input name="question" maxlength="300" required></label>
        <label class="field">Respuesta secreta<input name="answer" maxlength="300" type="password" autocomplete="new-password"></label>
        <label class="field">Nota interna (solo tú la ves)<input name="internalNote" maxlength="500"></label>
        <p class="muted small">La respuesta se guarda como hash con sal. Déjala vacía al editar si quieres conservar la actual.</p>
        <div class="row"><button type="submit" class="btn-primary">Guardar llave</button></div>
      </form>
    </div>
  </section>

  <section id="page-tags" class="panel">
    <div class="card stack">
      <form id="tag-form" class="row">
        <label class="field grow">Nueva etiqueta<input name="name" maxlength="50" placeholder="Ej. bitácora" required></label>
        <button type="submit" class="btn-primary">Crear etiqueta</button>
      </form>
      <div id="tag-list" class="stack-sm"></div>
    </div>
  </section>

  <section id="page-comments" class="panel">
    <div class="card stack">
      <p class="section-title">Moderación de comentarios</p>
      <div id="comment-table" class="tablewrap"></div>
    </div>
  </section>

  <section id="page-stats" class="panel">
    <div class="card stack">
      <p class="section-title">Visitas por entrada</p>
      <div id="stats-table" class="tablewrap"></div>
    </div>
  </section>

  <section id="page-images" class="panel">
    <div class="layout">
      <form id="image-form" class="card stack">
        <p class="section-title">Subir imagen privada</p>
        <p class="muted small">JPG, PNG o WebP (máx. 8 MB). Se comprime a WebP en tu dispositivo y se guarda privada en R2.</p>
        <label class="field">Entrada<select name="postId" required></select></label>
        <label class="field">Archivo<input name="file" type="file" accept="image/jpeg,image/png,image/webp" required></label>
        <label class="field">Texto alternativo<input name="altText" maxlength="300" required></label>
        <button type="submit" class="btn-primary">Comprimir y subir</button>
      </form>
      <div class="card stack">
        <p class="section-title">Imágenes guardadas</p>
        <div id="image-list" class="list"></div>
      </div>
    </div>
  </section>

  <section id="page-galeria" class="panel">
    <div class="layout">
      <aside class="card stack-sm">
        <div class="row">
          <button id="new-gallery" class="btn-primary grow" type="button">+ Nueva obra</button>
          <button id="refresh-gallery" type="button" title="Actualizar lista">↻</button>
        </div>
        <input id="gallery-filter" type="search" placeholder="Filtrar obras…" aria-label="Filtrar obras">
        <div id="gallery-list" class="list" aria-label="Obras de la galería"></div>
      </aside>

      <form id="gallery-form" class="card stack">
        <input type="hidden" name="id">

        <div class="row-between editor-head">
          <div class="row">
            <strong id="gallery-mode">Nueva obra ASCII</strong>
            <span id="gallery-status" class="muted small"></span>
          </div>
          <div class="row">
            <button type="button" id="save-gallery" class="btn-primary">Publicar en galería</button>
            <button type="button" id="delete-gallery" class="btn-danger">Borrar</button>
          </div>
        </div>

        <div class="editor-section">
          <p class="section-title">1. Título y dirección</p>
          <div class="row">
            <label class="field grow">
              Título
              <input name="title" maxlength="160" placeholder="Ej. Mi obra ASCII" required>
            </label>
            <label class="field grow">
              <span class="field-head">
                <span>Slug (URL)</span>
                <button type="button" id="gen-gallery-slug" class="btn-sm">Slug secreto</button>
              </span>
              <input name="slug" maxlength="180" pattern="[A-Za-z0-9]+(-[A-Za-z0-9]+)*" placeholder="mi-obra-ascii" required>
            </label>
          </div>
        </div>

        <div class="editor-section">
          <p class="section-title">2. Subtítulo (opcional)</p>
          <label class="field grow">
            Subtítulo
            <input name="subtitle" maxlength="200" placeholder="Ej. artista, año">
          </label>
        </div>

        <div class="editor-section">
          <div class="row-between">
            <p class="section-title">3. Contenido HTML (obra ASCII)</p>
            <div class="row">
              <div class="tab-group" role="tablist" aria-label="Modo de edición">
                <button type="button" class="tab-btn" data-gallery-tab="write" aria-selected="true">Escribir</button>
                <button type="button" class="tab-btn" data-gallery-tab="preview" aria-selected="false">Vista previa</button>
              </div>
            </div>
          </div>
          <div id="gallery-write-pane">
            <textarea name="content_html" maxlength="200000" placeholder="Pega aquí el HTML completo de la obra ASCII (incluye <html>, <head>, <body>, <style>, <script>…)."></textarea>
          </div>
          <div id="gallery-preview-pane" class="hidden">
            <div id="gallery-preview" class="preview-box" aria-live="polite"></div>
          </div>
        </div>

        <div class="editor-section">
          <p class="section-title">4. Etiquetas</p>
          <div class="field">
            <div class="row">
              <input id="gallery-tag-input" class="grow" maxlength="50" placeholder="Escribe una etiqueta (ej. ascii) y pulsa Enter">
              <button type="button" id="gallery-tag-add" class="btn-sm">+ Agregar</button>
            </div>
            <div id="gallery-tag-pills" class="tag-pills"></div>
            <p class="muted small">Sin contraseña: las obras de galería son públicas y no requieren llave de acceso.</p>
          </div>
        </div>
      </form>
    </div>
  </section>
</main>

<script nonce="${nonce}">
const api='/api/admin';
const note=document.querySelector('#notice');
let posts=[],keys=[],tags=[],images=[];
let selectedPost=null,selectedTags=new Set(),slugTouched=false,saveTimer=0,isSaving=false;

const formData=f=>Object.fromEntries(new FormData(f).entries());
const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slugify=s=>String(s||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,180);
const randomSlug=()=>{const bytes=new Uint8Array(18);crypto.getRandomValues(bytes);return [...bytes].map(b=>b.toString(16).padStart(2,'0')).join('')};

async function request(path,options={}){
  const headers=new Headers({'X-Admin-Request':'1',...(options.headers||{})});
  if(!(options.body instanceof FormData))headers.set('Content-Type','application/json');
  const response=await fetch(api+path,{...options,headers});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||'No se pudo completar la acción.');
  return data;
}

function message(text,isError=false){
  note.textContent=text;
  note.classList.toggle('is-error',isError);
  clearTimeout(message.timer);
  message.timer=setTimeout(()=>{note.textContent='';note.classList.remove('is-error')},5000);
}

function safePreview(markdown){
  return escapeHtml(markdown)
    .replace(/!\\[([^\\]]*)\\]\\((\\/api\\/images\\/[^)]+)\\)/g,'<span class="badge">[imagen: $1]</span>')
    .replace(/^### (.*)$/gm,'<h3>$1</h3>')
    .replace(/^## (.*)$/gm,'<h2>$1</h2>')
    .replace(/^# (.*)$/gm,'<h1>$1</h1>')
    .replace(/\\*\\*(.+?)\\*\\*/g,'<strong>$1</strong>')
    .replace(/\\*(.+?)\\*/g,'<em>$1</em>')
    .replace(/\\n/g,'<br>');
}

function updateStatusBadge(status){
  const badge=document.querySelector('#editor-status-badge');
  const pub=status==='published';
  badge.textContent=pub?'Publicado':'Borrador';
  badge.className=pub?'badge badge-pub':'badge';
}

function renderTagPills(){
  const root=document.querySelector('#post-tag-pills');
  if(!tags.length){
    root.innerHTML='<span class="muted small">Aún no hay etiquetas. Créalas en la pestaña Etiquetas.</span>';
    return;
  }
  root.replaceChildren(...tags.map(t=>{
    const b=document.createElement('button');
    b.type='button';
    b.className='tag-pill';
    const active=selectedTags.has(t.id);
    b.setAttribute('aria-pressed',String(active));
    b.textContent='#'+t.name;
    b.onclick=()=>{
      if(selectedTags.has(t.id))selectedTags.delete(t.id);
      else selectedTags.add(t.id);
      renderTagPills();
      scheduleSave();
    };
    return b;
  }));
}

function blankPost(){
  selectedPost=null;
  slugTouched=false;
  selectedTags=new Set();
  const f=document.querySelector('#post-form');
  f.reset();
  f.elements.id.value='';
  f.elements.status.value='draft';
  document.querySelector('#editor-mode').textContent='Nueva entrada';
  document.querySelector('#autosave').textContent='Borrador nuevo';
  updateStatusBadge('draft');
  document.querySelector('#preview').innerHTML='';
  document.querySelector('#delete-post').disabled=true;
  renderTagPills();
  renderPostImages();
  renderPosts();
}

function renderPosts(){
  const root=document.querySelector('#post-list');
  const filter=document.querySelector('#post-filter').value.trim().toLowerCase();
  const filtered=posts.filter(p=>!filter||(p.title+' '+p.slug).toLowerCase().includes(filter));
  if(!filtered.length){
    const empty=document.createElement('div');
    empty.className='empty';
    empty.textContent=posts.length?'Sin coincidencias.':'Todavía no hay publicaciones.';
    root.replaceChildren(empty);
  }else{
    root.replaceChildren(...filtered.map(p=>{
      const b=document.createElement('button');
      b.className='post-item';
      b.type='button';
      b.setAttribute('aria-current',String(selectedPost===p.id));
      const title=document.createElement('span');
      title.className='post-item-title';
      title.textContent=p.title;
      const meta=document.createElement('span');
      meta.className='post-item-meta';
      const st=document.createElement('span');
      st.className=p.status==='published'?'badge badge-pub':'badge';
      st.textContent=p.status==='published'?'Publicado':'Borrador';
      meta.append(st);
      if(p.hidden){
        const hid=document.createElement('span');
        hid.className='badge badge-hid';
        hid.textContent='Oculto';
        meta.append(hid);
      }
      const slug=document.createElement('span');
      slug.textContent=p.slug;
      meta.append(slug);
      b.append(title,meta);
      b.onclick=()=>editPost(p.id);
      return b;
    }));
  }

  const select=document.querySelector('#post-form [name=keyId]');
  const chosen=select.value;
  select.innerHTML='<option value="">Sin asignar</option>'+keys.map(k=>'<option value="'+escapeHtml(k.id)+'">'+escapeHtml(k.question)+'</option>').join('');
  select.value=chosen;

  const postSelect=document.querySelector('#image-form [name=postId]');
  postSelect.innerHTML=posts.length
    ? posts.map(p=>'<option value="'+escapeHtml(p.id)+'">'+escapeHtml(p.title)+'</option>').join('')
    : '<option value="">Crea primero una entrada</option>';
  renderPostImages();
}

function insertAtCursor(textarea,snippet){
  const start=textarea.selectionStart??textarea.value.length;
  const end=textarea.selectionEnd??textarea.value.length;
  const before=textarea.value.slice(0,start);
  const after=textarea.value.slice(end);
  const prefix=before&&!before.endsWith('\\n')?'\\n':'';
  const suffix=after&&!after.startsWith('\\n')?'\\n':'';
  textarea.value=before+prefix+snippet+suffix+after;
  const pos=before.length+prefix.length+snippet.length;
  textarea.focus();
  textarea.setSelectionRange(pos,pos);
  scheduleSave();
}

function renderPostImages(){
  const wrap=document.querySelector('#post-images-wrap');
  const root=document.querySelector('#post-images-list');
  const attached=selectedPost?images.filter(i=>i.postId===selectedPost):[];
  wrap.classList.toggle('hidden',attached.length===0);
  if(!attached.length){root.replaceChildren();return}
  root.replaceChildren(...attached.map(i=>{
    const chip=document.createElement('div');
    chip.className='row';
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='btn-sm';
    btn.textContent='Insertar: '+i.altText;
    btn.onclick=()=>{
      const altEscaped=i.altText.replace(/[\\\\\\]]/g,'\\\\$&');
      insertAtCursor(document.querySelector('#post-form').elements.content,'!['+altEscaped+'](/api/images/'+i.id+')');
      message('Imagen insertada en el texto.');
    };
    const del=document.createElement('button');
    del.type='button';
    del.className='btn-danger btn-sm';
    del.textContent='×';
    del.title='Borrar imagen';
    del.onclick=async()=>{
      if(!confirm('¿Borrar esta imagen?'))return;
      try{await request('/images/'+i.id,{method:'DELETE'});await refresh();message('Imagen borrada.')}catch(e){message(e.message,true)}
    };
    chip.append(btn,del);
    return chip;
  }));
}

function editPost(id){
  const p=posts.find(x=>x.id===id);
  if(!p)return;
  selectedPost=id;
  slugTouched=true;
  selectedTags=new Set(p.tagIds||[]);
  const f=document.querySelector('#post-form');
  for(const k of ['id','slug','title','content','status'])f.elements[k].value=p[k]??'';
  f.elements.hidden.checked=!!p.hidden;
  f.elements.keyId.value=p.keyId||'';
  document.querySelector('#editor-mode').textContent='Editando entrada';
  document.querySelector('#autosave').textContent=p.status==='draft'?'Autoguardado activo':'';
  updateStatusBadge(p.status);
  document.querySelector('#preview').innerHTML=safePreview(p.content);
  document.querySelector('#delete-post').disabled=false;
  renderTagPills();
  renderPostImages();
  renderPosts();
}

async function savePost(status,isAuto=false){
  const f=document.querySelector('#post-form'),d=formData(f);
  if(!d.title.trim()){
    if(!isAuto)message('Escribe un título para la entrada.',true);
    return;
  }
  if(!d.slug.trim()){
    if(!isAuto)message('Escribe un slug válido para la URL.',true);
    return;
  }
  if(status==='published'&&!d.keyId){
    message('Asigna o crea una llave de acceso antes de publicar.',true);
    return;
  }
  if(f.elements.hidden.checked&&d.slug.trim().length<32){
    if(!isAuto)message('Las entradas ocultas necesitan un slug de al menos 32 caracteres (usa "Slug secreto").',true);
    return;
  }
  if(isSaving)return;
  isSaving=true;
  try{
    const payload={...d,status,hidden:f.elements.hidden.checked,keyId:d.keyId||null,tagIds:[...selectedTags]};
    const data=d.id
      ? await request('/posts/'+encodeURIComponent(d.id),{method:'PUT',body:JSON.stringify(payload)})
      : await request('/posts',{method:'POST',body:JSON.stringify(payload)});
    selectedPost=data.post.id;
    await refresh();
    editPost(selectedPost);
    if(isAuto){
      document.querySelector('#autosave').textContent='Borrador autoguardado';
    }else{
      message(status==='published'?'Entrada publicada.':'Borrador guardado.');
    }
  }catch(e){
    message(e.message,true);
  }finally{
    isSaving=false;
  }
}

function scheduleSave(){
  const f=document.querySelector('#post-form');
  document.querySelector('#preview').innerHTML=safePreview(f.elements.content.value);
  if(f.elements.status.value!=='draft'||!f.elements.title.value.trim()||!f.elements.slug.value.trim())return;
  clearTimeout(saveTimer);
  document.querySelector('#autosave').textContent='Cambios sin guardar…';
  saveTimer=setTimeout(()=>{
    document.querySelector('#autosave').textContent='Guardando…';
    void savePost('draft',true);
  },1000);
}

async function refresh(){
  const [p,k,t,c,i,s]=await Promise.all([
    request('/posts'),request('/keys'),request('/tags'),
    request('/comments'),request('/images'),request('/stats')
  ]);
  posts=p.posts;keys=k.keys;tags=t.tags;images=i.images;
  renderPosts();renderTagPills();renderKeys();renderTags();
  renderComments(c.comments);renderImages();renderStats(s.posts);
}

function blankKey(){
  const f=document.querySelector('#key-form');
  f.reset();
  f.elements.id.value='';
  document.querySelector('#key-mode').textContent='Nueva llave';
  document.querySelector('#delete-key').disabled=true;
}

function renderKeys(){
  const root=document.querySelector('#key-list');
  if(!keys.length){
    const empty=document.createElement('div');
    empty.className='empty';
    empty.textContent='No hay llaves todavía.';
    root.replaceChildren(empty);
    return;
  }
  root.replaceChildren(...keys.map(k=>{
    const b=document.createElement('button');
    b.type='button';
    b.className='post-item';
    const q=document.createElement('span');
    q.className='post-item-title';
    q.textContent=k.question;
    const m=document.createElement('span');
    m.className='post-item-meta';
    m.textContent=k.postCount+' hoja'+(k.postCount===1?'':'s');
    b.append(q,m);
    b.onclick=()=>{
      const f=document.querySelector('#key-form');
      f.elements.id.value=k.id;
      f.elements.question.value=k.question;
      f.elements.answer.value='';
      f.elements.internalNote.value=k.internalNote||'';
      document.querySelector('#key-mode').textContent='Editando llave';
      document.querySelector('#delete-key').disabled=false;
    };
    return b;
  }));
}

function renderTags(){
  const root=document.querySelector('#tag-list');
  if(!tags.length){
    const empty=document.createElement('div');
    empty.className='empty';
    empty.textContent='No hay etiquetas todavía.';
    root.replaceChildren(empty);
    return;
  }
  root.replaceChildren(...tags.map(t=>{
    const row=document.createElement('div');
    row.className='row-between editor-section';
    const name=document.createElement('strong');
    name.textContent='#'+t.name;
    const actions=document.createElement('div');
    actions.className='row';
    const rename=document.createElement('button');
    rename.type='button';
    rename.className='btn-sm';
    rename.textContent='Renombrar';
    rename.onclick=()=>{
      row.replaceChildren();
      const input=document.createElement('input');
      input.className='grow';
      input.value=t.name;
      input.maxLength=50;
      input.required=true;
      const save=document.createElement('button');
      save.type='button';
      save.className='btn-primary btn-sm';
      save.textContent='Guardar';
      save.onclick=async()=>{
        try{
          await request('/tags/'+encodeURIComponent(t.id),{method:'PUT',body:JSON.stringify({name:input.value})});
          await refresh();
          message('Etiqueta actualizada.');
        }catch(e){message(e.message,true)}
      };
      const cancel=document.createElement('button');
      cancel.type='button';
      cancel.className='btn-sm';
      cancel.textContent='Cancelar';
      cancel.onclick=renderTags;
      row.append(input,save,cancel);
      input.focus();
    };
    const del=document.createElement('button');
    del.type='button';
    del.className='btn-danger btn-sm';
    del.textContent='Borrar';
    del.onclick=async()=>{
      if(confirm('¿Borrar esta etiqueta?'))try{
        await request('/tags/'+encodeURIComponent(t.id),{method:'DELETE'});
        await refresh();
        message('Etiqueta borrada.');
      }catch(e){message(e.message,true)}
    };
    actions.append(rename,del);
    row.append(name,actions);
    return row;
  }));
}

function renderComments(rows){
  const root=document.querySelector('#comment-table');
  if(!rows.length){
    root.innerHTML='<div class="empty">No hay comentarios para moderar.</div>';
    return;
  }
  root.innerHTML='<table><thead><tr><th>Hoja / fecha</th><th>Alias</th><th>Comentario</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>'+
    rows.map(c=>'<tr><td>'+escapeHtml(c.postTitle)+'<br><span class="muted small">'+escapeHtml(c.createdAt)+'</span></td><td>'+escapeHtml(c.alias||'anónimo')+'</td><td class="comment-cell">'+escapeHtml(c.body)+'</td><td><span class="badge">'+escapeHtml(c.status)+'</span></td><td><div class="row"><button type="button" class="btn-sm" data-comment="'+escapeHtml(c.id)+'" data-action="'+(c.status==='visible'?'hide':'show')+'">'+(c.status==='visible'?'Ocultar':'Mostrar')+'</button><button type="button" class="btn-danger btn-sm" data-comment="'+escapeHtml(c.id)+'" data-action="delete">Borrar</button></div></td></tr>').join('')+
    '</tbody></table>';
  root.querySelectorAll('button').forEach(b=>b.onclick=async()=>{
    try{
      await request('/comments/'+b.dataset.comment,{
        method:b.dataset.action==='delete'?'DELETE':'PATCH',
        body:b.dataset.action==='delete'?undefined:JSON.stringify({status:b.dataset.action==='hide'?'hidden':'visible'})
      });
      await refresh();
      message('Moderación actualizada.');
    }catch(e){message(e.message,true)}
  });
}

function renderStats(rows){
  const root=document.querySelector('#stats-table');
  if(!rows.length){
    root.innerHTML='<div class="empty">Todavía no hay estadísticas.</div>';
    return;
  }
  root.innerHTML='<table><thead><tr><th>Hoja</th><th>Estado</th><th>Visitas</th><th>Comentarios</th></tr></thead><tbody>'+
    rows.map(p=>'<tr><td>'+escapeHtml(p.title)+'</td><td><span class="badge '+(p.status==='published'?'badge-pub':'')+'">'+escapeHtml(p.status)+'</span></td><td>'+p.views+'</td><td>'+p.comments+'</td></tr>').join('')+
    '</tbody></table>';
}

function renderImages(){
  const root=document.querySelector('#image-list');
  if(!images.length){
    const empty=document.createElement('div');
    empty.className='empty';
    empty.textContent='No hay imágenes subidas.';
    root.replaceChildren(empty);
    return;
  }
  root.replaceChildren(...images.map(i=>{
    const row=document.createElement('div');
    row.className='row-between editor-section';
    const label=document.createElement('div');
    const title=document.createElement('strong');
    title.textContent=i.postTitle;
    const alt=document.createElement('div');
    alt.className='muted small';
    alt.textContent=i.altText;
    label.append(title,alt);
    const actions=document.createElement('div');
    actions.className='row';
    const copy=document.createElement('button');
    copy.type='button';
    copy.className='btn-sm';
    copy.textContent='Copiar Markdown';
    copy.onclick=async()=>{
      try{
        const altEscaped=i.altText.replace(/[\\\\\\]]/g,'\\\\$&');
        await navigator.clipboard.writeText('!['+altEscaped+'](/api/images/'+i.id+')');
        message('Enlace Markdown privado copiado.');
      }catch{message('No se pudo copiar el enlace.',true)}
    };
    const del=document.createElement('button');
    del.type='button';
    del.className='btn-danger btn-sm';
    del.textContent='Borrar';
    del.onclick=async()=>{
      try{
        await request('/images/'+i.id,{method:'DELETE'});
        await refresh();
        message('Imagen borrada.');
      }catch(e){message(e.message,true)}
    };
    actions.append(copy,del);
    row.append(label,actions);
    return row;
  }));
}

async function compressImage(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<1||file.size>8_000_000)
    throw new Error('Elige un JPG, PNG o WebP de hasta 8 MB.');
  const bitmap=await createImageBitmap(file);
  try{
    if(bitmap.width<1||bitmap.height<1||bitmap.width>12000||bitmap.height>12000)
      throw new Error('Las dimensiones de la imagen no son válidas.');
    const scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const context=canvas.getContext('2d');
    if(!context)throw new Error('Este navegador no puede comprimir la imagen.');
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.82));
    if(!blob||blob.size>4_000_000)throw new Error('La imagen comprimida supera 4 MB.');
    return new File([blob],'image.webp',{type:'image/webp'});
  }finally{bitmap.close()}
}

document.querySelectorAll('.navbtn').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('.navbtn').forEach(x=>x.setAttribute('aria-current',String(x===b)));
  document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id==='page-'+b.dataset.page));
});

document.querySelectorAll('.tab-btn').forEach(b=>b.onclick=()=>{
  const tab=b.dataset.tab;
  document.querySelectorAll('.tab-btn').forEach(x=>x.setAttribute('aria-selected',String(x===b)));
  document.querySelector('#write-pane').classList.toggle('hidden',tab!=='write');
  document.querySelector('#preview-pane').classList.toggle('hidden',tab!=='preview');
});

const postForm=document.querySelector('#post-form');
postForm.elements.title.addEventListener('input',()=>{
  if(!slugTouched)postForm.elements.slug.value=slugify(postForm.elements.title.value);
});
postForm.elements.slug.addEventListener('input',()=>{slugTouched=true});
postForm.elements.hidden.addEventListener('change',()=>{
  if(postForm.elements.hidden.checked&&postForm.elements.slug.value.trim().length<32){
    postForm.elements.slug.value=randomSlug();
    slugTouched=true;
    message('Se generó un slug secreto de 36 caracteres.');
  }
});
document.querySelector('#gen-slug').onclick=()=>{
  postForm.elements.slug.value=randomSlug();
  slugTouched=true;
  scheduleSave();
};

document.querySelector('#post-filter').addEventListener('input',renderPosts);
document.querySelector('#new-post').onclick=blankPost;
document.querySelector('#refresh-posts').onclick=()=>void refresh();
postForm.addEventListener('input',scheduleSave);
document.querySelector('#save-draft').onclick=()=>void savePost('draft');
document.querySelector('#publish-post').onclick=()=>void savePost('published');
document.querySelector('#delete-post').onclick=async()=>{
  const id=postForm.elements.id.value;
  if(id&&confirm('¿Borrar esta hoja y sus comentarios?'))try{
    await request('/posts/'+id,{method:'DELETE'});
    blankPost();
    await refresh();
    message('Hoja borrada.');
  }catch(e){message(e.message,true)}
};

const htmlFileInput=document.querySelector('#import-html-file');
document.querySelector('#import-html-btn').onclick=()=>htmlFileInput.click();
htmlFileInput.addEventListener('change',async()=>{
  const file=htmlFileInput.files?.[0];
  if(!file)return;
  try{
    const raw=await file.text();
    const doc=new DOMParser().parseFromString(raw,'text/html');
    doc.querySelectorAll('script,style,link,meta').forEach(el=>el.remove());
    const extracted=(doc.body?doc.body.innerHTML:raw).trim();
    if(!extracted){message('El archivo HTML está vacío.',true);return}
    if(extracted.length>100000){message('El contenido HTML supera el límite de 100 000 caracteres.',true);return}
    if(!postForm.elements.title.value.trim()){
      const docTitle=doc.querySelector('title')?.textContent?.trim()||doc.querySelector('h1')?.textContent?.trim()||file.name.replace(/\\.[^.]+$/,'');
      if(docTitle){
        postForm.elements.title.value=docTitle.slice(0,160);
        if(!slugTouched)postForm.elements.slug.value=slugify(docTitle);
      }
    }
    postForm.elements.content.value=extracted;
    scheduleSave();
    message('Archivo HTML importado con el formato del sitio.');
  }catch{
    message('No se pudo leer el archivo HTML.',true);
  }finally{
    htmlFileInput.value='';
  }
});

const inlineImgBox=document.querySelector('#inline-image-box');
document.querySelector('#toggle-inline-image').onclick=()=>inlineImgBox.classList.toggle('hidden');
document.querySelector('#inline-img-cancel').onclick=()=>{
  inlineImgBox.classList.add('hidden');
  document.querySelector('#inline-img-file').value='';
  document.querySelector('#inline-img-alt').value='';
};
document.querySelector('#inline-img-upload').onclick=async()=>{
  const btn=document.querySelector('#inline-img-upload');
  const fileInput=document.querySelector('#inline-img-file');
  const altInput=document.querySelector('#inline-img-alt');
  const file=fileInput.files?.[0];
  if(!file){message('Elige una imagen.',true);return}
  let postId=postForm.elements.id.value;
  if(!postId){
    const title=postForm.elements.title.value.trim();
    const slug=postForm.elements.slug.value.trim()||slugify(title);
    if(!title||!slug){message('Escribe un título antes de subir una imagen.',true);return}
    postForm.elements.slug.value=slug;
    btn.disabled=true;
    try{
      const created=await request('/posts',{method:'POST',body:JSON.stringify({
        title,
        slug,
        content:postForm.elements.content.value,
        status:'draft',
        hidden:postForm.elements.hidden.checked,
        keyId:postForm.elements.keyId.value||null,
        tagIds:[...selectedTags],
      })});
      postId=created.post.id;
      postForm.elements.id.value=postId;
      selectedPost=postId;
    }catch(e){btn.disabled=false;message(e.message,true);return}
  }
  btn.disabled=true;
  try{
    const altText=altInput.value.trim()||file.name.replace(/\\.[^.]+$/,'').slice(0,300)||'imagen';
    const compressed=await compressImage(file);
    const data=new FormData();
    data.set('postId',postId);
    data.set('altText',altText);
    data.set('file',compressed,'image.webp');
    const res=await request('/images/upload',{method:'POST',body:data});
    const altEscaped=altText.replace(/[\\\\\\]]/g,'\\\\$&');
    insertAtCursor(postForm.elements.content,'!['+altEscaped+'](/api/images/'+res.image.id+')');
    await savePost(postForm.elements.status.value||'draft',true);
    document.querySelector('#inline-img-cancel').click();
    message('Imagen subida e insertada en la publicación.');
  }catch(e){message(e.message,true)}finally{btn.disabled=false}
};

async function addQuickTag(){
  const input=document.querySelector('#quick-tag-input');
  const raw=input.value.trim().replace(/^#+/,'').trim();
  if(!raw)return;
  const slug=slugify(raw);
  if(!slug){message('La etiqueta debe contener letras o números.',true);return}
  const existing=tags.find(t=>t.name.toLowerCase()===raw.toLowerCase()||t.slug===slug);
  if(existing){
    selectedTags.add(existing.id);
    input.value='';
    renderTagPills();
    scheduleSave();
    return;
  }
  try{
    const res=await request('/tags',{method:'POST',body:JSON.stringify({name:raw})});
    selectedTags.add(res.tag.id);
    input.value='';
    await refresh();
    message('Etiqueta #'+raw+' creada y asignada.');
    scheduleSave();
  }catch(e){message(e.message,true)}
}

document.querySelector('#quick-tag-add').onclick=()=>void addQuickTag();
document.querySelector('#quick-tag-input').addEventListener('keydown',e=>{
  if(e.key==='Enter'){e.preventDefault();void addQuickTag()}
});

const qkBox=document.querySelector('#quick-key-box');
document.querySelector('#toggle-quick-key').onclick=()=>qkBox.classList.toggle('hidden');
document.querySelector('#qk-cancel').onclick=()=>{
  qkBox.classList.add('hidden');
  document.querySelector('#qk-question').value='';
  document.querySelector('#qk-answer').value='';
};
document.querySelector('#qk-save').onclick=async()=>{
  const question=document.querySelector('#qk-question').value.trim();
  const answer=document.querySelector('#qk-answer').value;
  if(!question||!answer){message('Escribe la pregunta y la respuesta de la llave.',true);return}
  try{
    const res=await request('/keys',{method:'POST',body:JSON.stringify({question,answer,internalNote:''})});
    await refresh();
    postForm.elements.keyId.value=res.key.id;
    document.querySelector('#qk-cancel').click();
    message('Llave creada y asignada.');
    scheduleSave();
  }catch(e){message(e.message,true)}
};

document.querySelector('#new-key').onclick=blankKey;
document.querySelector('#delete-key').disabled=true;
document.querySelector('#delete-key').onclick=async()=>{
  const id=document.querySelector('#key-form').elements.id.value;
  if(id&&confirm('¿Borrar esta llave y sus asignaciones?'))try{
    await request('/keys/'+id,{method:'DELETE'});
    blankKey();
    await refresh();
    message('Llave borrada.');
  }catch(e){message(e.message,true)}
};

document.querySelector('#key-form').onsubmit=async e=>{
  e.preventDefault();
  const f=e.currentTarget,d=formData(f);
  try{
    if(d.id)await request('/keys/'+d.id,{method:'PUT',body:JSON.stringify({question:d.question,answer:d.answer,internalNote:d.internalNote})});
    else await request('/keys',{method:'POST',body:JSON.stringify(d)});
    blankKey();
    await refresh();
    message('Llave guardada.');
  }catch(err){message(err.message,true)}
};

document.querySelector('#tag-form').onsubmit=async e=>{
  e.preventDefault();
  const form=e.currentTarget;
  const name=new FormData(form).get('name');
  try{
    await request('/tags',{method:'POST',body:JSON.stringify({name})});
    form.reset();
    await refresh();
    message('Etiqueta creada.');
  }catch(err){message(err.message,true)}
};

document.querySelector('#image-form').onsubmit=async e=>{
  e.preventDefault();
  const form=e.currentTarget,button=form.querySelector('button[type=submit]');
  button.disabled=true;
  try{
    const file=form.elements.file.files?.[0];
    if(!file)throw new Error('Elige una imagen.');
    const compressed=await compressImage(file);
    const data=new FormData();
    data.set('postId',form.elements.postId.value);
    data.set('altText',form.elements.altText.value);
    data.set('file',compressed,'image.webp');
    await request('/images/upload',{method:'POST',body:data});
    form.reset();
    await refresh();
    message('Imagen comprimida y guardada en R2. Copia su Markdown para insertarla en la hoja.');
  }catch(err){message(err.message,true)}finally{button.disabled=false}
};

/* ------------------------------------------------------------------ */
/* Galería ASCII                                                      */
/* ------------------------------------------------------------------ */

let galleryPosts=[],selectedGalleryId=null,selectedGalleryTags=new Set(),gallerySlugTouched=false,gallerySaveTimer=0,isGallerySaving=false;

function blankGallery(){
  selectedGalleryId=null;
  gallerySlugTouched=false;
  selectedGalleryTags=new Set();
  const f=document.querySelector('#gallery-form');
  f.reset();
  f.elements.id.value='';
  document.querySelector('#gallery-mode').textContent='Nueva obra ASCII';
  document.querySelector('#gallery-status').textContent='';
  document.querySelector('#gallery-preview').innerHTML='';
  document.querySelector('#delete-gallery').disabled=true;
  renderGalleryTags();
  renderGalleryList();
}

function renderGalleryList(){
  const root=document.querySelector('#gallery-list');
  const filter=document.querySelector('#gallery-filter').value.trim().toLowerCase();
  const filtered=galleryPosts.filter(g=>!filter||(g.title+' '+g.slug).toLowerCase().includes(filter));
  if(!filtered.length){
    const empty=document.createElement('div');
    empty.className='empty';
    empty.textContent=galleryPosts.length?'Sin coincidencias.':'Todavía no hay obras en la galería.';
    root.replaceChildren(empty);
  }else{
    root.replaceChildren(...filtered.map(g=>{
      const b=document.createElement('button');
      b.className='post-item';
      b.type='button';
      b.setAttribute('aria-current',String(selectedGalleryId===g.id));
      const title=document.createElement('span');
      title.className='post-item-title';
      title.textContent=g.title;
      const meta=document.createElement('span');
      meta.className='post-item-meta';
      const slug=document.createElement('span');
      slug.textContent=g.slug;
      meta.append(slug);
      if(g.subtitle){
        const sub=document.createElement('span');
        sub.className='badge badge-pub';
        sub.textContent=g.subtitle;
        meta.append(sub);
      }
      b.append(title,meta);
      b.onclick=()=>editGallery(g.id);
      return b;
    }));
  }
}

function renderGalleryTags(){
  const root=document.querySelector('#gallery-tag-pills');
  const used=new Set(galleryPosts.flatMap(g=>{try{return JSON.parse(g.tags||'[]');}catch{return[];}}));
  const allTags=Array.from(used).sort();
  if(!allTags.length){
    root.innerHTML='<span class="muted small">Aún no hay etiquetas. Escríbela y pulsa Enter.</span>';
    return;
  }
  root.replaceChildren(...allTags.map(name=>{
    const b=document.createElement('button');
    b.type='button';
    b.className='tag-pill';
    const active=selectedGalleryTags.has(name);
    b.setAttribute('aria-pressed',String(active));
    b.textContent='#'+name;
    b.onclick=()=>{
      if(selectedGalleryTags.has(name))selectedGalleryTags.delete(name);
      else selectedGalleryTags.add(name);
      renderGalleryTags();
      scheduleGallerySave();
    };
    return b;
  }));
}

function editGallery(id){
  const g=galleryPosts.find(x=>x.id===id);
  if(!g)return;
  selectedGalleryId=id;
  gallerySlugTouched=true;
  selectedGalleryTags=new Set(tryParseTags(g.tags));
  const f=document.querySelector('#gallery-form');
  for(const k of ['id','slug','title','subtitle','content_html'])f.elements[k].value=g[k]??'';
  document.querySelector('#gallery-mode').textContent='Editando obra';
  document.querySelector('#gallery-status').textContent='Obra de la galería';
  document.querySelector('#delete-gallery').disabled=false;
  renderGalleryTags();
  renderGalleryList();
  previewGalleryHtml(f.elements.content_html.value);
}

function tryParseTags(value){
  try{return JSON.parse(value||'[]');}catch{return[];}
}

function scheduleGallerySave(){
  const f=document.querySelector('#gallery-form');
  document.querySelector('#gallery-preview').innerHTML=previewGalleryHtml(f.elements.content_html.value);
  if(!f.elements.title.value.trim()||!f.elements.slug.value.trim())return;
  clearTimeout(gallerySaveTimer);
  document.querySelector('#gallery-status').textContent='Cambios sin guardar…';
  gallerySaveTimer=setTimeout(()=>{
    document.querySelector('#gallery-status').textContent='Guardando…';
    void saveGallery('draft',true);
  },1000);
}

function previewGalleryHtml(html){
  const box=document.querySelector('#gallery-preview');
  if(!html.trim()){box.innerHTML='';return '';}
  try{
    const doc=new DOMParser().parseFromString(html,'text/html');
    doc.querySelectorAll('script').forEach(el=>el.remove());
    const body=doc.body?doc.body.innerHTML:html;
    box.innerHTML=body;
    return body;
  }catch{box.innerHTML='No se pudo previsualizar el HTML.';return '';}
}

async function refreshGallery(){
  try{
    const data=await request('/ascii-gallery');
    galleryPosts=data.posts??[];
    renderGalleryList();
    renderGalleryTags();
  }catch(e){message(e.message,true);}
}

async function saveGallery(status,isAuto=false){
  const f=document.querySelector('#gallery-form'),d=formData(f);
  if(!d.title.trim()){
    if(!isAuto)message('Escribe un título para la obra.',true);
    return;
  }
  if(!d.slug.trim()){
    if(!isAuto)message('Escribe un slug válido para la URL.',true);
    return;
  }
  if(!d.content_html.trim()){
    if(!isAuto)message('Pega el contenido HTML de la obra.',true);
    return;
  }
  if(isGallerySaving)return;
  isGallerySaving=true;
  try{
    const slug=d.slug.trim();
    const title=d.title.trim();
    const subtitle=d.subtitle?d.subtitle.trim():null;
    const contentHtml=d.content_html.trim();
    const tags=JSON.stringify([...selectedGalleryTags]);

    // Extraer partes del HTML (cuerpo, estilos, scripts) para almacenarlas por separado
    let bodyHtml=contentHtml,dataBlocksHtml='',scopedCss='',scriptContent='';
    try{
      const doc=new DOMParser().parseFromString(contentHtml,'text/html');
      const styles=[];
      doc.querySelectorAll('style').forEach(el=>{styles.push(el.textContent||'');el.remove();});
      doc.querySelectorAll('link').forEach(el=>el.remove());
      const bodyEl=doc.querySelector('body');
      const bodyContent=bodyEl?bodyEl.innerHTML:contentHtml;
      const scripts=[];
      doc.querySelectorAll('script').forEach(el=>{
        const type=(el.getAttribute('type')||'').trim().toLowerCase();
        if(type==='text/plain'||type==='application/json'){
          dataBlocksHtml+=(dataBlocksHtml?'\\n':'')+el.outerHTML;
        }else{
          scripts.push(el.textContent||'');
        }
        el.remove();
      });
      bodyHtml=bodyEl?bodyEl.innerHTML:contentHtml;
      scriptContent=scripts.join('\\n');
      scopedCss=scopeGalleryCss(styles.join('\\n'),slug);
    }catch{
      /* Si falla la extracción, se guarda el HTML crudo en body_html */
    }

    const payload={slug,title,subtitle,body_html:bodyHtml,data_blocks_html:dataBlocksHtml,scoped_css:scopedCss,script_content:scriptContent,tags};
    const data=d.id
      ? await request('/ascii-gallery/'+encodeURIComponent(d.id),{method:'PUT',body:JSON.stringify(payload)})
      : await request('/ascii-gallery',{method:'POST',body:JSON.stringify(payload)});
    selectedGalleryId=data.gallery.id;
    await refreshGallery();
    editGallery(selectedGalleryId);
    if(!isAuto)message(status==='published'?'Obra publicada en la galería.':'Borrador guardado.');
  }catch(e){
    message(e.message,true);
  }finally{
    isGallerySaving=false;
  }
}

function scopeGalleryCss(css,slug){
  const scope=\`.ascii-work[data-slug="\${slug}"]\`;
  let out='';
  let i=0;
  const n=css.length;
  while(i<n){
    while(i<n&&css[i]<=' ')i++;
    if(i>=n)break;
    let braceStart=-1,depth=0,inString=false,stringChar='';
    let j=i;
    for(;j<n;j++){
      const ch=css[j];
      if(inString){if(ch==='\\\\')j++;else if(ch===stringChar)inString=false;continue;}
      if(ch==='"'||ch==="'"){inString=true;stringChar=ch;continue;}
      if(ch==='/'&&j+1<n&&css[j+1]==='*'){const end=css.indexOf('*/',j+2);if(end<0)break;j=end+1;continue;}
      if(ch==='{'){if(depth===0)braceStart=j;depth++;}
      else if(ch==='}'){depth--;if(depth===0&&braceStart>=0){
        const prelude=css.slice(i,braceStart);
        const block=css.slice(braceStart+1,j);
        out+='\\n'+scopeSelectors(prelude,scope)+'{'+block+'}';
        i=j+1;
        break;
      }}
    }
    if(depth>0||braceStart<0){out+=css.slice(i);break;}
  }
  return out.trim()+'\\n';
}

function scopeSelectors(prelude,scope){
  const trimmed=prelude.trim();
  if(trimmed.startsWith('@'))return prelude;
  const parts=splitTopLevel(prelude,',');
  return parts.map(part=>{
    const sel=part.trim();
    if(!sel)return sel;
    if(/^:root(?![\w-])/i.test(sel))return scope+sel.slice(':root'.length);
    let rest=sel,stripped=false;
    while(true){
      const m=/^(?:html|body)(?![\w-])/i.exec(rest);
      if(!m)break;
      rest=rest.slice(m[0].length);
      stripped=true;
      if(/^[.#[:]/.test(rest))return scope+rest;
      const gap=/^\s*[>+~]?\s*/.exec(rest);
      if(gap&&gap[0].length)rest=rest.slice(gap[0].length);
      if(!rest)return scope;
    }
    if(stripped){rest=rest.trimStart();return rest?\`\${scope} \${rest}\`:scope;}
    if(sel==='*')return \`\${scope} *\`;
    return \`\${scope} \${sel}\`;
  }).join(', ');
}

function splitTopLevel(text,separator){
  const parts=[];let start=0,paren=0,bracket=0;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==='/'&&i+1<text.length&&text[i+1]==='*'){const end=text.indexOf('*/',i+2);if(end<0)break;i=end+1;continue;}
    if(ch==='"'||ch==="'"){const quote=ch;i++;while(i<text.length&&text[i]!==quote){if(text[i]==='\\\\')i++;i++;}continue;}
    if(ch==='(')paren++;else if(ch===')')paren=Math.max(0,paren-1);
    else if(ch==='[')bracket++;else if(ch===']')bracket=Math.max(0,bracket-1);
    else if(ch===separator&&paren===0&&bracket===0){parts.push(text.slice(start,i));start=i+1;}
  }
  parts.push(text.slice(start));
  return parts;
}

document.querySelector('#gallery-write-pane').addEventListener('input',()=>{
  const pane=document.querySelector('#gallery-write-pane');
  const previewPane=document.querySelector('#gallery-preview-pane');
  const previewBtn=document.querySelector('.tab-btn[data-gallery-tab="preview"]');
  const writeBtn=document.querySelector('.tab-btn[data-gallery-tab="write"]');
  if(previewBtn.getAttribute('aria-selected')==='true'){
    previewGalleryHtml(document.querySelector('#gallery-form').elements.content_html.value);
  }
});

document.querySelectorAll('.tab-btn[data-gallery-tab]').forEach(b=>{
  b.onclick=()=>{
    const tab=b.dataset.galleryTab;
    document.querySelectorAll('.tab-btn[data-gallery-tab]').forEach(x=>x.setAttribute('aria-selected',String(x===b)));
    document.querySelector('#gallery-write-pane').classList.toggle('hidden',tab!=='write');
    document.querySelector('#gallery-preview-pane').classList.toggle('hidden',tab!=='preview');
    if(tab==='preview')previewGalleryHtml(document.querySelector('#gallery-form').elements.content_html.value);
  };
});

document.querySelector('#gen-gallery-slug').onclick=()=>{
  const f=document.querySelector('#gallery-form');
  const title=f.elements.title.value.trim();
  const base=title?slugify(title):randomSlug();
  f.elements.slug.value=base;
  gallerySlugTouched=true;
  scheduleGallerySave();
};

document.querySelector('#gallery-filter').addEventListener('input',renderGalleryList);
document.querySelector('#new-gallery').onclick=blankGallery;
document.querySelector('#refresh-gallery').onclick=()=>void refreshGallery();

const galleryForm=document.querySelector('#gallery-form');
galleryForm.elements.title.addEventListener('input',()=>{
  if(!gallerySlugTouched)galleryForm.elements.slug.value=slugify(galleryForm.elements.title.value);
});
galleryForm.elements.slug.addEventListener('input',()=>{gallerySlugTouched=true;});
galleryForm.elements.content_html.addEventListener('input',scheduleGallerySave);

document.querySelector('#save-gallery').onclick=()=>void saveGallery('published');
document.querySelector('#delete-gallery').onclick=async()=>{
  const id=galleryForm.elements.id.value;
  if(id&&confirm('¿Borrar esta obra de la galería?'))try{
    await request('/ascii-gallery/'+id,{method:'DELETE'});
    blankGallery();
    await refreshGallery();
    message('Obra borrada.');
  }catch(e){message(e.message,true)}
};

const galleryTagInput=document.querySelector('#gallery-tag-input');
document.querySelector('#gallery-tag-add').onclick=()=>{
  const raw=galleryTagInput.value.trim().replace(/^#+/,'').trim();
  if(!raw)return;
  selectedGalleryTags.add(raw);
  galleryTagInput.value='';
  renderGalleryTags();
  scheduleGallerySave();
};
galleryTagInput.addEventListener('keydown',e=>{
  if(e.key==='Enter'){e.preventDefault();document.querySelector('#gallery-tag-add').click();}
});

blankGallery();
void refresh().catch(e=>message(e.message,true));
void refreshGallery();
</script>
</body>
</html>`;
}

export function createAdminRouter(identityFor: AdminIdentity) {
  const admin = new Hono<{
    Bindings: AdminBindings;
    Variables: AdminVariables;
  }>();

  const guard = createMiddleware<{
    Bindings: AdminBindings;
    Variables: AdminVariables;
  }>(async (context, next) => {
    const identity = identityFor(context.req.raw)?.trim().toLowerCase();
    const owner = context.env.ADMIN_OWNER_EMAIL?.trim().toLowerCase();
    if (!identity || !owner || identity !== owner) {
      return context.json({ error: 'Acceso de administración denegado.' }, 403);
    }
    context.set('accessEmail', identity);
    if (context.req.method !== 'GET' && context.req.method !== 'HEAD') {
      const origin = context.req.header('Origin');
      if (
        origin !== new URL(context.req.url).origin ||
        context.req.header('X-Admin-Request') !== '1'
      ) {
        return context.json(
          { error: 'Solicitud de administración inválida.' },
          403,
        );
      }
    }
    await next();
  });

  admin.use('/api/admin', guard);
  admin.use('/api/admin/*', guard);
  admin.use('/api/admin', requestLimit);
  admin.use('/api/admin/*', requestLimit);
  admin.use('/admin', guard);
  admin.get('/admin', (context) => {
    context.header('Cache-Control', 'no-store');
    context.header('X-Robots-Tag', 'noindex, nofollow');
    const nonce = toHex(crypto.getRandomValues(new Uint8Array(16)));
    context.header(
      'Content-Security-Policy',
      `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
    );
    return context.html(pageHtml(context.get('accessEmail') ?? '', nonce));
  });

  admin.get('/api/admin/posts', async (context) => {
    const posts = await context.env.DB.prepare(
      `SELECT p.id, p.slug, p.title, p.content_markdown AS content, p.status, p.hidden,
        p.created_at AS createdAt, p.updated_at AS updatedAt,
        (SELECT key_id FROM post_keys WHERE post_id=p.id LIMIT 1) AS keyId
       FROM posts p ORDER BY p.updated_at DESC, p.id`,
    ).all<Record<string, unknown> & { id: string }>();
    const relations = await context.env.DB.prepare(
      'SELECT post_id, tag_id FROM post_tags',
    ).all<{ post_id: string; tag_id: string }>();
    const tagIds = new Map<string, string[]>();
    for (const relation of relations.results ?? []) {
      const list = tagIds.get(relation.post_id) ?? [];
      list.push(relation.tag_id);
      tagIds.set(relation.post_id, list);
    }
    return context.json({
      posts: (posts.results ?? []).map((post) => ({
        ...post,
        hidden: Boolean(post.hidden),
        tagIds: tagIds.get(post.id) ?? [],
      })),
    });
  });

  async function validatePost(
    database: D1Database,
    input: PostInput,
    existingId?: string,
  ): Promise<string | null> {
    if (!isJsonRecord(input)) {
      return 'Revisa los campos de la publicación.';
    }
    if (
      !isSlug(input.slug) ||
      typeof input.title !== 'string' ||
      !input.title.trim() ||
      input.title.trim().length > 160 ||
      typeof input.content !== 'string' ||
      input.content.length > 100_000 ||
      !['draft', 'published'].includes(String(input.status)) ||
      typeof input.hidden !== 'boolean' ||
      (input.keyId !== null &&
        input.keyId !== undefined &&
        typeof input.keyId !== 'string') ||
      (input.tagIds !== undefined &&
        (!Array.isArray(input.tagIds) ||
          input.tagIds.length > 50 ||
          input.tagIds.some((id) => typeof id !== 'string')))
    ) {
      return 'Revisa los campos de la publicación.';
    }
    if (input.status === 'published' && !input.keyId) {
      return 'Asigna una llave antes de publicar.';
    }
    if (input.hidden === true && input.slug.length < 32) {
      return 'Las hojas ocultas necesitan un slug aleatorio de al menos 32 caracteres.';
    }
    const duplicate = await database
      .prepare('SELECT id FROM posts WHERE slug=?1 AND id<>?2 LIMIT 1')
      .bind(input.slug, existingId ?? '')
      .first();
    if (duplicate) return 'Ese slug ya está en uso.';
    if (input.keyId) {
      const key = await database
        .prepare('SELECT id FROM keys WHERE id=?1 LIMIT 1')
        .bind(input.keyId)
        .first();
      if (!key) return 'La llave seleccionada no existe.';
    }
    if (Array.isArray(input.tagIds) && input.tagIds.length) {
      const placeholders = input.tagIds.map(() => '?').join(',');
      const result = await database
        .prepare(
          `SELECT COUNT(*) AS total FROM tags WHERE id IN (${placeholders})`,
        )
        .bind(...(input.tagIds as string[]))
        .first<{ total: number }>();
      if (result?.total !== input.tagIds.length)
        return 'Alguna etiqueta seleccionada no existe.';
    }
    return null;
  }

  function saveRelations(
    database: D1Database,
    postId: string,
    input: PostInput,
  ): D1PreparedStatement[] {
    const statements = [
      database.prepare('DELETE FROM post_keys WHERE post_id=?1').bind(postId),
      database.prepare('DELETE FROM post_tags WHERE post_id=?1').bind(postId),
    ];
    if (typeof input.keyId === 'string') {
      statements.push(
        database
          .prepare('INSERT INTO post_keys(post_id,key_id) VALUES(?1,?2)')
          .bind(postId, input.keyId),
      );
    }
    for (const tagId of (input.tagIds as string[] | undefined) ?? []) {
      statements.push(
        database
          .prepare('INSERT INTO post_tags(post_id,tag_id) VALUES(?1,?2)')
          .bind(postId, tagId),
      );
    }
    return statements;
  }

  admin.post('/api/admin/posts', async (context) => {
    let input: PostInput;
    try {
      input = await context.req.json<PostInput>();
    } catch {
      return jsonError('JSON inválido.');
    }
    const error = await validatePost(context.env.DB, input);
    if (error) return jsonError(error);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    try {
      await context.env.DB.batch([
        context.env.DB.prepare(
          `INSERT INTO posts(id,slug,title,content_markdown,status,hidden,created_at,updated_at)
           VALUES(?1,?2,?3,?4,?5,?6,?7,?7)`,
        ).bind(
          id,
          input.slug,
          (input.title as string).trim(),
          input.content,
          input.status,
          Number(input.hidden),
          now,
        ),
        context.env.DB.prepare(
          'INSERT INTO views(post_id,total) VALUES(?1,0)',
        ).bind(id),
        ...saveRelations(context.env.DB, id, input),
      ]);
      return context.json({ post: { id } }, 201);
    } catch {
      return jsonError('No se pudo guardar la publicación.', 409);
    }
  });

  admin.put('/api/admin/posts/:id', async (context) => {
    const id = context.req.param('id');
    let input: PostInput;
    try {
      input = await context.req.json<PostInput>();
    } catch {
      return jsonError('JSON inválido.');
    }
    const error = await validatePost(context.env.DB, input, id);
    if (error) return jsonError(error);
    try {
      const result = await context.env.DB.batch([
        context.env.DB.prepare(
          `UPDATE posts SET slug=?1,title=?2,content_markdown=?3,status=?4,hidden=?5,
           updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?6`,
        ).bind(
          input.slug,
          (input.title as string).trim(),
          input.content,
          input.status,
          Number(input.hidden),
          id,
        ),
        ...saveRelations(context.env.DB, id, input),
      ]);
      if (!result[0]?.meta.changes)
        return jsonError('Publicación no encontrada.', 404);
      return context.json({ post: { id } });
    } catch {
      return jsonError('No se pudo actualizar la publicación.', 409);
    }
  });

  admin.delete('/api/admin/posts/:id', async (context) => {
    const images = await context.env.DB.prepare(
      'SELECT object_key FROM images WHERE post_id=?1',
    )
      .bind(context.req.param('id'))
      .all<{ object_key: string }>();
    const result = await context.env.DB.prepare('DELETE FROM posts WHERE id=?1')
      .bind(context.req.param('id'))
      .run();
    if (result.meta.changes) {
      await Promise.all(
        (images.results ?? []).map(({ object_key }) =>
          context.env.IMAGES.delete(object_key).catch(() => undefined),
        ),
      );
    }
    return result.meta.changes
      ? context.json({ ok: true })
      : jsonError('Publicación no encontrada.', 404);
  });

  admin.get('/api/admin/keys', async (context) => {
    const result = await context.env.DB.prepare(
      `SELECT k.id,k.question,k.internal_note AS internalNote,k.created_at AS createdAt,
       (SELECT COUNT(*) FROM post_keys pk WHERE pk.key_id=k.id) AS postCount
       FROM keys k ORDER BY k.created_at DESC`,
    ).all();
    return context.json({ keys: result.results ?? [] });
  });

  admin.post('/api/admin/keys', async (context) => {
    let input: { question?: unknown; answer?: unknown; internalNote?: unknown };
    try {
      input = await context.req.json();
    } catch {
      return jsonError('JSON inválido.');
    }
    if (!isJsonRecord(input)) return jsonError('JSON inválido.');
    if (
      typeof input.question !== 'string' ||
      !input.question.trim() ||
      input.question.trim().length > 300 ||
      typeof input.answer !== 'string' ||
      !normalizeAnswer(input.answer) ||
      input.answer.length > 300 ||
      (input.internalNote !== undefined &&
        typeof input.internalNote !== 'string')
    )
      return jsonError('Revisa la pregunta y la respuesta.');
    const salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
    const hash = await hashAnswer(input.answer, toHex(salt), 100_000);
    const id = crypto.randomUUID();
    await context.env.DB.prepare(
      "INSERT INTO keys(id,question,answer_hash,answer_salt,hash_algorithm,hash_iterations,internal_note) VALUES(?1,?2,?3,?4,'pbkdf2-sha256',100000,?5)",
    )
      .bind(
        id,
        input.question.trim(),
        toHex(hash),
        toHex(salt),
        typeof input.internalNote === 'string'
          ? input.internalNote.trim().slice(0, 500)
          : null,
      )
      .run();
    return context.json({ key: { id } }, 201);
  });

  admin.put('/api/admin/keys/:id', async (context) => {
    let input: { question?: unknown; answer?: unknown; internalNote?: unknown };
    try {
      input = await context.req.json();
    } catch {
      return jsonError('JSON inválido.');
    }
    if (!isJsonRecord(input)) return jsonError('JSON inválido.');
    if (
      typeof input.question !== 'string' ||
      !input.question.trim() ||
      input.question.trim().length > 300 ||
      (input.answer !== undefined && typeof input.answer !== 'string') ||
      (typeof input.answer === 'string' && input.answer.length > 300) ||
      (input.internalNote !== undefined &&
        typeof input.internalNote !== 'string')
    )
      return jsonError('Revisa la pregunta y la respuesta.');
    if (
      typeof input.answer === 'string' &&
      input.answer.length > 0 &&
      !normalizeAnswer(input.answer)
    ) {
      return jsonError('La respuesta no puede quedar vacía.');
    }
    const id = context.req.param('id');
    let newHash: Uint8Array | undefined;
    let newSalt: Uint8Array | undefined;
    if (typeof input.answer === 'string' && input.answer) {
      newSalt = new Uint8Array(16);
      crypto.getRandomValues(newSalt);
      newHash = await hashAnswer(input.answer, toHex(newSalt), 100_000);
    }
    const result =
      newHash && newSalt
        ? await context.env.DB.prepare(
            "UPDATE keys SET question=?1,internal_note=?2,answer_hash=?3,answer_salt=?4,hash_algorithm='pbkdf2-sha256',hash_iterations=100000 WHERE id=?5",
          )
            .bind(
              input.question.trim(),
              typeof input.internalNote === 'string'
                ? input.internalNote.trim().slice(0, 500)
                : null,
              toHex(newHash),
              toHex(newSalt),
              id,
            )
            .run()
        : await context.env.DB.prepare(
            'UPDATE keys SET question=?1,internal_note=?2 WHERE id=?3',
          )
            .bind(
              input.question.trim(),
              typeof input.internalNote === 'string'
                ? input.internalNote.trim().slice(0, 500)
                : null,
              id,
            )
            .run();
    if (!result.meta.changes) return jsonError('Llave no encontrada.', 404);
    return context.json({ ok: true });
  });

  admin.delete('/api/admin/keys/:id', async (context) => {
    const assigned = await context.env.DB.prepare(
      'SELECT 1 FROM post_keys WHERE key_id=?1 LIMIT 1',
    )
      .bind(context.req.param('id'))
      .first();
    if (assigned)
      return jsonError('Reasigna esta llave antes de borrarla.', 409);
    const result = await context.env.DB.prepare('DELETE FROM keys WHERE id=?1')
      .bind(context.req.param('id'))
      .run();
    return result.meta.changes
      ? context.json({ ok: true })
      : jsonError('Llave no encontrada.', 404);
  });

  admin.get('/api/admin/tags', async (context) => {
    const result = await context.env.DB.prepare(
      'SELECT id,name,slug FROM tags ORDER BY name',
    ).all();
    return context.json({ tags: result.results ?? [] });
  });
  admin.post('/api/admin/tags', async (context) => {
    let input: { name?: unknown };
    try {
      input = await context.req.json();
    } catch {
      return jsonError('JSON inválido.');
    }
    if (!isJsonRecord(input)) return jsonError('JSON inválido.');
    if (
      typeof input.name !== 'string' ||
      !input.name.trim() ||
      input.name.trim().length > 50
    )
      return jsonError('El nombre debe tener de 1 a 50 caracteres.');
    const id = crypto.randomUUID();
    const name = input.name.trim();
    const slug = name
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);
    if (!slug) return jsonError('El nombre debe contener letras o números.');
    try {
      await context.env.DB.prepare(
        'INSERT INTO tags(id,name,slug) VALUES(?1,?2,?3)',
      )
        .bind(id, name, slug)
        .run();
      return context.json({ tag: { id } }, 201);
    } catch {
      return jsonError('Ya existe una etiqueta con ese nombre.', 409);
    }
  });
  admin.put('/api/admin/tags/:id', async (context) => {
    let input: { name?: unknown };
    try {
      input = await context.req.json();
    } catch {
      return jsonError('JSON inválido.');
    }
    if (!isJsonRecord(input)) return jsonError('JSON inválido.');
    if (
      typeof input.name !== 'string' ||
      !input.name.trim() ||
      input.name.trim().length > 50
    )
      return jsonError('El nombre debe tener de 1 a 50 caracteres.');
    const name = input.name.trim();
    const slug = name
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);
    if (!slug) return jsonError('El nombre debe contener letras o números.');
    try {
      const result = await context.env.DB.prepare(
        'UPDATE tags SET name=?1,slug=?2 WHERE id=?3',
      )
        .bind(name, slug, context.req.param('id'))
        .run();
      return result.meta.changes
        ? context.json({ ok: true })
        : jsonError('Etiqueta no encontrada.', 404);
    } catch {
      return jsonError('Ya existe una etiqueta con ese nombre.', 409);
    }
  });
  admin.delete('/api/admin/tags/:id', async (context) => {
    const result = await context.env.DB.prepare('DELETE FROM tags WHERE id=?1')
      .bind(context.req.param('id'))
      .run();
    return result.meta.changes
      ? context.json({ ok: true })
      : jsonError('Etiqueta no encontrada.', 404);
  });

  admin.get('/api/admin/comments', async (context) => {
    const result = await context.env.DB.prepare(
      `SELECT c.id,c.alias,c.body,c.status,c.created_at AS createdAt,p.title AS postTitle FROM comments c JOIN posts p ON p.id=c.post_id ORDER BY c.created_at DESC LIMIT 500`,
    ).all();
    return context.json({ comments: result.results ?? [] });
  });
  admin.patch('/api/admin/comments/:id', async (context) => {
    let input: { status?: unknown };
    try {
      input = await context.req.json();
    } catch {
      return jsonError('JSON inválido.');
    }
    if (!isJsonRecord(input)) return jsonError('JSON inválido.');
    if (input.status !== 'visible' && input.status !== 'hidden')
      return jsonError('Estado de moderación inválido.');
    const result = await context.env.DB.prepare(
      'UPDATE comments SET status=?1 WHERE id=?2',
    )
      .bind(input.status, context.req.param('id'))
      .run();
    return result.meta.changes
      ? context.json({ ok: true })
      : jsonError('Comentario no encontrado.', 404);
  });
  admin.delete('/api/admin/comments/:id', async (context) => {
    const result = await context.env.DB.prepare(
      'DELETE FROM comments WHERE id=?1',
    )
      .bind(context.req.param('id'))
      .run();
    return result.meta.changes
      ? context.json({ ok: true })
      : jsonError('Comentario no encontrado.', 404);
  });

  admin.get('/api/admin/stats', async (context) => {
    const result = await context.env.DB.prepare(
      `SELECT p.id,p.title,p.status,v.total AS views,(SELECT COUNT(*) FROM comments c WHERE c.post_id=p.id) AS comments FROM posts p LEFT JOIN views v ON v.post_id=p.id ORDER BY p.created_at DESC`,
    ).all();
    return context.json({ posts: result.results ?? [] });
  });
  admin.get('/api/admin/images', async (context) => {
    const result = await context.env.DB.prepare(
      'SELECT i.id,i.post_id AS postId,p.title AS postTitle,i.object_key AS objectKey,i.alt_text AS altText,i.created_at AS createdAt FROM images i JOIN posts p ON p.id=i.post_id ORDER BY i.created_at DESC',
    ).all();
    return context.json({ images: result.results ?? [] });
  });
  admin.post('/api/admin/images/upload', async (context) => {
    let form: FormData;
    try {
      form = await context.req.formData();
    } catch {
      return jsonError('Formulario de imagen inválido.');
    }
    const postId = form.get('postId');
    const altText = form.get('altText');
    const file = form.get('file');
    if (
      typeof postId !== 'string' ||
      typeof altText !== 'string' ||
      !altText.trim() ||
      altText.trim().length > 300 ||
      !(file instanceof File) ||
      file.size < 16 ||
      file.size > 4_000_000 ||
      file.type !== 'image/webp'
    ) {
      return jsonError('Revisa la imagen WebP y el texto alternativo.');
    }
    const signature = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (
      String.fromCharCode(...signature.slice(0, 4)) !== 'RIFF' ||
      String.fromCharCode(...signature.slice(8, 12)) !== 'WEBP'
    ) {
      return jsonError('El archivo no contiene una imagen WebP válida.');
    }
    const exists = await context.env.DB.prepare(
      'SELECT id FROM posts WHERE id=?1',
    )
      .bind(postId)
      .first();
    if (!exists) return jsonError('Hoja no encontrada.', 404);

    const id = crypto.randomUUID();
    const objectKey = `images/${id}.webp`;
    try {
      await context.env.IMAGES.put(objectKey, file.stream(), {
        httpMetadata: { contentType: 'image/webp' },
        customMetadata: { imageId: id, postId },
      });
      await context.env.DB.prepare(
        'INSERT INTO images(id,post_id,object_key,alt_text) VALUES(?1,?2,?3,?4)',
      )
        .bind(id, postId, objectKey, altText.trim())
        .run();
      return context.json({ image: { id, objectKey } }, 201);
    } catch {
      await context.env.IMAGES.delete(objectKey).catch(() => undefined);
      return jsonError('No se pudo guardar la imagen.', 503);
    }
  });
  admin.post('/api/admin/images', async (context) => {
    let input: { postId?: unknown; objectKey?: unknown; altText?: unknown };
    try {
      input = await context.req.json();
    } catch {
      return jsonError('JSON inválido.');
    }
    if (!isJsonRecord(input)) return jsonError('JSON inválido.');
    if (
      typeof input.postId !== 'string' ||
      typeof input.objectKey !== 'string' ||
      input.objectKey.length > 512 ||
      !/^([a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(jpg|png|webp)$/i.test(
        input.objectKey,
      ) ||
      input.objectKey.includes('..') ||
      typeof input.altText !== 'string' ||
      !input.altText.trim() ||
      input.altText.length > 300
    )
      return jsonError('Revisa la hoja, el nombre y el texto alternativo.');
    if (!(await context.env.IMAGES.head(input.objectKey))) {
      return jsonError(
        'El archivo no existe en el almacenamiento privado.',
        404,
      );
    }
    const exists = await context.env.DB.prepare(
      'SELECT id FROM posts WHERE id=?1',
    )
      .bind(input.postId)
      .first();
    if (!exists) return jsonError('Hoja no encontrada.', 404);
    const id = crypto.randomUUID();
    try {
      await context.env.DB.prepare(
        'INSERT INTO images(id,post_id,object_key,alt_text) VALUES(?1,?2,?3,?4)',
      )
        .bind(id, input.postId, input.objectKey, input.altText.trim())
        .run();
      return context.json({ image: { id } }, 201);
    } catch {
      return jsonError(
        'El archivo ya tiene metadatos o no se pudo guardar.',
        409,
      );
    }
  });
  admin.put('/api/admin/images/:id', async (context) => {
    let input: { postId?: unknown; objectKey?: unknown; altText?: unknown };
    try {
      input = await context.req.json();
    } catch {
      return jsonError('JSON inválido.');
    }
    if (!isJsonRecord(input)) return jsonError('JSON inválido.');
    if (
      typeof input.postId !== 'string' ||
      typeof input.objectKey !== 'string' ||
      input.objectKey.length > 512 ||
      !/^([a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(jpg|png|webp)$/i.test(
        input.objectKey,
      ) ||
      input.objectKey.includes('..') ||
      typeof input.altText !== 'string' ||
      !input.altText.trim() ||
      input.altText.length > 300
    )
      return jsonError('Revisa la hoja, el nombre y el texto alternativo.');
    if (!(await context.env.IMAGES.head(input.objectKey))) {
      return jsonError(
        'El archivo no existe en el almacenamiento privado.',
        404,
      );
    }
    const result = await context.env.DB.prepare(
      `UPDATE images SET post_id=?1,object_key=?2,alt_text=?3 WHERE id=?4
       AND EXISTS(SELECT 1 FROM posts WHERE id=?1)`,
    )
      .bind(
        input.postId,
        input.objectKey,
        input.altText.trim(),
        context.req.param('id'),
      )
      .run();
    return result.meta.changes
      ? context.json({ ok: true })
      : jsonError('Imagen u hoja no encontrada.', 404);
  });
  admin.delete('/api/admin/images/:id', async (context) => {
    const image = await context.env.DB.prepare(
      'SELECT object_key FROM images WHERE id=?1',
    )
      .bind(context.req.param('id'))
      .first<{ object_key: string }>();
    if (!image) return jsonError('Imagen no encontrada.', 404);
    const result = await context.env.DB.prepare(
      'DELETE FROM images WHERE id=?1',
    )
      .bind(context.req.param('id'))
      .run();
    if (!result.meta.changes) return jsonError('Imagen no encontrada.', 404);
    await context.env.IMAGES.delete(image.object_key).catch(() => undefined);
    return context.json({ ok: true });
  });

  type GalleryInput = {
    slug?: unknown;
    title?: unknown;
    subtitle?: unknown;
    body_html?: unknown;
    data_blocks_html?: unknown;
    scoped_css?: unknown;
    script_content?: unknown;
    tags?: unknown;
  };

  function isGalleryJsonRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  async function validateGallery(
    database: D1Database,
    input: GalleryInput,
    existingId?: string,
  ): Promise<string | null> {
    if (!isGalleryJsonRecord(input)) {
      return 'Revisa los campos de la obra.';
    }
    if (
      typeof input.slug !== 'string' ||
      !/^[a-z\d]+(?:-[a-z\d]+)*$/i.test(input.slug) ||
      input.slug.length > 180 ||
      typeof input.title !== 'string' ||
      !input.title.trim() ||
      input.title.trim().length > 160 ||
      (input.subtitle !== undefined && input.subtitle !== null &&
        typeof input.subtitle !== 'string') ||
      typeof input.body_html !== 'string' ||
      input.body_html.length > 200_000 ||
      typeof input.data_blocks_html !== 'string' ||
      typeof input.scoped_css !== 'string' ||
      typeof input.script_content !== 'string' ||
      (input.tags !== undefined &&
        typeof input.tags !== 'string')
    ) {
      return 'Revisa los campos de la obra.';
    }
    const duplicate = await database
      .prepare('SELECT id FROM ascii_gallery_posts WHERE slug=?1 AND id<>?2 LIMIT 1')
      .bind(input.slug, existingId ?? '')
      .first();
    if (duplicate) return 'Ese slug ya está en uso.';
    return null;
  }

  admin.get('/api/admin/ascii-gallery', async (context) => {
    const result = await context.env.DB.prepare(
      `SELECT id,slug,title,subtitle,body_html,data_blocks_html,scoped_css,script_content,tags,
        created_at AS createdAt,updated_at AS updatedAt
       FROM ascii_gallery_posts ORDER BY created_at DESC, id`,
    ).all<Record<string, unknown>>();
    return context.json({
      posts: (result.results ?? []).map((g) => ({
        ...g,
        tags: typeof g.tags === 'string' ? g.tags : '[]',
      })),
    });
  });

  admin.post('/api/admin/ascii-gallery', async (context) => {
    let input: GalleryInput;
    try {
      input = await context.req.json<GalleryInput>();
    } catch {
      return jsonError('JSON inválido.');
    }
    const error = await validateGallery(context.env.DB, input);
    if (error) return jsonError(error);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const tags = typeof input.tags === 'string' ? input.tags : '[]';
    try {
      await context.env.DB.prepare(
        `INSERT INTO ascii_gallery_posts(id,slug,title,subtitle,body_html,data_blocks_html,scoped_css,script_content,tags,created_at,updated_at)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?10)`,
      ).bind(
        id,
        input.slug,
        (input.title as string).trim(),
        typeof input.subtitle === 'string' ? input.subtitle.trim() || null : null,
        input.body_html,
        input.data_blocks_html,
        input.scoped_css,
        input.script_content,
        tags,
        now,
      );
      return context.json({ gallery: { id } }, 201);
    } catch {
      return jsonError('No se pudo guardar la obra de la galería.', 409);
    }
  });

  admin.put('/api/admin/ascii-gallery/:id', async (context) => {
    const id = context.req.param('id');
    let input: GalleryInput;
    try {
      input = await context.req.json<GalleryInput>();
    } catch {
      return jsonError('JSON inválido.');
    }
    const error = await validateGallery(context.env.DB, input, id);
    if (error) return jsonError(error);
    const tags = typeof input.tags === 'string' ? input.tags : '[]';
    try {
      const result = await context.env.DB.prepare(
        `UPDATE ascii_gallery_posts SET slug=?1,title=?2,subtitle=?3,body_html=?4,
         data_blocks_html=?5,scoped_css=?6,script_content=?7,tags=?8,
         updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?9`,
      ).bind(
        input.slug,
        (input.title as string).trim(),
        typeof input.subtitle === 'string' ? input.subtitle.trim() || null : null,
        input.body_html,
        input.data_blocks_html,
        input.scoped_css,
        input.script_content,
        tags,
        id,
      ).run();
      if (!result.meta.changes)
        return jsonError('Obra de galería no encontrada.', 404);
      return context.json({ gallery: { id } });
    } catch {
      return jsonError('No se pudo actualizar la obra de la galería.', 409);
    }
  });

  admin.delete('/api/admin/ascii-gallery/:id', async (context) => {
    const result = await context.env.DB.prepare(
      'DELETE FROM ascii_gallery_posts WHERE id=?1',
    ).bind(context.req.param('id')).run();
    return result.meta.changes
      ? context.json({ ok: true })
      : jsonError('Obra de galería no encontrada.', 404);
  });

  return admin;
}
