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

/** Número de una etiqueta contando el 0 como dato (num() lo descarta). null = la tabla no lo declara. */
const cero = v => { if (v == null || v === '') return null; const n = Number(String(v).replace(/[^\d.]/g, '')); return isFinite(n) ? n : null; };
const mediana = a => { const o = a.filter(x => x != null).sort((x, y) => x - y); return o.length ? o[o.length >> 1] : null; };
const edTotal = v => edDe(v) || num(v.epa_dha_mg);
const totalB = v => VIT_B.filter(([k]) => num(v[k]) || (k === 'vitamina_b9_mcg' && num(v.folato_efd_mcg))).length;

/**
 * «¿Qué … te conviene según lo que buscas?»: criterios de comparación con cuentas hechas sobre las
 * etiquetas. Son criterios de compra, NO de salud: no se dice para qué sirve ni cuánto tomar. Sin nombres
 * de producto, porque este bloque no se reescribe a diario y un producto puede dejar de venderse.
 */
function objetivos(clave, verif) {
  const V = verif.map(v => ({ n: v.nutri, v: v.nutri.valores || {}, p: num(v.nutri.porcion) }));
  const cuenta = f => V.filter(f).length, N = V.length;
  const b = t => '<strong>' + t + '</strong>';
  if (clave === 'creatina') {
    const kcal = V.filter(x => cero(x.v.energia_kcal) != null);
    return ['creatina', [
      ['Quieres 5 g de creatina por porción', b(cuenta(x => num(x.v.creatina_g) === 5) + ' de ' + N) + ' etiquetas dan 5 g por porción. Las demás dan menos.'],
      ['Prefieres cápsulas o gomitas', 'mira cuántas piezas son una porción: ahí es donde un envase que parece grande se acaba antes.'],
      ['Cuidas calorías o azúcar', 'de las ' + kcal.length + ' que declaran su energía, ' + b(kcal.filter(x => cero(x.v.energia_kcal) === 0).length) + ' dicen 0 kcal. La mayoría de las otras son de sabor.'],
      ['Quieres gastar menos', 'ordena por «Menor costo/porción». Lo calculamos con las porciones de la etiqueta.'],
    ]];
  }
  if (clave === 'complejo_b') {
    const b12 = V.map(x => num(x.v.vitamina_b12_mcg)).filter(Boolean).sort((a, c) => a - c);
    return ['complejo B', [
      ['Buscas las 8 vitaminas B', b(cuenta(x => totalB(x.v) === 8) + ' de ' + N) + ' etiquetas declaran las ocho. En las demás no aparece alguna, aunque el frasco diga «complejo B».'],
      ['Te importa la B12', 'va de ' + b(miles(b12[0]) + ' a ' + miles(b12[b12.length - 1]) + ' µg') + ' por porción, y la mitad trae ' + miles(mediana(b12)) + ' µg o menos. Es donde más cambian entre sí.'],
      ['Quieres una sola toma al día', b(cuenta(x => x.p === 1)) + ' dan todo lo de su etiqueta en una cápsula o tableta; el resto pide dos o más.'],
      ['Quieres gastar menos', 'ordena por «Menor costo por porción» y revisa que la porción sea la que de verdad vas a tomar.'],
    ]];
  }
  if (clave === 'magnesio') {
    const el = V.map(x => num(x.v.magnesio_elemental_mg)).filter(Boolean).sort((a, c) => a - c);
    return ['magnesio', [
      ['Quieres saber cuánto magnesio trae de verdad', 'busca el magnesio elemental. Solo ' + b(el.length + ' de ' + N) + ' etiquetas lo declaran; las otras dan el peso del compuesto (citrato, glicinato…), que siempre es mayor, o no lo aclaran.'],
      ['Comparas cantidades', 'entre las que sí lo dicen, la mitad está en ' + b(miles(mediana(el)) + ' mg') + ' de magnesio elemental o menos por porción.'],
      ['Buscas una forma en particular', 'filtra por citrato, glicinato, treonato u otra, y confirma en la tabla que sea la que más pesa: muchas son mezclas.'],
      ['Quieres tomar pocas cápsulas', 'mira la porción antes que el frasco. En ' + b(cuenta(x => x.p > 0 && x.p <= 2 && /capsulas|tabletas/.test(x.n.medida || CATEGORIAS.magnesio.nutriPorcion || ''))) + ' etiquetas la porción es de una o dos piezas.'],
    ]];
  }
  if (clave === 'proteina') {
    const P = V.filter(x => x.p && x.p <= 60 && num(x.v.proteinas_g)), az = P.filter(x => cero(x.v.azucares_g) != null);
    return ['proteína', [
      ['Quieres más proteína por porción', b(P.filter(x => num(x.v.proteinas_g) >= 25).length + ' de ' + P.length) + ' etiquetas con porciones de hasta 60 g dan 25 g o más.'],
      ['Buscas un polvo más concentrado', 'divide la proteína entre los gramos de la porción. Solo ' + b(P.filter(x => num(x.v.proteinas_g) / x.p >= .8).length) + ' llegan a 80 g de proteína por cada 100 g de polvo.'],
      ['Cuidas el azúcar', 'de las ' + az.length + ' que lo declaran, ' + b(az.filter(x => cero(x.v.azucares_g) <= 1).length) + ' traen 1 g o menos por porción.'],
      ['Quieres sumar calorías', 'los ganadores de peso traen porciones mucho más grandes: compáralos entre ellos, no contra una proteína aislada.'],
      ['Quieres gastar menos', 'ordena por «Menor costo por 25 g de proteína», que iguala botes de distinto tamaño.'],
    ]];
  }
  if (clave === 'omega3') {
    const E = V.map(x => ({ ...x, ed: edTotal(x.v) })).filter(x => x.ed).sort((a, c) => a.ed - c.ed);
    const una = E.filter(x => x.p === 1), kr = E.filter(x => num(x.v.aceite_krill_mg));
    return ['omega 3', [
      ['Quieres más EPA y DHA por porción', 'suma los dos, no el total de aceite. ' + b(E.filter(x => x.ed >= 1000).length + ' de ' + E.length) + ' etiquetas llegan a 1,000 mg; la mitad trae ' + miles(mediana(E.map(x => x.ed))) + ' mg o menos.'],
      ['Quieres tomar una sola cápsula', b(una.length) + ' tienen porción de una pieza, y van de ' + miles(una[0].ed) + ' a ' + miles(una[una.length - 1].ed) + ' mg de EPA + DHA.'],
      ['Te interesa el DHA', b(E.filter(x => num(x.v.dha_mg) && num(x.v.dha_mg) >= (num(x.v.epa_mg) || 0)).length || 'Ninguna') + ' de las que separan los dos trae tanto DHA como EPA. Compara su renglón, no solo la suma.'],
      ['Te interesa el aceite de krill', 'traen de ' + b(miles(kr[0].ed) + ' a ' + miles(kr[kr.length - 1].ed) + ' mg') + ' de EPA + DHA por porción. Los de pescado suelen traer más.'],
      ['Quieres gastar menos', 'ordena por «Menor costo por 1 g de EPA+DHA», no por el precio del frasco.'],
    ]];
  }
  return null;
}

