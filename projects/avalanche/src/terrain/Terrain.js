import * as THREE from 'three';

var PI = Math.PI;

/**
 * Creates terrain with given type and scale
 * @param {*} width width of the terrain
 * @param {*} length length of the terrain
 * @param {*} segments cut precision of the terrain
 * @param {*} terrainType id of the terrain type
 * @returns 
 */
export function createTerrain(width = 32, length = width, segments = 128, terrainType = 0) {
  const geometry = new THREE.PlaneGeometry(width, length, segments, segments);
  geometry.rotateX(-PI / 2);
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3); // RGB vec3
  const grassC = new THREE.Color(0x365b4b); // Color for lower end (greenish) rgb(54, 91, 75)
  const rockC = new THREE.Color(0x778990); // Color for the middle (grayish) rgb(119, 137, 144)
  const snowC = new THREE.Color(0xf2f7fa); // Color for the upper end (white) rgb(242, 247, 250)

  const color = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const height = terrainHeight(x, z, terrainType); // get terrain height at vec2(pos)
    pos.setY(i, height);

    const rockB = THREE.MathUtils.smoothstep(height, -15, -12); // Smooth blending of "rock" color
    const snowB = THREE.MathUtils.smoothstep(height, -14, 23); // Smooth blending of "snow" color

    color.copy(grassC) // Base texture is grass
      .lerp(rockC, rockB)
      .lerp(snowC, snowB); // Linear interpolation of the blending colors of rock and snow

    const textureSin = 0.25 * (2 + Math.sin(x * 0.21 + z * 0.13) + Math.sin(x * 0.39 - z * 0.27)); // Very basic sinusoidal texture
    color.multiplyScalar(0.91 + 0.16 * textureSin); // Modify the color to include the texture
    color.toArray(colors, i * 3);
  }
  // ThreeJS render parameters of a mesh
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Shape of the relief
const RELIEF_START = 24;
const RELIEF_END = 100;

/**
 * Creates the shape of the terrain at 2D pos (x,z)
 * @param {*} x pos coord x
 * @param {*} z pos coord z
 * @param {*} valleyCenter 
 * @returns the y coord at 2D pos (x, z)
 */
function terrainProfile(x, z, valleyCenter) {
  const zPos = THREE.MathUtils.clamp((z - RELIEF_START) / (RELIEF_END - RELIEF_START), 0, 1);
  const zBlend = THREE.MathUtils.smoothstep(z, RELIEF_START, RELIEF_END);
  const slopeDistance = z <= RELIEF_START
    ? z
    : RELIEF_START + (RELIEF_END - RELIEF_START) * (zPos - zPos ** 3 + 0.5 * zPos ** 4); // Polynom to compute a slope
  const valleyWalls = 0.002 * (x - valleyCenter) ** 2; // Computes how the side of the terrain go back up, forming a U shape
  const upperRidge = 0.9 * Math.exp(-(((z + 13) / 5.5) ** 2)); // how tall is the upper part
  const smallRelief = 0.11 * Math.sin(x * 0.2 + z * 0.15) + 1.6 * Math.sin(z * 0.07); // should the terrain have many small bumps
  const sideRelief = valleyWalls + upperRidge + smallRelief;
  return -0.32 * slopeDistance + sideRelief * (1 - zBlend);
}

/**
 * Forms a terrain with diagonal slope
 * @param {*} x 
 * @param {*} z 
 * @returns terrain height at 2D pos (x,z)
 */
export function terrainHeightDiag(x, z) {
  const valleyCenter = Math.sin((z + 8) * 0.23) + 2.8 * Math.sin((z + 8) * 0.11);
  return terrainProfile(x, z, valleyCenter);
}

/**
 * Forms a terrain with simple straight slope
 * @param {*} x 
 * @param {*} z 
 * @returns terrain height at 2D pos (x,z)
 */
export function terrainHeightBasic(x, z) {
  const valleyCenter = Math.sin((z + 8) * 0.23) - 2.8 * Math.sin((z + 8) * 0.11);
  return terrainProfile(x, z, valleyCenter - z);
}

/**
 * Forms a terrain with that splits the snow in two and with holes
 * @param {*} x 
 * @param {*} z 
 * @returns terrain height at 2D pos (x,z)
 */
export function terrainHeightComplex(x, z) {
  const base = terrainHeightDiag(x, z);
  const courseWindow = THREE.MathUtils.smoothstep(z, -55, -38) * (1 - THREE.MathUtils.smoothstep(z, 18, 36));
  // Spine params
  const spineLength = Math.exp(-(((z + 7) / 35) ** 4));
  const centralSpine = 5.5 * Math.exp(-((x / 3.5) ** 2)) * spineLength * courseWindow;
  const firstPeak = 7.5 * Math.exp(-(((x + 1.5) / 4.2) ** 2) - (((z + 20) / 7) ** 2));
  const secondPeak = 9 * Math.exp(-(((x - 1) / 3.6) ** 2) - (((z - 1) / 7) ** 2));
  // Hole params
  const holeRadius = Math.hypot((x + 12) / 8, (z - 15) / 9);
  const hole = -11 * Math.exp(-((holeRadius / 0.75) ** 2));
  const holeRim = 2.2 * Math.exp(-(((holeRadius - 1) / 0.18) ** 2));
  return base + centralSpine + firstPeak + secondPeak + hole + holeRim;
}

export function terrainHeight(x, y, terrainType) {
  switch (terrainType) {
    default:
    case 0:
      return terrainHeightDiag(x, y);
    case 1:
      return terrainHeightBasic(x, y);
    case 2:
      return terrainHeightComplex(x, y);
  }
}
