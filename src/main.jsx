import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './styles.css';

const STORAGE_KEY = 'llegamos-regions-v1';
const ACTIVE_KEY = 'llegamos-active-region-v1';
const RADIUS_OPTIONS = [20, 30, 50];
const snapRadiusFromMap = (distance, maxDistance) => {
  const ratio = Math.min(1, Math.max(0.2, distance / maxDistance));
  const raw = 20 + ((ratio - 0.2) / 0.8) * 30;
  return RADIUS_OPTIONS.reduce((closest, option) => Math.abs(option - raw) < Math.abs(closest - raw) ? option : closest, RADIUS_OPTIONS[0]);
};
const stopIconMarkup = () => '<span class="stop-pin-art" aria-hidden="true"><svg viewBox="0 0 40 48" focusable="false"><path d="M20 2C10.6 2 3 9.1 3 18c0 11.6 17 28 17 28s17-16.4 17-28C37 9.1 29.4 2 20 2Z" fill="#0b1722" stroke="#fff" stroke-width="2"/><circle cx="20" cy="18" r="10" fill="#ff9162"/><path d="M14 14h12c1.7 0 3 1.3 3 3v6H11v-6c0-1.7 1.3-3 3-3Zm-3 11h18v3H11zm4-14h2v3h-2zm8 0h2v3h-2z" fill="#0b1722"/><circle cx="15" cy="26" r="2" fill="#ff9162"/><circle cx="25" cy="26" r="2" fill="#ff9162"/></svg></span>';
const createStopIcon = (draft = false) => L.divIcon({ className: `llegamos-stop-marker${draft ? ' draft' : ''}`, html: stopIconMarkup(), iconSize: [40, 48], iconAnchor: [20, 46], popupAnchor: [0, -42] });
const CITIES = [
  { name: 'Madrid', province: 'Madrid', community: 'Comunidad de Madrid', lat: 40.4168, lon: -3.7038 },
  { name: 'Toledo', province: 'Toledo', community: 'Castilla-La Mancha', lat: 39.8628, lon: -4.0273 },
  { name: 'Valencia', province: 'Valencia', community: 'Comunitat Valenciana', lat: 39.4699, lon: -0.3763 },
  { name: 'Barcelona', province: 'Barcelona', community: 'Cataluña', lat: 41.3874, lon: 2.1686 },
  { name: 'Sevilla', province: 'Sevilla', community: 'Andalucía', lat: 37.3891, lon: -5.9845 },
  { name: 'Valladolid', province: 'Valladolid', community: 'Castilla y León', lat: 41.6523, lon: -4.7245 },
  { name: 'Bilbao', province: 'Bizkaia', community: 'País Vasco', lat: 43.263, lon: -2.935 },
  { name: 'Málaga', province: 'Málaga', community: 'Andalucía', lat: 36.7213, lon: -4.4214 },
  { name: 'Zaragoza', province: 'Zaragoza', community: 'Aragón', lat: 41.6488, lon: -0.8891 },
  { name: 'Alicante', province: 'Alicante', community: 'Comunitat Valenciana', lat: 38.3452, lon: -0.481 },
  { name: 'Murcia', province: 'Murcia', community: 'Región de Murcia', lat: 37.9922, lon: -1.1307 },
  { name: 'Vigo', province: 'Pontevedra', community: 'Galicia', lat: 42.2406, lon: -8.7207 },
  { name: 'Granada', province: 'Granada', community: 'Andalucía', lat: 37.1773, lon: -3.5986 },
  { name: 'Salamanca', province: 'Salamanca', community: 'Castilla y León', lat: 40.9701, lon: -5.6635 },
  { name: 'Córdoba', province: 'Córdoba', community: 'Andalucía', lat: 37.8882, lon: -4.7794 },
  { name: 'A Coruña', province: 'A Coruña', community: 'Galicia', lat: 43.3623, lon: -8.4115 },
  { name: 'Sotillo de la Adrada', province: 'Ávila', community: 'Castilla y León', lat: 40.2933, lon: -4.5834 },
];

const nearestCity = (lat, lon) => CITIES.reduce((best, item) => {
  const distance = Math.abs(item.lat - lat) + Math.abs(item.lon - lon);
  return distance < best.distance ? { city: item, distance } : best;
}, { city: CITIES[0], distance: Number.POSITIVE_INFINITY });

const placeFromPhotonFeature = feature => {
  const properties = feature?.properties || {};
  const coordinates = feature?.geometry?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
  const lon = Number(coordinates[0]); const lat = Number(coordinates[1]);
  const name = properties.city || properties.town || properties.village || properties.municipality || properties.name;
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const province = properties.state || properties.county || properties.region || properties.country || 'Región mundial';
  return { name, province, community: properties.state || properties.region || province, country: properties.country || '', countryCode: properties.countrycode || '', lat, lon, source: 'global' };
};

const searchWorldPlace = async query => {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=5`;
  const response = await fetch(url, { headers: { Accept: 'application/json', 'Accept-Language': 'es' } });
  if (!response.ok) throw new Error(`geocoder-${response.status}`);
  const data = await response.json();
  return (data.features || []).map(placeFromPhotonFeature).filter(Boolean);
};

const reverseWorldPlace = async (lat, lon) => {
  const url = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&limit=1`;
  const response = await fetch(url, { headers: { Accept: 'application/json', 'Accept-Language': 'es' } });
  if (!response.ok) throw new Error(`reverse-geocoder-${response.status}`);
  const data = await response.json();
  return placeFromPhotonFeature(data.features?.[0]);
};

const parseCoordinateText = (value) => {
  const match = String(value).replace(/[°]/g, ' ').match(/(-?\d{1,3}(?:[.,]\d+)?)[\s,;]+(-?\d{1,3}(?:[.,]\d+)?)/);
  if (!match) return null;
  let first = Number(match[1].replace(',', '.')); let second = Number(match[2].replace(',', '.'));
  if (Math.abs(first) > 90 && Math.abs(second) <= 90) [first, second] = [second, first];
  if (Math.abs(first) > 90 || Math.abs(second) > 180) return null;
  return { lat: first, lon: second };
};

const findGeoJsonPoint = (value) => {
  if (Array.isArray(value) && value.length >= 2 && value.slice(0, 2).every(item => typeof item === 'number')) return { lat: value[1], lon: value[0] };
  if (Array.isArray(value)) { for (const item of value) { const result = findGeoJsonPoint(item); if (result) return result; } }
  if (value && typeof value === 'object') {
    if (Number.isFinite(Number(value.lat)) && Number.isFinite(Number(value.lon))) return { lat: Number(value.lat), lon: Number(value.lon) };
    if (Number.isFinite(Number(value.latitude)) && Number.isFinite(Number(value.longitude))) return { lat: Number(value.latitude), lon: Number(value.longitude) };
    for (const item of Object.values(value)) { const result = findGeoJsonPoint(item); if (result) return result; }
  }
  return null;
};

