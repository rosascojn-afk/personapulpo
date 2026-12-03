// Descarga las propiedades publicadas en las webs de las inmobiliarias, las filtra
// por zona y genera data/propiedades.json, que es lo que muestra la página.
// Uso: node scripts/actualizar-propiedades.mjs
//
// Solo se guardan datos básicos (precio, ambientes, superficie, ubicación). No se
// copian fotos ni descripciones: cada propiedad linkea a la publicación original.
import { writeFileSync, mkdirSync } from 'node:fs';

// --- Zona ---------------------------------------------------------------------
const PARTIDOS = ['Vicente López', 'San Isidro', 'San Fernando', 'Tigre'];
const LOCALIDADES_EXCLUIDAS = ['Nordelta', 'Benavidez', 'Villa Adelina'];

// --- Inmobiliarias ------------------------------------------------------------
// platform 'mediacore': webs armadas por MediaCore sobre Tokko Broker.
// `client` es el número de cliente que la web usa al pedir sus propiedades.
const FUENTES = [
  {
    id: 'dic', name: 'DIC Propiedades', phone: '(11) 4799-9581',
    web: 'https://www.dicpropiedades.com.ar',
    platform: 'mediacore', client: 17,
  },
];

// Unifica cómo escribe cada inmobiliaria las localidades.
const ALIAS_LOCALIDAD = {
  'boulogne sur mer': 'Boulogne', 'barrio vicente lopez': 'Vicente López', 'san isidro central': 'San Isidro', 'martinez': 'Martínez',
  'rincon de milberg': 'Rincón de Milberg', 'benavidez': 'Benavídez', 'general pacheco': 'General Pacheco',
};

const PAUSA_MS = 1500; // entre pedidos, para no cargar el servidor de nadie
const POR_PAGINA = 100;
const USER_AGENT = 'InmobiliariasZonaNorteBot/1.0 (+https://github.com/rosascojn-afk/personapulpo)';

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const partidos = PARTIDOS.map(norm);
const excluidas = LOCALIDADES_EXCLUIDAS.map(norm);

