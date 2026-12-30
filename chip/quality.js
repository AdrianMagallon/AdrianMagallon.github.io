// Decides when a device is too slow for the number of particles it draws.

const SLOW_FRAME = 22;        // milliseconds
const FEWEST_PARTICLES = 60000;

export class Quality {
  constructor() {
    this.adaptive = true;
    this.frameAverage = 16;
    this.slowFor = 0;
  }

  // Takes the time since the last frame and the current particle count.
  // Returns a lower count when the device can't keep up, otherwise null.
  check(elapsed, count) {
    if (elapsed > 250) return null; // a pause, not a slow frame
    this.frameAverage += (elapsed - this.frameAverage) * 0.05;
    this.slowFor = this.frameAverage > SLOW_FRAME ? this.slowFor + elapsed : 0;
    if (!this.adaptive || this.slowFor < 1500 || count <= FEWEST_PARTICLES) return null;
    this.slowFor = 0;
    return Math.max(count * 0.7, FEWEST_PARTICLES);
  }
}