function objetivoSection(clave, verif, faq) {
  const o = objetivos(clave, verif); if (!o) return '';
  return '<section class="cmx-histxt cmx-nutri-obj" aria-labelledby="cmx-obj-h">' +
    '<h2 id="cmx-obj-h">¿Qué ' + o[0] + ' te conviene según lo que buscas?</h2>' +
    '<p>Siempre que se puede, comparamos con la <strong>tabla nutrimental de la etiqueta</strong> y no con lo que promete el anuncio. Creemos que es el dato más confiable para comparar, y así puedes elegir según tu objetivo:</p>' +
    '<ul class="cmx-nutri-list">' + o[1].map(([a, t]) => '<li><strong>' + a + ':</strong> ' + t + '</li>').join('') + '</ul>' +
    (faq ? '<p><strong>' + escHtml(faq.pregunta) + '</strong> ' + escHtml(faq.respuesta) + '</p>' : '') +
    '<p class="cmx-nutri-nota">Cuentas hechas con las etiquetas que leímos. Sirven para comparar productos, no son consejo médico.</p></section>';
}

/** Portada /suplementos/: cuántas etiquetas leímos por categoría y qué comparar en cada una. */
function hubSection(L) {
  const med = (c, f) => miles(mediana(L[c].map(x => f(x.nutri.valores || {})).filter(Boolean)));
  const b12 = L.complejo_b.map(x => num(x.nutri.valores?.vitamina_b12_mcg)).filter(Boolean).sort((a, b) => a - b);
  const total = Object.values(L).reduce((s, a) => s + a.length, 0);
  const fila = (url, n, c, que, hall) => '<tr><th scope="row"><a href="/suplementos/' + url + '/">' + n + '</a></th><td>' + (c ? miles(L[c].length) : 'Aún no') + '</td><td>' + que + '</td><td>' + hall + '</td></tr>';
  return '<section class="hub-sec hub-nutri" aria-labelledby="hub-nutri-h"><div class="hub-head"><h2 class="bar" id="hub-nutri-h">Comparamos con la etiqueta, no con el anuncio</h2></div>' +
    '<p>Hemos leído la tabla nutrimental de <strong>' + miles(total) + ' suplementos</strong> a la venta en Mercado Libre, foto por foto. Creemos que es el dato más confiable para comparar: dice cuánto trae cada porción, y no solo lo que promete el frente del envase. Con eso puedes elegir según tu objetivo: más proteína, menos azúcar, menos cápsulas al día o gastar menos por porción.</p>' +
    '<div class="hub-nutri-t"><table><thead><tr><th scope="col">Suplemento</th><th scope="col">Etiquetas leídas</th><th scope="col">Qué conviene comparar</th><th scope="col">Lo que encontramos</th></tr></thead><tbody>' +
    fila('proteina', 'Proteína', 'proteina', 'Proteína, azúcar y calorías por porción', 'Lo más común ronda los ' + med('proteina', v => Math.round(num(v.proteinas_g)) || null) + ' g de proteína por porción') +
    fila('creatina', 'Creatina', 'creatina', 'Gramos de creatina por porción', L.creatina.filter(x => num(x.nutri.valores?.creatina_g) === 5).length + ' dan 5 g por porción') +
    fila('magnesio', 'Magnesio', 'magnesio', 'Magnesio elemental y forma', 'Solo ' + L.magnesio.filter(x => num(x.nutri.valores?.magnesio_elemental_mg)).length + ' dicen cuánto magnesio elemental traen') +
    fila('omega3', 'Omega 3', 'omega3', 'EPA + DHA, no el total de aceite', 'La mitad trae ' + med('omega3', edTotal) + ' mg de EPA + DHA o menos por porción') +
    fila('complejo-b', 'Complejo B', 'complejo_b', 'Las 8 vitaminas y la B12', 'La B12 va de ' + miles(b12[0]) + ' a ' + miles(b12[b12.length - 1]) + ' µg por porción') +
    fila('vitamina-d', 'Vitamina D', null, 'UI por porción y si trae K2', 'Por ahora con datos del vendedor') +
    '</tbody></table></div><p class="cmx-nutri-nota">Cuando un producto no enseña su tabla, lo decimos («Datos del vendedor») y va al final de la lista. Leemos lo que declara la etiqueta; no hacemos análisis de laboratorio ni damos consejo médico.</p></section>';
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
    const cuerpo = (publicar && verif.length) ? '\n      ' + objetivoSection(clave, verif, faqDatos(clave, c.titulo, verif)) + '\n      ' + seoSection(clave, c.titulo, verif, c.nutriPorcion) + '\n      ' : '\n      ';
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

// Portada de suplementos: siempre con las cinco categorías, aunque se haya pedido una sola.
{
  const abs = join(RAIZ, 'suplementos/index.html'), re = /<!-- cmx-nutri-hub:start[\s\S]*?cmx-nutri-hub:end -->/;
  const html = readFileSync(abs, 'utf8'), L = {};
  for (const k of ['proteina', 'creatina', 'magnesio', 'omega3', 'complejo_b']) {
    L[k] = CATEGORIAS[k]?.nutriPublicar ? (BASE[k] || []).filter(b => b.nutri?.verificado && b.activo !== false && !b._eliminado && ((b.linkML && !b.pausaML) || b.linkAmz)) : [];
  }
  if (re.test(html) && Object.values(L).every(a => a.length)) {
    const nuevo = html.replace(re, () => '<!-- cmx-nutri-hub:start (lo escribe scripts/sync-nutrimental-paginas.mjs; no editar a mano) -->\n' + hubSection(L) + '\n<!-- cmx-nutri-hub:end -->');
    if (nuevo !== html) { huboCambio = true; if (aplicar) writeFileSync(abs, nuevo); console.log((aplicar ? '✓' : '•') + ' portada de suplementos'); }
  }
}

// Guías de suplementos: el mismo criterio (la etiqueta) con cuentas de las que leímos. Cada guía trae su propio
// título y su propia selección, para no repetir el mismo texto en todas. Marcador <!-- nutri-guia -->.
{
  const L = {}, tabla = s => (s.match(/<div class="hub-nutri-t">[\s\S]*?<\/div>/) || [''])[0];
  for (const k of ['proteina', 'creatina', 'magnesio', 'omega3', 'complejo_b']) {
    L[k] = CATEGORIAS[k]?.nutriPublicar ? (BASE[k] || []).filter(b => b.nutri?.verificado && b.activo !== false && !b._eliminado && ((b.linkML && !b.pausaML) || b.linkAmz)) : [];
  }
  const URL_CAT = { proteina: ['/suplementos/proteina/', 'las proteínas'], creatina: ['/suplementos/creatina/', 'las creatinas'], magnesio: ['/suplementos/magnesio/', 'los magnesios'], omega3: ['/suplementos/omega3/', 'los omega 3'], complejo_b: ['/suplementos/complejo-b/', 'los complejos B'] };
  const b = t => '<strong>' + t + '</strong>';
  const vegana = () => {
    const V = L.proteina.filter(p => /vegan|vegetal|ch[ií]charo|soya/i.test(p.nombre + (p.especs?.tipoProteina || '') + (p.nutri.ingredientes || []).slice(0, 1).join())).map(p => ({ v: p.nutri.valores || {}, p: num(p.nutri.porcion) })).filter(x => num(x.v.proteinas_g) && x.p);
    const g = V.map(x => num(x.v.proteinas_g)).sort((x, y) => x - y), c = V.map(x => Math.round(num(x.v.proteinas_g) / x.p * 100)).sort((x, y) => x - y);
    const az = V.filter(x => cero(x.v.azucares_g) != null), cr = V.filter(x => num(x.v.creatina_g) || num(x.v.creatina_mg));
    return [['Quieres más proteína por porción', 'leímos ' + b(V.length + ' etiquetas') + ' de proteína vegetal y van de ' + g[0] + ' a ' + g[g.length - 1] + ' g por porción.'],
      ['Buscas un polvo más concentrado', 'la proteína es del ' + b(c[0] + ' al ' + c[c.length - 1] + ' %') + ' del peso de la porción. El resto es sabor, fibra, grasa u otros ingredientes.'],
      ['Cuidas el azúcar', 'de las ' + az.length + ' que lo declaran, ' + b(az.filter(x => cero(x.v.azucares_g) <= 1).length) + ' traen 1 g o menos por porción.'],
      ['Quieres que traiga creatina', b(cr.length) + ' declaran cuánta: revisa los gramos, no solo la palabra en el frente.']];
  };
  const conCreatina = () => {
    const C = L.proteina.map(p => num(p.nutri.valores?.creatina_g) || (num(p.nutri.valores?.creatina_mg) || 0) / 1000).filter(Boolean).sort((x, y) => x - y);
    const sin = L.proteina.filter(p => /creatina/i.test(p.nombre) && !p.nutri.kit && !num(p.nutri.valores?.creatina_g) && !num(p.nutri.valores?.creatina_mg)).length;
    return [['Buscas una proteína que ya traiga creatina', 'de ' + L.proteina.length + ' etiquetas de proteína que leímos, solo ' + b(C.length) + ' dicen cuánta creatina traen por porción.'],
      ['Quieres entre 3 y 5 g por toma', b(C.filter(x => x >= 3).length + ' de esas ' + C.length) + ' llegan a 3 g o más. Las otras traen menos: van desde ' + C[0] + ' g.'],
      ['El anuncio dice «con creatina»', 'confírmalo en la tabla. ' + (sin ? b(sin) + (sin === 1 ? ' producto lo dice' : ' productos lo dicen') + ' en el nombre y su tabla no la declara.' : 'Si la tabla no da gramos, no sabes cuánta compras.')],
      ['Es un paquete', 'la creatina suele venir en un bote aparte. Compara cada producto con su propia etiqueta.']];
  };
  const G = [
    ['suplementos/creatina/creatina-mexico-cual-comprar', 'Qué dicen las etiquetas de las creatinas', [['creatina', [0, 1, 2, 3]]]],
    ['suplementos/creatina/creatina-monohidratada-guia-completa', 'Cuánta creatina traen de verdad, según su etiqueta', [['creatina', [0, 1, 2]]]],
    ['suplementos/creatina/creatina-vs-proteina', 'Qué revisar en la etiqueta de cada una', [['creatina', [0, 1]], ['proteina', [0, 2]]]],
    ['suplementos/magnesio/tipos-de-magnesio-cual-comprar', 'Cuánto magnesio traen de verdad, según su etiqueta', [['magnesio', [0, 1, 2, 3]]]],
    ['suplementos/magnesio/magnesio-para-dormir-mexico', 'Antes de elegir, mira cuánto magnesio dice la etiqueta', [['magnesio', [0, 1, 3]]]],
    ['suplementos/complejo-b/complejo-b-cual-comprar', 'Qué cambia entre un complejo B y otro, según su etiqueta', [['complejo_b', [0, 1, 2, 3]]]],
    ['suplementos/omega3/omega3-cual-comprar', 'Cuánto EPA y DHA traen de verdad, según su etiqueta', [['omega3', [0, 1, 2, 3, 4]]]],
    ['suplementos/proteina/mejor-proteina-vegana', 'Qué dicen las etiquetas de las proteínas vegetales', vegana, 'proteina'],
    ['suplementos/proteina/proteina-concentrada-vs-aislada-vs-vegana', 'Más allá del nombre: qué dice la etiqueta', [['proteina', [1, 0, 2]]]],
    ['suplementos/proteina/proteina-para-mujeres-mexico', 'Compara la etiqueta, no el color del envase', [['proteina', [0, 2, 4]]]],
    ['suplementos/proteina/proteina-por-precio-mexico-2026', 'Qué te dan por ese precio, según la etiqueta', [['proteina', [0, 1, 4]]]],
    ['suplementos/proteina/proteina-whey-cual-comprar', 'Qué dicen las etiquetas, según tu objetivo', [['proteina', [0, 1, 2, 3]]]],
    ['guias/suplementos/proteina-menos-700', 'Barata sí, pero con la etiqueta a la vista', [['proteina', [0, 1, 2]]]],
    ['suplementos/proteina-con-creatina', 'Cuánta creatina traen, según su etiqueta', conCreatina, 'proteina'],
    ['suplementos/suplementos-mas-comprados', 'Qué comparar en la etiqueta de cada suplemento', null],
    ['suplementos/suplementos-por-edad', 'Antes que la edad, compara lo que dice la etiqueta', null],
    ['suplementos/como-comprar-suplementos-originales', 'Original y además completo: revisa la etiqueta', null],
    ['suplementos/amazon-vs-mercado-libre-suplementos-mexico', 'La tienda cambia, la etiqueta no', null],
  ];
  for (const [ruta, h2, sel, cat] of G) {
    const abs = join(RAIZ, ruta, 'index.html'), re = /<!-- nutri-guia:start[\s\S]*?nutri-guia:end -->/, html = readFileSync(abs, 'utf8'), nl = html.includes('\r\n') ? '\r\n' : '\n';
    if (!re.test(html)) continue;
    const cats = typeof sel === 'function' ? [cat] : sel ? sel.map(x => x[0]) : Object.keys(L);
    if (cats.some(k => !L[k].length)) continue;
    const n = cats.reduce((s, k) => s + L[k].length, 0);
    const pares = typeof sel === 'function' ? sel() : sel ? sel.flatMap(([k, ix]) => { const o = objetivos(k, L[k])[1]; return ix.map(i => o[i]); }) : null;
    const cuerpo = pares ? '<ul class="cmx-nutri-list">' + pares.map(([a, t]) => '<li><strong>' + a + ':</strong> ' + t.replace(/^(ordena|filtra) /, 'en el comparador, $1 ') + '</li>').join('') + '</ul>' : tabla(hubSection(L));
    const ligas = cats.map(k => '<a href="' + URL_CAT[k][0] + '">' + URL_CAT[k][1] + '</a>');
    const bloque = '<section class="cmx-histxt cmx-nutri-guia" aria-labelledby="nutri-guia-h"><h2 id="nutri-guia-h">' + h2 + '</h2>' +
      '<p>Leímos la tabla nutrimental de <strong>' + miles(n) + (pares ? (cats.length > 1 ? ' creatinas y proteínas' : ' ' + URL_CAT[cats[0]][1].replace(/^l[ao]s /, '')) : ' suplementos') + '</strong> a la venta en Mercado Libre. Preferimos comparar con ella porque creemos que es el dato más confiable: dice cuánto trae cada porción. Úsala según tu objetivo:</p>' + cuerpo +
      '<p class="cmx-nutri-nota">' + (pares ? 'Compara ' + ligas.join(' y ') + ' con su etiqueta a la vista. ' : '') + 'Si un producto no enseña su tabla, lo decimos: «Datos del vendedor». No hacemos análisis de laboratorio ni damos consejo médico.</p></section>';
    const nuevo = html.replace(re, () => '<!-- nutri-guia:start (lo escribe scripts/sync-nutrimental-paginas.mjs; no editar a mano) -->' + nl + bloque + nl + '<!-- nutri-guia:end -->');
    if (nuevo !== html) { huboCambio = true; if (aplicar) writeFileSync(abs, nuevo); console.log((aplicar ? '✓' : '•') + ' guía ' + ruta); }
  }
}

if (!aplicar && huboCambio) console.log('\nDry-run. Vuelve a correr con --aplicar para escribir.');
process.exit(fallo ? 1 : 0);
