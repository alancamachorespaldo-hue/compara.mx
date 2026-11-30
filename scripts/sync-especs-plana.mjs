/**
 * sync-especs-plana.mjs — lleva las CARACTERÍSTICAS de la base al array JS de la página, SOLO
 * donde la tarjeta las tiene vacías, en toda página cuyas TARJETAS sean planas (cada
 * característica es un campo de la tarjeta, no un objeto `especs`). La contraparte de specs de
 * `sync-html.js`, que solo sincroniza precios, enlaces y `activo`.
 *
 * DOS FORMAS DE BASE, UNA DE TARJETA. En las categorías `especsPlanas` (microondas,
 * refrigeradores, lavadoras, ollas, televisiones) la base también guarda campos sueltos. En otras
 * (freidoras, laptops, proteína y los suplementos, streaming, bicis) la base guarda un objeto
 * `especs` pero la página pinta campos planos: el valor se busca en el campo del producto y, si no
 * está, en `especs[campo]`. Las páginas cuyas tarjetas sí tienen un objeto `especs` (cafeteras,
 * audífonos, smartwatches, consolas…) no son de este script: las lleva `sync-especs.mjs`.
 *
 * CÓMO. Por cada producto de la página, para cada campo que la tarjeta tiene vacío (null, [], {}),
 * si la base tiene un valor, se escribe. Nunca pisa un valor puesto a mano ni inventa campos que la
 * tarjeta no pinta (lo garantiza `escribirEspecs`, que además re-parsea el array antes de escribir).
 *
 * EMPAREJA por `linkML`, luego `mlId`, luego nombre normalizado, y por `id` SOLO si el nombre
 * también coincide: en varias categorías la página numera 1, 2, 3… y la base usa su propio id, así
 * que casar por id a secas metería las características de otro producto.
 *
 * Uso: node scripts/sync-especs-plana.mjs [--categoria=microondas,freidoras | --todas] [--aplicar]
 *   --todas: toda categoría registrada con tarjetas planas. Sin --aplicar: simula y reporta.
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { pathToFileURL } from 'url';
import { leerArray, escribirEspecs, repararTipos, tiposDePagina, aTipoDePagina } from './_html-precios.js';
import { CATEGORIAS } from './categorias.js';
import { enRango } from './descubrir-catalogo.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const APLICAR = process.argv.includes('--aplicar');
const TODAS = process.argv.includes('--todas');
const arg = k => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=')[1] || '';
const CATS = arg('categoria').split(',').map(s => s.trim()).filter(Boolean);

// Campos que NO se tocan aquí: identidad, precios y enlaces (de otros scripts), lo social (de
// sync-social.mjs) y lo visual. `tipo` también, SALVO que la categoría lo declare como
// característica en su mapa (lavadoras: superior/frontal; freidoras: canasta/horno).
const EXCLUIR = new Set(['id', 'mlId', 'nombre', 'marca', 'tipo', 'precio', 'precioML', 'precioAmz',
  'linkML', 'linkAmz', 'img', 'imagen', 'activo', 'pausaML', 'pausaAmz', 'badges', 'estadoML',
  'estrellas', 'estrellasML', 'estrellasAmz', 'resenas', 'resenasML', 'resenasAmz', 'vendidos',
  'videoResena', 'especs']);

const vacio = v => v == null || v === '' || (Array.isArray(v) && !v.length)
  || (typeof v === 'object' && !Array.isArray(v) && v && !Object.keys(v).length);
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

/** Claves que la categoría declara como características (destinos de mapa, grupos y banderas). */
function clavesDeLaCategoria(cfg = {}) {
  const s = new Set();
  for (const d of Object.values(cfg.mapa ?? {})) for (const k of [].concat(d)) s.add(k);
  for (const k of Object.keys(cfg.grupos ?? {})) s.add(k);
  for (const k of Object.keys(cfg.banderas ?? {})) s.add(k);
  return s;
}

/** null si la página no es de este script (o no se puede leer), con el motivo. */
function tarjetasPlanas(cat) {
  if ((cat.tipo ?? 'plano') === 'familias') return { ok: false, motivo: 'página de familias' };
  const page = leerArray(resolve(ROOT, cat.file), cat.varName);
  if (!page.ok) return { ok: false, motivo: page.motivo };
  if (page.datos.some(p => 'especs' in p)) return { ok: false, motivo: 'tarjetas con objeto especs: las lleva sync-especs.mjs' };
  return { ok: true, page };
}

