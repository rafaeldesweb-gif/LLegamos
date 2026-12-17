export const radiusArea = (radius) => Math.PI * radius * radius;

export const MAP_RADIUS_OPTIONS = [20, 30, 50, 100];
export const DEFAULT_MAP_RADIUS = MAP_RADIUS_OPTIONS[0];

export const estimateMap = (radius) => ({
  area: radiusArea(radius),
  size: Math.max(18, 12 + radius * radius * 2.35 + radius * 1.8),
});

export const canExpandRegion = (currentRadius, nextRadius) => Number(nextRadius) > Number(currentRadius) && Number(nextRadius) <= 100;

export const isValidImportedRegion = (value) => Boolean(value && (value.city || value.name) && Number(value.radius || 0) > 0);
