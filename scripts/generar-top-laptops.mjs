#!/usr/bin/env node
/**
 * generar-top-laptops.mjs — arma /guias/laptops/mejores-laptops-mexico/: las laptops con mejor nota
 * Compáralo al precio de hoy, en dos grupos que no se comparan entre sí (normales y gamer).
 *
 *   node scripts/generar-top-laptops.mjs [--dry-run]
 *
 * Mismo reparto que el top de celulares: 60 % características y 40 % precio de hoy. Las
 * características salen de scripts/notas-laptops.json (verificadas a mano, con fuentes): ahí viven
 * también las pruebas de rendimiento y la recta del precio esperado de cada grupo, que va fija para
 * que la nota de una laptop no se mueva porque cambió el precio de otra. El precio, el enlace y el
 * habitual de 30 días salen de la base y del listado, en cada corrida.
 * La página se reescribe entera: no se edita a mano. Encabezado y pie los pone sync-site.js.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(import.meta.dirname, '..');
const DRY = process.argv.includes('--dry-run');
/** En false la página lleva noindex: versión de prueba, sin sitemap ni enlaces. */
const INDEXAR = true;
const RUTA = '/guias/laptops/mejores-laptops-mexico/', URL_ = 'https://comparalo.mx' + RUTA;
/** Cuántas entran por grupo: 30 en total. Si a un grupo le faltan, el otro ocupa sus lugares. */
const TOPE = { normal: 22, gamer: 8 }, TOTAL = TOPE.normal + TOPE.gamer;
const NOTA_MIN = 7, DIAS_PRECIO = 7, MINIMO = 15;

const lee = (f) => readFileSync(resolve(ROOT, f), 'utf8');
const N = JSON.parse(lee('scripts/notas-laptops.json'));
const DB = Object.fromEntries(JSON.parse(lee('scripts/merged-admin.json')).laptops.map((p) => [String(p.id), p]));
const listado = lee('laptops/index.html');
const blob = (id) => JSON.parse((listado.match(new RegExp(`id="${id}"[^>]*>([\\s\\S]*?)</script>`)) || [])[1] || '{}');
const MIN30 = blob('cl-min30'), HIST = blob('cl-ppag');

const cl = (x) => Math.max(1, Math.min(10, x));
const hoyMx = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
const dias = (f) => (Date.parse(hoyMx) - Date.parse(String(f || '1970-01-01').slice(0, 10))) / 864e5;

