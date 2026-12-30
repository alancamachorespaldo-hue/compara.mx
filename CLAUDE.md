# comparalo.mx

Sitio estático de afiliados que compara el mismo producto en Amazon MX y Mercado Libre.
HTML/CSS/JS puro publicado con **GitHub Pages** desde `alancamachorespaldo-hue/compara.mx`, rama `main`
(el deploy es automático 1-2 min después del push; no hay ningún otro servicio de hosting
conectado al repositorio).

## Reglas que nunca se rompen

- **Tag de afiliado Amazon: `tag=guiasdecomp01-20`, en todo el sitio y sin excepciones.**
  Es el StoreID de la cuenta vigente (nov-2026). Las cuentas viejas `comparalo20-20` y
  `comparabici-20` ya no existen: un enlace con esos tags no paga comisión, así que
  `check-site.js` los marca como error. El 20-nov-2026 se migraron de golpe las 1,043
  apariciones de `comparalo20-20` que quedaban. Si aparece una nueva, viene de una página
  vieja sin confirmar o de un script que la genera: corrígela, no agregues el tag a la lista.
- **Enlaces de Amazon SOLO en sus guías (27-dic-2026, decisión de Alan).** La lista única es
  `scripts/_amazon-permitido.js`: `/guias-compra/` y tres guías de `/guias/`. Amazon ya cerró dos cuentas y su
  política prohíbe el seguimiento y las alertas de precio sin permiso por escrito, que es lo que hacen los
  listados, `/precios/` y los 50 mejores celulares. `quitar-amazon.mjs --aplicar` apaga `linkAmz` en lo público
  (la base lo conserva) y corre en los workflows de datos; `check-site.js` falla si uno aparece fuera. Una guía
  nueva se agrega a esa lista Y se registra en la cuenta de afiliado. Un enlace interno hacia una guía de
  Amazon sí puede ir en cualquier página. `sync-links-amazon.mjs` quedó apagado (solo sirve con `--quitar`).
- **GA4 `G-9TKZ4ER13X`** debe estar en todas las páginas HTML. No quitarlo, reemplazarlo ni reimplementarlo.
- No modificar `/assets/js/analytics.js`.
- No cambiar precios, especificaciones, ratings, número de reseñas, imágenes, links ni IDs de productos
  salvo que el usuario lo pida explícitamente para ese producto.
- No introducir React, Next.js, Astro, Vue ni ningún framework o build step.
- Todas las páginas cargan `<script src="/js/onboarding.js" defer></script>` antes de `</body>`.

## Git: cómo trabajar sin pisar trabajo previo

En oct-2026 un `git stash pop` aplicó un stash olvidado del 16-sep y sobrescribió 13 páginas públicas
con versiones de 3 semanas atrás (commit `40259fe`, revertido en `4aec04d`). Para que no se repita:

0. **Una sola sesión de Claude a la vez en esta carpeta.** Dos sesiones en el mismo directorio se pisan
   (una hace stash o commit de lo que la otra está editando). Para trabajo en paralelo, usar un worktree
   aparte por sesión.
1. **Al iniciar cada sesión: `git status` y luego `git pull --rebase`.** Si `git status` muestra cambios
   que esta sesión no hizo, son de otra sesión o del usuario: no tocarlos, no descartarlos, preguntar.
   Los workflows de GitHub Actions hacen commits (precios, syncs), así que el remoto casi siempre va adelante.
2. **No usar `git stash`** (bloqueado en `.claude/settings.json`). Si hay cambios sin commit que estorban,
   hacer commit o preguntar.
3. **Agregar archivos por nombre**, nunca `git add -A` ni `git add .` (también bloqueados).
4. **Antes de cada commit revisar `git status` y `git diff --stat`.** Si aparecen páginas públicas que
   no se tocaron a propósito, detenerse y averiguar por qué.
5. Un commit = un tema. Un cambio del admin no debe incluir páginas públicas.
6. Antes de hacer push: `node scripts/check-site.js` (lo mismo corre en CI en cada push).

## Estructura de URLs

URLs limpias con slash final; **no se enlaza a archivos `.html`** (excepto `aviso-afiliados.html`,
`privacidad.html`, `terminos.html`). Los `.html` en la raíz son redirecciones de URLs viejas: no editarlos
como páginas ni enlazarlos.

| Sección | Ruta | Array JS de productos |
|---|---|---|
| Inicio | `/index.html` | — (hero con carrusel "Cómo usar", sección "Nuestro método" y leads) |
| Laptops | `/laptops/` | `productos` |
| Bicis (hub) | `/bicis/` | `ELECTRICAS`, `MONTANA`, `GRAVELRUTA` — es un HUB: su listado no se ve, pero estos tres arrays son la entrada **principal** de la categoría (de aquí salen el buscador y los contadores) |
| Bicis eléctricas | `/bicicletas/bici-electricas/` | `ELECTRICAS` (espejo) |
| Bicis de montaña | `/bicicletas/bici-montana/` | `MONTANA` (espejo) |
| Bicis gravel y ruta | `/bicicletas/bici-ruta/` | `RUTA` (espejo) — **es la que enlaza el hub**; estuvo sin registrar hasta el 23-dic-2026 |
| Bicis gravel | `/bicicletas/bici-gravel/` | — redirige a `/bicicletas/bici-ruta/` desde el 24-dic-2026. Ese día la portada `/bicis/` perdió su comparador antiguo: conserva los tres arrays (datos), pero ya no pinta productos |
| Electrodomésticos | `/electrodomesticos/` | — (portada) |
| Freidoras | `/electrodomesticos/freidoras/` | `productos` |
| Microondas | `/electrodomesticos/microondas/` | `micros` |
| Suplementos | `/suplementos/` | `productos` (hub de categorías) |
| Proteína / Omega 3 / Magnesio / Creatina | `/suplementos/<sub>/` | `productos` |
| Complejo B | `/suplementos/complejo-b/` | `PRODUCTOS` |
| Vitamina D | `/suplementos/vitamina-d/` | `PRODUCTOS` |
| Motos | `/motos/` | `productos` (sin ficha de catálogo: ver la nota de motos) |
| Lentes de sol | `/lentes-de-sol/` | `productos` (alta con `alta-lentesworld.mjs`) |
| Celulares | `/celulares/`, `/celulares/iphone/`, `/celulares/android/` | — |
| Ofertas (todas las categorías) | `/ofertas/` | — (la arma `generar-ofertas.js`) |

`/celulares/alta-gama/` y `/celulares/smartphones/` redirigen a `/celulares/android/` a propósito.
Errores de URL ya vistos: `/celularesalta-gama`, `/electrodomesticosfreidoras` (falta la barra).

## Datos y scripts (`scripts/`)

- **EL PROCESO DE DATOS (nov-2026). Los precios ya no salen de la API.** El 23-nov-2026
  Mercado Libre cerró `/products/{id}/items` con `403 PA_UNAUTHORIZED_RESULT_FROM_POLICIES`
  (`blocked_by: PolicyAgent`): sin token, con las dos apps, con token de usuario y de
  aplicación, desde la máquina local y desde Actions, y también con productos de otros países.
  No es la cuenta, ni la app, ni el token, ni el código; no hubo aviso en el changelog y hay un
  caso de soporte abierto (497988778). **Lo único cerrado son los precios**: `/products/{id}`
  sigue dando 200 con nombre, atributos, imágenes y `status`. De ahí el reparto de hoy:

  | Dato | De dónde sale |
  |---|---|
  | Características, imagen, nombre, ¿sigue existiendo? | API, `/products/{id}` → `especs-por-id.mjs` |
  | Enlace de afiliado | **a mano**, pegado en el gestor (no hay API que lo dé) |
  | Precio | la página del enlace de afiliado → `precios-por-link.mjs` |

  **Alta de un producto:** pegas categoría + ID de catálogo + tu enlace en el gestor (botón 🔗),
  guardas, y corres `especs-por-id.mjs` y `precios-por-link.mjs` de esa categoría. Entra apagado;
  publicarlo es decisión tuya. También se puede de una: `especs-por-id.mjs --nuevo=cat:MLM…:enlace --aplicar`.
  **Mantenimiento:** `precios-por-link.mjs` por categoría o `--todas`, en `precios-por-link.yml`, que Alan lanza a mano dos veces al día (sin cron desde el 25-dic-2026).

  **Qué pasa con lo caído** (lo decide `precios-por-link.mjs`, no hay que acordarse de nada):
  · **Pausada en ML** → se pausa y empiezan **5 días de gracia** (`--dias-gracia`), con los días
  restantes a la vista en el reporte y en el Centro. Si a los 5 días sigue pausada, se borra.
  · **Ya no existe** (404 de `/products/{id}`) → se borra de una; un catálogo borrado no vuelve.
  · **Enlace muerto** → no se borra el producto, se retira el enlace: el catálogo sigue vivo, lo
  que murió es nuestro enlace, y con pegarle uno nuevo vuelve.
  · **Cae en la "tarjeta por defecto del perfil"** (estado `tarjeta_defecto`) → **el producto ya
  no existe: se borra**, confirmado en DOS corridas como un enlace muerto, porque esto se deduce
  de raspar una página. Esa tarjeta no es un enlace nuestro apuntando mal: cuando el destino
  desaparece, ML le devuelve al usuario **sus propias búsquedas recientes**, y en esta cuenta eso
  son gafas inteligentes (de cuando se armó `/tecnologia/lentes-inteligentes/`). Así que el
  `MLM2051584545` que sale en los reportes no tiene nada que ver con el producto ni con el enlace:
  es el síntoma de que el producto murió. No se le busca enlace nuevo ni se deja esperando.
  **Ese ID cambia con el tiempo**, porque son las búsquedas recientes de la cuenta: el 27-nov-2026
  la tarjeta por defecto era `MLM29490409`, una proteína Isolate (de cuando se armó el alta de
  `/suplementos/proteina/`), no las gafas. Por eso `precios-por-link.mjs` la detecta por repetición
  y la recuerda en `tarjetaDefecto` en vez de llevar el ID escrito: no hay un ID fijo que buscar.
  **Y puede venir SIN catálogo** (26-dic-2026): ese día era una publicación suelta, la proteína
  «Birdman Falcon 1.9kg + Creatina», con `mlId` en null, así que 65 productos muertos pasaron por
  `salto` y cinco anunciaron el precio de la proteína. Ahora también se reconoce por TÍTULO: el
  mismo en 3 o más productos que no se le parecen (`DEFECTO_MIN`, recordado en
  `tarjetaDefectoTitulos`). `--solo=categoria:id,…` revisa nada más esos productos.
  Hasta el 25-nov-2026 esto se trataba como `link_roto` —se retiraba el enlace y el producto se
  quedaba esperando uno que nunca iba a llegar—; ese día Alan lo aclaró, se borraron a mano los 8
  celulares que seguían en esa cola y la corrida pasó a borrarlos sola.
  **Borrar es borrar**: el objeto sale de `merged-admin.json` *y* del array de su página, en ese
  orden (al revés, nada quedaría en la base que le dijera a `sync-pausas.js` que esa tarjeta
  sobra, y se quedaría anunciada para siempre). Queda copia completa en
  `scripts/papelera-productos.json`.

  Se retiraron: `ml-update.js`, `ml-report.json`, `update-prices.yml` y los cinco
  `update-prices-<categoria>.yml`. `revisar-disponibilidad.yml` quedó a mano. `generar-admin.js`
  ya no aplica precios: solo lee el reporte para enseñarlo en el gestor.
- `precios-por-link.mjs [--todas|--categoria=a,b] [--aplicar] [--concurrencia=4] [--max-salto=25]
  [--umbral=2] [--dias-gracia=5] [--forzar]` — **la corrida de datos**. Abre la página de cada
  enlace de afiliado con `resolverAfiliado()` y de ahí saca el precio y la salud del enlace; al
  que queda en duda le pregunta al catálogo por `/products/{id}` (que sí responde) para separar
  "pausado" de "ya no existe". ~4 min para los ~1,190 con `linkML`, concurrencia 4. El precio que
  devuelve es el de la publicación a la que lleva NUESTRO enlace —el que verá quien dé clic—, no
  la oferta más barata del catálogo; se guarda también en `_precioFicha`. La racha de bajada la
  fija `actualizarRachaML()` de `_ofertas.js`, la misma de siempre, para que una oferta se
  comporte igual venga de donde venga. Estados: `ok`, `sin_cambio`, `pausada`, `no_existe`,
  `tarjeta_defecto`, `link_roto`, `link_otro`, `salto`, `sin_precio`, `error`. Candados:
  **tope de salto** (25%; lo que se pasa va al reporte y no se escribe); **freno de emergencia**
  (si no sale bien casi ninguno no se escribe nada y la corrida falla: si ML cambia esa página
  todo se vería roto a la vez, y un `link_roto` retira enlaces); un `error` de red o un 5xx nunca
  pausa, borra ni retira nada; `link_roto`/`link_otro`/`tarjeta_defecto` se confirman en DOS
  corridas; una pausa puesta a mano no se toca jamás. **Escribe el precio en la base Y en el array de la página**: el
  precio que ve el visitante sale del array, no de la base, y antes eso lo hacía `ml-update.js`.
  Reconoce la **tarjeta por defecto del perfil de afiliado** (varios productos cayendo en el mismo
  catálogo ajeno) y la recuerda entre corridas en `tarjetaDefecto`, porque una corrida de una sola
  categoría no tiene repetición que la delate: nov-2026 los cuatro enlaces muertos del sitio abrían
  el mismo microondas GE, y el cuarto se salvaba por dos puntos de parecido. Esa tarjeta son **las
  búsquedas recientes de la cuenta**, lo que ML devuelve cuando el destino ya no existe, así que
  caer ahí es `tarjeta_defecto` y el producto se **borra** (no se le retira el enlace).
  Reporte: `precios-link-report.json` (acumulativo por categoría, con la cola de gracia).
  Después de `--aplicar`: `sync-pausas.js`.
- `revivir-enlaces.mjs [--categoria=a,b] [--aplicar] [--max-salto=25]` — **un enlace retirado se
  vuelve a probar en cada corrida** (26-dic-2026). `precios-por-link.mjs` solo abre lo que tiene
  `linkML`, así que lo retirado (`_linkMuerto`) no lo miraba nadie y un producto que recuperaba su
  stock se quedaba oculto para siempre: ese día volvieron 12 de 158, varios retirados dos días antes.
  Corre en `precios-por-link.yml` justo después de los precios (~35 s) y devuelve el producto SOLO si
  el enlace abre su mismo `mlId`, con precio, sin pausa, con nombre parecido (60%) y un precio a no
  más del 25% del último. Lo que abre el suyo pero falla en algo va a `decidir` de
  `enlaces-revividos-report.json` y a la tabla «Para que decidas» del resumen de la corrida; para
  publicarlo de todos modos, `aplicar-productos.mjs … --forzar`. Nunca vuelve lo eliminado, lo
  inactivo ni lo pausado a mano. Escribe con `aplicar-productos.mjs --automatico`, que marca
  `_revivido` en vez de `_editadoCentro`. **Antes de pedirle a Alan un enlace nuevo, correr esto**: el
  generador de afiliados devuelve casi siempre el mismo `meli.la`.
- `especs-por-id.mjs [--todas|--categoria=a,b] [--aplicar] [--forzar-imagen]`,
  `[--id=MLM…]`, `[--nuevo=categoria:MLM…:enlace]` — características, imagen y nombre desde
  `/products/{id}`. **No pisa nada puesto a mano**: una característica con valor se respeta y la
  diferencia se reporta. Los atributos crudos de ML van a `_mlAtributos`; `especs` solo se siembra
  cuando el producto no tiene ninguna. Por qué: cada categoría tiene su esquema de claves cortas
  (`potencia`, `capacidad`, `panel`) y la API devuelve los nombres que enseña ML (`Potencia`,
  `Capacidad en volumen`), así que volcar unos sobre otros llenaría `especs` de claves paralelas
  que ninguna página pinta. Mapear un atributo a una clave del esquema es decisión de categoría.
  `--id` solo enseña lo que trae un catálogo, sin tocar nada. Reporte: `especs-report.json`.
- **Descubrir productos nuevos (nov-2026).** `descubrir-catalogo.mjs [--categoria=a,b|--todas]
  [--aplicar] [--tope=300] [--paginas=2] [--concurrencia=4] [--terminos=a|b] [--sin-tendencias]
  [--tendencias=25]` busca en
  `/products/search` productos de CATÁLOGO que todavía no tenemos y los deja apagados en
  `scripts/bandeja-nuevos.json`. **No toca la base ni ninguna página.** Qué deja hacer hoy la API,
  medido el 25-nov-2026 con las credenciales del repo: `/products/search` **200** (con atributos),
  `/products/{id}` **200** (imágenes, variantes, descripción), `/sites/MLM/search` **403**
  (publicaciones de vendedores: cerrado, como los precios). Así que se descubre por catálogo o no
  se descubre. **El `offset` máximo es 100** —con 150 responde 400, y `paging.total` dice 10000 y
  miente—, así que la cobertura se gana con MÁS TÉRMINOS, no paginando más hondo. El `limit`
  máximo es 100 (con 200 responde 400), así que son **200 productos por término en dos
  llamadas**; hasta el 9-dic-2026 se pedían de 50 en 50 y eran 150 en tres.
  **Los términos salen de dos sitios (9-dic-2026).** Los de la mano de `categorias.js` son 7-16
  por categoría y traen siempre a los mismos productos, así que la segunda corrida no descubría
  nada: todos estaban ya en la bandeja. Ahora se suman los de `/trends/MLM/{categoriaML}`, que
  responde **200 en las 28 categorías** y da de 34 a 50 términos de búsqueda reales (tope de 25,
  `--tendencias=N`, se apaga con `--sin-tendencias`), y que además cambian solos con la
  temporada. En televisiones eso pasó de 1,529 productos de catálogo a 4,360 y de 1,181
  candidatos nuevos a 2,543, en 375 llamadas y 91 s. Los términos de tendencia que no son de la
  categoría —las seis de suplementos comparten `MLM438195`, así que a magnesio le llegan los de
  creatina— los descarta el filtro de dominio y clase de siempre; cuestan dos llamadas y nada
  más. `q` es obligatorio: `/products/search` con solo `domain_id` o `category_id` responde 400,
  o sea que **no hay forma de listar un dominio entero** y todo tiene que pasar por términos.
  `category_id` y
  `domain_id` se aceptan pero no filtran: el filtro lo hace el script sobre el `domain_id` del
  resultado más el atributo de clase (`dominios` y `clase` del bloque `descubrir` de
  `categorias.js`). ~45% del catálogo viene `inactive` y se descarta. Duplicados: por `mlId`, por
  `GTIN` (63% de cobertura) y, como AVISO y nunca como descarte, por marca+contenido+sabor —un
  sabor o un tamaño distinto es otro producto—. **La API no da precio** (`/products/{id}/items`
  sigue en 403 y `buy_box_winner` viene `null`), así que un producto nuevo entra sin precio y lo
  consigue al publicarse, de la página de su enlace. Tampoco da los datos nutricionales por
  porción como dato estructurado: `NUTRITIONAL_VALUES_PER_SERVING` es texto libre («22 gr de
  proteína», «110 kcal»), así que `proteinaPorPorcion` se escribe a mano y **no se deduce del
  nombre comercial**. Tampoco se puede saber aquí si el producto tiene vendedor hoy (ver la
  sección de la bandeja). Piloto: Proteína (570 productos de la categoría, 569 que no teníamos, en
  29 llamadas). Historial de búsquedas en `scripts/busquedas-catalogo.json`, que guarda también
  los términos de tendencia de esa corrida: sin ellos el historial no explicaría por qué una
  corrida encontró más que la anterior con la misma lista escrita en `categorias.js`.
  **El tope es por categoría y es el que manda en cuánto entra**: 300 por defecto, y el reporte
  dice cuántos candidatos se quedaron fuera por él («⚠ 2,122 … vuelve a correrla o súbelo»), que
  antes no se decía en ninguna parte. No es barra libre porque cada mil fichas pesan ~1.8 MB en
  `bandeja.json` y el Centro se lo baja entero al abrir la bandeja.
- `aplicar-nuevos.mjs <cambios.json> [--aplicar]` — publica lo que Alan aprobó en el Centro. Es el
  ÚNICO camino de la bandeja al sitio. Antes de publicar comprueba, producto por producto: que
  siga en la bandeja, que tenga enlace de ML, que **ese enlace abra de verdad ese ID de catálogo**
  (`resolverAfiliado()`, el mismo de los precios: si abre otra cosa, no publica), que dé precio y
  no esté pausada, que estén las `obligatorias` de la categoría, que un `linkAmz` lleve
  `tag=guiasdecomp01-20` y que el ID no esté ya en la base. Escribe el producto en
  `merged-admin.json` **y** su tarjeta en el array JS de la página con `agregarProductos()` de
  `_html-precios.js`, que copia el esquema de campos del primer producto que ya está en esa página
  y parsea el array antes de escribirlo. Borrar desde la bandeja es lógico (`estado:'eliminado'`):
  no toca la base ni ningún producto publicado. Después: `sync-pausas.js`, `sync-hub-counts.js`,
  `generar-centro.js`, `check-site.js`.
- `sugerir-ids.mjs [--todas|--categoria=a,b]` — candidatos de `mlId` para los productos con
  enlace y sin ID, vía `/products/search` (que sigue respondiendo). Era el `--sugerir` de
  `ml-update.js`; se mudó aquí al retirarlo porque no es una llamada de precios. Perdió el
  desempate por cercanía de precio, que usaba el endpoint cerrado: ahora la nota es solo el
  parecido de nombre. Escribe `ml-sugerencias.json`; los enseña el gestor tras `generar-admin.js`.
- `_html-precios.js` — la regla única para tocar el array JS de una página: `locateArray`,
  `topBlocks`, `patchBlock`, `escribirPrecios()` y `quitarProductos()`. Empareja por `id` y, si no
  coincide, por `linkML` (el id de la página no siempre es el de la base). `quitarProductos`
  **parsea el array antes de escribirlo**: si una coma mal quitada lo dejara roto no escribe nada,
  porque una página con el JS roto no enseña ningún producto, que es mucho peor que una tarjeta de
  más. `quitarProductos` no cubre las páginas de familias (celulares): ahí el producto es una
  variante y se reporta para quitarla a mano, y el producto se queda en la base oculto en vez de
  borrarse. **Para AGREGAR en una página de familias sí hay camino**: `agregarVariantes()`, que
  mete la variante en la familia que le diga el llamador (por `modeloBase`) y en su sitio por
  capacidad, copiando letra por letra las variantes que ya estaban —el diff del commit es una
  línea— y negándose sin tocar el archivo si esa familia no está, si esa capacidad ya existe en
  ella o si el `mlId`/`linkML` ya aparecen en otra variante. `leerArray()` devuelve el array ya
  parseado, para decidir antes de escribir. Quién decide la familia es `_familias-alta.js`.
