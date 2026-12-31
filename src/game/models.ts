import * as THREE from 'three';
import {
  TITAN_ARMOR_BOX_SPECS,
  type ArmorBoxSpec,
  type BoneAnchorId,
} from './skeletonSystem';
import type { ProceduralTexturePack } from './textures';
import { getTitanClass } from './titanClasses';
import type { EnemyArchetype, TeamId, TitanClassId } from './types';

export interface TitanLegRig {
  hip: THREE.Group;
  knee: THREE.Group;
  hock: THREE.Group;
  ankle: THREE.Group;
}

export interface TitanArmRig {
  shoulder: THREE.Group;
  elbow: THREE.Group;
  wrist: THREE.Group;
}

export interface SkeletonBoxVisual {
  spec: ArmorBoxSpec;
  mesh: THREE.Mesh;
  parent: THREE.Object3D;
  mat: THREE.MeshStandardMaterial;
  baseColor: number;
  baseEmissive: number;
}

export interface PlayerMechRig {
  titanClass: TitanClassId;
  root: THREE.Group;
  pelvis: THREE.Group;
  frontSkirt: THREE.Group;
  waistPivot: THREE.Group;
  torso: THREE.Group;
  headOptic: THREE.Group;
  leftLeg: TitanLegRig;
  rightLeg: TitanLegRig;
  rightArm: TitanArmRig;
  leftArm: TitanArmRig;
  rifleGroup: THREE.Group;
  rifleMuzzle: THREE.Object3D;
  rifleMuzzleFlash: THREE.Mesh;
  rifleMuzzleLight: THREE.PointLight;
  barrelSpinner?: THREE.Object3D;
  missileArmL: THREE.Group;
  missilePodL: THREE.Group;
  missileMuzzleL: THREE.Object3D;
  missileFlashL: THREE.Mesh;
  missileArmR: THREE.Group;
  missilePodR: THREE.Group;
  missileMuzzleR: THREE.Object3D;
  missileFlashR: THREE.Mesh;
  opticGlowMat: THREE.MeshStandardMaterial;
  plasmaGlowMat: THREE.MeshStandardMaterial;
  reactorVentMat: THREE.MeshStandardMaterial;
  armorBoxes: SkeletonBoxVisual[];
  teamRingMesh?: THREE.Mesh;
  hpBarGroup?: THREE.Group;
  hpBarFill?: THREE.Mesh;
  leftArmSparkAnchor: THREE.Object3D;
  rightArmSparkAnchor: THREE.Object3D;
  bodyMaterials: THREE.MeshStandardMaterial[];
  // Legacy alias hooks kept minimal for easy reference
  leftGun: THREE.Group;
  rightGun: THREE.Group;
  plasmaMount: THREE.Group;
}

export interface EnemyMeshRig {
  group: THREE.Group;
  bodyMaterials: THREE.MeshStandardMaterial[];
  crackMat: THREE.MeshBasicMaterial;
  crackMesh: THREE.Mesh;
  crackCanvas: HTMLCanvasElement;
  crackTex: THREE.CanvasTexture;
  eyeMesh: THREE.Mesh;
  legL?: THREE.Mesh;
  legR?: THREE.Mesh;
  turretHead?: THREE.Group;
  laserLine?: THREE.Line;
  mortarRing?: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
}

export function createContactShadow(tex: THREE.CanvasTexture, radius: number): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.06;
  return mesh;
}

