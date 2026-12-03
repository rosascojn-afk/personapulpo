// Lee la planilla de Google Sheets publicada como CSV (una URL por hoja) y la
// convierte al mismo formato que js/data.js. Las filas incompletas se descartan
// y se informan en `warnings`.
(function () {
  const PARTIDOS = {
    'Acassuso': 'San Isidro', 'Beccar': 'San Isidro', 'Boulogne': 'San Isidro', 'Martínez': 'San Isidro',
    'San Isidro': 'San Isidro', 'Villa Adelina': 'San Isidro',
    'Carapachay': 'Vicente López', 'Florida': 'Vicente López', 'La Lucila': 'Vicente López',
    'Munro': 'Vicente López', 'Olivos': 'Vicente López', 'Villa Martelli': 'Vicente López',
    'San Fernando': 'San Fernando', 'Victoria': 'San Fernando',
    'Benavídez': 'Tigre', 'Don Torcuato': 'Tigre', 'General Pacheco': 'Tigre', 'Nordelta': 'Tigre',
    'Rincón de Milberg': 'Tigre', 'Tigre': 'Tigre',
    'Escobar': 'Escobar', 'Ingeniero Maschwitz': 'Escobar',
    'Del Viso': 'Pilar', 'Pilar': 'Pilar',
  };
  const TYPES = { casa: 'casa', departamento: 'departamento', depto: 'departamento', ph: 'ph', lote: 'lote', terreno: 'lote' };
  const TYPE_TITLES = { casa: 'Casa', departamento: 'Departamento', ph: 'PH', lote: 'Lote' };

  // "Apto crédito" -> "apto_credito", "m² cubiertos" -> "m2_cubiertos"
  const key = (s) => String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const slug = (s) => key(s).replace(/_/g, '-');

  function parseCsv(text) {
    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  // Filas -> objetos con claves normalizadas; ignora filas vacías.
  function toRecords(text) {
    const [header, ...rows] = parseCsv(text.replace(/^﻿/, ''));
    const keys = (header || []).map(key);
    return rows
      .map((r, i) => ({ line: i + 2, ...Object.fromEntries(keys.map((k, j) => [k, (r[j] ?? '').trim()])) }))
      .filter((r) => keys.some((k) => r[k]));
  }

  // Acepta 185000, 185.000, 185,000, "USD 185.000" y decimales con coma (111,5).
  function num(v) {
    let s = String(v ?? '').replace(/[^\d.,-]/g, '');
    if (!s) return null;
    if (/^\d+\.\d{1,2}$/.test(s)) return Number(s); // 111.5: punto decimal
    s = s.replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.');
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  const yes = (v) => /^(si|sí|s|x|1|true|verdadero)$/i.test(String(v).trim());

  function coords(v) {
    const m = String(v).match(/(-?\d{1,3}\.\d+)\s*[,;]\s*(-?\d{1,3}\.\d+)/);
    if (!m) return null;
    const lat = Number(m[1]), lng = Number(m[2]);
    // Fuera del área de Zona Norte es casi seguro un error de carga.
    if (lat < -35.2 || lat > -33.8 || lng < -59.6 || lng > -57.9) return null;
    return { lat, lng };
  }

  function date(v) {
    const s = String(v).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (!m) return '';
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${year}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }

  const safeUrl = (v) => (/^https?:\/\//i.test(v) ? v : '');

  function buildAgencies(records, warnings) {
    const agencies = [];
    const seen = new Set();
    for (const r of records) {
      if (!r.nombre) { warnings.push(`Inmobiliarias, fila ${r.line}: falta el nombre.`); continue; }
      const id = slug(r.nombre);
      if (seen.has(id)) { warnings.push(`Inmobiliarias, fila ${r.line}: "${r.nombre}" está repetida.`); continue; }
      seen.add(id);
      agencies.push({ id, name: r.nombre, phone: r.telefono || '', web: safeUrl(r.web || ''), email: r.email || '' });
    }
    return agencies;
  }

  function buildProperties(records, agencies, warnings) {
    const agencyIds = new Set(agencies.map((a) => a.id));
    const properties = [];
    for (const r of records) {
      const where = `Propiedades, fila ${r.line}`;
      const operation = { venta: 'venta', alquiler: 'alquiler' }[key(r.operacion)];
      const type = TYPES[key(r.tipo)];
      const currency = { usd: 'USD', us: 'USD', u_s: 'USD', dolares: 'USD', ars: 'ARS', pesos: 'ARS' }[key(r.moneda)];
      const price = num(r.precio);
      const missing = [
        !r.inmobiliaria && 'Inmobiliaria', !operation && 'Operación', !type && 'Tipo',
        !r.localidad && 'Localidad', !(price > 0) && 'Precio', !currency && 'Moneda',
      ].filter(Boolean);
      if (missing.length) { warnings.push(`${where}: falta o no se entiende ${missing.join(', ')}.`); continue; }

      const agencyId = slug(r.inmobiliaria);
      if (!agencyIds.has(agencyId)) {
        // Se muestra igual, pero sin datos de contacto.
        warnings.push(`${where}: la inmobiliaria "${r.inmobiliaria}" no está en la hoja Inmobiliarias.`);
        agencies.push({ id: agencyId, name: r.inmobiliaria, phone: '', web: '', email: '' });
        agencyIds.add(agencyId);
      }

      const pos = coords(r.coordenadas);
      if (r.coordenadas && !pos) warnings.push(`${where}: no se entienden las coordenadas "${r.coordenadas}".`);
      const rooms = num(r.ambientes) || 0;
      const coveredM2 = num(r.m2_cubiertos) || 0;
      properties.push({
        id: r.codigo ? `${agencyId}-${slug(r.codigo)}` : `${agencyId}-fila-${r.line}`,
        agencyId,
        title: r.titulo || (type === 'lote'
          ? `Lote${num(r.m2_totales) ? ` de ${num(r.m2_totales)} m²` : ''} en ${r.localidad}`
          : `${TYPE_TITLES[type]}${rooms ? ` ${rooms} amb.` : ''} en ${r.localidad}`),
        operation, type,
        locality: r.localidad,
        partido: PARTIDOS[r.localidad] || '',
        address: r.direccion || '',
        lat: pos ? pos.lat : null,
        lng: pos ? pos.lng : null,
        price, currency,
        expenses: num(r.expensas) || 0,
        rooms,
        bedrooms: num(r.dormitorios) || 0,
        bathrooms: num(r.banos) || 0,
        coveredM2,
        totalM2: num(r.m2_totales) || coveredM2,
        aptoCredito: yes(r.apto_credito),
        features: {
          cochera: yes(r.cochera), pileta: yes(r.pileta), jardin: yes(r.jardin), balcon: yes(r.balcon),
          amenities: yes(r.amenities), mascotas: yes(r.acepta_mascotas), aEstrenar: yes(r.a_estrenar),
        },
        url: safeUrl(r.link || ''),
        publishedAt: date(r.fecha_de_publicacion),
      });
    }
    return properties;
  }

  async function fetchText(url, label) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`No se pudo leer la hoja ${label} (error ${res.status}).`);
    return res.text();
  }

  window.loadFromSheets = async function ({ inmobiliarias, propiedades }) {
    const [agText, propText] = await Promise.all([
      fetchText(inmobiliarias, 'Inmobiliarias'),
      fetchText(propiedades, 'Propiedades'),
    ]);
    const warnings = [];
    const agencies = buildAgencies(toRecords(agText), warnings);
    const properties = buildProperties(toRecords(propText), agencies, warnings);
    return { agencies, properties, warnings };
  };
})();
