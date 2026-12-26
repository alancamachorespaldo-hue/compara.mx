#!/usr/bin/env node
/**
 * aplicar-productos.mjs — mete en merged-admin.json los cambios de producto que se hicieron a mano
 * en el Centro de Control (pestaña «Editar» del gestor de productos).
 *
 *   node scripts/aplicar-productos.mjs <archivo.json>                 # solo reporte
 *   node scripts/aplicar-productos.mjs <archivo.json> --aplicar
 *   node scripts/aplicar-productos.mjs <archivo.json> --aplicar --forzar   # salta el tope de salto
 *
 * Es el relevo de `extraer-artifact.js` para el Centro. La diferencia importa: el gestor guardaba
 * la base ENTERA dentro de su HTML y al extraerla se escribía completa, así que una corrida de
 * precios ocurrida mientras el gestor estaba abierto se perdía. Aquí viaja solo lo que cambió,
 * campo por campo, y todo lo demás del producto se queda como esté en la base.
 *
 * El Centro guarda cada edición en el almacenamiento del artifact (colección `productos`), de
 * donde sale un JSON con esta forma — es el que copia el botón «Copiar cambios»:
 *   [ { "cat": "laptops", "id": "exp_MLM65737068",
 *       "cambios": { "precioML": 17459, "linkML": "https://meli.la/…", "pausaML": false } }, … ]
 * También vale el volcado directo de la colección: { "laptops__exp_MLM65737068": { … } }.
 *
 * Campos que acepta (cualquier otro se rechaza y se dice cuál):
 *   nombre · marca · precioML · precioAmz · linkML · linkAmz · mlId · activo · pausaML · pausaAmz
 *   · _eliminado
 * Cadena vacía = borrar el dato (precio a null, link retirado, marca sin valor).
 *
 * Candados, los mismos que ya tiene la corrida de precios:
 *   · **Tope de salto (25%)**: un precio que se aleja más de eso del que hay en la base no se
 *     escribe y se reporta, salvo --forzar. Un cero mal tecleado no llega a la página.
 *   · **Tag de Amazon**: un `linkAmz` sin `tag=guiasdecomp01-20` se rechaza; sin el tag no paga
 *     comisión, así que publicarlo es peor que no tener link.
 *   · **_eliminado marca, no borra.** Borrar de verdad (sacarlo de la base y del array de la
 *     página) lo hace `precios-por-link.mjs` cuando el catálogo ya no existe, con copia en
 *     `papelera-productos.json`. Desde aquí solo se oculta.
 *   · Una pausa puesta aquí es **a mano**: se le quita `_pausaAuto`, así que ninguna corrida la
 *     levanta sola.
 *
 * Qué escribe: la base Y el precio en el array JS de las páginas de esa categoría (incluidas las
 * espejo), con la misma regla única de `_html-precios.js` que usa la corrida de precios. Las
 * pausas, lo inactivo y lo eliminado los aplica después `sync-pausas.js`.
 */
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { CATEGORIAS, paginasDe } from './categorias.js';
import { escribirPrecios, agregarProductos, leerArray } from './_html-precios.js';

const ROOT = resolve(import.meta.dirname, '..');
const RUTA = resolve(ROOT, 'scripts/merged-admin.json');
const APLICAR = process.argv.includes('--aplicar');
const FORZAR = process.argv.includes('--forzar');
// Lo llama revivir-enlaces.mjs: el cambio no lo hizo una persona, así que no se marca como del Centro.
const AUTOMATICO = process.argv.includes('--automatico');
const MAX_SALTO = 25;
const TAG_AMZ = 'guiasdecomp01-20';
const HOY = new Date().toISOString().slice(0, 10);

const archivo = process.argv.slice(2).find(a => !a.startsWith('--'));
if (!archivo) {
  console.error('Uso: node scripts/aplicar-productos.mjs <archivo.json> [--aplicar] [--forzar]');
  process.exit(1);
}

