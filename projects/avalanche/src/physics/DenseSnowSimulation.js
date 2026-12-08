const RUNOUT_SLOPE_THRESHOLD = 0.04;
const FLAT_RUNOUT_FRICTION_MULTIPLIER = 24;
const EPSILON = 0.001;

export class DenseSnowSimulation {

  constructor(size = 64, radius = 5,
    worldWidth = 32, worldLength = worldWidth,
    startingX = -worldWidth / 2, startingZ = -worldLength / 2,
    initialSnowZ = -9
  ) {
    this.size = size;
    this.radius = radius;
    this.worldWidth = worldWidth;
    this.worldLength = worldLength;
    this.cellSizeX = worldWidth / (size - 1);
    this.cellSizeZ = worldLength / (size - 1);
    this.startingX = startingX;
    this.startingZ = startingZ;
    this.initialSnowZ = initialSnowZ;
    const count = size * size;
    this.height = new Float32Array(count);
    this.vx = new Float32Array(count);
    this.vz = new Float32Array(count);
    this.nextH = new Float32Array(count);
    this.nextVx = new Float32Array(count);
    this.nextVz = new Float32Array(count);
    this.friction = 0.55;
    this.gravity = 9.81;
    this.gravityScale = 1;
    this.initialDepth = 1.15;
    this.reset();
  }

  index(x, z) { return z * this.size + x; }

  /**
   * Resets the dense snow simulatiopn
   */
  reset() {
    this.height.fill(0);
    this.vx.fill(0);
    this.vz.fill(0);
    // Initial snow mass, spread across the upper slope
    const cx = Math.floor(this.size * 0.5);
    const cz = Math.round((this.initialSnowZ - this.startingZ) / this.cellSizeZ);
    const radiusX = this.radius / this.cellSizeX;
    const radiusZ = this.radius * 0.5 / this.cellSizeZ;
    for (let z = 0; z < this.size; z++) {
      for (let x = 0; x < this.size; x++) {
        const dx = (x - cx) / radiusX;
        const dz = (z - cz) / radiusZ;
        const r2 = dx * dx + dz * dz;
        if (r2 < 3.2) this.height[this.index(x, z)] = this.initialDepth * Math.exp(-r2 * 0.7);
      }
    }
  }

  step(dt, terrainHeight) {
    const n = this.size;
    this.nextH.fill(0);
    this.nextVx.fill(0);
    this.nextVz.fill(0);

    // Get the mass and movement towards the bottom of the local gradient
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const id = this.index(x, z);
        const h = this.height[id];
        if (h < 0.0001) continue;

        const worldX = this.startingX + x * this.cellSizeX;
        const worldZ = this.startingZ + z * this.cellSizeZ;

        // Get the local gradient
        const gradientX = (terrainHeight(worldX + this.cellSizeX, worldZ) - terrainHeight(worldX - this.cellSizeX, worldZ)) / (2 * this.cellSizeX);
        const gradientZ = (terrainHeight(worldX, worldZ + this.cellSizeZ) - terrainHeight(worldX, worldZ - this.cellSizeZ)) / (2 * this.cellSizeZ);

        // Save neighbor heights
        const leftH = this.height[this.index(Math.max(0, x - 1), z)];
        const rightH = this.height[this.index(Math.min(n - 1, x + 1), z)];
        const backH = this.height[this.index(x, Math.max(0, z - 1))];
        const frontH = this.height[this.index(x, Math.min(n - 1, z + 1))];

        const depthGradientX = (rightH - leftH) / (2 * this.cellSizeX);
        const depthGradientZ = (frontH - backH) / (2 * this.cellSizeZ);

        const slopeLength = Math.hypot(gradientX, gradientZ);
        const slopeScale = this.gravity * this.gravityScale / Math.sqrt(1 + slopeLength * slopeLength);
        const pressureScale = this.gravity * this.gravityScale * 0.2;
        
        let ax = -slopeScale * gradientX - pressureScale * depthGradientX;
        let az = -slopeScale * gradientZ - pressureScale * depthGradientZ;

        const speed = Math.hypot(this.vx[id], this.vz[id]);

        // compute friction force and add it to the accel
        const runoutFriction = slopeLength < RUNOUT_SLOPE_THRESHOLD ? FLAT_RUNOUT_FRICTION_MULTIPLIER : 1;
        const frictionForce = this.friction * this.gravity * 0.22 * runoutFriction;

        if (speed > EPSILON) {
          ax -= frictionForce * this.vx[id] / speed;
          az -= frictionForce * this.vz[id] / speed;

        } else {
          const force = Math.hypot(ax, az); // Compute force
          if (force <= frictionForce) {
            ax = 0;
            az = 0;
          } else {
            ax -= frictionForce * ax / force;
            az -= frictionForce * az / force;
          }
        }

        // Velocities
        let vx = this.vx[id] + ax * dt;
        let vz = this.vz[id] + az * dt;
        if (vx * this.vx[id] + vz * this.vz[id] < 0 && speed < this.friction * this.gravity * 0.22 * dt) {
          vx = 0;
          vz = 0;
        }
        
        // Handle air friction, slows down the movement
        const airDrag = Math.exp(-0.4 * dt);
        vx *= airDrag;
        vz *= airDrag;

        const nextX = x + vx * dt / this.cellSizeX;
        const nextZ = z + vz * dt / this.cellSizeZ;

        const x0 = Math.floor(nextX);
        const z0 = Math.floor(nextZ);
        const tx = nextX - x0;
        const tz = nextZ - z0;

        for (let dz = 0; dz <= 1; dz++) {
          for (let dx = 0; dx <= 1; dx++) {

            const targetX = x0 + dx, targetZ = z0 + dz;

            if (targetX < 0 || targetX >= n || targetZ < 0 || targetZ >= n) continue;

            const weightX = dx === 0 ? 1 - tx : tx;
            const weightZ = dz === 0 ? 1 - tz : tz;

            const movedDepth = h * weightX * weightZ;
            const targetId = this.index(targetX, targetZ);
            
            this.nextH[targetId] += movedDepth;
            this.nextVx[targetId] += movedDepth * vx;
            this.nextVz[targetId] += movedDepth * vz;
          }
        }
      }
    }

    for (let id = 0; id < this.height.length; id++) {
      const depth = this.nextH[id];
      this.height[id] = depth;

      if (depth > EPSILON / 10.0) {

        this.vx[id] = this.nextVx[id] / depth;
        this.vz[id] = this.nextVz[id] / depth;

      } else {
        
        this.vx[id] = 0;
        this.vz[id] = 0;
      }
    }
  }

  getSpeed(index) { return Math.hypot(this.vx[index], this.vz[index]); }
}
