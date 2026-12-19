import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import {
  createBarrenGroundTexture,
  createBusSignTexture,
  createBusHeadSignTexture,
  createLivingWallTexture,
  createSolarPanelTexture,
  createSedumRoofTexture,
} from './textures.js';

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth value noise for the Ile-Alatau alpine ridge silhouette
function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function vnoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbmRidge(x, z) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < 4; i++) {
    const n = 1.0 - Math.abs(vnoise(x * freq, z * freq) * 2.0 - 1.0);
    sum += n * n * amp;
    freq *= 2.05;
    amp *= 0.48;
  }
  return sum;
}

export class JasylStreetScene {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onProgress = callbacks.onProgress || (() => {});
    this.onReady = callbacks.onReady || (() => {});
    this.onMetrics = null;

    this.morph = 1.0;
    this.targetMorph = 1.0;
    this.windOn = false;
    this.rainOn = false;
    this.tod = 'day';
    this.autoOrbit = false;
    this.activeFly = null;
    this.clock = new THREE.Clock();
    this.elapsed = 0;

    this.swayTrees = [];
    this.ledMaterials = [];
    this.windowEmissives = [];
    this.afterGroups = [];
    this.beforeGroups = [];
    this.windPulses = [];
    this.lampLights = [];
    this.percolationDrops = [];
    this.pbr = {};
    this.models = {};
    this.envs = {};

    this._initRenderer();
    this._initLights();
    this._initCanvasTextures();
    this._initControls();

    this.running = true;
    this._tick();

