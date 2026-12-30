#!/usr/bin/env node
/**
 * generar-top-celulares.mjs — arma /guias/celulares/mejores-celulares-mexico/: los 50 celulares
 * con mejor nota Compáralo al precio de hoy.
 *
 *   node scripts/generar-top-celulares.mjs [--dry-run]
 *
 * La nota es 60 % características y 40 % precio de hoy. Las características salen de
 * scripts/notas-celulares.json (investigadas a mano, con fuentes) y NO cambian con el precio.
 * El precio sale de merged-admin.json y el habitual, de `cl-min30` del listado (mediana de 30 días).
 * La recta del precio esperado (`recta`) va fija a propósito: si se recalculara cada día, la nota
 * de un teléfono se movería porque cambió el precio de otro.
 *
 * Requisitos para entrar: datos completos (si falta uno no está en el JSON), nota de 7 o más, en
 * venta y con precio leído de su enlace en los últimos 7 días. Una versión por modelo: la mejor.
 * La página se reescribe entera: no se edita a mano. Encabezado y pie los pone sync-site.js.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(import.meta.dirname, '..');
const DRY = process.argv.includes('--dry-run');
/** En false la página lleva noindex: versión de prueba, sin sitemap ni enlaces. */
const INDEXAR = true;
const RUTA = '/guias/celulares/mejores-celulares-mexico/';
const URL_ = 'https://comparalo.mx' + RUTA;
const NOTA_MIN = 7, TOPE = 50, DIAS_PRECIO = 7;

const lee = (f) => readFileSync(resolve(ROOT, f), 'utf8');
const N = JSON.parse(lee('scripts/notas-celulares.json'));
const base = JSON.parse(lee('scripts/merged-admin.json'));
const DB = {}, MIN30 = {}, HIST = {};
for (const [cat, sec] of [['celulares_android', 'android'], ['celulares_iphone', 'iphone']]) {
  for (const p of base[cat]) DB[cat + ':' + p.id] = p;
  const h = lee(`celulares/${sec}/index.html`);
  const blob = (id) => JSON.parse((h.match(new RegExp(`id="${id}"[^>]*>([\\s\\S]*?)</script>`)) || [])[1] || '{}');
  for (const [k, v] of Object.entries(blob('cl-min30'))) MIN30[cat + ':' + k] = v;
  for (const [k, v] of Object.entries(blob('cl-ppag'))) HIST[cat + ':' + k] = `/precios/${sec}/${v}/`;
}

const cl = (x) => Math.max(1, Math.min(10, x));
const hoyMx = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
const dias = (f) => (Date.parse(hoyMx) - Date.parse(String(f || '1970-01-01').slice(0, 10))) / 864e5;

/* Un precio que la corrida dejó en espera porque el enlace enseña otro muy distinto: hasta que se
   confirme, ese celular no entra. Anunciar aquí una cifra y que la tienda abra con otra es justo
   lo que esta página no puede permitirse. */
const ENESPERA = new Set();
try {
  const rep = JSON.parse(lee('scripts/precios-link-report.json')).productos;
  for (const x of Array.isArray(rep) ? rep : Object.values(rep)) {
    const k = x.categoria + ':' + x.id, p = DB[k];
    if (p && x.precioEnLink > 0 && Math.abs(x.precioEnLink / p.precioML - 1) > 0.25) ENESPERA.add(k);
  }
} catch { /* sin reporte no hay nada en espera */ }

/* Las tiendas donde se vende HOY, de la más barata a la más cara. La nota usa el precio más bajo.
   HONOR vive en `ofertas[]` y solo cuenta «disponible»: agotado no es una opción. */
const tiendasDe = (p, k) => {
  const t = [];
  if (!p.pausaML && p.linkML && p.precioML > 0 && dias(p._precioLinkFecha) <= DIAS_PRECIO && !ENESPERA.has(k)) t.push({ t: 'ml', p: p.precioML, l: p.linkML });
  for (const o of p.ofertas || []) if (o.tienda === 'honor' && o.estado === 'disponible' && o.link && o.precio > 0 && dias(o.fecha) <= DIAS_PRECIO) t.push({ t: 'honor', p: o.precio, l: o.link });
  return t.sort((a, b) => a.p - b.p);
};
let FHONOR = {};
try { FHONOR = JSON.parse(lee('scripts/honor-fichas.json')); FHONOR = FHONOR.fichas || FHONOR; } catch { /* sin fichas de HONOR la ficha técnica sale con lo de la nota */ }