/* ── Nota de características ─────────────────────────── */
/* Puntos por tramos: entre dos marcas se reparte en línea recta. */
const tramo = (x, t) => {
  if (x <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (x <= t[i][0]) { const [a, b] = t[i - 1], [c, d] = t[i]; return b + ((d - b) * (x - a)) / (c - a); }
  return t.at(-1)[1];
};
const PESOS = { normal: { cpu: 22, ram: 11, pan: 9, ssd: 8, res: 6, por: 4 }, gamer: { gpu: 22, cpu: 12, ram: 8, pan: 8, ssd: 6, res: 4 } };
const RESPALDO = { Apple: 9.5, HP: 8.5, Lenovo: 8.5, Dell: 8.5, Asus: 8.5, Alienware: 8.5, Acer: 8, MSI: 8, Huawei: 7 };
const pantalla = (m) => {
  const w = +m.res.split('x')[0];
  const b = w < 1900 ? 3.5 : w < 2300 ? 6.6 : w < 2800 ? 8.2 : 8.8;
  /* 250 nits o menos cuesta verla con luz; de 400 en adelante se agradece. Sin dato no suma ni resta. */
  const luz = m.nits ? (m.nits <= 250 ? -0.6 : m.nits >= 400 ? 0.4 : 0) : 0;
  const color = (/45%|62/.test(m.color || '') ? -0.4 : 0) - (m.panel === 'TN' ? 0.8 : 0);
  return cl(b + (/OLED/i.test(m.panel || '') ? 1.2 : 0) + (m.hz >= 165 ? 0.8 : m.hz >= 120 ? 0.5 : 0) + (/Mini-LED/i.test(m.panel || '') ? 1 : 0) + luz + color);
};
/* Una gráfica limitada a 50 W o menos rinde menos que la misma con toda su potencia. */
const GPU_BAJA = 0.88, gpuDe = (m) => N.gpu[m.gpu] * (m.gpuW && m.gpuW <= 50 ? GPU_BAJA : 1);
const partes = (m, v) => ({
  ...(m.gamer ? { gpu: tramo(gpuDe(m), [[18, 3.5], [23, 5], [25, 5.4], [31, 7], [36, 8], [42, 9], [46, 9.4], [62, 10]]) } : {}),
  cpu: tramo(N.cpu[m.cpu], [[20, 2], [33, 4.5], [44, 6.3], [52, 7.5], [60, 8.4], [70, 9.2], [81, 10]]),
  ram: tramo(v.ram, [[4, 2], [8, 5], [16, 8], [24, 9], [32, 10]]),
  ssd: tramo(v.gb, [[64, 1], [128, 2.5], [256, 5], [512, 8], [1024, 10]]),
  pan: pantalla(m), res: RESPALDO[m.marca],
  ...(m.gamer ? {} : { por: m.kg ? tramo(m.kg, [[1.2, 10], [1.5, 8.5], [1.8, 7], [2.2, 5.5], [2.6, 4]]) : null }),
});
/* Si falta el peso, su parte se reparte entre las demás. */
const calidad = (s, P) => { let a = 0, b = 0; for (const [k, w] of Object.entries(P)) if (s[k] != null) { a += w * s[k]; b += w; } return a / b; };

/* Precio en espera: el enlace enseña otro muy distinto. Hasta confirmarlo, esa laptop no entra. */
const ENESPERA = new Set();
try {
  const rep = JSON.parse(lee('scripts/precios-link-report.json')).productos;
  for (const x of Array.isArray(rep) ? rep : Object.values(rep)) {
    const p = x.categoria === 'laptops' && DB[x.id];
    if (p && x.precioEnLink > 0 && Math.abs(x.precioEnLink / p.precioML - 1) > 0.25) ENESPERA.add(String(x.id));
  }
} catch { /* sin reporte no hay nada en espera */ }

const gbDe = (s) => { const m = String(s || '').match(/([\d.]+)\s*(TB)?/i); const n = m ? +m[1] * (m[2] ? 1024 : 1) : 0; return n >= 1000 && n < 1030 ? 1024 : n; };
const cand = [];
for (const v of N.versiones) {
  const p = DB[v.id], m = N.modelos[v.modelo];
  if (!p || p.activo === false || p._eliminado || p._publicar === false || p.pausaML || !p.linkML || !(p.precioML > 0) || dias(p._precioLinkFecha) > DIAS_PRECIO || ENESPERA.has(v.id)) continue;
  /* La ficha y la nota tienen que decir lo mismo: si alguien cambia una y no la otra, se avisa. */
  if (gbDe(p.especs?.ram) !== v.ram) console.log(`::warning::${v.id}: la ficha dice ${p.especs?.ram} de RAM y la nota ${v.ram} GB`);
  if (gbDe(p.especs?.almacenamiento) !== v.gb) console.log(`::warning::${v.id}: la ficha dice ${p.especs?.almacenamiento} y la nota ${v.gb} GB`);
  const G = m.gamer ? 'gamer' : 'normal', s = partes(m, v), q = calidad(s, PESOS[G]);
  const pr = p.precioML, esp = Math.exp(N.recta[G].A + N.recta[G].B * q);
  /* Un habitual a más del doble o a menos de la mitad no es una rebaja: es otro dato mal leído. */
  const h = MIN30[v.id]?.[4], hab = h && pr / h > 0.5 && pr / h < 2 ? h : null;
  const valor = cl(7 - 6 * Math.log(pr / esp)), momento = hab ? cl(7 - 20 * (pr / hab - 1)) : 7;
  /* Lo barato no convierte en buena a una laptop floja: la nota no pasa de sus características más 1. */
  cand.push({ ...v, m, G, s, q, p, pr, esp, hab, k: 'laptops:' + v.id, hoy: (25 * valor + 15 * momento) / 40, nota: Math.min(0.6 * q + 0.25 * valor + 0.15 * momento, q + 1) });
}
cand.sort((a, b) => b.nota - a.nota || a.pr - b.pr);
const vistos = new Set(), todos = cand.filter((c) => !vistos.has(c.modelo) && vistos.add(c.modelo));
const pasa = (c) => +c.nota.toFixed(1) >= NOTA_MIN;
const cumplen = (G) => todos.filter((c) => c.G === G && pasa(c)), N1 = cumplen('normal'), N2 = cumplen('gamer');
const normales = N1.slice(0, TOTAL - Math.min(TOPE.gamer, N2.length)), gamer = N2.slice(0, TOTAL - normales.length), top = [...normales, ...gamer];
if (top.length < MINIMO || !normales.length || !gamer.length) { console.error(`Solo ${top.length} laptops cumplen: no se escribe nada.`); console.log('::error::Top de laptops sin actualizar: casi ninguna cumple los requisitos.'); process.exit(1); }

/* ── Textos ─────────────────────────────────────────── */
const E = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const M = (n) => '$' + Math.round(n).toLocaleString('en-US');
const F = (n) => (n == null ? '—' : n.toFixed(1));
const cap = (gb) => (gb >= 1024 ? gb / 1024 + ' TB' : gb + ' GB');
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const K = { gpu: 'Gráfica', cpu: 'Procesador', ram: 'RAM', pan: 'Pantalla', ssd: 'Almacenamiento', res: 'Respaldo', por: 'Peso' };
const DICE = { gpu: 'la gráfica', cpu: 'el procesador', ram: 'la memoria RAM', pan: 'la pantalla', ssd: 'el almacenamiento', por: 'lo ligera que es' };
const FLOJO = { ...DICE, por: 'el peso' };
const media = {};
for (const [G, L] of [['normal', normales], ['gamer', gamer]]) media[G] = Object.fromEntries(Object.keys(DICE).map((k) => { const x = L.map((c) => c.s[k]).filter((v) => v != null); return [k, x.reduce((a, b) => a + b, 0) / (x.length || 1)]; }));
const conviene = (c) => {
  const o = Object.keys(DICE).filter((k) => c.s[k] != null).map((k) => [k, (c.s[k] - media[c.G][k]) * Math.sqrt(PESOS[c.G][k])]).sort((a, b) => b[1] - a[1]);
  const mas = o.filter((x) => x[1] > 0.3 && c.s[x[0]] >= 7).slice(0, 2).map((x) => DICE[x[0]]), peor = o.at(-1), r = c.pr / c.esp;
  const precio = r < 0.88 ? 'Cuesta menos que otras con características parecidas.' : r > 1.15 ? 'Cuesta más que otras con características parecidas.' : 'Su precio va de acuerdo con lo que ofrece.';
  return (mas.length ? `Destaca por ${mas.join(' y ')}. ` : 'Es pareja, sin un punto que sobresalga. ') + (peor[1] < -0.5 ? `Lo más flojo frente a las de su grupo: ${FLOJO[peor[0]]}. ` : '') + precio;
};
const pant = (m) => [m.pulg && `${m.pulg} pulgadas`, m.panel, m.res.replace('x', ' × '), m.hz && `${m.hz} Hz`, m.nits && `${m.nits} nits`, m.tactil && 'táctil'].filter(Boolean).join(', ');
const pl = (c) => `<span data-cmx-pl="${c.k}" data-cmx-inline>${M(c.pr)}</span>`;
const ML_IC = '<img class="tc-mi" src="/logomercado-ic.png" alt="" width="30" height="21">', IR = '<span aria-hidden="true">↗</span>';
const attrs = (c, sec, n) => `data-cmx-prod="${c.k}" data-n="${E(n)}" data-v="${c.pr}" data-sec="${sec}" href="${E(c.p.linkML)}" target="_blank" rel="nofollow sponsored noopener"`;
const boton = (c, sec) => `<a class="tc-ml" ${attrs(c, sec, c.modelo)}>${ML_IC}Ver en Mercado Libre${IR}</a>`;
const vers = (c) => `${c.ram} GB de RAM y ${cap(c.gb)}`;
const otras = (c) => { const ya = new Set([c.ram + '/' + c.gb]); return cand.filter((x) => x.modelo === c.modelo && !ya.has(x.ram + '/' + x.gb) && ya.add(x.ram + '/' + x.gb)).sort((x, y) => x.pr - y.pr); };
const versiones = (c, sec) => otras(c).map((o) => `<p class="tc-o" data-g="${o.ram}" data-p="${o.pr}" data-n="${F(o.nota)}"><span>También <b>${o.ram} GB / ${cap(o.gb)}</b>: ${pl(o)} · nota ${F(o.nota)}</span> <a class="tc-ml tc-mini" ${attrs(o, sec, `${o.modelo} ${o.ram}/${cap(o.gb)}`)} aria-label="Ver ${E(o.modelo)} con ${vers(o)} en Mercado Libre">${ML_IC}Ver ${IR}</a></p>`).join('');
/* La foto original pesa más de 100 KB; la terminación -V es la misma en 320 px. */
const chica = (u) => (/mlstatic\.com/.test(u) ? u.replace(/_2X_/, '_').replace(/-[FO](?=[-.][^/]*$)/, '-V') : u);
const foto = (c) => (c.p.imagen ? `<img src="${E(chica(c.p.imagen))}" alt="${E(`${c.modelo} con ${vers(c)}`)}" width="120" height="120" loading="lazy" referrerpolicy="no-referrer">` : '');

const detalle = (c) => {
  const m = c.m, filas = Object.keys(PESOS[c.G]).map((k) => `<li><span>${K[k]}</span><i><b style="width:${(c.s[k] || 0) * 10}%"></b></i><span>${F(c.s[k])}</span></li>`).join('');
  const d = [
    ['Procesador', `${m.cpu}: ${N.cpu[m.cpu]} de 100 en el índice de NanoReview.`],
    m.gamer ? ['Gráfica', `${m.gpu} para laptop: ${N.gpu[m.gpu]} de 100 en el índice de NanoReview${m.gpuW ? `. En este modelo trabaja hasta con ${m.gpuW} W${m.gpuW <= 50 ? ', poco para esta gráfica, y por eso le restamos puntos' : ''}` : ''}.`] : null,
    ['Pantalla', `${pant(m)}.`],
    ['Memoria', [`${c.ram} GB`, m.soldada === true ? 'soldada: no se puede ampliar' : m.ramMax > c.ram ? `se puede ampliar hasta ${m.ramMax} GB` : ''].filter(Boolean).join(', ') + '.'],
    m.kg || m.wh ? ['Peso y batería', [m.kg && `${m.kg} kg`, m.wh && `batería de ${m.wh} Wh`].filter(Boolean).join(', ') + '.'] : null,
  ].filter(Boolean).map(([a, b]) => `<div><dt>${a}</dt><dd>${E(b)}</dd></div>`).join('');
  return `<details class="tc-d"><summary>Ficha técnica y por qué tiene esta nota</summary><div class="tc-dg"><ul class="tc-b">${filas}</ul><dl>${d}</dl></div>
<p>${c.hab ? `Precio habitual de los últimos 30 días: ${M(c.hab)}. ` : 'Aún no tenemos 30 días de historial de este precio, así que cuenta como normal. '}${HIST[c.id] ? `<a href="/precios/laptops/${HIST[c.id]}/">Ver su historial de precio</a>.` : ''}</p>
${m.exacto ? '' : '<p class="tc-f">No encontramos la ficha de este número de modelo exacto: usamos la de su serie, así que puede haber diferencias.</p>'}<p class="tc-f">Fuentes: ${[...m.fuentes, { t: 'Rendimiento: NanoReview', u: 'https://nanoreview.net/en/cpu-list/laptop-chips-rating' }].map((s) => `<a href="${E(s.u)}" target="_blank" rel="noopener nofollow">${E(s.t)}</a>`).join(' · ')}</p></details>`;
};
const LOGO = '<img src="/logopng.png" alt="" width="34" height="34">';
const BAJA = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 7 9.5 13.5 13.5 9.5 21 17"/><polyline points="21 11 21 17 15 17"/></svg>';
const acciones = (c) => `<button type="button" class="tc-cb" data-cmp="${slug(c.modelo)}" aria-pressed="false">${LOGO}<span>Compáralo</span></button><button type="button" data-hist="${slug(c.modelo)}">Historial de precio</button><button type="button" data-aviso="${slug(c.modelo)}" aria-pressed="false">${BAJA}<span>Recibir aviso si baja</span></button>`;
const tarjeta = (c, i) => `<li class="tc-c" id="${slug(c.modelo)}" data-k="${c.G}" data-m="${E(c.m.marca)}" data-p="${c.pr}" data-t="ml" data-g="${c.ram}" data-n="${c.nota.toFixed(3)}" data-q="${c.q.toFixed(3)}" data-c="${N.cpu[c.m.cpu]}" data-l="${c.m.kg ? -c.m.kg : -9}">
<div class="tc-r"><span class="tc-pos">${i}</span><a href="#ficha=${slug(c.modelo)}" tabindex="-1" aria-hidden="true">${foto(c)}</a></div>
<div class="tc-i"><h3><a href="#ficha=${slug(c.modelo)}">${E(c.modelo)}</a></h3><p class="tc-v">${[c.m.cpu, c.m.gamer && c.m.gpu, `${c.ram} GB de RAM`, cap(c.gb), c.m.pulg && `${c.m.pulg}″`].filter(Boolean).map(E).join(' · ')}</p>
<p>${conviene(c)}</p>${c.m.aviso ? `<p class="tc-w">${E(c.m.aviso)}</p>` : ''}${/^ingl/i.test(c.p._mlAtributos?.['Idioma del teclado'] || '') ? '<p class="tc-w">Según el anuncio, el teclado está en inglés.</p>' : ''}${versiones(c, 'top_laptops')}</div>
<div class="tc-s"><div class="tc-n"><b>${F(c.nota)}</b><span>Nota</span></div><div><b>${F(c.q)}</b><span>Características</span></div><div><b>${F(c.hoy)}</b><span>Precio de hoy</span></div></div>
<div class="tc-k"><strong>${pl(c)}</strong><small>${estado(c)}</small>${boton(c, 'top_laptops')}</div>
<div class="tc-a">${acciones(c)}</div>
${detalle(c)}</li>`;
/* Cómo está el precio de hoy frente a sus últimos 30 días. */
const estado = (c) => {
  const [min, , n] = MIN30[c.id] || [];
  if (!c.hab || !(n >= 14)) return 'Aún sin historial suficiente';
  const dif = Math.round((c.pr / c.hab - 1) * 100);
  if (c.pr <= min && dif <= -3) return `Su precio más bajo en 30 días (${-dif}% menos que lo habitual)`;
  if (dif <= -3) return `${-dif}% menos que lo habitual`;
  if (dif >= 3) return `${dif}% más que lo habitual`;
  return 'Su precio habitual';
};
const mejor = (L, f, ok = () => true) => L.filter(ok).sort((a, b) => f(b) - f(a) || b.nota - a.nota)[0];
const g = normales[0], gg = gamer[0];
const rapidas = [
  ['La mejor para trabajo y escuela', g, `Nota ${F(g.nota)}`],
  ['La mejor gamer', gg, `Nota ${F(gg.nota)}`],
  ['La mejor hasta $16,000', mejor(normales, (c) => c.nota, (c) => c.pr <= 16000), (c) => `Nota ${F(c.nota)}`],
  ['La mejor gamer hasta $25,000', mejor(gamer, (c) => c.nota, (c) => c.pr <= 25000), (c) => `Nota ${F(c.nota)}`],
  ['La más ligera', mejor(normales, (c) => -c.m.kg, (c) => c.m.kg), (c) => `${c.m.kg} kg`],
].filter((x) => x[1]).map(([t, c, d]) => `<li><a href="#ficha=${slug(c.modelo)}" tabindex="-1" aria-hidden="true">${foto(c)}</a><div><span>${t}</span><a href="#ficha=${slug(c.modelo)}">${E(c.modelo)}</a><small>${typeof d === 'function' ? d(c) : d} · ${pl(c)}</small></div></li>`).join('');

const [a, mm, d] = hoyMx.split('-'), MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][mm - 1];
const titulo = `Las ${top.length} mejores laptops en México (${MES} ${a})`;
const desc = `Las ${top.length} mejores laptops en México, normales y gamer, con nota propia: 60% características y 40% precio de hoy. Con fuentes y precios revisados.`;
const faq = [
  ['¿Cuál es la mejor laptop en México hoy?', `Con nuestra nota, para trabajo y escuela es la ${g.modelo}, con ${F(g.nota)} de 10. Entre las gamer es la ${gg.modelo}, con ${F(gg.nota)}. La nota incluye el precio de hoy, así que puede cambiar.`],
  ['¿Por qué separan las gamer de las normales?', 'Porque en una gamer lo que más importa es la gráfica, y las normales no traen una dedicada. Con la misma regla, todas las normales saldrían castigadas por algo que no necesitan.'],
  ['¿Cuánta RAM necesito?', 'Con 16 GB vas bien para trabajo, escuela y la mayoría de los juegos. Con 8 GB alcanza para tareas sencillas. Fíjate si viene soldada, porque entonces no podrás ampliarla: lo decimos en la ficha cuando el fabricante lo publica.'],
  ['¿Por qué no califican la batería?', 'Porque las horas que publican los vendedores no se miden igual y no se pueden comparar. Cuando el fabricante da la capacidad en Wh, la mostramos en la ficha sin sumarla a la nota.'],
  ['¿Puedo saber cuándo baja de precio?', 'Sí. Toca «Recibir aviso si baja» en la laptop que te interesa y elige correo o notificación en tu teléfono. También puedes abrir su historial de los últimos 30 días.'],
  ['¿Las marcas pagan por aparecer?', 'No. Ganamos una comisión si compras desde nuestros enlaces, pero la comisión no entra en la nota ni cambia el orden.'],
];
const ORG = { '@type': 'Organization', name: 'comparalo.mx', url: 'https://comparalo.mx/' };
const ld = { '@context': 'https://schema.org', '@graph': [
  { '@type': 'Article', headline: titulo, description: desc, image: 'https://comparalo.mx/fotos/og/laptops-og.jpg', inLanguage: 'es-MX', datePublished: N.fecha, dateModified: hoyMx, author: ORG, publisher: ORG, mainEntityOfPage: URL_ },
  { '@type': 'BreadcrumbList', itemListElement: [['Inicio', '/'], ['Laptops', '/laptops/'], ['Mejores laptops en México', RUTA]].map(([name, u], i) => ({ '@type': 'ListItem', position: i + 1, name, item: 'https://comparalo.mx' + u })) },
  ...[['para trabajo y escuela', normales], ['gamer', gamer]].map(([t, L]) => ({ '@type': 'ItemList', name: `Mejores laptops ${t} en México`, numberOfItems: L.length, itemListElement: L.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.modelo, url: `${URL_}#${slug(c.modelo)}` })) })),
  { '@type': 'FAQPage', mainEntity: faq.map(([q, r]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: r } })) },
] };
/* Lo que la ficha agrega: datos del anuncio que no entran en la nota. */
const extra = (c) => {
  const t = c.p._mlAtributos || {}, f = [], pon = (n, v) => { if (v && !/^(-|N\/A)$/i.test(v)) f.push([n, String(v)]); };
  pon('Sistema operativo', String(c.p.especs?.so || '').replace(/^macos.*/i, 'macOS'));
  pon('Teclado', c.m.marca === 'Apple' ? '' : t['Idioma del teclado']);
  pon('Teclado con luz', t['Con teclado retroiluminado']);
  pon('Teclado numérico', t['Con pad numérico']);
  pon('Lector de huella', t['Con lector de huella digital']);
  pon('Lector de tarjetas', t['Con lector de tarjeta de memoria']);
  pon('Cámara web', t['Con cámara web']);
  pon('Material', t.Material);
  pon('Color', String(c.p.especs?.color || '').replace(/\.$/, ''));
  return { x: f, xf: 'Datos del anuncio en Mercado Libre.' };
};
/* De cada foto de ML viaja solo su clave: el navegador pide el tamaño que le toca. */
const fotos = (c) => { const v = [c.p.imagen, ...(c.p._mlFotos || [])].filter(Boolean).map((u) => (u.match(/mlstatic\.com\/D_NQ_NP_(?:2X_)?(\d+-ML[A-Z]\d+_\d+)-/) || [])[1] || u); return [...new Set(v)].slice(0, 8); };
const r1 = (x) => (x == null ? null : Math.round(x * 100) / 100);
const datos = [...top.map((c) => [c, 1]), ...todos.filter((c) => !top.includes(c)).map((c) => [c, 0])].map(([c, t]) => ({
  i: slug(c.modelo), t, k: c.G, n: c.modelo, c: 'laptops', v: c.id, gb: vers(c), l: c.p.linkML, pm: c.pr, ti: [{ t: 'ml', p: c.pr, l: c.p.linkML }], ...(t ? { f: fotos(c), ...extra(c) } : {}),
  g: c.p.imagen ? chica(c.p.imagen) : '', p: c.pr, n2: +F(c.nota), q: +F(c.q), h: +F(c.hoy), e: estado(c), s: Object.fromEntries(Object.keys(K).map((k) => [k, r1(c.s[k])])),
  d: { gpu: c.m.gamer ? `${c.m.gpu}${c.m.gpuW ? `, hasta ${c.m.gpuW} W` : ''}` : 'Integrada: no se califica', cpu: c.m.cpu, ram: `${c.ram} GB${c.m.soldada === true ? ', soldada' : c.m.ramMax > c.ram ? `, ampliable a ${c.m.ramMax} GB` : ''}`, pan: pant(c.m), ssd: cap(c.gb), por: c.m.kg ? `${c.m.kg} kg` : 'Sin dato', res: c.m.marca },
}));
const cfg = { sec: 'top_laptops', uno: 'laptop', varios: 'laptops', ninguno: 'Ninguna laptop', otro: 'otra laptop', g: 'ram', hist: ['laptops'], fav: 'laptops', url: '/laptops/', partes: Object.entries(K) };
const marcas = [...new Set(top.map((c) => c.m.marca))].sort();
/* Lo que sync-site.js escribe entre marcadores se conserva de la versión anterior. */
const dest = resolve(ROOT, '.' + RUTA + 'index.html'), viejo = existsSync(dest) ? readFileSync(dest, 'utf8') : '';
const ref = lee('guias/celulares/mejores-celulares-calidad-precio/index.html');
const zona = (n) => { const r = new RegExp(`<!-- ${n}:start -->[\\s\\S]*?<!-- ${n}:end -->`); return (viejo.match(r) || [`<!-- ${n}:start --><!-- ${n}:end -->`])[0]; };
const gaLocal = ref.match(/<script>\(function\(\)\{try\{var s=null[\s\S]*?<\/script>/)[0];
const iconos = ref.match(/<link rel="icon"[^\n]*\n<link rel="icon"[^\n]*/)[0];
const rams = [...new Set(top.flatMap((c) => [c.ram, ...otras(c).map((o) => o.ram)]))].sort((x, y) => x - y);
const radios = (n, l) => l.map(([v, t], i) => `<label><input type="radio" name="${n}" value="${v}"${i ? '' : ' checked'}>${t}</label>`).join('');
const grupo = (id, t, p, L, extraId) => `<div class="tc-gr"><h2 id="${id}">${t}</h2><p>${p}</p><ol class="tc-l"${extraId}>
${L.map((c, i) => tarjeta(c, i + 1)).join('\n')}
</ol></div>`;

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
<meta property="og:image" content="https://comparalo.mx/fotos/og/laptops-og.jpg">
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
<body class="tc" data-guide-id="mejores-laptops-mexico" data-category="laptops">
${zona('cmx-header')}
${zona('cmx-bc')}
<main class="tc-main">
<header>
<h1>Las ${top.length} mejores laptops en México</h1>
<p class="tc-lead">Calificamos ${todos.length} modelos que se venden hoy en Mercado Libre. La nota junta lo que ofrece cada laptop con lo que cuesta hoy, así que el orden cambia cuando cambian los precios. Las <a href="#gam">gamer</a> van aparte.</p>
<p class="tc-meta">Precios del ${+d} de ${MES} de ${a}. Si compras desde nuestros enlaces ganamos una comisión, sin costo extra para ti y sin que cambie la nota. <a href="#como">Cómo calificamos</a></p>
</header>
<section aria-labelledby="rap"><h2 id="rap">Respuesta rápida</h2><ul class="tc-q">${rapidas}</ul></section>
<section aria-label="Laptops calificadas">
<div class="tc-lay tc-lay2">
<form class="tc-fil" id="tc-fil" aria-label="Filtrar laptops">
<div class="tc-fh"><b>Filtrar</b><button type="button" id="tc-fx" aria-label="Cerrar filtros">×</button></div>
<fieldset><legend>Tipo</legend>${radios('k', [['', 'Todas'], ['normal', 'Trabajo y escuela'], ['gamer', 'Gamer']])}</fieldset>
<fieldset><legend>Precio</legend>${radios('p', [['0-1e9', 'Todos'], ['0-16000', 'Hasta $16,000'], ['0-20000', 'Hasta $20,000'], ['0-25000', 'Hasta $25,000'], ['0-30000', 'Hasta $30,000'], ['30000.01-1e9', 'Más de $30,000']])}</fieldset>
<fieldset><legend>Memoria RAM</legend>${rams.map((x) => `<label><input type="checkbox" name="g" value="${x}">${x} GB</label>`).join('')}</fieldset>
<fieldset><legend>Nota</legend>${radios('n', [['0-10', 'Todas'], ['8-10', 'De 8 a 10'], ['7.5-7.9', 'De 7.5 a 7.9'], ['7-7.4', 'De 7 a 7.4']])}</fieldset>
<label class="tc-fs">Marca<select name="m"><option value="">Todas</option>${marcas.map((x) => `<option>${x}</option>`).join('')}</select></label>
<div class="tc-fp"><button type="button" class="tc-x" id="tc-fl" hidden>Quitar filtros</button><button type="button" class="tc-go" id="tc-fv">Ver ${top.length} laptops</button></div>
</form>
<div class="tc-lc">
<div class="tc-bar"><button type="button" class="tc-x" id="tc-fb" aria-expanded="false" aria-controls="tc-fil">Filtrar</button><p id="tc-cta" aria-live="polite">${top.length} laptops</p>
<label>Ordenar<select id="tc-o"><option value="n">Mejor nota</option><option value="q">Características</option><option value="c">Procesador</option><option value="l">Más ligera</option><option value="p">Menor precio</option></select></label></div>
${grupo('nor', 'Para trabajo, escuela y casa', 'Sin gráfica dedicada. Lo que más pesa es el procesador.', normales, ' id="tc-l"')}
${grupo('gam', 'Laptops gamer', 'Se califican solo entre ellas. Lo que más pesa es la gráfica, así que su nota no se compara con la de arriba.', gamer, '')}
</div></div></section>
<section id="como" aria-labelledby="como-h"><h2 id="como-h">Cómo calificamos</h2>
<p>La ponderación es nuestra. Confirmamos las características con el fabricante o, si no las encontramos ahí, con tiendas grandes y medios especializados; las fuentes están en la ficha de cada laptop. No probamos los equipos en persona.</p>
<div class="tc-t"><table><thead><tr><th>Qué cuenta</th><th>Normal</th><th>Gamer</th><th>Qué miramos</th></tr></thead><tbody>
<tr><td>Gráfica</td><td>–</td><td>22%</td><td>Rendimiento en juegos y programas, según el índice de NanoReview. Restamos 12% si el fabricante la limita a 50 W o menos.</td></tr>
<tr><td>Procesador</td><td>22%</td><td>12%</td><td>Rendimiento, consumo y gráfica integrada, según el índice de NanoReview.</td></tr>
<tr><td>RAM</td><td>11%</td><td>8%</td><td>Los GB de la versión que enlazamos.</td></tr>
<tr><td>Pantalla</td><td>9%</td><td>8%</td><td>Resolución, fluidez, brillo, color y si es OLED.</td></tr>
<tr><td>Almacenamiento</td><td>8%</td><td>6%</td><td>Los GB de la versión que enlazamos.</td></tr>
<tr><td>Respaldo</td><td>6%</td><td>4%</td><td>Presencia de la marca, garantía y servicio en México. Es criterio nuestro.</td></tr>
<tr><td>Peso</td><td>4%</td><td>–</td><td>Qué tan fácil es llevarla contigo.</td></tr>
<tr><td>Precio de hoy</td><td>40%</td><td>40%</td><td>25% contra otras con características parecidas y 15% contra su propio precio de los últimos 30 días.</td></tr>
</tbody></table></div>
<p>La nota final nunca pasa de la de características por más de un punto: lo barato no vuelve buena a una laptop floja. Si falta el peso, su parte se reparte entre las demás.</p>
<h3>Qué pedimos para entrar</h3>
<ul><li>Procesador identificado y con pruebas de rendimiento, además de RAM, almacenamiento y pantalla. Otros ${N.sinNota} productos de nuestro catálogo no entran porque falta verificar algún dato, sus datos se contradicen, la marca no tiene respaldo claro o en realidad son tablets.</li><li>Nota de ${NOTA_MIN} o más, y estar entre las ${normales.length} mejores normales o las ${gamer.length} mejores gamer.</li><li>Que se venda hoy, con precio revisado en los últimos ${DIAS_PRECIO} días.</li><li>Una sola versión por modelo: la de mejor nota.</li></ul></section>
<section aria-labelledby="faq"><h2 id="faq">Preguntas frecuentes</h2>${faq.map(([q, r]) => `<h3>${E(q)}</h3><p>${E(r)}</p>`).join('')}</section>
<section aria-labelledby="mas"><h2 id="mas">Sigue comparando</h2>
<ul><li><a href="/laptops/">Todas las laptops</a></li><li><a href="/guias/laptops/mejores-laptops-menos-10000/">Laptops por menos de $10,000</a></li><li><a href="/guias/laptops/macbook-reacondicionadas/">MacBook reacondicionadas</a></li><li><a href="/guias/celulares/mejores-celulares-mexico/">Los mejores celulares en México</a></li></ul></section>
</main>
${zona('cmx-related')}
${zona('cmx-footer')}
<div class="tc-dock" id="tc-dock" role="region" aria-label="Laptops para comparar" hidden>
<ul id="tc-dock-l"></ul><select id="tc-dock-s" aria-label="Agregar otra laptop"></select>
<button type="button" class="tc-go" id="tc-dock-go" disabled>${LOGO}<span>Compáralo</span></button><button type="button" class="tc-x" id="tc-dock-x">Limpiar</button>
<p id="tc-dock-m" aria-live="polite"></p></div>
<dialog class="tc-cmp" id="tc-cmp" aria-labelledby="tc-cmp-t"><div class="tc-cmp-in"><header><h2 id="tc-cmp-t">${LOGO} Compáralo</h2><button type="button" data-cierra aria-label="Cerrar la comparación">×</button></header><div id="tc-cmp-b"></div></div></dialog>
<dialog class="tc-cmp tc-fic" id="tc-fic" aria-labelledby="tc-fic-t"><div class="tc-cmp-in"><header><h2 id="tc-fic-t"></h2><button type="button" data-cierra aria-label="Cerrar la ficha">×</button></header><div id="tc-fic-b"></div></div></dialog>
<script type="application/json" id="tc-cfg">${JSON.stringify(cfg)}</script>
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
console.log(`${normales.length} normales y ${gamer.length} gamer, de ${todos.length} modelos con precio vigente · título ${titulo.length}, descripción ${desc.length}`);
for (const [t, L] of [['Normales', todos.filter((c) => c.G === 'normal')], ['Gamer', todos.filter((c) => c.G === 'gamer')]]) { console.log('\n' + t); for (const c of L) console.log(` ${F(c.nota)}  car ${F(c.q)}  hoy ${F(c.hoy)}  ${M(c.pr)}  ${c.modelo} ${c.ram}/${c.gb}`); }
if (!DRY) { mkdirSync(resolve(dest, '..'), { recursive: true }); writeFileSync(dest, html); }