function addPart(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = true,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

interface TitanPalette {
  primary: number;
  primaryDark: number;
  secondary: number;
  accent: number;
  kneeAccent: number;
  waist: number;
  pod: number;
  opticColor: number;
  opticEmissive: number;
  ventColor: number;
  ventEmissive: number;
  flashColor: number;
  legSlim: number;
  torsoW: number;
  torsoH: number;
  torsoD: number;
  bicepRightColor?: number;
}

const TITAN_PALETTES: Record<TitanClassId, TitanPalette> = {
  vanguard: {
    primary: 0x566842,       // Scuffed military olive drab
    primaryDark: 0x3b472d,
    secondary: 0xe2dac4,     // Off-white tactical invasion stripes
    accent: 0xef8a17,        // Hazard-orange articulation joints
    kneeAccent: 0xef8a17,
    waist: 0x7c2622,
    pod: 0x343a40,
    opticColor: 0x38bdf8,
    opticEmissive: 0x0ea5e9,
    ventColor: 0xff8a1e,
    ventEmissive: 0xd9480f,
    flashColor: 0xffd27a,
    legSlim: 1.0,
    torsoW: 2.52,
    torsoH: 2.38,
    torsoD: 2.24,
  },
  legion: {
    primary: 0x454a50,       // Distressed dark gunmetal
    primaryDark: 0x2c3035,
    secondary: 0xdcd4c0,     // Weathered cream-white armor plating
    accent: 0xdf7b24,        // Industrial hazard-orange accents
    kneeAccent: 0xdf7b24,
    waist: 0x32363b,
    pod: 0x353b42,
    opticColor: 0xbae6fd,
    opticEmissive: 0x38bdf8,
    ventColor: 0x38bdf8,
    ventEmissive: 0x0284c7,
    flashColor: 0x93c5fd,
    legSlim: 1.18,
    torsoW: 2.9,
    torsoH: 2.55,
    torsoD: 2.52,
    bicepRightColor: 0x3b76a8,
  },
  ion: {
    primary: 0xeae7de,       // Clean factory white composite plating
    primaryDark: 0xc9c3b6,
    secondary: 0xd96824,     // Burnt-orange hazard banding
    accent: 0xe57a25,
    kneeAccent: 0xc45d1f,
    waist: 0x33373d,
    pod: 0x2d3238,
    opticColor: 0x38bdf8,
    opticEmissive: 0x06b6d4,
    ventColor: 0x22d3ee,
    ventEmissive: 0x0891b2,
    flashColor: 0x7dd3fc,
    legSlim: 0.96,
    torsoW: 2.48,
    torsoH: 2.34,
    torsoD: 2.18,
  },
  ronin: {
    primary: 0xe5e3dc,       // Battle-worn white armor
    primaryDark: 0xc6c3b8,
    secondary: 0x9b2226,     // Crimson-red diagonal tactical markings
    accent: 0xa42429,
    kneeAccent: 0x454a50,
    waist: 0x2e3136,
    pod: 0x3a3f46,
    opticColor: 0x60a5fa,
    opticEmissive: 0x2563eb,
    ventColor: 0x38bdf8,
    ventEmissive: 0x0284c7,
    flashColor: 0xfb7185,
    legSlim: 0.78,
    torsoW: 2.28,
    torsoH: 2.22,
    torsoD: 2.04,
  },
  scorch: {
    primary: 0xc85f24,       // Heavy industrial rust-orange & scorched ochre
    primaryDark: 0x8f3f14,
    secondary: 0xe5dac0,     // Heat-discolored cream front armor
    accent: 0xeab308,        // Yellow hazard warning stripes
    kneeAccent: 0x36393d,
    waist: 0x38322d,
    pod: 0x33373b,
    opticColor: 0x93c5fd,
    opticEmissive: 0x3b82f6,
    ventColor: 0xff7b24,
    ventEmissive: 0xea580c,
    flashColor: 0xff9248,
    legSlim: 1.24,
    torsoW: 2.95,
    torsoH: 2.52,
    torsoD: 2.56,
  },
  northstar: {
    primary: 0xde7a24,       // Weathered industrial orange
    primaryDark: 0x9e5418,
    secondary: 0xe5dfd1,     // Off-white paneling
    accent: 0xf59e0b,
    kneeAccent: 0x9a7545,    // Bronze-tan leg trim
    waist: 0x343a40,
    pod: 0x3e454d,
    opticColor: 0x60a5fa,
    opticEmissive: 0x2563eb,
    ventColor: 0x38bdf8,
    ventEmissive: 0x0284c7,
    flashColor: 0x7dd3fc,
    legSlim: 0.72,
    torsoW: 2.32,
    torsoH: 2.18,
    torsoD: 2.12,
  },
};

export interface BuildTitanOptions {
  team?: 'player' | TeamId;
  scale?: number;
  showFloatingBar?: boolean;
  isBoss?: boolean;
}

/**
 * Builds any of the 6 detailed Titan classes with:
 * - Full articulated walking endoskeleton (pelvis, spine, reverse-joint legs, arms, waist twist)
 * - Exactly 35 individual destructible armor boxes (10 large + 25 small) mounted on their bones
 * - Iconic class-specific weapons & silhouette details matching the user's brief
 */
export function buildPlayerMechRig(
  textures: ProceduralTexturePack,
  titanClass: TitanClassId = 'vanguard',
  options: BuildTitanOptions = {},
): PlayerMechRig {
  const pal = TITAN_PALETTES[titanClass] ?? TITAN_PALETTES.vanguard;
  const team = options.team ?? 'player';
  const scale = options.scale ?? 1.0;
  const showBar = options.showFloatingBar ?? (team !== 'player');
  const slim = pal.legSlim;
  const tw = pal.torsoW;
  const th = pal.torsoH;
  const td = pal.torsoD;

  const matPrimary = new THREE.MeshStandardMaterial({
    color: pal.primary,
    roughness: 0.58,
    metalness: 0.34,
  });
  const matPrimaryDark = new THREE.MeshStandardMaterial({
    color: pal.primaryDark,
    roughness: 0.65,
    metalness: 0.38,
  });
  const matSecondary = new THREE.MeshStandardMaterial({
    color: pal.secondary,
    roughness: 0.54,
    metalness: 0.25,
  });
  const matAccent = new THREE.MeshStandardMaterial({
    color: pal.accent,
    roughness: 0.42,
    metalness: 0.28,
  });
  const matKnee = new THREE.MeshStandardMaterial({
    color: pal.kneeAccent,
    roughness: 0.44,
    metalness: 0.3,
  });
  const matDark = new THREE.MeshStandardMaterial({
    color: 0x202326,
    roughness: 0.42,
    metalness: 0.78,
  });
  const matSteel = new THREE.MeshStandardMaterial({
    color: 0x565e66,
    roughness: 0.36,
    metalness: 0.8,
  });
  const matWaist = new THREE.MeshStandardMaterial({
    color: pal.waist,
    roughness: 0.48,
    metalness: 0.46,
  });
  const matPodSlate = new THREE.MeshStandardMaterial({
    color: pal.pod,
    roughness: 0.5,
    metalness: 0.62,
  });
  const matBronze = new THREE.MeshStandardMaterial({
    color: 0xa47944,
    roughness: 0.42,
    metalness: 0.58,
  });
  const matOliveGun = new THREE.MeshStandardMaterial({
    color: 0x6b7048,
    roughness: 0.58,
    metalness: 0.36,
  });
  const matRightBicep = pal.bicepRightColor
    ? new THREE.MeshStandardMaterial({ color: pal.bicepRightColor, roughness: 0.5, metalness: 0.38 })
    : matPrimary;

  // Enemies keep iconic class colors while adding crimson-red team optics & trim beacons
  const opticColor = team === 'enemies' ? 0xff453a : pal.opticColor;
  const opticEmissive = team === 'enemies' ? 0xdc2626 : pal.opticEmissive;

  const opticGlowMat = new THREE.MeshStandardMaterial({
    color: opticColor,
    emissive: opticEmissive,
    emissiveIntensity: team === 'enemies' ? 2.1 : 1.85,
    roughness: 0.12,
    metalness: 0.2,
  });
  const plasmaGlowMat = new THREE.MeshStandardMaterial({
    color: team === 'enemies' ? 0xff7b29 : 0x38bdf8,
    emissive: team === 'enemies' ? 0xea580c : 0x0284c7,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.2,
  });
  const reactorVentMat = new THREE.MeshStandardMaterial({
    color: pal.ventColor,
    emissive: pal.ventEmissive,
    emissiveIntensity: 0.72,
    roughness: 0.34,
    metalness: 0.3,
  });
  const matHeadlight = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  const matEnergyCyan = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.75,
    roughness: 0.18,
    metalness: 0.35,
  });
  const matHazardStripe = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.hazardStripe,
    roughness: 0.52,
    metalness: 0.3,
  });

  const root = new THREE.Group();
  root.scale.setScalar(scale);
  root.add(createContactShadow(textures.contactShadow, titanClass === 'scorch' || titanClass === 'legion' ? 4.2 : 3.7));

  // Ground team halo ring for quick ally vs enemy squad readability
  let teamRingMesh: THREE.Mesh | undefined;
  if (team !== 'player') {
    const ringGeo = new THREE.RingGeometry(2.65, 3.0, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringColor = team === 'allies' ? 0x22d3ee : options.isBoss ? 0xff2d20 : 0xef4444;
    teamRingMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: ringColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: options.isBoss ? 0.65 : 0.42,
        depthWrite: false,
      }),
    );
    teamRingMesh.position.y = 0.09;
    root.add(teamRingMesh);
  }

  const pelvis = new THREE.Group();
  root.add(pelvis);

  // ---------- INNER ENDOSKELETON PELVIS ----------
  const pelvW = 1.9 + slim * 0.25;
  addPart(pelvis, pelvW, 0.86, 1.56, matDark, 0, 3.38, -0.05);
  addPart(pelvis, pelvW - 0.3, 0.36, 1.24, matSteel, 0, 3.72, -0.04, 0, 0, 0, false);

  // Articulated Front Skirt pivot (hosts the small front skirt armor box)
  const frontSkirt = new THREE.Group();
  frontSkirt.position.set(0, 3.68, -0.96);
  addPart(frontSkirt, 0.62, 0.46, 0.14, matDark, 0, -0.28, -0.04, 0.14, 0, 0, false);
  pelvis.add(frontSkirt);

  const hipOffsetX = titanClass === 'scorch' || titanClass === 'legion' ? 1.72 : titanClass === 'northstar' || titanClass === 'ronin' ? 1.44 : 1.56;
  [-1, 1].forEach((side) => {
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.92, 12), matDark);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(side * (hipOffsetX - 0.34), 3.36, -0.08);
    pelvis.add(axle);
  });

  // ---------- 3-SEGMENT REVERSE-JOINT (DIGITIGRADE) ENDOSKELETON LEGS ----------
  const createTitanLeg = (isLeft: boolean): TitanLegRig => {
    const side = isLeft ? -1 : 1;
    const hip = new THREE.Group();
    hip.position.set(side * hipOffsetX, 3.40, -0.10);

    // Exposed hip joint drum & axle
    const hipDrumR = 0.44 + slim * 0.08;
    const hipDrum = new THREE.Mesh(new THREE.CylinderGeometry(hipDrumR, hipDrumR, 0.68, 14), matDark);
    hipDrum.rotation.z = Math.PI / 2;
    hipDrum.castShadow = true;
    hip.add(hipDrum);

    // Inner skeletal thigh strut & hydraulic piston
    addPart(hip, 0.46 * slim, 1.52, 0.56 * slim, matDark, 0, -0.78, 0.02);
    const thighRod = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.38, 8), matSteel);
    thighRod.position.set(-side * 0.24 * slim, -0.76, 0.28);
    hip.add(thighRod);

    // Knee pivot
    const knee = new THREE.Group();
    knee.position.set(0, -1.55, 0);
    const kneeAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.72 * slim, 12), matSteel);
    kneeAxle.rotation.z = Math.PI / 2;
    knee.add(kneeAxle);

    if (titanClass === 'northstar') {
      [-0.18, 0, 0.18].forEach((sx) => {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.36, 6), matSteel);
        spike.rotation.x = -Math.PI / 2 + 0.16;
        spike.position.set(sx, 0.06, -0.84);
        knee.add(spike);
      });
    }

    // Reverse-shin upper skeletal beam
    addPart(knee, 0.42 * slim, 1.12, 0.46 * slim, matDark, 0, -0.56, 0.02);
    addPart(knee, 0.5 * slim, 0.28, 0.34 * slim, matSteel, 0, -0.58, 0.22, 0, 0, 0, false);

    // Hock pivot
    const hock = new THREE.Group();
    hock.position.set(0, -1.12, 0);
    const hockAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.62 * slim, 10), matDark);
    hockAxle.rotation.z = Math.PI / 2;
    hock.add(hockAxle);

    // Lower shin skeletal beam & rear damper rod
    addPart(hock, 0.38 * slim, 1.16, 0.44 * slim, matDark, 0, -0.59, 0.0);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1.08, 8), matSteel);
    rod.position.set(0, -0.56, 0.32 * slim);
    hock.add(rod);

    // Ankle pivot (claw sole rests strictly at y = 0.000)
    const ankle = new THREE.Group();
    ankle.position.set(0, -1.18, 0);
    const ankleBall = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.54 * slim, 10), matDark);
    ankleBall.rotation.z = Math.PI / 2;
    ankle.add(ankleBall);

    // Heavy 3-toe articulated gunmetal claw foot (reinforced for Scorch!)
    const toeScale = titanClass === 'scorch' ? 1.16 : 1.0;
    addPart(ankle, 0.68 * toeScale, 0.22, 0.86, matDark, 0, -0.104, -0.02);
    addPart(ankle, 0.32 * toeScale, 0.16, 0.86 * toeScale, matDark, -0.34 * toeScale, -0.134, -0.54, 0, 0.22);
    addPart(ankle, 0.32 * toeScale, 0.16, 0.86 * toeScale, matDark, 0.34 * toeScale, -0.134, -0.54, 0, -0.22);
    addPart(ankle, 0.28, 0.14, 0.56 * toeScale, matSteel, 0, -0.144, -0.58);
    addPart(ankle, 0.66, 0.18, 0.56, matDark, 0, -0.124, 0.58);

    hip.rotation.x = 0.52;
    knee.rotation.x = -1.34;
    hock.rotation.x = 1.24;
    ankle.rotation.x = -0.42;

    hock.add(ankle);
    knee.add(hock);
    hip.add(knee);
    pelvis.add(hip);
    return { hip, knee, hock, ankle };
  };

  const leftLeg = createTitanLeg(true);
  const rightLeg = createTitanLeg(false);

  // ---------- EXPOSED ABDOMEN & HYDRAULIC SPINE ----------
  const abdomen = new THREE.Group();
  abdomen.position.set(0, 3.88, -0.04);
  const spineCore = new THREE.Mesh(new THREE.CylinderGeometry(0.62 * Math.min(1.15, slim), 0.72 * Math.min(1.15, slim), 1.02, 12), matDark);
  spineCore.position.y = 0.36;
  spineCore.castShadow = true;
  abdomen.add(spineCore);
  [
    [-0.74, -0.32, 0.14],
    [0.74, -0.32, -0.14],
    [-0.82, 0.22, 0.08],
    [0.82, 0.22, -0.08],
  ].forEach(([px, pz, tiltZ]) => {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.92, 8), matWaist);
    cyl.position.set(px, 0.36, pz);
    cyl.rotation.z = tiltZ;
    abdomen.add(cyl);
  });
  pelvis.add(abdomen);

  // ---------- INDEPENDENT WAIST TURRET & CLASS-SPECIFIC CORE CHASSIS ----------
  const waistPivot = new THREE.Group();
  waistPivot.position.set(0, 4.42, -0.04);
  pelvis.add(waistPivot);

  const torso = new THREE.Group();
  waistPivot.add(torso);

  // Dark inner structural skeleton core (stays visible when armor boxes fall off!)
  addPart(torso, tw * 0.78, th * 0.86, td * 0.82, matDark, 0, 1.24, 0.0);
  // Internal glowing reactor core ribs exposed underneath broken chest plates
  addPart(torso, tw * 0.42, 0.56, 0.14, reactorVentMat, 0, 1.32, -(td * 0.41) - 0.04, 0, 0, 0, false);

  const headOptic = new THREE.Group();

  if (titanClass === 'northstar') {
    // NORTHSTAR: Sleek dome cockpit + glowing circular optic + hip tether traps + long sensor mast
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.18, 16, 14), matDark);
    dome.scale.set(0.92, 1.02, 0.9);
    dome.position.set(0, 1.56, -0.45);
    torso.add(dome);
    const bellyBand = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.02, 0.32, 16), matHazardStripe);
    bellyBand.position.set(0, 1.18, -0.45);
    torso.add(bellyBand);

    // Circular focal optic eye
    headOptic.position.set(0, 1.56, -1.56);
    const outerRing = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.24, 20), matDark);
    outerRing.rotation.x = Math.PI / 2;
    headOptic.add(outerRing);
    const midRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.075, 8, 20), opticGlowMat);
    midRing.position.z = -0.13;
    headOptic.add(midRing);
    const coreEye = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 16), opticGlowMat);
    coreEye.rotation.x = Math.PI / 2;
    coreEye.position.z = -0.09;
    headOptic.add(coreEye);
    torso.add(headOptic);

    // Hip-mounted Tether Trap dispensers
    [-1.18, 1.18].forEach((tx) => {
      addPart(pelvis, 0.34, 0.42, 0.62, matPodSlate, tx, 3.68, -0.58);
      addPart(pelvis, 0.16, 0.16, 0.14, opticGlowMat, tx, 3.68, -0.92, 0, 0, 0, false);
    });
    // Rear long-range sensor mast & high-gain antenna
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.065, 2.55, 6), matSteel);
    mast.position.set(-0.85, 3.65, 0.96);
    torso.add(mast);
    addPart(torso, 0.28, 0.48, 0.38, matAccent, -0.85, 4.35, 0.96, 0, 0, 0, false);
  } else if (titanClass === 'scorch') {
    // SCORCH: Heavy burnt-orange faceted dome + hexagonal cluster eye + Firewall ground vents
    addPart(torso, 2.38, 1.56, 0.46, matSecondary, 0, 1.52, -1.04, -0.05);
    addPart(torso, 2.15, 0.26, 0.22, matHazardStripe, 0, 0.56, -1.16, -0.14, 0, 0, false);

    // Hexagonal multi-port optic cluster
    headOptic.position.set(0, 1.66, -1.56);
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.58, 0.22, 6), matDark);
    bezel.rotation.x = Math.PI / 2;
    headOptic.add(bezel);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), opticGlowMat);
      dot.position.set(Math.cos(a) * 0.23, Math.sin(a) * 0.23, -0.14);
      headOptic.add(dot);
    }
    const centerDot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), matHeadlight);
    centerDot.position.set(0, 0, -0.16);
    headOptic.add(centerDot);
    torso.add(headOptic);

    // Under-chassis Firewall ground vents
    [-0.55, 0.55].forEach((vx) => {
      addPart(pelvis, 0.48, 0.22, 0.65, matDark, vx, 2.94, -0.45);
      addPart(pelvis, 0.34, 0.1, 0.44, reactorVentMat, vx, 2.86, -0.45, 0, 0, 0, false);
    });
  } else if (titanClass === 'ronin') {
    // RONIN: Faceted white dome + crimson diagonal marks + Vertical Blue Visor + BACK BROADSWORD!
    addPart(torso, 1.98, 1.38, 0.42, matPrimary, 0, 1.48, -0.92, -0.06);
    addPart(torso, 0.34, 1.48, 0.22, matSecondary, -0.78, 1.48, -1.02, 0, 0, 0.32, false);
    addPart(torso, 0.34, 1.48, 0.22, matSecondary, 0.78, 1.48, -1.02, 0, 0, -0.32, false);

    // Vertical Blue Visor Array
    headOptic.position.set(0, 1.56, -1.32);
    addPart(headOptic, 0.78, 0.88, 0.36, matDark, 0, 0, 0.08);
    addPart(headOptic, 0.56, 0.7, 0.18, matSteel, 0, 0, -0.08);
    addPart(headOptic, 0.18, 0.54, 0.14, opticGlowMat, 0, 0, -0.18, 0, 0, 0, false);
    torso.add(headOptic);

    // Iconic towering segmented Broadsword mounted diagonally across Ronin's back!
    const sword = new THREE.Group();
    sword.position.set(0.35, 1.85, 1.24);
    sword.rotation.set(0.08, 0.06, -0.48);
    addPart(sword, 0.36, 0.92, 0.32, matDark, 0, -1.85, 0);          // Hilt
    addPart(sword, 0.92, 0.22, 0.38, matSteel, 0, -1.32, 0);         // Crossguard
    addPart(sword, 0.42, 4.45, 0.12, matSteel, 0, 1.0, 0);           // Titanium blade
    addPart(sword, 0.14, 4.25, 0.16, matEnergyCyan, -0.14, 1.0, 0, 0, 0, 0, false); // Arc spine
    torso.add(sword);
  } else if (titanClass === 'ion') {
    // ION: Atlas-class clean white composite + burnt-orange bands + huge Cyclopean Central Optics Array + hip tripwires!
    addPart(torso, 2.24, 1.4, 0.46, matPrimary, 0, 1.42, -0.96, -0.06);
    addPart(torso, 0.48, 0.36, 1.32, matSecondary, 0, 2.48, -0.25, 0.36, 0, 0, false);

    // Cyclopean Central Optics Array (massive glowing circular sensor lens)
    headOptic.position.set(0, 1.62, -1.42);
    const lensHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.72, 0.28, 22), matDark);
    lensHousing.rotation.x = Math.PI / 2;
    headOptic.add(lensHousing);
    const outerCyanRing = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.075, 10, 22), matEnergyCyan);
    outerCyanRing.position.z = -0.15;
    headOptic.add(outerCyanRing);
    const coreLens = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.22, 20), opticGlowMat);
    coreLens.rotation.x = Math.PI / 2;
    coreLens.position.z = -0.12;
    headOptic.add(coreLens);
    torso.add(headOptic);

    // Hip-mounted magnetic tripwire dispensers
    [-1.16, 1.16].forEach((hx) => {
      addPart(pelvis, 0.38, 0.46, 0.54, matPodSlate, hx, 3.65, -0.52);
      addPart(pelvis, 0.2, 0.14, 0.12, matEnergyCyan, hx, 3.65, -0.8, 0, 0, 0, false);
    });
  } else if (titanClass === 'legion') {
    // LEGION: Ogre-class distressed dark gunmetal + weathered cream front + Smart Core array + Dual eyes!
    addPart(torso, 2.48, 1.56, 0.48, matSecondary, 0, 1.56, -1.04, -0.06);
    // Lower chest glowing vent matrix
    addPart(torso, 1.18, 0.7, 0.2, matDark, 0, 0.9, -1.34);
    for (let cx = -1; cx <= 1; cx++) {
      for (let cy = 0; cy < 2; cy++) {
        addPart(torso, 0.24, 0.18, 0.08, opticGlowMat, cx * 0.32, 0.78 + cy * 0.26, -1.44, 0, 0, 0, false);
      }
    }

    // Dual glowing recessed optics
    headOptic.position.set(0, 1.9, -1.44);
    addPart(headOptic, 1.48, 0.62, 0.38, matDark, 0, 0, 0.06);
    [-0.42, 0.42].forEach((ex) => {
      addPart(headOptic, 0.42, 0.2, 0.16, opticGlowMat, ex, 0.02, -0.14, 0, 0, 0, false);
    });
    torso.add(headOptic);

    // Rear Exhaust Stack & Auxiliary Power Unit
    [-0.78, 0.78].forEach((sx) => {
      addPart(torso, 0.56, 1.38, 0.58, matDark, sx, 2.95, 0.92);
      addPart(torso, 0.42, 0.18, 0.42, reactorVentMat, sx, 3.68, 0.92, 0, 0, 0, false);
    });
  } else {
    // VANGUARD (BT-7274): Olive drab + off-white invasion stripes + rear sensor mast + dual antennas!
    addPart(torso, 2.1, 1.38, 0.44, matPrimary, 0, 1.24, -0.92, -0.08);
    // White tactical invasion stripe
    addPart(torso, 2.18, 0.22, 0.48, matSecondary, 0, 1.62, -0.94, -0.08, 0, 0, false);
    // Dual rear communications antennas & sensor mast
    [-0.9, 0.9].forEach((ax) => {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 2.0, 6), matDark);
      ant.position.set(ax, 3.55, 0.95);
      torso.add(ant);
    });
    const roofDome = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.34, 12), matPrimaryDark);
    roofDome.position.set(-0.88, 2.98, 0.22);
    torso.add(roofDome);
    const roofEye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), opticGlowMat);
    roofEye.position.set(-0.88, 3.02, 0.02);
    torso.add(roofEye);

    // Classic Vanguard optical camera turret pod
    headOptic.position.set(0, 1.94, -1.36);
    addPart(headOptic, 1.08, 0.84, 0.54, matDark, 0, 0, 0.14);
    addPart(headOptic, 0.8, 0.6, 0.68, matSteel, 0, -0.02, -0.2);
    const lensRim = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.16, 16), matDark);
    lensRim.rotation.x = Math.PI / 2;
    lensRim.position.set(0, -0.03, -0.54);
    headOptic.add(lensRim);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.18, 16), opticGlowMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, -0.03, -0.56);
    headOptic.add(lens);
    torso.add(headOptic);
  }

  // ---------- CLASS-SPECIFIC DORSAL EXHAUSTS ----------
  [-0.58, 0.58].forEach((ex) => {
    const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.23, 0.88, 10), matSteel);
    exh.position.set(ex, 0.72, td * 0.5 + 0.56);
    exh.rotation.x = 0.78;
    torso.add(exh);
  });

  // ---------- TWIN SHOULDER SECONDARY WEAPON PODS (Class-Specific!) ----------
  const buildMissilePod = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    const isTallStrut = titanClass === 'vanguard' || titanClass === 'northstar';
    armPivot.position.set(side * (tw * 0.5 + 0.54), isTallStrut ? 2.78 : 2.66, 0.34);

    if (isTallStrut) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.62, 0.28), matDark);
      strut.position.set(side * 0.42, 0.68, 0.08);
      strut.rotation.z = -side * 0.44;
      strut.castShadow = true;
      armPivot.add(strut);
    } else {
      const stub = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.8, 0.24), matDark);
      stub.position.set(side * 0.2, 0.32, 0.04);
      stub.rotation.z = -side * 0.35;
      armPivot.add(stub);
    }

    const podGroup = new THREE.Group();
    if (isTallStrut) {
      podGroup.position.set(side * 0.86, 1.44, -0.04);
    } else if (titanClass === 'ronin') {
      podGroup.position.set(side * 0.14, 0.76, -0.26);
    } else if (titanClass === 'scorch') {
      podGroup.position.set(side * 0.48, 0.56, -0.22);
    } else {
      podGroup.position.set(side * 0.48, 0.66, -0.26);
    }

    if (titanClass === 'ion' && side < 0) {
      // Ion's Laser Shot Shoulder Cannon with optical focusing lens
      addPart(podGroup, 0.96, 0.84, 1.42, matPrimary, 0, 0.12, 0);
      addPart(podGroup, 0.68, 0.68, 0.46, matDark, 0, 0.12, -0.78);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.2, 16), matEnergyCyan);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, 0.12, -0.96);
      podGroup.add(lens);
    } else if (titanClass === 'northstar') {
      // Dual raised VTOL Hover Thrusters & Cluster Missile Pods with exhaust louvers
      addPart(podGroup, 1.24, 0.96, 1.38, matPrimary, 0, 0.16, 0);
      addPart(podGroup, 1.08, 0.42, 0.24, matDark, 0, -0.34, 0.22);
      for (let l = -1; l <= 1; l++) {
        addPart(podGroup, 0.26, 0.14, 0.18, reactorVentMat, l * 0.32, -0.4, 0.28, 0, 0, 0, false);
      }
      addPart(podGroup, 1.12, 0.72, 0.14, matDark, 0, 0.22, -0.68);
    } else if (titanClass === 'vanguard' && side < 0) {
      // Vanguard's 12-Cell Micro-Missile Cluster Pod with blast-door flaps!
      addPart(podGroup, 1.62, 0.86, 1.08, matPodSlate, 0, 0.18, 0);
      addPart(podGroup, 1.62, 0.14, 0.56, matPrimary, 0, 0.72, -0.34, -0.62); // Open top flap
      for (let cx = 0; cx < 4; cx++) {
        for (let cy = 0; cy < 3; cy++) {
          const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 8), plasmaGlowMat);
          cell.rotation.x = Math.PI / 2;
          cell.position.set(-0.48 + cx * 0.32, -0.06 + cy * 0.24, -0.55);
          podGroup.add(cell);
        }
      }
    } else {
      const podW = titanClass === 'ronin' ? 0.78 : 1.38;
      const podH = titanClass === 'ronin' ? 0.58 : 0.64;
      addPart(podGroup, podW, podH, 1.08, matPodSlate, 0, 0.14, 0);
      addPart(podGroup, podW - 0.12, podH - 0.12, 0.14, matDark, 0, 0.14, -0.52);
      const cols = titanClass === 'ronin' ? 2 : 3;
      for (let cx = 0; cx < cols; cx++) {
        const hole = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.18, 0.08),
          plasmaGlowMat,
        );
        const startX = -((cols - 1) * 0.32) / 2;
        hole.position.set(startX + cx * 0.32, 0.14, -0.58);
        podGroup.add(hole);
      }
    }

    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.14, -0.92);
    podGroup.add(muzzle);

    const flash = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.76, 0),
      new THREE.MeshBasicMaterial({
        color: pal.flashColor,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    flash.position.set(0, 0.14, -1.04);
    flash.visible = false;
    podGroup.add(flash);

    armPivot.add(podGroup);
    torso.add(armPivot);
    return { armPivot, podGroup, muzzle, flash };
  };

  const podL = buildMissilePod(-1);
  const podR = buildMissilePod(1);

  // ---------- LINKED ENDOSKELETON ARMS ----------
  const armOffsetX = tw * 0.5 + 0.72;
  const buildTitanArm = (side: -1 | 1): { rig: TitanArmRig; sparkAnchor: THREE.Object3D } => {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.52, 14), matSteel);
    collar.rotation.z = Math.PI / 2;
    collar.position.set(side * (tw * 0.5 + 0.16), 1.56, 0.12);
    torso.add(collar);

    const shoulder = new THREE.Group();
    shoulder.position.set(side * armOffsetX, 1.56, 0.12);
    shoulder.add(new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 12), matSteel));

    // Exposed skeletal humerus frame (shows clearly once shoulder/bicep boxes fall off!)
    const bicepCoreMat = side > 0 ? matRightBicep : matDark;
    addPart(shoulder, 0.44, 1.28, 0.48, bicepCoreMat, side * 0.18, -0.78, 0);

    const elbow = new THREE.Group();
    elbow.position.set(side * 0.18, -1.48, 0);
    const ePin = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.64, 12), matSteel);
    ePin.rotation.z = Math.PI / 2;
    elbow.add(ePin);

    // Skeletal forearm strut
    addPart(elbow, 0.42, 1.28, 0.46, matDark, 0, -0.74, 0);

    // Class-specific LEFT forearm emitters (Vortex Shield / Thermal Shield / Arc Wave)
    if (side < 0) {
      if (titanClass === 'vanguard' || titanClass === 'ion') {
        const emitter = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 8, 16), matEnergyCyan);
        emitter.rotation.y = Math.PI / 2;
        emitter.position.set(-0.42, -0.72, -0.2);
        elbow.add(emitter);
      } else if (titanClass === 'scorch') {
        // Heavy flame-baffle thermal shield wrist emitter
        addPart(elbow, 0.16, 0.85, 0.72, reactorVentMat, -0.44, -0.74, -0.18, 0, 0, 0, false);
      } else if (titanClass === 'ronin') {
        // Arc Wave capacitor bank
        addPart(elbow, 0.24, 0.72, 0.36, matEnergyCyan, -0.4, -0.76, -0.16, 0, 0, 0, false);
      }
    }

    const wrist = new THREE.Group();
    wrist.position.set(0, -1.48, 0);
    addPart(wrist, 0.38, 0.3, 0.44, matSteel, 0, -0.16, 0);
    for (let f = 0; f < 4; f++) {
      addPart(wrist, 0.1, 0.3, 0.12, matDark, side * -0.16, -0.4, -0.18 + f * 0.12, 0, 0, side * 0.45, false);
    }

    const sparkAnchor = new THREE.Object3D();
    sparkAnchor.position.set(0, -0.72, 0);
    elbow.add(sparkAnchor);

    elbow.add(wrist);
    shoulder.add(elbow);
    torso.add(shoulder);
    return { rig: { shoulder, elbow, wrist }, sparkAnchor };
  };

  const rightArmBuilt = buildTitanArm(1);
  const leftArmBuilt = buildTitanArm(-1);
  const rightArm = rightArmBuilt.rig;
  const leftArm = leftArmBuilt.rig;

  // ---------- CLASS-SPECIFIC PRIMARY WEAPONS ----------
  const rifleGroup = new THREE.Group();
  rifleGroup.position.set(-0.08, -0.36, -0.05);
  let barrelSpinner: THREE.Object3D | undefined;
  let muzzleZ = -4.0;

  if (titanClass === 'northstar') {
    // Plasma Railgun: elongated slender twin parallel magnetic acceleration rails + induction blocks + scope + bipod
    addPart(rifleGroup, 0.48, 0.68, 2.35, matDark, 0, 0, -0.58);
    addPart(rifleGroup, 0.22, 0.18, 4.35, matSteel, 0, 0.24, -2.75);  // Upper rail
    addPart(rifleGroup, 0.22, 0.18, 4.35, matSteel, 0, -0.22, -2.75); // Lower rail
    addPart(rifleGroup, 0.12, 0.14, 3.9, matEnergyCyan, 0, 0.01, -2.65, 0, 0, 0, false); // Induction core
    // Induction blocks along rail
    [-1.9, -2.7, -3.5, -4.3].forEach((bz) => {
      addPart(rifleGroup, 0.34, 0.56, 0.2, matAccent, 0, 0.01, bz, 0, 0, 0, false);
    });
    // Optical scope & rangefinder
    addPart(rifleGroup, 0.24, 0.24, 1.05, matPodSlate, 0.22, 0.5, -0.82);
    // Front folded bipod legs
    addPart(rifleGroup, 0.08, 0.08, 0.95, matDark, -0.2, -0.34, -3.2, 0.18, 0, 0, false);
    addPart(rifleGroup, 0.08, 0.08, 0.95, matDark, 0.2, -0.34, -3.2, 0.18, 0, 0, false);
    muzzleZ = -5.0;
  } else if (titanClass === 'scorch') {
    // T-203 Thermite Launcher: massive cylindrical/octagonal barrel + hydraulic breach + side pressure canisters
    addPart(rifleGroup, 0.72, 0.92, 2.48, matDark, 0, 0.04, -0.68);
    addPart(rifleGroup, 0.78, 0.68, 1.5, matBronze, 0, 0.14, -2.1);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 2.45, 8), matPodSlate);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.12, -2.68);
    rifleGroup.add(tube);
    // Side pressure canisters
    [-0.5, 0.5].forEach((cx) => {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.15, 10), matAccent);
      can.rotation.x = Math.PI / 2;
      can.position.set(cx, 0.12, -1.0);
      rifleGroup.add(can);
    });
    // Heavy under-barrel structural ribbing
    addPart(rifleGroup, 0.48, 0.18, 2.85, matBronze, 0, -0.44, -2.25);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.28, 12), reactorVentMat);
    core.rotation.x = Math.PI / 2;
    core.position.set(0, 0.12, -3.92);
    rifleGroup.add(core);
    muzzleZ = -4.08;
  } else if (titanClass === 'ronin') {
    // Leadwall Shotgun: brutal compact 3-barrel horizontal ballistic scattergun + drum mag + olive heat shield
    addPart(rifleGroup, 0.62, 0.74, 1.95, matDark, 0, 0, -0.46);
    addPart(rifleGroup, 0.72, 0.26, 1.82, matOliveGun, 0, 0.44, -1.12);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.92, 14), matPodSlate);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(0, -0.22, -1.12);
    rifleGroup.add(drum);
    // Three horizontal wide-bore rectangular muzzles
    [-0.26, 0, 0.26].forEach((bx) => {
      addPart(rifleGroup, 0.2, 0.28, 2.15, matSteel, bx, 0.08, -2.35);
      addPart(rifleGroup, 0.24, 0.34, 0.18, matDark, bx, 0.08, -3.44, 0, 0, 0, false);
    });
    muzzleZ = -3.62;
  } else if (titanClass === 'ion') {
    // Splitter Rifle: split parallel particle-acceleration rails + glowing cyan induction coils + capacitor housing
    addPart(rifleGroup, 0.56, 0.78, 2.18, matPrimary, 0, 0.02, -0.45);
    addPart(rifleGroup, 0.48, 0.56, 0.85, matDark, 0, 0.12, 0.95); // Rear capacitor pack
    // Split parallel rails
    addPart(rifleGroup, 0.26, 0.18, 3.05, matSteel, 0, 0.26, -2.28);
    addPart(rifleGroup, 0.26, 0.18, 3.05, matSteel, 0, -0.18, -2.28);
    // Glowing cyan induction coils between rails
    for (let i = 0; i < 4; i++) {
      addPart(rifleGroup, 0.2, 0.26, 0.32, matEnergyCyan, 0, 0.04, -1.55 - i * 0.62, 0, 0, 0, false);
    }
    // Split-brake muzzle emitter nodes
    addPart(rifleGroup, 0.14, 0.22, 0.35, matEnergyCyan, -0.16, 0.04, -3.82, 0, 0, 0, false);
    addPart(rifleGroup, 0.14, 0.22, 0.35, matEnergyCyan, 0.16, 0.04, -3.82, 0, 0, 0, false);
    muzzleZ = -4.1;
  } else if (titanClass === 'legion') {
    // Predator Cannon: colossal 6-barrel rotary 23mm gatling + industrial cage + huge drum + Gun Shield Projector!
    addPart(rifleGroup, 0.72, 0.92, 2.65, matDark, 0, 0.02, -0.65);
    // Massive cylindrical underslung ammo drum
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 1.08, 16), matSecondary);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(0, -0.82, -0.92);
    drum.castShadow = true;
    rifleGroup.add(drum);
    // Armored flexible feed chute back toward lower torso
    addPart(rifleGroup, 0.36, 0.42, 1.75, matDark, -0.45, -0.45, 0.42, 0.22, 0.28);
    // Gun Shield Projector plate directly above receiver with glowing emitter bar
    addPart(rifleGroup, 1.68, 0.92, 0.22, matSecondary, 0, 0.88, -1.72, -0.12);
    addPart(rifleGroup, 1.48, 0.14, 0.26, matEnergyCyan, 0, 1.24, -1.76, -0.12, 0, 0, false);
    // Spinning 6-barrel rotary cluster inside industrial cage
    const spinner = new THREE.Group();
    spinner.position.set(0, 0.06, -2.75);
    for (let b = 0; b < 6; b++) {
      const a = (b / 6) * Math.PI * 2;
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 2.75, 8), matSteel);
      br.rotation.x = Math.PI / 2;
      br.position.set(Math.cos(a) * 0.29, Math.sin(a) * 0.29, 0);
      spinner.add(br);
    }
    const clamp = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.24, 12), matDark);
    clamp.rotation.x = Math.PI / 2;
    clamp.position.z = 0.25;
    spinner.add(clamp);
    const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.44, 0.32, 12), matDark);
    muzzleBrake.rotation.x = Math.PI / 2;
    muzzleBrake.position.z = -1.28;
    spinner.add(muzzleBrake);
    rifleGroup.add(spinner);
    barrelSpinner = spinner;
    muzzleZ = -4.25;
  } else {
    // VANGUARD XO-16 20mm Chaingun: elongated shroud, perforated vent strip, dual rails, optical side unit, box/drum mag, bipod
    addPart(rifleGroup, 0.52, 0.74, 2.42, matDark, 0, 0, -0.62);
    addPart(rifleGroup, 0.36, 0.38, 3.15, matSteel, 0, 0.22, -1.68);
    addPart(rifleGroup, 0.22, 0.22, 3.85, matDark, 0, 0.12, -2.15);
    // Side-mounted optical targeting unit
    addPart(rifleGroup, 0.28, 0.26, 0.92, matPodSlate, 0.32, 0.24, -0.52, 0, 0, 0, false);
    addPart(rifleGroup, 0.18, 0.16, 0.12, matEnergyCyan, 0.32, 0.24, -1.0, 0, 0, 0, false);
    // Underslung drum/box magazine
    const ammoDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.68, 12), matWaist);
    ammoDrum.rotation.x = Math.PI / 2;
    ammoDrum.position.set(0.24, -0.38, -0.96);
    rifleGroup.add(ammoDrum);
    // Bipod stabilizer hardware near handguard
    addPart(rifleGroup, 0.1, 0.1, 0.95, matDark, -0.22, -0.36, -2.4, 0.16, 0, 0, false);
    addPart(rifleGroup, 0.1, 0.1, 0.95, matDark, 0.22, -0.36, -2.4, 0.16, 0, 0, false);
    muzzleZ = -4.1;
  }

  const rifleMuzzle = new THREE.Object3D();
  rifleMuzzle.position.set(0, 0.1, muzzleZ);
  rifleGroup.add(rifleMuzzle);

  const rifleMuzzleFlash = new THREE.Mesh(
    new THREE.OctahedronGeometry(titanClass === 'scorch' ? 0.92 : 0.72, 0),
    new THREE.MeshBasicMaterial({
      color: pal.flashColor,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  rifleMuzzleFlash.position.set(0, 0.1, muzzleZ - 0.15);
  rifleMuzzleFlash.visible = false;
  rifleGroup.add(rifleMuzzleFlash);

  const rifleMuzzleLight = new THREE.PointLight(pal.flashColor, 0, 14);
  rifleMuzzleLight.position.set(0, 0.1, muzzleZ - 0.25);
  rifleGroup.add(rifleMuzzleLight);

  rightArm.wrist.add(rifleGroup);

  // ---------- MOUNT ALL 35 INDIVIDUAL DESTRUCTIBLE ARMOR BOXES (10 LARGE + 25 SMALL) ----------
  const anchors: Record<BoneAnchorId, THREE.Object3D> = {
    pelvis,
    frontSkirt,
    torso,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    leftHock: leftLeg.hock,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    rightHock: rightLeg.hock,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    leftWrist: leftArm.wrist,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    rightWrist: rightArm.wrist,
  };

  const colorMap: Record<ArmorBoxSpec['colorSlot'], number> = {
    primary: pal.primary,
    primaryDark: pal.primaryDark,
    secondary: pal.secondary,
    accent: pal.accent,
    knee: pal.kneeAccent,
  };

  const chassisWidthScale = tw / 2.52;
  const armorBoxes: SkeletonBoxVisual[] = [];
  const bodyMaterials: THREE.MeshStandardMaterial[] = [matPrimary, matSecondary, matAccent];

  for (const spec of TITAN_ARMOR_BOX_SPECS) {
    const parent = anchors[spec.anchor];
    const baseColor = colorMap[spec.colorSlot];
    const mat = new THREE.MeshStandardMaterial({
      color: baseColor,
      roughness: spec.colorSlot === 'accent' ? 0.44 : 0.58,
      metalness: spec.colorSlot === 'accent' ? 0.34 : 0.28,
    });
    const isTorsoBox = spec.anchor === 'torso';
    const isLegBox = spec.anchor.includes('Hip') || spec.anchor.includes('Knee') || spec.anchor.includes('Hock');
    const sx = isTorsoBox ? chassisWidthScale : isLegBox ? slim : 1.0;

    const geo = new THREE.BoxGeometry(spec.w * sx, spec.h, spec.d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(spec.x * sx, spec.y, spec.z);
    mesh.rotation.set(spec.rx ?? 0, spec.ry ?? 0, spec.rz ?? 0);
    mesh.castShadow = spec.size === 'large';
    mesh.receiveShadow = true;
    mesh.userData.boxId = spec.id;
    mesh.userData.boxSize = spec.size;
    parent.add(mesh);

    armorBoxes.push({
      spec,
      mesh,
      parent,
      mat,
      baseColor,
      baseEmissive: 0x000000,
    });
  }

  // ---------- DIEGETIC FLOATING TEAM HP BAR (Allies & Enemies) ----------
  let hpBarGroup: THREE.Group | undefined;
  let hpBarFill: THREE.Mesh | undefined;
  if (showBar) {
    hpBarGroup = new THREE.Group();
    hpBarGroup.position.y = options.isBoss ? 10.6 : 9.4;
    const barW = options.isBoss ? 4.8 : 3.2;
    const barH = options.isBoss ? 0.34 : 0.24;
    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(barW, barH),
      new THREE.MeshBasicMaterial({ color: 0x120f0d, side: THREE.DoubleSide }),
    );
    hpBarGroup.add(bg);
    const fillCol = team === 'allies' ? 0x22d3ee : options.isBoss ? 0xff2d20 : 0xff5a36;
    hpBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(barW - 0.1, barH - 0.06),
      new THREE.MeshBasicMaterial({ color: fillCol, side: THREE.DoubleSide }),
    );
    hpBarFill.position.z = 0.02;
    hpBarGroup.add(hpBarFill);
    root.add(hpBarGroup);
  }

  return {
    titanClass,
    root,
    pelvis,
    frontSkirt,
    waistPivot,
    torso,
    headOptic,
    leftLeg,
    rightLeg,
    rightArm,
    leftArm,
    rifleGroup,
    rifleMuzzle,
    rifleMuzzleFlash,
    rifleMuzzleLight,
    barrelSpinner,
    missileArmL: podL.armPivot,
    missilePodL: podL.podGroup,
    missileMuzzleL: podL.muzzle,
    missileFlashL: podL.flash,
    missileArmR: podR.armPivot,
    missilePodR: podR.podGroup,
    missileMuzzleR: podR.muzzle,
    missileFlashR: podR.flash,
    opticGlowMat,
    plasmaGlowMat,
    reactorVentMat,
    armorBoxes,
    teamRingMesh,
    hpBarGroup,
    hpBarFill,
    leftArmSparkAnchor: leftArmBuilt.sparkAnchor,
    rightArmSparkAnchor: rightArmBuilt.sparkAnchor,
    bodyMaterials,
    leftGun: leftArm.elbow,
    rightGun: rightArm.elbow,
    plasmaMount: podR.podGroup,
  };
}

/**
 * Legacy helper kept for any non-Titan structures / fallback compatibility.
 */
export function buildEnemyMeshRig(
  type: EnemyArchetype,
  textures: ProceduralTexturePack,
): EnemyMeshRig {
  const group = new THREE.Group();
  const isBoss = type === 'boss';
  group.add(createContactShadow(textures.contactShadow, isBoss ? 5.2 : 2.5));
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x423e39, roughness: 0.5, metalness: 0.55 });
  const eyeMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 0.3, 0.2), new THREE.MeshBasicMaterial({ color: 0xff3b3b }));
  group.add(eyeMesh);
  const crackCanvas = document.createElement('canvas');
  crackCanvas.width = 64;
  crackCanvas.height = 64;
  const crackTex = new THREE.CanvasTexture(crackCanvas);
  const crackMat = new THREE.MeshBasicMaterial({ map: crackTex, transparent: true });
  const crackMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), crackMat);
  group.add(crackMesh);
  const hpBarGroup = new THREE.Group();
  const hpBarFill = new THREE.Mesh(new THREE.PlaneGeometry(2, 0.2), new THREE.MeshBasicMaterial({ color: 0xff453a }));
  hpBarGroup.add(hpBarFill);
  group.add(hpBarGroup);
  return {
    group,
    bodyMaterials: [bodyMat],
    crackMat,
    crackMesh,
    crackCanvas,
    crackTex,
    eyeMesh,
    hpBarFill,
    hpBarGroup,
  };
}