const cand = [];
for (const v of N.versiones) {
  const k = v.cat + ':' + v.id, p = DB[k];
  if (!p || p.activo === false || p._eliminado || p._publicar === false) continue;
  const ti = tiendasDe(p, k);
  if (!ti.length) continue;
  /* La ficha y la nota tienen que decir lo mismo: si alguien cambia una y no la otra, se avisa. */
  const mp = parseFloat(p.especs?.cam), ram = parseFloat(p.especs?.ram);
  if (mp && Math.abs(mp - N.modelos[v.modelo].cam.mp) >= 1) console.log(`::warning::${v.id}: la ficha dice ${mp} MP y la nota ${N.modelos[v.modelo].cam.mp} MP`);
  if (ram && v.ram && ram !== v.ram) console.log(`::warning::${v.id}: la ficha dice ${ram} GB de RAM y la nota ${v.ram}`);
  const pr = ti[0].p, esp = Math.exp(N.recta.A + N.recta.B * v.q);
  /* Un habitual a más del doble o a menos de la mitad no es una rebaja: casi siempre es otra
     publicación u otro dato mal leído. Se califica como precio normal. */
  const h = MIN30[k]?.[4], hab = h && pr / h > 0.5 && pr / h < 2 ? h : null;
  const valor = cl(7 - 6 * Math.log(pr / esp)), momento = hab ? cl(7 - 20 * (pr / hab - 1)) : 7;
  cand.push({ ...v, k, p, ti, ml: ti.find((t) => t.t === 'ml'), pr, esp, hab, hoy: (25 * valor + 15 * momento) / 40, nota: 0.6 * v.q + 0.25 * valor + 0.15 * momento, m: N.modelos[v.modelo] });
}
cand.sort((a, b) => b.nota - a.nota || a.pr - b.pr);
const vistos = new Set(), todos = cand.filter((c) => !vistos.has(c.modelo) && vistos.add(c.modelo));
/* Se compara la nota como se enseña (un decimal), para que nadie vea un 7.0 fuera de la lista. */
const top = todos.filter((c) => +c.nota.toFixed(1) >= NOTA_MIN).slice(0, TOPE);
const barVistos = new Set();
const baratos = cand.filter((c) => c.pr <= 5000 && !barVistos.has(c.modelo) && barVistos.add(c.modelo)).slice(0, 3);
if (top.length < 20) { console.error(`Solo ${top.length} celulares cumplen: no se escribe nada.`); console.log('::error::Top de celulares sin actualizar: casi ningún celular cumple los requisitos.'); process.exit(1); }

/* ── Textos ─────────────────────────────────────────── */
const E = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const M = (n) => '$' + Math.round(n).toLocaleString('en-US');
const F = (n) => (n == null ? '—' : n.toFixed(1));
const cap = (gb) => (gb >= 1024 ? gb / 1024 + ' TB' : gb + ' GB');
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\+/g, '-plus').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const K = { camara: ['Cámara', 14], chip: ['Procesador', 14], pantalla: ['Pantalla', 8], bateria: ['Batería y carga', 8], alm: ['Almacenamiento', 6], respaldo: ['Respaldo', 4], ram: ['RAM', 4], op: ['Opiniones y ventas', 2] };
const DICE = { camara: 'la cámara', chip: 'el procesador', pantalla: 'la pantalla', bateria: 'la batería y la carga', alm: 'el almacenamiento', respaldo: 'el respaldo de la marca', ram: 'la memoria RAM' };
const media = Object.fromEntries(Object.keys(DICE).map((k) => { const x = top.map((c) => c.s[k]).filter((v) => v != null); return [k, x.reduce((a, b) => a + b, 0) / x.length]; }));
const conviene = (c) => {
  const o = Object.keys(DICE).filter((k) => c.s[k] != null).map((k) => [k, (c.s[k] - media[k]) * Math.sqrt(K[k][1])]).sort((a, b) => b[1] - a[1]);
  const mas = o.filter((x) => x[1] > 0 && c.s[x[0]] >= 7).slice(0, 2).map((x) => DICE[x[0]]), peor = o.at(-1);
  const r = c.pr / c.esp;
  const precio = r < 0.88 ? 'Cuesta menos que otros con características parecidas.' : r > 1.15 ? 'Cuesta más que otros con características parecidas.' : 'Su precio va de acuerdo con lo que ofrece.';
  return (mas.length ? `Destaca por ${mas.join(' y ')}. ` : 'Es parejo, sin un punto que sobresalga. ') + (peor[1] < -0.5 ? `Lo más flojo frente al resto de la lista: ${DICE[peor[0]]}. ` : '') + precio;
};
const RES = { hd: 'HD', fhd: 'Full HD+', k15: '1.5K', qhd: 'QHD+' };
const VID = { '8k': '8K', '4k60': '4K a 60 cuadros', '4k30': '4K a 30 cuadros', 1080: 'hasta 1080p o 1440p' };
/* `data-cmx-pl` es el precio de Mercado Libre: si hoy la más barata es otra tienda, la cifra va suelta. */
const pl = (c) => (c.ti[0].t === 'ml' ? `<span data-cmx-pl="${c.k}" data-cmx-inline>${M(c.pr)}</span>` : M(c.pr));
const HONOR_IC = '<img src="/assets/img/tiendas/honor.svg" alt="HONOR" width="74" height="14">';
const ML_IC = '<img class="tc-mi" src="/logomercado-ic.png" alt="" width="30" height="21">', IR = '<span aria-hidden="true">↗</span>';
const boton = (c, sec) => c.ti.map((t, i) => {
  const d = `data-n="${E(c.modelo)}" data-v="${t.p}" data-sec="${sec}" href="${E(t.l)}" target="_blank" rel="nofollow sponsored noopener"`;
  const otra = i ? `<small>${t.t === 'honor' ? 'En HONOR' : 'En Mercado Libre'}: ${M(t.p)}</small>` : '';
  return otra + (t.t === 'honor' ? `<a class="tc-ml tc-honor" ${d}>Ver en ${HONOR_IC}${IR}</a>` : `<a class="tc-ml" data-cmx-prod="${c.k}" ${d}>${ML_IC}Ver en Mercado Libre${IR}</a>`);
}).join('');
/* Las otras capacidades del mismo modelo que también tienen nota y precio de hoy: la mejor de cada una. */
const otras = (c) => { const ya = new Set([c.gb]); return cand.filter((x) => x.modelo === c.modelo && !ya.has(x.gb) && ya.add(x.gb)).sort((x, y) => x.gb - y.gb); };
const versiones = (c, sec) => otras(c).map((o) => {
  const t = o.ti[0], h = t.t === 'honor';
  return `<p class="tc-o" data-g="${o.gb}" data-p="${o.pr}" data-n="${F(o.nota)}"><span>También en <b>${cap(o.gb)}</b>: ${pl(o)} · nota ${F(o.nota)}</span> <a class="tc-ml tc-mini${h ? ' tc-honor' : ''}"${h ? '' : ` data-cmx-prod="${o.k}"`} data-n="${E(o.modelo + ' ' + cap(o.gb))}" data-v="${t.p}" data-sec="${sec}" href="${E(t.l)}" target="_blank" rel="nofollow sponsored noopener" aria-label="Ver ${E(o.modelo)} de ${cap(o.gb)} en ${h ? 'HONOR' : 'Mercado Libre'}">${h ? HONOR_IC : ML_IC}Ver ${IR}</a></p>`;
}).join('');
const alt = (c) => E(`${c.modelo} de ${cap(c.gb)}`);
/* La foto original pesa más de 100 KB; la terminación -V es la misma en 320 px. */
const chica = (u) => (/mlstatic\.com/.test(u) ? u.replace(/_2X_/, '_').replace(/-[FO](?=[-.][^/]*$)/, '-V') : u);
const foto = (c) => (c.p.imagen ? `<img src="${E(chica(c.p.imagen))}" alt="${alt(c)}" width="120" height="120" loading="lazy" referrerpolicy="no-referrer">` : '');