- `_familias-alta.js` — **la regla única para dar de alta un catálogo de ML en una página de
  familias** (celulares). En proteína un catálogo es una tarjeta; en `/celulares/iphone/` es una
  VARIANTE de almacenamiento de un modelo que casi siempre ya existe, así que antes de escribir
  hay que contestar dos cosas y si cualquiera queda en duda NO se publica:
  · **¿de qué familia es?** del atributo `MODEL` de la API, normalizado (sin acentos, sin
  «(sólo eSIM)», sin «dual sim») y comparado con el `nombre` de cada familia **exigiendo
  coincidencia exacta**. «iPhone 17» NO cae en «iPhone 17 Pro» y «iPhone 16e» no cae en
  «iPhone 16». El nombre comercial del anuncio nunca se usa para esto: es texto de vendedor
  («Smartphone Apple iPhone 17 Pro Max 512GB Liberado Nuevo Sellado») y adivinar ahí es
  exactamente el atajo que mete una variante en la familia de al lado. Tampoco el campo `modelo`
  de la bandeja, que cae en `LINE` cuando falta `MODEL` —y `LINE` de un 17 Pro es «iPhone 17»—.
  · **¿cuántos GB?** de `INTERNAL_MEMORY`. Es la llave de la variante, y por eso `almacenamiento`
  es la única obligatoria de la categoría.
  **No crea familias nuevas a propósito**: una familia no es un contenedor, es la ficha editorial
  del modelo (chip, pulgadas, Hz, versión de USB, zoom, colores y los mensajes de «por $5,000 más
  duplicas el almacenamiento»), y la API no da el USB ni el zoom ni los saltos. Una familia creada
  de oficio saldría medio vacía y la página la pintaría igual que a las curadas. Un modelo nuevo
  entra cuando Alan escribe su familia; después sus variantes entran solas. Salida de emergencia:
  el JSON de publicación acepta `modeloBase` por ficha, que es una decisión suya y se respeta.
  Las características del MODELO que van a la base salen de la FAMILIA, no de la API (es el mismo
  teléfono y la familia las tiene curadas), y se convierten al formato de la base ahí mismo:
  `hz: 120` → `"120 Hz"`, `usb: 3` → `"USB 3"`, `zoom: 16` → `"16x"`, `pantalla: 6.3` → `'6.3"'`.
- **TABLETS: UNA TARJETA ES UN CATÁLOGO, Y POR ESO SU ALTA NO PIDE FAMILIA (22-dic-2026).**
  `/tecnologia/tablets/` es `tipo:'familias'` como celulares, pero no es lo mismo: 33 de sus 34
  familias tienen UNA variante y su `nombre` es el del anuncio tal cual (solo el iPad Air M4 es
  un modelo con variantes de verdad). Aun así el alta exigía que la familia existiera antes, así
  que las 23 tablets marcadas en la bandeja salían **«su modelo todavía no tiene familia en la
  página»** y no entraba ninguna — el mismo muro que tuvo Android, y aquí sin nada editorial que
  escribir. La categoría lleva ahora `familiaPorProducto: true` en `categorias.js` y la familia
  se **crea con el producto** (`altaFamiliaProducto` de `_familias-alta.js`, la misma forma que
  ya usaba el alta de HONOR). Lo que eso cambia, pieza por pieza: `aplicar-nuevos.mjs` arma
  familia + variante + ficha de un solo catálogo y las escribe con `agregarFamilias`;
  `descubrir-catalogo.mjs` no resuelve familia ni compara huecos de capacidad (lo que impide
  duplicar sigue siendo el `mlId`); y `generar-centro.js` devuelve el `modeloBase` que se va a
  crear, así que el Centro deja «Dar de alta». **No vale para iPhone ni Android**: ahí la familia
  sí es ficha editorial (chip, USB, zoom, los saltos de precio) y crearla de oficio la dejaría
  medio vacía.
- **XIAOMI, TIENDA OFICIAL (29-dic-2026).** Va en `ofertas[]` como HONOR y usa su mismo lugar en la tarjeta
  (`MARCA_IC` de `cmx-list.js`). `precios-xiaomi.mjs` lee precio y existencias de go.buy.mi.com (el `in_stock` del
  feed es 1 en todo, también en lo agotado) y corre en `precios-honor.yml`. Elige el color más barato con
  existencias y cambia el enlace a ese color. Se agrega a un producto ya publicado con
  `--vincular=<categoria>:<id>=<gid>`, solo si es el mismo modelo, RAM y capacidad; una «Versión Global» no lo es.
  Los enlaces de Awin viven en `scripts/xiaomi-enlaces.json`. Evento `affiliate_click_xiaomi`, que sí suma a
  «clics a tienda». Prohíben los anuncios de pago (buscadores, Facebook Ads y Google Ads).
- `alta-xiaomi.mjs [--aplicar]` — da de alta en `/celulares/android/` los celulares que Xiaomi vende HOY y que no
  tienen su botón (29-dic-2026). Las características salen de `scripts/xiaomi-fichas.json`, leídas a mano de la ficha
  oficial de mi.com/mx; un modelo que no esté ahí se reporta y no entra. Una versión que ya estaba recibe la oferta, y si
  se había retirado porque murió su enlace de Mercado Libre, vuelve solo con Xiaomi. Se puede repetir sin duplicar.
  Precio y existencias diarias: `precios-xiaomi.mjs`, en la misma corrida que HONOR (`precios-honor.yml`).
- `alta-xiaomi-tablets.mjs [--aplicar]` — lo mismo en `/tecnologia/tablets/` (29-dic-2026): una tarjeta por modelo y RAM con sus
  capacidades. Lee `tablets` de `xiaomi-fichas.json`; `ligar` dice qué versión ya estaba publicada. En `xiaomi-enlaces.json`
  las tablets llevan `tablet: true`, y `grupo` separa un paquete (tablet con teclado) de la tablet sola.
- `alta-xiaomi-planas.mjs --tipo=relojes|audifonos|televisiones|freidoras|streaming [--solo=modelo,…] [--aplicar]` — lo mismo en esas
  páginas (29-dic-2026): una tarjeta por modelo, con el color más barato. Lee la clave del tipo en `xiaomi-fichas.json`; ahí `ligar`
  es `{ id nuestro: gid del mismo color }`. En `xiaomi-enlaces.json` llevan `reloj`, `audifono`, `tele`, `freidora` o `stream` y no tienen `ram` ni
  `gb`. La batería es la máxima que anuncia la marca; en audífonos, la total con el estuche.
  Las fichas de las televisiones agotadas ya están escritas: cuando vuelvan a tener existencias, basta con repetir la corrida.
  Dos freidoras (Dual Zone 10L y Smart 6.5L) no tienen ficha a propósito: mi.com dice 220-240 V y en México son 127 V.
- **LENTESWORLD (29-dic-2026).** Distribuidor de lentes (SmartBuyGlasses), no tienda oficial de una marca. Va en `ofertas[]` como Xiaomi.
  `alta-lentesworld.mjs --categoria=…` publica lo que dice `lentesworld-fichas.json`: se liga SOLO por el mismo código de barras, porque el mismo
  armazón cambia de precio según la mica. `precios-lentesworld.mjs` lee el feed 116777 de Awin y corre en `precios-honor.yml`; su `in_stock` es 1 en
  todo, así que agotado = la fila desaparece dos corridas seguidas. Su sitio bloquea a los programas: no saltárselo, y nunca abrir el enlace de Awin.
  **Lentes de sol (`/lentes-de-sol/`, clave `lentes_sol`):** cada par va en una tarjeta con las dos tiendas solo si el código de barras es el mismo
  (bloque `ml` de la ficha, con el enlace ya comprobado). Forma, color y micas se revisaron en la foto; «Polarizados» queda vacío si las tiendas no coinciden.
  Nada de afirmaciones médicas ni de «sin receta». Evento `affiliate_click_lentesworld`, que sí suma a «clics a tienda».
- **MANDA LA TIENDA MÁS BARATA, Y CADA TIENDA TIENE SU HISTORIAL (29-dic-2026, decisión de Alan).** En `cmx-list.js`
  `price()` es el más bajo entre Mercado Libre y HONOR o Xiaomi (precio grande, primer botón, orden, filtro y
  comparativa); `priceML()` es solo el de Mercado Libre, y con él van el veredicto y los avisos. A igual precio gana
  Mercado Libre, y una oferta sin leer hace más de 3 días no se pone primero. `historico-tiendas.mjs` guarda el
  precio diario de HONOR y Xiaomi en `scripts/historico-tiendas.json` (corre en `precios-honor.yml`) y
  `generar-historico.js` lo publica como `otras.<tienda>`: nunca se mezcla con la serie de Mercado Libre. La ventana
  dibuja la segunda línea con 7 días registrados.
- `_honor-especs.js` — **la regla única para leer las características de un producto de HONOR
  desde su NOMBRE**, que es casi lo único que da el feed de Awin (`specifications` es marketing).
  Hasta dic-2026 solo se leían RAM, capacidad y color, así que las 11 tablets y las 5 laptops de
  HONOR salían con «Sin dato» en pantalla, procesador y sistema **teniéndolos escritos en el
  nombre** («MagicBook X 15 Intel® Core™ i3-10110U/Windows 10 Home/8GB + 256GB/15.6 pulgadas»).
  Devuelve las claves de `categorias.js` con el formato de la base (`pantalla: '15.6 "'`,
  `bateria: '6600 mAh'`, `so: 'Windows 11 Home'`). Lo que no se puede leer con certeza **no se
  escribe**: no se deduce que una tablet HONOR es Android porque «todas lo son». También vive
  aquí `memoriaDe()`, con las dos trampas que costaron datos publicados: el paréntesis de la RAM
  virtual cae a los dos lados del «GB» (`16GB(8+8)+256GB` y `16(8+8)GB+256GB`, que dejó al Pad 9
  sin RAM) y la «B» final a veces falta (`4GB+128G`, que dejó al Pad X7 con «almacenamiento: 4 GB»).
  La usan `importar-honor.mjs`, `aplicar-honor.mjs` y `honor-especs.mjs`.
- **LAS CARACTERÍSTICAS DE HONOR SALEN DE SU FICHA OFICIAL, NO SOLO DEL NOMBRE (22-dic-2026).**
  Leerlas del nombre alcanza en laptops y tablets y no alcanza en nada más: «HONOR Watch 2i
  Black» y «HONOR Earbuds 4» no dicen una sola característica, así que los 8 relojes y los 5
  audífonos del feed salían en el sitio con **«Especificaciones no disponibles»**. Lo que sí hay
  es la ficha de honor.com, cuya URL ya trae el feed (`_fichaHonor`). `_honor-ficha.js` la lee
  por los DOS caminos que publica HONOR, porque ningún producto está en los dos:
  · la página `…/spec/`, servida ya armada, con pares etiqueta → valor
  (`<h3 class="…list-item-p1">` + `data-class="p2" data-value="…"`): celulares, tablets,
  wearables y el audio de la línea HONOR;
  · el JSON `…/jcr:content.specs.json`, de donde la plantilla vieja se pinta sola: laptops y
  todo HONOR CHOICE, que en HTML llegan VACÍOS. Ahí no hay pares, hay bloques de texto por
  sección (`displayContent`, `sizeContent`), una línea por dato.
  Las dos lecturas devuelven lo mismo —`'Sección · Etiqueta': 'valor'`— y lo crudo se cachea en
  `scripts/honor-fichas.json`, como `_mlAtributos` guarda lo crudo de ML.
  **El orden de las fuentes no es capricho: lo que ya está, luego el NOMBRE, y al final la
  ficha.** El nombre es de nuestro SKU y la ficha es del MODELO, y no siempre son el mismo
  aparato: la página de la MagicBook 15 anuncia «Ryzen 5 3500U / 8GB» y el producto del feed es
  el «Ryzen 5 5500U / 16+512GB». Por eso **no se mapean RAM, capacidad ni procesador de
  laptops**, ni el `formato` de audífonos (es el vocabulario cerrado del filtro y la ficha no lo
  dice con esas palabras: deducirlo de «Earbuds» metería los de oído abierto en In-ear).
  Tampoco sale nunca un 'No' de un dato que falta.
- `honor-ficha.mjs [--categoria=a,b] [--forzar] [--pausa=900] [--mapear=<id>:<url>]` — baja esas
  fichas y las cachea. **No toca la base ni ninguna página.** Resuelve la URL desde `_fichaHonor`
  y, cuando esa apunta a `/mx/shop/buy/?skucode=…` (que no dice qué producto es), buscando el
  slug en el **sitemap** de honor.com. El emparejamiento **no compara palabras**: arma un patrón
  del slug (el guion vale por cualquier separador, entre letra y cifra puede haber espacio) y lo
  exige entero y con límites de palabra, que es lo que separa «Pad X9» de «Pad X9a» y «X7» de
  «X7b»; un slug de una sola palabra sin cifras es el GENÉRICO de la línea («honor-watch») y se
  descarta, porque casaría con cualquier reloj de la marca. Si dos empatan no elige ninguno: eso
  sale como `sin_ficha` y se resuelve con `--mapear`. Cuenta como HONOR lo del feed, lo que tiene
  oferta de la tienda **y lo de la marca que entró por Mercado Libre** (un «Reloj Inteligente
  Honor Watch X5i» de ML es el mismo aparato). 22-dic-2026: 110 fichas de 118 productos; las 8
  que faltan son modelos que honor.com MX no publica (X9d, Magic V5, Play 20A, Play 10A,
  Choice T10) y el HONOR CHOICE Earbuds X5 Pro no publica ni una característica.
  También es **la fuente con la que el alta crea una familia de Android** (ver más abajo): sin
  correrlo antes, un celular de HONOR cuyo modelo no esté en la página no se puede publicar.
- `honor-especs.mjs [--categoria=a,b] [--aplicar] [--corregir-memoria]` — pone al día lo que YA
  está publicado de HONOR, con esa regla **y con la ficha oficial** (`honor-fichas.json`).
  **Solo rellena huecos**, en la base y en la página (por `id` en las planas y por `_modeloBase`
  en las de familias, donde las características del modelo viven en la FAMILIA y no en la
  variante, con `escribirEspecsObjeto` de `_html-precios.js`). `cam` y `camPrincipal` son **el
  mismo hecho con dos nombres**: si una tiene valor, la otra no se rellena desde la ficha y la
  diferencia se reporta (el X7d tenía `cam: '50 MP'` de ML y la ficha dice 108, y escribir las
  dos dejaba el mismo teléfono anunciando dos cámaras). Las familias de **campos planos**
  (`/celulares/android/`: `chip`, `pantalla`, `hz`, `bateriaMah` en MILES, `nfc` booleano) no las
  tocaba nadie —`escribirEspecs` se niega en familias y `escribirEspecsObjeto` necesita un objeto
  `especs`—, así que ahora van con `escribirCamposFamilia`, que empareja por `modeloBase` o por
  el `id` de una variante y **puede agregar un campo que falte, solo si otra familia del mismo
  array lo tiene** (prueba de que la página lo pinta: 111 de 151 traen `bateriaMah` y la HONOR
  600 5G no). `--corregir-memoria` es la única excepción y hay
  que pedirla: pisa una RAM o una capacidad que el lector viejo leyó MAL (no vacía). Las tarjetas
  de **campos planos** (laptops: `procesador`, `os`, y la pantalla como número) no las toca: ahí
  lo dice y el paso es `sync-especs-plana.mjs --categoria=laptops --aplicar`, su dueño.
- `categorias.js` — **registro único de categorías**. Una categoría se declara aquí UNA vez (clave de
  `merged-admin.json`, página, nombre del array JS, y opcionalmente `descuentos` y `catalogMini`) y
  entra sola en `precios-por-link.mjs`, `especs-por-id.mjs`, `sync-pausas.js`, `generar-catalog-mini.js`
  y `generar-bajadas.js`. Antes cada script llevaba su propia lista y se desincronizaban: cafeteras,
  smartwatches, refrigeradores, streaming, ollas e iPhone recibían precios pero **no** pausas, así que
  pausar un producto en el gestor no lo quitaba de su página. Al registrar una categoría nueva hay que
  correr `node scripts/sync-pausas.js` una vez para que su página reciba el bloque de pausas;
  `check-site.js` falla si una categoría de la base no está registrada o si a su página le falta ese bloque.
- `revisar-disponibilidad.js [--todas|--categoria=a,b] [--links] [--aplicar] [--umbral=N]` — revisa si
  cada producto publicado SIGUE existiendo en ML y pausa lo caído. Dos capas: la de catálogo
  (`/products/{mlId}` + sus ofertas; **la parte de ofertas ya no responde**, así que este script quedó a mano) y la
  de links (`--links`: abre cada `meli.la` y comprueba que siga llevando a SU producto; ~20 min, corre
  los domingos en `revisar-disponibilidad.yml`). La segunda es la que descubre lo peor: nov-2026 dos
  laptops abrían una barra de sonido Sonos porque el link caído cae en la tarjeta por defecto del perfil
  de afiliado. Estados: `ok`, `sin_ofertas`, `pausado`, `no_existe`, `link_roto`, `link_otro`, `sin_id`,
  `error`. **Un `error` de API nunca pausa nada** y un producto se pausa solo si se ve caído en DOS
  corridas seguidas (`_dispFallos`, `--umbral`), porque pausar de más también quita credibilidad.
  `--aplicar` escribe `pausaML` + `_pausaAuto` + `_motivoPausa` + `_pausaFecha` sin borrar el producto,
  el link ni el precio, reactiva solo lo que él mismo pausó y **nunca toca una pausa puesta a mano**.
  Un link de afiliado caído **no se pausa: se retira** (`_link-muerto.js`), porque no resucita y
  volver a abrirlo cada domingo era tiempo tirado. Antes se pausaba, y hacía falta la regla "un pausado
  por link_roto solo se reactiva con `--links`" para que la corrida diaria no lo devolviera al sitio
  con el link roto; esa excepción ya no existe.
  También anota en cada producto revisado `_dispEstado` y `_dispFecha` (y `_dispFallos` mientras está
  en observación): el gestor los muestra en la columna "Revisado en ML" y en las colas "Pausados por
  la revisión", "En observación" y "Nunca revisados". El reporte **acumula**: revisar una categoría
  suelta no borra lo que se sabe de las demás.
  Escribe `disponibilidad-report.json`, que `generar-admin.js` embebe en el gestor (tarjeta
  "Disponibilidad en Mercado Libre", con botón para pausar). Después de `--aplicar` hay que correr
  `sync-pausas.js` para que las páginas lo reflejen.
- `_link-muerto.js` — la regla única para un link de afiliado que ya no abre su producto: sale de
  `linkML` y queda en `_linkMuerto` + `_linkMuertoFecha` + `_linkMuertoMotivo` + `_necesitaLink`,
  se levanta la pausa automática que lo ocultaba (una pausa puesta a mano nunca se toca) y
  `_dispEstado` pasa a `sin_link`. El producto se queda sin tienda, así que `sync-pausas.js` lo saca
  de la página, y conserva `mlId`, precio, imagen y características: pegar un link nuevo lo devuelve.
  La usan `revisar-disponibilidad.js` (de aquí en adelante) y `limpiar-links-muertos.mjs` (para lo ya
  marcado). Solo retira lo **confirmado** por la revisión: la marca suelta `_linkRevisar:'link_caido'`
  de una auditoría no basta, porque en algún producto la revisión posterior dijo que el link servía.
- `limpiar-links-muertos.mjs [--categoria=a,b] [--aplicar]` — aplica esa regla a lo que ya está
  marcado en la base y escribe `links-muertos-report.json` (incluye los que no tienen `mlId`, que son
  los únicos irrecuperables, y los marcados por la auditoría sin confirmar). Después: `sync-pausas.js`.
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
- **Histórico de precios.** `scripts/historico-precios.json` es la fuente canónica y guarda
  **400 días** (`DIAS_MAX`), no 30; los 30 son solo lo que publica `generar-historico.js` para
  que lo baje el navegador. Está versionado, así que cada commit es una copia congelada. Formato
  comprimido: tramos de días CON registro (`r`) y solo los PUNTOS DE CAMBIO de precio (`p`); un
  día que no cae en ningún tramo es un hueco real (pausado, sin stock) y **no se interpola**.
  Cada día lleva además en `fuentes` de dónde salió su precio, y esto importa:
  `api` (hasta el 22-nov-2026, la oferta más barata del CATÁLOGO) y `link` (del 25-nov en
  adelante, el precio de la PUBLICACIÓN de nuestro enlace) **no miden lo mismo**, así que una
  diferencia que cruce la costura puede no ser un cambio de precio sino un cambio de regla — de
  ahí los 111 "saltos atípicos" del 25-nov. El 23 y el 24-nov quedan como `sin_observacion`: la
  API ya daba 403 y no se observó nada (el 23 el snapshot repitió los precios del 22, y leerlo
  como un día de precios planos sería falso; el 24 no hubo snapshot).
- `exportar-historico.mjs [--categoria=a,b] [--desde=] [--hasta=] [--solo-cambios] [--salida=]`
  — expande el histórico a un CSV por categoría (más `TODO.csv`), con la fuente en cada fila,
  además de una copia fechada del JSON canónico y un `resumen.json`. Punto y coma y UTF-8 con
  BOM, para que Excel en español lo abra sin pelear. Escribe en `historico-export/<fecha>/`,
  que está en `.gitignore` **a propósito**: el repo es el sitio, así que commitearlo publicaría
  el histórico completo en comparalo.mx. 25-nov-2026: 1,633 series, 56 días, 48,930 filas, 12 MB
  (con `--solo-cambios`, una fila por cambio, es una fracción).
- `generar-centro.js` — resume la base y los reportes en `centro-datos.json`, que lee el **Centro de
  Control** (`scripts/centro-control.html`, publicado como artifact con ese JSON al lado, que ahí se
  llama `datos.json`). El Centro es **el panel** (ver "El panel: Centro de Control" más abajo); de
  este JSON solo lee: calcula si cada producto **se ve o no en la página** y por qué, con el mismo criterio con
  el que `sync-pausas.js` escribe el HTML. Su bloque `preciosLink` lleva al Centro cómo le fue a la
  última corrida de precios por enlace (cuándo, cuántos cambiaron, cuántos enlaces se vieron rotos,
  cuántos quedaron fuera por el tope de salto, si se frenó y si la API volvió); el dashboard avisa en
  rojo si la corrida se frenó o si lleva dos días o más sin pasar, porque un sitio con precios viejos
  no se queja solo.
