#!/usr/bin/env node
/* sync-guias-enlaces.mjs — enlaces de afiliado y precios de las guías, por IDENTIDAD.
 *
 * El resto del sitio reconoce un producto por su enlace, y en una guía eso falla justo cuando
 * importa: si el enlace muere o se cambia por otro, ya no hay con qué emparejar. El 25-dic-2026
 * había 27 enlaces muertos o retirados repartidos en 15 guías, y precios escritos a mano en
 * octubre. Aquí cada pieza dice QUÉ PRODUCTO es, no a dónde enlaza:
 *
 *   <a href="https://meli.la/…" data-cmx-prod="<categoria>:<id>">   botón de compra
 *   <span data-cmx-pl="<categoria>:<id>">$1,990</span>              precio escrito en el texto
 *   { cmx:'<categoria>:<id>', …, p:1990, url:'https://meli.la/…' }  ficha de un array JS
 *   <p data-cmx-tramo="15000-20000" data-cmx-de="<categoria>" data-cmx-lista="<id>=<nombre>|…">
 *                                                       qué productos caen hoy en ese tramo
 *   <span data-cmx-porcion="<categoria>:<id>=72|…">$5</span>        precio entre porciones; con
 *                                                       varios productos, el rango («$5–$9»)
 *
 * y la base (`merged-admin.json`) manda:
 *   · en venta  → el enlace y el precio de hoy, los mismos que enseña su categoría;
 *   · ya no     → el botón pasa a «Ya no se vende · ver otras opciones» y lleva a la categoría,
 *                 el precio dice «Ya no se vende» y la ficha del array queda comentada.
 * Se deshace solo si el producto vuelve. Las guías con window.CMX_GUIA llevan además `dbId`;
 * de esas fichas se encargan sync-guias-precios.js y sync-guias-retirados.js.
 *
 * Uso: node scripts/sync-guias-enlaces.mjs [--aplicar] [--check]
 */
import { readFileSync, writeFileSync } from 'fs';
import { guias, cargarBase, enVenta, deClave, urlCategoria, fmt, preciosLd } from './_guias.js';

const APLICAR = process.argv.includes('--aplicar');
const CHECK = process.argv.includes('--check');
const AGOTADO = 'Ya no se vende';
/* Dentro de una frase («el Pixel 9a a $8,699») el aviso tiene que seguir leyéndose. */
const AGOTADO_FRASE = 'un precio que ya no está vigente';
const base = cargarBase();

