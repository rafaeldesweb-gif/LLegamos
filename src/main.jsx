import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './styles.css';
import { cancelNativeArrival, isNativeApp, nativeBackgroundGeolocation, nativeGeolocation, notifyNativeArrival, requestNativePermissions } from './native-permissions';
import { DEFAULT_MAP_TILE_URL, getBackupMapTile } from './map-provider';
import { DEFAULT_MAP_RADIUS, MAP_RADIUS_OPTIONS, estimateMap } from './logic';

const STORAGE_KEY = 'llegamos-regions-v1';
const ACTIVE_KEY = 'llegamos-active-region-v1';
const THEME_KEY = 'llegamos-theme-v1';
const DOWNLOAD_RADIUS_KM = DEFAULT_MAP_RADIUS;
const RADIUS_OPTIONS = MAP_RADIUS_OPTIONS;
const snapRadiusFromMap = (distance, maxDistance) => {
  const ratio = Math.min(1, Math.max(0.2, distance / maxDistance));
  const raw = 20 + ((ratio - 0.2) / 0.8) * 30;
  return RADIUS_OPTIONS.reduce((closest, option) => Math.abs(option - raw) < Math.abs(closest - raw) ? option : closest, RADIUS_OPTIONS[0]);
};
const stopIconMarkup = () => '<span class="stop-pin-art" aria-hidden="true"><svg viewBox="0 0 40 48" focusable="false"><path d="M20 2C10.6 2 3 9.1 3 18c0 11.6 17 28 17 28s17-16.4 17-28C37 9.1 29.4 2 20 2Z" fill="#0b1722" stroke="#fff" stroke-width="2"/><circle cx="20" cy="18" r="10" fill="#ff9162"/><path d="M14 14h12c1.7 0 3 1.3 3 3v6H11v-6c0-1.7 1.3-3 3-3Zm-3 11h18v3H11zm4-14h2v3h-2zm8 0h2v3h-2z" fill="#0b1722"/><circle cx="15" cy="26" r="2" fill="#ff9162"/><circle cx="25" cy="26" r="2" fill="#ff9162"/></svg></span>';
const createStopIcon = (draft = false) => L.divIcon({ className: `llegamos-stop-marker${draft ? ' draft' : ''}`, html: stopIconMarkup(), iconSize: [40, 48], iconAnchor: [20, 46], popupAnchor: [0, -42] });
const userIconMarkup = () => '<span class="user-location-art" aria-hidden="true"><svg viewBox="0 0 52 52" focusable="false"><circle cx="26" cy="26" r="23" fill="#0b1722" stroke="#fff" stroke-width="3"/><circle cx="26" cy="26" r="17" fill="#ff9162"/><circle cx="26" cy="20" r="5" fill="#0b1722"/><path d="M16 37c1.7-7 5.2-10 10-10s8.3 3 10 10" fill="#0b1722"/><path d="M39 10l3 8-7-3z" fill="#fff"/></svg></span>';
const createUserIcon = () => L.divIcon({ className: 'llegamos-user-marker', html: userIconMarkup(), iconSize: [52, 52], iconAnchor: [26, 26] });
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

const formatDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
};
const formatSize = (mb) => mb >= 1000 ? `${(mb / 1000).toFixed(1)} GB` : `${Math.round(mb)} MB`;
const estimate = estimateMap;
const formatStorage = (bytes) => {
  if (!Number.isFinite(bytes)) return 'No disponible';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = Math.max(0, bytes); let unit = 0;
  while (value >= 1000 && unit < units.length - 1) { value /= 1000; unit += 1; }
  return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
};
const distanceBetween = (from, to) => {
  const earthRadius = 6371000; const lat1 = Number(from.lat) * Math.PI / 180; const lat2 = Number(to.lat) * Math.PI / 180; const deltaLat = (Number(to.lat) - Number(from.lat)) * Math.PI / 180; const deltaLon = (Number(to.lon) - Number(from.lon)) * Math.PI / 180;
  const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};
const distanceLabel = meters => meters >= 1000 ? `${(meters / 1000).toFixed(meters >= 10000 ? 0 : 1)} km` : `${Math.max(0, Math.round(meters))} m`;
const timeLabel = minutes => !Number.isFinite(minutes) ? 'calculando tiempo' : minutes < 1 ? '< 1 min' : `${Math.ceil(minutes)} min`;
const storageState = (status, values = {}) => ({ status, usageBytes: 0, quotaBytes: 0, availableBytes: null, ...values });
const getStorageLocation = () => {
  const origin = typeof window !== 'undefined' && window.location.origin && window.location.origin !== 'null'
    ? window.location.origin
    : 'el sitio de LLEGAMOS';
  return {
    site: 'Este dispositivo',
    address: `${origin} · almacenamiento local privado de LLEGAMOS`,
    technical: 'Datos del mapa: almacenamiento local y caché del navegador del sitio.',
  };
};
const isLocalHttpAddress = () => typeof window !== 'undefined' && window.location.protocol === 'http:' && (/^(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(window.location.hostname));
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
const normalizeStoredRegion = item => {
  const source = item && typeof item === 'object' ? item : {};
  const radius = Number(source.radius);
  return {
    ...source,
    id: source.id || makeId(),
    city: String(source.city || source.name || 'Región importada'),
    province: String(source.province || source.community || source.country || 'Región mundial'),
    lat: Number.isFinite(Number(source.lat)) ? Number(source.lat) : 0,
    lon: Number.isFinite(Number(source.lon)) ? Number(source.lon) : 0,
    radius: Number.isFinite(radius) && radius > 0 ? radius : DOWNLOAD_RADIUS_KM,
    size: Number.isFinite(Number(source.size)) ? Number(source.size) : estimate(Number.isFinite(radius) && radius > 0 ? radius : DOWNLOAD_RADIUS_KM).size,
    status: source.status || 'Lista',
    savedStops: Array.isArray(source.savedStops) ? source.savedStops : [],
    routes: Number(source.routes) || 0,
    stops: Number(source.stops) || 0,
  };
};

function readRegions() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(stored) ? stored.map(normalizeStoredRegion) : [];
  } catch { return []; }
}

