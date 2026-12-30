#!/usr/bin/env node
/**
 * generar-top-smartwatches.mjs — arma /guias/tecnologia/mejores-smartwatches-mexico/: los smartwatches
 * con mejor nota Compáralo al precio de hoy.
 *
 *   node scripts/generar-top-smartwatches.mjs [--dry-run]
 *
 * Mismo reparto que los tops de celulares y laptops: 60 % características y 40 % precio de hoy. Las
 * características salen de scripts/notas-smartwatches.json (verificadas a mano, con fuentes), con la
 * recta del precio esperado fija. La batería es la de USO NORMAL: los anuncios ponen la de uso ligero, y
 * cuando la marca no publica otra cuenta al 65 %. El precio más bajo entre Mercado Libre y HONOR manda.
 * La página se reescribe entera: no se edita a mano. Encabezado y pie los pone sync-site.js.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(import.meta.dirname, '..');
const DRY = process.argv.includes('--dry-run');
/** En false la página lleva noindex: versión de prueba, sin sitemap ni enlaces. */
const INDEXAR = true;
const RUTA = '/guias/tecnologia/mejores-smartwatches-mexico/', URL_ = 'https://comparalo.mx' + RUTA;
/** Tope de la lista. */
const TOTAL = 25;
const NOTA_MIN = 7, DIAS_PRECIO = 7, MINIMO = 10, CAT = 'tecnologia_smartwatches';

const lee = (f) => readFileSync(resolve(ROOT, f), 'utf8');
const N = JSON.parse(lee('scripts/notas-smartwatches.json'));
const DB = Object.fromEntries(JSON.parse(lee('scripts/merged-admin.json'))[CAT].map((p) => [String(p.id), p]));
const listado = lee('tecnologia/smartwatches/index.html');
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
const PESOS = { sal: 14, bat: 12, gps: 10, pan: 8, fun: 8, agua: 4, res: 4 };
const RESPALDO = { Apple: 9.5, Samsung: 9, Garmin: 8.5, Huawei: 7.5, Xiaomi: 7.5, Honor: 7, Google: 7.5, Suunto: 7, Amazfit: 7 };
const batNota = (m) => (m.bat ?? m.batMax * 0.75) * (m.ligero ? 0.65 : 1);
const partes = (m) => ({
  /* El ECG de Garmin no está confirmado en México: suma la mitad. La presión solo suma completa si la mide un brazalete. */
  sal: cl(3.5 + (m.pulso ? 1 : 0) + (m.ox ? 1 : 0) + (m.sueno ? 0.5 : 0) + (m.temp ? 1.5 : 0) + (m.ecg && m.ecgMx !== false ? (m.marca === 'Garmin' ? 1 : 2) : 0) + (m.pres === 'brazalete' ? 2 : m.pres ? 0.5 : 0)),
  bat: tramo(batNota(m), [[0.7, 3], [1, 4], [1.25, 4.4], [2.5, 6], [5, 7], [8, 7.9], [12, 8.7], [16, 9.2], [21, 9.6], [29, 10]]),
  gps: m.gps === 'propio' ? cl(6 + (m.doble ? 1.3 : 0) + (m.mapas ? 1.4 : 0) + (m.baro ? 0.6 : 0) + (m.buceo ? 0.7 : 0)) : m.gps === 'del celular' ? 3.5 : 2.5,
  pan: cl((/MIP/.test(m.panel) ? 6.8 : /LCD/.test(m.panel) ? 5 : 7.4) + (m.nits >= 2500 ? 1.2 : m.nits >= 1500 ? 0.7 : m.nits >= 1000 ? 0.4 : 0) + (m.pulg >= 1.75 ? 0.4 : 0) + (m.siempre ? 0.4 : 0)),
  fun: cl(3 + (m.apps ? 3 : 0) + (m.pagosMx === true ? 2 : m.pagos && m.pagosMx == null ? 0.5 : 0) + (m.llam === 'propia línea' ? 2 : /Bluetooth/.test(m.llam) ? 1.2 : 0) + (m.musica ? 0.8 : 0)),
  agua: cl((/10 ATM/.test(m.agua) ? 9 : /5 ATM/.test(m.agua) ? 7.5 : 5) + (/zafiro/i.test(m.cristal || '') ? 0.7 : 0)),
  res: RESPALDO[m.marca] - (m.sinSoporte || 0),
});
const calidad = (s) => Object.entries(PESOS).reduce((a, [k, w]) => a + w * s[k], 0) / 60;
/* Mercado Libre y la tienda de HONOR, la más barata primero. */
const tiendasDe = (p, id) => {
  const t = [];
  if (p.linkML && !p.pausaML && p.precioML > 0 && dias(p._precioLinkFecha) <= DIAS_PRECIO && !ENESPERA.has(id)) t.push({ t: 'ml', p: p.precioML, l: p.linkML });
  for (const o of p.ofertas || []) if (o.tienda === 'honor' && o.estado === 'disponible' && o.link && o.precio > 0 && dias(o.fecha) <= DIAS_PRECIO) t.push({ t: 'honor', p: o.precio, l: o.link });
  return t.sort((a, b) => a.p - b.p);
};

