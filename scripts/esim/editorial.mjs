/**
 * editorial.mjs — contenido editorial de Compáralo eSIM por idioma (lo usa generar-esim.mjs).
 *
 * Todo lo que afirma algo de un plan sale de los DATOS (`r` = resumen del destino, calculado de
 * los catálogos); el resto son consejos generales, escritos para que sigan siendo ciertos sea cual
 * sea el proveedor. Nada de cifras de consumo inventadas, ni de compatibilidad con modelos, ni de
 * disponibilidad. Cada idioma está escrito, no traducido a máquina: mismos hechos, su propia voz.
 */
export const fmt = (s, o = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => (o[k] ?? ''));
const lista = (lang, a) => { try { return new Intl.ListFormat(lang === 'es' ? 'es' : lang, { style: 'long', type: 'conjunction' }).format(a); } catch { return a.join(', '); } };

/* Nombres de país en el texto. Intl da el nombre de CLDR; aquí solo se corrigen los que en la
   frase necesitan artículo o una forma más usada (en alemán «für die USA», no «für Vereinigte Staaten»). */
const NOMBRE = {
  en: { US: { a: 'the United States', t: 'United States' }, GB: { a: 'the United Kingdom', t: 'UK' }, TR: { a: 'Turkey', t: 'Turkey' }, HK: { a: 'Hong Kong', t: 'Hong Kong' } },
  de: { US: { a: 'die USA', t: 'USA', d: 'den USA' }, GB: { a: 'Großbritannien', t: 'Großbritannien' }, HK: { a: 'Hongkong', t: 'Hongkong' } },
  // Intl nombra a Hong Kong «RAE de Hong Kong (China)», que nadie escribe en un buscador ni cabe en un título.
  es: { HK: { a: 'Hong Kong', t: 'Hong Kong' } },
};
// AN (Antillas Neerlandesas) es un código ISO retirado en 2010 que Wanderly sigue usando, sin
// decir qué islas cubre. Intl lo nombra «Curazao», que no es lo mismo: se nombra como lo que es.
export const NOMBRE_RETIRADO = { AN: { es: 'Antillas Neerlandesas', en: 'Netherlands Antilles', de: 'Niederländische Antillen' } };
for (const l of ['es', 'en', 'de']) for (const [cc, n] of Object.entries(NOMBRE_RETIRADO)) NOMBRE[l][cc] = { a: n[l], t: n[l] };
export function nombre(lang, cc, forma = 'a') {
  const o = NOMBRE[lang]?.[cc];
  if (o && o[forma]) return o[forma];
  if (o && forma === 'd' && o.a) return o.a;
  return new Intl.DisplayNames([lang === 'es' ? 'es-MX' : lang], { type: 'region' }).of(cc);
}
export const SLUG_FIJO = { de: { US: 'usa', GB: 'grossbritannien', HK: 'hongkong' }, es: { HK: 'hong-kong' }, en: { HK: 'hong-kong', TR: 'turkey' } };

/* ───────────────────────────── HUB ───────────────────────────── */
export const HUB = {
  es: {
    title: 'eSIM de viaje: compara planes y precios por país | comparalo.mx',
    desc: 'Compara eSIM de viaje por destino: datos, vigencia, cobertura y precio en la moneda del proveedor, con conversión orientativa a pesos. Catálogos actualizados.',
    kicker: 'Compáralo eSIM', h1: 'eSIM de viaje', h1em: 'por país', bc: 'Compáralo eSIM',
    lead: 'Elige tu destino y compara planes de datos por cantidad de GB, días de vigencia, cobertura y precio, con los datos que publica cada proveedor.',
    sideH: 'Qué comparamos', side: ['Precio en la <b>moneda original</b> y conversión orientativa', 'Datos totales, por día, ilimitados con uso justo y promociones, <b>por separado</b>', 'Solo lo que dice el catálogo: si un dato falta, lo decimos'],
  },
  en: {
    title: 'Travel eSIM: compare data plans and prices by country',
    desc: 'Compare travel eSIM plans by destination: data, validity, coverage and price in the provider’s currency, with an indicative conversion into your currency.',
    kicker: 'Compáralo eSIM', h1: 'Travel eSIM', h1em: 'by country', bc: 'Compáralo eSIM',
    lead: 'Pick your destination and compare data plans by GB, days of validity, coverage and price, using the data each provider publishes.',
    sideH: 'What we compare', side: ['Price in the <b>original currency</b> plus an indicative conversion', 'Total data, daily, fair-use unlimited and promotions, <b>kept apart</b>', 'Only what the catalogue says: if something is missing, we say so'],
  },
  de: {
    title: 'Reise-eSIM: Datentarife und Preise nach Land vergleichen',
    desc: 'Reise-eSIM nach Reiseziel vergleichen: Datenvolumen, Laufzeit, Abdeckung und Preis in Anbieterwährung, mit unverbindlicher Umrechnung. Auch für Mexiko.',
    kicker: 'Compáralo eSIM', h1: 'Reise-eSIM', h1em: 'nach Land', bc: 'Compáralo eSIM',
    lead: 'Wähle dein Reiseziel und vergleiche Datentarife nach GB, Laufzeit, Abdeckung und Preis – mit den Angaben, die jeder Anbieter veröffentlicht.',
    sideH: 'Was wir vergleichen', side: ['Preis in der <b>Originalwährung</b> plus unverbindliche Umrechnung', 'Gesamtvolumen, Tagestarife, Fair-Use-Flatrates und Aktionen <b>getrennt</b>', 'Nur was im Katalog steht: Fehlt eine Angabe, sagen wir das'],
  },
};

