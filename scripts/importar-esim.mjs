#!/usr/bin/env node
/**
 * importar-esim.mjs — importa los catálogos de eSIM de viaje (Simbye y Wanderly) a un modelo
 * normalizado y escribe los datos que lee Compáralo eSIM (/esim/, /en/esim/, /de/esim/).
 *
 * Uso:
 *   node scripts/importar-esim.mjs --simbye=<feed.csv|feed.zip|feed.csv.gz> --wanderly=<catalog.csv> [--dry-run] [--forzar]
 *   (en Actions: ESIM_SIMBYE_FEED_URL y ESIM_WANDERLY_CATALOG_URL; las URLs NUNCA se imprimen)
 *
 * Una tienda que no se pasa en esta corrida CONSERVA lo que ya tenía (con su fecha de catálogo):
 * correr solo Wanderly no borra Simbye.
 *
 * QUÉ ESCRIBE
 *   scripts/esim/planes.json        — todos los planes publicables, normalizados, con su fuente
 *                                     (archivo, fila, URL de destino sin tracking, textos crudos de
 *                                     los que se dedujo algo). Es la fuente de verdad del apartado.
 *   scripts/esim/esim-report.json   — resumen por tienda: filas leídas, válidas, omitidas (y por
 *                                     qué), errores por fila, moneda, fecha del catálogo, avisos.
 *   scripts/esim/historico-esim.json— puntos de cambio de precio por plan (tienda:sku), en su moneda
 *                                     original. Empieza HOY: no se simula ningún precio pasado.
 *   assets/data/esim/destinos.json  — índice público: destinos, cuántos planes por tienda y tipo.
 *   assets/data/esim/planes/<CC>.json — planes que cubren el país <CC> (los regionales se repiten
 *                                     en cada país que cubren). Es lo único que baja el navegador.
 *
 * REGLAS (no son capricho; ver scripts/README-esim.md)
 *   · No se publica un plan sin enlace rastreado. Simbye trae su aw_deep_link en el feed; Wanderly
 *     necesita su advertiserId en tiendas.js. Su `url`/`buy_url` NO son enlaces de afiliado y nunca
 *     se usan como sustituto: sin advertiserId, Wanderly queda fuera y el reporte lo dice.
 *   · No se inventa ningún campo. Lo que el catálogo no trae queda en null y la página dice «dato no
 *     proporcionado». hotspot / recarga / 5G solo son `true` si la fila lo dice explícitamente.
 *   · El feed de Simbye dice availability=in_stock en TODAS las filas: no se usa como disponibilidad.
 *   · El precio y la moneda originales no se tocan. Nada de conversión aquí.
 *   · Una fila mala se registra y se salta; nunca tumba la importación. Pero si una tienda trae menos
 *     de la mitad de los planes válidos de la corrida anterior, no se escribe esa tienda (freno),
 *     salvo --forzar: un feed cortado a medias no debe vaciar el apartado.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, readdirSync, unlinkSync } from 'fs';
import { gunzipSync, inflateRawSync } from 'zlib';
import { join, resolve, dirname, basename } from 'path';
import { fileURLToPath } from 'url';
import { TIENDAS, awinDeepLink, esEnlaceAwinDe } from './tiendas.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  return m ? [m[1], m[2] ?? true] : [a, true];
}));
const DRY = !!args['dry-run'] || !!args.auditar;
const FORZAR = !!args.forzar;
// --auditar: normaliza también lo que no tiene tracking (para saber cuántos planes entrarían y con
// qué avisos) pero lo sigue dejando FUERA. Implica --dry-run.
const AUDITAR = !!args.auditar;
const HOY = new Date().toISOString().slice(0, 10);
const DIR_PRIV = join(ROOT, 'scripts/esim');
const DIR_PUB = join(ROOT, 'assets/data/esim');
const F_PLANES = join(DIR_PRIV, 'planes.json');
const F_REPORTE = join(DIR_PRIV, 'esim-report.json');
const F_HIST = join(DIR_PRIV, 'historico-esim.json');

// ── lectura de archivos (csv, csv.gz o zip con un csv) ─────────────────────────
function parseCSV(t) {
  const rows = []; let i = 0, f = '', row = [], q = false;
  while (i < t.length) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i += 2; continue; } q = false; i++; continue; } f += c; i++; continue; }
    if (c === '"') { q = true; i++; continue; }
    if (c === ',') { row.push(f); f = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; i++; continue; }
    f += c; i++;
  }
  if (f.length || row.length) { row.push(f); rows.push(row); }
  return rows;
}
/** Primer .csv de un zip (cabeceras locales; métodos 0 y 8). Sin dependencias, a propósito. */
function csvDeZip(buf) {
  let p = 0;
  while (p + 30 <= buf.length && buf.readUInt32LE(p) === 0x04034b50) {
    const metodo = buf.readUInt16LE(p + 8), comp = buf.readUInt32LE(p + 18);
    const ln = buf.readUInt16LE(p + 26), lx = buf.readUInt16LE(p + 28);
    const nombre = buf.slice(p + 30, p + 30 + ln).toString('utf8');
    const ini = p + 30 + ln + lx;
    if (/\.csv$/i.test(nombre)) {
      const datos = buf.slice(ini, ini + comp);
      return { nombre, txt: (metodo === 8 ? inflateRawSync(datos) : datos).toString('utf8') };
    }
    p = ini + comp;
  }
  throw new Error('el zip no trae ningún .csv legible');
}
function decodificar(buf, etiqueta) {
  if (buf[0] === 0x50 && buf[1] === 0x4b) { const z = csvDeZip(buf); return { txt: z.txt, archivo: `${etiqueta} → ${z.nombre}` }; }
  if (buf[0] === 0x1f && buf[1] === 0x8b) return { txt: gunzipSync(buf).toString('utf8'), archivo: etiqueta };
  return { txt: buf.toString('utf8'), archivo: etiqueta };
}
/**
 * Enlace de descarga del feed de una tienda de Awin, sacado de la lista de feeds de la cuenta.
 * Simbye publica su catálogo como «Enhanced feed» (formato Google: title, price, product_detail…),
 * que es el único que trae los GB, días y cobertura; el feed clásico no los tiene. Create-a-Feed
 * arma mal su enlace (un fid con letra, «F4390», que la propia descarga rechaza), así que se toma
 * de la lista: una fila por feed con el anunciante, el formato («Awin» | «Google») y su URL.
 * Doc: help.awin.com/developers/docs/product-feed-list-download. La llave viaja en la URL de la
 * lista y en la del feed: ninguna de las dos se imprime, ni en un error.
 */