export function buildRelaySpireLandmark(): { group: THREE.Group; dish: THREE.Group; beaconMat: THREE.MeshBasicMaterial } {
  const group = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2d2925, roughness: 0.55, metalness: 0.65 });
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x696054, roughness: 0.72, metalness: 0.25 });
  const amberMat = new THREE.MeshStandardMaterial({ color: 0xe69128, roughness: 0.4, metalness: 0.3 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffa63d });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 5.2, 4.2, 8), armorMat);
  base.position.y = 2.1;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const ring = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.0, 0.8, 8), amberMat);
  ring.position.y = 4.2;
  group.add(ring);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.68, 22, 0.68), darkMat);
    leg.position.set(Math.cos(a) * 1.9, 14.5, Math.sin(a) * 1.9);
    leg.rotation.z = Math.cos(a) * 0.08;
    leg.rotation.x = -Math.sin(a) * 0.08;
    leg.castShadow = true;
    group.add(leg);
  }

  [10, 16, 22].forEach((y, idx) => {
    const s = 4.2 - idx * 0.75;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(s, 0.65, s), armorMat);
    deck.position.y = y;
    deck.castShadow = true;
    group.add(deck);
  });

  const dish = new THREE.Group();
  dish.position.y = 24.4;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 5.8, 8), darkMat);
  mast.position.y = 2.2;
  dish.add(mast);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.45, 0.85), amberMat);
  arm.position.y = 1.4;
  dish.add(arm);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.72, 12, 12), beaconMat);
  beacon.position.y = 5.2;
  dish.add(beacon);

  group.add(dish);
  return { group, dish, beaconMat };
}

