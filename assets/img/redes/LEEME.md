# Imágenes para las publicaciones de redes

Aquí viven las imágenes propias de los posts de Facebook e Instagram: las que haces tú
(Meta AI, Canva, lo que sea) en vez de usar la foto del producto de Mercado Libre.

**Por qué tienen que estar aquí y no en el Centro de Control:** Instagram no acepta que le
subas un archivo. Exige una **URL pública** y es Meta quien se baja la imagen desde sus
servidores. El Centro es un artifact publicado: no puede guardar archivos ni servirlos. Así
que la imagen vive en el sitio, igual que el video de un reel.

## Cómo subir una

1. Abre esta carpeta en GitHub:
   https://github.com/alancamachorespaldo-hue/compara.mx/tree/main/assets/img/redes
2. **Add file → Upload files**, arrastra la imagen y confirma (se puede desde el celular).
3. En 1-2 minutos queda en `https://comparalo.mx/assets/img/redes/<nombre del archivo>`.
4. En el Centro, en el módulo Redes sociales, elígela en «Imagen».

## Lo que Instagram exige (y el Centro revisa antes de publicar)

- **JPEG.** Ni webp ni png: los rechaza o los pinta mal.
- **Proporción entre 4:5 y 1.91:1** (de 0.8 a 1.91 de ancho ÷ alto). Lo cuadrado (1:1) y lo
  vertical de 1080×1350 son lo que mejor se ve.
- **Ancho mínimo 320 px**, y menos de 8 MB.
- Nada de fotos de Amazon ni de precios de Amazon dentro de la imagen: es regla del programa
  de afiliados y `publicar-redes.mjs` la hace cumplir.

## Nombres

Sin espacios ni acentos (un espacio en una URL se convierte en `%20` y Meta a veces no lo
sigue). Algo como `cafetera-oster-dic2026.jpg`.
