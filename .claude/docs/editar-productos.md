# Editar o rescatar un producto que ya está en la base

> **Léelo cuando** vas a corregir características, precio, enlace o pausa de un producto publicado, o a aplicar el JSON del botón «Copiar para publicar» de «Editado aquí».

## Scripts

- `aplicar-especs.mjs <archivo.json> [--aplicar]` — mete en `merged-admin.json` las características
  corregidas a mano en el Centro de Control (solo el campo `especs`; un valor vacío borra la clave).
  Avisa de las categorías que no pasan por `sync-html.js`, donde hay que editar el array del HTML.
- `aplicar-productos.mjs <archivo.json> [--aplicar] [--forzar]` — lo mismo para los **campos del
  producto** editados en la pestaña «Editar» del Centro: `nombre`, `marca`, `precioML`,
  `precioAmz`, `linkML`, `linkAmz`, `mlId`, `activo`, `pausaML`, `pausaAmz`, `_eliminado`. Viaja
  **solo lo que cambió**, campo por campo, así que no pisa lo que haya escrito una corrida entre
  medias —el defecto de `extraer-artifact.js`, que reescribía la base entera—. Cadena vacía borra
  el dato (precio a `null`, enlace retirado). Candados: **tope de salto del 25%** en los precios
  (lo que se pasa se reporta y no se escribe, salvo `--forzar`), un `linkAmz` sin
  `tag=guiasdecomp01-20` se rechaza, un campo fuera de la lista se rechaza, y `_eliminado` solo
  **marca** (borrar de verdad sigue siendo cosa de `precios-por-link.mjs`, con papelera). Una pausa
  puesta aquí queda como **a mano** (`_pausaAuto:false`), así que ninguna corrida la levanta sola; y
  pegar un `linkML` nuevo limpia `_linkMuerto`/`_necesitaLink`. Escribe la base **y** el precio en
  el array JS de todas las páginas de esa categoría (`_html-precios.js`). Después: `sync-pausas.js`
  y `generar-centro.js`.
  **RESCATAR UN PRODUCTO SON TRES COSAS, NO UNA (9-dic-2026).** Alan pegó 11 enlaces de productos
  marcados «necesita un link nuevo» y tres siguieron sin aparecer en su página. Pegar el enlace
  arregla la base; faltaban las otras dos, y ahora las hace este script solo, mirando el ESTADO y
  no el diff (así volver a pasar el mismo JSON repara lo que falte):
  · **La pausa automática vieja sigue puesta.** Era de otro día y de otro motivo (`sin_ofertas`,
  19-nov) y mientras esté, `sync-pausas.js` lo saca de la página por mucho enlace que tenga. Se
  levanta **solo** la automática (`_pausaAuto:true`), nunca una puesta a mano, y si el propio
  cambio toca `pausaML` manda el cambio.
  · **La tarjeta ya no está en el array de la página.** `sync-pausas.js` esconde, no agrega, así
  que un producto que salió del array no vuelve nunca. Se devuelve con `agregarProductos()`, la
  misma de las altas. La tarjeta no se llama como la base —`img` y no `imagen`, `precio`, y lo
  que declare `descubrir.enPagina` (laptops: `os` ← `so`, `duracionBateria` ← `bateria`)—, así
  que se traduce igual que en `aplicar-nuevos.mjs`; sin eso la tarjeta volvía sin foto. En las
  páginas de familias (celulares) no se agrega: ahí la variante va a mano.
  **Los dos JSON del Centro no se pueden confundir en silencio.** Ese mismo día el JSON de
  «Editado aquí» se pegó en el workflow de la bandeja y el error fue «Categoría "undefined" no
  registrada en categorias.js». Ahora cada script reconoce el formato del otro y dice a qué
  workflow va: `{categoria, publicar:[…]}` es la bandeja (`aplicar-nuevos.mjs` /
  `publicar-nuevos.yml`) y `[{cat, id, cambios:{…}}]` son ediciones (`aplicar-productos.mjs` /
  `aplicar-productos.yml`).

## Workflow

- `aplicar-productos.yml` ("Aplicar cambios de producto (Centro)") — **manual**: recibe en
  `cambios` el JSON del botón «Copiar para publicar» de la sección **«Editado aquí»** del Gestor
  y corre `aplicar-productos.mjs` (con `aplicar` y `forzar` como casillas), `sync-pausas.js`,
  `sync-hub-counts.js`, `generar-avisos-catalogo.js`, `generar-buscador.js`,
  `generar-centro.js`, `check-site.js` y `validar-datos.js`, y hace commit.
  Existe desde el 9-dic-2026: hasta entonces un cambio hecho en la pestaña «Editar» solo podía
  aplicarse corriendo el script en la máquina, así que **pegarle un enlace nuevo a un producto
  que lo había perdido** —el caso de todos los días, los que el Gestor marca «necesita un link
  nuevo»— no tenía camino desde el panel. Es el gemelo de `publicar-nuevos.yml` para los
  productos que YA están en la base. Lo pegado viaja por variable de entorno.

El workflow corre además `sync-enlaces-ml.mjs` (el que lleva el enlace nuevo a la página), `quitar-amazon.mjs`, los
`sync-guias-*` y los tops: la lista completa y vigente es el propio `aplicar-productos.yml`. Un `linkAmz` se guarda en la base,
pero no se enseña en los listados (regla de Amazon de `CLAUDE.md`).