/** Fin del objeto que empieza en `i` (una llave), saltando cadenas. */
function finObjeto(t, i) {
  let n = 0, q = null;
  for (let k = i; k < t.length; k++) {
    const c = t[k];
    if (q) { if (c === '\\') k++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') q = c;
    else if (c === '{') n++;
    else if (c === '}' && --n === 0) return k + 1;
  }
  return -1;
}

function boton(tag, clave) {
  const { cat, p } = deClave(base, clave);
  const ok = enVenta(p);
  let t = tag.replace(/ data-cmx-fuera(?:="[^"]*")?/, '').replace(/href="[^"]*"/, () => 'href="' + (ok ? p.linkML : urlCategoria(cat)) + '"');
  // Un clic que ya no va a la tienda no puede contarse como clic de afiliado.
  t = ok ? t.replace(/ data-cmx-onclick=/, ' onclick=').replace(/ data-cmx-cg-ml=/, ' data-cg-ml=')
    : t.replace(/(\s)onclick=/, '$1data-cmx-onclick=').replace(/ data-cg-ml=/, ' data-cmx-cg-ml=');
  t = ok ? t.replace(/ aria-label="Ya no se vende[^"]*"/, '') : / aria-label=/.test(t) ? t : t.replace(/>$/, ' aria-label="Ya no se vende: ver otras opciones">');
  return ok ? t : t.replace(/ data-cmx-prod=/, ' data-cmx-fuera data-cmx-prod=');
}

let paginas = 0; const fuera = new Set();
for (const g of guias()) {
  if (!g.anotada && !/data-cmx-25g=|data-cpp-de=/.test(readFileSync(g.abs, 'utf8'))) continue;
  const html = readFileSync(g.abs, 'utf8');
  // 1. fichas de arrays: se descomenta todo y se vuelve a decidir
  let s = html.replace(/\/\*cg-fuera([\s\S]*?)cg-fuera\*\//g, '$1');
  const rx = /\{\s*["']?cmx["']?: *["']([a-z0-9_]+:[^"']+)["']/g;
  let m, sal = '', ult = 0;
  while ((m = rx.exec(s))) {
    const fin = finObjeto(s, m.index);
    if (fin < 0) { console.log('  ⚠ ' + g.rel + ': no se pudo leer la ficha ' + m[1]); process.exitCode = 1; break; }
    const { p } = deClave(base, m[1]);
    let o = s.slice(m.index, fin), hasta = fin;
    if (enVenta(p)) {
      o = o.replace(/https:\/\/meli\.la\/\w+/g, p.linkML)
        .replace(/((?:^|[{,\s])["']?(?:p|precio|precioML|precioReferencia)["']?: *)[\d.]+/g, (_, a) => a + p.precioML);
    } else {
      const coma = s.slice(fin).match(/^\s*,/);
      if (coma) hasta += coma[0].length;
      o = '/*cg-fuera' + s.slice(m.index, hasta) + 'cg-fuera*/';
      fuera.add(g.rel + ' · ' + m[1]);
    }
    sal += s.slice(ult, m.index) + o; ult = hasta; rx.lastIndex = hasta;
  }
  s = sal + s.slice(ult);
  // 2. botones
  s = s.replace(/<a\b(?:[^>"]|"[^"]*")*data-cmx-prod="([^"]+)"(?:[^>"]|"[^"]*")*>/g, (tag, clave) => {
    if (!enVenta(deClave(base, clave).p)) fuera.add(g.rel + ' · ' + clave);
    return boton(tag, clave);
  });
  // 3. precios del texto
  const ld = [];
  s = s.replace(/(<[a-z]+\b[^>]*data-cmx-pl="([^"]+)"[^>]*>)([^<]*)/g, (_, abre, clave, antes) => {
    const { p } = deClave(base, clave);
    const v = (antes.match(/\$[\d,]+/) || [])[0];
    if (v && enVenta(p)) ld.push([v, fmt(p.precioML)]);
    return abre + (enVenta(p) ? fmt(p.precioML) + (/data-cmx-mxn/.test(abre) ? ' MXN' : '') : /data-cmx-inline/.test(abre) ? AGOTADO_FRASE : AGOTADO);
  });
  // 4. «qué cabe en tu presupuesto»: cada tramo se vuelve a llenar con los precios de hoy
  s = s.replace(/(<p data-cmx-tramo="(\d+)-(\d+)" data-cmx-de="([^"]+)" data-cmx-lista="([^"]+)">)[\s\S]*?<\/p>/g, (_, abre, min, max, cat, lista) => {
    const hay = lista.split('|').map(x => x.split('=')).map(([id, nombre]) => ({ nombre, p: base.porCat.get(cat)?.get(id) }))
      .filter(x => enVenta(x.p) && x.p.precioML > +min && x.p.precioML <= +max).sort((a, b) => a.p.precioML - b.p.precioML);
    return abre + (hay.length ? hay.map(x => x.nombre + ' (' + fmt(x.p.precioML) + ')').join(', ') + '.' : 'Hoy ninguno de los de la tabla cae en este tramo.') + '</p>';
  });
  // 5. costo por porción: sale del mismo precio de hoy, así nunca contradice a la cifra de al lado
  s = s.replace(/(<span data-cmx-porcion="([^"]+)">)[^<]*/g, (_, abre, lista) => {
    const v = lista.split('|').map(x => x.split('=')).map(([clave, por]) => ({ p: deClave(base, clave).p, por: +por }))
      .filter(x => enVenta(x.p) && x.por > 0).map(x => Math.round(x.p.precioML / x.por)).sort((a, b) => a - b);
    return abre + (!v.length ? '—' : v[0] === v.at(-1) ? fmt(v[0]) : fmt(v[0]) + '–' + fmt(v.at(-1)));
  });
  // 6. costo por 25 g de proteína (gramos de la etiqueta leída; si no hay, los del vendedor) y por toma
  const prot = x => { const n = v => parseFloat(String(v ?? '').replace(/,/g, '')) || 0; const t = x.nutri?.verificado && n(x.nutri.valores?.proteinas_g) && n(x.nutri.unidades);
    return t ? [n(x.nutri.valores.proteinas_g), n(x.nutri.unidades)] : [n(x.especs?.proteinaPorPorcion), n(x.especs?.porciones)]; };
  s = s.replace(/(<[a-z]+\b[^>]*data-cmx-25g="([^"]+)"[^>]*>)[^<]*/g, (todo, abre, id) => {
    const p = base.porCat.get('proteina')?.get(id); if (!enVenta(p)) return abre + '—';
    const [g, u] = prot(p); return g && u ? abre + '$' + (p.precioML / u * 25 / g).toFixed(2) : todo;
  });
  s = s.replace(/(<[a-z]+\b[^>]*data-cpp-de="([^"]+)" data-cpp-por="([\d.]+)"[^>]*>)[^<]*/g, (_, abre, id, por) => {
    const p = base.porCat.get('creatina')?.get(id); return abre + (enVenta(p) ? '$' + (p.precioML / por).toFixed(2) : '—');
  });
  s = preciosLd(s, ld);
  if (s === html) continue;
  paginas++;
  console.log('  ✓ ' + g.rel);
  if (APLICAR) writeFileSync(g.abs, s);
}
console.log(`\n${APLICAR ? '✓' : '(ensayo)'} ${paginas} guía(s) con enlaces o precios nuevos · ${fuera.size} producto(s) que ya no se venden`);
for (const f of fuera) console.log('    ⏹ ' + f);
if (CHECK && paginas) process.exitCode = 1;
