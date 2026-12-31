# Guías: precios, enlaces, fichas y comparar

> **Léelo cuando** vas a crear o tocar una guía, sus precios, sus enlaces o su botón «Comparar».

## Precios y enlaces de las guías

- **Precios de las guías — dos capas.** Las 7 guías de celulares ya bajaban `/celulares/catalog-mini.json`
  para refrescar sus tarjetas, pero la tabla, las fichas y las tarjetas "decide" llevaban el precio escrito
  a mano, así que la misma página enseñaba dos cifras distintas del mismo celular. Ahora:
  1. `assets/js/guias-precios.js` expone `cmxPreciosGuia(familias, mapaPorLinkML)` y la guía lo llama
     dentro de ese `fetch`. Pinta cada `[data-cmx-precio="<modeloBase>"]` con el precio vivo; si el
     producto no tiene `linkML` en `catalog-mini.json` **no deja una cifra vieja**, escribe "Consulta el
     precio en la tienda". Se carga **sin `defer` y antes del script en línea**: con `defer` se ejecutaba
     después de que el `fetch` ya había resuelto y la llamada se saltaba en silencio.
     **Dos fichas de la misma publicación rompen esto** (3-dic-2026): el mapa es por enlace, así
     que si dos productos de la base comparten `linkML` gana el último y la guía puede pintar el
     precio del otro. Pasó con `CON-XBSXD-001` y `CON-XBSXDW2-001` —el mismo `mlId MLM40162063`
     y el mismo enlace, dados de alta dos veces— y la guía de GTA 6 enseñaba $11,744 donde su
     propio texto decía $21,599; la copia ni siquiera recibía precio por enlace. Se borraron los
     dos duplicados (también `CON-NS2C-001`, copia de `CON-NS2-001`), con copia en la papelera.
     Al dar de alta a mano, comprobar que ese `mlId` o ese enlace no estén ya en la categoría.
  2. `sync-guias-precios.js` mantiene al día el HTML estático (lo que ven los buscadores y quien no
     ejecuta JS). Las dos capas usan la misma anotación `data-cmx-precio`.
  `cmxPreciosGuia(datos, mapa, rango)` acepta las dos formas de datos que hay en las guías:
  `{modeloBase, variantes:[{linkML}]}` (menos-5000, calidad-precio) y `{id, linkML}`
  (`celularesDataGuia` en menos-3000, 5000-10000 y buena-camara). Las 5 guías con precios están anotadas.
  El tercer argumento es el rango que promete el título (`{max:3000}`, `{min:5000,max:10000}`, `{max:7000}`,
  `{max:5000}`; calidad-precio no lleva porque se organiza por tramos). Si el precio de hoy se sale del
  rango, la ficha lo dice sola con un `.cmx-rango` — así una guía nunca anuncia un tope que su propio
  contenido incumple. No se pone en la tabla, la barra lateral ni la tarjeta del comparador: no cabe.
- `sync-guias-precios.js [--aplicar]` — las guías llevan el precio escrito a mano en la tabla, en las
  fichas y en su array `familias*`, y la corrida de precios no las toca, así que se desfasan solas. Este script
  lleva el `precioML` de la BD a esos tres lugares **sin adivinar nada**: cada familia declara
  `dbId: '<id de merged-admin.json>'` y cada precio del HTML lleva `data-cmx-precio="<modeloBase>"`.
  Nunca empareja por nombre ni por número de id. **Tope de seguridad `MAX_SALTO` (25%)**: si la BD se aleja más de eso y el precio NO viene leído del enlace (`_precioLinkFecha`), no lo escribe y lo manda a `guias-precios-report.json` para revisarlo a mano; uno confirmado por el enlace se escribe siempre y además se reporta, porque frenarlo dejaba dos cifras del mismo producto en el sitio. `--aceptar=<modeloBase>[:<guía>]` lo salta para un precio ya revisado y nunca va en un workflow (oct-2026 la BD tiene un Pixel 9a a $20,794 por un `mlId` mal asignado; el tope
  existe para que un dato así no acabe en una guía). Corre en `precios-por-link.yml`.
  Las guías las descubre `_guias.js`; no hay lista que mantener.
