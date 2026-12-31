# Listados: tarjeta, orden, variantes, fotos y motos

> **Léelo cuando** vas a tocar la tarjeta, el orden o los filtros de un listado (`cmx-list.js`), Motos o la ampliación de fotos.

## La tarjeta

**La tarjeta de los listados (28-dic-2026, decisión de Alan: «me gustó mucho»).** Vale para todas las categorías con `tarjeta: 'veredicto'` y vive en `cardVeredicto()` y `cardTemu()` de `cmx-list.js`. Tocar la tarjeta
abre la tienda (Mercado Libre; si no lo vende, HONOR o Amazon) y **solo «Compáralo» elige el producto**.
«Compáralo», con el logo, y el aviso van arriba de la foto; el historial es un botón con la curva real, que
pinta `pintaCurvas()` con el archivo de `cmx-historico.js`: el máximo y el mínimo van donde ocurrieron y las
fechas de 10 en 10 días; la escala de precios vive solo en la gráfica grande, porque en la tarjeta no cabe. Un control nuevo dentro de la tarjeta necesita
`z-index: 1` en el bloque «Tarjeta con gráfica» de `cmx-list.css`, o el enlace de la tienda lo tapa.

**Tarjeta «veredicto» y `<main class="cl cl--v">`** (Consolas, Celulares Android, iPhone, Tablets, Laptops, Televisiones, Streaming, Lentes inteligentes, Freidoras, Controles, Cafeteras, Juegos, Audífonos, Smartwatches, Bocinas, Refrigeradores, Lavadoras, Ollas, Salas, Pokémon, Microondas, Estufas, Teclados y mouse, Croquetas, Juguetes para perro, Ropa para perro, Suplementos para perro, Transportadoras, los cinco listados de suplementos y las bicis eléctricas, de montaña y de ruta, para copiar a las demás): en escritorio
de 1200 px o más, el contador y las notas suben al hueco junto a «Filtros» y las tarjetas empiezan
debajo de la barra. Con chips de filtro puestos, el texto vuelve a su renglón.

- **El botón de avisos dice «Recibir aviso si baja» (28-dic-2026)**, con el icono `baja`, y encendido «Aviso
  activado». Antes «Avísame si baja» se leía como que la persona tenía que avisarnos.

## Motos y fotos que se amplían

- **Motos (`/motos/`, 29-dic-2026): productos SIN ficha de catálogo.** Mercado Libre no tiene catálogo de motos,
  así que no hay `mlId`: cada una se identifica por `itemId` (el número de su publicación) y, si lo trae, `upId`
  (MLMU…). `mismaPublicacion()` de `precios-por-link.mjs` decide si el enlace abre la nuestra; otra publicación es
  `link_otro` por parecido que sea el nombre, porque «DM200» y «DM250» casi se llaman igual. `revivir-enlaces.mjs`
  usa lo mismo. Las características salen de la descripción del anuncio (`/items/{itemId}/description` responde 200) y
  se revisaron a mano: lo que no dice queda «Sin dato», nunca «No». No lleva `descubrir`: el alta es por enlaces de
  Alan. Las de outlet llevan `outlet`, `anio` y «· Outlet» en el nombre.
- **Fotos que se amplían (`cfg.fotos`, 29-dic-2026, pedido de Alan).** Si la página da `fotos(p)` → lista de direcciones, la tarjeta
  enseña hasta tres miniaturas y tocar una foto abre el visor (`ampliar()` de `cmx-list.js`) con el botón de la tienda y su precio,
  en vez de llevar a la tienda. Hoy solo Motos: la página guarda `fotos` (números de foto; la primera es la de `imagen`) y la base
  `_mlFotos`. Salen de la galería del anuncio, elegidas a mano: de lado, de frente, tablero y detalles; nunca garantías, mapas ni
  promociones. La galería NO está en la API ni en el enlace de afiliado: se lee abriendo cada anuncio en el Chrome de Alan, despacio
  (tras unas 110 seguidas Mercado Libre pide verificación; ahí se para). Evento `foto_ampliar`.

## Variantes y orden

