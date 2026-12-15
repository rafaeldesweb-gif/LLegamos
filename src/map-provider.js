import { Protocol } from 'pmtiles';

export const DEFAULT_MAP_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

export function getBackupMapTile() {
  const explicitUrl = String(import.meta.env.VITE_MAP_TILE_BACKUP_URL || '').trim();
  if (explicitUrl) return { url: explicitUrl, attribution: 'Proveedor de mapas configurado por LLEGAMOS' };
  const mapTilerKey = String(import.meta.env.VITE_MAPTILER_KEY || '').trim();
  if (mapTilerKey) return { url: `https://api.maptiler.com/maps/streets/{z}/{x}/{y}.png?key=${encodeURIComponent(mapTilerKey)}`, attribution: '© MapTiler © OpenStreetMap contributors' };
  return null;
}

export function registerPmtilesProtocol(maplibregl) {
  if (!maplibregl || typeof maplibregl.addProtocol !== 'function') return null;
  const protocol = new Protocol();
  maplibregl.addProtocol('pmtiles', protocol.tile);
  return protocol;
}
