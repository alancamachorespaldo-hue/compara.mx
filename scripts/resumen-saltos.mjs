#!/usr/bin/env node
/**
 * resumen-saltos.mjs — la lista de precios que el tope frenó en la última corrida, con su enlace.
 * Alan lanza la corrida desde el celular: la lee en el resumen de GitHub y abre cada caso.
 * No escribe precios; para decidir está la lista de revision-precios.mjs. Bajadas primero: son las únicas que nunca se aplican solas.
 *
 *   node scripts/resumen-saltos.mjs     (en GitHub, al resumen de la corrida; en la PC, a la pantalla)
 */
import { readFileSync, appendFileSync } from 'node:fs';

const r = JSON.parse(readFileSync(new URL('./precios-link-report.json', import.meta.url), 'utf8'));
const pesos = n => '$' + Number(n).toLocaleString('es-MX', { maximumFractionDigits: 0 });
const limpio = s => String(s || '').replace(/[|<>\[\]`\r\n]/g, ' ').slice(0, 60).trim();
const frenados = r.productos.filter(p => p.estado === 'salto' && p.fecha === r.fecha && p.variacion != null);
const bajadas = frenados.filter(p => p.variacion < 0).sort((a, b) => a.variacion - b.variacion);
const subidas = frenados.filter(p => p.variacion > 0).sort((a, b) => b.variacion - a.variacion);

const tabla = filas => ['| Producto | En el sitio | En Mercado Libre | Cambio | Clave |', '|---|---|---|---|---|',
  ...filas.map(p => {
    const nombre = /^https:\/\//.test(p.linkML || '') ? `[${limpio(p.nombre)}](${p.linkML})` : limpio(p.nombre);
    const otra = p.mlId && p.mlIdEnLink && p.mlId !== p.mlIdEnLink ? ' ⚠ abre otra ficha' : '';
    const racha = p.saltoRechazado ? ' (ya lo rechazaste)' : p.saltoVeces ? ` (corrida ${p.saltoVeces} de 3)` : '';
    return `| ${nombre}${otra} | ${pesos(p.precioEnSitio)} | ${pesos(p.precioEnLink)} | ${p.variacion > 0 ? '+' : ''}${p.variacion}%${racha} | ${p.categoria}:${p.id} |`;
  })];

const l = ['', `## Precios para revisar: cambiaron más de ${Math.round(r.maxSalto * 100)}%`, ''];
if (!frenados.length) l.push('Ninguno en esta corrida.');
else l.push('No se escribieron: el sitio conserva el precio anterior. Toca el nombre para abrir el producto.', '');
if (bajadas.length) l.push(`### Bajadas: ${bajadas.length}`, '', 'Estas no se aplican solas. Revisa que sea el mismo producto, nuevo y de un vendedor confiable.', '', ...tabla(bajadas), '');
if (subidas.length) l.push(`### Subidas: ${subidas.length}`, '', 'Se aplican solas si se repiten 3 corridas seguidas y el enlace abre la misma ficha. Las que dicen ⚠ no.', '', ...tabla(subidas), '');

const texto = l.join('\n') + '\n';
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, texto);
else console.log(texto);
