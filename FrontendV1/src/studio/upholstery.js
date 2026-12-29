import * as T from 'three';

const { PI, abs, cos, sin, sqrt, pow, min, max } = Math;
const clamp = (x) => max(0, min(x, 1));
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const cell = (t) => abs(sin(PI * t));

// All positions in metres. The stitch valleys follow grid edges (including both
// diagonals) so the relief survives changes of light direction and grazing views.
export function quiltGeometry(w, l, pattern) {
  const diagonal = pattern === 'diamond';
  const pitch = diagonal ? 0.32 : 0.202;
  const cellsX = T.MathUtils.clamp(Math.round(w / pitch), 2, 14);
  const cellsZ = T.MathUtils.clamp(Math.round(l / pitch), 2, 16);
  const segments = diagonal ? 20 : 14;
  const nx = segments * cellsX,
    nz = segments * cellsZ;
  const positions = [],
    uv = [],
    stitches = [],
    colors = [],
    faces = [];
  const halfX = w * 0.5,
    halfZ = l * 0.5;
  // A softened radius in plan view matching the GLB's rounded perimeter.
  const rx = (0.073 * w) / 1.5,
    rz = (0.073 * l) / 2;
  for (let row = 0; row <= nz; row++) {
    for (let col = 0; col <= nx; col++) {
      const u = col / segments,
        v = row / segments;
      const x = (col / nx) * 2 - 1,
        z = (row / nz) * 2 - 1;
      const a = abs(x) * halfX,
        b = abs(z) * halfZ;
      const dx = (a - halfX + rx) / rx,
        dz = (b - halfZ + rz) / rz;
      let X = x * halfX,
        Z = z * halfZ;
      if (dx > 0 && dz > 0) {
        X = Math.sign(x) * (halfX - rx + rx * dx * sqrt(1 - dz * dz * 0.5));
        Z = Math.sign(z) * (halfZ - rz + rz * dz * sqrt(1 - dx * dx * 0.5));
      }
      const edge = min(halfX - a, halfZ - b);
      const s = diagonal ? u + v : u;
      const t = diagonal ? v - u : pattern === 'wave' ? v + 0.19 * sin(u * PI * 1.5) : v;
      const cx = pattern === 'wave' || pattern === 'channel' ? 1 : cell(s);
      const cy = cell(t);
      const radial = min(cx, cy);
      const seam = 1 - smooth(radial / 0.32);
      const pinch = (1 - smooth(cx / 0.62)) * (1 - smooth(cy / 0.62));
      const crown = pow(cx * cy, 0.32);
      const tension = 0.0016 * sin(X * 19 + Z * 26) * sin(Z * 16);
      const roll = smooth(edge / 0.036);
      const relief =
        pattern === 'plain' ? 0.005 : 0.003 + 0.022 * crown - 0.003 * pinch + tension * crown;
      const y =
        0.0138 +
        relief * roll -
        0.005 * (1 - smooth(edge / 0.017)) +
        0.004 * sin(PI * smooth(edge / 0.035));
      const occlusion =
        pattern === 'plain' ? 1 : 1 - (0.44 * seam + 0.28 * pinch + 0.045 * (1 - crown)) * roll;
      positions.push(X, y, Z);
      uv.push(X + halfX, Z + halfZ);
      stitches.push(pattern === 'wave' || pattern === 'channel' ? 0.5 : s, t);
      colors.push(occlusion, occlusion, occlusion);
      if (row && col) {
        const i = row * (nx + 1) + col,
          j = i - nx - 1;
        // Align the triangle diagonal with a trough when it crosses the quad.
        if (diagonal && (row + col - 1) % segments === 0) faces.push(j - 1, i - 1, j, j, i - 1, i);
        else faces.push(j - 1, i - 1, i, j - 1, i, j);
      }
    }
  }
  const g = new T.BufferGeometry();
  for (const [key, data, n] of [
    ['position', positions, 3],
    ['uv', uv, 2],
    ['uv1', stitches, 2],
    ['color', colors, 3],
  ])
    g.setAttribute(key, new T.Float32BufferAttribute(data, n));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

// Twin stitch tracks follow the relief, independently of the customer's textile.
export function stitchMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 2; k++) {
    ctx.fillStyle = '#6c5949';
    ctx.fillRect(0, 0, 256, 1);
    ctx.fillRect(0, 255, 256, 1);
    ctx.fillStyle = '#a59884';
    for (let i = 0; i < 256; i += 8) {
      ctx.fillRect(i, 3, 5, 1.3);
      ctx.fillRect(i, 252, 5, 1.3);
    }
    ctx.translate(256, 0);
    ctx.rotate(PI / 2);
  }
  const t = new T.CanvasTexture(canvas);
  t.channel = 1;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// Sample short corner arcs directly rather than spacing longitudinal segments
// uniformly along a long tube (which tends to cut through the corners).
export function weltGeometry(w, l, radius, offset) {
  const ring = [],
    positions = [],
    tex = [],
    faces = [];
  const segments = 10;
  let length = 0;
  for (let k = 0; k <= 4; k++) {
    for (let j = 0; j <= (k === 4 ? 0 : 16); j++) {
      const a = ((k + j / 16) * PI) / 2;
      const sx = cos(a),
        sz = sin(a);
      const x = (((k === 0 || k >= 3 ? 1 : -1) * 0.677 + 0.073 * sx) * w) / 1.5 + sx * offset;
      const z = (((k < 2 || k === 4 ? 1 : -1) * 0.927 + 0.073 * sz) * l) / 2 + sz * offset;
      const prev = ring.at(-1);
      if (prev) length += Math.hypot(x - prev.x, z - prev.z);
      ring.push({ x, z, sx, sz });
      for (let n = 0; n <= segments; n++) {
        const theta = (n * 2 * PI) / segments;
        const i = positions.length / 3,
          b = i - segments - 1;
        positions.push(x + sx * radius * cos(theta), radius * sin(theta), z + sz * radius * cos(theta));
        tex.push(length, n / segments);
        if (n && prev) faces.push(b - 1, b, i - 1, b, i, i - 1);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(tex, 2));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}
