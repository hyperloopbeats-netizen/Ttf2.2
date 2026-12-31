import * as THREE from 'three';
import { generateFractalShards } from './fractalDamage';
import { groundHeightAt } from './levelData';

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  scale: number;
  grow: number;
  life: number;
  maxLife: number;
  gravity: number;
  bounce: number;
}

interface ActiveShard {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  vrx: number;
  vry: number;
  vrz: number;
  life: number;
  maxLife: number;
  settled: boolean;
}

interface ActiveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface DetachedArmorBox {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  vrx: number;
  vry: number;
  vrz: number;
  settled: boolean;
  halfH: number;
}

interface ActiveCasing {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  vrx: number;
  vry: number;
  vrz: number;
  life: number;
  settled: boolean;
}

interface ActiveBeamStreak {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

export interface ActiveThermitePool {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  radius: number;
  life: number;
  maxLife: number;
  smokeTimer: number;
  fromPlayer: boolean;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _beamUp = new THREE.Vector3(0, 1, 0);
const _beamDir = new THREE.Vector3();

/**
 * Zero-GC pooled particle VFX system using InstancedMesh ring buffers +
 * extruded fractal polygon shard debris + expanding shockwave rings +
 * persistent fractal scorch/cryo decals + ambient drifting desert dust.
 */
export class ParticleAndFractureVFX {
  private readonly scene: THREE.Scene;

  // Pool 1: Glowing sparks / thermal embers (additive)
  private readonly sparkMax = 440;
  private sparkMesh: THREE.InstancedMesh;
  private sparks: PooledParticle[] = [];
  private sparkCursor = 0;

  // Pool 2: Volumetric dust & smoke plumes (smooth billowing icosahedra lit by sun)
  private readonly smokeMax = 420;
  private smokeMesh: THREE.InstancedMesh;
  private smokes: PooledParticle[] = [];
  private smokeCursor = 0;

  // Pool 3: Metallic shrapnel chunks (non-additive tumbling shards)
  private readonly chunkMax = 200;
  private chunkMesh: THREE.InstancedMesh;
  private chunks: PooledParticle[] = [];
  private chunkCursor = 0;

  // Pool 4: Blazing fireballs / muzzle flame clouds (additive incandescent core)
  private readonly fireMax = 240;
  private fireMesh: THREE.InstancedMesh;
  private fires: PooledParticle[] = [];
  private fireCursor = 0;

  // Ambient wind-blown desert dust motes
  private ambientDust: THREE.Points;
  private ambientPositions: Float32Array;
  private readonly ambientCount = 180;

  // Extruded fractal polygon shard debris (for wall shatters & mech KOs)
  private shards: ActiveShard[] = [];
  private readonly maxShards = 52;
  private shardMatConcrete: THREE.MeshStandardMaterial;
  private shardMatSteel: THREE.MeshStandardMaterial;
  private shardMatRed: THREE.MeshStandardMaterial;

  // Expanding shockwave rings
  private rings: ActiveRing[] = [];
  private ringGeo: THREE.RingGeometry;

  // Persistent ground decals (fractal blast scorch / cryo frost)
  private decals: THREE.Mesh[] = [];
  private readonly maxDecals = 26;
  private scorchTex: THREE.CanvasTexture;
  private cryoTex: THREE.CanvasTexture;
  private decalGeo: THREE.PlaneGeometry;

  // Persistent detached Titan skeleton armor boxes (stay on battlefield!)
  private detachedBoxes: DetachedArmorBox[] = [];
  private readonly maxDetachedBoxes = 160;

  // Superheated brass shell casings (Vanguard XO-16, Legion Predator, Ronin shotgun hull)
  private casings: ActiveCasing[] = [];
  private readonly maxCasings = 90;
  private casingGeo: THREE.CylinderGeometry;
  private casingBrassMat: THREE.MeshStandardMaterial;
  private casingRedMat: THREE.MeshStandardMaterial;

  // Ionized plasma / Northstar Railgun beam streaks
  private beamStreaks: ActiveBeamStreak[] = [];
  private beamGeo: THREE.CylinderGeometry;

  // Persistent Scorch T-203 burning thermite pools
  public thermitePools: ActiveThermitePool[] = [];
  private readonly maxThermitePools = 18;
  private thermiteGeo: THREE.CircleGeometry;

  constructor(
    scene: THREE.Scene,
    scorchTex: THREE.CanvasTexture,
    cryoTex: THREE.CanvasTexture,
  ) {
    this.scene = scene;
    this.scorchTex = scorchTex;
    this.cryoTex = cryoTex;

    this.casingGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.34, 6);
    this.casingBrassMat = new THREE.MeshStandardMaterial({
      color: 0xf4c44e,
      roughness: 0.28,
      metalness: 0.9,
      emissive: 0x7c3a06,
      emissiveIntensity: 0.4,
    });
    this.casingRedMat = new THREE.MeshStandardMaterial({
      color: 0xc92a2a,
      roughness: 0.48,
      metalness: 0.35,
      emissive: 0x5c1010,
      emissiveIntensity: 0.25,
    });
    this.beamGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    this.thermiteGeo = new THREE.CircleGeometry(1, 18);
    this.thermiteGeo.rotateX(-Math.PI / 2);

