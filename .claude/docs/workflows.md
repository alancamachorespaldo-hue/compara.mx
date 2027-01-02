# GitHub Actions

> **Léelo cuando** vas a lanzar, crear o tocar un workflow, o una corrida falló.

- `precios-por-link.yml` ("Precios por enlace de afiliado") — **el workflow de precios mientras
  la API esté cerrada**: **a las 7:00, 13:00 y 20:00 CDMX desde el 1-ene-2027** (sin cron: ver «Las tres corridas»), también manual, con selector de categoría, de aplicar y de
  tope de salto. Corre `precios-por-link.mjs --aplicar` y después el pipeline de siempre
  (`generar-admin.js`, histórico, `generar-catalog-mini.js`, descuentos, `generar-bajadas.js`,
  `sync-pausas.js`, `sync-hub-counts.js`, `sync-guias-precios.js`, `generar-ofertas.js`,
  `generar-centro.js`, `check-site.js`, `validar-datos.js`) y hace commit. Como abre cada enlace,
  cubre también la capa de links que hacía `revisar-disponibilidad.yml` los domingos. Su resumen
  avisa si el freno paró la corrida y si la API volvió.
- `update-prices.yml` y los cinco `update-prices-<categoria>.yml` **se borraron** el
  25-nov-2026: su paso de precios llamaba a la API cerrada y el de disponibilidad fallaba a
  propósito, tumbando la corrida entera a mitad del pipeline.

- `revisar-disponibilidad.yml` ("Revisar disponibilidad en ML (DORMIDO…)") — **dormido**: su
  capa 1 es la API de precios. Desde el 26-nov-2026 lo dice su propio nombre y además **sondea la
  API en el primer paso**: si sigue cerrada, falla en 5 segundos y el resumen de la corrida
  explica qué workflow usar en su lugar. Antes tardaba 5 minutos en abrir 1,200 fichas para
  terminar en rojo sin escribir nada, y el nombre invitaba a lanzarlo justo cuando uno buscaba
  comprobar disponibilidad. Lo que hacía su capa de links lo hace ahora en cada corrida `precios-por-link.yml`, que abre cada enlace de todos modos. Era: domingos 5:00 CDMX y
  manual (con opciones de aplicar/links/umbral). Corre la revisión completa **con la capa de links**,
  pausa lo caído, aplica pausas a las páginas, regenera el gestor y valida. La capa rápida ya corre
  dentro de `precios-por-link.yml`.

- `sync-productos.yml` — al cambiar `productos.json` o `merged-admin.json`, corre `sync-html.js`.
- `check-site.yml` — corre `check-site.js` y `validar-datos.js` en cada push y PR.
- Secrets: `ML_CLIENT_ID`, `ML_CLIENT_SECRET`, `ML_REFRESH_TOKEN`.
- **Ningún workflow usa `git stash`.** Confirman primero y después hacen `git fetch` + `git rebase`;
  si el rebase choca, abortan y fallan. Comparten `concurrency: datos-comparalo`, porque escriben `merged-admin.json`; la excepción es `precios-honor.yml`, con grupo propio para no cancelar una corrida grande que esté en cola (espera a que terminen las demás). El 16-nov-2026 un `git pull --rebase --autostash` de dos corridas
  traslapadas publicó la base con 1,065 bloques de conflicto; no volver a meter stash aquí.

## Todos los workflows de un vistazo (31-dic-2026)

| Archivo | Cuándo corre | Detalle en |
|---|---|---|
| `precios-por-link.yml` | 7:00, 13:00 y 20:00 CDMX desde la computadora de Alan, y manual | `precios-y-enlaces.md` |
| `precios-respaldo.yml` | por si la computadora está apagada: lanza la corrida que falte | esta página |
| `bitacora.yml` | solo, al terminar cada corrida de precios o de productos, y al subir los de Temu | esta página |
| `revision-precios.yml` | al marcar Alan «Enviar» en la lista «Revisar N precios», o al cerrarla; a mano solo rearma la lista | `precios-y-enlaces.md` |
| `precios-honor.yml` (HONOR, Xiaomi y LentesWorld) | diario, 16:17 UTC, y manual | `tiendas-honor-xiaomi-lentes.md` |
| `publicar-honor.yml` | manual, con el JSON del Centro | `tiendas-honor-xiaomi-lentes.md` |
| `descubrir-catalogo.yml` | manual | `descubrir-catalogo.md` |
| `publicar-nuevos.yml`, `eliminar-bandeja.yml` | manual, con el JSON del Centro | `bandeja-altas.md` |
| `aplicar-productos.yml` | manual, con el JSON del Centro | `editar-productos.md` |
| `aplicar-nutrimental.yml`, `exportar-fotos-nutrimental.yml` | manual | el encabezado del propio workflow |
| `publicar-redes.yml`, `redes-cola-guardar.yml` | manual | `redes.md` |
| `redes-cola.yml` | cada media hora, 8:00 a 21:30 CDMX | `redes.md` |
| `avisos-celular.yml` | manual (`alertas-enviar.mjs --solo-celular`) | `alertas-y-avisos.md` |
| `analitica.yml` | cada 6 horas | `analitica.md` |
| `esim-catalogos.yml` | diario, 6:20 CDMX | `esim.md` |
| `sync-productos.yml` | al cambiar `productos.json` o `merged-admin.json` | `paginas-y-datos.md` |
| `check-site.yml` | en cada push y PR | `CLAUDE.md` |
| `revisar-disponibilidad.yml` | dormido | `precios-y-enlaces.md` |

## Las tres corridas de precios (1-ene-2027, decisión de Alan)

A las 7:00, 13:00 y 20:00 CDMX, porque los precios cambian varias veces al día. Las lanzan dos tareas de Windows,
«Comparalo - corridas de precios» (a esas horas, en UTC para que el horario de verano de Juárez no las mueva) y «… (repaso)» (cada
media hora, por si se perdió una). Las dos corren `scripts/precios-a-su-hora.mjs`: si la última hora fija ya pasó y nadie la ha lanzado, la lanza.
Para cambiar las horas: `HORAS` de ese script y los disparadores de la primera tarea. Necesita la computadora encendida y la sesión iniciada (el acceso de
`gh` vive ahí); si no, `precios-respaldo.yml` la lanza tarde. Su cuaderno es `scripts/.precios-hora.log`.
Con tres al día, lo que se confirma «en 2 o 3 corridas» (enlaces muertos, subidas repetidas) se resuelve el mismo día.

**Publicar mientras corre ya no la tumba (1-ene-2027).** La primera de las 13:00 se perdió porque otra sesión subió una categoría a media
corrida y chocaron los archivos generados. Ahora `precios-por-link.yml` guarda lo que leyó (`--lecturas`), parte de lo recién publicado y
aplica ahí las mismas lecturas, sin volver a abrir los enlaces; lo intenta dos veces.

## La bitácora de corridas (1-ene-2027, pedida por Alan)

Un issue por mes, «Bitácora de corridas · mes», asignado a Alan: cada corrida deja un comentario y GitHub le avisa, también si falló.
Lo escribe `scripts/bitacora.mjs` comparando la base antes y después del commit de esa corrida. Un workflow nuevo se agrega en
`bitacora.yml` (por su `name:`) y en `COMMITS`. No van ahí las redes, la analítica ni los chequeos: serían decenas de avisos al día.
Sin ningún enlace, porque llega por correo y Alan lo pidió así. La lista de revisión nace como informe sin enlaces (eso manda GitHub por
correo) y al minuto se edita para ponerle casillas y la ficha de cada producto por su ID, nunca el `meli.la`.