/* Secciones editoriales del hub. `prov` = nombres de los proveedores publicados hoy. */
export function hubSecciones(lang, { prov, conQR }) {
  const p = lista(lang, prov);
  if (lang === 'es') return `
<h2>Cómo elegir una eSIM de viaje</h2>
<p>Una eSIM de viaje es un plan de datos que se instala en tu teléfono sin chip físico. Antes de fijarte en el precio, fíjate en el <strong>tipo de plan</strong>, porque dos planes con el mismo precio pueden no parecerse en nada:</p>
<ul>
<li><strong>Datos totales:</strong> un paquete de GB que gastas a tu ritmo durante la vigencia. Es el más fácil de comparar: mira el precio por GB y que la vigencia cubra todos los días de tu viaje.</li>
<li><strong>Por día:</strong> un tope de datos que se renueva cada día. El precio que verás es por día; multiplícalo por los días que vas a usarlo.</li>
<li><strong>Ilimitados con uso justo:</strong> navegas a máxima velocidad hasta un tope y después sigues conectado, pero más lento. La tarjeta dice el tope y la velocidad reducida cuando el proveedor los publica.</li>
<li><strong>Con número de teléfono:</strong> incluyen un número con el prefijo que indica el proveedor (por ejemplo, +33 de Francia), que no siempre es del país al que viajas. Revisa el prefijo en la tarjeta.</li>
<li><strong>Gratis con condiciones:</strong> promociones con requisitos (por ejemplo, solo para usuarios nuevos o solo desde una app). Siempre las enseñamos con sus condiciones.</li>
</ul>
<p>Por eso el comparador los separa: solo compara planes del mismo tipo entre sí. Si vas a recorrer varios países, revisa los planes <strong>regionales</strong>: cada tarjeta dice cuántos países cubre y cuáles son.</p>
<h2>Antes de comprar: ¿tu teléfono es compatible?</h2>
<p>Necesitas un teléfono que admita eSIM y que esté <strong>liberado</strong> (sin bloqueo de compañía). No afirmamos compatibilidad con ningún modelo: revisa la lista del proveedor en su sitio antes de pagar, y confirma en los ajustes de tu teléfono que aparezca la opción de agregar una eSIM.</p>
<h2>Instalación y vigencia</h2>
<p>Lo habitual es instalarla escaneando un código QR o desde la app del proveedor.${conQR ? ' Según su catálogo, Simbye entrega el código QR por correo electrónico.' : ''} Conviene instalarla antes de salir, con wifi, y activar los datos al llegar. Cada proveedor decide cuándo empieza a contar la vigencia (al instalarla o al conectarse por primera vez en el destino): léelo en su página antes de comprar.</p>
<h2>Precios y monedas</h2>
<p>Cada proveedor publica su precio en su propia moneda y así lo enseñamos, sin redondearlo ni esconderlo. Al lado verás una <strong>conversión orientativa</strong> a pesos mexicanos (o a la moneda que elijas) con el tipo de cambio de referencia del día, con su fecha. Es una guía, no el cobro final: tu banco aplica su propio tipo de cambio y el proveedor puede sumar impuestos o cargos.</p>
<h2>Cómo armamos esta comparación</h2>
<p>Usamos los catálogos que publican los propios proveedores (hoy: ${p}) y cada tarjeta enseña solo lo que el catálogo dice; cuando un dato falta, lo indicamos como «dato no proporcionado». El catálogo no confirma la disponibilidad al momento: el precio final y la disponibilidad se ven en la página del proveedor. Los botones son enlaces de afiliado.</p>`;
  if (lang === 'en') return `
<h2>How to choose a travel eSIM</h2>
<p>A travel eSIM is a data plan you install on your phone without a physical SIM card. Before looking at the price, look at the <strong>plan type</strong> — two plans at the same price can be very different:</p>
<ul>
<li><strong>Total data:</strong> one allowance of GB to use at your own pace during the validity period. The easiest to compare: check the price per GB and make sure the validity covers every day of your trip.</li>
<li><strong>Daily:</strong> a data cap that resets every day. The price shown is per day; multiply it by the days you’ll use it.</li>
<li><strong>Fair-use unlimited:</strong> full speed up to a cap, then you stay connected at a lower speed. The card shows the cap and the reduced speed when the provider publishes them.</li>
<li><strong>With a phone number:</strong> include a number with the country code the provider states (for example, +33 for France), which isn’t always the country you’re visiting. Check the code on the card.</li>
<li><strong>Free, with conditions:</strong> promotions with requirements (for example, new users only or claimed in an app). We always show them together with their conditions.</li>
</ul>
<p>That’s why the comparison keeps them apart and only compares plans of the same type. If you’re visiting several countries, check the <strong>regional</strong> plans: each card says how many countries are covered and which ones.</p>
<h2>Before you buy: is your phone compatible?</h2>
<p>You need a phone that supports eSIM and is <strong>carrier-unlocked</strong>. We don’t claim compatibility with any specific model: check the provider’s list on its website before paying, and confirm that your phone’s settings offer the option to add an eSIM.</p>
<h2>Installation and validity</h2>
<p>Most eSIMs are installed by scanning a QR code or through the provider’s app.${conQR ? ' According to its catalogue, Simbye delivers the QR code by email.' : ''} It’s best to install it before you leave, on Wi-Fi, and switch on data when you land. Each provider decides when the validity starts (on installation or on first connection at the destination): read it on their page before buying.</p>
<h2>Prices and currencies</h2>
<p>Each provider publishes its price in its own currency, and that’s how we show it — not rounded, not hidden. Next to it you’ll see an <strong>indicative conversion</strong> into the currency you choose, using the day’s reference exchange rate and its date. It’s a guide, not the final charge: your bank applies its own rate and the provider may add taxes or fees.</p>
<h2>How we build this comparison</h2>
<p>We use the catalogues the providers publish themselves (currently: ${p}), and each card shows only what the catalogue states; when something is missing we label it “not provided”. The catalogue doesn’t confirm real-time availability: the final price and availability are shown on the provider’s page. The buttons are affiliate links.</p>`;
  return `
<h2>So findest du die passende Reise-eSIM</h2>
<p>Eine Reise-eSIM ist ein Datentarif, den du ohne physische SIM-Karte auf deinem Handy installierst. Schau vor dem Preis auf die <strong>Tarifart</strong> – zwei Tarife zum gleichen Preis können sich stark unterscheiden:</p>
<ul>
<li><strong>Datenvolumen gesamt:</strong> ein GB-Paket, das du während der Laufzeit frei verbrauchst. Am leichtesten zu vergleichen: Achte auf den Preis pro GB und darauf, dass die Laufzeit alle Reisetage abdeckt.</li>
<li><strong>Pro Tag:</strong> ein Datenlimit, das sich täglich erneuert. Der angezeigte Preis gilt pro Tag – multipliziere ihn mit deinen Nutzungstagen.</li>
<li><strong>Unbegrenzt mit Fair Use:</strong> volle Geschwindigkeit bis zu einem Limit, danach bleibst du gedrosselt online. Die Karte nennt Limit und Drosselung, sofern der Anbieter sie veröffentlicht.</li>
<li><strong>Mit Telefonnummer:</strong> mit einer Nummer mit der Vorwahl, die der Anbieter nennt (zum Beispiel +33 für Frankreich) – nicht immer die des Reiselands. Die Vorwahl steht auf der Karte.</li>
<li><strong>Gratis, mit Bedingungen:</strong> Aktionen mit Voraussetzungen (etwa nur für Neukunden oder nur per App). Wir zeigen sie immer zusammen mit ihren Bedingungen.</li>
</ul>
<p>Deshalb trennt der Vergleich die Tarifarten und vergleicht nur Gleiches mit Gleichem. Wenn du mehrere Länder bereist, lohnt ein Blick auf die <strong>regionalen</strong> Tarife: Jede Karte zeigt, wie viele und welche Länder abgedeckt sind.</p>
<h2>Vor dem Kauf: Ist dein Handy kompatibel?</h2>
<p>Du brauchst ein eSIM-fähiges Handy <strong>ohne Netzsperre</strong> (SIM-Lock). Wir versprechen keine Kompatibilität mit bestimmten Modellen: Prüfe vor dem Bezahlen die Liste des Anbieters auf dessen Website und schau in den Einstellungen deines Handys nach, ob sich eine eSIM hinzufügen lässt.</p>
<h2>Installation und Laufzeit</h2>
<p>Meist wird die eSIM per QR-Code oder über die App des Anbieters installiert.${conQR ? ' Laut Katalog verschickt Simbye den QR-Code per E-Mail.' : ''} Am besten installierst du sie vor der Abreise im WLAN und schaltest die Daten erst nach der Ankunft ein. Wann die Laufzeit beginnt (bei der Installation oder bei der ersten Verbindung vor Ort), legt jeder Anbieter selbst fest – lies es vor dem Kauf auf seiner Seite nach.</p>
<h2>Preise und Währungen</h2>
<p>Jeder Anbieter veröffentlicht seinen Preis in seiner eigenen Währung, und genau so zeigen wir ihn – weder gerundet noch versteckt. Daneben siehst du eine <strong>unverbindliche Umrechnung</strong> in die Währung deiner Wahl, mit dem Referenzkurs des Tages und seinem Datum. Das ist eine Orientierung, nicht der Endbetrag: Deine Bank nutzt ihren eigenen Kurs, und der Anbieter kann Steuern oder Gebühren aufschlagen.</p>
<h2>So entsteht dieser Vergleich</h2>
<p>Wir nutzen die Kataloge, die die Anbieter selbst veröffentlichen (derzeit: ${p}), und jede Karte zeigt nur, was im Katalog steht; fehlt eine Angabe, steht dort „keine Angabe“. Der Katalog bestätigt keine Echtzeit-Verfügbarkeit: Endpreis und Verfügbarkeit siehst du auf der Seite des Anbieters. Die Buttons sind Affiliate-Links.</p>`;
}