export function buildObjectiveRelay(): {
  group: THREE.Group;
  ring: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  beam: THREE.Mesh;
  crackCanvas: HTMLCanvasElement;
  crackTex: THREE.CanvasTexture;
} {
  const group = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x262422, roughness: 0.48, metalness: 0.7 });
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x61594f, roughness: 0.72, metalness: 0.3 });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xff5a36,
    emissive: 0xff3b1f,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.2,
  });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 1.4, 8), armorMat);
  plinth.position.y = 0.7;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.58, 5.2, 1.45), darkMat);
    fin.position.set(Math.sin(a) * 1.45, 3.6, Math.cos(a) * 1.45);
    fin.rotation.y = a;
    fin.castShadow = true;
    group.add(fin);
  }

  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 4.6, 12), coreMat);
  core.position.y = 3.8;
  group.add(core);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.2, 8, 24), coreMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 4.6;
  group.add(ring);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.42, 46, 8, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xff3b1f,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  beam.position.y = 26;
  group.add(beam);

  const crackCanvas = document.createElement('canvas');
  crackCanvas.width = 128;
  crackCanvas.height = 128;
  const crackTex = new THREE.CanvasTexture(crackCanvas);
  crackTex.colorSpace = THREE.SRGBColorSpace;

  return { group, ring, coreMat, beam, crackCanvas, crackTex };
}

