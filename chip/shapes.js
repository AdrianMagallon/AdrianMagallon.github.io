// The shapes the particles can build.
//
// To add one, write a function that returns a random point on the shape as
// [x, y, z, brightness] and list it in SHAPES. Keep x within about ±1.9 and
// y within about ±1.3 to fill the screen; brightness goes from 0 to 1.
// Points must be random rather than in order, because slower devices draw
// only the first part of the list.

const { PI, sin, cos, sqrt, abs, sign, floor, min, max, random } = Math;
const TAU = PI * 2;

const between = (a, b) => a + (b - a) * random();
const pick = (list) => list[floor(random() * list.length)];

// Repeatable random numbers, for shapes whose layout should be the same on
// every visit.
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rotateX([x, y, z, b], angle) {
  const c = cos(angle), s = sin(angle);
  return [x, y * c - z * s, y * s + z * c, b];
}
function rotateZ([x, y, z, b], angle) {
  const c = cos(angle), s = sin(angle);
  return [x * c - y * s, x * s + y * c, z, b];
}

// Chooses one of [weight, function] pairs, so each part of a shape gets a
// set share of the particles.
function mixture(parts) {
  const total = parts.reduce((sum, [weight]) => sum + weight, 0);
  return () => {
    let r = random() * total;
    for (const [weight, sample] of parts) {
      r -= weight;
      if (r <= 0) return sample();
    }
    return parts[parts.length - 1][1]();
  };
}

// Random point on a set of line segments [x1, y1, z1, x2, y2, z2], spread
// evenly by length. `width` thickens the lines within the flat x/y plane.
function onSegments(segments, width) {
  const ends = [];
  let total = 0;
  for (const [x1, y1, z1, x2, y2, z2] of segments) {
    total += Math.hypot(x2 - x1, y2 - y1, z2 - z1);
    ends.push(total);
  }
  return () => {
    const r = random() * total;
    let low = 0, high = ends.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (ends[middle] < r) low = middle + 1; else high = middle;
    }
    const [x1, y1, z1, x2, y2, z2] = segments[low];
    const t = random();
    const length = Math.hypot(x2 - x1, y2 - y1) || 1;
    const side = between(-width, width);
    return [
      x1 + (x2 - x1) * t - ((y2 - y1) / length) * side,
      y1 + (y2 - y1) * t + ((x2 - x1) / length) * side,
      z1 + (z2 - z1) * t
    ];
  };
}

function boxEdges(hx, hy, z0, z1) {
  const corners = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]];
  return corners.flatMap(([x, y], i) => {
    const [nx, ny] = corners[(i + 1) % 4];
    return [
      [x, y, z0, nx, ny, z0],
      [x, y, z1, nx, ny, z1],
      [x, y, z0, x, y, z1]
    ];
  });
}

// ---------- microchip ----------

