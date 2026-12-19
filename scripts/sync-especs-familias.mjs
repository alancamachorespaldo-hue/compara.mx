#!/usr/bin/env node
/**
 * sync-especs-familias.mjs — rellena las CARACTERÍSTICAS DEL MODELO que les faltan a las familias de
 * celulares (Android e iPhone), desde los atributos crudos de Mercado Libre (`_mlAtributos`) que ya
 * están en la base. SOLO rellena lo vacío: nunca pisa un valor puesto a mano y nunca inventa una
 * clave que la familia no tenga.
 *
 *   node scripts/sync-especs-familias.mjs            (simulación: dice qué cambiaría)
 *   node scripts/sync-especs-familias.mjs --aplicar
 *   node scripts/sync-especs-familias.mjs --categoria=celulares_android [--aplicar]
 *
 * EL PROBLEMA QUE RESUELVE. Las páginas de familias pintan en la tarjeta solo las características con
 * valor (`pantalla`, `chip`, `camPrincipal`…). Muchas familias Android se crearon a mano con esos
 * campos en `null` —HONOR 600 5G, Samsung A56, los Razr…—, así que la tarjeta enseñaba únicamente la
 * RAM y el almacenamiento de la variante, aunque la ficha de ML (y nuestro `_mlAtributos`) tenga la
 * pantalla, la cámara, el procesador, la batería y el NFC. Desde dic-2026 una familia NUEVA ya entra
 * con specs (`crearFamiliaAndroid`), pero las viejas se quedaron sin ellas; esto las pone al día.
 *
 * DE DÓNDE SALE CADA DATO. De `_mlAtributos` de cualquiera de las variantes publicadas de la familia
 * (es el mismo teléfono), con la MISMA traducción atributo→campo que usa el alta
 * (`camposFamiliaAndroid` en `_familias-alta.js`): una sola regla para crear y para rellenar. `usb` y
 * `zoom` NO se tocan: en esta página son editoriales y la API no los da en ese formato.
 *
 * QUÉ ESCRIBE. El array de la página (`escribirEspecsFamilias`, campo del modelo solo donde está
 * vacío) y, en la base, el `especs` de cada variante de esa familia donde esté vacío —convertido al
 * texto con unidad que la base ya usa ("6.57\"", "120 Hz", "Sí", "200 MP", "7k mAh")—, para que el
 * catalog-mini y las guías lean lo mismo que la tarjeta. Después de `--aplicar` no hace falta nada más.
 */

import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { entradas } from './categorias.js';
import { leerArray, escribirEspecsFamilias } from './_html-precios.js';
import { camposFamiliaAndroid } from './_familias-alta.js';

const ROOT = resolve(import.meta.dirname, '..');
const ADMIN_PATH = resolve(ROOT, 'scripts/merged-admin.json');
const APLICAR = process.argv.includes('--aplicar');
const soloCat = (process.argv.find(a => a.startsWith('--categoria=')) || '').split('=')[1] || null;

/* Las familias de celulares. Se leen del registro (tipo 'familias' con prefijo android/iphone) para
   no llevar una lista aparte que se desincronice; tablets, también de familias, queda fuera a
   propósito: su esquema de variante y sus specs son otra cosa. */
const CATS = entradas()
  .filter(([clave, c]) => (c.tipo === 'familias') && ['android', 'iphone'].includes(c.prefix))
  .filter(([clave]) => !soloCat || clave === soloCat)
  .map(([clave, c]) => ({ clave, datos: c.datos ?? clave, file: c.file, varName: c.varName }));

if (!CATS.length) { console.error('No hay categorías de familias de celulares que procesar.'); process.exit(1); }

const base = JSON.parse(readFileSync(ADMIN_PATH, 'utf8'));

/* Conversión campo-de-familia (número/booleano) → el texto con unidad que usa la BASE, igual que
   `altaVarianteAndroid`. Lo que no se pueda poner sin adivinar se deja fuera. */
function especsBaseDesdeCampos(campos) {
  const e = {};
  if (campos.chip != null) e.chip = campos.chip;
  if (campos.pantalla != null) e.pantalla = `${campos.pantalla}"`;
  if (campos.hz != null) e.hz = `${campos.hz} Hz`;
  if (campos.camPrincipal != null) e.cam = `${campos.camPrincipal} MP`;
  if (campos.bateriaMah != null) e.bateria = `${campos.bateriaMah}k mAh`;
  if (campos.nfc === true) e.nfc = 'Sí'; else if (campos.nfc === false) e.nfc = 'No';
  return e;
}

const esVacio = v => v == null || v === '';
let baseTocada = false;

for (const cat of CATS) {
  const arr = base[cat.datos] ?? [];
  const porMlId = new Map(arr.filter(p => p.mlId).map(p => [p.mlId, p]));
  const porId = new Map(arr.map(p => [String(p.id), p]));

  const r = leerArray(resolve(ROOT, cat.file), cat.varName);
  if (!r.ok) { console.error(`⛔ ${cat.file}: ${r.motivo}`); continue; }
  const familias = r.datos;

  const paraPagina = [];
  let sinAtributos = 0, variantesBase = 0;

  for (const f of familias) {
    // _mlAtributos de cualquier variante publicada de esta familia (es el mismo teléfono).
    let atr = null;
    const regs = [];
    for (const v of f.variantes ?? []) {
      const reg = (v?.mlId && porMlId.get(v.mlId)) || (v?.id && porId.get(String(v.id))) || null;
      if (reg) regs.push(reg);
      if (!atr && reg?._mlAtributos && Object.keys(reg._mlAtributos).length) atr = reg._mlAtributos;
    }
    if (!atr) { sinAtributos++; continue; }

    const campos = camposFamiliaAndroid(atr, {});
    if (Object.keys(campos).length) paraPagina.push({ modeloBase: f.modeloBase, campos });

    // Base: rellena el `especs` de cada variante de esta familia donde esté vacío.
    const especsBase = especsBaseDesdeCampos(campos);
    for (const reg of regs) {
      reg.especs = reg.especs ?? {};
      for (const [k, val] of Object.entries(especsBase)) {
        if (esVacio(reg.especs[k])) { reg.especs[k] = val; variantesBase++; baseTocada = true; }
      }
    }
  }

  const res = escribirEspecsFamilias(resolve(ROOT, cat.file), cat.varName, paraPagina, { dryRun: !APLICAR });
  console.log(`\n${cat.clave} (${cat.file})`);
  if (!res.ok) { console.error(`  ⛔ página no tocada: ${res.motivo}`); continue; }
  console.log(`  página: ${res.cambios} familia(s) actualizada(s), ${res.campos} campo(s) rellenado(s)`
    + (sinAtributos ? ` · ${sinAtributos} familia(s) sin _mlAtributos en la base (correr especs-por-id.mjs)` : ''));
  console.log(`  base: ${variantesBase} campo(s) de especs rellenado(s) en variantes`);
}

if (!APLICAR) { console.log('\n(simulación — nada escrito; agrega --aplicar)'); process.exit(0); }

if (baseTocada) {
  writeFileSync(ADMIN_PATH, JSON.stringify(base, null, 2), 'utf8');
  console.log('\n✓ scripts/merged-admin.json actualizado');
}
console.log('Siguiente: node scripts/generar-catalog-mini.js · node scripts/generar-centro.js · node scripts/check-site.js');