- `generar-miniaturas.mjs [--categoria=a,b] [--forzar] [--concurrencia=8]` — las miniaturas del
  Centro, en `scripts/centro-imagenes.json` (se publica al lado como `imagenes.json`, ~4 MB).
  Existe porque **el artifact corre con una CSP que bloquea toda imagen externa**: las URLs de
  `http2.mlstatic.com` y `m.media-amazon.com` que guarda la base son correctas —se abren en el
  navegador— pero dentro del Centro no cargan nunca y las tarjetas salían vacías (25-nov-2026). Lo
  único que pasa esa CSP son los bytes que viajan con el artifact, así que baja cada foto en tamaño
  miniatura y la guarda como `data:` URI con la clave `<categoria>:<id>`. No encoge nada: pide el
  tamaño chico al propio servidor (ML cambia la letra final, `…-F.jpg` → `…-I.webp`, 90 px y ~1.3 KB;
  Amazon con `_AC_SX90_`), porque redimensionar aquí pediría `sharp` y el repo no tiene build step.
  Es **incremental**: solo baja lo que no está o cuya URL de origen cambió, y borra la miniatura del
  producto que ya no está en la base. El Centro lo pide con `fetch` solo al abrir el Gestor, no al
  arrancar. Correrlo después de dar de alta productos o de `especs-por-id.mjs`, que es quien trae
  la imagen.
- `merged-admin.json` — **fuente de verdad** de productos (precios, links, `activo`, specs) por categoría.
- `productos.json` — base que `sync-html.js` combina con `merged-admin.json`.
- `sync-html.js` — aplica `activo`, links y `precioML`/`precioAmz` de la BD a los arrays JS de los HTML.
  Un producto con `activo:false` se elimina del HTML. **Solo cubre las 5 categorías de su `CATALOG`**
  (laptops, suplementos, bicis, freidoras, microondas) y además necesita que la categoría exista en
  `productos.json`: las subpáginas de suplementos (creatina, proteína, omega3, magnesio, complejo B,
  vitamina D) nunca se sincronizan y sus links viven solo en el HTML. Por eso la BD y esas páginas
  pueden divergir; no sincronizar la BD hacia ellas sin revisar primero (oct-2026: 85 links de Amazon
  y 65 de ML de la BD están compartidos entre productos distintos de varias categorías, asignados por
  número de id; los de las páginas son los buenos).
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
  Nunca empareja por nombre ni por número de id. **Tope de seguridad `MAX_SALTO` (25%)**: si la BD se
  aleja más de eso del precio de la guía no lo escribe y lo manda a `guias-precios-report.json` para
  revisarlo a mano (oct-2026 la BD tiene un Pixel 9a a $20,794 por un `mlId` mal asignado; el tope
  existe para que un dato así no acabe en una guía). Corre en `precios-por-link.yml`.
  Guías ya anotadas: `mejores-celulares-menos-5000`. Para sumar otra hay que anotarla primero.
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
- **Los 50 mejores celulares (`/guias/celulares/mejores-celulares-mexico/`, 27-dic-2026).** La página
  entera la escribe `generar-top-celulares.mjs`: no se edita a mano. Nota = 60% características + 40%
  precio de hoy, con las características verificadas en `scripts/notas-celulares.json` (con fuentes) y el
  precio, el enlace y el habitual de 30 días de la base y del listado. Corre en `precios-por-link.yml`,
  `publicar-nuevos.yml` y `aplicar-productos.yml`, después de `sync-min30.mjs`. Para entrar: datos
  completos, nota de 7 o más, a la venta, precio leído hace 7 días o menos, sin un precio en espera en el
  reporte, y una versión por modelo; con menos de 20 falla y no escribe nada. **Si cambias la RAM o la
  cámara de un celular con nota, cámbiala también en `notas-celulares.json`**: la corrida avisa si no
  coinciden. Un celular nuevo no entra solo: hay que investigarlo y agregarlo ahí. El comparador es propio
  (`assets/js/cmx-top.js`) porque mezcla iPhone y Android; se comparte con `#comparar=a,b,c`. El historial
  y los avisos son los del sitio, con la categoría e id de la variante del listado.
  **Varias tiendas y ficha técnica (27-dic-2026).** `tiendasDe()` junta Mercado Libre y la oferta de HONOR
  `disponible`; la nota usa el precio más bajo y salen los dos botones. El historial y los avisos son solo
  de Mercado Libre, así que lo que solo vende HONOR no lleva esos botones. Los de HONOR con nota que no
  entran a los 50 van en su propio bloque. La ficha (`#ficha=<slug>`, eventos `top_ficha` y
  `top_ficha_foto`) usa `_mlFotos`, `_mlAtributos` y `honor-fichas.json`; si las medidas del anuncio no
  corresponden a su pantalla, se descartan medidas, peso y resolución.
  **Filtros (`#tc-fil`, 27-dic-2026).** Columna fija a la izquierda desde 981 px; debajo de eso, panel que
  abre «Filtrar» en la barra pegajosa. Precio y nota se miden en LA MISMA versión que cumple la capacidad:
  las otras capacidades con nota salen como «También en 512 GB» (`otras()`) y la que cumple se resalta. La
  tarjeta se acomoda por el ancho de su lista (`@container lista`), no de la pantalla.
- **Las 30 mejores laptops (`/guias/laptops/mejores-laptops-mexico/`, 28-dic-2026).** Gemela del top de celulares: la escribe
  `generar-top-laptops.mjs` y no se edita a mano. Dos grupos que NO se comparan entre sí, 22 normales y 8
  gamer (`TOPE`), cada uno con sus pesos. Las características, las fuentes, las pruebas de NanoReview y la
  recta del precio esperado viven en `scripts/notas-laptops.json`; una laptop nueva se verifica y se agrega
  ahí. Corre en los mismos tres workflows, con `continue-on-error`. Comparte `cmx-top.js` y `cmx-top.css`:
  lo que cambia de una página a otra va en `#tc-cfg`. HONOR no entra por ahora: sus cinco MagicBook están
  agotadas o sin confirmar, y no llegarían al 7.
- **Los mejores smartwatches (`/guias/tecnologia/mejores-smartwatches-mexico/`, 29-dic-2026).** Tercer top: lo escribe
  `generar-top-smartwatches.mjs`, con las características verificadas en `scripts/notas-smartwatches.json`. Una sola
  lista (nota de 7 o más) y una tabla con los que no llegaron. La batería es la de USO NORMAL; si la marca solo
  publica la de uso ligero (`ligero`), cuenta al 65 %. Lee Mercado Libre y HONOR. Filtros propios: `k` (tu celular)
  y `f` («que tenga», se cumple todo lo marcado). Solo marcas con ficha técnica pública: los relojes genéricos no
  se pueden comprobar.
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
- **El botón de avisos dice «Recibir aviso si baja» (28-dic-2026)**, con el icono `baja`, y encendido «Aviso
  activado». Antes «Avísame si baja» se leía como que la persona tenía que avisarnos.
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
- Los links `meli.la` no contienen el producto: abren el perfil de afiliado. Lo que sí trae esa
  página es la tarjeta destacada con el producto y su precio, y de ahí lo saca `resolverAfiliado()`.
  El `mlId` se pega a mano en el gestor (botón 🔗) o sale del propio enlace.
- `generar-admin.js` — completa `mlId` desde links `/p/MLM…`, agrega candidatos de
  `ml-sugerencias.json` y genera `admin-artifact.html` desde `admin-template.html` (el CSS/JS del
  artifact se edita ahí, como HTML normal). **Ya no aplica precios**: los escribe
  `precios-por-link.mjs` directo en la base, y aquí solo se lee `precios-link-report.json` para
  enseñarlo en el gestor. Que dos scripts escribieran el mismo campo era además la receta para
  pisarse: este paso deshacía en la misma corrida lo que acababa de escribir el otro.
- `ml-bicis.js especs|nuevas [--aplicar]` — bicis: llena características vacías desde la ficha ML (nunca
  sobrescribe) y agrega bicis más vendidas con stock como `estadoML:"nuevo"`, `activo:false`. En el artifact se
  publican (requiere link de afiliado) y `sync-html.js` agrega las marcadas `_publicar` a `ELECTRICAS`.
- `sync-pausas.js` — lleva a TODAS las páginas del registro lo que no debe verse, sin tocar los links:
  las pausas por plataforma (`pausaML`/`pausaAmz`) y, desde nov-2026, lo **retirado** de la base
  (`_eliminado`, `activo:false`, `_publicar:false`), que se oculta entero. Lo segundo lo hacía solo
  `sync-html.js`, que cubre 5 categorías: Android, iPhone, Consolas y Juegos no los limpiaba nadie y
  las páginas anunciaban 12 productos que la base daba por muertos (un Galaxy S26 a $20,999, una Xbox
  Series X sin link de compra). **Empareja leyendo el
  array del HTML**: por id y, si no coincide, por `linkML`/`linkAmz`, porque el id de la página no
  siempre es el de la base (en streaming la base usa `streaming-2` y la página `2`, así que sus 17
  pausas no ocultaban nada). Quita el producto de la lista cuando se queda **sin ninguna tienda**
  —no solo cuando están pausadas las dos—, porque desde la baja de Amazon casi nada tiene `linkAmz`
  y la tarjeta se quedaba sin precio ni botón. Además reescribe el contador del hero
  ("N modelos para comparar") con lo que de verdad se ve. Avisa si un producto pausado no aparece
  en su página en vez de fallar en silencio. Lo que inyecta: inyecta un `<script id="pausas">` y un bucle que, antes de
  render, oculta la plataforma pausada (pone su link y precio en null) y quita el producto si están pausadas
  ambas. El link no se borra, se reactiva poniendo la pausa en "Se muestra" en el artifact.
- `sync-enlaces-ml.mjs [--aplicar]` — **el botón de la página abre el enlace de la base** (25-dic-2026).
  `aplicar-productos.mjs` guardaba en la base el enlace nuevo pegado en el Centro y a la página solo le
  llevaba el precio, así que el botón seguía abriendo el viejo sin que nadie lo revisara (la corrida de
  precios solo abre los de la base). Corre antes de `sync-pausas.js` en los tres workflows de datos, y
  `check-site.js` **falla** si una página enseña un enlace de ML que no está en su categoría de la base.
  Un producto que en la base perdió el de ML y conserva el de Amazon pierde solo la tienda de ML.
- **Páginas de historial que se conservan (25-dic-2026).** `generar-paginas-producto.mjs` borra la página
  de un producto que deja de tener historial suficiente. Las de su lista `CONSERVADAS` no se borran: ya
  estaban indexadas, así que se escriben sin curva ni cifras viejas, con el precio de hoy solo si su enlace
  es el de la base, y con un botón a su categoría. Cuando el producto vuelve a cumplir, la página completa
  se escribe sola en la misma dirección.
- `extraer-artifact.js <archivo.html>` — pasa los datos de un artifact guardado a `merged-admin.json`. Además detecta
  bajadas de precio de Amazon capturadas con una versión del artifact que no las registraba (compara contra la base
  actual y escribe `_precioAmzAntes`/`_precioAmzFecha`). La base de comparación es `merged-admin.json` tal como está:
  no la confirmes (commit) hasta que el usuario termine de capturar precios, o se pierde la referencia.
- **Ofertas (`descuentos.json`)** — `_ofertas.js` es la lógica compartida de `generar-descuentos.js` (celulares),
  `generar-laptops-descuentos.js`, `generar-proteina-descuentos.js` y `generar-cafeteras-descuentos.js`. Hay oferta si
  `_precioMLAntes > precioML` (lo escribe `generar-admin.js` con cada reporte de ML) o si el precio de Amazon bajó:
  el artifact guarda `_precioAmzAntes` + `_precioAmzFecha` al capturar un `precioAmz` menor (anclado al precio más alto
  de la racha; si sube hasta el precio anterior se quita) y la oferta de Amazon vale 7 días (`DIAS_OFERTA_AMZ`, en
  `_ofertas.js` y en `admin-template.html`; cambiar en ambos). Requiere link con el tag y `pausaAmz` apagado. Gana la
  tienda con mayor %; cada oferta trae `plataforma` (`ml`|`amazon`), `precioOferta` y `link`.
  Todos los generadores filtran con `vendible()` de `_ofertas.js` (activo, no eliminado, sin `pausaML`,
  `estadoML` distinto de `no_encontrado`/`pausado`). Hasta nov-2026 la función existía pero no la
  llamaba ninguno —filtraban solo por `activo`—, así que un producto pausado en ML podía seguir
  anunciándose como oferta en el inicio. Al agregar un generador nuevo, usar `vendible(p)`, no `p.activo`. Los consumen la sección
  de ofertas del inicio, `/celulares/`, `/celulares/android/` y las 3 guías de celulares con `descuentos.json`.
- `generar-bajadas.js` — escribe `assets/data/bajadas.json` con TODOS los productos que bajaron de precio por
  categoría (bajada oficial de `_ofertas.js` + lo que ya anuncia cada `descuentos.json`, que tiene tope de 5–8).
  Corre en `precios-por-link.yml` tras las ofertas. `assets/js/price-drops.js` lo lee: pinta "↓ % · Bajó $ · Antes $"
  en la tarjeta y da el filtro "Bajó de precio" (chip sobre el listado, sección "Ofertas" en el panel, y en
  proteína/creatina su filtro propio). Solo muestra una bajada si id, nombre y precio actual coinciden con la página.
- `generar-ofertas.js [--dry-run]` — arma **`/ofertas/`**, la página que junta en una fila por
  categoría todo lo que bajó de precio en los últimos 30 días. Un producto entra si tiene bajada
  vigente en la base (`mejorBajada`, la misma que ya anuncia su categoría) o si el histórico de 30
  días lo pone al menos 3 % debajo del máximo del periodo; siempre con `vendible` + `publicado`,
  link de ML y precio, así que lo pausado o caído no aparece. Escribe el HTML **estático** de las
  tarjetas entre los marcadores `<!-- ofertas:resumen|indice|secciones|datos -->` (para buscadores)
  más un `<script type="application/json" id="of-data">` que lee `assets/js/cmx-ofertas.js`
  (selección de 2 a 3 productos *de la misma categoría*, comparativa, favoritos, índice lateral).
  También escribe `assets/data/historico/ofertas.json`: el histórico recortado a los productos de
  la página, con claves `"<categoria>:<id>"` porque los ids se repiten entre categorías; así la
  página baja un archivo y no los 24. Los productos con salto atípico en la serie se publican pero
  van al final de su fila: ese salto casi siempre es un cambio de la oferta de referencia del
  catálogo, no una rebaja. Tope de 8 tarjetas por categoría (`TOPE`); el resto se ve en la categoría.
  Desde el 26-dic-2026 usa la tarjeta «veredicto» y las dos secciones de arriba llevan **una oferta por
  categoría** y ningún videojuego salvo GTA (`variadas()`); en celular se abren 8 filas (`ABIERTAS`) y el resto con un botón.
  Corre en `precios-por-link.yml`. Los grupos del índice viven en el
  propio script: una categoría nueva de `categorias.js` entra sola en "Más categorías".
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
  —un 1 TB leído como 1 GB, dato de la base pendiente de arreglar—. Vale para las 24 categorías
  con `cmx-list`.
- **LAS DE HONOR VAN PRIMERO EN EL LISTADO (22-dic-2026, decisión de Alan).** Salvo en las páginas
  con `tarjeta: 'veredicto'` (Consolas, Celulares Android, iPhone, Tablets, Laptops, Televisiones, Streaming, Lentes inteligentes, Freidoras, Controles, Cafeteras, Juegos, Audífonos, Smartwatches, Bocinas, Refrigeradores, Lavadoras, Ollas, Salas, Pokémon, Microondas, Estufas, Teclados y mouse, Croquetas, Juguetes para perro, Ropa para perro, Suplementos para perro, Transportadoras, suplementos y bicis): ahí el orden es «Buen precio primero» y
  manda el precio (24-dic-2026). HONOR es la segunda
  tienda del sitio y sus fichas quedaban repartidas por el listado según lo completas que
  estuvieran, así que quien venía buscando una HONOR tenía que bajar a encontrarla. `sorted()` de
  `cmx-list.js` las sube, con `conHonor(p)`, que mira la oferta de HONOR en el producto (páginas
  planas) **y** en sus variantes (páginas de familias). Solo toca el orden **por defecto**: si la
  persona ordena por precio manda su orden, que ahí lo que importa es la cifra y no la tienda.
  `Array.sort` es estable, así que dentro de cada grupo se conserva el orden de `cfg.rank`. Vale
  para las 24 categorías con la plantilla; hoy se nota en tablets (5) y smartwatches (7).
- **El logo de HONOR es el oficial** (`assets/img/tiendas/honor.svg`). Hasta el 22-dic-2026 era un
  dibujo a mano con trazos y elipses que se veía torcido; ahora son los contornos del wordmark de
  la marca, con el `viewBox` recortado al dibujo (`0 0 14817 2807`, medido con `getBBox`, no a
  ojo): si sobra margen dentro del `viewBox`, el logo se encoge dentro de su hueco y vuelve a
  verse mal. Lo usan la caja de precio y el botón «Ver en HONOR» de la tarjeta.