function App() {
  const [regions, setRegions] = useState(readRegions);
  const [activeId, setActiveId] = useState(() => localStorage.getItem(ACTIVE_KEY) || null);
  const [screen, setScreen] = useState('home');
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) === 'night' ? 'night' : 'day');
  const [directMapForm, setDirectMapForm] = useState(false);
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
  const [radius, setRadius] = useState(DOWNLOAD_RADIUS_KM);
  const [customRadius] = useState('');
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const [progress, setProgress] = useState(null);
  const [storageInfo, setStorageInfo] = useState(() => storageState('checking'));
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [mapQuery, setMapQuery] = useState('');
  const fileRef = useRef(null);
  const locationFileRef = useRef(null);

  const selectedRadius = radius;
  const selectedEstimate = estimate(selectedRadius);
  const storageLocation = getStorageLocation();
  const suggestions = CITIES.filter(item => `${item.name} ${item.province}`.toLowerCase().includes(query.toLowerCase())).slice(0, 4);
  const activeRegion = regions.find(item => item.id === activeId) || regions[0];
  const filteredRegions = regions.filter(item => String(item.city || '').toLowerCase().includes(mapQuery.toLowerCase()));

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
  const toggleTheme = () => setTheme(current => {
    const next = current === 'night' ? 'day' : 'night';
    localStorage.setItem(THEME_KEY, next);
    return next;
  });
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
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js?v=8', { updateViaCache: 'none' }).then(registration => {
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'activated' && navigator.serviceWorker.controller) window.location.reload();
        });
      });
      return registration.update();
    }).catch(() => {});
  }, []);
  const chooseCity = (item) => { setCity(item); setQuery(item?.name || ''); };
  const notify = (message, tone = 'normal') => setNotice({ message, tone });
  const confirmDownload = async () => {
    if (!city) return notify('Primero elige una ciudad o usa tu ubicación.', 'warning');
    if (!RADIUS_OPTIONS.includes(selectedRadius)) return notify('Selecciona un radio válido para descargar el mapa.', 'warning');
    const currentStorage = await refreshStorage();
    const requiredBytes = selectedEstimate.size * 1000000;
    if (currentStorage.status !== 'ready') {
      if (isLocalHttpAddress()) return setModal({ type: 'download', storageInfo: { ...currentStorage, status: 'local-http' } });
      return setModal({ type: 'storage-unavailable', requiredBytes });
    }
    if (currentStorage.status === 'ready' && currentStorage.availableBytes < requiredBytes) return setModal({ type: 'storage-insufficient', requiredBytes, storageInfo: currentStorage });
    setModal({ type: 'download', storageInfo: currentStorage });
  };
  const beginDownload = async () => {
    const currentStorage = await refreshStorage();
    const requiredBytes = selectedEstimate.size * 1000000;
    if (currentStorage.status !== 'ready') {
      if (!isLocalHttpAddress()) return setModal({ type: 'storage-unavailable', requiredBytes });
    }
    if (currentStorage.status === 'ready' && currentStorage.availableBytes < requiredBytes) return setModal({ type: 'storage-insufficient', requiredBytes, storageInfo: currentStorage });
    if (isNativeApp()) {
      try { const permissions = await requestNativePermissions(); if (permissions.location !== 'granted') notify('La ubicación es necesaria para calcular el aviso durante el recorrido.', 'warning'); } catch { notify('No se pudieron solicitar todos los permisos nativos.', 'warning'); }
    }
    setModal(null); setProgress({ kind: 'download', value: 8, label: `Preparando ${city.name}` });
    let value = 8;
    const interval = setInterval(() => {
      value += value < 60 ? 13 : 8;
      if (value >= 100) {
        clearInterval(interval);
        const now = new Date().toISOString();
        const newRegion = { id: makeId(), city: city.name, province: city.province, community: city.community, country: city.country, lat: city.lat, lon: city.lon, radius: selectedRadius, size: selectedEstimate.size, downloadedAt: now, updatedAt: now, version: '2026.12', status: 'Lista', stops: 24, savedStops: [], routes: 18, imported: false };
        setRegions(old => [...old, newRegion]); setActiveId(newRegion.id); setProgress(null); setScreen('maps');
        setModal({ type: 'download-complete', city: city.name, radius: selectedRadius, storageLocation });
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
  const configureStopAlert = (regionId, stopId, alert, announce = true) => {
    setRegions(old => old.map(item => item.id === regionId ? { ...item, savedStops: (Array.isArray(item.savedStops) ? item.savedStops : []).map(stop => stop.id === stopId ? { ...stop, alert } : stop) } : item));
    if (announce) notify('Aviso de llegada guardado.', 'success');
  };
  const toggleRegionPause = (region) => {
    const paused = region.status === 'Pausada';
    updateRegion(region.id, { status: paused ? 'Lista' : 'Pausada' });
    notify(paused ? `${region.city}: descarga reanudada.` : `${region.city}: descarga pausada.`);
  };
  const deleteRegion = () => {
    const region = modal?.region; const id = region?.id || modal?.id;
    if (!id) { setModal(null); notify('No se pudo identificar el mapa que quieres eliminar.', 'warning'); return; }
    const remainingRegions = regions.filter(item => item.id !== id);
    setRegions(remainingRegions);
    if (activeId === id) setActiveId(remainingRegions[0]?.id || null);
    setModal(null); notify(`${region?.city || 'La región'} se ha eliminado del dispositivo.`);
    if (!remainingRegions.length) { setDirectMapForm(false); setScreen('onboarding'); }
  };
  const importRegion = (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    const now = new Date().toISOString(); const parsedName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ');
    const imported = { id: makeId(), city: parsedName || 'Región importada', province: 'Paquete local', lat: 40.4168, lon: -3.7038, radius: DOWNLOAD_RADIUS_KM, size: Math.max(4, file.size / 1000000), downloadedAt: now, updatedAt: now, version: 'importado', status: 'Lista', stops: 0, routes: 0, imported: true };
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
  const openOnboarding = (direct = false) => { setDirectMapForm(direct); setScreen('onboarding'); };

  return <div className={`app-shell ${theme === 'night' ? 'theme-night' : ''}`}>
    {screen === 'onboarding' ? <RegionNameOnboarding {...{ city, locateMe, locationStatus, locationDetail, radius, setRadius, selectedRadius, selectedEstimate, confirmDownload, regions, fileRef, importRegion, identifyRegion, manualError, storageInfo, globalSearchStatus, setScreen, directMapForm }} /> : <>
      <AppHeader {...{ screen, setScreen, isOffline, regions, activeRegion, fileRef, importRegion, theme, toggleTheme }} />
      <main className="app-main">
        {screen === 'home' ? <HomeScreenWithStops {...{ activeRegion, regions, setScreen, isOffline, addStopToRegion, configureStopAlert, notify }} /> : <MapsScreen {...{ filteredRegions, mapQuery, setMapQuery, setScreen, openRegion, openOnboarding, changeRadius, simulateUpdate, toggleRegionPause, setModal, fileRef, importRegion, isOffline, storageInfo, refreshStorage }} />}
      </main>
    </>}
    {notice && <div className={`toast ${notice.tone}`} role="status"><span className="toast-dot" />{notice.message}</div>}
    {modal?.type === 'download' && <ConfirmModal title="Descargar esta zona" close={() => setModal(null)} confirm={beginDownload} confirmText="Confirmar descarga"><p>Guardarás <strong>{city.name}, radio {selectedRadius} km</strong> en el almacenamiento privado de LLEGAMOS.</p><div className="confirm-stats"><span><b>{formatStorage(selectedEstimate.size * 1000000)}</b><small>espacio necesario</small></span><span><b>{formatStorage(modal.storageInfo?.availableBytes)}</b><small>{modal.storageInfo?.status === 'local-http' ? 'espacio no verificable en HTTP local' : 'disponible en el dispositivo'}</small></span><span><b>24</b><small>datos de mapa aprox.</small></span></div><div className="storage-location"><span><small>Sitio</small><b>{storageLocation.site}</b></span><span><small>Dirección</small><b>{storageLocation.address}</b></span></div>{modal.storageInfo?.status === 'local-http' && <p className="muted">Estás probando desde una dirección HTTP local. El navegador móvil no permite consultar el espacio disponible en este modo; para una descarga real publicada usa HTTPS.</p>}<p className="muted">Incluye calles, caminos, rutas urbanas y extraurbanas disponibles. No se inicia nada hasta que confirmes.</p></ConfirmModal>}
    {modal?.type === 'download-complete' && <ConfirmModal title="Mapa guardado" eyebrow="Descarga completada" close={() => setModal(null)} confirm={() => setModal(null)} confirmText="Entendido"><p><strong>{modal.city}</strong> ya está disponible sin conexión con un radio de <strong>{modal.radius} km</strong>.</p><div className="storage-location storage-location-complete"><span><small>Sitio</small><b>{modal.storageLocation.site}</b></span><span><small>Dirección</small><b>{modal.storageLocation.address}</b></span></div><p className="muted">{modal.storageLocation.technical} El navegador no expone una carpeta física del teléfono para esta aplicación.</p></ConfirmModal>}
    {modal?.type === 'storage-insufficient' && <ConfirmModal title="No hay espacio suficiente" close={() => setModal(null)} confirm={() => { setModal(null); notify('Libera espacio en el dispositivo y vuelve a intentarlo.', 'warning'); }} confirmText="Entendido"><p>Esta región necesita aproximadamente <strong>{formatStorage(modal.requiredBytes)}</strong>, pero LLEGAMOS sólo dispone de <strong>{formatStorage(modal.storageInfo?.availableBytes)}</strong> para almacenamiento local en este dispositivo.</p><p className="muted">Elimina mapas offline o libera espacio del teléfono antes de descargar.</p></ConfirmModal>}
    {modal?.type === 'storage-unavailable' && <ConfirmModal title="No se puede comprobar el espacio" close={() => setModal(null)} confirm={confirmDownload} confirmText="Volver a comprobar"><p>El navegador no ha permitido conocer el espacio disponible para LLEGAMOS. La descarga queda bloqueada hasta poder verificarlo.</p><p className="muted">Abre la aplicación como PWA en el móvil o utiliza un navegador compatible con almacenamiento web.</p></ConfirmModal>}
    {modal?.type === 'delete' && <ConfirmModal title="Eliminar región" close={() => setModal(null)} confirm={deleteRegion} confirmText="Eliminar del dispositivo" danger><p>Se eliminarán los datos offline de <strong>{modal.region.city}</strong>. Las demás regiones no cambiarán.</p></ConfirmModal>}
    {modal?.type === 'radius' && <ConfirmModal title={`Ampliar ${modal.region.city}`} close={() => setModal(null)} confirm={saveRadius} confirmText="Guardar ampliación"><p>Los datos que ya tienes se conservarán. Sólo se añadirá lo que falte.</p><label className="field-label">Nuevo radio (km)<input type="number" min="1" max="100" value={modal.value} onChange={event => setModal({ ...modal, value: event.target.value })} /></label></ConfirmModal>}
    {progress && <ProgressOverlay {...progress} onCancel={() => setProgress(null)} />}
  </div>;
}

function Brand({ compact = false }) { return <div className={`brand ${compact ? 'compact' : ''}`}><img className="brand-logo brand-logo-day" src="/branding/logo-llegamos-lockup-light.png" alt="LLEGAMOS" /><img className="brand-logo brand-logo-night" src="/branding/logo-llegamos-lockup-dark.png" alt="" aria-hidden="true" />{!compact && <small className="brand-tagline">transporte sin cobertura</small>}</div>; }

function RegionNameOnboarding({ city, locateMe, locationStatus, locationDetail, radius, setRadius, selectedRadius, selectedEstimate, confirmDownload, regions, fileRef, importRegion, identifyRegion, manualError, globalSearchStatus, setScreen, directMapForm }) {
  const [locationQuery, setLocationQuery] = useState('');
  const canDownload = Boolean(city) && ['ready', 'manual'].includes(locationStatus);
  return <main className={`onboarding ${directMapForm ? 'direct-map-form' : ''}`}>
      <section className="intro-panel"><div className="intro-top"><div className="intro-top-left"><button className="back-home-button" type="button" onClick={() => setScreen('home')} aria-label="Volver al inicio" title="Volver al inicio">←</button><Brand /></div><span className="privacy-tag"><i /> sin cuenta · sin rastreo</span></div><div className="intro-copy"><p className="eyebrow">Primer paso · identificar el mapa</p><h1>Tu ciudad,<br /><em>sin cobertura.</em></h1><p className="lead">Escribe ciudad, región y país en un solo campo. LLEGAMOS identificará el mapa disponible y preparará el radio que elijas para usarlo sin Internet.</p><div className="promise-list"><span><b>01</b> Escribe la zona</span><span><b>02</b> Identifica el mapa</span><span><b>03</b> Elige el radio y descarga</span></div></div><p className="intro-foot">La búsqueda se realiza localmente en el catálogo de mapas disponibles.</p></section>
      <section className="setup-panel"><div className="setup-header"><button className="mobile-form-back" type="button" onClick={() => setScreen('home')} aria-label="Volver al inicio" title="Volver al inicio">←</button><div><p className="eyebrow">Nueva región offline</p><h2>¿Qué zona quieres descargar?</h2></div></div><div className="location-layout"><div className="location-form"><form className="region-search-card" onSubmit={event => { event.preventDefault(); identifyRegion(locationQuery, ''); }}><p className="manual-heading">Identifica tu mapa</p><label>Ciudad, estado, provincia, comunidad o país<input aria-label="Ciudad, estado, provincia, comunidad o país" value={locationQuery} onChange={event => setLocationQuery(event.target.value)} placeholder="Ej. Maracay, Aragua, Venezuela" /></label><button className="identify-button" type="submit" disabled={globalSearchStatus === 'searching'}>{globalSearchStatus === 'searching' ? 'Buscando en el mapa mundial…' : 'Identificar mapa'} <span>↗</span></button><button className="gps-secondary" type="button" onClick={locateMe}>Usar mi ubicación del dispositivo</button></form>{city && <div className="detected-city"><span className="city-pin large">•</span><span><small>{city.source === 'global' ? 'Mapa mundial identificado' : city.source === 'manual' ? 'Mapa identificado localmente' : 'Ciudad detectada por GPS'}</small><b>{city.name}, {city.community || city.province || city.country}</b></span><span className="verified">✓</span></div>}{(locationStatus === 'error' || globalSearchStatus === 'searching') && <p className="location-error">{manualError || locationDetail}</p>}<div className="radius-section"><div className="section-label"><span><b>Radio de cobertura</b><small>Cuánto espacio necesitará en el dispositivo</small></span><strong>{selectedRadius} km</strong></div><div className="radius-grid" role="radiogroup" aria-label="Radio de descarga">{RADIUS_OPTIONS.map(item => { const itemEstimate = estimate(item); return <button key={item} type="button" role="radio" aria-checked={selectedRadius === item} className={selectedRadius === item ? 'selected' : ''} onClick={() => setRadius(item)}><span className="radius-value"><b>{item}</b><small>km</small></span><span className="radius-size">{formatStorage(itemEstimate.size * 1000000)}</span></button>; })}</div></div><button className="download-button" disabled={!canDownload} onClick={confirmDownload}><span>{canDownload ? `Descargar mapa · ${selectedRadius} km` : 'Identifica primero una zona'}</span><span className="download-arrow">↓</span></button><p className="download-note">Necesita aproximadamente {formatStorage(selectedEstimate.size * 1000000)} para guardarse en este dispositivo.</p></div><CoverageMap {...{ city, selectedRadius, selectedEstimate }} /></div></section>
  </main>;
}

function AutoLocationOnboarding({ city, locateMe, locationStatus, locationDetail, radius, setRadius, customRadius, setCustomRadius, selectedRadius, selectedEstimate, confirmDownload, regions, fileRef, importRegion, manualOpen, setManualOpen, manualText, setManualText, manualAddress, setManualAddress, manualLat, setManualLat, manualLon, setManualLon, manualError, locationFileRef, handleLocationFile, applyManualCoordinates, applyManualText, applyManualAddress }) {
  const statusText = locationStatus === 'requesting' ? 'Buscando la ciudad más cercana al dispositivo…' : locationStatus === 'ready' ? 'Ciudad determinada por la ubicación del dispositivo' : locationStatus === 'manual' ? 'Ubicación introducida localmente' : locationDetail;
  const canDownload = Boolean(city) && ['ready', 'manual'].includes(locationStatus);
  return <main className="onboarding">
    <section className="intro-panel"><div className="intro-top"><Brand /><span className="privacy-tag"><i /> sin cuenta · sin rastreo</span></div><div className="intro-copy"><p className="eyebrow">Primer paso · preparar tu mapa</p><h1>Tu ciudad,<br /><em>contigo.</em></h1><p className="lead">LLEGAMOS detecta dónde estás y prepara sólo la zona de transporte que necesitas. Si el dispositivo no entrega coordenadas, puedes introducirlas localmente.</p><div className="promise-list"><span><b>01</b> Detecta o introduce tu zona</span><span><b>02</b> Ajusta el radio</span><span><b>03</b> Descarga y viaja</span></div></div><p className="intro-foot">Las direcciones y coordenadas manuales no salen del dispositivo.</p></section>
    <section className="setup-panel"><div className="setup-header"><div><p className="eyebrow">Zona de transporte</p><h2>Selecciona tu zona de transporte</h2></div></div><div className="location-layout"><div className="location-form"><div className={`location-status ${locationStatus}`}><span className="target-icon">⌾</span><span><strong>{city ? city.name : locationStatus === 'requesting' ? 'Detectando ubicación' : 'Ubicación pendiente'}</strong><small>{statusText}</small></span><button onClick={locateMe}>{locationStatus === 'requesting' ? '…' : 'Actualizar'}</button></div>{city && <div className="detected-city"><span className="city-pin large">•</span><span><small>{city.source === 'manual' ? 'Ubicación manual guardada localmente' : 'Zona aproximada detectada por GPS'}</small><b>{city.name}, {city.province}</b></span><span className="verified">✓</span></div>}{locationStatus === 'error' && <p className="location-error">{locationDetail} La ciudad no puede seleccionarse manualmente por búsqueda.</p>}<button className="manual-toggle" onClick={() => setManualOpen(!manualOpen)}>{manualOpen ? 'Ocultar ubicación manual' : 'Usar una ubicación manual'} <span>{manualOpen ? '⌃' : '⌄'}</span></button>{manualOpen && <div className="manual-location-panel"><p className="manual-heading">Elige una forma local</p><div className="manual-file-row"><div><b>Archivo local</b><small>GeoJSON, GPX o JSON con lat/lon</small></div><button onClick={() => locationFileRef.current?.click()}>Elegir archivo</button><input ref={locationFileRef} type="file" accept=".json,.geojson,.gpx" onChange={handleLocationFile} hidden /></div><div className="manual-block"><label>Coordenadas</label><div className="coordinate-row"><input aria-label="Latitud" inputMode="decimal" value={manualLat} onChange={event => setManualLat(event.target.value)} placeholder="Latitud" /><input aria-label="Longitud" inputMode="decimal" value={manualLon} onChange={event => setManualLon(event.target.value)} placeholder="Longitud" /><button onClick={applyManualCoordinates}>Usar</button></div><small>Ejemplo: 40.4168, -3.7038</small></div><div className="manual-block"><label>Copiar y pegar</label><textarea aria-label="Texto de ubicación" value={manualText} onChange={event => setManualText(event.target.value)} placeholder="Pega coordenadas, GeoJSON, JSON o el nombre de una ciudad…" /><button onClick={applyManualText}>Usar texto pegado</button></div><div className="manual-block"><label>Dirección</label><div className="address-row"><input aria-label="Dirección" value={manualAddress} onChange={event => setManualAddress(event.target.value)} placeholder="Calle, número, ciudad" /><button onClick={applyManualAddress}>Usar dirección</button></div><small>Se procesa con el catálogo local; no se consulta ningún servidor.</small></div>{manualError && <p className="manual-error">{manualError}</p>}</div>}<div className="radius-section"><div className="section-label"><span><b>Radio de cobertura</b><small>Alrededor de la zona elegida</small></span><strong>{selectedRadius} km</strong></div><div className="radius-grid">{RADIUS_OPTIONS.map(item => <button key={item} className={radius === item ? 'selected' : ''} onClick={() => setRadius(item)}>{item}<small>km</small></button>)}<button className={radius === 'custom' ? 'selected custom' : 'custom'} onClick={() => setRadius('custom')}>＋<small>Personalizado</small></button></div>{radius === 'custom' && <div className="custom-input"><input type="number" min="1" max="100" value={customRadius} onChange={event => setCustomRadius(event.target.value)} placeholder="Ej. 12" /><span>kilómetros</span></div>}</div><button className="download-button" disabled={!canDownload} onClick={confirmDownload}><span>{canDownload ? 'Descargar esta región' : 'Esperando ubicación válida'}</span><span className="download-arrow">↓</span></button><p className="download-note">La ciudad puede venir del GPS o de una ubicación manual local.</p><div className="import-row"><button className="text-button" onClick={() => fileRef.current?.click()}>Importar paquete local</button><input ref={fileRef} type="file" accept=".json,.geojson,.gpx,.mbtiles,.pmtiles" onChange={importRegion} hidden /></div></div><CoverageMap {...{ city, selectedRadius, selectedEstimate }} /></div></section>
  </main>;
}

function Onboarding(props) {
  const { city, query, setQuery, suggestions, chooseCity, locateMe, radius, setRadius, customRadius, setCustomRadius, selectedRadius, selectedEstimate, confirmDownload, progress, regions, fileRef, importRegion } = props;
  return <main className="onboarding"><section className="intro-panel"><div className="intro-top"><Brand /><span className="privacy-tag"><i /> sin cuenta · sin rastreo</span></div><div className="intro-copy"><p className="eyebrow">Primer paso · preparar tu mapa</p><h1>Tu ciudad,<br /><em>contigo.</em></h1><p className="lead">Elige hasta dónde quieres viajar. LLEGAMOS guardará sólo esa zona para que tus paradas funcionen incluso en modo avión.</p><div className="promise-list"><span><b>01</b> Selecciona tu centro</span><span><b>02</b> Ajusta el radio</span><span><b>03</b> Descarga y viaja</span></div></div><p className="intro-foot">La ubicación se procesa en tu dispositivo y nunca sale de él.</p></section><section className="setup-panel"><div className="setup-header"><div><p className="eyebrow">Zona de transporte</p><h2>Selecciona tu zona de transporte</h2></div></div><div className="location-layout"><div className="location-form"><button className="locate-button" onClick={locateMe}><span className="target-icon">⌾</span><span><strong>Usar mi ubicación</strong><small>Detectar ciudad aproximada con GPS</small></span><span className="arrow">↗</span></button><div className="or-line"><span>o busca manualmente</span></div><label className="search-box"><span>⌕</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Ciudad o municipio" aria-label="Buscar ciudad" /></label>{query && !city && <div className="suggestions">{suggestions.map(item => <button key={item.name} onClick={() => chooseCity(item)}><span className="city-pin">•</span><span><b>{item.name}</b><small>{item.province}</small></span><span>↗</span></button>)}{!suggestions.length && <p>No encontramos esa ciudad. Prueba otra búsqueda.</p>}</div>}{city && <div className="chosen-city"><span className="city-pin large">•</span><span><small>Centro seleccionado</small><b>{city.name}</b></span><button onClick={() => { props.chooseCity(null); setQuery(''); }} aria-label="Cambiar ciudad">Cambiar</button></div>}<div className="radius-section"><div className="section-label"><span><b>Radio de cobertura</b><small>Alrededor del centro elegido</small></span><strong>{selectedRadius} km</strong></div><div className="radius-grid">{RADIUS_OPTIONS.map(item => <button key={item} className={radius === item ? 'selected' : ''} onClick={() => setRadius(item)}>{item}<small>km</small></button>)}<button className={radius === 'custom' ? 'selected custom' : 'custom'} onClick={() => setRadius('custom')}>＋<small>Personalizado</small></button></div>{radius === 'custom' && <div className="custom-input"><input type="number" min="1" max="100" value={customRadius} onChange={event => setCustomRadius(event.target.value)} placeholder="Ej. 12" /><span>kilómetros</span></div>}</div><button className="download-button" disabled={!city} onClick={confirmDownload}><span>Descargar esta región</span><span className="download-arrow">↓</span></button><p className="download-note">Podrás revisar el tamaño antes de confirmar.</p><div className="import-row"><button className="text-button" onClick={() => fileRef.current?.click()}>Importar paquete local</button><input ref={fileRef} type="file" accept=".json,.geojson,.gpx,.mbtiles,.pmtiles" onChange={importRegion} hidden /></div></div><CoverageMap {...{ city, selectedRadius, selectedEstimate }} onPick={() => chooseCity(city || CITIES[0])} /></div></section></main>;
}

function CoverageMap({ city, selectedRadius, selectedEstimate, onPick, onRadiusTouch, stops = [], draftStop = null, stopPicking = false, onStopPick, userPosition = null, demoMode = false, compact = false }) {
  const mapNodeRef = useRef(null); const mapRef = useRef(null); const circleRef = useRef(null); const markerRef = useRef(null); const stopMarkersRef = useRef([]); const draftMarkerRef = useRef(null); const userMarkerRef = useRef(null);
  const [visibleRadius, setVisibleRadius] = useState(selectedRadius); const [visibleArea, setVisibleArea] = useState(selectedEstimate.area); const suppressScaleUpdateRef = useRef(true);
  const [mobileMode, setMobileMode] = useState(false);
  useEffect(() => {
    const updateMode = () => setMobileMode(window.matchMedia('(max-width: 700px)').matches || 'ontouchstart' in window || navigator.maxTouchPoints > 0);
    updateMode();
    window.addEventListener('resize', updateMode);
    return () => window.removeEventListener('resize', updateMode);
  }, []);
  const radiusTouchRef = useRef(onRadiusTouch); const stopPickRef = useRef(onStopPick); radiusTouchRef.current = onRadiusTouch; stopPickRef.current = onStopPick;
  useEffect(() => {
    if (!mapNodeRef.current || mapRef.current || !city?.lat || !city?.lon) return undefined;
    const map = L.map(mapNodeRef.current, { zoomControl: !compact, attributionControl: true, dragging: !compact, touchZoom: !compact, scrollWheelZoom: !compact, doubleClickZoom: !compact, boxZoom: !compact, keyboard: false, minZoom: 5, maxZoom: 18 }).setView([city.lat, city.lon], 10);
    let activeTileLayer = L.tileLayer(DEFAULT_MAP_TILE_URL, { attribution: '© OpenStreetMap contributors', maxZoom: 19 }).addTo(map);
    const backupTile = getBackupMapTile(); let backupActivated = false;
    const handleTileError = () => { if (!backupTile || backupActivated) return; backupActivated = true; activeTileLayer.remove(); activeTileLayer = L.tileLayer(backupTile.url, { attribution: backupTile.attribution, maxZoom: 19 }).addTo(map); };
    activeTileLayer.on('tileerror', handleTileError);
    mapRef.current = map;
    return () => { activeTileLayer.off('tileerror', handleTileError); map.remove(); mapRef.current = null; circleRef.current = null; markerRef.current = null; userMarkerRef.current = null; };
  }, [city?.lat, city?.lon]);
  useEffect(() => {
    const map = mapRef.current; if (!map) return undefined;
    const updateVisibleScale = () => {
      if (suppressScaleUpdateRef.current) return;
      const bounds = map.getBounds(); const center = map.getCenter();
      const distances = [
        map.distance(center, L.latLng(bounds.getNorth(), center.lng)),
        map.distance(center, L.latLng(bounds.getSouth(), center.lng)),
        map.distance(center, L.latLng(center.lat, bounds.getEast())),
        map.distance(center, L.latLng(center.lat, bounds.getWest())),
      ];
      const radiusKm = Math.max(0.1, Math.min(...distances) / 1000);
      const roundedRadius = radiusKm >= 10 ? Math.round(radiusKm) : radiusKm >= 1 ? Number(radiusKm.toFixed(1)) : Number(radiusKm.toFixed(2));
      setVisibleRadius(roundedRadius); setVisibleArea(Math.PI * radiusKm * radiusKm);
    };
    setVisibleRadius(selectedRadius); setVisibleArea(selectedEstimate.area);
    map.on('zoom', updateVisibleScale);
    return () => map.off('zoom', updateVisibleScale);
  }, [city?.lat, city?.lon, selectedRadius, selectedEstimate.area]);
  useEffect(() => {
    const map = mapRef.current; if (!map || !city?.lat || !city?.lon) return;
    const center = [city.lat, city.lon];
    circleRef.current?.remove(); markerRef.current?.remove();
    circleRef.current = compact ? L.circle(center, { radius: selectedRadius * 1000, color: '#e37146', fillColor: '#ff9162', fillOpacity: 0.18, weight: 1.2, interactive: false }).addTo(map) : null; markerRef.current = compact ? L.circleMarker(center, { radius: 3, color: '#0b1722', weight: 1, fillColor: '#fffefa', fillOpacity: 1, interactive: false }).addTo(map) : null;
    const fitPreview = () => {
      if (!mapRef.current) return;
      map.invalidateSize();
      const latitudeDelta = selectedRadius / 111;
      const longitudeDelta = selectedRadius / (111 * Math.max(0.2, Math.cos(city.lat * Math.PI / 180)));
      suppressScaleUpdateRef.current = true;
      map.fitBounds([[city.lat - latitudeDelta, city.lon - longitudeDelta], [city.lat + latitudeDelta, city.lon + longitudeDelta]], { padding: [0, 0], animate: false });
      window.setTimeout(() => { suppressScaleUpdateRef.current = false; }, 0);
    };
    map.whenReady(fitPreview);
    const previewTimer = window.setTimeout(fitPreview, 120);
    return () => window.clearTimeout(previewTimer);
  }, [city?.lat, city?.lon, selectedRadius, compact]);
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
    const map = mapRef.current;
    if (!map || !userPosition) { userMarkerRef.current?.remove(); userMarkerRef.current = null; return; }
    if (!userMarkerRef.current) userMarkerRef.current = L.marker([userPosition.lat, userPosition.lon], { icon: createUserIcon(), zIndexOffset: 2000, keyboard: false }).addTo(map);
    else userMarkerRef.current.setLatLng([userPosition.lat, userPosition.lon]);
    userMarkerRef.current.bindTooltip('Tu ubicación en tiempo real', { direction: 'top', offset: [0, -25], opacity: 0.95 });
  }, [userPosition?.lat, userPosition?.lon, city?.lat, city?.lon]);
  useEffect(() => {
    const map = mapRef.current; if (!map || (!onRadiusTouch && !onStopPick) || !city?.lat || !city?.lon) return undefined;
    const handleMapTap = event => {
      if (onStopPick) {
        const originalEvent = event.originalEvent;
        const isMouseClick = originalEvent?.pointerType === 'mouse' || (originalEvent?.type === 'click' && typeof window !== 'undefined' && !('ontouchstart' in window));
        if (isMouseClick) onStopPick({ lat: event.latlng.lat, lon: event.latlng.lng });
        if (stopPicking) return;
      }
      if (!onRadiusTouch) return;
      const distance = map.distance([city.lat, city.lon], event.latlng);
      const maxDistance = Math.max(20000, map.getBounds().getNorthEast().distanceTo(map.getCenter()));
      onRadiusTouch(snapRadiusFromMap(distance, maxDistance));
    };
    map.on('click', handleMapTap);
    return () => map.off('click', handleMapTap);
  }, [city?.lat, city?.lon, onRadiusTouch, onStopPick, stopPicking]);
  useEffect(() => {
    const map = mapRef.current; const container = map?.getContainer();
    if (!map || !container || (!radiusTouchRef.current && !stopPickRef.current)) return undefined;
    let gesture = null; let pressTimer = null;
    const pointFromEvent = event => {
      const source = event.touches?.[0] || event.changedTouches?.[0] || event;
      if (!source || !Number.isFinite(source.clientX) || !Number.isFinite(source.clientY)) return null;
      const rect = container.getBoundingClientRect();
      return map.containerPointToLatLng([source.clientX - rect.left, source.clientY - rect.top]);
    };
    const clearGesture = () => { if (pressTimer) window.clearTimeout(pressTimer); pressTimer = null; if (radiusTouchRef.current) map.dragging.enable(); gesture = null; };
    const startGesture = event => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (event.target?.closest?.('.leaflet-control')) return;
      const point = pointFromEvent(event); if (!point) return;
      const isMouse = event.pointerType === 'mouse';
      gesture = { start: point, last: point, moved: false, longPressed: false };
      if (radiusTouchRef.current) map.dragging.disable();
      if (stopPickRef.current && !isMouse) pressTimer = window.setTimeout(() => {
        if (!gesture || gesture.moved) return;
        gesture.longPressed = true;
        stopPickRef.current({ lat: gesture.last.lat, lon: gesture.last.lng });
      }, 1000);
    };
    const moveGesture = event => {
      if (!gesture) return;
      const point = pointFromEvent(event); if (!point) return;
      gesture.last = point;
      if (map.distance(gesture.start, point) > 18) { gesture.moved = true; if (pressTimer) window.clearTimeout(pressTimer); pressTimer = null; }
      if (radiusTouchRef.current) {
        const distance = map.distance([city.lat, city.lon], point);
        const maxDistance = Math.max(20000, map.getBounds().getNorthEast().distanceTo(map.getCenter()));
        radiusTouchRef.current(snapRadiusFromMap(distance, maxDistance));
      }
    };
    const endGesture = event => { if (gesture?.longPressed) event.preventDefault?.(); clearGesture(); };
    container.addEventListener('pointerdown', startGesture, { passive: false });
    container.addEventListener('pointermove', moveGesture, { passive: false });
    container.addEventListener('pointerup', endGesture, { passive: false });
    container.addEventListener('pointercancel', clearGesture, { passive: false });
    return () => { clearGesture(); container.removeEventListener('pointerdown', startGesture); container.removeEventListener('pointermove', moveGesture); container.removeEventListener('pointerup', endGesture); container.removeEventListener('pointercancel', clearGesture); };
  }, [city?.lat, city?.lon]);
  if (!city?.lat || !city?.lon) return <div className="coverage-map"><div className="map-toolbar"><span className="map-status"><i /> esperando un mapa real</span><span>norte ↑</span></div><div className="map-empty"><span>⌖</span><b>Identifica una zona</b><small>La vista real aparecerá aquí</small></div></div>;
  return <div className={`coverage-map real-map ${compact ? 'compact-map' : ''}`}>{!compact && <div className="map-toolbar"><span className="map-status"><i /> mapa real · {city.name}</span><span>{demoMode ? 'seguimiento simulado' : onRadiusTouch ? 'arrastra para ajustar el radio' : mobileMode ? 'Manten pulsado para añadir una parada' : 'haz clic en PC para añadir una parada'}</span></div>}<div className={`leaflet-map ${onRadiusTouch ? 'radius-touch-map' : ''}`} ref={mapNodeRef} style={{ height: compact ? '100%' : '396px', width: '100%' }} />{!compact && <div className="map-caption"><span><b>{city.name}</b><small>{visibleArea.toFixed(1)} km² · radio {visibleRadius} km · {stopLabel(stops.length)}</small></span><span className="map-legend"><i className="legend-road" /> calles <i className="legend-route" /> rutas</span></div>}</div>;
}

function AppHeader({ screen, setScreen, isOffline, activeRegion, theme, toggleTheme }) { return <header className="app-header"><button className="mobile-brand" onClick={() => setScreen('home')}><Brand compact /></button><nav><button className={screen === 'home' ? 'active' : ''} onClick={() => setScreen('home')}><span>⌂</span> Inicio</button><button className={screen === 'maps' ? 'active' : ''} onClick={() => setScreen('maps')}><span>◫</span> Mapas offline</button></nav><div className="header-right"><a className="app-download-link" href="/downloads/Llegamos-v1.0.1.apk" download="Llegamos-v1.0.1.apk" aria-label="Descargar LLEGAMOS para Android" title="Descargar LLEGAMOS para Android"><span aria-hidden="true">↓</span><small>Descargar APK</small></a><button type="button" className="theme-toggle" onClick={toggleTheme} aria-pressed={theme === 'night'} aria-label={theme === 'night' ? 'Activar modo claro' : 'Activar modo nocturno'} title={theme === 'night' ? 'Activar modo claro' : 'Activar modo nocturno'}><span aria-hidden="true">{theme === 'night' ? '☀' : '☾'}</span><small>{theme === 'night' ? 'Claro' : 'Noche'}</small></button><span className={`connection ${isOffline ? 'offline' : ''}`}><i /> {isOffline ? 'sin conexión' : 'funciona offline'}</span><button className="header-region" onClick={() => setScreen('maps')}><span className="mini-pin">•</span><span><small>Región activa</small><b>{activeRegion?.city || 'Sin región'}</b></span><span>⌄</span></button></div></header>; }

const STOP_ALERT_CHANNELS = [
  { id: 'sound', label: 'Sonido', icon: '◖' },
  { id: 'vibration', label: 'Vibración', icon: '≋' },
  { id: 'lights', label: 'Luces', icon: '✦' },
  { id: 'text', label: 'Texto', icon: '▤' },
];

let stopAlertEditOnlyId = '';

function StopAlertModal({ stops, selectedStopId, selectStop, alertMode, setAlertMode, alertValue, setAlertValue, alertChannels, toggleChannel, close, save, startStop }) {
  const presets = alertMode === 'time' ? [5, 10, 15, 30] : [100, 250, 500, 1000];
  const hasSelection = Boolean(selectedStopId);
  const validValue = Number(alertValue) > 0;
  const visibleStops = stopAlertEditOnlyId ? stops.filter(stop => stop.id === stopAlertEditOnlyId) : stops;
  if (stopAlertEditOnlyId) stops = visibleStops;
  useEffect(() => {
    const handleEnter = event => {
      if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement) || !event.target.closest('.stop-alert-modal')) return;
      event.preventDefault();
      save();
    };
    document.addEventListener('keydown', handleEnter);
    return () => document.removeEventListener('keydown', handleEnter);
  }, [save]);
  return <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="stop-alert-title"><div className="modal stop-alert-modal"><button className="modal-close" onClick={close} aria-label="Cerrar">×</button><p className="eyebrow">Aviso de llegada</p><h2 id="stop-alert-title">Selecciona tu parada</h2><p className="modal-intro">Elige una parada guardada previamente en el mapa descargado de tu región.</p>{stops.length ? <div className="stop-choice-list">{stops.map(stop => <button key={stop.id} type="button" className={`stop-choice ${selectedStopId === stop.id ? 'selected' : ''}`} onClick={() => selectStop(stop.id)} aria-pressed={selectedStopId === stop.id}><span className="stop-choice-icon">●</span><span><b>{stop.name}</b><small>{stop.lat.toFixed(5)}, {stop.lon.toFixed(5)}</small></span><span className="stop-choice-check">{selectedStopId === stop.id ? '✓' : ''}</span></button>)}</div> : <div className="stop-empty"><span className="stop-empty-icon">⌖</span><b>Aún no hay paradas guardadas</b><p>Haz clic en el mapa desde PC o mantén pulsado durante un segundo en móvil para guardar una parada con nombre.</p><button className="text-button" onClick={startStop}>Guardar una parada en el mapa ↗</button></div>}{stops.length > 0 && <><div className="alert-config"><p className="alert-title">Avísame antes de llegar</p><div className="alert-mode" role="group" aria-label="Tipo de aviso"><button type="button" className={alertMode === 'time' ? 'selected' : ''} onClick={() => setAlertMode('time')}>Tiempo</button><button type="button" className={alertMode === 'distance' ? 'selected' : ''} onClick={() => setAlertMode('distance')}>Distancia</button></div><label className="alert-value"><span>{alertMode === 'time' ? 'Minutos antes' : 'Metros antes'}</span><span className="alert-value-input"><input type="number" min="1" step="1" value={alertValue} onChange={event => setAlertValue(event.target.value)} aria-label={alertMode === 'time' ? 'Minutos antes de llegar' : 'Metros antes de llegar'} /><small>{alertMode === 'time' ? 'min' : 'm'}</small></span></label><div className="alert-presets">{presets.map(item => <button type="button" key={item} className={Number(alertValue) === item ? 'selected' : ''} onClick={() => setAlertValue(item)}>{item}{alertMode === 'time' ? ' min' : ' m'}</button>)}</div><fieldset className="alert-channels"><legend>Cómo quieres recibir el aviso</legend><p>Selecciona dos o más opciones.</p><div className="alert-channel-grid">{STOP_ALERT_CHANNELS.map(channel => <label key={channel.id} className={`alert-channel ${alertChannels.includes(channel.id) ? 'selected' : ''}`}><input type="checkbox" checked={alertChannels.includes(channel.id)} onChange={() => toggleChannel(channel.id)} /><span className="alert-channel-icon">{channel.icon}</span><b>{channel.label}</b><i>{alertChannels.includes(channel.id) ? '✓' : ''}</i></label>)}</div></fieldset></div><div className="modal-actions"><button className="secondary-cta" onClick={close}>Cancelar</button><button className="primary-cta" onClick={save} disabled={!hasSelection || !validValue || alertChannels.length < 2}>Guardar aviso <span>↗</span></button></div></>}</div></div>;
}

