import type { BoxSizeClass, SkeletonZone, WeaponSizeClass } from './types';

export const SMALL_BOX_COUNT = 25;
export const LARGE_BOX_COUNT = 10;
export const TOTAL_BOX_COUNT = SMALL_BOX_COUNT + LARGE_BOX_COUNT; // 35

export type BoneAnchorId =
  | 'pelvis'
  | 'frontSkirt'
  | 'torso'
  | 'leftHip'
  | 'leftKnee'
  | 'leftHock'
  | 'rightHip'
  | 'rightKnee'
  | 'rightHock'
  | 'leftShoulder'
  | 'leftElbow'
  | 'leftWrist'
  | 'rightShoulder'
  | 'rightElbow'
  | 'rightWrist';

export interface ArmorBoxSpec {
  id: string;
  label: string;
  size: BoxSizeClass;
  zone: SkeletonZone;
  anchor: BoneAnchorId;
  w: number;
  h: number;
  d: number;
  x: number;
  y: number;
  z: number;
  rx?: number;
  ry?: number;
  rz?: number;
  colorSlot: 'primary' | 'primaryDark' | 'secondary' | 'accent' | 'knee';
}

export interface ArmorBoxState {
  id: string;
  label: string;
  size: BoxSizeClass;
  zone: SkeletonZone;
  hp: number;
  maxHp: number;
  detached: boolean;
}

export interface SkeletonDamageResult {
  boxId: string;
  boxSize: BoxSizeClass;
  zone: SkeletonZone;
  boxDamageDealt: number;
  chassisDamageDealt: number;
  detachedNow: boolean;
  leftArmDisabled: boolean;
  rightArmDisabled: boolean;
  leftArmJustDisabled: boolean;
  rightArmJustDisabled: boolean;
}

export interface SkeletonStatusSummary {
  smallIntact: number;
  smallTotal: number;
  largeIntact: number;
  largeTotal: number;
  leftArmHpRatio: number;
  rightArmHpRatio: number;
  leftArmDisabled: boolean;
  rightArmDisabled: boolean;
  zones: Array<{
    zone: SkeletonZone;
    hpPct: number;
    intact: number;
    total: number;
    disabled: boolean;
  }>;
}

const ALL_ZONES: SkeletonZone[] = ['torso', 'pelvis', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];

/**
 * Exact 35-box destructible armor skeleton layout per Titan:
 *   - 10 LARGE boxes (major hull, pelvis, shoulders, thighs, shins)
 *   - 25 SMALL boxes (left arm: 4, right arm: 4, torso: 7, pelvis: 2, left leg: 4, right leg: 4)
 *
 * All coordinates are expressed in the parent bone's local space (using scale factor `1.0`
 * for standard Atlas/Vanguard chassis; Ogre/Stryder builders scale box thickness subtly).
 */