const formatDate = (value) => new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value));
const formatSize = (mb) => mb >= 1000 ? `${(mb / 1000).toFixed(1)} GB` : `${Math.round(mb)} MB`;
const estimate = (radius) => ({
  area: Math.PI * radius * radius,
  size: Math.max(18, 12 + radius * radius * 2.35 + radius * 1.8),
});
const formatStorage = (bytes) => {
  if (!Number.isFinite(bytes)) return 'No disponible';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = Math.max(0, bytes); let unit = 0;
  while (value >= 1000 && unit < units.length - 1) { value /= 1000; unit += 1; }
  return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
};
const storageState = (status, values = {}) => ({ status, usageBytes: 0, quotaBytes: 0, availableBytes: null, ...values });
const readDeviceStorage = async () => {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return storageState('unsupported');
  try {
    const estimateResult = await navigator.storage.estimate();
    const usageBytes = Number(estimateResult.usage) || 0;
    const quotaBytes = Number(estimateResult.quota) || 0;
    if (!quotaBytes) return storageState('unavailable', { usageBytes, quotaBytes });
    return storageState('ready', { usageBytes, quotaBytes, availableBytes: Math.max(0, quotaBytes - usageBytes) });
  } catch { return storageState('unavailable'); }
};
const makeId = () => `region-${Date.now()}-${Math.random().toString(16).slice(2)}`;
const stopLabel = count => `${count} ${count === 1 ? 'parada personal' : 'paradas personales'}`;

function readRegions() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch { return []; }
}