export function hubFaq(lang) {
  if (lang === 'es') return [
    ['¿Qué es una eSIM de viaje?', 'Es un plan de datos móviles que se descarga e instala en tu teléfono sin chip físico. Se compra en línea y se instala con un código QR o desde la app del proveedor.'],
    ['¿El precio que veo es el que voy a pagar?', 'Enseñamos el precio del catálogo del proveedor, en su moneda. La conversión a pesos es orientativa: tu banco aplica su propio tipo de cambio y el proveedor puede sumar impuestos o cargos. Confirma el total en su página antes de pagar.'],
    ['¿Qué significa «uso justo» en un plan ilimitado?', 'Que navegas a máxima velocidad hasta cierto tope y, después, la conexión sigue pero a una velocidad reducida. En cada tarjeta mostramos ese tope y esa velocidad cuando el proveedor los publica.'],
    ['¿Las eSIM gratis son realmente gratis?', 'Son promociones con condiciones: por ejemplo, solo para usuarios nuevos, una por cuenta y dispositivo, o solo desde la app del proveedor. Las enseñamos con sus requisitos y con las condiciones del proveedor.'],
    ['¿Cómo sé si un plan está disponible?', 'El catálogo no confirma la disponibilidad al momento. Abre la página del proveedor desde el botón del plan y revisa ahí el destino, el precio final y la disponibilidad.'],
  ];
  if (lang === 'en') return [
    ['What is a travel eSIM?', 'It’s a mobile data plan that you download and install on your phone without a physical SIM card. You buy it online and install it with a QR code or through the provider’s app.'],
    ['Is the price shown what I’ll pay?', 'We show the price from the provider’s catalogue, in its currency. The conversion is indicative: your bank applies its own exchange rate and the provider may add taxes or fees. Confirm the total on their page before paying.'],
    ['What does “fair use” mean on an unlimited plan?', 'You get full speed up to a certain cap; after that the connection keeps working at a reduced speed. Each card shows that cap and speed when the provider publishes them.'],
    ['Are free eSIMs really free?', 'They’re promotions with conditions — for example, new users only, one per account and device, or claimed only in the provider’s app. We show them with their requirements and the provider’s terms.'],
    ['How do I know a plan is available?', 'The catalogue doesn’t confirm real-time availability. Open the provider’s page from the plan button and check the destination, final price and availability there.'],
  ];
  return [
    ['Was ist eine Reise-eSIM?', 'Ein mobiler Datentarif, den du ohne physische SIM-Karte auf dein Handy lädst und installierst. Du kaufst ihn online und installierst ihn per QR-Code oder über die App des Anbieters.'],
    ['Ist der angezeigte Preis der Endpreis?', 'Wir zeigen den Preis aus dem Katalog des Anbieters in dessen Währung. Die Umrechnung ist unverbindlich: Deine Bank nutzt ihren eigenen Kurs, und der Anbieter kann Steuern oder Gebühren aufschlagen. Prüfe den Gesamtbetrag vor dem Bezahlen auf seiner Seite.'],
    ['Was bedeutet „Fair Use“ bei einem unbegrenzten Tarif?', 'Du surfst bis zu einem bestimmten Limit mit voller Geschwindigkeit, danach bleibt die Verbindung gedrosselt bestehen. Jede Karte nennt Limit und Geschwindigkeit, sofern der Anbieter sie veröffentlicht.'],
    ['Sind Gratis-eSIMs wirklich kostenlos?', 'Es sind Aktionen mit Bedingungen – zum Beispiel nur für Neukunden, eine pro Konto und Gerät oder nur über die App des Anbieters. Wir zeigen sie mit ihren Voraussetzungen und den Bedingungen des Anbieters.'],
    ['Woher weiß ich, ob ein Tarif verfügbar ist?', 'Der Katalog bestätigt keine Echtzeit-Verfügbarkeit. Öffne über den Button die Seite des Anbieters und prüfe dort Reiseziel, Endpreis und Verfügbarkeit.'],
  ];
}

