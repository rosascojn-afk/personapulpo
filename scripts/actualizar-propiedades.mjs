// Descarga las propiedades publicadas en las webs de las inmobiliarias, las filtra
// por zona y genera data/propiedades.json, que es lo que muestra la página.
// Uso: node scripts/actualizar-propiedades.mjs
//
// Solo se guardan datos básicos (precio, ambientes, superficie, ubicación). No se
// copian fotos ni descripciones: cada propiedad linkea a la publicación original.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

// --- Zona ---------------------------------------------------------------------
const PARTIDOS = ['Vicente López', 'San Isidro', 'San Fernando', 'Tigre'];
const LOCALIDADES_EXCLUIDAS = ['Nordelta', 'Benavidez', 'Villa Adelina'];

// Partido de cada localidad, para las webs que solo informan la localidad.
const PARTIDO_DE = {
  'Vicente López': ['Vicente López', 'Olivos', 'Florida', 'Florida Oeste', 'Munro', 'Carapachay', 'La Lucila', 'Villa Martelli'],
  'San Isidro': ['San Isidro', 'Martínez', 'Acassuso', 'Beccar', 'Boulogne', 'Villa Adelina', 'La Horqueta', 'Las Lomas de San Isidro', 'Lomas de San Isidro', 'Bajo San Isidro'],
  'San Fernando': ['San Fernando', 'Victoria', 'Virreyes', 'Punta Chica'],
  'Tigre': ['Tigre', 'Nordelta', 'Benavídez', 'Don Torcuato', 'General Pacheco', 'Rincón de Milberg', 'El Talar', 'Troncos del Talar', 'Ricardo Rojas', 'Dique Luján', 'Delta'],
};

// --- Inmobiliarias ------------------------------------------------------------
// platform 'mediacore': webs armadas por MediaCore sobre Tokko Broker.
//   `client` es el número de cliente que la web usa al pedir sus propiedades.
// platform 'jsonld': webs que publican cada propiedad con datos estructurados
//   (schema.org RealEstateListing) y las listan en su sitemap.
// platform 'tokkohtml': webs sobre Tokko que incluyen en cada ficha los datos de la
//   propiedad (atributo data-info). Las fichas salen del sitemap.
// platform 'tokkoweb': la web estándar que da Tokko Broker (*.tuinmobiliaria.com.ar o dominio
//   propio). Se recorre el listado completo y se lee cada ficha.
// platform 'gam': webs hechas por GAM sobre Tokko. Su propio listado (/api/getprops)
//   devuelve las publicaciones de Tokko de a 9; se usa el mismo mapeo que DIC.
// platform 'cliksi': webs armadas con Cliksi. El listado filtrado por partido trae
//   precio, operación y ubicación; la ficha de cada propiedad, el resto.
const FUENTES = [
  {
    id: 'dic', name: 'DIC Propiedades', phone: '(11) 4799-9581',
    web: 'https://www.dicpropiedades.com.ar',
    platform: 'mediacore', client: 17,
  },
  {
    id: 'mieres', name: 'Mieres Propiedades', phone: '(11) 4743-2222',
    web: 'https://mieres.com.ar',
    platform: 'jsonld', sitemap: 'https://mieres.com.ar/sitemap.xml',
    pausaMs: 2000, // Crawl-delay de su robots.txt
  },
  {
    id: 'izrastzoff', name: 'Izrastzoff', phone: '(11) 5279-1001',
    web: 'https://www.izr.com.ar',
    platform: 'tokkohtml', sitemap: 'https://www.izr.com.ar/sitemap.xml',
    fichas: /\/propiedades-(?:venta|alquiler)-.*-(\d+)$/,
  },
  {
    id: 'rizzi', name: 'Rizzi Propiedades', phone: '(11) 2754-8089',
    web: 'https://rizzipropiedades.tuinmobiliaria.com.ar',
    platform: 'tokkoweb',
  },
  {
    id: 'anavalencia', name: 'Valencia Propiedades', phone: '(11) 4737-4040',
    web: 'https://www.anavalencia.com',
    platform: 'tokkoweb',
  },
  {
    id: 'myhome', name: 'My Home Propiedades', phone: '(11) 4798-4711',
    web: 'https://www.my-home.com.ar',
    platform: 'tokkoweb',
  },
  {
    id: 'zarate', name: 'Zárate Gestión Inmobiliaria', phone: '(11) 4793-2605',
    web: 'https://www.zaratepropiedades.ar',
    platform: 'gam', listado: '/buscar/propiedades-disponibles-en-zarate-gestion-inmobiliaria',
  },
  {
    id: 'daria', name: "D'Aria Propiedades", phone: '(11) 4005-8000',
    web: 'https://daria-propiedades.tuinmobiliaria.com.ar', // www.daria.com.ar no muestra el listado
    platform: 'tokkoweb',
  },
  {
    id: 'basilio', name: 'Basilio Inmobiliaria', phone: '(11) 4795-0663',
    web: 'https://www.basilioinmobiliaria.com',
    platform: 'tokkoweb',
  },
  {
    id: 'fonseca', name: 'Martín Fonseca Propiedades', phone: '(11) 4793-9039',
    web: 'https://www.martinfonsecaprop.com',
    platform: 'tokkoweb',
  },
  {
    id: 'ljramos', name: 'L.J. Ramos', phone: '(11) 4114-1000', // sucursal San Isidro
    web: 'https://ljramos.com',
    platform: 'cliksi', region: 'G.B.A. Zona Norte',
    // Su web corta la lectura automática (desafío de AWS WAF) a las pocas páginas.
    // No se esquiva: queda desactivada hasta tener su permiso o un feed de ellos.
    desactivada: 'bloquea la lectura automática',
  },
];

