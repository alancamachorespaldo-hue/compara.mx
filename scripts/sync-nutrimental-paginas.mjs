#!/usr/bin/env node
/**
 * sync-nutrimental-paginas.mjs — lleva la ETIQUETA NUTRIMENTAL verificada de la base
 * (merged-admin.json, bloque `nutri`) a las páginas de suplementos. Hace tres cosas:
 *
 *  1. FASE 3 — escribe INLINE, entre marcadores, `var CMX_NUTRI = {...}` con los valores de los
 *     VERIFICADOS, que la tarjeta (cmx-list, hooks badge/extra) pinta: distintivo, foto y tabla.
 *  2. FASE 4 (SEO/GEO) — escribe un bloque HTML estático <!-- cmx-nutri --> en el área editorial
 *     con los valores por porción como TEXTO indexable, y añade al FAQPage una pregunta con datos
 *     («¿Qué … tiene más EPA y DHA por porción?»). Así lo leen buscadores y asistentes sin ejecutar
 *     JS. La foto/tabla interactiva ya la da la Fase 3.
 *
 * SOLO se publican los VERIFICADOS (`nutri.verificado === true`): es el candado de la casa.
 * NO toca el array de productos, ni precios, ni enlaces. Empareja página↔base por `id` y, si no
 * coincide, por `linkML` (igual que _html-precios.js).
 *
 *   node scripts/sync-nutrimental-paginas.mjs [--categoria=omega3,creatina | --todas] [--aplicar]
 *
 * Sin --aplicar solo informa (dry-run). Corre después de aplicar-nutrimental.mjs.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIAS } from './categorias.js';
import { leerArray } from './_html-precios.js';
import { ponerFaqLd, quitarFaqLd } from './_faq-ld.js';
import { articuloPlural } from './_articulos.js';
import { NOMBRES } from './_nombres.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RAIZ = resolve(__dirname, '..');
const BASE = JSON.parse(readFileSync(join(__dirname, 'merged-admin.json'), 'utf8'));

const args = process.argv.slice(2);
const aplicar = args.includes('--aplicar');
const catArg = (args.find(a => a.startsWith('--categoria=')) || '').split('=')[1];

const INI = '/*NUTRI:inicio*/', FIN = '/*NUTRI:fin*/';
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const escHtml = s => String(s == null ? '' : s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const num = v => { const n = Number(String(v == null ? '' : v).replace(/[^\d.]/g, '')); return isFinite(n) && n > 0 ? n : null; };
const edDe = val => { const t = (num(val && val.epa_mg) || 0) + (num(val && val.dha_mg) || 0); return t > 0 ? t : null; };
const miles = n => n.toLocaleString('es-MX');

/** Lo que viaja inline a la tarjeta: sin `observaciones` (son notas internas de revisión). */
function publico(nutri, medida) {
  return {
    medida: nutri.medida || medida || '',
    etiquetaImg: nutri.etiquetaImg || '', porcion: nutri.porcion || '', unidades: nutri.unidades || '',
    valores: nutri.valores || {}, vitaminas: nutri.vitaminas || [], ingredientes: nutri.ingredientes || [],
    ...(nutri.unidadesDe ? { unidadesDe: nutri.unidadesDe } : {}),
    ...(nutri.kit ? { kit: nutri.kit } : {}),
    ...(nutri.aviso ? { aviso: nutri.aviso } : {}),
  };
}

/** Complejo B: qué se nombra de cada etiqueta. */
const VIT_B = [['vitamina_b1_mg', 'B1', 'mg'], ['vitamina_b2_mg', 'B2', 'mg'], ['vitamina_b3_mg', 'B3', 'mg'], ['vitamina_b5_mg', 'B5', 'mg'],
  ['vitamina_b6_mg', 'B6', 'mg'], ['vitamina_b7_mcg', 'B7', 'µg'], ['vitamina_b9_mcg', 'B9', 'µg'], ['vitamina_b12_mcg', 'B12', 'µg']];

/** Magnesio: el elemental y, si la etiqueta no lo declara, el peso de sus compuestos (que no es lo mismo). */
const COMP_MG = [['citrato', 'citrato'], ['glicinato', 'glicinato'], ['bisglicinato', 'bisglicinato'], ['treonato', 'L-treonato'], ['malato', 'malato'],
  ['taurato', 'taurato'], ['gluconato', 'gluconato'], ['oxido', 'óxido'], ['cloruro', 'cloruro']];

/** Una línea de datos por producto, como texto indexable. */
function lineaSeo(v, medida, clave) {
  const n = v.nutri, val = n.valores || {};
  medida = n.medida || medida;
  const cre = num(val.creatina_g);
  const epa = num(val.epa_mg), dha = num(val.dha_mg), ed = (epa || 0) + (dha || 0), o3 = num(val.omega3_mg);
  const datos = [];
  if (clave === 'proteina') {
    // El 0 también se dice (0 g de azúcares es un dato); lo que la tabla no declara, no se nombra.
    const di = (k, l, u) => { if (val[k] != null && val[k] !== '') datos.push(l + ' ' + val[k] + ' ' + u); };
    di('proteinas_g', 'proteína', 'g'); di('azucares_g', 'azúcares', 'g'); di('carbohidratos_g', 'carbohidratos', 'g'); di('energia_kcal', 'energía', 'kcal');
  }
  if (cre) datos.push('creatina ' + miles(cre) + ' g');
  if (epa) datos.push('EPA ' + miles(epa) + ' mg');
  if (dha) datos.push('DHA ' + miles(dha) + ' mg');
  if (ed > 0) datos.push('EPA+DHA ' + miles(ed) + ' mg'); else if (num(val.epa_dha_mg)) datos.push('EPA+DHA ' + miles(num(val.epa_dha_mg)) + ' mg'); else if (o3) datos.push('omega 3 ' + miles(o3) + ' mg');
  for (const [k, l, u] of VIT_B) { const x = num(val[k]); if (x) datos.push(l + ' ' + miles(x) + ' ' + u); }
  const elem = num(val.magnesio_elemental_mg);
  if (elem) datos.push('magnesio elemental ' + miles(elem) + ' mg');
  else if (num(val.complejo_magnesio_mg)) datos.push('complejo de magnesio ' + miles(num(val.complejo_magnesio_mg)) + ' mg (peso de los compuestos)');
  else for (const [k, l] of COMP_MG) { const x = num(val[k + '_magnesio_mg']); if (x) datos.push(l + ' de magnesio ' + miles(x) + ' mg'); }
  // Qué miden `porcion` y `unidades` lo dice nutriPorcion (categorias.js): en polvo son gramos y porciones.
  const porc = medida === 'g' && num(n.porcion) === 100 ? ' por cada 100 g' : n.porcion ? ' por porción de ' + escHtml(n.porcion) + (medida === 'g' ? ' g' : medida === 'capsulas' ? (num(n.porcion) === 1 ? ' cápsula' : ' cápsulas') : medida === 'gomitas' ? ' gomitas' : medida === 'tabletas' ? (num(n.porcion) === 1 ? ' tableta' : ' tabletas') : medida === 'ml' ? ' ml' : medida === 'sobres' ? ' sobre' : '') : '';
  const serv = medida === 'g' ? num(n.unidades)
    : (['capsulas', 'gomitas', 'tabletas', 'ml', 'sobres'].includes(medida) && num(n.unidades) && num(n.porcion)) ? Math.floor(num(n.unidades) / num(n.porcion)) : null;
  const envase = serv ? '; ' + serv + ' porciones por envase' : (num(n.unidades) ? '; ' + miles(num(n.unidades)) + ' por envase' : '');
  const cuerpo = datos.length ? datos.join(', ') + porc + envase + '.' : 'etiqueta nutrimental verificada.';
  return '<li><strong>' + escHtml(v.nombre) + ':</strong> ' + cuerpo + '</li>';
}

/** Bloque SEO estático para el área editorial. */
function seoSection(clave, titulo, verif, medida) {
  const noun = NOMBRES[clave]?.[1] || titulo.toLowerCase();
  let art = 'los'; try { art = articuloPlural(clave, noun) || 'los'; } catch (e) { /* default */ }
  const eds = verif.map(v => edDe(v.nutri.valores)).filter(x => x != null).sort((a, b) => a - b);
  const rango = eds.length ? ' El EPA+DHA por porción va de <strong>' + miles(eds[0]) + ' mg</strong> a <strong>' + miles(eds[eds.length - 1]) + ' mg</strong>.' : '';
  const intro = 'De ' + art + ' ' + noun + ' que comparamos, <strong>' + verif.length + '</strong> enseñan su tabla nutrimental en las fotos de Mercado Libre, y de ahí la leímos, una por una.' + rango + ' Estos son sus valores por porción:';
  const items = verif.map(v => lineaSeo(v, medida, clave)).join('');
  return '<section class="cmx-histxt cmx-nutri-seo" aria-labelledby="cmx-nutri-h">' +
    '<h2 id="cmx-nutri-h">Tabla nutrimental de ' + art + ' ' + noun + ', revisada en 2026</h2>' +
    '<p>' + intro + '</p><ul class="cmx-nutri-list">' + items + '</ul>' +
    '<p class="cmx-nutri-nota">Valores por porción leídos de la foto de la etiqueta en Mercado Libre. No sustituyen la información del empaque ni son consejo médico.</p>' +
    '</section>';
}

/** El texto exacto de la pregunta de FAQ (para ponerla y para quitarla cuando el candado se apaga). */
function faqPregunta(clave, titulo) { return clave === 'proteina' ? '¿Cuántos gramos de proteína trae una porción de proteína en polvo?' : '¿Qué ' + titulo.toLowerCase() + ' tiene más EPA y DHA por porción?'; }

/** Pregunta de FAQ con datos (concentración, que no cambia con el precio). */
function faqDatos(clave, titulo, verif) {
  if (clave === 'proteina') {
    const g = verif.filter(v => num(v.nutri.porcion) && num(v.nutri.porcion) <= 60).map(v => num(v.nutri.valores?.proteinas_g)).filter(Boolean).sort((a, b) => a - b);
    if (g.length < 10) return null;
    return { pregunta: faqPregunta(clave, titulo), respuesta: 'Leímos ' + g.length + ' tablas nutrimentales de proteínas a la venta en México con porciones de hasta 60 g: lo más común son ' + miles(g[g.length >> 1]) + ' g de proteína por porción, y la mitad está entre ' + miles(g[g.length >> 2]) + ' y ' + miles(g[Math.floor(g.length * .75)]) + ' g. El tamaño de la porción cambia de una marca a otra, así que conviene comparar también cuánta proteína hay por cada 100 g de polvo.' };
  }
  const noun = titulo.toLowerCase();
  let art = 'los'; try { art = articuloPlural(clave, noun) || 'los'; } catch (e) { /* default */ }
  const top = verif.map(v => ({ v, ed: edDe(v.nutri.valores) })).filter(x => x.ed > 0).sort((a, b) => b.ed - a.ed)[0];
  if (!top) return null;
  const val = top.v.nutri.valores || {};
  return {
    pregunta: faqPregunta(clave, titulo),
    respuesta: 'Entre ' + art + ' ' + noun + ' con etiqueta nutrimental verificada, el de más EPA+DHA por porción es ' +
      top.v.nombre + ', con ' + miles(top.ed) + ' mg' +
      (num(val.epa_mg) && num(val.dha_mg) ? ' (EPA ' + miles(num(val.epa_mg)) + ' mg + DHA ' + miles(num(val.dha_mg)) + ' mg)' : '') +
      '. Es un dato tomado de la etiqueta del producto, no un consejo médico.',
  };
}

const cats = Object.entries(CATEGORIAS).filter(([clave, c]) => {
  if (!c.nutrimental) return false;
  if (catArg) return catArg.split(',').map(s => s.trim()).includes(clave);
  return true;
});
if (!cats.length) { console.log('Nada que hacer: ninguna categoría nutrimental coincide.'); process.exit(0); }

let huboCambio = false, fallo = false;
for (const [clave, c] of cats) {
  const abs = join(RAIZ, c.file);
  const r = leerArray(abs, c.varName);
  if (!r.ok) { console.log('⚠ ' + clave + ': ' + r.motivo); fallo = true; continue; }

  const baseArr = BASE[clave] || [];
  const porId = {}, porLink = {};
  baseArr.forEach(b => { porId[String(b.id)] = b; if (b.linkML) porLink[b.linkML] = b; });

  const NUTRI = {}, verif = [];
  let saltados = 0;
  r.datos.forEach(p => {
    const b = porId[String(p.id)] || (p.linkML && porLink[p.linkML]);
    if (!b || !b.nutri) return;
    if (!b.nutri.verificado) { saltados++; return; }
    NUTRI[p.id] = publico(b.nutri, c.nutriPorcion);
    if ((b.pausaML || !b.linkML) && !b.linkAmz) return; // pausado o sin tienda: la tarjeta no se ve, así que el texto no lo cuenta
    verif.push({ id: p.id, nombre: p.nombre || b.nombre || String(p.id), nutri: b.nutri });
  });

  // Candado de publicación (Fase 5). Apagado = la PÁGINA no muestra nada nutrimental; la base y sus
  // datos verificados se conservan intactos. Encender/apagar es decisión de Alan, en categorias.js.
  const publicar = !!c.nutriPublicar;

  let html = readFileSync(abs, 'utf8');
  const original = html;

  // 1) CMX_NUTRI inline (Fase 3): vacío si el candado está apagado. Sin marcadores, la categoría aún
  // no está cableada (p. ej. vitamina D sigue en la plantilla vieja): se salta sin fallar.
  if (html.indexOf(INI) < 0 || html.indexOf(FIN) < 0) {
    console.log('· ' + clave + ': sin marcadores nutrimentales (no cableada aún), la salto');
    continue;
  }
  const reJs = new RegExp(escapeRe(INI) + '[\\s\\S]*?' + escapeRe(FIN));
  html = html.replace(reJs, () => INI + 'var CMX_NUTRI=' + JSON.stringify(publicar ? NUTRI : {}) + ';' + FIN);

  // 2) Bloque SEO estático (Fase 4): vacío si no se publica
  const reSeo = /<!-- cmx-nutri:start[\s\S]*?cmx-nutri:end -->/;
  if (reSeo.test(html)) {
    const cuerpo = (publicar && verif.length) ? '\n      ' + seoSection(clave, c.titulo, verif, c.nutriPorcion) + '\n      ' : '\n      ';
    const nuevo = '<!-- cmx-nutri:start (lo escribe scripts/sync-nutrimental-paginas.mjs; no editar a mano) -->' +
      cuerpo + '<!-- cmx-nutri:end -->';
    html = html.replace(reSeo, () => nuevo);
  } else {
    console.log('  (' + clave + ': sin marcador cmx-nutri en el HTML; me salto el bloque SEO)');
  }

  // 3) FAQ (Fase 4): se pone si se publica y hay datos; si no, se QUITA la que hubiera (candado apagado)
  if (publicar && verif.length) {
    const f = faqDatos(clave, c.titulo, verif);
    if (f) { const r = ponerFaqLd(html, f.pregunta, f.respuesta); if (r) html = r; }
  } else {
    const r = quitarFaqLd(html, faqPregunta(clave, c.titulo)); if (r) html = r;
  }

  const estado = publicar ? (verif.length + ' verificados publicados (JS + SEO + FAQ)') : ('CANDADO APAGADO — nada en la página (' + verif.length + ' verificados conservados en la base)');
  if (html === original) { console.log('= ' + clave + ': sin cambios · ' + estado); continue; }
  huboCambio = true;
  if (aplicar) { writeFileSync(abs, html); console.log('✓ ' + clave + ': ' + estado + ' · ' + saltados + ' sin verificar fuera'); }
  else console.log('• ' + clave + ': ' + estado + ' (dry-run)');
}

if (!aplicar && huboCambio) console.log('\nDry-run. Vuelve a correr con --aplicar para escribir.');
process.exit(fallo ? 1 : 0);