function sincronizar(clave) {
  const cat = CATEGORIAS[clave];
  if (!cat) return console.log(`· ${clave}: no existe en categorias.js`);
  const t = tarjetasPlanas(cat);
  if (!t.ok) return console.log(`· ${clave}: se omite (${t.motivo})`);

  /* Primero, reparar lo que un alta dejó con otro tipo: texto donde la página usa número o sí/no
     («6 L» → 6, «Sí» → true). Hasta el 30-nov-2026 el alta copiaba el formato de la base y la
     característica quedaba escrita pero invisible. Después se vuelve a leer la página. */
  const rep = repararTipos(resolve(ROOT, cat.file), cat.varName, { dryRun: !APLICAR });
  if (!rep.ok) console.log(`· ${clave}: reparar tipos ERROR: ${rep.motivo}`);
  else if (rep.campos) console.log(`· ${clave}: ${rep.campos} valores con el tipo equivocado en ${rep.cambios} tarjetas → ${APLICAR ? "reparados" : "por reparar"}`);
  if (rep.ok && rep.campos && APLICAR) t.page = leerArray(resolve(ROOT, cat.file), cat.varName);

  const base = JSON.parse(readFileSync(resolve(ROOT, 'scripts/merged-admin.json'), 'utf8'))[cat.datos || clave] || [];
  // Una página espejo (principal:false, sin bloque propio) usa las reglas de su categoría de datos.
  const cfg = cat.descubrir ?? CATEGORIAS[cat.datos]?.descubrir ?? {};
  const propias = clavesDeLaCategoria(cfg);
  // `enPagina`: claves que se llaman distinto en la tarjeta y en la base (laptops: os ← so).
  const alias = cfg.enPagina ?? {};
  const valor = (b, k) => [k, alias[k]].filter(Boolean)
    .map(c => (!vacio(b[c]) ? b[c] : b.especs?.[c])).find(x => !vacio(x));

  const byLink = new Map(), byMl = new Map(), byNom = new Map(), byId = new Map();
  for (const b of base) {
    if (b.linkML) byLink.set(b.linkML, b);
    if (b.mlId) byMl.set(b.mlId, b);
    byNom.set(norm(b.nombre), b);
    byId.set(String(b.id), b);
  }

  /* El valor se escribe con el TIPO que ya usa la página para esa clave: la base de proteína
     guarda `porciones: "14"` y la página `porciones: 14`, y un texto ahí rompe el costo por
     porción. La conversión es la misma del alta (`aTipoDePagina`: «300 g» → 300, «Sí» → true);
     lo que no se convierte sin adivinar no se escribe. */
  const tipoPag = tiposDePagina(t.page.datos);
  const conTipo = (k, v) => aTipoDePagina(v, tipoPag[k], k);
  let choques = 0, fueraDeRango = 0;

  const productos = [];
  let huecosTotales = 0, sinPareja = 0;
  for (const pg of t.page.datos) {
    const porId = byId.get(String(pg.id));
    const b = (pg.linkML && byLink.get(pg.linkML)) || (pg.mlId && byMl.get(pg.mlId))
      || byNom.get(norm(pg.nombre)) || (porId && norm(porId.nombre) === norm(pg.nombre) ? porId : null);
    if (!b) { sinPareja++; continue; }
    const campos = {}, relleno = {};
    for (const [k, v] of Object.entries(pg)) {
      if (EXCLUIR.has(k) && !propias.has(k)) continue;
      const rango = cfg.rangos?.[k];
      /* Un 0 en un campo con rango que empieza arriba de 0 es RELLENO, no un dato: las bicis de
         montaña traen `peso: 0` y `cargaMax: 0` para decir «sin dato». Cuenta como hueco. */
      const esRelleno = v === 0 && rango && rango[0] > 0;
      const bv = valor(b, k);
      if ((!vacio(v) && !esRelleno) || vacio(bv)) continue;
      if (!enRango(bv, rango)) { fueraDeRango++; continue; }
      const tv = conTipo(k, bv);
      if (tv === undefined) { choques++; continue; }
      if (!enRango(tv, rango)) { fueraDeRango++; continue; }     // «907 g» → 0.9 kg, también fuera
      campos[k] = tv;
      if (esRelleno) relleno[k] = ['0'];
    }
    const n = Object.keys(campos).length;
    if (n) { productos.push({ id: pg.id, linkML: pg.linkML, campos, relleno }); huecosTotales += n; }
  }

  const r = escribirEspecs(resolve(ROOT, cat.file), cat.varName, cat.tipo ?? 'plano', productos, { dryRun: !APLICAR });
  const estado = r.ok ? `${r.campos} campos ${APLICAR ? 'escritos' : 'por escribir'} en ${r.cambios} tarjetas` : `ERROR: ${r.motivo}`;
  console.log(`· ${clave}: ${productos.length} tarjetas con huecos (${huecosTotales} campos) → ${estado}`
    + (sinPareja ? ` · ${sinPareja} tarjetas sin pareja en la base` : '')
    + (choques ? ` · ${choques} valores con otro tipo que el de la página (no se escriben)` : '')
    + (fueraDeRango ? ` · ${fueraDeRango} valores fuera de rango (no se escriben)` : ''));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const claves = TODAS
    ? Object.keys(CATEGORIAS).filter(k => tarjetasPlanas(CATEGORIAS[k]).ok)
    : CATS;
  if (!claves.length) {
    console.error('Usa --categoria=microondas,freidoras o --todas.');
    process.exit(1);
  }
  for (const c of claves) sincronizar(c);
  if (!APLICAR) console.log('\n(simulación — nada escrito; agrega --aplicar)');
}
