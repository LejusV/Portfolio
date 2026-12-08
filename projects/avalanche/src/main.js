import * as THREE from 'three';

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { DenseSnowSimulation } from './physics/DenseSnowSimulation.js';
import { PowderCloudSimulation } from './physics/PowderCloudSimulation.js';
import { createTerrain, terrainHeight } from './terrain/Terrain.js';

import Stats from 'three/addons/libs/stats.module.js';

const mount = document.querySelector('#scene');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x141617); // rgb(20, 22, 23)
scene.fog = new THREE.Fog(0xd5e7ee, 175, 340); // rgb(213, 231, 238)

const stats = new Stats();
stats.showPanel(0); // 0: fps, 1: ms, 2: mb, 3+: custom
document.body.appendChild(stats.dom);

// Init camera
const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 450);
camera.position.set(42, 72, 122);

// Init WEBGL renderer
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
mount.appendChild(renderer.domElement);

// Init controls
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -1, 24);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.49;

// Add lights to the scene to have a nice view
scene.add(new THREE.HemisphereLight(0xeaf7ff, 0x64715e, 1.7));
const sun = new THREE.DirectionalLight(0xfff1d8, 2.4);
sun.position.set(-24, 42, -20);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -72;
sun.shadow.camera.right = 72;
sun.shadow.camera.top = 72;
sun.shadow.camera.bottom = -72;
sun.shadow.camera.near = 0.1;
sun.shadow.camera.far = 220;
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.normalBias = 0.03;
scene.add(sun);

// Init terrain params
let terrainType = 0;
const getTerrainHeight = (x, z) => terrainHeight(x, z, terrainType);
const worldWidth = 120;
const worldLength = 200;
let terrain;

// Building laterials
const town = new THREE.Group();
const buildingMat = new THREE.MeshStandardMaterial({ color: 0x95a1a6, roughness: 0.88 }); // rgb(135, 153, 160)
const roofMat = new THREE.MeshStandardMaterial({ color: 0x401913, roughness: 0.78 }); // rgb(67, 87, 98)
const windowMat = new THREE.MeshStandardMaterial({ color: 0xe8e2a9, emissive: 0x264857, roughness: 0.32, metalness: 0.12 }); // rgb(169, 217, 232)

// Build each building
for (let i = 0; i < 81; i++) {
  const width = 1.3 + Math.random() * 2;
  const height = 0.65 + Math.random() * 10;
  const depth = 1.0 + Math.random() * 2;

  const x = - 10 - i/9 + (i % 9) * 3.7;
  const z = 60 + Math.floor(i / 9) * 3.5;
  const ground = getTerrainHeight(x, z);

  const building = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), buildingMat);

  building.position.set(x, ground + height / 2, z);
  building.castShadow = true;
  building.receiveShadow = true;
  town.add(building);

  // Build roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, 0.11, depth + 0.16), roofMat);
  roof.position.set(x, ground + height + 0.055, z);
  roof.castShadow = true;
  town.add(roof);

  // Place windows
  for (const windowOffset of [-0.25, 0.25]) {
    let h_ = 0;
    while (h_ < height * 0.8) {
      const window = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.22, 0.34, depth * 1.035), windowMat
      );
      window.position.set(x + width * windowOffset, ground + height * 0.1 + h_, z - 0.015);
      town.add(window);
      h_++;
    }
  }
}
scene.add(town);

// Slope parameters
const startingX = -worldWidth / 2;
const startingZ = -worldLength / 1.1; // Preserve the original upper-slope release offset.
const gridStartingZ = -worldLength / 2;
const initialSnowZ = startingZ + worldLength / 2 - 9;

// Init the two snow layers
const denseSim = new DenseSnowSimulation(
  320, 10, worldWidth, worldLength, startingX, gridStartingZ, initialSnowZ
);
const cloudSim = new PowderCloudSimulation(5600);
scene.add(cloudSim.mesh);

const n = denseSim.size;
const dim = n * n;

const plumeCandidateIds = new Int32Array(dim);
const plumeCandidateWeights = new Float32Array(dim);

const snowGeometry = new THREE.BufferGeometry(); // Geometry buffer of ThreeJS
const vertices = new Float32Array(dim * 3);
const snowIndices = new Uint32Array((n - 1) * (n - 1) * 6);

// Fill in the vertices data with terrain data
for (let z = 0; z < n; z++) {
  for (let x = 0; x < n; x++) {
    const id = z * n + x, p = id * 3;
    const wx = startingX + x * denseSim.cellSizeX;
    const wz = gridStartingZ + z * denseSim.cellSizeZ;
    vertices[p] = wx;
    vertices[p + 1] = getTerrainHeight(wx, wz);
    vertices[p + 2] = wz;
  }
}

snowGeometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3)); // Each position has 3 coords to buffer
snowGeometry.setIndex(new THREE.BufferAttribute(snowIndices, 1));
snowGeometry.setDrawRange(0, 0);
snowGeometry.computeVertexNormals(); // Let ThreeJS compute normals
const denseSnowMesh = new THREE.Mesh(snowGeometry, new THREE.MeshStandardMaterial({ color: 0xbad5ff, roughness: 0.78, metalness: 0, side: THREE.DoubleSide })); // 0xbad5ff
denseSnowMesh.castShadow = true;
scene.add(denseSnowMesh);

let playing = false;
let speed = 1;
let time = 0; // in seconds
let plumeEmissions = 0;
let plumeSamples = 0;
let intensity = 0;
const status = document.querySelector('#status');

/**
 * Update the powder-snow layer (plumes) advancing the sim of delta time
 * @param {number} dt delta time
 * @returns speed factor of plumes
 */
function updatePowderPlumes(dt) {
  const minSpeed = 0.25;
  const frontRowWidth = 5;
  const plumesPerSpeed = 4.5;

  let totalSnow = 0;
  let momentumX = 0;
  let momentumZ = 0;

  for (let id = 0; id < denseSim.height.length; id++) {
    const depth = denseSim.height[id];
    if (depth <= 0.025) continue;
    totalSnow += depth;
    momentumX += depth * denseSim.vx[id];
    momentumZ += depth * denseSim.vz[id];
  }

  if (totalSnow === 0) {
    plumeEmissions = 0;
    return 0;
  }

  const meanVx = momentumX / totalSnow;
  const meanVz = momentumZ / totalSnow;
  const avalancheSpeed = Math.hypot(meanVx, meanVz); // sqrt(meanVx² + meanVz²)
  if (avalancheSpeed < minSpeed) { // If no speed we return 0 and create no more plume
    plumeEmissions = 0;
    return 0;
  }

  
  const flowX = meanVx / avalancheSpeed;
  const flowZ = meanVz / avalancheSpeed;
  let candidateCount = 0;
  let totalWeight = 0;
  
  // Calculate the front row snow projection from dense layer to the powder-snow layer
  let frontProjection = -Infinity;
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const id = z * n + x;
      if (denseSim.height[id] > 0.025 && denseSim.getSpeed(id) >= minSpeed) {
        const wx = startingX + x * denseSim.cellSizeX;
        const wz = gridStartingZ + z * denseSim.cellSizeZ;
        frontProjection = Math.max(frontProjection, wx * flowX + wz * flowZ);
      }
      // 
      const depth = denseSim.height[id];
      const snowSpeed = denseSim.getSpeed(id);
      if (depth <= 0.025 || snowSpeed < minSpeed) continue;
      const wx = startingX + x * denseSim.cellSizeX;
      const wz = gridStartingZ + z * denseSim.cellSizeZ;
      const projection = wx * flowX + wz * flowZ;
      const edgeWeight = Math.max(0, 1 - (frontProjection - projection) / frontRowWidth);
      if (edgeWeight <= 0) continue;

      const weight = depth * snowSpeed * (0.25 + 0.75 * edgeWeight);
      // Assign a plume to this projection
      plumeCandidateIds[candidateCount] = id;
      plumeCandidateWeights[candidateCount] = weight;
      candidateCount++;
      totalWeight += weight;
    }
  }

  if (candidateCount === 0 || totalWeight === 0) return 0;

  // Increase emmissions based on the avalanche speed and the plume per speed factor (and delta time)
  plumeEmissions += avalancheSpeed * dt * plumesPerSpeed;
  const emissionCount = Math.min(20, Math.floor(plumeEmissions));
  plumeEmissions -= emissionCount;
  if (plumeEmissions >= 1) plumeEmissions %= 1;


  for (let emission = 0; emission < emissionCount; emission++) {
    let targetWeight = Math.random() * totalWeight;
    let candidate = 0;
    while (candidate < candidateCount - 1 && targetWeight >= plumeCandidateWeights[candidate]) {
      targetWeight -= plumeCandidateWeights[candidate];
      candidate++;
    }

    const id = plumeCandidateIds[candidate];
    const x = id % n;
    const z = Math.floor(id / n);
    const wx = startingX + x * denseSim.cellSizeX;
    const wz = gridStartingZ + z * denseSim.cellSizeZ;
    const depth = denseSim.height[id];
    cloudSim.emit( // Emits new plumes at location
      wx,
      getTerrainHeight(wx, wz) + depth * 1.6 + 0.2,
      wz,
      denseSim.vx[id],
      denseSim.vz[id]
    );
  }

  return Math.min(1, avalancheSpeed / 3);
}

/**
 *  Update the geometry buffer and tell ThreeJS to recalc the normals
 */