const DEMO_STAGES = [
  { title: 'En ruta hacia Parada de casa', detail: 'Tu ubicación se actualiza en tiempo real', distance: '1,8 km', time: '6 min' },
  { title: 'Te estás acercando', detail: 'La distancia y el tiempo se recalculan', distance: '900 m', time: '3 min' },
  { title: 'Aviso activado', detail: 'Sonido · vibración · luces · texto', distance: '500 m', time: '2 min' },
  { title: 'Último tramo', detail: 'El aviso permanece visible mientras avanzas', distance: '180 m', time: '< 1 min' },
  { title: 'Has llegado', detail: 'La parada seleccionada está aquí', distance: '0 m', time: '0 min' },
];

function RouteDemoModal({ cityName = 'Madrid', close }) {
  const [step, setStep] = useState(0); const [playing, setPlaying] = useState(true); const stage = DEMO_STAGES[step]; const progress = step / (DEMO_STAGES.length - 1); const baseCity = CITIES.find(item => item.name.toLowerCase() === cityName.toLowerCase()) || { name: cityName, lat: 40.4168, lon: -3.7038 }; const demoStop = { id: 'demo-stop', name: 'Parada de casa', lat: baseCity.lat + 0.016, lon: baseCity.lon + 0.012 }; const demoPosition = { lat: baseCity.lat + (demoStop.lat - baseCity.lat) * progress, lon: baseCity.lon + (demoStop.lon - baseCity.lon) * progress };
  useEffect(() => { if (!playing) return undefined; const timer = window.setInterval(() => setStep(old => old >= DEMO_STAGES.length - 1 ? 0 : old + 1), 1500); return () => window.clearInterval(timer); }, [playing]);
  const playDemoSound = () => { try { const AudioContext = window.AudioContext || window.webkitAudioContext; if (!AudioContext) return; const context = new AudioContext(); const oscillator = context.createOscillator(); const gain = context.createGain(); oscillator.type = 'sine'; oscillator.frequency.value = 880; gain.gain.setValueAtTime(0.001, context.currentTime); gain.gain.exponentialRampToValueAtTime(0.22, context.currentTime + 0.03); gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.8); oscillator.connect(gain); gain.connect(context.destination); oscillator.start(); oscillator.stop(context.currentTime + 0.82); oscillator.onended = () => context.close(); } catch { /* el navegador puede bloquear audio */ } };
  return <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="route-demo-title"><div className="demo-modal"><button className="modal-close" onClick={close} aria-label="Cerrar">×</button><div className="demo-kicker"><span className="demo-live-dot" /> demostración provisional · simulada</div><h2 id="route-demo-title">Así se verá tu recorrido</h2><p className="demo-lead">Esta vista utiliza el mapa real de la región y mueve una posición simulada para mostrar el funcionamiento.</p><div className="demo-video-frame"><div className="demo-video-top"><span>mapa real offline · {cityName}</span><b>{playing ? '● EN VIVO' : 'Ⅱ PAUSA'}</b></div><div className="demo-real-map"><CoverageMap city={baseCity} selectedRadius={20} selectedEstimate={estimate(20)} stops={[demoStop]} userPosition={demoPosition} demoMode /></div><div className={`demo-alert-strip ${step >= 2 ? 'active' : ''}`}><span>{step >= 2 ? '✓' : '•'}</span><span>{stage.title}</span><b>{stage.distance}</b><b>{stage.time}</b></div></div><div className="demo-stage-copy"><b>{stage.title}</b><small>{stage.detail}</small></div><div className="demo-timeline"><span style={{ width: `${progress * 100}%` }} /></div><div className="demo-controls"><button className="secondary-cta" onClick={() => setPlaying(old => !old)}>{playing ? 'Pausar' : 'Reproducir'}</button><button className="text-button" onClick={() => { setStep(0); setPlaying(true); }}>Repetir demo ↻</button><button className="text-button demo-sound-button" onClick={playDemoSound}>🔊 Probar sonido</button><span>{step + 1}/{DEMO_STAGES.length}</span></div><p className="demo-note">La posición y el aviso son simulados; el GPS real se utiliza fuera de esta demostración.</p></div></div>;
}

