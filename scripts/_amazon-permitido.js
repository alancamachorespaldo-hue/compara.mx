/**
 * DÓNDE PUEDE HABER ENLACES DE AMAZON (27-dic-2026, decisión de Alan). Lista única.
 *
 * Amazon ya cerró dos cuentas. Sus políticas prohíben, salvo permiso por escrito, el seguimiento
 * y las alertas de precio, y eso es justo lo que hacen los listados y las páginas de historial.
 * Así que los enlaces de Amazon viven SOLO en sus guías de compra, y esas mismas direcciones
 * tienen que estar registradas en la cuenta de afiliado (Cuenta → lista de sitios web).
 * Para sumar una guía: agregarla aquí Y registrarla allá. Un enlace interno que lleva a una
 * guía de Amazon no es un enlace de Amazon y puede ir en cualquier página.
 */
export const GUIAS_AMAZON = [
  'guias-compra/',
  'guias/celulares/samsung-plegables/',
  'guias/laptops/lenovo-loq-gaming-rtx-4050-vs-rtx-5050/',
  'guias/laptops/macbook-reacondicionadas/',
];
export const esGuiaAmazon = (ruta) => {
  const r = String(ruta).replace(/\\/g, '/').replace(/^\.?\//, '');
  return GUIAS_AMAZON.some(g => r.startsWith(g));
};
/* Un enlace de compra: botón del HTML o campo de un array/JSON. No cuenta el JSON-LD que solo
   nombra a la tienda ni el aviso de privacidad. */
export const RE_ENLACE_AMZ = /(?:href\s*=\s*|\b(?:link|linkAmz|urlAmz|url|href)["']?\s*:\s*)["'](https?:\/\/(?:(?:[\w-]+\.)*amazon\.com(?:\.\w+)?\/|link\.amazon\/|amzn\.to\/)[^"']*)["']/gi;