export function buildWreckedWalker(): THREE.Group {
  const g = new THREE.Group();
  const rust = new THREE.MeshStandardMaterial({ color: 0x4b3c31, roughness: 0.88, metalness: 0.35 });
  const scorch = new THREE.MeshStandardMaterial({ color: 0x262220, roughness: 0.9, metalness: 0.45 });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.8, 2.7), rust);
  hull.position.set(0, 1.15, 0);
  hull.rotation.set(0.32, 0.15, -0.45);
  hull.castShadow = true;
  hull.receiveShadow = true;
  g.add(hull);

  const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.6, 0.8), scorch);
  leg1.position.set(-1.5, 0.6, 1.1);
  leg1.rotation.set(1.25, 0.4, 0.2);
  g.add(leg1);

  const leg2 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.6, 0.8), scorch);
  leg2.position.set(1.8, 0.5, -0.8);
  leg2.rotation.set(-1.15, -0.2, 0.5);
  g.add(leg2);

  return g;
}

/**
 * Composite frontier house / industrial bunker / hab depot with pitched or stepped roof,
 * recessed illuminated windows, armored blast door, and rooftop cooling vents.
 */
export function buildFrontierHouse(
  w: number,
  d: number,
  h: number,
  style: 'bunker' | 'hab' | 'depot',
): THREE.Group {
  const g = new THREE.Group();
  const wallColor = style === 'hab' ? 0xb8a894 : style === 'depot' ? 0x6f7578 : 0x5c554d;
  const trimColor = style === 'hab' ? 0x4b443e : style === 'depot' ? 0xd97d21 : 0x35322e;
  const roofColor = style === 'hab' ? 0x7c452d : style === 'depot' ? 0x3c4347 : 0x413d38;

  const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.86, metalness: 0.14 });
  const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.52, metalness: 0.52 });
  const roofMat = new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.72, metalness: 0.34 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x385060,
    emissive: 0xffb35c,
    emissiveIntensity: style === 'hab' ? 0.55 : 0.25,
    roughness: 0.2,
    metalness: 0.7,
  });

  // Concrete foundation plinth grounded cleanly at y = 0
  const base = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.9, d + 1.2), trimMat);
  base.position.y = 0.45;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  // Main structural hull
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h - 1.2, d), wallMat);
  body.position.y = 0.9 + (h - 1.2) / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Roofline silhouette (pitched cap for hab, stepped parapet + vents for bunker/depot)
  if (style === 'hab') {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 1.6, 1.4, d + 1.6), roofMat);
    roof.position.y = h + 0.1;
    roof.castShadow = true;
    g.add(roof);
    const upperCap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 1.5, d * 0.76), roofMat);
    upperCap.position.y = h + 1.45;
    upperCap.castShadow = true;
    g.add(upperCap);
  } else {
    const overhang = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 1.1, d + 1.0), trimMat);
    overhang.position.y = h + 0.05;
    overhang.castShadow = true;
    g.add(overhang);
    const acUnit = new THREE.Mesh(new THREE.BoxGeometry(w * 0.34, 1.8, d * 0.32), roofMat);
    acUnit.position.set(-w * 0.18, h + 1.4, 0);
    acUnit.castShadow = true;
    g.add(acUnit);
    const dishMast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 3.8, 6), trimMat);
    dishMast.position.set(w * 0.28, h + 2.2, -d * 0.2);
    g.add(dishMast);
  }

  // Front & back window ribbons
  const winW = w * 0.72;
  const winY = h * 0.62;
  const winF = new THREE.Mesh(new THREE.BoxGeometry(winW, 1.25, 0.22), glassMat);
  winF.position.set(0, winY, d / 2 + 0.05);
  g.add(winF);
  const winB = winF.clone();
  winB.position.z = -d / 2 - 0.05;
  g.add(winB);

  // Heavy blast door
  const door = new THREE.Mesh(new THREE.BoxGeometry(3.4, 4.2, 0.36), trimMat);
  door.position.set(0, 2.5, d / 2 + 0.12);
  g.add(door);

  return g;
}

