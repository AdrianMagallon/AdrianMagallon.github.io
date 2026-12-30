// How each particle is drawn: size, motion blur, light pulses, depth and
// the fade behind the text.

export const VERTEX = /* glsl */ `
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

export const FRAGMENT = /* glsl */ `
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
