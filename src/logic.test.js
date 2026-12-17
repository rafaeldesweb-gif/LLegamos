import { describe, expect, it } from 'vitest';
import { canExpandRegion, DEFAULT_MAP_RADIUS, estimateMap, isValidImportedRegion, MAP_RADIUS_OPTIONS, radiusArea } from './logic';

describe('offline region logic', () => {
  it('calculates the circular coverage area', () => {
    expect(radiusArea(5)).toBeCloseTo(78.5398, 3);
  });

  it('never estimates a download below the package minimum', () => {
    expect(estimateMap(1).size).toBeGreaterThanOrEqual(18);
    expect(estimateMap(10).size).toBeGreaterThan(estimateMap(5).size);
  });

  it('offers the supported download radii and starts with the smallest one', () => {
    expect(MAP_RADIUS_OPTIONS).toEqual([20, 30, 50, 100]);
    expect(DEFAULT_MAP_RADIUS).toBe(20);
    expect(estimateMap(20).size).toBe(988);
    expect(estimateMap(100).size).toBe(23692);
  });

  it('only allows expanding a region, not silently shrinking it', () => {
    expect(canExpandRegion(5, 10)).toBe(true);
    expect(canExpandRegion(10, 5)).toBe(false);
    expect(canExpandRegion(5, 101)).toBe(false);
  });

  it('validates a local region import', () => {
    expect(isValidImportedRegion({ city: 'Toledo', radius: 5 })).toBe(true);
    expect(isValidImportedRegion({ city: 'Toledo', radius: 0 })).toBe(false);
  });
});
