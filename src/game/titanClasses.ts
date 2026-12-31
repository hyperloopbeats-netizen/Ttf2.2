import type { TitanClassDef, TitanClassId } from './types';

export const TITAN_CLASSES: TitanClassDef[] = [
  {
    id: 'vanguard',
    name: 'Vanguard',
    chassisClass: 'BT-7274',
    role: 'All-Rounder',
    weaponName: 'XO-16 Chaingun',
    secondaryName: '12-Cell Missile Pod',
    accentHex: '#84a957',
    maxHp: 390, // +200% (3x original 130)
    moveSpeed: 17.6,
    primaryDamage: 24,
    primaryWeaponClass: 'small',
    primaryInterval: 0.12, // ~500 RPM hammering tempo
    primarySpeed: 145,
    primaryHeat: 5.2,
    primaryPellets: 1,
    primarySpread: 0.009,
    primaryColor: 0xffe48f,
    secondaryDamage: 120,
    secondaryWeaponClass: 'large',
    secondaryCooldown: 2.1,
    secondaryRange: 64,
    secondarySplash: 13.0,
    secondarySpeed: 88,
    secondaryColor: 0x38bdf8,
    holdPose: 'twohand',
  },
  {
    id: 'legion',
    name: 'Legion',
    chassisClass: 'Ogre Heavy',
    role: 'Heavy Artillery',
    weaponName: 'Predator Cannon',
    secondaryName: 'Power Shot Core',
    accentHex: '#5ca4db',
    maxHp: 534, // +200% (3x original 178)
    moveSpeed: 13.6,
    primaryDamage: 17,
    primaryWeaponClass: 'small',
    primaryInterval: 0.068, // chainsaw rotary roar
    primarySpeed: 152,
    primaryHeat: 3.3,
    primaryPellets: 1,
    primarySpread: 0.025,
    primaryColor: 0xffd068,
    secondaryDamage: 145,
    secondaryWeaponClass: 'large',
    secondaryCooldown: 2.2,
    secondaryRange: 62,
    secondarySplash: 15.0,
    secondarySpeed: 98,
    secondaryColor: 0xffb74d,
    holdPose: 'twohand',
  },
  {
    id: 'ion',
    name: 'Ion',
    chassisClass: 'Atlas Energy',
    role: 'Directed Energy',
    weaponName: 'Splitter Rifle',
    secondaryName: 'Laser Shot Cannon',
    accentHex: '#ea7c24',
    maxHp: 378, // +200% (3x original 126)
    moveSpeed: 18.0,
    primaryDamage: 14,
    primaryWeaponClass: 'small',
    primaryInterval: 0.2,
    primarySpeed: 168,
    primaryHeat: 7.2,
    primaryPellets: 3, // 3 parallel fan-shaped cyan energy bolts
    primarySpread: 0.036,
    primaryColor: 0x38e8ff,
    secondaryDamage: 132,
    secondaryWeaponClass: 'large',
    secondaryCooldown: 1.85,
    secondaryRange: 72,
    secondarySplash: 11.0,
    secondarySpeed: 142,
    secondaryColor: 0x22d3ee,
    holdPose: 'twohand',
  },
  {
    id: 'ronin',
    name: 'Ronin',
    chassisClass: 'Stryder CQB',
    role: 'Melee Assault',
    weaponName: 'Leadwall Shotgun',
    secondaryName: 'Arc Wave Emitter',
    accentHex: '#d64545',
    maxHp: 312, // +200% (3x original 104)
    moveSpeed: 22.8,
    primaryDamage: 6.5,
    primaryWeaponClass: 'small',
    primaryInterval: 0.34,
    primarySpeed: 132,
    primaryHeat: 9.2,
    primaryPellets: 9, // 9 horizontal wide-dispersion flechette slugs
    primarySpread: 0.115,
    primaryColor: 0xffa45b,
    secondaryDamage: 102,
    secondaryWeaponClass: 'large',
    secondaryCooldown: 1.75,
    secondaryRange: 52,
    secondarySplash: 12.0,
    secondarySpeed: 96,
    secondaryColor: 0x38bdf8,
    holdPose: 'twohand',
  },
  {
    id: 'scorch',
    name: 'Scorch',
    chassisClass: 'Ogre Thermal',
    role: 'Thermal Denial',
    weaponName: 'T-203 Thermite',
    secondaryName: 'Incendiary Traps',
    accentHex: '#e26a2c',
    maxHp: 492, // +200% (3x original 164)
    moveSpeed: 14.4,
    primaryDamage: 48,
    primaryWeaponClass: 'large',
    primaryInterval: 0.42,
    primarySpeed: 74, // heavy ballistic molten arc
    primaryHeat: 10.5,
    primaryPellets: 1,
    primarySpread: 0.014,
    primaryColor: 0xff6e1a,
    secondaryDamage: 148,
    secondaryWeaponClass: 'large',
    secondaryCooldown: 2.45,
    secondaryRange: 58,
    secondarySplash: 17.0,
    secondarySpeed: 64,
    secondaryColor: 0xff5a12,
    holdPose: 'twohand',
  },
  {
    id: 'northstar',
    name: 'Northstar',
    chassisClass: 'Stryder Recon',
    role: 'Aerial Sniper',
    weaponName: 'Plasma Railgun',
    secondaryName: 'VTOL Cluster Pod',
    accentHex: '#e59a2d',
    maxHp: 300, // +200% (3x original 100)
    moveSpeed: 21.0,
    primaryDamage: 74,
    primaryWeaponClass: 'large',
    primaryInterval: 0.46,
    primarySpeed: 290, // instantaneous ionizing plasma beam
    primaryHeat: 12.0,
    primaryPellets: 1,
    primarySpread: 0.001,
    primaryColor: 0xb8f3ff,
    secondaryDamage: 112,
    secondaryWeaponClass: 'large',
    secondaryCooldown: 1.95,
    secondaryRange: 80,
    secondarySplash: 12.5,
    secondarySpeed: 102,
    secondaryColor: 0x60a5fa,
    holdPose: 'twohand',
  },
];

export const TITAN_CLASS_IDS: TitanClassId[] = TITAN_CLASSES.map((t) => t.id);

export const TITAN_CLASS_MAP: Record<TitanClassId, TitanClassDef> = TITAN_CLASSES.reduce(
  (acc, def) => {
    acc[def.id] = def;
    return acc;
  },
  {} as Record<TitanClassId, TitanClassDef>,
);

export function getTitanClass(id: TitanClassId): TitanClassDef {
  return TITAN_CLASS_MAP[id] ?? TITAN_CLASSES[0];
}

/**
 * Picks distinct Titan classes for allied wingmen so the player's team always
 * fields a mixed-class squad rather than duplicate frames.
 */
export function pickAlliedSquadClasses(playerClass: TitanClassId, count = 2): TitanClassId[] {
  const pool = TITAN_CLASS_IDS.filter((id) => id !== playerClass);
  const picks: TitanClassId[] = [];
  for (let i = 0; i < count; i++) {
    picks.push(pool[i % pool.length]);
  }
  return picks;
}

/**
 * Picks diverse enemy Titan classes ensuring the opposing team fields multiple
 * distinct classes across every patrol, wave, and boss deployment.
 */
export function pickEnemySquadClasses(count: number, offset = 0): TitanClassId[] {
  const order: TitanClassId[] = ['ronin', 'scorch', 'northstar', 'ion', 'legion', 'vanguard'];
  const picks: TitanClassId[] = [];
  for (let i = 0; i < count; i++) {
    picks.push(order[(i + offset) % order.length]);
  }
  return picks;
}