export const TITAN_ARMOR_BOX_SPECS: ArmorBoxSpec[] = [
  // =========================================================
  // 10 LARGE BOXES
  // =========================================================
  {
    id: 'L_torso_front_l',
    label: 'Left Chest Plate',
    size: 'large',
    zone: 'torso',
    anchor: 'torso',
    w: 1.08,
    h: 1.18,
    d: 0.44,
    x: -0.68,
    y: 1.28,
    z: -1.26,
    rx: -0.08,
    colorSlot: 'primary',
  },
  {
    id: 'L_torso_front_r',
    label: 'Right Chest Plate',
    size: 'large',
    zone: 'torso',
    anchor: 'torso',
    w: 1.08,
    h: 1.18,
    d: 0.44,
    x: 0.68,
    y: 1.28,
    z: -1.26,
    rx: -0.08,
    colorSlot: 'primary',
  },
  {
    id: 'L_torso_rear',
    label: 'Reactor Core Pack',
    size: 'large',
    zone: 'torso',
    anchor: 'torso',
    w: 1.95,
    h: 1.48,
    d: 0.72,
    x: 0,
    y: 1.48,
    z: 1.42,
    colorSlot: 'primaryDark',
  },
  {
    id: 'L_pelvis',
    label: 'Pelvis Armor Block',
    size: 'large',
    zone: 'pelvis',
    anchor: 'pelvis',
    w: 2.38,
    h: 0.56,
    d: 2.02,
    x: 0,
    y: 3.68,
    z: -0.02,
    colorSlot: 'primary',
  },
  {
    id: 'L_left_shoulder',
    label: 'Left Shoulder Pauldron',
    size: 'large',
    zone: 'leftArm',
    anchor: 'leftShoulder',
    w: 0.96,
    h: 1.06,
    d: 1.04,
    x: -0.22,
    y: -0.58,
    z: 0,
    colorSlot: 'primary',
  },
  {
    id: 'L_right_shoulder',
    label: 'Right Shoulder Pauldron',
    size: 'large',
    zone: 'rightArm',
    anchor: 'rightShoulder',
    w: 0.96,
    h: 1.06,
    d: 1.04,
    x: 0.22,
    y: -0.58,
    z: 0,
    colorSlot: 'primary',
  },
  {
    id: 'L_left_thigh',
    label: 'Left Thigh Plate',
    size: 'large',
    zone: 'leftLeg',
    anchor: 'leftHip',
    w: 0.98,
    h: 1.32,
    d: 1.12,
    x: 0,
    y: -0.78,
    z: -0.04,
    colorSlot: 'primary',
  },
  {
    id: 'L_right_thigh',
    label: 'Right Thigh Plate',
    size: 'large',
    zone: 'rightLeg',
    anchor: 'rightHip',
    w: 0.98,
    h: 1.32,
    d: 1.12,
    x: 0,
    y: -0.78,
    z: -0.04,
    colorSlot: 'primary',
  },
  {
    id: 'L_left_shin',
    label: 'Left Shin Guard',
    size: 'large',
    zone: 'leftLeg',
    anchor: 'leftKnee',
    w: 0.84,
    h: 1.02,
    d: 0.82,
    x: 0,
    y: -0.56,
    z: -0.1,
    colorSlot: 'primary',
  },
  {
    id: 'L_right_shin',
    label: 'Right Shin Guard',
    size: 'large',
    zone: 'rightLeg',
    anchor: 'rightKnee',
    w: 0.84,
    h: 1.02,
    d: 0.82,
    x: 0,
    y: -0.56,
    z: -0.1,
    colorSlot: 'primary',
  },

  // =========================================================
  // 25 SMALL BOXES
  // =========================================================
  // Left Arm (4 small boxes) -> Controls MAIN weapon system
  {
    id: 'S_l_bicep_outer',
    label: 'Left Bicep Plate',
    size: 'small',
    zone: 'leftArm',
    anchor: 'leftShoulder',
    w: 0.3,
    h: 0.68,
    d: 0.72,
    x: -0.72,
    y: -0.66,
    z: -0.02,
    colorSlot: 'accent',
  },
  {
    id: 'S_l_forearm_front',
    label: 'Left Forearm Shield',
    size: 'small',
    zone: 'leftArm',
    anchor: 'leftElbow',
    w: 0.68,
    h: 0.78,
    d: 0.32,
    x: 0,
    y: -0.68,
    z: -0.44,
    colorSlot: 'secondary',
  },
  {
    id: 'S_l_forearm_back',
    label: 'Left Forearm Housing',
    size: 'small',
    zone: 'leftArm',
    anchor: 'leftElbow',
    w: 0.64,
    h: 0.74,
    d: 0.28,
    x: 0,
    y: -0.72,
    z: 0.42,
    colorSlot: 'primaryDark',
  },
  {
    id: 'S_l_wrist_guard',
    label: 'Left Wrist Cuff',
    size: 'small',
    zone: 'leftArm',
    anchor: 'leftWrist',
    w: 0.56,
    h: 0.34,
    d: 0.58,
    x: -0.08,
    y: -0.16,
    z: 0.02,
    colorSlot: 'accent',
  },

  // Right Arm (4 small boxes) -> Controls SECONDARY big gun system
  {
    id: 'S_r_bicep_outer',
    label: 'Right Bicep Plate',
    size: 'small',
    zone: 'rightArm',
    anchor: 'rightShoulder',
    w: 0.3,
    h: 0.68,
    d: 0.72,
    x: 0.72,
    y: -0.66,
    z: -0.02,
    colorSlot: 'accent',
  },
  {
    id: 'S_r_forearm_front',
    label: 'Right Forearm Shield',
    size: 'small',
    zone: 'rightArm',
    anchor: 'rightElbow',
    w: 0.68,
    h: 0.78,
    d: 0.32,
    x: 0,
    y: -0.68,
    z: -0.44,
    colorSlot: 'secondary',
  },
  {
    id: 'S_r_forearm_back',
    label: 'Right Forearm Housing',
    size: 'small',
    zone: 'rightArm',
    anchor: 'rightElbow',
    w: 0.64,
    h: 0.74,
    d: 0.28,
    x: 0,
    y: -0.72,
    z: 0.42,
    colorSlot: 'primaryDark',
  },
  {
    id: 'S_r_wrist_guard',
    label: 'Right Wrist Cuff',
    size: 'small',
    zone: 'rightArm',
    anchor: 'rightWrist',
    w: 0.56,
    h: 0.34,
    d: 0.58,
    x: 0.08,
    y: -0.16,
    z: 0.02,
    colorSlot: 'accent',
  },

  // Torso (7 small boxes)
  {
    id: 'S_cockpit_brow',
    label: 'Cockpit Brow Plate',
    size: 'small',
    zone: 'torso',
    anchor: 'torso',
    w: 1.48,
    h: 0.34,
    d: 0.62,
    x: 0,
    y: 2.52,
    z: -1.04,
    rx: 0.36,
    colorSlot: 'secondary',
  },
  {
    id: 'S_chest_trim_l',
    label: 'Left Collar Fin',
    size: 'small',
    zone: 'torso',
    anchor: 'torso',
    w: 0.46,
    h: 0.34,
    d: 0.56,
    x: -0.92,
    y: 2.18,
    z: -1.08,
    rx: 0.14,
    colorSlot: 'accent',
  },
  {
    id: 'S_chest_trim_r',
    label: 'Right Collar Fin',
    size: 'small',
    zone: 'torso',
    anchor: 'torso',
    w: 0.46,
    h: 0.34,
    d: 0.56,
    x: 0.92,
    y: 2.18,
    z: -1.08,
    rx: 0.14,
    colorSlot: 'accent',
  },
  {
    id: 'S_side_intake_l',
    label: 'Left Intake Shroud',
    size: 'small',
    zone: 'torso',
    anchor: 'torso',
    w: 0.34,
    h: 0.72,
    d: 0.92,
    x: -1.36,
    y: 1.56,
    z: 0.08,
    colorSlot: 'secondary',
  },
  {
    id: 'S_side_intake_r',
    label: 'Right Intake Shroud',
    size: 'small',
    zone: 'torso',
    anchor: 'torso',
    w: 0.34,
    h: 0.72,
    d: 0.92,
    x: 1.36,
    y: 1.56,
    z: 0.08,
    colorSlot: 'secondary',
  },
  {
    id: 'S_dorsal_vent_l',
    label: 'Left Dorsal Vent',
    size: 'small',
    zone: 'torso',
    anchor: 'torso',
    w: 0.56,
    h: 0.58,
    d: 0.36,
    x: -0.68,
    y: 2.28,
    z: 1.56,
    colorSlot: 'accent',
  },
  {
    id: 'S_dorsal_vent_r',
    label: 'Right Dorsal Vent',
    size: 'small',
    zone: 'torso',
    anchor: 'torso',
    w: 0.56,
    h: 0.58,
    d: 0.36,
    x: 0.68,
    y: 2.28,
    z: 1.56,
    colorSlot: 'accent',
  },

  // Pelvis (2 small boxes)
  {
    id: 'S_skirt_front',
    label: 'Front Waist Skirt',
    size: 'small',
    zone: 'pelvis',
    anchor: 'frontSkirt',
    w: 0.96,
    h: 0.78,
    d: 0.34,
    x: 0,
    y: -0.46,
    z: -0.22,
    rx: 0.14,
    colorSlot: 'secondary',
  },
  {
    id: 'S_pelvis_rear',
    label: 'Rear Waist Bumper',
    size: 'small',
    zone: 'pelvis',
    anchor: 'pelvis',
    w: 1.58,
    h: 0.54,
    d: 0.42,
    x: 0,
    y: 3.45,
    z: 1.12,
    rx: 0.18,
    colorSlot: 'primaryDark',
  },

  // Left Leg (4 small boxes)
  {
    id: 'S_l_hip_cap',
    label: 'Left Hip Cap',
    size: 'small',
    zone: 'leftLeg',
    anchor: 'leftHip',
    w: 0.34,
    h: 0.64,
    d: 0.72,
    x: -0.58,
    y: -0.14,
    z: 0,
    colorSlot: 'accent',
  },
  {
    id: 'S_l_knee_cap',
    label: 'Left Knee Guard',
    size: 'small',
    zone: 'leftLeg',
    anchor: 'leftKnee',
    w: 0.72,
    h: 0.58,
    d: 0.36,
    x: 0,
    y: 0.04,
    z: -0.62,
    rx: 0.14,
    colorSlot: 'knee',
  },
  {
    id: 'S_l_hock_plate',
    label: 'Left Hock Plate',
    size: 'small',
    zone: 'leftLeg',
    anchor: 'leftHock',
    w: 0.56,
    h: 0.52,
    d: 0.32,
    x: 0,
    y: -0.24,
    z: 0.34,
    colorSlot: 'secondary',
  },
  {
    id: 'S_l_ankle_guard',
    label: 'Left Ankle Guard',
    size: 'small',
    zone: 'leftLeg',
    anchor: 'leftHock',
    w: 0.62,
    h: 0.34,
    d: 0.64,
    x: 0,
    y: -0.92,
    z: -0.06,
    colorSlot: 'accent',
  },

  // Right Leg (4 small boxes)
  {
    id: 'S_r_hip_cap',
    label: 'Right Hip Cap',
    size: 'small',
    zone: 'rightLeg',
    anchor: 'rightHip',
    w: 0.34,
    h: 0.64,
    d: 0.72,
    x: 0.58,
    y: -0.14,
    z: 0,
    colorSlot: 'accent',
  },
  {
    id: 'S_r_knee_cap',
    label: 'Right Knee Guard',
    size: 'small',
    zone: 'rightLeg',
    anchor: 'rightKnee',
    w: 0.72,
    h: 0.58,
    d: 0.36,
    x: 0,
    y: 0.04,
    z: -0.62,
    rx: 0.14,
    colorSlot: 'knee',
  },
  {
    id: 'S_r_hock_plate',
    label: 'Right Hock Plate',
    size: 'small',
    zone: 'rightLeg',
    anchor: 'rightHock',
    w: 0.56,
    h: 0.52,
    d: 0.32,
    x: 0,
    y: -0.24,
    z: 0.34,
    colorSlot: 'secondary',
  },
  {
    id: 'S_r_ankle_guard',
    label: 'Right Ankle Guard',
    size: 'small',
    zone: 'rightLeg',
    anchor: 'rightHock',
    w: 0.62,
    h: 0.34,
    d: 0.64,
    x: 0,
    y: -0.92,
    z: -0.06,
    colorSlot: 'accent',
  },
];

