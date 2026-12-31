import * as THREE from 'three';
import { generateFractalCracks, mulberry32 } from './fractalDamage';
import type { DamageTier } from './types';

function configureColorTex(canvas: HTMLCanvasElement, repeatX: number, repeatY: number, maxAniso: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  return tex;
}

function configureLinearTex(canvas: HTMLCanvasElement, repeatX: number, repeatY: number, maxAniso: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  return tex;
}

export interface ProceduralTexturePack {
  terrainAlbedo: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  concreteAlbedo: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  scorchDecal: THREE.CanvasTexture;
  cryoDecal: THREE.CanvasTexture;
  smokeSprite: THREE.CanvasTexture;
  fireSprite: THREE.CanvasTexture;
  metalBump: THREE.CanvasTexture;
  metalRoughness: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTexturePack(renderer: THREE.WebGLRenderer): ProceduralTexturePack {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const rng = mulberry32(90421);

  // 1. Sun-Baked Desert Basin Sandstone / Wind-Rippled Sand Terrain Tile
  const tCanvas = document.createElement('canvas');
  tCanvas.width = 512;
  tCanvas.height = 512;
  const tCtx = tCanvas.getContext('2d')!;
  tCtx.fillStyle = '#c4a67d';
  tCtx.fillRect(0, 0, 512, 512);
  // Soft wind-blown sand dune ripples
  for (let y = 0; y < 512; y += 6) {
    const wave = Math.sin(y * 0.085) * 0.5 + 0.5;
    tCtx.fillStyle = `rgba(255, 232, 194, ${0.03 + wave * 0.055})`;
    tCtx.fillRect(0, y, 512, 3);
  }
  // Fine grit, dark pebbles, and sun-bleached dust patches
  for (let i = 0; i < 9500; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const w = 1 + rng() * 4.5;
    const h = 1 + rng() * 3.5;
    tCtx.fillStyle =
      rng() > 0.52
        ? 'rgba(252, 230, 196, 0.11)'
        : rng() > 0.25
          ? 'rgba(84, 56, 32, 0.12)'
          : 'rgba(42, 28, 18, 0.18)';
    tCtx.fillRect(x, y, w, h);
  }
  // Subtle gravel flecks
  for (let i = 0; i < 420; i++) {
    tCtx.fillStyle = rng() > 0.5 ? 'rgba(66,46,30,0.28)' : 'rgba(130,96,64,0.24)';
    tCtx.beginPath();
    tCtx.arc(rng() * 512, rng() * 512, 1.2 + rng() * 2.2, 0, Math.PI * 2);
    tCtx.fill();
  }
  // Faint industrial proving-ground survey lines
  tCtx.strokeStyle = 'rgba(72, 54, 36, 0.14)';
  tCtx.lineWidth = 2;
  tCtx.strokeRect(2, 2, 508, 508);

  const tbCanvas = document.createElement('canvas');
  tbCanvas.width = 256;
  tbCanvas.height = 256;
  const tbCtx = tbCanvas.getContext('2d')!;
  tbCtx.fillStyle = '#808080';
  tbCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) {
    const wv = Math.floor(116 + Math.sin(y * 0.16) * 24);
    tbCtx.fillStyle = `rgb(${wv},${wv},${wv})`;
    tbCtx.fillRect(0, y, 256, 3);
  }
  for (let i = 0; i < 6000; i++) {
    const g = Math.floor(68 + rng() * 120);
    tbCtx.fillStyle = `rgb(${g},${g},${g})`;
    tbCtx.fillRect(rng() * 256, rng() * 256, 2 + rng() * 3, 2 + rng() * 3);
  }