const detalle = (c) => {
  const { cam, bat, scr } = c.m;
  const filas = Object.keys(K).map((k) => `<li><span>${K[k][0]}</span><i><b style="width:${(c.s[k] || 0) * 10}%"></b></i><span>${F(c.s[k])}</span></li>`).join('');
  const d = [
    ['Cámara', `${cam.mp} MP, ${cam.ois ? 'con' : 'sin'} estabilización óptica, sensor de 1/${cam.sensor} de pulgada${cam.zoom > 1 ? `, acercamiento óptico de ${cam.zoom}x` : ''}${cam.uw ? `, ultra gran angular de ${cam.uw} MP` : ''}${VID[cam.video] ? `, video ${VID[cam.video]}` : ''}.`],
    ['Pantalla', `${scr.oled ? 'OLED' : 'LCD'}, ${scr.hz} Hz, ${RES[scr.res]}.`],
    ['Batería', [bat.h && `${bat.h} horas por carga en la prueba europea`, bat.cic && `${bat.cic.toLocaleString('en-US')} cargas de vida útil`, bat.mah && `${bat.mah.toLocaleString('en-US')} mAh`].filter(Boolean).join(', ') + '.'],
    ['Carga', bat.ct || (bat.w ? `Carga de ${bat.w} W` : '')],
    ['Actualizaciones', c.m.respaldo || 'La marca no publica cuántos años.'],
  ].filter((x) => x[1]).map(([a, b]) => `<div><dt>${a}</dt><dd>${E(b)}</dd></div>`).join('');
  return `<details class="tc-d"><summary>Ficha técnica y por qué tiene esta nota</summary><div class="tc-dg"><ul class="tc-b">${filas}</ul><dl>${d}</dl></div>
<p>${c.hab ? `Precio habitual de los últimos 30 días: ${M(c.hab)}. ` : 'Aún no tenemos 30 días de historial de este precio, así que cuenta como normal. '}${c.ti.length > 1 ? 'El historial es el de Mercado Libre. ' : ''}${HIST[c.k] ? `<a href="${HIST[c.k]}">Ver su historial de precio</a>.` : ''}</p>
<p class="tc-f">Fuentes: ${c.m.fuentes.map((s) => `<a href="${E(s.u)}" target="_blank" rel="noopener nofollow">${E(s.t)}</a>`).join(' · ')}</p></details>`;
};
/* El historial y los avisos salen del precio de Mercado Libre: en lo que solo vende HONOR no hay
   de dónde cumplirlos, así que esos botones no se ofrecen. */
const LOGO = '<img src="/logopng.png" alt="" width="34" height="34">';
const BAJA = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 7 9.5 13.5 13.5 9.5 21 17"/><polyline points="21 11 21 17 15 17"/></svg>';
const acciones = (c) => `<button type="button" class="tc-cb" data-cmp="${slug(c.modelo)}" aria-pressed="false">${LOGO}<span>Compáralo</span></button>`
  + (c.ml ? `<button type="button" data-hist="${slug(c.modelo)}">Historial de precio</button><button type="button" data-aviso="${slug(c.modelo)}" aria-pressed="false">${BAJA}<span>Recibir aviso si baja</span></button>` : '');
