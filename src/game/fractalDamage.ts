import type { CrackSegment, DamageTier, ShardPoly } from './types';

/**
 * Fast deterministic PRNG (Mulberry32) so fractal damage networks stay coherent per hit.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Classifies an entity's structural fracture state from remaining HP ratio.
 */
export function classifyDamageTier(hp: number, maxHp: number): DamageTier {
  if (maxHp <= 0 || hp <= 0) return 'shattered';
  const ratio = hp / maxHp;
  if (ratio > 0.8) return 'intact';
  if (ratio > 0.55) return 'hairline';
  if (ratio > 0.3) return 'fractured';
  return 'critical';
}

/**
 * Recursive midpoint-displacement fractal crack web generator.
 * Radiates jagged primary fault lines from (originX, originY), recursively splitting
 * segments with perpendicular displacement and spawning secondary/tertiary branches.
 */
export function generateFractalCracks(
  originX: number,
  originY: number,
  radius: number,
  energy: number,
  seed: number,
  maxDepth = 3,
): CrackSegment[] {
  const rng = mulberry32(seed);
  const segments: CrackSegment[] = [];
  const normEnergy = Math.max(0.25, Math.min(1.5, energy));
  const numRoots = Math.max(4, Math.min(10, Math.round(4 + normEnergy * 4)));

  function subdivide(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    depth: number,
    width: number,
    heat: number,
  ) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);

    if (depth <= 0 || len < radius * 0.06) {
      segments.push({ x1, y1, x2, y2, width, depth, heat });
      return;
    }

    // Perpendicular jitter proportional to segment length
    const nx = -dy / (len || 1);
    const ny = dx / (len || 1);
    const jitter = (rng() - 0.5) * len * 0.36;
    const mx = (x1 + x2) * 0.5 + nx * jitter;
    const my = (y1 + y2) * 0.5 + ny * jitter;

    subdivide(x1, y1, mx, my, depth - 1, width, heat);
    subdivide(mx, my, x2, y2, depth - 1, width * 0.84, heat * 0.92);

    // Recursive fractal bifurcation branch
    const branchProb = depth >= 2 ? 0.62 : 0.35;
    if (rng() < branchProb && normEnergy > 0.35) {
      const baseAngle = Math.atan2(dy, dx);
      const forkSign = rng() > 0.5 ? 1 : -1;
      const forkAngle = baseAngle + forkSign * (0.48 + rng() * 0.58);
      const forkLen = len * (0.38 + rng() * 0.34);
      const bx = mx + Math.cos(forkAngle) * forkLen;
      const by = my + Math.sin(forkAngle) * forkLen;
      subdivide(mx, my, bx, by, depth - 1, width * 0.62, heat * 0.78);
    }
  }

  for (let i = 0; i < numRoots; i++) {
    const baseAngle = (i / numRoots) * Math.PI * 2 + (rng() - 0.5) * 0.55;
    const rayLen = radius * (0.45 + rng() * 0.62) * Math.min(1.25, normEnergy);
    const ex = originX + Math.cos(baseAngle) * rayLen;
    const ey = originY + Math.sin(baseAngle) * rayLen;
    const startWidth = Math.max(1.2, 2.8 * normEnergy);
    subdivide(originX, originY, ex, ey, maxDepth, startWidth, Math.min(1, normEnergy));
  }

  return segments;
}

/**
 * Clips a convex polygon against a half-plane defined by line point P and normal N.
 * Keeps points where (pt - P) . N >= 0.
 */
