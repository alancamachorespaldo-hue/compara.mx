#!/usr/bin/env node
/**
 * cruzar-honor.mjs — cruza la bandeja de HONOR con las fichas de ML de merged-admin.json y anota
 * en cada producto de la bandeja un `_cruce` con los candidatos encontrados. NO fusiona nada, NO
 * toca merged-admin.json, NO asigna mlId definitivo: solo PROPONE. La vinculación de verdad es
 * una decisión manual en el Centro (fase siguiente).
 *
 * POR QUÉ NO SE CRUZA POR EAN:
 *   El feed de HONOR trae EAN/GTIN, pero la base de ML NO lo guarda (0 de 146 celulares tienen
 *   ninguna clave GTIN en _mlAtributos; el campo top-level `gtin` viene vacío). Así que el único
 *   cruce posible hoy es por marca + modelo + RAM + almacenamiento. Si algún día ML trae GTIN,
 *   este script lo usa primero (ya está contemplado).
 *
 * CASCADA DE CONFIANZA (nunca fusiona por nombre parecido):
 *   seguro    GTIN igual, O (mismo modelo exacto + misma RAM + mismo almacenamiento) y único.
 *   candidato hay fichas de ML con la misma RAM+almacenamiento, o el modelo coincide en parte,
 *             pero no es inequívoco (varias, o 600 vs 600e, o relojes/audio sin RAM): decide Alan.
 *   sin_match ninguna ficha de ML se parece: sería ficha nueva solo-HONOR.
 *
 * Uso: node scripts/cruzar-honor.mjs [--bandeja=scripts/bandeja-honor.json] [--dry-run]
 */

import { readFileSync, writeFileSync } from 'fs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/); return m ? [m[1], m[2] ?? true] : [a, true];
}));
const DRY = !!args['dry-run'];
const BANDEJA = args.bandeja || 'scripts/bandeja-honor.json';

const bandeja = JSON.parse(readFileSync(BANDEJA, 'utf8'));
const db = JSON.parse(readFileSync('scripts/merged-admin.json', 'utf8'));

// Normaliza un nombre a su "modelo" comparable: minúsculas, sin acentos, sin marca, sin ruido
// comercial, sin tokens de RAM/almacenamiento, sin espacios. «Magic8 Lite» y «Honor Magic 8 lite
// 256GB/8GB RAM» → ambos «magic8lite».
function modelOnly(s) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\b(honor|smartphone|celular|reloj|inteligente|smartwatch|telefono|liberado|dual|sim|card|single|5g|4g|lte|wifi|nuevo|sellado|paquete|operador|ram|gps|nfc)\b/g, ' ')
    .replace(/\b\d+\s*gb\b/g, ' ').replace(/\b\d+\s*mb\b/g, ' ').replace(/\b\d+\s*mah\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, '').trim();
}
const numAlm = (v) => { const m = String(v ?? '').match(/\d+/); return m ? +m[0] : null; };

const categorias = ['celulares_android', 'tecnologia_tablets', 'laptops', 'tecnologia_smartwatches', 'tecnologia_audifonos'];
const resumen = {};