- **TODO CAMBIO DE PRECIO O DE ENLACE LLEGA TAMBIÉN A LAS GUÍAS (25-dic-2026, regla de Alan).**
  Ese día quince guías llevaban enlaces muertos y precios de octubre: `sync-guias-precios.js` tenía
  una lista de guías escrita a mano, frenaba los saltos de más del 25% aunque el precio ya viniera
  confirmado del enlace, nunca cambiaba el enlace, y las guías de diseño viejo no las tocaba nadie.
  Ahora `_guias.js` **descubre** las guías (no hay lista que mantener) y son tres scripts:
  `sync-guias-retirados.js` y `sync-guias-precios.js` para las `cg` (precio, enlace y agotados), y
  `sync-guias-enlaces.mjs` para lo escrito en el HTML, que se reconoce por **identidad** y no por enlace:
  `<a data-cmx-prod="<cat>:<id>" href="https://meli.la/…">`, `<span data-cmx-pl="<cat>:<id>">$1,990</span>`
  (con `data-cmx-inline` si va dentro de una frase), `{ cmx:'<cat>:<id>', … }` en un array JS y
  `<p data-cmx-tramo="15000-20000" data-cmx-de="<cat>" data-cmx-lista="<id>=<nombre>|…">`, y el costo por porción con
  `<span data-cmx-porcion="<cat>:<id>=72|…">$5</span>` (varios productos = rango). Lo que ya
  no se vende lleva a la categoría («Ver otras opciones») y vuelve solo si el producto regresa. Las
  cifras del JSON-LD siguen a las del texto. Corren en `precios-por-link.yml`, `publicar-nuevos.yml` y
  `aplicar-productos.yml`, y **`check-site.js` falla** si una guía enseña un enlace que no es de un
  producto en venta, un precio distinto al de la base o un botón sin `data-cmx-prod`. Al escribir una
  guía: nada de «por $925 más» ni «hoy está en su mínimo»; esas frases caducan y ningún script las ve.

## Productos retirados

- `sync-guias-retirados.js [--aplicar] [--guia=<trozo de la ruta>]` — **un producto que se muere no
  puede tumbar la corrida de precios**. Cuando `precios-por-link.mjs` borra un producto, este sale
  del array de su página; si alguna guía lo anunciaba, su ficha se queda apuntando a un `modeloBase`
  que ya no es un id del listado y `check-site.js` falla con «el botón "Comparar" no abriría nada».
  Como el check corre al final del workflow, el 22-dic-2026 eso dejó la corrida entera en rojo y SIN
  commitear —se perdieron los precios del día por la Wellthy vegana de la guía de proteína—. Este
  script compara cada ficha contra el listado de `compare.url` y le pone o le quita `retirado: true`.
  **No borra ni una línea de la guía, a propósito**: el análisis escrito de un producto sigue valiendo
  cuando ese producto se acaba (precedente de las guías de GTA 6: se quitó el producto, se quedó el
  análisis) y elegir con qué se sustituye es trabajo editorial, no de una corrida de las 6 de la
  mañana. Una ficha `retirado` la sigue enseñando su sección con el aviso «Ya no se vende en Mercado
  Libre»; lo que pierde (en `cmx-guia.js`) es el botón de comparar, el de compra, el aviso de precio,
  su sitio en «Precios de hoy» y su precio anunciado, y su fila de la tabla sale tachada. `check-site.js`
  no le exige a una ficha retirada que siga en el listado: sería pedirle que no se haya muerto. Se
  deshace solo si el producto vuelve. Candado: el array se parsea y se comprueba ficha por ficha antes
  de escribir; si no queda como se pidió, no se escribe nada. Corre en `precios-por-link.yml`,
  `publicar-nuevos.yml` y `aplicar-productos.yml`, después de `sync-pausas.js` y antes de `check-site.js`.