/* Precio en espera: el enlace enseña otro muy distinto. Hasta confirmarlo, ese reloj no entra. */
const ENESPERA = new Set();
try {
  const rep = JSON.parse(lee('scripts/precios-link-report.json')).productos;
  for (const x of Array.isArray(rep) ? rep : Object.values(rep)) {
    const p = x.categoria === CAT && DB[x.id];
    if (p && x.precioEnLink > 0 && Math.abs(x.precioEnLink / p.precioML - 1) > 0.25) ENESPERA.add(String(x.id));
  }
} catch { /* sin reporte no hay nada en espera */ }

const cand = [];
for (const v of N.versiones) {
  const p = DB[v.id], m = { ...N.modelos[v.modelo], ...(v.x || {}) };
  if (!p || p.activo === false || p._eliminado || p._publicar === false) continue;
  const ti = tiendasDe(p, v.id);
  if (!ti.length) continue;
  const s = partes(m), q = calidad(s), pr = ti[0].p, ml = ti.find((t) => t.t === 'ml') || null, esp = Math.exp(N.recta.A + N.recta.B * q);
  /* Un habitual a más del doble o a menos de la mitad no es una rebaja: es otro dato mal leído. */
  const h = ml && MIN30[v.id]?.[4], hab = h && ml.p / h > 0.5 && ml.p / h < 2 ? h : null;
  const valor = cl(7 - 3.5 * Math.log(pr / esp)), momento = hab ? cl(7 - 20 * (ml.p / hab - 1)) : 7;
  /* Lo barato no vuelve bueno a un reloj flojo: la nota no pasa de sus características más 1. */
  cand.push({ ...v, m, s, q, p, pr, ti, ml, esp, hab, k: CAT + ':' + v.id, hoy: (25 * valor + 15 * momento) / 40, valor, momento, nota: Math.min(0.6 * q + 0.25 * valor + 0.15 * momento, q + 1) });
}
cand.sort((a, b) => b.nota - a.nota || a.pr - b.pr);
const vistos = new Set(), todos = cand.filter((c) => !vistos.has(c.modelo) && vistos.add(c.modelo));
const top = todos.filter((c) => +c.nota.toFixed(1) >= NOTA_MIN).slice(0, TOTAL), resto = todos.filter((c) => !top.includes(c));
if (top.length < MINIMO) { console.error(`Solo ${top.length} smartwatches cumplen: no se escribe nada.`); console.log('::error::Top de smartwatches sin actualizar: casi ninguno cumple los requisitos.'); process.exit(1); }

