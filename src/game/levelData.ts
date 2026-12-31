import type { ObstacleDef, StageBlueprint, Vec2 } from './types';

export const PLAYABLE_HALF = 136;
export const TERRAIN_HALF = 280;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic continuous terrain heightfield for Sector 04: Redrock Relay Basin.
 * Expanded large-scale battlefield featuring:
 *  - South Staging Pad (Drop Zone Alpha) flat around y=0
 *  - West Cooling Trench depressed to y=-2.5 with smooth north/south entry ramps
 *  - East Reactor Overwatch Ridge elevated to y=+5.2 with wide navigable ramps
 *  - North Relay Command Terrace elevated to y=+3.0 with wide central & flank ramps
 *  - Outer Rocket Launch Apron, Industrial Hab Village & Heavy Runner Yards
 *  - Natural canyon rim mesas rising steeply outside playable basin (no box walls!)
 */
export function groundHeightAt(x: number, z: number): number {
  let h = 0;

  // Subtle macro desert undulation (kept gentle inside combat zone)
  const macro =
    Math.sin(x * 0.025) * Math.cos(z * 0.022) * 0.45 +
    Math.sin((x + z) * 0.045) * 0.18;
  h += macro;

  // 1. Keep Drop Zone Alpha (spawn area around 0, 54) flat & welcoming
  const spawnDist = Math.hypot(x - 0, z - 54);
  const spawnFlatten = 1 - smoothstep(14, 30, spawnDist);
  h *= 1 - spawnFlatten * 0.92;

  // 2. East Reactor Overwatch Ridge (elevated plateau + navigable ramps)
  const eastX = smoothstep(21, 35, x) * (1 - smoothstep(66, 82, x));
  const eastZ = smoothstep(-36, -20, z) * (1 - smoothstep(18, 34, z));
  const eastRidge = eastX * eastZ * 5.2;
  h = Math.max(h, eastRidge);

  // 3. North Relay Command Terrace (x in [-46, 46], z in [-78, -38], height +3.0)
  const northX = smoothstep(-58, -38, x) * (1 - smoothstep(38, 58, x));
  const northZ = smoothstep(-86, -72, z) * (1 - smoothstep(-45, -30, z));
  const northTerrace = northX * northZ * 3.0;
  h = Math.max(h, northTerrace);

  // Smooth central ramp down from North Terrace (x in [-11, 11], z in [-44, -18])
  if (Math.abs(x) < 13 && z > -46 && z < -18) {
    const rampAlpha = (1 - smoothstep(7, 13, Math.abs(x))) * (1 - smoothstep(-44, -18, z));
    const rampHeight = rampAlpha * 3.0;
    h = Math.max(h, rampHeight);
  }

  // 4. West Cooling Trench (depressed flanking corridor: x in [-56, -34], z in [-28, 28])
  const trenchX = smoothstep(-64, -52, x) * (1 - smoothstep(-38, -26, x));
  const trenchZ = smoothstep(-40, -24, z) * (1 - smoothstep(24, 40, z));
  const trenchCarve = trenchX * trenchZ * 2.5;
  h -= trenchCarve;

  // 5. Central Spire Plinth mound (x=0, z=-4, small raised ring)
  const spireDist = Math.hypot(x, z + 4);
  if (spireDist < 12) {
    h += (1 - smoothstep(4, 12, spireDist)) * 1.1;
  }

  // 6. Natural Outdoor Canyon Mesa Perimeter beyond expanded playable area
  const boxDist = Math.max(Math.abs(x), Math.abs(z));
  const radialDist = Math.hypot(x, z) * 0.88;
  const edgeMetric = Math.max(boxDist, radialDist);

  if (edgeMetric > PLAYABLE_HALF - 4) {
    const t = smoothstep(PLAYABLE_HALF - 4, PLAYABLE_HALF + 32, edgeMetric);
    const crag =
      Math.sin(x * 0.065 + z * 0.045) * 6.5 +
      Math.cos(x * 0.1 - z * 0.085) * 4.5 +
      Math.sin(x * 0.032) * 7.0;
    const mesa = Math.min(48, t * (34 + Math.max(-5, crag)));
    h += mesa;
  }

  // Outer towering distant canyon walls for rich horizon silhouette
  if (edgeMetric > PLAYABLE_HALF + 38) {
    const farT = smoothstep(PLAYABLE_HALF + 38, TERRAIN_HALF - 22, edgeMetric);
    const peaks = Math.sin(x * 0.045) * Math.cos(z * 0.04) * 24 + Math.sin(z * 0.07) * 12;
    h += farT * (30 + Math.max(0, peaks));
  }

  return h;
}

