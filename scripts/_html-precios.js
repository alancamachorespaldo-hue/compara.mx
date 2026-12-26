/**
 * _html-precios.js — la regla única para ESCRIBIR un precio dentro del array JS de una página.
 *
 * POR QUÉ EXISTE. El precio que ve el visitante no sale de `merged-admin.json`: sale del array
 * de productos escrito dentro del HTML de cada página. Hasta nov-2026 el único que lo parcheaba
 * era `ml-update.js`, de modo que actualizar la base sin pasar por él dejaba el sitio con el
 * precio viejo — la base decía $1,699 y la página seguía anunciando $1,920. Al montar el plan B
 * de precios (`precios-por-link.mjs`) hacía falta el mismo parcheo, y copiar las funciones habría
 * repetido el error de las listas duplicadas: dos copias que se desincronizan. Viven aquí y las
 * importan los dos.
 *
 * LO QUE NO HACE: no decide qué precio escribir ni valida saltos. Eso es de quien lo llama.
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';

/**
 * Si en `i` empieza una cadena o un comentario, devuelve la posición de su último carácter; si no,
 * `i`. Los corchetes y llaves de un NOMBRE no son código: el 25-dic-2026 un peluche llamado
 * «Cynthia ] Peluche Pokémon…» cortaba ahí la lectura del array, y la categoría entera (51
 * productos) se quedaba fuera del buscador y de los avisos sin que nada fallara.
 */
function saltaTexto(s, i) {
  const c = s[i];
  if (c === '"' || c === "'" || c === '`') {
    for (let j = i + 1; j < s.length; j++) {
      if (s[j] === '\\') j++;
      else if (s[j] === c) return j;
    }
    return s.length;
  }
  if (c === '/' && s[i + 1] === '/') { const f = s.indexOf('\n', i); return f < 0 ? s.length : f; }
  if (c === '/' && s[i + 1] === '*') { const f = s.indexOf('*/', i + 2); return f < 0 ? s.length : f + 1; }
  return i;
}

/** Delimita el array `varName` dentro del HTML. Devuelve {start,end} o null. */
export function locateArray(html, varName) {
  const m = html.match(new RegExp(`(?:const|var|let)\\s+${varName}\\s*=\\s*\\[`, 'm'));
  if (!m) return null;
  const start = html.indexOf('[', m.index);
  const fin = cierreDe(html, start);
  return fin < 0 ? null : { start, end: fin + 1 };
}