// Unifica cómo escribe cada inmobiliaria las localidades.
const ALIAS_LOCALIDAD = {
  'boulogne sur mer': 'Boulogne', 'barrio vicente lopez': 'Vicente López', 'san isidro central': 'San Isidro', 'martinez': 'Martínez',
  'rincon de milberg': 'Rincón de Milberg', 'benavidez': 'Benavídez', 'general pacheco': 'General Pacheco',
  'mart.-libert./rio': 'Martínez', 'la lucila-libert./rio': 'La Lucila',
};

const PAUSA_MS = 1500; // entre pedidos, para no cargar el servidor de nadie
const POR_PAGINA = 100;
const USER_AGENT = 'InmobiliariasZonaNorteBot/1.0 (+https://github.com/rosascojn-afk/personapulpo)';

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
// "1.250 m²" es mil doscientos cincuenta; "998.63 m²" y "998,63 m²" son novecientos noventa y nueve.
const numero = (s) => Math.round(Number((String(s ?? '').match(/\d[\d.,]*/)?.[0] || '')
  .replace(/\.(?=\d{3}(?!\d))/g, '').replace(',', '.'))) || 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const partidos = PARTIDOS.map(norm);
const excluidas = LOCALIDADES_EXCLUIDAS.map(norm);
const partidoDe = new Map(Object.entries(PARTIDO_DE).flatMap(([p, locs]) => locs.map((l) => [norm(l), [p, l]])));
const DATA_DIR = new URL('../data/', import.meta.url);

const readJson = (url, fallback) => (existsSync(url) ? JSON.parse(readFileSync(url, 'utf8')) : fallback);

async function get(url) {
  const res = await fetch(url, { headers: { 'user-agent': USER_AGENT } });
  if (!res.ok) throw new Error(`${url} respondió ${res.status}`);
  // Un 202 vacío con este encabezado es el desafío anti-robots de AWS: no hay datos.
  if (res.headers.get('x-amzn-waf-action')) throw new Error(`${url} pidió verificar que no es un robot`);
  return res.text();
}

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
  // "Countries/B.Cerrado (Tigre)", "Zona Delta Tigre", "Libertador al Río": no son localidades,
  // se muestra la localidad conocida o el partido.
  const conocida = partidoDe.get(norm(ALIAS_LOCALIDAD[norm(rawLocality)] || rawLocality));
  const locality = conocida && norm(conocida[0]) === norm(partido) ? conocida[1] : partido;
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
      url: o._url || `${fuente.web}/propiedad/${operation}/${o.id}`,
      sourceId: o.id,
    }];
  });
}

// --- Webs con datos estructurados (schema.org) ---------------------------------
// Abre una página por propiedad, así que guarda lo leído en data/cache/<id>.json y en
// las corridas siguientes solo vuelve a abrir las que el sitemap marca como cambiadas.
const MAX_PAGINAS_POR_CORRIDA = Number(process.env.MAX_PAGINAS) || 2500; // MAX_PAGINAS=40 para probar

async function sitemapUrls(url) {
  const xml = await get(url);
  const entries = [...xml.matchAll(/<(sitemap|url)>([\s\S]*?)<\/\1>/g)].map(([, kind, body]) => ({
    kind,
    loc: body.match(/<loc>\s*([^<\s]+)\s*<\/loc>/)?.[1],
    lastmod: body.match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/)?.[1] || '',
  }));
  const urls = entries.filter((e) => e.kind === 'url');
  for (const child of entries.filter((e) => e.kind === 'sitemap' && /propiedad/i.test(e.loc))) {
    await sleep(PAUSA_MS);
    urls.push(...(await sitemapUrls(child.loc)));
  }
  return urls;
}

