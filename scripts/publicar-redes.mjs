#!/usr/bin/env node
/**
 * publicar-redes.mjs — publica en Facebook e Instagram lo que se preparó en el
 * Centro de Control (1-dic-2026; cola, reels y UTM por red, 23-dic-2026).
 *
 *   node scripts/publicar-redes.mjs <archivo.json> [--aplicar] [--red=facebook,instagram]
 *   node scripts/publicar-redes.mjs --diagnostico
 *   node scripts/publicar-redes.mjs scripts/redes-cola.json --cola --aplicar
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
 * LA VERSIÓN DE LA API ES v27.0 (23-dic-2026). Estaba en v21.0, que Meta apaga
 * el 21-ene-2027. Se eligió v27.0 y no v25.0 —que también sigue viva— porque
 * Meta retira una versión cada ~2 años desde que sale: v25 daría menos margen
 * antes de volver a tocar esto, y nada de lo que usa el script cambia entre las
 * dos. Al subirla hay que cambiar también `rupload.facebook.com` más abajo, que
 * lleva la versión en la ruta.
 *
 * LA UTM NO ES LA MISMA EN LAS DOS REDES (23-dic-2026). El Centro arma UN enlace
 * y le escribe `utm_source=facebook`, así que una publicación que salía en las
 * dos contaba el tráfico de Instagram como si fuera de Facebook. Aquí se
 * reescribe al vuelo, por red, justo antes de mandar: `conRed()`. Se hace en el
 * script y no en el Centro a propósito —el enlace viaja DENTRO del texto, no
 * solo en el campo `link`, así que hay que tocar los dos— y así queda bien
 * aunque el JSON venga de una versión vieja del Centro.
 *
 * LA COLA (`--cola`, 23-dic-2026). `scripts/redes-cola.json` guarda las
 * publicaciones «listas» con su fecha. Con `--cola` solo salen las que ya
 * tocan (`programada` <= hoy en Ciudad de México) y que no estén publicadas;
 * cada una se marca en el archivo EN CUANTO sale, antes de seguir con la
 * siguiente, para que una caída a la mitad no republique lo ya publicado.
 * Topes: `--tope` por corrida y el de Meta (100 publicaciones de Instagram por
 * 24 h), que se consulta de verdad y no se supone. Entre post y post hay pausa
 * (`--pausa`, 45 s): publicar en ráfaga es la forma más rápida de que Meta
 * empiece a responder con límites de frecuencia.
 *
 * REELS (23-dic-2026). Un video se publica con `video` (URL pública del propio
 * sitio, .mp4). Instagram y Facebook NO lo hacen igual: Instagram es el mismo
 * camino de siempre con `media_type=REELS`, y Facebook pide tres pasos contra
 * otro host (`rupload.facebook.com`). El video tarda en procesarse, así que la
 * espera es mucho más larga que la de una foto.
 *
 * Escribe `scripts/redes-report.json` con lo que salió, lo que falló y por qué.
 * `generar-centro.js` lo lleva al Centro, que marca como publicadas las fichas
 * que este script sacó (el workflow no puede escribir en la base del artifact).
 */
import fs from 'node:fs';
import path from 'node:path';
import { preciosViejos } from './_redes-precio.js';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const VERSION = 'v27.0';
const API = 'https://graph.facebook.com/' + VERSION;
const RUPLOAD = 'https://rupload.facebook.com/video-upload/' + VERSION;

const args = process.argv.slice(2);
const APLICAR = args.includes('--aplicar');
const DIAGNOSTICO = args.includes('--diagnostico');
const COLA = args.includes('--cola');
const archivo = args.find((a) => !a.startsWith('--'));
const soloRed = (args.find((a) => a.startsWith('--red=')) || '').slice(6).split(',').filter(Boolean);
const opcion = (nombre, porDefecto) => {
  const a = args.find((x) => x.startsWith('--' + nombre + '='));
  if (!a) return porDefecto;
  const n = Number(a.slice(nombre.length + 3));
  return Number.isFinite(n) ? n : porDefecto;
};
/* en una corrida de cola conviene un tope bajo: 8 publicaciones al día ya es
   mucho para una cuenta de este tamaño, y deja margen si algo sale mal */
const TOPE = opcion('tope', COLA ? 8 : Infinity);
const PAUSA = opcion('pausa', 45) * 1000;
const REINTENTOS = opcion('reintentos', 3);

