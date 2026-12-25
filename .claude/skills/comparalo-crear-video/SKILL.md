---
name: comparalo-crear-video
description: Crea un video vertical (reel) de comparalo.mx a partir de una idea y lo publica en Facebook e Instagram — guion, capturas reales del sitio, precios del historial, voz juvenil en español (Kokoro), música original al ritmo de los cortes, montaje MP4 y publicación con visto bueno. Úsala cuando Alan diga "haz un video de X", "crea un reel de X", "video promocional de la categoría X", "tengo una idea para un video" o "publica un video en redes".
---

# Crear un video de comparalo.mx a partir de una idea

De una idea a un reel de 25 a 45 s (1080×1920) con el branding de la casa. El primero fue el de Celulares Android (24-dic-2026). Lee `CLAUDE.md` antes: sus reglas de git, GA4 y redes mandan aquí.

Las herramientas están en `herramientas/`, junto a este archivo. Todo lo que generan vive **fuera del repo**, en `~/comparalo-video/` (`videos/<slug>/`, `sitio/`, `kokoro/`). No hace falta ffmpeg.

## Reglas que no se rompen

1. **Publicar es irreversible.** Solo con un sí de Alan a ESE video y ESOS textos. Aprobar la idea o el guion no es aprobar la publicación.
2. **Ningún precio se teclea.** Las escenas llevan `serie: "categoria|id"` y las cifras salen del historial. Lo que afirmen los titulares y la voz ("bajó más de cinco mil") se comprueba contra lo que imprime `captura.mjs`.
3. **Nunca la cantidad exacta de productos.** Se escribe `{N}` y sale «más de 100», «más de 150»… en pantalla, voz y textos.
4. **Solo se enseña lo que el sitio hace hoy.** Las capturas son de la versión publicada (`origin/main`). La notificación usa una bajada que ocurrió de verdad.
5. `#Publicidad` en el video y en los dos textos; nunca enlaces de afiliado ni imágenes de Amazon.
6. No se da de alta ningún aviso ni se manda nada a GA4: `captura.mjs` solo abre la ventana y se detiene si GA4 no está apagado.
7. No puedes escuchar el audio. Dilo: la voz la aprueba Alan de oído.

## Paso 1 — De la idea al guion

```bash
cd .claude/skills/comparalo-crear-video/herramientas
node datos.mjs                    # lista de categorías
node datos.mjs televisiones 12    # productos con historia que contar
```

Dice también si la categoría tiene la **tarjeta nueva**; sin ella no existen «¿buen precio?» ni la notificación al celular.

Para elegir producto:
- Compara `hoy` con `habitual` (la mediana), no solo con `max`. Si `hoy` ≈ `habitual`, el máximo fue un pico: no lo presentes como gran bajada.
- Si sale `⚠ salto`, abre la ficha y confirma que es el mismo producto antes de usarlo.
- Que sea reconocible y que la foto se entienda en chico.

Un solo mensaje por video. Estructura que funciona: **gancho (≤4 s) → qué es → 2 a 4 funciones → cierre**. Adapta las escenas a la idea; no repitas siempre las siete del primero.

Enseña a Alan el guion en una tabla (escena, texto en pantalla, voz) y espera su visto bueno **solo si la idea es ambigua**; si es clara, haz el video y que opine viéndolo.

## Paso 2 — `~/comparalo-video/videos/<slug>/video.json`

El slug va con mes o fecha (`televisiones-enero-2027`): es el nombre del archivo publicado y de la campaña de GA4, y no se reutiliza.

```json
{"slug":"…","nombre":"Pantallas · enero","pagina":"/entretenimiento/televisiones/","femenino":true,
 "escenas":[
  {"tipo":"precio","serie":"televisiones|169","nombre":"Samsung 65″ Crystal 4K","titulo":"65 pulgadas","resaltado":"y miles menos","voz":"Esta pantalla bajó más de cinco mil pesos. ¿La viste?"},
  {"tipo":"lista","titulo":"Más de {N} pantallas","resaltado":"en un solo lugar","voz":"En comparalo.mx hay más de {N} pantallas, en un solo lugar."},
  {"tipo":"cierre","voz":"Filtra, compara y decide. comparalo.mx. Es gratis."}],
 "publicacion":{"gancho":"¿Vas a cambiar de pantalla? 📺","intro":"En Compáralo tienes más de {N} pantallas:","puntos":["✅ …"],"hashtags":["Pantallas","Ofertas"]}}
```