/**
 * Estimates terrain surface normal via central finite differences.
 */
export function groundNormalAt(x: number, z: number): { nx: number; ny: number; nz: number } {
  const eps = 1.0;
  const hL = groundHeightAt(x - eps, z);
  const hR = groundHeightAt(x + eps, z);
  const hD = groundHeightAt(x, z - eps);
  const hU = groundHeightAt(x, z + eps);
  const dx = hL - hR;
  const dy = 2 * eps;
  const dz = hD - hU;
  const len = Math.hypot(dx, dy, dz) || 1;
  return { nx: dx / len, ny: dy / len, nz: dz / len };
}

/**
 * Returns slope steepness (0 = flat, 1 = vertical cliff).
 */
export function getTerrainSlope(x: number, z: number): number {
  const { ny } = groundNormalAt(x, z);
  return 1 - Math.max(0, Math.min(1, ny));
}

function makeObstacle(
  id: string,
  cx: number,
  cz: number,
  w: number,
  d: number,
  height: number,
  destructible: boolean,
  hp: number,
  material: 'concrete' | 'steel' | 'rock' = 'concrete',
): ObstacleDef {
  return {
    id,
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minZ: cz - d / 2,
    maxZ: cz + d / 2,
    baseY: groundHeightAt(cx, cz),
    height,
    destructible,
    hp,
    maxHp: hp,
    material,
    destroyed: false,
  };
}

/**
 * Complete Stage Blueprint for Sector 04: Redrock Relay Basin (Expanded Large Arena)
 * Now includes frontier houses, towering launch rockets, giant armored runners, and huge towers!
 */