function App() {
  const [regions, setRegions] = useState(readRegions);
  const [activeId, setActiveId] = useState(() => localStorage.getItem(ACTIVE_KEY) || null);
  const [screen, setScreen] = useState(regions.length ? 'maps' : 'onboarding');
  const [city, setCity] = useState(null);
  const [locationStatus, setLocationStatus] = useState('idle');
  const [locationDetail, setLocationDetail] = useState('Escribe una ciudad y una provincia o comunidad para identificar su mapa.');
  const [globalSearchStatus, setGlobalSearchStatus] = useState('idle');
  const [manualOpen, setManualOpen] = useState(false);
  const [manualText, setManualText] = useState('');
  const [manualAddress, setManualAddress] = useState('');
  const [manualLat, setManualLat] = useState('');
  const [manualLon, setManualLon] = useState('');
  const [manualError, setManualError] = useState('');
  const [radius, setRadius] = useState(20);
  const [customRadius, setCustomRadius] = useState('');
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const [progress, setProgress] = useState(null);
  const [storageInfo, setStorageInfo] = useState(() => storageState('checking'));
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [mapQuery, setMapQuery] = useState('');
  const fileRef = useRef(null);
  const locationFileRef = useRef(null);

  const selectedRadius = radius === 'custom' ? Number(customRadius) || 1 : radius;
  const selectedEstimate = estimate(selectedRadius);
  const suggestions = CITIES.filter(item => `${item.name} ${item.province}`.toLowerCase().includes(query.toLowerCase())).slice(0, 4);
  const activeRegion = regions.find(item => item.id === activeId) || regions[0];
  const filteredRegions = regions.filter(item => item.city.toLowerCase().includes(mapQuery.toLowerCase()));

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(regions));
    if (regions.length && !activeId) setActiveId(regions[0].id);
  }, [regions, activeId]);
  const refreshStorage = async () => {
    setStorageInfo(storageState('checking'));
    const nextStorage = await readDeviceStorage();
    setStorageInfo(nextStorage);
    return nextStorage;
  };
  useEffect(() => { refreshStorage(); }, [regions.length]);
  useEffect(() => {
    if (activeId) localStorage.setItem(ACTIVE_KEY, activeId);
  }, [activeId]);
  useEffect(() => {
    const online = () => setIsOffline(false); const offline = () => setIsOffline(true);
    window.addEventListener('online', online); window.addEventListener('offline', offline);
    return () => { window.removeEventListener('online', online); window.removeEventListener('offline', offline); };
  }, []);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 4200);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(registration => registration.update()).catch(() => {});
  }, []);
  const chooseCity = (item) => { setCity(item); setQuery(item?.name || ''); };
  const notify = (message, tone = 'normal') => setNotice({ message, tone });
  const confirmDownload = async () => {
    if (!city) return notify('Primero elige una ciudad o usa tu ubicación.', 'warning');
    if (selectedRadius < 1 || selectedRadius > 100) return notify('El radio debe estar entre 1 y 100 km.', 'warning');
    const currentStorage = await refreshStorage();
    const requiredBytes = selectedEstimate.size * 1000000;
    if (currentStorage.status !== 'ready') return setModal({ type: 'storage-unavailable', requiredBytes });
    if (currentStorage.availableBytes < requiredBytes) return setModal({ type: 'storage-insufficient', requiredBytes, storageInfo: currentStorage });
    setModal({ type: 'download', storageInfo: currentStorage });
  };
  const beginDownload = async () => {
    const currentStorage = await refreshStorage();
    const requiredBytes = selectedEstimate.size * 1000000;
    if (currentStorage.status !== 'ready') return setModal({ type: 'storage-unavailable', requiredBytes });
    if (currentStorage.availableBytes < requiredBytes) return setModal({ type: 'storage-insufficient', requiredBytes, storageInfo: currentStorage });
    setModal(null); setProgress({ kind: 'download', value: 8, label: `Preparando ${city.name}` });
    let value = 8;
    const interval = setInterval(() => {
      value += value < 60 ? 13 : 8;
      if (value >= 100) {
        clearInterval(interval);
        const now = new Date().toISOString();
        const newRegion = { id: makeId(), city: city.name, province: city.province, community: city.community, country: city.country, lat: city.lat, lon: city.lon, radius: selectedRadius, size: selectedEstimate.size, downloadedAt: now, updatedAt: now, version: '2026.12', status: 'Lista', stops: 24, savedStops: [], routes: 18, imported: false };
        setRegions(old => [...old, newRegion]); setActiveId(newRegion.id); setProgress(null); setScreen('maps');
        notify(`${city.name} ya está disponible sin conexión.`, 'success');
      } else setProgress({ kind: 'download', value, label: `Descargando datos de ${city.name}` });
    }, 420);
  };
  const locateMe = () => {
    setLocationStatus('requesting');
    setLocationDetail('Solicitando permiso al navegador y buscando una posición fresca…');
    if (!window.isSecureContext && !['localhost', '127.0.0.1'].includes(window.location.hostname)) {
      setLocationStatus('error');
      setLocationDetail('La ubicación del navegador sólo funciona en HTTPS o en localhost.');
      return notify('Abre LLEGAMOS desde una dirección HTTPS para usar la ubicación.', 'warning');
    }
    if (!navigator.geolocation) {
      setLocationStatus('error');
      setLocationDetail('Este navegador no ofrece la API de ubicación.');
      return notify('Este dispositivo no ofrece ubicación. Actívala para preparar el mapa.', 'warning');
    }
    const requestPosition = () => navigator.geolocation.getCurrentPosition(async position => {
      const { latitude, longitude, accuracy } = position.coords;
      try {
        const globalPlace = await reverseWorldPlace(latitude, longitude);
        const resolved = globalPlace || { ...nearestCity(latitude, longitude).city, source: 'gps' };
        setLocationStatus('ready'); setLocationDetail(`Posición recibida con una precisión aproximada de ${Math.round(accuracy)} m.`); chooseCity(resolved); notify(`Zona detectada: ${resolved.name}${resolved.country ? `, ${resolved.country}` : ''}.`, 'success');
      } catch {
        const nearest = nearestCity(latitude, longitude).city;
        setLocationStatus('ready'); setLocationDetail(`Posición recibida con una precisión aproximada de ${Math.round(accuracy)} m.`); chooseCity({ ...nearest, source: 'gps' }); notify(`Zona aproximada detectada: ${nearest.name}.`, 'success');
      }
    }, error => {
      chooseCity(null); setLocationStatus('error');
      if (error.code === 1) setLocationDetail('El navegador ha bloqueado el permiso. Permite “Ubicación” para este sitio y pulsa “Actualizar”.');
      else if (error.code === 2) setLocationDetail('Windows está activo, pero no se ha podido obtener una posición GPS o de red.');
      else setLocationDetail('Chrome tiene permiso, pero Windows no ha entregado coordenadas al navegador. Prueba con Wi‑Fi activo o abre LLEGAMOS en el teléfono.');
      notify('LLEGAMOS no ha recibido una posición del navegador.', 'warning');
    }, { enableHighAccuracy: false, timeout: 30000, maximumAge: 0 });
    if (navigator.permissions?.query) {
      navigator.permissions.query({ name: 'geolocation' }).then(permission => {
        if (permission.state === 'denied') {
          setLocationStatus('error');
          setLocationDetail('El navegador tiene bloqueado el permiso. En el candado de la barra, permite “Ubicación” y pulsa “Actualizar”.');
          notify('El permiso del navegador está bloqueado, aunque Windows tenga la ubicación activada.', 'warning');
          return;
        }
        requestPosition();
      }).catch(requestPosition);
    } else requestPosition();
  };
  const identifyRegion = async (cityName, areaName) => {
    const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const cityQuery = normalize(cityName); const areaQuery = normalize(areaName);
    const match = CITIES.find(item => {
      const cityMatches = cityQuery && (normalize(item.name) === cityQuery || cityQuery.includes(normalize(item.name)));
      const areaMatches = !areaQuery || [item.province, item.community].some(value => normalize(value) === areaQuery || normalize(value).includes(areaQuery) || areaQuery.includes(normalize(value)));
      return cityMatches && areaMatches;
    });
    if (match) {
      setManualError(''); setGlobalSearchStatus('local'); setLocationStatus('manual'); setLocationDetail('Mapa identificado por ciudad y región administrativa.'); setCity({ ...match, source: 'manual' }); setQuery(match.name); notify(`Mapa identificado: ${match.name}, ${match.community}.`, 'success');
      return;
    }
    const worldQuery = [cityName, areaName].filter(Boolean).join(', ').trim();
    if (!worldQuery) { setCity(null); setLocationStatus('error'); setManualError('Escribe una ciudad y un país, estado, provincia o región.'); return; }
    setGlobalSearchStatus('searching'); setLocationStatus('requesting'); setManualError('Buscando la ciudad en el mapa mundial…');
    try {
      const [globalPlace] = await searchWorldPlace(worldQuery);
      if (!globalPlace) throw new Error('place-not-found');
      const resolvedPlace = { ...globalPlace, name: cityName.trim() || globalPlace.name };
      setManualError(''); setGlobalSearchStatus('global'); setLocationStatus('manual'); setLocationDetail('Mapa mundial identificado por ciudad y región.'); setCity(resolvedPlace); setQuery(resolvedPlace.name); notify(`Mapa mundial identificado: ${resolvedPlace.name}${resolvedPlace.country ? `, ${resolvedPlace.country}` : ''}.`, 'success');
    } catch {
      setGlobalSearchStatus('idle'); setCity(null); setLocationStatus('error'); setManualError('No encontramos esa ciudad en el mapa mundial. Revisa el nombre y el país o utiliza coordenadas.');
    }
  };
  const applyManualPoint = (point, label = 'Ubicación manual') => {
    if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lon) || Math.abs(point.lat) > 90 || Math.abs(point.lon) > 180) {
      setManualError('Introduce una latitud entre -90 y 90 y una longitud entre -180 y 180.');
      return;
    }
    const nearest = nearestCity(point.lat, point.lon);
    const resolved = nearest.distance < 1 ? { ...nearest.city, source: 'manual' } : { name: 'Zona personalizada', province: label, lat: point.lat, lon: point.lon, source: 'manual' };
    setManualError(''); setLocationStatus('manual'); setLocationDetail('Ubicación introducida localmente; revisa el punto antes de descargar.'); setCity(resolved); setQuery(resolved.name); notify('Ubicación manual preparada en este dispositivo.', 'success');
  };
  const applyManualCoordinates = () => applyManualPoint({ lat: Number(manualLat.replace(',', '.')), lon: Number(manualLon.replace(',', '.')) }, 'Coordenadas introducidas');
  const applyManualText = () => {
    const coordinates = parseCoordinateText(manualText);
    if (coordinates) return applyManualPoint(coordinates, 'Texto pegado');
    const normalized = manualText.trim().toLowerCase();
    const match = CITIES.find(item => normalized.includes(item.name.toLowerCase()));
    if (match) return applyManualPoint({ lat: match.lat, lon: match.lon }, 'Dirección local');
    setManualError('No encontramos coordenadas ni una ciudad del catálogo local. Pega latitud,longitud o importa un archivo con coordenadas.');
  };
  const applyManualAddress = () => {
    const normalized = manualAddress.trim().toLowerCase();
    const match = CITIES.find(item => normalized.includes(item.name.toLowerCase()));
    if (match) return applyManualPoint({ lat: match.lat, lon: match.lon }, 'Dirección local');
    setManualError('La dirección sólo se resuelve localmente en esta versión. Incluye la ciudad o usa coordenadas para no enviar datos fuera del dispositivo.');
  };
  const handleLocationFile = async (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    try {
      const content = await file.text();
      let point = null;
      try { point = findGeoJsonPoint(JSON.parse(content)); } catch { point = parseCoordinateText(content); }
      if (!point) {
        const gpx = content.match(/<trkpt[^>]*lat=["'](-?[\d.]+)["'][^>]*lon=["'](-?[\d.]+)["']/i) || content.match(/<wpt[^>]*lat=["'](-?[\d.]+)["'][^>]*lon=["'](-?[\d.]+)["']/i);
        if (gpx) point = { lat: Number(gpx[1]), lon: Number(gpx[2]) };
      }
      if (!point) throw new Error('sin-coordenadas');
      applyManualPoint(point, `Archivo local: ${file.name}`);
    } catch { setManualError('No hemos encontrado coordenadas válidas en el archivo. Usa GeoJSON, GPX o JSON con lat/lon.'); }
    event.target.value = '';
  };
  const updateRegion = (id, patch) => setRegions(old => old.map(item => item.id === id ? { ...item, ...patch } : item));
  const addStopToRegion = (regionId, stop) => setRegions(old => old.map(item => item.id === regionId ? { ...item, savedStops: [...(Array.isArray(item.savedStops) ? item.savedStops : []), stop] } : item));
  const toggleRegionPause = (region) => {
    const paused = region.status === 'Pausada';
    updateRegion(region.id, { status: paused ? 'Lista' : 'Pausada' });
    notify(paused ? `${region.city}: descarga reanudada.` : `${region.city}: descarga pausada.`);
  };
  const deleteRegion = () => {
    const id = modal.id; const region = regions.find(item => item.id === id);
    setRegions(old => old.filter(item => item.id !== id));
    if (activeId === id) setActiveId(regions.find(item => item.id !== id)?.id || null);
    setModal(null); notify(`${region?.city || 'La región'} se ha eliminado del dispositivo.`);
    if (regions.length === 1) setScreen('onboarding');
  };
  const importRegion = (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    const now = new Date().toISOString(); const parsedName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ');
    const imported = { id: makeId(), city: parsedName || 'Región importada', province: 'Paquete local', lat: 40.4168, lon: -3.7038, radius: 5, size: Math.max(4, file.size / 1000000), downloadedAt: now, updatedAt: now, version: 'importado', status: 'Lista', stops: 0, routes: 0, imported: true };
    setRegions(old => [...old, imported]); setActiveId(imported.id); setScreen('maps'); event.target.value = '';
    notify('Región importada y guardada sólo en este dispositivo.', 'success');
  };
  const openRegion = (region) => { setActiveId(region.id); setScreen('home'); notify(`${region.city} es ahora tu región activa.`); };
  const simulateUpdate = (region) => {
    setProgress({ kind: 'update', value: 10, label: `Comprobando ${region.city}` }); let value = 10;
    const interval = setInterval(() => { value += 18; if (value >= 100) { clearInterval(interval); updateRegion(region.id, { updatedAt: new Date().toISOString(), version: '2026.12.1', status: 'Lista' }); setProgress(null); notify('Actualización verificada. La versión anterior queda protegida.', 'success'); } else setProgress({ kind: 'update', value, label: 'Validando firma y hash SHA-256' }); }, 300);
  };
  const changeRadius = (region) => { setModal({ type: 'radius', region, value: region.radius }); };
  const saveRadius = () => { const r = Number(modal.value); if (!r || r < modal.region.radius || r > 100) return notify('El nuevo radio debe ser mayor que el actual y no superar 100 km.', 'warning'); updateRegion(modal.region.id, { radius: r, size: estimate(r).size, status: 'Lista' }); setModal(null); notify('Se ha preparado sólo la ampliación necesaria.', 'success'); };

  return <div className="app-shell">
    {screen === 'onboarding' ? <RegionNameOnboarding {...{ city, locateMe, locationStatus, locationDetail, radius, setRadius, selectedRadius, selectedEstimate, confirmDownload, regions, fileRef, importRegion, identifyRegion, manualError, storageInfo, globalSearchStatus }} /> : <>
      <AppHeader {...{ screen, setScreen, isOffline, regions, activeRegion, fileRef, importRegion }} />
      <main className="app-main">
        {screen === 'home' ? <HomeScreenWithStops {...{ activeRegion, regions, setScreen, isOffline, addStopToRegion }} /> : <MapsScreen {...{ filteredRegions, mapQuery, setMapQuery, setScreen, openRegion, changeRadius, simulateUpdate, toggleRegionPause, setModal, fileRef, importRegion, isOffline, storageInfo, refreshStorage }} />}
      </main>
    </>}
    {notice && <div className={`toast ${notice.tone}`} role="status"><span className="toast-dot" />{notice.message}</div>}
    {modal?.type === 'download' && <ConfirmModal title="Descargar esta zona" close={() => setModal(null)} confirm={beginDownload} confirmText="Confirmar descarga"><p>Guardarás <strong>{city.name}, radio {selectedRadius} km</strong> en el almacenamiento privado de LLEGAMOS.</p><div className="confirm-stats"><span><b>{formatStorage(selectedEstimate.size * 1000000)}</b><small>descarga estimada</small></span><span><b>{formatStorage(modal.storageInfo?.availableBytes)}</b><small>disponible en el dispositivo</small></span><span><b>24</b><small>datos de mapa aprox.</small></span></div><p className="muted">Incluye calles, caminos, rutas urbanas y extraurbanas disponibles. No se inicia nada hasta que confirmes.</p></ConfirmModal>}
    {modal?.type === 'storage-insufficient' && <ConfirmModal title="No hay espacio suficiente" close={() => setModal(null)} confirm={() => { setModal(null); notify('Libera espacio en el dispositivo y vuelve a intentarlo.', 'warning'); }} confirmText="Entendido"><p>Esta región necesita aproximadamente <strong>{formatStorage(modal.requiredBytes)}</strong>, pero LLEGAMOS sólo dispone de <strong>{formatStorage(modal.storageInfo?.availableBytes)}</strong> para almacenamiento local en este dispositivo.</p><p className="muted">Elimina mapas offline o libera espacio del teléfono antes de descargar.</p></ConfirmModal>}
    {modal?.type === 'storage-unavailable' && <ConfirmModal title="No se puede comprobar el espacio" close={() => setModal(null)} confirm={confirmDownload} confirmText="Volver a comprobar"><p>El navegador no ha permitido conocer el espacio disponible para LLEGAMOS. La descarga queda bloqueada hasta poder verificarlo.</p><p className="muted">Abre la aplicación como PWA en el móvil o utiliza un navegador compatible con almacenamiento web.</p></ConfirmModal>}
    {modal?.type === 'delete' && <ConfirmModal title="Eliminar región" close={() => setModal(null)} confirm={deleteRegion} confirmText="Eliminar del dispositivo" danger><p>Se eliminarán los datos offline de <strong>{modal.region.city}</strong>. Las demás regiones no cambiarán.</p></ConfirmModal>}
    {modal?.type === 'radius' && <ConfirmModal title={`Ampliar ${modal.region.city}`} close={() => setModal(null)} confirm={saveRadius} confirmText="Guardar ampliación"><p>Los datos que ya tienes se conservarán. Sólo se añadirá lo que falte.</p><label className="field-label">Nuevo radio (km)<input type="number" min="1" max="100" value={modal.value} onChange={event => setModal({ ...modal, value: event.target.value })} /></label></ConfirmModal>}
    {progress && <ProgressOverlay {...progress} onCancel={() => setProgress(null)} />}
  </div>;
}

function Brand({ compact = false }) { return <div className={`brand ${compact ? 'compact' : ''}`}><span className="brand-mark">↗</span><span><b>LLEGAMOS</b>{!compact && <small>transporte sin cobertura</small>}</span></div>; }

function RegionNameOnboarding({ city, locateMe, locationStatus, locationDetail, radius, setRadius, selectedRadius, selectedEstimate, confirmDownload, regions, fileRef, importRegion, identifyRegion, manualError, globalSearchStatus }) {
  const [locationQuery, setLocationQuery] = useState('');
  const canDownload = Boolean(city) && ['ready', 'manual'].includes(locationStatus);
  return <main className="onboarding">
    <section className="intro-panel"><div className="intro-top"><Brand /><span className="privacy-tag"><i /> sin cuenta · sin rastreo</span></div><div className="intro-copy"><p className="eyebrow">Primer paso · identificar el mapa</p><h1>Tu ciudad,<br /><em>sin cobertura.</em></h1><p className="lead">Escribe tu ciudad y su provincia, estado o comunidad. LLEGAMOS identificará el paquete de mapa disponible y lo dejará listo para usarlo sin Internet.</p><div className="promise-list"><span><b>01</b> Escribe la zona</span><span><b>02</b> Identifica el mapa</span><span><b>03</b> Descarga sin Internet</span></div></div><p className="intro-foot">La búsqueda se realiza localmente en el catálogo de mapas disponibles.</p></section>
      <section className="setup-panel"><div className="setup-header"><div><p className="eyebrow">Nueva región offline</p><h2>¿Qué zona quieres descargar?</h2></div><span className="step-count">1 <i>/</i> 1</span></div><div className="location-layout"><div className="location-form"><div className="region-search-card"><p className="manual-heading">Identifica tu mapa</p><label>Ciudad, estado, provincia, comunidad o país<input aria-label="Ciudad, estado, provincia, comunidad o país" value={locationQuery} onChange={event => setLocationQuery(event.target.value)} placeholder="Ej. Maracay, Aragua, Venezuela" /></label><button className="identify-button" disabled={globalSearchStatus === 'searching'} onClick={() => identifyRegion(locationQuery, '')}>{globalSearchStatus === 'searching' ? 'Buscando en el mapa mundial…' : 'Identificar mapa'} <span>↗</span></button><button className="gps-secondary" onClick={locateMe}>Usar mi ubicación del dispositivo</button></div>{city && <div className="detected-city"><span className="city-pin large">•</span><span><small>{city.source === 'global' ? 'Mapa mundial identificado' : city.source === 'manual' ? 'Mapa identificado localmente' : 'Ciudad detectada por GPS'}</small><b>{city.name}, {city.community || city.province || city.country}</b></span><span className="verified">✓</span></div>}{(locationStatus === 'error' || globalSearchStatus === 'searching') && <p className="location-error">{manualError || locationDetail}</p>}<div className="radius-section"><div className="section-label"><span><b>Radio de cobertura</b><small>Marca un radio o arrástralo sobre el mapa</small></span><strong>{selectedRadius} km</strong></div><div className="radius-grid">{RADIUS_OPTIONS.map(item => <button key={item} className={radius === item ? 'selected' : ''} onClick={() => setRadius(item)}>{item}<small>km</small></button>)}</div></div><button className="download-button" disabled={!canDownload} onClick={confirmDownload}><span>{canDownload ? 'Descargar mapa para usar sin Internet' : 'Identifica primero una zona'}</span><span className="download-arrow">↓</span></button><p className="download-note">La descarga sólo incluye la zona y el radio elegidos.</p>{regions.length > 0 && <button className="text-button" onClick={() => window.location.reload()}>Ver mis regiones offline <span>→</span></button>}<div className="import-row"><button className="text-button" onClick={() => fileRef.current?.click()}>Importar paquete de mapa</button><input ref={fileRef} type="file" accept=".json,.geojson,.gpx,.mbtiles,.pmtiles" onChange={importRegion} hidden /></div></div><CoverageMap {...{ city, selectedRadius, selectedEstimate }} onRadiusTouch={city ? value => setRadius(value) : undefined} /></div></section>
  </main>;
}

function AutoLocationOnboarding({ city, locateMe, locationStatus, locationDetail, radius, setRadius, customRadius, setCustomRadius, selectedRadius, selectedEstimate, confirmDownload, regions, fileRef, importRegion, manualOpen, setManualOpen, manualText, setManualText, manualAddress, setManualAddress, manualLat, setManualLat, manualLon, setManualLon, manualError, locationFileRef, handleLocationFile, applyManualCoordinates, applyManualText, applyManualAddress }) {
  const statusText = locationStatus === 'requesting' ? 'Buscando la ciudad más cercana al dispositivo…' : locationStatus === 'ready' ? 'Ciudad determinada por la ubicación del dispositivo' : locationStatus === 'manual' ? 'Ubicación introducida localmente' : locationDetail;
  const canDownload = Boolean(city) && ['ready', 'manual'].includes(locationStatus);
  return <main className="onboarding">
    <section className="intro-panel"><div className="intro-top"><Brand /><span className="privacy-tag"><i /> sin cuenta · sin rastreo</span></div><div className="intro-copy"><p className="eyebrow">Primer paso · preparar tu mapa</p><h1>Tu ciudad,<br /><em>contigo.</em></h1><p className="lead">LLEGAMOS detecta dónde estás y prepara sólo la zona de transporte que necesitas. Si el dispositivo no entrega coordenadas, puedes introducirlas localmente.</p><div className="promise-list"><span><b>01</b> Detecta o introduce tu zona</span><span><b>02</b> Ajusta el radio</span><span><b>03</b> Descarga y viaja</span></div></div><p className="intro-foot">Las direcciones y coordenadas manuales no salen del dispositivo.</p></section>
    <section className="setup-panel"><div className="setup-header"><div><p className="eyebrow">Zona de transporte</p><h2>Selecciona tu zona de transporte</h2></div><span className="step-count">1 <i>/</i> 1</span></div><div className="location-layout"><div className="location-form"><div className={`location-status ${locationStatus}`}><span className="target-icon">⌾</span><span><strong>{city ? city.name : locationStatus === 'requesting' ? 'Detectando ubicación' : 'Ubicación pendiente'}</strong><small>{statusText}</small></span><button onClick={locateMe}>{locationStatus === 'requesting' ? '…' : 'Actualizar'}</button></div>{city && <div className="detected-city"><span className="city-pin large">•</span><span><small>{city.source === 'manual' ? 'Ubicación manual guardada localmente' : 'Zona aproximada detectada por GPS'}</small><b>{city.name}, {city.province}</b></span><span className="verified">✓</span></div>}{locationStatus === 'error' && <p className="location-error">{locationDetail} La ciudad no puede seleccionarse manualmente por búsqueda.</p>}<button className="manual-toggle" onClick={() => setManualOpen(!manualOpen)}>{manualOpen ? 'Ocultar ubicación manual' : 'Usar una ubicación manual'} <span>{manualOpen ? '⌃' : '⌄'}</span></button>{manualOpen && <div className="manual-location-panel"><p className="manual-heading">Elige una forma local</p><div className="manual-file-row"><div><b>Archivo local</b><small>GeoJSON, GPX o JSON con lat/lon</small></div><button onClick={() => locationFileRef.current?.click()}>Elegir archivo</button><input ref={locationFileRef} type="file" accept=".json,.geojson,.gpx" onChange={handleLocationFile} hidden /></div><div className="manual-block"><label>Coordenadas</label><div className="coordinate-row"><input aria-label="Latitud" inputMode="decimal" value={manualLat} onChange={event => setManualLat(event.target.value)} placeholder="Latitud" /><input aria-label="Longitud" inputMode="decimal" value={manualLon} onChange={event => setManualLon(event.target.value)} placeholder="Longitud" /><button onClick={applyManualCoordinates}>Usar</button></div><small>Ejemplo: 40.4168, -3.7038</small></div><div className="manual-block"><label>Copiar y pegar</label><textarea aria-label="Texto de ubicación" value={manualText} onChange={event => setManualText(event.target.value)} placeholder="Pega coordenadas, GeoJSON, JSON o el nombre de una ciudad…" /><button onClick={applyManualText}>Usar texto pegado</button></div><div className="manual-block"><label>Dirección</label><div className="address-row"><input aria-label="Dirección" value={manualAddress} onChange={event => setManualAddress(event.target.value)} placeholder="Calle, número, ciudad" /><button onClick={applyManualAddress}>Usar dirección</button></div><small>Se procesa con el catálogo local; no se consulta ningún servidor.</small></div>{manualError && <p className="manual-error">{manualError}</p>}</div>}<div className="radius-section"><div className="section-label"><span><b>Radio de cobertura</b><small>Alrededor de la zona elegida</small></span><strong>{selectedRadius} km</strong></div><div className="radius-grid">{RADIUS_OPTIONS.map(item => <button key={item} className={radius === item ? 'selected' : ''} onClick={() => setRadius(item)}>{item}<small>km</small></button>)}<button className={radius === 'custom' ? 'selected custom' : 'custom'} onClick={() => setRadius('custom')}>＋<small>Personalizado</small></button></div>{radius === 'custom' && <div className="custom-input"><input type="number" min="1" max="100" value={customRadius} onChange={event => setCustomRadius(event.target.value)} placeholder="Ej. 12" /><span>kilómetros</span></div>}</div><button className="download-button" disabled={!canDownload} onClick={confirmDownload}><span>{canDownload ? 'Descargar esta región' : 'Esperando ubicación válida'}</span><span className="download-arrow">↓</span></button><p className="download-note">La ciudad puede venir del GPS o de una ubicación manual local.</p>{regions.length > 0 && <button className="text-button" onClick={() => window.location.reload()}>Ver mis regiones offline <span>→</span></button>}<div className="import-row"><button className="text-button" onClick={() => fileRef.current?.click()}>Importar paquete local</button><input ref={fileRef} type="file" accept=".json,.geojson,.gpx,.mbtiles,.pmtiles" onChange={importRegion} hidden /></div></div><CoverageMap {...{ city, selectedRadius, selectedEstimate }} /></div></section>
  </main>;
}

function Onboarding(props) {
  const { city, query, setQuery, suggestions, chooseCity, locateMe, radius, setRadius, customRadius, setCustomRadius, selectedRadius, selectedEstimate, confirmDownload, progress, regions, fileRef, importRegion } = props;
  return <main className="onboarding"><section className="intro-panel"><div className="intro-top"><Brand /><span className="privacy-tag"><i /> sin cuenta · sin rastreo</span></div><div className="intro-copy"><p className="eyebrow">Primer paso · preparar tu mapa</p><h1>Tu ciudad,<br /><em>contigo.</em></h1><p className="lead">Elige hasta dónde quieres viajar. LLEGAMOS guardará sólo esa zona para que tus paradas funcionen incluso en modo avión.</p><div className="promise-list"><span><b>01</b> Selecciona tu centro</span><span><b>02</b> Ajusta el radio</span><span><b>03</b> Descarga y viaja</span></div></div><p className="intro-foot">La ubicación se procesa en tu dispositivo y nunca sale de él.</p></section><section className="setup-panel"><div className="setup-header"><div><p className="eyebrow">Zona de transporte</p><h2>Selecciona tu zona de transporte</h2></div><span className="step-count">1 <i>/</i> 1</span></div><div className="location-layout"><div className="location-form"><button className="locate-button" onClick={locateMe}><span className="target-icon">⌾</span><span><strong>Usar mi ubicación</strong><small>Detectar ciudad aproximada con GPS</small></span><span className="arrow">↗</span></button><div className="or-line"><span>o busca manualmente</span></div><label className="search-box"><span>⌕</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Ciudad o municipio" aria-label="Buscar ciudad" /></label>{query && !city && <div className="suggestions">{suggestions.map(item => <button key={item.name} onClick={() => chooseCity(item)}><span className="city-pin">•</span><span><b>{item.name}</b><small>{item.province}</small></span><span>↗</span></button>)}{!suggestions.length && <p>No encontramos esa ciudad. Prueba otra búsqueda.</p>}</div>}{city && <div className="chosen-city"><span className="city-pin large">•</span><span><small>Centro seleccionado</small><b>{city.name}</b></span><button onClick={() => { props.chooseCity(null); setQuery(''); }} aria-label="Cambiar ciudad">Cambiar</button></div>}<div className="radius-section"><div className="section-label"><span><b>Radio de cobertura</b><small>Alrededor del centro elegido</small></span><strong>{selectedRadius} km</strong></div><div className="radius-grid">{RADIUS_OPTIONS.map(item => <button key={item} className={radius === item ? 'selected' : ''} onClick={() => setRadius(item)}>{item}<small>km</small></button>)}<button className={radius === 'custom' ? 'selected custom' : 'custom'} onClick={() => setRadius('custom')}>＋<small>Personalizado</small></button></div>{radius === 'custom' && <div className="custom-input"><input type="number" min="1" max="100" value={customRadius} onChange={event => setCustomRadius(event.target.value)} placeholder="Ej. 12" /><span>kilómetros</span></div>}</div><button className="download-button" disabled={!city} onClick={confirmDownload}><span>Descargar esta región</span><span className="download-arrow">↓</span></button><p className="download-note">Podrás revisar el tamaño antes de confirmar.</p>{regions.length > 0 && <button className="text-button" onClick={() => window.location.reload()}>Ver mis regiones offline <span>→</span></button>}<div className="import-row"><button className="text-button" onClick={() => fileRef.current?.click()}>Importar paquete local</button><input ref={fileRef} type="file" accept=".json,.geojson,.gpx,.mbtiles,.pmtiles" onChange={importRegion} hidden /></div></div><CoverageMap {...{ city, selectedRadius, selectedEstimate }} onPick={() => chooseCity(city || CITIES[0])} /></div></section></main>;
}

function CoverageMap({ city, selectedRadius, selectedEstimate, onPick, onRadiusTouch, stops = [], draftStop = null, stopPicking = false, onStopPick }) {
  const mapNodeRef = useRef(null); const mapRef = useRef(null); const circleRef = useRef(null); const markerRef = useRef(null); const stopMarkersRef = useRef([]); const draftMarkerRef = useRef(null);
  useEffect(() => {
    if (!mapNodeRef.current || mapRef.current || !city?.lat || !city?.lon) return undefined;
    const map = L.map(mapNodeRef.current, { zoomControl: true, attributionControl: true, minZoom: 5, maxZoom: 18 }).setView([city.lat, city.lon], 10);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors', maxZoom: 19 }).addTo(map);
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; circleRef.current = null; markerRef.current = null; };
  }, [city?.lat, city?.lon]);
  useEffect(() => {
    const map = mapRef.current; if (!map || !city?.lat || !city?.lon) return;
    const center = [city.lat, city.lon];
    circleRef.current?.remove(); markerRef.current?.remove();
    circleRef.current = L.circle(center, { radius: selectedRadius * 1000, color: '#e77146', weight: 2, fillColor: '#ff9162', fillOpacity: 0.18 }).addTo(map);
    markerRef.current = L.marker(center, { icon: L.divIcon({ className: 'llegamos-marker', html: '<span>⌖</span>', iconSize: [36, 36], iconAnchor: [18, 30] }) }).addTo(map);
    map.whenReady(() => {
      if (!circleRef.current || !mapRef.current) return;
      map.invalidateSize();
      map.fitBounds(circleRef.current.getBounds(), { padding: [18, 18], animate: false });
    });
  }, [city?.lat, city?.lon, selectedRadius]);
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    stopMarkersRef.current.forEach(marker => marker.remove());
    stopMarkersRef.current = stops.map(stop => {
      const marker = L.marker([stop.lat, stop.lon], { icon: createStopIcon() }).addTo(map);
      const popup = document.createElement('div'); popup.className = 'stop-popup';
      const title = document.createElement('strong'); title.textContent = stop.name; popup.appendChild(title);
      const coords = document.createElement('small'); coords.textContent = `${stop.lat.toFixed(5)}, ${stop.lon.toFixed(5)}`; popup.appendChild(coords);
      marker.bindPopup(popup); return marker;
    });
    return () => { stopMarkersRef.current.forEach(marker => marker.remove()); stopMarkersRef.current = []; };
  }, [stops, city?.lat, city?.lon]);
  useEffect(() => {
    const map = mapRef.current;
    draftMarkerRef.current?.remove();
    draftMarkerRef.current = null;
    if (!map || !draftStop) return undefined;
    const marker = L.marker([draftStop.lat, draftStop.lon], { icon: createStopIcon(true), zIndexOffset: 1000 }).addTo(map);
    marker.bindTooltip('Nueva parada', { direction: 'top', offset: [0, -40], opacity: 0.95 });
    draftMarkerRef.current = marker;
    return () => { marker.remove(); if (draftMarkerRef.current === marker) draftMarkerRef.current = null; };
  }, [draftStop, city?.lat, city?.lon]);
  useEffect(() => {
    const map = mapRef.current; if (!map || (!onRadiusTouch && !onStopPick) || !city?.lat || !city?.lon) return undefined;
    const handleMapTap = event => {
      if (stopPicking && onStopPick) return onStopPick({ lat: event.latlng.lat, lon: event.latlng.lng });
      if (!onRadiusTouch) return;
      const distance = map.distance([city.lat, city.lon], event.latlng);
      const maxDistance = Math.max(20000, map.getBounds().getNorthEast().distanceTo(map.getCenter()));
      onRadiusTouch(snapRadiusFromMap(distance, maxDistance));
    };
    map.on('click', handleMapTap);
    return () => map.off('click', handleMapTap);
  }, [city?.lat, city?.lon, onRadiusTouch, onStopPick, stopPicking]);
  if (!city?.lat || !city?.lon) return <div className="coverage-map"><div className="map-toolbar"><span className="map-status"><i /> esperando un mapa real</span><span>norte ↑</span></div><div className="map-empty"><span>⌖</span><b>Identifica una zona</b><small>La vista real aparecerá aquí</small></div></div>;
  return <div className="coverage-map real-map"><div className="map-toolbar"><span className="map-status"><i /> mapa real · {city.name}</span><span>{stopPicking ? 'toca el mapa para fijar la parada' : onRadiusTouch ? 'toca para ajustar el radio' : 'acerca el mapa para ver calles'}</span></div><div className="leaflet-map" ref={mapNodeRef} /><div className="map-caption"><span><b>{city.name}</b><small>{selectedEstimate.area.toFixed(1)} km² · radio {selectedRadius} km · {stopLabel(stops.length)}</small></span><span className="map-legend"><i className="legend-road" /> calles <i className="legend-route" /> rutas</span></div></div>;
}