async function urlFeedAwin(tienda) {
  const t = TIENDAS[tienda], key = process.env.AWIN_FEED_API_KEY;
  const res = await fetch(`https://ui.awin.com/productdata-darwin-download/publisher/${t.publisherId}/${key}/1/feedList`, { headers: { 'user-agent': 'comparalo-esim-import/1.0' } });
  if (!res.ok) throw new Error(`la lista de feeds de Awin respondió ${res.status} (¿AWIN_FEED_API_KEY vigente?)`);
  const r = parseCSV(decodificar(Buffer.from(await res.arrayBuffer()), 'feedList').txt.replace(/^\uFEFF/, ''));
  const H = (r[0] || []).map((h) => h.trim()), col = (re) => H.findIndex((h) => re.test(h));
  const cAdv = col(/advertiser\s*id/i), cFmt = col(/format/i), cUrl = col(/^url$|download/i), cNom = col(/feed\s*name|^name$/i), cProd = col(/no\.?\s*of\s*products|products/i), cFid = col(/feed\s*id/i);
  if (cAdv < 0 || cUrl < 0) throw new Error(`la lista de feeds de Awin no trae las columnas esperadas (vienen: ${H.join(', ')})`);
  const suyas = r.slice(1).filter((x) => String(x[cAdv] || '').trim() === String(t.advertiserId));
  if (!suyas.length) throw new Error(`la lista de feeds de Awin no trae ningún feed del anunciante ${t.advertiserId} (¿programa aprobado y feed suscrito?)`);
  // Todo menos la URL (lleva la llave): sirve para describir el feed y para elegir por país.
  const sinUrl = (x) => H.map((h, i) => (i === cUrl ? null : `${h}=${String(x[i] ?? '').trim()}`)).filter((v) => v && !/=$/.test(v)).join(' · ');
  const desc = (x) => `[${sinUrl(x)}]`;
  // Una tienda puede decir EXACTAMENTE qué feed quiere (EVASIM: el 120265, en español; los otros
  // dos son el inglés y el francés del mismo catálogo). Entonces no se elige por formato: su feed
  // es el clásico de Awin y el de formato Google ni existe.
  if (t.feedId) {
    const fila = cFid >= 0 ? suyas.find((x) => String(x[cFid] || '').trim() === String(t.feedId)) : null;
    if (!fila) throw new Error(`la lista de feeds de Awin no trae el feed ${t.feedId} de ${t.advertiserId}${cFid < 0 ? ' (no hay columna de feed id)' : ''}`);
    console.log(`· ${tienda}: feed de Awin ${desc(fila)}, elegido por feedId ${t.feedId}`);
    return String(fila[cUrl]).trim();
  }
  const google = suyas.filter((x) => cFmt >= 0 && /google/i.test(x[cFmt] || ''));
  // Simbye tiene un feed por país (columna «Primary Region»: GB, US, DE, FR). Se toma el de
  // t.feedRegion; si no está, el importado más recientemente (el de US llevaba 10 días sin
  // actualizarse) y después el de más productos. Antes se tomaba el primero y salió el británico.
  const cReg = col(/region/i), cImp = col(/last\s*imported/i);
  const peso = (x) => [cReg >= 0 && t.feedRegion && String(x[cReg]).trim().toUpperCase() === t.feedRegion ? 1 : 0, cImp >= 0 ? Date.parse(String(x[cImp]).replace(' ', 'T')) || 0 : 0, +x[cProd] || 0];
  const elegido = google.slice().sort((a, b) => { const pa = peso(a), pb = peso(b); return pb[0] - pa[0] || pb[1] - pa[1] || pb[2] - pa[2]; })[0];
  if (google.length > 1) console.log(`· ${tienda}: ${google.length} feeds en formato Google en Awin: ${google.map(desc).join(' | ')}`);
  if (!elegido) throw new Error(`Awin solo da feeds en formato clásico para ${t.advertiserId}: ${suyas.map(desc).join('; ')}. Hace falta el de formato Google (Enhanced).`);
  console.log(`· ${tienda}: feed de Awin ${desc(elegido)}, tomado de la lista de la cuenta`);
  return String(elegido[cUrl]).trim();
}
/**
 * La URL de descarga de Awin lleva dentro la lista de columnas que pidió quien armó el feed
 * («…/columns/aw_deep_link,product_name,…/»), y esa lista NO es la del archivo que manda el
 * anunciante: el 95639 de Sim Local llega con 31 columnas y sin `currency`, aunque su propio CSV
 * la traiga. Así que se le piden a Awin las que declara el adaptador, además de las que ya venían.
 * Si la URL no tiene ese tramo se devuelve tal cual: mejor descargar de más que no descargar.
 */
function conColumnas(url, cols, nombre) {
  const m = /\/columns\/([^/]+)\//.exec(url);
  if (!m) { console.log(`· ${nombre}: la URL del feed no lleva lista de columnas; se baja como viene`); return url; }
  const hay = decodeURIComponent(m[1]).split(',').map((c) => c.trim()).filter(Boolean);
  const faltan = cols.filter((c) => !hay.includes(c));
  if (!faltan.length) return url;
  console.log(`· ${nombre}: se le piden a Awin ${faltan.length} columnas que su feed no listaba (${faltan.join(', ')})`);
  return url.replace(m[0], `/columns/${encodeURIComponent([...hay, ...faltan].join(','))}/`);
}
async function leerFuente(valor, envUrl, nombre) {
  if (valor && valor !== true) {
    const ruta = resolve(String(valor));
    const st = statSync(ruta);
    const r = decodificar(readFileSync(ruta), basename(ruta));
    return { ...r, fechaArchivo: st.mtime.toISOString() };
  }
  let url = process.env[envUrl];
  // Sin URL propia, el feed de Awin (solo Simbye: Wanderly es otro CSV) se busca con la llave de feeds de la cuenta (AWIN_FEED_API_KEY,
  // la misma de HONOR): así no hay un secret por tienda que mantener.
  if (!url && ADAPTADORES[nombre]?.feedAwin && process.env.AWIN_FEED_API_KEY) url = conColumnas(await urlFeedAwin(nombre), ADAPTADORES[nombre].columnas, nombre);
  // Un catálogo público de la propia tienda (Wanderly) no necesita ni secret ni llave. No se baja si
  // la corrida trae archivos a mano: ahí solo se importa lo que se le pasó. Piden no pedirlo más de
  // una vez por hora.
  const publica = !url && !Object.keys(ADAPTADORES).some((k) => args[k]) ? ADAPTADORES[nombre]?.urlPublica : null;
  if (publica) url = publica;
  if (!url) return null;
  const origen = publica ? new URL(publica).host : envUrl;
  const res = await fetch(url, { headers: { 'user-agent': 'comparalo-esim-import/1.0' }, signal: AbortSignal.timeout(120000) });
  // La URL de Awin lleva la API key: nunca se imprime, ni en el error.
  if (!res.ok) throw new Error(`${nombre}: la descarga respondió ${res.status} (URL en ${origen}, no se imprime)`);
  const r = decodificar(Buffer.from(await res.arrayBuffer()), `${nombre} (descargado de ${origen})`);
  return { ...r, fechaArchivo: new Date().toISOString() };
}
const filas = (txt) => {
  const r = parseCSV(txt.replace(/^\uFEFF/, ''));
  const H = r[0].map((h) => h.trim());
  return { H, datos: r.slice(1).map((x, i) => ({ fila: i + 2, ok: x.length === H.length, o: Object.fromEntries(H.map((h, j) => [h, (x[j] ?? '').trim()])) })).filter((x) => Object.values(x.o).some(Boolean)) };
};