/* ─────────────────────────── DESTINO ─────────────────────────── */
/* r = { cc, n, propios, regionales:[nombres], provs:[nombres], segs:{seg:n}, gbMin, gbMax, dMin, dMax,
         barato:{prov:{precio,mon,gb,dias}}, porGB:{prov:{v,mon,gb,dias,precio}}, ops:[texto], hay5g, money(n,mon) } */
export function destinoMeta(lang, cc) {
  const mx = cc === 'MX';
  const a = nombre(lang, cc, 'a'), tt = nombre(lang, cc, 't');
  const opciones = {
    es: mx ? ['eSIM para México: compara planes de datos y precios', 'eSIM para México: planes y precios']
           : [`eSIM para viajar a ${a} desde México: planes y precios`, `eSIM para ${a} desde México: planes y precios`, `eSIM para ${a}: planes y precios`],
    en: mx ? ['Mexico eSIM: compare travel data plans and prices', 'Mexico eSIM: plans and prices'] : [`${tt} eSIM: compare travel data plans and prices`, `${tt} eSIM: travel data plans and prices`, `${tt} eSIM: plans and prices`],
    de: mx ? ['eSIM für Mexiko: Reise-Datentarife im Vergleich', 'eSIM für Mexiko: Tarife im Vergleich'] : [`eSIM für ${a}: Reise-Datentarife im Vergleich`, `eSIM für ${a}: Tarife im Vergleich`],
  }[lang];
  const title = opciones.find((s) => s.length <= 70) || opciones[opciones.length - 1];
  const h1 = { es: mx ? ['eSIM para', 'México'] : ['eSIM para viajar a', a], en: mx ? ['eSIM for', 'Mexico'] : ['eSIM for', a], de: mx ? ['eSIM für', 'Mexiko'] : ['eSIM für', a] }[lang];
  return { title, h1 };
}

