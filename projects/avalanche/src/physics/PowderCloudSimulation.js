import * as THREE from 'three';

const PLUMES_PER_EMISSION = 12;
const PLUME_LIFETIME_MIN = 32;
const PLUME_LIFETIME_RANGE = 16;
const PLUME_VERTICAL_GRAVITY = 0.07;
const PLUME_VERTICAL_DAMPING = 0.2;
const PLUME_EXPANSION = 3.4;
const PLUME_EXPANSION_RATE = 4;
const PLUME_FLOW_CARRY = 0.04;
const PLUME_X_SPREAD = 3.5;
const PLUME_Z_SPREAD = 1.6;
const PLUME_DRAG_START = 0.12;
const PLUME_DRAG_OVER_LIFETIME = 0.9;
const PLUME_UPWARD_BIAS = 3.6;

export class PowderCloudSimulation {
  constructor(count = 4200) {
    this.count = count; // Number of particules
    this.positions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    this.scales = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.opacity = new Float32Array(count);
    this.cursor = 0;
    this.turbulence = 0.25;
    this.dummy = new THREE.Object3D();

    const geometry = new THREE.SphereGeometry(1, 14, 10);
    this.opacityAttribute = new THREE.InstancedBufferAttribute(this.opacity, 1);
    geometry.setAttribute('instanceOpacity', this.opacityAttribute);
    // Create the white transparent material to emulate a gas (two-phase air/snow)
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff, transparent: true, opacity: 0.36, depthWrite: false, roughness: 1
    });
    // Editing of the vertex and fragment shaders to edit opacity of the cloud ellipsis
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float instanceOpacity;\nvarying float vInstanceOpacity;'
        )
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInstanceOpacity = instanceOpacity;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vInstanceOpacity;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vInstanceOpacity;');
    };
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.plumeColor = new THREE.Color();
    for (let i = 0; i < count; i++) this.writePlume(i, 0); // Hides all plume clouds
  }

  /**
   * Emits new groups of plume clouds
   * @param {number} x 
   * @param {number} y 
   * @param {number} z 
   * @param {number} vx x velocity
   * @param {number} vz z velocity
   * @param {number} amount
   */
  emit(x, y, z, vx, vz, amount = 1) {
    for (let group = 0; group < amount; group++) {
      for (let plume = 0; plume < PLUMES_PER_EMISSION; plume++) {
        const i = this.cursor;
        this.cursor = (this.cursor + 1) % this.count;
        const p = i * 3;
        const angle = Math.random() * Math.PI * 2;
        const verticalDirection = Math.random() * 2 - 1;
        const horizontalDirection = Math.sqrt(1 - verticalDirection * verticalDirection);
        const driftSpeed = 0.7 + Math.random() * 0.8;
        const spread = plume === 0 ? 0.18 : 0.45 + Math.random() * 1.1;
        const size = plume === 0 ? 1.65 + Math.random() * 0.4 : 1 + Math.random() * 0.6;

        this.positions[p] = x + Math.cos(angle) * spread;
        this.positions[p + 1] = y + Math.random() * 0.35;
        this.positions[p + 2] = z + Math.sin(angle) * spread;

        this.velocities[p] = vx * PLUME_FLOW_CARRY + Math.cos(angle) * horizontalDirection * driftSpeed * PLUME_X_SPREAD;
        this.velocities[p + 1] = PLUME_UPWARD_BIAS + verticalDirection * driftSpeed;
        this.velocities[p + 2] = vz * PLUME_FLOW_CARRY + Math.sin(angle) * horizontalDirection * driftSpeed * PLUME_Z_SPREAD;

        this.scales[p] = size * (0.9 + Math.random() * 0.3);
        this.scales[p + 1] = size * (0.65 + Math.random() * 0.3);
        this.scales[p + 2] = size * (0.9 + Math.random() * 0.3);

        this.life[i] = PLUME_LIFETIME_MIN + Math.random() * PLUME_LIFETIME_RANGE;
        this.maxLife[i] = this.life[i];
        
        this.plumeColor.setRGB(
          0.96 + Math.random() * 0.04,
          0.92 + Math.random() * 0.08,
          0.9 + Math.random() * 0.1
        );
        this.mesh.setColorAt(i, this.plumeColor);
        this.writePlume(i, 1, 1);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.opacityAttribute.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /**
   * Writes data to the plume of given index
   * @param {number} index index of the plume/ellipsis
   * @param {number} scale scale of the ellipsis
   * @param {number} opacity opacity of the ellipsis
   */
  writePlume(index, scale, opacity = scale > 0 ? 1 : 0) {
    const p = index * 3;
    this.opacity[index] = opacity;
    this.dummy.position.set(this.positions[p], this.positions[p + 1], this.positions[p + 2]);
    this.dummy.scale.set(
      this.scales[p] * scale,
      this.scales[p + 1] * scale,
      this.scales[p + 2] * scale
    );
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(index, this.dummy.matrix);
  }

  /**
   * updates the powder snow cloud simulation advancing of a delta time dt
   * @param {number} dt delta time
   * @param {Function} terrainHeight pointer to the function that calc height y at (x,z)
   * @param {number} intensity intensity of movement of the cloud
   */
  step(dt, terrainHeight, intensity = 1) {

    const time = performance.now() * 0.00025;
    const calmness = 1 - Math.max(0, Math.min(1, intensity));

    for (let i = 0; i < this.count; i++) { // Foreach plume

      this.life[i] -= dt;
      if (this.life[i] > 0) { // Discard expired plumes

        const age = Math.min(1, 1 - this.life[i] / this.maxLife[i]);
        const yetToLive = 1 - age;
        const plumeActivity = intensity * yetToLive;
        
        const indexX = i * 3;
        const indexY = indexX + 1;
        const indexZ = indexX + 2;
        const x = this.positions[indexX];
        const z = this.positions[indexZ];

        const horizontalVelocityFactor = this.turbulence * 0.35 * plumeActivity * dt;

        this.velocities[indexX] += Math.sin(z * 0.7 + time) * horizontalVelocityFactor;
        this.velocities[indexZ] += Math.cos(x * 0.6 + time) * horizontalVelocityFactor;
        this.velocities[indexY] -= PLUME_VERTICAL_GRAVITY * dt;

        const dragTime = PLUME_DRAG_START + age * PLUME_DRAG_OVER_LIFETIME;
        const horizontalDamping = Math.exp(-(dragTime + calmness * 0.15) * dt); // e^[ -(t + (1-i) * 0.15) * dt ] ; i = intensity factor of the cloud
        const verticalDamping = Math.exp(-(dragTime + PLUME_VERTICAL_DAMPING) * dt); // e^[ -(t + D) * dt ] ; D: Vertical Dampling factor

        this.velocities[indexX] *= horizontalDamping;
        this.velocities[indexY] *= verticalDamping;
        this.velocities[indexZ] *= horizontalDamping;

        this.positions[indexX] += this.velocities[indexX] * dt;
        this.positions[indexY] += this.velocities[indexY] * dt;
        this.positions[indexZ] += this.velocities[indexZ] * dt;

        // If the plume if going under the map, discard it
        if (this.positions[indexY] < terrainHeight(this.positions[indexX], this.positions[indexZ]) + 0.12) {
          this.life[i] = 0;
          this.writePlume(i, 0, 0);
        } else {
          // 1 - e^[ R * t ] 
          // ---------------
          //     e^[ R ]
          const expansionProgress = (1 - Math.exp(-PLUME_EXPANSION_RATE * age)) / (1 - Math.exp(-PLUME_EXPANSION_RATE)); // 
          const expansion = 1 + expansionProgress * PLUME_EXPANSION;
          const opacity = yetToLive * yetToLive;
          this.writePlume(i, expansion, opacity);
        }
      } else {
        this.life[i] = 0;
        this.writePlume(i, 0, 0);
      }
    }
    // Tells ThreeJS the buffers were updated
    this.mesh.instanceMatrix.needsUpdate = true;
    this.opacityAttribute.needsUpdate = true;
  }

  /**
   * Resets the cloud
   */
  reset() {
    this.life.fill(0);
    this.positions.fill(0);
    this.opacity.fill(0);
    this.cursor = 0;
    for (let i = 0; i < this.count; i++) this.writePlume(i, 0, 0);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.opacityAttribute.needsUpdate = true;
  }
}
