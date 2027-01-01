/**
 * El artículo que lleva el nombre de una categoría, en plural y en singular.
 *
 * Lo comparten los scripts que escriben texto en las páginas (sync-historico-texto.mjs,
 * sync-respuestas.mjs). Existe porque la regla general —«termina en -as» → femenino—
 * acierta en 25 de las 29 categorías, y en las otras cuatro produce «los freidoras» o
 * «las microondas», que en un sitio de compras cuesta confianza. Esas cuatro se escriben
 * a mano: adivinar el género en español por la terminación no tiene arreglo.
 *
 * El singular sale del plural (las → una, los → un), así que una sola tabla basta.
 */

const ARTICULO = {
  laptops: 'las', tecnologia_tablets: 'las', microondas: 'los', omega3: 'los', televisiones: 'las',
  // «bicis» no termina en -as y la regla las daría por masculinas.
  bicis: 'las', bicisMontana: 'las', bicisGravelRuta: 'las',
  // Las claves «…Ded» son la MISMA categoría con otra página; sin ellas aquí,
  // las 33 páginas de precio de bicis decían «todos los bicis de montaña».
  bicisMontanaDed: 'las', bicisElectricasDed: 'las', bicisGravelDed: 'las',
  // El título manda sobre la regla: «Transportadoras y mochilas para perro» TERMINA en «perro»,
  // así que la regla la daría por masculina y escribiría «los transportadoras».
  mascotas_perros_transportadoras: 'las', mascotas_perros_suplementos: 'los',
  // «Juguetes para perro» termina en «perro», así que la regla la daría por masculina y acierta
  // por casualidad; se escribe igual para que no dependa de eso. Ropa es femenina y su nombre
  // de _nombres.js es «prenda / prendas de ropa para perro», que sí se puede decir en singular,
  // así que juguetes entra en PLURALIA y ropa no.
  // OJO: aquí va el artículo PLURAL ('las', no 'la'), porque articuloSingular() deduce el género
  // comparando contra 'las'; con 'la' escribiría «un prenda para perro».
  mascotas_perros_juguetes: 'los', mascotas_perros_ropa: 'las',
  pokemon_tarjetas: 'los',
  pokemon_peluches: 'los',
  pokemon_tazos: 'los',
  motos: 'las', lentes_sol: 'los', lego: 'los',
};

/**
 * Categorías cuyo nombre no tiene singular de verdad: «un lentes inteligentes» no se dice,
 * y «un audífono» se entiende pero nadie lo busca así. Para estas, la pregunta va en plural
 * («¿Cuánto cuestan unos audífonos…?»).
 */
/* «un suplementos para perro» y «una transportadoras y mochilas para perro» es lo que sale de
   singularizar un titulo que ya es plural, asi que estas dos preguntan en plural. */
const PLURALIA = new Set(['tecnologia_lentes', 'lentes_sol', 'tecnologia_audifonos',
  'mascotas_perros_suplementos', 'mascotas_perros_transportadoras',
  'mascotas_perros_juguetes', 'mascotas_perros_croquetas']);

/** true si esta categoría solo se nombra en plural. */
export function soloPlural(clave) { return PLURALIA.has(clave); }

/** 'las' | 'los' para el nombre en plural de la categoría. */
export function articuloPlural(clave, plural) {
  return ARTICULO[clave] || (/as$/i.test(String(plural).split(' ')[0]) ? 'las' : 'los');
}

/** 'una' | 'un' para el nombre en singular ('unas' | 'unos' si la categoría es solo plural). */
export function articuloSingular(clave, plural) {
  const f = articuloPlural(clave, plural) === 'las';
  if (soloPlural(clave)) return f ? 'unas' : 'unos';
  return f ? 'una' : 'un';
}

/** 'la' | 'el', para «la mitad de las …» y frases parecidas. */
export function articuloDefinido(clave, plural) {
  return articuloPlural(clave, plural) === 'las' ? 'la' : 'el';
}