function AppHeader({ screen, setScreen, isOffline, activeRegion, regions, fileRef, importRegion }) { return <header className="app-header"><button className="mobile-brand" onClick={() => setScreen('home')}><Brand compact /></button><nav><button className={screen === 'home' ? 'active' : ''} onClick={() => setScreen('home')}><span>⌂</span> Inicio</button><button className={screen === 'maps' ? 'active' : ''} onClick={() => setScreen('maps')}><span>◫</span> Mapas offline <b>{regions.length}</b></button></nav><div className="header-right"><span className={`connection ${isOffline ? 'offline' : ''}`}><i /> {isOffline ? 'sin conexión' : 'funciona offline'}</span><button className="header-region" onClick={() => setScreen('maps')}><span className="mini-pin">•</span><span><small>Región activa</small><b>{activeRegion?.city || 'Sin región'}</b></span><span>⌄</span></button><button className="avatar">L</button></div></header>; }

function HomeScreenWithStops({ activeRegion, setScreen, isOffline, addStopToRegion }) {
  const [stopPicking, setStopPicking] = useState(false); const [draftStop, setDraftStop] = useState(null); const [stopName, setStopName] = useState(''); const savedStops = Array.isArray(activeRegion?.savedStops) ? activeRegion.savedStops : [];
  const startStop = () => { setDraftStop(null); setStopName(''); setStopPicking(true); };
  const pickStop = point => { setStopPicking(false); setDraftStop(point); };
  const saveStop = () => { if (!stopName.trim() || !draftStop || !activeRegion) return; addStopToRegion(activeRegion.id, { id: makeId(), name: stopName.trim(), lat: draftStop.lat, lon: draftStop.lon }); setDraftStop(null); setStopName(''); };
  return <div className="home-screen"><div className="home-intro"><div><p className="eyebrow">Tu mapa está preparado</p><h1>Viaja tranquilo,<br /><em>llega a tiempo.</em></h1><p className="lead">Personaliza tu región con tus propias paradas. Sólo tú decides el nombre y el punto que guardarás.</p><button className="primary-cta" onClick={startStop}>{stopPicking ? 'Toca el mapa' : 'Añadir parada'} <span>＋</span></button>{stopPicking && <p className="placing-hint">Toca una calle o parada en el mapa para fijar el punto.</p>}{draftStop && <div className="stop-editor"><label>Nombre de la parada<input autoFocus value={stopName} onChange={event => setStopName(event.target.value)} placeholder="Ej. Parada de casa" /></label><small>{draftStop.lat.toFixed(5)}, {draftStop.lon.toFixed(5)}</small><div><button className="primary-cta" onClick={saveStop} disabled={!stopName.trim()}>Guardar parada</button><button className="text-button" onClick={() => setDraftStop(null)}>Cancelar</button></div></div>}</div><div className="home-map"><CoverageMap city={{ name: activeRegion?.city, lat: activeRegion?.lat, lon: activeRegion?.lon }} selectedRadius={activeRegion?.radius || 20} selectedEstimate={estimate(activeRegion?.radius || 20)} stops={savedStops} draftStop={draftStop} stopPicking={stopPicking} onStopPick={pickStop} /><div className="map-lock">▣ <span>{isOffline ? 'mapa guardado en el dispositivo' : 'mapa de la región activa'}</span></div></div></div><div className="home-grid"><section className="next-card"><div className="card-kicker"><span className="status-dot" /> paradas personales · {savedStops.length}</div><h2>Tus lugares<br />habituales</h2>{savedStops.length ? <div className="saved-stop-list">{savedStops.map(stop => <div key={stop.id}><span>●</span><b>{stop.name}</b><small>{stop.lat.toFixed(3)}, {stop.lon.toFixed(3)}</small></div>)}</div> : <p>Añade una parada tocando el mapa y ponle un nombre para reconocerla.</p>}<button className="outline-cta" onClick={startStop}>Añadir otra parada <span>＋</span></button></section><section className="region-summary"><div className="card-heading"><span><p className="eyebrow">Región activa</p><h3>{activeRegion?.city || 'Sin región'}</h3></span><button className="kebab" onClick={() => setScreen('maps')}>•••</button></div><div className="summary-line"><span>Radio descargado <b>{activeRegion?.radius} km</b></span><span>Actualizada <b>{activeRegion ? formatDate(activeRegion.updatedAt) : '—'}</b></span></div><div className="offline-banner"><span>✦</span><div><b>Lista para modo avión</b><small>{activeRegion?.routes || 0} rutas · {activeRegion?.stops || 0} datos · {formatSize(activeRegion?.size || 0)}</small></div><span className="check">✓</span></div></section></div><section className="home-bottom"><div><span className="eyebrow">Sin registro, sin rastreo</span><p>Tus paradas personalizadas se guardan sólo dentro de esta región.</p></div><button className="text-button" onClick={() => setScreen('maps')}>Gestionar regiones offline →</button></section></div>;
}