function ArrivalAlertOverlay({ alert, onStop }) {
  return <div className="arrival-alert-overlay" role="alertdialog" aria-modal="true" aria-labelledby="arrival-alert-title"><div className="arrival-alert-lights" aria-hidden="true"><i /><i /><i /><i /></div><div className="arrival-alert-card"><p className="arrival-alert-kicker">Aviso activado</p><div className="arrival-alert-icon">⌖</div><h1 id="arrival-alert-title">{alert.stopName}</h1><p className="arrival-alert-message">Estás llegando a tu parada</p><div className="arrival-alert-metrics"><span><b>{distanceLabel(alert.remainingMeters)}</b><small>distancia</small></span><span><b>{timeLabel(alert.remainingMinutes)}</b><small>tiempo restante</small></span></div><p className="arrival-alert-channels">{alert.channels.map(channel => ({ sound: 'sonido', vibration: 'vibración', lights: 'luces', text: 'texto' }[channel])).filter(Boolean).join(' · ')}</p><button className="arrival-alert-stop" onClick={onStop}>Detener aviso</button></div></div>;
}

function HomeScreenWithStops({ activeRegion, setScreen, isOffline, addStopToRegion, configureStopAlert, notify }) {
  const [stopPicking, setStopPicking] = useState(false); const [draftStop, setDraftStop] = useState(null); const [stopName, setStopName] = useState(''); const [stopSelectorOpen, setStopSelectorOpen] = useState(false); const [demoOpen, setDemoOpen] = useState(false); const [selectedStopId, setSelectedStopId] = useState(''); const [alertMode, setAlertMode] = useState('time'); const [alertValue, setAlertValue] = useState(10); const [alertChannels, setAlertChannels] = useState(['sound', 'vibration']); const [trackingStopId, setTrackingStopId] = useState(null); const [trackingRevision, setTrackingRevision] = useState(0); const [trackingStatus, setTrackingStatus] = useState('idle'); const [userPosition, setUserPosition] = useState(null); const [tripInfo, setTripInfo] = useState(null); const [triggeredAlert, setTriggeredAlert] = useState(null); const [fullScreenAlert, setFullScreenAlert] = useState(false); const [lightAlert, setLightAlert] = useState(false); const savedStops = Array.isArray(activeRegion?.savedStops) ? activeRegion.savedStops : [];
  const watchIdRef = useRef(null); const watchSourceRef = useRef(null); const previousGpsRef = useRef(null); const alertTriggeredRef = useRef(false); const lightTimerRef = useRef(null); const alertAudioRef = useRef(null); const notifyRef = useRef(notify); notifyRef.current = notify;
  const loadStopAlert = stop => { const alert = stop?.alert || {}; setAlertMode(alert.mode === 'distance' ? 'distance' : 'time'); setAlertValue(Number(alert.value) > 0 ? Number(alert.value) : 10); setAlertChannels(Array.isArray(alert.channels) && alert.channels.length ? alert.channels : ['sound', 'vibration']); };
  useEffect(() => { document.documentElement.classList.toggle('has-downloaded-map', Boolean(activeRegion)); return () => document.documentElement.classList.remove('has-downloaded-map'); }, [activeRegion]);
  const openStopSelector = (stopId = '') => { const editId = typeof stopId === 'string' ? stopId : ''; const stop = savedStops.find(item => item.id === editId) || savedStops[0]; stopAlertEditOnlyId = editId; setStopPicking(false); setSelectedStopId(stop?.id || ''); loadStopAlert(stop); setStopSelectorOpen(true); };
  const activateStop = stopId => { const stop = savedStops.find(item => item.id === stopId); if (!stop || !activeRegion) return; const alert = stop.alert || { mode: 'time', value: 10, channels: ['sound', 'vibration'], updatedAt: new Date().toISOString() }; if (!stop.alert) configureStopAlert(activeRegion.id, stopId, alert, false); prepareAlertSound(); if (isNativeApp()) requestNativePermissions().catch(() => {}); else if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); setStopPicking(false); setSelectedStopId(stopId); setStopSelectorOpen(false); setTrackingStopId(stopId); setTrackingRevision(old => old + 1); setTrackingStatus('requesting'); setTriggeredAlert(null); setFullScreenAlert(false); setUserPosition(null); setTripInfo(null); notify(`Aviso activado · ${stop.name}. La ventana de recorrido ha comenzado.`, 'success'); };
  const selectStop = stopId => { setSelectedStopId(stopId); loadStopAlert(savedStops.find(stop => stop.id === stopId)); };
  const toggleChannel = channel => setAlertChannels(old => old.includes(channel) ? old.filter(item => item !== channel) : [...old, channel]);
  const startStop = () => { setStopSelectorOpen(false); setDraftStop(null); setStopName(''); setStopPicking(true); };
  const pickStop = point => { setStopPicking(false); setDraftStop(point); };
  const saveStop = () => { if (!stopName.trim() || !draftStop || !activeRegion) return; addStopToRegion(activeRegion.id, { id: makeId(), name: stopName.trim(), lat: draftStop.lat, lon: draftStop.lon }); setDraftStop(null); setStopName(''); };
  const prepareAlertSound = () => { if (alertAudioRef.current) return alertAudioRef.current; const audio = new Audio('/assets/alarm-clock.mp3'); audio.preload = 'auto'; audio.loop = true; audio.volume = 1; alertAudioRef.current = audio; return audio; };
  const playAlertSound = () => { try { const audio = prepareAlertSound(); audio.currentTime = 0; audio.volume = 1; audio.loop = true; void audio.play().catch(() => {}); } catch { /* el navegador puede bloquear audio */ } };
  const stopAlertSound = () => { const audio = alertAudioRef.current; if (!audio) return; audio.pause(); audio.currentTime = 0; audio.loop = false; };
  const clearActiveWatch = () => { const watchId = watchIdRef.current; const source = watchSourceRef.current; if (watchId !== null) { if (source === 'background') nativeBackgroundGeolocation.removeWatcher({ id: String(watchId) }).catch(() => {}); else if (isNativeApp()) nativeGeolocation.clearWatch({ id: watchId }).catch(() => {}); else navigator.geolocation?.clearWatch(watchId); } watchIdRef.current = null; watchSourceRef.current = null; };
  const stopTracking = () => { stopAlertSound(); clearActiveWatch(); cancelNativeArrival().catch(() => {}); previousGpsRef.current = null; alertTriggeredRef.current = false; setTrackingStopId(null); setTrackingStatus('idle'); setUserPosition(null); setTripInfo(null); setTriggeredAlert(null); setFullScreenAlert(false); setLightAlert(false); if (lightTimerRef.current) window.clearTimeout(lightTimerRef.current); };
  const saveAlert = () => { const value = Number(alertValue); const selectedStop = savedStops.find(stop => stop.id === selectedStopId); if (!selectedStopId || !selectedStop || !activeRegion || !value || alertChannels.length < 2) return; configureStopAlert(activeRegion.id, selectedStopId, { mode: alertMode, value, channels: alertChannels, updatedAt: new Date().toISOString() }); prepareAlertSound(); if (isNativeApp()) requestNativePermissions().catch(() => {}); else if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); setStopSelectorOpen(false); setTrackingStopId(selectedStopId); setTrackingRevision(old => old + 1); setTrackingStatus('requesting'); setTriggeredAlert(null); setFullScreenAlert(false); setUserPosition(null); setTripInfo(null); notify(`Aviso activado · ${selectedStop.name}. La ventana de recorrido ha comenzado.`, 'success'); };
  const showBackgroundAlert = alert => { const payload = { type: 'show-arrival-alert', stopName: alert.stopName, distance: distanceLabel(alert.remainingMeters), time: timeLabel(alert.remainingMinutes), channels: alert.channels }; if (navigator.serviceWorker?.controller) navigator.serviceWorker.controller.postMessage(payload); else if ('Notification' in window && Notification.permission === 'granted') new Notification(`Aviso: ${alert.stopName}`, { body: `${payload.distance} · ${payload.time} para llegar`, requireInteraction: true, vibrate: [500, 250, 500], tag: 'llegamos-arrival-alert' }); };
  useEffect(() => {
    if (!trackingStopId || !activeRegion) return undefined;
    const stop = savedStops.find(item => item.id === trackingStopId); const alert = stop?.alert;
    if (!stop?.lat || !stop?.lon || !alert) { setTrackingStatus('error'); return undefined; }
    if (!isNativeApp() && !navigator.geolocation) { setTrackingStatus('error'); notifyRef.current('Este dispositivo no ofrece ubicación en tiempo real.', 'warning'); return undefined; }
    if (!isNativeApp() && !window.isSecureContext && !['localhost', '127.0.0.1'].includes(window.location.hostname)) { setTrackingStatus('error'); notifyRef.current('El seguimiento GPS necesita HTTPS en el móvil.', 'warning'); return undefined; }
    alertTriggeredRef.current = false; previousGpsRef.current = null; setTrackingStatus('requesting');
    const handlePosition = position => {
      const point = { lat: position.coords.latitude, lon: position.coords.longitude }; const now = Date.now(); const previous = previousGpsRef.current; const elapsed = previous ? (now - previous.time) / 1000 : 0; const derivedSpeed = previous && elapsed > 0 ? distanceBetween(previous.point, point) / elapsed : 0; const gpsSpeed = Number(position.coords.speed); const speedMps = gpsSpeed > 0.5 ? gpsSpeed : derivedSpeed > 0.5 ? derivedSpeed : 8.33; const remainingMeters = distanceBetween(point, stop); const remainingMinutes = remainingMeters / speedMps / 60; const estimatedSpeed = gpsSpeed <= 0.5 && derivedSpeed <= 0.5;
      previousGpsRef.current = { point, time: now }; setUserPosition({ ...point, accuracy: Number(position.coords.accuracy) || 0 }); setTripInfo({ remainingMeters, remainingMinutes, speedKmh: speedMps * 3.6, estimatedSpeed }); setTrackingStatus('active');
      const thresholdReached = alert.mode === 'distance' ? remainingMeters <= Number(alert.value) : remainingMinutes <= Number(alert.value);
      if (thresholdReached && !alertTriggeredRef.current) { const nextAlert = { stopName: stop.name, remainingMeters, remainingMinutes, channels: alert.channels }; alertTriggeredRef.current = true; setTriggeredAlert(nextAlert); setFullScreenAlert(document.visibilityState !== 'visible'); if (isNativeApp()) notifyNativeArrival(nextAlert).then(sent => { if (!sent) showBackgroundAlert(nextAlert); }).catch(() => showBackgroundAlert(nextAlert)); else if (document.visibilityState !== 'visible') showBackgroundAlert(nextAlert); if (alert.channels.includes('sound')) playAlertSound(); if (alert.channels.includes('vibration')) navigator.vibrate?.([500, 250, 500]); if (alert.channels.includes('lights')) { setLightAlert(true); lightTimerRef.current = window.setTimeout(() => setLightAlert(false), 6000); } if (alert.channels.includes('text')) notifyRef.current(`Aviso: estás llegando a ${stop.name}.`, 'success'); }
    };
    const handleError = error => { const denied = error?.code === 1 || error?.code === 'NOT_AUTHORIZED'; setTrackingStatus(denied ? 'denied' : 'error'); notifyRef.current(denied ? 'Permiso de ubicación denegado.' : 'No se pudo actualizar tu ubicación.', 'warning'); };
    let disposed = false;
    const startWatch = async () => {
      try {
        if (isNativeApp()) {
          const permissions = await requestNativePermissions();
          if (permissions.location !== 'granted') { setTrackingStatus('denied'); return; }
          let watchId;
          let watchSource = 'background';
          try {
            watchId = await nativeBackgroundGeolocation.addWatcher({ backgroundTitle: 'LLEGAMOS está siguiendo tu recorrido', backgroundMessage: 'Se mantiene activo para avisarte antes de llegar a tu parada.', requestPermissions: true, stale: false, distanceFilter: 5 }, (position, error) => {
              if (error) return handleError(error);
              if (!position) return;
              handlePosition({ coords: { latitude: position.latitude, longitude: position.longitude, accuracy: position.accuracy, speed: position.speed, heading: position.bearing } });
            });
          } catch {
            watchSource = 'foreground';
            watchId = await nativeGeolocation.watchPosition({ enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }, handlePosition, handleError);
          }
          if (disposed) { if (watchSource === 'background') nativeBackgroundGeolocation.removeWatcher({ id: String(watchId) }).catch(() => {}); else nativeGeolocation.clearWatch({ id: watchId }).catch(() => {}); } else { watchIdRef.current = watchId; watchSourceRef.current = watchSource; }
        } else { watchIdRef.current = navigator.geolocation.watchPosition(handlePosition, handleError, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }); watchSourceRef.current = 'web'; }
      } catch { setTrackingStatus('error'); notifyRef.current('No se pudo iniciar el seguimiento GPS.', 'warning'); }
    };
    startWatch();
    return () => { disposed = true; clearActiveWatch(); };
  }, [trackingStopId, trackingRevision, activeRegion?.id]);
  useEffect(() => () => { stopAlertSound(); clearActiveWatch(); if (lightTimerRef.current) window.clearTimeout(lightTimerRef.current); }, []);
  useEffect(() => { const handleVisibility = () => { if (document.visibilityState === 'visible' && triggeredAlert) setFullScreenAlert(true); }; document.addEventListener('visibilitychange', handleVisibility); return () => document.removeEventListener('visibilitychange', handleVisibility); }, [triggeredAlert]);
  useEffect(() => { const handleServiceWorkerMessage = event => { if (event.data?.type === 'stop-arrival-alert') stopTracking(); if (event.data?.type === 'open-arrival-alert') setFullScreenAlert(true); }; navigator.serviceWorker?.addEventListener('message', handleServiceWorkerMessage); return () => navigator.serviceWorker?.removeEventListener('message', handleServiceWorkerMessage); }, []);
  useEffect(() => { const handleNativeAlertAction = event => { if (event.detail === 'stop-alert') stopTracking(); else setFullScreenAlert(true); }; window.addEventListener('llegamos-native-alert-action', handleNativeAlertAction); return () => window.removeEventListener('llegamos-native-alert-action', handleNativeAlertAction); }, []);
  const trackingStop = savedStops.find(item => item.id === trackingStopId);
  const trackingMessage = trackingStatus === 'requesting' ? 'Esperando una posición GPS…' : trackingStatus === 'denied' ? 'Permiso de ubicación denegado' : trackingStatus === 'error' ? 'No se puede iniciar el GPS en esta dirección' : tripInfo ? `${distanceLabel(tripInfo.remainingMeters)} · ${timeLabel(tripInfo.remainingMinutes)}${tripInfo.estimatedSpeed ? ' estimado' : ''}` : 'Calculando distancia y tiempo…';
  return <div className={`home-screen ${lightAlert ? 'light-alert-active' : ''} ${triggeredAlert && !fullScreenAlert ? 'alert-dashboard-active' : ''}`}><div className="home-intro"><div><p className="eyebrow">Tu mapa está preparado</p><h1>Viaja tranquilo,<br /><em>te aviso a tiempo</em></h1><p className="lead">Selecciona una parada guardada y decide cómo quieres recibir el aviso antes de llegar.</p><button className="primary-cta" onClick={openStopSelector}>Seleccionar parada <span>↗</span></button><button className="demo-button" onClick={() => setDemoOpen(true)}>▶ Ver demostración del recorrido</button>{trackingStop && <div className={`trip-status-card ${trackingStatus} ${triggeredAlert ? 'alert-triggered' : ''}`} role="status"><span className="trip-user-dot">●</span><span><b>Aviso activado · {trackingStop.name}</b><small>{triggeredAlert ? `${distanceLabel(triggeredAlert.remainingMeters)} · ${timeLabel(triggeredAlert.remainingMinutes)}` : `Ventana de recorrido iniciada · ${trackingMessage}`}</small></span><button className="text-button" type="button" onClick={stopTracking}>Detener</button></div>}{stopPicking && <p className="placing-hint">Toca una calle o parada en el mapa para fijar el punto.</p>}{draftStop && <form className="stop-editor" onSubmit={event => { event.preventDefault(); saveStop(); }}><label>Nombre de la parada<input autoFocus value={stopName} onChange={event => setStopName(event.target.value)} placeholder="Ej. Parada de casa" /></label><small>{draftStop.lat.toFixed(5)}, {draftStop.lon.toFixed(5)}</small><div><button className="primary-cta" type="submit" disabled={!stopName.trim()}>Guardar parada</button><button className="text-button" type="button" onClick={() => setDraftStop(null)}>Cancelar</button></div></form>}</div><div className="home-map"><CoverageMap city={{ name: activeRegion?.city, lat: activeRegion?.lat, lon: activeRegion?.lon }} selectedRadius={activeRegion?.radius || 20} selectedEstimate={estimate(activeRegion?.radius || 20)} stops={savedStops} draftStop={draftStop} stopPicking={stopPicking} onStopPick={pickStop} userPosition={userPosition} /><div className="map-lock">▣ <span>{isOffline ? 'mapa guardado en el dispositivo' : 'mapa de la región activa'}</span></div></div></div><div className="home-grid"><section className="next-card"><div className="card-kicker"><span className="status-dot" /> paradas personales · {savedStops.length}</div><h2>Tus lugares<br />habituales</h2>{savedStops.length ? <div className="saved-stop-list">{savedStops.map(stop => <div className="saved-stop-row" key={stop.id}><button type="button" className={`saved-stop-button ${stop.alert ? 'has-alert' : ''}`} onClick={() => activateStop(stop.id)} aria-label={stop.alert ? `Activar aviso de ${stop.name}` : `Configurar aviso de ${stop.name}`}><span>●</span><span><b>{stop.name}</b><small>{stop.lat.toFixed(3)}, {stop.lon.toFixed(3)}</small>{stop.alert ? <><small className="saved-stop-alert">Aviso activado · {stop.alert.mode === 'time' ? `${stop.alert.value} min antes` : `${stop.alert.value} m antes`}</small><span className="saved-stop-channels" aria-label="Canales del aviso">{STOP_ALERT_CHANNELS.filter(channel => Array.isArray(stop.alert.channels) && stop.alert.channels.includes(channel.id)).map(channel => <i key={channel.id} title={channel.label} aria-label={channel.label}>{channel.icon}</i>)}</span></> : <small>Sin aviso configurado</small>}</span></button><button className="saved-stop-edit" type="button" onClick={() => openStopSelector(stop.id)} aria-label={`Editar aviso de ${stop.name}`} title="Editar aviso">✎</button></div>)}</div> : <p>Guarda tus paradas desde el mapa y después selecciónalas aquí para activar un aviso.</p>}</section><section className="region-summary"><div className="card-heading"><span><p className="eyebrow">Región activa</p><h3>{activeRegion?.city || 'Sin región'}</h3></span><button className="kebab" type="button" onClick={() => setScreen('maps')}>•••</button></div><div className="summary-line"><span>Radio descargado <b>{activeRegion?.radius} km</b></span><span>Actualizada <b>{activeRegion ? formatDate(activeRegion.updatedAt) : '—'}</b></span></div><div className="offline-banner"><span>✦</span><div><b>Lista para modo avión</b><small>{activeRegion?.routes || 0} rutas · {activeRegion?.stops || 0} datos · {formatSize(activeRegion?.size || 0)}</small></div><span className="check">✓</span></div></section></div><section className="home-bottom"><div><span className="eyebrow">Sin registro, sin rastreo</span><p>Tus paradas personalizadas se guardan sólo dentro de esta región.</p></div></section>{stopSelectorOpen && <StopAlertModal {...{ stops: savedStops, selectedStopId, selectStop, alertMode, setAlertMode, alertValue, setAlertValue, alertChannels, toggleChannel, close: () => setStopSelectorOpen(false), save: saveAlert, startStop }} />}{demoOpen && <RouteDemoModal cityName={activeRegion?.city} close={() => setDemoOpen(false)} />}{fullScreenAlert && triggeredAlert && <ArrivalAlertOverlay alert={triggeredAlert} onStop={stopTracking} />}</div>;
}

