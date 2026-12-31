import { getTerrainSlope, groundHeightAt } from './levelData';
import type { ObstacleDef, Vec2 } from './types';

export interface NavGrid {
  minX: number;
  minZ: number;
  cellSize: number;
  cols: number;
  rows: number;
  walkable: Uint8Array;
  heights: Float32Array;
  terrainCost: Float32Array;
  clearance: number;
  maxSlope: number;
}

const NEIGHBORS_8: Array<{ dx: number; dz: number; cost: number }> = [
  { dx: 1, dz: 0, cost: 1 },
  { dx: -1, dz: 0, cost: 1 },
  { dx: 0, dz: 1, cost: 1 },
  { dx: 0, dz: -1, cost: 1 },
  { dx: 1, dz: 1, cost: Math.SQRT2 },
  { dx: -1, dz: 1, cost: Math.SQRT2 },
  { dx: 1, dz: -1, cost: Math.SQRT2 },
  { dx: -1, dz: -1, cost: Math.SQRT2 },
];

/**
 * Bakes a 2.5D navigation grid from terrain heightfield + slope limits + active obstacles.
 */
export function buildNavGrid(
  halfSize: number,
  cellSize: number,
  obstacles: ObstacleDef[],
  clearance = 1.9,
  maxSlope = 0.42,
): NavGrid {
  const cols = Math.ceil((halfSize * 2) / cellSize);
  const rows = cols;
  const minX = -halfSize;
  const minZ = -halfSize;
  const total = cols * rows;

  const walkable = new Uint8Array(total);
  const heights = new Float32Array(total);
  const terrainCost = new Float32Array(total);

  const grid: NavGrid = {
    minX,
    minZ,
    cellSize,
    cols,
    rows,
    walkable,
    heights,
    terrainCost,
    clearance,
    maxSlope,
  };

  // Precompute terrain heights and slope costs once
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const wx = minX + (c + 0.5) * cellSize;
      const wz = minZ + (r + 0.5) * cellSize;
      const h = groundHeightAt(wx, wz);
      const slope = getTerrainSlope(wx, wz);
      heights[idx] = h;
      // Gently penalize steep ramps so units prefer smooth approaches while still navigating ridges
      terrainCost[idx] = 1 + slope * 2.2;
    }
  }

  refreshNavGridObstacles(grid, obstacles);
  return grid;
}

/**
 * Recomputes walkable flags when destructible cover blocks are shattered.
 */
export function refreshNavGridObstacles(grid: NavGrid, obstacles: ObstacleDef[]): void {
  const { cols, rows, minX, minZ, cellSize, clearance, maxSlope, walkable } = grid;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const wx = minX + (c + 0.5) * cellSize;
      const wz = minZ + (r + 0.5) * cellSize;

      // Stay slightly inside playable perimeter
      const edgePad = 3.0;
      const halfX = (cols * cellSize) / 2 - edgePad;
      const halfZ = (rows * cellSize) / 2 - edgePad;
      if (Math.abs(wx) > halfX || Math.abs(wz) > halfZ) {
        walkable[idx] = 0;
        continue;
      }

      const slope = getTerrainSlope(wx, wz);
      if (slope > maxSlope) {
        walkable[idx] = 0;
        continue;
      }

      let blocked = false;
      for (let i = 0; i < obstacles.length; i++) {
        const o = obstacles[i];
        if (o.destroyed) continue;
        if (
          wx >= o.minX - clearance &&
          wx <= o.maxX + clearance &&
          wz >= o.minZ - clearance &&
          wz <= o.maxZ + clearance
        ) {
          blocked = true;
          break;
        }
      }
      walkable[idx] = blocked ? 0 : 1;
    }
  }
}

export function worldToCell(grid: NavGrid, x: number, z: number): { c: number; r: number } {
  const c = Math.max(0, Math.min(grid.cols - 1, Math.floor((x - grid.minX) / grid.cellSize)));
  const r = Math.max(0, Math.min(grid.rows - 1, Math.floor((z - grid.minZ) / grid.cellSize)));
  return { c, r };
}