| `tipo` | Qué enseña | Campos propios |
|---|---|---|
| `precio` | Foto y precio que baja, con −% | `serie`, `nombre` corto |
| `lista` | El listado en un teléfono (cuenta los productos para `{N}`) | `url` si no es `pagina` |
| `veredicto` | Tarjeta «¿buen precio?» · tarjeta nueva | `id` opcional |
| `comparar` | Elegir 3 + tabla + el más barato | `ids` opcional: 3 ids de los primeros del listado |
| `historial` | Gráfica de 30 días | `serie`, `nombre`; `url` de `/precios/…` si existe |
| `aviso` | Botón → notificación en pantalla bloqueada · tarjeta nueva | `serie` con bajada reciente, `nombre`, `nota` |
| `captura` | Cualquier página del sitio, desplazándose (guías, eSIM, ofertas) | `url`, `baja` (px), `ocultar` (selector) |
| `texto` / `pasos` | Tarjetas de texto / numeradas, 5 como máximo | `lineas` / `pasos` |
| `cierre` | Logo, tres pasos, dominio y aviso legal. **Siempre la última** | `pasos` (3) |

- `titulo` + `resaltado`: hasta ~18 caracteres cada uno. Todas las escenas salvo el cierre los llevan.
- `voz`: frases cortas y hablables, **números con letra**. `comparalo.mx` se pronuncia solo. `femenino: true` si es «las pantallas» («doscientas»).
- `fondo`: `verde` o `claro`; sin él se alternan.
- Escena de otro tipo: se añade en `TIPO` de `escena.html` y su captura en `captura.mjs`.

## Paso 3 — Producir

```bash
node captura.mjs <slug>          # ~1 min; repite sueltas con: captura.mjs <slug> 2,5
node voz.mjs <slug>              # ~1 min; también calcula la duración de cada escena
node render.mjs <slug> muestra   # hoja cap/hoja.jpg: MÍRALA antes de seguir
node render.mjs <slug> todo      # 2–3 min, en segundo plano; si se corta, repítelo y retoma
node monta.mjs <slug>            # ~1.5 min; monta y comprueba el MP4
```

Van en ese orden: no lances `monta` hasta que `render todo` diga `✓`. Si algo sale con `✗`, arréglalo; no lo rodees. Con poca memoria libre (<1 GB) Chrome no arranca: espera o pide a Alan cerrar programas, no mates los suyos.

En la hoja revisa: textos sin cortar ni encimar, fotos cargadas, precios iguales a los impresos, y que la voz no prometa algo que la escena no enseña. Con `muestra 1.2,8.4` ves otros instantes.

Entrega `out/video.mp4` con SendUserFile, copiándolo antes a la carpeta de trabajo si el panel no lo abre desde fuera. Di qué precios lleva y de qué día son.

**Ajustes habituales.** Voz: por defecto mezcla Alex + Liam, la que Alan eligió; se cambia con `"voz":{"mezcla":"em_alex:1","velocidad":1.1,"tono":1.08}` (más `tono` = más joven). Si pide otra voz, manda muestras de 2 frases antes de rehacer el video. Música: `mezcla.html` (120 bpm; por eso las escenas duran múltiplos de 0.5 s). Si solo cambia el audio y no las duraciones, basta con `voz` + `monta`.

## Paso 4 — Publicar, solo con el visto bueno

```bash
node publica.mjs <slug> textos              # escribe y valida los dos textos; enséñaselos a Alan
node ~/comparalo-video/sitio/scripts/check-site.js
node publica.mjs <slug> subir               # ensayo; con --aplicar hace push de SOLO el video y espera a verlo en línea
node publica.mjs <slug> publicar            # ensayo; con --aplicar publica en Facebook e Instagram
```

- Subir al sitio también es público: pide permiso si no lo ha dado.
- Si los precios son de otro día, vuelve al Paso 3 desde `captura.mjs`: un precio viejo no se anuncia.
- Avisa si choca con las publicaciones automáticas (ofertas desde las 9:00, resúmenes a las 19:00 y 20:00 CDMX).
- **Nunca repitas `publicar` por las dudas**: mira antes la corrida y `redes-report.json`. Un reel duplicado hay que borrarlo a mano.
- Al terminar di qué confirmó Meta y pide a Alan revisar en su celular el audio y que los botones no tapen textos. El enlace de Instagram del reporte no abre: que entre por el perfil.
- No borres del sitio el MP4 recién publicado; Meta lo descarga de ahí.

## Instalar Kokoro (solo si falta `~/comparalo-video/kokoro/model.onnx`)

`bash instala-kokoro.sh` descarga de Hugging Face `onnx-community/Kokoro-82M-v1.0-ONNX` (Apache-2.0, ~326 MB) más `onnxruntime-node` y `espeakng-loader`. **Pide permiso a Alan antes**, con esos datos. Hace falta también Python y Google Chrome.