function parseListing(html) {
  const listing = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map(([, json]) => { try { return JSON.parse(json); } catch { return null; } })
    .find((j) => j?.['@type'] === 'RealEstateListing');
  if (!listing) return null;
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const area = (label) => Number(text.match(new RegExp(`${label}\\s*:?\\s*([\\d.,]+)`, 'i'))?.[1]?.replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')) || 0;
  const a = listing.about || {};
  return {
    url: listing.url,
    name: listing.name || '',
    datePosted: listing.datePosted || '',
    rooms: Number(a.numberOfRooms) || 0,
    bedrooms: Number(a.numberOfBedrooms) || 0,
    bathrooms: Number(a.numberOfBathroomsTotal) || 0,
    floorSize: Number(a.floorSize?.value) || 0,
    coveredM2: area('(?:Sup\\.|Superficie) Cubierta'),
    totalM2: area('(?:Sup\\.|Superficie) (?:Total|(?:del )?Terreno)'),
    locality: a.address?.addressLocality || '',
    lat: Number(a.geo?.latitude) || null,
    lng: Number(a.geo?.longitude) || null,
    amenities: (a.amenityFeature || []).filter((f) => f.value).map((f) => f.name),
    price: Number(listing.offers?.price) || null,
    currency: listing.offers?.priceCurrency || '',
    business: String(listing.offers?.businessFunction || '').split('#').pop(),
    expenses: Number(text.match(/Expensas\s*:?\s*\$?\s*([\d.]+)/i)?.[1]?.replace(/\./g, '')) || 0,
    aptoCredito: /apto (?:a )?cr[eé]dito/i.test(text) && !/no apto (?:a )?cr[eé]dito/i.test(text),
  };
}

async function fetchJsonld(fuente) {
  const cacheUrl = new URL(`cache/${fuente.id}.json`, DATA_DIR);
  const cache = readJson(cacheUrl, {});
  const urls = (await sitemapUrls(fuente.sitemap)).filter((u) => /\/propiedad\//.test(u.loc));
  // Un sitemap vacío (web en mantenimiento, error del servidor) no significa que no haya propiedades:
  // sin este corte se borraría el caché y habría que volver a leer todo.
  if (!urls.length) throw new Error('el sitemap no lista ninguna propiedad');
  const pendientes = urls.filter((u) => cache[u.loc]?.lastmod !== u.lastmod).slice(0, MAX_PAGINAS_POR_CORRIDA);
  console.log(`${fuente.name}: ${urls.length} en el sitemap, ${pendientes.length} para leer`);
  const nuevo = {};
  for (const u of urls) if (cache[u.loc]) nuevo[u.loc] = cache[u.loc]; // las que ya no están, se van
  let leidas = 0;
  for (const u of pendientes) {
    await sleep(fuente.pausaMs || PAUSA_MS);
    try {
      const item = parseListing(await get(u.loc));
      if (item) nuevo[u.loc] = { lastmod: u.lastmod, item };
    } catch (err) {
      console.error(`  ${u.loc}: ${err.message}`);
    }
    if (++leidas % 100 === 0) {
      console.log(`  ${leidas}/${pendientes.length}`);
      mkdirSync(new URL('cache/', DATA_DIR), { recursive: true });
      writeFileSync(cacheUrl, JSON.stringify(nuevo)); // si se corta, no se pierde lo leído
    }
  }
  mkdirSync(new URL('cache/', DATA_DIR), { recursive: true });
  writeFileSync(cacheUrl, JSON.stringify(nuevo));
  return Object.values(nuevo).map((c) => c.item);
}

const TIPO_POR_NOMBRE = [
  [/\bph\b/, 'ph'], [/departamento|monoambiente|duplex|triplex|semipiso|piso\b/, 'departamento'],
  [/\bcasa|chalet/, 'casa'], [/lote|terreno/, 'lote'],
];

function fromJsonld(o, fuente) {
  // "Nordelta, Puerto Escondido", "Olivos-Vias/Maipu", "Countries/B.Cerrado (General Pacheco), La Comarca":
  // se busca la primera parte conocida.
  const segmentos = o.locality.replace(/\(([^)]*)\)/g, ',$1,').split(/[,|/-]/).map((s) => s.trim()).filter(Boolean);
  if (segmentos.some((s) => excluidas.includes(norm(s)))) return [];
  const [partido, locality] = segmentos.map((s) => partidoDe.get(norm(s))).find(Boolean) || [];
  if (!partido || !partidos.includes(norm(partido))) return [];
  const operation = { Sell: 'venta', LeaseOut: 'alquiler' }[o.business];
  const nombre = norm(o.name);
  if (!operation || /tempora|de verano/.test(nombre)) return [];
  // La localidad a veces dice solo "Tigre" pero el título aclara que es en una localidad excluida.
  // "a metros de Nordelta" no cuenta: la propiedad está afuera.
  if (excluidas.some((e) => new RegExp(`(?<!metros de |cerca de )\\b${e}\\b`).test(nombre))) return [];

  const type = TIPO_POR_NOMBRE.find(([re]) => re.test(nombre))?.[1] || 'otro';
  const amenities = o.amenities;
  const id = o.url.match(/\/propiedad\/(\d+)/)?.[1] || o.url;
  // No se sabe si las coordenadas son exactas: se redondean (~100 m).
  const round = (n) => (n ? Math.round(n * 1000) / 1000 : null);
  return [{
    id: `${fuente.id}-${id}-${operation}`,
    agencyId: fuente.id,
    title: o.name,
    operation, type,
    typeLabel: type === 'otro' ? (o.name.split(/\s+/)[0] || '') : '',
    locality, partido,
    address: '',
    lat: round(o.lat), lng: round(o.lng),
    price: o.price > 0 ? o.price : null,
    currency: o.currency === 'USD' ? 'USD' : 'ARS',
    expenses: o.expenses,
    rooms: o.rooms, bedrooms: o.bedrooms, bathrooms: o.bathrooms,
    coveredM2: o.coveredM2 || o.floorSize,
    totalM2: o.totalM2 || o.floorSize,
    aptoCredito: o.aptoCredito,
    features: {
      cochera: hasTag(amenities, 'cochera', 'garage', 'cochera cubierta', 'cochera descubierta'),
      pileta: hasTag(amenities, 'pileta', 'piscina', 'pileta comunitaria'),
      jardin: hasTag(amenities, 'jardin', 'patio', 'parque'),
      balcon: hasTag(amenities, 'balcon', 'terraza'),
      amenities: hasTag(amenities, 'sum', 'gimnasio', 'solarium', 'amenities'),
      mascotas: operation === 'alquiler' && hasTag(amenities, 'apto mascotas', 'permite mascotas', 'acepta mascotas'),
      aEstrenar: hasTag(amenities, 'a estrenar', 'en construccion') || /a estrenar/.test(nombre),
    },
    url: o.url,
    publishedAt: o.datePosted,
    sourceId: id,
  }];
}

// --- Webs Tokko con los datos en la ficha ----------------------------------------
// El sitemap no informa cambios reales (lastmod es siempre la fecha del día), así que
// cada ficha se vuelve a leer cuando tiene más de DIAS_CACHE_TOKKO días.
const DIAS_CACHE_TOKKO = 7;

// Solo los campos que usa fromTokko: la ficha trae también datos internos que no se guardan.
function recorteTokko(o) {
  return {
    id: o.id, address: o.address, real_address: o.real_address, geo_lat: o.geo_lat, geo_long: o.geo_long,
    location: { full_location: o.location?.full_location, name: o.location?.name },
    type: { name: o.type?.name }, operations: o.operations, web_price: o.web_price,
    publication_title: o.publication_title, expenses: o.expenses, room_amount: o.room_amount,
    suite_amount: o.suite_amount, bathroom_amount: o.bathroom_amount, roofed_surface: o.roofed_surface,
    total_surface: o.total_surface, surface: o.surface, credit_eligible: o.credit_eligible,
    parking_lot_amount: o.parking_lot_amount, age: o.age, tags: (o.tags || []).map((t) => ({ name: t.name })),
  };
}

function parseTokkoHtml(html, id) {
  for (const [, raw] of html.matchAll(/data-info='([^']*)'/g)) {
    try {
      const o = JSON.parse(raw.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
      if (String(o.id) === id) return recorteTokko(o);
    } catch { /* otro atributo */ }
  }
  return null;
}

async function fetchTokkoHtml(fuente) {
  const cacheUrl = new URL(`cache/${fuente.id}.json`, DATA_DIR);
  const cache = readJson(cacheUrl, {});
  // Una misma propiedad puede estar dos veces (venta y alquiler): alcanza con una ficha.
  const porId = new Map();
  for (const u of await sitemapUrls(fuente.sitemap)) {
    const id = u.loc.match(fuente.fichas)?.[1];
    if (id && !porId.has(id)) porId.set(id, u.loc);
  }
  const vencida = Date.now() - DIAS_CACHE_TOKKO * 864e5;
  const nuevo = {};
  const pendientes = [];
  for (const [id, url] of porId) {
    if (cache[id] && cache[id].readAt > vencida) nuevo[id] = cache[id];
    else pendientes.push([id, url]);
  }
  // Primero las nunca leídas, después las más viejas.
  pendientes.sort(([a], [b]) => (cache[a]?.readAt || 0) - (cache[b]?.readAt || 0));
  const lote = pendientes.slice(0, MAX_PAGINAS_POR_CORRIDA);
  console.log(`${fuente.name}: ${porId.size} en el sitemap, ${lote.length} fichas para leer`);
  for (const [id] of pendientes.slice(MAX_PAGINAS_POR_CORRIDA)) if (cache[id]) nuevo[id] = cache[id];
  let leidas = 0;
  for (const [id, url] of lote) {
    await sleep(fuente.pausaMs || PAUSA_MS);
    try {
      const item = parseTokkoHtml(await get(url), id);
      if (item) nuevo[id] = { readAt: Date.now(), url, item };
    } catch (err) {
      console.error(`  ${url}: ${err.message}`);
      if (cache[id]) nuevo[id] = cache[id];
    }
    if (++leidas % 100 === 0) {
      console.log(`  ${leidas}/${lote.length}`);
      mkdirSync(new URL('cache/', DATA_DIR), { recursive: true });
      writeFileSync(cacheUrl, JSON.stringify(nuevo));
    }
  }
  mkdirSync(new URL('cache/', DATA_DIR), { recursive: true });
  writeFileSync(cacheUrl, JSON.stringify(nuevo));
  return Object.values(nuevo).map((c) => ({ ...c.item, _url: c.url }));
}

// --- Webs GAM ---------------------------------------------------------------------
// Se pide igual que lo hace la página: primero el listado (abre la sesión) y después
// /api/getprops con los mismos filtros. Solo se guardan los campos que usa fromTokko.
async function fetchGam(fuente) {
  const pagina = await fetch(`${fuente.web}${fuente.listado}`, { headers: { 'user-agent': USER_AGENT } });
  if (!pagina.ok) throw new Error(`${fuente.web} respondió ${pagina.status}`);
  const cookie = pagina.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const location = fuente.listado.match(/-en-([^/]+)$/)?.[1] || '';
  const filtros = {
    tipo: 'propiedades', operacion: 'disponibles', dormitorios: 0, banios: 0, ambientes: 0, cochera: 0,
    superficie: 0, cubierto: 0, precio: 0, location, idlocation: '', order: '', orden: '',
  };
  const todas = [];
  for (let offset = 0; offset < 5000;) {
    await sleep(fuente.pausaMs || PAUSA_MS);
    const qs = new URLSearchParams(Object.entries({ ...filtros, offset }).map(([k, v]) => [`filtros[${k}]`, String(v)]));
    const res = await fetch(`${fuente.web}/api/getprops?${qs}`, {
      headers: { 'user-agent': USER_AGENT, 'x-requested-with': 'XMLHttpRequest', cookie },
    });
    if (!res.ok) throw new Error(`${fuente.web}/api/getprops respondió ${res.status}`);
    const data = await res.json();
    const objetos = data.objects || [];
    todas.push(...objetos.map((o) => ({ ...recorteTokko(o), _url: `${fuente.web}/propiedad/${o.id}` })));
    offset += objetos.length;
    if (!objetos.length || offset >= (data.meta?.total_count || 0)) break;
  }
  return todas;
}

// --- Web estándar de Tokko -----------------------------------------------------
// El listado trae el árbol de ubicaciones de la inmobiliaria ("Arboris Las Lomas" → "San Isidro",
// "Santa Barbara" → "Countries/B.Cerrado (Tigre)"). Sirve para ubicar fichas que solo dicen el barrio.
function arbolUbicaciones(html) {
  const nombre = new Map();
  const padre = new Map();
  const re = /"location_id": (\d+), "location_name": "([^"]*)"(?:, "parent_id": (\d+))?(?:, "parent_name": "([^"]*)")?/g;
  // Algunas webs escapan los acentos: "Vicente L\\u00f3pez".
  const des = (t) => t?.replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
  for (const [, id, rawName, parentId, rawParent] of html.matchAll(re)) {
    const name = des(rawName), parentName = des(rawParent);
    nombre.set(id, name);
    if (parentId) padre.set(id, parentId);
    if (parentId && parentName && !nombre.has(parentId)) nombre.set(parentId, parentName);
  }
  const porNombre = new Map();
  for (const [id, name] of nombre) {
    const cadena = [];
    for (let x = id; x && cadena.length < 8; x = padre.get(x)) cadena.push(nombre.get(x) || '');
    // Si un nombre se repite (ej. "Pilar" partido y localidad), alcanza con cualquiera de sus cadenas.
    if (!porNombre.has(norm(name))) porNombre.set(norm(name), cadena.filter(Boolean));
  }
  return porNombre;
}