const tarjeta = (c, i, sec) => `<li class="tc-c" id="${i ? '' : 'b-'}${slug(c.modelo)}" data-m="${E(c.m.marca)}" data-p="${c.pr}" data-t="${c.ti.map((t) => t.t).join(' ')}" data-g="${c.gb}" data-n="${c.nota.toFixed(3)}" data-q="${c.q}" data-c="${c.s.camara}" data-b="${c.s.bateria}">
<div class="tc-r">${i ? `<span class="tc-pos">${i}</span>` : ''}<a href="#ficha=${slug(c.modelo)}" tabindex="-1" aria-hidden="true">${foto(c)}</a></div>
<div class="tc-i"><h3><a href="#ficha=${slug(c.modelo)}">${E(c.modelo)}</a></h3><p class="tc-v">${cap(c.gb)}${c.ram ? ` · ${c.ram} GB de RAM` : ''} · ${E(c.m.chip)}${c.m.plegable ? ' · Plegable' : ''}</p>
<p>${conviene(c)}</p>${c.importado ? '<p class="tc-w">Es una versión importada: confirma garantía y bandas con el vendedor.</p>' : ''}${i ? versiones(c, sec) : ''}</div>
<div class="tc-s"><div class="tc-n"><b>${F(c.nota)}</b><span>Nota</span></div><div><b>${F(c.q)}</b><span>Características</span></div><div><b>${F(c.hoy)}</b><span>Precio de hoy</span></div></div>
<div class="tc-k"><strong>${pl(c)}</strong><small>${estado(c)}</small>${boton(c, sec)}</div>
<div class="tc-a">${acciones(c)}</div>
${detalle(c)}</li>`;

/* Cómo está el precio de hoy frente a sus últimos 30 días. */
const estado = (c) => {
  if (!c.ml) return 'Precio de la tienda oficial';
  const [min, , n] = MIN30[c.k] || [];
  if (!c.hab || !(n >= 14)) return 'Aún sin historial suficiente';
  const dif = Math.round((c.pr / c.hab - 1) * 100);
  if (c.pr <= min && dif <= -3) return `Su precio más bajo en 30 días (${-dif}% menos que lo habitual)`;
  if (dif <= -3) return `${-dif}% menos que lo habitual`;
  if (dif >= 3) return `${dif}% más que lo habitual`;
  return 'Su precio habitual';
};
const mejor = (f, filtro = () => true) => top.filter(filtro).sort((a, b) => f(b) - f(a) || b.nota - a.nota)[0];
const g = top[0], rapidas = [
  ['La mejor nota', g, `Nota ${F(g.nota)}`],
  ['La mejor cámara', mejor((c) => c.s.camara), (c) => `Cámara ${F(c.s.camara)}`],
  ['La mejor batería y carga', mejor((c) => c.s.bateria), (c) => `Batería ${F(c.s.bateria)}`],
  ['El mejor hasta $10,000', mejor((c) => c.nota, (c) => c.pr <= 10000), (c) => `Nota ${F(c.nota)}`],
  ['El iPhone mejor calificado', mejor((c) => c.nota, (c) => c.m.marca === 'Apple'), (c) => `Nota ${F(c.nota)}`],
].filter((x) => x[1]).map(([t, c, d]) => `<li><a href="#ficha=${slug(c.modelo)}" tabindex="-1" aria-hidden="true">${foto(c)}</a><div><span>${t}</span><a href="#ficha=${slug(c.modelo)}">${E(c.modelo)}</a><small>${typeof d === 'function' ? d(c) : d} · ${pl(c)}</small></div></li>`).join('');

