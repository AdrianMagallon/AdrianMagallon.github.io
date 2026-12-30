// How the shape is seen: camera distance, parallax and a slow sway.

import * as THREE from "three";

export class View {
  // `shape` is the object that sways.
  constructor(shape) {
    this.shape = shape;
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    this.look = new THREE.Vector2(); // the pointer, smoothed
    this.distance = 1;
    this.fitDistance = 1;
    this.raycaster = new THREE.Raycaster();
    this.inverse = new THREE.Matrix4();
  }

  resize(width, height, targets) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.fit(targets);
    this.distance = this.fitDistance;
  }

  // Finds the camera distance at which the whole shape is on screen. In
  // portrait the outer traces may run off the sides, so that the chip
  // itself isn't tiny. `targets` is empty until a shape has loaded.
  fit(targets) {
    const { aspect, fov } = this.camera;
    const slope = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const vertical = slope * 0.84;
    const horizontal = slope * aspect * (aspect < 1 ? 1.4 : 0.95);
    if (!targets) {
      this.fitDistance = 1.6 / vertical;
      return;
    }
    let distance = 3;
    const last = Math.min(targets.length, 80000);
    for (let i = 0; i < last; i += 4) {
      const x = Math.abs(targets[i]), y = Math.abs(targets[i + 1]), z = targets[i + 2];
      distance = Math.max(distance, z + y / vertical, z + x / horizontal);
    }
    this.fitDistance = distance;
  }

  update(dt, time, pointer, still) {
    // Parallax, plus a slow sway so the shape never looks like a picture.
    const follow = 1 - Math.exp(-dt * 3);
    this.look.x += ((still ? 0 : pointer.x) - this.look.x) * follow;
    this.look.y += ((still ? 0 : pointer.y) - this.look.y) * follow;
    this.distance += (this.fitDistance - this.distance) * (still ? 1 : follow);
    this.camera.position.set(this.look.x * 0.55, this.look.y * 0.35, this.distance);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    this.shape.rotation.y = still ? 0 : Math.sin(time * 0.3) * 0.1;
    this.shape.updateMatrixWorld();
  }

  // The line under the pointer, as seen from the turning shape.
  rayThrough(pointer) {
    this.raycaster.setFromCamera(pointer, this.camera);
    return this.raycaster.ray.applyMatrix4(this.inverse.copy(this.shape.matrixWorld).invert());
  }
}