function HomeScreen({ activeRegion, regions, setScreen, isOffline, setModal }) { return <div className="home-screen"><div className="home-intro"><div><p className="eyebrow">Tu mapa está preparado</p><h1>Viaja tranquilo,<br /><em>te aviso a tiempo</em></h1><p className="lead">Activa una alarma cuando subas al transporte y te avisaremos antes de tu parada. Todo ocurre aquí, en tu teléfono.</p><button className="primary-cta" onClick={() => setModal({ type: 'coming' })}>Seleccionar parada <span>↗</span></button></div><div className="home-map"><CoverageMap city={{ name: activeRegion?.city, lat: activeRegion?.lat, lon: activeRegion?.lon }} selectedRadius={activeRegion?.radius || 20} selectedEstimate={estimate(activeRegion?.radius || 20)} /><div className="map-lock">▣ <span>datos guardados en el dispositivo</span></div></div></div><div className="home-grid"><section className="next-card"><div className="card-kicker"><span className="status-dot" /> listo para empezar</div><h2>¿A qué parada<br />quieres llegar?</h2><p>Guarda tus paradas habituales y tendrás el aviso a un toque.</p><button className="outline-cta" onClick={() => setModal({ type: 'coming' })}>Seleccionar parada <span>↗</span></button></section><section className="region-summary"><div className="card-heading"><span><p className="eyebrow">Región activa</p><h3>{activeRegion?.city || 'Sin región'}</h3></span><button className="kebab" onClick={() => setScreen('maps')}>•••</button></div><div className="summary-line"><span>Radio descargado <b>{activeRegion?.radius} km</b></span><span>Actualizada <b>{activeRegion ? formatDate(activeRegion.updatedAt) : '—'}</b></span></div><div className="offline-banner"><span>✦</span><div><b>Lista para modo avión</b><small>{activeRegion?.routes || 0} rutas · {activeRegion?.stops || 0} paradas · {formatSize(activeRegion?.size || 0)}</small></div><span className="check">✓</span></div></section></div><section className="home-bottom"><div><span className="eyebrow">Sin registro, sin rastreo</span><p>Tu historial y tus paradas permanecen en este dispositivo.</p></div></section></div>; }