function clipPolygonHalfPlane(
  poly: Array<{ x: number; y: number }>,
  px: number,
  py: number,
  nx: number,
  ny: number,
): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  if (poly.length === 0) return out;

  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = (a.x - px) * nx + (a.y - py) * ny;
    const db = (b.x - px) * nx + (b.y - py) * ny;
    if (da >= 0) {
      out.push(a);
      if (db < 0) {
        const t = da / (da - db || 0.0001);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    } else if (db >= 0) {
      const t = da / (da - db || 0.0001);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

function polygonCentroidAndArea(poly: Array<{ x: number; y: number }>): {
  cx: number;
  cy: number;
  area: number;
} {
  let area2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const cross = a.x * b.y - b.x * a.y;
    area2 += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  const area = Math.abs(area2) * 0.5;
  if (area < 0.00001) {
    const avgX = poly.reduce((s, p) => s + p.x, 0) / (poly.length || 1);
    const avgY = poly.reduce((s, p) => s + p.y, 0) / (poly.length || 1);
    return { cx: avgX, cy: avgY, area: 0 };
  }
  return { cx: cx / (3 * area2), cy: cy / (3 * area2), area };
}

/**
 * Recursive fault-line fracture shard generator.
 * Recursively splits a rectangular face into jagged shard polygons for 3D debris spawning.
 */
export function generateFractalShards(
  width: number,
  height: number,
  depth: number,
  seed: number,
): ShardPoly[] {
  const rng = mulberry32(seed);
  const hw = width * 0.5;
  const hh = height * 0.5;
  const basePoly = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ];

  const leaves: Array<Array<{ x: number; y: number }>> = [];

  function split(poly: Array<{ x: number; y: number }>, d: number) {
    const info = polygonCentroidAndArea(poly);
    if (d <= 0 || poly.length < 3 || info.area < width * height * 0.04) {
      if (poly.length >= 3) leaves.push(poly);
      return;
    }

    // Random tilted fault line passing near centroid
    const angle = rng() * Math.PI;
    const nx = Math.cos(angle);
    const ny = Math.sin(angle);
    const offset = (rng() - 0.5) * Math.min(width, height) * 0.16;
    const px = info.cx + nx * offset;
    const py = info.cy + ny * offset;

    const p1 = clipPolygonHalfPlane(poly, px, py, nx, ny);
    const p2 = clipPolygonHalfPlane(poly, px, py, -nx, -ny);

    if (p1.length >= 3 && p2.length >= 3) {
      split(p1, d - 1);
      split(p2, d - 1);
    } else {
      leaves.push(poly);
    }
  }

  split(basePoly, depth);

  return leaves.map((points, i) => {
    const { cx, cy, area } = polygonCentroidAndArea(points);
    // Re-center polygon around its centroid for clean spinning physics
    const centered = points.map((p) => ({ x: p.x - cx, y: p.y - cy }));
    return { points: centered, cx, cy, area, seed: seed + i * 131 };
  });
}

/**
 * Generates SVG path commands for progressive 1st-person cockpit canopy fractal cracks.
 * ViewBox is 1600x900 matching the diegetic cockpit bezel.
 */
export function generateCockpitCanopyCracks(
  hpPct: number,
  seed = 4042,
): Array<{ d: string; width: number; opacity: number }> {
  if (hpPct > 74) return [];

  const anchors = [
    { x: 145, y: 185, energy: 0.9, depth: 3 },   // Appears < 74%
    { x: 1455, y: 245, energy: 1.05, depth: 3 }, // Appears < 50%
    { x: 250, y: 745, energy: 1.2, depth: 3 },   // Appears < 30%
    { x: 1320, y: 720, energy: 1.25, depth: 3 }, // Appears < 18%
  ];

  const thresholdCounts = hpPct <= 18 ? 4 : hpPct <= 30 ? 3 : hpPct <= 50 ? 2 : 1;
  const out: Array<{ d: string; width: number; opacity: number }> = [];

  for (let i = 0; i < thresholdCounts; i++) {
    const a = anchors[i];
    const segs = generateFractalCracks(a.x, a.y, 260 + i * 35, a.energy, seed + i * 97, a.depth);
    // Group segments by approximate width bucket into crisp SVG paths
    const thick: string[] = [];
    const thin: string[] = [];
    for (const s of segs) {
      const cmd = `M${s.x1.toFixed(1)},${s.y1.toFixed(1)} L${s.x2.toFixed(1)},${s.y2.toFixed(1)}`;
      if (s.width >= 1.9) thick.push(cmd);
      else thin.push(cmd);
    }
    if (thick.length) {
      out.push({ d: thick.join(' '), width: 2.1, opacity: 0.72 });
    }
    if (thin.length) {
      out.push({ d: thin.join(' '), width: 1.05, opacity: 0.52 });
    }
  }
  return out;
}