export function destinoDesc(lang, cc, r) {
  const a = nombre(lang, cc, 'a');
  const s = {
    es: cc === 'MX' ? `Compara ${r.n} planes de eSIM para México: datos, vigencia, cobertura y precio en la moneda del proveedor, con conversión orientativa a pesos.`
      : `¿Viajas de México a ${a}? Compara ${r.n} planes de eSIM por datos, vigencia y precio, con conversión orientativa a pesos mexicanos.`,
    en: cc === 'MX' ? `Travelling to Mexico? Compare ${r.n} eSIM plans by data, validity, coverage and price in the provider’s currency, with an indicative conversion.`
      : `Compare ${r.n} eSIM plans for ${a} by data, validity, coverage and price in the provider’s currency, with an indicative conversion.`,
    de: cc === 'MX' ? `Reise nach Mexiko? Vergleiche ${r.n} eSIM-Tarife nach Datenvolumen, Laufzeit, Abdeckung und Preis – mit unverbindlicher Umrechnung.`
      : `Vergleiche ${r.n} eSIM-Tarife für ${a} nach Datenvolumen, Laufzeit, Abdeckung und Preis – mit unverbindlicher Umrechnung.`,
  }[lang];
  return s.length <= 160 ? s : s.slice(0, 157).replace(/\s+\S*$/, '') + '…';
}

export function destinoLead(lang, cc) {
  const a = nombre(lang, cc, 'a');
  return {
    es: cc === 'MX' ? 'Para quien viene de visita a México o vive fuera y regresa unos días: compara planes de datos por GB, días y precio, con los datos de cada proveedor.'
      : `Para quien viaja desde México a ${a}: compara planes de datos por GB, días y precio, con conversión orientativa a pesos.`,
    en: cc === 'MX' ? 'Visiting Mexico? Compare data plans by GB, days and price, using the data each provider publishes — with an indicative conversion into your currency.'
      : `Travelling to ${a}? Compare data plans by GB, days and price, using the data each provider publishes.`,
    de: cc === 'MX' ? 'Du reist nach Mexiko? Vergleiche Datentarife nach GB, Tagen und Preis – mit den Angaben der Anbieter und unverbindlicher Umrechnung.'
      : `Du reist ${/^(die|das|den) /.test(nombre(lang, cc, 'a')) ? 'in' : 'nach'} ${nombre(lang, cc, 'a')}? Vergleiche Datentarife nach GB, Tagen und Preis – mit den Angaben der Anbieter.`,
  }[lang];
}

/** Resumen con datos, en prosa. Cada número sale de `r`. */
export function destinoIntro(lang, cc, r) {
  const a = nombre(lang, cc, 'a'), d = nombre(lang, cc, 'd');
  const provs = lista(lang, r.provs);
  const regs = r.regionales.length ? lista(lang, r.regionales) : '';
  const baratos = Object.entries(r.barato).map(([p, b]) => `${p}: ${r.money(b.precio, b.mon)} (${r.gbTxt(b.gb)}, ${r.diasTxt(b.dias)})`);
  const porGB = Object.entries(r.porGB).map(([p, b]) => `${p}: ${r.money(b.v, b.mon)} (${r.gbTxt(b.gb)} ${{ es: 'a', en: 'for', de: 'für' }[lang]} ${r.money(b.precio, b.mon)})`);
  const out = [];
  if (lang === 'es') {
    out.push(`<p>Hoy comparamos <strong>${r.n} planes</strong> que funcionan en ${a}, de ${provs}: ${r.propios} son solo para ${a}${r.regionales.length ? ` y ${r.n - r.propios} son regionales que también lo incluyen (${regs})` : ''}.${r.gbMin != null ? ` En los planes de datos totales hay desde ${r.gbTxt(r.gbMin)} hasta ${r.gbTxt(r.gbMax)}, con vigencias de ${r.diasTxt(r.dMin)} a ${r.diasTxt(r.dMax)}.` : ''}</p>`);
    if (baratos.length) out.push(`<p>El plan de datos totales más barato, por proveedor y en su moneda: ${baratos.join('; ')}. El mejor precio por GB: ${porGB.join('; ')}. La conversión a pesos de cada tarjeta es orientativa.</p>`);
  } else if (lang === 'en') {
    out.push(`<p>We currently compare <strong>${r.n} plans</strong> that work in ${a}, from ${provs}: ${r.propios} cover ${a} only${r.regionales.length ? ` and ${r.n - r.propios} are regional plans that include it (${regs})` : ''}.${r.gbMin != null ? ` Total-data plans range from ${r.gbTxt(r.gbMin)} to ${r.gbTxt(r.gbMax)}, valid for ${r.diasTxt(r.dMin)} to ${r.diasTxt(r.dMax)}.` : ''}</p>`);
    if (baratos.length) out.push(`<p>Cheapest total-data plan, by provider and in its currency: ${baratos.join('; ')}. Best price per GB: ${porGB.join('; ')}. The conversion on each card is indicative.</p>`);
  } else {
    out.push(`<p>Derzeit vergleichen wir <strong>${r.n} Tarife</strong>, die in ${d} funktionieren, von ${provs}: ${r.propios} gelten nur für ${a}${r.regionales.length ? `, ${r.n - r.propios} sind Regionaltarife, die das Land einschließen (${regs})` : ''}.${r.gbMin != null ? ` Die Tarife mit Gesamtvolumen reichen von ${r.gbTxt(r.gbMin)} bis ${r.gbTxt(r.gbMax)}, bei Laufzeiten von ${r.diasTxt(r.dMin)} bis ${r.diasTxt(r.dMax)}.` : ''}</p>`);
    if (baratos.length) out.push(`<p>Günstigster Tarif mit Gesamtvolumen, je Anbieter und in seiner Währung: ${baratos.join('; ')}. Bester Preis pro GB: ${porGB.join('; ')}. Die Umrechnung auf jeder Karte ist unverbindlich.</p>`);
  }
  return out.join('\n');
}