    // Load real CC0 HDRIs, PBR textures & GLB/GLTF models, then build scene
    this._loadAllAssets()
      .then(() => {
        this._buildMountains();
        this._buildPlinthAndGround();
        this._buildBioAryk();
        this._buildBuildingAndLivingWall();
        this._buildPocketPark();
        this._buildSmartBusStop();
        this._buildElectricBus();
        this._buildBeforeClutter();
        this._buildInclusiveFigures();
        this._buildWindOverlay();
        this._buildRainOverlay();
        this._applyTOD('day', true);
        this._applyMorph(1.0);
        this.onReady();
      })
      .catch((err) => {
        console.error('Asset pipeline failed:', err);
        this.onReady();
      });
  }

  _initRenderer() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeae6df);
    this.scene.fog = new THREE.FogExp2(0xeae6df, 0.0072);

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(37, w / h, 0.25, 280);
    this.camera.position.set(22, 14.2, 23.5);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(this.renderer.domElement);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();
  }

  _initLights() {
    this.hemi = new THREE.HemisphereLight(0xf6f3ee, 0x6b6358, 0.55);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff3e0, 2.55);
    this.sun.position.set(20, 27, 15);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 4;
    this.sun.shadow.camera.far = 90;
    const d = 24;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);

    this.rimLight = new THREE.DirectionalLight(0xa7c5dc, 0.35);
    this.rimLight.position.set(-22, 11, -18);
    this.scene.add(this.rimLight);

    // Local warm dusk architectural lights
    this.stopLight = new THREE.PointLight(0xffcb82, 0, 12, 1.7);
    this.stopLight.position.set(8.4, 2.8, 0.6);
    this.scene.add(this.stopLight);

    this.pergolaLight = new THREE.PointLight(0xffc97a, 0, 13, 1.6);
    this.pergolaLight.position.set(-5.6, 2.75, -0.7);
    this.scene.add(this.pergolaLight);
  }

  _initCanvasTextures() {
    this.tex = {
      barren: createBarrenGroundTexture(),
      busSign: createBusSignTexture(),
      busHead: createBusHeadSignTexture(),
      livingWall: createLivingWallTexture(),
      solar: createSolarPanelTexture(),
      sedum: createSedumRoofTexture(),
    };
  }

  _initControls() {
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minPolarAngle = 0.14;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 56;
    this.controls.target.set(0.4, 1.7, -0.2);
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.activeFly = null;
    });

    this._resizeBound = () => {
      if (this._resizeRaf) cancelAnimationFrame(this._resizeRaf);
      this._resizeRaf = requestAnimationFrame(() => this.resize());
    };
    this.ro = new ResizeObserver(this._resizeBound);
    this.ro.observe(this.container);
    window.addEventListener('resize', this._resizeBound);
  }

  async _loadAllAssets() {
    const gltfLoader = new GLTFLoader();
    const rgbeLoader = new RGBELoader();
    const texLoader = new THREE.TextureLoader();

    const pbrDefs = [
      ['asphalt', 'asphalt_02', 4, 1.2],
      ['cobble', 'grassy_cobblestone', 6, 2.8],
      ['oak', 'oak_wood_planks', 2, 1],
      ['grass', 'leafy_grass', 3, 2],
      ['gravel', 'sandy_gravel_02', 6, 1],
      ['plaster', 'white_plaster_02', 2.4, 1.6],
      ['soil', 'excavated_soil_wall', 3.6, 1],
    ];

    const modelDefs = [
      // Quaternius CC0 Nature & Street
      ['treeC1', './assets/models/quaternius/CommonTree_1.glb'],
      ['treeC2', './assets/models/quaternius/CommonTree_2.glb'],
      ['treeC3', './assets/models/quaternius/CommonTree_3.glb'],
      ['birch1', './assets/models/quaternius/BirchTree_1.glb'],
      ['birch2', './assets/models/quaternius/BirchTree_2.glb'],
      ['pine1', './assets/models/quaternius/PineTree_1.glb'],
      ['pine2', './assets/models/quaternius/PineTree_2.glb'],
      ['bush1', './assets/models/quaternius/Bush_1.glb'],
      ['bush2', './assets/models/quaternius/Bush_2.glb'],
      ['flowers', './assets/models/quaternius/Flowers.glb'],
      ['rockQ1', './assets/models/quaternius/Rock_Moss_1.glb'],
      ['rockQ2', './assets/models/quaternius/Rock_Moss_2.glb'],
      ['streetlight', './assets/models/quaternius/Streetlight_Single.glb'],
      ['trafficlight', './assets/models/quaternius/TrafficLight.glb'],
      // Poly Haven CC0 Botanical & Rocks
      ['fern', './assets/models/polyhaven/fern_02/fern_02_1k.gltf'],
      ['sorrel', './assets/models/polyhaven/shrub_sorrel_01/shrub_sorrel_01_1k.gltf'],
      ['rockPH', './assets/models/polyhaven/rock_moss_set_01/rock_moss_set_01_1k.gltf'],
      // Kenney CC0 Vehicles & Urban Furniture
      ['sedan', './assets/models/kenney/car/sedan.glb'],
      ['suv', './assets/models/kenney/car/suv.glb'],
      ['taxi', './assets/models/kenney/car/taxi.glb'],
      ['benchK', './assets/models/kenney/retro-urban/detail-bench.glb'],
    ];

    const total = 2 + pbrDefs.length * 3 + modelDefs.length;
    let done = 0;
    const bump = (label) => {
      done += 1;
      this.onProgress(done / total, label);
    };

    const loadHDR = (key, url) =>
      new Promise((resolve) => {
        rgbeLoader.load(
          url,
          (hdr) => {
            hdr.mapping = THREE.EquirectangularReflectionMapping;
            this.envs[key] = this.pmrem.fromEquirectangular(hdr).texture;
            hdr.dispose();
            bump('HDRI жарықтандыру');
            resolve();
          },
          undefined,
          () => {
            bump('HDRI жарықтандыру');
            resolve();
          }
        );
      });

    const loadTex = (url, rx, ry, isSRGB) =>
      new Promise((resolve) => {
        texLoader.load(
          url,
          (t) => {
            t.wrapS = THREE.RepeatWrapping;
            t.wrapT = THREE.RepeatWrapping;
            t.repeat.set(rx, ry);
            t.anisotropy = 8;
            if (isSRGB) t.colorSpace = THREE.SRGBColorSpace;
            bump('PBR материалдар');
            resolve(t);
          },
          undefined,
          () => {
            bump('PBR материалдар');
            resolve(null);
          }
        );
      });

    const loadModel = (key, url) =>
      new Promise((resolve) => {
        gltfLoader.load(
          url,
          (gltf) => {
            gltf.scene.traverse((obj) => {
              if (obj.isMesh) {
                obj.castShadow = true;
                obj.receiveShadow = true;
                if (obj.material && obj.material.map) {
                  obj.material.map.anisotropy = 8;
                }
              }
            });
            this.models[key] = gltf.scene;
            bump('CC0 3D модельдер');
            resolve();
          },
          undefined,
          (err) => {
            console.warn('Model failed:', key, url, err);
            bump('CC0 3D модельдер');
            resolve();
          }
        );
      });

    const tasks = [
      loadHDR('day', './assets/hdri/rooitou_park_1k.hdr'),
      loadHDR('dusk', './assets/hdri/qwantani_dusk_2_puresky_1k.hdr'),
    ];

    for (const [key, folder, rx, ry] of pbrDefs) {
      this.pbr[key] = {};
      const base = `./assets/tex/${folder}/${folder}`;
      tasks.push(
        loadTex(`${base}_diff.jpg`, rx, ry, true).then((t) => { this.pbr[key].map = t; }),
        loadTex(`${base}_nor_gl.jpg`, rx, ry, false).then((t) => { this.pbr[key].normalMap = t; }),
        loadTex(`${base}_rough.jpg`, rx, ry, false).then((t) => { this.pbr[key].roughnessMap = t; })
      );
    }

    for (const [key, url] of modelDefs) {
      tasks.push(loadModel(key, url));
    }

    await Promise.all(tasks);
  }

  // Helper: clone a loaded model, normalize its world height & ground-snap min.y to baseY
  _placeModel(key, { x = 0, y = 0, z = 0, height = 1, ry = 0, rx = 0, rz = 0, tint = null, subIndex = null } = {}) {
    const src = this.models[key];
    if (!src) return null;

    let node;
    if (subIndex !== null && src.children.length > 0) {
      const idx = subIndex % src.children.length;
      node = src.children[idx].clone(true);
    } else {
      node = src.clone(true);
    }

    node.position.set(0, 0, 0);
    node.rotation.set(0, 0, 0);
    node.scale.set(1, 1, 1);

    if (tint) {
      node.traverse((o) => {
        if (o.isMesh && o.material) {
          const m = o.material.clone();
          if (m.color) m.color.multiply(new THREE.Color(tint));
          o.material = m;
        }
      });
    }

    node.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(node);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const h = Math.max(size.y, 0.001);
    const s = height / h;
    const holder = new THREE.Group();
    node.scale.setScalar(s);
    node.position.set(-center.x * s, -box.min.y * s, -center.z * s);
    holder.add(node);

    holder.position.set(x, y, z);
    holder.rotation.set(rx, ry, rz);
    return holder;
  }

  _buildMountains() {
    // Sculpted continuous Ile-Alatau alpine ridge behind the building (-Z = south)
    const ridgeGrp = new THREE.Group();
    const w = 220;
    const d = 76;
    const segX = 96;
    const segZ = 34;
    const geo = new THREE.PlaneGeometry(w, d, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cBase = new THREE.Color(0x8e9995);
    const cMid = new THREE.Color(0x7d8a92);
    const cSnow = new THREE.Color(0xf2f0eb);

    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      const nx = px / (w * 0.5);
      const nz = (pz + d * 0.5) / d; // 0 = far back, 1 = front skirt

      // Envelope fades cleanly at sides & front edge into ground
      const edgeX = Math.max(0, 1 - nx * nx * 0.85);
      const ridgeCrest = Math.sin(Math.min(1, nz * 1.15) * Math.PI);
      const h = fbmRidge(px * 0.022 + 3.1, pz * 0.03 + 1.7) * 34 * edgeX * (0.28 + 0.72 * ridgeCrest);
      const peakBoost = fbmRidge(px * 0.055 - 4.0, pz * 0.045) * 10 * edgeX * ridgeCrest;
      const py = Math.max(0, h + peakBoost - (1 - ridgeCrest) * 5.0);
      pos.setY(i, py - 2.6);

      const t = THREE.MathUtils.clamp((py - 5) / 21, 0, 1);
      const col = cBase.clone().lerp(cMid, Math.min(1, t * 1.4));
      if (t > 0.62) {
        col.lerp(cSnow, THREE.MathUtils.clamp((t - 0.62) / 0.28, 0, 1));
      }
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    this.mountainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
    });
    const ridgeMesh = new THREE.Mesh(geo, this.mountainMat);
    ridgeMesh.position.set(0, 0, -64);
    ridgeGrp.add(ridgeMesh);
    this.mountains = ridgeGrp;
    this.scene.add(ridgeGrp);

    // Architectural drafting ground plane beneath the cutaway plinth
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(150, 64),
      new THREE.MeshStandardMaterial({ color: 0xe0dcd3, roughness: 0.98, metalness: 0.0 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.42;
    floor.receiveShadow = true;
    this.studioFloor = floor;
    this.scene.add(floor);
  }

  _pbrMat(key, fallbackColor, opts = {}) {
    const p = this.pbr[key] || {};
    return new THREE.MeshStandardMaterial({
      color: p.map ? 0xffffff : fallbackColor,
      map: p.map || null,
      normalMap: p.normalMap || null,
      normalScale: new THREE.Vector2(opts.normalScale ?? 0.65, opts.normalScale ?? 0.65),
      roughnessMap: p.roughnessMap || null,
      roughness: opts.roughness ?? (p.roughnessMap ? 1.0 : 0.85),
      metalness: opts.metalness ?? 0.0,
      ...(opts.extra || {}),
    });
  }

  _buildPlinthAndGround() {
    const soilMat = this._pbrMat('soil', 0x6b5643, { normalScale: 0.85, roughness: 0.98 });
    const gravelMat = this._pbrMat('gravel', 0x7b7871, { normalScale: 0.6 });
    const darkBaseMat = new THREE.MeshStandardMaterial({ color: 0x262421, roughness: 0.86, metalness: 0.1 });

    // Main cutaway soil plinth (28 × 18 m module)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(28, 2.38, 18), soilMat);
    plinth.position.set(0, -1.21, 0);
    plinth.receiveShadow = true;
    this.scene.add(plinth);

    // Crisp architectural base tray & thin brass-free steel frame rim
    const rim = new THREE.Mesh(new THREE.BoxGeometry(28.32, 0.16, 18.32), darkBaseMat);
    rim.position.set(0, -2.35, 0);
    this.scene.add(rim);

    // Cutaway aquifer chamber recessed cleanly on the front/left edges
    const aquiferBg = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.72, 0.12), gravelMat);
    aquiferBg.position.set(-4.6, -1.48, 9.01);
    this.scene.add(aquiferBg);

    const aquaMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e8cb5,
      roughness: 0.08,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.72,
      emissive: 0x0a3c5c,
      emissiveIntensity: 0.14,
    });
    this.aquiferWater = new THREE.Mesh(new THREE.BoxGeometry(15.1, 0.66, 0.14), aquaMat);
    this.aquiferWater.position.set(-4.6, -1.78, 9.03);
    this.aquiferWater.scale.y = 0.28;
    this.scene.add(this.aquiferWater);

    // Thin dark museum cutaway bezel framing the aquifer glass chamber
    const frameBarMat = new THREE.MeshStandardMaterial({ color: 0x22201d, roughness: 0.55, metalness: 0.45 });
    const fTop = new THREE.Mesh(new THREE.BoxGeometry(15.32, 0.06, 0.18), frameBarMat);
    fTop.position.set(-4.6, -1.11, 9.02);
    const fBot = fTop.clone();
    fBot.position.set(-4.6, -1.85, 9.02);
    const fL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.8, 0.18), frameBarMat);
    fL.position.set(-12.22, -1.48, 9.02);
    const fR = fL.clone();
    fR.position.set(3.02, -1.48, 9.02);
    this.scene.add(fTop, fBot, fL, fR);

    const sideAqua = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 7.6), aquaMat);
    sideAqua.position.set(-14.01, -1.62, -0.8);
    sideAqua.scale.y = 0.35;
    this.sideAquiferWater = sideAqua;
    this.scene.add(sideAqua);

    // Underground root fibers peeking cleanly on the left cutaway face
    const rootMat = new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.92 });
    const rootGrp = new THREE.Group();
    [-2.4, -1.1, 0.2].forEach((rz, i) => {
      for (let b = -1; b <= 1; b++) {
        const ptsSide = [
          new THREE.Vector3(-14.02, -0.08, rz + b * 0.2),
          new THREE.Vector3(-14.03, -0.58 - i * 0.08, rz + b * 0.55),
          new THREE.Vector3(-14.03, -1.15, rz + b * 0.95),
        ];
        rootGrp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ptsSide), 8, 0.032, 5, false), rootMat));
      }
    });
    this.afterGroups.push({ obj: rootGrp, mode: 'fade' });
    this.scene.add(rootGrp);

    // Roadway with real Poly Haven asphalt PBR
    const roadMat = this._pbrMat('asphalt', 0x3b3d3e, { normalScale: 0.75, extra: { metalness: 0.04 } });
    const road = new THREE.Mesh(new THREE.BoxGeometry(28.02, 0.06, 4.65), roadMat);
    road.position.set(0, -0.01, 6.68);
    road.receiveShadow = true;
    this.scene.add(road);

    // Limestone concrete curb
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xbcb8af, roughness: 0.86 });
    const curb = new THREE.Mesh(new THREE.BoxGeometry(28.02, 0.14, 0.28), curbMat);
    curb.position.set(0, 0.04, 4.35);
    curb.receiveShadow = true;
    curb.castShadow = true;
    this.scene.add(curb);

    // Clean 3D road lane dashes (skipping zebra crosswalk zone)
    const dashMat = new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.76 });
    [-12.2, -9.2, -6.2, -3.2, -0.2, 8.2, 11.2].forEach((dx) => {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.012, 0.14), dashMat);
      dash.position.set(dx, 0.025, 6.68);
      dash.receiveShadow = true;
      this.scene.add(dash);
    });

    // Zebra crosswalk aligned with the inclusive bridge & traffic light
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xefede8, roughness: 0.74 });
    for (let i = 0; i < 6; i++) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.015, 3.6), stripeMat);
      st.position.set(2.3 + i * 0.72, 0.028, 6.7);
      st.receiveShadow = true;
      this.scene.add(st);
    }

    // BEFORE barren lot slab vs AFTER Poly Haven grassy cobblestone eco-paver slab
    const barrenSlab = new THREE.Mesh(
      new THREE.BoxGeometry(28.02, 0.08, 11.78),
      new THREE.MeshStandardMaterial({ map: this.tex.barren, roughness: 0.96 })
    );
    barrenSlab.position.set(0, 0.01, -3.05);
    barrenSlab.receiveShadow = true;
    this.scene.add(barrenSlab);

    const cobbleMat = this._pbrMat('cobble', 0x7b896a, { normalScale: 0.95 });
    const ecoSlab = new THREE.Mesh(new THREE.BoxGeometry(27.98, 0.1, 11.74), cobbleMat);
    ecoSlab.position.set(0, 0.03, -3.05);
    ecoSlab.receiveShadow = true;
    this.afterGroups.push({ obj: ecoSlab, mode: 'slab' });
    this.scene.add(ecoSlab);

    // Park turf mounds using real Poly Haven leafy_grass PBR tinted to fresh lush green
    const grassMat = this._pbrMat('grass', 0x4b743f, { normalScale: 0.8 });
    grassMat.color.setHex(0x88b36d);
    const lawnGroup = new THREE.Group();
    const lawnPatches = [
      { x: -10.8, z: -0.6, sx: 4.5, sz: 4.2, h: 0.14 },
      { x: -1.6, z: -2.2, sx: 4.8, sz: 3.0, h: 0.12 },
      { x: 1.8, z: 1.2, sx: 3.2, sz: 2.0, h: 0.10 },
      { x: 9.2, z: -5.4, sx: 8.6, sz: 6.2, h: 0.12 },
    ];
    lawnPatches.forEach((lp) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(lp.sx, lp.h, lp.sz), grassMat);
      m.position.set(lp.x, 0.08, lp.z);
      m.receiveShadow = true;
      lawnGroup.add(m);
    });
    this.afterGroups.push({ obj: lawnGroup, mode: 'rise' });
    this.scene.add(lawnGroup);

    // Tactile yellow inclusive paving strip along the bus-stop sidewalk
    const tactileMat = new THREE.MeshStandardMaterial({ color: 0xd9a700, roughness: 0.7 });
    const tactile = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.02, 0.34), tactileMat);
    tactile.position.set(8.2, 0.095, 2.25);
    tactile.receiveShadow = true;
    this.afterGroups.push({ obj: tactile, mode: 'fade' });
    this.scene.add(tactile);
  }

  _buildBioAryk() {
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0xa19e96, roughness: 0.9 });
    const gravelMat = this._pbrMat('gravel', 0x7b7871, { normalScale: 0.7 });
    const oakMat = this._pbrMat('oak', 0x9b6e44, { normalScale: 0.55 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x262826, roughness: 0.42, metalness: 0.7 });

    const channelFloor = new THREE.Mesh(new THREE.BoxGeometry(28.04, 0.14, 1.38), gravelMat);
    channelFloor.material.color.setHex(0x52656b);
    channelFloor.position.set(0, -0.28, 3.55);
    channelFloor.receiveShadow = true;
    this.scene.add(channelFloor);

    [-0.68, 0.68].forEach((dz) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(28.04, 0.38, 0.14), concreteMat);
      wall.position.set(0, -0.11, 3.55 + dz);
      wall.receiveShadow = true;
      wall.castShadow = true;
      this.scene.add(wall);
    });

    // BEFORE dry silted aryk
    const dryGrp = new THREE.Group();
    const dryBed = new THREE.Mesh(
      new THREE.BoxGeometry(27.9, 0.06, 1.18),
      new THREE.MeshStandardMaterial({ color: 0x867a69, roughness: 0.96 })
    );
    dryBed.position.set(0, -0.21, 3.55);
    dryGrp.add(dryBed);
    this.beforeGroups.push(dryGrp);
    this.scene.add(dryGrp);

    // Animated clear bio-aryk water (crisp reflective physical surface, zero transmission stall)
    const waterGeo = new THREE.PlaneGeometry(27.95, 1.18, 42, 4);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x1687b0,
      roughness: 0.05,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.74,
      emissive: 0x0b435c,
      emissiveIntensity: 0.18,
    });
    this.arykWater = new THREE.Mesh(waterGeo, waterMat);
    this.arykWater.position.set(0, -0.11, 3.55);
    this.arykWaterBase = waterGeo.attributes.position.array.slice();
    this.afterGroups.push({ obj: this.arykWater, mode: 'fade' });
    this.scene.add(this.arykWater);

    // Bio-aryk native ferns (Poly Haven CC0), mossy boulders (Poly Haven + Quaternius CC0), flowers
    const bioGrp = new THREE.Group();
    const rnd = mulberry(314);
    let ri = 0;
    for (let x = -13.2; x <= 13.2; x += 0.92) {
      if (Math.abs(x - 3.8) < 1.35 || Math.abs(x - 8.5) < 1.35 || Math.abs(x + 6.4) < 1.1) continue;

      if (rnd() > 0.28) {
        const usePH = rnd() > 0.35 && this.models.rockPH;
        const rock = usePH
          ? this._placeModel('rockPH', {
              x: x + (rnd() - 0.5) * 0.35,
              y: -0.24,
              z: 3.55 + (rnd() - 0.5) * 0.65,
              height: 0.18 + rnd() * 0.16,
              ry: rnd() * Math.PI * 2,
              subIndex: ri++,
            })
          : this._placeModel(rnd() > 0.5 ? 'rockQ1' : 'rockQ2', {
              x: x + (rnd() - 0.5) * 0.35,
              y: -0.22,
              z: 3.55 + (rnd() - 0.5) * 0.65,
              height: 0.20 + rnd() * 0.16,
              ry: rnd() * Math.PI * 2,
            });
        if (rock) bioGrp.add(rock);
      }

      // Real Poly Haven fern tufts lining both banks of the aryk
      const bankZ = rnd() > 0.5 ? 2.98 : 4.10;
      const fern = this._placeModel('fern', {
        x: x + (rnd() - 0.5) * 0.42,
        y: -0.14,
        z: bankZ + (rnd() - 0.5) * 0.18,
        height: 0.34 + rnd() * 0.24,
        ry: rnd() * Math.PI * 2,
        subIndex: Math.floor(rnd() * 4),
      });
      if (fern) bioGrp.add(fern);

      if (rnd() > 0.68) {
        const fl = this._placeModel('flowers', {
          x: x + (rnd() - 0.5) * 0.3,
          y: 0.08,
          z: 2.75 + (rnd() - 0.5) * 0.18,
          height: 0.22,
          ry: rnd() * Math.PI * 2,
        });
        if (fl) bioGrp.add(fl);
      }
    }

    // Three warm oak pedestrian bridges (including wide accessible deck at x = 3.8 & x = 8.5)
    [3.8, 8.5, -6.4].forEach((bx, bi) => {
      const bw = bi === 2 ? 1.9 : 2.35;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.11, 1.82), oakMat);
      deck.position.set(bx, 0.09, 3.55);
      deck.castShadow = true;
      deck.receiveShadow = true;
      bioGrp.add(deck);
      [-bw / 2 + 0.05, bw / 2 - 0.05].forEach((dx) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.78), steelMat);
        rail.position.set(bx + dx, 0.19, 3.55);
        bioGrp.add(rail);
      });
    });

    // Perforated overflow grate
    const grate = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.04, 1.15), steelMat);
    grate.position.set(-1.8, -0.2, 3.55);
    bioGrp.add(grate);

    this.afterGroups.push({ obj: bioGrp, mode: 'rise' });
    this.scene.add(bioGrp);
  }

  _buildBuildingAndLivingWall() {
    const bGrp = new THREE.Group();
    const bMat = this._pbrMat('plaster', 0xdfd8cb, { normalScale: 0.45, roughness: 0.94 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x45443f, roughness: 0.72 });

    // 4-story Almaty modernist apartment block
    const bldg = new THREE.Mesh(new THREE.BoxGeometry(16.2, 10.6, 4.15), bMat);
    bldg.position.set(-4.6, 5.3, -6.78);
    bldg.castShadow = true;
    bldg.receiveShadow = true;
    bGrp.add(bldg);

    const parapet = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.36, 4.42), trimMat);
    parapet.position.set(-4.6, 10.75, -6.78);
    parapet.castShadow = true;
    bGrp.add(parapet);

    const hvac = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.85, 1.35),
      new THREE.MeshStandardMaterial({ color: 0xb6b5ae, roughness: 0.58, metalness: 0.35 })
    );
    hvac.position.set(-10.0, 11.18, -6.9);
    hvac.castShadow = true;
    bGrp.add(hvac);

    // Subtle facade expansion joints for realistic precast modernist rhythm
    const seamMat = new THREE.MeshStandardMaterial({ color: 0xc2bbb0, roughness: 0.9 });
    [2.7, 5.3, 7.9].forEach((sy) => {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(16.24, 0.04, 4.19), seamMat);
      seam.position.set(-4.6, sy, -6.78);
      bGrp.add(seam);
    });

    // Recessed windows with architectural mullions on left portion
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2f312e, roughness: 0.5 });
    for (let fl = 0; fl < 4; fl++) {
      for (let col = 0; col < 3; col++) {
        const wx = -10.8 + col * 2.55;
        const wy = 1.65 + fl * 2.35;
        const winMat = new THREE.MeshStandardMaterial({
          color: 0x2e3f48,
          roughness: 0.1,
          metalness: 0.78,
          emissive: 0xffc677,
          emissiveIntensity: 0.0,
        });
        this.windowEmissives.push(winMat);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.48, 1.38, 0.12), frameMat);
        frame.position.set(wx, wy, -4.68);
        bGrp.add(frame);
        const glass = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.2, 0.15), winMat);
        glass.position.set(wx, wy, -4.67);
        bGrp.add(glass);
        const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.26, 0.17), frameMat);
        mullV.position.set(wx, wy, -4.66);
        bGrp.add(mullV);
        const mullH = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.05, 0.17), frameMat);
        mullH.position.set(wx, wy + 0.14, -4.66);
        bGrp.add(mullH);

        if (col === 1 && fl >= 1) {
          const bal = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.12, 0.58), trimMat);
          bal.position.set(wx, wy - 0.72, -4.4);
          bal.castShadow = true;
          bGrp.add(bal);
          const rail = new THREE.Mesh(
            new THREE.BoxGeometry(1.85, 0.55, 0.04),
            new THREE.MeshPhysicalMaterial({ color: 0xaabfc4, transparent: true, opacity: 0.42, roughness: 0.08 })
          );
          rail.position.set(wx, wy - 0.4, -4.14);
          bGrp.add(rail);
        }
      }
    }

    // Clean architectural sloped steel cafe awning flush against facade
    const awningGrp = new THREE.Group();
    const awningTop = new THREE.Mesh(
      new THREE.BoxGeometry(6.1, 0.09, 1.35),
      new THREE.MeshStandardMaterial({ color: 0x1b5e43, roughness: 0.62, metalness: 0.15 })
    );
    awningTop.position.set(-8.2, 2.78, -4.05);
    awningTop.rotation.x = 0.22;
    awningTop.castShadow = true;
    awningTop.receiveShadow = true;
    awningGrp.add(awningTop);
    const awningEdge = new THREE.Mesh(
      new THREE.BoxGeometry(6.12, 0.1, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x242624, roughness: 0.4, metalness: 0.7 })
    );
    awningEdge.position.set(-8.2, 2.63, -3.4);
    awningGrp.add(awningEdge);
    [-10.8, -8.2, -5.6].forEach((bx) => {
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.2), frameMat);
      br.position.set(bx, 2.55, -4.15);
      awningGrp.add(br);
    });
    bGrp.add(awningGrp);

    // Vertical Living Green Wall mounted flush on blank south bay
    const wallGrp = new THREE.Group();
    const lwMat = new THREE.MeshStandardMaterial({ map: this.tex.livingWall, roughness: 0.88 });
    const lwPanel = new THREE.Mesh(new THREE.BoxGeometry(5.45, 8.75, 0.28), lwMat);
    lwPanel.position.set(0.18, 5.25, -4.55);
    lwPanel.castShadow = true;
    lwPanel.receiveShadow = true;
    wallGrp.add(lwPanel);

    const lwSide = new THREE.Mesh(new THREE.BoxGeometry(0.26, 8.75, 3.6), lwMat);
    lwSide.position.set(3.62, 5.25, -6.78);
    lwSide.castShadow = true;
    wallGrp.add(lwSide);

    // Subtle protruding Poly Haven sorrel botanical tufts across the vertical wall cassettes
    const rnd = mulberry(404);
    for (let i = 0; i < 16; i++) {
      const tuft = this._placeModel('sorrel', {
        x: -2.1 + rnd() * 4.5,
        y: 1.45 + rnd() * 7.6,
        z: -4.34,
        height: 0.58 + rnd() * 0.28,
        rx: Math.PI * 0.48,
        ry: rnd() * Math.PI * 2,
        subIndex: i,
      });
      if (tuft) wallGrp.add(tuft);
    }

    const steelMat = new THREE.MeshStandardMaterial({ color: 0x242624, metalness: 0.72, roughness: 0.35 });
    [-2.58, -0.74, 1.1, 2.94].forEach((fx) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 9.1, 0.36), steelMat);
      bar.position.set(fx, 5.25, -4.55);
      wallGrp.add(bar);
    });

    // Architectural limestone concrete planters with dark soil & real Poly Haven ferns
    const planterMat = new THREE.MeshStandardMaterial({ color: 0xc2bcb2, roughness: 0.88 });
    const soilBedMat = new THREE.MeshStandardMaterial({ color: 0x3b2f24, roughness: 0.95 });
    [-1.7, 0.2, 2.1].forEach((px, pi) => {
      const trough = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.44, 0.68), planterMat);
      trough.position.set(px, 0.30, -4.02);
      trough.castShadow = true;
      trough.receiveShadow = true;
      wallGrp.add(trough);
      const soilTop = new THREE.Mesh(new THREE.BoxGeometry(1.21, 0.05, 0.54), soilBedMat);
      soilTop.position.set(px, 0.51, -4.02);
      wallGrp.add(soilTop);
      const fern = this._placeModel('fern', { x: px - 0.22, y: 0.52, z: -4.02, height: 0.46, ry: pi * 1.1, subIndex: pi });
      if (fern) wallGrp.add(fern);
      const sorrel = this._placeModel('sorrel', { x: px + 0.24, y: 0.52, z: -4.02, height: 0.38, ry: pi * 0.7 + 0.4, subIndex: pi + 2 });
      if (sorrel) wallGrp.add(sorrel);
    });

    this.afterGroups.push({ obj: wallGrp, mode: 'rise' });
    this.scene.add(wallGrp);
    this.scene.add(bGrp);
  }

  _buildPocketPark() {
    const parkGrp = new THREE.Group();
    const oakMat = this._pbrMat('oak', 0x9b6e44, { normalScale: 0.6 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x242624, metalness: 0.72, roughness: 0.34 });

    // Real Quaternius CC0 Almaty mixed urban forest (elm, birch, Tien-Shan pine!)
    const treePlacements = [
      { key: 'treeC1', x: -11.4, z: -1.6, h: 5.8, ry: 0.4 },
      { key: 'birch1', x: -9.6, z: 1.4, h: 5.1, ry: 1.8 },
      { key: 'treeC2', x: -1.6, z: -2.0, h: 5.4, ry: 2.3 },
      { key: 'birch2', x: 3.35, z: -2.1, h: 4.7, ry: 0.9 },
      { key: 'pine1', x: 12.6, z: -2.2, h: 5.6, ry: 0.2 },
      { key: 'treeC3', x: 7.4, z: -5.6, h: 5.7, ry: 1.5 },
      { key: 'pine2', x: 11.1, z: -6.1, h: 6.1, ry: 2.6 },
    ];
    treePlacements.forEach((tp, idx) => {
      const t = this._placeModel(tp.key, { x: tp.x, y: 0.08, z: tp.z, height: tp.h, ry: tp.ry });
      if (t) {
        parkGrp.add(t);
        this.swayTrees.push({ obj: t, phase: idx * 1.15, amp: 0.014 });
      }
    });

    // Architectural oak timber pergola
    const px = -5.6, pz = -0.7;
    const perg = new THREE.Group();
    [[-2.5, -1.6], [2.5, -1.6], [-2.5, 1.6], [2.5, 1.6]].forEach(([ox, oz]) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.05, 0.16), steelMat);
      post.position.set(px + ox, 1.56, pz + oz);
      post.castShadow = true;
      perg.add(post);
    });
    [-1.6, 1.6].forEach((oz) => {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.18, 0.16), oakMat);
      beam.position.set(px, 3.06, pz + oz);
      beam.castShadow = true;
      perg.add(beam);
    });
    for (let i = -2.45; i <= 2.45; i += 0.38) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 3.5), oakMat);
      slat.position.set(px + i, 3.16, pz);
      slat.castShadow = true;
      perg.add(slat);
    }
    // Climbing greenery drapes seated cleanly on the oak slats
    for (let i = 0; i < 8; i++) {
      const vine = this._placeModel('sorrel', {
        x: px - 2.1 + i * 0.6,
        y: 3.04,
        z: pz + (i % 2 === 0 ? -1.1 : 1.0),
        height: 0.44,
        ry: i * 0.9,
        subIndex: i,
      });
      if (vine) perg.add(vine);
    }
    parkGrp.add(perg);

    // Kenney CC0 benches under the pergola & along plaza
    const benchSpots = [
      { x: -5.6, z: -1.65, ry: 0, h: 0.78 },
      { x: -5.6, z: 0.42, ry: Math.PI, h: 0.78 },
      { x: -1.9, z: 0.5, ry: Math.PI / 2, h: 0.78 },
    ];
    benchSpots.forEach((bc) => {
      const bk = this._placeModel('benchK', { x: bc.x, y: 0.08, z: bc.z, height: bc.h, ry: bc.ry });
      if (bk) parkGrp.add(bk);
    });

    // Timber children's play deck + real Poly Haven mossy climbing boulder
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.24, 1.9), oakMat);
    deck.position.set(-10.2, 0.2, -0.5);
    deck.castShadow = true;
    deck.receiveShadow = true;
    parkGrp.add(deck);
    const climbRock = this._placeModel('rockPH', { x: -10.15, y: 0.30, z: -0.45, height: 0.85, ry: 0.7, subIndex: 0 });
    if (climbRock) parkGrp.add(climbRock);

    // Industrial waste sorting station (base plinth, colored bodies, dark lids & slot openings)
    const binBase = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.08, 0.44), steelMat);
    binBase.position.set(-1.12, 0.12, 2.05);
    binBase.castShadow = true;
    parkGrp.add(binBase);
    [0x1b5e43, 0x2b5f8f, 0xb87620].forEach((col, bi) => {
      const bx = -1.5 + bi * 0.38;
      const bin = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.72, 0.34),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.44, metalness: 0.2 })
      );
      bin.position.set(bx, 0.50, 2.05);
      bin.castShadow = true;
      parkGrp.add(bin);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.36), steelMat);
      lid.position.set(bx, 0.89, 2.05);
      parkGrp.add(lid);
      const slot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.065, 0.02, 12),
        new THREE.MeshStandardMaterial({ color: 0x111211, roughness: 0.9 })
      );
      slot.rotation.x = Math.PI / 2;
      slot.position.set(bx, 0.68, 2.225);
      parkGrp.add(slot);
    });

    // Sleek steel bike rack + minimalist bikes
    for (let i = 0; i < 3; i++) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.032, 8, 16, Math.PI), steelMat);
      arch.position.set(1.6 + i * 0.62, 0.4, -0.35);
      arch.rotation.y = Math.PI / 2;
      arch.castShadow = true;
      parkGrp.add(arch);
    }
    const bikeMat = new THREE.MeshStandardMaterial({ color: 0x1b5e43, roughness: 0.4, metalness: 0.6 });
    [1.82, 2.44].forEach((bx) => {
      const bk = new THREE.Group();
      bk.position.set(bx, 0.33, -0.35);
      [-0.36, 0.36].forEach((wz) => {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.026, 6, 14), steelMat);
        wheel.position.z = wz;
        wheel.rotation.y = Math.PI / 2;
        bk.add(wheel);
      });
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.22, 0.68), bikeMat);
      frame.position.y = 0.16;
      bk.add(frame);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.035, 0.035), steelMat);
      bar.position.set(0, 0.44, -0.34);
      bk.add(bar);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 0.2), steelMat);
      seat.position.set(0, 0.39, 0.22);
      bk.add(seat);
      parkGrp.add(bk);
    });

    // Real Quaternius CC0 modern streetlights tinted dark charcoal to match steel frames
    const lampCoords = [[-8.3, 1.9, 0], [-3.0, 1.9, 0], [11.6, 2.0, Math.PI]];
    lampCoords.forEach(([lx, lz, ry]) => {
      const lamp = this._placeModel('streetlight', { x: lx, y: 0.08, z: lz, height: 3.85, ry, tint: 0x2f3331 });
      if (lamp) parkGrp.add(lamp);
      const pl = new THREE.PointLight(0xffcb80, 0, 9, 1.8);
      pl.position.set(lx, 3.65, lz);
      this.lampLights.push(pl);
      this.scene.add(pl);
    });

    // Quaternius TrafficLight facing oncoming traffic lane (+X)
    const tl = this._placeModel('trafficlight', { x: 2.1, y: 0.08, z: 4.55, height: 3.35, ry: -Math.PI / 2 });
    if (tl) parkGrp.add(tl);

    // Rich CC0 undergrowth shrubs & flowers across park + right-back meadow
    const shrubSpots = [
      ['bush1', 5.8, -3.2, 0.92], ['sorrel', 6.8, -2.9, 0.56], ['bush2', 11.8, -3.4, 0.88],
      ['sorrel', 12.4, -4.1, 0.62], ['bush1', 8.8, -3.8, 0.95], ['bush2', 9.6, -4.4, 0.78],
      ['fern', -10.8, 1.2, 0.55], ['sorrel', -12.0, -0.4, 0.58], ['flowers', -8.8, -1.5, 0.28],
      ['flowers', 8.3, -4.6, 0.3], ['bush2', -0.9, -2.8, 0.76], ['fern', 2.4, 1.8, 0.45],
    ];
    shrubSpots.forEach(([k, sx, sz, sh], si) => {
      const m = this._placeModel(k, { x: sx, y: 0.08, z: sz, height: sh, ry: si * 0.9, subIndex: si });
      if (m) parkGrp.add(m);
    });

    this.afterGroups.push({ obj: parkGrp, mode: 'rise' });
    this.scene.add(parkGrp);
  }

  _buildSmartBusStop() {
    const stopGrp = new THREE.Group();
    const x0 = 8.4, z0 = 0.75;
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x202220, metalness: 0.78, roughness: 0.28 });
    const oakMat = this._pbrMat('oak', 0x9b6e44, { normalScale: 0.5 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdce8ea,
      opacity: 0.34,
      transparent: true,
      roughness: 0.05,
      metalness: 0.16,
      clearcoat: 1.0,
    });

    // BEFORE state: bare rusty stop pole
    const oldGrp = new THREE.Group();
    const oldPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 3.1, 8),
      new THREE.MeshStandardMaterial({ color: 0x6f5c4e, roughness: 0.85, metalness: 0.3 })
    );
    oldPole.position.set(x0 - 1.6, 1.55, z0 + 1.1);
    oldPole.castShadow = true;
    oldGrp.add(oldPole);
    const oldSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.55, 0.05),
      new THREE.MeshStandardMaterial({ color: 0xb89646, roughness: 0.72 })
    );
    oldSign.position.set(x0 - 1.6, 2.85, z0 + 1.1);
    oldGrp.add(oldSign);
    this.beforeGroups.push(oldGrp);
    this.scene.add(oldGrp);

    // AFTER state: Solar + Sedum Mist-Cooling Shelter
    const platform = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.14, 3.1),
      new THREE.MeshStandardMaterial({ color: 0xcbc6bc, roughness: 0.88 })
    );
    platform.position.set(x0, 0.1, z0 + 0.1);
    platform.receiveShadow = true;
    stopGrp.add(platform);

    [-2.85, 2.85].forEach((dx) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.1, 0.24), steelMat);
      col.position.set(x0 + dx, 1.65, z0 - 0.85);
      col.castShadow = true;
      stopGrp.add(col);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 2.55), steelMat);
      arm.position.set(x0 + dx, 3.12, z0 + 0.35);
      arm.castShadow = true;
      stopGrp.add(arm);
    });

    const roof = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.22, 2.85), steelMat);
    roof.position.set(x0, 3.22, z0 + 0.3);
    roof.castShadow = true;
    stopGrp.add(roof);

    const soffit = new THREE.Mesh(new THREE.BoxGeometry(5.85, 0.08, 2.5), oakMat);
    soffit.position.set(x0, 3.09, z0 + 0.3);
    stopGrp.add(soffit);

    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xffe4b0,
      emissive: 0xffc66d,
      emissiveIntensity: 0.12,
    });
    this.ledMaterials.push(ledMat);
    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.04, 0.14), ledMat);
    ledStrip.position.set(x0, 3.04, z0 + 0.45);
    stopGrp.add(ledStrip);

    const greenRoof = new THREE.Mesh(
      new THREE.BoxGeometry(5.8, 0.16, 1.2),
      new THREE.MeshStandardMaterial({ map: this.tex.sedum, roughness: 0.92 })
    );
    greenRoof.position.set(x0, 3.39, z0 - 0.38);
    greenRoof.castShadow = true;
    stopGrp.add(greenRoof);

    const pvMat = new THREE.MeshStandardMaterial({ map: this.tex.solar, roughness: 0.16, metalness: 0.85 });
    for (let i = 0; i < 3; i++) {
      const pv = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.05, 1.15), pvMat);
      pv.position.set(x0 - 1.9 + i * 1.9, 3.55, z0 + 0.88);
      pv.rotation.x = 0.28;
      pv.castShadow = true;
      stopGrp.add(pv);
    }

    const mossPanel = new THREE.Mesh(
      new THREE.BoxGeometry(3.9, 2.55, 0.18),
      new THREE.MeshStandardMaterial({ map: this.tex.livingWall, roughness: 0.88 })
    );
    mossPanel.position.set(x0 - 0.78, 1.48, z0 - 0.85);
    mossPanel.castShadow = true;
    stopGrp.add(mossPanel);

    const rightGlass = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.55, 0.06), glassMat);
    rightGlass.position.set(x0 + 2.0, 1.48, z0 - 0.85);
    stopGrp.add(rightGlass);

    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.55, 2.1), glassMat);
    sideGlass.position.set(x0 + 2.85, 1.48, z0 + 0.2);
    stopGrp.add(sideGlass);

    const signBox = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.54, 0.1), steelMat);
    signBox.position.set(x0 - 0.55, 2.55, z0 + 1.48);
    stopGrp.add(signBox);
    const signFace = new THREE.Mesh(
      new THREE.PlaneGeometry(2.02, 0.44),
      new THREE.MeshStandardMaterial({
        map: this.tex.busSign,
        emissiveMap: this.tex.busSign,
        emissive: 0x4cc38a,
        emissiveIntensity: 0.55,
      })
    );
    signFace.position.set(x0 - 0.55, 2.55, z0 + 1.54);
    stopGrp.add(signFace);

    // Oak slatted bench inside shelter
    const seat = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.1, 0.52), oakMat);
    seat.position.set(x0 - 0.75, 0.62, z0 - 0.35);
    seat.castShadow = true;
    stopGrp.add(seat);
    [-1.9, 0.4].forEach((dx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.42), steelMat);
      leg.position.set(x0 + dx, 0.34, z0 - 0.35);
      stopGrp.add(leg);
    });

    // Subtle evaporative mist droplets along canopy lip
    const mCount = 36;
    const mPos = new Float32Array(mCount * 3);
    this.mistVel = [];
    for (let i = 0; i < mCount; i++) {
      mPos[i * 3] = x0 - 2.3 + Math.random() * 4.6;
      mPos[i * 3 + 1] = 2.95 - Math.random() * 1.8;
      mPos[i * 3 + 2] = z0 + 1.35 + (Math.random() - 0.5) * 0.3;
      this.mistVel.push(0.26 + Math.random() * 0.32);
    }
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    this.mistParticles = new THREE.Points(
      mGeo,
      new THREE.PointsMaterial({ color: 0xe2f3f5, size: 0.15, transparent: true, opacity: 0.30, depthWrite: false })
    );
    stopGrp.add(this.mistParticles);

    this.afterGroups.push({ obj: stopGrp, mode: 'rise' });
    this.scene.add(stopGrp);
  }

  _buildElectricBus() {
    // Sculpted modern Almaty low-floor electric bus (rounded ExtrudeGeometry silhouette!)
    const bus = new THREE.Group();
    const shape = new THREE.Shape();
    const L = 7.4;
    const H = 2.35;
    const r = 0.28;
    shape.moveTo(-L / 2 + r, 0);
    shape.lineTo(L / 2 - r, 0);
    shape.quadraticCurveTo(L / 2, 0, L / 2, r);
    shape.lineTo(L / 2, H - r * 1.4);
    shape.quadraticCurveTo(L / 2, H, L / 2 - r * 1.4, H);
    shape.lineTo(-L / 2 + r * 1.8, H);
    shape.quadraticCurveTo(-L / 2 + r * 0.4, H, -L / 2, H - r * 2.0);
    shape.lineTo(-L / 2, r);
    shape.quadraticCurveTo(-L / 2, 0, -L / 2 + r, 0);

    const bodyGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 2.08,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 4,
    });
    bodyGeo.translate(0, 0.36, -1.04);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf0eee9, roughness: 0.28, metalness: 0.12 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x1b5e43, roughness: 0.30, metalness: 0.22 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x1a262c, roughness: 0.08, metalness: 0.45, clearcoat: 0.9 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1f2220, roughness: 0.5, metalness: 0.35 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1c1d, roughness: 0.88 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xc2c4c0, roughness: 0.3, metalness: 0.78 });

    const upperShell = new THREE.Mesh(bodyGeo, bodyMat);
    upperShell.castShadow = true;
    upperShell.receiveShadow = true;
    bus.add(upperShell);

    // Lower moss-green livery skirt (wider than beveled shell to eliminate z-fighting!)
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(7.36, 0.78, 2.30), greenMat);
    skirt.position.set(0, 0.78, 0);
    skirt.castShadow = true;
    bus.add(skirt);

    // Recessed panoramic window band
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(6.95, 0.94, 2.31), glassMat);
    winBand.position.set(0.05, 1.88, 0);
    bus.add(winBand);

    // Window mullions & folding bus doors on curb side (-Z)
    [-2.2, -0.5, 1.2, 2.6].forEach((mx) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.0, 2.33), trimMat);
      post.position.set(mx, 1.88, 0);
      bus.add(post);
    });
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.86, 0.04), trimMat);
    doorFrame.position.set(-1.35, 1.38, -1.165);
    bus.add(doorFrame);

    // Sleek front windshield + glowing destination matrix
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.18, 1.98), glassMat);
    windshield.position.set(-3.72, 1.78, 0);
    windshield.rotation.z = -0.06;
    bus.add(windshield);

    const dest = new THREE.Mesh(
      new THREE.PlaneGeometry(1.38, 0.30),
      new THREE.MeshStandardMaterial({
        map: this.tex.busHead,
        emissiveMap: this.tex.busHead,
        emissive: 0x4cc38a,
        emissiveIntensity: 0.72,
      })
    );
    dest.position.set(-3.81, 2.48, 0);
    dest.rotation.y = -Math.PI / 2;
    bus.add(dest);

    // Side mirrors
    [-1.16, 1.16].forEach((mz) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.09), trimMat);
      m.position.set(-3.55, 1.95, mz);
      bus.add(m);
    });

    // Low-profile aerodynamic EV roof battery cowling
    const batt = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.20, 1.48), bodyMat);
    batt.position.set(0.15, 2.83, 0);
    batt.castShadow = true;
    bus.add(batt);
    const battTrim = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.07, 1.32), greenMat);
    battTrim.position.set(0.15, 2.95, 0);
    bus.add(battTrim);
    [-1.1, 0.15, 1.4].forEach((vx) => {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 0.96), trimMat);
      vent.position.set(vx, 2.99, 0);
      bus.add(vent);
    });

    // Proper wheels with dark wheel wells & metallic rims
    [[-2.25, -1.08], [-2.25, 1.08], [2.25, -1.08], [2.25, 1.08]].forEach(([wx, wz]) => {
      const well = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.49, 0.24, 18), trimMat);
      well.rotation.x = Math.PI / 2;
      well.position.set(wx, 0.45, wz * 0.96);
      bus.add(well);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 20), tireMat);
      tire.rotation.x = Math.PI / 2;
      tire.position.set(wx, 0.42, wz);
      tire.castShadow = true;
      bus.add(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.30, 14), rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(wx, 0.42, wz);
      bus.add(rim);
    });

    // Headlights & taillights
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffe6, emissive: 0xffe8a8, emissiveIntensity: 0.2 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xd9382e, emissive: 0xff2222, emissiveIntensity: 0.2 });
    this.ledMaterials.push(headMat, tailMat);
    [-0.72, 0.72].forEach((lz) => {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.36), headMat);
      h.position.set(-3.77, 0.78, lz);
      bus.add(h);
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.36), tailMat);
      t.position.set(3.77, 0.82, lz);
      bus.add(t);
    });

    bus.position.set(8.6, 0.02, 5.55);
    this.ebus = bus;
    this.afterGroups.push({ obj: bus, mode: 'fade' });
    this.scene.add(bus);
  }

  _buildBeforeClutter() {
    // Real Kenney CC0 parked cars cluttering the barren lot in Қазір (0%) mode
    const carGrp = new THREE.Group();
    const specs = [
      { key: 'sedan', x: -9.6, z: -1.1, ry: 0.08, h: 1.42 },
      { key: 'suv', x: -5.8, z: -1.5, ry: -0.06, h: 1.62 },
      { key: 'taxi', x: -1.2, z: 0.4, ry: 0.12, h: 1.42 },
    ];
    specs.forEach((sc) => {
      const c = this._placeModel(sc.key, { x: sc.x, y: 0.05, z: sc.z, height: sc.h, ry: sc.ry });
      if (c) carGrp.add(c);
    });
    this.beforeGroups.push(carGrp);
    this.scene.add(carGrp);
  }

  _buildInclusiveFigures() {
    // Minimalist architectural maquette scale figures (tapered matte stone/slate — zero cartoon bobbleheads)
    const figGrp = new THREE.Group();
    const makeScaleFigure = (x, y, z, color, ry = 0, scale = 1.0) => {
      const p = new THREE.Group();
      p.position.set(x, y, z);
      p.rotation.y = ry;
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.68, metalness: 0.05 });
      // Tapered architectural silhouette body (LatheGeometry = crisp smooth maquette form)
      const pts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.11 * scale, 0.0),
        new THREE.Vector2(0.13 * scale, 0.56 * scale),
        new THREE.Vector2(0.17 * scale, 1.05 * scale),
        new THREE.Vector2(0.15 * scale, 1.34 * scale),
        new THREE.Vector2(0.07 * scale, 1.40 * scale),
        new THREE.Vector2(0.0, 1.40 * scale),
      ];
      const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), mat);
      body.scale.set(1.0, 1.0, 0.72);
      body.castShadow = true;
      body.receiveShadow = true;
      p.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.11 * scale, 14, 12), mat);
      head.position.y = 1.54 * scale;
      head.castShadow = true;
      p.add(head);
      return p;
    };

    // Architectural accessible wheelchair maquette figure on cedar bridge (inclusive pathways!)
    const makeWheelchairFigure = (x, y, z, ry = 0) => {
      const wc = new THREE.Group();
      wc.position.set(x, y, z);
      wc.rotation.y = ry;
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x242624, roughness: 0.45, metalness: 0.6 });
      const personMat = new THREE.MeshStandardMaterial({ color: 0x1b5e43, roughness: 0.65, metalness: 0.06 });
      // Large rear spoked rings
      [-0.27, 0.27].forEach((ox) => {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.028, 8, 22), frameMat);
        wheel.rotation.y = Math.PI / 2;
        wheel.position.set(ox, 0.29, -0.05);
        wheel.castShadow = true;
        wc.add(wheel);
        const caster = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 12), frameMat);
        caster.rotation.z = Math.PI / 2;
        caster.position.set(ox * 0.85, 0.08, 0.28);
        wc.add(caster);
      });
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.42), frameMat);
      seat.position.set(0, 0.44, 0.02);
      wc.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.46, 0.05), frameMat);
      back.position.set(0, 0.67, -0.17);
      wc.add(back);
      // Seated minimalist human figure
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.48, 12), personMat);
      torso.position.set(0, 0.72, -0.02);
      torso.scale.set(1.0, 1.0, 0.74);
      torso.castShadow = true;
      wc.add(torso);
      const lap = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.36), personMat);
      lap.position.set(0, 0.51, 0.14);
      wc.add(lap);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), personMat);
      head.position.set(0, 1.09, -0.01);
      head.castShadow = true;
      wc.add(head);
      return wc;
    };

    // Quiet architectural palette matching the warm drafting ramp (stone, slate, cedar, moss)
    figGrp.add(makeScaleFigure(-5.0, 0.08, -0.95, 0x3b3d3a, 0.4, 1.02));
    figGrp.add(makeScaleFigure(-6.0, 0.08, -0.82, 0x7c7265, -0.2, 0.94));
    figGrp.add(makeScaleFigure(-2.4, 0.08, 1.4, 0x1b5e43, -0.5, 0.98));
    figGrp.add(makeScaleFigure(7.4, 0.17, 1.12, 0x454745, 0.15, 1.0));
    figGrp.add(makeScaleFigure(9.5, 0.17, 1.18, 0x857867, -0.25, 0.96));
    figGrp.add(makeWheelchairFigure(-6.4, 0.15, 3.55, 0.0));

    this.afterGroups.push({ obj: figGrp, mode: 'fade' });
    this.scene.add(figGrp);
  }

  _buildWindOverlay() {
    const grp = new THREE.Group();
    [-11, -7.5, -4, -0.5, 3, 6.5, 10.5].forEach((x, idx) => {
      const hBase = 3.2 + (idx % 3) * 1.15;
      const pts = [
        new THREE.Vector3(x, hBase + 2.4, -10.5),
        new THREE.Vector3(x + 0.5, hBase + 1.0, -4.5),
        new THREE.Vector3(x - 0.3, hBase - 0.4, 0.8),
        new THREE.Vector3(x + 0.4, hBase + 0.3, 6.5),
        new THREE.Vector3(x, hBase + 0.8, 11.2),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const tGeo = new THREE.TubeGeometry(curve, 36, 0.06, 6, false);

      const count = tGeo.attributes.position.count;
      const colors = new Float32Array(count * 3);
      const cWarm = new THREE.Color(0xd98a2b);
      const cCool = new THREE.Color(0x1e9cb8);
      const posAttr = tGeo.attributes.position;
      for (let i = 0; i < count; i++) {
        const z = posAttr.getZ(i);
        const t = THREE.MathUtils.clamp((z + 6.5) / 14, 0, 1);
        const col = cWarm.clone().lerp(cCool, t);
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
      }
      tGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      grp.add(
        new THREE.Mesh(
          tGeo,
          new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.48 })
        )
      );
      const pulse = new THREE.Mesh(
        new THREE.SphereGeometry(0.15, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0x67d8ed, transparent: true, opacity: 0.92 })
      );
      grp.add(pulse);
      this.windPulses.push({ mesh: pulse, curve, offset: idx * 0.14 });
    });
    grp.visible = false;
    this.windGroup = grp;
    this.scene.add(grp);
  }

  _buildRainOverlay() {
    const grp = new THREE.Group();
    const rCount = 300;
    const positions = new Float32Array(rCount * 6);
    this.rainSeeds = [];
    for (let i = 0; i < rCount; i++) {
      const x = (Math.random() - 0.5) * 28;
      const y = Math.random() * 14;
      const z = (Math.random() - 0.5) * 18;
      this.rainSeeds.push({ x, y, z, sp: 11 + Math.random() * 5 });
      positions[i * 6] = x;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = z;
      positions[i * 6 + 3] = x;
      positions[i * 6 + 4] = y - 0.7;
      positions[i * 6 + 5] = z;
    }
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.rainLines = new THREE.LineSegments(
      rGeo,
      new THREE.LineBasicMaterial({ color: 0x4b93d6, transparent: true, opacity: 0.56 })
    );
    grp.add(this.rainLines);

    const dMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.88 });
    for (let i = 0; i < 20; i++) {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), dMat);
      const dx = -11.4 + (i / 19) * 13.4;
      drop.position.set(dx, -0.2 - Math.random() * 1.4, 9.09);
      grp.add(drop);
      this.percolationDrops.push({ mesh: drop, x: dx, sp: 0.55 + Math.random() * 0.45 });
    }
    grp.visible = false;
    this.rainGroup = grp;
    this.scene.add(grp);
  }

  _applyMorph(m) {
    this.morph = m;
    const ease = m * m * (3 - 2 * m);

    this.afterGroups.forEach(({ obj, mode }) => {
      if (mode === 'rise') {
        obj.visible = ease > 0.02;
        obj.scale.y = Math.max(0.001, ease);
        obj.position.y = (1 - ease) * -0.18;
      } else if (mode === 'slab') {
        obj.visible = ease > 0.02;
        obj.position.y = -0.05 + ease * 0.08;
      } else {
        obj.visible = ease > 0.08;
      }
    });

    this.beforeGroups.forEach((grp) => {
      grp.visible = ease < 0.92;
      grp.scale.y = Math.max(0.001, 1 - ease);
    });

    if (this.aquiferWater) {
      const targetScale = 0.22 + ease * (this.rainOn ? 0.78 : 0.44);
      this.aquiferWater.scale.y = targetScale;
      this.aquiferWater.position.y = -1.84 + targetScale * 0.33;
      this.sideAquiferWater.scale.y = targetScale;
      this.sideAquiferWater.position.y = -1.84 + targetScale * 0.33;
    }

    if (this.onMetrics) {
      const temp = (34.0 - ease * 4.2 - (this.tod === 'dusk' ? 1.4 : this.tod === 'morning' ? 2.1 : 0))
        .toFixed(1)
        .replace('.', ',');
      const water = Math.round(12 + ease * 66);
      this.onMetrics(temp, water);
    }
  }

  _applyTOD(tod, immediate = false) {
    this.tod = tod;
    document.body.dataset.tod = tod;
    const presets = {
      morning: {
        bg: 0xeee5d8, fog: 0xeee5d8, floor: 0xe3dacb,
        sunCol: 0xffd3a6, sunInt: 2.15, sunPos: [-24, 15, 16],
        hemiSky: 0xffe9d2, hemiGround: 0x6b6456, hemiInt: 0.55,
        rimCol: 0xa2c3dd, rimInt: 0.32, led: 0.06, win: 0.08, pt: 0, exp: 1.0,
        envKey: 'day', envInt: 0.85,
      },
      day: {
        bg: 0xeae6df, fog: 0xeae6df, floor: 0xdfd9cf,
        sunCol: 0xfff5e6, sunInt: 2.55, sunPos: [20, 27, 15],
        hemiSky: 0xf4f2ee, hemiGround: 0x686157, hemiInt: 0.56,
        rimCol: 0xa9c5db, rimInt: 0.34, led: 0.04, win: 0.0, pt: 0, exp: 1.02,
        envKey: 'day', envInt: 0.9,
      },
      dusk: {
        bg: 0x161513, fog: 0x1b1d20, floor: 0x12110f,
        sunCol: 0xff9f6b, sunInt: 0.62, sunPos: [-26, 7.5, 10],
        hemiSky: 0x4b5c6e, hemiGround: 0x1b1a17, hemiInt: 0.42,
        rimCol: 0x6b8eb8, rimInt: 0.5, led: 1.85, win: 1.1, pt: 6.2, exp: 1.04,
        envKey: 'dusk', envInt: 0.55,
      },
    };
    const p = presets[tod];
    this.scene.background.setHex(p.bg);
    this.scene.fog.color.setHex(p.fog);
    if (this.studioFloor) this.studioFloor.material.color.setHex(p.floor);
    if (this.envs[p.envKey]) {
      this.scene.environment = this.envs[p.envKey];
    }
    this.sun.color.setHex(p.sunCol);
    this.sun.intensity = p.sunInt;
    this.sun.position.set(...p.sunPos);
    this.hemi.color.setHex(p.hemiSky);
    this.hemi.groundColor.setHex(p.hemiGround);
    this.hemi.intensity = p.hemiInt;
    this.rimLight.color.setHex(p.rimCol);
    this.rimLight.intensity = p.rimInt;
    this.renderer.toneMappingExposure = p.exp;

    this.ledMaterials.forEach((m) => { m.emissiveIntensity = p.led; });
    this.windowEmissives.forEach((m) => { m.emissiveIntensity = p.win; });
    this.stopLight.intensity = p.pt;
    this.pergolaLight.intensity = p.pt * 1.15;
    this.lampLights.forEach((l) => { l.intensity = p.pt * 0.85; });

    if (!immediate) this._applyMorph(this.morph);
  }

  setMorph(val) {
    this.targetMorph = THREE.MathUtils.clamp(val, 0, 1);
  }

  setWind(on) {
    this.windOn = on;
    if (this.windGroup) this.windGroup.visible = on;
  }

  setRain(on) {
    this.rainOn = on;
    if (this.rainGroup) this.rainGroup.visible = on;
    this._applyMorph(this.morph);
  }

  setTOD(tod) {
    this._applyTOD(tod);
  }

  setAutoOrbit(on) {
    this.autoOrbit = on;
    this.controls.autoRotate = on;
    this.controls.autoRotateSpeed = 0.72;
  }

  flyTo(pos, target) {
    this.activeFly = {
      t: 0,
      dur: 0.92,
      fromPos: this.camera.position.clone(),
      toPos: new THREE.Vector3(...pos),
      fromTgt: this.controls.target.clone(),
      toTgt: new THREE.Vector3(...target),
    };
  }

  resetCamera() {
    this.flyTo([22, 14.2, 23.5], [0.4, 1.7, -0.2]);
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _tick() {
    if (!this.running) return;
    requestAnimationFrame(() => this._tick());

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;

    if (Math.abs(this.targetMorph - this.morph) > 0.002) {
      this._applyMorph(this.morph + (this.targetMorph - this.morph) * Math.min(1, dt * 11));
    }

    if (this.activeFly) {
      this.activeFly.t += dt / this.activeFly.dur;
      const u = Math.min(1, this.activeFly.t);
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      this.camera.position.lerpVectors(this.activeFly.fromPos, this.activeFly.toPos, e);
      this.controls.target.lerpVectors(this.activeFly.fromTgt, this.activeFly.toTgt, e);
      if (u >= 1) this.activeFly = null;
    }

    const swayBoost = this.windOn ? 2.1 : 1.0;
    this.swayTrees.forEach(({ obj, phase, amp }) => {
      obj.rotation.z = Math.sin(this.elapsed * 1.1 + phase) * amp * swayBoost;
      obj.rotation.x = Math.cos(this.elapsed * 0.8 + phase) * amp * 0.65 * swayBoost;
    });

    if (this.arykWater && this.arykWater.visible) {
      const pos = this.arykWater.geometry.attributes.position;
      const arr = pos.array;
      const waveAmp = this.rainOn ? 0.04 : 0.016;
      for (let i = 0; i < pos.count; i++) {
        const bx = this.arykWaterBase[i * 3];
        const bz = this.arykWaterBase[i * 3 + 2];
        arr[i * 3 + 1] = Math.sin(bx * 0.9 - this.elapsed * (this.rainOn ? 4.4 : 2.1) + bz * 1.6) * waveAmp;
      }
      pos.needsUpdate = true;
    }

    if (this.ebus && this.ebus.visible) {
      const cycle = this.elapsed % 22;
      let bx = 8.6;
      if (cycle < 5.5) {
        bx = 8.6;
      } else if (cycle < 12.5) {
        const t = (cycle - 5.5) / 7.0;
        bx = 8.6 - Math.pow(t, 1.5) * 30;
      } else if (cycle < 15.0) {
        bx = 22;
      } else {
        const t = (cycle - 15.0) / 7.0;
        bx = 22 - (1 - Math.pow(1 - t, 2.2)) * 13.4;
      }
      this.ebus.position.x = bx;
    }

    if (this.mistParticles && this.mistParticles.visible) {
      const mp = this.mistParticles.geometry.attributes.position;
      for (let i = 0; i < mp.count; i++) {
        let my = mp.getY(i) - this.mistVel[i] * dt;
        if (my < 0.75) my = 2.98;
        mp.setY(i, my);
      }
      mp.needsUpdate = true;
    }

    if (this.windOn) {
      this.windPulses.forEach((wp) => {
        const t = (this.elapsed * 0.34 + wp.offset) % 1;
        wp.curve.getPointAt(t, wp.mesh.position);
      });
    }

    if (this.rainOn) {
      const rp = this.rainLines.geometry.attributes.position;
      const arr = rp.array;
      for (let i = 0; i < this.rainSeeds.length; i++) {
        const sd = this.rainSeeds[i];
        sd.y -= sd.sp * dt;
        if (sd.y < 0.1) sd.y = 13.8;
        arr[i * 6] = sd.x;
        arr[i * 6 + 1] = sd.y;
        arr[i * 6 + 2] = sd.z;
        arr[i * 6 + 3] = sd.x;
        arr[i * 6 + 4] = sd.y - 0.65;
        arr[i * 6 + 5] = sd.z;
      }
      rp.needsUpdate = true;

      this.percolationDrops.forEach((pd) => {
        pd.mesh.position.y -= pd.sp * dt;
        if (pd.mesh.position.y < -1.75) pd.mesh.position.y = -0.15;
      });
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