/**
 * Towering orbital launch rocket mounted on a steel launch apron & umbilical gantry tower.
 */
export function buildLaunchRocketPad(scale = 1.0): THREE.Group {
  const g = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x5c5751, roughness: 0.88, metalness: 0.12 });
  const hullWhite = new THREE.MeshStandardMaterial({ color: 0xe6e0d5, roughness: 0.42, metalness: 0.25 });
  const accentOrange = new THREE.MeshStandardMaterial({ color: 0xd9661e, roughness: 0.45, metalness: 0.32 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x2c2a29, roughness: 0.48, metalness: 0.72 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff453a });

  // Blast pad plinth
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 10.5, 2.2, 8), concreteMat);
  pad.position.y = 1.1;
  pad.receiveShadow = true;
  pad.castShadow = true;
  g.add(pad);

  // Main booster core
  const stage1 = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.1, 20, 16), hullWhite);
  stage1.position.y = 13.8;
  stage1.castShadow = true;
  g.add(stage1);

  const interstage = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.85, 3.4, 16), accentOrange);
  interstage.position.y = 25.4;
  interstage.castShadow = true;
  g.add(interstage);

  const stage2 = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.5, 11, 16), hullWhite);
  stage2.position.y = 32.5;
  stage2.castShadow = true;
  g.add(stage2);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(2.45, 7.6, 16), accentOrange);
  nose.position.y = 41.8;
  nose.castShadow = true;
  g.add(nose);

  // Engine skirt & 4 stabilizer fins
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.9, 3.2, 12), darkSteel);
  skirt.position.y = 3.2;
  g.add(skirt);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.42, 7.2, 3.4), accentOrange);
    fin.position.set(Math.sin(a) * 3.8, 6.2, Math.cos(a) * 3.8);
    fin.rotation.y = a;
    fin.castShadow = true;
    g.add(fin);
  }

  // Tall steel umbilical launch tower alongside the rocket
  const towerFrame = new THREE.Group();
  towerFrame.position.set(6.2, 0, 0);
  [-1.1, 1.1].forEach((ox) => {
    [-1.1, 1.1].forEach((oz) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, 39, 0.55), darkSteel);
      col.position.set(ox, 19.5, oz);
      col.castShadow = true;
      towerFrame.add(col);
    });
  });
  [10, 20, 30, 38].forEach((ay) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.6, 0.85), accentOrange);
    arm.position.set(-2.0, ay, 0);
    towerFrame.add(arm);
  });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 10), beaconMat);
  beacon.position.y = 40;
  towerFrame.add(beacon);
  g.add(towerFrame);

  g.scale.setScalar(scale);
  return g;
}