/** Bloque propio de la página: para México, las redes que declaran los proveedores; para un
    destino visto desde México, consejos del viaje de ida. Nada que dependa de un plan concreto
    salvo lo que trae `r`. */
export function destinoExtra(lang, cc, r) {
  const a = nombre(lang, cc, 'a');
  const ops = r.ops.length ? lista(lang, r.ops) : null;
  if (cc === 'MX') {
    if (lang === 'es') return `<h2>Redes y cobertura en México</h2>
<p>${ops ? `Según los catálogos, los planes solo-México usan estas redes: ${ops}. ` : ''}La cobertura real depende de la zona: en ciudades suele ser buena y en carretera o zonas rurales puede variar. Si además vas a cruzar a Estados Unidos o Canadá, mira los planes regionales de Norteamérica que aparecen en el comparador.</p>
<h3>Consejos para tu viaje</h3>
<ul><li>Instala la eSIM antes de viajar, con wifi, y actívala al aterrizar.</li><li>Si conservas tu línea de origen para recibir SMS, desactiva su roaming de datos para no pagar cargos de tu compañía.</li><li>Revisa en la página del proveedor si el plan permite recargar, por si te quedas más días.</li></ul>`;
    if (lang === 'en') return `<h2>Networks and coverage in Mexico</h2>
<p>${ops ? `According to the catalogues, the Mexico-only plans use these networks: ${ops}. ` : ''}Real-world coverage depends on the area: it’s usually good in cities and can vary on highways or in rural areas. If you’ll also cross into the United States or Canada, look at the North America regional plans in the comparison.</p>
<h3>Tips for your trip</h3>
<ul><li>Install the eSIM before you travel, on Wi-Fi, and activate it when you land.</li><li>If you keep your home SIM active to receive texts (bank codes, for example), turn off its data roaming to avoid charges from your carrier.</li><li>Check on the provider’s page whether the plan can be topped up, in case you stay longer.</li></ul>`;
    return `<h2>Netze und Abdeckung in Mexiko</h2>
<p>${ops ? `Laut den Katalogen nutzen die reinen Mexiko-Tarife diese Netze: ${ops}. ` : ''}Die tatsächliche Abdeckung hängt von der Region ab: In Städten ist sie meist gut, auf Fernstraßen oder auf dem Land kann sie schwanken. Wenn du auch in die USA oder nach Kanada reist, lohnt ein Blick auf die Nordamerika-Tarife im Vergleich.</p>
<h3>Tipps für deine Reise</h3>
<ul><li>Installiere die eSIM vor der Abreise im WLAN und aktiviere sie nach der Landung.</li><li>Wenn du deine heimische SIM für SMS (etwa Bank-Codes) aktiv lässt, schalte dort das Daten-Roaming aus, um Kosten deines Anbieters zu vermeiden.</li><li>Prüfe auf der Seite des Anbieters, ob sich der Tarif aufladen lässt, falls du länger bleibst.</li></ul>`;
  }
  if (lang === 'es') return `<h2>Si viajas desde México a ${a}</h2>
<ul><li>Compra e instala la eSIM antes de salir, con wifi; actívala al llegar.</li><li>Si mantienes tu línea mexicana para recibir SMS del banco, desactiva su roaming de datos para que tu compañía no te cobre por usar datos en el extranjero.</li><li>Si vas a seguir a otros países, revisa los planes regionales: cada tarjeta dice qué países incluye.</li>${ops ? `<li>Redes que declaran los planes solo-${a}: ${ops}.</li>` : ''}</ul>`;
  if (lang === 'en') return `<h2>Tips for ${a}</h2>
<ul><li>Buy and install the eSIM before you leave, on Wi-Fi; activate it when you arrive.</li><li>If you keep your home SIM active for texts, turn off its data roaming to avoid charges from your carrier.</li><li>If your trip continues to other countries, check the regional plans: each card lists the countries included.</li>${ops ? `<li>Networks stated for the ${a}-only plans: ${ops}.</li>` : ''}</ul>`;
  return `<h2>Tipps für ${a}</h2>
<ul><li>Kaufe und installiere die eSIM vor der Abreise im WLAN; aktiviere sie nach der Ankunft.</li><li>Wenn du deine heimische SIM für SMS aktiv lässt, schalte dort das Daten-Roaming aus, um Kosten deines Anbieters zu vermeiden.</li><li>Geht die Reise in weitere Länder, prüfe die Regionaltarife: Jede Karte listet die enthaltenen Länder.</li>${ops ? `<li>Angegebene Netze der reinen Tarife: ${ops}.</li>` : ''}</ul>`;
}