/**
 * Damage multiplier matrix:
 * - Small guns excel against small boxes (1.65x) and still damage large boxes (0.55x).
 * - Large guns excel against large boxes (1.75x) and still damage small boxes (0.65x).
 */
export const WEAPON_VS_BOX_MULTIPLIER: Record<WeaponSizeClass, Record<BoxSizeClass, number>> = {
  small: {
    small: 1.65,
    large: 0.55,
  },
  large: {
    small: 0.65,
    large: 1.75,
  },
};

export function computeBoxDamage(
  rawDamage: number,
  weaponClass: WeaponSizeClass,
  boxSize: BoxSizeClass,
): number {
  if (rawDamage <= 0) return 0;
  return Math.max(1, Math.round(rawDamage * WEAPON_VS_BOX_MULTIPLIER[weaponClass][boxSize] * 10) / 10);
}

/**
 * Initializes individual HP states for all 35 destructible boxes (25 small + 10 large)
 * scaled directly from the Titan's maxHp so pieces chip partially before detaching step by step.
 */
export function createSkeletonBoxStates(titanMaxHp: number): ArmorBoxState[] {
  const largeMaxHp = Math.max(24, Math.round(titanMaxHp * 0.145));
  const smallMaxHp = Math.max(12, Math.round(titanMaxHp * 0.055));
  return TITAN_ARMOR_BOX_SPECS.map((spec) => {
    const maxHp = spec.size === 'large' ? largeMaxHp : smallMaxHp;
    return {
      id: spec.id,
      label: spec.label,
      size: spec.size,
      zone: spec.zone,
      hp: maxHp,
      maxHp,
      detached: false,
    };
  });
}

