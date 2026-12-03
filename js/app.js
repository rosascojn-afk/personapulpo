(function () {
  const cfg = window.DIRECTORIO_CONFIG;
  const useSheets = Boolean(cfg.sheets?.inmobiliarias && cfg.sheets?.propiedades);
  const banner = document.getElementById('demo-banner');

  // Fuentes de datos, en orden: archivo generado, planilla, datos de ejemplo.
  async function loadData() {
    if (cfg.dataUrl) {
      const res = await fetch(cfg.dataUrl, { cache: 'no-cache' }).catch(() => null);
      if (res?.ok) return res.json();
    }
    if (useSheets) {
      const data = await loadFromSheets(cfg.sheets);
      if (data.warnings.length) {
        console.warn(`Planilla: ${data.warnings.length} aviso(s)\n` + data.warnings.join('\n'));
      }
      return data;
    }
    banner.hidden = false;
    return window.DIRECTORIO_DATA;
  }

  loadData().then(start).catch((err) => {
    banner.textContent = `${err.message} Revisá los links de la planilla en js/config.js.`;
    banner.hidden = false;
    start({ agencies: [], properties: [] });
  });

  function start({ agencies, properties, warnings = [], generatedAt }) {
    const agencyById = new Map(agencies.map((a) => [a.id, a]));
    const FEATURES = ['cochera', 'pileta', 'jardin', 'balcon', 'amenities', 'mascotas', 'aEstrenar'];
    const FEATURE_LABELS = {
      cochera: 'Cochera', pileta: 'Pileta', jardin: 'Jardín', balcon: 'Balcón',
      amenities: 'Amenities', mascotas: 'Mascotas', aEstrenar: 'A estrenar',
    };
    const TYPE_LABELS = { casa: 'Casa', departamento: 'Departamento', ph: 'PH', lote: 'Lote' };
    const typeLabel = (p) => TYPE_LABELS[p.type] || p.typeLabel || 'Otro';

    if (generatedAt) {
      document.getElementById('updated').textContent =
        `Propiedades actualizadas el ${new Date(generatedAt).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })}.`;
    }

    const form = document.getElementById('filters');
    const cardsEl = document.getElementById('cards');
    const emptyEl = document.getElementById('empty');
    const countEl = document.getElementById('result-count');
    const sortEl = document.getElementById('sort');
    let map = null;
    let selectedId = null;

    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmtPrice = (p) => (p.price == null ? 'Consultar precio'
      : `${p.currency === 'USD' ? 'US$' : '$'} ${p.price.toLocaleString('es-AR')}`);
    const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

    // --- Cifras de la portada ---
    const localityNames = [...new Set(properties.map((p) => p.locality))].sort((a, b) => a.localeCompare(b, 'es'));
    document.getElementById('stat-properties').textContent = properties.length;
    document.getElementById('stat-agencies').textContent = agencies.length;
    document.getElementById('stat-credito').textContent = properties.filter((p) => p.aptoCredito).length;
    document.getElementById('stat-localities').textContent = localityNames.length;

    // --- Opciones de los selects ---
    const localitySelect = document.getElementById('locality-select');
    localityNames.forEach((l) => localitySelect.add(new Option(l, l)));
    const agencySelect = document.getElementById('agency-select');
    [...agencies].sort((a, b) => a.name.localeCompare(b.name, 'es'))
      .forEach((a) => agencySelect.add(new Option(a.name, a.id)));

    // --- Estado de filtros <-> formulario <-> URL ---
    function readFilters() {
      const fd = new FormData(form);
      const f = {};
      for (const [k, v] of fd.entries()) if (v !== '') f[k] = v;
      if (!f.priceMin && !f.priceMax) delete f.currency;
      return f;
    }

    function writeFilters(f) {
      form.reset();
      for (const el of form.elements) {
        if (!el.name || !(el.name in f)) continue;
        if (el.type === 'checkbox') el.checked = true;
        else if (el.type === 'radio') el.checked = el.value === f[el.name];
        else el.value = f[el.name];
      }
    }

    function syncUrl(f) {
      const params = new URLSearchParams(f);
      if (sortEl.value !== 'recent') params.set('sort', sortEl.value);
      const qs = params.toString();
      history.replaceState(null, '', qs ? `?${qs}${location.hash}` : location.pathname + location.hash);
    }

    function matches(p, f) {
      if (f.operation && p.operation !== f.operation) return false;
      if (f.aptoCredito && !p.aptoCredito) return false;
      if (f.type && p.type !== f.type) return false;
      if (f.locality && p.locality !== f.locality) return false;
      if (f.agency && p.agencyId !== f.agency) return false;
      if (f.rooms && p.rooms < Number(f.rooms)) return false;
      if (f.priceMin || f.priceMax) {
        // El rango de precio aplica solo a la moneda elegida.
        if (p.price == null || p.currency !== (f.currency || 'USD')) return false;
        if (f.priceMin && p.price < Number(f.priceMin)) return false;
        if (f.priceMax && p.price > Number(f.priceMax)) return false;
      }
      for (const feat of FEATURES) if (f[feat] && !p.features[feat]) return false;
      if (f.q) {
        const agency = agencyById.get(p.agencyId);
        const haystack = norm([p.title, p.address, p.locality, p.partido, agency?.name].join(' '));
        if (!norm(f.q).split(/\s+/).every((t) => haystack.includes(t))) return false;
      }
      return true;
    }

    const SORTS = {
      recent: (a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''),
      // Sin precio ("Consultar") siempre al final.
      'price-asc': (a, b) => (a.price == null) - (b.price == null) || a.currency.localeCompare(b.currency) || a.price - b.price,
      'price-desc': (a, b) => (a.price == null) - (b.price == null) || b.currency.localeCompare(a.currency) || b.price - a.price,
      'm2-desc': (a, b) => (b.coveredM2 || b.totalM2) - (a.coveredM2 || a.totalM2),
    };

    // --- Render ---
    const m2 = (n) => n.toLocaleString('es-AR');

    function specs(p) {
      if (p.type === 'lote') return p.totalM2 ? `${m2(p.totalM2)} m² de terreno` : '';
      if (p.type === 'otro' && !p.rooms) {
        const area = p.coveredM2 || p.totalM2;
        return area ? `${m2(area)} m²` : '';
      }
      return [
        p.rooms && `${p.rooms} amb.`,
        p.bedrooms && `${p.bedrooms} dorm.`,
        p.bathrooms && `${p.bathrooms} baño${p.bathrooms > 1 ? 's' : ''}`,
        p.coveredM2 && `${m2(p.coveredM2)} m² cub.`,
      ].filter(Boolean).join(' · ');
    }

    const place = (p) => [p.address, [p.locality, p.partido].filter(Boolean).join(', ')].filter(Boolean).join(' · ');

    function popupHtml(p) {
      const agency = agencyById.get(p.agencyId);
      return `<div class="popup">
        <strong>${esc(fmtPrice(p))}</strong>${p.aptoCredito ? ' <span class="tag credito">Apto crédito</span>' : ''}
        <div>${esc(p.title)}</div>
        <div class="muted">${esc([p.address, p.locality].filter(Boolean).join(', '))}</div>
        <div class="muted">${esc(agency?.name)}</div>
      </div>`;
    }

    function cardHtml(p) {
      const agency = agencyById.get(p.agencyId);
      const tags = FEATURES.filter((k) => p.features[k]).map((k) => `<span class="tag">${FEATURE_LABELS[k]}</span>`).join('');
      const link = p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">Ver publicación</a>` : '';
      const phone = agency?.phone ? `<a href="tel:${esc(agency.phone.replace(/[^\d+]/g, ''))}">${esc(agency.phone)}</a>` : '';
      const email = agency?.email ? `<a href="mailto:${esc(agency.email)}">${esc(agency.email)}</a>` : '';
      const web = agency?.web ? `<a href="${esc(agency.web)}" target="_blank" rel="noopener">Web</a>` : '';
      return `<li class="card${p.id === selectedId ? ' selected' : ''}" data-id="${p.id}" tabindex="0">
        <div class="thumb type-${p.type}">
          <span class="op ${p.operation}">${p.operation === 'venta' ? 'Venta' : 'Alquiler'}</span>
          ${p.aptoCredito ? '<span class="tag credito">Apto crédito</span>' : ''}
          <span class="type">${esc(typeLabel(p))}</span>
        </div>
        <div class="body">
          <div class="price">${esc(fmtPrice(p))}${p.expenses ? ` <small class="muted">+ $ ${p.expenses.toLocaleString('es-AR')} expensas</small>` : ''}</div>
          <h3>${esc(p.title)}</h3>
          <p class="muted">${esc(place(p))}</p>
          <p class="specs">${specs(p)}</p>
          <div class="tags">${tags}</div>
          <p class="agency"><strong>${esc(agency?.name)}</strong> ${phone} ${email} ${web} ${link}</p>
        </div>
      </li>`;
    }

    function renderAgencies(filtered) {
      const counts = new Map();
      filtered.forEach((p) => counts.set(p.agencyId, (counts.get(p.agencyId) || 0) + 1));
      const total = new Map();
      properties.forEach((p) => total.set(p.agencyId, (total.get(p.agencyId) || 0) + 1));
      document.getElementById('agency-count').textContent = `(${agencies.length})`;
      const active = form.elements.agency.value;
      document.getElementById('agency-list').innerHTML = [...agencies]
        .sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0) || a.name.localeCompare(b.name, 'es'))
        .map((a) => `<li><button type="button" data-agency="${a.id}" class="${a.id === active ? 'active' : ''}">
            <span>${esc(a.name)}</span>
            <span class="muted">${counts.get(a.id) || 0}/${total.get(a.id) || 0}</span>
          </button></li>`).join('');
    }

    function render() {
      const f = readFilters();
      syncUrl(f);
      const filtered = properties.filter((p) => matches(p, f)).sort(SORTS[sortEl.value]);
      const mapped = filtered.filter((p) => p.lat != null && p.lng != null);
      const unmapped = filtered.length - mapped.length;
      countEl.textContent = `${filtered.length} propiedad${filtered.length === 1 ? '' : 'es'}` +
        (unmapped ? ` · ${unmapped} sin ubicación en el mapa` : '');
      cardsEl.innerHTML = filtered.map(cardHtml).join('');
      emptyEl.hidden = filtered.length > 0;
      renderAgencies(filtered);
      map?.setMarkers(mapped, select);
    }

    function select(id, { fromList = false } = {}) {
      selectedId = id;
      cardsEl.querySelectorAll('.card').forEach((c) => c.classList.toggle('selected', c.dataset.id === id));
      if (fromList) map?.focus(id);
      else cardsEl.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    function goToResults() {
      document.getElementById('buscador').scrollIntoView({ behavior: 'smooth' });
    }

    // --- Eventos ---
    form.addEventListener('input', render);
    form.addEventListener('change', render);
    form.addEventListener('reset', () => setTimeout(render));
    sortEl.addEventListener('change', render);

    // Portada: búsqueda y accesos rápidos cargan el filtro y bajan al listado
    document.getElementById('hero-search').addEventListener('submit', (e) => {
      e.preventDefault();
      form.elements.q.value = e.target.elements.q.value.trim();
      render();
      goToResults();
    });
    document.querySelectorAll('[data-quick]').forEach((btn) => btn.addEventListener('click', () => {
      const quick = btn.dataset.quick;
      if (quick === 'aptoCredito') form.elements.aptoCredito.checked = true;
      else if (quick === 'venta' || quick === 'alquiler') form.querySelector(`[name=operation][value=${quick}]`).checked = true;
      else form.elements.type.value = quick;
      render();
      goToResults();
    }));

    cardsEl.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      const card = e.target.closest('.card');
      if (card) select(card.dataset.id, { fromList: true });
    });
    cardsEl.addEventListener('keydown', (e) => {
      const card = e.target.closest('.card');
      if (card && e.key === 'Enter') select(card.dataset.id, { fromList: true });
    });

    document.getElementById('agency-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-agency]');
      if (!btn) return;
      const sel = form.elements.agency;
      sel.value = sel.value === btn.dataset.agency ? '' : btn.dataset.agency;
      render();
    });

    // Vista listado/mapa en pantallas chicas
    document.querySelectorAll('[data-view]').forEach((btn) => btn.addEventListener('click', () => {
      document.body.dataset.view = btn.dataset.view;
      document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b === btn));
      if (map && btn.dataset.view === 'map') {
        map.resize();
        render(); // reencuadra el mapa ahora que tiene tamaño
      }
      goToResults();
    }));
    document.body.dataset.view = 'list';

    const filtersToggle = document.getElementById('filters-toggle');
    filtersToggle.addEventListener('click', () => {
      const open = document.body.classList.toggle('filters-open');
      filtersToggle.setAttribute('aria-expanded', open);
      if (open) goToResults();
    });

    // Revisión de la planilla: abrir la página con #revisar al final de la URL
    if (warnings.length && location.hash === '#revisar') {
      const box = document.createElement('details');
      box.className = 'review';
      box.open = true;
      box.innerHTML = `<summary>${warnings.length} fila${warnings.length === 1 ? '' : 's'} de la planilla con problemas</summary>
        <ul>${warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`;
      cardsEl.before(box);
    }

    // --- Inicio ---
    const params = new URLSearchParams(location.search);
    if (params.has('sort') && SORTS[params.get('sort')]) sortEl.value = params.get('sort');
    params.delete('sort');
    writeFilters(Object.fromEntries(params));

    render();
    createPropertyMap(document.getElementById('map'), popupHtml).then((m) => {
      map = m;
      document.getElementById('map-note').textContent = m.provider === 'google'
        ? '' : 'Mapa: OpenStreetMap. Configurá una API key de Google Maps en js/config.js para usar Google Maps.';
      render();
    }).catch((err) => {
      document.getElementById('map-note').textContent = `${err.message}. El listado sigue funcionando.`;
    });
  }
})();
