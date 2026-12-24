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
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#000000"><title>admin // unknown</title>
<style nonce="${nonce}">
:root{color-scheme:dark;--bg:#000000;--surface:#0a0a0a;--border:#1f1f1f;--text:#e8e8e8;--muted:#8a8a8a;--dim:#4a4a4a;--accent:#e9dfbd;--space:.75rem;font:15px ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;background:var(--bg);color:var(--text)}*{box-sizing:border-box}body{margin:0;min-width:320px;background:var(--bg);color:var(--text);line-height:1.6}button,input,textarea,select{font:inherit;color:var(--text);background:var(--bg);border:1px solid var(--border);border-radius:0;padding:.65rem .75rem;min-height:44px}button{cursor:pointer;background:var(--surface)}button:hover{border-color:var(--dim);color:var(--accent)}button:disabled{opacity:.5;cursor:wait}input:focus-visible,textarea:focus-visible,select:focus-visible,button:focus-visible{outline:1px solid var(--accent);outline-offset:2px}textarea{min-height:18rem;resize:vertical;line-height:1.65}.shell{width:min(100% - 2rem,100rem);margin:auto;padding:1.5rem 0}.top{display:flex;justify-content:space-between;align-items:baseline;gap:1rem;border-bottom:1px solid var(--border);padding-bottom:1rem}.top h1{font-size:1.35rem;margin:.2rem 0 0;font-weight:700}.cursor{color:var(--accent)}.muted,.status{color:var(--muted)}.dim{color:var(--dim)}nav{display:flex;gap:.5rem;flex-wrap:wrap;margin:1rem 0;border-bottom:1px solid var(--border);padding-bottom:.75rem}.navbtn{background:transparent;border-color:transparent;color:var(--muted);padding:.5rem .75rem;min-height:40px}.navbtn:hover{color:var(--text);border-color:var(--border)}.navbtn[aria-current=true]{color:var(--accent);border-color:var(--accent);background:var(--surface)}.panel{display:none;border:1px solid var(--border);background:var(--surface);padding:1.25rem}.panel.active{display:block}.panel h2{margin:0 0 1rem;font-size:1rem;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}.layout{display:grid;grid-template-columns:minmax(15rem,1fr) minmax(0,2.2fr);gap:1.25rem}.stack{display:grid;gap:.85rem}.row{display:flex;gap:.75rem;align-items:center;flex-wrap:wrap}.field{display:grid;gap:.35rem;color:var(--muted);font-size:.85rem}.grow{flex:1 1 15rem}.wide{width:100%}.list{display:grid;gap:.5rem;align-content:start;max-height:70vh;overflow:auto}.item{padding:.75rem;border:1px solid var(--border);text-align:left;width:100%;background:var(--bg);color:var(--text)}.item[aria-current=true]{border-left:2px solid var(--accent);border-color:var(--border);border-left-color:var(--accent);color:var(--accent);background:var(--surface)}.check{display:flex;gap:.5rem;align-items:center;min-height:44px;color:var(--muted);font-size:.85rem}.check input{width:1.15rem;height:1.15rem;min-height:auto}.tablewrap{overflow:auto}table{width:100%;border-collapse:collapse}th,td{padding:.7rem .6rem;text-align:left;vertical-align:top;border-bottom:1px solid var(--border);font-size:.875rem}th{color:var(--dim);font-weight:700;text-transform:uppercase;font-size:.75rem;letter-spacing:.06em}.comment-cell{white-space:pre-wrap;overflow-wrap:anywhere}.small{font-size:.8rem}.hidden{display:none!important}.note{min-height:1.5rem;margin:.5rem 0;color:var(--accent);font-size:.85rem}.preview-box{border:1px solid var(--border);background:var(--bg);padding:1rem;min-height:6rem;max-width:70ch;color:var(--text)}@media(max-width:760px){.layout{grid-template-columns:1fr}.list{max-height:18rem}.shell{width:min(100% - 1rem,100rem);padding:1rem 0}.panel{padding:.9rem}.top{align-items:flex-start;flex-direction:column}nav{gap:.35rem}table{min-width:38rem}.row>button{flex:1 1 auto}}
</style></head><body><main class="shell"><header class="top"><div><p class="dim small">panel privado</p><h1>unknown<span class="cursor" aria-hidden="true">_</span> admin</h1></div><p class="muted small">${safeEmail}</p></header>
<nav aria-label="Secciones">${[
    'posts:Publicaciones',
    'keys:Llaves',
    'tags:Etiquetas',
    'comments:Comentarios',
    'stats:Visitas',
    'images:Imágenes',
  ]
    .map((entry, index) => {
      const [id, label] = entry.split(':');
      return `<button class="navbtn" data-page="${id}" aria-current="${index === 0}">${label}</button>`;
    })
    .join('')}</nav>
<p id="notice" class="note" role="status" aria-live="polite"></p>
<section id="page-posts" class="panel active"><div class="row"><h2>Publicaciones</h2><button id="new-post">Nueva entrada</button><button id="refresh-posts">Actualizar lista</button></div><div class="layout"><div id="post-list" class="list" aria-label="Publicaciones guardadas"></div><form id="post-form" class="stack"><input type="hidden" name="id"><div class="row"><label class="field grow">Título<input name="title" maxlength="160" required></label><label class="field grow">Slug<input name="slug" maxlength="180" pattern="[A-Za-z0-9]+(-[A-Za-z0-9]+)*" required></label></div><label class="field">Contenido Markdown<textarea name="content" maxlength="100000"></textarea></label><label class="field">Vista previa<div id="preview" class="preview-box" aria-live="polite"></div></label><div class="row"><label class="field grow">Llave<select name="keyId"><option value="">Sin asignar</option></select></label><label class="field grow">Etiquetas<select name="tagIds" multiple size="4" aria-label="Etiquetas"></select></label></div><div class="row"><label class="field">Estado<select name="status"><option value="draft">Borrador</option><option value="published">Publicado</option></select></label><label class="check"><input name="hidden" type="checkbox"> Oculto del índice</label></div><div class="row"><button type="button" id="save-draft">Guardar borrador</button><button type="button" id="publish-post">Publicar cambios</button><button type="button" id="delete-post">Borrar entrada</button></div><p id="autosave" class="muted small">Autoguardado activo para borradores.</p></form></div></section>
<section id="page-keys" class="panel"><h2>Llaves</h2><div class="layout"><div id="key-list" class="list"></div><form id="key-form" class="stack"><input type="hidden" name="id"><label class="field">Pregunta pública<input name="question" maxlength="300" required></label><label class="field">Respuesta secreta<input name="answer" maxlength="300" type="password" autocomplete="new-password"></label><label class="field">Nota interna<input name="internalNote" maxlength="500"></label><p class="muted small">La respuesta solo se guarda como hash con sal. Déjala vacía al editar para conservarla.</p><div class="row"><button type="submit">Guardar llave</button><button type="button" id="delete-key">Borrar llave</button></div></form></div></section>
<section id="page-tags" class="panel"><h2>Etiquetas</h2><form id="tag-form" class="row"><label class="field grow">Nombre<input name="name" maxlength="50" required></label><button type="submit">Crear etiqueta</button></form><div id="tag-list" class="list"></div></section>
<section id="page-comments" class="panel"><h2>Moderación de comentarios</h2><div id="comment-table" class="tablewrap"></div></section>
<section id="page-stats" class="panel"><h2>Visitas por entrada</h2><div id="stats-table" class="tablewrap"></div></section>
<section id="page-images" class="panel"><h2>Imágenes privadas</h2><p class="muted">JPG, PNG o WebP; máximo 8 MB antes de comprimir. El archivo se reduce a WebP en este dispositivo y se guarda privado en R2.</p><form id="image-form" class="stack"><label class="field">Entrada<select name="postId" required></select></label><label class="field">Archivo<input name="file" type="file" accept="image/jpeg,image/png,image/webp" required></label><label class="field">Texto alternativo<input name="altText" maxlength="300" required></label><button type="submit">Comprimir y subir</button></form><div id="image-list" class="list"></div></section>
</main><script nonce="${nonce}">
const api='/api/admin';const note=document.querySelector('#notice');let posts=[],keys=[],tags=[],images=[];let selectedPost=null,saveTimer=0,isSaving=false;
const formData=f=>Object.fromEntries(new FormData(f).entries());const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function request(path,options={}){const headers=new Headers({'X-Admin-Request':'1',...(options.headers||{})});if(!(options.body instanceof FormData))headers.set('Content-Type','application/json');const response=await fetch(api+path,{...options,headers});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'No se pudo completar la acción.');return data}
function message(text){note.textContent=text;clearTimeout(message.timer);message.timer=setTimeout(()=>note.textContent='',5000)}
function safePreview(markdown){return escapeHtml(markdown).replace(/^### (.*)$/gm,'<h3>$1</h3>').replace(/^## (.*)$/gm,'<h2>$1</h2>').replace(/^# (.*)$/gm,'<h1>$1</h1>').replace(/\\*\\*(.+?)\\*\\*/g,'<strong>$1</strong>').replace(/\\*(.+?)\\*/g,'<em>$1</em>').replace(/\\n/g,'<br>')}
function blankPost(){selectedPost=null;const f=document.querySelector('#post-form');f.reset();f.elements.id.value='';document.querySelector('#preview').innerHTML='';document.querySelector('#delete-post').disabled=true}
function renderPosts(){const root=document.querySelector('#post-list');root.replaceChildren(...posts.map(p=>{const b=document.createElement('button');b.className='item';b.type='button';b.setAttribute('aria-current',String(selectedPost===p.id));b.textContent=(p.status==='published'?'● ':'○ ')+p.title+' · '+p.slug;b.onclick=()=>editPost(p.id);return b}));const select=document.querySelector('#post-form [name=keyId]');const chosen=select.value;select.innerHTML='<option value="">Sin asignar</option>'+keys.map(k=>'<option value="'+escapeHtml(k.id)+'">'+escapeHtml(k.question)+'</option>').join('');select.value=chosen;const tagSelect=document.querySelector('#post-form [name=tagIds]');const chosenTags=[...tagSelect.selectedOptions].map(o=>o.value);tagSelect.innerHTML=tags.map(t=>'<option value="'+escapeHtml(t.id)+'">'+escapeHtml(t.name)+'</option>').join('');for(const o of tagSelect.options)o.selected=chosenTags.includes(o.value);const postSelect=document.querySelector('#image-form [name=postId]');postSelect.innerHTML=posts.map(p=>'<option value="'+escapeHtml(p.id)+'">'+escapeHtml(p.title)+'</option>').join('')}
function editPost(id){const p=posts.find(x=>x.id===id);if(!p)return;selectedPost=id;const f=document.querySelector('#post-form');for(const k of ['id','slug','title','content','status'])f.elements[k].value=p[k]??'';f.elements.hidden.checked=!!p.hidden;f.elements.keyId.value=p.keyId||'';for(const o of f.elements.tagIds.options)o.selected=p.tagIds.includes(o.value);document.querySelector('#preview').innerHTML=safePreview(p.content);document.querySelector('#delete-post').disabled=false;renderPosts()}
async function savePost(status){const f=document.querySelector('#post-form'),d=formData(f);if(!d.title.trim()||!d.slug.trim())return;if(isSaving)return;isSaving=true;try{const payload={...d,status,hidden:f.elements.hidden.checked,keyId:d.keyId||null,tagIds:[...f.elements.tagIds.selectedOptions].map(o=>o.value)};const data=d.id?await request('/posts/'+encodeURIComponent(d.id),{method:'PUT',body:JSON.stringify(payload)}):await request('/posts',{method:'POST',body:JSON.stringify(payload)});selectedPost=data.post.id;await refresh();editPost(selectedPost);if(status==='draft')document.querySelector('#autosave').textContent='Borrador guardado automáticamente.';message(status==='published'?'Publicación guardada.':'Borrador guardado.')}catch(e){message(e.message)}finally{isSaving=false}}
function scheduleSave(){document.querySelector('#preview').innerHTML=safePreview(document.querySelector('#post-form').elements.content.value);const f=document.querySelector('#post-form');if(f.elements.status.value!=='draft'||!f.elements.title.value.trim()||!f.elements.slug.value.trim())return;clearTimeout(saveTimer);document.querySelector('#autosave').textContent='Cambios pendientes de autoguardado…';saveTimer=setTimeout(()=>{document.querySelector('#autosave').textContent='Guardando borrador…';void savePost('draft')},1000)}
async function refresh(){const [p,k,t,c,i,s]=await Promise.all([request('/posts'),request('/keys'),request('/tags'),request('/comments'),request('/images'),request('/stats')]);posts=p.posts;keys=k.keys;tags=t.tags;images=i.images;renderPosts();renderKeys();renderTags();renderComments(c.comments);renderImages();renderStats(s.posts)}
function renderKeys(){const root=document.querySelector('#key-list');root.replaceChildren(...keys.map(k=>{const b=document.createElement('button');b.type='button';b.className='item';b.textContent=k.question+' · '+k.postCount+' hojas';b.onclick=()=>{const f=document.querySelector('#key-form');f.elements.id.value=k.id;f.elements.question.value=k.question;f.elements.answer.value='';f.elements.internalNote.value=k.internalNote||'';document.querySelector('#delete-key').disabled=false};return b}))}
function renderTags(){const root=document.querySelector('#tag-list');root.replaceChildren(...tags.map(t=>{const row=document.createElement('div');row.className='row item';const name=document.createElement('span');name.className='grow';name.textContent=t.name;const rename=document.createElement('button');rename.textContent='Renombrar';rename.onclick=()=>{row.replaceChildren();const field=document.createElement('label');field.className='field grow';field.textContent='Nuevo nombre de etiqueta';const input=document.createElement('input');input.value=t.name;input.maxLength=50;input.required=true;field.append(input);const save=document.createElement('button');save.textContent='Guardar';save.onclick=async()=>{try{await request('/tags/'+encodeURIComponent(t.id),{method:'PUT',body:JSON.stringify({name:input.value})});await refresh();message('Etiqueta actualizada.')}catch(e){message(e.message)}};const cancel=document.createElement('button');cancel.textContent='Cancelar';cancel.onclick=renderTags;row.append(field,save,cancel);input.focus()};const del=document.createElement('button');del.textContent='Borrar';del.onclick=async()=>{if(confirm('¿Borrar esta etiqueta?'))try{await request('/tags/'+encodeURIComponent(t.id),{method:'DELETE'});await refresh()}catch(e){message(e.message)}};row.append(name,rename,del);return row}))}
function renderComments(rows){const root=document.querySelector('#comment-table');root.innerHTML='<table><thead><tr><th>Hoja / fecha</th><th>Alias</th><th>Comentario</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>'+rows.map(c=>'<tr><td>'+escapeHtml(c.postTitle)+'<br><span class="muted small">'+escapeHtml(c.createdAt)+'</span></td><td>'+escapeHtml(c.alias||'anónimo')+'</td><td class="comment-cell">'+escapeHtml(c.body)+'</td><td>'+escapeHtml(c.status)+'</td><td><button data-comment="'+escapeHtml(c.id)+'" data-action="'+(c.status==='visible'?'hide':'show')+'">'+(c.status==='visible'?'Ocultar':'Mostrar')+'</button> <button data-comment="'+escapeHtml(c.id)+'" data-action="delete">Borrar</button></td></tr>').join('')+'</tbody></table>';root.querySelectorAll('button').forEach(b=>b.onclick=async()=>{try{await request('/comments/'+b.dataset.comment,{method:b.dataset.action==='delete'?'DELETE':'PATCH',body:b.dataset.action==='delete'?undefined:JSON.stringify({status:b.dataset.action==='hide'?'hidden':'visible'})});await refresh();message('Moderación actualizada.')}catch(e){message(e.message)}})}
function renderStats(rows){document.querySelector('#stats-table').innerHTML='<table><thead><tr><th>Hoja</th><th>Estado</th><th>Visitas</th><th>Comentarios</th></tr></thead><tbody>'+rows.map(p=>'<tr><td>'+escapeHtml(p.title)+'</td><td>'+escapeHtml(p.status)+'</td><td>'+p.views+'</td><td>'+p.comments+'</td></tr>').join('')+'</tbody></table>'}
function renderImages(){const root=document.querySelector('#image-list');root.replaceChildren(...images.map(i=>{const row=document.createElement('div');row.className='row item';const label=document.createElement('span');label.className='grow';label.textContent=i.postTitle+' · '+i.altText;const copy=document.createElement('button');copy.textContent='Copiar Markdown';copy.onclick=async()=>{try{const alt=i.altText.replace(/[\\\]]/g,'\\$&');await navigator.clipboard.writeText('!['+alt+'](/api/images/'+i.id+')');message('Enlace Markdown privado copiado.')}catch{message('No se pudo copiar el enlace.')}};const del=document.createElement('button');del.textContent='Borrar imagen';del.onclick=async()=>{try{await request('/images/'+i.id,{method:'DELETE'});await refresh();message('Imagen borrada.')}catch(e){message(e.message)}};row.append(label,copy,del);return row}))}
async function compressImage(file){if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<1||file.size>8_000_000)throw new Error('Elige un JPG, PNG o WebP de hasta 8 MB.');const bitmap=await createImageBitmap(file);try{if(bitmap.width<1||bitmap.height<1||bitmap.width>12000||bitmap.height>12000)throw new Error('Las dimensiones de la imagen no son válidas.');const scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const context=canvas.getContext('2d');if(!context)throw new Error('Este navegador no puede comprimir la imagen.');context.drawImage(bitmap,0,0,canvas.width,canvas.height);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.82));if(!blob||blob.size>4_000_000)throw new Error('La imagen comprimida supera 4 MB.');return new File([blob],'image.webp',{type:'image/webp'})}finally{bitmap.close()}}
document.querySelectorAll('.navbtn').forEach(b=>b.onclick=()=>{document.querySelectorAll('.navbtn').forEach(x=>x.setAttribute('aria-current',String(x===b)));document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id==='page-'+b.dataset.page))});
document.querySelector('#new-post').onclick=blankPost;document.querySelector('#refresh-posts').onclick=()=>void refresh();document.querySelector('#post-form').addEventListener('input',scheduleSave);document.querySelector('#save-draft').onclick=()=>void savePost('draft');document.querySelector('#publish-post').onclick=()=>void savePost('published');document.querySelector('#delete-post').onclick=async()=>{const id=document.querySelector('#post-form').elements.id.value;if(id&&confirm('¿Borrar esta hoja y sus comentarios?'))try{await request('/posts/'+id,{method:'DELETE'});blankPost();await refresh();message('Hoja borrada.')}catch(e){message(e.message)} };document.querySelector('#delete-key').disabled=true;document.querySelector('#delete-key').onclick=async()=>{const id=document.querySelector('#key-form').elements.id.value;if(id&&confirm('¿Borrar esta llave y sus asignaciones?'))try{await request('/keys/'+id,{method:'DELETE'});document.querySelector('#key-form').reset();await refresh()}catch(e){message(e.message)}};
document.querySelector('#key-form').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,d=formData(f);try{if(d.id)await request('/keys/'+d.id,{method:'PUT',body:JSON.stringify({question:d.question,answer:d.answer,internalNote:d.internalNote})});else await request('/keys',{method:'POST',body:JSON.stringify(d)});f.reset();f.elements.id.value='';document.querySelector('#delete-key').disabled=true;await refresh();message('Llave guardada.')}catch(err){message(err.message)}};
document.querySelector('#tag-form').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget;const name=new FormData(form).get('name');try{await request('/tags',{method:'POST',body:JSON.stringify({name})});form.reset();await refresh()}catch(err){message(err.message)}};
document.querySelector('#image-form').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('button[type=submit]');button.disabled=true;try{const file=form.elements.file.files?.[0];if(!file)throw new Error('Elige una imagen.');const compressed=await compressImage(file);const data=new FormData();data.set('postId',form.elements.postId.value);data.set('altText',form.elements.altText.value);data.set('file',compressed,'image.webp');await request('/images/upload',{method:'POST',body:data});form.reset();await refresh();message('Imagen comprimida y guardada en R2. Copia su Markdown para insertarla en la hoja.')}catch(err){message(err.message)}finally{button.disabled=false}};
blankPost();void refresh().catch(e=>message(e.message));
</script></body></html>`;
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

  return admin;
}
