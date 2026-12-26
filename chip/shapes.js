// The shapes the particles can build.
//
// To add one, write a function that returns a random point on the shape as
// [x, y, z, brightness] and list it in SHAPES. Keep x within about ±1.9 and
// y within about ±1.3 to fill the screen; brightness goes from 0 to 1.
// Points must be random rather than in order, because slower devices draw
// only the first part of the list.
//
// A point can carry two more numbers, `travel` and `phase`, to have pulses
// of light run past it: how far along its path it is, and an offset (0 to 1)
// so that paths don't all pulse together.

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

function rotateX([x, y, z, ...rest], angle) {
  const c = cos(angle), s = sin(angle);
  return [x, y * c - z * s, y * s + z * c, ...rest];
}
function rotateZ([x, y, z, ...rest], angle) {
  const c = cos(angle), s = sin(angle);
  return [x * c - y * s, x * s + y * c, z, ...rest];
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
// evenly by length. `width` thickens the lines within the flat x/y plane, and
// `outline` is the share of points placed right on the two long edges.
// Returns [x, y, z, on an edge?, travel, phase]; the last two come from the
// optional 7th and 8th values of a segment.
function onSegments(segments, width, outline = 0) {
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
    const [x1, y1, z1, x2, y2, z2, start, phase] = segments[low];
    const t = random();
    const length = Math.hypot(x2 - x1, y2 - y1) || 1;
    const onEdge = random() < outline;
    const side = onEdge ? width * pick([-1, 1]) * between(0.94, 1) : between(-width, width);
    return [
      x1 + (x2 - x1) * t - ((y2 - y1) / length) * side,
      y1 + (y2 - y1) * t + ((x2 - x1) / length) * side,
      z1 + (z2 - z1) * t,
      onEdge,
      start + t * Math.hypot(x2 - x1, y2 - y1, z2 - z1),
      phase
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

const CHIP = { BODY: 0.8, DIE: 0.36, TOP: 0.09, DIE_TOP: 0.17, BOARD: -0.13, PINS: 14 };
const CHIP_TURN = 0.5, CHIP_LEAN = -0.82, CHIP_RAISE = 0.25;

// Is the straight line from the eye to a point blocked by the chip? Boxes
// are a hair smaller than drawn, so points on their surface stay visible.
const CHIP_BOXES = [
  [CHIP.BODY - 0.008, -CHIP.TOP + 0.008, CHIP.TOP - 0.008],
  [CHIP.DIE - 0.008, 0, CHIP.DIE_TOP - 0.008]
];
const CHIP_EYE = rotateZ(rotateX([0, -CHIP_RAISE, 6], -CHIP_LEAN), -CHIP_TURN);

function hiddenByChip(point) {
  return CHIP_BOXES.some(([half, bottom, top]) => {
    let enter = 0, leave = 1;
    for (let axis = 0; axis < 3; axis++) {
      const low = axis === 2 ? bottom : -half, high = axis === 2 ? top : half;
      const from = CHIP_EYE[axis], along = point[axis] - from;
      const a = (low - from) / along, b = (high - from) / along;
      enter = max(enter, min(a, b));
      leave = min(leave, max(a, b));
    }
    return enter < leave;
  });
}

function chip() {
  const rand = seeded(7);
  const { BODY, DIE, TOP, DIE_TOP, BOARD, PINS } = CHIP;

  // Everything is laid out for the right-hand side, then turned to the
  // other three. Each wire, pin and trace is one path for the signals.
  const pins = [], traces = [], wires = [], vias = [];
  for (let side = 0; side < 4; side++) {
    const turn = (p) => rotateZ(p, (side * PI) / 2);

    for (let i = 0; i < PINS; i++) {
      const y = ((i + 0.5) / PINS - 0.5) * 1.42;
      const spread = y * 0.75;
      const jog = BODY + 0.3;
      const jogEnd = jog + abs(spread);
      const end = max(jogEnd + 0.05, between2(1.38, 1.74, rand));
      const phase = rand();
      const inward = rand() < 0.35;

      const path = [
        [wires, [DIE, y * 0.46, DIE_TOP], [BODY - 0.06, y, TOP]],
        // Pin: out of the body, down, and flat onto the board.
        [pins, [BODY, y, 0], [BODY + 0.08, y, 0]],
        [pins, [BODY + 0.08, y, 0], [BODY + 0.11, y, BOARD]],
        [pins, [BODY + 0.11, y, BOARD], [BODY + 0.23, y, BOARD]],
        // Trace: straight, a 45 degree jog, straight again, then a via.
        [traces, [BODY + 0.23, y, BOARD], [jog, y, BOARD]],
        [traces, [jog, y, BOARD], [jogEnd, y + spread, BOARD]],
        [traces, [jogEnd, y + spread, BOARD], [end, y + spread, BOARD]]
      ];
      // Signals that come in from outside follow the same path reversed.
      if (inward) path.reverse().forEach((step) => { [step[1], step[2]] = [step[2], step[1]]; });
      let travel = 0;
      for (const [list, a, b] of path) {
        list.push([...turn(a), ...turn(b), travel, phase]);
        travel += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      }
      vias.push([...turn([end + 0.035, y + spread, BOARD]), inward ? 0 : travel, phase]);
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

  // Gives points on lines a brightness, with outlines as bright as `edge`.
  const lit = (sample, low, high = low, edge = high) => () => {
    const point = sample();
    point[3] = point[3] ? edge : between(low, high);
    return point;
  };

  const sample = mixture([
    // Body: a faint top, visible sides and crisp edges.
    [12, () => [between(-BODY, BODY), between(-BODY, BODY), TOP, 0.2]],
    [5, () => {
      const [x, y] = rotateZ([BODY, between(-BODY, BODY), 0], (floor(random() * 4) * PI) / 2);
      return [x, y, between(-TOP, TOP), 0.3];
    }],
    [9, lit(onSegments(boxEdges(BODY, BODY, -TOP, TOP), 0.004), 0.95)],
    // Pin 1 marker: a ring, as if pressed into the package.
    [0.8, () => {
      const a = random() * TAU, r = between(0.034, 0.045);
      return [-0.66 + r * cos(a), 0.66 + r * sin(a), TOP, 0.8];
    }],
    // Die.
    [7, () => [between(-DIE, DIE), between(-DIE, DIE), DIE_TOP, 0.35]],
    [5, lit(onSegments(boxEdges(DIE, DIE, TOP, DIE_TOP), 0.004), 1)],
    [8, lit(onSegments(circuits, 0.003), 0.7, 1)],
    [7, lit(onSegments(wires, 0.002), 0.2)],
    // Pins, traces and vias.
    [16, lit(onSegments(pins, 0.022, 0.62), 0.14, 0.2, 0.6)],
    [22, lit(onSegments(traces, 0.006), 0.13, 0.22)],
    [7, () => {
      const [x, y, z, travel, phase] = pick(vias);
      const a = random() * TAU, r = between(0.026, 0.037);
      return [x + r * cos(a), y + r * sin(a), z, 0.38, travel, phase];
    }]
  ]);

  // Turned and leaned back so its thickness shows, and raised a little
  // because the near side takes up more of the screen.
  return () => {
    let point;
    do point = sample(); while (hiddenByChip(point));
    const [x, y, z, ...rest] = rotateX(rotateZ(point, CHIP_TURN), CHIP_LEAN);
    return [x, y + CHIP_RAISE, z, ...rest];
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

// Makes `count` points of the shape named in the settings:
//   points   x, y, z, brightness
//   signals  travel, phase (phase is -1 where no signal runs)
export async function buildShape(settings, count) {
  const make = SHAPES[settings.shape] || CONTENT_SHAPES[settings.shape];
  if (!make) throw new Error(`Unknown shape "${settings.shape}".`);
  const sample = await make(settings);
  const points = new Float32Array(count * 4);
  const signals = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    // Pause now and then so the page never freezes while this runs.
    if (i % 12000 === 11999) await new Promise((resolve) => setTimeout(resolve));
    const [x, y, z, brightness, travel, phase] = sample();
    points[i * 4] = x;
    points[i * 4 + 1] = y;
    points[i * 4 + 2] = z;
    points[i * 4 + 3] = brightness;
    signals[i * 2] = travel || 0;
    signals[i * 2 + 1] = phase ?? -1;
  }
  return { points, signals };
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