export function createSector04Blueprint(): StageBlueprint {
  const houses = [
    { id: 'house_sw_hab1', x: -82, z: 42, w: 16, d: 12, h: 9.5, rotY: 0, style: 'hab' as const },
    { id: 'house_sw_hab2', x: -102, z: 24, w: 18, d: 13, h: 11.5, rotY: Math.PI / 2, style: 'bunker' as const },
    { id: 'house_se_depot1', x: 86, z: 36, w: 20, d: 14, h: 10.5, rotY: 0, style: 'depot' as const },
    { id: 'house_se_hab2', x: 104, z: 62, w: 15, d: 12, h: 8.8, rotY: 0, style: 'hab' as const },
    { id: 'house_nw_bunker', x: -94, z: -64, w: 20, d: 14, h: 12.0, rotY: 0, style: 'bunker' as const },
    { id: 'house_ne_depot', x: 92, z: -68, w: 22, d: 15, h: 12.5, rotY: 0, style: 'depot' as const },
    { id: 'house_s_barracks', x: -52, z: 86, w: 18, d: 11, h: 8.5, rotY: 0, style: 'hab' as const },
    { id: 'house_s_outpost', x: 48, z: 88, w: 16, d: 11, h: 9.2, rotY: 0, style: 'bunker' as const },
  ];

  const rockets = [
    { id: 'rocket_north_w', x: -64, z: -102, scale: 1.15, rotY: 0.4 },
    { id: 'rocket_north_e', x: 64, z: -102, scale: 1.05, rotY: -0.5 },
    { id: 'rocket_east_pad', x: 108, z: -12, scale: 1.25, rotY: 0.8 },
  ];

  const runners = [
    { id: 'runner_west_yard', x: -92, z: -6, length: 30, rotY: 0 },
    { id: 'runner_south_road', x: 2, z: 104, length: 34, rotY: Math.PI / 2 },
    { id: 'runner_east_haul', x: 96, z: -36, length: 28, rotY: 0.35 },
  ];

  const towers = [
    { id: 'tower_cool_nw', x: -112, z: -96, height: 58, variant: 'cooling' as const },
    { id: 'tower_cool_ne', x: 112, z: -96, height: 64, variant: 'cooling' as const },
    { id: 'tower_comms_sw', x: -116, z: 78, height: 68, variant: 'comms' as const },
    { id: 'tower_comms_se', x: 116, z: 82, height: 56, variant: 'comms' as const },
    { id: 'tower_comms_n', x: 0, z: -116, height: 78, variant: 'comms' as const },
  ];

  const obstacles: ObstacleDef[] = [
    // Central Relay Spire plinth (indestructible focal landmark)
    makeObstacle('obs_spire_core', 0, -4, 6.4, 6.4, 24, false, 9999, 'steel'),

    // Drop Zone Alpha flanking Jersey barriers (destructible forward cover)
    makeObstacle('obs_alpha_l', -15, 36, 9.5, 3.6, 5.2, true, 210, 'concrete'),
    makeObstacle('obs_alpha_r', 15, 36, 9.5, 3.6, 5.2, true, 210, 'concrete'),

    // Mid-basin tactical cover walls (destructible concrete bastions!)
    makeObstacle('obs_mid_nw', -20, -14, 9.0, 4.4, 6.0, true, 240, 'concrete'),
    makeObstacle('obs_mid_ne', 20, -14, 9.0, 4.4, 6.0, true, 240, 'concrete'),
    makeObstacle('obs_mid_sw', -21, 14, 6.8, 6.8, 6.8, true, 280, 'concrete'),
    makeObstacle('obs_mid_se', 21, 14, 6.8, 6.8, 6.8, true, 280, 'concrete'),

    // East Reactor Overwatch Ridge bunkers & generator silos
    makeObstacle('obs_east_silo1', 54, -8, 6.8, 6.8, 9.0, false, 9999, 'steel'),
    makeObstacle('obs_east_silo2', 54, 10, 6.8, 6.8, 9.0, false, 9999, 'steel'),
    makeObstacle('obs_east_wall', 36, 0, 3.4, 11.5, 4.8, true, 190, 'concrete'),

    // West Cooling Trench culvert buttresses
    makeObstacle('obs_west_bunker_n', -56, -12, 7.5, 7.5, 7.5, false, 9999, 'rock'),
    makeObstacle('obs_west_bunker_s', -56, 16, 7.5, 7.5, 7.5, false, 9999, 'rock'),
    makeObstacle('obs_west_barricade', -44, 2, 7.0, 3.4, 4.6, true, 180, 'concrete'),

    // North Relay Command Terrace bastions
    makeObstacle('obs_north_w', -22, -46, 11.5, 4.0, 6.4, true, 250, 'concrete'),
    makeObstacle('obs_north_e', 22, -46, 11.5, 4.0, 6.4, true, 250, 'concrete'),
    makeObstacle('obs_north_pillar_w', -38, -62, 6.0, 6.0, 10.5, false, 9999, 'steel'),
    makeObstacle('obs_north_pillar_e', 38, -62, 6.0, 6.0, 10.5, false, 9999, 'steel'),

    // Natural rock outcrops breaking extreme corner sightlines
    makeObstacle('obs_rock_sw', -62, 48, 11.0, 9.0, 9.5, false, 9999, 'rock'),
    makeObstacle('obs_rock_se', 60, 48, 12.0, 10.0, 10.0, false, 9999, 'rock'),

    // Solid collision bounds matching the new huge structures
    ...houses.map((h) => {
      const spanX = Math.abs(Math.sin(h.rotY)) > 0.5 ? h.d : h.w;
      const spanZ = Math.abs(Math.sin(h.rotY)) > 0.5 ? h.w : h.d;
      return makeObstacle(`obs_${h.id}`, h.x, h.z, spanX, spanZ, h.h, false, 9999, 'concrete');
    }),
    ...rockets.map((r) =>
      makeObstacle(`obs_${r.id}`, r.x, r.z, 13 * r.scale, 13 * r.scale, 46 * r.scale, false, 9999, 'steel'),
    ),
    ...runners.map((rn) => {
      const spanX = Math.abs(Math.sin(rn.rotY)) > 0.5 ? rn.length : 10;
      const spanZ = Math.abs(Math.sin(rn.rotY)) > 0.5 ? 10 : rn.length;
      return makeObstacle(`obs_${rn.id}`, rn.x, rn.z, spanX, spanZ, 12, false, 9999, 'steel');
    }),
    ...towers.map((t) =>
      makeObstacle(`obs_${t.id}`, t.x, t.z, t.variant === 'cooling' ? 20 : 12, t.variant === 'cooling' ? 20 : 12, t.height, false, 9999, 'steel'),
    ),
  ];

  const roads: Vec2[][] = [
    // Main spine road from South Runner Yard -> Drop Zone Alpha -> Spire -> North Citadel -> North Comms Tower
    [
      { x: 0, z: 96 },
      { x: 0, z: 58 },
      { x: 0, z: 32 },
      { x: 0, z: 12 },
      { x: 10, z: -4 },
      { x: 0, z: -20 },
      { x: 0, z: -42 },
      { x: 0, z: -68 },
      { x: 0, z: -102 },
    ],
    // West Cooling Trench flank loop + Hab Village spur
    [
      { x: 0, z: 38 },
      { x: -28, z: 34 },
      { x: -45, z: 18 },
      { x: -45, z: -18 },
      { x: -28, z: -34 },
      { x: 0, z: -42 },
    ],
    [
      { x: -45, z: 18 },
      { x: -84, z: 22 },
      { x: -90, z: -42 },
      { x: -58, z: -88 },
    ],
    // East Reactor Ridge overwatch ramp loop + Rocket Apron spur
    [
      { x: 0, z: 38 },
      { x: 30, z: 32 },
      { x: 44, z: 16 },
      { x: 44, z: -16 },
      { x: 28, z: -34 },
      { x: 0, z: -42 },
    ],
    [
      { x: 44, z: 16 },
      { x: 86, z: 20 },
      { x: 96, z: -20 },
      { x: 66, z: -86 },
    ],
  ];

  return {
    name: 'Sector 04: Redrock Basin Expanse',
    subtitle: 'Disable 3 Jammer Relays to lower the Command Shield',
    playableHalf: PLAYABLE_HALF,
    terrainHalf: TERRAIN_HALF,
    spawn: { x: 0, z: 54, yaw: 0 }, // Facing north straight at the Central Relay Spire!
    landmark: { x: 0, z: -4, name: 'Central Relay Spire' },
    repairPad: { x: 0, z: 54, radius: 7.5 },
    zones: [
      { id: 'alpha', name: 'Drop Zone Alpha', role: 'Safe Staging & Repair Bay', x: 0, z: 54, radius: 18 },
      { id: 'spire', name: 'Spire Crossroads', role: 'Central Landmark Hub', x: 0, z: -4, radius: 22 },
      { id: 'trench', name: 'Cooling Trench', role: 'Sunken West Flank', x: -45, z: 0, radius: 22 },
      { id: 'ridge', name: 'Reactor Ridge', role: 'Elevated East Overwatch', x: 46, z: 0, radius: 22 },
      { id: 'citadel', name: 'Relay Citadel', role: 'North Command Terrace', x: 0, z: -56, radius: 28 },
      { id: 'hab_west', name: 'Outpost Habitat', role: 'Western Houses & Yard', x: -90, z: 32, radius: 28 },
      { id: 'rocket_east', name: 'Launch Apron East', role: 'Heavy Rocket Gantry', x: 102, z: -16, radius: 30 },
      { id: 'rocket_north', name: 'Launch Complex North', role: 'Twin Booster Pads', x: 0, z: -102, radius: 42 },
      { id: 'alcove', name: 'West Supply Alcove', role: 'Hidden Cache', x: -66, z: -32, radius: 12 },
    ],
    roads,
    obstacles,
    relays: [
      { id: 'relay_west', label: 'Alpha Trench Relay', zoneId: 'trench', x: -45, z: -22, hp: 260, maxHp: 260 },
      { id: 'relay_east', label: 'Beta Ridge Relay', zoneId: 'ridge', x: 45, z: 0, hp: 280, maxHp: 280 },
      { id: 'relay_north', label: 'Gamma Citadel Relay', zoneId: 'citadel', x: -16, z: -60, hp: 310, maxHp: 310 },
    ],
    hazards: [
      { id: 'haz_f1', type: 'fuel', x: -11, z: 22, radius: 1.3 },
      { id: 'haz_f2', type: 'fuel', x: 11, z: 22, radius: 1.3 },
      { id: 'haz_f3', type: 'fuel', x: 39, z: -14, radius: 1.3 },
      { id: 'haz_f4', type: 'fuel', x: -39, z: -14, radius: 1.3 },
      { id: 'haz_f5', type: 'fuel', x: -12, z: -40, radius: 1.3 },
      { id: 'haz_f6', type: 'fuel', x: 14, z: -40, radius: 1.3 },
      { id: 'haz_f7', type: 'fuel', x: -72, z: 18, radius: 1.3 },
      { id: 'haz_f8', type: 'fuel', x: 74, z: 18, radius: 1.3 },
      { id: 'haz_c1', type: 'cryo', x: -48, z: 8, radius: 1.3 },
      { id: 'haz_c2', type: 'cryo', x: 14, z: -4, radius: 1.3 },
      { id: 'haz_c3', type: 'cryo', x: 0, z: -50, radius: 1.3 },
    ],
    pickups: [
      { id: 'pk_secret_repair', type: 'repair', label: 'Repair Core', x: -66, z: -32 },
      { id: 'pk_secret_cool', type: 'coolant', label: 'Cryo Coolant Cell', x: -62, z: -38 },
      { id: 'pk_ridge_repair', type: 'repair', label: 'Field Repair Pack', x: 58, z: -22 },
      { id: 'pk_mid_cool', type: 'coolant', label: 'Coolant Cell', x: 12, z: -26 },
      { id: 'pk_hab_repair', type: 'repair', label: 'Depot Repair Core', x: -74, z: 54 },
      { id: 'pk_pad_repair', type: 'repair', label: 'Gantry Repair Core', x: 78, z: -16 },
    ],
    patrolLoops: [
      {
        id: 'loop_spire',
        zoneId: 'spire',
        waypoints: [
          { x: -14, z: 20 },
          { x: -14, z: -24 },
          { x: 14, z: -24 },
          { x: 14, z: 20 },
        ],
      },
      {
        id: 'loop_trench',
        zoneId: 'trench',
        waypoints: [
          { x: -45, z: 24 },
          { x: -34, z: 10 },
          { x: -45, z: -18 },
          { x: -58, z: -28 },
          { x: -34, z: -30 },
        ],
      },
      {
        id: 'loop_ridge',
        zoneId: 'ridge',
        waypoints: [
          { x: 42, z: 24 },
          { x: 44, z: 0 },
          { x: 42, z: -22 },
          { x: 26, z: -28 },
          { x: 28, z: 24 },
        ],
      },
      {
        id: 'loop_citadel',
        zoneId: 'citadel',
        waypoints: [
          { x: -24, z: -54 },
          { x: 0, z: -64 },
          { x: 24, z: -54 },
          { x: 10, z: -36 },
          { x: -10, z: -36 },
        ],
      },
      {
        id: 'loop_outer_west',
        zoneId: 'hab_west',
        waypoints: [
          { x: -74, z: 14 },
          { x: -74, z: -22 },
          { x: -64, z: -58 },
          { x: -32, z: -84 },
        ],
      },
      {
        id: 'loop_outer_east',
        zoneId: 'rocket_east',
        waypoints: [
          { x: 74, z: 14 },
          { x: 74, z: -24 },
          { x: 64, z: -58 },
          { x: 32, z: -84 },
        ],
      },
    ],
    bossSpawn: { x: 0, z: -62 },
    wreckProp: { x: -27, z: 42, yaw: 0.85 },
    gantries: [
      { x: -45, z: -6, rotY: 0, span: 18, height: 8.5 },
      { x: -45, z: 14, rotY: 0, span: 18, height: 8.5 },
      { x: 0, z: -32, rotY: 0, span: 20, height: 9.5 },
      { x: 0, z: -84, rotY: 0, span: 28, height: 12.0 },
    ],
    houses,
    rockets,
    runners,
    towers,
  };
}