/**
 * Evaluates live armor counts, per-zone damage map status, and arm-disable states:
 * - When left arm is damaged (HP ratio <= threshold OR >= 2 boxes detached) -> MAIN weapon offline
 * - When right arm is damaged (HP ratio <= threshold OR >= 2 boxes detached) -> SECONDARY big gun offline
 */
export function summarizeSkeleton(
  boxes: ArmorBoxState[],
  armDisableHpRatio = 0.55,
): SkeletonStatusSummary {
  let smallIntact = 0;
  let smallTotal = 0;
  let largeIntact = 0;
  let largeTotal = 0;

  const zoneHp: Record<SkeletonZone, number> = {
    torso: 0, pelvis: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0,
  };
  const zoneMax: Record<SkeletonZone, number> = {
    torso: 0, pelvis: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0,
  };
  const zoneIntact: Record<SkeletonZone, number> = {
    torso: 0, pelvis: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0,
  };
  const zoneTotal: Record<SkeletonZone, number> = {
    torso: 0, pelvis: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0,
  };
  const zoneDetached: Record<SkeletonZone, number> = {
    torso: 0, pelvis: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0,
  };

  for (const b of boxes) {
    if (b.size === 'small') {
      smallTotal++;
      if (!b.detached) smallIntact++;
    } else {
      largeTotal++;
      if (!b.detached) largeIntact++;
    }

    zoneHp[b.zone] += Math.max(0, b.hp);
    zoneMax[b.zone] += b.maxHp;
    zoneTotal[b.zone]++;
    if (b.detached) zoneDetached[b.zone]++;
    else zoneIntact[b.zone]++;
  }

  const leftArmHpRatio = zoneMax.leftArm > 0 ? zoneHp.leftArm / zoneMax.leftArm : 0;
  const rightArmHpRatio = zoneMax.rightArm > 0 ? zoneHp.rightArm / zoneMax.rightArm : 0;
  const leftArmDisabled = zoneDetached.leftArm >= 2 || leftArmHpRatio <= armDisableHpRatio;
  const rightArmDisabled = zoneDetached.rightArm >= 2 || rightArmHpRatio <= armDisableHpRatio;

  const zones = ALL_ZONES.map((zone) => {
    const ratio = zoneMax[zone] > 0 ? zoneHp[zone] / zoneMax[zone] : 0;
    return {
      zone,
      hpPct: Math.max(0, Math.min(100, Math.round(ratio * 100))),
      intact: zoneIntact[zone],
      total: zoneTotal[zone],
      disabled: zone === 'leftArm' ? leftArmDisabled : zone === 'rightArm' ? rightArmDisabled : zoneIntact[zone] === 0,
    };
  });

  return {
    smallIntact,
    smallTotal,
    largeIntact,
    largeTotal,
    leftArmHpRatio,
    rightArmHpRatio,
    leftArmDisabled,
    rightArmDisabled,
    zones,
  };
}