/* ── Textos ─────────────────────────────────────────── */
const E = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const M = (n) => '$' + Math.round(n).toLocaleString('en-US');
const F = (n) => (n == null ? '—' : n.toFixed(1));
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const K = { sal: 'Salud', bat: 'Batería', gps: 'GPS y deporte', pan: 'Pantalla', fun: 'Apps, pagos y llamadas', agua: 'Resistencia', res: 'Respaldo' };
const DICE = { sal: 'sus funciones de salud', bat: 'la batería', gps: 'el GPS y las funciones de deporte', pan: 'la pantalla', fun: 'las apps, pagos y llamadas', agua: 'la resistencia' };
const media = Object.fromEntries(Object.keys(DICE).map((k) => [k, todos.reduce((a, c) => a + c.s[k], 0) / todos.length]));
const orden = (c) => Object.keys(DICE).map((k) => [k, (c.s[k] - media[k]) * Math.sqrt(PESOS[k])]).sort((a, b) => b[1] - a[1]);
const conviene = (c) => {
  const o = orden(c), mas = o.filter((x) => x[1] > 0.6 && c.s[x[0]] >= 7.5).slice(0, 2).map((x) => DICE[x[0]]), peor = o.at(-1), r = c.pr / c.esp;
  const precio = r < 0.8 ? 'Cuesta menos que otros con características parecidas.' : r > 1.3 ? 'Cuesta más que otros con características parecidas.' : 'Su precio va de acuerdo con lo que ofrece.';
  return (mas.length ? `Destaca por ${mas.join(' y ')}. ` : 'Es parejo, sin un punto que sobresalga. ') + (peor[1] < -0.9 ? `Lo más flojo: ${DICE[peor[0]]}. ` : '') + precio;
};
const dd = (n) => (n < 1 ? `${Math.round(n * 24)} horas` : n < 2 ? `${Math.round(n * 24)} horas` : `${n} días`);
const bateria = (m) => (m.bat == null ? `hasta ${dd(m.batMax)}` : m.ligero ? `hasta ${dd(m.bat)} en uso ligero` : `${dd(m.bat)} en uso normal${m.batMax > m.bat ? `, hasta ${dd(m.batMax)} como máximo` : ''}`);
const conQue = (m) => (m.ios && m.android ? 'iPhone y Android' : m.ios ? 'solo iPhone' : m.ios == null ? 'Android' : 'solo Android');
const pant = (m) => [m.pulg && `${m.pulg}″`, m.panel, m.res.replace(/ ?x ?/, ' × '), m.nits && `hasta ${m.nits.toLocaleString('en-US')} nits`].filter(Boolean).join(', ');
const salud = (m) => [m.pulso && 'pulso', m.ox && 'oxígeno en sangre', m.sueno && 'sueño', m.temp && 'temperatura', m.ecg && (m.ecgMx === false ? 'electrocardiograma (no en México)' : 'electrocardiograma'), m.pres === 'brazalete' ? 'presión con correa inflable' : m.pres && 'presión estimada'].filter(Boolean).join(', ');
const gpsTx = (m) => (m.gps === 'propio' ? ['GPS propio', m.doble && 'de doble banda', m.mapas && 'mapas en el reloj', m.gpsH && `hasta ${m.gpsH} horas de GPS`, m.buceo && 'sirve para bucear'].filter(Boolean).join(', ') : m.gps === 'del celular' ? 'Usa el GPS del celular' : 'Sin GPS');
const pagosTx = (m) => (m.pagosMx === true ? 'pago sin contacto en México' : m.pagos && m.pagosMx == null ? 'pago sin contacto, sin confirmar en México' : 'sin pagos en México');
const funTx = (m) => [m.apps ? 'tienda amplia de apps' : 'sin tienda amplia de apps', pagosTx(m), m.llam === 'propia línea' ? 'llamadas con su propia línea' : /Bluetooth/.test(m.llam) ? 'llamadas por Bluetooth' : 'sin llamadas', m.musica && 'guarda música'].filter(Boolean).join(', ');
/* `data-cmx-pl` es el precio de Mercado Libre: si la más barata es HONOR, la cifra va suelta. */
const pl = (c) => (c.ti[0].t === 'ml' ? `<span data-cmx-pl="${c.k}" data-cmx-inline>${M(c.pr)}</span>` : M(c.pr));
const HONOR_IC = '<img src="/assets/img/tiendas/honor.svg" alt="HONOR" width="74" height="14">';
const ML_IC = '<img class="tc-mi" src="/logomercado-ic.png" alt="" width="30" height="21">', IR = '<span aria-hidden="true">↗</span>';
const attrs = (c, t, sec, n) => `${t.t === 'ml' ? `data-cmx-prod="${c.k}" ` : ''}data-n="${E(n)}" data-v="${t.p}" data-sec="${sec}" href="${E(t.l)}" target="_blank" rel="nofollow sponsored noopener"`;
const boton = (c, sec) => c.ti.map((t, i) => (i ? `<small>${t.t === 'honor' ? 'En HONOR' : 'En Mercado Libre'}: ${M(t.p)}</small>` : '')
  + (t.t === 'honor' ? `<a class="tc-ml tc-honor" ${attrs(c, t, sec, c.modelo)}>Ver en ${HONOR_IC}${IR}</a>` : `<a class="tc-ml" ${attrs(c, t, sec, c.modelo)}>${ML_IC}Ver en Mercado Libre${IR}</a>`)).join('');
/* Otros tamaños del mismo modelo, y HONOR aparte cuando vende el mismo reloj en otra ficha. */
const otras = (c) => { const ya = new Set([c.tam + c.ti[0].t]); return cand.filter((x) => x.modelo === c.modelo && !ya.has(x.tam + x.ti[0].t) && ya.add(x.tam + x.ti[0].t)).sort((x, y) => x.pr - y.pr); };
const versiones = (c, sec) => otras(c).map((o) => { const t = o.ti[0], h = t.t === 'honor', q = h && o.tam === c.tam ? 'en la tienda de HONOR' : `de ${o.tam}`;
  return `<p class="tc-o" data-g="" data-p="${o.pr}" data-n="${F(o.nota)}"><span>También <b>${q}</b>: ${pl(o)} · nota ${F(o.nota)}</span> <a class="tc-ml tc-mini${h ? ' tc-honor' : ''}" ${attrs(o, t, sec, `${o.modelo} ${o.tam}`.trim())} aria-label="Ver ${E(o.modelo)} ${q}">${h ? '' : ML_IC}Ver ${IR}</a></p>`; }).join('');
