#!/usr/bin/env node
/**
 * publicar-redes.mjs — publica en Facebook e Instagram lo que se preparó en el
 * Centro de Control (1-dic-2026).
 *
 *   node scripts/publicar-redes.mjs <archivo.json> [--aplicar] [--red=facebook,instagram]
 *
 * POR QUÉ ESTE CAMINO. El Centro es un artifact: corre en un iframe de caja de
 * arena, con una CSP que no deja llamar a `graph.facebook.com`, y sobre todo no
 * puede guardar un token de página sin exponérselo a cualquiera que abra la
 * página. Así que el Centro ARMA la publicación (texto, imagen, enlace con UTM,
 * fecha) y la deja en su propia base; el botón «Copiar para publicar» da este
 * JSON, que se pega en el workflow `publicar-redes.yml`, y la llamada a Meta la
 * hace este script con los secrets del repo. Es el mismo reparto que ya usa el
 * alta de productos (`aplicar-nuevos.mjs`): el panel decide, el workflow ejecuta.
 *
 * SECRETS (en el repo, nunca en el Centro):
 *   META_ACCESS_TOKEN  — token de la PÁGINA de Facebook, de larga duración, con
 *                        pages_manage_posts, pages_read_engagement,
 *                        instagram_basic e instagram_content_publish.
 *   META_PAGE_ID       — id numérico de la página de Facebook.
 *   META_IG_USER_ID    — id de la cuenta de Instagram (profesional, ligada a esa
 *                        página). Sin él, solo se publica en Facebook.
 *
 * REGLAS DE CADA RED, que no son las mismas:
 *  · Facebook acepta texto + enlace, o foto + texto. Un post con foto NO lleva
 *    el enlace como tal, así que el enlace va dentro del texto.
 *  · Instagram EXIGE imagen (o video) y la pide por URL pública, en JPEG: la
 *    descarga Meta desde sus servidores, así que la imagen de Mercado Libre
 *    (`http2.mlstatic.com/...-F.jpg`) sirve tal cual. Un `.webp` lo rechaza.
 *  · El pie de Instagram NO hace clic en los enlaces: el texto de IG va aparte
 *    (`textoIg`) y termina en «link en la bio», no en una URL que nadie puede
 *    tocar. El límite es 2,200 caracteres y 30 hashtags.
 *  · Publicar es irreversible: sin `--aplicar` esto solo valida y enseña lo que
 *    saldría, que es el modo por defecto a propósito.
 *
 * Escribe `scripts/redes-report.json` con lo que salió, lo que falló y por qué.
 * `generar-centro.js` lo lleva al Centro, que marca como publicadas las fichas
 * que este script sacó (el workflow no puede escribir en la base del artifact).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const API = 'https://graph.facebook.com/v21.0';

const args = process.argv.slice(2);
const APLICAR = args.includes('--aplicar');
const DIAGNOSTICO = args.includes('--diagnostico');
const archivo = args.find((a) => !a.startsWith('--'));
const soloRed = (args.find((a) => a.startsWith('--red=')) || '').slice(6).split(',').filter(Boolean);

if (!archivo && !DIAGNOSTICO) {
  console.error('Uso: node scripts/publicar-redes.mjs <archivo.json> [--aplicar] [--red=facebook,instagram]');
  console.error('     node scripts/publicar-redes.mjs --diagnostico   (comprueba los secrets, no publica nada)');
  process.exit(2);
}

const TOKEN = process.env.META_ACCESS_TOKEN || '';
const PAGE_ID = process.env.META_PAGE_ID || '';
const IG_ID = process.env.META_IG_USER_ID || '';

const LIM_IG = 2200;
const LIM_FB = 5000; // Facebook admite mucho más; de ahí para arriba ya nadie lo lee

/* ───────── entrada ───────── */
function leerEntrada() {
  const txt = fs.readFileSync(archivo, 'utf8');
  let j;
  try { j = JSON.parse(txt); } catch (e) { console.error('El JSON no se pudo leer: ' + e.message); process.exit(2); }
  const lista = Array.isArray(j) ? j : (j.publicaciones || []);
  if (!Array.isArray(lista) || !lista.length) { console.error('El JSON no trae publicaciones.'); process.exit(2); }
  return lista;
}