const CAMPOS = {
  nombre: 'texto', marca: 'texto', precioML: 'precio', precioAmz: 'precio',
  linkML: 'enlace', linkAmz: 'enlaceAmz', mlId: 'mlId',
  activo: 'si_no', pausaML: 'si_no', pausaAmz: 'si_no', _eliminado: 'si_no',
};
const ETIQUETA = {
  nombre: 'Nombre', marca: 'Marca', precioML: 'Precio ML', precioAmz: 'Precio Amazon',
  linkML: 'Enlace ML', linkAmz: 'Enlace Amazon', mlId: 'ID de catálogo',
  activo: 'Activo', pausaML: 'Pausa ML', pausaAmz: 'Pausa Amazon', _eliminado: 'Eliminado',
};

const vacio = v => v == null || String(v).trim() === '';
const money = n => n == null ? '—' : '$' + Number(n).toLocaleString('es-MX');
const texto = v => v == null ? '—' : String(v);

/** Normaliza y valida un valor. Devuelve {ok, valor} o {ok:false, error}. */
function limpiar(campo, bruto) {
  const tipo = CAMPOS[campo];
  switch (tipo) {
    case 'texto': {
      const s = String(bruto ?? '').trim();
      if (campo === 'nombre' && !s) return { ok: false, error: 'el nombre no puede quedar vacío' };
      return { ok: true, valor: s || null };
    }
    case 'precio': {
      if (vacio(bruto)) return { ok: true, valor: null };
      const n = Number(String(bruto).replace(/[$,\s]/g, ''));
      if (!Number.isFinite(n) || n <= 0) return { ok: false, error: `"${bruto}" no es un precio` };
      return { ok: true, valor: Math.round(n) };
    }
    case 'enlace': {
      if (vacio(bruto)) return { ok: true, valor: null };
      const s = String(bruto).trim();
      if (!/^https?:\/\//i.test(s)) return { ok: false, error: 'el enlace tiene que empezar con http' };
      return { ok: true, valor: s };
    }
    /* El enlace de Amazon NO se guarda como viene: se guarda su forma canónica.
       El ASIN vive dentro de la URL de la ficha (`/dp/B09BG85YDM`) y el tag es una constante
       nuestra, así que de la dirección de la barra, del enlace largo del SiteStripe o del ASIN
       pelado sale siempre el mismo enlace. Lo que se tira es el rastro de la BÚSQUEDA en la que
       se encontró (`crid`, `dib`, `sprefix`, `sp_csd`): son 900 caracteres que mañana apuntan a
       otra posición de otra lista y que no dicen nada del producto.
       El acortado (`amzn.to`, `a.co`) se rechaza: no trae el ASIN dentro y averiguarlo pediría
       abrir el enlace, o sea tráfico automatizado contra Amazon. Y sin ASIN no hay forma de
       comprobar después que ese enlace sigue llevando a ese producto. */
    case 'enlaceAmz': {
      if (vacio(bruto)) return { ok: true, valor: null };
      const s = String(bruto).trim();
      if (/^https?:\/\/(?:www\.)?(?:amzn\.to|a\.co|amzn\.eu)\//i.test(s)) {
        return { ok: false, error: 'es el enlace corto y no trae el ASIN dentro: usa la dirección de la ficha (/dp/…)' };
      }
      const m = /\/(?:dp|gp\/product|gp\/aw\/d|product)\/([A-Za-z0-9]{10})(?![A-Za-z0-9])/.exec(s)
             || /[?&]asin=([A-Za-z0-9]{10})(?![A-Za-z0-9])/i.exec(s)
             || /^(B[A-Za-z0-9]{9}|\d{10})$/.exec(s);
      if (!m) return { ok: false, error: `"${s.slice(0, 60)}" no trae un ASIN: pega la dirección de la ficha (/dp/…) o el ASIN solo` };
      return { ok: true, valor: `https://www.amazon.com.mx/dp/${m[1].toUpperCase()}?tag=${TAG_AMZ}` };
    }
    case 'mlId': {
      if (vacio(bruto)) return { ok: true, valor: null };
      const s = String(bruto).trim().toUpperCase();
      const m = /MLM\d{6,12}/.exec(s);
      if (!m) return { ok: false, error: `"${bruto}" no parece un ID de catálogo (MLM…)` };
      return { ok: true, valor: m[0] };
    }
    case 'si_no': {
      if (typeof bruto === 'boolean') return { ok: true, valor: bruto };
      const s = String(bruto).trim().toLowerCase();
      if (['true', 'sí', 'si', '1'].includes(s)) return { ok: true, valor: true };
      if (['false', 'no', '0', ''].includes(s)) return { ok: true, valor: false };
      return { ok: false, error: `"${bruto}" no es sí ni no` };
    }
    default:
      return { ok: false, error: 'campo desconocido' };
  }
}

const crudo = JSON.parse(readFileSync(resolve(process.cwd(), archivo), 'utf8'));

/* El gemelo del aviso de `aplicar-nuevos.mjs`: si lo pegado es el JSON de la BANDEJA
   ({categoria, publicar:[…]}), aquí no hay nada que cambiar y el script diría «0 productos»
   como si todo hubiera ido bien, que es peor que fallar. */
if (!Array.isArray(crudo) && (crudo.publicar || crudo.eliminar) && crudo.categoria) {
  console.error('Este JSON es el de la BANDEJA (altas de productos nuevos), no el de «Editado aquí».');
  console.error('Va en el workflow «Publicar productos nuevos» (publicar-nuevos.yml), o en la máquina:');
  console.error('  node scripts/aplicar-nuevos.mjs ' + archivo + ' --aplicar');
  process.exit(1);
}

const lista = Array.isArray(crudo) ? crudo : Object.entries(crudo).map(([k, v]) => ({
  cat: v.cat ?? k.split('__')[0],
  id: String(v.id ?? k.split('__').slice(1).join('__')),
  cambios: v.cambios || {},
}));

const db = JSON.parse(readFileSync(RUTA, 'utf8'));
const titulo = {};
for (const [clave, c] of Object.entries(CATEGORIAS)) titulo[c.datos || clave] = c.titulo;

const hechos = [], fallos = [], frenados = [], pendientes = new Set(), rescates = [];
const preciosPorCat = {};
const tocados = [];   // todo producto nombrado en el JSON, haya cambiado algo o no

for (const entrada of lista) {
  const cat = entrada.cat, id = String(entrada.id);
  const arr = db[cat];
  if (!Array.isArray(arr)) { fallos.push(`${cat}: no existe esa categoría en la base`); continue; }
  const p = arr.find(x => String(x.id) === id);
  if (!p) { fallos.push(`${cat}/${id}: no existe ese producto`); continue; }

  const cambios = [];
  let tocaPagina = false;
  tocados.push({ cat, id, p, campos: Object.keys(entrada.cambios || {}) });

  for (const [campo, bruto] of Object.entries(entrada.cambios || {})) {
    if (!(campo in CAMPOS)) { fallos.push(`${cat}/${id}: "${campo}" no es un campo editable`); continue; }
    const r = limpiar(campo, bruto);
    if (!r.ok) { fallos.push(`${cat}/${id} · ${ETIQUETA[campo]}: ${r.error}`); continue; }

    const antes = p[campo] ?? null;
    const despues = r.valor;
    if (CAMPOS[campo] === 'si_no' ? (!!antes === !!despues) : (String(antes ?? '') === String(despues ?? ''))) continue;

    // Tope de salto: un precio que se despega demasiado del que hay en la base no se escribe.
    if (CAMPOS[campo] === 'precio' && antes != null && despues != null) {
      const salto = Math.abs(despues - antes) / antes * 100;
      if (salto > MAX_SALTO && !FORZAR) {
        frenados.push(`${titulo[cat] || cat} · ${p.nombre.slice(0, 40)} · ${ETIQUETA[campo]}: ${money(antes)} → ${money(despues)} (${salto.toFixed(0)}%)`);
        continue;
      }
    }

    if (APLICAR) {
      p[campo] = despues;
      if (campo === 'pausaML' || campo === 'pausaAmz') {
        // Una pausa puesta desde el Centro es a mano: ninguna corrida la levanta sola.
        if (despues) { p._pausaAuto = false; p._motivoPausa = 'a mano desde el Centro'; p._pausaFecha = HOY; }
        else { delete p._pausaAuto; delete p._motivoPausa; delete p._pausaFecha; }
      }
      if (campo === 'linkML' && despues) {
        // Pegar un enlace nuevo revive un producto que se había quedado sin tienda.
        delete p._linkMuerto; delete p._linkMuertoFecha; delete p._linkMuertoMotivo; delete p._necesitaLink;
        if (p._dispEstado === 'sin_link') delete p._dispEstado;
      }
    }
    cambios.push(`${ETIQUETA[campo]}: ${CAMPOS[campo] === 'precio' ? money(antes) + ' → ' + money(despues)
      : CAMPOS[campo] === 'si_no' ? (antes ? 'sí' : 'no') + ' → ' + (despues ? 'sí' : 'no')
      : texto(antes).slice(0, 48) + ' → ' + texto(despues).slice(0, 48)}`);
    if (['precioML', 'linkML'].includes(campo)) tocaPagina = true;
    if (['activo', 'pausaML', 'pausaAmz', '_eliminado', 'linkML', 'linkAmz'].includes(campo)) pendientes.add('pausas');
  }

  if (!cambios.length) continue;
  if (APLICAR) { p[AUTOMATICO ? '_revivido' : '_editadoCentro'] = HOY; p._updatedAt = new Date().toISOString(); }
  if (tocaPagina && p.precioML > 0 && p.linkML) {
    (preciosPorCat[cat] ??= []).push({ id: p.id, linkML: p.linkML, precio: p.precioML });
  }
  hechos.push({ cat, catTitulo: titulo[cat] || cat, id, nombre: p.nombre, cambios });
}

/* ─────────────────────────────────────────────────────────────────────────────────────────
   RESCATE: pegar el enlace no basta para que el producto vuelva a verse (9-dic-2026).
   Alan pegó 11 enlaces de productos marcados «necesita un link nuevo» y tres siguieron sin
   aparecer. Son dos cosas distintas, y ninguna la arreglaba este script:
     1. La PAUSA AUTOMÁTICA que lo escondió sigue puesta. Es de otro día y de otro motivo
        («sin_ofertas», 19-nov), y mientras esté, sync-pausas lo saca de la página por mucho
        enlace que tenga. Se levanta solo la automática: una pausa puesta a mano no se toca
        jamás, y si este mismo cambio toca `pausaML`, manda el cambio.
     2. LA TARJETA YA NO ESTÁ en el array de la página. sync-pausas esconde, no agrega, así que
        un producto que salió del array no vuelve nunca. Se devuelve con `agregarProductos()`,
        la misma de las altas, que copia el esquema de la página y se niega sin tocar nada si
        el array quedara roto.
   Se mira el ESTADO, no el diff: así, volver a pasar el mismo JSON repara lo que falte.
   ───────────────────────────────────────────────────────────────────────────────────────── */
for (const t of tocados) {
  const { cat, id, p, campos } = t;
  if (p._eliminado || p.activo === false) continue;
  if (!p.linkML && !p.linkAmz) continue;
  const acciones = [];

  if (p.linkML && p.pausaML && p._pausaAuto === true && !campos.includes('pausaML')) {
    acciones.push(`pausa automática levantada (era «${p._motivoPausa || 'sin motivo'}»)`);
    if (APLICAR) {
      p.pausaML = false;
      delete p._pausaAuto; delete p._motivoPausa; delete p._pausaFecha;
      if (p._dispEstado === 'sin_link') delete p._dispEstado;
    }
    pendientes.add('pausas');
  }

  for (const pag of paginasDe(cat)) {
    if (pag.tipo === 'familias') continue;            // ahí la variante se agrega a mano
    const abs = resolve(ROOT, pag.file);
    const lec = leerArray(abs, pag.varName);
    if (!lec.ok) { acciones.push(`no se pudo leer ${pag.file}: ${lec.motivo}`); continue; }
    const esta = lec.datos.some(x => String(x.id) === id || (p.linkML && x.linkML === p.linkML));
    if (esta) continue;
    /* La tarjeta de la página no se llama igual que la base: la foto es `img` y no `imagen`,
       el precio es `precio`, y cada categoría declara el resto en `descubrir.enPagina`
       (laptops: `os` ← `so`, `duracionBateria` ← `bateria`). Es la misma traducción que hace
       `aplicar-nuevos.mjs` al publicar; sin ella la tarjeta volvía sin foto. */
    const especs = p.especs || {};
    const ficha = {
      ...p, ...especs,
      img: p.imagen ?? null, imagen: p.imagen ?? null,
      precio: p.precioML ?? null,
      especs,
    };
    for (const [enTarjeta, enBase] of Object.entries(CATEGORIAS[cat]?.descubrir?.enPagina ?? {})) {
      if (ficha[enTarjeta] == null) ficha[enTarjeta] = especs[enBase] ?? p[enBase] ?? null;
    }
    const r = agregarProductos(abs, pag.varName, pag.tipo, [ficha], { dryRun: !APLICAR });
    acciones.push(r.ok && r.agregados
      ? `tarjeta devuelta a ${pag.file}`
      : `NO se pudo devolver la tarjeta a ${pag.file}: ${r.motivo || 'ya estaba'}`);
    if (r.ok && r.agregados) pendientes.add('pausas');
  }

  if (acciones.length) rescates.push({ cat: titulo[cat] || cat, nombre: p.nombre, id, acciones });
}

if (APLICAR && (hechos.length || rescates.length)) writeFileSync(RUTA, JSON.stringify(db, null, 2));

/* ── El precio de la página sale del array JS, no de la base: hay que escribirlo ahí también ── */
let enHtml = 0;
if (APLICAR) {
  for (const [cat, precios] of Object.entries(preciosPorCat)) {
    for (const pag of paginasDe(cat)) {
      const r = escribirPrecios(resolve(ROOT, pag.file), pag.varName, pag.tipo, precios);
      if (!r.ok) { console.log('   ⚠ ' + pag.file + ': ' + r.motivo); continue; }
      enHtml += r.cambios;
      if (r.cambios) console.log('   📄 ' + pag.file + ': ' + r.cambios + ' precio(s) escrito(s)');
    }
  }
}

console.log(`\nCambios de producto${APLICAR ? ' aplicados' : ' (solo reporte)'} · ${hechos.length} producto(s)\n`);
for (const h of hechos) {
  console.log(`  ${h.catTitulo} · ${h.nombre.slice(0, 50)} (${h.id})`);
  for (const c of h.cambios) console.log(`      ${c}`);
}
if (!hechos.length) console.log('  Nada que cambiar: la base ya dice lo mismo.');

if (rescates.length) {
  console.log(`\n  ♻ Rescate${APLICAR ? '' : ' (solo reporte)'} — para que vuelvan a verse en la página:`);
  for (const r of rescates) {
    console.log(`      ${r.cat} · ${r.nombre.slice(0, 50)} (${r.id})`);
    for (const a of r.acciones) console.log('          · ' + a);
  }
}

if (frenados.length) {
  console.log(`\n  🚧 Tope de salto (${MAX_SALTO}%) — no se escribieron, revísalos:`);
  for (const f of frenados) console.log('      · ' + f);
  console.log('      Si el precio de verdad cambió tanto, repite con --forzar.');
}
if (fallos.length) {
  console.log('\n  ❌ No se pudieron aplicar:');
  for (const f of fallos) console.log('      · ' + f);
}

if (APLICAR && (hechos.length || rescates.length)) {
  console.log(`\n  💾 merged-admin.json actualizado${enHtml ? ` · ${enHtml} precio(s) escritos en las páginas` : ''}`);
  const pasos = ['node scripts/generar-centro.js'];
  if (pendientes.has('pausas')) pasos.unshift('node scripts/sync-pausas.js');
  pasos.push('node scripts/check-site.js && node scripts/validar-datos.js');
  console.log('  👉 Ahora:\n' + pasos.map(s => '       ' + s).join('\n'));
} else if (!APLICAR) {
  console.log('\n  No se escribió nada. Agrega --aplicar.');
}
console.log('');