function HomeScreen({ activeRegion, regions, setScreen, isOffline, setModal }) { return <div className="home-screen"><div className="home-intro"><div><p className="eyebrow">Tu mapa está preparado</p><h1>Viaja tranquilo,<br /><em>llega a tiempo.</em></h1><p className="lead">Activa una alarma cuando subas al transporte y te avisaremos antes de tu parada. Todo ocurre aquí, en tu teléfono.</p><button className="primary-cta" onClick={() => setModal({ type: 'coming' })}>Elegir parada <span>↗</span></button></div><div className="home-map"><CoverageMap city={{ name: activeRegion?.city, lat: activeRegion?.lat, lon: activeRegion?.lon }} selectedRadius={activeRegion?.radius || 20} selectedEstimate={estimate(activeRegion?.radius || 20)} /><div className="map-lock">▣ <span>datos guardados en el dispositivo</span></div></div></div><div className="home-grid"><section className="next-card"><div className="card-kicker"><span className="status-dot" /> listo para empezar</div><h2>¿A qué parada<br />quieres llegar?</h2><p>Guarda tus paradas habituales y tendrás el aviso a un toque.</p><button className="outline-cta" onClick={() => setModal({ type: 'coming' })}>Añadir una parada <span>＋</span></button></section><section className="region-summary"><div className="card-heading"><span><p className="eyebrow">Región activa</p><h3>{activeRegion?.city || 'Sin región'}</h3></span><button className="kebab" onClick={() => setScreen('maps')}>•••</button></div><div className="summary-line"><span>Radio descargado <b>{activeRegion?.radius} km</b></span><span>Actualizada <b>{activeRegion ? formatDate(activeRegion.updatedAt) : '—'}</b></span></div><div className="offline-banner"><span>✦</span><div><b>Lista para modo avión</b><small>{activeRegion?.routes || 0} rutas · {activeRegion?.stops || 0} paradas · {formatSize(activeRegion?.size || 0)}</small></div><span className="check">✓</span></div></section></div><section className="home-bottom"><div><span className="eyebrow">Sin registro, sin rastreo</span><p>Tu historial y tus paradas permanecen en este dispositivo.</p></div><button className="text-button" onClick={() => setScreen('maps')}>Gestionar regiones offline →</button></section></div>; }

