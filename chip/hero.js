// The particle hero, used by both the homepage and /chip/: camera, pointer,
// text and the frame loop. The particle physics is in simulation.js and the
// shapes in shapes.js.
//
// It runs inside an element with the class "particle-hero" that holds a
// <canvas>, an <h1> and a "Play motion" button.

import * as THREE from "three";
import { Simulation } from "./simulation.js";
import { buildShape, buildCloud } from "./shapes.js";

// Colours are used exactly as written in the config.
THREE.ColorManagement.enabled = false;

const VERTEX = /* glsl */ `
precision highp float;
precision highp sampler2D;

uniform sampler2D uPosition;
uniform sampler2D uVelocity;
uniform sampler2D uSignal;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform vec2 uResolution;   // canvas size in real pixels
uniform float uPixelRatio;
uniform float uSize;
uniform float uDistance;    // camera distance
uniform float uSignalOffset; // how far the pulses have moved
uniform float uSignalBrightness;
uniform vec4 uTextBox;      // centre and half size of the text, in pixels

out float vAlpha;
out vec2 vDirection;
out vec2 vRadii;            // half length and half width of the streak

const float PULSE_SPACING = 2.4;

void main() {
  int width = textureSize(uPosition, 0).x;
  ivec2 id = ivec2(gl_VertexID % width, gl_VertexID / width);
  vec4 particle = texelFetch(uPosition, id, 0);
  vec3 velocity = texelFetch(uVelocity, id, 0).xyz;

  vec4 view = modelViewMatrix * vec4(particle.xyz, 1.0);
  gl_Position = projectionMatrix * view;

  // Motion blur: stretch the particle along the path it covered while an
  // imaginary shutter was open.
  vec4 before = projectionMatrix * modelViewMatrix * vec4(particle.xyz - velocity * 0.014, 1.0);
  vec2 here = gl_Position.xy / gl_Position.w;
  vec2 moved = (here - before.xy / before.w) * 0.5 * uResolution;
  float travelled = length(moved);
  float streak = min(travelled, 12.0 * uPixelRatio);

  float size = uSize * uPixelRatio * clamp(uDistance / -view.z, 0.5, 2.5);

  // A pulse of light running along the traces, with a fading tail.
  vec2 path = texelFetch(uSignal, id, 0).xy;
  float pulse = 0.0;
  if (path.y >= 0.0) {
    float behind = mod(uSignalOffset + path.y * PULSE_SPACING - path.x, PULSE_SPACING);
    pulse = exp(-behind / 0.17) * uSignalBrightness;
  }
  size *= 1.0 + 0.7 * min(pulse, 1.5);

  // The far side is a little out of focus: larger, softer and fainter.
  float nearness = uDistance + view.z;
  float blur = clamp(-nearness * 0.75, 0.0, 1.0);
  size *= 1.0 + blur * 0.7;
  size = max(size, 1.0);
  gl_PointSize = size + streak;
  vDirection = travelled > 0.01 ? moved / travelled : vec2(1.0, 0.0);
  vRadii = vec2(size + streak, size) / gl_PointSize;

  // Nearer particles are brighter; a long streak spreads its light out.
  float depth = clamp(1.0 + nearness * 0.4, 0.3, 1.3) / (1.0 + blur * 0.5);
  vAlpha = (particle.w + pulse) * depth * pow(size / (size + streak), 0.85);

  // Fade behind the text so it stays readable.
  vec2 pixel = (here * 0.5 + 0.5) * uResolution;
  vec2 outside = max(abs(pixel - uTextBox.xy) - uTextBox.zw, 0.0);
  float fade = max(uTextBox.w * 0.9, 1.0);
  vAlpha *= mix(0.22, 1.0, smoothstep(0.0, fade, length(outside)));
}`;

const FRAGMENT = /* glsl */ `
precision highp float;

uniform vec3 uColor;
in float vAlpha;
in vec2 vDirection;
in vec2 vRadii;
out vec4 outColor;

void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  p.y = -p.y;
  // Distance to a rounded line along the direction of travel.
  float along = dot(p, vDirection);
  float across = dot(p, vec2(-vDirection.y, vDirection.x));
  along = max(abs(along) - (vRadii.x - vRadii.y), 0.0);
  float d = length(vec2(along, across)) / vRadii.y;
  float alpha = vAlpha * (1.0 - smoothstep(0.55, 1.15, d));
  if (alpha < 0.004) discard;
  outColor = vec4(uColor, min(alpha, 1.0));
}`;

