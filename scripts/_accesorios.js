/**
 * Accesorios que viven dentro de una categoría sin ser lo que la categoría vende: un soporte de
 * $105 no es «la bocina más barata». No entran en las cuentas ni en la tabla de los más baratos
 * (sync-min30.mjs y sync-respuestas.mjs). La página los manda al final con `alFinal`.
 */
const ACCESORIO = {
  tecnologia_bocinas: /^(?:pared|de mesa|soporte)\b/i,
  refrigeradores: /^bomba\b/i,
  ollas: /sart[eé]n el[eé]c/i,
  videojuegos_juegos: /amiibo|protector/i,
};
export const esAccesorio = (clave, nombre) => !!(ACCESORIO[clave] && ACCESORIO[clave].test(nombre || ''));