function chip() {
  const rand = seeded(7);
  const BODY = 0.8, DIE = 0.36, TOP = 0.09, DIE_TOP = 0.17, BOARD = -0.13;
  const PINS = 14;

  // Everything is laid out for the right-hand side, then turned to the
  // other three.
  const pins = [], traces = [], wires = [], vias = [];
  for (let side = 0; side < 4; side++) {
    const turn = ([x, y, z]) => rotateZ([x, y, z], (side * PI) / 2).slice(0, 3);
    const line = (list, a, b) => list.push([...turn(a), ...turn(b)]);

    for (let i = 0; i < PINS; i++) {
      const y = ((i + 0.5) / PINS - 0.5) * 1.42;

      // Pin: out of the body, down, and flat onto the board.
      line(pins, [BODY, y, 0], [BODY + 0.08, y, 0]);
      line(pins, [BODY + 0.08, y, 0], [BODY + 0.11, y, BOARD]);
      line(pins, [BODY + 0.11, y, BOARD], [BODY + 0.23, y, BOARD]);

      // Fine wire from the die to the pin.
      line(wires, [DIE, y * 0.46, DIE_TOP], [BODY - 0.06, y, TOP]);

      // Trace: straight, a 45 degree jog, straight again, ending in a via.
      const spread = y * 0.75;
      const jog = BODY + 0.3;
      const jogEnd = jog + abs(spread);
      const end = max(jogEnd + 0.05, between2(1.4, 1.95, rand));
      line(traces, [BODY + 0.23, y, BOARD], [jog, y, BOARD]);
      line(traces, [jog, y, BOARD], [jogEnd, y + spread, BOARD]);
      line(traces, [jogEnd, y + spread, BOARD], [end, y + spread, BOARD]);
      vias.push(turn([end + 0.035, y + spread, BOARD]));
    }
  }

  // Circuit blocks on the die.
  const circuits = [];
  const split = (x0, y0, x1, y1, depth) => {
    if (depth === 0) {
      const g = 0.012;
      circuits.push(
        [x0 + g, y0 + g, DIE_TOP, x1 - g, y0 + g, DIE_TOP],
        [x1 - g, y0 + g, DIE_TOP, x1 - g, y1 - g, DIE_TOP],
        [x1 - g, y1 - g, DIE_TOP, x0 + g, y1 - g, DIE_TOP],
        [x0 + g, y1 - g, DIE_TOP, x0 + g, y0 + g, DIE_TOP]
      );
      return;
    }
    const cut = between2(0.35, 0.65, rand);
    if (x1 - x0 > y1 - y0) {
      const x = x0 + (x1 - x0) * cut;
      split(x0, y0, x, y1, depth - 1);
      split(x, y0, x1, y1, depth - 1);
    } else {
      const y = y0 + (y1 - y0) * cut;
      split(x0, y0, x1, y, depth - 1);
      split(x0, y, x1, y1, depth - 1);
    }
  };
  split(-DIE + 0.03, -DIE + 0.03, DIE - 0.03, DIE - 0.03, 5);

  const lit = (sample, low, high = low) => () => {
    const [x, y, z] = sample();
    return [x, y, z, between(low, high)];
  };

  const sample = mixture([
    // Body: a faint top, visible sides and crisp edges.
    [14, () => [between(-BODY, BODY), between(-BODY, BODY), TOP, 0.22]],
    [5, () => {
      const [x, y] = rotateZ([BODY, between(-BODY, BODY), 0, 0], (floor(random() * 4) * PI) / 2);
      return [x, y, between(-TOP, TOP), 0.35];
    }],
    [9, lit(onSegments(boxEdges(BODY, BODY, -TOP, TOP), 0.004), 0.95)],
    // Pin 1 marker.
    [0.7, () => {
      const a = random() * TAU, r = 0.045 * sqrt(random());
      return [-0.66 + r * cos(a), 0.66 + r * sin(a), TOP, 0.9];
    }],
    // Die.
    [7, () => [between(-DIE, DIE), between(-DIE, DIE), DIE_TOP, 0.4]],
    [5, lit(onSegments(boxEdges(DIE, DIE, TOP, DIE_TOP), 0.004), 1)],
    [8, lit(onSegments(circuits, 0.003), 0.7, 1)],
    [6, lit(onSegments(wires, 0.002), 0.45)],
    // Pins, traces and vias.
    [17, lit(onSegments(pins, 0.024), 0.75, 1)],
    [21, lit(onSegments(traces, 0.007), 0.45, 0.8)],
    [7, () => {
      const [x, y, z] = pick(vias);
      const a = random() * TAU, r = between(0.024, 0.038);
      return [x + r * cos(a), y + r * sin(a), z, 1];
    }]
  ]);

  // Turned and leaned back so its thickness shows.
  // Raised a little, because the near side takes up more of the screen.
  return () => {
    const [x, y, z, brightness] = rotateX(rotateZ(sample(), 0.5), -0.82);
    return [x, y + 0.12, z, brightness];
  };
}

function between2(a, b, rand) {
  return a + (b - a) * rand();
}

// ---------- the other built-in shapes ----------

function lotus() {
  // Rings of petals, from the flat outer ones to the upright centre:
  // [petals, length, half width, how far open, share of particles]
  const rings = [
    [10, 1.65, 0.4, 1.3, 30],
    [9, 1.5, 0.38, 0.98, 27],
    [8, 1.3, 0.34, 0.66, 22],
    [6, 1.05, 0.27, 0.36, 14]
  ];
  const petals = rings.map(([count, length, width, open, share], ring) => [share, () => {
    const edge = random() < 0.22;
    const u = sqrt(random());
    const v = edge ? sign(random() - 0.5) * between(0.96, 1) : between(-1, 1);
    // Narrow at the base, widest past the middle, pointed at the tip.
    const half = width * sin(PI * u ** 1.25) ** 0.8;
    const lean = open * (1 - 0.35 * u * u); // tips curl back up
    const r = 0.1 + length * u * sin(lean) - 0.22 * v * v * half;
    const y = length * u * cos(lean) + 0.45 * v * v * half;
    const angle = ((floor(random() * count) + ring * 0.5) / count) * TAU;
    const x = v * half;
    const brightness = edge ? 1 : 0.2 + 0.5 * u * u + (abs(v) < 0.03 ? 0.4 : 0);
    return [r * cos(angle) - x * sin(angle), y - 0.55, r * sin(angle) + x * cos(angle), brightness];
  }]);
  const sample = mixture([...petals, [4, () => {
    const a = random() * TAU, r = 0.16 * sqrt(random());
    return [r * cos(a), between(-0.5, -0.2), r * sin(a), 1];
  }]]);
  return () => rotateX(sample(), 0.42);
}

