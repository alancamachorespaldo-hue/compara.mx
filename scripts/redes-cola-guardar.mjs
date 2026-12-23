#!/usr/bin/env node
/**
 * redes-cola-guardar.mjs — mete en `scripts/redes-cola.json` las publicaciones
 * «listas» que exporta el Centro de Control (23-dic-2026).
 *
 *   node scripts/redes-cola-guardar.mjs <pegado.json> [--aplicar]
 *
 * POR QUÉ FUSIONA Y NO SOBRESCRIBE. El botón del Centro exporta TODAS las
 * publicaciones listas, cada vez. Si esto escribiera el archivo tal cual, una
 * publicación que ya salió el lunes volvería a la cola el martes y Meta la
 * publicaría otra vez. Publicar dos veces no se deshace, así que la regla es:
 *
 *   · id nuevo                  → entra a la cola como `lista`
 *   · id ya en la cola, sin publicar → se actualiza el contenido (texto, imagen,
 *                                 fecha), y se conservan `intentos` y `estado`
 *   · id ya PUBLICADA           → no se toca jamás, ni aunque venga distinta
 *   · id que está en la cola y no viene en el pegado → se queda
 *
 * Lo último es a propósito: que algo no aparezca en una exportación no prueba
 * que haya que borrarlo (pudo exportarse solo una parte). Para sacar algo de la
 * cola se le pone `estado: "cancelada"`, que `publicar-redes.mjs` respeta.
 *
 * Sin `--aplicar` solo dice lo que haría.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const COLA = path.join(DIR, 'redes-cola.json');

const args = process.argv.slice(2);
const APLICAR = args.includes('--aplicar');
const archivo = args.find((a) => !a.startsWith('--'));

if (!archivo) {
  console.error('Uso: node scripts/redes-cola-guardar.mjs <pegado.json> [--aplicar]');
  process.exit(2);
}

/* Los dos JSON del Centro se parecen y se pegan en el workflow equivocado cada
   tanto. Este reconoce al otro y dice a dónde va, como hacen aplicar-nuevos.mjs
   y aplicar-productos.mjs. */
function leer(ruta) {
  let j;
  try { j = JSON.parse(fs.readFileSync(ruta, 'utf8')); } catch (e) {
    console.error('El JSON no se pudo leer: ' + e.message); process.exit(2);
  }
  if (j && !Array.isArray(j) && j.publicar) {
    console.error('Eso es el JSON de la BANDEJA de productos, no el de redes.');
    console.error('Va en el workflow «Publicar productos nuevos» (publicar-nuevos.yml).');
    process.exit(2);
  }
  if (Array.isArray(j) && j.length && j[0] && j[0].cambios) {
    console.error('Eso es el JSON de «Editado aquí», no el de redes.');
    console.error('Va en el workflow «Aplicar cambios de producto (Centro)» (aplicar-productos.yml).');
    process.exit(2);
  }
  const lista = Array.isArray(j) ? j : (j.publicaciones || []);
  if (!Array.isArray(lista) || !lista.length) {
    console.error('El JSON no trae publicaciones.'); process.exit(2);
  }
  return lista;
}

const entran = leer(archivo);

let cola = { generado: new Date().toISOString(), publicaciones: [] };
if (fs.existsSync(COLA)) {
  try { cola = JSON.parse(fs.readFileSync(COLA, 'utf8')); } catch (e) {
    console.error('La cola existente no se pudo leer (' + e.message + '). No se toca nada.');
    process.exit(2);
  }
  if (!Array.isArray(cola.publicaciones)) cola.publicaciones = [];
}

const porId = new Map(cola.publicaciones.map((p) => [p.id, p]));
/* lo que decide la publicación; el estado y el historial son de la cola */
const CAMPOS = ['redes', 'texto', 'textoIg', 'link', 'imagen', 'video', 'cat', 'programada', 'hora'];

const nuevas = [], actualizadas = [], intactas = [], sinId = [];

for (const p of entran) {
  if (!p.id) { sinId.push(p); continue; }
  const ya = porId.get(p.id);
  if (!ya) {
    const n = { id: p.id, estado: 'lista', agregada: new Date().toISOString() };
    CAMPOS.forEach((c) => { if (p[c] != null) n[c] = p[c]; });
    cola.publicaciones.push(n);
    porId.set(p.id, n);
    nuevas.push(p.id);
    continue;
  }
  if (ya.estado === 'publicada') { intactas.push(p.id); continue; }
  let cambio = false;
  CAMPOS.forEach((c) => {
    if (p[c] != null && JSON.stringify(p[c]) !== JSON.stringify(ya[c])) { ya[c] = p[c]; cambio = true; }
  });
  if (cambio) { ya.actualizada = new Date().toISOString(); actualizadas.push(p.id); }
  else intactas.push(p.id);
}

cola.actualizado = new Date().toISOString();

const linea = (n, txt) => console.log('  ' + String(n).padStart(3) + '  ' + txt);
console.log('\nCola de redes');
linea(nuevas.length, 'entran nuevas');
linea(actualizadas.length, 'se actualizan (seguían sin publicar)');
linea(intactas.length, 'sin cambios (o ya publicadas, que no se tocan)');
if (sinId.length) linea(sinId.length, 'SIN id: no entran, porque sin id no se puede saber si ya salieron');

const pend = cola.publicaciones.filter((p) => p.estado !== 'publicada' && p.estado !== 'cancelada' && p.estado !== 'error');
console.log('\nLa cola queda con ' + cola.publicaciones.length + ' publicaciones · ' + pend.length + ' por salir');
pend.slice(0, 15).forEach((p) => console.log('  · ' + (p.programada || 'sin fecha') + (p.hora ? ' ' + p.hora : '      ') + '  ' + p.id + '  [' + (p.redes || []).join(', ') + ']'));
if (pend.length > 15) console.log('  … y ' + (pend.length - 15) + ' más');

if (!APLICAR) {
  console.log('\nNada se escribió: esto fue una revisión. Agrega --aplicar.');
  process.exit(0);
}

fs.writeFileSync(COLA, JSON.stringify(cola, null, 2) + '\n');
console.log('\nEscrito ' + path.relative(RAIZ, COLA));