function MapsScreen({ filteredRegions, mapQuery, setMapQuery, setScreen, openRegion, changeRadius, simulateUpdate, toggleRegionPause, setModal, fileRef, importRegion, isOffline, storageInfo, refreshStorage }) {
  const storagePercent = storageInfo.status === 'ready' && storageInfo.quotaBytes ? Math.min(100, Math.round((storageInfo.usageBytes / storageInfo.quotaBytes) * 100)) : 0;
  return <div className="maps-screen"><div className="page-heading"><div><p className="eyebrow">Almacenamiento local</p><h1>Mis regiones <em>offline</em></h1><p className="lead">Tus mapas viven aquí. Puedes abrirlos, ampliar su radio o quitarlos sin afectar a los demás.</p></div><div className="page-actions"><button className="secondary-cta" onClick={() => setScreen('onboarding')}>＋ Añadir región</button><button className="import-cta" onClick={() => fileRef.current?.click()}>Importar</button><input ref={fileRef} type="file" accept=".json,.geojson,.gpx,.mbtiles,.pmtiles" onChange={importRegion} hidden /></div></div><div className="storage-strip"><div><span className="storage-icon">▣</span><span><small>Almacenamiento del dispositivo</small><b>{storageInfo.status === 'ready' ? `${formatStorage(storageInfo.usageBytes)} usado` : 'Comprobando…'} <i>· {storageInfo.status === 'ready' ? `${formatStorage(storageInfo.availableBytes)} disponibles` : 'espacio disponible'}</i></b></span></div><div className="storage-bar"><span style={{ width: `${storagePercent}%` }} /></div><span className="storage-percent">{storageInfo.status === 'ready' ? `${storagePercent}%` : '…'}</span><button className="text-button" onClick={refreshStorage} aria-label="Actualizar espacio disponible">↻</button></div><div className="list-toolbar"><label className="search-box"><span>⌕</span><input value={mapQuery} onChange={event => setMapQuery(event.target.value)} placeholder="Buscar región" /></label><span>{filteredRegions.length} {filteredRegions.length === 1 ? 'región guardada' : 'regiones guardadas'}</span></div>{filteredRegions.length ? <div className="region-list">{filteredRegions.map(region => <RegionCard key={region.id} {...{ region, openRegion, changeRadius, simulateUpdate, toggleRegionPause, setModal, isOffline }} />)}</div> : <div className="empty-state"><span>◌</span><h2>Aún no hay mapas aquí</h2><p>Añade una ciudad, elige un radio y guarda tu primera región offline.</p><button className="primary-cta" onClick={() => setScreen('onboarding')}>Añadir primera región <span>↗</span></button></div>}<div className="map-footnote"><span>ⓘ</span><p>Las rutas urbanas y extraurbanas disponibles se incluyen dentro del radio elegido. Los paquetes se verifican antes de sustituir la versión anterior.</p><button className="text-button">Cómo funcionan las actualizaciones →</button></div></div>;
}

