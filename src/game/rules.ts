import type { EnemyArchetype } from './types';

export const SCORE_VALUES: Record<EnemyArchetype | 'relay' | 'hazard', number> = {
  scout: 180,
  turret: 280,
  charger: 240,
  boss: 1500,
  relay: 450,
  hazard: 75,
};

export interface HeatState {
  heat: number;
  overheated: boolean;
}

/**
 * Steps weapon heat cooling and clears overheat hysteresis below 16%.
 */
export function stepWeaponHeat(state: HeatState, dt: number): HeatState {
  const coolRate = state.overheated ? 26 : 36;
  const heat = Math.max(0, state.heat - coolRate * dt);
  const overheated = state.overheated && heat > 16;
  return { heat, overheated };
}

/**
 * Adds heat from an autocannon shot, discounted when Cryo Coolant Cell buff is active.
 */
export function applyAutocannonHeat(
  state: HeatState,
  coolantBuffActive: boolean,
  baseHeatPerShot = 7.2,
): HeatState {
  const delta = coolantBuffActive ? baseHeatPerShot * 0.42 : baseHeatPerShot;
  const heat = Math.min(100, state.heat + delta);
  const overheated = state.overheated || heat >= 100;
  return { heat, overheated };
}

/**
 * Linear splash falloff damage (100% at epicenter, 35% at outer edge, 0 outside).
 */
export function calculateSplashDamage(
  baseDamage: number,
  distance: number,
  splashRadius: number,
): number {
  if (distance >= splashRadius || splashRadius <= 0) return 0;
  const t = distance / splashRadius;
  return Math.round(baseDamage * (1 - t * 0.65));
}

/**
 * Computes signed waist twist angle in degrees between torso aim yaw and leg heading yaw.
 * Clamped to [-180, 180].
 */
export function computeTwistDegrees(torsoYaw: number, legYaw: number): number {
  let deg = Math.round(((torsoYaw - legYaw) * 180) / Math.PI);
  deg = ((deg + 540) % 360) - 180;
  return deg;
}

/**
 * Computes compass bearing [0..359] and 8-wind cardinal label from torso aim yaw.
 */
