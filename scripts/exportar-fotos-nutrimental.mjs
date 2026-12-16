#!/usr/bin/env node
// exportar-fotos-nutrimental.mjs
// -----------------------------------------------------------------------------
// Baja a disco las fotos de galería (_mlFotos) de los productos de una categoría,
// para poder ADJUNTARLAS a ChatGPT y que lea la etiqueta nutrimental.
//
// Por qué existe: ChatGPT no puede abrir las URLs de http2.mlstatic.com que van en
// el "Exportar imágenes JSON" del Centro (ML le bloquea la descarga, y el chat no
// "ve" una imagen por pegarle la URL: solo ve lo que uno le adjunta). Así que aquí
// se bajan las fotos tal cual, con un nombre único por foto, y se deja:
//   · una carpeta por producto con sus fotos            (<salida>/<cat>/<id>-<mlId>/)
//   · _LEEME-<cat>.txt  → qué URL es cada archivo + el JSON que debe devolver ChatGPT
//   · _PLANTILLA-<cat>.json → el JSON de respuesta ya con id/mlId/nombre, para llenar
//
// NO toca merged-admin.json ni ninguna página: solo lee la base y escribe imágenes.
// La carpeta scripts/fotos-nutrimental/ está en .gitignore (el repo es el sitio).
//
// Uso:
//   node scripts/exportar-fotos-nutrimental.mjs [--categoria=omega3[,creatina]]
//        [--salida=scripts/fotos-nutrimental] [--concurrencia=6] [--max=N]
// -----------------------------------------------------------------------------
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const BASE = path.join(DIR, 'merged-admin.json');

const args = process.argv.slice(2);
const opt = (k, d) => {
  const a = args.find(x => x.startsWith(`--${k}=`));
  return a ? a.slice(k.length + 3) : d;
};
const cats = opt('categoria', 'omega3').split(',').map(s => s.trim()).filter(Boolean);
const salida = path.resolve(DIR, '..', opt('salida', 'scripts/fotos-nutrimental'));
const conc = Math.max(1, parseInt(opt('concurrencia', '6'), 10) || 6);
const max = parseInt(opt('max', '0'), 10) || 0;
// --pendientes: solo los que faltan (sin etiqueta verificada), que es lo que exporta el Centro en
// «Solo los que faltan». Evita re-bajar y re-mandar a ChatGPT los que ya tienen visto bueno.
const soloPend = args.includes('--pendientes');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

const extDe = url => {
  const m = String(url).match(/\.(jpe?g|png|webp)(?:\?|$)/i);
  return m ? m[1].toLowerCase().replace('jpeg', 'jpg') : 'jpg';
};