## El botón «Comparar» y los campos de una ficha

**Las guías comparan contra el listado de su categoría (dic-2026).** El botón «Comparar» de una
guía `cg` manda al listado con `url#comparar=id1,id2…` y ese listado busca los ids en SU array,
así que un `modeloBase` que no sea un id del listado no abre nada. El 2-dic-2026 la guía de
laptops llevó un día en vivo con slugs inventados (`hp-255-g10`) y el botón no hacía nada, en
silencio. Ahora `check-site.js` lee el array que la guía le pasa a `CMX_GUIA` en `familias`,
resuelve `compare.url` en `categorias.js` y exige que cada `modeloBase` sea un id de ese listado
(en las páginas de familias vale el `modeloBase` de la familia, que es lo que la página usa como
id). Solo mira ese array: los `preciosIp` de las guías de iPhone también llevan `modeloBase`, pero
esos son `dbId` de la base. No hay lista de excepciones.

**Arreglo de las tres guías de GTA 6 (3-dic-2026), y los tres campos que salieron de ahí.**
Lo que estaba roto no era solo el botón: las guías anunciaban productos cuyo enlace de
afiliado ya había muerto (`_dispEstado: sin_link` en la base). Se cambiaron por las
publicaciones vivas, con precio y enlace leídos de `merged-admin.json`: la PS5 Slim 1TB pasó a
`CON-PS5B1-001`, la PS5 Pro —que no existía en la base con ese id y llevaba un precio de
$39,935— a `CON-PS5PR-001` ($21,959), y las dos ediciones de GTA 6 para PS5 a la única que
sigue en venta. La Xbox One S se quedó sin ninguna publicación viva (GTA 6 no corre en ella,
solo se transmite), así que **se quitó el producto y se quedó el análisis**: la sección sigue,
sin tarjeta, sin precio y sin comparar. Tres campos nuevos, los tres por un motivo:
· **`noComparar: true`** en una ficha (`cmx-guia.js`): no se le pinta botón de comparar en
  ningún sitio ni entra en el panel de selección. Lo llevan los juegos, porque el botón abre UN
  listado (`compare.url`) y un juego no existe en el de consolas. `check-site.js` no le exige
  entonces que su `modeloBase` sea un id de ese listado. En las ofertas del día lo pone el motor
  solo: `compare: { url, key }` dice cuál de las `bajadasKey` es la del listado que abre el botón,
  y una oferta de otra categoría se enseña y se compra, pero no se compara.
· **`dbCat: '<clave de merged-admin.json>'`** en una ficha (`sync-guias-precios.js`): de qué
  categoría de la base es ese producto, cuando no es la de la guía. Hace falta porque el GTA 6
  de PS5 tiene el id `1` y un id numérico se repite en media base: la búsqueda global lo
  confundía con el `1` de otra categoría y le ponía $8,099. Con `dbCat` no hay caída al mapa
  global: si no está ahí, se reporta.
· **`ancla: '<slug>'`** en una ficha (`cmx-guia.js`): el nombre de la tarjeta enlaza a
  `#sec-<id>`, y las guías de proteína y laptops titulan sus secciones con slugs
  (`#sec-empower-n`), así que tras pasar los `modeloBase` a ids del listado esos enlaces no
  llevaban a ninguna parte. El motor **solo pinta el enlace si el ancla existe en la página**
  (una ficha puede estar solo en la tabla y en las ofertas), y `check-site.js` falla si una
  ficha declara un `ancla` que la página no tiene.

## Guías de Amazon

- Una guía dentro de `/guias-compra/` ya está cubierta por la lista de `scripts/_amazon-permitido.js`; una de `/guias/` se agrega
  ahí. En los dos casos se registra su dirección en la cuenta de afiliado.
- La disponibilidad la marca Alan a mano en «Enlaces de Amazon» del Centro (`aplicar-amazon-guias.mjs`), porque Amazon no
  deja comprobarla por programa; `sync-guias-amz.js` oculta después la tarjeta y los botones.
