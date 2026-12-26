// ===== EDIT THIS FILE =====
// Settings for the particle hero on the homepage and on /chip/. The
// "Settings" button on /chip/ changes the same values live, and its "Copy
// settings" button gives you text you can paste over the matching lines here.

export const CONFIG = {
  // Words drawn in outline on top of the particles.
  text: "Adrian Magallon",

  // What the particles build. One of:
  //   "chip", "lotus", "sphere", "cube", "tree", "wave"
  //   "text"   the words in `text`, as particles
  //   "image"  the outline of the SVG or PNG in `image`
  //   "model"  the 3D model in `model`
  shape: "chip",

  // Files for the "image" and "model" shapes, relative to this folder,
  // e.g. "logo.svg" or "rover.glb". A model must be a single .glb file
  // without Draco or Meshopt compression.
  image: "",
  model: "",

  // How many particles to draw. If a device can't keep up, the page lowers
  // this by itself.
  particleCount: 250000,

  // How far particles fly when the pointer moves. 0 turns it off.
  scatterIntensity: 1,

  // Seconds to get back into shape once the pointer stops.
  reformSeconds: 1.5,

  // Pulses of light that run along the chip's traces. Brightness 0 turns
  // them off.
  signalSpeed: 0.8,
  signalBrightness: 1,

  // Particle size in pixels.
  particleSize: 1.5,

  // These match the cream cards and blue grid in css/style.css. Set grid to
  // "transparent" for a plain background.
  color: "#f7f3e9",
  background: "#0e1a2b",
  grid: "#16283f"
};