function sphere() {
  return () => {
    const y = between(-1, 1), a = random() * TAU, r = sqrt(1 - y * y);
    return [1.2 * r * cos(a), 1.2 * y, 1.2 * r * sin(a), between(0.35, 0.9)];
  };
}

function cube() {
  const H = 0.8;
  const edge = onSegments(boxEdges(H, H, -H, H), 0.006);
  return () => {
    let p;
    if (random() < 0.3) {
      const [x, y, z] = edge();
      p = [x, y, z, 1];
    } else {
      p = [between(-H, H), between(-H, H), between(-H, H), 0.4];
      p[floor(random() * 3)] = random() < 0.5 ? -H : H;
    }
    const [x, y, z, b] = p, c = cos(0.6), s = sin(0.6);
    return rotateX([x * c + z * s, y, z * c - x * s, b], 0.5);
  };
}

function tree() {
  const rand = seeded(11);
  const branches = [], tips = [];
  const grow = (x, y, z, lean, turn, length, depth) => {
    const nx = x + length * sin(lean) * cos(turn);
    const ny = y + length * cos(lean);
    const nz = z + length * sin(lean) * sin(turn);
    const width = 0.003 + 0.0016 * depth * depth;
    // Each branch gets particles in proportion to its surface.
    branches.push([length * (width + 0.004), () => {
      const t = random(), a = random() * TAU;
      return [x + (nx - x) * t + width * cos(a), y + (ny - y) * t, z + (nz - z) * t + width * sin(a), between(0.4, 0.8)];
    }]);
    if (depth === 0) { tips.push([nx, ny, nz]); return; }
    const start = rand() * TAU;
    for (let i = 0; i < 3; i++) {
      grow(nx, ny, nz, lean * 0.55 + between2(0.25, 0.75, rand),
        start + (i * TAU) / 3 + between2(-0.4, 0.4, rand), length * between2(0.68, 0.84, rand), depth - 1);
    }
  };
  grow(0, -1.25, 0, 0, 0, 0.62, 5);

  const leaf = () => {
    const [x, y, z] = pick(tips);
    const a = random() * TAU, c = between(-1, 1), r = 0.17 * Math.cbrt(random());
    const s = sqrt(1 - c * c);
    return [x + r * s * cos(a), y + r * c, z + r * s * sin(a), between(0.08, 0.5)];
  };
  return mixture([[45, mixture(branches)], [55, leaf]]);
}

function wave() {
  return () => {
    const x = between(-2.3, 2.3), z = between(-1.6, 1.6);
    const h = 0.2 * sin(x * 2.4 + z) + 0.13 * sin(z * 3.6 - x * 1.3) + 0.05 * sin(x * 7 + z * 4);
    return rotateX([x, h, z, 0.45 + 1.3 * max(h, -0.2)], 0.6);
  };
}

export const SHAPES = { chip, lotus, sphere, cube, tree, wave };

// ---------- shapes made from your own content ----------

// Random points on whatever is drawn in a canvas. `solid(r, g, b, a)` says
// whether a pixel belongs to the shape.
function fromPixels(context, solid) {
  const { width, height } = context.canvas;
  const { data } = context.getImageData(0, 0, width, height);
  const isSolid = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const i = (y * width + x) * 4;
    return solid(data[i], data[i + 1], data[i + 2], data[i + 3]);
  };

  const fill = [], edge = [];
  let x0 = width, x1 = 0, y0 = height, y1 = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isSolid(x, y)) continue;
      fill.push(x, y);
      if (!isSolid(x - 1, y) || !isSolid(x + 1, y) || !isSolid(x, y - 1) || !isSolid(x, y + 1)) edge.push(x, y);
      x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y);
    }
  }
  if (fill.length === 0) throw new Error("Nothing visible to build a shape from.");

  const scale = min(3.4 / (x1 - x0 + 1), 2.2 / (y1 - y0 + 1));
  return () => {
    const onEdge = random() < 0.35;
    const list = onEdge ? edge : fill;
    const i = floor(random() * (list.length / 2)) * 2;
    return [
      (list[i] + random() - (x0 + x1 + 1) / 2) * scale,
      ((y0 + y1 + 1) / 2 - list[i + 1] - random()) * scale,
      between(-0.08, 0.08),
      onEdge ? 1 : 0.5
    ];
  };
}

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d", { willReadFrequently: true });
}

async function wordmark({ text }) {
  await document.fonts.load('600 160px "IBM Plex Sans"').catch(() => {});
  const lines = text.toUpperCase().split(/\s+/).filter(Boolean);
  const context = makeCanvas(1, 1);
  const font = '600 160px "IBM Plex Sans", sans-serif';
  context.font = font;
  context.canvas.width = Math.min(4000, max(1, ...lines.map((l) => context.measureText(l).width)) + 40);
  context.canvas.height = Math.max(1, lines.length) * 160 + 60;
  context.font = font;
  context.textAlign = "center";
  lines.forEach((line, i) => context.fillText(line, context.canvas.width / 2, 160 * (i + 1)));
  return fromPixels(context, (r, g, b, a) => a > 128);
}

