// Mapa con dos implementaciones de la misma interfaz:
//   setMarkers(properties, onSelect), focus(id), resize()
// Google Maps si hay API key configurada; si no, Leaflet + OpenStreetMap.
(function () {
  const cfg = window.DIRECTORIO_CONFIG;

  function shortPrice(p) {
    if (p.price == null) return 'Consultar';
    const sym = p.currency === 'USD' ? 'US$' : '$';
    if (p.price >= 1e6) return `${sym}${(p.price / 1e6).toFixed(p.price % 1e6 ? 1 : 0)}M`;
    if (p.price >= 1e3) return `${sym}${Math.round(p.price / 1e3)}k`;
    return `${sym}${p.price}`;
  }

  function markerEl(p) {
    const el = document.createElement('div');
    el.className = 'price-pin' + (p.aptoCredito ? ' credito' : '');
    el.textContent = shortPrice(p);
    return el;
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  function googleMap(container, popupHtml) {
    // Agrupador de marcadores; si no carga, el mapa funciona igual sin agrupar.
    const clustererReady = loadScript('https://unpkg.com/@googlemaps/markerclusterer@2.5.3/dist/index.min.js').catch(() => null);
    return new Promise((resolve, reject) => {
      const cbName = '__initGoogleMap';
      window[cbName] = async () => {
        await clustererReady;
        const map = new google.maps.Map(container, {
          center: cfg.center, zoom: cfg.zoom, mapId: cfg.googleMapId,
          mapTypeControl: false, streetViewControl: false, fullscreenControl: true,
        });
        const info = new google.maps.InfoWindow();
        let markers = new Map();
        const clusterer = window.markerClusterer ? new markerClusterer.MarkerClusterer({ map }) : null;

        resolve({
          provider: 'google',
          setMarkers(props, onSelect) {
            if (clusterer) clusterer.clearMarkers();
            else markers.forEach((m) => (m.map = null));
            markers = new Map();
            const bounds = new google.maps.LatLngBounds();
            props.forEach((p) => {
              const m = new google.maps.marker.AdvancedMarkerElement({
                map: clusterer ? null : map, position: { lat: p.lat, lng: p.lng }, content: markerEl(p), title: p.title,
              });
              m.addListener('click', () => {
                info.setContent(popupHtml(p));
                info.open({ map, anchor: m });
                onSelect(p.id);
              });
              m.__property = p;
              markers.set(p.id, m);
              bounds.extend(m.position);
            });
            if (clusterer) clusterer.addMarkers([...markers.values()]);
            if (props.length) map.fitBounds(bounds, 40);
          },
          focus(id) {
            const m = markers.get(id);
            if (!m) return;
            map.panTo(m.position);
            if (map.getZoom() < 16) map.setZoom(16); // separa el marcador de su grupo
            info.setContent(popupHtml(m.__property));
            info.open({ map, anchor: m });
          },
          resize() {},
        });
      };
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(cfg.googleMapsApiKey)}` +
        `&libraries=marker&loading=async&language=es&region=AR&callback=${cbName}`;
      s.async = true;
      s.onerror = () => reject(new Error('No se pudo cargar Google Maps'));
      document.head.appendChild(s);
    });
  }

  function leafletMap(container, popupHtml) {
    if (typeof L === 'undefined') return Promise.reject(new Error('No se pudo cargar el mapa'));
    const map = L.map(container).setView([cfg.center.lat, cfg.center.lng], cfg.zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    const layer = (L.markerClusterGroup
      ? L.markerClusterGroup({ maxClusterRadius: 40, showCoverageOnHover: false })
      : L.layerGroup()).addTo(map);
    let markers = new Map();

    return Promise.resolve({
      provider: 'leaflet',
      setMarkers(props, onSelect) {
        layer.clearLayers();
        markers = new Map();
        props.forEach((p) => {
          const icon = L.divIcon({ className: '', html: markerEl(p).outerHTML, iconSize: null });
          const m = L.marker([p.lat, p.lng], { icon, title: p.title })
            .bindPopup(popupHtml(p))
            .on('click', () => onSelect(p.id))
            .addTo(layer);
          markers.set(p.id, m);
        });
        if (props.length) map.fitBounds(L.latLngBounds(props.map((p) => [p.lat, p.lng])), { padding: [40, 40], maxZoom: 15 });
      },
      focus(id) {
        const m = markers.get(id);
        if (!m) return;
        if (layer.zoomToShowLayer) layer.zoomToShowLayer(m, () => m.openPopup());
        else { map.panTo(m.getLatLng()); m.openPopup(); }
      },
      resize() { map.invalidateSize(); },
    });
  }

  window.createPropertyMap = function (container, popupHtml) {
    if (cfg.googleMapsApiKey) {
      return googleMap(container, popupHtml).catch((err) => {
        console.warn(err.message + '; usando OpenStreetMap.');
        return leafletMap(container, popupHtml);
      });
    }
    return leafletMap(container, popupHtml);
  };
})();