/* ───────────────────── RESPUESTA DIRECTA (23-dic-2026) ─────────────────────
   «¿Cuánto cuesta una eSIM para Japón?» contestada en el primer párrafo, con la cifra, el proveedor,
   la fecha y una tabla por tamaño de plan. Es lo que un asistente de IA puede citar tal cual y lo que
   un buscador puede sacar como respuesta: antes esa cifra existía, pero tres párrafos más abajo y
   repartida por proveedor. Todo sale de `r` (los catálogos): `r.minimo` es el plan de datos totales
   más barato entre todos los proveedores (comparado en euros con el tipo de cambio del BCE) y
   `r.tiers` el más barato de cada tamaño exacto. El precio va SIEMPRE en la moneda del proveedor y
   la conversión, marcada como orientativa, solo acompaña. */
const FECHA = (lang, iso) => { try { return new Intl.DateTimeFormat(lang === 'es' ? 'es-MX' : lang === 'de' ? 'de-DE' : 'en', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso)); } catch { return iso; } };
const conv = (r, x) => (x.conv != null ? ` (≈ ${r.money(x.conv, r.monedaConv)})` : '');
const lineaMin = (lang, r, x) => `${r.money(x.precio, x.mon)}${conv(r, x)} — ${x.prov}, ${r.gbTxt(x.gb)}, ${r.diasTxt(x.dias)}`;

export function destinoRespuesta(lang, cc, r) {
  if (!r.minimo) return null;
  const a = nombre(lang, cc, 'a'), d = nombre(lang, cc, 'd');
  const m = r.minimo, f = FECHA(lang, r.fechaCatalogo);
  const H = { es: `¿Cuánto cuesta una eSIM para ${a}?`, en: `How much does an eSIM for ${a} cost?`, de: `Was kostet eine eSIM für ${a}?` }[lang];
  const frase = {
    es: `Una eSIM para ${a} cuesta desde ${lineaMin(lang, r, m)}. Hoy comparamos ${r.n} planes de ${lista(lang, r.provs)}; los de datos totales van de ${r.gbTxt(r.gbMin)} a ${r.gbTxt(r.gbMax)}.`,
    en: `An eSIM for ${a} costs from ${lineaMin(lang, r, m)}. We currently compare ${r.n} plans from ${lista(lang, r.provs)}; total-data plans range from ${r.gbTxt(r.gbMin)} to ${r.gbTxt(r.gbMax)}.`,
    de: `Eine eSIM für ${a} kostet ab ${lineaMin(lang, r, m)}. Derzeit vergleichen wir ${r.n} Tarife von ${lista(lang, r.provs)}; Tarife mit Gesamtvolumen reichen von ${r.gbTxt(r.gbMin)} bis ${r.gbTxt(r.gbMax)}.`,
  }[lang];
  const pie = {
    es: `Precios en la moneda del proveedor; la conversión es orientativa. Catálogos al ${f}. Confirma el total en la página del proveedor.`,
    en: `Prices in the provider’s currency; the conversion is indicative. Catalogues as of ${f}. Confirm the total on the provider’s page.`,
    de: `Preise in der Währung des Anbieters; die Umrechnung ist unverbindlich. Kataloge vom ${f}. Prüfe den Gesamtbetrag auf der Seite des Anbieters.`,
  }[lang];
  const col = { es: ['Datos', 'Desde', 'Vigencia', 'Proveedor'], en: ['Data', 'From', 'Validity', 'Provider'], de: ['Datenvolumen', 'Ab', 'Laufzeit', 'Anbieter'] }[lang];
  const cap = { es: `Plan de datos más barato por tamaño para ${a}`, en: `Cheapest data plan by size for ${a}`, de: `Günstigster Datentarif je Größe für ${a}` }[lang];
  const tabla = r.tiers.length >= 2 ? `<table><caption>${cap}</caption><thead><tr>${col.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${
    r.tiers.map((x) => `<tr><th scope="row">${r.gbTxt(x.gb)}</th><td>${r.money(x.precio, x.mon)}${x.conv != null ? `<br><small>≈ ${r.money(x.conv, r.monedaConv)}</small>` : ''}</td><td>${r.diasTxt(x.dias)}</td><td>${x.prov}</td></tr>`).join('')}</tbody></table>` : '';
  const html = `<section class="es-ed es-resp" id="es-resp" aria-labelledby="es-resp-h"><h2 id="es-resp-h">${H}</h2><p>${frase.replace(r.money(m.precio, m.mon), `<strong>${r.money(m.precio, m.mon)}</strong>`)}</p>${tabla}<p class="es-resp-pie"><small>${pie}</small></p></section>`;
  void d;
  const tierTxt = r.tiers.map((x) => `${r.gbTxt(x.gb)}: ${{ es: 'desde', en: 'from', de: 'ab' }[lang]} ${r.money(x.precio, x.mon)} (${r.diasTxt(x.dias)}, ${x.prov})`).join('; ');
  return { html, q: H, a: `${frase}${tierTxt ? ' ' + tierTxt + '.' : ''} ${pie}` };
}