  // 2. Weathered Reinforced Concrete Bunker Albedo + Bump (grime streaks & rust drips)
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 256;
  cCanvas.height = 256;
  const cCtx = cCanvas.getContext('2d')!;
  cCtx.fillStyle = '#736a5d';
  cCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const v = rng() > 0.5 ? 'rgba(235, 224, 206, 0.08)' : 'rgba(24, 19, 15, 0.11)';
    cCtx.fillStyle = v;
    cCtx.fillRect(rng() * 256, rng() * 256, 2 + rng() * 4, 2 + rng() * 4);
  }
  // Vertical weathering & rust streaks
  for (let i = 0; i < 24; i++) {
    const sx = rng() * 256;
    const len = 36 + rng() * 140;
    const sg = cCtx.createLinearGradient(sx, 0, sx, len);
    sg.addColorStop(0, rng() > 0.45 ? 'rgba(34, 26, 20, 0.28)' : 'rgba(116, 62, 28, 0.26)');
    sg.addColorStop(1, 'rgba(34, 26, 20, 0)');
    cCtx.fillStyle = sg;
    cCtx.fillRect(sx, 0, 3 + rng() * 8, len);
  }
  // Heavy panel seams & tie-rod bolt recesses
  cCtx.strokeStyle = 'rgba(26, 20, 16, 0.58)';
  cCtx.lineWidth = 4;
  cCtx.strokeRect(4, 4, 248, 248);
  cCtx.lineWidth = 2;
  cCtx.beginPath();
  cCtx.moveTo(0, 128); cCtx.lineTo(256, 128);
  cCtx.moveTo(128, 0); cCtx.lineTo(128, 256);
  cCtx.stroke();
  cCtx.fillStyle = 'rgba(22,18,14,0.68)';
  [[24, 24], [104, 24], [152, 24], [232, 24], [24, 232], [104, 232], [152, 232], [232, 232]].forEach(([px, py]) => {
    cCtx.beginPath();
    cCtx.arc(px, py, 3.5, 0, Math.PI * 2);
    cCtx.fill();
  });

  const cbCanvas = document.createElement('canvas');
  cbCanvas.width = 256;
  cbCanvas.height = 256;
  const cbCtx = cbCanvas.getContext('2d')!;
  cbCtx.fillStyle = '#828282';
  cbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2800; i++) {
    const g = Math.floor(64 + rng() * 128);
    cbCtx.fillStyle = `rgb(${g},${g},${g})`;
    cbCtx.fillRect(rng() * 256, rng() * 256, 3, 3);
  }
  cbCtx.strokeStyle = '#222222';
  cbCtx.lineWidth = 5;
  cbCtx.strokeRect(4, 4, 248, 248);
  cbCtx.lineWidth = 3;
  cbCtx.beginPath();
  cbCtx.moveTo(0, 128); cbCtx.lineTo(256, 128);
  cbCtx.moveTo(128, 0); cbCtx.lineTo(128, 256);
  cbCtx.stroke();

  // 3. Weathered Industrial Hazard Chevron Stripe (scuffed & chipped)
  const hCanvas = document.createElement('canvas');
  hCanvas.width = 256;
  hCanvas.height = 64;
  const hCtx = hCanvas.getContext('2d')!;
  hCtx.fillStyle = '#d99326';
  hCtx.fillRect(0, 0, 256, 64);
  hCtx.fillStyle = '#1f1c18';
  for (let x = -64; x < 320; x += 44) {
    hCtx.beginPath();
    hCtx.moveTo(x, 0);
    hCtx.lineTo(x + 22, 0);
    hCtx.lineTo(x - 10, 64);
    hCtx.lineTo(x - 32, 64);
    hCtx.closePath();
    hCtx.fill();
  }
  for (let i = 0; i < 550; i++) {
    hCtx.fillStyle = rng() > 0.5 ? 'rgba(180,152,116,0.22)' : 'rgba(20,16,12,0.3)';
    hCtx.fillRect(rng() * 256, rng() * 64, 2 + rng() * 6, 1 + rng() * 3);
  }

  // 4. Fractal Blast Scorch Crater Decal (plasma / fuel / boss mortar)
  const sCanvas = document.createElement('canvas');
  sCanvas.width = 256;
  sCanvas.height = 256;
  const sCtx = sCanvas.getContext('2d')!;
  const grad = sCtx.createRadialGradient(128, 128, 8, 128, 128, 122);
  grad.addColorStop(0, 'rgba(8, 6, 5, 0.96)');
  grad.addColorStop(0.32, 'rgba(22, 16, 12, 0.85)');
  grad.addColorStop(0.68, 'rgba(42, 30, 20, 0.42)');
  grad.addColorStop(1, 'rgba(42, 30, 20, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 256, 256);
  const craterCracks = generateFractalCracks(128, 128, 112, 1.2, 7721, 3);
  sCtx.lineCap = 'round';
  for (const seg of craterCracks) {
    sCtx.strokeStyle = `rgba(10, 8, 6, ${0.5 + seg.heat * 0.4})`;
    sCtx.lineWidth = seg.width * 1.4;
    sCtx.beginPath();
    sCtx.moveTo(seg.x1, seg.y1);
    sCtx.lineTo(seg.x2, seg.y2);
    sCtx.stroke();
    if (seg.depth === 3 || seg.heat > 0.72) {
      sCtx.strokeStyle = `rgba(255, 136, 36, ${seg.heat * 0.48})`;
      sCtx.lineWidth = Math.max(0.9, seg.width * 0.48);
      sCtx.beginPath();
      sCtx.moveTo(seg.x1, seg.y1);
      sCtx.lineTo(seg.x2, seg.y2);
      sCtx.stroke();
    }
  }

  // 5. Cryo Frost Fractal Crystal Decal
  const fCanvas = document.createElement('canvas');
  fCanvas.width = 256;
  fCanvas.height = 256;
  const fCtx = fCanvas.getContext('2d')!;
  const fGrad = fCtx.createRadialGradient(128, 128, 6, 128, 128, 118);
  fGrad.addColorStop(0, 'rgba(186, 238, 255, 0.85)');
  fGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.42)');
  fGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  fCtx.fillStyle = fGrad;
  fCtx.fillRect(0, 0, 256, 256);
  const frostCracks = generateFractalCracks(128, 128, 110, 1.25, 3319, 3);
  for (const seg of frostCracks) {
    fCtx.strokeStyle = `rgba(224, 247, 255, ${0.5 + seg.heat * 0.4})`;
    fCtx.lineWidth = seg.width * 0.9;
    fCtx.beginPath();
    fCtx.moveTo(seg.x1, seg.y1);
    fCtx.lineTo(seg.x2, seg.y2);
    fCtx.stroke();
  }

  // 6. Volumetric Multi-Puff Smoke Cloud Sprite
  const smCanvas = document.createElement('canvas');
  smCanvas.width = 128;
  smCanvas.height = 128;
  const smCtx = smCanvas.getContext('2d')!;
  const puffs = [
    [64, 64, 34, 0.55],
    [48, 56, 26, 0.42],
    [82, 58, 25, 0.4],
    [56, 78, 27, 0.38],
    [76, 76, 24, 0.36],
    [64, 42, 22, 0.35],
  ];
  for (const [px, py, rad, alpha] of puffs) {
    const g = smCtx.createRadialGradient(px, py, 2, px, py, rad * 1.45);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(0.55, `rgba(225,218,210,${alpha * 0.55})`);
    g.addColorStop(1, 'rgba(225,218,210,0)');
    smCtx.fillStyle = g;
    smCtx.beginPath();
    smCtx.arc(px, py, rad * 1.45, 0, Math.PI * 2);
    smCtx.fill();
  }

  // 7. Blazing Fireball / Muzzle Flame Cloud Sprite
  const frCanvas = document.createElement('canvas');
  frCanvas.width = 128;
  frCanvas.height = 128;
  const frCtx = frCanvas.getContext('2d')!;
  const fgOuter = frCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  fgOuter.addColorStop(0, 'rgba(255, 252, 220, 1.0)');
  fgOuter.addColorStop(0.28, 'rgba(255, 198, 72, 0.94)');
  fgOuter.addColorStop(0.6, 'rgba(240, 88, 22, 0.62)');
  fgOuter.addColorStop(1, 'rgba(120, 22, 8, 0)');
  frCtx.fillStyle = fgOuter;
  frCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + rng() * 0.3;
    const fx = 64 + Math.cos(ang) * (16 + rng() * 14);
    const fy = 64 + Math.sin(ang) * (16 + rng() * 14);
    const fg = frCtx.createRadialGradient(fx, fy, 1, fx, fy, 18 + rng() * 10);
    fg.addColorStop(0, 'rgba(255, 240, 175, 0.65)');
    fg.addColorStop(1, 'rgba(245, 92, 18, 0)');
    frCtx.fillStyle = fg;
    frCtx.beginPath();
    frCtx.arc(fx, fy, 28, 0, Math.PI * 2);
    frCtx.fill();
  }

  // 8. PBR Armor Panel Bump + Roughness Maps (inspired by Titan armor spec sheet)
  const mbCanvas = document.createElement('canvas');
  mbCanvas.width = 256;
  mbCanvas.height = 256;
  const mbCtx = mbCanvas.getContext('2d')!;
  mbCtx.fillStyle = '#808080';
  mbCtx.fillRect(0, 0, 256, 256);
  mbCtx.strokeStyle = '#363636';
  mbCtx.lineWidth = 4;
  mbCtx.strokeRect(4, 4, 248, 248);
  mbCtx.lineWidth = 2;
  mbCtx.beginPath();
  mbCtx.moveTo(0, 128); mbCtx.lineTo(256, 128);
  mbCtx.moveTo(128, 0); mbCtx.lineTo(128, 256);
  mbCtx.stroke();
  // Rivets & surface scratches
  for (let i = 0; i < 12; i++) {
    mbCtx.fillStyle = '#b4b4b4';
    mbCtx.beginPath();
    mbCtx.arc(16 + (i % 4) * 74, 16 + Math.floor(i / 4) * 108, 3, 0, Math.PI * 2);
    mbCtx.fill();
  }
  for (let i = 0; i < 140; i++) {
    const sx = rng() * 256;
    const sy = rng() * 256;
    mbCtx.strokeStyle = rng() > 0.5 ? '#5c5c5c' : '#9c9c9c';
    mbCtx.lineWidth = 1;
    mbCtx.beginPath();
    mbCtx.moveTo(sx, sy);
    mbCtx.lineTo(sx + (rng() - 0.5) * 26, sy + (rng() - 0.5) * 26);
    mbCtx.stroke();
  }

  const mrCanvas = document.createElement('canvas');
  mrCanvas.width = 256;
  mrCanvas.height = 256;
  const mrCtx = mrCanvas.getContext('2d')!;
  mrCtx.fillStyle = '#9a9a9a'; // matte dusty paint base
  mrCtx.fillRect(0, 0, 256, 256);
  // Chipped bare-steel edge wear (darker = shinier metal)
  mrCtx.strokeStyle = '#383838';
  mrCtx.lineWidth = 7;
  mrCtx.strokeRect(4, 4, 248, 248);
  for (let i = 0; i < 420; i++) {
    const g = rng() > 0.65 ? Math.floor(42 + rng() * 48) : Math.floor(140 + rng() * 80);
    mrCtx.fillStyle = `rgb(${g},${g},${g})`;
    mrCtx.fillRect(rng() * 256, rng() * 256, 2 + rng() * 8, 2 + rng() * 6);
  }

  // 9. Contact Shadow Disc
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 128;
  shCanvas.height = 128;
  const shCtx = shCanvas.getContext('2d')!;
  const shGrad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  shGrad.addColorStop(0, 'rgba(18, 12, 8, 0.72)');
  shGrad.addColorStop(0.55, 'rgba(18, 12, 8, 0.34)');
  shGrad.addColorStop(1, 'rgba(18, 12, 8, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);

  const terrainAlbedo = configureColorTex(tCanvas, 24, 24, maxAniso);
  const terrainBump = configureLinearTex(tbCanvas, 24, 24, maxAniso);
  const concreteAlbedo = configureColorTex(cCanvas, 1, 1, maxAniso);
  const concreteBump = configureLinearTex(cbCanvas, 1, 1, maxAniso);
  const hazardStripe = configureColorTex(hCanvas, 2, 1, maxAniso);
  const metalBump = configureLinearTex(mbCanvas, 1, 1, maxAniso);
  const metalRoughness = configureLinearTex(mrCanvas, 1, 1, maxAniso);

  const scorchDecal = new THREE.CanvasTexture(sCanvas);
  scorchDecal.colorSpace = THREE.SRGBColorSpace;

  const cryoDecal = new THREE.CanvasTexture(fCanvas);
  cryoDecal.colorSpace = THREE.SRGBColorSpace;

  const smokeSprite = new THREE.CanvasTexture(smCanvas);
  smokeSprite.colorSpace = THREE.SRGBColorSpace;

  const fireSprite = new THREE.CanvasTexture(frCanvas);
  fireSprite.colorSpace = THREE.SRGBColorSpace;

  const contactShadow = new THREE.CanvasTexture(shCanvas);

  return {
    terrainAlbedo,
    terrainBump,
    concreteAlbedo,
    concreteBump,
    hazardStripe,
    scorchDecal,
    cryoDecal,
    smokeSprite,
    fireSprite,
    metalBump,
    metalRoughness,
    contactShadow,
    dispose: () => {
      terrainAlbedo.dispose();
      terrainBump.dispose();
      concreteAlbedo.dispose();
      concreteBump.dispose();
      hazardStripe.dispose();
      scorchDecal.dispose();
      cryoDecal.dispose();
      smokeSprite.dispose();
      fireSprite.dispose();
      metalBump.dispose();
      metalRoughness.dispose();
      contactShadow.dispose();
    },
  };
}