/**
 * Giant armored land runner / cargo crawler vehicle grounded on heavy steel bogie treads.
 */
export function buildLargeRunner(length = 30): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x4c5358, roughness: 0.62, metalness: 0.48 });
  const cargoMat = new THREE.MeshStandardMaterial({ color: 0x9c6e3b, roughness: 0.72, metalness: 0.28 });
  const treadMat = new THREE.MeshStandardMaterial({ color: 0x242220, roughness: 0.88, metalness: 0.35 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe69128, roughness: 0.42, metalness: 0.38 });
  const visorMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  // Quad heavy bogie tracks
  [-length * 0.3, length * 0.3].forEach((bz) => {
    [-4.1, 4.1].forEach((bx) => {
      const bogie = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.8, length * 0.34), treadMat);
      bogie.position.set(bx, 1.4, bz);
      bogie.castShadow = true;
      bogie.receiveShadow = true;
      g.add(bogie);
    });
  });

  // Main chassis deck
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(9.6, 2.4, length), hullMat);
  chassis.position.y = 3.6;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  g.add(chassis);

  // Front armored command bridge
  const cab = new THREE.Mesh(new THREE.BoxGeometry(8.6, 4.6, 7.6), hullMat);
  cab.position.set(0, 7.0, -length * 0.35);
  cab.castShadow = true;
  g.add(cab);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.9, 0.35), visorMat);
  visor.position.set(0, 7.6, -length * 0.35 - 3.8);
  g.add(visor);

  // Twin oversized rear cargo pods
  [-2.4, 2.4].forEach((cx) => {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(4.0, 5.2, length * 0.56), cargoMat);
    pod.position.set(cx, 7.4, length * 0.14);
    pod.castShadow = true;
    g.add(pod);
  });

  // Amber industrial stripe along side skirts
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(9.9, 0.55, length * 0.92), trimMat);
  stripe.position.y = 3.9;
  g.add(stripe);

  return g;
}

/**
 * Huge skyline cooling tower or radar communications mega-tower.
 */
export function buildMegaTower(height = 60, variant: 'cooling' | 'comms' = 'cooling'): THREE.Group {
  const g = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x6c655c, roughness: 0.88, metalness: 0.14 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2c2926, roughness: 0.55, metalness: 0.68 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xd96c1f, roughness: 0.44, metalness: 0.34 });
  const strobeMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });

  if (variant === 'cooling') {
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 11.4, height * 0.55, 16), concreteMat);
    lower.position.y = height * 0.275;
    lower.castShadow = true;
    lower.receiveShadow = true;
    g.add(lower);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 7.2, height * 0.45, 16), concreteMat);
    upper.position.y = height * 0.775;
    upper.castShadow = true;
    g.add(upper);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(8.3, 8.1, height * 0.08, 16), accentMat);
    band.position.y = height * 0.88;
    g.add(band);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(8.6, 0.65, 8, 20).rotateX(Math.PI / 2), darkMat);
    collar.position.y = height;
    g.add(collar);
  } else {
    // Lattice steel mega comms tower
    const base = new THREE.Mesh(new THREE.BoxGeometry(11.5, 4.2, 11.5), concreteMat);
    base.position.y = 2.1;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, height * 0.88, 1.1), darkMat);
      leg.position.set(Math.cos(a) * 3.2, height * 0.44 + 2.5, Math.sin(a) * 3.2);
      leg.rotation.z = Math.cos(a) * 0.06;
      leg.rotation.x = -Math.sin(a) * 0.06;
      leg.castShadow = true;
      g.add(leg);
    }

    [0.35, 0.62, 0.84].forEach((f) => {
      const s = 9.5 - f * 4.5;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(s, 1.2, s), accentMat);
      deck.position.y = height * f;
      g.add(deck);
    });

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.65, height * 0.24, 8), darkMat);
    mast.position.y = height * 0.96;
    g.add(mast);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 10), strobeMat);
    beacon.position.y = height * 1.08;
    g.add(beacon);
  }

  return g;
}

/**
 * Large hazy desert sky dome matching the sunlit canyon reference art:
 * warm golden-cream horizon fading gently into pale dusty slate-blue zenith with solar glow.
 */
export function buildDesertSkyDome(radius = 540): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0.55, 0.34, -0.76).normalize() },
      uZenith: { value: new THREE.Color(0x6e8598) },
      uMidSky: { value: new THREE.Color(0xcab496) },
      uHorizon: { value: new THREE.Color(0xf0d6af) },
      uGround: { value: new THREE.Color(0xa67c52) },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;
        vec3 col;
        if (h < 0.0) {
          col = mix(uHorizon, uGround, clamp(-h * 3.0, 0.0, 1.0));
        } else if (h < 0.24) {
          col = mix(uHorizon, uMidSky, h / 0.24);
        } else {
          col = mix(uMidSky, uZenith, clamp((h - 0.24) / 0.62, 0.0, 1.0));
        }
        float sunDot = max(dot(d, uSunDir), 0.0);
        col += vec3(1.0, 0.88, 0.66) * pow(sunDot, 12.0) * 0.32;
        col += vec3(1.0, 0.96, 0.85) * pow(sunDot, 140.0) * 0.85;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

export interface FirstPersonCockpitRig {
  root: THREE.Group;
  weaponRoot: THREE.Group;
  barrelSpinner: THREE.Group | null;
  muzzleAnchor: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  muzzleLight: THREE.PointLight;
  dispose: () => void;
}

/**
 * Builds an authentic camera-mounted 3D Titan cockpit interior and chunky right-side weapon
 * viewmodel matching the user's attached reference frames (overhead beam, draping red/dark
 * conduit cables, corner telemetry screens, and armored forearm gripping the class cannon).
 */