if (!archivo && !DIAGNOSTICO) {
  console.error('Uso: node scripts/publicar-redes.mjs <archivo.json> [--aplicar] [--red=facebook,instagram]');
  console.error('     node scripts/publicar-redes.mjs scripts/redes-cola.json --cola --aplicar [--tope=8] [--pausa=45]');
  console.error('     node scripts/publicar-redes.mjs --diagnostico   (comprueba los secrets, no publica nada)');
  process.exit(2);
}

const TOKEN = process.env.META_ACCESS_TOKEN || '';
const PAGE_ID = process.env.META_PAGE_ID || '';
const IG_ID = process.env.META_IG_USER_ID || '';

const LIM_IG = 2200;
const LIM_FB = 5000; // Facebook admite mucho más; de ahí para arriba ya nadie lo lee
const SITIO = 'comparalo.mx';

/* ───────── fechas ─────────
   La cola se mide en días de Ciudad de México, no del runner: Actions corre en
   UTC, así que a las 18:00 de México ya es «mañana» allá y una publicación
   programada para mañana saldría hoy. */
const hoyMx = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date());

/* ───────── entrada ───────── */
function leerEntrada() {
  if (COLA && !fs.existsSync(archivo)) {
    console.log('La cola ' + path.relative(RAIZ, archivo) + ' no existe todavía: no hay nada que publicar.');
    process.exit(0);
  }
  const txt = fs.readFileSync(archivo, 'utf8');
  let j;
  try { j = JSON.parse(txt); } catch (e) { console.error('El JSON no se pudo leer: ' + e.message); process.exit(2); }
  const lista = Array.isArray(j) ? j : (j.publicaciones || []);
  if (!Array.isArray(lista)) { console.error('El JSON no trae publicaciones.'); process.exit(2); }
  if (!lista.length) {
    if (COLA) { console.log('La cola está vacía.'); process.exit(0); }
    console.error('El JSON no trae publicaciones.'); process.exit(2);
  }
  return { lista, envoltorio: Array.isArray(j) ? null : j };
}

/* Guarda la cola con el estado al día. Se llama después de CADA publicación, no
   al final: si la corrida se cae a la mitad, lo ya publicado queda marcado y la
   siguiente no lo repite. Publicar dos veces no se puede deshacer. */
function guardarCola(envoltorio, lista) {
  if (!COLA || !APLICAR) return;
  const salida = envoltorio && !Array.isArray(envoltorio)
    ? Object.assign({}, envoltorio, { actualizado: new Date().toISOString(), publicaciones: lista })
    : lista;
  fs.writeFileSync(archivo, JSON.stringify(salida, null, 2) + '\n');
}

/* ───────── la UTM, por red ─────────
   El Centro escribe siempre `utm_source=facebook`. Aquí se corrige para la red
   que toca, tanto en el campo `link` como dentro del texto (que es donde acaba
   el enlace en un post con foto). Solo se tocan las URL de comparalo.mx: un
   enlace a otra parte no es nuestro y no se le reescriben parámetros. */
function conRed(s, red) {
  if (!s) return s;
  return String(s).replace(
    new RegExp('(https?:\\/\\/[^\\s)]*' + SITIO.replace('.', '\\.') + '[^\\s)]*)', 'gi'),
    (url) => url.replace(/utm_source=[^&\s]*/i, 'utm_source=' + red)
  );
}

/* ───────── validación: lo que no pasa de aquí no se manda ───────── */
const esHttps = (u) => typeof u === 'string' && /^https:\/\//i.test(u);
const esJpeg = (u) => /\.(jpe?g)(\?|$)/i.test(String(u || ''));
const esMp4 = (u) => /\.mp4(\?|$)/i.test(String(u || ''));
const esDelSitio = (u) => { try { return new URL(u).hostname.replace(/^www\./, '') === SITIO; } catch { return false; } };
const esDeAmazon = (u) => /(^|\.)(media-amazon|ssl-images-amazon|amazon)\.com/i.test((() => {
  try { return new URL(u).hostname; } catch { return ''; }
})());

/* ¿Está esa URL en el sitio? Devuelve 'ok', un motivo si el servidor dice que no, o
   'nose' si no se pudo preguntar. La diferencia importa: un 404 es una imagen que
   falta y hay que frenar, pero un fallo de red es no saber, y frenar por no saber
   dejaría la cola entera sin salir el día que el runner tenga la red torcida. */