async function silhouette({ image }) {
  if (!image) throw new Error("Choose an SVG or PNG first.");
  const picture = new Image();
  picture.src = image;
  await picture.decode().catch(() => { throw new Error("That image couldn't be loaded."); });

  // An SVG without a set size reports 0, so fall back to a square.
  const w = picture.naturalWidth || 800, h = picture.naturalHeight || 800;
  const scale = 800 / max(w, h);
  const context = makeCanvas(max(1, Math.round(w * scale)), max(1, Math.round(h * scale)));
  context.drawImage(picture, 0, 0, context.canvas.width, context.canvas.height);

  // With a see-through background the shape is whatever isn't see-through.
  // Otherwise it's whatever differs from the top left corner.
  const [cr, cg, cb, ca] = context.getImageData(0, 0, 1, 1).data;
  return ca < 128
    ? fromPixels(context, (r, g, b, a) => a > 128)
    : fromPixels(context, (r, g, b) => abs(r - cr) + abs(g - cg) + abs(b - cb) > 90);
}

async function model({ model: url }) {
  if (!url) throw new Error("Choose a GLB file first.");
  const [THREE, { GLTFLoader }, { MeshSurfaceSampler }] = await Promise.all([
    import("three"),
    import("three/addons/loaders/GLTFLoader.js"),
    import("three/addons/math/MeshSurfaceSampler.js")
  ]);
  const { scene } = await new GLTFLoader().loadAsync(url).catch((error) => {
    console.error(error);
    throw new Error("That model couldn't be loaded. It needs to be a single, uncompressed .glb file.");
  });
  scene.updateMatrixWorld(true);

  const parts = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    // Plain float positions in world space, one set of three per triangle.
    const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const from = source.attributes.position;
    const flat = new THREE.BufferAttribute(new Float32Array(from.count * 3), 3);
    for (let i = 0; i < from.count; i++) {
      a.fromBufferAttribute(from, i).applyMatrix4(mesh.matrixWorld);
      flat.setXYZ(i, a.x, a.y, a.z);
    }
    let area = 0;
    for (let i = 0; i + 2 < flat.count; i += 3) {
      a.fromBufferAttribute(flat, i);
      b.fromBufferAttribute(flat, i + 1).sub(a);
      c.fromBufferAttribute(flat, i + 2).sub(a);
      area += b.cross(c).length() / 2;
    }
    if (!(area > 0)) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", flat);
    parts.push({ geometry, area });
  });
  if (parts.length === 0) throw new Error("That model has no surfaces to build from.");

  const box = new THREE.Box3();
  for (const { geometry } of parts) {
    geometry.computeBoundingBox();
    box.union(geometry.boundingBox);
  }
  const centre = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  // Sized by its diagonal, because the model is turned below.
  const scale = min(3.2 / Math.hypot(size.x, size.z), 1.8 / (size.y || 1));

  const point = new THREE.Vector3(), normal = new THREE.Vector3();
  const light = new THREE.Vector3(0.4, 0.8, 0.45).normalize();
  const sample = mixture(parts.map(({ geometry, area }) => {
    const sampler = new MeshSurfaceSampler(new THREE.Mesh(geometry)).build();
    return [area, () => {
      sampler.sample(point, normal);
      point.sub(centre).multiplyScalar(scale);
      return [point.x, point.y, point.z, 0.3 + 0.7 * max(0, normal.dot(light))];
    }];
  }));
  const turn = cos(0.5), lean = sin(0.5);
  return () => {
    const [x, y, z, brightness] = sample();
    return rotateX([x * turn + z * lean, y, z * turn - x * lean, brightness], 0.3);
  };
}

const CONTENT_SHAPES = { text: wordmark, image: silhouette, model };

export const SHAPE_NAMES = [...Object.keys(SHAPES), ...Object.keys(CONTENT_SHAPES)];

// Fills a list with `count` points of the shape named in the settings.
export async function buildShape(settings, count) {
  const make = SHAPES[settings.shape] || CONTENT_SHAPES[settings.shape];
  if (!make) throw new Error(`Unknown shape "${settings.shape}".`);
  const sample = await make(settings);
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) data.set(sample(), i * 4);
  return data;
}

// Loose cloud the particles start from when the page opens.
export function buildCloud(count) {
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const y = between(-1, 1), a = random() * TAU, s = sqrt(1 - y * y), r = between(1.2, 3.2);
    data.set([r * s * cos(a), r * y, r * s * sin(a), 0], i * 4);
  }
  return data;
}