const SLOW_FRAME = 22;        // milliseconds
const FEWEST_PARTICLES = 60000;
const STOPPED_AFTER = 0.1;    // seconds without movement

const TAP_BURST = 0.18;       // seconds a tap keeps pushing

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

export class Hero {
  constructor(container, settings) {
    this.container = container;
    this.settings = { ...settings };
    this.canvas = container.querySelector("canvas");
    this.heading = container.querySelector("h1");
    this.playButton = container.querySelector(".play-motion");
    this.setText(this.settings.text);
    this.setColors();

    // Throws when the browser has no WebGL 2; the text stays up on its own.
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: false, powerPreference: "high-performance" });

    // Room for 512 x 512 particles, or more if the config asks for it.
    this.size = Math.min(
      Math.max(512, Math.ceil(Math.sqrt(settings.particleCount))),
      this.renderer.capabilities.maxTextureSize
    );
    this.capacity = this.size * this.size;
    this.simulation = new Simulation(this.renderer, this.size);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    this.uniforms = {
      uPosition: { value: null },
      uVelocity: { value: null },
      uSignal: { value: null },
      uSignalOffset: { value: 0 },
      uSignalBrightness: { value: 0 },
      uResolution: { value: new THREE.Vector2() },
      uPixelRatio: { value: 1 },
      uSize: { value: 1 },
      uDistance: { value: 1 },
      uTextBox: { value: new THREE.Vector4() },
      uColor: { value: new THREE.Color() }
    };
    this.points = new THREE.Points(new THREE.BufferGeometry(), new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: this.uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false
    }));
    this.points.frustumCulled = false;
    this.scene.add(this.points);

    this.pointer = new THREE.Vector2();   // -1 to 1 on both axes
    this.look = new THREE.Vector2();      // the same, smoothed, for parallax
    this.lastMove = null;
    this.press = null;
    this.burstFor = 0;
    this.signalOffset = 0;
    this.idleFor = Infinity;
    this.speed = 0;
    this.activity = 0;
    this.time = 0;
    this.lastFrame = null;
    this.frameAverage = 16;
    this.slowFor = 0;
    this.adaptive = true;
    this.shapeRequest = 0;
    this.raycaster = new THREE.Raycaster();
    this.inverse = new THREE.Matrix4();

    this.setColors();
    this.setCount(this.settings.particleCount);
    this.resize();
  }

  async start() {
    this.simulation.setTargets(buildCloud(this.capacity));
    this.simulation.place(buildCloud(this.capacity));
    this.setSignals(new Float32Array(this.capacity * 2).fill(-1));
    this.listen();
    await this.setShape();
  }

  // ---------- settings ----------

  // Changes one setting while the page runs. Shapes can fail to load, so
  // wait for the result and show the error.
  async set(name, value) {
    this.settings[name] = value;
    if (name === "particleCount") {
      this.adaptive = false; // an explicit choice wins
      this.setCount(value);
    } else if (["color", "background", "grid"].includes(name)) {
      this.setColors();
    } else if (name === "text") {
      this.setText(value);
      this.measureText();
      if (this.settings.shape === "text") await this.setShape();
    } else if (name === "shape") {
      await this.setShape();
    }
  }

  setCount(count) {
    this.count = Math.max(1, Math.min(Math.round(count), this.capacity));
    this.points.geometry.setDrawRange(0, this.count);
  }

  async setShape() {
    // If another shape is chosen while this one loads, the newer one wins.
    const request = ++this.shapeRequest;
    const { points, signals } = await buildShape(this.settings, this.capacity);
    if (request !== this.shapeRequest) return;
    this.targets = points;
    this.simulation.setTargets(points);
    this.setSignals(signals);
    this.fit();
    if (this.still) this.simulation.place(points);
  }

  setSignals(data) {
    this.uniforms.uSignal.value?.dispose();
    const texture = new THREE.DataTexture(data, this.size, this.size, THREE.RGFormat, THREE.FloatType);
    texture.needsUpdate = true;
    this.uniforms.uSignal.value = texture;
  }

  setColors() {
    const { color, background, grid } = this.settings;
    this.container.style.setProperty("--hero-fg", color);
    this.container.style.setProperty("--hero-bg", background);
    this.container.style.setProperty("--hero-grid", grid);
    if (!this.uniforms) return;
    this.uniforms.uColor.value.set(color);
    // See-through, so the background and grid come from hero.css.
    this.renderer.setClearColor(0x000000, 0);
  }

  setText(text) {
    const words = text.split(/\s+/).filter(Boolean);
    this.heading.replaceChildren(...words.flatMap((word, i) => {
      const span = document.createElement("span");
      span.textContent = word;
      return i ? [" ", span] : [span];
    }));
  }

  // ---------- layout ----------

  resize() {
    const width = this.container.clientWidth, height = this.container.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.renderer.getDrawingBufferSize(this.uniforms.uResolution.value);
    this.uniforms.uPixelRatio.value = ratio;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.fit();
    this.distance = this.fitDistance;
    this.measureText();
  }

  // Finds the camera distance at which the whole shape is on screen. In
  // portrait the outer traces may run off the sides, so that the chip
  // itself isn't tiny.
  fit() {
    const { aspect, fov } = this.camera;
    const slope = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const vertical = slope * 0.84;
    const horizontal = slope * aspect * (aspect < 1 ? 1.4 : 0.95);
    let distance = 3;
    if (this.targets) {
      const last = Math.min(this.targets.length, 80000);
      for (let i = 0; i < last; i += 4) {
        const x = Math.abs(this.targets[i]), y = Math.abs(this.targets[i + 1]), z = this.targets[i + 2];
        distance = Math.max(distance, z + y / vertical, z + x / horizontal);
      }
    } else {
      distance = 1.6 / vertical;
    }
    this.fitDistance = distance;
    this.distance ??= distance;
  }

  measureText() {
    const words = [...this.heading.children];
    // One line on wide screens, one word per line on narrow ones.
    const { width, height, left, top } = this.container.getBoundingClientRect();
    const stacked = width < height;
    for (const word of words) word.style.display = stacked ? "block" : "";
    const longest = stacked
      ? Math.max(1, ...words.map((word) => word.textContent.length))
      : this.heading.textContent.length;
    this.heading.style.setProperty("--chars", Math.max(longest, 4));

    if (!this.uniforms) return;
    const box = this.heading.getBoundingClientRect();
    const ratio = this.uniforms.uPixelRatio.value;
    this.uniforms.uTextBox.value.set(
      (box.left - left + box.width / 2) * ratio,
      (height - (box.top - top) - box.height / 2) * ratio,
      words.length ? (box.width / 2) * ratio : -1e6,
      words.length ? (box.height / 2) * 0.8 * ratio : -1e6
    );
  }

  // ---------- input ----------

  listen() {
    new ResizeObserver(() => this.resize()).observe(this.container);
    document.fonts?.ready.then(() => this.measureText());

    // Only run while some of the hero is on screen.
    new IntersectionObserver(([entry]) => {
      this.lastFrame = null;
      this.renderer.setAnimationLoop(entry.isIntersecting ? (now) => this.frame(now) : null);
    }).observe(this.container);

    const surface = this.container;
    surface.addEventListener("pointerdown", (event) => {
      this.lastMove = null;
      this.moved(event);
      const onControl = event.target.closest("a, button");
      this.press = onControl ? null : { x: event.clientX, y: event.clientY, time: event.timeStamp };
    });
    surface.addEventListener("pointermove", (event) => this.moved(event));
    surface.addEventListener("pointerup", (event) => this.released(event));
    surface.addEventListener("pointerleave", () => { this.lastMove = null; });
    // Sent when a swipe turns into scrolling the page.
    surface.addEventListener("pointercancel", () => { this.lastMove = null; this.press = null; });

    // Phones can drop the graphics context while in the background.
    this.canvas.addEventListener("webglcontextrestored", () => {
      this.simulation.place(this.targets || buildCloud(this.capacity));
    });

    this.setUpPlayButton();
  }

  // With "reduce motion" on, the shape stands still until the visitor asks
  // for the animation. The choice lasts until the tab is closed.
  setUpPlayButton() {
    const button = this.playButton;
    const update = () => {
      button.hidden = !reducedMotion.matches;
      button.textContent = this.motionAllowed ? "Pause motion" : "Play motion";
      if (this.still && this.targets) this.simulation.place(this.targets);
    };
    try { this.motionAllowed = sessionStorage.getItem("play-motion") === "yes"; } catch { /* storage is off */ }
    button.addEventListener("click", () => {
      this.motionAllowed = !this.motionAllowed;
      try { sessionStorage.setItem("play-motion", this.motionAllowed ? "yes" : "no"); } catch { /* storage is off */ }
      update();
    });
    reducedMotion.addEventListener("change", update);
    update();
  }

  get still() {
    return reducedMotion.matches && !this.motionAllowed;
  }

  moved(event) {
    const { clientX: x, clientY: y, timeStamp } = event;
    const box = this.container.getBoundingClientRect();
    this.pointer.set(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2);
    if (this.lastMove) {
      const seconds = Math.max((timeStamp - this.lastMove.time) / 1000, 0.004);
      const pixels = Math.hypot(x - this.lastMove.x, y - this.lastMove.y);
      // Speed in screens per second, so it feels the same on any screen.
      const speed = pixels / Math.min(box.width, box.height) / seconds;
      if (pixels > 0) {
        this.speed = Math.max(this.speed * 0.8, Math.min(speed, 3));
        this.idleFor = 0;
      }
    }
    this.lastMove = { x, y, time: timeStamp };
  }

  // A quick tap or click sets off a burst.
  released({ clientX, clientY, timeStamp }) {
    const { press } = this;
    this.press = null;
    if (!press || timeStamp - press.time > 400) return;
    if (Math.hypot(clientX - press.x, clientY - press.y) < 12) this.burstFor = TAP_BURST;
  }

  // ---------- every frame ----------

  frame(now) {
    const elapsed = this.lastFrame === null ? 16 : now - this.lastFrame;
    this.lastFrame = now;
    this.adapt(elapsed);
    // After a pause (a hidden tab, say) carry on instead of jumping ahead.
    const dt = Math.min(elapsed / 1000, 0.1);
    this.time += dt;

    const { still } = this;
    this.idleFor += dt;
    let goal = this.idleFor < STOPPED_AFTER ? Math.min(0.35 + this.speed * 0.5, 1) : 0;
    if (this.burstFor > 0) goal = 1;
    if (still) goal = 0;
    this.burstFor -= dt;
    // Quick to start, and quicker to let go.
    this.activity += (goal - this.activity) * (1 - Math.exp(-dt * (goal > this.activity ? 14 : 30)));
    if (this.activity < 0.001) { this.activity = 0; this.speed = 0; }

    // Parallax, plus a slow sway so the shape never looks like a picture.
    const follow = 1 - Math.exp(-dt * 3);
    this.look.x += ((still ? 0 : this.pointer.x) - this.look.x) * follow;
    this.look.y += ((still ? 0 : this.pointer.y) - this.look.y) * follow;
    this.distance += (this.fitDistance - this.distance) * (still ? 1 : follow);
    this.uniforms.uDistance.value = this.distance;
    this.camera.position.set(this.look.x * 0.55, this.look.y * 0.35, this.distance);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    this.points.rotation.y = still ? 0 : Math.sin(this.time * 0.3) * 0.1;
    this.points.updateMatrixWorld();

    // The line under the pointer, as seen from the turning shape.
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const ray = this.raycaster.ray.applyMatrix4(this.inverse.copy(this.points.matrixWorld).invert());

    const sim = this.simulation;
    sim.uniforms.uRayOrigin.value.copy(ray.origin);
    sim.uniforms.uRayDirection.value.copy(ray.direction);
    sim.uniforms.uActivity.value = this.activity;
    sim.uniforms.uScatter.value = this.settings.scatterIntensity;
    sim.uniforms.uReform.value = Math.max(this.settings.reformSeconds, 0.1);
    sim.uniforms.uTime.value = this.time;
    sim.step(dt, this.count);

    if (!still) this.signalOffset += dt * this.settings.signalSpeed;
    this.uniforms.uSignalOffset.value = this.signalOffset;
    this.uniforms.uSignalBrightness.value = still ? 0 : this.settings.signalBrightness;
    this.uniforms.uSize.value = this.settings.particleSize;
    this.uniforms.uPosition.value = sim.positions;
    this.uniforms.uVelocity.value = sim.velocities;
    this.renderer.render(this.scene, this.camera);
  }

  // Draws fewer particles when the device can't keep up.
  adapt(elapsed) {
    if (elapsed > 250) return; // a pause, not a slow frame
    this.frameAverage += (elapsed - this.frameAverage) * 0.05;
    this.slowFor = this.frameAverage > SLOW_FRAME ? this.slowFor + elapsed : 0;
    if (!this.adaptive || this.slowFor < 1500 || this.count <= FEWEST_PARTICLES) return;
    this.slowFor = 0;
    this.setCount(Math.max(this.count * 0.7, FEWEST_PARTICLES));
    this.onCountChange?.(this.count);
  }
}

// Starts the hero in `container`. Returns null when the browser has no
// WebGL 2, which leaves the name on a plain background.
export function createHero(container, settings) {
  try {
    return new Hero(container, settings);
  } catch (error) {
    console.warn("Particles are off because WebGL 2 isn't available.", error);
    container.querySelector("canvas").hidden = true;
    return null;
  }
}