/**
 * Resolves circle vs playable bounds and active obstacle AABBs.
 */
export function resolveObstacleCollision(
  pos: { x: number; z: number },
  radius: number,
  obstacles: ObstacleDef[],
  playableHalf = PLAYABLE_HALF,
): void {
  const bound = playableHalf - radius - 2;
  pos.x = Math.max(-bound, Math.min(bound, pos.x));
  pos.z = Math.max(-bound, Math.min(bound, pos.z));

  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.destroyed) continue;
    const closestX = Math.max(o.minX, Math.min(pos.x, o.maxX));
    const closestZ = Math.max(o.minZ, Math.min(pos.z, o.maxZ));
    const dx = pos.x - closestX;
    const dz = pos.z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      if (distSq > 0.00001) {
        const dist = Math.sqrt(distSq);
        const overlap = radius - dist;
        pos.x += (dx / dist) * overlap;
        pos.z += (dz / dist) * overlap;
      } else {
        // Inside AABB: push out along nearest edge
        const left = pos.x - o.minX;
        const right = o.maxX - pos.x;
        const top = pos.z - o.minZ;
        const bottom = o.maxZ - pos.z;
        const minEdge = Math.min(left, right, top, bottom);
        if (minEdge === left) pos.x = o.minX - radius;
        else if (minEdge === right) pos.x = o.maxX + radius;
        else if (minEdge === top) pos.z = o.minZ - radius;
        else pos.z = o.maxZ + radius;
      }
    }
  }
}