async function mediacorePage(client, offset) {
  const url = `https://api.mediacore.app/api/owner/tokko-propiedades/search/?limit=${POR_PAGINA}&offset=${offset}&order-by=id&order=desc&client=${client}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': USER_AGENT },
    body: JSON.stringify({ 'order-by': 'id', order: 'desc' }),
  });
  if (!res.ok) throw new Error(`MediaCore respondió ${res.status}`);
  return res.json();
}

async function fetchMediacore(fuente) {
  const all = [];
  for (let offset = 0; ; offset += POR_PAGINA) {
    const page = await mediacorePage(fuente.client, offset);
    all.push(...page.objects);
    if (!page.objects.length || all.length >= page.meta.total_count) return all;
    await sleep(PAUSA_MS);
  }
}

const TYPES = { casa: 'casa', departamento: 'departamento', ph: 'ph', terreno: 'lote', lote: 'lote' };
const hasTag = (tags, ...names) => tags.some((t) => names.includes(norm(t)));
const num = (v) => (Number(v) > 0 ? Math.round(Number(v) * 10) / 10 : 0);

// Una publicación de Tokko -> una propiedad por operación (venta y/o alquiler).
function fromTokko(o, fuente) {
  // "Argentina | G.B.A. Zona Norte | San Isidro | Martinez | Mart.-Fleming/Panam."
  const parts = (o.location?.full_location || '').split('|').map((s) => s.trim());
  const partido = parts[2] || '';
  const rawLocality = parts[3] || o.location?.name || '';
  const locality = ALIAS_LOCALIDAD[norm(rawLocality)] || rawLocality;
  if (!partidos.includes(norm(partido))) return [];
  if (parts.some((p) => excluidas.includes(norm(p)))) return [];

  const tags = (o.tags || []).map((t) => t.name);
  const type = TYPES[norm(o.type?.name)] || 'otro';
  let lat = Number(o.geo_lat) || null;
  let lng = Number(o.geo_long) || null;
  // Si la inmobiliaria publica una dirección aproximada, el mapa también lo es (~100 m).
  if (lat && lng && o.real_address && norm(o.real_address) !== norm(o.address)) {
    lat = Math.round(lat * 1000) / 1000;
    lng = Math.round(lng * 1000) / 1000;
  }

  return (o.operations || []).flatMap((op) => {
    const operation = { venta: 'venta', alquiler: 'alquiler' }[norm(op.operation_type)];
    if (!operation) return []; // alquiler temporario, etc.
    const price = op.prices?.[0];
    return [{
      id: `${fuente.id}-${o.id}-${operation}`,
      agencyId: fuente.id,
      title: o.publication_title || `${o.type?.name || 'Propiedad'} en ${locality}`,
      operation, type,
      typeLabel: o.type?.name || '',
      locality, partido,
      address: o.address || '', // nunca real_address: la inmobiliaria eligió no publicarla
      lat, lng,
      price: o.web_price && price?.price > 0 ? price.price : null, // null = "Consultar"
      currency: price?.currency === 'USD' ? 'USD' : 'ARS',
      expenses: num(o.expenses),
      rooms: num(o.room_amount),
      bedrooms: num(o.suite_amount),
      bathrooms: num(o.bathroom_amount),
      coveredM2: num(o.roofed_surface),
      totalM2: num(o.total_surface) || num(o.surface),
      aptoCredito: norm(o.credit_eligible) === 'apto credito',
      features: {
        cochera: num(o.parking_lot_amount) > 0 || hasTag(tags, 'cochera', 'garage'),
        pileta: hasTag(tags, 'pileta', 'piscina'),
        jardin: hasTag(tags, 'jardin', 'patio', 'parque'),
        balcon: hasTag(tags, 'balcon', 'terraza'),
        amenities: hasTag(tags, 'sum', 'gimnasio', 'solarium', 'amenities', 'pileta climatizada'),
        mascotas: operation === 'alquiler' && hasTag(tags, 'apto mascotas', 'permite mascotas', 'acepta mascotas'),
        // En terrenos y otros, Tokko carga antigüedad 0 aunque no signifique "a estrenar".
        aEstrenar: hasTag(tags, 'a estrenar') || (['casa', 'departamento', 'ph'].includes(type) && o.age === 0),
      },
      url: `${fuente.web}/propiedad/${operation}/${o.id}`,
      sourceId: o.id,
    }];
  });
}

const PLATAFORMAS = { mediacore: { fetch: fetchMediacore, map: fromTokko } };

async function main() {
  const agencies = [];
  const properties = [];
  const errores = [];
  for (const fuente of FUENTES) {
    const plataforma = PLATAFORMAS[fuente.platform];
    try {
      const crudas = await plataforma.fetch(fuente);
      const propias = crudas.flatMap((o) => plataforma.map(o, fuente));
      console.log(`${fuente.name}: ${crudas.length} publicadas, ${propias.length} en la zona`);
      agencies.push({ id: fuente.id, name: fuente.name, phone: fuente.phone, web: fuente.web, email: '' });
      properties.push(...propias);
    } catch (err) {
      errores.push(`${fuente.name}: ${err.message}`);
      console.error(`${fuente.name}: ERROR ${err.message}`);
    }
  }
  if (!properties.length) {
    // No pisar los datos anteriores con un archivo vacío si fallaron todas las fuentes.
    console.error('No se obtuvo ninguna propiedad; no se actualiza el archivo.');
    process.exit(1);
  }
  mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../data/propiedades.json', import.meta.url), JSON.stringify({
    generatedAt: new Date().toISOString(),
    zone: { partidos: PARTIDOS, excluded: LOCALIDADES_EXCLUIDAS },
    errors: errores,
    agencies,
    properties,
  }, null, 1));
  console.log(`Listo: ${properties.length} propiedades de ${agencies.length} inmobiliaria(s).`);
}

main();