/* La foto original pesa más de 100 KB; la terminación -V es la misma en 320 px. */
const chica = (u) => (/mlstatic\.com/.test(u) ? u.replace(/_2X_/, '_').replace(/-[FO](?=[-.][^/]*$)/, '-V') : u);
const foto = (c) => (c.p.imagen ? `<img src="${E(chica(c.p.imagen))}" alt="${E(`${c.modelo} ${c.tam}`.trim())}" width="120" height="120" loading="lazy" referrerpolicy="no-referrer">` : '');

const detalle = (c) => {
  const m = c.m, filas = Object.keys(PESOS).map((k) => `<li><span>${K[k]}</span><i><b style="width:${c.s[k] * 10}%"></b></i><span>${F(c.s[k])}</span></li>`).join('');
  const d = [
    ['Funciona con', `${conQue(m)}${m.req ? ` (${m.req})` : ''}.`], ['Batería', `${bateria(m)}.`], ['Salud', `${salud(m)}.`], ['GPS y deporte', `${gpsTx(m)}.`],
    ['Pantalla', `${pant(m)}.`], ['Apps, pagos y llamadas', `${funTx(m)}.`], ['Resistencia', `${[m.agua, m.cristal && `cristal ${m.cristal}`, m.caja && `caja de ${m.caja}`, m.peso && `${m.peso} g`].filter(Boolean).join(', ')}.`],
    m.sop ? ['Actualizaciones', `${m.sop.replace(/\.$/, '')}.`] : null,
  ].filter(Boolean).map(([a, b]) => `<div><dt>${a}</dt><dd>${E(/^iPhone/.test(b) ? b : b[0].toUpperCase() + b.slice(1))}</dd></div>`).join('');
  return `<details class="tc-d"><summary>Ficha técnica y por qué tiene esta nota</summary><div class="tc-dg"><ul class="tc-b">${filas}</ul><dl>${d}</dl></div>
<p>${c.hab ? `Precio habitual de los últimos 30 días en Mercado Libre: ${M(c.hab)}. ` : 'Aún no tenemos 30 días de historial de este precio, así que cuenta como normal. '}</p>
<p class="tc-f">Fuentes: ${m.fuentes.map((s) => `<a href="${E(s.u)}" target="_blank" rel="noopener nofollow">${E(s.t)}</a>`).join(' · ')}</p></details>`;
};
const LOGO = '<img src="/logopng.png" alt="" width="34" height="34">';
const BAJA = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 7 9.5 13.5 13.5 9.5 21 17"/><polyline points="21 11 21 17 15 17"/></svg>';
const acciones = (c) => `<button type="button" class="tc-cb" data-cmp="${slug(c.modelo)}" aria-pressed="false">${LOGO}<span>Compáralo</span></button>`
  + (c.ml ? `<button type="button" data-hist="${slug(c.modelo)}">Historial de precio</button><button type="button" data-aviso="${slug(c.modelo)}" aria-pressed="false">${BAJA}<span>Recibir aviso si baja</span></button>` : '');