/** Hub: «¿Cuánto cuesta una eSIM de viaje?» con el desde-precio de cada destino que tiene página. */
export function hubRespuesta(lang, filas, fechaCatalogo, monedaConv, money) {
  if (!filas.length) return null;
  const f = FECHA(lang, fechaCatalogo);
  const H = { es: '¿Cuánto cuesta una eSIM de viaje?', en: 'How much does a travel eSIM cost?', de: 'Was kostet eine Reise-eSIM?' }[lang];
  const intro = {
    es: 'Depende del destino, de los GB y de los días. Estos son los precios de partida de los planes de datos totales que comparamos hoy, en la moneda de cada proveedor:',
    en: 'It depends on the destination, the GB and the days. These are the starting prices of the total-data plans we compare today, in each provider’s currency:',
    de: 'Das hängt vom Reiseziel, vom Datenvolumen und von der Laufzeit ab. Das sind die Einstiegspreise der Tarife mit Gesamtvolumen, die wir heute vergleichen, in der Währung des jeweiligen Anbieters:',
  }[lang];
  const col = { es: ['Destino', 'Desde', 'Plan', 'Proveedor'], en: ['Destination', 'From', 'Plan', 'Provider'], de: ['Reiseziel', 'Ab', 'Tarif', 'Anbieter'] }[lang];
  const pie = {
    es: `Conversión orientativa; catálogos al ${f}. Confirma el total en la página del proveedor.`,
    en: `Indicative conversion; catalogues as of ${f}. Confirm the total on the provider’s page.`,
    de: `Unverbindliche Umrechnung; Kataloge vom ${f}. Prüfe den Gesamtbetrag auf der Seite des Anbieters.`,
  }[lang];
  const html = `<section class="es-ed es-resp" id="es-resp" aria-labelledby="es-resp-h"><h2 id="es-resp-h">${H}</h2><p>${intro}</p><table><thead><tr>${col.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${
    filas.map((x) => `<tr><th scope="row"><a href="${x.url}">${x.nombre}</a></th><td>${x.precio}${x.conv != null ? `<br><small>≈ ${money(x.conv, monedaConv)}</small>` : ''}</td><td>${x.plan}</td><td>${x.prov}</td></tr>`).join('')}</tbody></table><p class="es-resp-pie"><small>${pie}</small></p></section>`;
  const a = filas.slice(0, 5).map((x) => `${x.nombre}: ${{ es: 'desde', en: 'from', de: 'ab' }[lang]} ${x.precio} (${x.plan})`).join('; ');
  return { html, q: H, a: `${intro} ${a}. ${pie}` };
}

export function destinoFaq(lang, cc, r) {
  const a = nombre(lang, cc, 'a'), d = nombre(lang, cc, 'd');
  const baratos = Object.entries(r.barato).map(([p, b]) => `${p}, ${r.money(b.precio, b.mon)} (${r.gbTxt(b.gb)}, ${r.diasTxt(b.dias)})`);
  const regs = r.regionales.length ? lista(lang, r.regionales) : null;
  const f = [];
  const resp = destinoRespuesta(lang, cc, r);
  if (resp) f.push([resp.q, resp.a]);
  if (lang === 'es') {
    if (baratos.length) f.push([`¿Cuál es la eSIM más barata para ${a}?`, `Entre los planes de datos totales que comparamos hoy, el más barato de cada proveedor es: ${baratos.join('; ')}. Los precios están en la moneda del proveedor; confirma el total en su página.`]);
    f.push([`¿Hay planes que incluyan ${a} y otros países?`, regs ? `Sí: ${r.n - r.propios} planes regionales lo incluyen (${regs}). En cada tarjeta puedes ver la lista completa de países.` : `Hoy no tenemos planes regionales que incluyan ${a}; todos los que ves son solo para ese país.`]);
    f.push(['¿Puedo comparar planes de distinta moneda?', 'Sí, con cuidado: enseñamos siempre el precio original y una conversión orientativa con la fecha del tipo de cambio. El cobro final lo hace el proveedor en su moneda.']);
  } else if (lang === 'en') {
    if (baratos.length) f.push([`What is the cheapest eSIM for ${a}?`, `Among the total-data plans we compare today, the cheapest per provider is: ${baratos.join('; ')}. Prices are in the provider’s currency; confirm the total on their page.`]);
    f.push([`Are there plans that cover ${a} and other countries?`, regs ? `Yes: ${r.n - r.propios} regional plans include it (${regs}). Each card shows the full list of countries.` : `We currently have no regional plans that include ${a}; all plans shown cover that country only.`]);
    f.push(['Can I compare plans priced in different currencies?', 'Yes, with care: we always show the original price plus an indicative conversion with the date of the exchange rate. The provider charges in its own currency.']);
  } else {
    if (baratos.length) f.push([`Welche eSIM für ${a} ist am günstigsten?`, `Unter den Tarifen mit Gesamtvolumen, die wir heute vergleichen, ist je Anbieter am günstigsten: ${baratos.join('; ')}. Die Preise gelten in der Währung des Anbieters; prüfe den Gesamtbetrag auf seiner Seite.`]);
    f.push([`Gibt es Tarife für ${a} und weitere Länder?`, regs ? `Ja: ${r.n - r.propios} Regionaltarife schließen das Land ein (${regs}). Jede Karte zeigt die vollständige Länderliste.` : `Derzeit gibt es keine Regionaltarife, die ${a} einschließen; alle Tarife gelten nur für dieses Land.`]);
    f.push(['Kann ich Tarife in unterschiedlichen Währungen vergleichen?', 'Ja, mit Vorsicht: Wir zeigen immer den Originalpreis und eine unverbindliche Umrechnung mit dem Datum des Wechselkurses. Abgerechnet wird beim Anbieter in seiner Währung.']);
  }
  void d;
  return f;
}
