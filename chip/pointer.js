// Turns mouse and touch input into where the pointer is and how hard it
// pushes the particles.

import * as THREE from "three";

const STOPPED_AFTER = 0.1;    // seconds without movement
const TAP_BURST = 0.18;       // seconds a tap keeps pushing

export class Pointer {
  constructor(surface) {
    this.surface = surface;
    this.position = new THREE.Vector2(); // -1 to 1 on both axes
    this.activity = 0;                   // 0 to 1, how hard it pushes
    this.lastMove = null;
    this.press = null;
    this.burstFor = 0;
    this.idleFor = Infinity;
    this.speed = 0;
  }

  listen() {
    const { surface } = this;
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
  }

  moved({ clientX: x, clientY: y, timeStamp }) {
    const box = this.surface.getBoundingClientRect();
    this.position.set(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2);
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

  update(dt, still) {
    this.idleFor += dt;
    let goal = this.idleFor < STOPPED_AFTER ? Math.min(0.35 + this.speed * 0.5, 1) : 0;
    if (this.burstFor > 0) goal = 1;
    if (still) goal = 0;
    this.burstFor -= dt;
    // Quick to start, and quicker to let go.
    this.activity += (goal - this.activity) * (1 - Math.exp(-dt * (goal > this.activity ? 14 : 30)));
    if (this.activity < 0.001) { this.activity = 0; this.speed = 0; }
  }
}