export function buildFirstPersonCockpitRig(
  textures: ProceduralTexturePack,
  titanClass: TitanClassId,
): FirstPersonCockpitRig {
  const root = new THREE.Group();
  const def = getTitanClass(titanClass);

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x3b4044,
    roughness: 0.62,
    metalness: 0.72,
    bumpMap: textures.metalBump,
    bumpScale: 0.03,
    roughnessMap: textures.metalRoughness,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x202427,
    roughness: 0.56,
    metalness: 0.78,
  });
  const gunmetalMat = new THREE.MeshStandardMaterial({
    color: 0x4b5154,
    roughness: 0.44,
    metalness: 0.82,
    bumpMap: textures.metalBump,
    bumpScale: 0.025,
    roughnessMap: textures.metalRoughness,
  });
  const oliveMat = new THREE.MeshStandardMaterial({
    color:
      titanClass === 'vanguard'
        ? 0x5d6448
        : new THREE.Color(def.accentHex).multiplyScalar(0.56),
    roughness: 0.64,
    metalness: 0.38,
    bumpMap: textures.metalBump,
    bumpScale: 0.02,
    roughnessMap: textures.metalRoughness,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: def.accentHex,
    roughness: 0.48,
    metalness: 0.45,
  });
  const cableRedMat = new THREE.MeshStandardMaterial({
    color: 0x6b2824,
    roughness: 0.7,
    metalness: 0.2,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd4a448,
    roughness: 0.32,
    metalness: 0.9,
  });
  const glowCyanMat = new THREE.MeshBasicMaterial({ color: 0x5eead4 });
  const glowAmberMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const muzzleMat = new THREE.MeshBasicMaterial({
    color: titanClass === 'ion' || titanClass === 'northstar' ? 0x8ef5ff : 0xffdf7a,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // --- 1. Overhead Structural Canopy Beam & Draping Cables ---
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 0.22), darkIronMat);
  topBeam.position.set(0, 0.66, -0.78);
  root.add(topBeam);

  // Subtle upper-center camera sensor housing
  const sensorPod = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.18), metalMat);
  sensorPod.position.set(-0.04, 0.56, -0.75);
  root.add(sensorPod);
  const sensorLens = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.06, 12), darkIronMat);
  sensorLens.rotation.x = Math.PI / 2;
  sensorLens.position.set(-0.04, 0.54, -0.66);
  root.add(sensorLens);

  // Side armored bulkhead pillars
  const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.55, 0.22), metalMat);
  leftPillar.position.set(-1.14, -0.02, -0.72);
  leftPillar.rotation.z = -0.14;
  root.add(leftPillar);
  const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.55, 0.22), metalMat);
  rightPillar.position.set(1.14, -0.02, -0.72);
  rightPillar.rotation.z = 0.14;
  root.add(rightPillar);

  // Draping ribbed conduit cables across upper corners
  const makeCable = (pts: THREE.Vector3[], mat: THREE.Material, rad = 0.015) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, rad, 7, false), mat);
    root.add(tube);
  };
  makeCable(
    [new THREE.Vector3(-1.05, 0.52, -0.72), new THREE.Vector3(-0.72, 0.48, -0.74), new THREE.Vector3(-0.34, 0.58, -0.72)],
    cableRedMat,
    0.014,
  );
  makeCable(
    [new THREE.Vector3(-1.06, 0.46, -0.7), new THREE.Vector3(-0.68, 0.43, -0.72), new THREE.Vector3(-0.28, 0.56, -0.71)],
    darkIronMat,
    0.018,
  );
  makeCable(
    [new THREE.Vector3(1.05, 0.54, -0.72), new THREE.Vector3(0.76, 0.47, -0.74), new THREE.Vector3(0.32, 0.59, -0.72)],
    cableRedMat,
    0.014,
  );
  makeCable(
    [new THREE.Vector3(1.08, 0.47, -0.7), new THREE.Vector3(0.74, 0.41, -0.72), new THREE.Vector3(0.36, 0.56, -0.71)],
    darkIronMat,
    0.017,
  );

  // Upper-right & lower-right cockpit telemetry screens (tilted inward toward pilot)
  const makeScreen = (x: number, y: number, z: number, rx: number, ry: number, w: number, h: number, mat: THREE.Material) => {
    const g = new THREE.Group();
    const housing = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h + 0.04, 0.05), darkIronMat);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    face.position.z = 0.027;
    g.add(housing, face);
    g.position.set(x, y, z);
    g.rotation.set(rx, ry, 0);
    root.add(g);
  };
  makeScreen(0.84, 0.38, -0.72, 0.25, -0.45, 0.24, 0.16, glowCyanMat);
  makeScreen(-0.88, -0.42, -0.74, -0.35, 0.48, 0.26, 0.14, glowAmberMat);

  // Subtle lower-left keypad box
  const keypad = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.18), darkIronMat);
  keypad.position.set(-0.78, -0.52, -0.72);
  keypad.rotation.set(-0.4, 0.38, 0);
  root.add(keypad);

  // --- 2. Chunky Foreground Right-Hand Weapon Viewmodel ---
  const weaponRoot = new THREE.Group();
  weaponRoot.position.set(0.42, -0.27, -0.56);
  weaponRoot.rotation.set(0.03, 0.16, 0.0);
  root.add(weaponRoot);

  // Titan right armored forearm & hand gripping the rear top carry handle
  const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.14, 0.42), oliveMat);
  forearm.position.set(0.22, 0.15, 0.18);
  forearm.rotation.set(-0.14, -0.42, 0.15);
  weaponRoot.add(forearm);
  const elbowBand = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.155, 0.08), accentMat);
  elbowBand.position.set(0.16, 0.16, 0.08);
  elbowBand.rotation.set(-0.14, -0.42, 0.15);
  weaponRoot.add(elbowBand);
  const handGrip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.085, 0.1), darkIronMat);
  handGrip.position.set(0.03, 0.15, -0.02);
  weaponRoot.add(handGrip);

  // Main receiver housing
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.44), gunmetalMat);
  receiver.position.set(0, 0, -0.04);
  weaponRoot.add(receiver);

  // Top carry handle rail
  const handleBar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.03, 0.24), darkIronMat);
  handleBar.position.set(0, 0.135, -0.06);
  weaponRoot.add(handleBar);
  const hPostF = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.07, 0.035), darkIronMat);
  hPostF.position.set(0, 0.105, -0.16);
  const hPostR = hPostF.clone();
  hPostR.position.z = 0.04;
  weaponRoot.add(hPostF, hPostR);

  let barrelSpinner: THREE.Group | null = null;
  let muzzleZ = -0.82;

  if (titanClass === 'legion') {
    // 6-barrel Rotary Predator Cannon + drum + brass belt!
    barrelSpinner = new THREE.Group();
    barrelSpinner.position.set(0, 0.01, -0.5);
    const bGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8);
    bGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const b = new THREE.Mesh(bGeo, darkIronMat);
      b.position.set(Math.cos(a) * 0.048, Math.sin(a) * 0.048, 0);
      barrelSpinner.add(b);
    }
    const clampGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.04, 12);
    clampGeo.rotateX(Math.PI / 2);
    const clamp1 = new THREE.Mesh(clampGeo, gunmetalMat);
    clamp1.position.z = -0.12;
    const clamp2 = new THREE.Mesh(clampGeo, gunmetalMat);
    clamp2.position.z = 0.08;
    const muzzleShroud = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.072, 0.12, 10), gunmetalMat);
    muzzleShroud.rotation.x = Math.PI / 2;
    muzzleShroud.position.z = -0.25;
    barrelSpinner.add(clamp1, clamp2, muzzleShroud);
    weaponRoot.add(barrelSpinner);

    // Massive underslung ammo drum
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 16), oliveMat);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(0, -0.16, 0.02);
    weaponRoot.add(drum);
    // Segmented brass feed belt wrapping into side receiver
    for (let i = 0; i < 6; i++) {
      const shell = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.026, 0.032), brassMat);
      shell.position.set(0.09, -0.09 + i * 0.026, 0.02 + Math.sin(i * 0.5) * 0.01);
      weaponRoot.add(shell);
    }
    muzzleZ = -0.84;
  } else if (titanClass === 'ion' || titanClass === 'northstar') {
    const isRail = titanClass === 'northstar';
    const len = isRail ? 0.72 : 0.48;
    const upperRail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.048, len), gunmetalMat);
    upperRail.position.set(0, 0.058, -0.24 - len * 0.5);
    const lowerRail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.048, len), gunmetalMat);
    lowerRail.position.set(0, -0.038, -0.24 - len * 0.5);
    const coil = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.042, len * 0.85), glowCyanMat);
    coil.position.set(0, 0.01, -0.24 - len * 0.5);
    weaponRoot.add(upperRail, lowerRail, coil);
    muzzleZ = -0.26 - len;
  } else if (titanClass === 'ronin') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.44), gunmetalMat);
    body.position.set(0, 0.01, -0.44);
    const heatVent = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.035, 0.28), accentMat);
    heatVent.position.set(0, 0.05, -0.42);
    weaponRoot.add(body, heatVent);
    muzzleZ = -0.68;
  } else if (titanClass === 'scorch') {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.095, 0.52, 12), gunmetalMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.01, -0.48);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.096, 0.096, 0.06, 12), accentMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.01, -0.62);
    weaponRoot.add(tube, band);
    muzzleZ = -0.76;
  } else {
    // Vanguard XO-16 Chaingun
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.42), gunmetalMat);
    shroud.position.set(0, 0.02, -0.44);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.28, 10), darkIronMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.72);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.11), oliveMat);
    mag.position.set(0, -0.14, -0.02);
    weaponRoot.add(shroud, barrel, mag);
    muzzleZ = -0.88;
  }

  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(0, 0.01, muzzleZ);
  weaponRoot.add(muzzleAnchor);

  const muzzleFlash = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.48, 8), muzzleMat);
  muzzleFlash.rotation.x = -Math.PI / 2;
  muzzleFlash.position.set(0, 0.01, muzzleZ - 0.18);
  muzzleFlash.visible = false;
  weaponRoot.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(
    titanClass === 'ion' || titanClass === 'northstar' ? 0x67e8f9 : 0xffaa3b,
    0,
    12,
  );
  muzzleLight.position.set(0, 0.05, muzzleZ - 0.1);
  weaponRoot.add(muzzleLight);

  return {
    root,
    weaponRoot,
    barrelSpinner,
    muzzleAnchor,
    muzzleFlash,
    muzzleLight,
    dispose: () => {
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
      metalMat.dispose();
      darkIronMat.dispose();
      gunmetalMat.dispose();
      oliveMat.dispose();
      accentMat.dispose();
      cableRedMat.dispose();
      brassMat.dispose();
      glowCyanMat.dispose();
      glowAmberMat.dispose();
      muzzleMat.dispose();
    },
  };
}