async function bajar(url, destino) {
  const r = await fetch(url, {
    headers: { 'User-Agent': UA, 'Referer': 'https://www.mercadolibre.com.mx/', 'Accept': 'image/*' },
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 500) throw new Error(`vacía (${buf.length} bytes)`);
  await writeFile(destino, buf);
  return buf.length;
}

// Cola con concurrencia limitada.
async function enCola(tareas, n, fn) {
  const resultados = [];
  let i = 0;
  const obreros = Array.from({ length: n }, async () => {
    while (i < tareas.length) {
      const idx = i++;
      resultados[idx] = await fn(tareas[idx]).catch(e => ({ error: e.message }));
    }
  });
  await Promise.all(obreros);
  return resultados;
}

const base = JSON.parse(await readFile(BASE, 'utf8'));

for (const cat of cats) {
  const lista = base[cat];
  if (!Array.isArray(lista)) {
    console.log(`⚠ "${cat}" no está en merged-admin.json; la salto.`);
    continue;
  }
  let conFotos = lista.filter(p => Array.isArray(p._mlFotos) && p._mlFotos.length);
  if (soloPend) conFotos = conFotos.filter(p => !(p.nutri && p.nutri.verificado));
  if (max) conFotos = conFotos.slice(0, max);

  const raizCat = path.join(salida, cat);
  await mkdir(raizCat, { recursive: true });

  console.log(`\n== ${cat}: ${conFotos.length} productos con galería (de ${lista.length}) ==`);

  const manifiesto = []; // { id, mlId, nombre, fotos:[{archivo,url}] }

  for (const p of conFotos) {
    const id = p.id;
    const mlId = p.mlId || 's-id';

    // Carpeta PLANA: todas las fotos de la categoría juntas, para verlas de un vistazo y
    // elegir las que traen tabla nutrimental. El nombre lleva categoria_id_numero, así que
    // cada foto dice sola a qué producto pertenece aunque estén todas revueltas.
    const fotos = p._mlFotos.map((url, n) => ({
      url,
      archivo: `${cat}_${id}_${n + 1}.${extDe(url)}`,
    }));

    const res = await enCola(fotos, conc, async f => {
      const destino = path.join(raizCat, f.archivo);
      if (existsSync(destino)) return { ok: true, cache: true };
      await bajar(f.url, destino);
      return { ok: true };
    });

    const bajadas = res.filter(r => r && r.ok).length;
    const fallos = res.filter(r => r && r.error);
    manifiesto.push({ id, mlId, nombre: p.nombre || '', fotos });
    console.log(
      `  · id ${id} (${mlId}): ${bajadas}/${fotos.length} fotos` +
      (fallos.length ? ` — ⚠ ${fallos.length} con error` : '')
    );
  }

  // Plantilla de respuesta: ya con id/mlId/nombre; ChatGPT solo llena lo demás.
  const plantilla = {
    categoria: cat,
    nutrimental: manifiesto.map(m => ({
      id: String(m.id),
      mlId: m.mlId,
      _nombre: m.nombre,
      estado: '',          // completo | incompleto | sin_etiqueta
      verificado: false,
      etiquetaImg: '',     // URL EXACTA (de la lista del LEEME) de la foto con la tabla
      porcion: null,
      unidades: null,
      valores: {},
      vitaminas: [],
      ingredientes: [],
      observaciones: '',
    })),
  };
  await writeFile(
    path.join(raizCat, `_PLANTILLA-${cat}.json`),
    JSON.stringify(plantilla, null, 2),
    'utf8'
  );

  // LEEME: instrucciones para ChatGPT + mapa archivo→URL (para devolver el etiquetaImg bueno).
  const L = [];
  L.push(`FOTOS NUTRIMENTALES — ${cat} — comparalo.mx`);
  L.push('='.repeat(60));
  L.push('');
  L.push('QUÉ HACER:');
  L.push('1. Todas las fotos están en ESTA carpeta, revueltas. Cada archivo se llama');
  L.push('   ' + cat + '_<ID>_<n>.jpg, así que el nombre dice a qué producto pertenece.');
  L.push('2. Mira las miniaturas y elige SOLO las que muestran la TABLA NUTRIMENTAL');
  L.push('   (datos por porción). Súbelas a ChatGPT (solo esas; no las ' + manifiesto.reduce((a, m) => a + m.fotos.length, 0) + ').');
  L.push('3. Pídele que llene el JSON de _PLANTILLA-' + cat + '.json con esas fotos.');
  L.push('   Regla clave para que no se equivoque:');
  L.push('   · "etiquetaImg" = el NOMBRE del archivo que subiste (p. ej. ' + cat + '_1_7.jpg).');
  L.push('     NO hace falta la URL: el script traduce el nombre a la foto real. El ID del');
  L.push('     producto sale del propio nombre del archivo.');
  L.push('   · estado="completo" solo si la tabla se lee clara; si subiste una foto que al');
  L.push('     final no es tabla legible, estado="incompleto"; un producto sin ninguna tabla');
  L.push('     ni lo subas (se queda "pendiente") o márcalo "sin_etiqueta".');
  L.push('   · No inventes valores que no estén en la etiqueta. Deja vacío lo que no veas.');
  L.push('   · Nada de recomendaciones médicas ni dosis: solo copiar lo que dice la tabla.');
  L.push('4. Pega la respuesta de ChatGPT en el workflow "Aplicar info nutrimental", o');
  L.push('   corre: node scripts/aplicar-nutrimental.mjs <respuesta.json> --aplicar');
  L.push('');
  L.push('(Opcional) MAPA archivo → URL, por si lo necesitas; el script NO lo pide:');
  L.push('-'.repeat(60));
  for (const m of manifiesto) {
    L.push(`\nProducto id=${m.id}  mlId=${m.mlId}`);
    L.push(`  ${m.nombre}`);
    for (const f of m.fotos) L.push(`    ${f.archivo}  →  ${f.url}`);
  }
  L.push('');
  await writeFile(path.join(raizCat, `_LEEME-${cat}.txt`), L.join('\n'), 'utf8');

  console.log(`  → carpeta: ${raizCat}`);
  console.log(`  → _PLANTILLA-${cat}.json y _LEEME-${cat}.txt listos`);
}

console.log('\nListo.');
