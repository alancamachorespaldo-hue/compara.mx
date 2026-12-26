#!/usr/bin/env node
/* redes-cola-fusionar.mjs <cola-al-empezar.json> <cola-al-terminar.json>
 *
 * Lleva a scripts/redes-cola.json —la versión más nueva del repositorio— solo lo que ESTA
 * pasada cambió: «publicada», los enlaces, los intentos. La usa redes-cola.yml al guardar.
 *
 * Existe porque el 25-dic-2026 el reel de eSIM salió tres veces en Facebook y dos en
 * Instagram: la pasada publicó, la corrida de precios guardó la misma cola en medio, el
 * `git rebase` chocó y se perdió la marca. Con eso, la pasada siguiente lo repitió.
 * Publicar no se deshace, así que la marca de lo publicado gana siempre. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const de = (j) => (Array.isArray(j) ? j : j.publicaciones || []);
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Fusiona a tres bandas, ficha por ficha y campo por campo. Devuelve cuántas tocó. */
export function fusionar(antes, despues, actual) {
  const porId = (l) => new Map(l.filter((p) => p.id).map((p) => [p.id, p]));
  const A = porId(antes), R = porId(actual);
  let tocadas = 0;
  for (const n of despues) {
    if (!n.id) continue;
    const a = A.get(n.id) || {};
    const cambios = [...new Set([...Object.keys(a), ...Object.keys(n)])].filter((k) => !igual(a[k], n[k]));
    if (!cambios.length) continue;
    const salio = n.estado === 'publicada' || !igual(a.resultado, n.resultado);
    let r = R.get(n.id);
    if (!r) {
      /* alguien la sacó del repositorio mientras tanto: solo vuelve si de verdad salió */
      if (!salio) continue;
      r = {}; actual.push(r); R.set(n.id, r);
      Object.assign(r, n); tocadas++; continue;
    }
    /* Lo cerrado en el repositorio no lo reabre una pasada que no la publicó. */
    if (!salio && (r.estado === 'publicada' || r.estado === 'cancelada')) continue;
    const resultado = Object.assign({}, r.resultado, n.resultado);
    const yaPublicada = r.estado === 'publicada';
    for (const k of cambios) {
      if (yaPublicada && (k === 'estado' || k === 'publicadaEn')) continue;
      if (n[k] === undefined) delete r[k]; else r[k] = n[k];
    }
    if (Object.keys(resultado).length) r.resultado = resultado;
    tocadas++;
  }
  return tocadas;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [fAntes, fDespues] = process.argv.slice(2);
  if (!fAntes || !fDespues) { console.error('Uso: node scripts/redes-cola-fusionar.mjs <antes.json> <despues.json>'); process.exit(2); }
  const COLA = path.join(path.dirname(fileURLToPath(import.meta.url)), 'redes-cola.json');
  const leer = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const actual = leer(COLA);
  const n = fusionar(de(leer(fAntes)), de(leer(fDespues)), de(actual));
  if (!Array.isArray(actual) && n) actual.actualizado = new Date().toISOString();
  if (n) fs.writeFileSync(COLA, JSON.stringify(actual, null, 2) + '\n');
  console.log('Cola fusionada: ' + n + ' publicación(es) con cambios de esta pasada.');
}
