// Genera js/data.js con datos DE EJEMPLO (inmobiliarias ficticias).
// Uso: node scripts/generar-datos-demo.mjs
import { writeFileSync } from 'node:fs';

let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const between = (a, b) => Math.round(a + rnd() * (b - a));

const agencies = [
  { id: 'costa-norte', name: 'Costa Norte Propiedades', phone: '+54 11 0000-0001', web: '', localities: ['Olivos', 'La Lucila', 'Martínez'] },
  { id: 'rio-y-verde', name: 'Río & Verde Inmobiliaria', phone: '+54 11 0000-0002', web: '', localities: ['San Isidro', 'Acassuso', 'Beccar'] },
  { id: 'delta-house', name: 'Delta House', phone: '+54 11 0000-0003', web: '', localities: ['Tigre', 'Nordelta', 'Benavídez'] },
  { id: 'pilar-campo', name: 'Pilar Campo & Ciudad', phone: '+54 230 000-0004', web: '', localities: ['Pilar'] },
  { id: 'escobar-hogar', name: 'Escobar Hogar', phone: '+54 348 000-0005', web: '', localities: ['Escobar', 'Benavídez'] },
  { id: 'vl-propiedades', name: 'VL Propiedades', phone: '+54 11 0000-0006', web: '', localities: ['Florida', 'Munro', 'Olivos'] },
  { id: 'san-fer', name: 'San Fer Bienes Raíces', phone: '+54 11 0000-0007', web: '', localities: ['San Fernando', 'Victoria', 'Boulogne'] },
];

// Centro aproximado de cada localidad (lat, lng)
const localities = {
  'Olivos': [-34.508, -58.488], 'La Lucila': [-34.499, -58.483], 'Florida': [-34.528, -58.493],
  'Munro': [-34.528, -58.522], 'Martínez': [-34.492, -58.505], 'Acassuso': [-34.479, -58.502],
  'San Isidro': [-34.471, -58.512], 'Beccar': [-34.462, -58.527], 'Boulogne': [-34.507, -58.566],
  'Victoria': [-34.453, -58.545], 'San Fernando': [-34.443, -58.558], 'Tigre': [-34.425, -58.580],
  'Nordelta': [-34.400, -58.645], 'Benavídez': [-34.410, -58.690], 'Escobar': [-34.348, -58.795],
  'Pilar': [-34.458, -58.914],
};
const partido = {
  'Olivos': 'Vicente López', 'La Lucila': 'Vicente López', 'Florida': 'Vicente López', 'Munro': 'Vicente López',
  'Martínez': 'San Isidro', 'Acassuso': 'San Isidro', 'San Isidro': 'San Isidro', 'Beccar': 'San Isidro', 'Boulogne': 'San Isidro',
  'Victoria': 'San Fernando', 'San Fernando': 'San Fernando', 'Tigre': 'Tigre', 'Nordelta': 'Tigre', 'Benavídez': 'Tigre',
  'Escobar': 'Escobar', 'Pilar': 'Pilar',
};
const streets = ['Av. del Libertador', 'Maipú', 'Av. Santa Fe', 'Belgrano', 'Paraná', 'Av. Centenario', 'Sarmiento', 'Rivadavia', 'Mitre', 'Alvear', 'Italia', 'Laprida'];

const properties = [];
let n = 1;
for (const agency of agencies) {
  const count = between(6, 10);
  for (let i = 0; i < count; i++) {
    const locality = pick(agency.localities);
    const [lat, lng] = localities[locality];
    const type = pick(['casa', 'casa', 'departamento', 'departamento', 'departamento', 'ph', 'lote']);
    const operation = rnd() < 0.68 ? 'venta' : 'alquiler';
    const isLote = type === 'lote';
    const rooms = isLote ? 0 : type === 'casa' ? between(3, 6) : between(1, 4);
    const bedrooms = isLote ? 0 : Math.max(rooms - 1, type === 'departamento' && rooms === 1 ? 0 : 1);
    const covered = isLote ? 0 : type === 'casa' ? between(110, 320) : between(30, 140);
    const total = isLote ? between(350, 1200) : covered + (type === 'casa' ? between(150, 700) : between(0, 30));
    let price, currency;
    if (operation === 'venta') {
      currency = 'USD';
      const perM2 = ['Pilar', 'Escobar', 'Benavídez'].includes(locality) ? 1300 : ['San Isidro', 'Acassuso', 'Martínez', 'La Lucila', 'Olivos', 'Nordelta'].includes(locality) ? 2600 : 1900;
      price = isLote ? Math.round(total * between(60, 180) / 1000) * 1000 : Math.round(covered * perM2 * (0.8 + rnd() * 0.4) / 1000) * 1000;
    } else {
      currency = 'ARS';
      price = isLote ? between(4, 9) * 100000 : Math.round(covered * between(9000, 16000) / 10000) * 10000;
    }
    const aptoCredito = operation === 'venta' && !isLote && rnd() < 0.5;
    const hasGarden = type === 'casa' || (type === 'ph' && rnd() < 0.5);
    const titleType = { casa: 'Casa', departamento: 'Departamento', ph: 'PH', lote: 'Lote' }[type];
    properties.push({
      id: `p${String(n++).padStart(3, '0')}`,
      agencyId: agency.id,
      title: isLote ? `Lote de ${total} m² en ${locality}` : `${titleType} ${rooms} amb. en ${locality}`,
      operation, type, locality, partido: partido[locality],
      address: `${pick(streets)} ${between(100, 3900)}`,
      lat: +(lat + (rnd() - 0.5) * 0.02).toFixed(5),
      lng: +(lng + (rnd() - 0.5) * 0.02).toFixed(5),
      price, currency,
      expenses: type === 'departamento' ? between(40, 250) * 1000 : 0,
      rooms, bedrooms,
      bathrooms: isLote ? 0 : Math.max(1, Math.round(rooms / 2)),
      coveredM2: covered, totalM2: total,
      aptoCredito,
      features: {
        cochera: !isLote && rnd() < 0.6,
        pileta: (type === 'casa' && rnd() < 0.55) || (type === 'departamento' && rnd() < 0.2),
        jardin: hasGarden,
        balcon: type === 'departamento' && rnd() < 0.7,
        amenities: type === 'departamento' && rnd() < 0.35,
        mascotas: operation === 'alquiler' && rnd() < 0.5,
        aEstrenar: !isLote && rnd() < 0.15,
      },
      url: '',
      publishedAt: new Date(Date.UTC(2026, between(5, 9), between(1, 28))).toISOString().slice(0, 10),
    });
  }
}

const out = `// DATOS DE EJEMPLO — inmobiliarias y propiedades ficticias, generadas por
// scripts/generar-datos-demo.mjs. Se muestran solo mientras no haya una planilla
// configurada en js/config.js (ver README.md).
window.DIRECTORIO_DATA = ${JSON.stringify({ agencies, properties }, null, 2)};
`;
writeFileSync(new URL('../js/data.js', import.meta.url), out);
console.log(`${agencies.length} inmobiliarias, ${properties.length} propiedades`);
