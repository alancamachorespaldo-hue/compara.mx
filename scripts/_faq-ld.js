/**
 * Meter una pregunta en el FAQPage del JSON-LD de una página.
 *
 * Es el formato que las IA y los buscadores citan, así que todo texto que un script
 * escriba en una página debería además entrar aquí. Lo comparten
 * sync-historico-texto.mjs y sync-respuestas.mjs.
 *
 * Reglas:
 * · Se REEMPLAZA si la pregunta ya está (la respuesta cambia cada día) y se añade al
 *   principio de mainEntity si no.
 * · Solo toca páginas que YA tienen un FAQPage: crear uno donde no lo había es una
 *   decisión editorial de esa página, no de un script.
 * · Si el resultado no parsea, se descarta y se devuelve null. Un JSON-LD roto es peor
 *   que uno sin esta pregunta: el buscador descarta el bloque entero, con el Article y
 *   el BreadcrumbList dentro.
 */

/**
 * @returns {string|null} el HTML con la pregunta puesta, o null si no se pudo (sin
 *   FAQPage, o el resultado no era JSON válido).
 */
export function ponerFaqLd(html, pregunta, respuesta) {
  const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
  let tocado = false;
  const salida = html.replace(re, (todo, json) => {
    if (tocado || !/"@type"\s*:\s*"FAQPage"/.test(json)) return todo;
    let j = json;
    const nodo = `{"@type":"Question","name":${JSON.stringify(pregunta)},"acceptedAnswer":{"@type":"Answer","text":${JSON.stringify(respuesta)}}}`;
    const yaRx = new RegExp(`\\{\\s*"@type":\\s*"Question",\\s*"name":\\s*${JSON.stringify(pregunta).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')},\\s*"acceptedAnswer":\\s*\\{\\s*"@type":\\s*"Answer",\\s*"text":\\s*"(?:[^"\\\\]|\\\\.)*"\\s*\\}\\s*\\}`);
    if (yaRx.test(j)) j = j.replace(yaRx, nodo);
    else {
      const m = j.match(/"@type"\s*:\s*"FAQPage"\s*,\s*"mainEntity"\s*:\s*\[/);
      if (!m) return todo;
      const i = j.indexOf(m[0]) + m[0].length;
      j = j.slice(0, i) + nodo + ',' + j.slice(i);
    }
    if (j === json) return todo;
    try { JSON.parse(j); } catch { return todo; }
    tocado = true;
    return `<script type="application/ld+json">${j}</script>`;
  });
  return tocado ? salida : null;
}

/** Quita una pregunta del FAQPage (para cuando un script deja de poder contestarla). */
export function quitarFaqLd(html, pregunta) {
  const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
  let tocado = false;
  const salida = html.replace(re, (todo, json) => {
    if (!/"@type"\s*:\s*"FAQPage"/.test(json)) return todo;
    const rx = new RegExp(`,?\\s*\\{\\s*"@type":\\s*"Question",\\s*"name":\\s*${JSON.stringify(pregunta).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')},\\s*"acceptedAnswer":\\s*\\{\\s*"@type":\\s*"Answer",\\s*"text":\\s*"(?:[^"\\\\]|\\\\.)*"\\s*\\}\\s*\\}`);
    const j = json.replace(rx, '');
    if (j === json) return todo;
    try { JSON.parse(j); } catch { return todo; }
    tocado = true;
    return `<script type="application/ld+json">${j}</script>`;
  });
  return tocado ? salida : null;
}
