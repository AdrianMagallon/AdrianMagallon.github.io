// The particle hero, used by both the homepage and /chip/. This file connects
// the parts and draws each frame:
//
//   shapes.js      where the particles go
//   simulation.js  how they move
//   shaders.js     how they look
//   view.js        camera and sway
//   pointer.js     mouse and touch
//   title.js       the words in front
//   motion.js      "reduce motion" and its button
//   quality.js     fewer particles on slow devices
//
// It runs inside an element with the class "particle-hero" that holds a
// <canvas>, an <h1> and a "Play motion" button.

import * as THREE from "three";
import { Simulation } from "./simulation.js";
import { buildShape, buildCloud } from "./shapes.js";
import { VERTEX, FRAGMENT } from "./shaders.js";
import { View } from "./view.js";
import { Pointer } from "./pointer.js";
import { Title } from "./title.js";
import { Motion } from "./motion.js";
import { Quality } from "./quality.js";

// Colours are used exactly as written in the config.
THREE.ColorManagement.enabled = false;

export class Hero {
  constructor(container, settings) {
    this.container = container;
    this.settings = { ...settings };
    this.canvas = container.querySelector("canvas");
    this.title = new Title(container.querySelector("h1"), container);
    this.title.setText(this.settings.text);
    this.setBackdrop();

    // Throws when the browser has no WebGL 2; the text stays up on its own.
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: false, powerPreference: "high-performance" });
    // See-through, so the background and grid come from hero.css.
    this.renderer.setClearColor(0x000000, 0);

    // Room for 512 x 512 particles, or more if the config asks for it.
    this.size = Math.min(
      Math.max(512, Math.ceil(Math.sqrt(settings.particleCount))),
      this.renderer.capabilities.maxTextureSize
    );
    this.capacity = this.size * this.size;
    this.simulation = new Simulation(this.renderer, this.size);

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
      uColor: { value: new THREE.Color(this.settings.color) }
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
    this.scene = new THREE.Scene();
    this.scene.add(this.points);

    this.view = new View(this.points);
    this.pointer = new Pointer(container);
    this.motion = new Motion(container.querySelector(".play-motion"));
    this.quality = new Quality();
    this.targets = null;
    this.shapeRequest = 0;
    this.time = 0;
    this.signalOffset = 0;
    this.lastFrame = null;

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

  listen() {
    new ResizeObserver(() => this.resize()).observe(this.container);
    document.fonts?.ready.then(() => this.layoutTitle());

    // Only run while some of the hero is on screen.
    new IntersectionObserver(([entry]) => {
      this.lastFrame = null;
      this.renderer.setAnimationLoop(entry.isIntersecting ? (now) => this.frame(now) : null);
    }).observe(this.container);

    // Phones can drop the graphics context while in the background.
    this.canvas.addEventListener("webglcontextrestored", () => {
      this.simulation.place(this.targets || buildCloud(this.capacity));
    });

    this.pointer.listen();
    this.motion.listen(() => {
      if (this.motion.still && this.targets) this.simulation.place(this.targets);
    });
  }

  // ---------- settings ----------

  // Changes one setting while the page runs. Shapes can fail to load, so
  // wait for the result and show the error.
  async set(name, value) {
    this.settings[name] = value;
    if (name === "particleCount") {
      this.quality.adaptive = false; // an explicit choice wins
      this.setCount(value);
    } else if (name === "color") {
      this.setBackdrop();
      this.uniforms.uColor.value.set(value);
    } else if (name === "background" || name === "grid") {
      this.setBackdrop();
    } else if (name === "text") {
      this.title.setText(value);
      this.layoutTitle();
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
    this.view.fit(points);
    if (this.motion.still) this.simulation.place(points);
  }

  setSignals(data) {
    this.uniforms.uSignal.value?.dispose();
    const texture = new THREE.DataTexture(data, this.size, this.size, THREE.RGFormat, THREE.FloatType);
    texture.needsUpdate = true;
    this.uniforms.uSignal.value = texture;
  }

  // The colours that hero.css draws with.
  setBackdrop() {
    const { color, background, grid } = this.settings;
    this.container.style.setProperty("--hero-fg", color);
    this.container.style.setProperty("--hero-bg", background);
    this.container.style.setProperty("--hero-grid", grid);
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
    this.view.resize(width, height, this.targets);
    this.layoutTitle();
  }

  layoutTitle() {
    this.title.layout(this.uniforms.uTextBox.value, this.uniforms.uPixelRatio.value);
  }

  // ---------- every frame ----------

  frame(now) {
    const elapsed = this.lastFrame === null ? 16 : now - this.lastFrame;
    this.lastFrame = now;
    const fewer = this.quality.check(elapsed, this.count);
    if (fewer) {
      this.setCount(fewer);
      this.onCountChange?.(this.count);
    }
    // After a pause (a hidden tab, say) carry on instead of jumping ahead.
    const dt = Math.min(elapsed / 1000, 0.1);
    this.time += dt;

    const { still } = this.motion;
    this.pointer.update(dt, still);
    this.view.update(dt, this.time, this.pointer.position, still);
    this.moveParticles(dt);
    this.draw(dt, still);
  }

  moveParticles(dt) {
    const { uniforms } = this.simulation;
    const ray = this.view.rayThrough(this.pointer.position);
    uniforms.uRayOrigin.value.copy(ray.origin);
    uniforms.uRayDirection.value.copy(ray.direction);
    uniforms.uActivity.value = this.pointer.activity;
    uniforms.uScatter.value = this.settings.scatterIntensity;
    uniforms.uReform.value = Math.max(this.settings.reformSeconds, 0.1);
    uniforms.uTime.value = this.time;
    this.simulation.step(dt, this.count);
  }

  draw(dt, still) {
    if (!still) this.signalOffset += dt * this.settings.signalSpeed;
    this.uniforms.uSignalOffset.value = this.signalOffset;
    this.uniforms.uSignalBrightness.value = still ? 0 : this.settings.signalBrightness;
    this.uniforms.uSize.value = this.settings.particleSize;
    this.uniforms.uDistance.value = this.view.distance;
    this.uniforms.uPosition.value = this.simulation.positions;
    this.uniforms.uVelocity.value = this.simulation.velocities;
    this.renderer.render(this.scene, this.view.camera);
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