export function cellToWorld(grid: NavGrid, c: number, r: number): Vec2 {
  return {
    x: grid.minX + (c + 0.5) * grid.cellSize,
    z: grid.minZ + (r + 0.5) * grid.cellSize,
  };
}

/**
 * Finds the nearest walkable cell around (c, r) via expanding ring search.
 */
export function findNearestWalkable(
  grid: NavGrid,
  c: number,
  r: number,
  maxRadius = 6,
): { c: number; r: number } | null {
  if (grid.walkable[r * grid.cols + c] === 1) return { c, r };
  for (let rad = 1; rad <= maxRadius; rad++) {
    for (let dz = -rad; dz <= rad; dz++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (Math.abs(dx) !== rad && Math.abs(dz) !== rad) continue;
        const nc = c + dx;
        const nr = r + dz;
        if (nc < 0 || nr < 0 || nc >= grid.cols || nr >= grid.rows) continue;
        if (grid.walkable[nr * grid.cols + nc] === 1) return { c: nc, r: nr };
      }
    }
  }
  return null;
}

function lineWalkableOnGrid(grid: NavGrid, a: Vec2, b: Vec2): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz);
  const step = grid.cellSize * 0.45;
  const steps = Math.ceil(dist / step);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const { c, r } = worldToCell(grid, a.x + dx * t, a.z + dz * t);
    if (grid.walkable[r * grid.cols + c] === 0) return false;
  }
  return true;
}

/**
 * String-pulling path smoother: removes unnecessary intermediate grid nodes
 * whenever a direct unobstructed walkable segment exists.
 */
export function smoothPath(grid: NavGrid, raw: Vec2[]): Vec2[] {
  if (raw.length <= 2) return raw.slice();
  const out: Vec2[] = [raw[0]];
  let anchor = 0;
  while (anchor < raw.length - 1) {
    let furthest = anchor + 1;
    for (let candidate = raw.length - 1; candidate > anchor + 1; candidate--) {
      if (lineWalkableOnGrid(grid, raw[anchor], raw[candidate])) {
        furthest = candidate;
        break;
      }
    }
    out.push(raw[furthest]);
    anchor = furthest;
  }
  return out;
}

/**
 * 8-directional A* pathfinding across the 2.5D NavGrid with elevation delta cost,
 * corner-cutting prevention, and automatic string-pulling smoothing.
 */