/**
 * Generates or updates a progressive fractal crack CanvasTexture on a destructible cover block
 * or armor panel so repeated hits visibly branch and glow with thermal stress.
 */
export function drawFractalCrackSurface(
  canvas: HTMLCanvasElement,
  tier: DamageTier,
  seed: number,
  moltenColor = '#ff7b24',
): void {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  if (tier === 'intact') return;

  const count = tier === 'hairline' ? 1 : tier === 'fractured' ? 2 : 3;
  const energy = tier === 'hairline' ? 0.6 : tier === 'fractured' ? 0.95 : 1.32;
  const depth = tier === 'hairline' ? 2 : 3;

  const rng = mulberry32(seed);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < count; i++) {
    const ox = w * (0.28 + rng() * 0.44);
    const oy = h * (0.28 + rng() * 0.44);
    const radius = w * (0.36 + i * 0.14);
    const segs = generateFractalCracks(ox, oy, radius, energy, seed + i * 57, depth);

    // Subtle impact scorch halo
    const g = ctx.createRadialGradient(ox, oy, 2, ox, oy, radius * 0.45);
    g.addColorStop(0, 'rgba(16, 12, 10, 0.72)');
    g.addColorStop(1, 'rgba(16, 12, 10, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Dark recessed fissure
    for (const seg of segs) {
      ctx.strokeStyle = 'rgba(14, 11, 9, 0.92)';
      ctx.lineWidth = seg.width * (tier === 'critical' ? 2.1 : 1.5);
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();
    }

    // Glowing thermal stress seam in deeper damage tiers
    if (tier === 'fractured' || tier === 'critical') {
      ctx.strokeStyle = moltenColor;
      ctx.globalAlpha = tier === 'critical' ? 0.85 : 0.42;
      for (const seg of segs) {
        if (seg.width >= 1.25) {
          ctx.lineWidth = Math.max(0.9, seg.width * 0.65);
          ctx.beginPath();
          ctx.moveTo(seg.x1, seg.y1);
          ctx.lineTo(seg.x2, seg.y2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }
  }
}