/**
 * Applies partial chipping damage to a single skeleton armor box, returning both box damage
 * and bleed-through chassis damage. Pieces must chip down before detaching one at a time.
 */
export function applyDamageToBox(
  boxes: ArmorBoxState[],
  boxIndex: number,
  rawDamage: number,
  weaponClass: WeaponSizeClass,
  armDisableHpRatio = 0.55,
): SkeletonDamageResult | null {
  const box = boxes[boxIndex];
  if (!box || box.detached || rawDamage <= 0) return null;

  const before = summarizeSkeleton(boxes, armDisableHpRatio);
  const rawBoxDmg = computeBoxDamage(rawDamage, weaponClass, box.size);
  // Require at least two partial hits for fresh armor unless already chipped down
  const stepCap = box.hp === box.maxHp ? box.maxHp * 0.72 : box.maxHp;
  const effectiveBoxDmg = Math.min(rawBoxDmg, Math.max(1, stepCap));
  box.hp = Math.max(0, box.hp - effectiveBoxDmg);

  let detachedNow = false;
  let chassisDamageDealt = rawDamage * (box.size === 'large' ? 0.58 : 0.48);
  if (box.hp <= 0) {
    box.detached = true;
    detachedNow = true;
    // Extra structural shock when an armor box physically breaks free
    chassisDamageDealt += box.size === 'large' ? 14 : 6;
  }

  const after = summarizeSkeleton(boxes, armDisableHpRatio);
  return {
    boxId: box.id,
    boxSize: box.size,
    zone: box.zone,
    boxDamageDealt: Math.round(effectiveBoxDmg * 10) / 10,
    chassisDamageDealt: Math.round(chassisDamageDealt * 10) / 10,
    detachedNow,
    leftArmDisabled: after.leftArmDisabled,
    rightArmDisabled: after.rightArmDisabled,
    leftArmJustDisabled: !before.leftArmDisabled && after.leftArmDisabled,
    rightArmJustDisabled: !before.rightArmDisabled && after.rightArmDisabled,
  };
}

