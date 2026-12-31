# Compáralo eSIM

> **Léelo cuando** vas a tocar `/esim/`, sus proveedores, cupones o eventos.

Comparador de eSIM de viaje en `/esim/`, `/en/esim/` y `/de/esim/` (primer piloto multitienda
de una vertical nueva). Todo el detalle —mapeo de columnas, modelo, flujo, pendientes— está en
`scripts/README-esim.md`. Lo que no se rompe:

- **Simbye, Wanderly, EVASIM y Sim Local son entradas de `scripts/tiendas.js`** (`vertical:'esim'`), no un
  módulo de Awin aparte. Cada plan publicado pasa `esEnlaceAwinDe()`; `check-site.js` lo vuelve a
  comprobar. **`url`/`buy_url` de Wanderly NO son de afiliado**: el enlace se arma con su
  awinmid 132005. Una tienda sin awinmid se omite (`sin_tracking`), nunca se publica sin comisión.
  **Awin tiene DOS formatos de enlace y los dos valen**: `cread.php?…&ued=` (Simbye, Wanderly) y
  `pclick.php?p=…&a=…&m=…` (EVASIM, 22-dic-2026).
- **SIM LOCAL (23-dic-2026, anunciante 87123, feed 95639).** Cuarto proveedor, 488 planes de
  170 países en USD. Su feed es el más rico de los cuatro: el país en ISO (`custom_7`), los GB
  (`custom_6`), los días (`custom_8`) y el precio vienen en COLUMNAS, no dentro del nombre como
  en EVASIM. De la `description` solo se lee lo que AFIRMA (operador, hotspot, recarga, red,
  número), y lo que no dice queda «dato no proporcionado»: «runs on **multiple** networks» no es
  un operador y «el acceso a 5G **depende de** la cobertura» no es una red prometida.
  **Los 9 que no entran son los regionales**, por la misma regla de EVASIM: sin la lista de
  países un plan regional no cabe en la página de ningún destino. Dos trampas que costaron una
  corrida: **`NA` es Namibia en ISO** y aquí marca «no aplica» (se distingue por el nombre del
  destino, no por el código), y **`EU` lo da Intl por bueno** como región, así que los dos
  «Orange Holiday EU» llegaron a publicarse como un destino «EU» con su página y su bandera; de
  ahí el filtro `NO_PAIS`. **Código `COMPARALO`, 10%, confirmado y encendido**, con la misma
  regla de siempre: el descuento NO se resta del precio, lo aplica la tienda al pagar. El
  `?discount=COMPARALO` que documenta su guía **no se usa** —es para una URL de simlocal.com y
  nuestro enlace es el de Awin, cuya redirección no podemos comprobar— y los `tidd.ly` que
  mandaron **tampoco**: `esEnlaceAwinDe()` no puede verificarlos como nuestros. Sim Local es la
  única tienda con **tarjeta de promoción** en el listado (`cupon.tarjeta: true` → `promoDe()`),
  y solo sale donde tiene planes. Sus tres planes `EE … United Kingdom` estrenan **`tel: true`**
  (incluyen número pero el feed no da el prefijo): la tarjeta escribe «Sí» en vez de pintar
  `true` donde iría un +44.
- **Términos de Simbye:** un número +33 nunca se llama «local» del destino, sin precios ni
  «gratis» junto a los banners, solo códigos asignados en Awin. **Ninguna** de las tiendas
  admite búsqueda pagada con su marca. Detalle en `README-esim.md`.
- **EVASIM (10% de comisión, cookie 30 días):** su feed es el español (120265) y es POBRE —no trae
  países en ISO, red, hotspot, recarga ni uso justo—, así que el país sale del nombre del destino
  en español y lo demás queda en «dato no proporcionado». Sus planes de **voz** (sin vigencia en
  ninguna columna) y sus paquetes **regionales** (sin lista de países) no se publican, ni lo que
  el feed marca `is_for_sale=0`/`in_stock=0` (155 filas; aquí ese dato SÍ informa, al revés que
  en Simbye). Si la descarga trae los tres idiomas en un archivo, solo entra el feed 120265.
  **El código `COMPARALO` (5%) está ENCENDIDO** desde el 22-dic-2026, cuando EVASIM lo confirmó
  por Awin (su guía solo permite códigos autorizados, así que la confirmación por escrito es el
  requisito). Vive en `tiendas.js` (`cupon.activo:true`, `confirmado`) y la tarjeta de EVASIM lo
  pinta con `cuponDe()`. **El descuento no se resta del precio**: lo aplica la tienda al pagar, y
  restarlo aquí enseñaría un precio que no existe. El enlace directo que mandaron
  (`evasim.com/discount/COMPARALO`) **no se publica**: no lleva seguimiento de Awin, así que un
  clic por ahí no paga comisión; se va por nuestro enlace y el código se escribe al pagar. El 10%
  de comisión (sobre el precio ya con descuento) es interno y nunca se enseña como descuento.