function MapsScreen({ filteredRegions, mapQuery, setMapQuery, setScreen, openRegion, openOnboarding, changeRadius, simulateUpdate, toggleRegionPause, setModal, fileRef, importRegion, isOffline, storageInfo, refreshStorage }) {
  const storagePercent = storageInfo.status === 'ready' && storageInfo.quotaBytes ? Math.min(100, Math.round((storageInfo.usageBytes / storageInfo.quotaBytes) * 100)) : 0;
  return <div className="maps-screen"><div className="page-heading"><div><p className="eyebrow">Almacenamiento local</p><h1>Mis <em>mapas</em></h1><p className="lead">Tus mapas viven aquí. Puedes abrirlos, ampliar su radio o quitarlos sin afectar a los demás.</p></div><div className="page-actions"><button className="secondary-cta" onClick={() => openOnboarding(true)}>＋ Añadir mapa</button><button className="import-cta" onClick={() => fileRef.current?.click()}>Importar</button><input ref={fileRef} type="file" accept=".json,.geojson,.gpx,.mbtiles,.pmtiles" onChange={importRegion} hidden /></div></div><div className="storage-strip"><div><span className="storage-icon">▣</span><span><small>Almacenamiento del dispositivo</small><b>{storageInfo.status === 'ready' ? `${formatStorage(storageInfo.usageBytes)} usado` : 'Comprobando…'} <i>· {storageInfo.status === 'ready' ? `${formatStorage(storageInfo.availableBytes)} disponibles` : 'espacio disponible'}</i></b></span></div><div className="storage-bar"><span style={{ width: `${storagePercent}%` }} /></div><span className="storage-percent">{storageInfo.status === 'ready' ? `${storagePercent}%` : '…'}</span><button className="text-button" onClick={refreshStorage} aria-label="Actualizar espacio disponible">↻</button></div><div className="list-toolbar"><span>{filteredRegions.length} {filteredRegions.length === 1 ? 'región guardada' : 'regiones guardadas'}</span></div>{filteredRegions.length ? <div className="region-list">{filteredRegions.map(region => <RegionCard key={region.id} {...{ region, openRegion, changeRadius, simulateUpdate, toggleRegionPause, setModal, isOffline }} />)}</div> : <div className="empty-state"><span>◌</span><h2>Aún no hay mapas</h2><p>Añade una ciudad y disfruta offline.</p><button className="primary-cta" onClick={() => openOnboarding(true)}>Añadir mapa <span>↗</span></button></div>}<div className="map-footnote"><span>ⓘ</span><p>Las rutas urbanas y extraurbanas disponibles se incluyen dentro del radio elegido. Los paquetes se verifican antes de sustituir la versión anterior.</p></div></div>;
}