const BLOCK_ID_RX = /(?:^|[{,\s])["']?id["']?\s*:\s*["'`]?([^,"'`\s}]+)/;
const BLOCK_LINK_RX = /["']?linkML["']?\s*:\s*["'`]([^"'`]+)["'`]/;

/** Objetos de primer nivel del texto del array, con su id y su linkML. */
export function topBlocks(text) {
  const blocks = [];
  let depth = 0, s = -1;
  for (let i = 0; i < text.length; i++) {
    const f = saltaTexto(text, i);
    if (f !== i) { i = f; continue; }
    if (text[i] === '{') { if (depth++ === 0) s = i; }
    else if (text[i] === '}' && --depth === 0) {
      const body = text.slice(s, i + 1);
      blocks.push({
        s, e: i + 1,
        id: body.match(BLOCK_ID_RX)?.[1] ?? null,
        linkML: body.match(BLOCK_LINK_RX)?.[1] ?? null,
      });
    }
  }
  return blocks;
}

// Lee un número de un campo del bloque, venga como 90, "90" o "$2.44".
const campoNum = (block, campo) => {
  const m = block.match(new RegExp(`["']?\\b${campo}["']?\\s*:\\s*["']?\\$?([\\d.]+)`));
  return m ? parseFloat(m[1]) : null;
};
// Reescribe un campo derivado conservando su formato (número suelto o cadena con $).
const setCampo = (block, campo, valor) => block.replace(
  new RegExp(`(["']?\\b${campo}["']?\\s*:\\s*)(["'])?\\$?[\\d.]+(["'])?`),
  (_, pre, q1, q2) => pre + (q1 ? `${q1}$${valor.toFixed(2)}${q2 || q1}` : +valor.toFixed(2)),
);

/**
 * Escribe el precio en un bloque de producto. El costo por porción (y por 5 g / 1000 UI) se
 * recalcula: son precio ÷ porciones, y si no se tocan quedan mintiendo en la tarjeta.
 */
export function patchBlock(block, price) {
  let out = /["']?\bprecioML["']?\s*:/.test(block)
    ? block.replace(/(["']?\bprecioML["']?\s*:\s*)(null|[\d.]+)/, `$1${price}`)
    : block.replace(/(["']?\bprecio["']?\s*:\s*)[\d.]+/, `$1${price}`);
  const porciones = campoNum(out, 'porciones');
  if (porciones > 0) {
    const porPorcion = price / porciones;
    if (/["']?\bcostoPorPorcion["']?\s*:/.test(out)) out = setCampo(out, 'costoPorPorcion', porPorcion);
    const g = campoNum(out, 'contenidoGramos');
    if (/["']?\bcostoPor5g["']?\s*:/.test(out) && g > 0) out = setCampo(out, 'costoPor5g', price / (g / 5));
    const ui = campoNum(out, 'ui');
    if (/["']?\bcostoPor1000ui["']?\s*:/.test(out) && ui > 0) out = setCampo(out, 'costoPor1000ui', porPorcion / (ui / 1000));
  }
  return out;
}

/**
 * Lleva los precios de la base al array JS de una página.
 *
 * @param {string} abs       ruta absoluta del HTML
 * @param {string} varName   nombre del array dentro del HTML
 * @param {'plano'|'familias'} tipo
 * @param {Array<{id:string|number, linkML:string|null, precio:number}>} precios
 * @param {{dryRun?:boolean}} opts
 * @returns {{ok:boolean, motivo?:string, cambios:number, sinEncontrar:number, pedidos:number}}
 *
 * Se empareja por id y, si no coincide, por linkML: el id de la página no siempre es el de la
 * base (en streaming la base usa `streaming-2` y la página `2`), y sin esa segunda llave la
 * categoría entera se quedaba con el precio viejo mientras el script decía "sin cambios".
 * En las páginas de familias (celulares) el id vive en la variante, así que ahí manda el linkML,
 * que es único por variante.
 */
export function escribirPrecios(abs, varName, tipo, precios, opts = {}) {
  const vacio = { cambios: 0, sinEncontrar: 0, pedidos: precios.length };
  if (!existsSync(abs)) return { ok: false, motivo: 'no existe el archivo', ...vacio };
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, varName);
  if (!loc) return { ok: false, motivo: `sin array ${varName}`, ...vacio };

  const arrayText = html.slice(loc.start, loc.end);
  let text = arrayText;
  let cambios = 0;
  const hallados = new Set();

  if (tipo === 'familias') {
    // El precio se escribe en la variante, localizada por su linkML (único en todo el array).
    for (const p of precios) {
      if (!p.linkML) continue;
      const idx = text.indexOf(p.linkML);
      if (idx === -1) continue;
      const bs = text.lastIndexOf('{', idx);
      const be = text.indexOf('}', idx) + 1;
      if (bs < 0 || be <= bs) continue;
      hallados.add(p);
      let block = text.slice(bs, be);
      const antes = block;
      block = block.replace(/(precioML:\s*)[\d.]+/, `$1${p.precio}`);
      block = block.replace(/((?<!precioM)precio:\s*)[\d.]+/, `$1${p.precio}`);
      if (block === antes) continue;
      text = text.slice(0, bs) + block + text.slice(be);
      cambios++;
    }
  } else {
    const porId = new Map(), porLink = new Map();
    for (const p of precios) {
      porId.set(String(p.id), p);
      if (p.linkML) porLink.set(p.linkML, p);
    }
    // De atrás hacia adelante: cada parche cambia la longitud del texto y movería los índices
    // de los bloques siguientes.
    const blocks = topBlocks(arrayText).sort((a, b) => b.s - a.s);
    for (const b of blocks) {
      const p = (b.id != null ? porId.get(String(b.id)) : undefined) ?? (b.linkML ? porLink.get(b.linkML) : undefined);
      if (!p) continue;
      hallados.add(p);
      const antes = text.slice(b.s, b.e);
      const nuevo = patchBlock(antes, p.precio);
      if (nuevo === antes) continue;
      text = text.slice(0, b.s) + nuevo + text.slice(b.e);
      cambios++;
    }
  }

  // Cuántos productos de la base no aparecen en la página por ninguna de las dos llaves: es la
  // señal de que la página y la base no casan, y vale la pena decirlo en vez de callarlo.
  const sinEncontrar = precios.length - hallados.size;

  if (!cambios || opts.dryRun) return { ok: true, cambios, sinEncontrar, pedidos: precios.length };
  writeFileSync(abs, html.slice(0, loc.start) + text + html.slice(loc.end), 'utf8');
  return { ok: true, cambios, sinEncontrar, pedidos: precios.length };
}

// ── CARACTERÍSTICAS: base → página, solo donde la tarjeta las tiene vacías ────────

const _vacioValor = v => v == null || v === '' || (Array.isArray(v) && !v.length)
  || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);

// Serializa un valor como ya lo escriben las tarjetas (claves sin comillas en los objetos).
const _lit = v => {
  if (v === undefined || v === null) return 'null';
  if (typeof v === 'number') return Number.isFinite(v) ? String(+v.toFixed(2)) : 'null';
  if (typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return '[' + v.map(_lit).join(', ') + ']';
  if (typeof v === 'object') return '{ ' + Object.entries(v).map(([k, x]) => `${k}: ${_lit(x)}`).join(', ') + ' }';
  return JSON.stringify(String(v));
};

// Delimita el valor crudo de un campo desde `from`: null | número | 'cadena' | [..] | {..}.
function _leerValor(s, from) {
  let i = from;
  const c = s[i];
  if (c === '[' || c === '{') {
    const f = cierreDe(s, from);
    i = f < 0 ? s.length : f + 1;
    return { raw: s.slice(from, i), end: i };
  }
  if (c === '"' || c === "'" || c === '`') {
    const q = c; i++;
    for (; i < s.length; i++) { if (s[i] === '\\') { i++; continue; } if (s[i] === q) { i++; break; } }
    return { raw: s.slice(from, i), end: i };
  }
  for (; i < s.length; i++) { if (/[,}\n\r]/.test(s[i])) break; }
  return { raw: s.slice(from, i), end: i };
}

const _esVacioCrudo = raw => {
  const t = String(raw).trim();
  return t === 'null' || t === 'undefined' || t === '' || t === "''" || t === '""' || t === '``'
    || /^\[\s*\]$/.test(t) || /^\{\s*\}$/.test(t);
};

/**
 * El TIPO que la página usa para cada clave (el de la mayoría de sus tarjetas con valor):
 * { capacidad: 'number', ventana: 'boolean', funciones: 'array', … }.
 *
 * POR QUÉ. La base y la página no siempre guardan lo mismo con la misma forma: en freidoras la base
 * dice `capacidad: "6 L"`, `ventana: "Sí"` y la página pinta `capacidad: 6`, `ventana: true` (y
 * sus funciones exigen `typeof === 'number'`). Un alta que copiaba el texto dejaba la tarjeta con
 * el dato escrito y la característica invisible (30-nov-2026: 10 freidoras así).
 */
/* Identidad, precios, enlaces e imagen nunca se convierten: el `id` de freidoras es a veces un
   número y a veces 'ml_MLM…', y convertirlo dejaría la tarjeta sin id. */
const NO_CONVERTIR = new Set(['id', 'mlId', 'nombre', 'marca', 'modelo', 'precio', 'precioML',
  'precioAmz', 'linkML', 'linkAmz', 'img', 'imagen', 'badges']);

export function tiposDePagina(productos) {
  const cuenta = {};
  for (const p of productos) for (const [k, v] of Object.entries(p)) {
    if (v == null || v === '') continue;
    const t = Array.isArray(v) ? 'array' : typeof v;
    (cuenta[k] ??= {})[t] = (cuenta[k][t] || 0) + 1;
  }
  const out = {};
  for (const [k, c] of Object.entries(cuenta)) out[k] = Object.entries(c).sort((a, b) => b[1] - a[1])[0][0];
  return out;
}

/**
 * Convierte `valor` al tipo que la página usa para `campo`. undefined si no se puede sin adivinar.
 *   número  ← "6 L" → 6 · "1700 W" → 1700 · "1.7 kW" → 1700 · "200 °C" → 200 · "4,5 kg" → 4.5
 *             · "1 TB" → 1000 (las páginas cuentan el almacenamiento en GB)
 *             (y "3800 g" → 3.8 solo en un campo de peso, que las páginas guardan en kg).
 *   booleano ← "Sí"/"No".
 *   texto   ← número.
 * Un texto que no empieza por un número («Mediana», «N/D») no se convierte: se deja vacío antes
 * que inventar una cifra.
 */
export function aTipoDePagina(valor, tipo, campo = '') {
  if (valor == null || valor === '') return undefined;
  const tv = Array.isArray(valor) ? 'array' : typeof valor;
  if (!tipo || tipo === tv || NO_CONVERTIR.has(campo)) return valor;
  if (tipo === 'number' && tv === 'string') {
    const m = valor.trim().replace(',', '.').match(/^(-?\d+(?:\.\d+)?)\s*([a-zA-Z°]*)/);
    if (!m) return undefined;
    let n = parseFloat(m[1]);
    const u = m[2].toLowerCase();
    if (u === 'kw') n *= 1000;
    else if (u === 'tb') n *= 1000;          // almacenamiento: la página cuenta en GB (1 TB → 1000)
    else if ((u === 'g' || u === 'gr') && /peso/i.test(campo)) n /= 1000;
    return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : undefined;
  }
  if (tipo === 'boolean' && tv === 'string') {
    const t = valor.trim().toLowerCase();
    return /^(s[ií]|true)$/.test(t) ? true : /^(no|false)$/.test(t) ? false : undefined;
  }
  if (tipo === 'string' && tv === 'number') return String(valor);
  return undefined;
}

/**
 * Repara las tarjetas cuyo valor es TEXTO donde la página usa número o sí/no (lo que dejaba un alta
 * antes de `aTipoDePagina`). Solo convierte lo que se lee sin adivinar («6 L» → 6, «Sí» → true);
 * lo demás se queda como está y se reporta. Misma red de seguridad: re-parsea antes de escribir.
 */
export function repararTipos(abs, varName, opts = {}) {
  const nada = { ok: true, cambios: 0, campos: 0, sinConvertir: [] };
  if (!existsSync(abs)) return { ...nada, ok: false, motivo: 'no existe el archivo' };
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, varName);
  if (!loc) return { ...nada, ok: false, motivo: `sin array ${varName}` };
  const arrayText = html.slice(loc.start, loc.end);
  let actuales;
  try { actuales = new Function('return ' + arrayText)(); } catch (e) { return { ...nada, ok: false, motivo: e.message }; }
  const tipos = tiposDePagina(actuales);
  const bloquesOrig = topBlocks(arrayText);
  const blocks = [...bloquesOrig].sort((a, b) => b.s - a.s);
  let text = arrayText, cambios = 0, campos = 0;
  const sinConvertir = [];
  for (const b of blocks) {
    let block = text.slice(b.s, b.e);
    let obj; try { obj = new Function('return (' + block.trim().replace(/,\s*$/, '') + ')')(); } catch (_) { continue; }
    let tocado = false;
    for (const [k, v] of Object.entries(obj ?? {})) {
      const t = tipos[k];
      if (NO_CONVERTIR.has(k) || typeof v !== 'string' || v === '' || (t !== 'number' && t !== 'boolean')) continue;
      const nv = aTipoDePagina(v, t, k);
      if (nv === undefined) { sinConvertir.push({ id: obj.id, campo: k, valor: v }); continue; }
      const rx = new RegExp(`([{,\\s]["'\`]?)${k}(["'\`]?)\\s*:\\s*`);
      const m = rx.exec(block); if (!m) continue;
      const vs = m.index + m[0].length;
      const { end } = _leerValor(block, vs);
      block = block.slice(0, vs) + _lit(nv) + block.slice(end);
      campos++; tocado = true;
    }
    if (!tocado) continue;
    text = text.slice(0, b.s) + block + text.slice(b.e);
    cambios++;
  }
  if (!cambios || opts.dryRun) return { ok: true, cambios, campos, sinConvertir };
  try {
    const arr = new Function('return ' + text)();
    if (!Array.isArray(arr) || arr.length !== bloquesOrig.length) throw new Error('cambió la cuenta de productos');
  } catch (e) {
    return { ...nada, ok: false, motivo: `el array quedaría roto (${e.message}): no se tocó la página` };
  }
  writeFileSync(abs, html.slice(0, loc.start) + text + html.slice(loc.end), 'utf8');
  return { ok: true, cambios, campos, sinConvertir };
}

// Si el campo YA EXISTE en el bloque y su valor está vacío, lo reemplaza. Nunca lo crea (la
// tarjeta solo pinta las claves que tiene) ni pisa un valor puesto.
// `opts.relleno`: valores crudos que cuentan como vacío para ESTE campo (p. ej. ['0'] en el peso de
// una bici, que la página usa de relleno: un peso de 0 kg no es un dato puesto a mano).
function _fijarCampoVacio(block, campo, valor, opts = {}) {
  const rx = new RegExp(`([{,\\s]["'\`]?)${campo}(["'\`]?)\\s*:\\s*`);
  const m = rx.exec(block);
  if (!m) return { block, changed: false };
  const vs = m.index + m[0].length;
  const { raw, end } = _leerValor(block, vs);
  if (!_esVacioCrudo(raw) && !(opts.relleno ?? []).includes(raw.trim())) return { block, changed: false };
  return { block: block.slice(0, vs) + _lit(valor) + block.slice(end), changed: true };
}

/**
 * Lleva CARACTERÍSTICAS de la base al array JS de una página, SOLO donde la tarjeta las tiene
 * vacías (null, [], {}, ''), sin pisar lo que ya esté puesto a mano. Hermano de `escribirPrecios`:
 * misma cirugía por bloque (empareja por id y, si no, por linkML) y la misma red de seguridad —el
 * array resultante se re-parsea y, si quedara roto, no se escribe nada—.
 *
 * Cada producto viaja como { id, linkML, campos: { clave: valor } }. Solo se escribe una clave que
 * YA EXISTA en el bloque: no se inventan campos que la tarjeta no pinta, porque un campo de más no
 * lo lee nadie y ensucia el array. Pensado para páginas `especsPlanas` (microondas, refrigeradores,
 * lavadoras, ollas, televisiones), donde base y página divergen porque `sync-html` no lleva specs.
 *
 * @returns {{ok:boolean, motivo?:string, cambios:number, campos:number, sinEncontrar:number, pedidos:number}}
 */
export function escribirEspecs(abs, varName, tipo, productos, opts = {}) {
  const vacio = { cambios: 0, campos: 0, sinEncontrar: 0, pedidos: productos.length };
  if (tipo === 'familias') return { ok: false, motivo: 'página de familias: a mano', ...vacio };
  if (!existsSync(abs)) return { ok: false, motivo: 'no existe el archivo', ...vacio };
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, varName);
  if (!loc) return { ok: false, motivo: `sin array ${varName}`, ...vacio };

  const arrayText = html.slice(loc.start, loc.end);
  const porId = new Map(), porLink = new Map();
  for (const p of productos) { porId.set(String(p.id), p); if (p.linkML) porLink.set(p.linkML, p); }

  // De atrás hacia adelante: cada parche cambia la longitud y movería los índices siguientes.
  const bloquesOrig = topBlocks(arrayText);
  const blocks = [...bloquesOrig].sort((a, b) => b.s - a.s);
  let text = arrayText;
  let cambios = 0, camposEsc = 0;
  const hallados = new Set();
  for (const b of blocks) {
    const p = (b.id != null ? porId.get(String(b.id)) : undefined) ?? (b.linkML ? porLink.get(b.linkML) : undefined);
    if (!p) continue;
    hallados.add(p);
    let block = text.slice(b.s, b.e);
    let tocado = false;
    for (const [campo, valor] of Object.entries(p.campos || {})) {
      if (_vacioValor(valor)) continue;
      const r = _fijarCampoVacio(block, campo, valor, { relleno: (p.relleno ?? {})[campo] });
      if (r.changed) { block = r.block; camposEsc++; tocado = true; }
    }
    if (!tocado) continue;
    text = text.slice(0, b.s) + block + text.slice(b.e);
    cambios++;
  }

  const sinEncontrar = productos.length - hallados.size;
  if (!cambios || opts.dryRun) return { ok: true, cambios, campos: camposEsc, sinEncontrar, pedidos: productos.length };

  // Red de seguridad: el array completo debe seguir parseando y con la misma cuenta de productos.
  try {
    const arr = new Function('return ' + text)();
    if (!Array.isArray(arr) || arr.length !== bloquesOrig.length) throw new Error('cambió la cuenta de productos');
  } catch (e) {
    return { ok: false, motivo: `el array quedaría roto (${e.message}): no se tocó la página`, ...vacio };
  }
  writeFileSync(abs, html.slice(0, loc.start) + text + html.slice(loc.end), 'utf8');
  return { ok: true, cambios, campos: camposEsc, sinEncontrar, pedidos: productos.length };
}

/**
 * El hermano de `escribirEspecs` para páginas de FAMILIAS (celulares). En una página plana cada
 * tarjeta es un producto y se empareja por id/linkML; aquí el bloque de nivel superior es una FAMILIA
 * (un modelo con sus variantes dentro) y las características del modelo —chip, pantalla, cámara, Hz,
 * NFC— viven en ese nivel, no en la variante. Se empareja por `modeloBase`, que es la llave de la
 * familia, y se rellena SOLO lo que la familia tenga vacío (null/''), nunca lo puesto a mano y nunca
 * una clave que la familia no tenga ya (la página solo pinta las claves que existen). Es lo que le
 * faltaba a las ~79 familias Android que se crearon a mano sin specs (HONOR 600, etc.): la tarjeta
 * pinta solo las características con valor, así que una familia con `chip:null, pantalla:null,
 * camPrincipal:null` sale enseñando únicamente la RAM y el almacenamiento de su variante.
 *
 * Cada familia viaja como { modeloBase, campos: { clave: valor } }. Misma red de seguridad que sus
 * hermanas: el array se re-parsea y, si quedara roto o con otra cuenta de familias, no se escribe nada.
 *
 * @returns {{ok:boolean, motivo?:string, cambios:number, campos:number, sinEncontrar:number, pedidos:number}}
 */
export function escribirEspecsFamilias(abs, varName, familias, opts = {}) {
  const vacio = { cambios: 0, campos: 0, sinEncontrar: 0, pedidos: familias.length };
  if (!existsSync(abs)) return { ok: false, motivo: 'no existe el archivo', ...vacio };
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, varName);
  if (!loc) return { ok: false, motivo: `sin array ${varName}`, ...vacio };

  const arrayText = html.slice(loc.start, loc.end);
  const porMB = new Map(familias.filter(f => f.modeloBase).map(f => [String(f.modeloBase), f]));
  const mbDe = block => (block.match(/[{,\s]["'`]?modeloBase["'`]?\s*:\s*["'`]([^"'`]+)["'`]/) || [])[1] ?? null;

  const bloquesOrig = topBlocks(arrayText);
  const blocks = [...bloquesOrig].sort((a, b) => b.s - a.s); // de atrás hacia adelante
  let text = arrayText, cambios = 0, camposEsc = 0;
  const hallados = new Set();
  for (const b of blocks) {
    let block = text.slice(b.s, b.e);
    const mb = mbDe(block);
    const f = mb ? porMB.get(mb) : null;
    if (!f) continue;
    hallados.add(f);
    let tocado = false;
    for (const [campo, valor] of Object.entries(f.campos || {})) {
      if (_vacioValor(valor)) continue;
      const r = _fijarCampoVacio(block, campo, valor);
      if (r.changed) { block = r.block; camposEsc++; tocado = true; }
    }
    if (!tocado) continue;
    text = text.slice(0, b.s) + block + text.slice(b.e);
    cambios++;
  }

  const sinEncontrar = familias.length - hallados.size;
  if (!cambios || opts.dryRun) return { ok: true, cambios, campos: camposEsc, sinEncontrar, pedidos: familias.length };

  try {
    const arr = new Function('return ' + text)();
    if (!Array.isArray(arr) || arr.length !== bloquesOrig.length) throw new Error('cambió la cuenta de familias');
  } catch (e) {
    return { ok: false, motivo: `el array quedaría roto (${e.message}): no se tocó la página`, ...vacio };
  }
  writeFileSync(abs, html.slice(0, loc.start) + text + html.slice(loc.end), 'utf8');
  return { ok: true, cambios, campos: camposEsc, sinEncontrar, pedidos: familias.length };
}

/**
 * Saca productos del array JS de una página, de verdad (no los oculta: los quita).
 *
 * POR QUÉ HACE FALTA. Mientras un producto retirado se marcaba en la base (`_eliminado`,
 * `activo:false`), `sync-pausas.js` lo quitaba de la página leyendo esa marca. Desde nov-2026
 * un producto que ya no existe en Mercado Libre se BORRA de `merged-admin.json`, así que esa
 * marca ya no está para que nadie la lea: si la página no se limpia en el mismo momento, la
 * tarjeta se queda ahí para siempre, sin nada en la base que la delate.
 *
 * RED DE SEGURIDAD: el array resultante se parsea antes de escribirlo. Si una coma mal quitada
 * lo dejara roto, no se escribe nada y se devuelve el motivo — una página con el JS roto no
 * enseña ningún producto, que es mucho peor que una tarjeta de más.
 *
 * No cubre las páginas de familias (celulares): ahí el producto es una variante dentro de una
 * familia y quitarla a ciegas puede dejar una familia vacía. Esas se reportan para mirarlas.
 *
 * @returns {{ok:boolean, motivo?:string, quitados:number, noEstaban:number}}
 */
export function quitarProductos(abs, varName, tipo, productos, opts = {}) {
  const vacio = { quitados: 0, noEstaban: productos.length };
  if (tipo === 'familias') return { ok: false, motivo: 'página de familias: hay que quitarlo a mano', ...vacio };
  if (!existsSync(abs)) return { ok: false, motivo: 'no existe el archivo', ...vacio };
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, varName);
  if (!loc) return { ok: false, motivo: `sin array ${varName}`, ...vacio };

  const arrayText = html.slice(loc.start, loc.end);
  const porId = new Map(), porLink = new Map();
  for (const p of productos) {
    porId.set(String(p.id), p);
    if (p.linkML) porLink.set(p.linkML, p);
  }

  // De atrás hacia adelante: cada corte mueve los índices de lo que viene después.
  const blocks = topBlocks(arrayText).sort((a, b) => b.s - a.s);
  let text = arrayText;
  const hallados = new Set();
  for (const b of blocks) {
    const p = (b.id != null ? porId.get(String(b.id)) : undefined) ?? (b.linkML ? porLink.get(b.linkML) : undefined);
    if (!p) continue;
    hallados.add(p);
    let ini = b.s, fin = b.e;
    // La coma que lo unía al vecino sobra: se lleva la de después si la hay, si no la de antes.
    let j = fin;
    while (j < text.length && /\s/.test(text[j])) j++;
    if (text[j] === ',') {
      fin = j + 1;
    } else {
      let k = ini - 1;
      while (k >= 0 && /\s/.test(text[k])) k--;
      if (text[k] === ',') ini = k;
    }
    text = text.slice(0, ini) + text.slice(fin);
  }

  const quitados = hallados.size;
  if (!quitados) return { ok: true, quitados: 0, noEstaban: productos.length };

  try {
    const arr = new Function('return ' + text)();
    if (!Array.isArray(arr)) throw new Error('el resultado no es un array');
  } catch (e) {
    return { ok: false, motivo: `el array quedaría roto (${e.message}): no se tocó la página`, quitados: 0, noEstaban: productos.length };
  }

  if (opts.dryRun) return { ok: true, quitados, noEstaban: productos.length - quitados };
  writeFileSync(abs, html.slice(0, loc.start) + text + html.slice(loc.end), 'utf8');
  return { ok: true, quitados, noEstaban: productos.length - quitados };
}

/**
 * Agrega productos NUEVOS al final del array JS de una página.
 *
 * POR QUÉ AQUÍ. Es la misma regla de siempre —el array del HTML es lo que ve el visitante— pero
 * al revés que `quitarProductos`. Vive junto a sus hermanas para que nadie vuelva a escribir una
 * segunda forma de tocar ese array.
 *
 * EL ESQUEMA LO MANDA LA PÁGINA, NO LA BASE. Cada categoría tiene su propio juego de campos
 * (proteína pinta `proteinaPorPorcion`, freidoras `potencia`) y el renderizador de la tarjeta lee
 * esos nombres. Así que las claves del bloque nuevo se copian del PRIMER producto que ya existe
 * en la página: lo que no sepamos entra como `null` —que es justo lo que esas páginas ya hacen
 * con las fichas incompletas— y nada se inventa ni se agrega una clave que nadie pinta.
 *
 * Igual que `quitarProductos`, PARSEA el array antes de escribirlo: si el bloque nuevo lo dejara
 * roto, la página no enseñaría ni un producto, que es mucho peor que no agregar el producto.
 *
 * @param {string} abs      ruta absoluta del HTML
 * @param {string} varName  nombre del array dentro del HTML
 * @param {'plano'|'familias'} tipo
 * @param {Array<object>} productos  objetos ya listos (sus claves se filtran contra el esquema)
 * @param {{dryRun?:boolean}} opts
 */
export function agregarProductos(abs, varName, tipo, productos, opts = {}) {
  const vacio = { agregados: 0, pedidos: productos.length };
  if (tipo === 'familias') return { ok: false, motivo: 'página de familias: la variante se agrega a mano', ...vacio };
  if (!existsSync(abs)) return { ok: false, motivo: 'no existe el archivo', ...vacio };
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, varName);
  if (!loc) return { ok: false, motivo: `sin array ${varName}`, ...vacio };

  const arrayText = html.slice(loc.start, loc.end);
  let actuales;
  try { actuales = new Function('return ' + arrayText)(); } catch (e) {
    return { ok: false, motivo: `el array de la página no se pudo leer (${e.message})`, ...vacio };
  }
  if (!Array.isArray(actuales)) {
    return { ok: false, motivo: 'el array de la página no es una lista', ...vacio };
  }
  /* Página sin ningún producto de ML todavía (teclados y mouse arrancó solo con Temu, 26-dic-2026):
     no hay de quién copiar el esquema, así que se usa la tarjeta plana estándar, la misma que
     llevan controles, consolas o freidoras. Solo si el llamador la pide (`opts.esquemaVacio`):
     una página que perdió sus productos por error no debe recibir un esquema inventado. */
  if (!actuales.length && !opts.esquemaVacio) {
    return { ok: false, motivo: 'la página no tiene ningún producto del que copiar el esquema', ...vacio };
  }

  const esquema = actuales.length ? Object.keys(actuales[0]) : [...opts.esquemaVacio];
  /* Claves a FORZAR aunque el primer producto de la página no las tenga. Hace falta para la clave
     `ofertas` de una ficha solo-HONOR (una tienda que no es ML): la tarjeta de cmx-list pinta la caja
     de HONOR leyendo `ofertas`, pero el esquema se copia del primer producto —que no la tiene— así que
     sin esto el campo se perdería y la tarjeta saldría sin precio ni botón. Se escriben tal cual
     (`lit`), sin el ajuste de tipo de página, porque la página no tiene un tipo previo para ellas. */
  const incluir = (opts.incluir || []).filter(k => !esquema.includes(k));
  const yaEstan = new Set(actuales.map(p => String(p.id)));
  const porLink = new Set(actuales.map(p => p.linkML).filter(Boolean));
  const nuevos = productos.filter(p => !yaEstan.has(String(p.id)) && !(p.linkML && porLink.has(p.linkML)));
  if (!nuevos.length) return { ok: true, agregados: 0, pedidos: productos.length, yaEstaban: productos.length };

  const lit = v => {
    if (v === undefined || v === null) return 'null';
    if (typeof v === 'number') return Number.isFinite(v) ? String(+v.toFixed(2)) : 'null';
    if (typeof v === 'boolean') return String(v);
    if (Array.isArray(v)) return '[' + v.map(lit).join(', ') + ']';
    if (typeof v === 'object') return '{ ' + Object.entries(v).map(([k, x]) => `${k}: ${lit(x)}`).join(', ') + ' }';
    return JSON.stringify(String(v));
  };
  /* Cada valor con el TIPO que ya usa la página para esa clave: la base de freidoras guarda
     «6 L» y «Sí», y la página pinta 6 y true. Lo que no se convierte sin adivinar entra vacío
     (null), que la tarjeta ya sabe esconder, en vez de un texto que la escondería igual. */
  const tipos = tiposDePagina(actuales);
  const comoPagina = (k, v) => { const r = aTipoDePagina(v, tipos[k], k); return r === undefined ? null : r; };
  const bloques = nuevos.map(p => {
    const campos = esquema.map(k => `    ${k}: ${lit(comoPagina(k, p[k]))},`);
    for (const k of incluir) if (p[k] != null) campos.push(`    ${k}: ${lit(p[k])},`);
    return '  {\n' + campos.join('\n') + '\n  }';
  });

  const cierre = arrayText.lastIndexOf(']');
  let antes = arrayText.slice(0, cierre).replace(/\s*$/, '');
  if (!antes.replace(/\s/g, '').endsWith('[')) antes += antes.endsWith(',') ? '' : ',';
  const text = `${antes}\n${bloques.join(',\n')},\n]`;

  try {
    const arr = new Function('return ' + text)();
    if (!Array.isArray(arr) || arr.length !== actuales.length + nuevos.length) throw new Error('cuenta inesperada');
  } catch (e) {
    return { ok: false, motivo: `el array quedaría roto (${e.message}): no se tocó la página`, ...vacio };
  }

  if (opts.dryRun) return { ok: true, agregados: nuevos.length, pedidos: productos.length };
  writeFileSync(abs, html.slice(0, loc.start) + text + html.slice(loc.end), 'utf8');
  return { ok: true, agregados: nuevos.length, pedidos: productos.length };
}

/**
 * Lee y PARSEA el array JS de una página, para poder decidir antes de escribir.
 *
 * Existe porque las páginas de familias no se pueden tratar a ciegas: para saber si un catálogo
 * nuevo es una variante de una familia que ya está —y de cuál— hay que leer la página primero.
 *
 * @returns {{ok:boolean, motivo?:string, datos?:Array<object>}}
 */
export function leerArray(abs, varName) {
  if (!existsSync(abs)) return { ok: false, motivo: 'no existe el archivo' };
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, varName);
  if (!loc) return { ok: false, motivo: `sin array ${varName}` };
  try {
    const datos = new Function('return ' + html.slice(loc.start, loc.end))();
    if (!Array.isArray(datos)) throw new Error('no es un array');
    return { ok: true, datos };
  } catch (e) {
    return { ok: false, motivo: `el array ${varName} no se pudo leer (${e.message})` };
  }
}

/** Cierre del `[` o `{` que abre en `i`, dentro de `txt`. -1 si no cierra. */
function cierreDe(txt, i) {
  const abre = txt[i], cierra = abre === '[' ? ']' : '}';
  let d = 0;
  for (let j = i; j < txt.length; j++) {
    const f = saltaTexto(txt, j);
    if (f !== j) { j = f; continue; }
    if (txt[j] === abre) d++;
    else if (txt[j] === cierra && --d === 0) return j;
  }
  return -1;
}

/** El `{…}` más interno que contiene la posición `idx`. En un array plano es el producto; en uno
 *  de familias, la variante. Devuelve [start,end] (incluye las llaves) o null. */
function objetoQueContiene(text, idx) {
  let depth = 0, start = -1;
  for (let i = idx; i >= 0; i--) {
    const c = text[i];
    if (c === '}') depth++;
    else if (c === '{') { if (depth === 0) { start = i; break; } depth--; }
  }
  if (start < 0) return null;
  const end = cierreDe(text, start);
  return end < 0 ? null : [start, end];
}

/**
 * Anota el campo `ofertas` en un objeto YA EXISTENTE del array de una página, SIN crear nada ni tocar
 * otros campos. Empareja por `linkML` (y si no, por `id`) y escribe sobre el `{…}` más interno que
 * contiene la coincidencia: en una página plana es el producto, en una de familias es la variante.
 * Es como se lleva a la página una oferta de otra tienda (HONOR) de un producto que ya está listado.
 * Valida que el array siga parseando; si quedara roto, no escribe nada (igual que los demás escritores).
 *
 * @param {Array<{match:{linkML?:string,id?:string}, ofertas:Array<object>}>} items
 * @returns {{ok:boolean, motivo?:string, escritos:number, pedidos:number, fallos:Array}}
 */
export function anotarOfertas(abs, varName, items, opts = {}) {
  const base = { escritos: 0, pedidos: items.length, fallos: [] };
  if (!existsSync(abs)) return { ok: false, motivo: 'no existe el archivo', ...base };
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, varName);
  if (!loc) return { ok: false, motivo: `sin array ${varName}`, ...base };

  let text = html.slice(loc.start, loc.end);
  let escritos = 0; const fallos = [];
  for (const it of items) {
    const m = it.match || {};
    let idx = -1;
    if (m.linkML) idx = text.indexOf(m.linkML);
    if (idx < 0 && m.id != null) {
      const rx = new RegExp('["\']?id["\']?\\s*:\\s*["\'`]?' + String(m.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      const mm = rx.exec(text); if (mm) idx = mm.index;
    }
    if (idx < 0) { fallos.push({ match: m, motivo: 'no está en la página' }); continue; }
    const obj = objetoQueContiene(text, idx);
    if (!obj) { fallos.push({ match: m, motivo: 'objeto no delimitado' }); continue; }
    const [s, e] = obj;
    const antes = text.slice(s, e + 1);
    const litArr = JSON.stringify(it.ofertas || []);
    let despues;
    if (/\bofertas\s*:/.test(antes)) {
      despues = antes.replace(/ofertas\s*:\s*\[[^\]]*\]/, 'ofertas: ' + litArr);
    } else {
      const cab = antes.slice(0, antes.lastIndexOf('}')).replace(/\s+$/, '');
      const sep = cab.endsWith('{') ? ' ' : (cab.endsWith(',') ? ' ' : ', ');
      despues = cab + sep + 'ofertas: ' + litArr + ' }';
    }
    text = text.slice(0, s) + despues + text.slice(e + 1);
    escritos++;
  }

  try {
    const arr = new Function('return ' + text)();
    if (!Array.isArray(arr)) throw new Error('no es un array');
  } catch (e) {
    return { ok: false, motivo: `el array quedaría roto (${e.message}): no se tocó la página`, escritos: 0, pedidos: items.length, fallos };
  }
  if (opts.dryRun) return { ok: true, escritos, pedidos: items.length, fallos };
  writeFileSync(abs, html.slice(0, loc.start) + text + html.slice(loc.end), 'utf8');
  return { ok: true, escritos, pedidos: items.length, fallos };
}

/** Un objeto plano en una línea, con el estilo del archivo: { id: "x", almacenamientoGB: 256 }. */
function objEnLinea(obj, esquema) {
  const lit = v => {
    if (v === undefined || v === null) return 'null';
    if (typeof v === 'number') return Number.isFinite(v) ? String(+v.toFixed(2)) : 'null';
    if (typeof v === 'boolean') return String(v);
    // Un array de PRIMITIVOS mantiene el estilo con espacios (`["a", "b"]`). Un array de objetos
    // —como `ofertas: [{tienda:'honor', …}]`— o un objeto suelto se vuelca con JSON.stringify, que
    // es JS válido (comillas dobles en las claves) y no pierde los campos anidados, que es justo lo
    // que pasaba al mapear lit sobre cada objeto (quedaba "[object Object]").
    if (Array.isArray(v)) {
      return v.every(x => x === null || typeof x !== 'object') ? '[' + v.map(lit).join(', ') + ']' : JSON.stringify(v);
    }
    if (typeof v === 'object') return JSON.stringify(v);
    return JSON.stringify(String(v));
  };
  return '{ ' + esquema.map(k => `${k}: ${lit(obj[k])}`).join(', ') + ' }';
}

/**
 * Agrega VARIANTES a las familias de una página de celulares (`tipo: 'familias'`).
 *
 * POR QUÉ NO SIRVE `agregarProductos` AQUÍ. En una página plana (proteína, freidoras) un
 * catálogo de Mercado Libre es una tarjeta, así que basta copiar el esquema del primer producto
 * y empujar el objeto al final del array. En celulares el array no guarda productos: guarda
 * FAMILIAS (iPhone 17 Pro) con sus variantes de almacenamiento dentro, y un catálogo nuevo es
 * una variante de una de ellas. Empujarlo al final crearía una familia fantasma sin nombre, sin
 * chip y sin pantalla que la página pintaría como un modelo más.
 *
 * LO QUE NUNCA HACE: inventar la familia. Esta función mete la variante en la familia que el
 * llamador le dice (por `modeloBase`, que es la llave de la página) y se niega —sin tocar el
 * archivo— si esa familia no está, si esa capacidad ya existe en ella o si el `mlId`/`linkML`
 * ya aparecen en otra variante del array. Meter un iPhone en la familia equivocada sería peor
 * que no publicarlo: quien entra a comparar 256 contra 512 GB vería dos teléfonos distintos
 * bajo el mismo nombre. Quién decide la familia está en `_familias-alta.js`.
 *
 * CÓMO ESCRIBE. Cirugía sobre el texto, no reescritura del array: cada variante que ya estaba se
 * copia tal cual, letra por letra, y lo único nuevo es una línea. Así el diff del commit enseña
 * exactamente lo que entró y el formato curado de las otras familias no se mueve. La variante
 * entra ORDENADA por capacidad, porque la página toma la primera como la de referencia y los
 * filtros de almacenamiento leen la lista en orden.
 *
 * RED DE SEGURIDAD: igual que sus hermanas, parsea el array resultante antes de escribirlo y
 * comprueba que el número de familias no cambió y que el de variantes subió exactamente en lo
 * que se pidió. Si algo no cuadra no se escribe nada: una página con el JS roto no enseña ni un
 * teléfono, que es mucho peor que no publicar el producto.
 *
 * @param {string} abs      ruta absoluta del HTML
 * @param {string} varName  nombre del array de familias
 * @param {Array<{modeloBase:string, variante:object}>} items
 * @param {{dryRun?:boolean}} opts
 * @returns {{ok:boolean, motivo?:string, agregadas:number, fallos:Array<{modeloBase:string,mlId:string|null,motivo:string}>}}
 */
export function agregarVariantes(abs, varName, items, opts = {}) {
  const vacio = { agregadas: 0, fallos: [] };
  if (!existsSync(abs)) return { ok: false, motivo: 'no existe el archivo', ...vacio };
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, varName);
  if (!loc) return { ok: false, motivo: `sin array ${varName}`, ...vacio };

  const arrayText = html.slice(loc.start, loc.end);
  let familias;
  try { familias = new Function('return ' + arrayText)(); } catch (e) {
    return { ok: false, motivo: `el array de la página no se pudo leer (${e.message})`, ...vacio };
  }
  if (!Array.isArray(familias) || !familias.length) {
    return { ok: false, motivo: 'la página no tiene ninguna familia', ...vacio };
  }

  const EOL = html.includes('\r\n') ? '\r\n' : '\n';
  const todas = familias.flatMap(f => f.variantes ?? []).filter(v => v && typeof v === 'object');
  // El esquema de la variante lo manda la PÁGINA, no la base: sus claves son las que lee el
  // renderizador de la tarjeta. Lo que no sepamos entra como `null`, igual que ya hacen las
  // variantes incompletas que están ahí.
  const esquemaGlobal = Object.keys(todas.reduce((a, b) => (Object.keys(b).length > Object.keys(a || {}).length ? b : a), todas[0]) ?? {});
  const mlIds = new Set(todas.map(v => v.mlId).filter(Boolean));
  const links = new Set(todas.map(v => v.linkML).filter(Boolean));
  const ids = new Set(todas.map(v => v.id).filter(Boolean));

  const fallos = [];
  const porFamilia = new Map();
  /* Las capacidades ocupadas de cada familia, CONTANDO las que entran en esta misma llamada.
     Mirar solo las que ya estaban en el HTML no basta: Mercado Libre tiene una ficha de catálogo
     por COLOR, así que de una tanda salen seis «iPhone 16 Plus 128 GB» —negro, blanco, rosa…—
     que son el mismo teléfono y el mismo hueco. Sin esto, las seis pasaban el filtro (cada una
     comparada contra la página original, donde no había ninguna) y la familia acababa con seis
     variantes de 128 GB. Visto el 27-nov-2026 en la primera tanda de verdad, 46 enlaces. */
  /* La LLAVE de una variante y su ORDEN dentro de la familia dependen de la página: en iPhone la
     variante es la capacidad sola (`almacenamientoGB`) y en Android es (capacidad, RAM). El
     llamador los pasa en `opts.clave` (qué hace única a una variante: el candado de duplicados) y
     `opts.pos` (el número por el que se ordena al insertarla). Sin opciones, el comportamiento de
     iPhone: capacidad. `clave` devuelve null cuando falta la llave, y entonces no se coloca. */
  const clave = opts.clave ?? (v => (v && v.almacenamientoGB > 0 ? v.almacenamientoGB : null));
  const posDe = opts.pos ?? (v => (v && v.almacenamientoGB) || 0);
  const ocupadas = new Map();
  const capsDe = i => {
    if (!ocupadas.has(i)) {
      ocupadas.set(i, new Set((familias[i].variantes ?? []).map(x => clave(x)).filter(x => x != null)));
    }
    return ocupadas.get(i);
  };
  for (const it of items) {
    const v = it.variante ?? {};
    const nota = m => fallos.push({ modeloBase: it.modeloBase, mlId: v.mlId ?? null, motivo: m });
    const i = familias.findIndex(f => f.modeloBase === it.modeloBase);
    if (i === -1) { nota(`no hay ninguna familia con modeloBase "${it.modeloBase}" en la página`); continue; }
    const k = clave(v);
    if (k == null) { nota('la variante no trae su llave (capacidad/RAM): no hay dónde colocarla'); continue; }
    if (capsDe(i).has(k)) {
      nota(`la familia ${it.modeloBase} ya tiene esa variante (${k})`); continue;
    }
    if (v.mlId && mlIds.has(v.mlId)) { nota(`el catálogo ${v.mlId} ya está en otra variante de la página`); continue; }
    if (v.linkML && links.has(v.linkML)) { nota('ese enlace ya está en otra variante de la página'); continue; }
    if (v.id && ids.has(v.id)) { nota(`el id "${v.id}" ya está en la página`); continue; }
    capsDe(i).add(k);
    if (v.mlId) mlIds.add(v.mlId);
    if (v.linkML) links.add(v.linkML);
    if (v.id) ids.add(v.id);
    if (!porFamilia.has(i)) porFamilia.set(i, []);
    porFamilia.get(i).push(v);
  }

  let pedidas = [...porFamilia.values()].reduce((n, l) => n + l.length, 0);
  if (!pedidas) return { ok: true, agregadas: 0, fallos };

  // Los bloques de primer nivel del texto son las familias, en el mismo orden que `familias`.
  const bloques = topBlocks(arrayText);
  if (bloques.length !== familias.length) {
    return { ok: false, motivo: 'el texto del array y su contenido no cuadran: no se toca la página', agregadas: 0, fallos };
  }

  let text = arrayText;
  // De atrás hacia adelante: cada inserción mueve los índices de lo que viene después.
  for (const i of [...porFamilia.keys()].sort((a, b) => b - a)) {
    const nuevas = porFamilia.get(i);
    const bloque = text.slice(bloques[i].s, bloques[i].e);
    const mv = bloque.match(/["']?variantes["']?\s*:\s*\[/);
    const vIni = mv ? bloque.indexOf('[', mv.index) : -1;
    const vFin = vIni >= 0 ? cierreDe(bloque, vIni) : -1;
    if (vFin < 0) {
      for (const v of nuevas) fallos.push({ modeloBase: familias[i].modeloBase, mlId: v.mlId ?? null, motivo: 'no se encontró su array `variantes` en el HTML' });
      pedidas -= nuevas.length;
      continue;
    }
    const vTexto = bloque.slice(vIni, vFin + 1);
    const partes = topBlocks(vTexto).map(b => vTexto.slice(b.s, b.e));
    /* El esquema se copia de la variante MÁS COMPLETA de la familia, no de la primera, y se le
       suman las claves que tengan las demás familias. La primera del iPhone 16 Plus no traía
       `mlId`, así que las seis variantes que entraron el 27-nov-2026 nacieron sin él: la base sí
       lo tenía y la página no, y eso es justo el dato con el que se vuelve a encontrar el
       producto en el catálogo. Una clave de más entra como `null`; una de menos se pierde. */
    const existentes = (familias[i].variantes ?? []).filter(v => v && typeof v === 'object');
    const rica = existentes.reduce((a, b) => (Object.keys(b).length > Object.keys(a || {}).length ? b : a), existentes[0]);
    const esquema = Object.keys(rica ?? {});
    for (const k of esquemaGlobal) if (!esquema.includes(k)) esquema.push(k);
    // Claves que trae la variante NUEVA y no está en ninguna de las que ya hay: así una variante
    // solo-HONOR mete su `ofertas` aunque las variantes de ML de la familia no lo tengan. Sin esto
    // objEnLinea escribiría solo el esquema viejo y la oferta se perdería (la tarjeta no la vería).
    for (const v of nuevas) for (const k of Object.keys(v)) if (!esquema.includes(k)) esquema.push(k);
    const posiciones = (familias[i].variantes ?? []).map(v => posDe(v));

    for (const v of nuevas.sort((a, b) => posDe(a) - posDe(b))) {
      const texto = objEnLinea(v, esquema.length ? esquema : (esquemaGlobal.length ? esquemaGlobal : Object.keys(v)));
      const pv = posDe(v);
      let pos = posiciones.findIndex(x => x > pv);
      if (pos === -1) pos = partes.length;
      partes.splice(pos, 0, texto);
      posiciones.splice(pos, 0, pv);
    }

    // La sangría se copia del propio archivo; no se da por hecha.
    const sangria = vTexto.match(/\[\s*\r?\n([ \t]+)/)?.[1]
      ?? ' '.repeat((bloque.match(/^([ \t]*)["']?variantes/m)?.[1]?.length ?? 4) + 2);
    const sangriaCierre = sangria.slice(0, Math.max(0, sangria.length - 2));
    const nuevoVTexto = '[' + EOL + partes.map(p => sangria + p + ',').join(EOL) + EOL + sangriaCierre + ']';
    const nuevoBloque = bloque.slice(0, vIni) + nuevoVTexto + bloque.slice(vFin + 1);
    text = text.slice(0, bloques[i].s) + nuevoBloque + text.slice(bloques[i].e);
  }

  if (!pedidas) return { ok: true, agregadas: 0, fallos };

  try {
    const arr = new Function('return ' + text)();
    if (!Array.isArray(arr) || arr.length !== familias.length) throw new Error('cambió el número de familias');
    const ahora = arr.flatMap(f => f.variantes ?? []).length;
    if (ahora !== todas.length + pedidas) throw new Error(`se esperaban ${todas.length + pedidas} variantes y quedaron ${ahora}`);
  } catch (e) {
    return { ok: false, motivo: `el array quedaría mal (${e.message}): no se tocó la página`, agregadas: 0, fallos };
  }

  if (opts.dryRun) return { ok: true, agregadas: pedidas, fallos };
  writeFileSync(abs, html.slice(0, loc.start) + text + html.slice(loc.end), 'utf8');
  return { ok: true, agregadas: pedidas, fallos };
}

/**
 * Quita variantes de las familias de una página de celulares, por su `id`.
 *
 * La hermana de `agregarVariantes`, y hace falta por lo mismo que `quitarProductos` en las
 * páginas planas: cuando un producto sale de la base, su tarjeta tiene que salir de la página en
 * el mismo momento o se queda ahí para siempre, sin nada en la base que la delate.
 *
 * Nació el 27-nov-2026 limpiando un destrozo propio: el candado de «esa capacidad ya existe»
 * miraba la página en disco y no lo que llevaba añadido la misma corrida, así que entraron seis
 * variantes de 128 GB en el iPhone 16 Plus. Se quitan con esto, no a mano.
 *
 * NUNCA deja una familia vacía: si se pidiera quitar su última variante, se niega y lo reporta.
 * Una familia sin variantes se pinta igual, con su nombre y su ficha, pero sin nada que comprar.
 *
 * @param {string} abs      ruta absoluta del HTML
 * @param {string} varName  nombre del array de familias
 * @param {string[]} ids    ids de variante a quitar
 * @param {{dryRun?:boolean}} opts
 * @returns {{ok:boolean, motivo?:string, quitadas:number, fallos:Array<{id:string,motivo:string}>}}
 */
export function quitarVariantes(abs, varName, ids, opts = {}) {
  const vacio = { quitadas: 0, fallos: [] };
  if (!existsSync(abs)) return { ok: false, motivo: 'no existe el archivo', ...vacio };
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, varName);
  if (!loc) return { ok: false, motivo: `sin array ${varName}`, ...vacio };

  const arrayText = html.slice(loc.start, loc.end);
  let familias;
  try { familias = new Function('return ' + arrayText)(); } catch (e) {
    return { ok: false, motivo: `el array de la página no se pudo leer (${e.message})`, ...vacio };
  }

  const fallos = [];
  const porFamilia = new Map();
  for (const id of ids) {
    const i = familias.findIndex(f => (f.variantes ?? []).some(v => v && v.id === id));
    if (i === -1) { fallos.push({ id, motivo: 'no está en ninguna familia de la página' }); continue; }
    if (!porFamilia.has(i)) porFamilia.set(i, new Set());
    porFamilia.get(i).add(id);
  }
  for (const [i, set] of porFamilia) {
    if (set.size >= (familias[i].variantes ?? []).length) {
      for (const id of set) fallos.push({ id, motivo: `dejaría la familia ${familias[i].modeloBase} sin ninguna variante` });
      porFamilia.delete(i);
    }
  }

  const pedidas = [...porFamilia.values()].reduce((n, s) => n + s.size, 0);
  if (!pedidas) return { ok: true, quitadas: 0, fallos };

  const bloques = topBlocks(arrayText);
  if (bloques.length !== familias.length) {
    return { ok: false, motivo: 'el texto del array y su contenido no cuadran: no se toca la página', quitadas: 0, fallos };
  }

  const EOL = html.includes('\r\n') ? '\r\n' : '\n';
  const antes = familias.flatMap(f => f.variantes ?? []).length;
  let text = arrayText;
  for (const i of [...porFamilia.keys()].sort((a, b) => b - a)) {
    const fuera = porFamilia.get(i);
    const bloque = text.slice(bloques[i].s, bloques[i].e);
    const mv = bloque.match(/["']?variantes["']?\s*:\s*\[/);
    const vIni = mv ? bloque.indexOf('[', mv.index) : -1;
    const vFin = vIni >= 0 ? cierreDe(bloque, vIni) : -1;
    if (vFin < 0) {
      for (const id of fuera) fallos.push({ id, motivo: 'no se encontró su array `variantes` en el HTML' });
      continue;
    }
    const vTexto = bloque.slice(vIni, vFin + 1);
    const trozos = topBlocks(vTexto).map(b => vTexto.slice(b.s, b.e));
    const quedan = trozos.filter((t, k) => !fuera.has((familias[i].variantes[k] ?? {}).id));
    const sangria = vTexto.match(/\[\s*\r?\n([ \t]+)/)?.[1] ?? '      ';
    const nuevoVTexto = '[' + EOL + quedan.map(t => sangria + t + ',').join(EOL) + EOL + sangria.slice(0, -2) + ']';
    const nuevoBloque = bloque.slice(0, vIni) + nuevoVTexto + bloque.slice(vFin + 1);
    text = text.slice(0, bloques[i].s) + nuevoBloque + text.slice(bloques[i].e);
  }

  try {
    const arr = new Function('return ' + text)();
    if (!Array.isArray(arr) || arr.length !== familias.length) throw new Error('cambió el número de familias');
    const ahora = arr.flatMap(f => f.variantes ?? []).length;
    if (ahora !== antes - pedidas) throw new Error(`se esperaban ${antes - pedidas} variantes y quedaron ${ahora}`);
    if (arr.some(f => !(f.variantes ?? []).length)) throw new Error('alguna familia se quedaría sin variantes');
  } catch (e) {
    return { ok: false, motivo: `el array quedaría mal (${e.message}): no se tocó la página`, quitadas: 0, fallos };
  }

  if (opts.dryRun) return { ok: true, quitadas: pedidas, fallos };
  writeFileSync(abs, html.slice(0, loc.start) + text + html.slice(loc.end), 'utf8');
  return { ok: true, quitadas: pedidas, fallos };
}

/**
 * Agrega FAMILIAS nuevas (modelos) a una página de celulares.
 *
 * `agregarVariantes` mete una capacidad dentro de un modelo que ya está; esto crea el modelo.
 * Son dos cosas distintas a propósito: una variante se deduce del catálogo —capacidad, precio,
 * enlace— mientras que una familia es la ficha editorial del teléfono (chip, pulgadas, Hz,
 * versión de USB, zoom, colores). En iPhone la API solo da una parte de eso, así que ahí las
 * familias las escribe quien sabe y esta función solo las coloca. En Android (dic-2026, a pedido
 * del usuario) la API SÍ da lo que una familia pinta, así que `aplicar-nuevos.mjs` las crea sola
 * con `crearFamiliaAndroid` y las pasa aquí ya con su variante dentro.
 *
 * Cada familia se coloca AGRUPADA con las de su misma marca (Honor con Honor, Xiaomi con Xiaomi):
 * se inserta tras el último bloque de esa marca, o al final si la marca aún no está. Puede nacer
 * con `variantes: []` (iPhone: primero el modelo, luego sus capacidades) o con variantes dentro
 * (Android: el `lit` serializa los objetos anidados).
 *
 * El esquema de campos se copia de la familia MÁS COMPLETA que ya esté en la página, para que
 * todas tengan las mismas claves y los filtros no se encuentren con una a medias; lo que no se
 * sepa entra como `null`, nunca deducido.
 *
 * @param {string} abs      ruta absoluta del HTML
 * @param {string} varName  nombre del array de familias
 * @param {Array<object>} nuevas  familias ya armadas (al menos `modeloBase` y `nombre`)
 * @param {{dryRun?:boolean}} opts
 * @returns {{ok:boolean, motivo?:string, agregadas:number, fallos:Array<{modeloBase:string,motivo:string}>}}
 */
export function agregarFamilias(abs, varName, nuevas, opts = {}) {
  const vacio = { agregadas: 0, fallos: [] };
  if (!existsSync(abs)) return { ok: false, motivo: 'no existe el archivo', ...vacio };
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, varName);
  if (!loc) return { ok: false, motivo: `sin array ${varName}`, ...vacio };

  const arrayText = html.slice(loc.start, loc.end);
  let familias;
  try { familias = new Function('return ' + arrayText)(); } catch (e) {
    return { ok: false, motivo: `el array de la página no se pudo leer (${e.message})`, ...vacio };
  }
  if (!Array.isArray(familias) || !familias.length) {
    return { ok: false, motivo: 'la página no tiene ninguna familia de la que copiar el esquema', ...vacio };
  }

  const fallos = [];
  const vistos = new Set(familias.map(f => f.modeloBase));
  const entran = [];
  for (const f of nuevas) {
    if (!f || !f.modeloBase) { fallos.push({ modeloBase: '(sin modeloBase)', motivo: 'la familia no trae modeloBase' }); continue; }
    if (vistos.has(f.modeloBase)) { fallos.push({ modeloBase: f.modeloBase, motivo: 'ya existe esa familia en la página' }); continue; }
    if (!f.nombre) { fallos.push({ modeloBase: f.modeloBase, motivo: 'la familia no trae nombre, y el nombre es con lo que se le asignan las variantes' }); continue; }
    vistos.add(f.modeloBase);
    entran.push(f);
  }
  if (!entran.length) return { ok: true, agregadas: 0, fallos };

  const EOL = html.includes('\r\n') ? '\r\n' : '\n';
  const rica = familias.reduce((a, b) => (Object.keys(b).length > Object.keys(a).length ? b : a), familias[0]);
  const esquema = Object.keys(rica);

  const lit = v => {
    if (v === undefined || v === null) return 'null';
    if (typeof v === 'number') return Number.isFinite(v) ? String(+v.toFixed(2)) : 'null';
    if (typeof v === 'boolean') return String(v);
    if (Array.isArray(v)) return '[' + v.map(lit).join(', ') + ']';
    if (typeof v === 'object') return '{ ' + Object.entries(v).map(([k, x]) => `${k}: ${lit(x)}`).join(', ') + ' }';
    return JSON.stringify(String(v));
  };
  const textoDe = f => '  {' + EOL + esquema.map(k => {
    const v = k === 'variantes' || k === 'saltos' ? (f[k] ?? []) : f[k];
    return `    ${k}: ${Array.isArray(v) && !v.length ? '[]' : lit(v)},`;
  }).join(EOL) + EOL + '  }';

  /* Cada familia nueva se coloca DESPUÉS del último bloque de su misma marca (Honor con Honor,
     Xiaomi con Xiaomi), no al final de todo: así la lista queda agrupada por marca. Si la marca
     no está todavía en la página, se añade al final. Los límites de cada bloque salen de
     `topBlocks`, que van en el mismo orden que el array ya parseado, así que `familias[i]` es el
     bloque `topo[i]`. Se inserta de atrás hacia adelante para que los offsets no se corran. */
  const topo = topBlocks(arrayText);
  const marcaDe = i => String((familias[i] || {}).marca || '').toLowerCase();
  const finBloque = topo.length ? topo[topo.length - 1].e : arrayText.lastIndexOf(']');
  const porOffset = new Map(); // offset tras un '}' → textos de familias a insertar ahí, en orden
  for (const f of entran) {
    const brand = String(f.marca || '').toLowerCase();
    let off = null;
    if (brand) for (let i = familias.length - 1; i >= 0; i--) { if (marcaDe(i) === brand) { off = topo[i].e; break; } }
    if (off == null) off = finBloque;
    if (!porOffset.has(off)) porOffset.set(off, []);
    porOffset.get(off).push(textoDe(f));
  }

  let text = arrayText;
  for (const off of [...porOffset.keys()].sort((a, b) => b - a)) {
    const ins = ',' + EOL + porOffset.get(off).join(',' + EOL);
    text = text.slice(0, off) + ins + text.slice(off);
  }

  try {
    const arr = new Function('return ' + text)();
    if (!Array.isArray(arr) || arr.length !== familias.length + entran.length) throw new Error('cuenta inesperada');
    const claves = new Set(arr.map(f => f.modeloBase));
    if (claves.size !== arr.length) throw new Error('quedarían dos familias con el mismo modeloBase');
  } catch (e) {
    return { ok: false, motivo: `el array quedaría mal (${e.message}): no se tocó la página`, ...vacio };
  }

  if (opts.dryRun) return { ok: true, agregadas: entran.length, fallos };
  writeFileSync(abs, html.slice(0, loc.start) + text + html.slice(loc.end), 'utf8');
  return { ok: true, agregadas: entran.length, fallos };
}

/* ── Rellenar el objeto `especs` de una tarjeta o de una familia ───────────────────────────────
   `escribirEspecsFamilias` escribe CAMPOS sueltos del modelo (celulares: `pantalla: 6.7`), y
   `sync-especs.mjs` rellena el objeto `especs` de una tarjeta plana emparejando por `linkML`.
   Falta el caso de en medio, que es el de HONOR: fichas SIN `linkML` (son solo-HONOR) cuyo
   `especs` es un objeto anidado, tanto en una tarjeta plana (laptops) como en una familia
   (tablets). Esto es eso: rellena ese objeto emparejando por `id` o por `modeloBase`.

   SOLO RELLENA. Una clave con valor en la página se respeta siempre: la página es curación y la
   base es automatismo. Y si el array no volviera a parsear, no se escribe nada. */

/** Localiza el valor de `especs` dentro de un bloque (`{…}` o `null`) y lo parsea. */
function _hallarEspecs(block) {
  const m = block.match(/especs\s*:\s*/);
  if (!m) return null;
  const vIni = m.index + m[0].length;
  const resto = block.slice(vIni);
  if (/^null\b/.test(resto)) return { ini: vIni, fin: vIni + 4, actual: {} };
  if (resto[0] !== '{') return null;
  let d = 0, str = false, esc = false;
  for (let i = vIni; i < block.length; i++) {
    const c = block[i];
    if (esc) { esc = false; continue; }
    if (c === '\\') { esc = true; continue; }
    if (c === '"' || c === "'") { if (!str) str = c; else if (str === c) str = false; continue; }
    if (str) continue;
    if (c === '{') d++;
    else if (c === '}' && !--d) {
      let actual; try { actual = new Function('return (' + block.slice(vIni, i + 1) + ')')(); } catch { return null; }
      return { ini: vIni, fin: i + 1, actual };
    }
  }
  return null;
}

const _serializaEspecs = (obj, sangria = '      ') => {
  const keys = Object.keys(obj).filter(k => obj[k] !== undefined);
  if (!keys.length) return '{}';
  const lit = v => (typeof v === 'number' || typeof v === 'boolean') ? String(v) : JSON.stringify(String(v));
  return '{\n' + keys.map(k => sangria + JSON.stringify(k) + ': ' + lit(obj[k])).join(',\n') + '\n' + sangria.slice(2) + '}';
};

/**
 * @param {string} abs      ruta del HTML
 * @param {string} varName  nombre del array
 * @param {Array<{id?:string, modeloBase?:string, especs:object}>} items
 * @param {{dryRun?:boolean}} opts
 */
/**
 * Lleva CARACTERÍSTICAS a los CAMPOS PLANOS de una FAMILIA, emparejando por `modeloBase`.
 *
 * El hueco que llena: `escribirEspecs` se niega en las páginas de familias y
 * `escribirEspecsObjeto` necesita que la tarjeta tenga un objeto `especs`. `/celulares/android/`
 * no es ninguna de las dos: su familia guarda `chip`, `pantalla`, `hz`, `bateriaMah`, `nfc`…
 * como campos sueltos, así que sus huecos no los podía llenar nadie y las fichas de HONOR salían
 * sin pantalla ni cámara aunque el dato estuviera en la base.
 *
 * Las mismas reglas de los otros dos: nunca se pisa un valor puesto a mano, y el array se
 * re-parsea antes de escribir —con la misma cuenta de familias— o no se toca el archivo.
 *
 * LA ÚNICA DIFERENCIA: aquí un campo que FALTA en el bloque sí se puede agregar, pero solo si
 * otra familia del MISMO array lo tiene. No es inventarse un campo: es prueba de que la página
 * lo pinta y de que a esta familia le falta el dato, que es lo que pasaba con `bateriaMah` y
 * `nfc` en las HONOR —111 de 151 familias los traen y la HONOR 600 5G no—. Un nombre de campo
 * que no aparezca en ninguna otra familia se descarta, como en los otros dos escritores.
 *
 * Cada item viaja como { modeloBase, id, campos: { clave: valor } }. El `id` es el de la
 * VARIANTE y existe porque no todo producto de la base lleva `_modeloBase`: la familia se
 * reconoce entonces porque una de sus variantes tiene ese id, que es el mismo emparejamiento que
 * ya hace `escribirPrecios`.
 */
export function escribirCamposFamilia(abs, varName, items, opts = {}) {
  const vacio = { cambios: 0, campos: 0, sinEncontrar: 0, pedidos: items.length };
  if (!existsSync(abs)) return { ok: false, motivo: 'no existe el archivo', ...vacio };
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, varName);
  if (!loc) return { ok: false, motivo: `sin array ${varName}`, ...vacio };

  const arrayText = html.slice(loc.start, loc.end);
  const porMB = new Map(items.filter(i => i.modeloBase).map(i => [String(i.modeloBase), i]));
  const porId = new Map(items.filter(i => i.id).map(i => [String(i.id), i]));
  const mbDe = b => (b.match(/[{,\s]["'`]?modeloBase["'`]?\s*:\s*["'`]([^"'`]+)["'`]/) || [])[1] ?? null;
  const idsDe = b => [...b.matchAll(/[{,\s]["'`]?id["'`]?\s*:\s*(?:["'`]([^"'`]+)["'`]|(\d+))/g)].map(m => m[1] ?? m[2]);

  const bloquesOrig = topBlocks(arrayText);
  /* El vocabulario de campos que la página de verdad pinta: los nombres que aparecen al primer
     nivel de alguna familia. Es lo que autoriza a AGREGAR un campo que a esta familia le falta. */
  const conocidos = new Set();
  for (const b of bloquesOrig) {
    for (const m of arrayText.slice(b.s, b.e).matchAll(/^\s{2,6}(["'`]?)([A-Za-z_][\w]*)\1\s*:/gm)) conocidos.add(m[2]);
  }
  let text = arrayText, cambios = 0, camposEsc = 0;
  const hallados = new Set();
  for (const b of [...bloquesOrig].sort((a, x) => x.s - a.s)) {
    let bloque = text.slice(b.s, b.e);
    const it = porMB.get(mbDe(bloque)) ?? idsDe(bloque).map(x => porId.get(x)).find(Boolean);
    if (!it) continue;
    hallados.add(it);
    let toco = false;
    for (const [campo, valor] of Object.entries(it.campos || {})) {
      if (_vacioValor(valor)) continue;
      const r = _fijarCampoVacio(bloque, campo, valor);
      if (r.changed) { bloque = r.block; camposEsc++; toco = true; continue; }
      if (r.changed === false && !new RegExp(`[{,\\s]["'\`]?${campo}["'\`]?\\s*:`).test(bloque) && conocidos.has(campo)) {
        /* Falta el campo: se mete justo antes de `variantes`, que es donde acaba la ficha del
           modelo y empieza lo que se compra. */
        const v = bloque.match(/\n(\s*)variantes\s*:/);
        if (!v) continue;
        const i = bloque.indexOf(v[0]);
        bloque = `${bloque.slice(0, i)}\n${v[1]}${campo}: ${_lit(valor)},${bloque.slice(i)}`;
        camposEsc++; toco = true;
      }
    }
    if (!toco) continue;
    text = text.slice(0, b.s) + bloque + text.slice(b.e);
    cambios++;
  }

  const sinEncontrar = items.length - hallados.size;
  if (!cambios || opts.dryRun) return { ok: true, cambios, campos: camposEsc, sinEncontrar, pedidos: items.length };
  try {
    const arr = new Function('return ' + text)();
    if (!Array.isArray(arr) || arr.length !== bloquesOrig.length) throw new Error('cambió la cuenta de familias');
  } catch (e) {
    return { ok: false, motivo: `el array quedaría roto (${e.message}): no se tocó la página`, ...vacio };
  }
  writeFileSync(abs, html.slice(0, loc.start) + text + html.slice(loc.end), 'utf8');
  return { ok: true, cambios, campos: camposEsc, sinEncontrar, pedidos: items.length };
}

export function escribirEspecsObjeto(abs, varName, items, opts = {}) {
  const vacio = { cambios: 0, campos: 0, sinEncontrar: 0, sinCampo: 0, pedidos: items.length };
  if (!existsSync(abs)) return { ok: false, motivo: 'no existe el archivo', ...vacio };
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, varName);
  if (!loc) return { ok: false, motivo: `sin array ${varName}`, ...vacio };

  const arrayText = html.slice(loc.start, loc.end);
  const porId = new Map(items.filter(i => i.id).map(i => [String(i.id), i]));
  const porMB = new Map(items.filter(i => i.modeloBase).map(i => [String(i.modeloBase), i]));
  const mbDe = b => (b.match(/[{,\s]["'`]?modeloBase["'`]?\s*:\s*["'`]([^"'`]+)["'`]/) || [])[1] ?? null;
  /* El id de la tarjeta puede ir sin comillas: en smartwatches la página numera `id: 32`, y
     exigiendo comillas esas tarjetas no se emparejaban con nada y se quedaban sin escribir. */
  const idDe = b => (b.match(/[{,\s]["'`]?id["'`]?\s*:\s*(?:["'`]([^"'`]+)["'`]|(\d+))/) || []).slice(1).find(x => x != null) ?? null;

  const bloquesOrig = topBlocks(arrayText);
  let text = arrayText, cambios = 0, campos = 0, sinCampo = 0;
  const hallados = new Set();
  for (const b of [...bloquesOrig].sort((a, x) => x.s - a.s)) {
    const bloque = text.slice(b.s, b.e);
    const it = porMB.get(mbDe(bloque)) ?? porId.get(idDe(bloque));
    if (!it) continue;
    hallados.add(it);
    const he = _hallarEspecs(bloque);
    if (!he) { sinCampo++; continue; }       // la tarjeta no tiene `especs`: no se inventa
    const merged = { ...he.actual };
    let toco = false;
    for (const [k, v] of Object.entries(it.especs || {})) {
      if (v == null || String(v).trim() === '') continue;
      if (merged[k] != null && String(merged[k]).trim() !== '') continue;
      merged[k] = v; campos++; toco = true;
    }
    if (!toco) continue;
    text = text.slice(0, b.s) + bloque.slice(0, he.ini) + _serializaEspecs(merged) + bloque.slice(he.fin) + text.slice(b.e);
    cambios++;
  }

  const sinEncontrar = items.length - hallados.size;
  if (!cambios || opts.dryRun) return { ok: true, cambios, campos, sinEncontrar, sinCampo, pedidos: items.length };
  try {
    const arr = new Function('return ' + text)();
    if (!Array.isArray(arr) || arr.length !== bloquesOrig.length) throw new Error('cambió la cuenta de elementos');
  } catch (e) {
    return { ok: false, motivo: `el array quedaría roto (${e.message}): no se tocó la página`, ...vacio };
  }
  writeFileSync(abs, html.slice(0, loc.start) + text + html.slice(loc.end), 'utf8');
  return { ok: true, cambios, campos, sinEncontrar, sinCampo, pedidos: items.length };
}