for (const p of bandeja.productos) {
  if (p.tipo !== 'producto' || !p.categoria) { p._cruce = { estado: 'sin_match', mlId: null, motivo: p.tipo === 'producto' ? 'sin categoría' : p.tipo, candidatos: [] }; continue; }
  const arr = db[p.categoria] || [];
  const hMod = modelOnly(p.modelo || p.nombre);
  const conRamAlm = p.ram != null && p.almacenamiento != null;

  // 0) GTIN (hoy no dispara; contemplado por si ML empieza a traerlo)
  let gtinHit = null;
  if (p.ean) gtinHit = arr.find((m) => Array.isArray(m.gtin) && m.gtin.map(String).includes(String(p.ean)));

  // 1) candidatos por RAM+almacenamiento (llave dura para celulares/tablets/laptops)
  let pool;
  if (conRamAlm) pool = arr.filter((m) => numAlm(m.especs?.ram) === p.ram && numAlm(m.especs?.almacenamiento) === p.almacenamiento);
  else pool = arr; // relojes/audio: sin RAM, se compara solo por modelo

  // Solo quedan como candidatos las fichas con ALGÚN parecido real de modelo (score>0); un
  // Motorola que solo comparte RAM+almacenamiento con un HONOR no es candidato de nada.
  const cand = pool.map((m) => {
    const mMod = modelOnly(m.nombre);
    let score = 0, modeloIgual = false;
    if (mMod && hMod) {
      if (mMod === hMod) { score = 1; modeloIgual = true; }
      else if (mMod.includes(hMod) || hMod.includes(mMod)) score = 0.6;   // p. ej. 600 vs 600e
      else {
        // solape de prefijo alfanumérico largo (evita falsos con nombres cortos)
        let i = 0; while (i < Math.min(mMod.length, hMod.length) && mMod[i] === hMod[i]) i++;
        score = i >= 5 ? 0.4 : 0;
      }
    }
    return { mlId: m.mlId || m.id, nombre: m.nombre, ram: m.especs?.ram ?? null, alm: m.especs?.almacenamiento ?? null, score, modeloIgual };
  }).filter((c) => c.score > 0).sort((a, b) => b.score - a.score);

  let cruce;
  if (gtinHit) {
    cruce = { estado: 'seguro', mlId: gtinHit.mlId || gtinHit.id, confianza: 'gtin', motivo: 'EAN/GTIN igual en ML', candidatos: [{ mlId: gtinHit.mlId || gtinHit.id, nombre: gtinHit.nombre }] };
  } else {
    const exactos = cand.filter((c) => c.modeloIgual);
    // seguro solo con llave dura: modelo exacto + RAM + almacenamiento (los relojes/audio no la tienen)
    if (conRamAlm && exactos.length === 1) {
      cruce = { estado: 'seguro', mlId: exactos[0].mlId, confianza: 'modelo+ram+alm', motivo: `modelo, RAM ${p.ram} y ${p.almacenamiento} GB coinciden`, candidatos: cand.slice(0, 5) };
    } else if (cand.length) {
      const varios = conRamAlm && exactos.length > 1;
      cruce = { estado: 'candidato', mlId: null, confianza: varios ? 'varios-exactos' : 'parcial', motivo: varios ? `${exactos.length} fichas de ML con el mismo modelo/RAM/alm` : 'parecido pero no inequívoco: revisar a mano', candidatos: cand.slice(0, 5) };
    } else {
      cruce = { estado: 'sin_match', mlId: null, confianza: 'ninguno', motivo: conRamAlm ? 'ninguna ficha de ML parecida con esa RAM+almacenamiento' : 'ninguna ficha de ML parecida', candidatos: [] };
    }
  }
  p._cruce = cruce;
  const r = resumen[p.categoria] || (resumen[p.categoria] = { seguro: 0, candidato: 0, sin_match: 0 });
  r[cruce.estado]++;
}

console.log('Cruce ML↔HONOR (propuesta, NO fusiona nada):\n');
for (const [c, r] of Object.entries(resumen)) console.log(`  ${c.padEnd(24)} seguro=${r.seguro}  candidato=${r.candidato}  sin_match=${r.sin_match}`);
const tot = Object.values(resumen).reduce((a, r) => ({ seguro: a.seguro + r.seguro, candidato: a.candidato + r.candidato, sin_match: a.sin_match + r.sin_match }), { seguro: 0, candidato: 0, sin_match: 0 });
console.log(`  ${'TOTAL'.padEnd(24)} seguro=${tot.seguro}  candidato=${tot.candidato}  sin_match=${tot.sin_match}`);

if (DRY) console.log('\n--dry-run: no se escribió la bandeja.');
else { writeFileSync(BANDEJA, JSON.stringify(bandeja, null, 1)); console.log(`\n_cruce anotado en ${BANDEJA}. merged-admin.json NO se tocó.`); }