async function fetchTokkoWeb(fuente) {
  const ids = new Set();
  let arbol = new Map();
  for (let page = 1; page < 200; page++) {
    await sleep(fuente.pausaMs || PAUSA_MS);
    const html = await get(page === 1 ? `${fuente.web}/Propiedades` : `${fuente.web}/Propiedades?o=2,2&p=${page}`);
    if (page === 1) arbol = arbolUbicaciones(html);
    // Las páginas siguientes devuelven solo el marcador; la primera lo menciona en su JavaScript.
    if (page > 1 && html.includes('--NoMoreProperties--')) break;
    const nuevos = [...html.matchAll(/href="\/p\/(\d+)/g)].map((m) => m[1]).filter((id) => !ids.has(id));
    if (!nuevos.length) break;
    nuevos.forEach((id) => ids.add(id));
  }
  console.log(`${fuente.name}: ${ids.size} en el listado`);
  // Son pocas: se leen todas las fichas en cada corrida, así precio y estado están al día.
  const fichas = [];
  for (const id of ids) {
    await sleep(fuente.pausaMs || PAUSA_MS);
    const url = `${fuente.web}/p/${id}-`;
    try {
      const ficha = parseTokkoWebFicha(await get(url));
      if (ficha) {
        const ubicacion = [...new Set(ficha.ubicacion.flatMap((l) => [l, ...(arbol.get(norm(l)) || [])]))];
        fichas.push({ ...ficha, ubicacion, id, url: `${fuente.web}/p/${id}` });
      }
    } catch (err) {
      console.error(`  ${url}: ${err.message}`);
    }
  }
  return fichas;
}

// Encabezado de la ficha: código, tipo, título, dirección, ubicación (barrio, localidad,
// partido, región; no siempre todas) y después "Venta / USD 635.000 / Alquiler / USD 3.000".
// El resto son pares "Etiqueta: / valor" y listas de comodidades.
function parseTokkoWebFicha(html) {
  const lines = textLines(html);
  const ini = lines.indexOf('Volver a resultados');
  if (ini < 0) return parseTokkoWebFichaVieja(html, lines);
  const fav = lines.findIndex((l, i) => i > ini && /favoritos$/i.test(l));
  // El encabezado viene como "RAP6642976 | Departamento", título, "Dirección | Barrio | Partido | Región".
  const [, tipo, titulo, direccion, ...ubicacion] = lines.slice(ini + 1, fav).join(' | ').split('|').map((x) => x.trim());
  const fin = lines.findIndex((l, i) => i > fav && (l === 'Detalles de propiedad' || l === 'Descripción'));
  const operaciones = [];
  const cab = lines.slice(fav, fin);
  for (let i = 0; i < cab.length; i++) {
    const op = { venta: 'venta', alquiler: 'alquiler' }[norm(cab[i])];
    if (!op) continue; // "Alquiler temporario" queda afuera
    const m = (cab[i + 1] || '').match(/^(USD|U\$S|\$)\s*([\d.]+)/);
    operaciones.push({ operation: op, price: m ? Number(m[2].replace(/\./g, '')) : null, currency: m && m[1] !== '$' ? 'USD' : 'ARS' });
  }
  const campos = {};
  for (let i = fin; i < lines.length - 1; i++) {
    if (/:$/.test(lines[i]) && !(lines[i] in campos)) campos[lines[i]] = lines[i + 1];
  }
  const n = (label) => numero(campos[label]);
  const geo = html.match(/setView\(\[\s*(-?\d+\.\d+),\s*(-?\d+\.\d+)\s*\]/);
  const texto = lines.slice(fin).join(' ');
  return {
    tipo, titulo, direccion, ubicacion, operaciones,
    rooms: n('Ambientes:'), bedrooms: n('Dormitorios:'), bathrooms: n('Baños:'), garages: n('Cocheras:'),
    coveredM2: n('Cubierta:') || n('Superficie cubierta:'),
    totalM2: n('Terreno:') || n('Superficie total:') || n('Total construido:'),
    aEstrenar: norm(campos['Antigüedad:']) === 'a estrenar',
    aptoCredito: norm(campos['Crédito:']) === 'apto credito',
    expenses: Number(texto.match(/Expensas:?\s*\$\s*([\d.]+)/i)?.[1]?.replace(/\./g, '')) || 0,
    lat: geo ? Number(geo[1]) : null, lng: geo ? Number(geo[2]) : null,
    items: lines.slice(fin).map(norm),
  };
}

// Plantilla anterior de Tokko. El título de la página trae tipo y ubicación:
// "My Home Propiedades - Local en Venta en Martinez - Hipolito Yrigoyen al 2700".
// Debajo: dirección, "VENTA / USD110.000", y fichas "Etiqueta / valor" o "Etiqueta: valor".
function parseTokkoWebFichaVieja(html, lines) {
  const fav = lines.findIndex((l, i) => l === 'Favoritos' && lines[i - 1] === 'Agregar a');
  if (fav < 0) return null;
  const titulo = (html.match(/<title>([^<]*)<\/title>/)?.[1] || '').replace(/&amp;/g, '&').split(' - ').slice(1);
  const m = (titulo[0] || '').match(/^(.+?) en [^ ]+ en (.+)$/);
  const tipoTitulo = m?.[1] || '';
  const operaciones = [];
  for (let i = fav + 2; i < lines.length && !/^(,|¿te gusta)/i.test(lines[i]); i++) {
    const op = { venta: 'venta', alquiler: 'alquiler' }[norm(lines[i])];
    if (!op) continue;
    const pm = (lines[i + 1] || '').match(/^(USD|U\$S|\$)\s*([\d.]+)/);
    operaciones.push({ operation: op, price: pm ? Number(pm[2].replace(/\./g, '')) : null, currency: pm && pm[1] !== '$' ? 'USD' : 'ARS' });
  }
  const det = lines.indexOf('Detalles de la Propiedad');
  const cuerpo = det >= 0 ? lines.slice(det) : [];
  const campo = (label) => {
    const i = cuerpo.indexOf(label);
    if (i >= 0) return cuerpo[i + 1];
    const inline = cuerpo.find((l) => new RegExp(`^${label}\\s*:`).test(l));
    return inline ? inline.replace(/^[^:]*:\s*/, '') : '';
  };
  const n = (label) => numero(campo(label));
  // La dirección: el campo de la ficha, si no la última parte del <title>; debajo de "Favoritos" a veces está "Ver Fotos".
  const debajo = lines[fav + 1] || '';
  const direccion = campo('Dirección') || titulo[1]?.replace(/\s+/g, ' ').trim() || (/^ver\b/i.test(debajo) ? '' : debajo);
  // "Countries/B.Cerrado (San Isidro)": lo que está entre paréntesis también sirve de ubicación.
  const lugares = [campo('Ubicación'), m?.[2] || ''].flatMap((l) => [l, ...(l.match(/\(([^)]*)\)/)?.slice(1) || [])]).filter(Boolean);
  // Mapa Leaflet o Google Maps embebido; de este último solo se toman las coordenadas.
  const geo = html.match(/setView\(\[\s*(-?\d+\.\d+),\s*(-?\d+\.\d+)\s*\]/)
    || html.match(/maps\/embed\/v1\/place\?[^"]*?[?&]q=(-?\d+\.\d+),(-?\d+\.\d+)/);
  const texto = cuerpo.join(' ');
  return {
    tipo: campo('Tipo de Propiedad') || tipoTitulo,
    titulo: '', // esta plantilla no tiene título propio: se arma con la localidad ya normalizada
    direccion, ubicacion: lugares, operaciones,
    rooms: n('Ambientes'), bedrooms: n('Dormitorios'), bathrooms: n('Baños'), garages: n('Cocheras'),
    coveredM2: n('Superficie cubierta') || n('Cubierta'),
    totalM2: n('Terreno') || n('Superficie total') || n('Total construido'),
    aEstrenar: norm(campo('Antigüedad')) === 'a estrenar',
    aptoCredito: /cr[eé]dito\s*:\s*apto/i.test(texto),
    expenses: Number(texto.match(/Expensas\s*:?\s*\$\s*([\d.]+)/i)?.[1]?.replace(/\./g, '')) || 0,
    lat: geo ? Number(geo[1]) : null, lng: geo ? Number(geo[2]) : null,
    items: cuerpo.map(norm),
  };
}

function fromTokkoWeb(f, fuente) {
  // "Countries/B.Cerrado (Tigre)" aporta "Tigre".
  const lugares = f.ubicacion.flatMap((l) => [l.replace(/\(.*\)/, ''), ...(l.match(/\(([^)]*)\)/)?.slice(1) || [])]).map(norm);
  if (lugares.some((l) => excluidas.includes(l))) return [];
  const partido = PARTIDOS.find((p) => lugares.includes(norm(p)))
    || lugares.map((l) => partidoDe.get(norm(ALIAS_LOCALIDAD[l] || l))?.[0]).find(Boolean);
  if (!partido || !partidos.includes(norm(partido))) return [];
  // La localidad conocida más específica: "Punta Chica" antes que "San Fernando".
  const conocida = lugares.map((l) => partidoDe.get(norm(ALIAS_LOCALIDAD[l] || l))).find((x) => x && x[0] === partido);
  const locality = conocida ? conocida[1] : partido;
  const nombre = norm(f.titulo);
  if (excluidas.some((e) => new RegExp(`(?<!metros de |cerca de )\\b${e}\\b`).test(nombre))) return [];
  const type = TYPES[norm(f.tipo)] || 'otro';
  const tiene = (...nombres) => nombres.some((x) => f.items.includes(x));
  const round = (v) => (v ? Math.round(v * 1000) / 1000 : null);
  return f.operaciones.map((op) => ({
    id: `${fuente.id}-${f.id}-${op.operation}`,
    agencyId: fuente.id,
    // Sin título propio, Tokko pone "Casa - Mart.-Vias/Libert.": se arma uno legible.
    title: !f.titulo || norm(f.titulo).startsWith(`${norm(f.tipo)} - `) ? `${f.tipo} en ${locality}` : f.titulo,
    operation: op.operation, type,
    typeLabel: type === 'otro' ? f.tipo : '',
    locality, partido,
    address: f.direccion,
    lat: round(f.lat), lng: round(f.lng),
    price: op.price > 0 ? op.price : null,
    currency: op.currency,
    expenses: f.expenses,
    rooms: f.rooms, bedrooms: f.bedrooms, bathrooms: f.bathrooms,
    coveredM2: f.coveredM2, totalM2: f.totalM2 || f.coveredM2,
    aptoCredito: f.aptoCredito,
    features: {
      cochera: f.garages > 0 || tiene('cochera', 'garage'),
      pileta: tiene('pileta', 'piscina'),
      jardin: tiene('jardin', 'patio', 'parque'),
      balcon: tiene('balcon', 'terraza'),
      amenities: tiene('sum', 'gimnasio', 'solarium', 'amenities'),
      mascotas: op.operation === 'alquiler' && tiene('apto mascotas', 'acepta mascotas', 'permite mascotas'),
      aEstrenar: ['casa', 'departamento', 'ph'].includes(type) && f.aEstrenar,
    },
    url: f.url,
    sourceId: f.id,
  }));
}

// --- Webs Cliksi --------------------------------------------------------------
const DIAS_CACHE_FICHA = 30; // la ficha cambia poco; precio y operación se leen del listado cada día

function jsonldListings(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map(([, json]) => { try { return JSON.parse(json); } catch { return null; } })
    .filter((j) => j?.['@type'] === 'RealEstateListing');
}

// Texto visible de la página, una línea por elemento.
function textLines(html) {
  return html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

// La ficha muestra "valor / etiqueta" ("3 / Dormitorios", "174 m / 2 / Sup. Cubierta") y
// listas de comodidades. Se corta en "Propiedades Similares" para no leer otras fichas.
function parseCliksiFicha(html) {
  const all = textLines(html);
  const fin = all.indexOf('Propiedades Similares');
  const lines = fin > 0 ? all.slice(0, fin) : all;
  const ini = lines.indexOf('Detalles');
  const det = ini >= 0 ? lines.slice(ini) : [];
  const valor = (label) => {
    for (let i = 1; i < det.length; i++) {
      if (det[i] !== label) continue;
      const v = det[i - 1] === '2' && /m$/.test(det[i - 2] || '') ? det[i - 2] : det[i - 1];
      if (v !== label) return v;
    }
    return '';
  };
  const n = (label) => numero(valor(label));
  const texto = lines.join(' ');
  const u = det.indexOf('Ubicación');
  return {
    tipo: valor('Tipo'),
    rooms: n('Ambientes'),
    bedrooms: n('Dormitorios'),
    bathrooms: n('Baños'),
    garages: n('Garages') || n('Cocheras'),
    coveredM2: n('Sup. Cubierta'),
    totalM2: n('Sup. Total') || n('Sup. del Terreno'),
    aEstrenar: norm(valor('Antigüedad')) === 'a estrenar',
    expenses: Number(texto.match(/Expensas:?\s*\$\s*([\d.]+)/i)?.[1]?.replace(/\./g, '')) || 0,
    aptoCredito: /apto (?:a |para )?cr[eé]dito/i.test(texto) && !/no apto (?:a |para )?cr[eé]dito/i.test(texto),
    ubicacion: u >= 0 ? det.slice(u + 1, u + 5) : [],
    items: det.map(norm),
  };
}

async function fetchCliksi(fuente) {
  const cacheUrl = new URL(`cache/${fuente.id}.json`, DATA_DIR);
  const cache = readJson(cacheUrl, {});
  // 1) Listado, partido por partido (15 por página).
  const vistos = new Map();
  for (const partido of PARTIDOS) {
    const loc = `Argentina,${fuente.region},${norm(partido)}`.replace(/ /g, '+');
    for (let page = 1; ; page++) {
      await sleep(fuente.pausaMs || PAUSA_MS);
      const html = await get(`${fuente.web}/propiedades?location%5B%5D=${encodeURI(loc)}&page=${page}`);
      const nuevos = jsonldListings(html).filter((l) => l.url && !vistos.has(l.url));
      for (const l of nuevos) vistos.set(l.url, { listing: l, partido });
      if (!nuevos.length || page > 200) break;
    }
  }
  console.log(`${fuente.name}: ${vistos.size} en el listado de la zona`);
  // 2) Fichas: solo las nuevas o las leídas hace más de DIAS_CACHE_FICHA.
  const vencida = Date.now() - DIAS_CACHE_FICHA * 864e5;
  const nuevo = {};
  const pendientes = [];
  for (const [url, v] of vistos) {
    const loc = norm(v.listing.about?.address?.addressLocality);
    if (excluidas.includes(loc)) continue; // no hace falta abrir la ficha
    if (cache[url] && cache[url].readAt > vencida) nuevo[url] = cache[url];
    else pendientes.push(url);
  }
  const lote = pendientes.slice(0, MAX_PAGINAS_POR_CORRIDA);
  console.log(`  ${lote.length} fichas para leer`);
  let leidas = 0;
  for (const url of lote) {
    await sleep(fuente.pausaMs || PAUSA_MS);
    try {
      nuevo[url] = { readAt: Date.now(), ficha: parseCliksiFicha(await get(url)) };
    } catch (err) {
      console.error(`  ${url}: ${err.message}`);
      if (cache[url]) nuevo[url] = cache[url];
    }
    if (++leidas % 100 === 0) {
      console.log(`  ${leidas}/${lote.length}`);
      mkdirSync(new URL('cache/', DATA_DIR), { recursive: true });
      writeFileSync(cacheUrl, JSON.stringify(nuevo));
    }
  }
  mkdirSync(new URL('cache/', DATA_DIR), { recursive: true });
  writeFileSync(cacheUrl, JSON.stringify(nuevo));
  return [...vistos].filter(([url]) => nuevo[url]).map(([url, v]) => ({ ...v, ficha: nuevo[url].ficha }));
}

function fromCliksi({ listing, partido, ficha }, fuente) {
  const a = listing.about || {};
  const nombre = norm(listing.name);
  const rawLocality = a.address?.addressLocality || '';
  const lugares = [rawLocality, ...ficha.ubicacion].map(norm);
  if (lugares.some((l) => excluidas.includes(l))) return [];
  if (excluidas.some((e) => new RegExp(`(?<!metros de |cerca de )\\b${e}\\b`).test(nombre))) return [];
  const operation = { Sell: 'venta', LeaseOut: 'alquiler' }[String(listing.offers?.businessFunction || '').split('#').pop()];
  if (!operation || /tempora|de verano/.test(nombre)) return [];

  // "Libertador al Río" u otros barrios: se usa la localidad conocida o, si no, el partido.
  const conocida = [rawLocality, ...ficha.ubicacion].map((l) => partidoDe.get(norm(ALIAS_LOCALIDAD[norm(l)] || l)))
    .find((x) => x && x[0] === partido);
  const locality = conocida ? conocida[1] : partido;
  const type = TYPES[norm(ficha.tipo)] || TIPO_POR_NOMBRE.find(([re]) => re.test(norm(ficha.tipo)))?.[1] || 'otro';
  const tiene = (...nombres) => nombres.some((x) => ficha.items.includes(x));
  const round = (v) => (Number(v) ? Math.round(Number(v) * 1000) / 1000 : null);
  const id = listing.url.match(/--(\d+)$/)?.[1] || listing.url;
  const price = Number(listing.offers?.price);
  return [{
    id: `${fuente.id}-${id}-${operation}`,
    agencyId: fuente.id,
    title: listing.name.replace(/\s+/g, ' ').trim(),
    operation, type,
    typeLabel: type === 'otro' ? ficha.tipo : '',
    locality, partido,
    address: a.address?.streetAddress?.replace(/\s+/g, ' ').trim() || '',
    lat: round(a.geo?.latitude), lng: round(a.geo?.longitude),
    price: price > 0 ? price : null,
    currency: listing.offers?.priceCurrency === 'USD' ? 'USD' : 'ARS',
    expenses: ficha.expenses,
    rooms: ficha.rooms || Number(a.numberOfRooms) || 0,
    bedrooms: ficha.bedrooms || Number(a.numberOfBedrooms) || 0,
    bathrooms: ficha.bathrooms || Number(a.numberOfBathroomsTotal) || 0,
    coveredM2: ficha.coveredM2 || Number(a.floorSize?.value) || 0,
    totalM2: ficha.totalM2 || ficha.coveredM2 || Number(a.floorSize?.value) || 0,
    aptoCredito: ficha.aptoCredito,
    features: {
      cochera: ficha.garages > 0 || tiene('cochera', 'garage'),
      pileta: tiene('piscina', 'pileta', 'piscina descubierta', 'piscina climatizada'),
      jardin: tiene('jardin', 'patio', 'parque'),
      balcon: tiene('balcon', 'terraza'),
      amenities: tiene('sum', 'gimnasio', 'solarium', 'amenities'),
      mascotas: operation === 'alquiler' && tiene('apto mascotas', 'acepta mascotas', 'permite mascotas'),
      aEstrenar: ['casa', 'departamento', 'ph'].includes(type) && ficha.aEstrenar,
    },
    url: listing.url,
    publishedAt: listing.datePosted || '',
    sourceId: id,
  }];
}

const PLATAFORMAS = {
  mediacore: { fetch: fetchMediacore, map: fromTokko },
  jsonld: { fetch: fetchJsonld, map: fromJsonld },
  cliksi: { fetch: fetchCliksi, map: fromCliksi },
  tokkohtml: { fetch: fetchTokkoHtml, map: fromTokko },
  tokkoweb: { fetch: fetchTokkoWeb, map: fromTokkoWeb },
  gam: { fetch: fetchGam, map: fromTokko },
};

async function main() {
  const anterior = readJson(new URL('propiedades.json', DATA_DIR), { properties: [] });
  const agencies = [];
  const properties = [];
  const errores = [];
  for (const fuente of FUENTES.filter((f) => !f.desactivada)) {
    agencies.push({ id: fuente.id, name: fuente.name, phone: fuente.phone, web: fuente.web, email: '' });
    const plataforma = PLATAFORMAS[fuente.platform];
    // SOLO=ljramos (o SOLO=daria,fonseca) actualiza esas inmobiliarias y deja las demás como estaban.
    if (process.env.SOLO && !process.env.SOLO.split(',').includes(fuente.id)) {
      properties.push(...anterior.properties.filter((p) => p.agencyId === fuente.id));
      continue;
    }
    try {
      const crudas = await plataforma.fetch(fuente);
      const propias = crudas.flatMap((o) => plataforma.map(o, fuente));
      const previas = anterior.properties.filter((p) => p.agencyId === fuente.id);
      // Si de un día para otro no queda ninguna, es más probable una falla de la web que una inmobiliaria vacía.
      if (!propias.length && previas.length >= 10) throw new Error(`no se encontró ninguna propiedad (ayer había ${previas.length})`);
      console.log(`${fuente.name}: ${crudas.length} publicadas, ${propias.length} en la zona`);
      properties.push(...propias);
    } catch (err) {
      // Se muestran los datos de la corrida anterior hasta que la fuente vuelva a andar.
      const previas = anterior.properties.filter((p) => p.agencyId === fuente.id);
      properties.push(...previas);
      errores.push(`${fuente.name}: ${err.message}`);
      console.error(`${fuente.name}: ERROR ${err.message} (se conservan ${previas.length} propiedades anteriores)`);
    }
  }
  if (!properties.length) {
    // No pisar los datos anteriores con un archivo vacío si fallaron todas las fuentes.
    console.error('No se obtuvo ninguna propiedad; no se actualiza el archivo.');
    process.exit(1);
  }
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(new URL('propiedades.json', DATA_DIR), JSON.stringify({
    generatedAt: new Date().toISOString(),
    zone: { partidos: PARTIDOS, excluded: LOCALIDADES_EXCLUIDAS },
    errors: errores,
    agencies,
    properties,
  }, null, 1));
  console.log(`Listo: ${properties.length} propiedades de ${agencies.length} inmobiliaria(s).`);
}

main();
