import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAutocannonHeat,
  AttackTokenPool,
  calculateSplashDamage,
  computeCompassHeading,
  computeDirectionalMoveVelocity,
  computeTwistDegrees,
  getWaveComposition,
  pickNearestProximityTarget,
  rayHitSphereDistance,
  stepLegYawTowardVelocity,
  stepWeaponHeat,
} from './rules';

test('weapon heat overheats at 100 and clears with hysteresis below 16', () => {
  let state = { heat: 95, overheated: false };
  state = applyAutocannonHeat(state, false, 10);
  assert.equal(state.heat, 100);
  assert.equal(state.overheated, true);

  // Cool slightly to ~74 -> still overheated
  state = stepWeaponHeat(state, 1.0);
  assert.equal(state.overheated, true);

  // Cool down past 16 -> clears overheat lock
  state = stepWeaponHeat(state, 3.0);
  assert.equal(state.overheated, false);
});

test('cryo coolant buff cuts autocannon heat generation', () => {
  const normal = applyAutocannonHeat({ heat: 0, overheated: false }, false, 10);
  const buffed = applyAutocannonHeat({ heat: 0, overheated: false }, true, 10);
  assert.ok(buffed.heat < normal.heat * 0.5);
});

test('splash damage falls off linearly and zeroes outside radius', () => {
  assert.equal(calculateSplashDamage(100, 0, 10), 100);
  assert.ok(calculateSplashDamage(100, 5, 10) > 60 && calculateSplashDamage(100, 5, 10) < 75);
  assert.equal(calculateSplashDamage(100, 10, 10), 0);
  assert.equal(calculateSplashDamage(100, 14, 10), 0);
});

test('waist twist angle wraps into [-180, 180] and compass heading maps cardinals', () => {
  assert.equal(computeTwistDegrees(Math.PI / 2, 0), 90);
  assert.equal(computeTwistDegrees(-Math.PI, Math.PI), 0);
  assert.deepEqual(computeCompassHeading(0), { bearingDeg: 0, cardinal: 'N' });
  assert.deepEqual(computeCompassHeading(-Math.PI / 2), { bearingDeg: 90, cardinal: 'E' });
});

test('AttackTokenPool enforces concurrency cap cleanly', () => {
  const pool = new AttackTokenPool(2);
  assert.equal(pool.request('e1'), true);
  assert.equal(pool.request('e2'), true);
  assert.equal(pool.request('e3'), false);
  pool.release('e1');
  assert.equal(pool.request('e3'), true);
  assert.equal(pool.activeCount(), 2);
});

test('getWaveComposition returns diverse enemy archetypes', () => {
  const w2 = getWaveComposition(2);
  assert.ok(w2.includes('scout'));
  assert.ok(w2.includes('turret'));
  assert.ok(w2.includes('charger'));
});

test('computeDirectionalMoveVelocity moves directly in camera-relative stick direction', () => {
  // Facing north (torsoYaw = 0): push forward -> -Z; push right -> +X
  const fwd = computeDirectionalMoveVelocity(0, 1, 0, 16);
  assert.ok(Math.abs(fwd.vx) < 0.001);
  assert.ok(Math.abs(fwd.vz + 16) < 0.001);

  const right = computeDirectionalMoveVelocity(1, 0, 0, 16);
  assert.ok(Math.abs(right.vx - 16) < 0.001);
  assert.ok(Math.abs(right.vz) < 0.001);

  // Facing east (torsoYaw = -PI/2): push forward -> +X
  const eastFwd = computeDirectionalMoveVelocity(0, 1, -Math.PI / 2, 20);
  assert.ok(Math.abs(eastFwd.vx - 20) < 0.001);
  assert.ok(Math.abs(eastFwd.vz) < 0.001);
});

test('stepLegYawTowardVelocity reverses stride cleanly instead of spinning 180 degrees', () => {
  // Moving straight south (+Z) while legs face north (legYaw = 0)
  const step = stepLegYawTowardVelocity(0, 0, 14, 0.05, 6.5);
  assert.equal(step.strideSign, -1);
  assert.ok(Math.abs(step.legYaw) < 0.05);

  // Moving diagonally forward-right -> positive stride and smooth turn toward heading
  const diag = stepLegYawTowardVelocity(0, 10, -10, 0.1, 6.5);
  assert.equal(diag.strideSign, 1);
  assert.ok(diag.legYaw < 0 && diag.legYaw > -Math.PI / 4);
});

test('rayHitSphereDistance detects enemies along crosshair direction and rejects off-axis/behind', () => {
  const origin = { x: 0, y: 4, z: 0 };
  const dir = { x: 0, y: 0, z: -1 };
  const hit = rayHitSphereDistance(origin, dir, { id: 'e1', x: 0.8, y: 4.2, z: -30, radius: 2.0 }, 80);
  assert.ok(hit !== null && Math.abs(hit - 30) < 0.01);

  const miss = rayHitSphereDistance(origin, dir, { id: 'e2', x: 10, y: 4, z: -30, radius: 2.0 }, 80);
  assert.equal(miss, null);

  const behind = rayHitSphereDistance(origin, dir, { id: 'e3', x: 0, y: 4, z: 20, radius: 2.0 }, 80);
  assert.equal(behind, null);
});

test('pickNearestProximityTarget selects closest target inside range only', () => {
  const enemies = [
    { id: 'far', x: 0, z: -80 },
    { id: 'mid', x: 15, z: -32 },
    { id: 'near', x: 4, z: -18 },
  ];
  assert.equal(pickNearestProximityTarget(0, 0, enemies, 48)?.id, 'near');
  assert.equal(pickNearestProximityTarget(0, 0, enemies, 10), null);
});
