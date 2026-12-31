# Analítica: GA4, Search Console y visitantes

> **Léelo cuando** vas a tocar `analitica.mjs`, eventos, KPIs, metas, campañas o el historial de visitantes, o a abrir el sitio en vivo para revisarlo.

- **Analítica (GA4 + Search Console, nov-2026).** `analitica.mjs [--dry-run] [--solo=ga4|gsc]` pregunta
  a la **GA4 Data API** y a la de **Search Console** y escribe `scripts/analitica.json`, que es lo que lee
  la sección Analítica del Centro. Corre en `analitica.yml` (**cada 6 horas**: 1:30, 7:30, 13:30 y 19:30 CDMX; la de
  las 7:30 iba media hora después de los precios, cuando estos tenían horario) y **no en el navegador**: las dos APIs piden credencial de servidor y una página del artifact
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
  `affiliate_click_amazon` + `affiliate_click_amz` **+ `affiliate_click_honor`** **+ `affiliate_click_temu`** **+ `affiliate_click_xiaomi`** **+ `affiliate_click_lentesworld`** (Temu entró el 25-dic-2026, mismo escalón; HONOR entró el
  24-dic-2026: su botón ya mandaba el evento desde dic-2026, pero aquí no se sumaba y el Centro no
  enseñaba ni un clic a HONOR; si el KPI sube ese día, es el escalón, no una mejora); es lo más cerca
  de una venta que vemos, porque la conversión ocurre ya dentro de la tienda. Va también por separado
  (los de eSIM NO se suman: ni `affiliate_click_esim` ni `click_banner_eSIM_inicio`) como `clicsHonor` y como «Clics a HONOR» en el Centro (métrica de metas y desglose de la tarjeta). `analitica-resumen.js` imprime en Markdown cómo le fue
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