// ── normalización ──────────────────────────────────────────────────────────────
const ISO = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const esISO = (c) => /^[A-Z]{2}$/.test(c) && !!ISO.of(c);
const num = (s) => { const n = parseFloat(String(s).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const bool = (s) => (s === 'true' || s === 'yes') ? true : (s === 'false' || s === 'no') ? false : null;
const red = (s) => { const v = String(s || '').toUpperCase().replace(/\s+/g, ''); return /^(3G|4G|5G)(\/(3G|4G|5G))*$/.test(v) ? v : null; };

/** Segmento del plan, del más específico al más general. Decide con qué se le compara. */
function segmento(p) {
  if (p.gratis) return 'gratis';
  if (p.tel) return 'numero';
  if (p.tipoDatos === 'ilimitado') return 'ilimitado';
  if (p.tipoDatos === 'diario') return 'diario';
  return 'total';
}

function normalizarSimbye(r, ctx) {
  const o = r.o; const avisos = []; const t = TIENDAS.simbye;
  const det = Object.fromEntries([...String(o.product_detail).matchAll(/eSIM:([^:]+):'([^']*)'/g)].map((m) => [m[1].trim(), m[2].trim()]));
  if (!Object.keys(det).length) return { error: 'product_detail sin atributos eSIM' };
  const pm = String(o.price).match(/^([\d.]+)\s+([A-Z]{3})$/);
  if (!pm) return { error: `precio ilegible: "${o.price}"` };
  const precio = num(pm[1]), moneda = pm[2];
  if (!(precio > 0)) return { error: `precio no positivo: ${o.price}` };
  if (o.sale_price) avisos.push('trae sale_price y no se usa (sin vigencia verificable)');
  const paises = String(det['Coverage countries (ISO)'] || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  if (!paises.length) return { error: 'sin países de cobertura' };
  const malos = paises.filter((c) => !esISO(c));
  if (malos.length) return { error: `códigos de país no ISO: ${malos.join(',')}` };
  const vm = String(det.Validity || '').match(/^(\d+)\s*days?$/i);
  if (!vm) return { error: `vigencia ilegible: "${det.Validity}"` };
  const dias = +vm[1];
  const ilim = bool(det.Unlimited) === true;
  let gb = null, fup = null;
  if (ilim) {
    // "2 GB/day at full speed, then unlimited at 1 Mbps" / "50 GB at full 5G speed via AT&T, then unlimited at 512 kbps"
    const th = String(det.Throttle || '');
    const m = th.match(/([\d.]+)\s*GB(\/day)?\s+at full.*?then unlimited at ([\d.]+\s*[KM]bps)/i);
    if (m) fup = { gb: +m[1], periodo: m[2] ? 'dia' : 'total', vel: m[3].replace(/\s+/, ' ') };
    else avisos.push(`plan ilimitado con política ilegible: "${th}"`);
  } else {
    const dm = String(det.Data || '').match(/^([\d.]+)\s*GB$/i);
    if (!dm) return { error: `datos ilegibles: "${det.Data}"` };
    gb = +dm[1];
  }
  // coherencia con el título (el título lo escribe el anunciante; si no cuadra, se avisa)
  if (gb != null && !new RegExp(`\\b${gb}\\s*GB`, 'i').test(o.title)) avisos.push(`el título no menciona ${gb} GB`);
  const link = o.aw_deep_link;
  if (!esEnlaceAwinDe('simbye', link)) return { omitir: 'sin_tracking', motivo: 'aw_deep_link ausente o de otra cuenta/anunciante' };
  const sku = det['Product ID (stable)'] || o.mpn || o.id;
  // '+33' → número incluido; 'no' → el feed dice explícitamente que no trae número; otra cosa → sin dato.
  const tel = /^\+\d{1,4}$/.test(det['Phone number'] || '') ? det['Phone number'] : det['Phone number'] === 'no' ? false : null;
  const recarga = bool(det['Rechargeable / top-up']); // 'undefined' en 37 filas → null
  const p = {
    id: `simbye:${sku}`, t: 'simbye', sku, n: o.title,
    cob: det['Coverage type'] === 'regional' || paises.length > 1 ? 'region' : 'pais',
    region: paises.length > 1 ? String(o.title).replace(/^Simbye\s+/, '').replace(/\s+\d.*$/, '').replace(/\s+(Data|Unlimited)$/i, '').trim() || null : null,
    paises, tipoDatos: ilim ? 'ilimitado' : 'total', gb, fup, dias, precio, mon: moneda,
    red: red(det.Network), ops: det.Carrier || null,
    hotspot: bool(det['Hotspot / tethering']) === true ? true : null,
    recarga, recargaTipo: null, tel, kyc: /no ID verification/i.test(o.description) ? false : null,
    gratis: null, link,
    act: null, // el feed no trae fecha por fila: vale la del catálogo
  };
  p.seg = segmento(p);
  return { p, avisos, fuente: { archivo: ctx.archivo, fila: r.fila, destino: o.link, idFeed: o.id, crudo: { Data: det.Data, Throttle: det.Throttle, Validity: det.Validity } } };
}

function normalizarWanderly(r, ctx) {
  const o = r.o; const avisos = [];
  const precio = num(o.price);
  if (precio == null || precio < 0) return { error: `precio ilegible: "${o.price}"` };
  if (!/^[A-Z]{3}$/.test(o.currency)) return { error: `moneda ilegible: "${o.currency}"` };
  const paises = String(o.coverage).split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  if (!paises.length) return { error: 'sin países de cobertura' };
  const malos = paises.filter((c) => !esISO(c));
  if (malos.length) return { error: `códigos de país no ISO: ${malos.join(',')}` };
  const dias = parseInt(o.validity_days, 10);
  if (!(dias > 0)) return { error: `vigencia ilegible: "${o.validity_days}"` };
  const gbRaw = num(o.data_gb);
  if (gbRaw == null || gbRaw < 0) return { error: `data_gb ilegible: "${o.data_gb}"` };
  const gratis = o.free === 'true';
  if (gratis && precio !== 0) return { error: 'marcado free pero con precio' };
  if (!gratis && !(precio > 0)) return { error: 'precio 0 sin estar marcado como free' };
  if (gratis && !o.terms) return { error: 'oferta gratis sin términos: no se publica una promoción sin condiciones' };
  if (o.unlimited === 'true') avisos.push('unlimited=true: hoy no viene en ninguna fila; revisar cómo se muestra');
  const tipoDatos = o.plan_kind === 'daily' || o.data_type === 'Daily Unlimited' ? 'diario' : 'total';
  // "3GB/Day FUP1Mbps": la velocidad tras el tope diario solo la dice el NOMBRE del plan.
  let fup = null;
  const fm = String(o.name).match(/FUP\s*([\d.]+)\s*([KM]bps)/i);
  if (fm) fup = { gb: gbRaw, periodo: tipoDatos === 'diario' ? 'dia' : 'total', vel: `${fm[1]} ${fm[2]}`, deNombre: true };
  // topup_supported manda; topup_type a veces lo contradice (false + "Data Reloadable…"): se avisa y no se afirma.
  const recarga = bool(o.topup_supported);
  let recargaTipo = null;
  if (recarga === true) recargaTipo = /days/i.test(o.topup_type) ? 'dias' : /data/i.test(o.topup_type) ? 'datos' : null;
  if (recarga === false && /reloadable/i.test(o.topup_type) && !/non-reloadable/i.test(o.topup_type)) avisos.push('topup_supported=false pero topup_type dice recargable: se muestra «no»');
  const dest = o.buy_url || o.url;
  const link = awinDeepLink('wanderly', dest);
  if (!link && !AUDITAR) return { omitir: 'sin_tracking', motivo: TIENDAS.wanderly.advertiserId ? 'buy_url no es https' : 'falta advertiserId de Wanderly en tiendas.js' };
  const p = {
    id: `wanderly:${o.sku || o.product_id}`, t: 'wanderly', sku: o.sku || o.product_id, n: o.name.replace(/\s{2,}/g, ' '),
    cob: paises.length > 1 ? 'region' : 'pais',
    region: paises.length > 1 ? (o.country_name || null) : null,
    paises, tipoDatos, gb: gbRaw, fup, dias, precio, mon: o.currency,
    red: red(o.network_speed), ops: null,
    hotspot: bool(o.hotspot) === true ? true : null,
    recarga, recargaTipo, tel: null, kyc: bool(o.kyc_required),
    gratis: gratis ? { soloNuevos: o.new_user_only === 'true', soloApp: o.app_only === 'true', metodo: o.claim_method || null, terminos: o.terms } : null,
    link, act: o.last_updated || null,
  };
  p.seg = segmento(p);
  return { p, avisos, fuente: { archivo: ctx.archivo, fila: r.fila, destino: dest, idFeed: o.product_id, crudo: { name: o.name, data_type: o.data_type, topup_type: o.topup_type } } };
}

/**
 * EVASIM — feed clásico de Awin en español (130691-120265-es_ES), 2,804 filas, 24 columnas con
 * datos. Es el feed MÁS POBRE de los tres: no trae países en ISO, ni red, ni hotspot, ni recarga,
 * ni verificación de identidad. Todo lo que no dice queda en null y la tarjeta escribe «dato no
 * proporcionado»; nada se deduce.
 *
 * Lo único que describe el plan es el NOMBRE, y tiene tres formas:
 *   «Zimbabue-eSIM — 1 GB / 7 días»      → datos totales
 *   «Zimbabue-eSIM — Ilimitado / 3 días» → ilimitado (el feed NO dice la política de uso justo)
 *   «Ucrania-eSIM — Voz / 20GB»          → voz + datos, SIN vigencia: no se puede publicar
 * El país sale del nombre del destino en español (no hay código ISO en ninguna columna): lo
 * resuelve `isoDeNombreEs()`. Los paquetes regionales («eSIM Europa 34 países», «Asia 10 países»,
 * «Africa 23») NO dicen qué países cubren, así que se omiten: un plan regional sin su lista de
 * países no se puede poner en la página de ningún destino ni comparar con nada.
 */
const DN_ES = new Intl.DisplayNames(['es'], { type: 'region', fallback: 'none' });
const normNombre = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/**
 * Índice nombre en español → ISO, hecho con Intl: resuelve 189 de los 205 destinos de EVASIM.
 *
 * OJO con los códigos RETIRADOS: Intl les sigue poniendo el nombre del país de hoy, así que 15
 * nombres salen dos veces (FX y FR son «Francia»; UK y GB, «Reino Unido»; ZR y CD, «República
 * Democrática del Congo»…) y el último en entrar se quedaba con el nombre. Eso mandó los 13
 * planes de Francia al país «FX», que no existe en ninguna página. Se queda solo el código
 * VIGENTE, que es el que devuelve la canonicalización de Intl (und-FX → und-FR).
 */
const ccVigente = (cc) => (Intl.getCanonicalLocales(`und-${cc}`)[0].match(/-([A-Z]{2})$/) || [, cc])[1];
const ISO_POR_NOMBRE_ES = (() => {
  const m = new Map();
  for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) {
    const cc = String.fromCharCode(a, b); let n; try { n = DN_ES.of(cc); } catch { n = null; }
    if (n && n !== cc && ccVigente(cc) === cc) m.set(normNombre(n), cc);
  }
  return m;
})();
// Los 13 que EVASIM escribe de otra forma que Intl. Es una tabla de GRAFÍAS, no de criterio: cada
// una es el mismo país con otro nombre («Holanda» = Países Bajos, «USA» = Estados Unidos).
const ALIAS_PAIS_ES = {
  'holanda': 'NL', 'republica checa': 'CZ', 'hong kong': 'HK', 'macao': 'MO', 'usa': 'US',
  'bosnia herzegovina': 'BA', 'arabia saudita': 'SA', 'emiratos arabes': 'AE', 'bahrein': 'BH',
  'costa de marfil': 'CI', 'guernsey': 'GG', 'republica del congo': 'CG',
  'san vincente y las grenadinas': 'VC',
};
function isoDeNombreEs(nombre) {
  const k = normNombre(nombre);
  return ALIAS_PAIS_ES[k] || ISO_POR_NOMBRE_ES.get(k) || null;
}

function normalizarEvasim(r, ctx) {
  const o = r.o; const avisos = [];
  // Awin puede dar los tres idiomas del mismo catálogo en UN archivo (la descarga de la cuenta,
  // 8,052 filas). Son el mismo producto tres veces: se queda el feed declarado en tiendas.js
  // (120265, el español) y los otros dos se saltan sin ruido. Un feed de un solo idioma no trae
  // esta columna y entonces no se filtra nada.
  const feed = TIENDAS.evasim.feedId;
  if (feed && o.data_feed_id && o.data_feed_id !== String(feed)) return { omitir: 'otro_idioma', motivo: `fila del feed ${o.data_feed_id}; se importa el ${feed} (español)` };
  // in_stock / is_for_sale (aparecieron el 22-dic-2026 en la descarga de la cuenta): aquí SÍ
  // informan —155 filas en 0 contra 2,649 en 1—, al revés que el availability de Simbye, que
  // dice in_stock en todas. Un plan que el propio anunciante no vende no se anuncia.
  if (o.is_for_sale === '0' || o.in_stock === '0') return { omitir: 'no_a_la_venta', motivo: 'el feed lo marca is_for_sale=0 / in_stock=0' };
  const precio = num(o.search_price);
  if (!(precio > 0)) return { error: `precio ilegible: "${o.search_price}"` };
  if (!/^[A-Z]{3}$/.test(o.currency)) return { error: `moneda ilegible: "${o.currency}"` };
  // «<destino> — <paquete> / <vigencia>»
  const m = String(o.product_name).match(/^(.+?)\s*[—–-]{1,2}\s*(Ilimitado|Unlimited|Voz|[\d.,]+\s*(?:GB|MB))\s*\/\s*(.+)$/i);
  if (!m) return { error: `nombre con un formato que no se reconoce: "${o.product_name}"` };
  const [, destinoRaw, paquete, vigencia] = m;
  const destino = destinoRaw.replace(/\s*-?\s*eSIMs?$/i, '').replace(/^eSIM\s+/i, '').replace(/-/g, ' ').trim();
  const cc = isoDeNombreEs(destino);
  if (!cc) return { omitir: 'sin_cobertura', motivo: `el feed no trae países en ISO y el destino «${destino}» no es un país (paquete regional o nombre nuevo): sin la lista de países no se puede publicar` };
  // La vigencia solo viene en los planes de datos; los de voz traen los GB otra vez y ningún plazo.
  const vm = String(vigencia).match(/^(\d+)\s*(d[ií]as?|days?)$/i);
  if (!vm) return { omitir: 'sin_vigencia', motivo: `el nombre no dice cuántos días dura ("${o.product_name}"): los planes de voz de EVASIM no traen vigencia en el feed` };
  const dias = +vm[1];
  const ilim = /^(ilimitado|unlimited)$/i.test(paquete);
  let gb = null;
  if (!ilim) {
    const dm = String(paquete).match(/^([\d.,]+)\s*(GB|MB)$/i);
    if (!dm) return { error: `datos ilegibles: "${paquete}"` };
    const v = num(dm[1]);
    if (v == null || v <= 0) return { error: `datos ilegibles: "${paquete}"` };
    gb = /mb/i.test(dm[2]) ? v / 1024 : v;
  }
  const link = o.aw_deep_link;
  if (!esEnlaceAwinDe('evasim', link)) return { omitir: 'sin_tracking', motivo: 'aw_deep_link ausente o de otra cuenta/anunciante' };
  const sku = o.merchant_product_id || o.model_number || o.aw_product_id;
  if (!sku) return { error: 'sin identificador de producto' };
  const p = {
    id: `evasim:${sku}`, t: 'evasim', sku, n: o.product_name,
    cob: 'pais', region: null, paises: [cc],
    tipoDatos: ilim ? 'ilimitado' : 'total', gb,
    // El feed no dice la política de uso justo de los ilimitados: queda en null («dato no
    // proporcionado»), nunca se copia la de otro proveedor ni se supone.
    fup: null, dias, precio, mon: o.currency,
    red: null, ops: null, hotspot: null, recarga: null, recargaTipo: null, tel: null, kyc: null,
    gratis: null, link,
    act: /^\d{4}-\d{2}-\d{2} /.test(o.last_updated) ? o.last_updated.replace(' ', 'T') + 'Z' : null,
  };
  p.seg = segmento(p);
  return { p, avisos, fuente: { archivo: ctx.archivo, fila: r.fila, destino: o.merchant_deep_link, idFeed: o.aw_product_id, crudo: { product_name: o.product_name, model_number: o.model_number, destino } } };
}

/**
 * SIM LOCAL — feed clásico de Awin LATAM en inglés (87123-95639-en_MX), 497 filas, 86 columnas,
 * 29 con datos. Es el feed MÁS RICO de los cuatro en lo que de verdad importa comparar: trae el
 * país en ISO, los GB, los días y el precio en COLUMNAS, no escondidos en el nombre como EVASIM.
 *
 *   custom_4 unidad de datos (GB en las 497)   custom_5 nombre del destino en inglés
 *   custom_6 cantidad de datos                 custom_7 país (ISO de 2 o de 3 letras)
 *   custom_8 días de vigencia                  search_price + currency el precio (USD)
 *
 * Lo demás sale de `description`, que tiene dos plantillas y solo se lee lo que AFIRMA; lo que
 * no dice queda en null y la tarjeta escribe «dato no proporcionado»:
 *   A (303 filas, Smartroam) «…runs on the ONE Telecommunications and VODAFONE ALBANIA SH.A.
 *      mobile networks in Albania… Data tethering is allowed… data only and so does not come
 *      with a local number.»                      → ops, hotspot, tel
 *   B (192 filas)            «This eSIM doesn't come with a phone number. LTE Data-only eSIM.
 *      Rechargeable online with no expiry. Operates on the Flow network in Anguilla.»
 *                                                 → tel, red, recarga, ops
 * «runs on multiple mobile networks» NO es un operador: queda en null. El «access to 5G depends
 * on the coverage available» tampoco es una red prometida: no se escribe 5G.
 *
 * LO QUE NO SE PUBLICA
 *   · `custom_7 = NA` sin ser Namibia: es el «no aplica» de los paquetes REGIONALES (Global,
 *     Latin America, Orange Holiday EU, Wisesim). El feed no dice qué países cubren, y un plan
 *     regional sin su lista de países no se puede poner en la página de ningún destino ni
 *     comparar con nada. Misma regla que en EVASIM. Namibia sí es NA y se publicaría: se
 *     distingue por el nombre del destino, no por el código.
 *   · `is_for_sale=0` / `in_stock=0`: hoy vienen en 1 en las 497 filas (no informan, como el
 *     availability de Simbye), pero si alguna vez llegan en 0 se respeta, como en EVASIM.
 */
const ENTIDADES = { nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', '#39': "'", rsquo: '\u2019' };
const txtHtml = (s) => String(s || '').replace(/&([a-z]+|#\d+);/gi, (m, k) => ENTIDADES[k.toLowerCase()] ?? m).replace(/\s+/g, ' ').trim();
// Sim Local escribe algunos países con el ISO de TRES letras. Es una tabla de GRAFÍAS del mismo
// país, no de criterio. MAF viene en dos filas que son dos sitios distintos (la mitad francesa y
// la neerlandesa de la isla), así que esas dos se deciden por el nombre del destino.
const ISO3_SIMLOCAL = { BHS: 'BS', BES: 'BQ', VGB: 'VG', CIV: 'CI', MAC: 'MO', ANT: 'AN', PSE: 'PS', COD: 'CD', TCA: 'TC' };
const MAF_POR_NOMBRE = { 'saint martin': 'MF', 'sint maarten': 'SX' };
// Códigos que Intl reconoce como «región» y NO son un país: EU son los dos «Orange Holiday EU»,
// que cubren 36 países que el feed no enumera. Sin ese filtro se publicaban como si existiera un
// destino «EU», con su propia página y su bandera. Se omiten como cualquier otro regional.
const NO_PAIS = new Set(['EU', 'EZ', 'UN', 'QO', 'ZZ']);

function normalizarSimlocal(r, ctx) {
  const o = r.o; const avisos = [];
  if (o.is_for_sale === '0' || o.in_stock === '0') return { omitir: 'no_a_la_venta', motivo: 'el feed lo marca is_for_sale=0 / in_stock=0' };
  const precio = num(o.search_price);
  if (!(precio > 0)) return { error: `precio ilegible: "${o.search_price}"` };
  if (!/^[A-Z]{3}$/.test(o.currency)) return { error: `moneda ilegible: "${o.currency}"` };

  // País. El código de 2 letras manda; los de 3 pasan por la tabla de grafías.
  const cod = String(o.custom_7 || '').toUpperCase().trim();
  const destino = String(o.custom_5 || '').trim();
  const nd = normNombre(destino);
  let cc = cod.length === 3 ? (cod === 'MAF' ? MAF_POR_NOMBRE[nd] || null : ISO3_SIMLOCAL[cod] || null) : cod;
  // NA es Namibia en ISO, pero en este feed marca «no aplica» en los paquetes regionales. Se
  // distingue por el destino: si no dice Namibia, no hay país.
  if (cc === 'NA' && nd !== 'namibia') cc = null;
  if (cc && NO_PAIS.has(cc)) cc = null;
  if (!cc || !esISO(cc)) {
    return { omitir: 'sin_cobertura', motivo: `«${destino || o.product_name}» no es un país (paquete regional o código que el feed no trae en ISO): sin la lista de países no se puede publicar` };
  }

  // Datos. La unidad y la cantidad vienen en columnas; si falta la cantidad (1 fila), se lee del
  // nombre, que es del propio comercio y dice lo mismo en las otras 496.
  const unidad = String(o.custom_4 || 'GB').toUpperCase();
  let v = num(o.custom_6);
  if (v == null || v <= 0) {
    const m = String(o.product_name).match(/([\d.,]+)\s*(GB|MB)\b/i);
    if (!m) return { error: `datos ilegibles: custom_6="${o.custom_6}" y el nombre no dice los GB ("${o.product_name}")` };
    v = num(m[1]);
    avisos.push(`custom_6 vacío: los ${v} ${m[2].toUpperCase()} se leyeron del nombre del producto`);
    if (/mb/i.test(m[2])) v = v / 1024;
  } else if (unidad === 'MB') v = v / 1024;
  else if (unidad !== 'GB') return { error: `unidad de datos que no se reconoce: "${o.custom_4}"` };
  if (!(v > 0)) return { error: `datos ilegibles: "${o.custom_6} ${o.custom_4}"` };

  const dias = num(o.custom_8);
  if (!(dias > 0)) return { error: `vigencia ilegible: "${o.custom_8}"` };

  const link = o.aw_deep_link;
  if (!esEnlaceAwinDe('simlocal', link)) return { omitir: 'sin_tracking', motivo: 'aw_deep_link ausente o de otra cuenta/anunciante' };
  const sku = o.merchant_product_id || o.mpn || o.aw_product_id;
  if (!sku) return { error: 'sin identificador de producto' };

  // ── lo que AFIRMA la descripción, y nada más ──
  const d = txtHtml(o.description);
  const tel = /comes with a (?:local |uk |[a-z]+ )?(?:phone |mobile )?number/i.test(d) ? true
    : /does(?:n't| not) come with a (?:local |phone |mobile )?number/i.test(d) ? false
      : null;
  const hotspot = /tethering (?:is )?allowed/i.test(d) ? true : null;
  const recarga = /rechargeable online/i.test(d) ? true : null;
  // Generación de red solo cuando la describe el propio producto. LTE es 4G.
  const g = d.match(/\b(LTE|5G|4G|3G)\s+Data-only/i) || d.match(/up to (5G|4G|3G) speeds/i);
  const redTxt = g ? (/lte/i.test(g[1]) ? '4G' : g[1].toUpperCase()) : null;
  // Operador(es). «multiple mobile networks» no nombra a nadie: no es un operador.
  const opsM = d.match(/\bOperates on (?:the )?(.+?) networks? in /i) || d.match(/\bruns on the (.+?) (?:mobile )?networks? in /i);
  const ops = opsM && !/^multiple$/i.test(opsM[1].trim()) ? opsM[1].trim() : null;

  const p = {
    id: `simlocal:${sku}`, t: 'simlocal', sku, n: o.product_name,
    cob: 'pais', region: null, paises: [cc],
    tipoDatos: 'total', gb: v,
    fup: null, dias, precio, mon: o.currency,
    red: red(redTxt), ops, hotspot, recarga, recargaTipo: recarga ? 'online' : null,
    tel, kyc: null, gratis: null, link,
    act: null,
  };
  p.seg = segmento(p);
  return { p, avisos, fuente: { archivo: ctx.archivo, fila: r.fila, destino: o.merchant_deep_link, idFeed: o.aw_product_id, crudo: { product_name: o.product_name, custom_5: o.custom_5, custom_7: o.custom_7, description: d.slice(0, 300) } } };
}

const ADAPTADORES = {
  simbye: { normalizar: normalizarSimbye, columnas: ['id', 'title', 'price', 'aw_deep_link', 'product_detail', 'link'], env: 'ESIM_SIMBYE_FEED_URL', feedAwin: true },
  wanderly: { normalizar: normalizarWanderly, columnas: ['product_id', 'sku', 'name', 'coverage', 'data_gb', 'data_type', 'plan_kind', 'validity_days', 'price', 'currency', 'free', 'terms', 'buy_url'], env: 'ESIM_WANDERLY_CATALOG_URL', urlPublica: 'https://getwanderly.com/api/catalog.csv' },
  evasim: { normalizar: normalizarEvasim, columnas: ['aw_deep_link', 'product_name', 'search_price', 'currency', 'merchant_product_id', 'merchant_deep_link', 'last_updated'], env: 'ESIM_EVASIM_FEED_URL', feedAwin: true },
  simlocal: { normalizar: normalizarSimlocal, columnas: ['aw_deep_link', 'product_name', 'search_price', 'currency', 'merchant_product_id', 'description', 'custom_4', 'custom_5', 'custom_6', 'custom_7', 'custom_8'], env: 'ESIM_SIMLOCAL_FEED_URL', feedAwin: true },
};

function importar(tienda, fuente) {
  const ad = ADAPTADORES[tienda];
  const { H, datos } = filas(fuente.txt);
  const faltan = ad.columnas.filter((c) => !H.includes(c));
  const rep = { tienda, archivo: fuente.archivo, fechaArchivo: fuente.fechaArchivo, columnas: H.length, leidas: datos.length, validas: 0, omitidas: {}, errores: [], avisos: [], duplicados: [], monedas: {}, fechaCatalogo: null };
  // Qué columnas TRAE, no solo cuáles faltan: el archivo que manda el anunciante y el que sirve
  // Awin del mismo feed no tienen el mismo juego de columnas (el 95639 de Sim Local llega con 31
  // y sin `currency`), y sin ver la cabecera no hay forma de saber con qué reemplazarla.
  if (faltan.length) { rep.errores.push({ fila: 1, error: `faltan columnas: ${faltan.join(', ')} (vienen: ${H.join(', ')})` }); return { rep, planes: [], fuentes: {} }; }
  const planes = new Map(); const fuentes = {};
  let maxAct = null;
  for (const r of datos) {
    if (!r.ok) { rep.errores.push({ fila: r.fila, error: 'número de columnas distinto a la cabecera' }); continue; }
    let out;
    try { out = ad.normalizar(r, fuente); } catch (e) { out = { error: `excepción: ${e.message}` }; }
    if (out.error) { rep.errores.push({ fila: r.fila, error: out.error }); continue; }
    if (out.omitir) { rep.omitidas[out.omitir] = rep.omitidas[out.omitir] || { n: 0, motivo: out.motivo }; rep.omitidas[out.omitir].n++; continue; }
    const p = out.p;
    if (!p.link) { rep.auditadasSinTracking = (rep.auditadasSinTracking || 0) + 1; for (const a of out.avisos) rep.avisos.push({ fila: r.fila, id: p.id, aviso: a }); continue; }
    // Deduplicar por tienda + SKU + cobertura (no por nombre).
    const clave = `${p.id}|${p.paises.join(',')}`;
    if (planes.has(clave)) { rep.duplicados.push({ fila: r.fila, id: p.id }); continue; }
    if ([...planes.values()].some((x) => x.id === p.id)) { p.id = `${p.id}~${p.paises.join('-')}`; }
    planes.set(clave, p);
    fuentes[p.id] = out.fuente;
    for (const a of out.avisos) rep.avisos.push({ fila: r.fila, id: p.id, aviso: a });
    rep.monedas[p.mon] = (rep.monedas[p.mon] || 0) + 1;
    if (p.act && (!maxAct || p.act > maxAct)) maxAct = p.act;
  }
  rep.validas = planes.size;
  // Ni una fila válida teniendo filas: el archivo no es el que espera el adaptador (otro juego de
  // columnas, otro idioma, otra tienda). Sin ver la cabecera y una fila no hay forma de saber con
  // qué mapearlo, y la descarga no se puede repetir a mano: la URL lleva la llave de Awin.
  if (!rep.validas && datos.length) {
    const r0 = datos[0];
    rep.cabecera = H;
    rep.primeraFila = Object.fromEntries(H.map((h, i) => [h, String(r0?.o?.[h] ?? r0?.c?.[i] ?? '')]).filter(([, v]) => v !== ''));
    console.log(`· ${tienda}: ninguna fila válida. Cabecera (${H.length}): ${H.join(', ')}`);
    console.log(`· ${tienda}: primera fila con datos: ${JSON.stringify(rep.primeraFila).slice(0, 1200)}`);
  }
  // Fecha del catálogo: la más nueva de las filas si el catálogo trae fecha; si no, la del archivo.
  rep.fechaCatalogo = maxAct || fuente.fechaArchivo;
  rep.fechaCatalogoOrigen = maxAct ? 'last_updated más reciente del catálogo' : 'fecha del archivo descargado (el feed no trae fecha por fila)';
  return { rep, planes: [...planes.values()], fuentes };
}

// ── principal ─────────────────────────────────────────────────────────────────
const leerJSON = (f, def) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return def; } };
const previo = leerJSON(F_PLANES, { tiendas: {}, planes: [], fuentes: {} });
const reportePrevio = leerJSON(F_REPORTE, { tiendas: {} });

const resultado = { generado: new Date().toISOString(), tiendas: {}, planes: [], fuentes: {} };
const reporte = { generado: resultado.generado, tiendas: {}, pendientes: [] };
let algo = false;

for (const tienda of Object.keys(ADAPTADORES)) {
  let fuente = null;
  try { fuente = await leerFuente(args[tienda], ADAPTADORES[tienda].env, tienda); }
  catch (e) { console.error(`✗ ${tienda}: ${e.message}`); }
  const anterior = previo.planes.filter((p) => p.t === tienda);
  if (!fuente) {
    // Sin catálogo en esta corrida: se conserva lo anterior tal cual.
    resultado.tiendas[tienda] = previo.tiendas[tienda] || null;
    resultado.planes.push(...anterior);
    for (const p of anterior) if (previo.fuentes[p.id]) resultado.fuentes[p.id] = previo.fuentes[p.id];
    reporte.tiendas[tienda] = reportePrevio.tiendas[tienda] ? { ...reportePrevio.tiendas[tienda], estaCorrida: 'sin catálogo: se conserva la importación anterior' } : { tienda, estaCorrida: 'sin catálogo y sin importación anterior' };
    console.log(`· ${tienda}: sin catálogo en esta corrida (${anterior.length} planes anteriores conservados)`);
    continue;
  }
  algo = true;
  const { rep, planes, fuentes } = importar(tienda, fuente);
  // Freno: un feed cortado no vacía el apartado.
  // Lo omitido por configuración (sin tracking) no es un feed cortado: no cuenta para el freno.
  const porConfig = rep.omitidas.sin_tracking?.n || 0;
  if (!FORZAR && anterior.length >= 20 && planes.length + porConfig < anterior.length / 2) {
    rep.frenado = `solo ${planes.length} planes válidos contra ${anterior.length} de la corrida anterior: no se escribe esta tienda (usa --forzar si es a propósito)`;
    console.error(`✗ ${tienda}: ${rep.frenado}`);
    resultado.tiendas[tienda] = previo.tiendas[tienda] || null;
    resultado.planes.push(...anterior);
    for (const p of anterior) if (previo.fuentes[p.id]) resultado.fuentes[p.id] = previo.fuentes[p.id];
  } else {
    resultado.tiendas[tienda] = { nombre: TIENDAS[tienda].nombre, fechaCatalogo: rep.fechaCatalogo, fechaCatalogoOrigen: rep.fechaCatalogoOrigen, importado: resultado.generado, planes: planes.length, monedas: rep.monedas };
    resultado.planes.push(...planes);
    Object.assign(resultado.fuentes, fuentes);
  }
  reporte.tiendas[tienda] = rep;
  const om = Object.entries(rep.omitidas).map(([k, v]) => `${v.n} ${k}`).join(', ');
  console.log(`· ${tienda}: ${rep.leidas} filas · ${rep.validas} válidas · ${om || '0 omitidas'} · ${rep.errores.length} errores · ${rep.avisos.length} avisos · ${rep.duplicados.length} duplicados${rep.auditadasSinTracking ? ` · ${rep.auditadasSinTracking} se publicarían con tracking` : ''} · monedas ${JSON.stringify(rep.monedas)} · catálogo ${rep.fechaCatalogo}`);
}

for (const [id, t] of Object.entries(TIENDAS)) {
  if (t.vertical !== 'esim') continue;
  if (t.afiliacion === 'awin' && t.tracking?.modo === 'deeplink' && !t.advertiserId)
    reporte.pendientes.push(`${t.nombre}: falta advertiserId (awinmid) en scripts/tiendas.js; sin él no se publica ningún plan suyo`);
}
if (!TIENDAS.simbye.logo || !TIENDAS.wanderly.logo) reporte.pendientes.push('Logos oficiales de los proveedores: no hay archivo en el repo; la tarjeta pinta el nombre en texto');

if (!algo) { console.log('No se pasó ningún catálogo (--simbye / --wanderly o sus variables de entorno): nada que importar.'); process.exit(0); }

// Ningún plan sale sin un enlace rastreado VÁLIDO con la configuración de HOY (también los que se
// conservaron de una corrida anterior: si cambia el advertiserId, sus enlaces viejos ya no valen).
{
  const antes = resultado.planes.length;
  resultado.planes = resultado.planes.filter((p) => esEnlaceAwinDe(p.t, p.link));
  for (const id of Object.keys(resultado.fuentes)) if (!resultado.planes.some((p) => p.id === id)) delete resultado.fuentes[id];
  if (resultado.planes.length < antes) console.log(`· ${antes - resultado.planes.length} planes conservados quedaron fuera: su enlace no es de Awin con la configuración actual`);
  for (const [k, v] of Object.entries(resultado.tiendas)) if (v) v.planes = resultado.planes.filter((p) => p.t === k).length;
}

// ── histórico: solo puntos de cambio, desde hoy ────────────────────────────────
const hist = leerJSON(F_HIST, { nota: 'Puntos de cambio de precio por plan (tienda:sku), en la moneda original del catálogo. Empieza el día de la primera importación: no hay precios pasados simulados.', planes: {} });
for (const p of resultado.planes) {
  const serie = hist.planes[p.id] || (hist.planes[p.id] = []);
  const ult = serie[serie.length - 1];
  if (!ult || ult[1] !== p.precio || ult[2] !== p.mon) serie.push([HOY, p.precio, p.mon]);
}

// ── índice y archivos por país ─────────────────────────────────────────────────
const SEGS = ['total', 'diario', 'ilimitado', 'numero', 'gratis'];
const porPais = {};
for (const p of resultado.planes) for (const c of p.paises) (porPais[c] || (porPais[c] = [])).push(p);
const publico = (p) => { const { ...x } = p; return x; };
const destinos = {};
for (const [cc, lista] of Object.entries(porPais)) {
  const d = { n: lista.length, propios: lista.filter((p) => p.cob === 'pais').length, t: {}, seg: {} };
  for (const p of lista) { d.t[p.t] = (d.t[p.t] || 0) + 1; d.seg[p.seg] = (d.seg[p.seg] || 0) + 1; }
  // «desde», por tienda y en SU moneda (nunca se suman monedas): solo planes de pago con datos totales.
  d.desde = {};
  for (const p of lista) if (p.seg === 'total' && p.precio > 0) { const k = p.t; if (!d.desde[k] || p.precio < d.desde[k].precio) d.desde[k] = { precio: p.precio, mon: p.mon }; }
  destinos[cc] = d;
}
const indice = {
  generado: resultado.generado,
  nota: 'Precios en la moneda original de cada proveedor. Disponibilidad: el catálogo no la confirma; se revisa en el sitio del proveedor.',
  tiendas: Object.fromEntries(Object.entries(resultado.tiendas).filter(([, v]) => v)),
  segmentos: SEGS,
  destinos,
};

console.log(`\n${resultado.planes.length} planes publicables · ${Object.keys(destinos).length} destinos`);
if (reporte.pendientes.length) console.log('Pendiente:\n  - ' + reporte.pendientes.join('\n  - '));
if (DRY) { console.log('\n(dry-run: no se escribió nada)'); process.exit(0); }

mkdirSync(DIR_PRIV, { recursive: true });
mkdirSync(join(DIR_PUB, 'planes'), { recursive: true });
// Una línea por plan y por fuente: el archivo se reescribe en cada corrida y así el diff del
// commit diario enseña solo los planes que cambiaron (con sangría eran 7.9 MB por corrida).
const lineas = (o) => Object.entries(o).map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',\n');
writeFileSync(F_PLANES, '{"generado":' + JSON.stringify(resultado.generado) + ',\n"tiendas":' + JSON.stringify(resultado.tiendas)
  + ',\n"planes":[\n' + resultado.planes.map((x) => JSON.stringify(x)).join(',\n') + '\n],\n"fuentes":{\n' + lineas(resultado.fuentes) + '\n}}\n');
writeFileSync(F_REPORTE, JSON.stringify(reporte, null, 1) + '\n');
writeFileSync(F_HIST, JSON.stringify(hist) + '\n');
writeFileSync(join(DIR_PUB, 'destinos.json'), JSON.stringify(indice) + '\n');
const vivos = new Set();
for (const [cc, lista] of Object.entries(porPais)) {
  const f = `${cc}.json`; vivos.add(f);
  const orden = [...lista].sort((a, b) => SEGS.indexOf(a.seg) - SEGS.indexOf(b.seg) || a.precio - b.precio);
  writeFileSync(join(DIR_PUB, 'planes', f), JSON.stringify({ cc, generado: resultado.generado, planes: orden.map(publico) }) + '\n');
}
// un país que ya no tiene planes no se queda con un archivo viejo
for (const f of readdirSync(join(DIR_PUB, 'planes'))) if (f.endsWith('.json') && !vivos.has(f)) unlinkSync(join(DIR_PUB, 'planes', f));
console.log('✓ escrito: scripts/esim/{planes,esim-report,historico-esim}.json · assets/data/esim/destinos.json · assets/data/esim/planes/*.json');
