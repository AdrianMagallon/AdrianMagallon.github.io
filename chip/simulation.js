// Moves the particles, entirely on the graphics card.
//
// Every particle owns one pixel in two textures: one stores its position,
// the other its velocity. Each frame a shader reads both, works out the new
// values, and writes them to a second pair. Then the pairs swap.

import * as THREE from "three";

const VERTEX = /* glsl */ `
void main() {
  // One triangle that covers the whole texture.
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2D;

layout(location = 0) out vec4 outPosition; // xyz, brightness
layout(location = 1) out vec4 outVelocity; // xyz

uniform sampler2D uPosition;
uniform sampler2D uVelocity;
uniform sampler2D uTarget;
uniform float uDt;
uniform float uTime;
uniform float uReform;    // seconds to return to the target
uniform float uScatter;   // scatterIntensity
uniform float uActivity;  // 0 = pointer still, 1 = moving fast
uniform vec3 uRayOrigin;  // line from the camera through the pointer
uniform vec3 uRayDirection;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

// A swirling flow that never bunches particles together, which is what
// makes the scatter look like a fluid.
vec3 swirl(vec3 p, float t) {
  return vec3(
    sin(p.z + t) + cos(p.y - t * 0.7),
    sin(p.x + t * 0.8) + cos(p.z + t),
    sin(p.y - t) + cos(p.x + t * 0.6)
  );
}

void main() {
  ivec2 id = ivec2(gl_FragCoord.xy);
  vec4 position = texelFetch(uPosition, id, 0);
  vec3 velocity = texelFetch(uVelocity, id, 0).xyz;
  vec4 target = texelFetch(uTarget, id, 0);
  vec3 p = position.xyz;

  float random = hash(vec2(id));
  float push = uActivity * uScatter;

  if (push > 0.0) {
    // Straight away from the pointer, strongest close to it.
    vec3 away = p - uRayOrigin;
    away -= uRayDirection * dot(away, uRayDirection);
    float distance2 = dot(away, away);
    float near = exp(-distance2 / 0.55);
    // Some depth, so the burst isn't flat.
    vec3 burst = away / sqrt(distance2 + 0.01)
      + uRayDirection * (hash(vec2(id.yx) + 7.0) - 0.5) * 1.4;

    vec3 outward = p / (length(p) + 0.2);
    vec3 flow = swirl(p * 2.1, uTime * 0.6) + 0.5 * swirl(p * 4.7 + 3.0, uTime);

    vec3 force = burst * near * 26.0
      + outward * 2.2
      + flow * (0.8 + 3.0 * near);
    velocity += force * push * (0.35 + 1.3 * random) * uDt;
  }

  // Critically damped spring: the fastest way back without overshooting.
  //   x(t) = (x0 + (v0 + w x0) t) e^(-w t)
  // This is the exact solution, so it stays stable at any frame rate.
  // w = 6.6 / seconds leaves about 1% of the distance after that time. The
  // spring is loosened while the pointer moves so particles can fly.
  float w = 6.6 / uReform * (1.0 + 0.35 * random);
  w *= mix(1.0, 0.4, min(uActivity * 2.0, 1.0));
  vec3 x = p - target.xyz;
  vec3 k = velocity + w * x;
  float decay = exp(-w * uDt);

  outPosition.xyz = target.xyz + (x + k * uDt) * decay;
  outPosition.w = mix(target.w, position.w, exp(-4.0 * uDt));
  outVelocity = vec4((velocity - w * k * uDt) * decay, 0.0);
}`;

function dataTexture(data, size) {
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true;
  return texture;
}

export class Simulation {
  // `size` is the width and height of the textures: size * size particles.
  constructor(renderer, size) {
    this.renderer = renderer;
    this.size = size;

    // Phones without full-precision float targets use half precision.
    const gl = renderer.getContext();
    const type = gl.getExtension("EXT_color_buffer_float") ? THREE.FloatType : THREE.HalfFloatType;
    const makeTarget = () => new THREE.WebGLRenderTarget(size, size, {
      count: 2,
      type,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false
    });
    this.current = makeTarget();
    this.next = makeTarget();

    this.uniforms = {
      uPosition: { value: null },
      uVelocity: { value: null },
      uTarget: { value: null },
      uDt: { value: 0 },
      uTime: { value: 0 },
      uReform: { value: 1.5 },
      uScatter: { value: 1 },
      uActivity: { value: 0 },
      uRayOrigin: { value: new THREE.Vector3() },
      uRayDirection: { value: new THREE.Vector3(0, 0, -1) }
    };

    const geometry = new THREE.BufferGeometry();
    geometry.setDrawRange(0, 3);
    const triangle = new THREE.Mesh(geometry, new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending
    }));
    triangle.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(triangle);
    this.camera = new THREE.Camera();
  }

  get positions() { return this.current.textures[0]; }
  get velocities() { return this.current.textures[1]; }

  // Points for the particles to gather at: 4 numbers each (x, y, z,
  // brightness).
  setTargets(data) {
    this.uniforms.uTarget.value?.dispose();
    this.uniforms.uTarget.value = dataTexture(data, this.size);
  }

  // Puts every particle at the given points, standing still.
  place(data) {
    const start = dataTexture(data, this.size);
    const still = dataTexture(new Float32Array(data.length), this.size);
    for (let i = 0; i < 2; i++) {
      this.next.scissorTest = false;
      this.render(start, still, 0);
      this.swap();
    }
    start.dispose();
    still.dispose();
  }

  step(dt, count) {
    // Skip the rows of particles that aren't being drawn.
    this.next.scissorTest = true;
    this.next.scissor.set(0, 0, this.size, Math.ceil(count / this.size));
    this.render(this.positions, this.velocities, dt);
    this.swap();
  }

  render(positions, velocities, dt) {
    this.uniforms.uPosition.value = positions;
    this.uniforms.uVelocity.value = velocities;
    this.uniforms.uDt.value = dt;
    this.renderer.setRenderTarget(this.next);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
  }

  swap() {
    [this.current, this.next] = [this.next, this.current];
  }
}