/**
 * Selects the best target box index given local/world distance weights.
 * Prefers the closest intact box while gently biasing small guns toward small
 * boxes and large guns toward large boxes when impacts are clustered near the center.
 */
export function chooseWeightedBoxIndex(
  boxes: ArmorBoxState[],
  distances: number[],
  weaponClass: WeaponSizeClass,
): number {
  let bestIdx = -1;
  let bestScore = Infinity;

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.detached) continue;
    const rawDist = distances[i] ?? 999;
    // Bias factor: preferred size reads slightly closer so small guns naturally chip small plates
    // and large guns naturally crack large plates, while direct arm hits still hit the arm!
    const affinity = b.size === weaponClass ? 0.72 : 1.18;
    const score = rawDist * affinity;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Gradually repairs boxes (used by Repair Pad / Repair Core pickups).
 * Returns indices of boxes that were re-attached so visuals can restore them.
 */
export function repairSkeletonBoxes(
  boxes: ArmorBoxState[],
  amount: number,
  restoreDetached = false,
): number[] {
  const reattached: number[] = [];
  if (amount <= 0) return reattached;

  let remaining = amount;
  // First top off damaged-but-attached boxes (prioritize arms so weapons come back online quickly!)
  for (let i = 0; i < boxes.length && remaining > 0; i++) {
    const b = boxes[i];
    if (b.detached || b.hp >= b.maxHp) continue;
    const need = b.maxHp - b.hp;
    const gain = Math.min(need, remaining);
    b.hp += gain;
    remaining -= gain;
  }

  if (restoreDetached && remaining > 0) {
    for (let i = 0; i < boxes.length && remaining > 0; i++) {
      const b = boxes[i];
      if (!b.detached) continue;
      b.detached = false;
      b.hp = Math.min(b.maxHp, Math.max(b.maxHp * 0.55, remaining));
      remaining -= b.hp;
      reattached.push(i);
    }
  }
  return reattached;
}