const [a, m, d] = hoyMx.split('-'), MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][m - 1];
const titulo = `Los ${top.length} mejores celulares en México (${MES} ${a})`;
const desc = `Los ${top.length} mejores celulares en México con nota propia: 60% características y 40% precio de hoy. Fuentes a la vista y precios de varias tiendas.`;
const nModelos = todos.length;
const faq = [
  ['¿Cuál es el mejor celular en México hoy?', `Con nuestra nota, el ${g.modelo} de ${cap(g.gb)}, con ${F(g.nota)} de 10. La nota junta características y precio de hoy, así que puede cambiar cuando cambian los precios.`],
  ['¿Por qué un celular más caro puede tener menor nota?', 'Porque 40% de la nota depende del precio. Un modelo muy completo pierde puntos si cuesta bastante más que otros con características parecidas o más de lo que costaba en los últimos 30 días.'],
  ['¿Más megapíxeles significan mejor cámara?', 'No por sí solos. Por eso no damos puntos por megapíxeles: calificamos el tamaño del sensor, la estabilización óptica, el acercamiento óptico, el ultra gran angular y el video.'],
  ['¿Puedo saber cuándo baja de precio?', 'Sí. Toca «Recibir aviso si baja» en el celular que te interesa y elige correo o notificación en tu teléfono. También puedes abrir su historial de los últimos 30 días. Está en los modelos que se venden en Mercado Libre.'],
  ['¿En qué tiendas revisan el precio?', 'En Mercado Libre y en la tienda oficial de HONOR. Si un celular está en las dos, calificamos con el precio más bajo y te mostramos ambos.'],
  ['¿Las marcas pagan por aparecer?', 'No. Ganamos una comisión si compras desde nuestros enlaces, pero la comisión no entra en la nota ni cambia el orden.'],
];
const ld = { '@context': 'https://schema.org', '@graph': [
  { '@type': 'Article', headline: titulo, description: desc, image: 'https://comparalo.mx/fotos/og/celulares-og.jpg', inLanguage: 'es-MX', datePublished: '2026-12-27', dateModified: hoyMx, author: { '@type': 'Organization', name: 'comparalo.mx', url: 'https://comparalo.mx/' }, publisher: { '@type': 'Organization', name: 'comparalo.mx', url: 'https://comparalo.mx/' }, mainEntityOfPage: URL_ },
  { '@type': 'BreadcrumbList', itemListElement: [['Inicio', '/'], ['Celulares', '/celulares/'], ['Mejores celulares en México', RUTA]].map(([name, u], i) => ({ '@type': 'ListItem', position: i + 1, name, item: 'https://comparalo.mx' + u })) },
  { '@type': 'ItemList', name: titulo, numberOfItems: top.length, itemListElement: top.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.modelo, url: `${URL_}#${slug(c.modelo)}` })) },
  { '@type': 'FAQPage', mainEntity: faq.map(([q, r]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: r } })) },
] };
/* Lo que la ficha técnica agrega a la nota: datos del anuncio de Mercado Libre o de la ficha oficial
   de HONOR. Solo lo que viene escrito y es verosímil (un vendedor puede poner 15 cm de grosor). */
