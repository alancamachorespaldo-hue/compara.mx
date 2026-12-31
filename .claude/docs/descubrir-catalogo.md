# Buscar productos nuevos en el catálogo de Mercado Libre

> **Léelo cuando** vas a correr o cambiar `descubrir-catalogo`, o a declarar una categoría en el descubrimiento.

## Cómo se descubre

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
  responde **200 en todas las categorías con descubrimiento** (28 cuando se midió) y da de 34 a 50 términos de búsqueda reales (tope de 25,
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
  nombre comercial**. Tampoco se puede saber aquí si el producto tiene vendedor hoy (ver «Las dos fuentes», abajo). Piloto: Proteína (570 productos de la categoría, 569 que no teníamos, en
  29 llamadas). Historial de búsquedas en `scripts/busquedas-catalogo.json`, que guarda también
  los términos de tendencia de esa corrida: sin ellos el historial no explicaría por qué una
  corrida encontró más que la anterior con la misma lista escrita en `categorias.js`.
  **El tope es por categoría y es el que manda en cuánto entra**: 300 por defecto, y el reporte
  dice cuántos candidatos se quedaron fuera por él («⚠ 2,122 … vuelve a correrla o súbelo»), que
  antes no se decía en ninguna parte. No es barra libre porque cada mil fichas pesan ~1.8 MB en el archivo de esa categoría (`bandeja-<clave>.json`) y el Centro se lo baja entero al abrirla.

## Las dos fuentes y por qué no se puede saber si se vende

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

## Cobertura por categoría y qué se aprendió

**EL DESCUBRIMIENTO CUBRE CASI TODO EL REGISTRO (27-nov-2026).** Una categoría entra si tiene bloque `descubrir` en `categorias.js`. Después del piloto (Proteína) y de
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

- Cobertura de atributos, por si hay que decidir qué exigir: televisiones es la mejor de todas
  (pulgadas 138 de 140 activos, resolución 116, panel 112), laptops y lavadoras van bien (RAM 74
  de 76, capacidad 57 de 62), y los suplementos son los peores — los datos por porción (EPA, DHA,
  mg de magnesio, las B, UI de vitamina D) viven en texto libre y se escriben a mano, igual que
  `proteinaPorPorcion`.

## Workflow

- `descubrir-catalogo.yml` ("Buscar catálogo en API de Mercado Libre") — **manual a propósito**
  (descubrir productos es una decisión, no una rutina): **categoría** como texto (`todas`, una
  clave de `categorias.js` o varias con coma; es texto porque `choice` admite 20 opciones y hay más categorías que eso), **fuente** (`ambas` por defecto | `busqueda` | `ranking`), tope (300 por
  defecto, por categoría), tendencias y aplicar. **`ambas` es el valor por defecto desde el
  9-dic-2026**: con `ranking` la corrida solo pide `/highlights`, que da ~20 por categoría y
  están casi todos en la bandeja, así que guardaba uno o dos y parecía que la búsqueda estaba
  rota — las 28 corridas del historial anterior eran todas de ranking. En iPhone el
  ranking de MLM1055 son los más vendidos de TODAS las marcas y da ~2 iPhones por corrida, así que
  ahí la fuente útil es `ambas`. Su resumen sale como una tabla con una fila por categoría.
  Corre `descubrir-catalogo.mjs`, regenera el Centro, valida y commitea solo la bandeja, el
  historial y los JSON del Centro. No escribe `merged-admin.json` ni ninguna página; comparte el
  `concurrency: datos-comparalo` porque también commitea en main.
