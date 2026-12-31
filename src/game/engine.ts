import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MechAudio } from './audio';
import {
  classifyDamageTier,
  generateCockpitCanopyCracks,
} from './fractalDamage';
import {
  createSector04Blueprint,
  findObstacleAtPoint,
  findZoneAt,
  groundHeightAt,
  lineOfSightClear,
  resolveObstacleCollision,
} from './levelData';
import {
  buildDesertSkyDome,
  buildFirstPersonCockpitRig,
  buildFrontierHouse,
  buildLargeRunner,
  buildLaunchRocketPad,
  buildMegaTower,
  buildObjectiveRelay,
  buildPlayerMechRig,
  buildRelaySpireLandmark,
  buildWreckedWalker,
  type FirstPersonCockpitRig,
  type PlayerMechRig,
} from './models';
import { ParticleAndFractureVFX } from './particles';
import {
  buildNavGrid,
  computeSeparationForce,
  findPath,
  refreshNavGridObstacles,
  type NavGrid,
} from './pathfinding';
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
  SCORE_VALUES,
  stepLegYawTowardVelocity,
  stepWeaponHeat,
} from './rules';
import {
  applyDamageToBox,
  chooseWeightedBoxIndex,
  createSkeletonBoxStates,
  repairSkeletonBoxes,
  summarizeSkeleton,
  type ArmorBoxState,
} from './skeletonSystem';
import {
  getTitanClass,
  pickAlliedSquadClasses,
  pickEnemySquadClasses,
} from './titanClasses';
import {
  createProceduralTexturePack,
  drawFractalCrackSurface,
  type ProceduralTexturePack,
} from './textures';
import type {
  DamageTier,
  EndRunSnapshot,
  EnemyAIState,
  EnemyArchetype,
  GamePhase,
  HazardDef,
  HudSnapshot,
  ObstacleDef,
  OutcomeType,
  PickupDef,
  RelayDef,
  StageBlueprint,
  TeamId,
  TitanClassDef,
  TitanClassId,
  Vec2,
  ViewMode,
  WeaponSizeClass,
} from './types';

interface ObstacleVisual {
  def: ObstacleDef;
  mesh: THREE.Group;
  crackCanvas?: HTMLCanvasElement;
  crackTex?: THREE.CanvasTexture;
  lastTier: DamageTier;
}

interface RelayVisual {
  def: RelayDef;
  group: THREE.Group;
  ring: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  beam: THREE.Mesh;
  crackCanvas: HTMLCanvasElement;
  crackTex: THREE.CanvasTexture;
  lastTier: DamageTier;
}

interface HazardVisual {
  def: HazardDef;
  mesh: THREE.Group;
}

interface PickupVisual {
  def: PickupDef;
  mesh: THREE.Group;
}

interface ActiveProjectile {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  weaponClass: WeaponSizeClass;
  isPlasma: boolean;
  splashRadius: number;
  life: number;
  team: TeamId;
  fromPlayer: boolean;
  speedBoost?: number;
  isThermite?: boolean;
  gravity?: number;
  trailTimer?: number;
  weaponClassId?: TitanClassId;
}

interface ActiveTitanUnit {
  id: string;
  team: TeamId;
  titanClass: TitanClassId;
  titanDef: TitanClassDef;
  type: EnemyArchetype;
  rig: PlayerMechRig;
  boxes: ArmorBoxState[];
  leftArmDamaged: boolean;
  rightArmDamaged: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  legYaw: number;
  hp: number;
  maxHp: number;
  radius: number;
  speed: number;
  aiState: EnemyAIState;
  patrolLoopIdx: number;
  patrolWpIdx: number;
  path: Vec2[];
  pathIndex: number;
  repathTimer: number;
  fireCooldown: number;
  secondaryCooldown: number;
  telegraphTimer: number;
  chargeTimer: number;
  chargeDirX: number;
  chargeDirZ: number;
  flankSide: number;
  hitFlashTimer: number;
  koTimer: number;
  slowTimer: number;
  walkCycle: number;
  lastTier: DamageTier;
  armSparkTimer: number;
  rifleRecoil: number;
  rifleFlashTimer: number;
}

interface FallenTitanWreck {
  rig: PlayerMechRig;
  x: number;
  y: number;
  z: number;
  targetRotX: number;
  targetRotZ: number;
  collapseProgress: number;
  smokeTimer: number;
}

const BEST_SCORE_KEY = 'iron_waist_best_score_v1';

