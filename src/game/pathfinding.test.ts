import test from 'node:test';
import assert from 'node:assert/strict';
import { createSector04Blueprint, groundHeightAt } from './levelData';
import {
  buildNavGrid,
  computeFlankTarget,
  computeSeparationForce,
  findPath,
  refreshNavGridObstacles,
} from './pathfinding';

test('terrain heightfield provides flat spawn, depressed trench, raised ridge, and outer cliffs', () => {
  const spawnH = groundHeightAt(0, 54);
  const trenchH = groundHeightAt(-45, 0);
  const ridgeH = groundHeightAt(48, 0);
  const cliffH = groundHeightAt(168, 0);

  assert.ok(Math.abs(spawnH) < 0.35, `Expected flat spawn near y=0, got ${spawnH}`);
  assert.ok(trenchH < -1.5, `Expected depressed cooling trench < -1.5, got ${trenchH}`);
  assert.ok(ridgeH > 4.0, `Expected elevated east ridge > 4.0, got ${ridgeH}`);
  assert.ok(cliffH > 15.0, `Expected natural outer canyon cliffs > 15.0, got ${cliffH}`);
});

test('A* navigates around central spire and cover obstacles cleanly', () => {
  const stage = createSector04Blueprint();
  const grid = buildNavGrid(stage.playableHalf, 3.6, stage.obstacles, 1.9, 0.44);

  const path = findPath(grid, { x: 0, z: 24 }, { x: 0, z: -24 }, true);
  assert.ok(path.length >= 2, 'Path must include start and goal');
  assert.ok(Math.hypot(path[0].x - 0, path[0].z - 24) < 0.1);
  assert.ok(Math.hypot(path[path.length - 1].x - 0, path[path.length - 1].z + 24) < 0.1);

  // Verify intermediate waypoints do not sit inside the indestructible spire core
  const spire = stage.obstacles.find((o) => o.id === 'obs_spire_core')!;
  for (const pt of path) {
    const insideSpire =
      pt.x > spire.minX && pt.x < spire.maxX && pt.z > spire.minZ && pt.z < spire.maxZ;
    assert.equal(insideSpire, false, `Path waypoint (${pt.x}, ${pt.z}) cut through spire core`);
  }
});

test('destroying a destructible cover obstacle dynamically opens NavGrid cells', () => {
  const stage = createSector04Blueprint();
  const grid = buildNavGrid(stage.playableHalf, 3.6, stage.obstacles, 1.9, 0.44);
  const wall = stage.obstacles.find((o) => o.id === 'obs_alpha_l')!;
  const cx = (wall.minX + wall.maxX) * 0.5;
  const cz = (wall.minZ + wall.maxZ) * 0.5;

  const col = Math.floor((cx - grid.minX) / grid.cellSize);
  const row = Math.floor((cz - grid.minZ) / grid.cellSize);
  const idx = row * grid.cols + col;
  assert.equal(grid.walkable[idx], 0, 'Cell under intact wall must be blocked');

  wall.destroyed = true;
  refreshNavGridObstacles(grid, stage.obstacles);
  assert.equal(grid.walkable[idx], 1, 'Cell under shattered wall must become walkable');
});

test('computeFlankTarget aims behind player torso facing cone and separation pushes overlapping enemies apart', () => {
  const flankRight = computeFlankTarget({ x: 0, z: 0 }, 0, 1, 20);
  // Facing north (yaw=0 -> forward -Z), flank behind (+Z) to one side
  assert.ok(flankRight.z > 0, `Expected flank target behind player (+Z), got z=${flankRight.z}`);

  const sep = computeSeparationForce({ x: 0, z: 0 }, [{ x: 2, z: 0, radius: 2.0 }], 6.0);
  assert.ok(sep.x < 0, 'Separation force should push away in -X direction');
});