- **UNA OPCIÓN QUE NO VENDEMOS NO SE ANUNCIA (22-dic-2026).** Las tablets enseñaban al pie de la
  tarjeta un bloque gris «También disponible en: Capacidad 128 GB 256 GB / Color Luna Grey Polar
  blue», sacado de los `pickers` del catálogo de ML que el alta guarda en `_opcCapacidad`,
  `_opcPantalla` y `_opcColor`. Esas versiones existen en ML pero **no están publicadas aquí**:
  sin enlace de afiliado no hay precio, y quien pulsa «256 GB» quiere el precio de ESE modelo en
  256 GB. Lo único que el botón podía hacer era filtrar el listado por 256 GB —se probó, con el
  icono de embudo delante y todo— y no es lo que se le pide: enseñaba OTRAS tablets. Así que no
  se pinta nada. **Una opción se ve cuando es una variante nuestra, con enlace y precio**, y
  entonces ya salía: como chip de `cl-vars` bajo el nombre. Los campos `_opc*` se quedan en los
  datos (los escribe el alta, no estorban), simplemente no se dibujan.
  Para que una de esas opciones aparezca hay que **darla de alta**: `/products/{id}` devuelve el
  ID de catálogo de cada picker (en tablets son 60 repartidas en 10 modelos, y vienen sucias —la
  Galaxy Tab S10 FE anuncia «Capacidad 0 MB» y nueve colores que son cuatro fichas repetidas en
  inglés y español—), así que el camino es bandeja → pegar su enlace → `aplicar-nuevos.mjs`. No
  hay atajo: la API de precios sigue cerrada y `buy_box_winner` viene `null`.
- **LOS CHIPS DE VARIANTE LLEVAN SU PRECIO** (`128 GB · Azul $15,428`). Antes decían solo la
  etiqueta, así que para comparar dos capacidades había que pulsarlas por turnos y acordarse de
  la cifra. El precio se escribe solo cuando las opciones **no cuestan lo mismo** (si todas valen
  igual, repetir la cifra en cada chip es ruido) y solo si el chip **tiene etiqueta**: uno que
  dijera únicamente «$23,499» no se sabría a qué opción pertenece, y eso pasa cuando la página
  descarta una capacidad que no se cree, como el `storage: 1` del Pixel 10 Pro y el del 11 Pro
  —un 1 TB leído como 1 GB, dato de la base pendiente de arreglar—. Vale para todas las categorías con `cmx-list`.
- **LAS DE HONOR VAN PRIMERO EN EL LISTADO (22-dic-2026, decisión de Alan), REGLA HOY SIN EFECTO.** El 31-dic-2026 las 40 páginas con `cmx-list` usan la tarjeta «veredicto», así que en ninguna se aplica; queda en el código por si una página no la usa. No vale en las páginas
  con `tarjeta: 'veredicto'` (Consolas, Celulares Android, iPhone, Tablets, Laptops, Televisiones, Streaming, Lentes inteligentes, Freidoras, Controles, Cafeteras, Juegos, Audífonos, Smartwatches, Bocinas, Refrigeradores, Lavadoras, Ollas, Salas, Pokémon, Microondas, Estufas, Teclados y mouse, Croquetas, Juguetes para perro, Ropa para perro, Suplementos para perro, Transportadoras, suplementos y bicis): ahí el orden es «Buen precio primero» y
  manda el precio (24-dic-2026). HONOR es la segunda
  tienda del sitio y sus fichas quedaban repartidas por el listado según lo completas que
  estuvieran, así que quien venía buscando una HONOR tenía que bajar a encontrarla. `sorted()` de
  `cmx-list.js` las sube, con `conHonor(p)`, que mira la oferta de HONOR en el producto (páginas
  planas) **y** en sus variantes (páginas de familias). Solo toca el orden **por defecto**: si la
  persona ordena por precio manda su orden, que ahí lo que importa es la cifra y no la tienda.
  `Array.sort` es estable, así que dentro de cada grupo se conserva el orden de `cfg.rank`.

## Logo de HONOR

- **El logo de HONOR es el oficial** (`assets/img/tiendas/honor.svg`). Hasta el 22-dic-2026 era un
  dibujo a mano con trazos y elipses que se veía torcido; ahora son los contornos del wordmark de
  la marca, con el `viewBox` recortado al dibujo (`0 0 14817 2807`, medido con `getBBox`, no a
  ojo): si sobra margen dentro del `viewBox`, el logo se encoge dentro de su hueco y vuelve a
  verse mal. Lo usan la caja de precio y el botón «Ver en HONOR» de la tarjeta.