/* ───────── validación: lo que no pasa de aquí no se manda ───────── */
const esHttps = (u) => typeof u === 'string' && /^https:\/\//i.test(u);
const esJpeg = (u) => /\.(jpe?g)(\?|$)/i.test(String(u || ''));

function validar(p) {
  const malos = [];
  const redes = (p.redes || []).filter((r) => !soloRed.length || soloRed.includes(r));
  if (!redes.length) malos.push('sin red (o fuera de --red)');
  redes.forEach((r) => { if (r !== 'facebook' && r !== 'instagram') malos.push('red desconocida: ' + r); });

  if (redes.includes('facebook')) {
    const t = String(p.texto || '').trim();
    if (!t) malos.push('Facebook sin texto');
    if (t.length > LIM_FB) malos.push('el texto de Facebook pasa de ' + LIM_FB + ' caracteres');
    if (!PAGE_ID) malos.push('falta META_PAGE_ID');
  }
  if (redes.includes('instagram')) {
    const t = String(p.textoIg || p.texto || '').trim();
    if (!t) malos.push('Instagram sin texto');
    if (t.length > LIM_IG) malos.push('el pie de Instagram pasa de ' + LIM_IG + ' caracteres');
    if ((t.match(/#/g) || []).length > 30) malos.push('más de 30 hashtags en Instagram');
    if (!p.imagen) malos.push('Instagram exige imagen');
    else if (!esHttps(p.imagen)) malos.push('la imagen de Instagram tiene que ser una URL https pública');
    else if (!esJpeg(p.imagen)) malos.push('Instagram solo acepta JPEG y esta imagen no lo es: ' + p.imagen);
    if (!IG_ID) malos.push('falta META_IG_USER_ID');
  }
  if (p.imagen && !esHttps(p.imagen)) malos.push('la imagen no es https');
  if (p.link && !esHttps(p.link)) malos.push('el enlace no es https');
  /* un enlace de afiliado no se pone en redes: la UTM lo rompería y el clic se
     pierde. Las publicaciones llevan la PÁGINA del sitio, que ya lleva el enlace */
  if (p.link && /meli\.la|mercadolibre\.com|amzn\.to|amazon\./i.test(p.link)) {
    malos.push('el enlace apunta a la tienda; en redes va la página de comparalo.mx (el enlace de afiliado vive ahí)');
  }
  return { redes, malos };
}

/* ───────── Meta ───────── */
async function meta(ruta, campos) {
  const body = new URLSearchParams();
  Object.entries(campos).forEach(([k, v]) => { if (v != null && v !== '') body.set(k, String(v)); });
  body.set('access_token', TOKEN);
  const r = await fetch(API + ruta, { method: 'POST', body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const e = j.error || {};
    throw new Error('HTTP ' + r.status + (e.message ? ' · ' + e.message : '') + (e.code ? ' (code ' + e.code + ')' : ''));
  }
  return j;
}
async function metaGet(ruta, params) {
  const q = new URLSearchParams(Object.assign({}, params, { access_token: TOKEN }));
  const r = await fetch(API + ruta + '?' + q);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error('HTTP ' + r.status + ((j.error && j.error.message) ? ' · ' + j.error.message : ''));
  return j;
}
const espera = (ms) => new Promise((res) => setTimeout(res, ms));

async function aFacebook(p) {
  const texto = String(p.texto || '').trim();
  if (p.imagen && esHttps(p.imagen)) {
    /* con foto el post va a /photos; el enlace tiene que ir dentro del texto,
       porque un post de foto no tiene campo `link` */
    const cap = p.link && !texto.includes(p.link) ? texto + '\n\n' + p.link : texto;
    const r = await meta('/' + PAGE_ID + '/photos', { url: p.imagen, caption: cap, published: 'true' });
    return { id: r.post_id || r.id, url: r.post_id ? 'https://facebook.com/' + r.post_id : null };
  }
  const r = await meta('/' + PAGE_ID + '/feed', { message: texto, link: p.link || '' });
  return { id: r.id, url: r.id ? 'https://facebook.com/' + r.id : null };
}

async function aInstagram(p) {
  const cap = String(p.textoIg || p.texto || '').trim();
  const cont = await meta('/' + IG_ID + '/media', { image_url: p.imagen, caption: cap });
  /* el contenedor tarda en quedar listo; Meta devuelve el id al momento y
     publicar antes de FINISHED falla con un error que no dice gran cosa */
  let estado = '';
  for (let i = 0; i < 12; i++) {
    const s = await metaGet('/' + cont.id, { fields: 'status_code,status' });
    estado = s.status_code || '';
    if (estado === 'FINISHED') break;
    if (estado === 'ERROR') throw new Error('Instagram rechazó la imagen: ' + (s.status || 'sin detalle'));
    await espera(2500);
  }
  if (estado !== 'FINISHED') throw new Error('el contenedor de Instagram no quedó listo (status ' + (estado || 'desconocido') + ')');
  const r = await meta('/' + IG_ID + '/media_publish', { creation_id: cont.id });
  return { id: r.id, url: r.id ? 'https://www.instagram.com/p/' + r.id : null };
}

/* --------- diagnostico: comprueba los secrets sin publicar nada ---------
   La revision en seco solo mira que los secrets no esten VACIOS, asi que un
   token mal pegado, caducado o sin permisos no se descubriria hasta la
   publicacion de verdad, que es irreversible. Esto pregunta a Meta quien es el
   token, a que pagina llega y si ve la cuenta de Instagram. Nunca imprime el
   token, solo lo que Meta contesta sobre el. */
if (DIAGNOSTICO) {
  const linea = (ok, txt) => console.log('  ' + (ok ? 'OK ' : '-- ') + txt);
  let fallo = false;
  const falla = (txt) => { fallo = true; linea(false, txt); };

  console.log('\nSecrets presentes');
  linea(!!TOKEN, 'META_ACCESS_TOKEN' + (TOKEN ? ' (' + TOKEN.length + ' caracteres)' : ': FALTA'));
  linea(!!PAGE_ID, 'META_PAGE_ID' + (PAGE_ID ? ': ' + PAGE_ID : ': FALTA'));
  linea(!!IG_ID, 'META_IG_USER_ID' + (IG_ID ? ': ' + IG_ID : ': FALTA (sin el solo se publica en Facebook)'));
  if (!TOKEN) { console.error('\nSin token no hay nada que comprobar.'); process.exit(2); }

  console.log('\nEl token');
  try {
    const d = await metaGet('/debug_token', { input_token: TOKEN });
    const t = d.data || {};
    if (!t.is_valid) falla('Meta dice que el token NO es valido' + (t.error && t.error.message ? ': ' + t.error.message : ''));
    else linea(true, 'valido, tipo ' + (t.type || '?') + (t.app_id ? ', app ' + t.app_id : ''));
    if (t.expires_at === 0 || t.expires_at == null) linea(true, 'no caduca');
    else {
      const cuando = new Date(t.expires_at * 1000);
      const dias = Math.round((cuando - Date.now()) / 86400000);
      linea(dias > 7, 'caduca el ' + cuando.toISOString().slice(0, 10) + ' (en ' + dias + ' dias)');
      if (dias <= 7) fallo = true;
    }
    const sc = t.scopes || [];
    ['pages_manage_posts', 'pages_read_engagement', 'instagram_basic', 'instagram_content_publish'].forEach((s) => {
      if (sc.includes(s)) linea(true, 'permiso ' + s);
      else falla('falta el permiso ' + s);
    });
  } catch (e) { falla('no se pudo revisar el token: ' + e.message); }

  if (PAGE_ID) {
    console.log('\nLa pagina de Facebook');
    try {
      const p = await metaGet('/' + PAGE_ID, { fields: 'id,name,instagram_business_account' });
      linea(true, 'llega a: ' + (p.name || p.id));
      const ig = p.instagram_business_account && p.instagram_business_account.id;
      if (!ig) linea(false, 'esta pagina no tiene cuenta de Instagram ligada');
      else if (IG_ID && ig !== IG_ID) falla('la pagina apunta a la cuenta de Instagram ' + ig + ', y META_IG_USER_ID dice ' + IG_ID);
      else linea(true, 'cuenta de Instagram ligada: ' + ig);
    } catch (e) { falla('no se pudo leer la pagina: ' + e.message); }
  }

  if (IG_ID) {
    console.log('\nLa cuenta de Instagram');
    try {
      const u = await metaGet('/' + IG_ID, { fields: 'id,username' });
      linea(true, 'llega a: @' + (u.username || u.id));
    } catch (e) { falla('no se pudo leer la cuenta: ' + e.message); }
    try {
      const l = await metaGet('/' + IG_ID + '/content_publishing_limit', { fields: 'quota_usage,config' });
      const q = (l.data && l.data[0]) || {};
      const tope = (q.config && q.config.quota_total) || 100;
      linea(true, 'publicaciones usadas en 24 h: ' + (q.quota_usage != null ? q.quota_usage : '?') + ' de ' + tope);
    } catch (e) { linea(false, 'no se pudo leer el tope de publicaciones: ' + e.message); }
  }

  console.log('\n' + (fallo
    ? 'Hay algo que arreglar antes de publicar (las lineas con --).'
    : 'Los tres secrets funcionan. Nada se publico: esto fue solo una comprobacion.'));
  process.exit(fallo ? 1 : 0);
}

/* ───────── corrida ───────── */
const lista = leerEntrada();
const rep = {
  generado: new Date().toISOString(),
  aplicado: APLICAR,
  total: lista.length,
  publicadas: [],   // {id, red, postId, url, cuando}
  fallidas: [],     // {id, red, motivo}
  rechazadas: [],   // {id, motivos}
  ids: []           // ids de las fichas del Centro que salieron completas
};

if (!TOKEN && APLICAR) {
  console.error('Falta META_ACCESS_TOKEN: sin él no se puede publicar. Corre sin --aplicar para validar.');
  process.exit(2);
}

for (const p of lista) {
  const { redes, malos } = validar(p);
  const etq = p.id || p.producto || '(sin id)';
  if (malos.length) {
    rep.rechazadas.push({ id: p.id || null, motivos: malos });
    console.log('  ✗ ' + etq + ': ' + malos.join(' · '));
    continue;
  }
  let todas = true;
  for (const red of redes) {
    if (!APLICAR) {
      const t = red === 'instagram' ? String(p.textoIg || p.texto) : String(p.texto);
      console.log('  · ' + etq + ' → ' + red + ' (' + t.length + ' caracteres' + (p.imagen ? ', con imagen' : '') + ')');
      continue;
    }
    try {
      const r = red === 'facebook' ? await aFacebook(p) : await aInstagram(p);
      rep.publicadas.push({ id: p.id || null, red, postId: r.id || null, url: r.url, cuando: new Date().toISOString() });
      console.log('  ✓ ' + etq + ' → ' + red + ' · ' + (r.url || r.id || 'ok'));
    } catch (e) {
      todas = false;
      rep.fallidas.push({ id: p.id || null, red, motivo: e.message });
      console.error('  ! ' + etq + ' → ' + red + ': ' + e.message);
    }
  }
  if (APLICAR && todas && p.id) rep.ids.push(p.id);
}

const destino = path.join(DIR, 'redes-report.json');
if (APLICAR || process.env.GUARDAR_REPORTE === '1') {
  fs.writeFileSync(destino, JSON.stringify(rep, null, 2) + '\n');
  console.log('\nEscrito ' + path.relative(RAIZ, destino));
}

console.log('\n' + (APLICAR ? 'Publicadas ' + rep.publicadas.length : 'Validadas ' + (lista.length - rep.rechazadas.length)) +
  ' de ' + lista.length + ' · ' + rep.rechazadas.length + ' rechazadas · ' + rep.fallidas.length + ' con error');
if (!APLICAR) console.log('Nada se publicó: esto fue una revisión. Agrega --aplicar para que salga de verdad.');

/* una falla de Meta no debe dejar el workflow en verde */
process.exit(rep.fallidas.length ? 1 : 0);