export function computeCompassHeading(torsoYaw: number): { bearingDeg: number; cardinal: string } {
  const bearingDeg = Math.round(((-torsoYaw * 180) / Math.PI + 360) % 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const cardinal = dirs[Math.round(bearingDeg / 45) % 8];
  return { bearingDeg, cardinal };
}

/**
 * Fair crowd attack token pool so multiple enemies cannot fire lethal volleys on the same frame.
 */
export class AttackTokenPool {
  private readonly maxTokens: number;
  private holders = new Set<string>();

  constructor(maxTokens = 3) {
    this.maxTokens = maxTokens;
  }

  request(id: string): boolean {
    if (this.holders.has(id)) return true;
    if (this.holders.size >= this.maxTokens) return false;
    this.holders.add(id);
    return true;
  }

  release(id: string): void {
    this.holders.delete(id);
  }

  activeCount(): number {
    return this.holders.size;
  }

  clear(): void {
    this.holders.clear();
  }
}

/**
 * Computes wave reinforcement composition as stage progresses.
 */
export function getWaveComposition(wave: number): EnemyArchetype[] {
  const list: EnemyArchetype[] = [];
  const scouts = Math.min(5, 2 + Math.floor(wave * 0.8));
  const turrets = Math.min(3, Math.floor((wave + 1) * 0.6));
  const chargers = wave >= 2 ? Math.min(3, wave - 1) : 1;
  for (let i = 0; i < scouts; i++) list.push('scout');
  for (let i = 0; i < turrets; i++) list.push('turret');
  for (let i = 0; i < chargers; i++) list.push('charger');
  return list;
}

/**
 * Wraps any angle in radians into [-PI, PI].
 */
export function wrapAngleRad(angle: number): number {
  return ((angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
}

/**
 * Converts left thumbstick/WASD input into world-space camera-relative velocity.
 * Forward (-sin(torsoYaw), -cos(torsoYaw)) corresponds to +stickY;
 * Right (cos(torsoYaw), -sin(torsoYaw)) corresponds to +stickX.
 * Never spins legs in place when strafing left/right.
 */
export function computeDirectionalMoveVelocity(
  stickX: number,
  stickY: number,
  torsoYaw: number,
  maxSpeed: number,
): { vx: number; vz: number; mag: number } {
  const rawMag = Math.hypot(stickX, stickY);
  if (rawMag < 0.001 || maxSpeed <= 0) return { vx: 0, vz: 0, mag: 0 };
  const clamped = Math.min(1, rawMag);
  const nx = (stickX / rawMag) * clamped;
  const ny = (stickY / rawMag) * clamped;

  const fwdX = -Math.sin(torsoYaw);
  const fwdZ = -Math.cos(torsoYaw);
  const rightX = Math.cos(torsoYaw);
  const rightZ = -Math.sin(torsoYaw);

  const vx = (fwdX * ny + rightX * nx) * maxSpeed;
  const vz = (fwdZ * ny + rightZ * nx) * maxSpeed;
  return { vx, vz, mag: clamped };
}

/**
 * Smoothly rotates legYaw toward the travel vector using shortest-arc alignment.
 * If moving mostly backward relative to current legs, walks backward cleanly
 * (returns strideSign = -1) instead of doing a jarring 180° spin!
 */
export function stepLegYawTowardVelocity(
  currentLegYaw: number,
  vx: number,
  vz: number,
  dt: number,
  turnRate = 6.5,
): { legYaw: number; strideSign: number } {
  const speedSq = vx * vx + vz * vz;
  if (speedSq < 0.04) return { legYaw: currentLegYaw, strideSign: 1 };

  const moveYaw = Math.atan2(-vx, -vz);
  let diff = wrapAngleRad(moveYaw - currentLegYaw);
  let strideSign = 1;

  // Walk smoothly backward instead of spinning the lower chassis 180°
  if (Math.abs(diff) > Math.PI * 0.58) {
    diff = wrapAngleRad(moveYaw + Math.PI - currentLegYaw);
    strideSign = -1;
  }

  const blend = 1 - Math.exp(-turnRate * dt);
  return { legYaw: wrapAngleRad(currentLegYaw + diff * blend), strideSign };
}

export interface AutoTargetCandidate {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

/**
 * Checks whether a directional ray from `origin` along unit vector `dir` intersects
 * a target bounding sphere within `maxRange`. Returns hit distance or null.
 */
export function rayHitSphereDistance(
  origin: { x: number; y: number; z: number },
  dir: { x: number; y: number; z: number },
  target: AutoTargetCandidate,
  maxRange: number,
  padding = 0.85,
): number | null {
  const ocX = target.x - origin.x;
  const ocY = target.y - origin.y;
  const ocZ = target.z - origin.z;
  const proj = ocX * dir.x + ocY * dir.y + ocZ * dir.z;
  if (proj < 0 || proj > maxRange) return null;
  const distSq = ocX * ocX + ocY * ocY + ocZ * ocZ - proj * proj;
  const hitR = target.radius + padding;
  if (distSq > hitR * hitR) return null;
  return proj;
}

/**
 * Selects the nearest target within `maxRange` for proximity-based auto-firing secondary cannons.
 */
export function pickNearestProximityTarget<T extends { x: number; z: number }>(
  px: number,
  pz: number,
  candidates: T[],
  maxRange: number,
): T | null {
  let best: T | null = null;
  let bestDistSq = maxRange * maxRange;
  for (const c of candidates) {
    const dx = c.x - px;
    const dz = c.z - pz;
    const dSq = dx * dx + dz * dz;
    if (dSq <= bestDistSq) {
      bestDistSq = dSq;
      best = c;
    }
  }
  return best;
}