export function findPath(
  grid: NavGrid,
  startWorld: Vec2,
  goalWorld: Vec2,
  smooth = true,
): Vec2[] {
  const sCell = findNearestWalkable(grid, worldToCell(grid, startWorld.x, startWorld.z).c, worldToCell(grid, startWorld.x, startWorld.z).r);
  const gCell = findNearestWalkable(grid, worldToCell(grid, goalWorld.x, goalWorld.z).c, worldToCell(grid, goalWorld.x, goalWorld.z).r);
  if (!sCell || !gCell) return [goalWorld];

  const cols = grid.cols;
  const rows = grid.rows;
  const total = cols * rows;
  const startIdx = sCell.r * cols + sCell.c;
  const goalIdx = gCell.r * cols + gCell.c;
  if (startIdx === goalIdx) return [goalWorld];

  const gScore = new Float32Array(total);
  gScore.fill(Infinity);
  const fScore = new Float32Array(total);
  fScore.fill(Infinity);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const closed = new Uint8Array(total);
  const inOpen = new Uint8Array(total);

  // Compact open list (binary min-heap indices)
  const heap: number[] = [];
  const pushHeap = (idx: number) => {
    heap.push(idx);
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (fScore[heap[parent]] <= fScore[heap[i]]) break;
      const tmp = heap[parent];
      heap[parent] = heap[i];
      heap[i] = tmp;
      i = parent;
    }
  };
  const popHeap = (): number => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      const n = heap.length;
      while (true) {
        const l = i * 2 + 1;
        const r = i * 2 + 2;
        let smallest = i;
        if (l < n && fScore[heap[l]] < fScore[heap[smallest]]) smallest = l;
        if (r < n && fScore[heap[r]] < fScore[heap[smallest]]) smallest = r;
        if (smallest === i) break;
        const tmp = heap[smallest];
        heap[smallest] = heap[i];
        heap[i] = tmp;
        i = smallest;
      }
    }
    return top;
  };

  const heuristic = (c: number, r: number) => {
    const dx = Math.abs(c - gCell.c);
    const dz = Math.abs(r - gCell.r);
    // Octile distance heuristic
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  };

  gScore[startIdx] = 0;
  fScore[startIdx] = heuristic(sCell.c, sCell.r);
  pushHeap(startIdx);
  inOpen[startIdx] = 1;

  let iterations = 0;
  const maxIterations = 2400;
  let reachedIdx = -1;
  let closestIdx = startIdx;
  let closestH = heuristic(sCell.c, sCell.r);

  while (heap.length > 0 && iterations < maxIterations) {
    iterations++;
    const current = popHeap();
    if (closed[current]) continue;
    closed[current] = 1;

    if (current === goalIdx) {
      reachedIdx = current;
      break;
    }

    const cr = Math.floor(current / cols);
    const cc = current - cr * cols;
    const ch = grid.heights[current];

    const hVal = heuristic(cc, cr);
    if (hVal < closestH) {
      closestH = hVal;
      closestIdx = current;
    }

    for (let i = 0; i < NEIGHBORS_8.length; i++) {
      const nb = NEIGHBORS_8[i];
      const nc = cc + nb.dx;
      const nr = cr + nb.dz;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const nIdx = nr * cols + nc;
      if (closed[nIdx] || grid.walkable[nIdx] === 0) continue;

      // Prevent corner cutting across obstacle edges
      if (nb.dx !== 0 && nb.dz !== 0) {
        if (
          grid.walkable[cr * cols + nc] === 0 ||
          grid.walkable[nr * cols + cc] === 0
        ) {
          continue;
        }
      }

      const dh = Math.abs(grid.heights[nIdx] - ch);
      const stepClimbCost = dh * 0.65;
      const tentative = gScore[current] + nb.cost * grid.terrainCost[nIdx] + stepClimbCost;
      if (tentative < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentative;
        fScore[nIdx] = tentative + heuristic(nc, nr);
        if (!inOpen[nIdx]) {
          pushHeap(nIdx);
          inOpen[nIdx] = 1;
        }
      }
    }
  }

  const endIdx = reachedIdx !== -1 ? reachedIdx : closestIdx;
  const raw: Vec2[] = [];
  let cursor = endIdx;
  while (cursor !== -1) {
    const r = Math.floor(cursor / cols);
    const c = cursor - r * cols;
    raw.push(cellToWorld(grid, c, r));
    cursor = cameFrom[cursor];
  }
  raw.reverse();
  if (reachedIdx !== -1) {
    raw[raw.length - 1] = { x: goalWorld.x, z: goalWorld.z };
  }
  raw[0] = { x: startWorld.x, z: startWorld.z };

  return smooth ? smoothPath(grid, raw) : raw;
}

/**
 * Computes a tactical flank waypoint roughly perpendicular/behind the player's torso aim yaw.
 */
export function computeFlankTarget(
  playerPos: Vec2,
  playerTorsoYaw: number,
  flankSide: number,
  distance = 22,
): Vec2 {
  // Player forward is (-sin(yaw), -cos(yaw))
  const flankAngle = playerTorsoYaw + flankSide * (Math.PI * 0.62);
  return {
    x: playerPos.x - Math.sin(flankAngle) * distance,
    z: playerPos.z - Math.cos(flankAngle) * distance,
  };
}

/**
 * Computes soft local separation vector so patrolling/combat squads fan out cleanly.
 */
export function computeSeparationForce(
  selfPos: Vec2,
  others: Array<{ x: number; z: number; radius: number }>,
  desiredDist = 6.5,
): Vec2 {
  let fx = 0;
  let fz = 0;
  for (let i = 0; i < others.length; i++) {
    const o = others[i];
    const dx = selfPos.x - o.x;
    const dz = selfPos.z - o.z;
    const dist = Math.hypot(dx, dz);
    const minDist = desiredDist + o.radius * 0.5;
    if (dist > 0.01 && dist < minDist) {
      const strength = (minDist - dist) / minDist;
      fx += (dx / dist) * strength;
      fz += (dz / dist) * strength;
    }
  }
  return { x: fx, z: fz };
}