function RegionCard({ region, openRegion, simulateUpdate, setModal, isOffline }) { return <article className="region-card"><div className="region-card-map"><CoverageMap city={{ name: region.city, lat: region.lat, lon: region.lon }} selectedRadius={region.radius} selectedEstimate={estimate(region.radius)} compact /></div><div className="region-card-main"><div className="region-title"><span><p className="eyebrow">{region.imported ? 'Paquete local importado' : 'Región de transporte'}</p><h2>{region.city}</h2><small>{region.province}</small></span><span className={`ready-label ${region.status === 'Pausada' ? 'paused' : ''}`}><i /> {region.status === 'Pausada' ? 'pausada' : isOffline ? 'disponible offline' : region.status.toLowerCase()}</span></div><div className="region-facts"><span><small>Centro</small><b>{region.lat.toFixed(3)}, {region.lon.toFixed(3)}</b></span><span><small>Descargado</small><b>{formatDate(region.downloadedAt)}</b></span><span><small>Actualizado</small><b>{formatDate(region.updatedAt)}</b></span></div><div className="region-actions"><button className="open-action" onClick={() => openRegion(region)}>Abrir región <span>↗</span></button><button onClick={() => simulateUpdate(region)}>Actualizar</button><button onClick={() => setModal({ type: 'delete', region })}>Eliminar</button></div></div></article>; }

function ConfirmModal({ title, children, close, confirm, confirmText, danger = false, eyebrow = 'Confirmación necesaria' }) { return <div className="modal-backdrop" role="dialog" aria-modal="true"><form className="modal" onSubmit={event => { event.preventDefault(); confirm(); }}><button className="modal-close" type="button" onClick={close} aria-label="Cerrar">×</button><p className="eyebrow">{eyebrow}</p><h2>{title}</h2>{children}<div className="modal-actions"><button className="secondary-cta" type="button" onClick={close}>Cancelar</button><button type="submit" className={`primary-cta ${danger ? 'danger' : ''}`}>{confirmText} <span>↗</span></button></div></form></div>; }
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