- `sync-ofertas-cta.js [--check] [--dry-run]` — pone el acceso a `/ofertas/` en las 26 páginas del
  registro: el chip junto al contador (`cl-oflink`, primera pantalla, solo donde existe
  `<p class="cl-count" id="cl-count">`) y la banda verde al terminar el listado (`cl-ofcta`, dentro
  de `cl-below-main`; en las páginas que todavía no usan cmx-list va suelta antes de "Sigue
  explorando" con la clase `cl-ofcta--solo`). Donde está la plantilla, la banda trae además un botón
  que enciende el filtro "Bajó de precio" de esa misma página. Los textos salen de
  `scripts/_nombres.js` (singular/plural de cada categoría, compartido con `generar-ofertas.js`) y
  los estilos de `assets/css/cmx-site.css`, que cargan todas las páginas. Es idempotente y **no se
  edita a mano**: para cambiar el texto se cambia el script y se vuelve a correr. Los dos accesos
  mandan el evento GA4 `click_ofertas_cta` con `page_section` y `origen`
  (`listado_top` | `listado_banda`). Una categoría nueva entra sola: se registra en `categorias.js`
  y se corre esto una vez.
- `sync-amazon-cta.js [--check] [--dry-run]` — **el acceso a las guías de Amazon desde donde ya hay gente**
  (30-dic-2026). Las guías recibían 16 vistas en 28 días y, desde que los enlaces de Amazon viven solo en ellas,
  nadie llega a Amazon sin pasar antes por una. Escribe la banda `cl-amzcta` (entre marcadores, no editar a mano)
  en los listados y guías de `GRUPOS` de `_amazon-cta.js`; el chip de la primera pantalla lo escribe
  `sync-ofertas-cta.js`, así que **se corren los dos, en ese orden**. Son enlaces INTERNOS: sin precios ni enlaces
  de Amazon. Las guías se descubren solas; una guía sin ningún producto vivo deja de ofrecerse. Para una categoría
  nueva, agregar su grupo y sus páginas a `GRUPOS`. Evento `click_guia_amazon_cta` (`page_section`, `origen`, `destino`).
- `sync-site.js [--only=header,footer,related,head] [--check]` — escribe entre marcadores el encabezado
  (`cmx-header`, con el botón de favoritos si la página lo tiene), el breadcrumb (`cmx-bc`, solo en páginas que ya
  lo tenían en el menú; sale del JSON-LD), "Sigue explorando" (`cmx-related`) y el pie con aviso de afiliados
  (`cmx-footer`). **No editar esos bloques a mano**: se cambian en el script o en `assets/css/cmx-site.css`
  y se vuelve a correr. Una página nueva debe correrlo (y estar en `sitemap.xml`) o `check-site.js` falla.
  Las categorías del buscador (escritorio y panel móvil) viven en `js/categorias.js`.
  "Sigue explorando" cierra siempre con la tarjeta de **Ofertas** (`/ofertas/`), y el botón
  "Ofertas" del encabezado lleva a esa página (antes abría `/#ofertas`). En el inicio, el botón
  "Ver todas las ofertas" de la sección de bajadas también enlaza a `/ofertas/`.
- `sync-hub-counts.js [--check]` — números de producto en los hubs. Cuenta con el mismo criterio
  que las páginas (lo que conserva alguna tienda tras las pausas) y, en celulares, cuenta variantes,
  no familias. Corre después de `sync-pausas.js` en los dos workflows de datos.
- **Analítica (GA4 + Search Console, nov-2026).** `analitica.mjs [--dry-run] [--solo=ga4|gsc]` pregunta
  a la **GA4 Data API** y a la de **Search Console** y escribe `scripts/analitica.json`, que es lo que lee
  la sección Analítica del Centro. Corre en `analitica.yml` (**cada 6 horas**: 1:30, 7:30, 13:30 y 19:30 CDMX; la de
  las 7:30 sigue siendo media hora después de los precios) y **no en el navegador**: las dos APIs piden credencial de servidor y una página del artifact
  no puede guardarla sin exponerla. La credencial es una **cuenta de servicio de Google** en el secret
  `GOOGLE_SERVICE_ACCOUNT_JSON` (JSON tal cual o en base64; en la máquina, `scripts/.google-sa.json`,
  que está en `.gitignore`), con lectura en la propiedad de GA4 y en la de Search Console. **Sin
  dependencias a propósito**: el repo no tiene build step, así que el JWT se firma con `node:crypto`.
  La propiedad de GA4 se busca sola por el measurement id `G-9TKZ4ER13X` y el sitio de GSC por el
  dominio; `GA4_PROPERTY_ID` y `GSC_SITE` solo hacen falta si eso no acierta. Escribe dos periodos
  comparados contra el anterior (7 contra 7 y 28 contra 28), serie diaria de 56 días, páginas, fuentes,
  eventos, consultas, y un bloque `semana` ya resumido que es el que usará el Planificador como KPI.
  **Search Console cierra con ~3 días de retraso**, así que sus periodos terminan en hoy-3: si no, el
  último tramo siempre se vería cayendo. Clics a tienda = `affiliate_click_ml` + `click_ml` +
  `affiliate_click_amazon` + `affiliate_click_amz` **+ `affiliate_click_honor`** **+ `affiliate_click_temu`** (Temu entró el 25-dic-2026, mismo escalón; HONOR entró el
  24-dic-2026: su botón ya mandaba el evento desde dic-2026, pero aquí no se sumaba y el Centro no
  enseñaba ni un clic a HONOR; si el KPI sube ese día, es el escalón, no una mejora); es lo más cerca
  de una venta que vemos, porque la conversión ocurre ya dentro de la tienda. Va también por separado
  como `clicsHonor` y como «Clics a HONOR» en el Centro (métrica de metas y desglose de la tarjeta). `analitica-resumen.js` imprime en Markdown cómo le fue
  a la última corrida (lo usa el resumen del workflow). Si falta la credencial no se inventa ni un
  número: el Centro enseña los pasos exactos para conectarla.
  **Solo México (28-nov-2026, decisión de Alan):** todo GA4 (`countryId=MX`) y todo Search Console
  (`country=mex`) va filtrado al país dentro de `reporte()` y `consultaGSC()`, así que ninguna consulta
  nueva puede olvidarlo; EE. UU., China e India eran ~15% de las sesiones y solo ensuciaban.
  **Tablero filtrable:** `ga4.hechos` lleva las FILAS de 90 días (sesiones: fecha, canal, fuente,
  página de entrada, ciudad, estado, dispositivo; eventos: lo mismo sin dispositivo, más evento y
  página del evento — GA4 admite 9 dimensiones contando la del filtro de país) con los textos en
  diccionario compartido, y el Centro filtra y suma en el navegador como Looker Studio: filtros por
  clic, ventana ▾ tipo Excel, origen legible (ChatGPT, Bing…), categoría y tipo de página sacados de
  la página de entrada, mapa de México por ciudad/estado, explorador con columnas a elegir y
  «Copiar para Excel», y **metas** (colección `kpis` del almacenamiento del artifact: cifra por
  semana o mes CONCRETOS —`desde`/`hasta`, p. ej. «100 clics en enlaces de afiliado la semana del 23
  al 29 de nov», «10 usuarios de Bing»—, con curva acumulada contra el ritmo y proyección al cierre).
  **Analítica va en pestañas (30-dic-2026):** Resumen, De dónde llegan, Qué ven, Clics a tienda, Visitas una por una,
  Metas, En Google y Explorador (`AN_TABS`, `AF.tab`); solo se pinta la que se mira. El Resumen abre con cuatro cifras con su
  curva y «Lo que hay que saber» (`anHallazgos`), que compara sesiones y clics, nunca usuarios sumados. Un panel nuevo se
  agrega a su pestaña en `anPintarDash`. El Verificador enseña la última corrida de precios por enlace, no el reporte dormido.
  **Enlace de campaña (30-dic-2026).** Para lo que Alan publica a mano (una historia, un mensaje, la bio), la tarjeta «Enlace de campaña» de
  Redes arma el enlace con UTM y lo guarda en la colección `campanas`. `utm_medium` es siempre `social` (o `email`/`offline`): con
  `utm_medium=historia` GA4 lo manda a «Unassigned». El formato va en `utm_content` y el nombre en `utm_campaign`; solo páginas de comparalo.mx.
  `campanasGA4()` de `analitica.mjs` trae a `ga4.campanas` las sesiones y los clics a tienda por campaña (90 días, sin las automáticas de GA4
  entre paréntesis), y se ven en Analítica → De dónde llegan → Campañas y en la lista de la propia tarjeta.
  **Cifras de GA4, no sumas (28-nov-2026):** «Usuarios» es `activeUsers` (lo que enseña GA4), y como
  los usuarios no se pueden sumar fila por fila (salía ~15-20% arriba), `ga4.exactos` trae la cifra
  exacta de cada periodo con nombre —7/28 días y sus anteriores, 90 días, cada semana lunes-domingo y
  cada mes— en total y por canal, fuente, estado y dispositivo. Con ese rango y a lo más un filtro de
  esas dimensiones el Centro enseña la cifra de GA4 («dato de GA4»); si no, la suma por fila por el
  cociente exacto/suma del periodo («≈ estimado»). La serie diaria usa el cociente de cada día. GA4 no da coordenadas: salen de `scripts/_geo-mx.js` (ciudad+estado
  → lat/lon; lo que no está cae en el centro de su estado con borde punteado).
  **NADA DE PRUEBAS NUESTRAS EN LOS NÚMEROS (1 y 2-dic-2026), y es la lección cara.** Las páginas
  llevan dentro el GA4 de PRODUCCIÓN, así que cualquier revisión que abra el sitio y haga clic
  manda eventos de verdad a la propiedad, y GA4 ya no deja borrarlos. Pasó el 1-dic: una auditoría
  de los enlaces de afiliado abrió la copia local y dejó **434 clics a tienda falsos en un día**
  (más que todo un mes real). Dos capas, las dos hay que mantenerlas:
  · **Que no entren.** `scripts/sync-ga-local.js` deja en TODA página con GA4 una línea que apaga
  el medidor —el `ga-disable-<ID>` oficial, antes del `<script async>`— en `localhost`,
  `127.0.0.1`, `::1`, `*.local`, `*.test` y `file://`, y también cuando la revisión es del sitio
  **publicado**: ahí el host es comparalo.mx y lo que lo marca es `?bot=claude`, que desde el
  2-dic **se recuerda en `localStorage.cmx-bot`** de ese navegador (abrir una URL con él basta
  para toda la revisión; `?bot=off` lo quita). Acordarse de pegar un parámetro en cada URL no es
  una defensa: por eso el host y la marca pegajosa. `check-site.js` falla si una página carga
  gtag.js sin el interruptor, o con uno que no cubra el host o no recuerde la marca.
  Desde el 24-dic-2026 el navegador de la app de Claude se marca solo (por su user agent) y vale
  cualquier valor de la marca. Al EMULAR un celular el user agent cambia, así que igual:
  **Al revisar el sitio en vivo, abrir primero `https://comparalo.mx/?bot=claude`** (a tamaño
  normal, en una página HTML: `/robots.txt` no guarda nada) y **no escribir `cmx-bot` a mano**.
  · **Que no cuenten lo ya recogido.** Todas las consultas de `analitica.mjs` descartan
  `hostName` local al lado del filtro de país (`FILTRO_MX`), menos una: la tabla de eventos de
  `hechos` usa 8 dimensiones y con país + host serían 10, uno por encima del tope de GA4. Esa se
  limpia restando: `eventosLocales()` pide los mismos eventos **solo** del host local con seis
  dimensiones y `restarLocales()` los descuenta fila por fila. Lo descontado viaja en
  `hechos.excluidoLocal` (total, por evento, por fecha, hosts, ciudades y lo que no encontró fila)
  y el Centro lo **enseña** en «Pruebas locales descartadas»: una cifra corregida en silencio es
  la misma trampa al revés. `filtroBase()` cuenta los campos DISTINTOS de cada consulta, así que
  un filtro sobre una dimensión que ya se pide no gasta presupuesto.
  **Recorrido de cada visitante (`ga4.recorridos`, 2-dic-2026).** «¿Quién llegó, de dónde, por
  dónde pasó y a qué le dio clic?» no lo contesta ninguna cifra agregada, y la API de GA4 **no da
  identificador de usuario ni de sesión** (eso solo sale del export a BigQuery). Lo que sí da es
  `dateHourMinute`: el MINUTO de cada evento. Así que viajan las filas de **30 días** con minuto,
  fuente, ciudad, estado, dispositivo, evento y página (7 dimensiones + país + host = 9, el tope
  exacto; por eso ahí no caben el canal —se deduce de la fuente— ni la página de entrada —es la
  primera del recorrido—), y el Centro **reconstruye** la visita: agrupa por origen + ciudad +
  dispositivo y corta en cada `session_start` o tras 30 minutos sin nada, que es la regla de
  sesión de GA4. Por eso aquí `session_start` y `first_visit` sí viajan, aunque en `hechos` sean
  ruido: son el marcador de dónde empieza una visita. Se lee como «el martes 1 de dic: 30 visitas,
  26 de ChatGPT, 6 con clic a tienda», y cada tarjeta es una visita paso por paso con la hora, la
  ciudad, el dispositivo y las páginas. **No es una identidad**: dos personas del mismo origen,
  ciudad y dispositivo en el mismo minuto salen juntas (la tarjeta lo avisa con «≈N juntas») y una
  visita que cruza la medianoche sale partida. Los filtros del tablero se le aplican cuando la
  dimensión existe ahí (origen, fuente, ciudad, estado, dispositivo; entrada/categoría/tipo por la
  primera página; evento y página como «la visita pasó por ahí»); el canal no viaja y se dice.
  **Historial de visitantes desde BigQuery (30-dic-2026).** GA4 exporta a diario a BigQuery (proyecto `comparalo-analitica`, dataset `analytics_550716422`, sin facturación: $0 y las tablas caducan a los 60 días). `visitantes-bq.mjs` lo lee con la misma cuenta de servicio (roles «Usuario de trabajo» y «Visualizador de datos» de BigQuery) y escribe `scripts/visitantes.json`: un alias fijo por navegador («Culiacán 3»), sus sesiones reales, tiempo activo y el producto de cada clic. **No se commitea ni corre en Actions**: el repo es el sitio y esto es el recorrido de cada visitante; está en `.gitignore` junto con `scripts/.visitantes-alias.json`, el registro que mantiene fijo cada alias (si se borra, los alias se renumeran). Se genera en la máquina y se publica al lado del Centro como `visitantes.json`; sin él, la vista usa la aproximación de los recorridos y lo dice. Solo México y solo `hostname = comparalo.mx`. La tarea local «Centro · analítica al día» lo regenera y lo sube cuando BigQuery trae un día nuevo. La vista abre con «Avisos de precio pedidos»: producto, alias del visitante y qué pasó (dejó su correo, confirmó, lo quitó); el producto sale de `avisame_si_baja`, que solo lo manda el botón de la tarjeta.
  **Se actualiza sin republicar (28-nov-2026; cada 6 horas desde el 1-dic-2026):** la tarea
  programada local «Centro · analítica al día» (1:15, 7:15, 13:15 y 19:15 hora de la máquina,
  45 minutos después de cada corrida de `analitica.yml`) hace `git pull`, corre
  `node scripts/analitica-db.js <tmp>` —que parte el JSON en trozos de <256 KiB, el límite por
  documento de la base— y los sube con ArtifactData (`file_path`) a la colección `analitica` del
  Centro (`meta` + `p0…pN`). El Centro usa lo más nuevo por `generado` entre esa base y el
  `analitica.json` publicado a su lado (que sigue yendo en cada republicación, como respaldo).
  Corre solo con la app de Claude abierta; si estaba cerrada, corre al abrirla.
  **Por qué hace falta esa tarea, que es la pregunta que vuelve:** GitHub Actions puede
  escribir el repo, pero NO puede escribir dentro del artifact. La base del Centro y los
  archivos publicados a su lado solo se tocan con las herramientas Artifact/ArtifactData,
  que corren donde corre Claude, no en Actions. Así que el camino completo es: el workflow
  deja `analitica.json` en el repo cada 6 horas → la tarea local lo sube a la base del
  Centro → el Centro enseña lo más nuevo. Sin la app abierta, el repo sí se actualiza y el
  Centro se queda con la última cifra que recibió (lo dice en «Números al …» bajo los KPIs
  de la semana). El Centro nunca pide los datos a GitHub por su cuenta: la CSP del artifact
  bloquea las llamadas a dominios de fuera, que es lo mismo que obliga a `generar-miniaturas.mjs`.
- **Lo que el sitio sabe, escrito en la página (dic-2026).** Las tarjetas, los filtros y el
  gráfico de 30 días contestan preguntas que una IA no puede resumir: el gráfico solo se pide
  al hacer clic y los filtros son JS. Dos scripts escriben esas respuestas como TEXTO, entre
  marcadores y **sin editarse a mano**, y meten la misma pregunta en el `FAQPage` del JSON-LD:
  · `sync-respuestas.mjs [--categoria=a,b] [--texto] [--aplicar]` — «¿Cuánto cuesta una laptop
  en México?»: cuántas seguimos, de cuánto a cuánto, la mediana, qué característica cambia con
  el precio y las marcas con más modelos. Bloque `cmx-resp`. El mapa editorial de qué
  característica contar por categoría vive en `CLAVE`, en el propio script. Candados: la
  característica se nombra solo si está en ≥60% del catálogo y si el tercio barato y el caro no
  dicen lo mismo; en las claves numéricas, **más es más**, así que un tercio caro con MENOS que
  el barato no se publica (en gravel salía «más caro, 12 velocidades», cierto y aun así se lee
  como un error); las de sí-o-no se cuentan en prosa, nunca como «domina No … domina Sí».
  · `sync-historico-texto.mjs` — «¿Cuándo bajan de precio las laptops?», con la ventana
  comparable del histórico (solo los días de fuente `link`). Bloque `cmx-histxt`.
  Los dos corren en `precios-por-link.yml` **antes** de `sync-verificado.mjs`, que es quien mira
  el diff. Comparten `_articulos.js` (el artículo de cada categoría: «las bicis», no «los
  bicis» — adivinar el género por la terminación falla en cuatro de 29) y `_faq-ld.js` (meter o
  quitar una pregunta del `FAQPage`; solo toca páginas que YA tienen uno, y descarta el cambio
  si el JSON no parsea: un JSON-LD roto se lleva por delante el Article y el BreadcrumbList).
- `generar-tiendas.mjs [--dry-run]` — escribe `/tiendas/`, `/tiendas/{mercado-libre,temu,honor,xiaomi,amazon}/`,
  `/precios/` (portada del historial) y dos bloques del inicio entre marcadores: `cmx-tiendas` (la franja de
  tiendas) y `cmx-ejemplo` (la curva real). **No se editan a mano**: se cambia el script. Las cuentas salen de
  las páginas de hoy; corre en `precios-por-link.yml` antes de `sync-site.js`. Sin enlaces de afiliado, y
  Amazon sin precios. Una tienda nueva se agrega ahí, en `FOOT_TIENDAS` de `sync-site.js` y en
  `js/categorias.js`. Eventos: `tiendas_clic`, `home_tienda`, `home_herramienta`.
- `check-site.js` — validaciones del sitio (ver abajo).

## La bandeja de productos nuevos (el alta por API, nov-2026)

El flujo completo, de la API al sitio:

1. **Buscar.** En el Gestor del Centro, el botón «🔎 Buscar catálogo en API de Mercado Libre» abre
   el workflow `descubrir-catalogo.yml` (manual; el campo de categoría acepta `todas`, una clave
   o varias con coma, más fuente y tope). El Centro es un artifact: no puede guardar credenciales
   ni llamar a ML desde el navegador, por eso la búsqueda corre en Actions o en la máquina
   (`node scripts/descubrir-catalogo.mjs --todas --aplicar`, o `--categoria=proteina`).
2. **Revisar.** En el Gestor, estado **«Nuevos sin publicar (bandeja)»** (más «pendientes de
   enlace» y «pendientes de validación»): otra tabla, con imagen, marca, características, ID de
   catálogo, estado y enlace. **Primero se elige la categoría**: sin ella sale un resumen con una
   fila por categoría (pendientes, se venden hoy, falta enlace, requieren atención, quitados
   aquí) y un botón «Trabajar». Los datos salen de `scripts/centro-bandeja/<clave>.json`, que
   publica `generar-centro.js` al lado del Centro **como `bandeja-<clave>.json`** y se pide con
   `fetch` solo el de la categoría elegida. Las miniaturas son las de siempre (`generar-miniaturas.mjs`, clave
   `bandeja:<MLM…>`), porque la CSP del artifact bloquea toda imagen externa.
3. **Completar.** El enlace de afiliado se pega en la pestaña **Identificación** (es lo primero
   que uno quiere hacer al abrir la ficha) o en **Enlace y publicación**, que además trae el de
   Amazon, la corrección de características y la lista de validaciones. «Publicar producto» está
   **deshabilitado** hasta que pasen todas. Lo capturado vive en la colección `bandeja` del
   almacenamiento del Centro, nunca en el repo.
4. **Dar de alta, varios de una vez.** Cada fila tiene casilla y la cabecera marca todo lo que se
   ve. Con algo marcado aparecen **Dar de alta** y **Eliminar**: el alta mete en la cola de
   publicación solo lo que pasa las validaciones y dice en un aviso cuántos quedaron fuera y por
   qué («3 dados de alta · 2 sin enlace»).
5. **Publicar.** «Copiar para publicar» copia el JSON; se pega en el workflow
   **`publicar-nuevos.yml`** y ahí corre todo: abre cada enlace, saca el precio, escribe el
   producto en la base y su tarjeta en la página, y hace commit. En la máquina es lo mismo con
   `node scripts/aplicar-nuevos.mjs cambios.json --aplicar`. Nada se publica solo al pegar el enlace.

**Nada se queda fuera en silencio (30-nov-2026).** Alan marcó 19 omega 3 con enlace, dio
«Dar de alta», copió y solo se publicaron 13: a 6 les faltaba `porciones` (la obligatoria de la
categoría), y el único aviso era un toast que se va solo. La API da `porciones` en ~55% de omega 3,
47% de vitamina D y 51% de complejo B, así que la pérdida era de todos los días y en todas las
categorías. Ahora: «Dar de alta» deja un **aviso fijo** con la lista de los que no entraron y por
qué (con «Marcar solo estos»), la barra pinta un chip rojo **«N marcados que NO van»**, y «Copiar
para publicar» dice «Copiados 13 de 19 marcados» cuando copia de menos. Y cuando lo único que
falta es una característica, el botón **«Dar de alta de todos modos»** los manda con `forzar:true`
en el JSON; `aplicar-nuevos.mjs` publica esos con la característica vacía —lo que esas páginas ya
hacen con las fichas incompletas— y lo dice en el resumen. `forzar` **solo** se salta las
obligatorias: sin enlace, sin ID, sin familia o sin precio no se publica nunca.

**Ver y arreglar lo que le falta una característica (30-nov-2026).** La columna «Características» de la bandeja llevaba escritas a mano cuatro claves de suplementos, así que en laptops o televisiones decía «—» aunque la ficha viniera llena, y nunca decía qué falta. Ahora sale de las `especs` de la propia categoría y pinta en rojo **«⚠ falta porciones»**, y la barra tiene el chip **«⚠ Falta característica N»** (el filtro existía solo dentro del desplegable, que es donde no se ve). En la pestaña Características, debajo de cada obligatoria vacía, `banPistas()` cita las frases de la ficha de ML donde aparece esa palabra —atributos crudos, bullets y descripción— para no tener que abrir la publicación: el Kion de omega 3 no trae el atributo «Cantidad de porciones», pero su descripción dice «SOFTGELS … MINI: 30 porciones». También busca con los SINÓNIMOS de la clave, porque ML guarda el mismo hecho con otro nombre según el vendedor: el GNC Fish Oil no trae «Cantidad de porciones» pero sí «Unidades por envase: 360». Y cuando falta una obligatoria, la lista completa de atributos de la API se abre sola (un `<details>` cerrado no se abre nunca). Cubre el 64% de los huecos. **Los sinónimos amplian la cita, nunca el mapeo**: de 42 fichas de suplementos que traen los dos atributos, 11 NO coinciden —una porción puede ser 2 o 3 cápsulas, así que 120 unidades son 60 porciones—, o sea que copiar unidades a porciones se equivocaría en 1 de cada 4. **Solo cita, no rellena**: se probó extraer el número pegado a la palabra y acertaba a medias («Peso de la porción: 1.2 g» → 1.2), y un botón que mete el dato equivocado de un clic es peor que teclearlo. Lo que se escribe a mano ahí vale como válido y desbloquea la publicación sin forzar nada.

**«Unidades por envase» NO es «porciones», y está medido (1-dic-2026).** La pregunta vuelve sola al ver una ficha de ML: si la API trae `UNITS_PER_PACKAGE: 90`, ¿por qué no se copia a `porciones` y deja de frenar? Porque no es el mismo dato. De **260** fichas de suplementos de formato cápsula/tableta que traen los DOS atributos, **98 no coinciden** (u=60/p=720, u=1/p=150, u=500/p=250, u=360/p=180): una porción puede ser 2 o 3 cápsulas, y a veces el vendedor cuenta envases. Restringir a formato cápsula no ayudó: 62% de acierto. Y `porciones` es lo que alimenta el **costo por porción** y el costo por gramo de omega 3 de la página —el argumento de compra—, así que equivocarlo en 4 de cada 10 es peor que dejarlo vacío. Lo que sí se hace: enseñar «Unidades por envase: 90» como PISTA junto al campo. No volver a proponer el mapeo.

**Completar características en bloque.** El botón de la bandeja (aparece cuando hay alguna ficha con hueco) pone hasta 40 fichas en el panel, cada una con su pista de ML al lado y un campo, y se teclean de corrido; lo que se deja vacío sigue pendiente. Es el gemelo de «Pegar enlaces en bloque» para el otro cuello de botella del alta: en los suplementos son ~70 productos por categoría, y abrirlos de uno en uno era el paso que mataba el alta. Se guarda en la colección `bandeja` del Centro, igual que una edición de ficha.

**Un producto no publicado no se va de la bandeja.** `aplicar-nuevos.mjs` pone `estado:'publicado'` solo en el que publicó, y `generar-centro.js` manda al Centro únicamente los pendientes (los publicados pasan a contarse en el chip «✓ N ya en publicados»). Así que lo que se quedó fuera por una característica sigue ahí, en «Nuevos sin publicar», hasta que se complete o se elimine a mano.

**UN ENLACE SOLO PUEDE SER DE UN PRODUCTO (21-dic-2026).** Al pegar enlaces en bloque es fácil
que dos fichas acaben con el MISMO `meli.la`: una línea mal alineada al pegar de Excel y ya está.
Entonces una de las dos lleva al producto equivocado, `aplicar-nuevos.mjs` lo descubre al abrir el
enlace (`resolverAfiliado()` comprueba que abra ESE ID de catálogo) y la rechaza — pero eso se ve
media hora después, en el resumen del workflow, y no dice cuál de las dos es la buena. Por eso el
Centro lo detecta antes: `banIndiceLinks()` indexa por `linkML` todo lo capturado y
`banLinkRepetido()` dice con qué otra ficha choca. Se ve en cuatro sitios —el chip rojo
**«⚠ Enlace repetido»** en la fila, el filtro **«Nuevos · con el enlace de otra ficha»** y su chip
en la barra, una validación en la pestaña «Enlace y publicación», y la anotación `⚠ REPETIDO con
MLM…` dentro de «Pegar enlaces en bloque»— y **bloquea «Dar de alta»**, así que una ficha repetida
no entra en la cola ni viaja en «Copiar para publicar». Se arregla en el mismo cuadro de pegado:
pegar el bueno encima, o escribir un **`-`** en lugar del enlace para quitarlo (dejar la línea en
blanco NO lo borra: eso es «todavía no lo tengo», y borrar por omisión le costaría los enlaces a
quien pega media lista). Encontrado así: de 12,383 fichas capturadas, 635 con enlace, exactamente
**2 enlaces repetidos y 4 fichas**, las cuatro en celulares_android — `meli.la/1GMSHG2` en
`MLM22322431` (Huawei Nova 10 Pro) y `MLM62631456` (Pixel 10), y `meli.la/1mC4Zqk` en
`MLM52050903` (Z Fold7) y `MLM58366169` (Oppo Reno 14).

**Eliminar es en dos pasos, sin `confirm()`**: el artifact corre en un iframe de caja de arena,
donde `confirm()` no abre nada y devuelve `false` — por eso el botón Eliminar no hacía nada
(26-nov-2026). Ahora el primer clic lo pone en «¿Seguro?» y el segundo lo quita de la bandeja.
Quitar de la bandeja no toca la base ni ningún producto publicado.

**Obligatorias contra recomendadas.** `obligatorias` bloquea la publicación; `recomendadas` solo
avisa. Solo se ponen como obligatorias las que la API suele dar: `proteinaPorPorcion` pasó a
recomendada porque la API no la da en NINGÚN producto, así que exigirla convertía dar de alta 150
fichas en 150 capturas a mano. Si se publica sin ella entra como `null` —lo que esa página ya hace
con las fichas incompletas—, nunca deducida del nombre comercial.

**Las dos fuentes de candidatos, y por qué importa la diferencia (26-nov-2026).** Alan abrió 10
fichas de la bandeja y 8 decían «no está disponible por el momento». La causa: `status:"active"`
del catálogo dice que la FICHA existe, no que alguien lo venda.

Se buscó un dato que lo delatara y **no existe con nuestro acceso**, probado por cuatro caminos:
`/products/{id}/items` responde 403; `buy_box_winner` viene `null` **hasta para el nº1 en ventas**,
con token de usuario y de aplicación; ningún campo de `/products/{id}` separa 21 catálogos
pausados de 199 vivos (status, tags, quality_type, ttr, last_updated y date_created se solapan —
«ficha movida hace menos de 30 días» acierta el 95% cuando la tasa base ya era del 90%, o sea
nada); y la ficha pública `/p/MLM…` contesta con el muro antibots de ML, también desde un
navegador de verdad (captcha). Así que **no se puede filtrar al buscar ni revisar después**: las
dos ideas necesitan el mismo dato que no tenemos.

**No existe la «pasada de comprobación» en GitHub, y es la pregunta que más veces ha vuelto.**
La revisión de precios funciona porque abre el **enlace de afiliado** (`meli.la`), que lleva a la
página del perfil de afiliado con la tarjeta del producto — no a la ficha de ML. Para un producto
de la bandeja no hay enlace que abrir, y todo lo demás está cerrado: `/items/{id}` también
responde 403, y `/quotations`, `/offers`, `/sellers`, `/prices` o no existen o dan 500. Por eso
`--fuente=ranking` es la única forma de que la bandeja traiga SOLO vendibles, y el botón
**«Dejar solo los que se venden»** del Centro deja la bandeja con eso y nada más.

Lo que sí hay es **el ranking de más vendidos**, `/highlights/MLM/category/{id}` (200): un
producto que está ahí se está vendiendo. De los 21 pausados conocidos, **0** aparecen en él. Por
eso `descubrir-catalogo.mjs` tiene `--fuente`:
· `ranking` — solo los más vendidos de las `categoriasML` de la categoría. Seguros, pero **~20
por categoría de ML** (en proteína dieron 3 que no teníamos). Se guardan con `seVende:true` y el
Centro los marca **«↑ se vende hoy»**, con su propio filtro «Nuevos · se venden hoy».
· `busqueda` — `/products/search`, cientos de candidatos sin saber si se venden.
· `ambas` (por defecto) — las dos, con el ranking **primero** en la bandeja.
El orden de los de búsqueda es ahora su posición en los resultados, no cuántos atributos traen:
ordenar por atributos no tenía nada que ver con venderse, y por eso los primeros de la bandeja
salían muertos.

**El paso «comprobar» es manual, y no hay manera de que no lo sea** (26-nov-2026, decisión de
Alan tras encontrar 8 pausados de cada 10). Lo que se hizo es que cueste un clic: cada fila de la
bandeja lleva **Abrir ↗** (la ficha en ML), **✓ Sí** y **✗ No**. El ✗ saca el producto de la
bandeja para siempre —una búsqueda futura no lo vuelve a traer, porque `fundir()` respeta el
estado `eliminado`— y el ✓ lo deja marcado como comprobado (`revisado:'ok'` en el almacenamiento
del Centro). Los del ranking cuentan como comprobados de entrada. Filtros: **«Por comprobar en
ML»** y **«✓ Comprobados»**. Así el orden de trabajo es: comprobar en bloque primero (barato,
un vistazo por ficha) y pegar enlaces solo en los que sobreviven, en vez de ir alternando las dos
cosas producto por producto.

**El camino sin revisar a mano (26-nov-2026).** Comprobar abriendo fichas una por una sigue
disponible, pero no hace falta: el enlace de afiliado SÍ se puede abrir por programa —es lo que
hace la corrida de precios a diario— así que la publicación hace de comprobación. En el Centro,
**«Pegar enlaces en bloque»** acepta una línea por producto (ID y enlace en cualquier orden,
pegado de Excel tal cual) y los reparte por la bandeja. Después, al publicar,
`aplicar-nuevos.mjs` abre cada enlace y:
· da precio → publica el producto;
· está **pausada** o **no da precio** → el producto **sale solo de la bandeja**
(`estado:'eliminado'` + `_motivoBaja`), que es la comprobación hecha sin un clic de más;
· el enlace abre **otro** producto, o falla la red → NO da de baja nada: eso es un problema del
enlace, no del producto, y se reporta para revisarlo.
Las bajas se escriben aunque no se publique ni un producto, para no tener que volver a abrir los
mismos enlaces muertos.

Una categoría entra al descubrimiento agregándole un bloque `descubrir` en `categorias.js`
(términos, `categoriasML` para el ranking, dominios, clase, mapa de atributos → `especs`,
`tipos`, `valores`, obligatorias, recomendadas, y opcionalmente `firma` para el aviso de posible
duplicado). El workflow `descubrir-catalogo.yml` ya NO lleva lista de categorías: su campo
`categoria` es texto y acepta `todas`, una clave o varias con coma (GitHub admite 20 opciones de
`choice` como máximo y el registro ya tiene 26); `publicar-nuevos.yml` nunca llevó lista, la
categoría viaja dentro del JSON pegado.

**EL DESCUBRIMIENTO CUBRE 26 CATEGORÍAS (27-nov-2026).** Después del piloto (Proteína) y de
iPhone se declararon las 24 que faltaban de una sola vez, midiendo la API categoría por categoría
en vez de suponer: dominio real de cada una, categoría de ML cuyo ranking responde, y qué
atributos trae con qué cobertura. Lo que se aprendió al hacerlo, y que vale para la siguiente:

- **El filtro de dominio es el que hace el trabajo**, y los accesorios siempre tienen dominio
  propio. Buscar «roku» devuelve 20 controles remotos de 61 resultados, «laptop» devuelve
  maletines y bases, «freidora de aire» devuelve 25 libros de recetas de 100 resultados, y
  «playstation 5» devuelve 71 videojuegos de 77 — para consolas los términos tienen que decir
  «consola …» y el dominio `MLM-GAME_CONSOLES`.
- **Un dominio compartido se separa con `clase`, no con términos.** Montaña y gravel/ruta son las
  dos `MLM-BICYCLES` (las separa `BICYCLE_TYPE`), y los cinco suplementos son todos
  `MLM-SUPPLEMENTS` (los separa `MAIN_SUPPLEMENT`/`SUPPLEMENT_CLASS`/`TRADE_NAME`/`LINE`).
  **`INGREDIENTS` no entra en ese filtro**: una proteína lleva creatina entre sus ingredientes y
  un multivitamínico lleva magnesio, así que con él la primera corrida metió tres proteínas en la
  bandeja de creatina.
- **`tipos` y `valores`, los dos campos nuevos del bloque.** `tipos` dice cómo se guarda cada
  clave (`'texto' | 'numero' | 'gramos' | 'gramosTexto' | 'bool' | 'slug' | 'watts' |
  'wattsTexto'`) porque la MISMA clave se guarda distinto según la página: `pantalla` es el número
  6.3 en celulares y el texto '15.6 "' en laptops, `contenidoGramos` es 450 en proteína y "450 g"
  en creatina. Los tipos con unidad además normalizan, porque la API mezcla «1.4 kW» con «1400 W»
  y «2.27 kg» con «450 g» en el mismo atributo — leer el número a secas dejaba un microondas de
  1.1 W. `valores` es el vocabulario CERRADO de una clave que la página usa para filtrar
  (`{ valor de ML normalizado → valor del sitio }`): lo que no está en la tabla **no se escribe**.
  Es a propósito, y es la regla de fondo: **cuando la API habla otro idioma que el filtro de la
  página, el dato se deja vacío** (sale en rojo en el Centro y se llena al publicar) en vez de
  escribir el valor de ML. Un audífono con `formato:"Diadema"` donde el filtro conoce
  In-ear/On-ear/Over-ear no queda informado, queda escondido de su propia lista. Por eso no se
  mapean `tipo` ni `panel` en freidoras, `tipo` en cafeteras y bicis, `generacion` y
  `formatoJuegos` en consolas, ni `autonomia` en bicis eléctricas (la API la da en HORAS y la
  página la enseña en KILÓMETROS; convertirla sería inventarse la velocidad media).
- **`especsPlanas`** marca las cinco categorías que no guardan un objeto `especs` en la base sino
  CAMPOS del producto (microondas, refrigeradores, lavadoras, ollas, televisiones), para que
  `aplicar-nuevos.mjs` escriba el producto nuevo con la forma que ya tiene su categoría. Un
  `mapa` puede además mandar un atributo a VARIAS claves (`TOTAL_CAPACITY: ['capacidadTotal',
  'capacidadL']`, el mismo dato como texto y como número, que es como ya está refrigeradores).
- **Android ENTRA, con su propia regla de alta** (dic-2026; antes estaba fuera porque su
  variante es (capacidad, RAM) con campos `storage`/`ram` y iPhone guarda `almacenamientoGB`).
  Hoy tiene `altaVarianteAndroid()` y, a diferencia de iPhone, **crea la familia sola** con
  `crearFamiliaAndroid()` + `agregarFamilias()`: en Android la API sí da lo que una familia
  pinta. Los nombres de atributo que lee `camposFamiliaAndroid()` son los de ML **en castellano**
  («Modelo del procesador», «Con NFC», «Capacidad de la batería»), no las claves inglesas.
  **Y `normalizarModelo()` borra el «5G»**, así que «A16» y «A16 5G» son el mismo nombre para
  `resolverFamilia()`. Eso es lo que salva el caso del 22-dic-2026: con las dos familias
  escritas, el alta NO adivina, responde `ambigua: dime cuál con modeloBase`, y se publica
  pasando `modeloBase` en el JSON. Con una sola familia habría metido el 5G dentro del 4G sin
  decir nada.
- Cobertura de atributos, por si hay que decidir qué exigir: televisiones es la mejor de todas
  (pulgadas 138 de 140 activos, resolución 116, panel 112), laptops y lavadoras van bien (RAM 74
  de 76, capacidad 57 de 62), y los suplementos son los peores — los datos por porción (EPA, DHA,
  mg de magnesio, las B, UI de vitamina D) viven en texto libre y se escriben a mano, igual que
  `proteinaPorPorcion`.

**iPhone: lo que cambia por ser una página de familias** (27-nov-2026). El circuito es el mismo
—buscar, revisar, pegar enlace, publicar— pero con dos diferencias que vienen de que el array de
`/celulares/iphone/` guarda modelos con variantes dentro, no una tarjeta por producto:

- **El duplicado es «mismo modelo, misma capacidad», no el `mlId`.** Mercado Libre tiene varias
  fichas de catálogo del MISMO teléfono (la normal, la «sólo eSIM», la del distribuidor), cada una
  con su propio MLM, así que comparar solo el `mlId` dejaba la bandeja con 300 iPhones de los que
  9 de cada 10 eran el iPhone 17 Pro 256 GB que ya está publicado con otro número. Lo que
  identifica el teléfono en esta página es (familia, capacidad): `descubrir-catalogo.mjs` arma ese
  par con `_familias-alta.js`, lo compara contra la página **y** contra la base, y lo repetido va
  a `duplicados` con motivo `modelo+capacidad`. Medido el 27-nov-2026: de 306 iPhones de catálogo
  relevantes, 79 eran capacidades ya cubiertas. Lo que sí entra a la bandeja son los huecos reales
  (17 pares familia+capacidad que faltaban) y los modelos que el sitio no cubre.
- **Un producto sin familia no se puede publicar, y se ve desde el Centro.** Cada ficha de la
  bandeja lleva `_familia` (el `modeloBase` donde entraría) o `null` con el motivo; el Centro lo
  enseña como una validación más, así que un iPhone 15 Pro —que no tiene familia escrita— no se
  manda al workflow para que lo rechace allá. De los 225 guardados, 109 tienen familia y 116
  piden que se escriba antes la ficha del modelo (iPhone 16 Pro, 15, 15 Pro, 15 Pro Max,
  16 Pro Max, iPhone 18 no-Pro, iPhone Air 2).
- Varias fichas pueden apuntar al mismo hueco; se guardan todas a propósito, para poder elegir.
  Al publicar una, las hermanas quedan rechazadas con un motivo claro y la siguiente búsqueda ya
  las cuenta como `modelo+capacidad`.
- Qué da la API de un iPhone (63 catálogos activos, 26-nov-2026): `MODEL` 100 %,
  `INTERNAL_MEMORY` 98 %, `DISPLAY_SIZE` 96 %, cámara 90 %, `PROCESSOR_MODEL` 92 % en los viejos
  pero 5 de 8 en los nuevos, `DISPLAY_REFRESH_RATE` 0 %. Y **no se mapean `usb` ni `zoom`**: en
  esta página son números editoriales (versión de USB, aumento del tele), no lo que da la API
  («USB-C»), así que volcarlos pintaría basura.

**EL ALTA DE HONOR SÍ CREA FAMILIAS DE ANDROID, CON LA FICHA OFICIAL (22-dic-2026).**
`aplicar-honor.mjs` se negaba a crear la familia de un celular «porque el feed de Awin no trae
chip, pantalla ni cámara», y con eso los 54 celulares de la tienda HONOR llevaban semanas sin
poder publicarse: **ninguno** de sus 31 modelos existía como familia en la página —los HONOR que
hay vinieron de Mercado Libre y son otros (X7d, X9d, Magic 8 lite, 600 5G)—. Lo que no tenía esos
datos era el FEED; la **ficha oficial de honor.com los trae todos**, así que la familia se crea
con ella y solo con ella (`camposFamiliaDeFicha` de `_honor-ficha.js` → `crearFamiliaAndroid`,
cuya batería y NFC se le entregan con los nombres de atributo de ML, que es su idioma). Si la
ficha tampoco da **ni chip ni pantalla**, se reporta para escribirla a mano: esa es la regla de
siempre, porque una familia creada de oficio medio vacía la pinta la página igual que a las
curadas. La familia nace **con sus variantes dentro y se escribe de una sola vez**
(`agregarFamilias`): con dos escrituras el simulacro mentiría siempre, porque la segunda fallaría
al no haberse escrito la primera. Dos fichas del mismo (capacidad, RAM) son dos COLORES del mismo
teléfono y la variante es una sola: entra la primera y la otra se reporta. El `nombre` lleva la
marca en MAYÚSCULAS («HONOR 600 Pro») porque el feed la trae en minúsculas y el listado la
enseñaba junto a «Honor X7d». Una familia **ambigua** no la decide el alta: sigue pidiendo
`modeloBase`.

«**Magic8 Lite**» y «**Magic 8 lite**» son el mismo teléfono (22-dic-2026). `normalizarModelo()`
separa ahora letra de cifra en los dos sentidos, porque ese espacio no significa nada y cada
fuente lo pone donde quiere: sin eso el alta de HONOR iba a crear una familia que YA estaba. No
afloja la comparación exacta —«16e» sigue siendo «16 e» y no cae en «16»— y lo único que destapó
en las 151 familias de Android es un duplicado real pendiente de fusionar:
`samsung-galaxy-z-flip-8` y `samsung-galaxy-z-flip8` son el mismo modelo (ahora sale «ambigua»,
que es lo seguro: no se publica nada mal).

**UN PRODUCTO AGOTADO NO SE PUBLICA, Y HAY QUE MIRARLO ANTES (22-dic-2026).** El `estado` de la
oferta en `bandeja-honor.json` es `sin_verificar`: lo escribe el feed y no dice si hoy se vende.
De los 54 celulares de HONOR, al abrir su enlace con `resolverHonor()` resultaron **7 con stock**,
29 agotados y 18 cuya ficha ya no publica JSON-LD de oferta (descatalogados). Publicar los 54
habría metido 47 tarjetas que nadie puede comprar y que `precios-honor.mjs` iba a esconder sola
dos corridas después. Antes de un alta de HONOR en bloque: abrir los enlaces, publicar lo vivo y
dejar lo demás en la bandeja, de donde vuelve cuando regrese el stock. Lo medido se guarda ahí
(`oferta.estado` + `_stockFecha`), así que el panel no vuelve a prometer lo que no hay. Y lo
publicado **sale del panel**: `aplicar-honor.mjs` no marcaba nada y `generar-centro.js` mandaba la
bandeja entera, así que un producto ya publicado seguía ofreciéndose y lo único que lo frenaba era
el candado del EAN duplicado, media hora después y en el resumen de un workflow; ahora lleva
`estado:'publicado'` y el Centro lo cuenta aparte.

**UNA FAMILIA DE ANDROID NO ES UN NOMBRE, ES UN TELÉFONO (22-dic-2026).** `/celulares/android/`
tenía el mismo teléfono en dos familias, dos veces, y la API lo zanjó: `oppo-reno14` y
`oppo-reno14-5g` eran los dos *Línea Reno / Modelo Reno14*, 5G, Dimensity 8350, 6.59" y 512/12
(se quedó `MLM74343693`); `samsung-a16` y `samsung-a16-5g` eran los dos *Modelo A16*, `SM-A165M`
y **red 4G** — el «5G» del sitio no lo respaldaba ninguna ficha, y la guía de menos de $5,000 le
dedicaba una sección entera a ese teléfono como «la opción 5G más accesible». Al fusionar, la
variante que sale **no se borra de la base**: en una página de familias es una variante, así que
queda oculta con `_motivoBaja` y `_bajaFecha`, conservando `mlId`, precio e imagen.
El A16 5G de verdad es **`MLM62494613`** (Exynos 1330, red 5G, 6.6"); su familia se escribió el
mismo día con `crearFamiliaAndroid()` y nace con `variantes: []`, que **la página no pinta** (una
familia sin nada que comprar no sale en el listado). Se llena al publicar esa ficha desde la
bandeja **con `modeloBase: 'samsung-a16-5g'` en el JSON**, por lo del «5G» que se normaliza.
Antes de fusionar dos familias, preguntarle a `/products/{id}` por las dos: el nombre que les
pusimos no es prueba de nada.
El 22-dic-2026 cayó la tercera, el **Galaxy Z Flip 8**, y la destapó el arreglo de
`normalizarModelo`: `samsung-galaxy-z-flip-8` y `samsung-galaxy-z-flip8` eran tres fichas de ML
del MISMO `SM-F776B` —Exynos 2600, 6.9", 512/12— en Rosa, Crema y Grafito, y la página las
pintaba como dos teléfonos. Se quedó **`MLM73200227`** (Grafito, $21,999, el más barato de los
tres y los tres vivos), con los tres colores en `colores` y la imagen de ESE anuncio. Lo que
enseña el caso: **una capacidad imposible es señal de duplicado**. La ficha de Crema publica en
ML «Memoria interna 12 GB / Memoria RAM 512 GB— al revés—, y nuestra base lo había copiado tal
cual, así que el listado ofrecía un Flip8 de 12 GB de almacenamiento que no existe y que caía en
el filtro «Hasta 64 GB». No se corrigió el dato: esa ficha sale, y el valor queda como estaba
con su `_motivoBaja` para que se entienda de dónde venía.

## El panel: Centro de Control (decisión del 25-nov-2026)

**Toda la gestión de productos vive en el Centro de Control. El gestor queda fuera.** Lo decidió
Alan: un solo panel que controla todo, no dos que se pisan. Así que **nunca lo mandes al gestor**
—ni a abrirlo, ni a capturar ahí, ni a guardar y extraer— y cuando algo tenga que verse o tocarse
en un panel, el panel es el Centro.

| | Artifact | Se publica desde | Qué es hoy |
|---|---|---|---|
| **Centro de Control** | https://claude.ai/artifact/ECZ49Kif8wHJMpZa878g41 | `scripts/centro-control.html` + `scripts/centro-datos.json` publicado al lado **como `datos.json`** | **el panel**. Lee `datos.json` y escribe en su propia base de artifact (capacidades `db` y `user`): correcciones de `especs`, tareas y objetivos |
| Gestión Productos (gestor) | https://claude.ai/artifact/BTt8aRBCUZQNWvGAS81rTt | `scripts/admin-artifact.html` (desde `admin-template.html` con `generar-admin.js`) | **retirado como panel.** Se sigue generando y no se ha borrado, pero no se le manda a Alan |

Republicar el Centro: `node scripts/generar-centro.js` y publicar `scripts/centro-control.html`
con `files: {"datos.json": "scripts/centro-datos.json", "imagenes.json": "scripts/centro-imagenes/indice.json",
"analitica.json": "scripts/analitica.json", "bandeja-ids.json": "scripts/centro-bandeja-ids.json"}`
sobre esa URL, **más un archivo por categoría de la
bandeja**: cada `scripts/centro-bandeja/<clave>.json` va como `bandeja-<clave>.json` (31 hoy; el
propio `generar-centro.js` lo recuerda al terminar). **Las cuatro fijas van siempre**: un publish
que solo mande `datos.json` conserva el
`imagenes.json` anterior (lo que no se nombra no se toca), así que las altas recientes saldrían sin
foto hasta la siguiente corrida de `generar-miniaturas.mjs`. `bandeja.json` —el de todas juntas—
**ya no existe**: se partió el 9-dic-2026 porque eran 6.5 MB que el Centro se bajaba enteros al
entrar a la bandeja aunque fueras a trabajar una sola categoría, y con la búsqueda ampliada se
iba a ~20 MB. Con «Todas las categorías» el Gestor enseña un resumen —las cuentas salen del
índice que `datos.json` ya trae en `bandeja.categorias`— y no baja ni una ficha hasta que eliges
categoría. **Leer el artifact antes de
republicar** (lo exige la herramienta y evita pisar lo que Alan haya guardado dentro de la página).

**La cara del Centro (30-dic-2026).** Barra lateral verde con el logo EN LÍNEA (SVG: la CSP del artifact bloquea imágenes de fuera), fuente Asap, iconos del menú en `ICO_NAV` (un módulo nuevo agrega ahí el suyo) y, en el Dashboard, «Lanzar en GitHub» con los workflows de todos los días. Un botón que copia lleva la clase `.copy` y recibe su icono solo.

**El Centro va aligerado (29-dic-2026).** `datos.json` no lleva los campos vacíos: `_vacios` dice cuáles eran y
`reponerVacios()` los devuelve al cargar; quien lea `centro-datos.json` desde un script no debe comparar con `=== null`.
En `imagenes.json` una foto repetida va una vez y las demás dicen `=<clave>`; las URL de origen viven aparte, en
`centro-imagenes-fuentes.json` (sin commit). **Las fotos se publican en partes**: `scripts/centro-imagenes/indice.json` como
`imagenes.json` y cada `N.json` como `imagenes-N.json` (unos 3 MB; un solo archivo de 12 MB no subía con la red lenta). Si un
publish «could not be attached», mandar los archivos por tandas, el índice al final. Ese día salieron de la bandeja 9,046 fichas que el generador de afiliados ya
había rechazado (`_afiliadoEstado: 'no_apto'` sin enlace): quedan como lápida, así que no se vuelven a buscar.

**`bandeja-ids.json`, y por qué es obligatorio (21-dic-2026).** Lo que capturas en la bandeja
—el enlace, el ✓/✗, la cola de publicar, la de eliminar— vive en la colección `bandeja` de la base
del Centro y deja de servir cuando el repo da esa ficha por `publicado` o `eliminado`. De eso se
encarga `banOlvidarPublicados()`, que **dejó de funcionar el 9-dic-2026**: al partir `bandeja.json`
por categoría, el Centro solo se baja la que estás mirando y `banVigente()` daba por vigente todo
lo que no tenía cargado, así que solo limpiaba la categoría abierta. El 21-dic la colección iba por
**14,365 documentos y 7.9 MB**, y el Centro se los baja ENTEROS al arrancar (`onSnapshot` sin
filtro + una copia profunda por documento): eso era la lentitud, antes de pintar nada.
`generar-centro.js` escribe ahora `scripts/centro-bandeja-ids.json` (198 KB: solo los IDS
pendientes, por categoría), que va al lado como `bandeja-ids.json` y le basta al Centro para saber
qué sobra en las 31. Si falta, no se borra nada y el Centro se comporta como antes: nunca se tira
captura por no haber podido comprobarlo. El borrado va **de 25 en 25 cada 250 ms**, no de golpe.

**UN BORRADO NO ES UN BORRADO HASTA QUE CORRE EL WORKFLOW.** Marcar «Eliminar» en la bandeja lo
esconde del Centro al instante, pero el producto sigue en `scripts/bandeja-nuevos.json` hasta que
corre `eliminar-bandeja.yml`, y mientras tanto la siguiente búsqueda de catálogo lo vuelve a
traer. Eso no se decía en ninguna parte y el 21-dic-2026 había **9,064 borrados sin aplicar en 20
categorías** (laptops 1,416, audífonos 989, televisiones 697). Ahora el resumen de la bandeja lo
enseña en rojo («N fichas que quitaste aquí siguen en el repo»), la columna se llama **«Quitados
sin aplicar»** y cuenta solo eso, y «Copiar para eliminar» funciona también **sin categoría
elegida**: copia las 31 de una, en tandas que quepan en el campo del workflow (~55,000 caracteres;
9,064 ids son tres tandas). Antes el botón solo existía dentro de una categoría, así que limpiar
20 eran 20 viajes al workflow — por eso nunca se hacían.
Son dos artifacts distintos: republicar el gestor no cambia nada en el Centro, que fue justo la
confusión del 25-nov-2026.

**El almacenamiento del Centro (bug del 28-nov-2026).** El Centro preguntaba por `window.claude`
al arrancar, y el runtime de claude.ai lo pone un momento después: la página creía estar fuera de
claude.ai y guardaba tareas, bandeja, ediciones y metas solo en ese navegador (respaldo local) —las
últimas tareas en la cuenta eran del 25-nov—. Ahora espera hasta 6 s a `window.claude`; dentro de
claude.ai nunca usa el respaldo local, y lo que había quedado ahí se sube a la cuenta la primera vez
que conecta (solo crea, nunca pisa). Una tarea que no llega a la cuenta queda en cola en el
dispositivo («sin sincronizar») y se reintenta sola. **No vuelvas a preguntar por `window.claude`
de forma síncrona**: siempre esperar a que aparezca. **Y los documentos que entrega la base llegan CONGELADOS** (solo
lectura): ponerles `o.id=…` lanzaba un error en modo estricto y la lista de tareas y de metas quedaba
vacía aunque la base las tuviera. Siempre trabajar sobre una copia (`pCopia(d.data())`).

**KPIs de la semana, junto a los objetivos (1-dic-2026).** Debajo de «Objetivos de la semana»
el Planificador enseña, de la MISMA semana elegida arriba, lo que pasó en el sitio: usuarios,
clics a tienda, páginas vistas (de GA4), impresiones y clics desde Google (de Search Console) y
publicaciones en redes. Así el trabajo y el resultado se leen de un tirón. Tres reglas que no
son capricho: el cambio contra la semana pasada compara los **mismos días transcurridos** (el
miércoles, tres contra tres; si no, cada lunes diría «caímos 70%»); **Search Console no se
compara mientras la semana va en curso** porque entrega la semana entera y cierra con ~3 días de
retraso, así que ahí solo se da la cifra de la semana pasada como referencia; y las cifras de
usuarios salen de `anTotales`, o sea la cifra exacta de GA4 cuando el periodo tiene una, nunca
una suma por fila. La **meta** de cada KPI se escribe en la misma tarjeta y se guarda en la
colección `kpis`, la misma de la sección Analítica: una meta puesta aquí se ve allá con su curva.

**Escribir la tarea como se dice (1-dic-2026).** Arriba de «Nueva tarea» hay un campo donde se
escribe de corrido —«hoy subir la categoría de comedores», «3 guías de Amazon de laptops el
viernes»— y `pEntender()` saca de ahí la fecha, el tipo de trabajo, la cantidad, la prioridad y
la categoría del sitio, y **rellena el formulario de abajo** en vez de guardar a ciegas: se ve
qué entendió y se corrige antes de agregar (Enter agrega). Lo que no reconoce lo deja en blanco;
nunca inventa un tipo que el texto no diga. Sin fecha escrita, es para hoy: esto es una lista de
pendientes, no un archivo. El texto se lee sobre una copia sin acentos de la MISMA largura y lo
reconocido se tacha por posición, no borrando trozos con expresiones regulares: así el título
sale del original tal como se escribió y nunca se queda vacío.

**Planificador: objetivos de la semana por tipo de trabajo** (colección `semanas`, un documento por
lunes `{objetivos:{tipo:meta}}`). Tipos: categorías nuevas, guías de Amazon, guías de ML, productos
dados de alta, categorías a la plantilla nueva, SEO, redes, mantenimiento, otro. Cada tarea lleva
`tipo` y `cantidad`; cuentan las HECHAS en la semana (con su cantidad) y aparte las programadas.

**Redes sociales: armar aquí, publicar desde el workflow (1-dic-2026).** El módulo «Redes
sociales» dejó de estar «por conectar». Arma la publicación (plantilla, producto de la base,
texto de Facebook, pie de Instagram, imagen, enlace con UTM y fecha), la guarda en la colección
`publicaciones` del Centro, y el botón «Copiar para publicar» da el JSON que recibe el workflow
**`publicar-redes.yml`**, donde `scripts/publicar-redes.mjs` llama a la API de Meta con los
secrets `META_ACCESS_TOKEN` (token de PÁGINA, de larga duración), `META_PAGE_ID` y
`META_IG_USER_ID`. **El token no puede vivir en el Centro**: un artifact publicado es público
para quien tenga el enlace, y además su CSP no deja llamar a `graph.facebook.com`. Es el mismo
reparto que el alta de productos: el panel decide, el workflow ejecuta.

Lo que el módulo trata distinto en cada red, porque no son lo mismo:
· Facebook lleva enlace que se puede tocar; Instagram **no** (su pie no hace clic en nada), así
  que cada ficha tiene DOS textos y el de Instagram cierra en «link en la bio», no en una URL.
· **LAS IMÁGENES PROPIAS VIVEN EN EL REPO, NO EN EL CENTRO (23-dic-2026).** Para usar una
  imagen hecha a mano (Meta AI, Canva) en vez de la foto de ML, el reflejo es «la subo en el
  Centro», y no se puede: Instagram **no acepta que le subas un archivo**, exige una URL
  pública y es Meta quien se baja la foto; y el Centro es un artifact publicado, que ni guarda
  ni sirve archivos. Así que van en **`assets/img/redes/`**, igual que el video de un reel, y
  se suben arrastrándolas a esa carpeta en GitHub (`Add file → Upload files`, se puede desde
  el celular). `generar-centro.js` lista lo que hay con sus medidas en `redesImagenes` de
  `datos.json` —nombre, peso, ancho, alto y si le sirve a Instagram, **sin los bytes**: meter
  las fotos en base64 engordaría `datos.json` varios MB y la vista previa se resuelve de otra
  forma— y el Centro las ofrece en un desplegable, con ⚠ en la que no cumple y el motivo
  repetido en «Antes de publicar», para que el aviso no sea un adorno.
  Las medidas las lee `_imagen-info.js` parseando la CABECERA del archivo (SOF del JPEG, IHDR
  del PNG): el repo no tiene build step, así que `sharp` no entra por una docena de líneas.
  El botón «Revisar un archivo de mi compu» **no sube nada**: lo mide en el navegador para
  decir antes de nada si Meta lo va a rechazar, y si ese nombre ya está en la carpeta, lo
  elige. La vista previa sale de ahí (`data:` URI, lo único que pasa la CSP del artifact).
  Y antes de publicar, `publicar-redes.mjs` comprueba con un HEAD que la imagen **esté de
  verdad en el sitio**: elegirla en el Centro y olvidarse de subirla daría 404 a mitad de la
  corrida, quizá con Facebook ya publicado. Un 404 frena esa ficha; un fallo de red **no**,
  porque frenar por no saber dejaría la cola entera sin salir el día que el runner tenga la
  red torcida.
· Instagram EXIGE imagen por URL pública y en **JPEG**. La base guarda la foto de ML en `.webp`,
  y ML sirve la misma imagen cambiando la extensión (comprobado: el mismo `-F.jpg` responde 200
  `image/jpeg`), así que `rJpeg()` la convierte al traerla. Lo que no sea de mlstatic se deja y
  el aviso lo señala.
· Topes que el Centro cuenta y el script vuelve a comprobar: 2,200 caracteres y 30 hashtags en
  Instagram.
· **La UTM va en la página de comparalo.mx, NUNCA en el enlace de afiliado**: pegarle parámetros
  a un `meli.la` lo rompe y el clic se pierde. El script rechaza una publicación cuyo enlace
  apunte a la tienda. El visitante llega a nuestra página y de ahí sale con nuestro enlace.
· **UN POST DE UN PRODUCTO ENLAZA AL PRODUCTO, NO A LA CATEGORÍA (23-dic-2026).** El primer
  post real decía «esta cafetera bajó a $7,699» y soltaba a quien hacía clic en una lista de
  sesenta cafeteras, a buscar otra vez la que le acabábamos de enseñar: la misma fricción que
  arregló `#ver=` en los correos de aviso. Ahora `rLink()` le pega **`#post=<id>`** y el
  listado se abre con esa ficha sola y un chip para quitarlo, desde donde se explora la
  categoría entera. Es el tercer origen del MISMO filtro de `aplicarVer()` en `cmx-list.js`
  (`#ver=` del correo, `#prod=` del buscador, `#post=` de redes), y lleva su propio chip
  —«De nuestra publicación: …»— y su propio evento, `redes_abrir_producto`: a quien llega de
  Facebook no se le puede decir «Tu aviso» ni «Buscaste».
  **El id es el de la PÁGINA, no el de la base**, que no siempre son el mismo (278 productos
  difieren hoy; en Android la base dice `android-samsung-a16-128gb-4gb` y la página
  `samsung-a16`, que es la familia). Lo resuelve `generar-centro.js` leyendo el array del HTML
  —por id y, si no casa, por `linkML`, igual que `sync-pausas.js`— y lo manda como `idPagina`.
  Viene `null` cuando la página no usa la plantilla de listado o el producto no está en su
  array, y entonces el enlace queda en la categoría, como antes: 4,061 de los 4,152 productos
  visibles se pueden enlazar así, y los 91 que no son sobre todo las bicis.
· Publicar es irreversible, así que el workflow sin «aplicar» solo valida y enseña lo que
  saldría. Lo que se publicó NO lo marca la página: lo dice `redes-report.json` → `datos.json`,
  y el Centro marca solas esas fichas (el workflow no puede escribir en la base del artifact).
· «✦ Escribir con Claude» usa la capacidad `sample`: la página le pide el texto con los datos
  reales del producto. Por eso el Centro ahora se publica con `capabilities: {db, user, sample}`.

**LA CONEXIÓN CON META QUEDÓ HECHA EL 23-DIC-2026, y lo que costó fue esto.** App
«Comparalo.mx Publicador» (`1409676054437299`), en modo desarrollo —publicar en cuentas propias
NO pide App Review— y ligada al portafolio `2366915900778854`. Los valores buenos:
`META_PAGE_ID = 1205859162621886` y `META_IG_USER_ID = 17841432213611123`. Tres trampas, por si
hay que rehacerlo:
· **El id de la página NO es el de la URL del perfil.** `facebook.com/61593774911507` es el id
  del PERFIL; el que entiende la API es el `1205859162621886` que usa Business Suite y que
  devuelve `GET /me/accounts`. Con el otro, todo responde raro.
· **Los permisos no se piden en el Explorador de la API.** En el sistema de casos de uso hay
  que activarlos antes en Casos de uso → Personalizar, uno por uno («Añadir»), en los DOS casos
  (`PAGES_API` e `INSTAGRAM_BUSINESS`). Si no, el Explorador solo ofrece `pages_show_list` y
  `business_management` y no hay manera de pedir el resto.
· **El orden de los tokens.** Ampliar el token de PÁGINA da 60 días. Lo que no caduca nunca es
  el token de página que se pide con un token de USUARIO ya ampliado:
  usuario corto → Depurador → «Ampliar» → usuario largo → `GET /me/accounts?fields=access_token`.
  El botón se llama «Ampliar identificador de acceso», no «Extender».

**La cola: publicar muchos sin estar ahí (23-dic-2026).** `scripts/redes-cola.json` guarda las
publicaciones «listas» con su fecha, y `redes-cola.yml` saca cada día a las 9:00 CDMX las que
tocan. Dos piezas:
· `redes-cola-guardar.mjs <pegado.json> [--aplicar]` — mete en la cola lo que exporta el Centro.
  **Fusiona, no sobrescribe**, y esto no es un detalle: el Centro exporta TODAS las listas cada
  vez, así que escribir el archivo tal cual devolvería a la cola lo que ya salió y Meta lo
  publicaría otra vez. Una ficha `publicada` no se toca jamás; una que está en la cola y no
  viene en el pegado se queda (que no aparezca en una exportación no prueba que sobre). Para
  sacar algo, `estado: "cancelada"`.
· `publicar-redes.mjs <cola> --cola [--tope=8] [--pausa=45] [--reintentos=3]` — publica lo que
  toca. Los días se cuentan en **hora de Ciudad de México**, no la del runner: Actions corre en
  UTC y a las 18:00 de México allá ya es mañana. Cada publicación se marca en la cola **en
  cuanto sale**, antes de seguir con la siguiente, porque una caída a la mitad que republique
  no se puede deshacer. El tope de Instagram (100 por 24 h) se **consulta**
  (`content_publishing_limit`), no se supone. Lo que falla se reintenta al día siguiente hasta
  3 veces y luego pasa a `error`.

**LO ATRASADO, LO REPETIDO Y EL PRECIO VIEJO (26-dic-2026).** El reel de eSIM salió 3 veces en
Facebook y 2 en Instagram, y cuatro ofertas de la noche se quedaron sin salir. Cuatro reglas:
· **La hora es la de SU día**: lo atrasado sale en la siguiente pasada, después de lo de hoy.
· **El precio se comprueba antes de publicar** (`_redes-precio.js`): `--revisar` rehace texto e
  imagen con la cifra de hoy (con OTRO nombre de archivo, `…-p3189.jpg`, para que Meta no baje la
  vieja) o cancela la oferta; el resumen de otro día se cancela, y lo de más de 3 días también.
· **Si falla una red se reintenta solo esa** (`resultado` dice en cuáles ya salió).
· **La marca de «publicada» no se pierde**: `redes-cola.yml` baja `ref: main` (en espera del
  candado, el commit del disparo ya es viejo) y guarda con `redes-cola-fusionar.mjs`, sin rebase.
  No volver a poner ahí un `git rebase` que aborte: perder la marca es publicar dos veces.

**LAS OFERTAS DEL DÍA SE PUBLICAN SOLAS, Y SUBIR LA IMAGEN ES EL VISTO BUENO (23-dic-2026,
decisión de Alan).** Hasta aquí la regla era que nada salía sin que él lo dijera.
`generar-redes-ofertas.mjs` es la excepción, con condición: corre en `precios-por-link.yml`
después de `generar-bajadas.js`, toma lo que **bajó HOY**, arma la tanda de esa corrida (ver «Dos tandas al día») y la deja en `scripts/redes-cola.json`.
**La imagen la dibuja la propia corrida** (ver el bloque siguiente), así que desde el
23-dic-2026 salen solas sin que Alan toque nada; si él sube una suya con ese nombre,
la suya manda. Piezas:
· **El nombre del archivo lleva categoría e id** (`cafeteras-56.jpg`). Con el id a secas no
bastaba y el primer ensayo lo enseñó: los ids se repiten entre categorías —ese día había una
oferta de `streaming` con id 56 y otra de `cafeteras` con id 56—, así que `56.jpg` habría
servido para las dos y una estaría anunciando el producto equivocado con un enlace de
afiliado. Por categoría sola o por fecha, lo mismo.
· **`--revisar` sigue existiendo** para la imagen que Alan suba a mano: cada pasada de
`redes-cola.yml` vuelve a mirar la carpeta, pasa a `lista` lo que ya la tiene y **cambia a
la suya** una oferta que ya tuviera la automática.
· **Una publicación cada media hora**, de 9:00 a 11:30 CDMX, porque cada oferta nace con
su `hora`. Son pasadas cortas cada media hora y no una corrida larga con pausas: todos los workflows
de datos comparten el candado `datos-comparalo`, y una corrida de 2½ horas dejaría el
repositorio bloqueado toda la mañana (el 23-dic-2026 una corrida de redes se canceló sola
por chocar con la de precios). Además, si una pasada falla se pierde un post y no los seis.
· **Una oferta caduca a los 3 días** (`--dias-vigencia`). Un precio de hace una semana ya no
es el de hoy, y publicarla tarde sería anunciar una rebaja que puede no existir.
· **Candados de `toca()`**: `espera_imagen` y `borrador` NO se publican nunca. Sin eso, una
oferta sin imagen saldría sola con la foto de Mercado Libre, que es lo contrario de lo
pedido. Tampoco se repite un producto antes de **14 días** (`--dias-repetir`): sigue en
oferta muchos días seguidos y un seguidor que ve la misma cafetera cada tres días deja de
mirar.
· **El Centro lo enseña** en «Cola del repositorio» (`redesCola` de `datos.json`), con el
**nombre exacto** que debe tener cada archivo: el Centro no puede leer GitHub —su CSP no sale
fuera— y sin ver ese nombre no hay forma de desbloquear nada. Son dos colas distintas: las
«Publicaciones» del Centro viven en su base; esta es la del repo, la que publica el workflow.
· **El texto no se inventa nada**: precio, anterior y porcentaje salen de `bajadas.json`, lo
mismo que ya anuncia la categoría. El enlace lleva `#post=<id>`, así que cae en la ficha.

**CADA PUBLICACIÓN LLEVA SU HORA, Y LA PASADA CORRE CADA MEDIA HORA (23-dic-2026).**
La cadencia vivía en los crons —una pasada por post, `tope` de 1, y el orden de la cola
decidía cuál salía—, así que una publicación escrita en el Centro no podía salir a las 15:00:
no había pasada a esa hora, y la hora no era un dato de la publicación sino del workflow.
Ahora el Centro tiene el campo **«A qué hora»** (de 8:00 a 21:00, de media en media, o «en la
primera pasada»), ese campo viaja en el JSON y `redes-cola-guardar.mjs` lo conserva, y
`redes-cola.yml` corre **cada media hora de 8:00 a 21:30 CDMX** (dos crons) sacando lo que ya
le toca: su día llegó y su `hora` pasó. Las ofertas del día que arma la corrida reciben su hora
al armarse (9:00 en adelante, media hora entre una y otra), y los dos resúmenes la suya (19:00 y
20:00). La ventana empieza a las 8:00 porque el candado `datos-comparalo` lo tiene ocupado la
corrida de precios hasta las ~6:20. **Lo que el Centro NO puede hacer es mandarlo a GitHub
solo**: su CSP no sale fuera y un token suyo sería un token regalado, así que el paso de pegar
el JSON en el workflow se queda, como en la bandeja y en las ediciones.

**DOS TANDAS AL DÍA, CADA UNA CON SU RESUMEN (25-dic-2026, decisión de Alan; sustituye a los
resúmenes de las 19:00 y 20:00).** `precios-por-link.yml` **ya no tiene horario: Alan lo lanza
a mano dos veces al día, a la hora que elija**, porque GitHub entregaba sus crons a cualquier
hora y no había rutina. Cada corrida completa arma **su tanda**: **5 publicaciones sueltas**
(una por categoría, media hora entre una y otra; la de la mañana no antes de las 9:00 y la de la
tarde media hora después de lo último ya programado ese día, o desde la siguiente media hora si
es más tarde) **+ 1 resumen** con **otros 5** en una sola
imagen —los que más bajaron en PORCENTAJE, sin límite por categoría y **sin repetir a los
sueltos de su tanda**—, media hora después del último suelto. Diez productos por tanda, y la
tarde **excluye todo lo que ya usó la mañana** (sueltos y filas del resumen), así que son
productos distintos. Reglas que no son capricho:
· **La tanda se cuenta por la cola, no por el reloj**: la corrida se lanza a cualquier hora. Primera corrida
  del día que arma = tanda 1 (`_tanda`), segunda = tanda 2, una tercera no agrega nada (el
  tope es por DÍA: el 23-dic-2026 un relanzamiento dejó doce posts). Una tanda que no encontró
  nada no se marca y la siguiente corrida la reintenta. Una corrida manual de UNA categoría no
  arma tanda (el paso solo corre con `categoria: all`).
· **Videojuegos no, salvo GTA.** `videojuegos_juegos` queda fuera de sueltas y resumen (un
  FIFA 21 rebajado no le interesa a nadie); el único juego que entra es **GTA** con una bajada
  de **15 % o más** (`--gta-min-pct`). Consolas y controles no son juegos y entran normal.
· **Preferidas en las sueltas**: laptops, celulares Android, iPhone y bicis llenan primero los
  huecos (por % de bajada); luego el resto. El resumen no tiene preferencia: manda el %.
· Con menos de tres productos el resumen no sale. El texto pone **primero el enlace de
  `/ofertas/`** y después el de cada producto (en Instagram, «link en la bio»).

**NI FACEBOOK NI INSTAGRAM TIENEN NEGRITAS NI TACHADO (23-dic-2026).** No existe el formato
en un post: lo único que funciona es escribir con otros CARACTERES Unicode —no son letras en
negrita, son letras distintas— y superponerle a cada carácter el trazo U+0336 para tacharlo.
Se usa **solo en las cifras** ($𝟴𝟲𝟰, 𝟰𝟱%, y el precio anterior tachado), decisión de Alan, por
dos razones: las vocales con acento NO tienen versión «negrita» (en «Bajó» la ó se quedaría
normal, y en español eso pasa a cada frase) y un lector de pantalla lee «$𝟴𝟲𝟰» carácter por
carácter. Las cifras no llevan acento y son lo que tiene que saltar a la vista.
**Y el texto dice lo que el sitio sabe hacer**, no solo el precio: comparar contra el resto de
la categoría (con la cuenta real de productos visibles), el histórico de 30 días y el aviso
por correo cuando vuelva a bajar. Un post que solo anuncia un precio es lo que hace cualquiera.

**«Síguenos @comparalo.mx» va en TODAS las publicaciones** (23-dic-2026), las que se escriben
en el Centro y las que arma la corrida, y también dentro de la imagen. Un post que no dice
dónde seguirte no gana seguidores, que es lo único que hace que el trabajo de hoy sirva para
el post de dentro de un mes. El usuario es el mismo en las dos redes y vive en `R_USUARIO`
(Centro) y `USUARIO` (`generar-redes-ofertas.mjs`).

**LA IMAGEN LA DIBUJA EL REPO, NO UN MODELO DE IMAGEN (23-dic-2026).** La idea de pedirle
cada tarjeta a ChatGPT por programa se descartó por una razón que no es de gusto: **los
modelos de imagen no escriben bien los números**. «$864» sale «$8G4» cada tantas veces, y un
precio equivocado en un anuncio de afiliado es el peor error posible — no lo detecta nadie
hasta que alguien hace clic y ve otra cosa. Además volvería a dibujar el producto, que es
justo lo que el proyecto no hace. Y esa tarjeta no es arte: es una maqueta rellenada.
· `_redes-tarjeta.js` es **la plantilla**, en HTML, con el diseño que Alan aprobó ese día
(logo, «Bajó de precio» sobre la mancha verde, el chip de categoría, el lema, la foto, tres
características, el precio con el anterior tachado, el −%, el botón verde y el pie con
«Síguenos @comparalo.mx» y «#Publicidad»). Para cambiar el diseño se toca aquí y en ningún
otro sitio; `scripts/redes-prompt-imagenes.md` es el prompt con el que se le pidió el DISEÑO
a ChatGPT, no cada imagen.
· `generar-redes-imagen.mjs [--aplicar] [--rehacer] [--id=] [--chrome=]` la pinta y la deja
en `assets/img/redes/auto/<categoria>-<id>.jpg`, y pasa esa oferta a `lista`. Corre en
`precios-por-link.yml` después de armar las ofertas, y otra vez en `redes-cola.yml` como red
de seguridad. **Lo de Alan vive en `assets/img/redes/` y lo automático en `auto/`**: así una
imagen suya nunca la pisa la corrida.
· **Sin una sola dependencia**, porque el repo no tiene build step: dibuja con el **Chrome
que ya trae el runner** (`--headless --screenshot`) y pasa el PNG a JPEG en un canvas dentro
del propio Chrome. Nada de `sharp` ni de ImageMagick, que en Windows no está y en el runner
podría irse en cualquier actualización de la imagen.
· **La foto se comprueba**: Chrome dice en el DOM si la cargó (`--dump-dom` a la vez que
`--screenshot`), y si no, esa oferta se queda esperando en vez de salir con el hueco vacío.
Un fallo no tumba la corrida: se reintenta en la pasada siguiente.
· **Las tres características salen de `especs` y hay que mirarlas.** Lo que vale 'No' no
entra (anunciar lo que el producto NO tiene es lo contrario de informar); un número sin
unidad tampoco (`peso: 7.5` son kilos y `proteinaPct: 31` un porcentaje, pero eso lo sabe
cada página, no la base: lo que no esté en `UNIDAD` no se pinta, porque una fila que dice
«31» no informa); lo que IDENTIFICA al producto se descarta (la tele TCL traía «Q5K»,
«65Q5K» y «65Q5K» —dos repetidas— en vez de las 65 pulgadas y el 4K); y los valores
repetidos se funden. La base guarda las claves de DOS formas —las cortas de casa
(`capacidad`) y las etiquetas crudas de ML («Tamaño de la pantalla»)— y la etiqueta cruda
ya es el nombre del dato, así que va delante del valor. Sin características, la foto ocupa
todo el ancho: tres cajas vacías dirían que al producto le falta algo.

**La UTM es distinta en cada red, y se arregla al publicar (23-dic-2026).** El Centro arma UN
enlace con `utm_source=facebook`, así que una publicación en las dos redes contaba el tráfico de
Instagram como de Facebook. `conRed()` lo reescribe justo antes de mandar. Se hace en el script
y no en el Centro **porque el enlace viaja dentro del TEXTO**, no solo en el campo `link` (un
post con foto no tiene campo `link`), así que hay que tocar los dos; y así queda bien aunque el
JSON venga de una versión vieja del Centro. Solo se tocan las URL de comparalo.mx.

**Reels (23-dic-2026).** Campo `video`: URL `.mp4` **alojada en comparalo.mx** —lo único que
controlamos y lo único que podemos quitar—. Las dos redes no lo hacen igual: Instagram es el
camino de siempre con `media_type=REELS`, y Facebook son TRES pasos contra otro host
(`rupload.facebook.com`, que lleva la versión en la ruta: al subir la API hay que cambiarla
ahí también) pasándole la URL en la cabecera `file_url`, sin subir bytes. Un video tarda en
procesarse, así que la espera del contenedor pasa de 30 s a 5 minutos.

**`#Publicidad` es obligatoria y bloquea (23-dic-2026).** Es publicidad de afiliado y hay que
decirlo en el post: lo exige Amazon Associates y es regla fija del proyecto. `validar()` revisa
el texto de CADA red por separado —son dos textos y es fácil ponerla en uno y olvidarla en el
otro— y las plantillas del Centro ya la escriben solas (`rHash` la pone primera en Instagram;
en Facebook va al pie). También se rechaza una **imagen de Amazon** y un **enlace de tienda
dentro del texto**, que antes solo se revisaba en el campo `link` y es justo donde acaba el
enlace en un post con foto.

**La API es v27.0, no v21.0.** v21 la apaga Meta el 21-ene-2027. Se eligió v27 sobre v25 —que
también sigue viva— por margen: Meta retira una versión cada ~2 años y nada de lo que usa el
script cambia entre las dos.

**Un filtro puesto se tiene que ver puesto (9-dic-2026).** Al elegir «Pausado (en cualquier
tienda)» en el desplegable, la lista salía recortada y nada en la pantalla decía por qué: ni el
chip de arriba ni el desplegable cambiaban de aspecto. Ahora el control con filtro se marca con
el color de la casa (`.inp.act`), el chip de los KPIs que corresponde al filtro lleva contorno, y
la fila «Viendo» lista **cada filtro activo con su ✕** (estado, motivo, texto, tienda, bajadas),
así que se quita uno sin perder los demás. «Quitar todos» aparece solo cuando hay más de uno.

**Del Centro a GitHub sin pasar por la máquina (9-dic-2026).** Pegar el enlace que le falta a un
producto es lo que más se hace en esta pantalla, así que el campo está **en el Resumen**, junto a
«Ficha de catálogo ↗»: se abre la ficha, se copia el enlace, se pega y se guarda, sin cambiar de
pestaña. Lleva el mismo `data-edi="linkML"` que el formulario de Editar, así que lo guarda
`ediGuardar()` con los mismos candados; esa función **parte de lo que ya estaba pendiente** y no
borra un precio o una pausa capturados antes, que es lo que pasaría si tomara como cambios solo
los campos que hay en pantalla.

Abajo, la barra enseña **«N cambios sin aplicar»** y, con «Ver y elegir ▾», **la cola entera con
casillas**: qué producto, de qué categoría, qué campo cambió, cuándo se guardó, y una ✕ para
sacarlo. «Copiar para publicar (N)» copia **solo lo marcado**, como JSON a secas —el único
formato que acepta el campo del workflow `aplicar-productos.yml`—. Nació de un caso real: al
pegar tres enlaces de smartwatches el botón copiaba también unas cafeteras guardadas otro día,
sin manera de ver qué llevaba el JSON. El botón «Copiar cambios» de dentro de la ficha sigue
donde estaba, con las instrucciones para la terminal alrededor. Un cambio que la base ya trae
**sale solo de la cola** (`ediOlvidarAplicados()`), que es lo que evita que «3 sin aplicar» se
quede ahí para siempre después de correr el workflow.

**Editar un producto desde el Centro** (pestaña «Editar» del detalle, 25-nov-2026): nombre, marca,
`precioML`, `precioAmz`, `linkML`, `linkAmz`, `mlId`, `activo`, `pausaML`, `pausaAmz` y
`_eliminado`. Se guarda en la colección `productos` de su `db` —**solo los campos que cambiaron**,
no la base entera, que es la diferencia con el gestor: una corrida de precios que ocurra mientras
el Centro está abierto ya no se pisa—. El botón «Copiar cambios» da el JSON y
`aplicar-productos.mjs` lo mete a la base y a la página. Alta y baja de productos siguen fuera del
Centro: el alta es `especs-por-id.mjs --nuevo=…` y la baja la decide `precios-por-link.mjs`.

Camino viejo del gestor, por si hace falta tocarlo: leer el artifact con la herramienta Artifact,
`node scripts/extraer-artifact.js <html guardado>` y luego `node scripts/generar-admin.js`. El
artifact se reconstruye a sí mismo al guardar; si se edita `admin-template.html`, regenerar y
republicar.

## GitHub Actions

- `precios-por-link.yml` ("Precios por enlace de afiliado") — **el workflow de precios mientras
  la API esté cerrada**: **solo manual desde el 25-dic-2026** (Alan lo lanza dos veces al día;
  ya no tiene cron) con selector de categoría, de aplicar y de
  tope de salto. Corre `precios-por-link.mjs --aplicar` y después el pipeline de siempre
  (`generar-admin.js`, histórico, `generar-catalog-mini.js`, descuentos, `generar-bajadas.js`,
  `sync-pausas.js`, `sync-hub-counts.js`, `sync-guias-precios.js`, `generar-ofertas.js`,
  `generar-centro.js`, `check-site.js`, `validar-datos.js`) y hace commit. Como abre cada enlace,
  cubre también la capa de links que hacía `revisar-disponibilidad.yml` los domingos. Su resumen
  avisa si el freno paró la corrida y si la API volvió.
- `update-prices.yml` y los cinco `update-prices-<categoria>.yml` **se borraron** el
  25-nov-2026: su paso de precios llamaba a la API cerrada y el de disponibilidad fallaba a
  propósito, tumbando la corrida entera a mitad del pipeline.
- `descubrir-catalogo.yml` ("Buscar catálogo en API de Mercado Libre") — **manual a propósito**
  (descubrir productos es una decisión, no una rutina): **categoría** como texto (`todas`, una
  clave de `categorias.js` o varias con coma; es texto porque `choice` admite 20 opciones y hay
  26 categorías), **fuente** (`ambas` por defecto | `busqueda` | `ranking`), tope (300 por
  defecto, por categoría), tendencias y aplicar. **`ambas` es el valor por defecto desde el
  9-dic-2026**: con `ranking` la corrida solo pide `/highlights`, que da ~20 por categoría y
  están casi todos en la bandeja, así que guardaba uno o dos y parecía que la búsqueda estaba
  rota — las 28 corridas del historial anterior eran todas de ranking. En iPhone el
  ranking de MLM1055 son los más vendidos de TODAS las marcas y da ~2 iPhones por corrida, así que
  ahí la fuente útil es `ambas`. Su resumen sale como una tabla con una fila por categoría.
  Corre `descubrir-catalogo.mjs`, regenera el Centro, valida y commitea solo la bandeja, el
  historial y los JSON del Centro. No escribe `merged-admin.json` ni ninguna página; comparte el
  `concurrency: datos-comparalo` porque también commitea en main.
- `publicar-nuevos.yml` ("Publicar productos nuevos") — **manual**: recibe en `cambios` el JSON
  del botón «Copiar para publicar» del Centro y corre `aplicar-nuevos.mjs --aplicar` (un archivo
  por categoría), `sync-pausas.js`, `sync-hub-counts.js`, `generar-avisos-catalogo.js`,
  `generar-buscador.js`, `marcar-publicados.js`, `generar-centro.js`, `check-site.js` y
  `validar-datos.js`, y hace commit. Es el camino por el
  que un producto de la bandeja llega al sitio sin tocar la máquina. Lo pegado viaja por variable
  de entorno, no interpolado en el shell.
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
- `publicar-redes.yml` ("Publicar en redes (Facebook e Instagram)") — **manual**: recibe en
  `publicaciones` el JSON del botón «Copiar para publicar» del Centro y corre
  `publicar-redes.mjs`. Sin marcar «aplicar» solo valida (publicar es irreversible). Al final
  regenera el Centro y commitea `redes-report.json`, que es el acuse de recibo con el que el
  Centro marca las fichas que salieron. Secrets: `META_ACCESS_TOKEN`, `META_PAGE_ID`,
  `META_IG_USER_ID`. Lo pegado viaja por variable de entorno, no interpolado en el shell.
  La casilla **diagnostico** (`publicar-redes.mjs --diagnostico`, sin JSON) le pregunta a Meta
  quien es el token, a que pagina llega, si ve la cuenta de Instagram, cuando caduca y si trae
  los cuatro permisos; nunca imprime el token, solo su largura. Existe porque la revision en
  seco solo comprueba que los secrets no esten VACIOS, asi que un token mal pegado o caducado
  no se descubriria hasta la publicacion de verdad, que es irreversible.
- `redes-cola-guardar.yml` ("📥 Guardar la cola de redes") — **manual**: recibe en `cola` el JSON
  de «Copiar para publicar» y corre `redes-cola-guardar.mjs --aplicar`, que lo FUSIONA en
  `scripts/redes-cola.json`. No publica nada.
- `redes-cola.yml` ("📅 Publicar la cola de redes") — **una pasada cada media hora, de
  8:00 a 21:30 CDMX** (dos crons, `0,30 14-23` y `0,30 0-3` UTC), `tope=2`, y manual. La hora
  la decide cada publicación por su campo `hora`, no el cron. Cada
  pasada corre antes `generar-redes-ofertas.mjs --revisar --aplicar` y
  `generar-redes-imagen.mjs --aplicar`, así que lo que se desbloquee o no se pudiera dibujar
  a las 6 de la mañana entra igual. Saca de la cola lo que toca hoy, regenera el Centro y commitea la cola y el reporte.
  **Las 9:00 y no las 6:00 porque el candado `datos-comparalo` lo tiene ocupado el de precios**,
  que empieza a las 6:00 y tarda ~19 min: el 23-dic-2026 una corrida de redes se canceló sola
  por eso, sin llegar a ejecutar un solo job. El paso de publicar lleva `continue-on-error` para
  que la cola se commitee aunque Meta rechace alguna —si no, lo que SÍ salió no quedaría marcado
  y se republicaría mañana— y un paso final recupera el rojo.

  **QUIEN LA DESPIERTA ES LA MÁQUINA, NO EL CRON DE GITHUB (23-dic-2026).** GitHub entrega
  los crons de este repo con horas de retraso: la corrida de precios, puesta a las 6:00, lleva
  días arrancando entre las 10:30 y las 14:50 CDMX, y el día que se escribieron estos crons la
  primera pasada de redes del día llegó a las 21:00 —cuatro horas después del inicio de la
  ventana—. A la de precios el retraso no le hace nada porque es una al día; aquí la gracia es
  justo la hora, así que se quedaron sin salir a la suya los dos resúmenes del día y dos
  publicaciones del Centro. Por eso la despierta una **tarea programada de Windows**,
  «Comparalo - pasada de redes», cada media hora, que corre
  `scripts/redes-pasada-local.ps1`. Ese script **solo toca el timbre**
  (`gh workflow run`): publicar sigue pasando en Actions, que es donde viven los secrets de
  Meta, así que en la máquina no hay ni un token. Qué publicación sale lo sigue decidiendo
  `toca()` de `publicar-redes.mjs` y nadie más — el script no lee la cola, porque hacerlo
  obligaría a reescribir esa regla en PowerShell y dos copias de una regla se separan—. La
  ventana se convierte a hora de México dentro del script y no se deja escrita en la hora de
  la tarea: el reloj de la máquina va en Mountain Time, una hora menos que CDMX en invierno y
  la misma en verano. Corre **solo con la sesión de Windows iniciada**, porque el token de
  `gh` vive en el llavero del usuario. **Los crons de GitHub se quedan como red**: si la
  máquina está apagada llegarán tarde, pero llegarán, y dos pasadas a la vez no publican dos
  veces (cada publicación se marca `publicada` en cuanto sale, y el `concurrency` las pone en
  fila). Deja un cuaderno en `scripts/.redes-pasada.log`, que está en `.gitignore`.
- `revisar-disponibilidad.yml` ("Revisar disponibilidad en ML (DORMIDO…)") — **dormido**: su
  capa 1 es la API de precios. Desde el 26-nov-2026 lo dice su propio nombre y además **sondea la
  API en el primer paso**: si sigue cerrada, falla en 5 segundos y el resumen de la corrida
  explica qué workflow usar en su lugar. Antes tardaba 5 minutos en abrir 1,200 fichas para
  terminar en rojo sin escribir nada, y el nombre invitaba a lanzarlo justo cuando uno buscaba
  comprobar disponibilidad. Lo que hacía su capa de links lo hace ahora a diario
  `precios-por-link.yml`, que abre cada enlace de todos modos. Era: domingos 5:00 CDMX y
  manual (con opciones de aplicar/links/umbral). Corre la revisión completa **con la capa de links**,
  pausa lo caído, aplica pausas a las páginas, regenera el gestor y valida. La capa rápida ya corre
  a diario dentro de `precios-por-link.yml`.
- `update-prices-<categoria>.yml` — manual por categoría (mismo pipeline, sin `check-site.js`).
- `sync-productos.yml` — al cambiar `productos.json` o `merged-admin.json`, corre `sync-html.js`.
- `check-site.yml` — corre `check-site.js` y `validar-datos.js` en cada push y PR.
- Secrets: `ML_CLIENT_ID`, `ML_CLIENT_SECRET`, `ML_REFRESH_TOKEN`.
- **Ningún workflow usa `git stash`.** Confirman primero y después hacen `git fetch` + `git rebase`;
  si el rebase choca, abortan y fallan. Todos comparten `concurrency: datos-comparalo`, porque todos
  escriben `merged-admin.json`. El 16-nov-2026 un `git pull --rebase --autostash` de dos corridas
  traslapadas publicó la base con 1,065 bloques de conflicto; no volver a meter stash aquí.

## Alertas de precio por correo (dic-2026, fase 1)

Lo que el sitio ya sabe —que un precio bajó y cuánto llevaba costando— no sirve de nada si nadie
vuelve a entrar ese día. Las alertas son la salida de ese pipeline: la persona deja su correo y se
le escribe **solo cuando alguno de sus productos baja**, con su histórico. La idea salió del correo
de eDreams que Alan recibió por un vuelo congelado.

- **Nada de enlaces de afiliado en el correo.** Amazon Associates lo prohíbe expresamente y ML lo
  restringe: un `meli.la` en un correo se juega la cuenta. El correo enlaza a la página del producto
  en comparalo.mx con UTM, y de ahí la persona sale con nuestro enlace. Misma regla que en redes.
- **Nada de correo diario.** Se escribe cuando hay noticia (una bajada real), con tope de uno cada
  48 h por persona agrupando todos sus productos. Un correo que dice "sigue igual" es la receta para
  acabar en spam y arrastrar el dominio entero.
- **La gráfica va en barras HTML, no en SVG**: Gmail borra el SVG en línea y no ejecuta JS.
- **La foto del producto va en la ficha** (10-dic-2026), a la izquierda del nombre, en una tabla de
  dos celdas —lo único que todos los clientes maquetan igual—. Sale de los catálogos de `/avisos/`
  (`assets/data/avisos/<favKey>.json`), que el workflow escribe unos pasos antes: ahí la clave es la
  de la página y el id es el del array del HTML, o sea el único sitio donde la pareja `(favKey, id)`
  que llega con la alerta ya está resuelta. La imagen **no** se guarda en la base de alertas: viaja
  en el mismo payload que el precio. Tres candados en `foto()` de la Edge Function: solo
  `http2.mlstatic.com` y `m.media-amazon.com` (un `<img src>` en un correo es una llamada con la IP
  de quien lo abre), **nunca webp** (Outlook de escritorio pinta con el motor de Word y no lo lee;
  en mlstatic la misma foto se sirve en jpg cambiando la extensión), y **el tamaño chico se le pide
  al servidor** (`-I.jpg`, 180 px y 15 KB, contra 1,170 px y 230 KB de la original; Amazon,
  `_AC_SX160_`). La ficha tiene que leerse sin la foto, porque Outlook bloquea las imágenes de
  entrada: celda de ancho fijo para que el texto no salte, `alt=""` —el nombre está justo al lado— y
  nunca un dato que solo exista dentro de la imagen. Las 8 categorías sin catálogo en `/avisos/`
  (bicis, streaming, juegos, controles) van sin foto: es degradación, no error.
- **La marca del correo vive en `cabecera()` y `pie()`**, en la propia función: todo aviso
  nuevo las reutiliza en vez de volver a maquetar. La cabecera va en BLANCO con `logopng.png`,
  no sobre el verde — el logo lleva un chevron rojo que sobre `#006847` se apaga — y la franja
  verde de debajo pone el color de la casa aunque el cliente bloquee las imágenes, que es lo
  que hace Outlook de entrada. El pie lleva siempre el "por qué recibes esto" y el enlace de
  baja con el token: un correo sin eso es el que acaba marcado como spam.
- **Doble confirmación siempre.** El alta queda en `pendiente` y no sale ni un aviso hasta el clic
  del correo de confirmación; lo no confirmado se borra a los 30 días (lo hace `purgaPendientes()`
  en cada alta, porque el aviso de privacidad lo promete). Sin esto cualquiera da de alta correos
  ajenos y la reputación de envío del dominio se va con ellos.
- **Ninguna baja ocurre al abrir un enlace.** Los antivirus y los filtros de correo abren los
  enlaces por su cuenta para revisarlos, así que `/alertas/baja/` siempre pide un clic en un botón,
  incluso cuando el enlace del correo ya trae el producto.

Las piezas:

| Qué | Dónde |
|---|---|
| Esquema (3 tablas, RLS encendido y SIN políticas) | `supabase/alertas.sql` |
| Edge Function `alertas` (alta, confirmar, estado, baja, quitar) | `supabase/functions/alertas/index.ts` |
| Captura en el sitio | `assets/js/cmx-alertas.js` |
| Confirmar el alta y darse de baja | `alertas/confirmar/`, `alertas/baja/` (noindex) |
| **Mis avisos de precio** (lo que sigue cada quien) | `avisos/` (noindex) + `scripts/generar-avisos-catalogo.js` |
| Pasos de Resend, DNS y despliegue | `supabase/README-alertas.md` |

**El navegador nunca toca las tablas**: RLS está encendido y sin políticas, así que la llave
`publishable` del sitio solo sirve para invocar la función; la `service_role` vive dentro de ella.
Una lista de correos es justo lo que no puede quedar a tiro de quien abra el inspector.

**EL BOTÓN DE LA TARJETA ES EL PUNTO DE CAPTURA (4-dic-2026), y el dato es el motivo.**
El corazón de «guardar» llevaba 28 días con **cero** `favorito_guardar` en GA4 — contra 1,173
`page_view` y 167 clics a tienda — y `historico_abrir` solo 2. Nadie guarda, porque guardar no
le devuelve nada a quien lo pulsa. Así que el corazón se convirtió en **«✉ Avísame si baja»**
(encendido: «✓ Te avisamos»), en los tres sitios donde existía: los listados (`cmx-list.js`),
las guías (`cmx-guia.js`) y `/ofertas/` (`cmx-ofertas.js` + `generar-ofertas.js`). Reglas:
· **El favorito y el aviso son lo mismo.** Guardar sin avisar ya no existe: el botón se enciende
  **cuando `pedir()` confirma el alta**, no al tocarlo (24-dic-2026). Un botón que dice «Te avisamos» cuando no se avisó de nada es peor que no
  tenerlo. Por eso `pedir()` devuelve `true` solo si quedó pedido.
· **La ventana del correo aparece UNA vez.** Con el correo ya en `localStorage`, el clic
  siguiente no abre nada: da de alta y lo dice en un aviso de una línea (`aviso()`). Volver a
  pedir lo que ya se sabe es la forma más rápida de que dejen de pulsarlo.
· **Apagarlo da de baja de verdad**, con la acción `quitar` de la Edge Function: por correo y
  producto, sin token, porque el token solo vive dentro del correo. No es autenticación y no
  pretende serlo — quien sepa un correo podría quitarle un aviso — pero el daño llega hasta ahí
  (no se lee ni se da de alta nada, y la baja TOTAL sí pide token) y a cambio el botón no miente.
  Responde **siempre** `ok:true`, exista o no el correo: distinguir los dos casos sería una forma
  cómoda de preguntarle a la base quién está suscrito.
· El panel pasó a llamarse **«Mis avisos de precio»** y el chip del listado, «Mis avisos»; el
  corazón rojo del encabezado es ahora un sobre verde. El texto del chip vive en el HTML de cada
  página (25 páginas), no en el script.

Los otros dos puntos de captura, donde la intención ya está puesta: el panel de **Mis avisos**
(todos de una) y la ventana del **histórico** (ese producto, justo debajo de su gráfica). Los
engancha `cmx-list.js`, que carga el script, y dos eventos nuevos: `cmx:saved-body` (lo lanza
`cmx-saved.js` al repintar el panel) y `cmx:hist-open` (lo lanza `cmx-historico.js` al abrir la
ventana). El histórico y los guardados siguen funcionando igual si ese script no está.

La pareja que identifica un producto en la base de alertas es **(favKey, favId)**, la misma con la
que la página escribe los guardados, y no la del histórico —ahí el id puede ser el de una variante—.
`cmx-list.js` la pasa en el `ctx`.

### Notificaciones al celular (Web Push, 24-dic-2026)

La misma alerta sin correo: la persona toca «Avísame si baja», elige «Notificarme en este celular»
y el permiso del navegador hace de confirmación. No cuesta nada: la entrega Google, Mozilla, Apple
o Microsoft. Piezas: `supabase/functions/alertas/push.ts` (cifrado RFC 8291 y firma VAPID, sin
librerías), `supabase/alertas-push.sql` (3 tablas), `/sw.js`, `/manifest.webmanifest` y
`cmx-alertas.js`. Lo que no se rompe:

- **La opción solo existe si `PUSH_KEY` de `cmx-alertas.js` tiene la llave pública** que devuelve la
  acción `push_clave`. Vacía, la ventana enseña solo el correo: nunca un botón que no pueda cumplir.
  La privada la crea la función y vive en `push_llave`; si se borra esa fila, **todas** las
  suscripciones dejan de servir y hay que cambiar `PUSH_KEY`.
- **Se ofrece donde la página declara `tarjeta: 'veredicto'`** (hoy Consolas), que además enlaza el
  manifest. Al pasar otra categoría a esa tarjeta entra sola; falta solo la línea del manifest.
- **Tres sitios, una sola pieza (`pintaPush`)**: la ventana de la tarjeta, la del histórico (debajo del
  botón de compra, con el correo plegado) y la página de precio de cada producto. En los dos últimos sale
  si la página enlaza el manifest, que es la marca de «activado»; guías y `/ofertas/` no lo llevan. Un
  aviso pedido en el histórico enciende su tarjeta (`cmx:aviso-pedido`).
- **`/sw.js` no guarda nada en caché ni intercepta peticiones**: enseñaría precios viejos.
- **En iPhone solo funciona desde la pantalla de inicio** (lo impone Apple). En Safari se ofrece el
  correo y los tres pasos para agregarla.
- Mismas reglas que el correo: ni el mismo precio dos veces, uno cada 48 h agrupado, y el enlace va
  a comparalo.mx con `#ver=<id>`, nunca al de afiliado. Si las tablas nuevas fallan, el correo sigue.
- **La notificación abre el historial del producto** (`/precios/<sec>/<slug>/`), que `alertas-enviar.mjs`
  resuelve con el mapa `cl-ppag` del listado y manda como `pagina`; sin historial, el listado con `#ver=`.
  Si bajaron varios, abre el que más bajó.
- **Medición:** `push_activar` es cada intento (con `resultado`); `push_activado`, solo permiso aceptado Y
  aviso guardado; `push_toque`, quien llega tocando una. En el Centro son `pushOk` y `pushToque`, y la vista
  Avisos enseña los celulares activos y los envíos, que salen de la base y no de GA4.
- **El botón se enciende cuando el aviso quedó pedido, no al tocarlo** (listados, guías y ofertas).
  Antes, quien salía con la ventana abierta se quedaba con un «Te avisamos» que era mentira.

**EN LAS PÁGINAS DE FAMILIAS EL AVISO VA CON EL ID DE LA VARIANTE (24-dic-2026).** Celulares y tablets
guardaban el aviso con el id del MODELO (`samsung-a16`) y `bajadas.json` lleva ids de variante, así que
no casaba con ninguna bajada y ese aviso no salía nunca. `idPrecio()` de `cmx-list.js` resuelve el id
(con `cfg.histId`) y `cmx-aviso-var:<favKey>` recuerda cuál se pidió, para poder quitarlo. Los pedidos
antes, y los de las guías, se resuelven con `modelos` de `assets/data/avisos/<favKey>.json`.

**La tarjeta de los listados (28-dic-2026, decisión de Alan: «me gustó mucho»).** Vale para las 38 categorías
con `tarjeta: 'veredicto'` y vive en `cardVeredicto()` y `cardTemu()` de `cmx-list.js`. Tocar la tarjeta
abre la tienda (Mercado Libre; si no lo vende, HONOR o Amazon) y **solo «Compáralo» elige el producto**.
«Compáralo», con el logo, y el aviso van arriba de la foto; el historial es un botón con la curva real, que
pinta `pintaCurvas()` con el archivo de `cmx-historico.js`: el máximo y el mínimo van donde ocurrieron y las
fechas de 10 en 10 días; la escala de precios vive solo en la gráfica grande, porque en la tarjeta no cabe. Un control nuevo dentro de la tarjeta necesita
`z-index: 1` en el bloque «Tarjeta con gráfica» de `cmx-list.css`, o el enlace de la tienda lo tapa.

**Tarjeta «veredicto» y `<main class="cl cl--v">`** (Consolas, Celulares Android, iPhone, Tablets, Laptops, Televisiones, Streaming, Lentes inteligentes, Freidoras, Controles, Cafeteras, Juegos, Audífonos, Smartwatches, Bocinas, Refrigeradores, Lavadoras, Ollas, Salas, Pokémon, Microondas, Estufas, Teclados y mouse, Croquetas, Juguetes para perro, Ropa para perro, Suplementos para perro, Transportadoras, los cinco listados de suplementos y las bicis eléctricas, de montaña y de ruta, para copiar a las demás): en escritorio
de 1200 px o más, el contador y las notas suben al hueco junto a «Filtros» y las tarjetas empiezan
debajo de la barra. Con chips de filtro puestos, el texto vuelve a su renglón.

### El envío diario (fase 2, dic-2026)

El paso **«Avisar por correo a quien sigue un producto que bajó»** de `precios-por-link.yml` corre
`scripts/alertas-enviar.mjs --aplicar` después de `generar-bajadas.js` y antes de
`generar-centro.js`. **El reparto es el mismo que en redes: el repo decide, el servidor ejecuta.**
El repo no tiene la `service_role` de Supabase ni la llave de Resend —un secret en Actions no se
puede leer, pero un JSON del repo se publica en comparalo.mx—, así que el script solo **toca el
timbre** de la Edge Function con una clave compartida (`ALERTAS_CRON_SECRET`, el MISMO valor como
secret del repo y como secret de la Edge Function). **Aquí nunca entra un correo:** la función
devuelve `{categoria, id, url, personas, avisado}` y los correos no salen de Supabase.

- `seguidos` (en la función) lista lo que alguien sigue, con `alertas_suscriptores!inner` filtrado a
  `estado=activo`: un alta sin confirmar no cuenta para nada.
- El script cruza eso con `bajadas.json` **por la URL guardada**, no por la clave de categoría. Es a
  propósito: la pareja `(favKey, favId)` con la que la página escribe los guardados **no siempre es
  la clave de `categorias.js`** —una alerta de magnesio llega como `suplementos_magnesio` y
  `bajadas.json` la llama `magnesio`—, así que cruzar por clave perdería avisos en silencio. Se
  prueban la `favKey` y todas las claves cuyo `file` apunte a esa misma página.
- La serie de 30 días sale de `historico-precios.json` con el mismo `expandir()` de siempre: tramos
  (`r`) más puntos de cambio (`p`), y **los huecos no se interpolan** (un día sin registro es un día
  pausado o sin stock, no un precio).
- `enviar` arma y manda el correo. Candados, todos dentro de la función: no se repite el aviso del
  **mismo precio** (`ultimo_aviso_precio`), **uno cada 48 h** por persona agrupando sus productos
  (`HORAS_ENTRE_ENVIOS`), tope de **8 fichas** por correo ordenadas por % de bajada (`TOPE_FICHAS`),
  y `ultimo_aviso_precio` se escribe **solo** en las fichas que de verdad viajaron en ese correo —si
  se marcaran todas, las que no entraron por el tope no volverían a avisarse nunca.
- **La gráfica va en barras HTML**, no en SVG: Gmail borra el SVG en línea y no ejecuta JS. Solo las
  **3 primeras** fichas la llevan (`CON_GRAFICA`); el resto va en lista, porque 8 gráficas hacen un
  correo que ningún cliente pinta igual. Una serie de menos de 7 días no dibuja nada, y un precio
  plano sale como barras a media altura en vez de todas pegadas al borde.
- Sin la clave el script **no manda nada y termina bien** (`exit 0` + `continue-on-error`): una
  pieza por conectar no puede tumbar la corrida de precios del sitio entero.
- **El correo lleva al PRODUCTO, no al listado** (`#ver=<id>`, 4-dic-2026). Cada ficha enlaza a
  `/<categoria>/?utm…#ver=<id>` y `cmx-list.js` deja la lista con ESE producto y un chip
  («Tu aviso: …») para quitarlo. Sin esto el correo decía «bajó este» y soltaba a la persona en
  una lista de sesenta a buscarlo otra vez, que es la fricción que hace que un aviso no sirva de
  nada. Detalles que no son capricho: empareja por id y, si no, por el enlace de la tienda —el id
  guardado sale de la tarjeta, pero el del panel o el de la ventana del histórico puede ser el de
  una variante—; si no lo encuentra **no filtra nada**, porque la lista completa es mejor que una
  página vacía cuando el producto ya se retiró; y se aplica también en `hashchange`, porque dos
  productos de la misma categoría en un mismo correo son dos enlaces que solo se diferencian en el
  hash y el segundo no recarga la página. Evento GA4 `aviso_abrir_producto`, con `encontrado`.
  Funciona en las **24 categorías que usan `cmx-list`**; en las otras 8 el enlace cae en la
  categoría, como antes.
- **`/avisos/?t=<token>`, la página de quien recibe** (4-dic-2026). El correo la enlaza arriba
  («Todo lo que sigues, en una página») y en el pie, y el pie separa **«Ver mis avisos»** de
  **«Darme de baja»**: con un solo enlace que decía «administrar o darme de baja», quien solo
  quería mirar tenía que hacer clic en algo que nombra la baja. `/alertas/baja/` sigue existiendo
  y es la que tiene que seguir siendo, porque es la URL de la cabecera `List-Unsubscribe`
  (RFC 8058). Como la de baja, **no da de baja a nadie al abrirse**: los antivirus abren los
  enlaces solos.
  Cada producto sale con foto, precio de HOY, cuánto cambió desde que lo siguió, su histórico (el
  mismo `cmx-historico.js` del listado), «Ver en Mercado Libre» y «Ver la ficha» (que usa el
  `#ver=` de arriba). Eso **no sale de la base de alertas**, que solo guarda lo que la persona vio
  al suscribirse, sino de `assets/data/avisos/<favKey>.json`.
- `scripts/generar-avisos-catalogo.js` — escribe esos 24 archivos desde **el array de cada
  página** (no desde `merged-admin.json`: el id de la base no siempre es el de la página, y el
  precio que importa es el que ve el visitante). Corre tras `sync-pausas.js` en
  `precios-por-link.yml`, `publicar-nuevos.yml` y `aplicar-productos.yml`. **A los dos últimos les
  faltaba hasta el 23-dic-2026**, así que un producto recién publicado o rescatado no tenía ficha
  en `/avisos/` hasta la corrida de las 6:00 del día siguiente: a quien pulsaba «Avísame si baja»
  el alta le quedaba en la base y la página no tenía nada que enseñarle. Se vio al dar de alta 12
  bicis de montaña y encontrar que el iPhone 18 Pro 1TB y el iPhone 16 256GB, publicados el día
  anterior, seguían fuera de `avisos/celulares-iphone.json`. **La clave del
  archivo es el `favKey` de la página**, porque es la que viaja a la base de alertas y lo único
  que `/avisos/` recibe: magnesio es `suplementos_magnesio` y iPhone es `celulares-iphone`.
  Dentro va además la clave del HISTÓRICO —una tercera forma: `magnesio`, `celulares_iphone`— y
  la URL del listado, para que la página no lleve escrita una tabla de equivalencias que se
  desincronice en silencio. No es `catalog-mini.json` porque aquel lo publican 12 categorías con
  las especificaciones enteras (62 KB solo laptops) y aquí hacen falta las 32 con cuatro campos.
- `resumen` devuelve solo cuentas → `scripts/alertas-report.json` (que se commitea, así que **no
  lleva ni un correo**) → `generar-centro.js` lo pone en `alertas` de `datos.json` → el Centro lo
  enseña como el KPI **«Avisos de precio»** y avisa si la corrida no pudo hablar con la función
  (nadie recibió nada), si Resend rechazó algún correo o si hay 3 o más altas sin confirmar.

## La app instalable (30-dic-2026)

El sitio se puede instalar como app (PWA) sin pasar por ninguna tienda: es la misma web a pantalla completa.
**Se actualiza sola porque `/sw.js` no guarda nada en caché**: no ponerle caché ni `fetch`, o la app enseñaría
precios viejos. Piezas: `manifest.webmanifest`, los iconos de `assets/img/app/`, `assets/js/cmx-app.js` y `/app/`.

- **Todo control con `data-cmx-app-install="<origen>"` instala de un toque** donde el navegador da el aviso
  (Chrome y Edge); donde no (iPhone, Firefox, el navegador de Facebook o Instagram) lleva a `/app/`, que explica
  los pasos. Hoy: el pie («Recursos»), la fila del menú de `site-nav.js` y el botón de `/app/`. Dentro de la app
  instalada se esconden solos.
- **Las líneas de cada página las pone `sync-site.js`** (manifest, icono de iPhone, `theme-color`, `cmx-app.js`),
  y también las llevan las plantillas de los generadores que reescriben páginas enteras (tops, tiendas, páginas
  de precio, eSIM). `check-site.js` revisa el manifest y sus iconos, no cada página.
- **`data-app` en el manifest no es adorno.** `cmx-alertas.js` usa «la página enlaza el manifest» como marca de
  que ahí se ofrecen las notificaciones al celular. El manifest que agrega `sync-site.js` lleva `data-app` y no
  cuenta: así guías y `/ofertas/` se instalan sin ofrecer notificaciones. Para activarlas en una página, su
  manifest va **sin** `data-app`.
- **No se llama «app de la tienda» ni se anuncia como de App Store o Google Play.** Los enlaces de afiliado se
  abren fuera de la app; falta probarlo en un celular real con cada tienda.
- Eventos: `app_instalar` (`origen`, `resultado`: aceptada | rechazada | sin_aviso, `plataforma`),
  `app_instalada` y `app_abrir` (una vez por sesión, abierta desde el icono). Las visitas desde el icono llegan
  con `utm_source=pantalla_inicio`. Ninguno es un clic a tienda.

## El buscador del sitio (dic-2026)

Hasta el 22-dic-2026 las dos cajas de búsqueda —la del menú de escritorio (`js/nav-search.js`) y
el panel que abre «¿Qué quieres comparar?» (`js/site-nav.js`)— solo conocían las 37 categorías de
`js/categorias.js`. Escribir una marca, un modelo o cualquier otra cosa no devolvía NADA, aunque
el sitio tenga 3,000 productos: quien escribe «samsung» no busca una categoría, busca lo nuestro
de Samsung, que está repartido en seis listados distintos.

- `js/buscador.js` — **el motor, uno solo para las dos cajas.** Contesta en tres bloques:
  CATEGORÍAS (lo de siempre), **POR MARCA** (una fila por categoría con su cuenta: «Samsung en
  Televisiones · 37 productos») y **PRODUCTOS** (el producto concreto, con su precio).
  Tolera erratas a propósito y acotado: distancia de edición de 1 desde 4 letras y de 2 desde 8,
  solo contra palabras de largura parecida y valiendo menos cuanto más lejos («nespreso» tiene
  que ganarle a «espresso»). Con tres letras o menos no hay tolerancia: casaría con todo. Los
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

## Compáralo eSIM (dic-2026)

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
  «gratis» junto a los banners, solo códigos asignados en Awin. **Ninguna** de las tres tiendas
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

## Validación

`node scripts/check-site.js` revisa en todas las páginas: GA4 presente, onboarding presente, tag de
afiliado correcto, sin links a `.html` de categorías, sin URLs sin barra tipo `/celularesalta-gama`,
y que los scripts inline y el JSON-LD no tengan errores de sintaxis. Además revisa el registro de
categorías: que toda categoría de `merged-admin.json` esté en `scripts/categorias.js`, que su página
exista con el array declarado y que tenga el bloque `/*PAUSAS*/` (si no, pausar un producto en el
gestor no lo quitaría del sitio). Si falla, no hacer push.

**Las guías comparan contra el listado de su categoría (dic-2026).** El botón «Comparar» de una
guía `cg` manda al listado con `url#comparar=id1,id2…` y ese listado busca los ids en SU array,
así que un `modeloBase` que no sea un id del listado no abre nada. El 2-dic-2026 la guía de
laptops llevó un día en vivo con slugs inventados (`hp-255-g10`) y el botón no hacía nada, en
silencio. Ahora `check-site.js` lee el array que la guía le pasa a `CMX_GUIA` en `familias`,
resuelve `compare.url` en `categorias.js` y exige que cada `modeloBase` sea un id de ese listado
(en las páginas de familias vale el `modeloBase` de la familia, que es lo que la página usa como
id). Solo mira ese array: los `preciosIp` de las guías de iPhone también llevan `modeloBase`, pero
esos son `dbId` de la base. Deuda conocida y anotada en `GUIAS_DEUDA`: las tres guías de GTA 6
mezclan consolas y juegos —dos listados, y el botón solo abre uno— y llevan fichas que ya no
están en `/videojuegos/consolas/`; arreglarlas es elegir con qué producto del listado se queda
cada ficha, o sea trabajo editorial.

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

**Límites de buscador (nov-2026).** En toda página indexable, `check-site.js` exige además que el
`<title>` no pase de **70 caracteres** y que la `meta description` quede entre **25 y 160**. Son los
límites que Bing Webmaster Tools marca como ERROR, y Bing empezó a mandar tráfico real al sitio en
nov-2026. El 27-nov-2026 había 33 páginas fuera de rango (17 títulos, el peor de 99 caracteres, y 28
descripciones, la peor de 229) y **se reescribieron todas**, así que el check **no lleva lista de
excepciones**: aplica a toda página indexable y no hay deuda que arrastrar. Al escribir un título,
cuenta los caracteres (`node -e "console.log('…'.length)"`) y recorta el adorno antes que el término
por el que la página posiciona. Las imágenes de PRODUCTO llevan `alt` descriptivo; `alt=""` se queda
solo en lo decorativo, donde el texto de al lado ya nombra la imagen.

`node scripts/validar-datos.js` revisa los JSON de datos (la base, los reportes, el histórico,
`descuentos.json`, `catalog-mini.json`, la papelera): que no tengan marcas de conflicto de git, que se puedan
leer y que `merged-admin.json` no se haya quedado vacío. Corre en cada push y antes de cada commit
de los workflows. Es la red que faltaba el 16-nov-2026, cuando `git add` + `git commit` publicaron
la base con marcas de conflicto sin que nada fallara.

## Diseño

Plantilla de referencia: `/electrodomesticos/freidoras/`. Colores `--ac:#006847`, `--ml:#f0c000`,
`--amz:#f90`. Fuente **Asap** (Google Fonts, 24-dic-2026: Satoshi se veía hecha con IA); solo el logotipo y las tarjetas de redes siguen con Satoshi. Antes de dar por terminado un cambio visual, probarlo en el
navegador (`.claude/launch.json` levanta el sitio en http://localhost:8765).