/* Lo que se puede pedir en «Que tenga»: todo lo marcado tiene que estar. */
const TIENE = { gps: ['GPS propio', (m) => m.gps === 'propio'], ecg: ['Electrocardiograma', (m) => m.ecg && m.ecgMx !== false], pagos: ['Pagos en México', (m) => m.pagosMx === true], nadar: ['Para nadar', (m) => /ATM/.test(m.agua) && !/^1 ATM/.test(m.agua)], semana: ['Una semana de batería', (m) => batNota(m) >= 7], apps: ['Tienda de apps', (m) => m.apps] };
const tarjeta = (c, i) => `<li class="tc-c" id="${slug(c.modelo)}" data-k="${[c.m.ios && 'iphone', c.m.android && 'android'].filter(Boolean).join(' ')}" data-f="${Object.keys(TIENE).filter((k) => TIENE[k][1](c.m)).join(' ')}" data-m="${E(c.m.marca)}" data-p="${c.pr}" data-t="${[...new Set([c, ...otras(c)].flatMap((x) => x.ti.map((t) => t.t)))].join(' ')}" data-g="" data-n="${c.nota.toFixed(3)}" data-q="${c.q.toFixed(3)}" data-b="${batNota(c.m)}" data-s="${c.s.sal}">
<div class="tc-r"><span class="tc-pos">${i}</span><a href="#ficha=${slug(c.modelo)}" tabindex="-1" aria-hidden="true">${foto(c)}</a></div>
<div class="tc-i"><h3><a href="#ficha=${slug(c.modelo)}">${E(c.modelo)}</a></h3><p class="tc-v">${[c.tam, `Para ${conQue(c.m)}`.replace(/^Para solo /, 'Solo para '), bateria(c.m).split(',')[0], c.m.gps === 'propio' ? 'GPS propio' : c.m.gps === 'no' ? 'Sin GPS' : 'GPS del celular'].filter(Boolean).map(E).join(' · ')}</p>
<p>${conviene(c)}</p>${c.m.aviso ? `<p class="tc-w">${E(c.m.aviso)}</p>` : ''}${versiones(c, 'top_smartwatches')}</div>
<div class="tc-s"><div class="tc-n"><b>${F(c.nota)}</b><span>Nota</span></div><div><b>${F(c.q)}</b><span>Características</span></div><div><b>${F(c.hoy)}</b><span>Precio de hoy</span></div></div>
<div class="tc-k"><strong>${pl(c)}</strong><small>${estado(c)}</small>${boton(c, 'top_smartwatches')}</div>
<div class="tc-a">${acciones(c)}</div>
${detalle(c)}</li>`;
/* Cómo está el precio de hoy frente a sus últimos 30 días. */
const estado = (c) => {
  const [min, , n] = MIN30[c.id] || [];
  if (!c.ml) return 'En la tienda oficial de HONOR';
  if (!c.hab || !(n >= 14)) return 'Aún sin historial suficiente';
  const dif = Math.round((c.ml.p / c.hab - 1) * 100);
  if (c.ml.p <= min && dif <= -3) return `Su precio más bajo en 30 días (${-dif}% menos que lo habitual)`;
  if (dif <= -3) return `${-dif}% menos que lo habitual`;
  if (dif >= 3) return `${dif}% más que lo habitual`;
  return 'Su precio habitual';
};
const mejor = (L, f, ok = () => true) => L.filter(ok).sort((a, b) => f(b) - f(a) || b.nota - a.nota)[0];
const g = top[0], ios = mejor(top, (c) => c.nota, (c) => c.m.ios && !c.m.android), dep = mejor(top, (c) => c.s.gps * 10 + c.nota, (c) => c !== g && c.m.gps === 'propio' && c.m.ios && c.m.android);
const rapidas = [
  ['El de mejor nota', g, `Nota ${F(g.nota)}`],
  ['Si tienes iPhone y quieres apps', ios, (c) => `Nota ${F(c.nota)}`],
  ['Si tienes Android y quieres apps', mejor(top, (c) => c.nota, (c) => c.m.android && c.m.apps && c.m.pagosMx === true && c.m.marca !== 'Garmin'), (c) => `Nota ${F(c.nota)}`],
  ['Para correr y entrenar', dep, (c) => `Nota ${F(c.nota)}`],
  ['El mejor hasta $3,000', mejor(top, (c) => c.nota, (c) => c.pr <= 3000), (c) => `Nota ${F(c.nota)}`],
].filter((x) => x[1]).map(([t, c, d]) => `<li><a href="#ficha=${slug(c.modelo)}" tabindex="-1" aria-hidden="true">${foto(c)}</a><div><span>${t}</span><a href="#ficha=${slug(c.modelo)}">${E(c.modelo)}</a><small>${typeof d === 'function' ? d(c) : d} · ${pl(c)}</small></div></li>`).join('');

