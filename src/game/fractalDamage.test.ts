import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyDamageTier,
  generateCockpitCanopyCracks,
  generateFractalCracks,
  generateFractalShards,
} from './fractalDamage';

test('classifyDamageTier transitions cleanly across HP ratios', () => {
  assert.equal(classifyDamageTier(100, 100), 'intact');
  assert.equal(classifyDamageTier(70, 100), 'hairline');
  assert.equal(classifyDamageTier(45, 100), 'fractured');
  assert.equal(classifyDamageTier(20, 100), 'critical');
  assert.equal(classifyDamageTier(0, 100), 'shattered');
});

test('generateFractalCracks is deterministic per seed and branches with energy', () => {
  const a = generateFractalCracks(64, 64, 48, 1.0, 12345, 3);
  const b = generateFractalCracks(64, 64, 48, 1.0, 12345, 3);
  assert.equal(a.length, b.length);
  assert.deepEqual(a[0], b[0]);
  assert.ok(a.length > 20, `Expected rich recursive crack network, got ${a.length} segments`);
});

test('generateFractalShards splits face into valid non-degenerate polygons conserving area', () => {
  const shards = generateFractalShards(8, 6, 3, 99123);
  assert.ok(shards.length >= 4 && shards.length <= 16);
  let totalArea = 0;
  for (const s of shards) {
    assert.ok(s.points.length >= 3);
    assert.ok(s.area > 0);
    totalArea += s.area;
  }
  assert.ok(Math.abs(totalArea - 48) < 4.0, `Expected conserved area ~48, got ${totalArea}`);
});

test('generateCockpitCanopyCracks escalates fracture density as player HP falls', () => {
  assert.equal(generateCockpitCanopyCracks(95).length, 0);
  const tier1 = generateCockpitCanopyCracks(65).length;
  const tier3 = generateCockpitCanopyCracks(25).length;
  const tier4 = generateCockpitCanopyCracks(12).length;
  assert.ok(tier1 >= 1);
  assert.ok(tier3 > tier1);
  assert.ok(tier4 >= tier3);
});
