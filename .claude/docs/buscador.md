# El buscador del sitio

> **Léelo cuando** vas a tocar `js/buscador.js`, `/buscar/`, `buscador.json` o la foto y las cuentas de una categoría.

Hasta el 22-dic-2026 las dos cajas de búsqueda —la del menú de escritorio (`js/nav-search.js`) y
el panel que abre «¿Qué quieres comparar?» (`js/site-nav.js`)— solo conocían las 37 categorías de
`js/categorias.js`. Escribir una marca, un modelo o cualquier otra cosa no devolvía NADA, aunque
el sitio tenga 3,000 productos: quien escribe «samsung» no busca una categoría, busca lo nuestro
de Samsung, que está repartido en seis listados distintos.

- `js/buscador.js` — **el motor, uno solo para las dos cajas.** Contesta en tres bloques:
  CATEGORÍAS (lo de siempre), **POR MARCA** (una fila por categoría con su cuenta: «Samsung en
  Televisiones · 37 productos») y **PRODUCTOS** (el producto concreto, con su precio).
  Tolera erratas a propósito y acotado: distancia de edición de 1 desde 5 letras y de 2 desde 8,
  solo contra palabras de largura parecida y valiendo menos cuanto más lejos («nespreso» tiene
  que ganarle a «espresso»). Con cuatro letras o menos no hay tolerancia: casaría con todo. Los
  tokens van en Y; si con varias palabras no queda nada, se afloja a O para no responder vacío.
  **Las cuentas por marca se sacan del índice entero, no de los resultados que se enseñan**: si
  no, «Samsung en Televisiones · 13» estaría diciendo el tope de la lista, no el catálogo.
- `scripts/generar-buscador.js` → `assets/data/buscador.json` — el índice: los ~3,000 productos
  que HOY se ven, con categoría, marca y precio. Sale del **array de cada página** y no de
  `merged-admin.json`, por lo mismo que `generar-avisos-catalogo.js`: lo pausado ya no está y el
  id de la página es el que entienden `#prod=` y `#q=`. Corre tras `sync-pausas.js` en
  `precios-por-link.yml`, `publicar-nuevos.yml` y `aplicar-productos.yml`. **No lleva imágenes a
  propósito**: una URL de foto pesa más que el nombre y el índice pasaría de 268 KB a ~450 para
  enseñar seis miniaturas; el buscador pinta el icono de la categoría. Se baja **al primer
  tecleo**, no al abrir la caja: quien solo quiere la lista de categorías no lo paga.
  `MARCA_FIJA` existe porque `/celulares/iphone/` no guarda `marca` en su array y sin eso buscar
  «apple» no devolvía los iPhone; solo se pone donde la categoría entera es de una marca.
- **`/buscar/?q=…`, la página de resultados (22-dic-2026).** El desplegable cabe seis filas y
  «samsung» son 131 productos en siete categorías, así que el buscador abre una PÁGINA, como
  `/ofertas/`: resumen, chips de las categorías que salieron y una sección por categoría con la
  tarjeta de siempre (`cl-card` de `cmx-list.css`), su precio de ML y el botón de afiliado. La
  fila **«Ver todo lo de «…»»** va ARRIBA del desplegable en las dos cajas y es lo que hace
  **Enter**. Es `noindex, follow` y no va al sitemap: son resultados de búsqueda, no contenido
  nuestro. La arma `assets/js/cmx-buscar.js` con `CMXBuscador.agrupado(q)`, que es `buscar()`
  sin recortar y agrupado, con las categorías ordenadas por cuántos resultados tienen.
  **Las fotos no salen del índice**, que no las lleva: salen de
  `assets/data/avisos/<favKey>.json` —el catálogo de `/avisos/`, con los mismos ids de página—
  y por eso el índice guarda el `favKey` de cada categoría. Se pide el de UNA categoría cuando
  su sección se acerca a la pantalla (`IntersectionObserver`), no los once de golpe: el texto se
  pinta al instante y Mercado Libre no recibe doscientas peticiones de imagen a la vez. Las
  bicis gravel/ruta no tienen ese catálogo y salen sin foto, a propósito.
- **La barra flotante de `/buscar/` (22-dic-2026).** Al bajar por los resultados se pierde de
  vista en qué categoría vas y el índice de arriba queda lejos, así que a partir de 420 px de
  scroll aparece abajo una barra con dos cosas: **«Ir a ‹categoría›»**, que es la del tramo que
  estás leyendo (la última sección cuyo encabezado ya pasó) y lleva a su listado, y
  **«Categorías N»**, que abre la lista de las categorías del resultado para saltar a cualquiera
  sin volver al principio. El salto usa `window.scrollTo(0, …)` **sin `behavior:'smooth'`**: hay
  navegadores donde esa forma no mueve nada, y un botón de saltar que no salta no existe.
  Eventos `buscar_dock_categoria` y `buscar_dock_saltar`.
- **Los colores de las tarjetas hay que declararlos aquí.** Las tarjetas son las de
  `cmx-list.css` y sus variables (`--cl-ml`, el amarillo del botón de Mercado Libre) viven en
  `.list-page`, la clase del `<body>` de un listado. `/buscar/` no lo es, así que el botón salía
  sin su amarillo hasta que se copiaron las variables al `<body>` de la página. Se copian las
  variables, no la maqueta.
- **La tolerancia a erratas empieza en CINCO letras, no en cuatro (22-dic-2026).** Con cuatro,
  «nike» casaba con «bike» y buscar unos tenis devolvía tres bicicletas con cara de acierto. Y
  cuando los tokens se aflojan de Y a O, una errata **no** cuenta como coincidencia: tiene que
  estar la palabra. Cinco letras siguen cubriendo lo que de verdad se teclea mal (xiomi, cosory,
  nespreso).
- **Categorías con foto y cuentas, sin emoticones (28-dic-2026, decisión de Alan: «es muy de IA»).** Las
  cajas de búsqueda y `/buscar/` enseñan cada categoría con una foto y «179 productos · 66 bajaron de
  precio», agrupadas por sección. Todo vive en `js/categorias.js` (`CMX_FOTO`, `CMX_GRUPOS`, `CMX_VIS`,
  `CMX_META`); las fotos son miniaturas propias en `assets/img/categorias/`, y las cuentas las escribe
  `generar-buscador.js` en `assets/data/categorias.json` contando TARJETAS, para que coincidan con el
  contador del listado. Una categoría nueva se agrega a `CMX_FOTO` y a `CMX_GRUPOS`. Un producto lleva
  siempre su propia foto, nunca la de la categoría.
- **Dónde aterriza cada resultado.** Una marca va a `<listado>#q=<marca>` y un producto a
  `<listado>#prod=<id>`; los dos los aplica `cmx-list.js` al cargar y en `hashchange`. `#prod=`
  es el mismo filtro de un producto que `#ver=` (el de los correos de aviso) pero con su propio
  chip: a quien acaba de buscarlo el listado le dice «Buscaste: …», no «Tu aviso: …». Las
  categorías sin la plantilla de listado (las bicis gravel/ruta) reciben el enlace a secas.
  Eventos GA4: `buscar_listado` con `origen: 'buscador_menu'`, `buscador_abrir_producto`,
  `buscar_sitio` (con `search_term`, `resultados` y `categorias`), `buscar_ver_mas` y
  `buscar_abrir_ficha`; los clics a tienda de `/buscar/` son `affiliate_click_ml` con
  `page_section: 'buscar'`, así que ya cuentan como clic a tienda en la analítica.