function updateSnowGeometry() {

  const attr = snowGeometry.attributes.position;

  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {

      const id = z * n + x;
      const p = id * 3;
      const wx = attr.array[p];
      const wz = attr.array[p + 2];
      const depth = denseSim.height[id];
      const visibleDepth = 1.5 * (1 - Math.exp(-depth / 1.5));
      const snowHeight = depth > 0.001 ? visibleDepth + 0.025 : 0;
      attr.array[p + 1] = getTerrainHeight(wx, wz) + snowHeight;
    }
  }
  attr.needsUpdate = true;

  let indexCount = 0;
  for (let z = 0; z < n - 1; z++) {
    for (let x = 0; x < n - 1; x++) {
      const id = z * n + x;
      
      // Average the cell depth with neighbor cells to get a somewhat flat surface
      const cellDepth = (denseSim.height[id] + denseSim.height[id + 1] + denseSim.height[id + n] + denseSim.height[id + n + 1]) * 0.25;

      if (cellDepth < 0.0015) continue;

      const a = id;
      const b = id + 1;
      const c = id + n;
      const d = id + n + 1;

      snowIndices[indexCount++] = a;
      snowIndices[indexCount++] = c;
      snowIndices[indexCount++] = b;
      snowIndices[indexCount++] = b;
      snowIndices[indexCount++] = c;
      snowIndices[indexCount++] = d;
    }
  }
  snowGeometry.index.needsUpdate = true;
  snowGeometry.setDrawRange(0, indexCount);
  snowGeometry.computeVertexNormals();
}

/**
 * Resets the whole simulation and pauses it
 */
function reset() {
  playing = false;
  denseSim.reset();
  cloudSim.reset();
  scene.remove(terrain);
  terrain = createTerrain(worldWidth, worldLength, 280, terrainType);
  scene.add(terrain);
  time = 0;
  plumeEmissions = 0;
  plumeSamples = 0;
  intensity = 0;
  updateSnowGeometry();
  status.textContent = 'Reset · Click on Start';
}

function start() { playing = true; status.textContent = 'Playing simulation'; }

function pause() { playing = false; status.textContent = 'Paused'; }

/*** UI HANDLING START ***/
document.querySelector('#startButton').addEventListener('click', start);
document.querySelector('#pauseButton').addEventListener('click', pause);
document.querySelector('#resetButton').addEventListener('click', reset);
document.querySelector('#speedSlider').addEventListener('input', (e) => {
  speed = Number(e.target.value);
  document.querySelector('#speedValue').textContent = `${speed.toFixed(2)}×`;
});
document.querySelector('#radiusSlider').addEventListener('input', (e) => {
  reset();
  denseSim.radius = Number(e.target.value);
  document.querySelector('#radiusValue').textContent = `${denseSim.radius.toFixed(0)} m`;
});
document.querySelector('#depthSlider').addEventListener('input', (e) => {
  const nextDepth = Number(e.target.value);
  const depthScale = nextDepth / denseSim.initialDepth;
  denseSim.initialDepth = nextDepth;
  for (let i = 0; i < denseSim.height.length; i++) denseSim.height[i] *= depthScale;
  updateSnowGeometry();
  document.querySelector('#depthValue').textContent = `${denseSim.initialDepth.toFixed(2)} m`;
});
document.querySelector('#frictionSlider').addEventListener('input', (e) => {
  denseSim.friction = Number(e.target.value);
  document.querySelector('#frictionValue').textContent = denseSim.friction.toFixed(2);
});
document.querySelector('#gravitySlider').addEventListener('input', (e) => {
  denseSim.gravityScale = Number(e.target.value);
  document.querySelector('#gravityValue').textContent = `${denseSim.gravityScale.toFixed(2)}×`;
});
document.querySelector('#turbulenceSlider').addEventListener('input', (e) => {
  cloudSim.turbulence = Number(e.target.value);
  document.querySelector('#turbulenceValue').textContent = cloudSim.turbulence.toFixed(2);
});
document.querySelector('#terrainSlider').addEventListener('input', (e) => {
  terrainType = Number(e.target.value);
  reset();
  document.querySelector('#terrainValue').textContent = terrainType.toFixed(0);
});
/*** UI HANDLING END ***/

const clock = new THREE.Timer(); // Use the ThreeJS timer

/**
 * Animates the simulation
 */
function animate() {
  
  stats.begin()
  clock.update();
  requestAnimationFrame(animate);
  const rawDt = 2 * Math.min(clock.getDelta(), 0.04);
  const dt = rawDt * speed;
  if (playing) {
    // sub-steb to avoid weird behaviours when going faster
    const substeps = 2;
    for (let s = 0; s < substeps; s++) {
      const hdt = dt / substeps;
      denseSim.step(hdt, getTerrainHeight);
      time += hdt;
    }
    plumeSamples += dt;
    if (plumeSamples >= 0.08) {
      intensity = updatePowderPlumes(plumeSamples);
      plumeSamples = 0;
    }
    cloudSim.step(dt, getTerrainHeight, intensity);
    updateSnowGeometry();
    status.textContent = `Playing simulation · ${time.toFixed(1)} s`;
  }
  controls.update();
  renderer.render(scene, camera);
  stats.end();
}

// Start the simulation on load
animate();


// Handle potential window resizing
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// Reset on load
reset();