const extra = (c) => {
  const e = c.p.especs || {}; let a = c.p._mlAtributos || {}; const ho = FHONOR['celulares_android:' + c.id]?.atributos || FHONOR[c.id]?.atributos || null;
  const h = (re) => { const x = ho && Object.entries(ho).find(([k]) => re.test(k)); return x ? String(x[1]).trim() : ''; };
  const num = (v, x, y) => { const n = parseFloat(String(v || '').replace(',', '.')); return n >= x && n <= y ? n : null; };
  const f = [], pon = (t, v) => { if (v) f.push([t, String(v)]); };
  const pulg = num(e.pantalla, 4, 9) || num(h(/^Pantalla · Tamaño/), 4, 9);
  /* El cuerpo de un teléfono mide un poco más que su pantalla. Si no, el vendedor copió la ficha de
     otro modelo (el iPhone 18 Pro Max traía las del 18 Pro): sus medidas, peso y resolución no valen. */
  const cm = (k, x, y) => num(h(new RegExp('Peso · ' + k)) ? parseFloat(h(new RegExp('Peso · ' + k)).replace(',', '.')) / 10 : / cm$/.test(a[k === 'Base' ? 'Ancho' : k] || '') && a[k === 'Base' ? 'Ancho' : k], x, y);
  const al = cm('Altura', 13, 18), an = cm('Base', 6, 16), diag = al && an && pulg ? Math.hypot(al, an) / (pulg * 2.54) : null;
  const pf = num(h(/Peso · Profundidad/) || (/ mm$/.test(a.Profundidad || '') && a.Profundidad), 4, 13);
  if (diag && (diag < 1 || diag > 1.1) && !c.m.plegable && !ho) a = {};
  const res = (h(/^Pantalla · Resolución/) || a['Resolución de la pantalla'] || '').match(/(\d{3,4})\D+(\d{3,4})/);
  pon('Tamaño de pantalla', pulg && `${pulg} pulgadas`);
  pon('Resolución', res && `${Math.max(res[1], res[2])} × ${Math.min(res[1], res[2])} píxeles`);
  const fr = num(h(/^Cámara frontal · Cámara frontal/) || a['Resolución de la cámara frontal principal'], 2, 100);
  pon('Cámara frontal', fr && `${fr} MP`);
  const peso = num((h(/Peso · Peso/).match(/(\d{3}(?:[.,]\d+)?) ?g/) || [])[1] || (/ g$/.test(a.Peso || '') && a.Peso), 120, 320);
  pon('Peso', peso && `${peso} g`);
  pon('Medidas', diag >= 1 && diag <= 1.1 && pf && `${+al.toFixed(2)} × ${+an.toFixed(2)} cm, ${+pf.toFixed(1)} mm de grosor`);
  const red = h(/^Red · Internet/) || a['Red móvil'] || '';
  pon('Red', /5G/.test(red) ? '5G' : /4G/.test(red) ? '4G' : '');
  const nfc = h(/NFC/);
  pon('NFC (pagos sin contacto)', nfc ? (/^no/i.test(nfc) ? 'No' : 'Sí') : a['Con NFC'] || e.nfc);
  pon('eSIM', a['Con eSIM']);
  pon('Resistencia al agua y polvo', (a['Clasificación IP'] || '').split(/\s*(?:&|\/| e )\s*/).join(', ').replace(/, ([^,]+)$/, ' y $1'));
  pon('Color', String(e.color || '').replace(/\.$/, ''));
  return { x: f, xf: ho ? (c.p._mlAtributos ? 'Ficha oficial de HONOR México y anuncio en Mercado Libre.' : 'Ficha oficial de HONOR México.') : 'Datos del anuncio en Mercado Libre.' };
};
/* De cada foto de ML viaja solo su clave: el navegador pide el tamaño que le toca. */
const fotos = (c) => { const v = [c.p.imagen, ...(c.p._mlFotos || [])].filter(Boolean).map((u) => (u.match(/mlstatic\.com\/D_NQ_NP_(?:2X_)?(\d+-ML[A-Z]\d+_\d+)-/) || [])[1] || u); return [...new Set(v)].slice(0, 8); };
/* Lo que usan la ficha, el comparador, el historial y los avisos. */
const enHonor = todos.filter((c) => c.ti.some((t) => t.t === 'honor')), masHonor = enHonor.filter((c) => !top.includes(c) && !baratos.some((b) => b.modelo === c.modelo));
const conFicha = new Set([...top, ...baratos, ...masHonor]);
const datos = [...top.map((c) => [c, 1]), ...todos.filter((c) => !top.includes(c)).map((c) => [baratos.find((b) => b.modelo === c.modelo) || c, 0])].map(([c, t]) => {
  const { cam, scr, bat } = c.m, r1 = (x) => Math.round(x * 100) / 100;
  return { i: slug(c.modelo), t, n: c.modelo, c: c.cat, v: c.id, gb: cap(c.gb), l: c.ml?.l || '', pm: c.ml?.p || 0, ti: c.ti, ...(conFicha.has(c) ? { f: fotos(c), ...extra(c) } : {}), g: c.p.imagen ? chica(c.p.imagen) : '', p: c.pr, n2: +F(c.nota), q: r1(c.q), h: r1(c.hoy), e: estado(c), s: c.s, d: {
    camara: `${cam.mp} MP, ${cam.ois ? 'con' : 'sin'} estabilización óptica${cam.zoom > 1 ? `, acercamiento de ${cam.zoom}x` : ''}${VID[cam.video] ? `, video ${VID[cam.video]}` : ''}`,
    chip: c.m.chip, pantalla: `${c.p.especs?.pantalla ? c.p.especs.pantalla.replace(/\s*"/, ' pulgadas') + ', ' : ''}${scr.oled ? 'OLED' : 'LCD'}, ${scr.hz} Hz, ${RES[scr.res]}`,
    bateria: [bat.h && `${bat.h} horas por carga`, bat.mah && `${bat.mah.toLocaleString('en-US')} mAh`, bat.w && `carga de ${bat.w} W`].filter(Boolean).join(', '),
    alm: cap(c.gb), ram: c.ram ? c.ram + ' GB' : 'La marca no la publica', respaldo: c.importado ? 'Versión importada: confirma la garantía' : c.m.respaldo || 'Sin años de actualizaciones publicados' } };
});
const marcas = [...new Set(top.map((c) => c.m.marca))].sort();
/* Lo que sync-site.js escribe entre marcadores se conserva de la versión anterior. */
const dest = resolve(ROOT, '.' + RUTA + 'index.html'), viejo = existsSync(dest) ? readFileSync(dest, 'utf8') : '';
const ref = lee('guias/celulares/mejores-celulares-calidad-precio/index.html');
const zona = (n) => { const r = new RegExp(`<!-- ${n}:start -->[\\s\\S]*?<!-- ${n}:end -->`); return (viejo.match(r) || [`<!-- ${n}:start --><!-- ${n}:end -->`])[0]; };
const gaLocal = ref.match(/<script>\(function\(\)\{try\{var s=null[\s\S]*?<\/script>/)[0];
const iconos = ref.match(/<link rel="icon"[^\n]*\n<link rel="icon"[^\n]*/)[0];

const gbs = [...new Set(top.flatMap((c) => [c.gb, ...otras(c).map((o) => o.gb)]))].sort((x, y) => x - y);
const radios = (n, l) => l.map(([v, t], i) => `<label><input type="radio" name="${n}" value="${v}"${i ? '' : ' checked'}>${t}</label>`).join('');

const html = `<!DOCTYPE html>
<html lang="es-MX">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${titulo}</title>
<meta name="description" content="${desc}">
<link rel="canonical" href="${URL_}">
<meta name="robots" content="${INDEXAR ? 'index, follow' : 'noindex, nofollow'}">
<meta property="og:type" content="article">
<meta property="og:url" content="${URL_}">
<meta property="og:title" content="${titulo}">
<meta property="og:description" content="${desc}">
<meta property="og:image" content="https://comparalo.mx/fotos/og/celulares-og.jpg">
<meta property="og:locale" content="es_MX">
<meta property="og:site_name" content="comparalo.mx">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
${iconos}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Asap:wght@300..900&display=swap" rel="stylesheet">
${gaLocal}
<script async src="https://www.googletagmanager.com/gtag/js?id=G-9TKZ4ER13X"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-9TKZ4ER13X');</script>
<script src="/assets/js/analytics.js" defer></script>
<link rel="stylesheet" href="/assets/css/cmx-site.css">
<link rel="stylesheet" href="/assets/css/cmx-list.css">
<link rel="stylesheet" href="/assets/css/cmx-top.css">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/assets/img/app/apple-touch-icon.png">
<meta name="theme-color" content="#006847">
</head>
<body class="tc" data-guide-id="mejores-celulares-mexico" data-category="celulares">
${zona('cmx-header')}
${zona('cmx-bc')}
<main class="tc-main">
<header>
<h1>Los ${top.length} mejores celulares en México</h1>
<p class="tc-lead">Calificamos ${nModelos} modelos que se venden hoy en varias tiendas. La nota junta lo que ofrece cada celular con lo que cuesta hoy, así que el orden cambia cuando cambian los precios.${enHonor.length ? ' También puedes ver los que vende la <a href="#hon">tienda oficial de HONOR</a>.' : ''}</p>
<p class="tc-meta">Precios del ${+d} de ${MES} de ${a}. Si compras desde nuestros enlaces ganamos una comisión, sin costo extra para ti y sin que cambie la nota. <a href="#como">Cómo calificamos</a></p>
</header>
<section aria-labelledby="rap"><h2 id="rap">Respuesta rápida</h2><ul class="tc-q">${rapidas}</ul></section>
<section aria-labelledby="lista"><h2 id="lista">La lista completa</h2>
<div class="tc-lay">
<form class="tc-fil" id="tc-fil" aria-label="Filtrar celulares">
<div class="tc-fh"><b>Filtrar</b><button type="button" id="tc-fx" aria-label="Cerrar filtros">×</button></div>
<fieldset><legend>Precio</legend>${radios('p', [['0-1e9', 'Todos'], ['0-8000', 'Hasta $8,000'], ['0-10000', 'Hasta $10,000'], ['0-15000', 'Hasta $15,000'], ['0-20000', 'Hasta $20,000'], ['20000.01-1e9', 'Más de $20,000']])}</fieldset>
<fieldset><legend>Capacidad</legend>${gbs.map((x) => `<label><input type="checkbox" name="g" value="${x}">${cap(x)}</label>`).join('')}</fieldset>
<fieldset><legend>Nota</legend>${radios('n', [['0-10', 'Todas'], ['8-10', 'De 8 a 10'], ['7.5-7.9', 'De 7.5 a 7.9'], ['7-7.4', 'De 7 a 7.4']])}</fieldset>
<label class="tc-fs">Marca<select name="m"><option value="">Todas</option>${marcas.map((x) => `<option>${x}</option>`).join('')}</select></label>
<label class="tc-fs">Tienda<select name="t"><option value="">Todas</option><option value="ml">Mercado Libre</option><option value="honor">HONOR</option></select></label>
<div class="tc-fp"><button type="button" class="tc-x" id="tc-fl" hidden>Quitar filtros</button><button type="button" class="tc-go" id="tc-fv">Ver ${top.length} celulares</button></div>
</form>
<div class="tc-lc">
<div class="tc-bar"><button type="button" class="tc-x" id="tc-fb" aria-expanded="false" aria-controls="tc-fil">Filtrar</button><p id="tc-cta" aria-live="polite">${top.length} celulares</p>
<label>Ordenar<select id="tc-o"><option value="n">Mejor nota</option><option value="q">Características</option><option value="c">Cámara</option><option value="b">Batería y carga</option><option value="p">Menor precio</option></select></label></div>
<ol class="tc-l" id="tc-l">
${top.map((c, i) => tarjeta(c, i + 1, 'top_celulares')).join('\n')}
</ol></div></div></section>
${baratos.length ? `<section aria-labelledby="bar"><h2 id="bar">Los mejores hasta $5,000</h2>
<p>${top.some((c) => c.pr <= 5000) ? 'Estos son los mejor calificados de su precio.' : `Ninguno llega al ${NOTA_MIN} que pedimos para entrar a la lista. Son los mejor calificados de su precio, no de los mejores de México.`}</p>
<ul class="tc-l">
${baratos.map((c) => tarjeta(c, 0, 'top_celulares_5000')).join('\n')}
</ul></section>` : ''}
${enHonor.length ? `<section aria-labelledby="hon"><h2 id="hon">En la tienda oficial de HONOR</h2>
<p>${top.some((c) => enHonor.includes(c)) ? `De la lista, HONOR vende directamente ${top.filter((c) => enHonor.includes(c)).map((c) => `<a href="#ficha=${slug(c.modelo)}">${E(c.modelo)}</a> (nota ${F(c.nota)})`).join(' y ')}. ` : ''}${masHonor.length ? `Estos también se venden ahí, pero su nota no les alcanzó para entrar a los ${top.length}.` : ''}</p>
${masHonor.length ? `<ul class="tc-l">
${masHonor.map((c) => tarjeta(c, 0, 'top_celulares_honor')).join('\n')}
</ul>` : ''}</section>` : ''}
<section id="como" aria-labelledby="como-h"><h2 id="como-h">Cómo calificamos</h2>
<p>La ponderación es nuestra. Los datos vienen de los fabricantes, del registro europeo de productos y de medios especializados. Cada celular tiene sus fuentes en su ficha técnica. No probamos los teléfonos en persona.</p>
<div class="tc-t"><table><thead><tr><th>Qué cuenta</th><th>Peso</th><th>Qué miramos</th></tr></thead><tbody>
<tr><td>Cámara</td><td>14%</td><td>Estabilización óptica, tamaño del sensor, acercamiento óptico, ultra gran angular y video. Los megapíxeles no dan puntos.</td></tr>
<tr><td>Procesador</td><td>14%</td><td>Rendimiento medido en Geekbench 6.</td></tr>
<tr><td>Pantalla</td><td>8%</td><td>Fluidez, resolución y si es OLED o LCD.</td></tr>
<tr><td>Batería y carga</td><td>8%</td><td>Horas por carga y vida útil del registro europeo, y tiempo de carga. Si el modelo no está en ese registro, usamos su capacidad.</td></tr>
<tr><td>Almacenamiento</td><td>6%</td><td>Los GB de la versión que enlazamos.</td></tr>
<tr><td>Respaldo</td><td>4%</td><td>Garantía y servicio en México, años de actualizaciones y que no infle la RAM.</td></tr>
<tr><td>RAM</td><td>4%</td><td>Solo la física. La memoria virtual no cuenta.</td></tr>
<tr><td>Opiniones y ventas</td><td>2%</td><td>Calificación y ventas en Mercado Libre, cuando las hay.</td></tr>
<tr><td>Precio de hoy</td><td>40%</td><td>25% contra otros con características parecidas y 15% contra su propio precio de los últimos 30 días. Usamos el más bajo de las tiendas que lo venden.</td></tr>
</tbody></table></div>
<p>Cuando falta un dato que no es indispensable, su peso se reparte entre los demás.</p>
<h3>Qué pedimos para entrar</h3>
<ul><li>Datos completos de cámara, procesador, pantalla, batería y carga. Otros ${N.sinNota} modelos de nuestro catálogo no tienen nota porque les falta alguno.</li><li>Nota de ${NOTA_MIN} o más.</li><li>Que se venda hoy, con precio revisado en los últimos ${DIAS_PRECIO} días.</li><li>Una sola versión por modelo: la de mejor nota.</li></ul></section>
<section aria-labelledby="faq"><h2 id="faq">Preguntas frecuentes</h2>${faq.map(([q, r]) => `<h3>${E(q)}</h3><p>${E(r)}</p>`).join('')}</section>
<section aria-labelledby="mas"><h2 id="mas">Si ya tienes un presupuesto</h2>
<ul><li><a href="/guias/celulares/celulares-menos-3000-mexico/">Celulares por menos de $3,000</a></li><li><a href="/guias/celulares/mejores-celulares-menos-5000/">Celulares por menos de $5,000</a></li><li><a href="/guias/celulares/celulares-5000-10000-mexico/">Celulares de $5,000 a $10,000</a></li><li><a href="/guias/celulares/mejores-celulares-calidad-precio/">Celulares calidad-precio</a></li><li><a href="/guias/celulares/iphone-menos-20000-mexico/">iPhone por menos de $20,000</a></li></ul><p>¿Prefieres comprar en Amazon? Mira <a href="/guias-compra/celulares-android/mejores-celulares-android-amazon/">nuestra guía de celulares Android en Amazon</a>.</p></section>
</main>
${zona('cmx-related')}
${zona('cmx-footer')}
<div class="tc-dock" id="tc-dock" role="region" aria-label="Celulares para comparar" hidden>
<ul id="tc-dock-l"></ul><select id="tc-dock-s" aria-label="Agregar otro celular"></select>
<button type="button" class="tc-go" id="tc-dock-go" disabled>${LOGO}<span>Compáralo</span></button><button type="button" class="tc-x" id="tc-dock-x">Limpiar</button>
<p id="tc-dock-m" aria-live="polite"></p></div>
<dialog class="tc-cmp" id="tc-cmp" aria-labelledby="tc-cmp-t"><div class="tc-cmp-in"><header><h2 id="tc-cmp-t">${LOGO} Compáralo</h2><button type="button" data-cierra aria-label="Cerrar la comparación">×</button></header><div id="tc-cmp-b"></div></div></dialog>
<dialog class="tc-cmp tc-fic" id="tc-fic" aria-labelledby="tc-fic-t"><div class="tc-cmp-in"><header><h2 id="tc-fic-t"></h2><button type="button" data-cierra aria-label="Cerrar la ficha">×</button></header><div id="tc-fic-b"></div></div></dialog>
<script type="application/json" id="tc-datos">${JSON.stringify(datos).replace(/</g, '\\u003c')}</script>
<script src="/assets/js/cmx-historico.js"></script>
<script src="/assets/js/cmx-alertas.js" defer></script>
<script src="/assets/js/cmx-top.js" defer></script>
<script src="/assets/js/share.js" defer></script>
<script src="/assets/js/cmx-app.js" defer></script>
<script src="/js/onboarding.js" defer></script>
<script src="/js/site-nav.js" defer></script>
</body>
</html>
`;
console.log(`Top ${top.length} de ${todos.length} modelos con precio vigente · 1.º ${g.modelo} ${F(g.nota)} · último ${top.at(-1).modelo} ${F(top.at(-1).nota)} · hasta $5,000: ${baratos.map((c) => c.modelo + ' ' + F(c.nota)).join(', ')}`);
if (!DRY) { mkdirSync(resolve(dest, '..'), { recursive: true }); writeFileSync(dest, html); }