async function estaEnElSitio(url) {
  try {
    const r = await fetch(url, { method: 'HEAD' });
    return r.ok ? { ok: true } : { ok: false, motivo: 'responde ' + r.status };
  } catch (e) { return { nose: true, motivo: e.message }; }
}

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
    if (!p.imagen && !p.video) malos.push('Instagram exige imagen o video');
    if (!IG_ID) malos.push('falta META_IG_USER_ID');
  }

  /* la imagen */
  if (p.imagen) {
    if (!esHttps(p.imagen)) malos.push('la imagen tiene que ser una URL https pública');
    else if (!esJpeg(p.imagen)) malos.push('Instagram solo acepta JPEG y esta imagen no lo es: ' + p.imagen);
    /* Amazon Associates no permite usar sus imágenes fuera del sitio con sus
       enlaces; una foto suya en un post de Facebook es justo lo que prohíbe */
    if (esDeAmazon(p.imagen)) malos.push('la imagen es de Amazon y no puede ir en redes');
  }

  /* el video de un reel: del propio sitio, porque es lo único que controlamos y
     lo único que podemos quitar si hay que quitarlo */
  if (p.video) {
    if (!esHttps(p.video)) malos.push('el video tiene que ser una URL https pública');
    else if (!esMp4(p.video)) malos.push('el video tiene que ser .mp4: ' + p.video);
    else if (!esDelSitio(p.video)) malos.push('el video tiene que estar alojado en ' + SITIO + ', no en ' + p.video);
  }

  if (p.link && !esHttps(p.link)) malos.push('el enlace no es https');
  /* un enlace de afiliado no se pone en redes: la UTM lo rompería y el clic se
     pierde. Las publicaciones llevan la PÁGINA del sitio, que ya lleva el enlace */
  const TIENDA = /meli\.la|mercadolibre\.com|amzn\.to|amazon\./i;
  if (p.link && TIENDA.test(p.link)) {
    malos.push('el enlace apunta a la tienda; en redes va la página de comparalo.mx (el enlace de afiliado vive ahí)');
  }
  /* y también DENTRO del texto: en un post con foto el enlace vive ahí, así que
     revisar solo el campo `link` dejaba pasar justo el caso que importa */
  [['texto', p.texto], ['textoIg', p.textoIg]].forEach(([donde, t]) => {
    (String(t || '').match(/https?:\/\/[^\s)]+/gi) || []).forEach((u) => {
      if (TIENDA.test(u)) malos.push('el ' + donde + ' lleva un enlace a la tienda (' + u + '); en redes va la página de comparalo.mx');
    });
  });

  /* Divulgación. Es publicidad de afiliado y se tiene que decir en el propio
     post: lo exige Amazon Associates, lo pide la ley de consumo y es la regla
     fija del proyecto. Se revisa el texto de CADA red, porque son dos textos
     distintos y es fácil ponerlo en uno y olvidarlo en el otro. */
  redes.forEach((r) => {
    const t = String((r === 'instagram' ? (p.textoIg || p.texto) : p.texto) || '');
    if (!/#publicidad/i.test(t)) malos.push('al texto de ' + r + ' le falta #Publicidad');
  });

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

/* cuántas publicaciones de Instagram quedan en las 24 h. Meta lo contesta de
   verdad, así que no hay que llevar la cuenta a mano ni suponer el tope. */
async function cupoInstagram() {
  if (!IG_ID) return 0;
  try {
    const l = await metaGet('/' + IG_ID + '/content_publishing_limit', { fields: 'quota_usage,config' });
    const q = (l.data && l.data[0]) || {};
    const tope = (q.config && q.config.quota_total) || 100;
    return Math.max(0, tope - (q.quota_usage || 0));
  } catch { return 100; } // si no se puede leer, no es motivo para no publicar nada
}

async function aFacebook(p) {
  const texto = conRed(String(p.texto || '').trim(), 'facebook');
  const link = conRed(p.link || '', 'facebook');
  if (p.video) return aFacebookReel(p, texto);
  if (p.imagen && esHttps(p.imagen)) {
    /* con foto el post va a /photos; el enlace tiene que ir dentro del texto,
       porque un post de foto no tiene campo `link` */
    const cap = link && !texto.includes(link) ? texto + '\n\n' + link : texto;
    const r = await meta('/' + PAGE_ID + '/photos', { url: p.imagen, caption: cap, published: 'true' });
    return { id: r.post_id || r.id, url: r.post_id ? 'https://facebook.com/' + r.post_id : null };
  }
  const r = await meta('/' + PAGE_ID + '/feed', { message: texto, link });
  return { id: r.id, url: r.id ? 'https://facebook.com/' + r.id : null };
}

/* Un reel de Facebook son TRES pasos y uno de ellos no va a graph.facebook.com
   sino a rupload.facebook.com, que es donde Meta recibe el archivo. Como el
   video ya está publicado en el sitio, no se sube byte a byte: se le pasa la
   URL en la cabecera `file_url` y Meta lo descarga. */
async function aFacebookReel(p, texto) {
  const inicio = await meta('/' + PAGE_ID + '/video_reels', { upload_phase: 'start' });
  const videoId = inicio.video_id;
  if (!videoId) throw new Error('Facebook no devolvió el id del reel');

  const sub = await fetch(RUPLOAD + '/' + videoId, {
    method: 'POST',
    headers: { Authorization: 'OAuth ' + TOKEN, file_url: p.video }
  });
  const js = await sub.json().catch(() => ({}));
  if (!sub.ok || js.error || js.success === false) {
    throw new Error('Facebook no pudo tomar el video: ' + (js.error ? js.error.message : 'HTTP ' + sub.status));
  }

  await meta('/' + PAGE_ID + '/video_reels', {
    video_id: videoId, upload_phase: 'finish', video_state: 'PUBLISHED', description: texto
  });
  return { id: videoId, url: 'https://www.facebook.com/reel/' + videoId };
}

async function aInstagram(p) {
  const cap = conRed(String(p.textoIg || p.texto || '').trim(), 'instagram');
  const campos = p.video
    ? { media_type: 'REELS', video_url: p.video, caption: cap, share_to_feed: 'true' }
    : { image_url: p.imagen, caption: cap };
  const cont = await meta('/' + IG_ID + '/media', campos);

  /* el contenedor tarda en quedar listo; Meta devuelve el id al momento y
     publicar antes de FINISHED falla con un error que no dice gran cosa. Un
     video tarda MUCHO más que una foto: Meta lo descarga, lo transcodifica y lo
     revisa, así que aquí se espera hasta 5 minutos en vez de 30 segundos. */
  const vueltas = p.video ? 100 : 12;
  let estado = '';
  for (let i = 0; i < vueltas; i++) {
    const s = await metaGet('/' + cont.id, { fields: 'status_code,status' });
    estado = s.status_code || '';
    if (estado === 'FINISHED') break;
    if (estado === 'ERROR') throw new Error('Instagram rechazó el contenido: ' + (s.status || 'sin detalle'));
    await espera(3000);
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

  console.log('\nEl token (API ' + VERSION + ')');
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
const { lista, envoltorio } = leerEntrada();
const HOY = hoyMx();
/* la hora en México (HH:MM), por lo mismo que el día: Actions corre en UTC */
const horaMx = () => new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());

/* Con --cola solo salen las que ya tocan. Sin fecha = sale ya (el Centro
   siempre pone una, pero una ficha escrita a mano puede no traerla). */
const atrasada = (p) => !!p.programada && String(p.programada).slice(0, 10) < HOY;
function toca(p) {
  if (!COLA) return true;
  if (p.estado === 'publicada' || p.estado === 'error' || p.estado === 'cancelada') return false;
  /* Lo que está esperando algo NO sale. `espera_imagen` es una oferta del día a la que
     todavía no le subieron su imagen, y subirla es justo el visto bueno de Alan: sin este
     candado saldría sola con la foto de Mercado Libre, que es lo contrario de lo que pidió. */
  if (p.estado === 'espera_imagen' || p.estado === 'borrador') return false;
  if ((p.intentos || 0) >= REINTENTOS) return false;
  if (p.programada && String(p.programada).slice(0, 10) > HOY) return false;
  /* La hora a la que sale: la pone el Centro (la que eligió Alan) o la corrida de
     ofertas (por tandas: 5 sueltas cada media hora + su resumen). Una pasada corre
     cada media hora y solo saca lo que ya le toca; sin `hora`, la primera de su
     día. Se mide en hora de México, como el día, porque el runner va en UTC.
     La hora es la de SU día: lo que se quedó atrasado ya no la espera otra vez
     (26-dic-2026: cuatro ofertas de las 21:00 de ayer iban a esperar a las 21:00 de hoy). */
  if (p.hora && !atrasada(p) && horaMx() < String(p.hora)) return false;
  return true;
}

/* Lo de hoy va primero y lo atrasado llena el hueco que quede del tope: así un atraso
   se pone al día sin quitarle su hora a lo de hoy. (`sort` es estable.) */
const pendientes = lista.filter(toca);
if (COLA) pendientes.sort((a, b) => atrasada(a) - atrasada(b));
const BASE = COLA ? JSON.parse(fs.readFileSync(path.join(DIR, 'merged-admin.json'), 'utf8')) : {};
const rep = {
  generado: new Date().toISOString(),
  aplicado: APLICAR,
  cola: COLA,
  version: VERSION,
  dia: HOY,
  total: pendientes.length,
  enCola: COLA ? lista.length : null,
  publicadas: [],   // {id, red, postId, url, cuando}
  fallidas: [],     // {id, red, motivo}
  rechazadas: [],   // {id, motivos}
  omitidas: [],     // {id, motivo}  — por tope propio o de Meta
  ids: []           // ids de las fichas del Centro que salieron completas
};

if (!TOKEN && APLICAR) {
  console.error('Falta META_ACCESS_TOKEN: sin él no se puede publicar. Corre sin --aplicar para validar.');
  process.exit(2);
}

if (COLA) {
  console.log('Cola: ' + lista.length + ' en total · ' + pendientes.length + ' tocan hoy (' + HOY + ', hora de México)');
  if (!pendientes.length) {
    console.log('Nada que publicar hoy.');
    process.exit(0);
  }
}

let cupoIg = APLICAR && IG_ID ? await cupoInstagram() : Infinity;
if (COLA && APLICAR && Number.isFinite(cupoIg)) console.log('Instagram admite ' + cupoIg + ' publicaciones más en las próximas 24 h');

let salieron = 0;
let completas = 0;   /* fichas que salieron en TODAS sus redes */
let primera = true;

for (const p of pendientes) {
  const etq = p.id || p.producto || '(sin id)';

  if (salieron >= TOPE) {
    rep.omitidas.push({ id: p.id || null, motivo: 'tope de la corrida (' + TOPE + ') alcanzado; sale en la siguiente' });
    console.log('  … ' + etq + ': queda para la próxima corrida (tope ' + TOPE + ')');
    continue;
  }

  const { redes: pedidas, malos } = validar(p);
  /* Si una red ya salió y la otra falló, se reintenta SOLO la que falta. El 25-dic-2026
     Instagram rechazó un reel y al reintentar salió otra vez también en Facebook. */
  const yaSalio = (r) => COLA && !!(p.resultado && p.resultado[r]);
  const redes = pedidas.filter((r) => !yaSalio(r));
  if (pedidas.length && !redes.length) {
    if ((p.redes || []).every(yaSalio)) {
      if (APLICAR) { p.estado = 'publicada'; p.publicadaEn = p.publicadaEn || new Date().toISOString(); guardarCola(envoltorio, lista); }
    }
    console.log('  · ' + etq + ': ya había salido en ' + pedidas.join(' y ') + ', no se repite');
    continue;
  }
  /* Último candado del precio: la oferta no sale con una cifra que ya no es la de hoy.
     Quien la rehace o la cancela es `generar-redes-ofertas.mjs --revisar`, un paso antes. */
  if (COLA) for (const v of preciosViejos(p, BASE)) {
    malos.push('dice $' + v.dice + ' y hoy ' + (v.hoy == null ? 'ya no está a la venta' : 'cuesta $' + v.hoy) + ' (' + v.cat + ' ' + v.id + ')');
  }
  /* Una imagen nuestra que todavía no se ha subido al sitio da 404 y la publicación
     se cae a mitad de camino, cuando Facebook quizá ya salió. Se comprueba antes, y
     solo la nuestra: las de Mercado Libre no son cosa nuestra y un fallo de red de
     su CDN no puede frenar la corrida. */
  if (p.imagen && esDelSitio(p.imagen)) {
    const r = await estaEnElSitio(p.imagen);
    if (r.ok === false) malos.push('la imagen no está en el sitio (' + r.motivo + '): súbela a assets/img/redes/ antes de publicar');
    else if (r.nose) console.log('  … ' + etq + ': no se pudo comprobar la imagen (' + r.motivo + '); se sigue');
  }
  if (malos.length) {
    rep.rechazadas.push({ id: p.id || null, motivos: malos });
    if (COLA && APLICAR) { p.ultimoError = malos.join(' · '); p.revisadaEn = new Date().toISOString(); }
    console.log('  ✗ ' + etq + ': ' + malos.join(' · '));
    continue;
  }

  /* el tope de Meta se respeta aunque el nuestro dé margen */
  if (redes.includes('instagram') && APLICAR && cupoIg <= 0) {
    rep.omitidas.push({ id: p.id || null, motivo: 'Instagram sin cupo en 24 h; sale en la siguiente corrida' });
    console.log('  … ' + etq + ': Instagram sin cupo por hoy');
    continue;
  }

  /* pausa entre publicaciones: en ráfaga Meta empieza a responder con límites */
  if (APLICAR && !primera && PAUSA > 0) await espera(PAUSA);
  primera = false;

  let todas = true;
  const hechas = {};
  for (const red of redes) {
    if (!APLICAR) {
      const t = conRed(String(red === 'instagram' ? (p.textoIg || p.texto) : p.texto), red);
      console.log('  · ' + etq + ' → ' + red + ' (' + t.length + ' caracteres' +
        (p.video ? ', reel' : p.imagen ? ', con imagen' : '') +
        (p.programada ? ', programada ' + String(p.programada).slice(0, 10) : '') + ')');
      continue;
    }
    try {
      const r = red === 'facebook' ? await aFacebook(p) : await aInstagram(p);
      if (red === 'instagram') cupoIg--;
      hechas[red] = r.url || r.id || 'ok';
      rep.publicadas.push({ id: p.id || null, red, postId: r.id || null, url: r.url, cuando: new Date().toISOString() });
      console.log('  ✓ ' + etq + ' → ' + red + ' · ' + (r.url || r.id || 'ok'));
    } catch (e) {
      todas = false;
      rep.fallidas.push({ id: p.id || null, red, motivo: e.message });
      console.error('  ! ' + etq + ' → ' + red + ': ' + e.message);
    }
  }

  if (APLICAR) {
    salieron++;
    if (todas) completas++;
    if (COLA) {
      p.resultado = Object.assign({}, p.resultado, hechas);
      /* con --red puede haber salido una sola: publicada es cuando están TODAS las suyas */
      if (todas && !(p.redes || []).every(yaSalio)) { delete p.ultimoError; }
      else if (todas) { p.estado = 'publicada'; p.publicadaEn = new Date().toISOString(); delete p.ultimoError; }
      else {
        p.intentos = (p.intentos || 0) + 1;
        p.ultimoError = (rep.fallidas.filter((f) => f.id === p.id).pop() || {}).motivo || 'error';
        if (p.intentos >= REINTENTOS) p.estado = 'error';
      }
      /* se guarda AQUÍ, no al final: una caída a la mitad no debe republicar */
      guardarCola(envoltorio, lista);
    }
    if (todas && p.id) rep.ids.push(p.id);
  }
}

const destino = path.join(DIR, 'redes-report.json');
if (APLICAR || process.env.GUARDAR_REPORTE === '1') {
  fs.writeFileSync(destino, JSON.stringify(rep, null, 2) + '\n');
  console.log('\nEscrito ' + path.relative(RAIZ, destino));
}

/* Fichas y publicaciones NO son lo mismo: una ficha que va a las dos redes son dos
   publicaciones, y decir "2 de 1" compara peras con manzanas. Se cuentan aparte. */
const fichas = (APLICAR ? completas : pendientes.length - rep.rechazadas.length) +
  ' de ' + pendientes.length + (pendientes.length === 1 ? ' ficha' : ' fichas');
console.log('\n' + (APLICAR
  ? 'Publicadas ' + fichas + ' · ' + rep.publicadas.length +
    (rep.publicadas.length === 1 ? ' publicación' : ' publicaciones')
  : 'Validadas ' + fichas) +
  ' · ' + rep.rechazadas.length + ' rechazadas · ' + rep.fallidas.length + ' con error' +
  (rep.omitidas.length ? ' · ' + rep.omitidas.length + ' para la próxima' : ''));
if (!APLICAR) console.log('Nada se publicó: esto fue una revisión. Agrega --aplicar para que salga de verdad.');

/* una falla de Meta no debe dejar el workflow en verde */
process.exit(rep.fallidas.length ? 1 : 0);