- **Nada inventado**: lo que el feed no dice es `null` y se pinta «dato no proporcionado»; no se
  afirma disponibilidad (`availability` de Simbye es `in_stock` en todas las filas). Tipos que no
  se comparan entre sí: gratis, con número, ilimitado con uso justo, diario y total.
- **Precio y moneda originales siempre a la vista**; la conversión es orientativa, sale de
  `assets/data/esim/tipos-cambio.json` (Frankfurter/BCE, `esim-tipos-cambio.mjs`) y nunca de una
  tasa escrita en el código.
- **Idioma: nunca por IP.** Se sugiere por el navegador, selector visible, elección en
  `localStorage.cmx-lang`. Las páginas se generan (`generar-esim.mjs`) y **no se editan a mano**;
  los textos viven en `scripts/esim/i18n.mjs` y `editorial.mjs`. Las marcas y los términos de las
  promociones no se traducen.
- Se indexa un destino con ≥2 proveedores (y México siempre); con uno solo, `noindex,follow`.
- **Banners de Awin dentro del listado**, como tarjeta marcada «Publicidad»: un nodo por banner que
  se reutiliza (cada carga de la imagen es una impresión) y que solo se pide donde GA4 mide;
  `?banners=on` lo fuerza en local. **Tráfico solo orgánico**: no se paga búsqueda (decisión de
  Alan, 21-dic-2026; además los dos programas lo prohíben con su marca).
- **Cada tarjeta lleva la imagen de su destino**: el montaje (bandera + lugar) que entregue Alan en
  `assets/data/esim/imagenes.json`; si no, la bandera oficial del país (las 213 en
  `assets/img/esim/banderas/`, PNG de flagcdn, los 20 destinos top en 640 px, y SVG de Wikimedia
  para AN e IC, que flagcdn no tiene); y un plan regional lleva las banderas de hasta 5 países que
  cubre con un «+N», porque no tiene UNA bandera. `generar-esim.mjs` lee la carpeta y pasa el mapa
  `código → extensión`, así que nunca se pide un archivo que no está. Sin montaje y sin bandera, la
  tarjeta va sin imagen: el dato está en «Cobertura», no en la foto.
- El origen del viaje sale de lo elegido o de la región del idioma del navegador, nunca de la IP.
- El feed de Awin no se commitea. Se baja con `AWIN_FEED_API_KEY` (el secret de HONOR): el script
  busca en la lista de feeds de la cuenta el de Simbye en formato Google (Enhanced) y nunca imprime
  la llave ni la URL. `ESIM_SIMBYE_FEED_URL`, si existe, fija la URL a mano. Workflow: `esim-catalogos.yml` (diario 6:20 CDMX).
- El evento `affiliate_click_esim` **no** se suma a «clics a tienda» en `analitica.mjs`. La tienda va
  en `platform` (`simbye`, `wanderly`, `evasim`, `simlocal`) y el sitio del clic en `page_section`
  (`esim`, `esim_comparativa`, `esim_banner`, `esim_promo`). Un clic antes de que carguen los planes
  sale igual, con la tienda sacada de `data-go` y `sin_datos: true`.
- **Eventos de uso de `/esim/`** (todos en `cmx-esim.js`, con `destino` e `idioma`): `esim_destino`,
  `esim_origen`, `esim_viaje`, `esim_quitar_pais`, `esim_precio`, `esim_moneda`, `esim_filtro`
  (`filtro`, `valor`, `activo`), `esim_filtros_limpiar`, `esim_filtros_abrir`, `esim_orden`,
  `esim_tipo`, `esim_seleccionar` (`accion`: agregar | quitar | tope), `esim_comparar_limpiar`,
  `esim_cupon_copiar`, `compare_start` e `idioma_cambio`. El Centro los nombra en `AN_EV_NOM`.
- El banner del inicio manda `click_banner_eSIM_inicio` (con `destino`). Es evento clave con
  contador propio en el Centro (`esimBanner`: tarjeta en Analítica y KPI con meta en el
  Planificador), definido en `EV_ESIM_BANNER` de `analitica.mjs`; tampoco es un clic a tienda.