    // 1. Sparks pool (elongated glowing octahedra)
    const sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.56);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, this.sparkMax);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.sparkMesh);
    for (let i = 0; i < this.sparkMax; i++) {
      this.sparks.push(this.emptyParticle());
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
      this.sparkMesh.setColorAt(i, _color.setHex(0xffb443));
    }

    // 2. Smoke / Dust pool (smooth sunlit billowing clouds)
    const smokeGeo = new THREE.IcosahedronGeometry(0.68, 1);
    const smokeMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, this.smokeMax);
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.smokeMesh);
    for (let i = 0; i < this.smokeMax; i++) {
      this.smokes.push(this.emptyParticle());
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _dummy.matrix);
      this.smokeMesh.setColorAt(i, _color.setHex(0x6e6050));
    }

    // 3. Tumbling metallic/concrete shrapnel chunks
    const chunkGeo = new THREE.TetrahedronGeometry(0.36, 0);
    const chunkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.55,
    });
    this.chunkMesh = new THREE.InstancedMesh(chunkGeo, chunkMat, this.chunkMax);
    this.chunkMesh.frustumCulled = false;
    this.chunkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.chunkMesh);
    for (let i = 0; i < this.chunkMax; i++) {
      this.chunks.push(this.emptyParticle());
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.chunkMesh.setMatrixAt(i, _dummy.matrix);
      this.chunkMesh.setColorAt(i, _color.setHex(0x5d5750));
    }

    // 4. Blazing additive fireball / muzzle flame cloud pool
    const fireGeo = new THREE.IcosahedronGeometry(0.58, 1);
    const fireMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.fireMesh = new THREE.InstancedMesh(fireGeo, fireMat, this.fireMax);
    this.fireMesh.frustumCulled = false;
    this.fireMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.fireMesh);
    for (let i = 0; i < this.fireMax; i++) {
      this.fires.push(this.emptyParticle());
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.fireMesh.setMatrixAt(i, _dummy.matrix);
      this.fireMesh.setColorAt(i, _color.setHex(0xff9b2e));
    }

    // Ambient desert dust motes
    const dustGeo = new THREE.BufferGeometry();
    this.ambientPositions = new Float32Array(this.ambientCount * 3);
    for (let i = 0; i < this.ambientCount; i++) {
      const rx = (Math.random() - 0.5) * 165;
      const rz = (Math.random() - 0.5) * 165;
      this.ambientPositions[i * 3] = rx;
      this.ambientPositions[i * 3 + 1] = groundHeightAt(rx, rz) + 0.8 + Math.random() * 16;
      this.ambientPositions[i * 3 + 2] = rz;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.ambientPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xf4dec0,
      size: 0.42,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.ambientDust = new THREE.Points(dustGeo, dustMat);
    scene.add(this.ambientDust);

    // Fractal shard materials
    this.shardMatConcrete = new THREE.MeshStandardMaterial({
      color: 0x7a7062,
      roughness: 0.9,
      metalness: 0.08,
    });
    this.shardMatSteel = new THREE.MeshStandardMaterial({
      color: 0x3b3e3a,
      roughness: 0.42,
      metalness: 0.72,
    });
    this.shardMatRed = new THREE.MeshStandardMaterial({
      color: 0x7b302a,
      roughness: 0.48,
      metalness: 0.58,
    });

    this.ringGeo = new THREE.RingGeometry(0.76, 1.0, 28);
    this.ringGeo.rotateX(-Math.PI / 2);

    this.decalGeo = new THREE.PlaneGeometry(1, 1);
    this.decalGeo.rotateX(-Math.PI / 2);
  }

  private emptyParticle(): PooledParticle {
    return {
      active: false,
      x: 0, y: -100, z: 0,
      vx: 0, vy: 0, vz: 0,
      rx: 0, ry: 0, rz: 0,
      vrx: 0, vry: 0, vrz: 0,
      scale: 0, grow: 0,
      life: 0, maxLife: 1,
      gravity: 0, bounce: 0,
    };
  }

  public emitSparks(
    x: number, y: number, z: number,
    colorHex: number,
    count = 10,
    speed = 14,
    life = 0.42,
    scale = 1.0,
  ): void {
    _color.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkMax;
      const p = this.sparks[idx];
      const theta = Math.random() * Math.PI * 2;
      const up = 0.25 + Math.random() * 1.15;
      const spd = speed * (0.45 + Math.random() * 0.85);
      p.active = true;
      p.x = x; p.y = y; p.z = z;
      p.vx = Math.cos(theta) * spd;
      p.vy = up * spd * 0.65;
      p.vz = Math.sin(theta) * spd;
      p.scale = scale * (0.7 + Math.random() * 0.8);
      p.grow = -0.3;
      p.life = life * (0.65 + Math.random() * 0.7);
      p.maxLife = p.life;
      p.gravity = 22;
      p.bounce = 0.45;
      this.sparkMesh.setColorAt(idx, _color);
    }
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
  }

  public emitSmoke(
    x: number, y: number, z: number,
    colorHex: number,
    count = 6,
    speed = 3.2,
    life = 0.95,
    scale = 1.0,
    rise = 2.6,
  ): void {
    _color.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const idx = this.smokeCursor;
      this.smokeCursor = (this.smokeCursor + 1) % this.smokeMax;
      const p = this.smokes[idx];
      const theta = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.9;
      p.y = y + Math.random() * 0.6;
      p.z = z + (Math.random() - 0.5) * 0.9;
      p.vx = Math.cos(theta) * spd;
      p.vy = rise * (0.65 + Math.random() * 0.7);
      p.vz = Math.sin(theta) * spd;
      p.rx = Math.random() * Math.PI;
      p.ry = Math.random() * Math.PI;
      p.rz = 0;
      p.vrx = (Math.random() - 0.5) * 1.4;
      p.vry = (Math.random() - 0.5) * 1.4;
      p.vrz = 0;
      p.scale = scale * (0.65 + Math.random() * 0.65);
      p.grow = 2.1;
      p.life = life * (0.7 + Math.random() * 0.55);
      p.maxLife = p.life;
      p.gravity = -0.8;
      p.bounce = 0;
      this.smokeMesh.setColorAt(idx, _color);
    }
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
  }

  public emitChunks(
    x: number, y: number, z: number,
    colorHex: number,
    count = 10,
    speed = 11,
    life = 1.35,
    scale = 1.0,
  ): void {
    _color.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const idx = this.chunkCursor;
      this.chunkCursor = (this.chunkCursor + 1) % this.chunkMax;
      const p = this.chunks[idx];
      const theta = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.95);
      p.active = true;
      p.x = x; p.y = y; p.z = z;
      p.vx = Math.cos(theta) * spd;
      p.vy = (0.55 + Math.random() * 0.95) * speed * 0.75;
      p.vz = Math.sin(theta) * spd;
      p.rx = Math.random() * 6;
      p.ry = Math.random() * 6;
      p.rz = Math.random() * 6;
      p.vrx = (Math.random() - 0.5) * 11;
      p.vry = (Math.random() - 0.5) * 11;
      p.vrz = (Math.random() - 0.5) * 11;
      p.scale = scale * (0.65 + Math.random() * 0.9);
      p.grow = 0;
      p.life = life * (0.75 + Math.random() * 0.6);
      p.maxLife = p.life;
      p.gravity = 24;
      p.bounce = 0.36;
      this.chunkMesh.setColorAt(idx, _color);
    }
    if (this.chunkMesh.instanceColor) this.chunkMesh.instanceColor.needsUpdate = true;
  }

  /**
   * Shatters a face into extruded jagged fractal polygon shards with tumbling physics.
   */
  public spawnFractalShards(
    origin: THREE.Vector3,
    width: number,
    height: number,
    materialType: 'concrete' | 'steel' | 'enemy',
    blastSpeed = 12,
    seed = Math.floor(Math.random() * 99999),
  ): void {
    const polys = generateFractalShards(width, height, 3, seed);
    const mat =
      materialType === 'concrete'
        ? this.shardMatConcrete
        : materialType === 'enemy'
          ? this.shardMatRed
          : this.shardMatSteel;

    for (const poly of polys) {
      if (poly.points.length < 3) continue;
      if (this.shards.length >= this.maxShards) {
        const old = this.shards.shift()!;
        this.scene.remove(old.mesh);
        old.mesh.geometry.dispose();
      }

      const shape = new THREE.Shape();
      shape.moveTo(poly.points[0].x, poly.points[0].y);
      for (let i = 1; i < poly.points.length; i++) {
        shape.lineTo(poly.points[i].x, poly.points[i].y);
      }
      shape.closePath();

      const depth = 0.22 + Math.random() * 0.24;
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: false,
      });
      geo.center();

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(
        origin.x + poly.cx * 0.45,
        origin.y + poly.cy * 0.45,
        origin.z + (Math.random() - 0.5) * 0.9,
      );
      mesh.rotation.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
      mesh.castShadow = true;
      this.scene.add(mesh);

      const dirAngle = Math.atan2(poly.cy, poly.cx) + (Math.random() - 0.5) * 0.7;
      const horiz = blastSpeed * (0.45 + Math.random() * 0.75);
      this.shards.push({
        mesh,
        vx: Math.cos(dirAngle) * horiz + (Math.random() - 0.5) * 4,
        vy: 5.5 + Math.random() * blastSpeed * 0.72,
        vz: Math.sin(dirAngle) * horiz + (Math.random() - 0.5) * 4,
        vrx: (Math.random() - 0.5) * 9,
        vry: (Math.random() - 0.5) * 9,
        vrz: (Math.random() - 0.5) * 9,
        life: 3.4 + Math.random() * 1.4,
        maxLife: 4.0,
        settled: false,
      });
    }
  }

  public spawnShockwave(x: number, y: number, z: number, colorHex: number, maxRadius = 11, duration = 0.42): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, y + 0.18, z);
    mesh.scale.setScalar(0.5);
    this.scene.add(mesh);
    this.rings.push({ mesh, life: duration, maxLife: duration, maxRadius });
  }

  public stampGroundDecal(x: number, z: number, radius: number, kind: 'scorch' | 'cryo'): void {
    if (this.decals.length >= this.maxDecals) {
      const old = this.decals.shift()!;
      this.scene.remove(old);
      (old.material as THREE.Material).dispose();
    }
    const mat = new THREE.MeshBasicMaterial({
      map: kind === 'scorch' ? this.scorchTex : this.cryoTex,
      transparent: true,
      opacity: kind === 'scorch' ? 0.86 : 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(this.decalGeo, mat);
    const y = groundHeightAt(x, z) + 0.04;
    mesh.position.set(x, y, z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    mesh.scale.setScalar(radius * 2);
    this.scene.add(mesh);
    this.decals.push(mesh);
  }

  /**
   * Detaches a real Titan armor box mesh at its exact world transform and turns it
   * into a tumbling, bouncing, persistent piece of battlefield wreckage.
   */
  public spawnDetachedBox(
    worldPos: THREE.Vector3,
    worldQuat: THREE.Quaternion,
    worldScale: THREE.Vector3,
    geometry: THREE.BufferGeometry,
    baseColor: number,
    blastDirX: number,
    blastDirZ: number,
    blastPower = 11,
  ): void {
    if (this.detachedBoxes.length >= this.maxDetachedBoxes) {
      const oldest = this.detachedBoxes.shift()!;
      this.scene.remove(oldest.mesh);
      (oldest.mesh.material as THREE.Material).dispose();
    }

    const col = new THREE.Color(baseColor).multiplyScalar(0.72); // Slightly scorched
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      roughness: 0.72,
      metalness: 0.42,
    });
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.copy(worldPos);
    mesh.quaternion.copy(worldQuat);
    mesh.scale.copy(worldScale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    geometry.computeBoundingBox();
    const size = new THREE.Vector3();
    geometry.boundingBox?.getSize(size);
    const halfH = Math.max(0.14, Math.min(size.x, size.y, size.z) * 0.48 * worldScale.y);

    const spread = 0.6 + Math.random() * 0.8;
    const len = Math.hypot(blastDirX, blastDirZ) || 1;
    const nx = blastDirX / len;
    const nz = blastDirZ / len;
    this.detachedBoxes.push({
      mesh,
      vx: nx * blastPower * spread + (Math.random() - 0.5) * 6,
      vy: 4.5 + Math.random() * blastPower * 0.65,
      vz: nz * blastPower * spread + (Math.random() - 0.5) * 6,
      vrx: (Math.random() - 0.5) * 9,
      vry: (Math.random() - 0.5) * 9,
      vrz: (Math.random() - 0.5) * 9,
      settled: false,
      halfH,
    });
  }

  /**
   * Ejects a tumbling superheated shell casing (brass 20mm/23mm or red Ronin hull).
   */
  public emitCasing(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    variant: 'brass' | 'shotgun' = 'brass',
  ): void {
    if (this.casings.length >= this.maxCasings) {
      const oldest = this.casings.shift()!;
      this.scene.remove(oldest.mesh);
    }
    const mesh = new THREE.Mesh(
      this.casingGeo,
      variant === 'shotgun' ? this.casingRedMat : this.casingBrassMat,
    );
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(variant === 'shotgun' ? 2.1 : 1.0);
    this.scene.add(mesh);
    this.casings.push({
      mesh,
      vx,
      vy,
      vz,
      vrx: (Math.random() - 0.5) * 26,
      vry: (Math.random() - 0.5) * 22,
      vrz: (Math.random() - 0.5) * 26,
      life: variant === 'shotgun' ? 7.5 : 5.0,
      settled: false,
    });
  }

  /**
   * Draws an instantaneous piercing beam streak (Northstar Railgun / Ion Laser Shot).
   */
  public emitBeamStreak(
    from: THREE.Vector3,
    to: THREE.Vector3,
    colorHex: number,
    radius = 0.28,
    duration = 0.34,
  ): void {
    _beamDir.subVectors(to, from);
    const len = _beamDir.length();
    if (len < 0.2) return;

    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.beamGeo, mat);
    mesh.position.copy(from).addScaledVector(_beamDir, 0.5);
    mesh.scale.set(radius, len, radius);
    mesh.quaternion.setFromUnitVectors(_beamUp, _beamDir.normalize());
    this.scene.add(mesh);
    this.beamStreaks.push({ mesh, life: duration, maxLife: duration });
  }

  /**
   * Splatters a persistent burning liquid thermite pool (Scorch T-203) on terrain.
   */
  public spawnThermitePool(
    x: number,
    z: number,
    radius = 5.4,
    duration = 5.5,
    fromPlayer = false,
  ): void {
    if (this.thermitePools.length >= this.maxThermitePools) {
      const oldest = this.thermitePools.shift()!;
      this.scene.remove(oldest.mesh);
      (oldest.mesh.material as THREE.Material).dispose();
    }
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff6b1a,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const mesh = new THREE.Mesh(this.thermiteGeo, mat);
    const y = groundHeightAt(x, z) + 0.08;
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(radius);
    this.scene.add(mesh);
    this.thermitePools.push({
      mesh,
      x,
      z,
      radius,
      life: duration,
      maxLife: duration,
      smokeTimer: 0.08,
      fromPlayer,
    });
    this.stampGroundDecal(x, z, radius * 0.72, 'scorch');
  }

  public emitFire(
    x: number, y: number, z: number,
    colorHex: number,
    count = 6,
    speed = 5.5,
    life = 0.38,
    scale = 1.15,
    rise = 3.2,
  ): void {
    _color.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const idx = this.fireCursor;
      this.fireCursor = (this.fireCursor + 1) % this.fireMax;
      const p = this.fires[idx];
      const theta = Math.random() * Math.PI * 2;
      const spd = speed * (0.25 + Math.random() * 0.9);
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.65;
      p.y = y + (Math.random() - 0.5) * 0.55;
      p.z = z + (Math.random() - 0.5) * 0.65;
      p.vx = Math.cos(theta) * spd;
      p.vy = rise * (0.5 + Math.random() * 0.9);
      p.vz = Math.sin(theta) * spd;
      p.rx = Math.random() * Math.PI;
      p.ry = Math.random() * Math.PI;
      p.rz = Math.random() * Math.PI;
      p.vrx = (Math.random() - 0.5) * 3.5;
      p.vry = (Math.random() - 0.5) * 3.5;
      p.vrz = 0;
      p.scale = scale * (0.65 + Math.random() * 0.75);
      p.grow = 1.9;
      p.life = life * (0.65 + Math.random() * 0.65);
      p.maxLife = p.life;
      p.gravity = -2.2;
      p.bounce = 0;
      this.fireMesh.setColorAt(idx, _color);
    }
    if (this.fireMesh.instanceColor) this.fireMesh.instanceColor.needsUpdate = true;
  }

  public emitExplosionCombo(
    x: number, y: number, z: number,
    variant: 'plasma' | 'fuel' | 'cryo' | 'mech' | 'boss',
    radius = 10,
  ): void {
    if (variant === 'plasma') {
      this.emitFire(x, y, z, 0x38d9ff, 12, 7.5, 0.36, 1.45, 2.2);
      this.emitFire(x, y, z, 0xe8fbff, 6, 4.0, 0.24, 1.05, 1.4);
      this.emitSparks(x, y, z, 0x38bdf8, 36, 22, 0.6, 1.4);
      this.emitSparks(x, y, z, 0xe0f2fe, 18, 15, 0.4, 1.1);
      this.emitSmoke(x, y, z, 0x4b5866, 18, 6.2, 1.35, 1.9, 3.8);
      this.spawnShockwave(x, groundHeightAt(x, z), z, 0x38bdf8, radius * 1.18, 0.46);
      this.stampGroundDecal(x, z, radius * 0.56, 'scorch');
    } else if (variant === 'cryo') {
      this.emitFire(x, y, z, 0x93f2ff, 10, 6.5, 0.38, 1.35, 1.8);
      this.emitSparks(x, y, z, 0x7dd3fc, 34, 17, 0.72, 1.2);
      this.emitSmoke(x, y, z, 0xe0f5ff, 22, 6.5, 1.65, 2.2, 2.1);
      this.spawnShockwave(x, groundHeightAt(x, z), z, 0x67e8f9, radius * 1.15, 0.54);
      this.stampGroundDecal(x, z, radius * 0.72, 'cryo');
    } else if (variant === 'fuel') {
      this.emitFire(x, y, z, 0xfff2a6, 8, 5.2, 0.32, 1.55, 3.6);
      this.emitFire(x, y, z, 0xff7b1c, 16, 8.8, 0.54, 1.9, 4.4);
      this.emitFire(x, y, z, 0xd63208, 10, 6.2, 0.62, 1.7, 3.8);
      this.emitSparks(x, y, z, 0xffae34, 42, 24, 0.75, 1.5);
      this.emitSparks(x, y, z, 0xfff5c0, 20, 18, 0.45, 1.2);
      this.emitSmoke(x, y, z, 0x261f19, 26, 7.2, 2.1, 2.6, 5.4);
      this.emitSmoke(x, y + 0.6, z, 0x5c4a38, 10, 5.0, 1.6, 2.1, 3.2);
      this.emitChunks(x, y, z, 0x8f2820, 18, 16, 1.65, 1.2);
      this.spawnShockwave(x, groundHeightAt(x, z), z, 0xff7b24, radius * 1.25, 0.52);
      this.stampGroundDecal(x, z, radius * 0.72, 'scorch');
    } else {
      const isBoss = variant === 'boss';
      this.emitFire(x, y, z, 0xfff2aa, isBoss ? 18 : 9, isBoss ? 11 : 6, 0.38, isBoss ? 2.4 : 1.55, 4.0);
      this.emitFire(x, y, z, 0xff7a18, isBoss ? 28 : 16, isBoss ? 14 : 8.5, 0.64, isBoss ? 2.9 : 1.95, 5.2);
      this.emitFire(x, y, z, 0xc92a0c, isBoss ? 18 : 9, isBoss ? 9.5 : 6.0, 0.72, isBoss ? 2.6 : 1.7, 4.2);
      this.emitSparks(x, y, z, 0xff8a2b, isBoss ? 64 : 36, isBoss ? 28 : 19, 0.82, isBoss ? 2.0 : 1.35);
      this.emitSmoke(x, y, z, 0x211b16, isBoss ? 34 : 22, isBoss ? 8.5 : 5.8, 2.25, isBoss ? 3.2 : 2.3, 5.6);
      this.emitChunks(x, y, z, 0x453d36, isBoss ? 28 : 16, isBoss ? 19 : 14, 1.75, isBoss ? 1.65 : 1.15);
      this.spawnShockwave(x, groundHeightAt(x, z), z, 0xff6b24, radius * (isBoss ? 1.4 : 1.25), isBoss ? 0.72 : 0.48);
      this.stampGroundDecal(x, z, radius * 0.65, 'scorch');
    }
  }

  public update(dt: number, elapsed: number): void {
    // 1. Update sparks pool
    let dirtySparks = false;
    for (let i = 0; i < this.sparkMax; i++) {
      const p = this.sparks[i];
      if (!p.active) continue;
      dirtySparks = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const gh = groundHeightAt(p.x, p.z) + 0.1;
      if (p.y < gh) {
        p.y = gh;
        p.vy = Math.abs(p.vy) * p.bounce;
        p.vx *= 0.72;
        p.vz *= 0.72;
      }
      const ratio = p.life / p.maxLife;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
      _dummy.scale.set(p.scale * ratio, p.scale * ratio, p.scale * (0.7 + ratio * 1.3));
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (dirtySparks) this.sparkMesh.instanceMatrix.needsUpdate = true;

    // 2. Update smoke pool
    let dirtySmoke = false;
    for (let i = 0; i < this.smokeMax; i++) {
      const p = this.smokes[i];
      if (!p.active) continue;
      dirtySmoke = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.vx *= 1 - Math.min(1, dt * 1.4);
      p.vz *= 1 - Math.min(1, dt * 1.4);
      p.x += (p.vx + 1.1) * dt; // subtle desert wind drift
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      const t = 1 - p.life / p.maxLife;
      const env = t < 0.25 ? t / 0.25 : 1 - (t - 0.25) / 0.75;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rx, p.ry, p.rz);
      _dummy.scale.setScalar(p.scale * (0.55 + t * p.grow) * Math.max(0.01, env));
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (dirtySmoke) this.smokeMesh.instanceMatrix.needsUpdate = true;

    // 2b. Update blazing fireballs pool
    let dirtyFire = false;
    for (let i = 0; i < this.fireMax; i++) {
      const p = this.fires[i];
      if (!p.active) continue;
      dirtyFire = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.fireMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.vx *= 1 - Math.min(1, dt * 2.2);
      p.vz *= 1 - Math.min(1, dt * 2.2);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      const t = 1 - p.life / p.maxLife;
      const env = t < 0.18 ? t / 0.18 : 1 - (t - 0.18) / 0.82;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rx, p.ry, p.rz);
      _dummy.scale.setScalar(p.scale * (0.48 + t * p.grow) * Math.max(0.01, env));
      _dummy.updateMatrix();
      this.fireMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (dirtyFire) this.fireMesh.instanceMatrix.needsUpdate = true;

    // 3. Update chunks pool
    let dirtyChunks = false;
    for (let i = 0; i < this.chunkMax; i++) {
      const p = this.chunks[i];
      if (!p.active) continue;
      dirtyChunks = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.chunkMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const gh = groundHeightAt(p.x, p.z) + 0.16;
      if (p.y < gh) {
        p.y = gh;
        p.vy = Math.abs(p.vy) * p.bounce;
        p.vx *= 0.68;
        p.vz *= 0.68;
        p.vrx *= 0.6;
        p.vry *= 0.6;
        p.vrz *= 0.6;
      }
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;
      const fade = p.life < 0.35 ? p.life / 0.35 : 1;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rx, p.ry, p.rz);
      _dummy.scale.setScalar(p.scale * Math.max(0.01, fade));
      _dummy.updateMatrix();
      this.chunkMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (dirtyChunks) this.chunkMesh.instanceMatrix.needsUpdate = true;

    // 4. Update extruded fractal shards
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        this.shards.splice(i, 1);
        continue;
      }
      if (!s.settled) {
        s.vy -= 25 * dt;
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        const gh = groundHeightAt(s.mesh.position.x, s.mesh.position.z) + 0.16;
        if (s.mesh.position.y < gh) {
          s.mesh.position.y = gh;
          if (Math.abs(s.vy) < 1.8) {
            s.settled = true;
            s.vy = 0;
          } else {
            s.vy = Math.abs(s.vy) * 0.34;
            s.vx *= 0.6;
            s.vz *= 0.6;
            s.vrx *= 0.52;
            s.vry *= 0.52;
            s.vrz *= 0.52;
          }
        }
        s.mesh.rotation.x += s.vrx * dt;
        s.mesh.rotation.y += s.vry * dt;
        s.mesh.rotation.z += s.vrz * dt;
      }
      if (s.life < 0.7) {
        s.mesh.scale.setScalar(Math.max(0.02, s.life / 0.7));
      }
    }

    // 5. Update shockwave rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const progress = 1 - r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - progress, 3);
      r.mesh.scale.setScalar(0.6 + eased * r.maxRadius);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.85;
    }

    // 6. Drift ambient wind-blown desert dust
    const posArr = this.ambientDust.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.ambientCount; i++) {
      let x = this.ambientPositions[i * 3] + dt * 2.1;
      let y = this.ambientPositions[i * 3 + 1] + Math.sin(elapsed * 0.7 + i) * dt * 0.35;
      let z = this.ambientPositions[i * 3 + 2] + dt * 0.8;
      if (x > 84) x = -84;
      if (z > 84) z = -84;
      const minH = groundHeightAt(x, z) + 0.6;
      if (y < minH) y = minH + 4;
      this.ambientPositions[i * 3] = x;
      this.ambientPositions[i * 3 + 1] = y;
      this.ambientPositions[i * 3 + 2] = z;
    }
    posArr.needsUpdate = true;

    // 7. Update tumbling detached Titan armor boxes (settle & persist on terrain!)
    for (let i = 0; i < this.detachedBoxes.length; i++) {
      const db = this.detachedBoxes[i];
      if (db.settled) continue;
      db.vy -= 26 * dt;
      db.mesh.position.x += db.vx * dt;
      db.mesh.position.y += db.vy * dt;
      db.mesh.position.z += db.vz * dt;
      db.mesh.rotation.x += db.vrx * dt;
      db.mesh.rotation.y += db.vry * dt;
      db.mesh.rotation.z += db.vrz * dt;
      const gh = groundHeightAt(db.mesh.position.x, db.mesh.position.z) + db.halfH;
      if (db.mesh.position.y <= gh) {
        db.mesh.position.y = gh;
        if (Math.abs(db.vy) < 1.9) {
          db.settled = true;
          db.vx = 0;
          db.vy = 0;
          db.vz = 0;
          db.vrx = 0;
          db.vry = 0;
          db.vrz = 0;
        } else {
          db.vy = Math.abs(db.vy) * 0.34;
          db.vx *= 0.58;
          db.vz *= 0.58;
          db.vrx *= 0.5;
          db.vry *= 0.5;
          db.vrz *= 0.5;
        }
      }
    }
    // 8. Update spinning brass / shotgun casings
    for (let i = this.casings.length - 1; i >= 0; i--) {
      const c = this.casings[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.scene.remove(c.mesh);
        this.casings.splice(i, 1);
        continue;
      }
      if (!c.settled) {
        c.vy -= 26 * dt;
        c.mesh.position.x += c.vx * dt;
        c.mesh.position.y += c.vy * dt;
        c.mesh.position.z += c.vz * dt;
        c.mesh.rotation.x += c.vrx * dt;
        c.mesh.rotation.y += c.vry * dt;
        c.mesh.rotation.z += c.vrz * dt;
        const gh = groundHeightAt(c.mesh.position.x, c.mesh.position.z) + 0.08;
        if (c.mesh.position.y <= gh) {
          c.mesh.position.y = gh;
          if (Math.abs(c.vy) < 1.2) {
            c.settled = true;
            c.mesh.rotation.x = Math.PI / 2;
          } else {
            c.vy = Math.abs(c.vy) * 0.36;
            c.vx *= 0.52;
            c.vz *= 0.52;
            c.vrx *= 0.4;
            c.vry *= 0.4;
            c.vrz *= 0.4;
          }
        }
      }
    }

    // 9. Fade ionizing beam streaks
    for (let i = this.beamStreaks.length - 1; i >= 0; i--) {
      const b = this.beamStreaks[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.scene.remove(b.mesh);
        (b.mesh.material as THREE.Material).dispose();
        this.beamStreaks.splice(i, 1);
        continue;
      }
      const alpha = b.life / b.maxLife;
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = alpha * 0.96;
      b.mesh.scale.x *= 0.92;
      b.mesh.scale.z *= 0.92;
    }

    // 10. Tick persistent Scorch thermite pools (rising embers + black soot)
    for (let i = this.thermitePools.length - 1; i >= 0; i--) {
      const tp = this.thermitePools[i];
      tp.life -= dt;
      if (tp.life <= 0) {
        this.scene.remove(tp.mesh);
        (tp.mesh.material as THREE.Material).dispose();
        this.thermitePools.splice(i, 1);
        continue;
      }
      const ratio = tp.life / tp.maxLife;
      const flicker = 0.72 + Math.sin(elapsed * 24 + i * 3) * 0.16;
      (tp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(0.82, ratio * 1.1) * flicker;
      tp.smokeTimer -= dt;
      if (tp.smokeTimer <= 0) {
        tp.smokeTimer = 0.16;
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * tp.radius * 0.85;
        const fx = tp.x + Math.cos(a) * r;
        const fz = tp.z + Math.sin(a) * r;
        const fy = groundHeightAt(fx, fz) + 0.35;
        this.emitSparks(fx, fy, fz, Math.random() > 0.35 ? 0xff7b1c : 0xffe066, 2, 4.5, 0.45, 0.85);
        this.emitSmoke(fx, fy + 0.6, fz, 0x261a14, 1, 1.8, 1.1, 1.4, 2.2);
      }
    }
  }

  public clearTransient(): void {
    for (const s of this.shards) {
      this.scene.remove(s.mesh);
      s.mesh.geometry.dispose();
    }
    this.shards.length = 0;
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
    }
    this.rings.length = 0;
    for (const d of this.decals) {
      this.scene.remove(d);
      (d.material as THREE.Material).dispose();
    }
    this.decals.length = 0;
    for (const db of this.detachedBoxes) {
      this.scene.remove(db.mesh);
      (db.mesh.material as THREE.Material).dispose();
    }
    this.detachedBoxes.length = 0;
    for (const c of this.casings) {
      this.scene.remove(c.mesh);
    }
    this.casings.length = 0;
    for (const b of this.beamStreaks) {
      this.scene.remove(b.mesh);
      (b.mesh.material as THREE.Material).dispose();
    }
    this.beamStreaks.length = 0;
    for (const tp of this.thermitePools) {
      this.scene.remove(tp.mesh);
      (tp.mesh.material as THREE.Material).dispose();
    }
    this.thermitePools.length = 0;
    for (let i = 0; i < this.sparkMax; i++) {
      this.sparks[i].active = false;
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.smokeMax; i++) {
      this.smokes[i].active = false;
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.chunkMax; i++) {
      this.chunks[i].active = false;
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.chunkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.chunkMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.fireMax; i++) {
      this.fires[i].active = false;
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.fireMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.fireMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.clearTransient();
    this.sparkMesh.geometry.dispose();
    (this.sparkMesh.material as THREE.Material).dispose();
    this.smokeMesh.geometry.dispose();
    (this.smokeMesh.material as THREE.Material).dispose();
    this.chunkMesh.geometry.dispose();
    (this.chunkMesh.material as THREE.Material).dispose();
    this.fireMesh.geometry.dispose();
    (this.fireMesh.material as THREE.Material).dispose();
    this.ambientDust.geometry.dispose();
    (this.ambientDust.material as THREE.Material).dispose();
    this.shardMatConcrete.dispose();
    this.shardMatSteel.dispose();
    this.shardMatRed.dispose();
    this.ringGeo.dispose();
    this.decalGeo.dispose();
    this.casingGeo.dispose();
    this.casingBrassMat.dispose();
    this.casingRedMat.dispose();
    this.beamGeo.dispose();
    this.thermiteGeo.dispose();
  }
}