// Pre-allocated scratch vectors (zero-GC in render loop)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _qA = new THREE.Quaternion();
const _sA = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _boxDists: number[] = new Array(35).fill(999);

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class IronWaistEngine {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snap: HudSnapshot) => void;
  private radarCanvas: HTMLCanvasElement | null = null;
  private radarTerrainCache: HTMLCanvasElement | null = null;

  private readonly isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTexturePack;
  private vfx: ParticleAndFractureVFX;
  private audio = new MechAudio();

  private stage: StageBlueprint;
  private navGrid: NavGrid;
  private playerRig: PlayerMechRig;
  private fpCockpit!: FirstPersonCockpitRig;
  private playerBoxes: ArmorBoxState[] = [];
  private playerLeftArmDamaged = false;
  private playerRightArmDamaged = false;
  private playerArmSparkTimer = 0;
  private playerCollapsed = false;
  private playerCollapseProgress = 0;
  private spireDish!: THREE.Group;
  private citadelShieldMesh!: THREE.Mesh;

  private obstacleVisuals: ObstacleVisual[] = [];
  private relayVisuals: RelayVisual[] = [];
  private hazardVisuals: HazardVisual[] = [];
  private pickupVisuals: PickupVisual[] = [];
  private enemies: ActiveTitanUnit[] = [];
  private allies: ActiveTitanUnit[] = [];
  private fallenWrecks: FallenTitanWreck[] = [];
  private readonly maxFallenWrecks = 14;
  private projectiles: ActiveProjectile[] = [];
  private attackTokens = new AttackTokenPool(3);

  // Shared projectile geometries/materials
  private tracerGeo: THREE.CylinderGeometry;
  private tracerMat: THREE.MeshBasicMaterial;
  private allyTracerMat: THREE.MeshBasicMaterial;
  private plasmaGeo: THREE.SphereGeometry;
  private plasmaMat: THREE.MeshBasicMaterial;
  private enemyBoltGeo: THREE.SphereGeometry;
  private enemyBoltMat: THREE.MeshBasicMaterial;
  private bossBoltGeo: THREE.SphereGeometry;

  // Game State
  private phase: GamePhase = 'title';
  private outcome: OutcomeType = null;
  private viewMode: ViewMode = '3rd';
  private score = 0;
  private bestScore = 0;
  private wave = 1;
  private waveTimer = 0;
  private wavePending = false;
  private runTimeSec = 0;
  private enemiesEliminated = 0;
  private damageTaken = 0;
  private fracturesCaused = 0;
  private bossSpawned = false;
  private bossDefeated = false;
  private bossEntity: ActiveTitanUnit | null = null;
  private endRunSnapshot: EndRunSnapshot | null = null;

  // Player state
  private titanClass: TitanClassId = 'vanguard';
  private titanDef: TitanClassDef = getTitanClass('vanguard');
  private px = 0;
  private py = 0;
  private pz = 54;
  private legYaw = 0;
  private torsoYaw = 0;
  private torsoPitch = 0;
  private speed = 0;
  private walkStrideSign = 1;
  private walkCycle = 0;
  private stepParity = 0;
  private hp = 120;
  private maxHp = 120;
  private ghostHp = 120;
  private heat = 0;
  private overheated = false;
  private coolantBuffSec = 0;
  private plasmaCooldown = 0;
  private plasmaMaxCooldown = 2.3;
  private autoCooldown = 0;
  private autoFireLocked = false;
  private secondaryTargetInRange = false;
  private barrelSpinVel = 0;
  private podSide = 1;
  private rifleRecoil = 0;
  private missileRecoilL = 0;
  private missileRecoilR = 0;
  private rifleFlashTimer = 0;
  private missileFlashTimerL = 0;
  private missileFlashTimerR = 0;
  private poseBlend = 0; // 0 = heroic Stage 3 title brace, 1 = combat ready
  private prevTorsoYaw = 0;
  private repairPadActive = false;
  private repairCooldown = 0;
  private hitstopTimer = 0;
  private trauma = 0;

  // Banners & hit feedback
  private bannerTitle: string | null = null;
  private bannerSub: string | null = null;
  private bannerTimer = 0;
  private hitMarkerTick = 0;
  private hitMarkerKill = false;
  private damageFlashTick = 0;

  // Input state (keyboard/mouse + dual mobile thumbsticks)
  private keys = new Set<string>();
  private mouseLeft = false;
  private mouseRight = false;
  private touchMoveTurn = 0;
  private touchMoveForward = 0;
  private touchAimYaw = 0;
  private touchAimPitch = 0;
  private touchFire = false;
  private pointerLocked = false;
  private isDraggingFallback = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private freeLookPointerId: number | null = null;
  private freeLookLastX = 0;
  private freeLookLastY = 0;
  private enemySeq = 0;
  private wreckSmokeTimer = 0;
  private stepDustTimer = 0;
  private thermiteDamageAccum = 0;

  // Cockpit pilot kickback & optical flashback spring state
  private cockpitKickX = 0;
  private cockpitKickY = 0;
  private cockpitKickZ = 0;
  private cockpitKickPitch = 0;
  private cockpitFlashOpacity = 0;
  private cockpitFlashColor = 'rgba(255, 190, 95, 1)';
  private legionShotCount = 0;

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private elapsed = 0;
  private hudEmitAccum = 0;
  private lastPlayerCrackTier: DamageTier = 'intact';
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    try {
      const saved = localStorage.getItem(BEST_SCORE_KEY);
      if (saved) this.bestScore = parseInt(saved, 10) || 0;
    } catch {
      this.bestScore = 0;
    }

    this.isSoftwareGl = detectSoftwareGl();

    // Modern PBR Renderer setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Scene, hazy sunlit desert canyon horizon & sky dome matching reference art
    this.scene = new THREE.Scene();
    const horizonColor = new THREE.Color(0xd9be98);
    this.scene.background = horizonColor;
    this.scene.fog = new THREE.FogExp2(horizonColor.getHex(), 0.0028);
    this.scene.add(buildDesertSkyDome(540));

    // Zero-dependency studio environment map for metallic PBR highlights
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.25, 720);
    this.scene.add(this.camera);

    // Balanced warm sunlit desert lighting rig (1 shadow caster) with strong horizon contrast
    const hemi = new THREE.HemisphereLight(0xf6dfbd, 0x453b31, 0.78);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffebd0, 1.92);
    sun.position.set(82, 118, 72);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 18;
    sun.shadow.camera.far = 360;
    const sd = 148;
    sun.shadow.camera.left = -sd;
    sun.shadow.camera.right = sd;
    sun.shadow.camera.top = sd;
    sun.shadow.camera.bottom = -sd;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x7caad6, 0.48);
    rim.position.set(-70, 35, -60);
    this.scene.add(rim);

    // Procedural Textures & VFX
    this.textures = createProceduralTexturePack(this.renderer);
    this.vfx = new ParticleAndFractureVFX(
      this.scene,
      this.textures.scorchDecal,
      this.textures.cryoDecal,
    );

    // Shared projectile assets
    this.tracerGeo = new THREE.CylinderGeometry(0.11, 0.11, 2.8, 6);
    this.tracerGeo.rotateX(Math.PI / 2);
    this.tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd25e });
    this.allyTracerMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    this.plasmaGeo = new THREE.SphereGeometry(0.68, 12, 12);
    this.plasmaMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    this.enemyBoltGeo = new THREE.SphereGeometry(0.46, 10, 10);
    this.enemyBoltMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b });
    this.bossBoltGeo = new THREE.SphereGeometry(0.85, 12, 12);

    // Build Level Blueprint & NavGrid
    this.stage = createSector04Blueprint();
    this.navGrid = buildNavGrid(this.stage.playableHalf, 3.6, this.stage.obstacles, 1.9, 0.44);

    // Build World Geometry
    this.buildTerrain();
    this.buildStageStructures();
    this.buildDynamicStageEntities();

    // Build Player Mech (supports all 6 drawn Titan classes!)
    const paramsEarly = new URLSearchParams(window.location.search);
    const urlTitan = paramsEarly.get('titan') as TitanClassId | null;
    if (urlTitan && ['vanguard', 'legion', 'ion', 'ronin', 'scorch', 'northstar'].includes(urlTitan)) {
      this.titanClass = urlTitan;
      this.titanDef = getTitanClass(urlTitan);
      this.applyTitanStats();
    }
    this.playerRig = buildPlayerMechRig(this.textures, this.titanClass, { team: 'player' });
    this.playerBoxes = createSkeletonBoxStates(this.maxHp);
    this.scene.add(this.playerRig.root);
    this.fpCockpit = buildFirstPersonCockpitRig(this.textures, this.titanClass);
    this.fpCockpit.root.visible = false;
    this.camera.add(this.fpCockpit.root);
    this.tracerMat.color.setHex(this.titanDef.primaryColor);
    this.plasmaMat.color.setHex(this.titanDef.secondaryColor);
    this.syncPlayerTransform();

    // Seed mixed-class allied wingmen and diverse enemy Titan patrols
    this.spawnAlliedSquad();
    this.spawnInitialPatrols();

    // Pre-compile shaders on real GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Check URL ?autostart=1
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      this.startRun(false);
    } else {
      document.body.dataset.state = 'title';
      this.emitHud();
    }

    this.lastTime = performance.now();
    this.tick();
  }

  public setRadarCanvas(canvas: HTMLCanvasElement | null): void {
    this.radarCanvas = canvas;
    if (canvas) this.drawRadar();
  }

  // ---------- TERRAIN & WORLD BUILDING ----------
  private buildTerrain(): void {
    const size = this.stage.terrainHalf * 2;
    const segs = 128;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = groundHeightAt(x, z);
      pos.setY(i, h);

      // Blend biome vertex colors by elevation, zone, and convoy roads
      let onRoad = false;
      for (const road of this.stage.roads) {
        for (let j = 0; j < road.length - 1; j++) {
          const a = road[j];
          const b = road[j + 1];
          const abx = b.x - a.x;
          const abz = b.z - a.z;
          const abLenSq = abx * abx + abz * abz || 1;
          const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / abLenSq));
          const d = Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t));
          if (d < 4.5) {
            onRoad = true;
            break;
          }
        }
        if (onRoad) break;
      }

      if (h > 9.5) {
        // Outer sandstone canyon cliff mesas (rich rust terracotta)
        const rockMix = Math.min(1, (h - 9.5) / 18);
        col.setRGB(
          0.62 - rockMix * 0.16,
          0.36 - rockMix * 0.12,
          0.22 - rockMix * 0.09,
        );
      } else if (h < -1.0) {
        // West Cooling Trench floor (cool industrial slate contrast)
        col.setRGB(0.38, 0.44, 0.48);
      } else if (h > 3.8) {
        // East Reactor Overwatch Ridge (sun-baked ochre concrete)
        col.setRGB(0.68, 0.56, 0.42);
      } else if (onRoad) {
        // Dark armored service road corridor for unmistakable wayfinding
        col.setRGB(0.32, 0.29, 0.26);
      } else {
        // Main dusty desert basin floor (rich warm sand without wash-out)
        col.setRGB(0.76, 0.64, 0.49);
      }

      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: this.textures.terrainAlbedo,
      bumpMap: this.textures.terrainBump,
      bumpScale: 0.25,
      roughness: 0.94,
      metalness: 0.04,
    });

    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    this.scene.add(terrain);

    // Pre-bake static terrain cache for the tactical radar minimap
    this.bakeRadarTerrainCache();
  }

  private bakeRadarTerrainCache(): void {
    const size = 180;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const half = this.stage.playableHalf;

    ctx.fillStyle = '#181410';
    ctx.fillRect(0, 0, size, size);

    const img = ctx.createImageData(size, size);
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const wx = ((px / size) * 2 - 1) * half;
        const wz = ((py / size) * 2 - 1) * half;
        const h = groundHeightAt(wx, wz);
        let r = 44; let g = 38; let b = 30;
        if (h > 8) {
          r = 92; g = 56; b = 38;
        } else if (h > 3.6) {
          r = 78; g = 66; b = 50;
        } else if (h > 1.8) {
          r = 62; g = 52; b = 40;
        } else if (h < -1.0) {
          r = 34; g = 46; b = 52;
        }
        // Contour line bands
        if (Math.abs((h * 1.4) % 1) < 0.06) {
          r += 14; g += 12; b += 10;
        }
        const i = (py * size + px) * 4;
        img.data[i] = Math.min(255, r);
        img.data[i + 1] = Math.min(255, g);
        img.data[i + 2] = Math.min(255, b);
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Draw convoy roads
    ctx.strokeStyle = 'rgba(230, 145, 40, 0.28)';
    ctx.lineWidth = 2;
    for (const road of this.stage.roads) {
      ctx.beginPath();
      road.forEach((p, idx) => {
        const rx = ((p.x / half) * 0.5 + 0.5) * size;
        const ry = ((p.z / half) * 0.5 + 0.5) * size;
        if (idx === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      ctx.stroke();
    }

    this.radarTerrainCache = c;
  }

  private buildStageStructures(): void {
    // 1. Central Relay Spire Landmark
    const spire = buildRelaySpireLandmark();
    const sy = groundHeightAt(this.stage.landmark.x, this.stage.landmark.z);
    spire.group.position.set(this.stage.landmark.x, sy, this.stage.landmark.z);
    this.scene.add(spire.group);
    this.spireDish = spire.dish;

    // 2. Command Citadel Shield dome (lowers when all 3 Jammer Relays are destroyed)
    const bs = this.stage.bossSpawn;
    const shieldGeo = new THREE.SphereGeometry(11, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    const shieldMat = new THREE.MeshBasicMaterial({
      color: 0xff5a36,
      transparent: true,
      opacity: 0.16,
      wireframe: true,
    });
    this.citadelShieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    this.citadelShieldMesh.position.set(bs.x, groundHeightAt(bs.x, bs.z), bs.z);
    this.scene.add(this.citadelShieldMesh);

    // 3. Repair / Coolant Staging Pad at Drop Zone Alpha
    const rp = this.stage.repairPad;
    const ry = groundHeightAt(rp.x, rp.z) - 0.025;
    const padOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(rp.radius, rp.radius + 0.5, 0.12, 24),
      new THREE.MeshStandardMaterial({ color: 0x2f332e, roughness: 0.65, metalness: 0.4 }),
    );
    padOuter.position.set(rp.x, ry, rp.z);
    padOuter.receiveShadow = true;
    this.scene.add(padOuter);

    const padRing = new THREE.Mesh(
      new THREE.RingGeometry(rp.radius - 0.9, rp.radius - 0.25, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x34d399, side: THREE.DoubleSide }),
    );
    padRing.position.set(rp.x, ry + 0.075, rp.z);
    this.scene.add(padRing);

    // 4. Overhead Cooling Trench Pipe Gantries
    const gantryMat = new THREE.MeshStandardMaterial({ color: 0x3a3732, roughness: 0.55, metalness: 0.65 });
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0xb97524, roughness: 0.42, metalness: 0.52 });
    for (const g of this.stage.gantries) {
      const gg = new THREE.Group();
      const gy = groundHeightAt(g.x, g.z);
      gg.position.set(g.x, gy, g.z);
      gg.rotation.y = g.rotY;
      [-g.span / 2, g.span / 2].forEach((sx) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, g.height, 1.1), gantryMat);
        leg.position.set(sx, g.height / 2, 0);
        leg.castShadow = true;
        gg.add(leg);
      });
      const beam = new THREE.Mesh(new THREE.BoxGeometry(g.span + 1.8, 0.95, 1.5), gantryMat);
      beam.position.y = g.height;
      beam.castShadow = true;
      gg.add(beam);
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, g.span + 1.2, 10).rotateZ(Math.PI / 2), pipeMat);
      pipe.position.set(0, g.height + 0.85, 0);
      gg.add(pipe);
      this.scene.add(gg);
    }

    // 5. Environmental Storytelling: Downed Recon Walker Wreck
    const wr = this.stage.wreckProp;
    const wreck = buildWreckedWalker();
    wreck.position.set(wr.x, groundHeightAt(wr.x, wr.z), wr.z);
    wreck.rotation.y = wr.yaw;
    this.scene.add(wreck);

    // 6. Expanded World Landmarks: Frontier Houses, Orbital Rockets, Large Runners, Huge Towers
    for (const h of this.stage.houses) {
      const mesh = buildFrontierHouse(h.w, h.d, h.h, h.style);
      mesh.position.set(h.x, groundHeightAt(h.x, h.z), h.z);
      mesh.rotation.y = h.rotY;
      this.scene.add(mesh);
    }

    for (const r of this.stage.rockets) {
      const mesh = buildLaunchRocketPad(r.scale);
      mesh.position.set(r.x, groundHeightAt(r.x, r.z), r.z);
      mesh.rotation.y = r.rotY;
      this.scene.add(mesh);
    }

    for (const rn of this.stage.runners) {
      const mesh = buildLargeRunner(rn.length);
      mesh.position.set(rn.x, groundHeightAt(rn.x, rn.z), rn.z);
      mesh.rotation.y = rn.rotY;
      this.scene.add(mesh);
    }

    for (const tw of this.stage.towers) {
      const mesh = buildMegaTower(tw.height, tw.variant);
      mesh.position.set(tw.x, groundHeightAt(tw.x, tw.z), tw.z);
      this.scene.add(mesh);
    }

    // 7. Instanced desert boulders lining outer canyon mesas (natural framing, ±15% scale variation)
    const rockGeo = new THREE.DodecahedronGeometry(3.2, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.04,
    });
    const rockCount = 62;
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    const dummy = new THREE.Object3D();
    const rCol = new THREE.Color();
    for (let i = 0; i < rockCount; i++) {
      const angle = (i / rockCount) * Math.PI * 2 + (i % 3) * 0.09;
      const dist = 128 + (i % 4) * 5.8;
      const rx = Math.cos(angle) * dist;
      const rz = Math.sin(angle) * dist;
      const ryPos = groundHeightAt(rx, rz);
      const s = 0.9 + ((i * 37) % 100) / 130;
      dummy.position.set(rx, ryPos + s * 0.22, rz);
      dummy.rotation.set(i * 0.4, i * 1.1, i * 0.25);
      dummy.scale.set(s * 1.45, s * (0.78 + (i % 3) * 0.25), s * 1.25);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
      const shade = 0.82 + ((i * 19) % 30) / 150;
      rCol.setRGB(0.66 * shade, 0.44 * shade, 0.31 * shade);
      rocks.setColorAt(i, rCol);
    }
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    this.scene.add(rocks);
  }

  private buildDynamicStageEntities(): void {
    // Clear existing dynamic stage meshes if rebuilding on restart
    for (const ov of this.obstacleVisuals) {
      this.scene.remove(ov.mesh);
      ov.crackTex?.dispose();
    }
    this.obstacleVisuals = [];
    for (const rv of this.relayVisuals) {
      this.scene.remove(rv.group);
      rv.crackTex.dispose();
    }
    this.relayVisuals = [];
    for (const hv of this.hazardVisuals) this.scene.remove(hv.mesh);
    this.hazardVisuals = [];
    for (const pv of this.pickupVisuals) this.scene.remove(pv.mesh);
    this.pickupVisuals = [];

    // Re-create fresh blueprint state
    this.stage = createSector04Blueprint();
    refreshNavGridObstacles(this.navGrid, this.stage.obstacles);

    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.concreteAlbedo,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.16,
      roughness: 0.88,
      metalness: 0.08,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x3b3d3a,
      roughness: 0.44,
      metalness: 0.68,
    });
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x825940,
      roughness: 0.94,
      metalness: 0.04,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.hazardStripe,
      roughness: 0.55,
      metalness: 0.25,
    });

    // Build obstacles (skip spire core mesh since landmark is already drawn)
    for (const o of this.stage.obstacles) {
      if (o.id === 'obs_spire_core') continue;
      const w = o.maxX - o.minX;
      const d = o.maxZ - o.minZ;
      const cx = (o.minX + o.maxX) * 0.5;
      const cz = (o.minZ + o.maxZ) * 0.5;
      const g = new THREE.Group();
      g.position.set(cx, o.baseY, cz);

      const baseMat = o.material === 'steel' ? steelMat : o.material === 'rock' ? rockMat : concreteMat;
      const bodyGeo = o.material === 'rock'
        ? new THREE.DodecahedronGeometry(Math.max(w, d) * 0.56, 0)
        : new THREE.BoxGeometry(w, o.height, d);
      const body = new THREE.Mesh(bodyGeo, baseMat);
      body.position.y = o.material === 'rock' ? o.height * 0.42 : o.height * 0.5;
      if (o.material === 'rock') {
        body.scale.set(w / Math.max(w, d), o.height / Math.max(w, d), d / Math.max(w, d));
      }
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      if (o.destructible) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.58, d + 0.16), hazardMat);
        cap.position.y = o.height - 0.35;
        g.add(cap);

        // Dual-sided fractal crack overlay canvas texture for live structural fracturing
        const crackCanvas = document.createElement('canvas');
        crackCanvas.width = 256;
        crackCanvas.height = 128;
        const crackTex = new THREE.CanvasTexture(crackCanvas);
        crackTex.colorSpace = THREE.SRGBColorSpace;
        const cMat = new THREE.MeshBasicMaterial({
          map: crackTex,
          transparent: true,
          opacity: 0.96,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        });

        const addCrackFace = (fx: number, fz: number, fw: number, rotY: number) => {
          const fm = new THREE.Mesh(new THREE.PlaneGeometry(fw, o.height * 0.92), cMat);
          fm.position.set(fx, o.height * 0.48, fz);
          fm.rotation.y = rotY;
          g.add(fm);
        };
        addCrackFace(0, d / 2 + 0.04, w * 0.96, 0);
        addCrackFace(0, -d / 2 - 0.04, w * 0.96, Math.PI);
        addCrackFace(w / 2 + 0.04, 0, d * 0.96, Math.PI / 2);
        addCrackFace(-w / 2 - 0.04, 0, d * 0.96, -Math.PI / 2);

        this.scene.add(g);
        this.obstacleVisuals.push({ def: o, mesh: g, crackCanvas, crackTex, lastTier: 'intact' });
      } else {
        if (o.material === 'steel') {
          const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 0.72, d + 0.18), hazardMat);
          band.position.y = o.height * 0.65;
          g.add(band);
        }
        this.scene.add(g);
        this.obstacleVisuals.push({ def: o, mesh: g, lastTier: 'intact' });
      }
    }

    // Build Objective Relay Pylons
    for (const r of this.stage.relays) {
      const built = buildObjectiveRelay();
      const ry = groundHeightAt(r.x, r.z);
      built.group.position.set(r.x, ry, r.z);
      this.scene.add(built.group);
      this.relayVisuals.push({
        def: r,
        group: built.group,
        ring: built.ring,
        coreMat: built.coreMat,
        beam: built.beam,
        crackCanvas: built.crackCanvas,
        crackTex: built.crackTex,
        lastTier: 'intact',
      });
    }

    // Build Explosive Fuel Barrels & Cryo Coolant Tanks
    const fuelMat = new THREE.MeshStandardMaterial({ color: 0xc23828, roughness: 0.42, metalness: 0.45 });
    const cryoMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.28, metalness: 0.55 });
    const bandDark = new THREE.MeshStandardMaterial({ color: 0x22201e, roughness: 0.55, metalness: 0.72 });
    for (const hz of this.stage.hazards) {
      const hg = new THREE.Group();
      const hy = groundHeightAt(hz.x, hz.z);
      hg.position.set(hz.x, hy, hz.z);
      const isFuel = hz.type === 'fuel';
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(isFuel ? 0.92 : 0.85, isFuel ? 0.92 : 0.85, isFuel ? 2.5 : 2.9, 12),
        isFuel ? fuelMat : cryoMat,
      );
      cyl.position.y = isFuel ? 1.25 : 1.45;
      cyl.castShadow = true;
      hg.add(cyl);

      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.96, 0.28, 12), bandDark);
      band.position.y = isFuel ? 1.25 : 1.5;
      hg.add(band);

      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 8, 8),
        new THREE.MeshBasicMaterial({ color: isFuel ? 0xff9d2e : 0x7dd3fc }),
      );
      beacon.position.y = isFuel ? 2.62 : 3.05;
      hg.add(beacon);

      this.scene.add(hg);
      this.hazardVisuals.push({ def: hz, mesh: hg });
    }

    // Build Collectible Pickups (Secret Alcove + Tactical Caches)
    for (const pk of this.stage.pickups) {
      const pg = new THREE.Group();
      const py = groundHeightAt(pk.x, pk.z);
      pg.position.set(pk.x, py, pk.z);
      const isRepair = pk.type === 'repair';
      const color = isRepair ? 0x10b981 : 0x38bdf8;
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.92, 0),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.75,
          roughness: 0.2,
          metalness: 0.3,
        }),
      );
      core.position.y = 1.65;
      pg.add(core);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.25, 0.08, 6, 20).rotateX(Math.PI / 2),
        new THREE.MeshBasicMaterial({ color }),
      );
      ring.position.y = 0.25;
      pg.add(ring);
      this.scene.add(pg);
      this.pickupVisuals.push({ def: pk, mesh: pg });
    }

    this.citadelShieldMesh.visible = true;
  }

  // ---------- ALLIED & ENEMY MIXED-CLASS TITAN SQUADS ----------
  private spawnAlliedSquad(): void {
    this.clearAllies();
    const allyClasses = pickAlliedSquadClasses(this.titanClass, 2);
    const offsets = [
      { dx: -12, dz: -4 },
      { dx: 12, dz: -4 },
    ];
    allyClasses.forEach((cls, idx) => {
      const def = getTitanClass(cls);
      const ax = this.stage.spawn.x + offsets[idx].dx;
      const az = this.stage.spawn.z + offsets[idx].dz;
      const pos = { x: ax, z: az };
      resolveObstacleCollision(pos, 2.5, this.stage.obstacles, this.stage.playableHalf);
      const y = groundHeightAt(pos.x, pos.z);
      const rig = buildPlayerMechRig(this.textures, cls, { team: 'allies', showFloatingBar: true });
      rig.root.position.set(pos.x, y, pos.z);
      this.scene.add(rig.root);

      const maxHp = Math.round(def.maxHp * 1.15);
      const ally: ActiveTitanUnit = {
        id: `ally_${idx}_${cls}`,
        team: 'allies',
        titanClass: cls,
        titanDef: def,
        type: 'scout',
        rig,
        boxes: createSkeletonBoxStates(maxHp),
        leftArmDamaged: false,
        rightArmDamaged: false,
        x: pos.x,
        y,
        z: pos.z,
        vx: 0,
        vz: 0,
        yaw: 0,
        legYaw: 0,
        hp: maxHp,
        maxHp,
        radius: 2.5,
        speed: def.moveSpeed * 0.65,
        aiState: 'combat',
        patrolLoopIdx: 0,
        patrolWpIdx: 0,
        path: [],
        pathIndex: 0,
        repathTimer: 0.2,
        fireCooldown: 0.8 + idx * 0.3,
        secondaryCooldown: 1.5,
        telegraphTimer: 0,
        chargeTimer: 0,
        chargeDirX: 0,
        chargeDirZ: -1,
        flankSide: idx === 0 ? -1 : 1,
        hitFlashTimer: 0,
        koTimer: 0,
        slowTimer: 0,
        walkCycle: idx * 2.1,
        lastTier: 'intact',
        armSparkTimer: 0,
        rifleRecoil: 0,
        rifleFlashTimer: 0,
      };
      this.allies.push(ally);
    });
  }

  private spawnInitialPatrols(): void {
    this.clearEnemies();
    const spots: Array<{ arch: EnemyArchetype; x: number; z: number; loop: number }> = [
      { arch: 'scout', x: -14, z: 18, loop: 0 },
      { arch: 'scout', x: 14, z: -22, loop: 0 },
      { arch: 'scout', x: -45, z: 22, loop: 1 },
      { arch: 'turret', x: -48, z: -16, loop: 1 },
      { arch: 'charger', x: 42, z: 18, loop: 2 },
      { arch: 'turret', x: 44, z: -18, loop: 2 },
      { arch: 'scout', x: -22, z: -52, loop: 3 },
      { arch: 'charger', x: 22, z: -52, loop: 3 },
    ];
    // Assign diverse Titan classes across the entire opposing team!
    const roster = pickEnemySquadClasses(spots.length, 0);
    spots.forEach((s, idx) => {
      this.spawnEnemy(s.arch, s.x, s.z, s.loop, roster[idx]);
    });
  }

  private spawnEnemy(
    type: EnemyArchetype,
    x: number,
    z: number,
    patrolLoopIdx = 0,
    forcedClass?: TitanClassId,
  ): ActiveTitanUnit {
    const titanClass: TitanClassId =
      forcedClass ??
      (type === 'boss'
        ? 'legion'
        : pickEnemySquadClasses(1, this.enemySeq)[0]);
    const titanDef = getTitanClass(titanClass);
    const isBoss = type === 'boss';
    const scale = isBoss ? 1.38 : titanClass === 'scorch' || titanClass === 'legion' ? 1.04 : 0.96;

    const pos = { x, z };
    resolveObstacleCollision(pos, isBoss ? 4.2 : 2.5, this.stage.obstacles, this.stage.playableHalf);
    const y = groundHeightAt(pos.x, pos.z);
    const rig = buildPlayerMechRig(this.textures, titanClass, {
      team: 'enemies',
      scale,
      showFloatingBar: true,
      isBoss,
    });
    rig.root.position.set(pos.x, y, pos.z);
    this.scene.add(rig.root);

    const maxHp = isBoss
      ? 2760 // +200% (3x original 920)
      : Math.round(titanDef.maxHp * 0.85 + this.wave * 42);

    const enemy: ActiveTitanUnit = {
      id: `enemy_${++this.enemySeq}`,
      team: 'enemies',
      titanClass,
      titanDef,
      type,
      rig,
      boxes: createSkeletonBoxStates(maxHp),
      leftArmDamaged: false,
      rightArmDamaged: false,
      x: pos.x,
      y,
      z: pos.z,
      vx: 0,
      vz: 0,
      yaw: Math.random() * Math.PI * 2,
      legYaw: Math.random() * Math.PI * 2,
      hp: maxHp,
      maxHp,
      radius: isBoss ? 4.2 : 2.5,
      speed: isBoss ? 6.4 : type === 'turret' ? 4.6 : titanDef.moveSpeed * 0.56,
      aiState: isBoss ? 'combat' : 'patrol',
      patrolLoopIdx: patrolLoopIdx % this.stage.patrolLoops.length,
      patrolWpIdx: Math.floor(Math.random() * this.stage.patrolLoops[patrolLoopIdx % this.stage.patrolLoops.length].waypoints.length),
      path: [],
      pathIndex: 0,
      repathTimer: 0.1 + Math.random() * 0.4,
      fireCooldown: 1.0 + Math.random() * 1.4,
      secondaryCooldown: 2.8 + Math.random() * 1.8,
      telegraphTimer: 0,
      chargeTimer: 0,
      chargeDirX: 0,
      chargeDirZ: -1,
      flankSide: Math.random() > 0.5 ? 1 : -1,
      hitFlashTimer: 0,
      koTimer: 0,
      slowTimer: 0,
      walkCycle: Math.random() * 6,
      lastTier: 'intact',
      armSparkTimer: 0,
      rifleRecoil: 0,
      rifleFlashTimer: 0,
    };
    this.enemies.push(enemy);
    return enemy;
  }

  private spawnBossDreadnought(): void {
    if (this.bossSpawned) return;
    this.bossSpawned = true;
    this.citadelShieldMesh.visible = false;
    const bs = this.stage.bossSpawn;
    this.bossEntity = this.spawnEnemy('boss', bs.x, bs.z, 3, 'legion');
    this.vfx.emitExplosionCombo(bs.x, groundHeightAt(bs.x, bs.z) + 2, bs.z, 'boss', 18);
    this.showBanner('SHIELD OFFLINE', 'GOLIATH LEGION DREADNOUGHT DEPLOYED');
    this.audio.playBossHorn();
    this.trauma = Math.min(1, this.trauma + 0.65);
  }

  private clearEnemies(): void {
    for (const e of this.enemies) {
      this.scene.remove(e.rig.root);
    }
    this.enemies = [];
    this.bossEntity = null;
    this.attackTokens.clear();
  }

  private clearAllies(): void {
    for (const a of this.allies) {
      this.scene.remove(a.rig.root);
    }
    this.allies = [];
  }

  private clearFallenWrecks(): void {
    for (const w of this.fallenWrecks) {
      this.scene.remove(w.rig.root);
    }
    this.fallenWrecks = [];
  }

  private clearProjectiles(): void {
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];
  }

  // ---------- GAME LIFECYCLE ----------
  public startRun(requestLock = true): void {
    this.audio.init();
    this.clearProjectiles();
    this.clearFallenWrecks();
    this.vfx.clearTransient();
    this.buildDynamicStageEntities();

    this.phase = 'playing';
    this.outcome = null;
    this.score = 0;
    this.wave = 1;
    this.wavePending = false;
    this.waveTimer = 0;
    this.runTimeSec = 0;
    this.enemiesEliminated = 0;
    this.damageTaken = 0;
    this.fracturesCaused = 0;
    this.bossSpawned = false;
    this.bossDefeated = false;
    this.endRunSnapshot = null;

    this.applyTitanStats();
    this.resetPlayerSkeleton();
    this.px = this.stage.spawn.x;
    this.pz = this.stage.spawn.z;
    this.py = groundHeightAt(this.px, this.pz);
    this.legYaw = this.stage.spawn.yaw;
    this.torsoYaw = this.stage.spawn.yaw;
    this.torsoPitch = 0.04;
    this.speed = 0;
    this.walkStrideSign = 1;
    this.hp = this.maxHp;
    this.ghostHp = this.maxHp;
    this.heat = 0;
    this.overheated = false;
    this.coolantBuffSec = 0;
    this.plasmaCooldown = 0.45;
    this.autoCooldown = 0;
    this.autoFireLocked = false;
    this.secondaryTargetInRange = false;
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.lastPlayerCrackTier = 'intact';
    this.playerCollapsed = false;
    this.playerCollapseProgress = 0;
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.touchMoveTurn = 0;
    this.touchMoveForward = 0;
    this.touchAimYaw = 0;
    this.touchAimPitch = 0;
    this.touchFire = false;
    this.poseBlend = 1;
    this.prevTorsoYaw = this.torsoYaw;

    this.syncPlayerTransform();
    this.snapGameplayCamera();
    this.spawnAlliedSquad();
    this.spawnInitialPatrols();
    this.showBanner('SECTOR 04 ACTIVE', 'DESTROY 3 JAMMER RELAYS');

    document.body.dataset.state = 'playing';
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();

    if (requestLock && !this.isSoftwareGl) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // Fallback drag aiming works automatically without pointer lock
      }
    }
    this.emitHud();
    this.drawRadar();
  }

  private snapGameplayCamera(): void {
    this.playerRig.root.updateMatrixWorld(true);
    this.playerRig.waistPivot.getWorldPosition(_vA);
    _vA.y += 3.5;
    _euler.set(this.torsoPitch * 0.55, this.torsoYaw, 0, 'YXZ');
    _vB.set(4.6, 3.8, 15.8).applyEuler(_euler);
    _vC.copy(_vA).add(_vB);
    this.camera.position.copy(_vC);
    this.getAimDirection(_vB);
    _vC.copy(_vA).addScaledVector(_vB, 38);
    this.camera.lookAt(_vC);
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.keys.clear();
      this.mouseLeft = false;
      this.mouseRight = false;
      this.touchMoveTurn = 0;
      this.touchMoveForward = 0;
      this.touchAimYaw = 0;
      this.touchAimPitch = 0;
      this.touchFire = false;
      if (document.pointerLockElement) document.exitPointerLock?.();
      document.body.dataset.state = 'paused';
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      document.body.dataset.state = 'playing';
      this.lastTime = performance.now();
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.phase = 'title';
    this.outcome = null;
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.touchMoveTurn = 0;
    this.touchMoveForward = 0;
    this.touchAimYaw = 0;
    this.touchAimPitch = 0;
    this.touchFire = false;
    this.poseBlend = 0;
    this.buildDynamicStageEntities();
    this.clearProjectiles();
    this.clearFallenWrecks();
    this.vfx.clearTransient();
    this.resetPlayerSkeleton();
    this.playerCollapsed = false;
    this.playerCollapseProgress = 0;
    this.spawnAlliedSquad();
    this.spawnInitialPatrols();
    this.px = this.stage.spawn.x;
    this.pz = this.stage.spawn.z;
    this.py = groundHeightAt(this.px, this.pz);
    this.legYaw = 0;
    this.torsoYaw = 0;
    this.syncPlayerTransform();
    document.body.dataset.state = 'title';
    this.emitHud();
  }

  public toggleViewMode(): void {
    this.viewMode = this.viewMode === '3rd' ? '1st' : '3rd';
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.toggleMute();
    this.emitHud();
  }

  public setTitanClass(id: TitanClassId): void {
    if (this.titanClass === id && this.playerRig.titanClass === id) return;
    this.titanClass = id;
    this.titanDef = getTitanClass(id);
    this.applyTitanStats();

    // Swap live 3D Titan rig immediately on Title/pad so the user previews every silhouette
    this.scene.remove(this.playerRig.root);
    this.playerRig = buildPlayerMechRig(this.textures, id, { team: 'player' });
    this.playerBoxes = createSkeletonBoxStates(this.maxHp);
    this.playerLeftArmDamaged = false;
    this.playerRightArmDamaged = false;
    this.scene.add(this.playerRig.root);
    if (this.fpCockpit) {
      this.camera.remove(this.fpCockpit.root);
      this.fpCockpit.dispose();
    }
    this.fpCockpit = buildFirstPersonCockpitRig(this.textures, id);
    this.fpCockpit.root.visible = this.viewMode === '1st' && this.phase === 'playing' && !this.playerCollapsed;
    this.camera.add(this.fpCockpit.root);
    this.tracerMat.color.setHex(this.titanDef.primaryColor);
    this.plasmaMat.color.setHex(this.titanDef.secondaryColor);
    this.syncPlayerTransform();
    this.updateTitanKinematics(0.016, 0, this.phase === 'title');
    if (this.phase === 'title') {
      this.spawnAlliedSquad();
    }
    this.emitHud();
  }

  private resetPlayerSkeleton(): void {
    this.playerBoxes = createSkeletonBoxStates(this.maxHp);
    this.playerLeftArmDamaged = false;
    this.playerRightArmDamaged = false;
    this.playerRig.root.rotation.set(0, this.legYaw, 0);
    for (const bv of this.playerRig.armorBoxes) {
      bv.mesh.visible = true;
      bv.mat.color.setHex(bv.baseColor);
      bv.mat.emissive.setHex(0x000000);
      bv.mat.emissiveIntensity = 0;
    }
    this.playerRig.opticGlowMat.emissiveIntensity = 1.85;
  }

  private applyTitanStats(): void {
    this.maxHp = this.titanDef.maxHp;
    this.plasmaMaxCooldown = this.titanDef.secondaryCooldown;
    if (this.phase !== 'playing') {
      this.hp = this.maxHp;
      this.ghostHp = this.maxHp;
    }
  }

  // ---------- MOBILE DUAL THUMBSTICK & TOUCH API ----------
  public setMoveStick(turn: number, forward: number): void {
    this.touchMoveTurn = Math.max(-1, Math.min(1, turn));
    this.touchMoveForward = Math.max(-1, Math.min(1, forward));
  }

  public setAimStick(yawInput: number, pitchInput: number): void {
    this.touchAimYaw = Math.max(-1, Math.min(1, yawInput));
    this.touchAimPitch = Math.max(-1, Math.min(1, pitchInput));
  }

  public setTouchFire(active: boolean): void {
    this.touchFire = active;
    if (active) this.audio.init();
  }

  public triggerPlasma(): void {
    if (this.phase !== 'playing') return;
    this.audio.init();
    this.firePlasmaAtProximity();
  }

  private finishRun(outcome: Exclude<OutcomeType, null>): void {
    if (this.phase === 'gameover') return;
    this.phase = 'gameover';
    this.outcome = outcome;
    this.mouseLeft = false;
    this.mouseRight = false;
    this.keys.clear();
    if (document.pointerLockElement) document.exitPointerLock?.();

    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      try {
        localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
      } catch {
        // ignore storage restrictions
      }
    }

    const relaysDestroyed = this.stage.relays.filter((r) => r.destroyed).length;
    const bossPct =
      this.bossDefeated ? 0 :
      this.bossEntity ? Math.max(0, Math.round((this.bossEntity.hp / this.bossEntity.maxHp) * 100)) :
      100;

    this.endRunSnapshot = {
      outcome,
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      clearTimeSec: Math.round(this.runTimeSec),
      relaysDestroyed,
      relaysTotal: this.stage.relays.length,
      enemiesEliminated: this.enemiesEliminated,
      damageTaken: Math.round(this.damageTaken),
      fracturesCaused: this.fracturesCaused,
      bossHpPctRemaining: bossPct,
      waveReached: this.wave,
    };

    if (outcome === 'victory') this.audio.playVictory();
    else this.audio.playDefeat();

    document.body.dataset.state = 'gameover';
    this.emitHud();
  }

  private showBanner(title: string, sub: string): void {
    this.bannerTitle = title;
    this.bannerSub = sub;
    this.bannerTimer = 2.8;
    this.emitHud();
  }

  // ---------- WEAPONS & FRACTAL DAMAGE APPLICATION ----------
  private getAimDirection(out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, -1);
    _euler.set(this.torsoPitch, this.torsoYaw, 0, 'YXZ');
    return out.applyEuler(_euler).normalize();
  }

  private fireAutocannon(): void {
    // When LEFT arm is damaged -> MAIN weapons system stops working!
    if (this.playerLeftArmDamaged) return;
    if (this.overheated || this.autoCooldown > 0) return;
    const def = this.titanDef;
    this.autoCooldown = def.primaryInterval;
    const hs = applyAutocannonHeat(
      { heat: this.heat, overheated: this.overheated },
      this.coolantBuffSec > 0,
      def.primaryHeat,
    );
    this.heat = hs.heat;
    this.overheated = hs.overheated;

    this.playerRig.root.updateMatrixWorld(true);
    if (this.viewMode === '1st' && this.fpCockpit.root.visible) {
      this.camera.updateMatrixWorld(true);
      this.fpCockpit.muzzleAnchor.getWorldPosition(_vA);
    } else {
      this.playerRig.rifleMuzzle.getWorldPosition(_vA);
    }
    this.getAimDirection(_vB);

    // Side-right eject basis vector for superheated shell casings
    const ejectX = Math.cos(this.torsoYaw);
    const ejectZ = -Math.sin(this.torsoYaw);

    // -------------------------------------------------------------
    // NORTHSTAR: Plasma Railgun (instant supersonic beam streak!)
    // -------------------------------------------------------------
    if (this.titanClass === 'northstar') {
      const maxRange = 190;
      _vC.copy(_vA).addScaledVector(_vB, maxRange);
      let beamEndX = _vC.x;
      let beamEndY = _vC.y;
      let beamEndZ = _vC.z;
      let bestDist = maxRange;

      // Find enemies pierced along the hyper-velocity line
      const hitEnemies: Array<{ e: ActiveTitanUnit; dist: number; hx: number; hy: number; hz: number }> = [];
      for (const e of this.enemies) {
        if (e.aiState === 'ko') continue;
        const targetY = e.y + (e.type === 'boss' ? 5.2 : 3.8);
        const d = rayHitSphereDistance(
          { x: _vA.x, y: _vA.y, z: _vA.z },
          { x: _vB.x, y: _vB.y, z: _vB.z },
          { id: e.id, x: e.x, y: targetY, z: e.z, radius: e.radius + 0.9 },
          maxRange,
          1.0,
        );
        if (d !== null) {
          hitEnemies.push({ e, dist: d, hx: _vA.x + _vB.x * d, hy: _vA.y + _vB.y * d, hz: _vA.z + _vB.z * d });
        }
      }
      hitEnemies.sort((a, b) => a.dist - b.dist);

      for (const h of hitEnemies) {
        this.damageEnemy(h.e, def.primaryDamage, true, 'large', h.hx, h.hy, h.hz);
        this.vfx.emitSparks(h.hx, h.hy, h.hz, 0x99f6ff, 16, 18, 0.35, 1.1);
        this.vfx.emitSmoke(h.hx, h.hy, h.hz, 0xd8f3ff, 2, 1.6, 0.7, 0.55, 1.8);
      }

      // Check relays / hazards along beam
      for (const rv of this.relayVisuals) {
        if (rv.def.destroyed) continue;
        const ry = groundHeightAt(rv.def.x, rv.def.z) + 3.4;
        const d = rayHitSphereDistance(
          { x: _vA.x, y: _vA.y, z: _vA.z },
          { x: _vB.x, y: _vB.y, z: _vB.z },
          { id: rv.def.id, x: rv.def.x, y: ry, z: rv.def.z, radius: 3.1 },
          maxRange,
          0.9,
        );
        if (d !== null) {
          this.damageRelay(rv, def.primaryDamage);
          this.vfx.emitSparks(_vA.x + _vB.x * d, _vA.y + _vB.y * d, _vA.z + _vB.z * d, 0xb8f3ff, 12, 15, 0.3, 1.0);
        }
      }

      // Stop beam visually on solid terrain/cliff or far wall
      for (let step = 8; step <= maxRange; step += 6) {
        const px = _vA.x + _vB.x * step;
        const py = _vA.y + _vB.y * step;
        const pz = _vA.z + _vB.z * step;
        if (py <= groundHeightAt(px, pz) + 0.2) {
          beamEndX = px;
          beamEndY = py;
          beamEndZ = pz;
          bestDist = step;
          break;
        }
        const obs = findObstacleAtPoint(px, py, pz, this.stage.obstacles);
        if (obs && !obs.destructible) {
          beamEndX = px;
          beamEndY = py;
          beamEndZ = pz;
          bestDist = step;
          break;
        }
        if (obs && obs.destructible) {
          this.applyFractalDamageToObstacle(obs, px, py, pz, def.primaryDamage * 0.85);
        }
      }

      _vC.set(beamEndX, beamEndY, beamEndZ);
      this.vfx.emitBeamStreak(_vA, _vC, 0x8ef5ff, 0.42, 0.44);
      this.vfx.emitBeamStreak(_vA, _vC, 0xffffff, 0.16, 0.25);
      this.vfx.spawnShockwave(_vA.x + _vB.x * 2.5, _vA.y + _vB.y * 2.5, _vA.z + _vB.z * 2.5, 0x99f6ff, 6.2, 0.32);
      // Railgun muzzle ionized fire + heavy coolant steam vent
      this.vfx.emitFire(_vA.x + _vB.x * 0.8, _vA.y, _vA.z + _vB.z * 0.8, 0x67e8f9, 8, 6.2, 0.28, 1.15, 2.0);
      this.vfx.emitSmoke(_vA.x - _vB.x * 1.2, _vA.y + 0.3, _vA.z - _vB.z * 1.2, 0xdff6ff, 7, 3.0, 1.35, 0.95, 2.4);
      if (bestDist < maxRange) {
        this.vfx.emitExplosionCombo(beamEndX, beamEndY, beamEndZ, 'plasma', 6.8);
      }

      this.rifleRecoil = 0.82;
      this.cockpitKickZ = 0.92;
      this.cockpitKickPitch = 0.055;
      this.cockpitFlashOpacity = 0.42;
      this.cockpitFlashColor = 'rgba(130, 238, 255, 1)';
      this.trauma = Math.min(1, this.trauma + 0.22);
      this.audio.playNorthstarRailgun();
    } else {
      // Ballistic / Energy / Shotgun / Thermite projectile burst
      const isIon = this.titanClass === 'ion';
      const isRonin = this.titanClass === 'ronin';
      const isScorch = this.titanClass === 'scorch';
      const isLegion = this.titanClass === 'legion';
      const isVanguard = this.titanClass === 'vanguard';
      const pellets = def.primaryPellets;

      for (let i = 0; i < pellets; i++) {
        let spreadX = 0;
        let spreadY = 0;
        if (isIon) {
          // 3 parallel horizontal fan-shaped bolts
          spreadX = (i - 1) * def.primarySpread;
          spreadY = 0;
        } else if (isRonin) {
          // 9 horizontal wide-dispersion flechette slugs
          const fan = (i - (pellets - 1) * 0.5) / ((pellets - 1) * 0.5);
          spreadX = fan * def.primarySpread + (Math.random() - 0.5) * 0.02;
          spreadY = (Math.random() - 0.5) * 0.032;
        } else {
          spreadX = (Math.random() - 0.5) * def.primarySpread;
          spreadY = (Math.random() - 0.5) * def.primarySpread * 0.65;
        }

        const dx = _vB.x + ejectX * spreadX;
        const dy = _vB.y + spreadY + (isScorch ? 0.14 : 0);
        const dz = _vB.z + ejectZ * spreadX;
        const invLen = 1 / (Math.hypot(dx, dy, dz) || 1);
        const ux = dx * invLen;
        const uy = dy * invLen;
        const uz = dz * invLen;

        const mesh = new THREE.Mesh(
          isScorch ? this.plasmaGeo : this.tracerGeo,
          isScorch ? new THREE.MeshBasicMaterial({ color: 0xff7b1c }) : this.tracerMat,
        );
        mesh.position.copy(_vA);
        if (isScorch) {
          mesh.scale.setScalar(0.85);
        } else if (isIon) {
          mesh.scale.set(1.25, 1.25, 1.45);
        } else if (isRonin) {
          mesh.scale.set(0.85, 0.85, 0.72);
        }
        _vC.set(_vA.x + ux, _vA.y + uy, _vA.z + uz);
        mesh.lookAt(_vC);
        this.scene.add(mesh);

        this.projectiles.push({
          mesh,
          vx: ux * def.primarySpeed,
          vy: uy * def.primarySpeed,
          vz: uz * def.primarySpeed,
          damage: def.primaryDamage,
          weaponClass: def.primaryWeaponClass,
          isPlasma: false,
          splashRadius: isScorch ? 5.6 : 0,
          life: isScorch ? 3.2 : isRonin ? 0.55 : 2.1,
          team: 'allies',
          fromPlayer: true,
          isThermite: isScorch,
          gravity: isScorch ? 22 : 0,
          trailTimer: 0,
          weaponClassId: this.titanClass,
        });
      }

      // Per-class heavy muzzle fire, dense gunsmoke, casing ejection, kickback, flashback, and audio!
      if (isVanguard) {
        this.vfx.emitCasing(_vA.x - _vB.x * 1.4, _vA.y + 0.12, _vA.z - _vB.z * 1.4, ejectX * (5.8 + Math.random() * 2.5), 4.4 + Math.random() * 2.2, ejectZ * (5.8 + Math.random() * 2.5), 'brass');
        this.vfx.emitFire(_vA.x + _vB.x * 0.4, _vA.y, _vA.z + _vB.z * 0.4, 0xffad38, 3, 4.2, 0.18, 0.72, 1.5);
        this.vfx.emitSmoke(_vA.x + _vB.x * 0.6, _vA.y + 0.1, _vA.z + _vB.z * 0.6, 0x9c8e7a, 3, 2.2, 0.95, 0.68, 2.3);
        this.vfx.emitSparks(_vA.x, _vA.y, _vA.z, 0xffe08a, 5, 13, 0.2, 0.75);
        this.rifleRecoil = 0.52;
        this.cockpitKickZ = 0.22;
        this.cockpitKickX = (Math.random() - 0.5) * 0.18;
        this.cockpitKickPitch = 0.014;
        this.cockpitFlashOpacity = 0.2;
        this.cockpitFlashColor = 'rgba(255, 198, 102, 1)';
        this.trauma = Math.min(1, this.trauma + 0.08);
        this.audio.playVanguardChaingun();
      } else if (isLegion) {
        this.legionShotCount++;
        this.vfx.emitCasing(_vA.x - _vB.x * 1.2, _vA.y - 0.25, _vA.z - _vB.z * 1.2, ejectX * (3.8 + Math.random() * 3.0), 2.8 + Math.random() * 2.0, ejectZ * (3.8 + Math.random() * 3.0), 'brass');
        this.vfx.emitFire(_vA.x + _vB.x * 0.5, _vA.y, _vA.z + _vB.z * 0.5, 0xff9d28, 4, 5.2, 0.18, 0.85, 1.8);
        this.vfx.emitSmoke(_vA.x + _vB.x * 0.6, _vA.y + 0.1, _vA.z + _vB.z * 0.6, 0x8d8171, 2, 2.6, 0.92, 0.64, 2.1);
        this.vfx.emitSparks(_vA.x, _vA.y, _vA.z, 0xffd268, 6, 15, 0.22, 0.82);
        if (this.legionShotCount % 5 === 0) {
          this.vfx.spawnShockwave(_vA.x, _vA.y, _vA.z, 0xffd068, 4.8, 0.24);
          this.vfx.emitFire(_vA.x + _vB.x * 0.6, _vA.y, _vA.z + _vB.z * 0.6, 0xfff0a8, 5, 6.2, 0.24, 1.0, 2.2);
          this.vfx.emitSmoke(_vA.x, _vA.y, _vA.z, 0x6b6052, 4, 3.0, 1.15, 0.82, 2.6);
        }
        this.rifleRecoil = 0.42;
        this.cockpitKickZ = 0.16;
        this.cockpitKickX = (Math.random() - 0.5) * 0.22;
        this.cockpitKickPitch = 0.011;
        this.cockpitFlashOpacity = 0.26;
        this.cockpitFlashColor = 'rgba(255, 185, 72, 1)';
        this.trauma = Math.min(1, this.trauma + 0.06);
        this.audio.playLegionRotary();
      } else if (isIon) {
        // Zero shell casings — crackling cyan plasma fire + capacitor vapor vent!
        this.vfx.emitFire(_vA.x + _vB.x * 0.4, _vA.y, _vA.z + _vB.z * 0.4, 0x38e8ff, 4, 4.5, 0.22, 0.72, 1.2);
        this.vfx.emitSmoke(_vA.x - _vB.x * 1.1 + ejectX * 0.6, _vA.y + 0.2, _vA.z - _vB.z * 1.1 + ejectZ * 0.6, 0xbef5ff, 3, 1.8, 0.85, 0.58, 1.8);
        this.vfx.emitSparks(_vA.x, _vA.y, _vA.z, 0x38e8ff, 10, 12, 0.28, 0.82);
        this.rifleRecoil = 0.36;
        this.cockpitKickZ = 0.18;
        this.cockpitKickPitch = 0.012;
        this.cockpitFlashOpacity = 0.24;
        this.cockpitFlashColor = 'rgba(56, 232, 255, 1)';
        this.trauma = Math.min(1, this.trauma + 0.06);
        this.audio.playIonSplitter();
      } else if (isRonin) {
        this.vfx.emitCasing(_vA.x - _vB.x * 1.1, _vA.y - 0.1, _vA.z - _vB.z * 1.1, ejectX * 7.5, 5.0, ejectZ * 7.5, 'shotgun');
        this.vfx.emitFire(_vA.x + _vB.x * 0.6, _vA.y, _vA.z + _vB.z * 0.6, 0xff8b24, 10, 7.2, 0.28, 1.15, 2.5);
        this.vfx.emitFire(_vA.x + _vB.x * 0.4, _vA.y, _vA.z + _vB.z * 0.4, 0xfff0aa, 5, 5.0, 0.2, 0.85, 1.6);
        this.vfx.emitSmoke(_vA.x, _vA.y, _vA.z, 0x4b443e, 9, 3.6, 1.55, 1.05, 2.8);
        this.vfx.emitSparks(_vA.x, _vA.y, _vA.z, 0xffa45b, 20, 19, 0.34, 1.05);
        this.vfx.spawnShockwave(_vA.x, _vA.y, _vA.z, 0xffc078, 5.8, 0.28);
        this.rifleRecoil = 0.88;
        this.cockpitKickZ = 0.85;
        this.cockpitKickPitch = 0.06;
        this.cockpitFlashOpacity = 0.38;
        this.cockpitFlashColor = 'rgba(255, 152, 68, 1)';
        this.trauma = Math.min(1, this.trauma + 0.24);
        this.audio.playRoninShotgun();
      } else if (isScorch) {
        this.vfx.emitFire(_vA.x + _vB.x * 0.5, _vA.y, _vA.z + _vB.z * 0.5, 0xff6b14, 12, 6.8, 0.38, 1.35, 3.4);
        this.vfx.emitFire(_vA.x + _vB.x * 0.3, _vA.y, _vA.z + _vB.z * 0.3, 0xffe484, 6, 4.4, 0.26, 0.95, 2.2);
        this.vfx.emitSmoke(_vA.x, _vA.y, _vA.z, 0x221914, 12, 3.8, 1.85, 1.25, 3.2);
        this.vfx.emitSparks(_vA.x, _vA.y, _vA.z, 0xff7b1c, 22, 17, 0.48, 1.15);
        this.vfx.spawnShockwave(_vA.x, _vA.y, _vA.z, 0xff6b1a, 6.2, 0.34);
        this.rifleRecoil = 0.95;
        this.cockpitKickZ = 0.78;
        this.cockpitKickPitch = 0.052;
        this.cockpitFlashOpacity = 0.4;
        this.cockpitFlashColor = 'rgba(255, 110, 28, 1)';
        this.trauma = Math.min(1, this.trauma + 0.26);
        this.audio.playScorchThermite();
      }
    }

    this.barrelSpinVel = Math.max(this.barrelSpinVel, this.titanClass === 'legion' ? 32 : 18);
    this.playerRig.rifleMuzzleFlash.visible = true;
    this.playerRig.rifleMuzzleFlash.rotation.z = Math.random() * Math.PI;
    this.playerRig.rifleMuzzleFlash.scale.setScalar(
      this.titanClass === 'legion' || this.titanClass === 'ronin' ? 1.95 :
      this.titanClass === 'northstar' ? 2.2 : 1.45,
    );
    this.playerRig.rifleMuzzleLight.intensity = this.titanClass === 'northstar' ? 16 : 11.5;
    if (this.fpCockpit) {
      this.fpCockpit.muzzleFlash.visible = true;
      this.fpCockpit.muzzleFlash.rotation.z = Math.random() * Math.PI;
      this.fpCockpit.muzzleFlash.scale.setScalar(
        this.titanClass === 'legion' ? 1.35 : this.titanClass === 'ronin' || this.titanClass === 'scorch' ? 1.65 : 1.15,
      );
      this.fpCockpit.muzzleLight.intensity = 10.5;
    }
    this.rifleFlashTimer = this.titanClass === 'ronin' || this.titanClass === 'scorch' ? 0.11 : 0.068;
  }

  /**
   * Checks whether the Titan's directional crosshair aim ray is currently pointing at
   * any living enemy (or active Jammer Relay / explosive hazard) with clear line of sight.
   */
  private detectDirectionalAutoFireTarget(): boolean {
    this.getAimDirection(_vB);
    const origin = { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z };
    const dir = { x: _vB.x, y: _vB.y, z: _vB.z };

    for (const e of this.enemies) {
      if (e.aiState === 'ko') continue;
      const targetY = e.y + (e.type === 'boss' ? 5.2 : 2.5);
      const hitDist = rayHitSphereDistance(
        origin,
        dir,
        { id: e.id, x: e.x, y: targetY, z: e.z, radius: e.radius },
        155,
        1.15,
      );
      if (hitDist !== null && lineOfSightClear(this.px, this.pz, e.x, e.z, this.stage.obstacles, 0.3, 3.2)) {
        return true;
      }
    }

    for (const rv of this.relayVisuals) {
      if (rv.def.destroyed) continue;
      const ry = groundHeightAt(rv.def.x, rv.def.z) + 3.4;
      const hitDist = rayHitSphereDistance(
        origin,
        dir,
        { id: rv.def.id, x: rv.def.x, y: ry, z: rv.def.z, radius: 3.1 },
        155,
        0.9,
      );
      if (hitDist !== null && lineOfSightClear(this.px, this.pz, rv.def.x, rv.def.z, this.stage.obstacles, 0.3, 3.2)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Fires secondary shoulder cannon / missile pod automatically toward the nearest
   * enemy or relay within proximity radius (falls back to aim direction on manual tap).
   */
  private firePlasmaAtProximity(forceManual = false): void {
    // When RIGHT arm is damaged -> SECONDARY big gun stops working!
    if (this.playerRightArmDamaged) return;
    if (this.plasmaCooldown > 0) return;
    const def = this.titanDef;

    const enemyCandidates = this.enemies
      .filter((e) => e.aiState !== 'ko' && lineOfSightClear(this.px, this.pz, e.x, e.z, this.stage.obstacles, 0.4, 3.5))
      .map((e) => ({
        x: e.x,
        y: e.y + (e.type === 'boss' ? 5.2 : 3.6),
        z: e.z,
      }));

    let target = pickNearestProximityTarget(this.px, this.pz, enemyCandidates, def.secondaryRange);

    if (!target) {
      const relayCandidates = this.relayVisuals
        .filter((rv) => !rv.def.destroyed && lineOfSightClear(this.px, this.pz, rv.def.x, rv.def.z, this.stage.obstacles, 0.4, 3.5))
        .map((rv) => ({
          x: rv.def.x,
          y: groundHeightAt(rv.def.x, rv.def.z) + 3.2,
          z: rv.def.z,
        }));
      target = pickNearestProximityTarget(this.px, this.pz, relayCandidates, def.secondaryRange * 0.85);
    }

    this.secondaryTargetInRange = target !== null;
    if (!target && !forceManual) return;

    this.plasmaCooldown = this.plasmaMaxCooldown;

    const isLeftPod = this.podSide < 0;
    this.podSide *= -1;
    this.playerRig.root.updateMatrixWorld(true);
    const muzzle = isLeftPod ? this.playerRig.missileMuzzleL : this.playerRig.missileMuzzleR;
    muzzle.getWorldPosition(_vA);

    if (target) {
      _vB.set(target.x - _vA.x, target.y - _vA.y, target.z - _vA.z).normalize();
    } else {
      this.getAimDirection(_vB);
    }

    const mesh = new THREE.Mesh(this.plasmaGeo, this.plasmaMat);
    mesh.position.copy(_vA);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      vx: _vB.x * def.secondarySpeed,
      vy: _vB.y * def.secondarySpeed,
      vz: _vB.z * def.secondarySpeed,
      damage: def.secondaryDamage,
      weaponClass: def.secondaryWeaponClass,
      isPlasma: true,
      splashRadius: def.secondarySplash,
      life: 3.1,
      team: 'allies',
      fromPlayer: true,
    });

    if (isLeftPod) {
      this.missileRecoilL = 0.55;
      this.playerRig.missileFlashL.visible = true;
      this.missileFlashTimerL = 0.14;
    } else {
      this.missileRecoilR = 0.55;
      this.playerRig.missileFlashR.visible = true;
      this.missileFlashTimerR = 0.14;
    }
    this.trauma = Math.min(1, this.trauma + 0.24);
    this.vfx.emitSparks(_vA.x, _vA.y, _vA.z, def.secondaryColor, 10, 12, 0.3, 0.95);
    this.audio.playPlasma();
  }

  private applyFractalDamageToObstacle(obs: ObstacleDef, hitX: number, hitY: number, hitZ: number, dmg: number): void {
    if (!obs.destructible || obs.destroyed) return;
    obs.hp -= dmg;
    const vis = this.obstacleVisuals.find((v) => v.def.id === obs.id);
    if (!vis || !vis.crackCanvas || !vis.crackTex) return;

    const tier = classifyDamageTier(obs.hp, obs.maxHp);
    if (tier !== vis.lastTier && tier !== 'shattered') {
      vis.lastTier = tier;
      drawFractalCrackSurface(vis.crackCanvas, tier, obs.id.length * 1337 + Math.round(hitX * 11), '#ff8a2b');
      vis.crackTex.needsUpdate = true;
      this.fracturesCaused++;
      this.audio.playFractureShatter();
    }

    if (obs.hp <= 0) {
      obs.destroyed = true;
      vis.lastTier = 'shattered';
      this.scene.remove(vis.mesh);
      const cx = (obs.minX + obs.maxX) * 0.5;
      const cz = (obs.minZ + obs.maxZ) * 0.5;
      const cy = obs.baseY + obs.height * 0.5;
      this.vfx.spawnFractalShards(
        new THREE.Vector3(cx, cy, cz),
        Math.max(4, obs.maxX - obs.minX),
        Math.max(3, obs.height),
        'concrete',
        14,
        Math.round(Math.abs(cx * 31 + cz * 17)),
      );
      this.vfx.emitSmoke(cx, cy, cz, 0x7d7264, 14, 5, 1.4, 1.8, 3.2);
      this.vfx.emitSparks(hitX, hitY, hitZ, 0xffb443, 14, 14, 0.45, 1.0);
      this.audio.playFractureShatter();
      this.audio.playExplosion(0.8);
      this.fracturesCaused += 2;
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.032);
      // Dynamically reopen A* navgrid cells!
      refreshNavGridObstacles(this.navGrid, this.stage.obstacles);
    }
  }

  private detonateHazard(hz: HazardDef): void {
    if (hz.exploded) return;
    hz.exploded = true;
    const hv = this.hazardVisuals.find((v) => v.def.id === hz.id);
    if (hv) this.scene.remove(hv.mesh);

    const hy = groundHeightAt(hz.x, hz.z) + 1.4;
    const isFuel = hz.type === 'fuel';
    const radius = isFuel ? 14 : 15;
    this.score += SCORE_VALUES.hazard;

    if (isFuel) {
      this.vfx.emitExplosionCombo(hz.x, hy, hz.z, 'fuel', radius);
      this.audio.playExplosion(1.3);
      this.trauma = Math.min(1, this.trauma + 0.52);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.042);
      this.damageArea(hz.x, hz.z, radius, 130, true);
    } else {
      this.vfx.emitExplosionCombo(hz.x, hy, hz.z, 'cryo', radius);
      this.audio.playCryoHiss();
      this.coolantBuffSec = Math.max(this.coolantBuffSec, 6.0);
      this.heat = 0;
      this.overheated = false;
      // Cryo blast slows nearby enemies & fractures them
      for (const e of this.enemies) {
        if (e.aiState === 'ko') continue;
        const d = Math.hypot(e.x - hz.x, e.z - hz.z);
        if (d < radius) {
          e.slowTimer = 5.5;
          this.damageEnemy(e, calculateSplashDamage(55, d, radius), false);
        }
      }
      if (Math.hypot(this.px - hz.x, this.pz - hz.z) < radius) {
        this.showBanner('CRYO VENT ACTIVE', 'WEAPON COOLANT OVERCHARGED');
      }
    }
  }

  private damageArea(x: number, z: number, radius: number, maxDmg: number, chainHazards = false): void {
    // Damage enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.aiState === 'ko') continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < radius + e.radius) {
        this.damageEnemy(e, calculateSplashDamage(maxDmg, Math.max(0, d - e.radius), radius), true);
      }
    }
    // Damage relays
    for (const rv of this.relayVisuals) {
      if (rv.def.destroyed) continue;
      const d = Math.hypot(rv.def.x - x, rv.def.z - z);
      if (d < radius + 3.0) {
        this.damageRelay(rv, calculateSplashDamage(maxDmg, Math.max(0, d - 2.0), radius));
      }
    }
    // Fracture destructible cover
    for (const obs of this.stage.obstacles) {
      if (!obs.destructible || obs.destroyed) continue;
      const cx = (obs.minX + obs.maxX) * 0.5;
      const cz = (obs.minZ + obs.maxZ) * 0.5;
      const d = Math.hypot(cx - x, cz - z);
      if (d < radius + 4.5) {
        this.applyFractalDamageToObstacle(obs, cx, obs.baseY + obs.height * 0.5, cz, maxDmg * 0.85);
      }
    }
    // Chain explosive barrels
    if (chainHazards) {
      for (const hz of this.stage.hazards) {
        if (hz.exploded) continue;
        if (Math.hypot(hz.x - x, hz.z - z) < radius) {
          this.detonateHazard(hz);
        }
      }
    }
  }

  private damageRelay(rv: RelayVisual, dmg: number): void {
    if (rv.def.destroyed || dmg <= 0) return;
    rv.def.hp -= dmg;
    this.hitMarkerTick++;
    this.hitMarkerKill = rv.def.hp <= 0;
    this.audio.playHit(rv.def.hp <= 0);

    const tier = classifyDamageTier(rv.def.hp, rv.def.maxHp);
    if (tier !== rv.lastTier) {
      rv.lastTier = tier;
      this.fracturesCaused++;
      rv.coreMat.emissiveIntensity = tier === 'critical' ? 2.4 : 1.8;
    }

    if (rv.def.hp <= 0) {
      rv.def.destroyed = true;
      rv.beam.visible = false;
      rv.ring.visible = false;
      rv.coreMat.color.setHex(0x2d2926);
      rv.coreMat.emissive.setHex(0x000000);
      rv.coreMat.emissiveIntensity = 0;

      const ry = groundHeightAt(rv.def.x, rv.def.z) + 3.0;
      this.vfx.emitExplosionCombo(rv.def.x, ry, rv.def.z, 'fuel', 14);
      this.vfx.spawnFractalShards(new THREE.Vector3(rv.def.x, ry, rv.def.z), 4.2, 4.8, 'steel', 15);
      this.score += SCORE_VALUES.relay;
      this.audio.playRelayDown();
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
      this.trauma = Math.min(1, this.trauma + 0.55);

      const destroyedCount = this.stage.relays.filter((r) => r.destroyed).length;
      if (destroyedCount >= this.stage.relays.length) {
        this.spawnBossDreadnought();
      } else {
        this.showBanner(`${rv.def.label.toUpperCase()} DOWN`, `${destroyedCount}/${this.stage.relays.length} RELAYS DISABLED`);
        // Dispatch a reinforcement squad
        this.wave += 1;
        this.spawnWaveReinforcements(this.wave);
      }
    }
  }

  /**
   * Computes which individual skeleton box (10 large + 25 small) was struck at world
   * impact coordinates, applies weapon-size damage math, updates scorched material tint,
   * and detaches destroyed boxes into persistent tumbling physics debris!
   */
  private applyBoxHitToRig(
    rig: PlayerMechRig,
    boxes: ArmorBoxState[],
    rawDamage: number,
    weaponClass: WeaponSizeClass,
    hitX: number,
    hitY: number,
    hitZ: number,
    originX: number,
    originZ: number,
    armDisableRatio = 0.55,
  ) {
    rig.root.updateMatrixWorld(true);
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].detached) {
        _boxDists[i] = 9999;
        continue;
      }
      rig.armorBoxes[i].mesh.getWorldPosition(_vA);
      _boxDists[i] = Math.hypot(_vA.x - hitX, _vA.y - hitY, _vA.z - hitZ);
    }

    const idx = chooseWeightedBoxIndex(boxes, _boxDists, weaponClass);
    if (idx < 0) return null;

    const result = applyDamageToBox(boxes, idx, rawDamage, weaponClass, armDisableRatio);
    if (!result) return null;

    const bv = rig.armorBoxes[idx];
    const bState = boxes[idx];
    if (result.detachedNow) {
      bv.mesh.getWorldPosition(_vA);
      bv.mesh.getWorldQuaternion(_qA);
      bv.mesh.getWorldScale(_sA);
      bv.mesh.visible = false;
      this.vfx.spawnDetachedBox(
        _vA,
        _qA,
        _sA,
        bv.mesh.geometry,
        bv.baseColor,
        _vA.x - originX,
        _vA.z - originZ,
        bState.size === 'large' ? 13 : 10,
      );
      this.vfx.emitSparks(_vA.x, _vA.y, _vA.z, 0xff9d2e, 10, 14, 0.35, 0.9);
      this.fracturesCaused++;
    } else {
      // Visual scorched damage tint on individual damaged box
      const ratio = Math.max(0, bState.hp / bState.maxHp);
      bv.mat.color.setHex(bv.baseColor).multiplyScalar(0.55 + ratio * 0.45);
      bv.mat.emissive.setHex(ratio < 0.45 ? 0xd9480f : 0x5c2408);
      bv.mat.emissiveIntensity = (1 - ratio) * 0.75;
    }
    return result;
  }

  /**
   * Bursts any remaining attached armor boxes outward and converts a dead Titan into
   * a persistent fallen smoking wreck (Titans never simply fade away!).
   */
  private collapseTitanIntoWreck(rig: PlayerMechRig, boxes: ArmorBoxState[], x: number, y: number, z: number): void {
    rig.root.updateMatrixWorld(true);
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].detached || !rig.armorBoxes[i].mesh.visible) continue;
      boxes[i].detached = true;
      const bv = rig.armorBoxes[i];
      bv.mesh.getWorldPosition(_vA);
      bv.mesh.getWorldQuaternion(_qA);
      bv.mesh.getWorldScale(_sA);
      bv.mesh.visible = false;
      // Burst outward in radial pattern
      this.vfx.spawnDetachedBox(
        _vA,
        _qA,
        _sA,
        bv.mesh.geometry,
        bv.baseColor,
        _vA.x - x + (Math.random() - 0.5) * 2,
        _vA.z - z + (Math.random() - 0.5) * 2,
        boxes[i].size === 'large' ? 14 : 17,
      );
    }
    if (rig.hpBarGroup) rig.hpBarGroup.visible = false;
    if (rig.teamRingMesh) rig.teamRingMesh.visible = false;
    rig.rifleMuzzleFlash.visible = false;
    rig.rifleMuzzleLight.intensity = 0;
    rig.missileFlashL.visible = false;
    rig.missileFlashR.visible = false;
    rig.opticGlowMat.emissiveIntensity = 0.08;
    rig.plasmaGlowMat.emissiveIntensity = 0.05;
    rig.reactorVentMat.emissiveIntensity = 0.35;

    if (this.fallenWrecks.length >= this.maxFallenWrecks) {
      const oldest = this.fallenWrecks.shift()!;
      this.scene.remove(oldest.rig.root);
    }
    this.fallenWrecks.push({
      rig,
      x,
      y,
      z,
      targetRotX: (Math.random() > 0.5 ? 1 : -1) * (1.28 + Math.random() * 0.16),
      targetRotZ: (Math.random() - 0.5) * 0.55,
      collapseProgress: 0,
      smokeTimer: 0.15,
    });
  }

  private damageEnemy(
    e: ActiveTitanUnit,
    dmg: number,
    showMarker = true,
    weaponClass: WeaponSizeClass = 'large',
    hitX?: number,
    hitY?: number,
    hitZ?: number,
  ): void {
    if (e.aiState === 'ko' || dmg <= 0) return;

    const ix = hitX ?? e.x;
    const iy = hitY ?? e.y + 4.4;
    const iz = hitZ ?? e.z;
    const boxRes = this.applyBoxHitToRig(
      e.rig,
      e.boxes,
      dmg,
      weaponClass,
      ix,
      iy,
      iz,
      e.x,
      e.z,
      0.55,
    );
    const chassisDmg = boxRes ? Math.max(dmg * 0.4, boxRes.chassisDamageDealt) : dmg;
    if (boxRes) {
      e.leftArmDamaged = boxRes.leftArmDisabled;
      e.rightArmDamaged = boxRes.rightArmDisabled;
    }

    e.hp -= chassisDmg;
    e.hitFlashTimer = 0.06;
    if (e.aiState === 'patrol' || e.aiState === 'investigate') {
      e.aiState = e.type === 'scout' ? 'flank' : 'combat';
    }

    const tier = classifyDamageTier(e.hp, e.maxHp);
    if (tier !== e.lastTier && tier !== 'shattered') {
      e.lastTier = tier;
      this.fracturesCaused++;
    }

    if (showMarker) {
      this.hitMarkerTick++;
      this.hitMarkerKill = e.hp <= 0;
      this.audio.playHit(e.hp <= 0);
    }

    if (e.hp <= 0) {
      e.hp = 0;
      e.aiState = 'ko';
      this.attackTokens.release(e.id);
      this.enemiesEliminated++;
      this.score += SCORE_VALUES[e.type];
      this.hitstopTimer = Math.max(this.hitstopTimer, e.type === 'boss' ? 0.08 : 0.038);
      this.trauma = Math.min(1, this.trauma + (e.type === 'boss' ? 0.8 : 0.25));

      const ey = e.y + (e.type === 'boss' ? 5.2 : 3.2);
      this.vfx.emitExplosionCombo(e.x, ey, e.z, e.type === 'boss' ? 'boss' : 'mech', e.type === 'boss' ? 20 : 10);
      this.audio.playExplosion(e.type === 'boss' ? 1.5 : 0.95);
      this.audio.playFractureShatter();

      // Convert Titan into persistent fallen smoking wreck (all remaining armor boxes fly off!)
      this.collapseTitanIntoWreck(e.rig, e.boxes, e.x, e.y, e.z);
      const idx = this.enemies.indexOf(e);
      if (idx >= 0) this.enemies.splice(idx, 1);

      if (e.type === 'boss') {
        this.bossDefeated = true;
        setTimeout(() => {
          if (!this.disposed && this.phase === 'playing') {
            this.finishRun('victory');
          }
        }, 780);
      }
    }
  }

  private damageAlly(
    a: ActiveTitanUnit,
    dmg: number,
    weaponClass: WeaponSizeClass = 'small',
    hitX?: number,
    hitY?: number,
    hitZ?: number,
  ): void {
    if (a.aiState === 'ko' || dmg <= 0) return;
    const boxRes = this.applyBoxHitToRig(
      a.rig,
      a.boxes,
      dmg * 0.72,
      weaponClass,
      hitX ?? a.x,
      hitY ?? a.y + 4.4,
      hitZ ?? a.z,
      a.x,
      a.z,
      0.48,
    );
    const chassisDmg = boxRes ? Math.max(dmg * 0.35, boxRes.chassisDamageDealt) : dmg * 0.72;
    if (boxRes) {
      a.leftArmDamaged = boxRes.leftArmDisabled;
      a.rightArmDamaged = boxRes.rightArmDisabled;
    }
    a.hp -= chassisDmg;
    if (a.hp <= 0) {
      a.hp = 0;
      a.aiState = 'ko';
      this.vfx.emitExplosionCombo(a.x, a.y + 3.2, a.z, 'mech', 10);
      this.audio.playExplosion(0.95);
      this.collapseTitanIntoWreck(a.rig, a.boxes, a.x, a.y, a.z);
      const idx = this.allies.indexOf(a);
      if (idx >= 0) this.allies.splice(idx, 1);
      this.showBanner(`ALLY ${a.titanDef.name.toUpperCase()} DOWN`, 'WRECK REMAINS ON FIELD');
    }
  }

  private damagePlayer(
    dmg: number,
    weaponClass: WeaponSizeClass = 'small',
    hitX?: number,
    hitY?: number,
    hitZ?: number,
  ): void {
    if (this.phase !== 'playing' || dmg <= 0) return;
    const boxRes = this.applyBoxHitToRig(
      this.playerRig,
      this.playerBoxes,
      dmg,
      weaponClass,
      hitX ?? this.px,
      hitY ?? this.py + 4.4,
      hitZ ?? this.pz,
      this.px,
      this.pz,
      0.48,
    );
    if (boxRes) {
      this.playerLeftArmDamaged = boxRes.leftArmDisabled;
      this.playerRightArmDamaged = boxRes.rightArmDisabled;
      if (boxRes.leftArmJustDisabled) {
        this.showBanner('LEFT ARM DAMAGED', 'MAIN WEAPON SYSTEM OFFLINE');
      } else if (boxRes.rightArmJustDisabled) {
        this.showBanner('RIGHT ARM DAMAGED', 'SECONDARY BIG GUN OFFLINE');
      }
    }

    const chassisDmg = boxRes ? Math.max(dmg * 0.45, boxRes.chassisDamageDealt) : dmg;
    this.hp = Math.max(0, this.hp - chassisDmg);
    this.damageTaken += chassisDmg;
    this.damageFlashTick++;
    this.trauma = Math.min(1, this.trauma + 0.34);
    this.cockpitKickZ = Math.min(1.05, this.cockpitKickZ + 0.48);
    this.cockpitKickX = (Math.random() - 0.5) * 0.42;
    this.cockpitKickY = (Math.random() - 0.5) * 0.28;
    this.cockpitKickPitch = 0.035;
    this.cockpitFlashOpacity = Math.min(0.65, this.cockpitFlashOpacity + 0.45);
    this.cockpitFlashColor = 'rgba(255, 84, 54, 1)';
    this.audio.playExplosion(0.55);

    const newTier = classifyDamageTier(this.hp, this.maxHp);
    if (newTier !== this.lastPlayerCrackTier && newTier !== 'intact') {
      this.lastPlayerCrackTier = newTier;
      this.audio.playFractureShatter();
    }

    if (this.hp <= 0) {
      this.vfx.emitExplosionCombo(this.px, this.py + 3.2, this.pz, 'boss', 15);
      this.playerCollapsed = true;
      this.playerCollapseProgress = 0;
      this.collapseTitanIntoWreck(this.playerRig, this.playerBoxes, this.px, this.py, this.pz);
      this.finishRun('defeat');
    }
  }

  private spawnWaveReinforcements(waveNum: number): void {
    const comp = getWaveComposition(waveNum).slice(0, 5);
    const loopCount = this.stage.patrolLoops.length;
    const classes = pickEnemySquadClasses(comp.length, waveNum);
    comp.forEach((arch, idx) => {
      const loop = this.stage.patrolLoops[(idx + waveNum) % loopCount];
      const wp = loop.waypoints[idx % loop.waypoints.length];
      this.spawnEnemy(arch, wp.x, wp.z, (idx + waveNum) % loopCount, classes[idx]);
    });
  }

  // ---------- SIMULATION STEP & LINKED TITAN KINEMATICS ----------
  private syncPlayerTransform(): void {
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.legYaw;
    this.playerRig.waistPivot.rotation.y = this.torsoYaw - this.legYaw;
    this.playerRig.torso.rotation.x = this.torsoPitch * 0.5;
  }

  private updateTitanKinematics(dt: number, distMoved: number, isTitle: boolean): void {
    const targetPose = isTitle ? 0 : 1;
    this.poseBlend += (targetPose - this.poseBlend) * Math.min(1, dt * 6.5);
    const p = this.poseBlend;
    const breath = Math.sin(this.elapsed * 1.9);

    // 1. Distance-synced 3-segment reverse-joint (digitigrade) leg gait
    const restHip = 0.52;
    const restKnee = -1.34;
    const restHock = 1.24;

    if (!isTitle && distMoved > 0.008) {
      this.walkCycle += distMoved * 0.44 * this.walkStrideSign;
      const s = Math.sin(this.walkCycle);
      const c = Math.cos(this.walkCycle);
      const parity = s >= 0 ? 1 : -1;
      if (parity !== this.stepParity) {
        this.stepParity = parity;
        this.audio.playFootstep(this.py / 6);
        this.trauma = Math.min(1, this.trauma + 0.032);
        this.vfx.emitSmoke(this.px, this.py + 0.3, this.pz, 0xb89c78, 3, 2.4, 0.72, 0.9, 1.2);
      }

      // Left leg swing + coordinated reverse knee/hock flex keeping claw foot flat
      const lh = restHip + s * 0.44;
      const lk = restKnee + Math.max(0, c) * 0.36;
      const lhk = restHock - Math.max(0, c) * 0.42;
      this.playerRig.leftLeg.hip.rotation.x = lh;
      this.playerRig.leftLeg.knee.rotation.x = lk;
      this.playerRig.leftLeg.hock.rotation.x = lhk;
      this.playerRig.leftLeg.ankle.rotation.x = -(lh + lk + lhk);

      // Right leg opposite phase
      const rh = restHip - s * 0.44;
      const rk = restKnee + Math.max(0, -c) * 0.36;
      const rhk = restHock - Math.max(0, -c) * 0.42;
      this.playerRig.rightLeg.hip.rotation.x = rh;
      this.playerRig.rightLeg.knee.rotation.x = rk;
      this.playerRig.rightLeg.hock.rotation.x = rhk;
      this.playerRig.rightLeg.ankle.rotation.x = -(rh + rk + rhk);

      // Front skirt apron lifts dynamically whenever either thigh swings forward
      this.playerRig.frontSkirt.rotation.x = Math.max(0, Math.max(s, -s)) * 0.28 + 0.06;
      // Heavy pelvic weight bob & roll
      this.playerRig.pelvis.position.y = Math.abs(s) * 0.22;
      this.playerRig.pelvis.rotation.z = s * 0.035;
    } else {
      const settle = Math.pow(0.06, dt);
      const strideOff = isTitle ? 0.14 : 0; // Wide heroic Stage 3 title stance
      this.playerRig.leftLeg.hip.rotation.x += ((restHip - strideOff) - this.playerRig.leftLeg.hip.rotation.x) * (1 - settle);
      this.playerRig.leftLeg.knee.rotation.x += ((restKnee + strideOff * 0.5) - this.playerRig.leftLeg.knee.rotation.x) * (1 - settle);
      this.playerRig.leftLeg.hock.rotation.x += ((restHock - strideOff * 0.4) - this.playerRig.leftLeg.hock.rotation.x) * (1 - settle);
      this.playerRig.leftLeg.ankle.rotation.x = -(
        this.playerRig.leftLeg.hip.rotation.x +
        this.playerRig.leftLeg.knee.rotation.x +
        this.playerRig.leftLeg.hock.rotation.x
      );

      this.playerRig.rightLeg.hip.rotation.x += ((restHip + strideOff * 0.65) - this.playerRig.rightLeg.hip.rotation.x) * (1 - settle);
      this.playerRig.rightLeg.knee.rotation.x += ((restKnee - strideOff * 0.35) - this.playerRig.rightLeg.knee.rotation.x) * (1 - settle);
      this.playerRig.rightLeg.hock.rotation.x += ((restHock + strideOff * 0.25) - this.playerRig.rightLeg.hock.rotation.x) * (1 - settle);
      this.playerRig.rightLeg.ankle.rotation.x = -(
        this.playerRig.rightLeg.hip.rotation.x +
        this.playerRig.rightLeg.knee.rotation.x +
        this.playerRig.rightLeg.hock.rotation.x
      );

      this.playerRig.frontSkirt.rotation.x = breath * 0.015;
      this.playerRig.pelvis.position.y = breath * 0.045;
      this.playerRig.pelvis.rotation.z *= settle;
    }

    const walkSwing = !isTitle && distMoved > 0.008 ? Math.sin(this.walkCycle) : 0;

    // 2. Right Arm + Primary Weapon (vertical brace for Vanguard, two-handed across chest for the 5 new Titans!)
    const isTwoHand = this.titanDef.holdPose === 'twohand';
    const rIdleShX = isTwoHand ? 0.56 : 0.78;
    const rIdleShZ = isTwoHand ? 0.14 : 0.24;
    const rIdleElX = isTwoHand ? 0.85 : 0.0;
    const rIdleWrX = isTwoHand ? -1.48 : -2.35;
    const rIdleWrY = isTwoHand ? 0.52 : 0.0;
    const rIdleWrZ = isTwoHand ? -0.1 : -0.14;

    const rAimShX = 0.56 + this.torsoPitch * 0.22 - this.rifleRecoil * 0.14;
    const rAimShZ = 0.06;
    const rAimElX = 1.01 + this.torsoPitch * 0.08 + this.rifleRecoil * 0.18;
    const rAimWrX = -1.57 + this.torsoPitch * 0.20 - this.rifleRecoil * 0.04;
    const rAimWrY = 0.0;
    const rAimWrZ = -0.04;

    this.playerRig.rightArm.shoulder.rotation.set(
      rIdleShX + (rAimShX - rIdleShX) * p + breath * 0.015,
      0,
      rIdleShZ + (rAimShZ - rIdleShZ) * p,
    );
    this.playerRig.rightArm.elbow.rotation.set(
      rIdleElX + (rAimElX - rIdleElX) * p + walkSwing * 0.03,
      0,
      0,
    );
    this.playerRig.rightArm.wrist.rotation.set(
      rIdleWrX + (rAimWrX - rIdleWrX) * p,
      rIdleWrY + (rAimWrY - rIdleWrY) * p,
      rIdleWrZ + (rAimWrZ - rIdleWrZ) * p,
    );
    this.playerRig.rifleGroup.position.z = -0.05 + this.rifleRecoil * 0.55;

    // Spin rotary minigun / leadwall shotgun barrels when firing!
    if (this.playerRig.barrelSpinner) {
      this.barrelSpinVel *= Math.pow(0.08, dt);
      this.playerRig.barrelSpinner.rotation.z += this.barrelSpinVel * dt;
    }

    // 3. Left Arm (Supports weapon cross-body for two-handed Titans on Title; fist brace for Vanguard!)
    const lIdleShX = isTwoHand ? 0.62 : -0.04;
    const lIdleShZ = isTwoHand ? 0.34 : -0.22;
    const lIdleElX = isTwoHand ? 0.92 : 0.16;

    const lCombatShX = 0.18 - walkSwing * 0.34;
    const lCombatShZ = -0.14;
    const lCombatElX = 0.52 + Math.max(0, walkSwing) * 0.18;

    this.playerRig.leftArm.shoulder.rotation.set(
      lIdleShX + (lCombatShX - lIdleShX) * p + breath * 0.018,
      0,
      lIdleShZ + (lCombatShZ - lIdleShZ) * p,
    );
    this.playerRig.leftArm.elbow.rotation.set(
      lIdleElX + (lCombatElX - lIdleElX) * p,
      0,
      0,
    );

    // 4. Twin Hinged Shoulder Secondary Auto-Cannon Pods
    const podPitch = isTitle ? 0.06 + breath * 0.02 : this.torsoPitch * 0.65;
    this.playerRig.missileArmL.rotation.x = -this.missileRecoilL * 0.14 + walkSwing * 0.025;
    this.playerRig.missilePodL.rotation.x = podPitch + this.missileRecoilL * 0.2;
    this.playerRig.missilePodL.position.z = -0.04 + this.missileRecoilL * 0.48;

    this.playerRig.missileArmR.rotation.x = -this.missileRecoilR * 0.14 - walkSwing * 0.025;
    this.playerRig.missilePodR.rotation.x = podPitch + this.missileRecoilR * 0.2;
    this.playerRig.missilePodR.position.z = -0.04 + this.missileRecoilR * 0.48;

    // 5. Central Optic Camera tracks turning velocity & brightens when auto-fire is locked!
    let yawDelta = this.torsoYaw - this.prevTorsoYaw;
    yawDelta = ((yawDelta + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.prevTorsoYaw = this.torsoYaw;
    const opticTargetY = isTitle ? Math.sin(this.elapsed * 0.85) * 0.2 : Math.max(-0.26, Math.min(0.26, yawDelta * 4.5));
    this.playerRig.headOptic.rotation.y += (opticTargetY - this.playerRig.headOptic.rotation.y) * Math.min(1, dt * 8);
    this.playerRig.opticGlowMat.emissiveIntensity = (this.autoFireLocked || this.mouseLeft || this.touchFire ? 2.6 : 1.65) + breath * 0.15;
  }

  private stepSimulation(dt: number): void {
    this.runTimeSec += dt;
    this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    if (this.bannerTimer <= 0 && this.bannerTitle) {
      this.bannerTitle = null;
      this.bannerSub = null;
    }

    // 1. Mobile Right Thumbstick Torso Aiming (completely independent of legs!)
    if (Math.abs(this.touchAimYaw) > 0.02 || Math.abs(this.touchAimPitch) > 0.02) {
      this.torsoYaw -= this.touchAimYaw * 2.15 * dt;
      this.torsoPitch = Math.max(-0.42, Math.min(0.45, this.torsoPitch + this.touchAimPitch * 1.35 * dt));
    }

    // 2. Camera-Relative Directional Movement (Left Thumbstick + WASD) — ZERO leg spinning!
    let moveX = this.touchMoveTurn;     // stick right (+1) -> strafe right relative to torsoYaw
    let moveY = this.touchMoveForward;  // stick up (+1) -> walk forward along torsoYaw
    if (this.keys.has('d') || this.keys.has('arrowright')) moveX += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) moveX -= 1;
    if (this.keys.has('w') || this.keys.has('arrowup')) moveY += 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) moveY -= 1;

    const desired = computeDirectionalMoveVelocity(moveX, moveY, this.torsoYaw, this.titanDef.moveSpeed);
    const prevX = this.px;
    const prevZ = this.pz;
    this.px += desired.vx * dt;
    this.pz += desired.vz * dt;

    // Smoothly orient legs along travel vector (reverses stride cleanly when backing up!)
    const aligned = stepLegYawTowardVelocity(this.legYaw, desired.vx, desired.vz, dt, 6.8);
    this.legYaw = aligned.legYaw;
    this.walkStrideSign = aligned.strideSign;

    const targetSpd = desired.mag * this.titanDef.moveSpeed;
    this.speed += (targetSpd - this.speed) * Math.min(1, dt * 8.5);

    const pPos = { x: this.px, z: this.pz };
    resolveObstacleCollision(pPos, 2.5, this.stage.obstacles, this.stage.playableHalf);
    this.px = pPos.x;
    this.pz = pPos.z;
    const targetY = groundHeightAt(this.px, this.pz);
    this.py += (targetY - this.py) * Math.min(1, dt * 14);

    const distMoved = Math.hypot(this.px - prevX, this.pz - prevZ);
    this.updateTitanKinematics(dt, distMoved, false);

    // Subtle damaged mech smoke trail on low HP
    if (this.hp < this.maxHp * 0.45) {
      this.stepDustTimer -= dt;
      if (this.stepDustTimer <= 0) {
        this.stepDustTimer = 0.14;
        this.vfx.emitSmoke(this.px, this.py + 5.2, this.pz, 0x2f2924, 1, 1.5, 0.9, 0.95, 2.8);
      }
    }

    this.syncPlayerTransform();

    // 3. Repair Pad & Secret Pickups
    const rp = this.stage.repairPad;
    this.repairCooldown = Math.max(0, this.repairCooldown - dt);
    const onPad = Math.hypot(this.px - rp.x, this.pz - rp.z) < rp.radius;
    this.repairPadActive = onPad && this.hp < this.maxHp;
    if (this.repairPadActive) {
      this.hp = Math.min(this.maxHp, this.hp + 16 * dt);
      const reattached = repairSkeletonBoxes(this.playerBoxes, 28 * dt, true);
      for (const idx of reattached) {
        const bv = this.playerRig.armorBoxes[idx];
        bv.mesh.visible = true;
        bv.mat.color.setHex(bv.baseColor);
        bv.mat.emissive.setHex(0x000000);
        bv.mat.emissiveIntensity = 0;
      }
      const sum = summarizeSkeleton(this.playerBoxes, 0.48);
      this.playerLeftArmDamaged = sum.leftArmDisabled;
      this.playerRightArmDamaged = sum.rightArmDisabled;
      if (this.hp > this.maxHp * 0.75) this.lastPlayerCrackTier = 'intact';
    }

    // Sparks from damaged left/right arm systems on player Titan
    if (this.playerLeftArmDamaged || this.playerRightArmDamaged) {
      this.playerArmSparkTimer -= dt;
      if (this.playerArmSparkTimer <= 0) {
        this.playerArmSparkTimer = 0.22;
        if (this.playerLeftArmDamaged) {
          this.playerRig.leftArmSparkAnchor.getWorldPosition(_vA);
          this.vfx.emitSparks(_vA.x, _vA.y, _vA.z, 0xff9d2e, 4, 8, 0.25, 0.7);
          this.vfx.emitSmoke(_vA.x, _vA.y, _vA.z, 0x2f2924, 1, 1.2, 0.65, 0.65, 2.0);
        }
        if (this.playerRightArmDamaged) {
          this.playerRig.rightArmSparkAnchor.getWorldPosition(_vA);
          this.vfx.emitSparks(_vA.x, _vA.y, _vA.z, 0xff453a, 4, 8, 0.25, 0.7);
          this.vfx.emitSmoke(_vA.x, _vA.y, _vA.z, 0x2f2924, 1, 1.2, 0.65, 0.65, 2.0);
        }
      }
    }

    for (const pv of this.pickupVisuals) {
      if (pv.def.collected) continue;
      if (Math.hypot(this.px - pv.def.x, this.pz - pv.def.z) < 4.2) {
        pv.def.collected = true;
        this.scene.remove(pv.mesh);
        this.audio.playPickup();
        if (pv.def.type === 'repair') {
          this.hp = Math.min(this.maxHp, this.hp + 55);
          const reattached = repairSkeletonBoxes(this.playerBoxes, 140, true);
          for (const idx of reattached) {
            const bv = this.playerRig.armorBoxes[idx];
            bv.mesh.visible = true;
            bv.mat.color.setHex(bv.baseColor);
            bv.mat.emissive.setHex(0x000000);
            bv.mat.emissiveIntensity = 0;
          }
          const sum = summarizeSkeleton(this.playerBoxes, 0.48);
          this.playerLeftArmDamaged = sum.leftArmDisabled;
          this.playerRightArmDamaged = sum.rightArmDisabled;
          this.lastPlayerCrackTier = classifyDamageTier(this.hp, this.maxHp);
          this.showBanner('REPAIR CORE ACQUIRED', '+55 ARMOR & SYSTEMS RESTORED');
        } else {
          this.coolantBuffSec = 10.0;
          this.heat = 0;
          this.overheated = false;
          this.showBanner('CRYO COOLANT CELL', '10S LOW-HEAT OVERCHARGE');
        }
        this.vfx.emitSparks(this.px, this.py + 3.0, this.pz, pv.def.type === 'repair' ? 0x34d399 : 0x38bdf8, 16, 12, 0.55, 1.0);
      }
    }

    // 4. Weapons, Heat & Recoil
    this.autoCooldown = Math.max(0, this.autoCooldown - dt);
    this.plasmaCooldown = Math.max(0, this.plasmaCooldown - dt);
    this.coolantBuffSec = Math.max(0, this.coolantBuffSec - dt);
    const cooled = stepWeaponHeat({ heat: this.heat, overheated: this.overheated }, dt);
    this.heat = cooled.heat;
    this.overheated = cooled.overheated;

    // Diegetic reactor vents & radiator grilles glow hotter as weapon heat rises
    this.playerRig.reactorVentMat.emissiveIntensity = 0.25 + (this.heat / 100) * 2.4;
    this.playerRig.plasmaGlowMat.emissiveIntensity = this.plasmaCooldown <= 0 ? 1.65 : 0.22;

    this.autoFireLocked = this.detectDirectionalAutoFireTarget();
    // Primary guns: manual FIRE/LMB OR automatic directional fire whenever aiming at a target!
    if (this.mouseLeft || this.touchFire || this.autoFireLocked) {
      this.fireAutocannon();
    }
    // Secondary shoulder cannon systems: ALWAYS ON AUTO based on proximity (+ optional manual override)
    if (this.plasmaCooldown <= 0) {
      const manualPod = this.mouseRight || this.keys.has(' ') || this.keys.has('e');
      this.firePlasmaAtProximity(manualPod);
    }

    this.rifleRecoil *= Math.pow(0.015, dt);
    this.missileRecoilL *= Math.pow(0.04, dt);
    this.missileRecoilR *= Math.pow(0.04, dt);

    if (this.rifleFlashTimer > 0) {
      this.rifleFlashTimer -= dt;
      if (this.rifleFlashTimer <= 0) {
        this.playerRig.rifleMuzzleFlash.visible = false;
        this.playerRig.rifleMuzzleLight.intensity = 0;
        if (this.fpCockpit) {
          this.fpCockpit.muzzleFlash.visible = false;
          this.fpCockpit.muzzleLight.intensity = 0;
        }
      }
    }
    if (this.fpCockpit) {
      this.fpCockpit.weaponRoot.position.set(
        0.42 + this.cockpitKickX * 0.06 + Math.sin(this.walkCycle) * (this.speed > 0.5 ? 0.012 : 0.002),
        -0.27 + Math.abs(Math.sin(this.walkCycle)) * (this.speed > 0.5 ? 0.014 : 0.002) - this.rifleRecoil * 0.02,
        -0.56 + this.rifleRecoil * 0.095,
      );
      if (this.fpCockpit.barrelSpinner && this.barrelSpinVel > 0.1) {
        this.fpCockpit.barrelSpinner.rotation.z += this.barrelSpinVel * dt;
      }
    }
    if (this.missileFlashTimerL > 0) {
      this.missileFlashTimerL -= dt;
      if (this.missileFlashTimerL <= 0) {
        this.playerRig.missileFlashL.visible = false;
      }
    }
    if (this.missileFlashTimerR > 0) {
      this.missileFlashTimerR -= dt;
      if (this.missileFlashTimerR <= 0) {
        this.playerRig.missileFlashR.visible = false;
      }
    }

    // Delayed ghost damage bar drain
    if (this.ghostHp > this.hp) {
      this.ghostHp = Math.max(this.hp, this.ghostHp - 32 * dt);
    } else {
      this.ghostHp = this.hp;
    }

    // Smooth exponential recovery for pilot kickback & optical flashback
    const kickDecay = Math.exp(-14 * dt);
    this.cockpitKickX *= kickDecay;
    this.cockpitKickY *= kickDecay;
    this.cockpitKickZ *= kickDecay;
    this.cockpitKickPitch *= kickDecay;
    this.cockpitFlashOpacity = Math.max(0, this.cockpitFlashOpacity - dt * 2.8);

    // 4. Projectiles & Scorch liquid thermite DoT pools
    this.stepProjectiles(dt);
    this.thermiteDamageAccum -= dt;
    if (this.thermiteDamageAccum <= 0 && this.vfx.thermitePools.length > 0) {
      this.thermiteDamageAccum = 0.25;
      for (const tp of this.vfx.thermitePools) {
        if (!tp.fromPlayer) continue;
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          if (e.aiState === 'ko') continue;
          if (Math.hypot(e.x - tp.x, e.z - tp.z) <= tp.radius + e.radius * 0.6) {
            this.damageEnemy(e, 14, true, 'large', e.x, e.y + 1.8, e.z);
          }
        }
      }
    }

    // 5. Allied & Enemy Mixed-Class Titan AI + Persistent Wrecks
    this.stepAllies(dt);
    this.stepEnemies(dt);
    this.stepFallenWrecks(dt);

    // 6. Wave Reinforcement Pacing (keeps stage lively while relays stand)
    const alive = this.enemies.filter((e) => e.aiState !== 'ko').length;
    if (alive <= 2 && !this.bossSpawned && !this.wavePending) {
      this.wavePending = true;
      this.waveTimer = 3.2;
    }
    if (this.wavePending) {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        this.wavePending = false;
        if (!this.bossSpawned) {
          this.wave += 1;
          this.spawnWaveReinforcements(this.wave);
          this.showBanner(`REINFORCEMENTS INBOUND`, `WAVE ${String(this.wave).padStart(2, '0')} TITAN SQUAD`);
        }
      }
    }
  }

  private stepProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.gravity) {
        p.vy -= p.gravity * dt;
      }
      const nx = p.mesh.position.x + p.vx * dt;
      const ny = p.mesh.position.y + p.vy * dt;
      const nz = p.mesh.position.z + p.vz * dt;
      p.mesh.position.set(nx, ny, nz);

      if (p.isThermite) {
        p.mesh.rotation.x += 12 * dt;
        p.mesh.rotation.z += 9 * dt;
        p.trailTimer = (p.trailTimer ?? 0) - dt;
        if (p.trailTimer <= 0) {
          p.trailTimer = 0.035;
          this.vfx.emitSparks(nx, ny, nz, 0xff7b1c, 2, 3.5, 0.28, 0.75);
          this.vfx.emitSmoke(nx, ny, nz, 0x261a14, 1, 1.3, 0.7, 0.45, 1.6);
        }
      }

      let hit = false;
      const gh = groundHeightAt(nx, nz);

      if (p.life <= 0 || ny <= gh + 0.1 || Math.abs(nx) > this.stage.playableHalf || Math.abs(nz) > this.stage.playableHalf) {
        hit = true;
        if (p.isThermite) {
          this.vfx.spawnThermitePool(nx, nz, p.splashRadius || 5.4, 5.5, p.fromPlayer);
          this.vfx.emitExplosionCombo(nx, Math.max(gh + 0.4, ny), nz, 'fuel', p.splashRadius || 5.4);
          this.audio.playExplosion(0.95);
          if (p.team === 'allies') this.damageArea(nx, nz, p.splashRadius || 5.4, p.damage * 0.75, p.fromPlayer);
        } else if (p.isPlasma) {
          this.vfx.emitExplosionCombo(nx, Math.max(gh + 0.5, ny), nz, 'plasma', p.splashRadius);
          this.audio.playExplosion(1.1);
          this.trauma = Math.min(1, this.trauma + 0.25);
          if (p.team === 'allies') this.damageArea(nx, nz, p.splashRadius, p.damage, p.fromPlayer);
        } else {
          this.vfx.emitFire(nx, Math.max(gh + 0.35, ny), nz, p.weaponClassId === 'ion' ? 0x38e8ff : 0xff9b28, 2, 3.2, 0.2, 0.72, 1.4);
          this.vfx.emitSmoke(nx, Math.max(gh + 0.35, ny), nz, 0x7b6a56, 3, 2.4, 0.9, 0.65, 2.1);
          this.vfx.emitSparks(nx, Math.max(gh + 0.3, ny), nz, p.team === 'allies' ? 0xffd27a : 0xff4d4d, 8, 12, 0.32, 0.85);
        }
      }

      if (!hit) {
        const obs = findObstacleAtPoint(nx, ny, nz, this.stage.obstacles);
        if (obs) {
          hit = true;
          if (p.isThermite) {
            this.vfx.spawnThermitePool(nx, nz, p.splashRadius || 5.4, 5.5, p.fromPlayer);
            this.vfx.emitExplosionCombo(nx, ny, nz, 'fuel', p.splashRadius || 5.4);
            this.audio.playExplosion(1.05);
            if (p.team === 'allies') this.damageArea(nx, nz, p.splashRadius || 5.4, p.damage * 0.7, p.fromPlayer);
          } else if (p.isPlasma) {
            this.vfx.emitExplosionCombo(nx, ny, nz, 'plasma', p.splashRadius);
            this.audio.playExplosion(1.1);
            if (p.team === 'allies') this.damageArea(nx, nz, p.splashRadius, p.damage, p.fromPlayer);
          } else {
            this.vfx.emitFire(nx, ny, nz, p.weaponClassId === 'ion' ? 0x38e8ff : 0xff9b28, 2, 3.4, 0.22, 0.75, 1.6);
            this.vfx.emitSmoke(nx, ny, nz, 0x6b6054, 3, 2.4, 1.0, 0.72, 2.1);
            this.vfx.emitSparks(nx, ny, nz, p.weaponClassId === 'ion' ? 0x38e8ff : p.team === 'allies' ? 0xffb443 : 0xff4d4d, 10, 14, 0.34, 0.9);
            if (p.fromPlayer && obs.destructible) {
              this.applyFractalDamageToObstacle(obs, nx, ny, nz, p.damage);
              this.vfx.emitChunks(nx, ny, nz, 0x827668, 5, 10, 0.9, 0.85);
            }
          }
        }
      }

      if (!hit && p.fromPlayer) {
        for (const hz of this.stage.hazards) {
          if (hz.exploded) continue;
          const hy = groundHeightAt(hz.x, hz.z) + 1.4;
          if (Math.hypot(nx - hz.x, nz - hz.z) < 1.9 && Math.abs(ny - hy) < 2.2) {
            hit = true;
            this.detonateHazard(hz);
            break;
          }
        }
      }

      if (!hit && p.fromPlayer) {
        for (const rv of this.relayVisuals) {
          if (rv.def.destroyed) continue;
          const ry = groundHeightAt(rv.def.x, rv.def.z) + 3.4;
          if (Math.hypot(nx - rv.def.x, nz - rv.def.z) < 3.1 && Math.abs(ny - ry) < 4.5) {
            hit = true;
            if (p.isThermite) {
              this.vfx.spawnThermitePool(rv.def.x, rv.def.z, p.splashRadius || 5.4, 5.5, true);
              this.damageRelay(rv, p.damage);
            } else if (p.isPlasma) {
              this.vfx.emitExplosionCombo(nx, ny, nz, 'plasma', p.splashRadius);
              this.audio.playExplosion(1.0);
              this.damageArea(nx, nz, p.splashRadius, p.damage, true);
            } else {
              this.vfx.emitSparks(nx, ny, nz, 0xff9d2e, 9, 12, 0.32, 0.9);
              this.damageRelay(rv, p.damage);
            }
            break;
          }
        }
      }

      if (!hit && p.team === 'allies') {
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          if (e.aiState === 'ko') continue;
          const ey = e.y + (e.type === 'boss' ? 5.2 : 3.8);
          const hitRad = e.radius + (p.isPlasma || p.isThermite ? 1.15 : 0.75);
          if (Math.hypot(nx - e.x, nz - e.z) < hitRad && Math.abs(ny - ey) < (e.type === 'boss' ? 5.5 : 4.2)) {
            hit = true;
            if (p.isThermite) {
              this.vfx.spawnThermitePool(e.x, e.z, p.splashRadius || 5.4, 5.5, p.fromPlayer);
              this.vfx.emitExplosionCombo(nx, ny, nz, 'fuel', p.splashRadius || 5.4);
              this.damageEnemy(e, p.damage, p.fromPlayer, 'large', nx, ny, nz);
            } else if (p.isPlasma) {
              this.vfx.emitExplosionCombo(nx, ny, nz, 'plasma', p.splashRadius);
              this.audio.playExplosion(1.05);
              this.damageArea(nx, nz, p.splashRadius, p.damage, p.fromPlayer);
            } else {
              this.vfx.emitFire(nx, ny, nz, p.weaponClassId === 'ion' ? 0x38e8ff : 0xff9424, 3, 4.2, 0.24, 0.85, 1.8);
              this.vfx.emitSmoke(nx, ny, nz, 0x3c342e, 3, 2.5, 1.05, 0.78, 2.3);
              this.vfx.emitSparks(nx, ny, nz, p.weaponClassId === 'ion' ? 0x38e8ff : 0xffb443, 12, 15, 0.38, 1.0);
              if (p.weaponClassId === 'ronin' || p.weaponClassId === 'legion') {
                // Kinetic flinch/stagger on sustained rotary or close-range shotgun blasts!
                e.rifleRecoil = Math.min(0.85, e.rifleRecoil + (p.weaponClassId === 'ronin' ? 0.35 : 0.12));
              }
              this.damageEnemy(e, p.damage, p.fromPlayer, p.weaponClass, nx, ny, nz);
            }
            break;
          }
        }
      } else if (!hit && p.team === 'enemies') {
        // Check player Titan hit
        if (Math.hypot(nx - this.px, nz - this.pz) < 3.0 && Math.abs(ny - (this.py + 3.8)) < 4.2) {
          hit = true;
          this.vfx.emitSparks(nx, ny, nz, 0xff3b3b, 12, 13, 0.38, 1.0);
          this.damagePlayer(p.damage, p.weaponClass, nx, ny, nz);
        }
        // Check allied Titans
        if (!hit) {
          for (let j = this.allies.length - 1; j >= 0; j--) {
            const a = this.allies[j];
            if (a.aiState === 'ko') continue;
            if (Math.hypot(nx - a.x, nz - a.z) < 2.9 && Math.abs(ny - (a.y + 3.8)) < 4.2) {
              hit = true;
              this.vfx.emitSparks(nx, ny, nz, 0xff3b3b, 8, 11, 0.32, 0.9);
              this.damageAlly(a, p.damage, p.weaponClass, nx, ny, nz);
              break;
            }
          }
        }
      }

      if (hit) {
        this.scene.remove(p.mesh);
        if (p.isThermite) (p.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  private animateUnitSkeleton(u: ActiveTitanUnit, dt: number, movedDist: number): void {
    const restHip = 0.52;
    const restKnee = -1.34;
    const restHock = 1.24;

    if (movedDist > 0.008) {
      u.walkCycle += movedDist * 0.42;
      const s = Math.sin(u.walkCycle);
      const c = Math.cos(u.walkCycle);
      const lh = restHip + s * 0.44;
      const lk = restKnee + Math.max(0, c) * 0.34;
      const lhk = restHock - Math.max(0, c) * 0.4;
      u.rig.leftLeg.hip.rotation.x = lh;
      u.rig.leftLeg.knee.rotation.x = lk;
      u.rig.leftLeg.hock.rotation.x = lhk;
      u.rig.leftLeg.ankle.rotation.x = -(lh + lk + lhk);

      const rh = restHip - s * 0.44;
      const rk = restKnee + Math.max(0, -c) * 0.34;
      const rhk = restHock - Math.max(0, -c) * 0.4;
      u.rig.rightLeg.hip.rotation.x = rh;
      u.rig.rightLeg.knee.rotation.x = rk;
      u.rig.rightLeg.hock.rotation.x = rhk;
      u.rig.rightLeg.ankle.rotation.x = -(rh + rk + rhk);

      u.rig.pelvis.position.y = Math.abs(s) * 0.18;
      u.rig.pelvis.rotation.z = s * 0.03;
      u.rig.frontSkirt.rotation.x = Math.abs(s) * 0.25 + 0.05;
    } else {
      u.rig.pelvis.position.y *= Math.pow(0.15, dt);
      u.rig.pelvis.rotation.z *= Math.pow(0.15, dt);
    }

    // Two-handed combat ready arm pose with recoil
    u.rifleRecoil *= Math.pow(0.02, dt);
    u.rig.rightArm.shoulder.rotation.set(0.56 - u.rifleRecoil * 0.14, 0, 0.08);
    u.rig.rightArm.elbow.rotation.set(0.98 + u.rifleRecoil * 0.18, 0, 0);
    u.rig.rightArm.wrist.rotation.set(-1.54, 0, -0.04);
    u.rig.leftArm.shoulder.rotation.set(0.32, 0, -0.14);
    u.rig.leftArm.elbow.rotation.set(0.66, 0, 0);
    u.rig.rifleGroup.position.z = -0.05 + u.rifleRecoil * 0.45;

    if (u.rig.barrelSpinner) {
      u.rig.barrelSpinner.rotation.z += (u.rifleFlashTimer > 0 ? 18 : 2) * dt;
    }
    if (u.rifleFlashTimer > 0) {
      u.rifleFlashTimer -= dt;
      if (u.rifleFlashTimer <= 0) {
        u.rig.rifleMuzzleFlash.visible = false;
      }
    }

    // Damaged arm sparking visual cues
    if (u.leftArmDamaged || u.rightArmDamaged) {
      u.armSparkTimer -= dt;
      if (u.armSparkTimer <= 0) {
        u.armSparkTimer = 0.26;
        if (u.leftArmDamaged) {
          u.rig.leftArmSparkAnchor.getWorldPosition(_vA);
          this.vfx.emitSparks(_vA.x, _vA.y, _vA.z, 0xff9d2e, 3, 7, 0.24, 0.65);
        }
        if (u.rightArmDamaged) {
          u.rig.rightArmSparkAnchor.getWorldPosition(_vA);
          this.vfx.emitSparks(_vA.x, _vA.y, _vA.z, 0xff453a, 3, 7, 0.24, 0.65);
        }
      }
    }

    u.rig.root.position.set(u.x, u.y, u.z);
    u.rig.root.rotation.y = u.legYaw;
    u.rig.waistPivot.rotation.y = u.yaw - u.legYaw;

    if (u.rig.hpBarGroup && u.rig.hpBarFill) {
      u.rig.hpBarGroup.lookAt(this.camera.position);
      u.rig.hpBarFill.scale.x = Math.max(0.01, u.hp / u.maxHp);
    }
  }

  /**
   * Tactical attack position solver: evaluates 12 angular candidates around the target
   * plus nearby obstacle cover edges to find the best flanking / high-ground / cover-peeking
   * position instead of blindly rushing straight at the target.
   */
  private pickBestTacticalTarget(
    unit: ActiveTitanUnit,
    targetX: number,
    targetZ: number,
    targetYaw: number,
    squadmates: Array<{ x: number; z: number }>,
  ): Vec2 {
    const lowHp = unit.hp < unit.maxHp * 0.45 || unit.leftArmDamaged;
    const idealDist =
      unit.type === 'boss'
        ? 30
        : unit.titanClass === 'northstar'
          ? 58
          : unit.titanClass === 'ion' || unit.titanClass === 'vanguard'
            ? 34
            : unit.titanClass === 'legion'
              ? 30
              : unit.titanClass === 'scorch'
                ? 21
                : 15;
    const desiredRadius = lowHp ? idealDist + 14 : idealDist;
    const tgtFwdX = -Math.sin(targetYaw);
    const tgtFwdZ = -Math.cos(targetYaw);

    let bestScore = -1e9;
    let bestX = unit.x;
    let bestZ = unit.z;
    const candidates = 12;

    for (let k = 0; k < candidates; k++) {
      const ang = (k / candidates) * Math.PI * 2 + unit.flankSide * 0.25;
      const r = desiredRadius * (k % 2 === 0 ? 1.0 : 0.82);
      const cx = targetX + Math.cos(ang) * r;
      const cz = targetZ + Math.sin(ang) * r;
      const lim = this.stage.playableHalf - 8;
      if (Math.abs(cx) > lim || Math.abs(cz) > lim) continue;
      if (findObstacleAtPoint(cx, groundHeightAt(cx, cz) + 2, cz, this.stage.obstacles)) continue;

      let score = 0;
      const distToUnit = Math.hypot(cx - unit.x, cz - unit.z);
      // Travel economy (don't crisscross the entire canyon unnecessarily)
      score -= distToUnit * 0.26;

      // Line of sight vs cover-break depending on unit health
      const hasLoS = lineOfSightClear(cx, cz, targetX, targetZ, this.stage.obstacles, 0.35, 3.0);
      if (lowHp) {
        // Seek cover to break sightline briefly when damaged!
        score += hasLoS ? -14 : 26;
      } else {
        score += hasLoS ? 24 : -18;
      }

      // Flanking angle bonus (prefer sides / rear arc of target, not dead-on frontal rush!)
      const toCx = cx - targetX;
      const toCz = cz - targetZ;
      const len = Math.hypot(toCx, toCz) || 1;
      const dotFront = (toCx / len) * tgtFwdX + (toCz / len) * tgtFwdZ;
      // dotFront near -1 = behind, 0 = flank, +1 = straight in front
      score += (1 - dotFront) * 10 + (unit.titanClass === 'ronin' ? (1 - dotFront) * 8 : 0);

      // Cover adjacency bonus: reward standing near obstacle edges for peek-fighting
      let nearCover = false;
      for (const o of this.stage.obstacles) {
        if (o.destroyed) continue;
        const ox = (o.minX + o.maxX) * 0.5;
        const oz = (o.minZ + o.maxZ) * 0.5;
        const dObs = Math.hypot(cx - ox, cz - oz);
        const rad = Math.hypot(o.maxX - o.minX, o.maxZ - o.minZ) * 0.5;
        if (dObs > rad + 2.2 && dObs < rad + 9.5) {
          nearCover = true;
          break;
        }
      }
      if (nearCover) score += 16;

      // High-ground bonus (stronger for Northstar / Ion / Vanguard / Legion)
      const h = groundHeightAt(cx, cz);
      score += Math.max(-2, h) * (unit.titanClass === 'northstar' ? 2.4 : 1.15);

      // Squad separation bonus (encourage crossfire spread, never clump!)
      for (const sm of squadmates) {
        const dSm = Math.hypot(cx - sm.x, cz - sm.z);
        if (dSm < 16) score -= (16 - dSm) * 1.4;
      }

      if (score > bestScore) {
        bestScore = score;
        bestX = cx;
        bestZ = cz;
      }
    }

    return { x: bestX, z: bestZ };
  }

  private stepAllies(dt: number): void {
    const allyPosList = this.allies.filter((o) => o.aiState !== 'ko').map((o) => ({ x: o.x, z: o.z }));

    for (let i = 0; i < this.allies.length; i++) {
      const a = this.allies[i];
      if (a.aiState === 'ko') continue;

      // Find nearest visible enemy Titan to engage tactically
      let target: ActiveTitanUnit | null = null;
      let bestDist = 78;
      for (const e of this.enemies) {
        if (e.aiState === 'ko') continue;
        const d = Math.hypot(e.x - a.x, e.z - a.z);
        if (d < bestDist) {
          bestDist = d;
          target = e;
        }
      }

      a.repathTimer -= dt;
      if (this.phase === 'playing') {
        if (target && a.repathTimer <= 0) {
          const spot = this.pickBestTacticalTarget(a, target.x, target.z, target.yaw, allyPosList);
          a.path = findPath(this.navGrid, { x: a.x, z: a.z }, spot, true);
          a.pathIndex = a.path.length > 1 ? 1 : 0;
          a.repathTimer = 1.35 + Math.random() * 0.55;
        } else if (!target && a.repathTimer <= 0) {
          const formX = this.px + (i === 0 ? -14 : 14);
          const formZ = this.pz + 8;
          a.path = findPath(this.navGrid, { x: a.x, z: a.z }, { x: formX, z: formZ }, true);
          a.pathIndex = a.path.length > 1 ? 1 : 0;
          a.repathTimer = 1.2;
        }
      }

      let moved = 0;
      if (this.phase === 'playing' && a.path.length > 0 && a.pathIndex < a.path.length) {
        const wp = a.path[a.pathIndex];
        const dWp = Math.hypot(wp.x - a.x, wp.z - a.z);
        if (dWp < 3.4) {
          a.pathIndex++;
        } else {
          const dx = (wp.x - a.x) / dWp;
          const dz = (wp.z - a.z) / dWp;
          const spd = a.speed * Math.min(1, dWp / 8);
          a.x += dx * spd * dt;
          a.z += dz * spd * dt;
          moved = spd * dt;
          const desiredLeg = Math.atan2(-dx, -dz);
          let ld = desiredLeg - a.legYaw;
          ld = ((ld + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          a.legYaw += ld * Math.min(1, dt * 5);
        }
      }

      const pos = { x: a.x, z: a.z };
      resolveObstacleCollision(pos, a.radius, this.stage.obstacles, this.stage.playableHalf);
      a.x = pos.x;
      a.z = pos.z;
      a.y += (groundHeightAt(a.x, a.z) - a.y) * Math.min(1, dt * 12);

      const hasLoS = target ? lineOfSightClear(a.x, a.z, target.x, target.z, this.stage.obstacles, 0.4, 3.2) : false;
      if (target && hasLoS && this.phase === 'playing') {
        const aimYaw = Math.atan2(-(target.x - a.x), -(target.z - a.z));
        let diff = aimYaw - a.yaw;
        diff = ((diff + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        a.yaw += diff * Math.min(1, dt * 6);

        a.fireCooldown -= dt;
        a.secondaryCooldown -= dt;
        // Left arm damaged disables ally MAIN weapon!
        if (!a.leftArmDamaged && a.fireCooldown <= 0) {
          this.fireUnitProjectile(a, target.x, target.y + 3.6, target.z, false);
          a.fireCooldown = Math.max(0.45, a.titanDef.primaryInterval * 3.1);
        }
        // Right arm damaged disables ally SECONDARY big gun!
        if (!a.rightArmDamaged && a.secondaryCooldown <= 0 && bestDist < a.titanDef.secondaryRange) {
          this.fireUnitProjectile(a, target.x, target.y + 3.6, target.z, true);
          a.secondaryCooldown = a.titanDef.secondaryCooldown * 1.65;
        }
      } else {
        let diff = this.torsoYaw - a.yaw;
        diff = ((diff + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        a.yaw += diff * Math.min(1, dt * 3);
      }

      this.animateUnitSkeleton(a, dt, moved);
    }
  }

  private stepEnemies(dt: number): void {
    const others = this.enemies
      .filter((o) => o.aiState !== 'ko')
      .map((o) => ({ x: o.x, z: o.z, radius: o.radius }));

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.aiState === 'ko') continue;

      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer -= dt;
        for (const m of e.rig.bodyMaterials) {
          m.emissive.setHex(e.hitFlashTimer > 0 ? 0xffffff : 0x000000);
          m.emissiveIntensity = e.hitFlashTimer > 0 ? 0.5 : 0;
        }
      }

      const slowFactor = e.slowTimer > 0 ? 0.45 : 1.0;
      if (e.slowTimer > 0) e.slowTimer -= dt;

      if (e.hp < e.maxHp * 0.55 && Math.random() < dt * 6.0) {
        this.vfx.emitSmoke(e.x, e.y + (e.type === 'boss' ? 7.2 : 4.2), e.z, 0x26201b, 1, 1.8, 1.25, 1.15, 3.1);
        if (e.hp < e.maxHp * 0.28 && Math.random() < 0.4) {
          this.vfx.emitFire(e.x, e.y + (e.type === 'boss' ? 6.8 : 3.9), e.z, 0xff7a18, 1, 2.0, 0.32, 0.85, 2.4);
        }
      }

      const dxP = this.px - e.x;
      const dzP = this.pz - e.z;
      const distP = Math.hypot(dxP, dzP);
      const hasLOS = distP < 86 && lineOfSightClear(e.x, e.z, this.px, this.pz, this.stage.obstacles, 0.35, 3.0);

      if (this.phase === 'playing') {
        if (e.aiState === 'patrol' && ((hasLOS && distP < 68) || distP < 34)) {
          e.aiState = e.titanClass === 'ronin' || e.titanClass === 'scorch' || e.type === 'scout' ? 'flank' : 'combat';
          e.repathTimer = 0;
        }
      } else {
        e.aiState = 'patrol';
      }

      let moveTarget: Vec2 | null = null;
      e.repathTimer -= dt;

      if (e.aiState === 'patrol') {
        const loop = this.stage.patrolLoops[e.patrolLoopIdx];
        const wp = loop.waypoints[e.patrolWpIdx];
        if (Math.hypot(e.x - wp.x, e.z - wp.z) < 5.0) {
          e.patrolWpIdx = (e.patrolWpIdx + 1) % loop.waypoints.length;
          e.repathTimer = 0;
        }
        if (e.repathTimer <= 0) {
          e.path = findPath(this.navGrid, { x: e.x, z: e.z }, loop.waypoints[e.patrolWpIdx], true);
          e.pathIndex = e.path.length > 1 ? 1 : 0;
          e.repathTimer = 1.6 + Math.random() * 0.6;
        }
      } else if (e.aiState === 'flank' || e.aiState === 'combat') {
        // Smart tactical attack position: pick best cover-edge, high-ground, flanking angle,
        // and class-preferred range instead of blindly rushing straight at the player!
        if (e.repathTimer <= 0) {
          const spot = this.pickBestTacticalTarget(e, this.px, this.pz, this.torsoYaw, others);
          if (Math.hypot(spot.x - e.x, spot.z - e.z) > 4.5 || !hasLOS) {
            e.path = findPath(this.navGrid, { x: e.x, z: e.z }, spot, true);
            e.pathIndex = e.path.length > 1 ? 1 : 0;
          } else {
            e.path = [];
          }
          // Periodically flip flank side for unpredictable peek-and-flank maneuvers
          if (Math.random() < 0.25) e.flankSide = e.flankSide === 1 ? -1 : 1;
          e.repathTimer = 1.25 + Math.random() * 0.6;
        }
      }

      if (e.path.length > 0) {
        if (e.pathIndex < e.path.length) {
          const wp = e.path[e.pathIndex];
          if (Math.hypot(e.x - wp.x, e.z - wp.z) < 3.0) {
            e.pathIndex++;
          }
        }
        if (e.pathIndex < e.path.length) {
          moveTarget = e.path[e.pathIndex];
        }
      }

      let movedDist = 0;
      if (moveTarget && e.speed > 0) {
        const sep = computeSeparationForce({ x: e.x, z: e.z }, others, e.type === 'boss' ? 9 : 6.4);
        let dirX = moveTarget.x - e.x;
        let dirZ = moveTarget.z - e.z;
        const dLen = Math.hypot(dirX, dirZ) || 1;
        dirX = dirX / dLen + sep.x * 0.7;
        dirZ = dirZ / dLen + sep.z * 0.7;
        const nLen = Math.hypot(dirX, dirZ) || 1;
        dirX /= nLen;
        dirZ /= nLen;

        const spd = e.speed * slowFactor * (e.aiState === 'patrol' ? 0.62 : 1.0);
        e.x += dirX * spd * dt;
        e.z += dirZ * spd * dt;
        movedDist = spd * dt;

        const desiredLegYaw = Math.atan2(-dirX, -dirZ);
        let ldiff = desiredLegYaw - e.legYaw;
        ldiff = ((ldiff + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        e.legYaw += ldiff * Math.min(1, dt * 6);
        if (e.aiState === 'patrol') {
          let ydiff = desiredLegYaw - e.yaw;
          ydiff = ((ydiff + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          e.yaw += ydiff * Math.min(1, dt * 5);
        }
      } else if (this.phase === 'playing' && e.aiState !== 'patrol' && hasLOS && e.speed > 0) {
        // Subtle lateral combat strafe while firing from optimal spot
        const strafeDirX = -dzP / (distP || 1) * e.flankSide * Math.sin(this.elapsed * 0.9 + i);
        const strafeDirZ = dxP / (distP || 1) * e.flankSide * Math.sin(this.elapsed * 0.9 + i);
        const strafeSpd = e.speed * 0.34 * slowFactor;
        e.x += strafeDirX * strafeSpd * dt;
        e.z += strafeDirZ * strafeSpd * dt;
        movedDist = Math.abs(strafeSpd) * dt;
      }

      const ePos = { x: e.x, z: e.z };
      resolveObstacleCollision(ePos, e.radius, this.stage.obstacles, this.stage.playableHalf);
      e.x = ePos.x;
      e.z = ePos.z;
      e.y += (groundHeightAt(e.x, e.z) - e.y) * Math.min(1, dt * 12);

      if (this.phase === 'playing' && e.aiState !== 'patrol') {
        const aimYaw = Math.atan2(-dxP, -dzP);
        let diff = aimYaw - e.yaw;
        diff = ((diff + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        e.yaw += diff * Math.min(1, dt * 6.5);
      }

      this.animateUnitSkeleton(e, dt, movedDist);

      // Combat firing obeying LEFT/RIGHT arm disable rules!
      if (this.phase === 'playing' && e.aiState !== 'patrol' && hasLOS && distP < 82) {
        e.fireCooldown -= dt;
        e.secondaryCooldown -= dt;

        // Left arm damaged stops MAIN weapon; right arm damaged stops SECONDARY big gun!
        if (!e.leftArmDamaged && e.fireCooldown <= 0 && (e.type === 'boss' || this.attackTokens.request(e.id))) {
          this.fireUnitProjectile(e, this.px, this.py + 3.8, this.pz, false);
          e.fireCooldown = e.type === 'boss' ? 1.15 : 1.7 + Math.random() * 1.1;
          this.attackTokens.release(e.id);
        }
        if (!e.rightArmDamaged && e.secondaryCooldown <= 0 && distP < 64 && (e.type === 'boss' || Math.random() < 0.5)) {
          this.fireUnitProjectile(e, this.px, this.py + 3.8, this.pz, true);
          e.secondaryCooldown = e.type === 'boss' ? 3.2 : 4.8 + Math.random() * 2.2;
        }
      }
    }
  }

  private stepFallenWrecks(dt: number): void {
    for (const w of this.fallenWrecks) {
      if (w.collapseProgress < 1) {
        w.collapseProgress = Math.min(1, w.collapseProgress + dt * 1.65);
        const eased = 1 - Math.pow(1 - w.collapseProgress, 3);
        w.rig.root.rotation.x = eased * w.targetRotX;
        w.rig.root.rotation.z = eased * w.targetRotZ;
        w.rig.root.position.y = w.y - eased * 1.35;
      }
      w.smokeTimer -= dt;
      if (w.smokeTimer <= 0) {
        w.smokeTimer = 0.45 + Math.random() * 0.45;
        this.vfx.emitSmoke(w.x, w.y + 1.4, w.z, 0x2c241e, 1, 1.0, 1.5, 1.0, 2.5);
      }
    }
  }

  private fireUnitProjectile(
    u: ActiveTitanUnit,
    targetX: number,
    targetY: number,
    targetZ: number,
    isSecondary: boolean,
  ): void {
    u.rig.root.updateMatrixWorld(true);
    const muzzle = isSecondary ? u.rig.missileMuzzleR : u.rig.rifleMuzzle;
    muzzle.getWorldPosition(_vA);
    _vB.set(targetX - _vA.x, targetY - _vA.y, targetZ - _vA.z).normalize();

    const weaponClass: WeaponSizeClass = isSecondary ? 'large' : 'small';
    const speed = isSecondary ? 44 : 52;
    const damage = isSecondary
      ? (u.type === 'boss' ? 22 : u.team === 'allies' ? 26 : 15)
      : (u.type === 'boss' ? 12 : u.team === 'allies' ? 16 : 8);

    const mesh = isSecondary
      ? new THREE.Mesh(this.bossBoltGeo, u.team === 'allies' ? this.plasmaMat : this.enemyBoltMat)
      : new THREE.Mesh(this.tracerGeo, u.team === 'allies' ? this.allyTracerMat : this.enemyBoltMat);
    mesh.position.copy(_vA);
    _vC.set(_vA.x + _vB.x, _vA.y + _vB.y, _vA.z + _vB.z);
    mesh.lookAt(_vC);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      vx: _vB.x * speed,
      vy: _vB.y * speed,
      vz: _vB.z * speed,
      damage,
      weaponClass,
      isPlasma: isSecondary,
      splashRadius: isSecondary ? 6.5 : 0,
      life: 3.1,
      team: u.team,
      fromPlayer: false,
    });

    if (!isSecondary) {
      u.rifleRecoil = 0.4;
      u.rifleFlashTimer = 0.06;
      u.rig.rifleMuzzleFlash.visible = true;
    }
    // Every Titan weapon emits visible muzzle fire + drifting gunsmoke!
    this.vfx.emitFire(_vA.x, _vA.y, _vA.z, isSecondary ? 0xff7b1c : 0xffaa38, isSecondary ? 5 : 2, isSecondary ? 4.8 : 3.2, 0.24, isSecondary ? 1.1 : 0.72, 2.0);
    this.vfx.emitSmoke(_vA.x, _vA.y, _vA.z, 0x5c5248, isSecondary ? 4 : 2, 2.4, 0.95, isSecondary ? 0.95 : 0.65, 2.2);
  }

  // ---------- CAMERA & AMBIENT WORLD ANIMATION ----------
  private updateAmbientWorld(dt: number): void {
    this.spireDish.rotation.y += dt * 0.42;
    this.citadelShieldMesh.rotation.y -= dt * 0.18;

    for (const rv of this.relayVisuals) {
      if (rv.def.destroyed) continue;
      rv.ring.rotation.z += dt * 1.8;
      rv.ring.position.y = 4.6 + Math.sin(this.elapsed * 2.4) * 0.35;
    }

    for (const pv of this.pickupVisuals) {
      if (pv.def.collected) continue;
      pv.mesh.children[0].rotation.y += dt * 1.6;
      pv.mesh.children[0].position.y = 1.65 + Math.sin(this.elapsed * 2.8) * 0.28;
    }

    // Smoke column rising from downed recon walker wreck
    this.wreckSmokeTimer -= dt;
    if (this.wreckSmokeTimer <= 0) {
      this.wreckSmokeTimer = 0.28;
      const wr = this.stage.wreckProp;
      this.vfx.emitSmoke(wr.x, groundHeightAt(wr.x, wr.z) + 1.8, wr.z, 0x3b332d, 1, 0.9, 1.8, 1.15, 2.6);
    }
  }

  private updateCamera(dt: number): void {
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const shake = this.trauma * this.trauma * 0.85;
    const sx = (Math.random() - 0.5) * shake;
    const sy = (Math.random() - 0.5) * shake;

    if (this.phase === 'title') {
      if (this.fpCockpit) this.fpCockpit.root.visible = false;
      this.playerRig.root.visible = true;
      // Heroic front-3/4 showcase matching the user's Stage 3 Titan drawing:
      // frame the full silhouette cleanly in the right half, clear of the left Titan selector.
      const t = this.elapsed * 0.16;
      const vpH = this.renderer.domElement.clientHeight || window.innerHeight || 900;
      const isShortLandscape = vpH <= 500 || this.camera.aspect >= 1.9;
      const distScale = isShortLandscape ? 1.12 : 1.0;
      const cx = this.px + (8.8 + Math.sin(t) * 2.2) * distScale;
      const cz = this.pz + (-14.5 + Math.cos(t * 0.7) * 1.8) * distScale;
      const cy = groundHeightAt(cx, cz) + (isShortLandscape ? 4.8 : 5.2);
      this.playerRig.waistPivot.rotation.y = Math.sin(t * 0.8) * 0.18 - 0.12;
      // Compute horizontal screen-left vector so the lookAt offset moves the Titan screen-right.
      const fx = this.px - cx;
      const fz = this.pz - cz;
      const fLen = Math.hypot(fx, fz) || 1;
      const leftX = fz / fLen;
      const leftZ = -fx / fLen;
      const shiftLeft = isShortLandscape ? 3.8 : 1.8;
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(
        this.px + leftX * shiftLeft,
        this.py + (isShortLandscape ? 4.1 : 4.4),
        this.pz + leftZ * shiftLeft,
      );
      return;
    }

    if (this.playerCollapsed) {
      if (this.fpCockpit) this.fpCockpit.root.visible = false;
      this.playerRig.root.visible = true;
      // Orbit around the player's fallen, smoking Titan wreck surrounded by its scattered boxes
      const t = this.elapsed * 0.35;
      const cx = this.px + Math.cos(t) * 16;
      const cz = this.pz + Math.sin(t) * 16;
      this.camera.position.set(cx, groundHeightAt(cx, cz) + 7.5, cz);
      this.camera.lookAt(this.px, this.py + 1.8, this.pz);
      return;
    }

    if (this.viewMode === '1st') {
      if (this.fpCockpit) this.fpCockpit.root.visible = true;
      this.playerRig.root.visible = false;
      // Centered cleanly in front of the glowing cyan optic camera turret + pilot kickback!
      _vA.set(this.cockpitKickX * 0.45, 1.98 + this.cockpitKickY * 0.35, -2.26 + this.cockpitKickZ * 0.72);
      this.playerRig.torso.localToWorld(_vA);
      this.camera.position.set(_vA.x + sx * 0.35, _vA.y + sy * 0.35, _vA.z);
      _euler.set(this.torsoPitch + this.cockpitKickPitch, this.torsoYaw, 0, 'YXZ');
      _vB.set(0, 0, -1).applyEuler(_euler).normalize();
      _vC.copy(this.camera.position).addScaledVector(_vB, 38);
      this.camera.lookAt(_vC);
      return;
    }

    if (this.fpCockpit) this.fpCockpit.root.visible = false;
    this.playerRig.root.visible = true;

    // 3rd-person over-the-shoulder positioned high & right so center crosshair clears BOTH missile pods!
    this.playerRig.waistPivot.getWorldPosition(_vA);
    _vA.y += 3.5;
    _euler.set(this.torsoPitch * 0.55, this.torsoYaw, 0, 'YXZ');
    _vB.set(4.6, 3.8, 15.8).applyEuler(_euler);
    _vC.copy(_vA).add(_vB);

    // Prevent camera from clipping below sculpted terrain hills
    const minCamY = groundHeightAt(_vC.x, _vC.z) + 1.85;
    if (_vC.y < minCamY) _vC.y = minCamY;

    const damp = 1 - Math.exp(-12 * dt);
    this.camera.position.lerp(_vC, damp);
    this.camera.position.x += sx;
    this.camera.position.y += sy;

    this.getAimDirection(_vB);
    _vC.copy(_vA).addScaledVector(_vB, 38);
    this.camera.lookAt(_vC);
  }

  // ---------- LIVE 2D TACTICAL RADAR ----------
  private drawRadar(): void {
    const canvas = this.radarCanvas;
    if (!canvas || !this.radarTerrainCache) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const half = this.stage.playableHalf;
    const toMap = (wx: number, wz: number) => ({
      x: ((wx / half) * 0.5 + 0.5) * w,
      y: ((wz / half) * 0.5 + 0.5) * h,
    });

    ctx.drawImage(this.radarTerrainCache, 0, 0, w, h);

    // Active cover blocks
    for (const o of this.stage.obstacles) {
      if (o.destroyed) continue;
      const p1 = toMap(o.minX, o.minZ);
      const p2 = toMap(o.maxX, o.maxZ);
      ctx.fillStyle = o.destructible ? 'rgba(180, 160, 132, 0.72)' : 'rgba(92, 82, 70, 0.9)';
      ctx.fillRect(p1.x, p1.y, Math.max(2, p2.x - p1.x), Math.max(2, p2.y - p1.y));
    }

    // Repair pad
    const rp = toMap(this.stage.repairPad.x, this.stage.repairPad.z);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(rp.x, rp.y, (this.stage.repairPad.radius / (half * 2)) * w, 0, Math.PI * 2);
    ctx.stroke();

    // Objective Relays (diamond beacons)
    for (const r of this.stage.relays) {
      if (r.destroyed) continue;
      const mp = toMap(r.x, r.z);
      ctx.fillStyle = '#ff6b2b';
      ctx.beginPath();
      ctx.moveTo(mp.x, mp.y - 4.5);
      ctx.lineTo(mp.x + 4.5, mp.y);
      ctx.lineTo(mp.x, mp.y + 4.5);
      ctx.lineTo(mp.x - 4.5, mp.y);
      ctx.closePath();
      ctx.fill();
    }

    // Enemy A* pathways & state pings
    for (const e of this.enemies) {
      if (e.aiState === 'ko') continue;
      const ep = toMap(e.x, e.z);

      // Subtle dashed line showing active A* patrol/flank route on radar
      if (e.path.length > 1 && e.pathIndex < e.path.length) {
        ctx.strokeStyle = e.aiState === 'patrol' ? 'rgba(245, 158, 11, 0.25)' : 'rgba(248, 113, 113, 0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ep.x, ep.y);
        for (let k = e.pathIndex; k < e.path.length; k++) {
          const wp = toMap(e.path[k].x, e.path[k].z);
          ctx.lineTo(wp.x, wp.y);
        }
        ctx.stroke();
      }

      ctx.fillStyle =
        e.type === 'boss' ? '#ff2d20' :
        e.aiState === 'patrol' ? '#fbbf24' :
        '#ef4444';
      const sz = e.type === 'boss' ? 4.8 : 2.7;
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, sz, 0, Math.PI * 2);
      ctx.fill();
    }

    // Allied Titan wingmen (cyan triangles/dots)
    for (const a of this.allies) {
      if (a.aiState === 'ko') continue;
      const ap = toMap(a.x, a.z);
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(ap.x, ap.y, 3.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Persistent fallen wrecks (muted ash dots)
    for (const w of this.fallenWrecks) {
      const wp = toMap(w.x, w.z);
      ctx.fillStyle = 'rgba(120, 113, 108, 0.72)';
      ctx.fillRect(wp.x - 1.5, wp.y - 1.5, 3, 3);
    }

    // Player torso vision cone + leg heading arrow
    const pp = toMap(this.px, this.pz);
    const torsoAngle = Math.atan2(-Math.sin(this.torsoYaw), -Math.cos(this.torsoYaw));
    ctx.fillStyle = 'rgba(230, 145, 40, 0.22)';
    ctx.beginPath();
    ctx.moveTo(pp.x, pp.y);
    ctx.arc(pp.x, pp.y, 24, torsoAngle - 0.42, torsoAngle + 0.42);
    ctx.closePath();
    ctx.fill();

    // Leg heading indicator (sky blue)
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pp.x, pp.y);
    ctx.lineTo(pp.x - Math.sin(this.legYaw) * 8, pp.y - Math.cos(this.legYaw) * 8);
    ctx.stroke();

    ctx.fillStyle = '#fff7ed';
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // ---------- HUD SNAPSHOT ----------
  private emitHud(): void {
    const { bearingDeg, cardinal } = computeCompassHeading(this.torsoYaw);
    const relaysDestroyed = this.stage.relays.filter((r) => r.destroyed).length;
    const hpPct = Math.round((this.hp / this.maxHp) * 100);
    const enemiesAlive = this.enemies.filter((e) => e.aiState !== 'ko').length;
    const enemiesAlerted = this.enemies.filter((e) => e.aiState !== 'ko' && e.aiState !== 'patrol').length;

    const skel = summarizeSkeleton(this.playerBoxes, 0.48);
    const objectiveHint = this.bossSpawned && !this.bossDefeated
      ? 'Destroy Goliath Dreadnought at North Citadel'
      : `Disable ${this.stage.relays.length - relaysDestroyed} Jammer Relay${this.stage.relays.length - relaysDestroyed === 1 ? '' : 's'} to lower shield`;

    this.onHudUpdate({
      phase: this.phase,
      outcome: this.outcome,
      viewMode: this.viewMode,
      muted: this.audio.muted,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      ghostHp: Math.round(this.ghostHp),
      heat: Math.round(this.heat),
      overheated: this.overheated,
      coolantBuffSec: this.coolantBuffSec,
      plasmaPct: Math.round(Math.max(0, Math.min(100, (1 - this.plasmaCooldown / this.plasmaMaxCooldown) * 100))),
      plasmaCooldown: this.plasmaCooldown,
      titanClass: this.titanClass,
      autoFireLocked: this.autoFireLocked,
      secondaryTargetInRange: this.secondaryTargetInRange,
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      wave: this.wave,
      enemiesAlive,
      enemiesAlerted,
      relaysDestroyed,
      relaysTotal: this.stage.relays.length,
      relayStatuses: this.stage.relays.map((r) => ({
        id: r.id,
        label: r.label,
        hpPct: Math.max(0, Math.round((r.hp / r.maxHp) * 100)),
        destroyed: Boolean(r.destroyed),
      })),
      bossActive: Boolean(this.bossSpawned && !this.bossDefeated && this.bossEntity),
      bossName: 'Goliath Dreadnought',
      bossHpPct: this.bossEntity ? Math.max(0, Math.round((this.bossEntity.hp / this.bossEntity.maxHp) * 100)) : 0,
      zoneName: findZoneAt(this.px, this.pz, this.stage),
      speed: Math.abs(this.speed),
      twistDeg: computeTwistDegrees(this.torsoYaw, this.legYaw),
      bearingDeg,
      cardinal,
      pointerLocked: this.pointerLocked,
      repairPadActive: this.repairPadActive,
      damageTier: classifyDamageTier(this.hp, this.maxHp),
      fracturesCaused: this.fracturesCaused,
      bannerTitle: this.bannerTitle,
      bannerSub: this.bannerSub,
      hitMarkerTick: this.hitMarkerTick,
      hitMarkerKill: this.hitMarkerKill,
      damageFlashTick: this.damageFlashTick,
      objectiveHint,
      endRun: this.endRunSnapshot,
      canopyCrackPaths: generateCockpitCanopyCracks(hpPct, 4042),
      smallBoxesIntact: skel.smallIntact,
      smallBoxesTotal: skel.smallTotal,
      largeBoxesIntact: skel.largeIntact,
      largeBoxesTotal: skel.largeTotal,
      leftArmDamaged: this.playerLeftArmDamaged,
      rightArmDamaged: this.playerRightArmDamaged,
      leftArmPct: Math.round(skel.leftArmHpRatio * 100),
      rightArmPct: Math.round(skel.rightArmHpRatio * 100),
      damageMap: skel.zones,
      cockpitKickX: Math.round(this.cockpitKickX * 180) / 10,
      cockpitKickY: Math.round((this.cockpitKickZ * 12 + this.cockpitKickY * 24) * 10) / 10,
      cockpitFlashOpacity: Math.round(this.cockpitFlashOpacity * 100) / 100,
      cockpitFlashColor: this.cockpitFlashColor,
      cockpitPitchDeg: Math.round((this.torsoPitch + this.cockpitKickPitch) * (180 / Math.PI)),
      allies: this.allies.map((a) => ({
        id: a.id,
        titanClass: a.titanClass,
        name: a.titanDef.name,
        hpPct: Math.max(0, Math.round((a.hp / a.maxHp) * 100)),
        alive: a.aiState !== 'ko',
        leftArmDamaged: a.leftArmDamaged,
        rightArmDamaged: a.rightArmDamaged,
      })),
      enemyTitanClassesAlive: Array.from(new Set(this.enemies.filter((e) => e.aiState !== 'ko').map((e) => e.titanClass))),
    });
  }

  // ---------- RENDER LOOP (WITH SOFTWARE-WEBGL GUARD) ----------
  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;

    if (this.phase !== 'paused') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        if (this.phase === 'playing') {
          this.stepSimulation(dt);
        } else if (this.phase === 'title') {
          this.updateTitanKinematics(dt, 0, true);
          this.stepAllies(dt);
          this.stepEnemies(dt);
        } else if (this.phase === 'gameover') {
          this.stepFallenWrecks(dt);
        }
        this.vfx.update(dt, this.elapsed);
      }
      this.updateAmbientWorld(dt);
      this.updateCamera(dt);
    }

    this.renderer.render(this.scene, this.camera);

    // Throttle HUD React updates to ~10Hz while radar redraws smoothly
    this.hudEmitAccum += dt;
    if (this.phase === 'playing' && this.hudEmitAccum >= 0.09) {
      this.hudEmitAccum = 0;
      this.drawRadar();
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  // ---------- INPUT & EVENTS ----------
  private onKeyDown = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    if (this.phase === 'title' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      this.startRun(true);
      return;
    }
    if (k === 'p' || (k === 'escape' && (this.phase === 'playing' || this.phase === 'paused') && !this.pointerLocked)) {
      if (this.phase === 'playing' || this.phase === 'paused') {
        e.preventDefault();
        this.togglePause();
      }
      return;
    }
    if (k === 'm') {
      this.toggleMute();
      return;
    }
    if (k === 'r' && (this.phase === 'playing' || this.phase === 'paused' || this.phase === 'gameover')) {
      e.preventDefault();
      this.startRun(true);
      return;
    }
    if (k === 'v' && this.phase === 'playing') {
      this.toggleViewMode();
      return;
    }
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      e.preventDefault();
    }
    if ((k === 'e' || k === ' ') && this.phase === 'playing') {
      this.audio.init();
      this.firePlasmaAtProximity(true);
    }
    this.keys.add(k);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.key.toLowerCase());
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (this.pointerLocked) {
      const sens = 0.0024;
      this.torsoYaw -= e.movementX * sens;
      this.torsoPitch = Math.max(-0.42, Math.min(0.45, this.torsoPitch - e.movementY * sens));
    } else if (this.isDraggingFallback) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.torsoYaw -= dx * 0.0045;
      this.torsoPitch = Math.max(-0.42, Math.min(0.45, this.torsoPitch - dy * 0.004));
    }
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('[data-touch-control="true"]')) return;

    this.audio.init();
    if (!this.pointerLocked && !this.isSoftwareGl) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // ignore
      }
    }
    if (e.button === 0) {
      this.mouseLeft = true;
      this.isDraggingFallback = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else if (e.button === 2) {
      this.mouseRight = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseLeft = false;
      this.isDraggingFallback = false;
    } else if (e.button === 2) {
      this.mouseRight = false;
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing') e.preventDefault();
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.touchMoveTurn = 0;
    this.touchMoveForward = 0;
    this.touchAimYaw = 0;
    this.touchAimPitch = 0;
    this.touchFire = false;
    this.isDraggingFallback = false;
  };

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private onPointerDownCanvas = (e: PointerEvent): void => {
    if (this.phase !== 'playing' || e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('[data-touch-control="true"]')) return;
    if (this.freeLookPointerId !== null) return;
    this.audio.init();
    this.freeLookPointerId = e.pointerId;
    this.freeLookLastX = e.clientX;
    this.freeLookLastY = e.clientY;
    this.renderer.domElement.setPointerCapture?.(e.pointerId);
  };

  private onPointerMoveCanvas = (e: PointerEvent): void => {
    if (this.phase !== 'playing' || e.pointerId !== this.freeLookPointerId) return;
    const dx = e.clientX - this.freeLookLastX;
    const dy = e.clientY - this.freeLookLastY;
    this.freeLookLastX = e.clientX;
    this.freeLookLastY = e.clientY;
    this.torsoYaw -= dx * 0.0062;
    this.torsoPitch = Math.max(-0.46, Math.min(0.48, this.torsoPitch - dy * 0.0052));
  };

  private onPointerUpCanvas = (e: PointerEvent): void => {
    if (e.pointerId === this.freeLookPointerId) {
      this.freeLookPointerId = null;
    }
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownCanvas);
    window.addEventListener('pointermove', this.onPointerMoveCanvas);
    window.addEventListener('pointerup', this.onPointerUpCanvas);
    window.addEventListener('pointercancel', this.onPointerUpCanvas);
    window.addEventListener('contextmenu', this.onContextMenu);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    window.addEventListener('blur', this.onWindowBlur);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownCanvas);
    window.removeEventListener('pointermove', this.onPointerMoveCanvas);
    window.removeEventListener('pointerup', this.onPointerUpCanvas);
    window.removeEventListener('pointercancel', this.onPointerUpCanvas);
    window.removeEventListener('contextmenu', this.onContextMenu);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('blur', this.onWindowBlur);
    this.clearEnemies();
    this.clearAllies();
    this.clearFallenWrecks();
    this.clearProjectiles();
    if (this.fpCockpit) {
      this.camera.remove(this.fpCockpit.root);
      this.fpCockpit.dispose();
    }
    this.allyTracerMat.dispose();
    this.vfx.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
