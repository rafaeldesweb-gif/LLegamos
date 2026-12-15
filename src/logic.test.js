import { describe, expect, it } from 'vitest';
import { canExpandRegion, estimateMap, isValidImportedRegion, radiusArea } from './logic';

describe('offline region logic', () => {
  it('calculates the circular coverage area', () => {
    expect(radiusArea(5)).toBeCloseTo(78.5398, 3);
  });

  it('never estimates a download below the package minimum', () => {
    expect(estimateMap(1).size).toBeGreaterThanOrEqual(18);
    expect(estimateMap(10).size).toBeGreaterThan(estimateMap(5).size);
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