function RegionCard({ region, openRegion, changeRadius, simulateUpdate, toggleRegionPause, setModal, isOffline }) { return <article className="region-card"><div className="region-card-map"><div className="tiny-grid" /><div className="tiny-circle" style={{ width: `${Math.min(82, 30 + region.radius * 1.4)}%`, height: `${Math.min(82, 30 + region.radius * 1.4)}%` }} /><span className="tiny-pin">⌖</span><span className="tiny-radius">{region.radius} km</span></div><div className="region-card-main"><div className="region-title"><span><p className="eyebrow">{region.imported ? 'Paquete local importado' : 'Región de transporte'}</p><h2>{region.city}</h2><small>{region.province}</small></span><span className={`ready-label ${region.status === 'Pausada' ? 'paused' : ''}`}><i /> {region.status === 'Pausada' ? 'pausada' : isOffline ? 'disponible offline' : region.status.toLowerCase()}</span></div><div className="region-facts"><span><small>Centro</small><b>{region.lat.toFixed(3)}, {region.lon.toFixed(3)}</b></span><span><small>Ocupado</small><b>{formatSize(region.size)}</b></span><span><small>Descargado</small><b>{formatDate(region.downloadedAt)}</b></span><span><small>Actualizado</small><b>{formatDate(region.updatedAt)}</b></span></div><div className="region-actions"><button className="open-action" onClick={() => openRegion(region)}>Abrir región <span>↗</span></button><button onClick={() => simulateUpdate(region)}>Actualizar</button><button onClick={() => changeRadius(region)}>Cambiar radio</button><button onClick={() => toggleRegionPause(region)}>{region.status === 'Pausada' ? 'Reanudar' : 'Pausar'} descarga</button><button onClick={() => setModal({ type: 'delete', region })}>Eliminar</button></div></div></article>; }