const [a, mm, d] = hoyMx.split('-'), MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][mm - 1];
const titulo = `Los ${top.length} mejores smartwatches en México (${MES} ${a})`;
const desc = `Los ${top.length} mejores smartwatches en México con nota propia: salud, batería, GPS y precio de hoy. Para iPhone y Android, con fuentes y precios revisados.`;
const faq = [
  ['¿Cuál es el mejor smartwatch en México hoy?', `Con nuestra nota, el ${g.modelo}, con ${F(g.nota)} de 10.${ios ? ` Si tienes iPhone y quieres apps, el ${ios.modelo}, con ${F(ios.nota)}.` : ''} La nota incluye el precio de hoy, así que puede cambiar.`],
  ['¿Sirve cualquier smartwatch con mi celular?', 'No. El Apple Watch solo funciona con iPhone, y los Samsung Galaxy Watch, el Pixel Watch y el Xiaomi Watch 5 solo con Android. Usa el filtro «Tu celular» para ver los que te sirven.'],
  ['¿Por qué su batería dice menos días que el anuncio?', 'Porque muchos anuncios ponen la duración en uso ligero. Nosotros comparamos la de uso normal. Si la marca solo publica la de uso ligero, la contamos al 65% para no darle ventaja.'],
  ['¿Un smartwatch puede medir la presión arterial?', 'Casi ninguno. De los que calificamos, solo el Huawei Watch D2 la mide con una correa que se infla. Los Samsung la estiman y hay que calibrarlos con un tensiómetro. Ninguno sustituye una consulta médica.'],
  ['¿Puedo pagar con el reloj en México?', 'Con Apple Watch, Samsung Galaxy Watch, Pixel Watch y los Garmin de la lista sí, si tu banco está incluido. En otros no lo pudimos confirmar y lo decimos en su ficha.'],
  ['¿Puedo saber cuándo baja de precio?', 'Sí. Toca «Recibir aviso si baja» y elige correo, notificación en tu teléfono o los dos. También puedes abrir su historial de los últimos 30 días. Está en los que se venden en Mercado Libre.'],
  ['¿Las marcas pagan por aparecer?', 'No. Ganamos una comisión si compras desde nuestros enlaces, pero la comisión no entra en la nota ni cambia el orden.'],
];
const ORG = { '@type': 'Organization', name: 'comparalo.mx', url: 'https://comparalo.mx/' };
const ld = { '@context': 'https://schema.org', '@graph': [
  { '@type': 'Article', headline: titulo, description: desc, image: 'https://comparalo.mx/fotos/og/celulares-og.jpg', inLanguage: 'es-MX', datePublished: N.fecha, dateModified: hoyMx, author: ORG, publisher: ORG, mainEntityOfPage: URL_ },
  { '@type': 'BreadcrumbList', itemListElement: [['Inicio', '/'], ['Smartwatches', '/tecnologia/smartwatches/'], ['Mejores smartwatches en México', RUTA]].map(([name, u], i) => ({ '@type': 'ListItem', position: i + 1, name, item: 'https://comparalo.mx' + u })) },
  { '@type': 'ItemList', name: 'Mejores smartwatches en México', numberOfItems: top.length, itemListElement: top.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.modelo, url: `${URL_}#${slug(c.modelo)}` })) },
  { '@type': 'FAQPage', mainEntity: faq.map(([q, r]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: r } })) },
] };
/* Lo que la ficha agrega: datos del anuncio que no entran en la nota. */
const extra = (c) => {
  const t = c.p._mlAtributos || {}, f = [], pon = (n, v) => { if (v && !/^(-|N\/A)$/i.test(v)) f.push([n, String(v)]); };
  pon('Lanzamiento', c.m.anio && String(c.m.anio));
  pon('Color', String(c.p.especs?.color || t['Color de la caja'] || '').replace(/\.$/, ''));
  pon('Material de la correa', t['Material de la correa']);
  pon('Idiomas', t.Idiomas);
  return { x: f, xf: 'El lanzamiento sale de nuestras fuentes; lo demás, del anuncio.' };
};
/* De cada foto de ML viaja solo su clave: el navegador pide el tamaño que le toca. */
const fotos = (c) => { const v = [c.p.imagen, ...(c.p._mlFotos || [])].filter(Boolean).map((u) => (u.match(/mlstatic\.com\/D_NQ_NP_(?:2X_)?(\d+-ML[A-Z]\d+_\d+)-/) || [])[1] || u); return [...new Set(v)].slice(0, 8); };
const r1 = (x) => (x == null ? null : Math.round(x * 100) / 100);
const datos = todos.map((c) => { const t = top.includes(c) ? 1 : 0; return {
  i: slug(c.modelo), t, n: c.modelo, c: CAT, v: c.id, gb: c.tam || conQue(c.m), l: c.ml ? c.ml.l : c.ti[0].l, pm: c.ml ? c.ml.p : c.pr, ti: c.ti, ...(t ? { f: fotos(c), ...extra(c) } : {}),
  g: c.p.imagen ? chica(c.p.imagen) : '', p: c.pr, n2: +F(c.nota), q: +F(c.q), h: +F(c.hoy), e: estado(c), s: Object.fromEntries(Object.keys(K).map((k) => [k, r1(c.s[k])])),
  d: { sal: salud(c.m), bat: bateria(c.m), gps: gpsTx(c.m), pan: pant(c.m), fun: funTx(c.m), agua: c.m.agua, res: c.m.marca },
}; });
const cfg = { sec: 'top_smartwatches', uno: 'smartwatch', varios: 'smartwatches', ninguno: 'Ningún smartwatch', otroM: 'otro smartwatch', k: 'celular', hist: [CAT], fav: CAT, url: '/tecnologia/smartwatches/', partes: Object.entries(K) };
const marcas = [...new Set(top.map((c) => c.m.marca))].sort();
/* Lo que sync-site.js escribe entre marcadores se conserva de la versión anterior. */
const dest = resolve(ROOT, '.' + RUTA + 'index.html'), viejo = existsSync(dest) ? readFileSync(dest, 'utf8') : '';
const ref = lee('guias/celulares/mejores-celulares-calidad-precio/index.html');
const zona = (n) => { const r = new RegExp(`<!-- ${n}:start -->[\\s\\S]*?<!-- ${n}:end -->`); return (viejo.match(r) || [`<!-- ${n}:start --><!-- ${n}:end -->`])[0]; };
const gaLocal = ref.match(/<script>\(function\(\)\{try\{var s=null[\s\S]*?<\/script>/)[0];
const iconos = ref.match(/<link rel="icon"[^\n]*\n<link rel="icon"[^\n]*/)[0];
const radios = (n, l) => l.map(([v, t], i) => `<label><input type="radio" name="${n}" value="${v}"${i ? '' : ' checked'}>${t}</label>`).join('');
/* Por qué no llegó: el precio si pesa más, o su parte más floja. */
const motivo = (c) => +c.nota.toFixed(1) >= NOTA_MIN ? 'Llegó al 7, pero otros tienen mejor nota.' : (c.m.sinSoporte ? 'Ya no recibe versiones nuevas. ' : '') + (c.valor < 5.8 ? 'Caro para lo que ofrece.' : c.hab && c.momento < 5 ? 'Hoy está más caro que lo habitual.' : `Lo más flojo: ${DICE[orden(c).at(-1)[0]]}.`);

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
<body class="tc" data-guide-id="mejores-smartwatches-mexico" data-category="tecnologia_smartwatches">
${zona('cmx-header')}
${zona('cmx-bc')}
<main class="tc-main">
<header>
<h1>Los ${top.length} mejores smartwatches en México</h1>
<p class="tc-lead">Calificamos ${todos.length} modelos que se venden hoy en Mercado Libre y en la tienda de HONOR. La nota junta lo que ofrece cada reloj con lo que cuesta hoy, así que el orden cambia cuando cambian los precios. Antes de elegir, revisa que funcione con tu celular.</p>
<p class="tc-meta">Precios del ${+d} de ${MES} de ${a}. Si compras desde nuestros enlaces ganamos una comisión, sin costo extra para ti y sin que cambie la nota. <a href="#como">Cómo calificamos</a></p>
</header>
<section aria-labelledby="rap"><h2 id="rap">Respuesta rápida</h2><ul class="tc-q">${rapidas}</ul></section>
<section aria-label="Smartwatches calificados">
<div class="tc-lay tc-lay2">
<form class="tc-fil" id="tc-fil" aria-label="Filtrar smartwatches">
<div class="tc-fh"><b>Filtrar</b><button type="button" id="tc-fx" aria-label="Cerrar filtros">×</button></div>
<fieldset><legend>Tu celular</legend>${radios('k', [['', 'Cualquiera'], ['iphone', 'iPhone'], ['android', 'Android']])}</fieldset>
<fieldset><legend>Precio</legend>${radios('p', [['0-1e9', 'Todos'], ['0-1500', 'Hasta $1,500'], ['0-3000', 'Hasta $3,000'], ['0-7000', 'Hasta $7,000'], ['0-10000', 'Hasta $10,000'], ['10000.01-1e9', 'Más de $10,000']])}</fieldset>
<fieldset><legend>Que tenga</legend>${Object.entries(TIENE).map(([k, [t]]) => `<label><input type="checkbox" name="f" value="${k}">${t}</label>`).join('')}</fieldset>
<fieldset><legend>Nota</legend>${radios('n', [['0-10', 'Todas'], ['8-10', 'De 8 a 10'], ['7.5-7.9', 'De 7.5 a 7.9'], ['7-7.4', 'De 7 a 7.4']])}</fieldset>
<label class="tc-fs">Tienda<select name="t"><option value="">Todas</option><option value="ml">Mercado Libre</option><option value="honor">HONOR</option></select></label>
<label class="tc-fs">Marca<select name="m"><option value="">Todas</option>${marcas.map((x) => `<option>${x}</option>`).join('')}</select></label>
<div class="tc-fp"><button type="button" class="tc-x" id="tc-fl" hidden>Quitar filtros</button><button type="button" class="tc-go" id="tc-fv">Ver ${top.length} smartwatches</button></div>
</form>
<div class="tc-lc">
<div class="tc-bar"><button type="button" class="tc-x" id="tc-fb" aria-expanded="false" aria-controls="tc-fil">Filtrar</button><p id="tc-cta" aria-live="polite">${top.length} smartwatches</p>
<label>Ordenar<select id="tc-o"><option value="n">Mejor nota</option><option value="q">Características</option><option value="b">Más batería</option><option value="s">Salud</option><option value="p">Menor precio</option></select></label></div>
<ol class="tc-l" id="tc-l">
${top.map((c, i) => tarjeta(c, i + 1)).join('\n')}
</ol>
</div></div></section>
${resto.length ? `<section aria-labelledby="resto"><h2 id="resto">Otros que calificamos</h2>
<p>No alcanzaron un lugar entre los ${top.length}. Pueden entrar si baja su precio.</p>
<div class="tc-t"><table><thead><tr><th>Modelo</th><th>Nota</th><th>Precio de hoy</th><th>Por qué</th></tr></thead><tbody>
${resto.map((c) => `<tr><td><a href="/tecnologia/smartwatches/#prod=${encodeURIComponent(c.id)}">${E(c.modelo)}</a></td><td>${F(c.nota)}</td><td>${pl(c)}</td><td>${E(motivo(c))}</td></tr>`).join('\n')}
</tbody></table></div></section>` : ''}
<section id="como" aria-labelledby="como-h"><h2 id="como-h">Cómo calificamos</h2>
<p>La ponderación es nuestra. Confirmamos las características con el fabricante o, si no las encontramos ahí, con medios especializados; las fuentes están en la ficha de cada reloj. No los probamos en persona ni medimos la precisión de sus sensores.</p>
<div class="tc-t"><table><thead><tr><th>Qué cuenta</th><th>Pesa</th><th>Qué miramos</th></tr></thead><tbody>
<tr><td>Salud</td><td>14%</td><td>Pulso, oxígeno, sueño, temperatura, electrocardiograma y si de verdad mide la presión.</td></tr>
<tr><td>Batería</td><td>12%</td><td>Días en uso normal, no el máximo del anuncio.</td></tr>
<tr><td>GPS y deporte</td><td>10%</td><td>GPS propio, doble banda, mapas, altímetro y buceo.</td></tr>
<tr><td>Pantalla</td><td>8%</td><td>Tipo, brillo, tamaño y si puede quedarse encendida.</td></tr>
<tr><td>Apps, pagos y llamadas</td><td>8%</td><td>Tienda de apps, pagos que funcionen en México, llamadas y música.</td></tr>
<tr><td>Resistencia</td><td>4%</td><td>Agua y cristal.</td></tr>
<tr><td>Respaldo</td><td>4%</td><td>Presencia de la marca en México y si el reloj sigue recibiendo versiones nuevas. Es criterio nuestro.</td></tr>
<tr><td>Precio de hoy</td><td>40%</td><td>25% contra otros con características parecidas y 15% contra su propio precio de los últimos 30 días.</td></tr>
</tbody></table></div>
<p>La nota final nunca pasa de la de características por más de un punto: lo barato no vuelve bueno a un reloj flojo. Si está en dos tiendas, usamos el precio más bajo.</p>
<h3>Qué pedimos para entrar</h3>
<ul><li>Ser de una marca con ficha técnica pública que podamos comprobar. Otras ${N.sinNota} publicaciones de nuestro catálogo no entran, sobre todo relojes de marcas poco conocidas: sus datos solo están en el anuncio y a veces se contradicen.</li><li>Nota de ${NOTA_MIN} o más, y estar entre los ${TOTAL} mejores.</li><li>Que se venda hoy, con precio revisado en los últimos ${DIAS_PRECIO} días.</li><li>Un solo lugar por modelo: el de la versión con mejor nota.</li></ul></section>
<section aria-labelledby="faq"><h2 id="faq">Preguntas frecuentes</h2>${faq.map(([q, r]) => `<h3>${E(q)}</h3><p>${E(r)}</p>`).join('')}</section>
<section aria-labelledby="mas"><h2 id="mas">Sigue comparando</h2>
<ul><li><a href="/tecnologia/smartwatches/">Todos los smartwatches</a></li><li><a href="/guias/tecnologia/como-elegir-smartwatch/">Cómo elegir un smartwatch</a></li><li><a href="/guias/celulares/mejores-celulares-mexico/">Los mejores celulares en México</a></li><li><a href="/guias/laptops/mejores-laptops-mexico/">Las mejores laptops en México</a></li></ul></section>
</main>
${zona('cmx-related')}
${zona('cmx-footer')}
<div class="tc-dock" id="tc-dock" role="region" aria-label="Smartwatches para comparar" hidden>
<ul id="tc-dock-l"></ul><select id="tc-dock-s" aria-label="Agregar otro smartwatch"></select>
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
console.log(`${top.length} de ${todos.length} modelos con precio vigente · título ${titulo.length}, descripción ${desc.length}`);
for (const c of todos) console.log(` ${F(c.nota)}  car ${F(c.q)}  hoy ${F(c.hoy)}  ${M(c.pr)} ${c.ti[0].t}  ${c.modelo} ${c.tam}`);
if (!DRY) { mkdirSync(resolve(dest, '..'), { recursive: true }); writeFileSync(dest, html); }
