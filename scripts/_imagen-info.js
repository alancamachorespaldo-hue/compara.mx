/**
 * _imagen-info.js — medidas y peso de una imagen local, leyendo la CABECERA del archivo.
 *
 * Existe porque el Centro tiene que decir «esta imagen no le sirve a Instagram» ANTES de
 * publicar, y para eso hacen falta el ancho y el alto. El repo no tiene build step ni
 * dependencias (`sharp` queda descartado), así que se parsean los bytes a mano: son dos
 * formatos y una docena de líneas.
 *
 * Instagram pide JPEG, proporción de 4:5 a 1.91:1, 320 px de ancho como mínimo y menos de
 * 8 MB. Lo que no cumple se reporta con su motivo; no se corrige nada solo, porque recortar
 * una imagen que alguien diseñó es decisión suya, no de un script.
 */
import { readFileSync, statSync } from 'node:fs';

export const IG = { minAncho: 320, propMin: 0.8, propMax: 1.91, maxBytes: 8 * 1024 * 1024 };

/* JPEG: se recorren los marcadores hasta un SOF (0xC0–0xCF, menos los que no lo son) y ahí
   están alto y ancho. PNG: el IHDR va siempre en el mismo sitio. */
function medidas(buf) {
  if (buf.length > 24 && buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG') {
    return { tipo: 'png', ancho: buf.readUInt32BE(16), alto: buf.readUInt32BE(20) };
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const largo = buf.readUInt16BE(i + 2);
      const esSOF = m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
      if (esSOF) return { tipo: 'jpeg', alto: buf.readUInt16BE(i + 5), ancho: buf.readUInt16BE(i + 7) };
      i += 2 + largo;
    }
    return { tipo: 'jpeg', ancho: 0, alto: 0 };
  }
  if (buf.length > 16 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
    return { tipo: 'webp', ancho: 0, alto: 0 };
  }
  return { tipo: null, ancho: 0, alto: 0 };
}

/** { nombre, bytes, tipo, ancho, alto, ok, motivos[] } de un archivo del disco. */
export function imagenInfo(abs, nombre) {
  let buf, bytes;
  try { bytes = statSync(abs).size; buf = readFileSync(abs); }
  catch (e) { return { nombre, bytes: 0, tipo: null, ancho: 0, alto: 0, ok: false, motivos: ['no se pudo leer: ' + e.message] }; }
  const m = medidas(buf.subarray(0, Math.min(buf.length, 512 * 1024)));
  const motivos = [];
  if (m.tipo !== 'jpeg') motivos.push(m.tipo ? 'es ' + m.tipo + ' y Instagram solo acepta JPEG' : 'no se reconoce como imagen');
  if (bytes > IG.maxBytes) motivos.push('pesa ' + Math.round(bytes / 1048576) + ' MB y el tope son 8 MB');
  if (m.ancho && m.ancho < IG.minAncho) motivos.push('mide ' + m.ancho + ' px de ancho y el mínimo son ' + IG.minAncho);
  if (m.ancho && m.alto) {
    const prop = m.ancho / m.alto;
    if (prop < IG.propMin || prop > IG.propMax) {
      motivos.push('la proporción es ' + prop.toFixed(2) + ' y tiene que estar entre 0.8 (4:5) y 1.91');
    }
  }
  return { nombre, bytes, tipo: m.tipo, ancho: m.ancho, alto: m.alto, ok: !motivos.length, motivos };
}