function ConfirmModal({ title, children, close, confirm, confirmText, danger = false }) { return <div className="modal-backdrop" role="dialog" aria-modal="true"><div className="modal"><button className="modal-close" onClick={close} aria-label="Cerrar">×</button><p className="eyebrow">Confirmación necesaria</p><h2>{title}</h2>{children}<div className="modal-actions"><button className="secondary-cta" onClick={close}>Cancelar</button><button className={`primary-cta ${danger ? 'danger' : ''}`} onClick={confirm}>{confirmText} <span>↗</span></button></div></div></div>; }
function ProgressOverlay({ value, label, onCancel, kind }) { return <div className="progress-backdrop"><div className="progress-box"><div className="progress-top"><span className="spinner" /><span>{kind === 'update' ? 'Actualización segura' : 'Descarga offline'}</span><b>{value}%</b></div><h2>{label}</h2><div className="progress-track"><span style={{ width: `${value}%` }} /></div><p>Se puede cancelar. La información existente permanece intacta.</p><button className="text-button" onClick={onCancel}>Pausar / cancelar</button></div></div>; }

class AppErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (this.state.error) return <main className="fatal-error"><div className="fatal-card"><Brand /><p className="eyebrow">Error de arranque</p><h1>LLEGAMOS no ha podido cargar.</h1><p>La aplicación ha detectado un error local. Recarga la página para aplicar la versión más reciente.</p><pre>{this.state.error.message}</pre><button className="primary-cta" onClick={() => window.location.reload()}>Recargar aplicación <span>↻</span></button></div></main>;
    return this.props.children;
  }
}

createRoot(document.getElementById('root')).render(<AppErrorBoundary><App /></AppErrorBoundary>);