/**
 * Returns the obstacle hit by a 3D point, or null.
 */
export function findObstacleAtPoint(
  x: number,
  y: number,
  z: number,
  obstacles: ObstacleDef[],
): ObstacleDef | null {
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.destroyed) continue;
    if (
      x >= o.minX &&
      x <= o.maxX &&
      z >= o.minZ &&
      z <= o.maxZ &&
      y >= o.baseY - 0.5 &&
      y <= o.baseY + o.height
    ) {
      return o;
    }
  }
  return null;
}

/**
 * Fast 2D raymarch line-of-sight check against active obstacles.
 */
export function lineOfSightClear(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  obstacles: ObstacleDef[],
  clearance = 0.2,
  stepSize = 2.0,
): boolean {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const dist = Math.hypot(dx, dz);
  if (dist < stepSize) return true;
  const steps = Math.ceil(dist / stepSize);
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const px = x1 + dx * t;
    const pz = z1 + dz * t;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (o.destroyed) continue;
      if (
        px >= o.minX - clearance &&
        px <= o.maxX + clearance &&
        pz >= o.minZ - clearance &&
        pz <= o.maxZ + clearance
      ) {
        return false;
      }
    }
  }
  return true;
}

export function findZoneAt(x: number, z: number, stage: StageBlueprint): string {
  let bestName = 'Basin Perimeter';
  let bestDist = Infinity;
  for (const zone of stage.zones) {
    const d = Math.hypot(x - zone.x, z - zone.z);
    if (d <= zone.radius && d < bestDist) {
      bestDist = d;
      bestName = zone.name;
    }
  }
  return bestName;
}
