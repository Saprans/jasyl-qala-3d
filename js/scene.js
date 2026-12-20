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
    this.movingCars = [];
    this.pbr = {};
    this.models = {};
    this.envs = {};
    this.rgbeLoader = null;
    this.duskLoading = false;
    this.rafId = null;
    this.tabHidden = false;

    this._initRenderer();
    this._initLights();
    this._initCanvasTextures();
    this._initControls();

    this.running = true;
    document.addEventListener('visibilitychange', () => {
      this.tabHidden = document.hidden;
      if (this.tabHidden) {
        if (this.rafId) {
          cancelAnimationFrame(this.rafId);
          this.rafId = null;
        }
      } else if (this.running && !this.rafId) {
        this.clock.getDelta();
        this._tick();
      }
    });
    this._tick();

    // Load real CC0 day HDRI, PBR textures & GLB/GLTF models (dusk HDRI is lazy-loaded)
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
    this.scene.fog = new THREE.FogExp2(0xeae6df, 0.0044);

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.3, 420);
    // Bold hero framing showing the full 52×34 m Almaty urban quarter and peaks
    this.camera.position.set(34.0, 20.0, 38.0);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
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
    this.hemi = new THREE.HemisphereLight(0xf6f3ee, 0x6b6358, 0.56);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff3e0, 2.55);
    this.sun.position.set(28, 36, 22);
    this.sun.castShadow = true;
    const sm = window.innerWidth > 900 ? 2048 : 1024;
    this.sun.shadow.mapSize.set(sm, sm);
    this.sun.shadow.camera.near = 6;
    this.sun.shadow.camera.far = 130;
    const d = 38;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    this.scene.add(this.sun);

    this.rimLight = new THREE.DirectionalLight(0xa7c5dc, 0.36);
    this.rimLight.position.set(-34, 15, -28);
    this.scene.add(this.rimLight);

    // Local warm dusk architectural lights
    this.stopLight = new THREE.PointLight(0xffcb82, 0, 16, 1.6);
    this.stopLight.position.set(12.5, 3.0, 1.2);
    this.scene.add(this.stopLight);

    this.pergolaLight = new THREE.PointLight(0xffc97a, 0, 16, 1.5);
    this.pergolaLight.position.set(-9.5, 3.0, -1.8);
    this.scene.add(this.pergolaLight);

    this.pergolaLight2 = new THREE.PointLight(0xffc97a, 0, 14, 1.6);
    this.pergolaLight2.position.set(-19.0, 2.8, -0.2);
    this.scene.add(this.pergolaLight2);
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
    this.controls.minDistance = 8;
    this.controls.maxDistance = 90;
    this.controls.target.set(-0.5, 2.8, -1.0);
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
    this.rgbeLoader = new RGBELoader();
    const rgbeLoader = this.rgbeLoader;
    const texLoader = new THREE.TextureLoader();

    const pbrDefs = [
      ['asphalt', 'asphalt_02', 8, 1.8],
      ['cobble', 'grassy_cobblestone', 11, 5.0],
      ['oak', 'oak_wood_planks', 2.4, 1],
      ['grass', 'leafy_grass', 5, 3.5],
      ['gravel', 'sandy_gravel_02', 11, 1.2],
      ['plaster', 'white_plaster_02', 3.0, 2.0],
      ['soil', 'excavated_soil_wall', 6.5, 1.2],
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

    const total = 1 + pbrDefs.length * 3 + modelDefs.length;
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

    const tasks = [loadHDR('day', './assets/hdri/rooitou_park_1k.hdr')];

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

  _loadDuskEnv() {
    if (this.envs.dusk || this.duskLoading || !this.rgbeLoader || !this.pmrem) return;
    this.duskLoading = true;
    this.rgbeLoader.load(
      './assets/hdri/qwantani_dusk_2_puresky_1k.hdr',
      (hdr) => {
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        this.envs.dusk = this.pmrem.fromEquirectangular(hdr).texture;
        hdr.dispose();
        this.duskLoading = false;
        if (this.tod === 'dusk' && this.scene) {
          this.scene.environment = this.envs.dusk;
        }
      },
      undefined,
      () => { this.duskLoading = false; }
    );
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
    // Grand Ile-Alatau alpine ridge framed behind the 52×34 m quarter (-Z = south)
    const ridgeGrp = new THREE.Group();
    const w = 340;
    const d = 110;
    const geo = new THREE.PlaneGeometry(w, d, 112, 38);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cBase = new THREE.Color(0x8e9995);
    const cMid = new THREE.Color(0x7c8a94);
    const cSnow = new THREE.Color(0xf4f2ed);

    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      const nx = px / (w * 0.5);
      const nz = (pz + d * 0.5) / d;

      const edgeX = Math.max(0, 1 - nx * nx * 0.82);
      const ridgeCrest = Math.sin(Math.min(1, nz * 1.15) * Math.PI);
      const h = fbmRidge(px * 0.016 + 3.1, pz * 0.022 + 1.7) * 52 * edgeX * (0.30 + 0.70 * ridgeCrest);
      const peakBoost = fbmRidge(px * 0.04 - 4.0, pz * 0.036) * 14 * edgeX * ridgeCrest;
      const py = Math.max(0, h + peakBoost - (1 - ridgeCrest) * 6.0);
      pos.setY(i, py - 3.0);

      const t = THREE.MathUtils.clamp((py - 8) / 30, 0, 1);
      const col = cBase.clone().lerp(cMid, Math.min(1, t * 1.35));
      if (t > 0.58) {
        col.lerp(cSnow, THREE.MathUtils.clamp((t - 0.58) / 0.28, 0, 1));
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
    ridgeMesh.position.set(0, 0, -88);
    ridgeGrp.add(ridgeMesh);
    this.mountains = ridgeGrp;
    this.scene.add(ridgeGrp);

    // Architectural drafting floor beneath the cutaway plinth
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(240, 64),
      new THREE.MeshStandardMaterial({ color: 0xe0dcd3, roughness: 0.98, metalness: 0.0 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.82;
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

    // Main cutaway soil plinth (52 × 34 m urban quarter module)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(52, 2.78, 34), soilMat);
    plinth.position.set(0, -1.41, 0);
    plinth.receiveShadow = true;
    this.scene.add(plinth);

    // Crisp dark architectural museum base tray
    const rim = new THREE.Mesh(new THREE.BoxGeometry(52.4, 0.18, 34.4), darkBaseMat);
    rim.position.set(0, -2.75, 0);
    this.scene.add(rim);

    // Front cutaway aquifer chamber (28 m wide along Z = +17.02)
    const aquiferBg = new THREE.Mesh(new THREE.BoxGeometry(28.0, 0.84, 0.12), gravelMat);
    aquiferBg.position.set(-8.0, -1.72, 17.01);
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
    this.aquiferWater = new THREE.Mesh(new THREE.BoxGeometry(27.8, 0.78, 0.14), aquaMat);
    this.aquiferWater.position.set(-8.0, -2.06, 17.03);
    this.aquiferWater.scale.y = 0.28;
    this.scene.add(this.aquiferWater);

    const frameBarMat = new THREE.MeshStandardMaterial({ color: 0x22201d, roughness: 0.55, metalness: 0.45 });
    const fTop = new THREE.Mesh(new THREE.BoxGeometry(28.18, 0.07, 0.20), frameBarMat);
    fTop.position.set(-8.0, -1.29, 17.02);
    const fBot = fTop.clone();
    fBot.position.set(-8.0, -2.15, 17.02);
    const fL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.92, 0.20), frameBarMat);
    fL.position.set(-22.04, -1.72, 17.02);
    const fR = fL.clone();
    fR.position.set(6.04, -1.72, 17.02);
    this.scene.add(fTop, fBot, fL, fR);

    // Left cutaway aquifer chamber (14 m wide along X = -26.02)
    const sideAqua = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.74, 14.0), aquaMat);
    sideAqua.position.set(-26.01, -1.86, -1.5);
    sideAqua.scale.y = 0.35;
    this.sideAquiferWater = sideAqua;
    this.scene.add(sideAqua);

    // Underground root fibers peeking cleanly on the left cutaway face
    const rootMat = new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.92 });
    const rootGrp = new THREE.Group();
    [-5.8, -3.2, -0.6, 2.0].forEach((rz, i) => {
      for (let b = -1; b <= 1; b++) {
        const ptsSide = [
          new THREE.Vector3(-26.02, -0.08, rz + b * 0.26),
          new THREE.Vector3(-26.03, -0.68 - (i % 2) * 0.14, rz + b * 0.72),
          new THREE.Vector3(-26.03, -1.36, rz + b * 1.18),
        ];
        rootGrp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ptsSide), 8, 0.036, 5, false), rootMat));
      }
    });
    this.afterGroups.push({ obj: rootGrp, mode: 'fade' });
    this.scene.add(rootGrp);

    // 4-lane Poly Haven asphalt avenue (Z: +7.8 .. +17.0, center +12.4)
    const roadMat = this._pbrMat('asphalt', 0x3b3d3e, { normalScale: 0.75, extra: { metalness: 0.04 } });
    const road = new THREE.Mesh(new THREE.BoxGeometry(52.02, 0.06, 9.2), roadMat);
    road.position.set(0, -0.01, 12.4);
    road.receiveShadow = true;
    this.scene.add(road);

    // Double center yellow-white divider + dashed lane markings
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.76 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xd4a938, roughness: 0.78 });
    [-0.14, 0.14].forEach((dz) => {
      const mid = new THREE.Mesh(new THREE.BoxGeometry(51.8, 0.014, 0.10), yellowMat);
      mid.position.set(0, 0.025, 12.4 + dz);
      this.scene.add(mid);
    });
    [-22.5, -18.5, -14.5, -10.5, -6.5, -2.5, 9.5, 13.5, 17.5, 21.5].forEach((dx) => {
      [10.1, 14.7].forEach((lz) => {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.012, 0.14), lineMat);
        dash.position.set(dx, 0.025, lz);
        this.scene.add(dash);
      });
    });

    // Wide zebra crosswalk aligned with the accessible bridge & traffic lights
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xefede8, roughness: 0.74 });
    for (let i = 0; i < 8; i++) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.015, 8.2), stripeMat);
      st.position.set(1.8 + i * 0.72, 0.028, 12.4);
      st.receiveShadow = true;
      this.scene.add(st);
    }

    // Dedicated muted forest-green paved bike lane (Z: +5.3 .. +7.4)
    const bikeMat = new THREE.MeshStandardMaterial({ color: 0x2b614b, roughness: 0.80 });
    const bikeLane = new THREE.Mesh(new THREE.BoxGeometry(52.0, 0.09, 2.1), bikeMat);
    bikeLane.position.set(0, 0.025, 6.35);
    bikeLane.receiveShadow = true;
    this.afterGroups.push({ obj: bikeLane, mode: 'slab' });
    this.scene.add(bikeLane);
    for (let bx = -24; bx <= 24; bx += 4.0) {
      const bDash = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.014, 0.09), lineMat);
      bDash.position.set(bx, 0.075, 6.35);
      this.afterGroups.push({ obj: bDash, mode: 'fade' });
      this.scene.add(bDash);
    }

    // Limestone concrete curbs flanking bike lane & bio-aryk
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xbcb8af, roughness: 0.86 });
    [7.70, 5.00].forEach((cz) => {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(52.02, 0.16, 0.30), curbMat);
      curb.position.set(0, 0.05, cz);
      curb.receiveShadow = true;
      curb.castShadow = true;
      this.scene.add(curb);
    });

    // BEFORE barren dirt/asphalt lot vs AFTER Poly Haven grassy cobblestone eco-paver plaza
    // Stop cleanly at Z = +3.32 so the 52 m bio-aryk channel (Z = 3.34..4.86) stays completely open!
    const barrenSlab = new THREE.Mesh(
      new THREE.BoxGeometry(52.02, 0.08, 20.22),
      new THREE.MeshStandardMaterial({ map: this.tex.barren, roughness: 0.96 })
    );
    barrenSlab.position.set(0, 0.01, -6.79);
    barrenSlab.receiveShadow = true;
    this.scene.add(barrenSlab);

    const cobbleMat = this._pbrMat('cobble', 0x7b896a, { normalScale: 0.92 });
    const ecoSlab = new THREE.Mesh(new THREE.BoxGeometry(51.98, 0.10, 20.16), cobbleMat);
    ecoSlab.position.set(0, 0.03, -6.79);
    ecoSlab.receiveShadow = true;
    this.afterGroups.push({ obj: ecoSlab, mode: 'slab' });
    this.scene.add(ecoSlab);

    // Park turf lawns (Poly Haven leafy_grass PBR)
    const grassMat = this._pbrMat('grass', 0x4b743f, { normalScale: 0.8 });
    grassMat.color.setHex(0x88b36d);
    const lawnGroup = new THREE.Group();
    const lawnPatches = [
      { x: -18.5, z: -4.6, sx: 11.5, sz: 9.8, h: 0.13 },
      { x: -2.0, z: -4.0, sx: 7.4, sz: 7.2, h: 0.12 },
      { x: 2.0, z: -12.6, sx: 8.6, sz: 7.4, h: 0.12 },
      { x: 22.8, z: -2.6, sx: 5.8, sz: 8.2, h: 0.12 },
      { x: 2.0, z: 1.4, sx: 6.2, sz: 3.4, h: 0.11 },
    ];
    lawnPatches.forEach((lp) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(lp.sx, lp.h, lp.sz), grassMat);
      m.position.set(lp.x, 0.08, lp.z);
      m.receiveShadow = true;
      lawnGroup.add(m);
    });
    this.afterGroups.push({ obj: lawnGroup, mode: 'rise' });
    this.scene.add(lawnGroup);

    // 18 m yellow tactile inclusive paving strip along the bus stop sidewalk
    const tactileMat = new THREE.MeshStandardMaterial({ color: 0xd9a700, roughness: 0.72 });
    const tactile = new THREE.Mesh(new THREE.BoxGeometry(18.0, 0.025, 0.42), tactileMat);
    tactile.position.set(13.0, 0.095, 2.85);
    tactile.receiveShadow = true;
    this.afterGroups.push({ obj: tactile, mode: 'fade' });
    this.scene.add(tactile);
  }

  _buildBioAryk() {
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0xa19e96, roughness: 0.9 });
    const gravelMat = this._pbrMat('gravel', 0x7b7871, { normalScale: 0.7 });
    const oakMat = this._pbrMat('oak', 0x9b6e44, { normalScale: 0.55 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x262826, roughness: 0.42, metalness: 0.7 });

    // Full 52 m continuous bio-aryk at Z = +4.1 (above plinth top y=-0.02, framed by curb walls y=+0.08)
    const channelFloor = new THREE.Mesh(new THREE.BoxGeometry(52.04, 0.04, 1.56), gravelMat);
    channelFloor.material.color.setHex(0x3a545e);
    channelFloor.position.set(0, -0.015, 4.1);
    channelFloor.receiveShadow = true;
    this.scene.add(channelFloor);

    [-0.76, 0.76].forEach((dz) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(52.04, 0.16, 0.16), concreteMat);
      wall.position.set(0, 0.02, 4.1 + dz);
      wall.receiveShadow = true;
      wall.castShadow = true;
      this.scene.add(wall);
    });

    // BEFORE dry silted aryk
    const dryGrp = new THREE.Group();
    const dryBed = new THREE.Mesh(
      new THREE.BoxGeometry(51.9, 0.04, 1.36),
      new THREE.MeshStandardMaterial({ color: 0x867a69, roughness: 0.96 })
    );
    dryBed.position.set(0, 0.005, 4.1);
    dryGrp.add(dryBed);
    this.beforeGroups.push(dryGrp);
    this.scene.add(dryGrp);

    // Animated clear bio-aryk water (visible above solid plinth top y=-0.02)
    const waterGeo = new THREE.PlaneGeometry(51.95, 1.38, 64, 4);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e9bc4,
      roughness: 0.04,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.88,
      emissive: 0x0c516e,
      emissiveIntensity: 0.28,
    });
    this.arykWater = new THREE.Mesh(waterGeo, waterMat);
    this.arykWater.position.set(0, 0.035, 4.1);
    this.arykWaterBase = waterGeo.attributes.position.array.slice();
    this.afterGroups.push({ obj: this.arykWater, mode: 'fade' });
    this.scene.add(this.arykWater);

    // Bridges at X = -15.5, -5.0, +4.3, +12.5
    const bridgeXs = [-15.5, -5.0, 4.3, 12.5];
    const bioGrp = new THREE.Group();
    const rnd = mulberry(314);
    let ri = 0;
    for (let x = -24.8; x <= 24.8; x += 1.05) {
      if (bridgeXs.some((bx) => Math.abs(x - bx) < 1.55)) continue;

      if (rnd() > 0.28) {
        const usePH = rnd() > 0.35 && this.models.rockPH;
        const rock = usePH
          ? this._placeModel('rockPH', {
              x: x + (rnd() - 0.5) * 0.4,
              y: -0.04,
              z: 4.1 + (rnd() - 0.5) * 0.72,
              height: 0.18 + rnd() * 0.14,
              ry: rnd() * Math.PI * 2,
              subIndex: ri++,
            })
          : this._placeModel(rnd() > 0.5 ? 'rockQ1' : 'rockQ2', {
              x: x + (rnd() - 0.5) * 0.4,
              y: -0.03,
              z: 4.1 + (rnd() - 0.5) * 0.72,
              height: 0.18 + rnd() * 0.14,
              ry: rnd() * Math.PI * 2,
            });
        if (rock) bioGrp.add(rock);
      }

      const bankZ = rnd() > 0.5 ? 3.45 : 4.72;
      const fern = this._placeModel('fern', {
        x: x + (rnd() - 0.5) * 0.45,
        y: 0.02,
        z: bankZ + (rnd() - 0.5) * 0.2,
        height: 0.36 + rnd() * 0.28,
        ry: rnd() * Math.PI * 2,
        subIndex: Math.floor(rnd() * 4),
      });
      if (fern) bioGrp.add(fern);

      if (rnd() > 0.65) {
        const fl = this._placeModel('flowers', {
          x: x + (rnd() - 0.5) * 0.35,
          y: 0.08,
          z: 3.18 + (rnd() - 0.5) * 0.2,
          height: 0.24,
          ry: rnd() * Math.PI * 2,
        });
        if (fl) bioGrp.add(fl);
      }
    }

    bridgeXs.forEach((bx, bi) => {
      const bw = bi === 2 ? 3.2 : 2.55;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.10, 2.05), oakMat);
      deck.position.set(bx, 0.11, 4.1);
      deck.castShadow = true;
      deck.receiveShadow = true;
      bioGrp.add(deck);
      [-bw / 2 + 0.06, bw / 2 - 0.06].forEach((dx) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.98), steelMat);
        rail.position.set(bx + dx, 0.21, 4.1);
        bioGrp.add(rail);
      });
    });

    const grate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 1.32), steelMat);
    grate.position.set(-0.6, 0.045, 4.1);
    bioGrp.add(grate);

    this.afterGroups.push({ obj: bioGrp, mode: 'rise' });
    this.scene.add(bioGrp);
  }

  _addWindowsToBlock(bGrp, { cx, cz, w, h, d, floors, cols, skipRightBay = false }) {
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x45443f, roughness: 0.72 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2f312e, roughness: 0.5 });
    const glassRailMat = new THREE.MeshPhysicalMaterial({ color: 0xaabfc4, transparent: true, opacity: 0.42, roughness: 0.08 });
    const frontZ = cz + d / 2 + 0.02;

    const seamMat = new THREE.MeshStandardMaterial({ color: 0xc2bbb0, roughness: 0.9 });
    for (let fl = 1; fl < floors; fl++) {
      const sy = fl * (h / floors);
      const seam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.05, d + 0.04), seamMat);
      seam.position.set(cx, sy, cz);
      bGrp.add(seam);
    }

    const usableCols = skipRightBay ? cols - 2 : cols;
    const stepX = skipRightBay ? (w - 6.8) / usableCols : w / cols;
    const startX = cx - w / 2 + stepX * 0.5 + 0.2;

    for (let fl = 0; fl < floors; fl++) {
      for (let col = 0; col < usableCols; col++) {
        const wx = startX + col * stepX;
        const wy = 1.65 + fl * ((h - 2.0) / floors);
        const winMat = new THREE.MeshStandardMaterial({
          color: 0x2e3f48,
          roughness: 0.1,
          metalness: 0.78,
          emissive: 0xffc677,
          emissiveIntensity: 0.0,
        });
        this.windowEmissives.push(winMat);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.52, 1.42, 0.12), frameMat);
        frame.position.set(wx, wy, frontZ);
        bGrp.add(frame);
        const glass = new THREE.Mesh(new THREE.BoxGeometry(1.34, 1.24, 0.15), winMat);
        glass.position.set(wx, wy, frontZ + 0.01);
        bGrp.add(glass);
        const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.30, 0.17), frameMat);
        mullV.position.set(wx, wy, frontZ + 0.02);
        bGrp.add(mullV);
        const mullH = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.05, 0.17), frameMat);
        mullH.position.set(wx, wy + 0.14, frontZ + 0.02);
        bGrp.add(mullH);

        if (fl >= 1 && col % 2 === 1) {
          const bal = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.13, 0.62), trimMat);
          bal.position.set(wx, wy - 0.74, frontZ + 0.30);
          bal.castShadow = true;
          bGrp.add(bal);
          const rail = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.56, 0.04), glassRailMat);
          rail.position.set(wx, wy - 0.42, frontZ + 0.58);
          bGrp.add(rail);
        }
      }
    }
  }

  _buildBuildingAndLivingWall() {
    const bGrp = new THREE.Group();
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x45443f, roughness: 0.72 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2f312e, roughness: 0.5 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x242624, metalness: 0.72, roughness: 0.35 });
    const oakMat = this._pbrMat('oak', 0x9b6e44, { normalScale: 0.55 });

    // === 1. LEFT/CENTER 5-STORY ALMATY MODERNIST BLOCK (19 × 13 × 5.2 m) ===
    const b1Mat = this._pbrMat('plaster', 0xe2dbd0, { normalScale: 0.45, roughness: 0.94 });
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(19.0, 13.0, 5.2), b1Mat);
    b1.position.set(-12.0, 6.5, -13.6);
    b1.castShadow = true;
    b1.receiveShadow = true;
    bGrp.add(b1);

    const p1 = new THREE.Mesh(new THREE.BoxGeometry(19.35, 0.42, 5.5), trimMat);
    p1.position.set(-12.0, 13.2, -13.6);
    p1.castShadow = true;
    bGrp.add(p1);

    const hvac1 = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.95, 1.6),
      new THREE.MeshStandardMaterial({ color: 0xb6b5ae, roughness: 0.58, metalness: 0.35 })
    );
    hvac1.position.set(-17.8, 13.85, -13.8);
    hvac1.castShadow = true;
    bGrp.add(hvac1);

    this._addWindowsToBlock(bGrp, { cx: -12.0, cz: -13.6, w: 19.0, h: 13.0, d: 5.2, floors: 5, cols: 6, skipRightBay: true });

    // Ground-floor architectural green cafe awning
    const awningTop = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 0.10, 1.65),
      new THREE.MeshStandardMaterial({ color: 0x1b5e43, roughness: 0.62, metalness: 0.15 })
    );
    awningTop.position.set(-15.8, 2.86, -10.22);
    awningTop.rotation.x = 0.22;
    awningTop.castShadow = true;
    bGrp.add(awningTop);
    const awningEdge = new THREE.Mesh(new THREE.BoxGeometry(8.64, 0.11, 0.07), steelMat);
    awningEdge.position.set(-15.8, 2.68, -9.45);
    bGrp.add(awningEdge);

    // === 2. RIGHT 6-STORY CORNER APARTMENT BLOCK (17.2 × 15.6 × 5.2 m) ===
    // Leaves an 8.7 m scenic central gap (X: -2.5 .. +6.2) framing Zailiyskiy Alatau mountains!
    const b2Mat = this._pbrMat('plaster', 0xdcd4c6, { normalScale: 0.45, roughness: 0.94 });
    b2Mat.color.setHex(0xdfd7c7);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(17.2, 15.6, 5.2), b2Mat);
    b2.position.set(14.8, 7.8, -13.6);
    b2.castShadow = true;
    b2.receiveShadow = true;
    bGrp.add(b2);

    const p2 = new THREE.Mesh(new THREE.BoxGeometry(17.55, 0.42, 5.5), trimMat);
    p2.position.set(14.8, 15.8, -13.6);
    p2.castShadow = true;
    bGrp.add(p2);

    const hvac2 = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 1.1, 1.7),
      new THREE.MeshStandardMaterial({ color: 0xb0afa8, roughness: 0.58, metalness: 0.35 })
    );
    hvac2.position.set(19.2, 16.5, -13.8);
    hvac2.castShadow = true;
    bGrp.add(hvac2);

    this._addWindowsToBlock(bGrp, { cx: 14.8, cz: -13.6, w: 17.2, h: 15.6, d: 5.2, floors: 6, cols: 5 });

    // === 3. FAR-LEFT TIMBER & GLASS ECO-KIOSK / COMMUNITY PAVILION ===
    const kiosk = new THREE.Group();
    kiosk.position.set(-22.2, 0.08, -5.4);
    const kBase = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.18, 4.2), trimMat);
    kBase.position.y = 0.09;
    kiosk.add(kBase);
    const kCore = new THREE.Mesh(new THREE.BoxGeometry(4.0, 2.8, 3.6), oakMat);
    kCore.position.set(-0.2, 1.55, -0.15);
    kCore.castShadow = true;
    kiosk.add(kCore);
    const kGlass = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 2.35, 0.10),
      new THREE.MeshPhysicalMaterial({ color: 0x3b4e54, roughness: 0.08, metalness: 0.55, emissive: 0xffc677, emissiveIntensity: 0.0 })
    );
    this.windowEmissives.push(kGlass.material);
    kGlass.position.set(-0.1, 1.48, 1.72);
    kiosk.add(kGlass);
    const kRoof = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.24, 4.7), steelMat);
    kRoof.position.y = 3.08;
    kRoof.castShadow = true;
    kiosk.add(kRoof);
    const kSedum = new THREE.Mesh(
      new THREE.BoxGeometry(4.7, 0.16, 4.3),
      new THREE.MeshStandardMaterial({ map: this.tex.sedum, roughness: 0.92 })
    );
    kSedum.position.y = 3.26;
    kiosk.add(kSedum);
    bGrp.add(kiosk);

    // === VERTICAL LIVING GREEN WALLS (AFTER) ===
    const wallGrp = new THREE.Group();
    const lwMat = new THREE.MeshStandardMaterial({ map: this.tex.livingWall, roughness: 0.88 });

    // Main tall living wall on south bay of Left Block (6.6 × 10.6 m)
    const lwPanel = new THREE.Mesh(new THREE.BoxGeometry(6.6, 10.6, 0.30), lwMat);
    lwPanel.position.set(-5.8, 6.2, -10.92);
    lwPanel.castShadow = true;
    lwPanel.receiveShadow = true;
    wallGrp.add(lwPanel);

    // Side living wall on east face of Left Block facing the mountain gap
    const lwSide1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 10.6, 4.3), lwMat);
    lwSide1.position.set(-2.46, 6.2, -13.6);
    lwSide1.castShadow = true;
    wallGrp.add(lwSide1);

    // Accent living wall on west face of Right Block facing the central courtyard gap
    const lwSide2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 12.2, 4.2), lwMat);
    lwSide2.position.set(6.14, 7.0, -13.6);
    lwSide2.castShadow = true;
    wallGrp.add(lwSide2);

    const rnd = mulberry(404);
    for (let i = 0; i < 22; i++) {
      const tuft = this._placeModel('sorrel', {
        x: -8.6 + rnd() * 5.6,
        y: 1.55 + rnd() * 9.2,
        z: -10.70,
        height: 0.62 + rnd() * 0.32,
        rx: Math.PI * 0.48,
        ry: rnd() * Math.PI * 2,
        subIndex: i,
      });
      if (tuft) wallGrp.add(tuft);
    }

    [-9.1, -6.9, -4.7, -2.5].forEach((fx) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 11.0, 0.38), steelMat);
      bar.position.set(fx, 6.2, -10.92);
      wallGrp.add(bar);
    });

    // 4 limestone fern planters beneath main living wall
    const planterMat = new THREE.MeshStandardMaterial({ color: 0xc2bcb2, roughness: 0.88 });
    const soilBedMat = new THREE.MeshStandardMaterial({ color: 0x3b2f24, roughness: 0.95 });
    [-8.4, -6.7, -5.0, -3.3].forEach((px, pi) => {
      const trough = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.48, 0.72), planterMat);
      trough.position.set(px, 0.32, -10.35);
      trough.castShadow = true;
      trough.receiveShadow = true;
      wallGrp.add(trough);
      const soilTop = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.05, 0.58), soilBedMat);
      soilTop.position.set(px, 0.55, -10.35);
      wallGrp.add(soilTop);
      const fern = this._placeModel('fern', { x: px - 0.25, y: 0.56, z: -10.35, height: 0.48, ry: pi * 1.1, subIndex: pi });
      if (fern) wallGrp.add(fern);
      const sorrel = this._placeModel('sorrel', { x: px + 0.25, y: 0.56, z: -10.35, height: 0.40, ry: pi * 0.7 + 0.4, subIndex: pi + 2 });
      if (sorrel) wallGrp.add(sorrel);
    });

    this.afterGroups.push({ obj: wallGrp, mode: 'rise' });
    this.scene.add(wallGrp);
    this.scene.add(bGrp);
  }

  _buildPergola(parent, px, pz, w, d, oakMat, steelMat, vines = 10) {
    const perg = new THREE.Group();
    [[-w / 2 + 0.25, -d / 2 + 0.25], [w / 2 - 0.25, -d / 2 + 0.25], [-w / 2 + 0.25, d / 2 - 0.25], [w / 2 - 0.25, d / 2 - 0.25]].forEach(([ox, oz]) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.25, 0.18), steelMat);
      post.position.set(px + ox, 1.66, pz + oz);
      post.castShadow = true;
      perg.add(post);
    });
    [-d / 2 + 0.25, d / 2 - 0.25].forEach((oz) => {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.20, 0.18), oakMat);
      beam.position.set(px, 3.26, pz + oz);
      beam.castShadow = true;
      perg.add(beam);
    });
    for (let i = -w / 2 + 0.2; i <= w / 2 - 0.2; i += 0.44) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.15, d + 0.25), oakMat);
      slat.position.set(px + i, 3.38, pz);
      slat.castShadow = true;
      perg.add(slat);
    }
    for (let i = 0; i < vines; i++) {
      const vine = this._placeModel('sorrel', {
        x: px - w / 2 + 0.5 + (i / Math.max(1, vines - 1)) * (w - 1.0),
        y: 3.24,
        z: pz + (i % 2 === 0 ? -d * 0.32 : d * 0.30),
        height: 0.48,
        ry: i * 0.9,
        subIndex: i,
      });
      if (vine) perg.add(vine);
    }
    parent.add(perg);
  }

  _buildSortingStation(parent, x0, z0, steelMat) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 0.46), steelMat);
    base.position.set(x0, 0.12, z0);
    base.castShadow = true;
    parent.add(base);
    [0x1b5e43, 0x2b5f8f, 0xb87620].forEach((col, bi) => {
      const bx = x0 - 0.40 + bi * 0.40;
      const bin = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.78, 0.36),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.44, metalness: 0.2 })
      );
      bin.position.set(bx, 0.54, z0);
      bin.castShadow = true;
      parent.add(bin);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.38), steelMat);
      lid.position.set(bx, 0.96, z0);
      parent.add(lid);
      const slot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.068, 0.068, 0.02, 12),
        new THREE.MeshStandardMaterial({ color: 0x111211, roughness: 0.9 })
      );
      slot.rotation.x = Math.PI / 2;
      slot.position.set(bx, 0.74, z0 + 0.185);
      parent.add(slot);
    });
  }

  _buildBikeRack(parent, x0, z0, steelMat) {
    const bikeMat = new THREE.MeshStandardMaterial({ color: 0x1b5e43, roughness: 0.4, metalness: 0.6 });
    for (let i = 0; i < 3; i++) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.034, 8, 16, Math.PI), steelMat);
      arch.position.set(x0 + i * 0.68, 0.42, z0);
      arch.rotation.y = Math.PI / 2;
      arch.castShadow = true;
      parent.add(arch);
    }
    [x0 + 0.24, x0 + 0.92].forEach((bx) => {
      const bk = new THREE.Group();
      bk.position.set(bx, 0.34, z0);
      [-0.36, 0.36].forEach((wz) => {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.028, 6, 14), steelMat);
        wheel.position.z = wz;
        wheel.rotation.y = Math.PI / 2;
        bk.add(wheel);
      });
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.22, 0.70), bikeMat);
      frame.position.y = 0.17;
      bk.add(frame);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.035, 0.035), steelMat);
      bar.position.set(0, 0.45, -0.34);
      bk.add(bar);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 0.2), steelMat);
      seat.position.set(0, 0.40, 0.22);
      bk.add(seat);
      parent.add(bk);
    });
  }

  _buildPocketPark() {
    const parkGrp = new THREE.Group();
    const oakMat = this._pbrMat('oak', 0x9b6e44, { normalScale: 0.6 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x242624, metalness: 0.72, roughness: 0.34 });

    // 26 mixed Quaternius CC0 Almaty trees (elm, birch, Tien-Shan pine, heights 5.4–8.2 m)
    const treePlacements = [
      // West park & eco-kiosk grove
      ['treeC1', -23.6, -1.2, 7.2, 0.4], ['birch1', -21.2, 2.0, 6.2, 1.5], ['pine1', -24.0, -9.8, 8.0, 0.8],
      ['treeC2', -20.8, -9.4, 6.8, 2.1], ['birch2', -14.2, -9.2, 5.9, 1.2], ['treeC3', -12.8, 2.1, 6.0, 2.7],
      // Main pergola & central promenade
      ['treeC1', -15.0, -2.4, 6.6, 0.6], ['birch1', -6.8, 2.1, 5.8, 1.9], ['treeC2', -3.6, -5.8, 7.4, 2.4],
      ['pine2', -0.4, -8.8, 8.2, 0.3], ['birch2', 2.8, -6.2, 6.4, 1.1], ['treeC3', 1.4, -13.6, 7.6, 0.9],
      ['pine1', 4.0, -14.2, 7.9, 2.2], ['treeC1', 3.4, -1.6, 5.9, 1.4], ['birch1', 0.2, 1.9, 5.4, 0.5],
      // East side flanking Green Bus Stop & Right Block
      ['treeC2', 7.2, -3.8, 6.8, 1.7], ['birch2', 8.4, -7.8, 6.1, 2.5], ['pine1', 12.2, -8.2, 7.5, 0.4],
      ['treeC3', 16.5, -8.4, 6.9, 1.3], ['pine2', 21.8, -8.6, 8.1, 2.8], ['treeC1', 23.2, -2.8, 7.2, 0.7],
      ['birch1', 20.6, 1.9, 5.9, 1.6], ['treeC2', 24.0, 1.6, 6.4, 2.3], ['pine2', 24.2, -6.2, 7.7, 1.1],
      ['treeC3', -19.2, -3.6, 5.7, 0.2], ['birch2', -10.8, 2.1, 5.5, 2.9],
    ];
    treePlacements.forEach(([key, x, z, h, ry], idx) => {
      const t = this._placeModel(key, { x, y: 0.08, z, height: h, ry });
      if (t) {
        parkGrp.add(t);
        this.swayTrees.push({ obj: t, phase: idx * 0.95, amp: 0.013 });
      }
    });

    // Two architectural oak-slat pergolas
    this._buildPergola(parkGrp, -9.5, -1.8, 7.0, 4.2, oakMat, steelMat, 10);
    this._buildPergola(parkGrp, -19.0, -0.2, 4.8, 3.4, oakMat, steelMat, 7);

    // 6 Kenney CC0 benches
    [
      [-9.5, -2.9, 0], [-9.5, -0.7, Math.PI],
      [-19.0, -1.1, 0], [-19.0, 0.7, Math.PI],
      [-2.8, 0.8, Math.PI / 2], [4.2, 0.8, -Math.PI / 2],
    ].forEach(([bx, bz, ry]) => {
      const bk = this._placeModel('benchK', { x: bx, y: 0.08, z: bz, height: 0.82, ry });
      if (bk) parkGrp.add(bk);
    });

    // Terracotta kids playground with oak slide tower + moss-green pitched roof + climbing boulder
    const pgX = -16.8, pgZ = -6.8;
    const playPad = new THREE.Mesh(
      new THREE.CylinderGeometry(3.4, 3.4, 0.14, 32),
      new THREE.MeshStandardMaterial({ color: 0xb86b52, roughness: 0.90 })
    );
    playPad.position.set(pgX, 0.11, pgZ);
    playPad.receiveShadow = true;
    parkGrp.add(playPad);

    const towerGrp = new THREE.Group();
    towerGrp.position.set(pgX - 0.5, 0.18, pgZ - 0.2);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.65, 2.0, 1.65), oakMat);
    tower.position.y = 1.0;
    tower.castShadow = true;
    towerGrp.add(tower);
    const tRoof = new THREE.Mesh(
      new THREE.ConeGeometry(1.42, 0.95, 4),
      new THREE.MeshStandardMaterial({ color: 0x1b5e43, roughness: 0.72 })
    );
    tRoof.position.y = 2.46;
    tRoof.rotation.y = Math.PI / 4;
    tRoof.castShadow = true;
    towerGrp.add(tRoof);
    const chute = new THREE.Mesh(
      new THREE.BoxGeometry(0.80, 0.12, 2.65),
      new THREE.MeshStandardMaterial({ color: 0x567768, roughness: 0.44 })
    );
    chute.position.set(0, 0.90, 1.68);
    chute.rotation.x = 0.56;
    chute.castShadow = true;
    towerGrp.add(chute);
    parkGrp.add(towerGrp);

    const climbRock = this._placeModel('rockPH', { x: pgX + 1.85, y: 0.16, z: pgZ + 0.65, height: 0.92, ry: 0.7, subIndex: 0 });
    if (climbRock) parkGrp.add(climbRock);

    // 2 matte waste sorting stations & 2 bike racks
    this._buildSortingStation(parkGrp, -3.5, 2.2, steelMat);
    this._buildSortingStation(parkGrp, 17.8, 1.6, steelMat);
    this._buildBikeRack(parkGrp, -1.6, -1.4, steelMat);
    this._buildBikeRack(parkGrp, 21.8, -0.6, steelMat);

    // 7 dark-charcoal Quaternius streetlights
    [
      [-21.8, 2.3, 0], [-14.2, 2.3, 0], [-7.2, 2.3, 0],
      [-0.6, 2.3, 0], [5.8, 2.3, 0], [18.4, 2.3, Math.PI], [23.8, 2.3, Math.PI],
    ].forEach(([lx, lz, ry]) => {
      const lamp = this._placeModel('streetlight', { x: lx, y: 0.08, z: lz, height: 4.15, ry, tint: 0x2f3331 });
      if (lamp) parkGrp.add(lamp);
      const pl = new THREE.PointLight(0xffcb80, 0, 12, 1.7);
      pl.position.set(lx, 3.9, lz);
      this.lampLights.push(pl);
      this.scene.add(pl);
    });

    // 2 Quaternius traffic lights flanking the wide zebra crosswalk
    const tl1 = this._placeModel('trafficlight', { x: 1.2, y: 0.08, z: 7.75, height: 3.85, ry: -Math.PI / 2 });
    const tl2 = this._placeModel('trafficlight', { x: 7.5, y: 0.08, z: 7.75, height: 3.85, ry: Math.PI / 2 });
    if (tl1) parkGrp.add(tl1);
    if (tl2) parkGrp.add(tl2);

    // Rich CC0 undergrowth shrubs, ferns & flowers
    const shrubSpots = [
      ['bush1', -21.2, -2.5, 1.0], ['bush2', -13.2, -6.2, 0.9], ['bush1', -4.2, -8.5, 1.05],
      ['sorrel', -1.8, -5.8, 0.65], ['bush2', 1.8, -9.2, 0.92], ['fern', 3.6, -4.5, 0.6],
      ['bush1', 10.6, -5.8, 1.0], ['bush2', 15.2, -5.6, 0.95], ['sorrel', 18.8, -5.4, 0.66],
      ['bush1', 22.8, -4.8, 1.05], ['flowers', -13.4, -0.8, 0.34], ['flowers', -2.6, -1.8, 0.32],
      ['flowers', 5.2, -2.2, 0.32], ['flowers', 22.4, -1.2, 0.34], ['fern', -22.2, 0.6, 0.56],
      ['sorrel', -16.8, 1.4, 0.62], ['bush2', 0.8, -2.8, 0.82], ['fern', 6.4, 1.6, 0.50],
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
    const x0 = 12.5, z0 = 1.0;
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
      new THREE.CylinderGeometry(0.065, 0.065, 3.3, 8),
      new THREE.MeshStandardMaterial({ color: 0x6f5c4e, roughness: 0.85, metalness: 0.3 })
    );
    oldPole.position.set(x0 - 2.2, 1.65, z0 + 1.15);
    oldPole.castShadow = true;
    oldGrp.add(oldPole);
    const oldSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.60, 0.05),
      new THREE.MeshStandardMaterial({ color: 0xb89646, roughness: 0.72 })
    );
    oldSign.position.set(x0 - 2.2, 3.05, z0 + 1.15);
    oldGrp.add(oldSign);
    this.beforeGroups.push(oldGrp);
    this.scene.add(oldGrp);

    // AFTER state: Upgraded 8.2 × 3.3 m Solar + Sedum Mist-Cooling Shelter
    const platform = new THREE.Mesh(
      new THREE.BoxGeometry(9.0, 0.15, 3.6),
      new THREE.MeshStandardMaterial({ color: 0xcbc6bc, roughness: 0.88 })
    );
    platform.position.set(x0, 0.1, z0 + 0.1);
    platform.receiveShadow = true;
    stopGrp.add(platform);

    [-3.85, 3.85].forEach((dx) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.20, 3.25, 0.26), steelMat);
      col.position.set(x0 + dx, 1.72, z0 - 1.0);
      col.castShadow = true;
      stopGrp.add(col);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.20, 3.0), steelMat);
      arm.position.set(x0 + dx, 3.28, z0 + 0.35);
      arm.castShadow = true;
      stopGrp.add(arm);
    });

    const roof = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.24, 3.3), steelMat);
    roof.position.set(x0, 3.38, z0 + 0.3);
    roof.castShadow = true;
    stopGrp.add(roof);

    const soffit = new THREE.Mesh(new THREE.BoxGeometry(7.85, 0.08, 2.95), oakMat);
    soffit.position.set(x0, 3.24, z0 + 0.3);
    stopGrp.add(soffit);

    const ledMat = new THREE.MeshStandardMaterial({ color: 0xffe4b0, emissive: 0xffc66d, emissiveIntensity: 0.12 });
    this.ledMaterials.push(ledMat);
    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.04, 0.16), ledMat);
    ledStrip.position.set(x0, 3.19, z0 + 0.48);
    stopGrp.add(ledStrip);

    const greenRoof = new THREE.Mesh(
      new THREE.BoxGeometry(7.8, 0.18, 1.45),
      new THREE.MeshStandardMaterial({ map: this.tex.sedum, roughness: 0.92 })
    );
    greenRoof.position.set(x0, 3.57, z0 - 0.52);
    greenRoof.castShadow = true;
    stopGrp.add(greenRoof);

    // 4 tilted solar panels along the front edge
    const pvMat = new THREE.MeshStandardMaterial({ map: this.tex.solar, roughness: 0.16, metalness: 0.85 });
    for (let i = 0; i < 4; i++) {
      const pv = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.05, 1.25), pvMat);
      pv.position.set(x0 - 2.82 + i * 1.88, 3.74, z0 + 0.98);
      pv.rotation.x = 0.28;
      pv.castShadow = true;
      stopGrp.add(pv);
    }

    const mossPanel = new THREE.Mesh(
      new THREE.BoxGeometry(5.5, 2.75, 0.20),
      new THREE.MeshStandardMaterial({ map: this.tex.livingWall, roughness: 0.88 })
    );
    mossPanel.position.set(x0 - 0.95, 1.56, z0 - 1.0);
    mossPanel.castShadow = true;
    stopGrp.add(mossPanel);

    const rightGlass = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.75, 0.06), glassMat);
    rightGlass.position.set(x0 + 2.8, 1.56, z0 - 1.0);
    stopGrp.add(rightGlass);

    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.75, 2.4), glassMat);
    sideGlass.position.set(x0 + 3.85, 1.56, z0 + 0.2);
    stopGrp.add(sideGlass);

    const signBox = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.62, 0.10), steelMat);
    signBox.position.set(x0 - 0.75, 2.66, z0 + 1.65);
    stopGrp.add(signBox);
    const signFace = new THREE.Mesh(
      new THREE.PlaneGeometry(2.40, 0.50),
      new THREE.MeshStandardMaterial({
        map: this.tex.busSign,
        emissiveMap: this.tex.busSign,
        emissive: 0x4cc38a,
        emissiveIntensity: 0.55,
      })
    );
    signFace.position.set(x0 - 0.75, 2.66, z0 + 1.71);
    stopGrp.add(signFace);

    // Dual oak slatted benches under shelter
    [-1.8, 1.0].forEach((bx) => {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.10, 0.54), oakMat);
      seat.position.set(x0 + bx, 0.64, z0 - 0.42);
      seat.castShadow = true;
      stopGrp.add(seat);
      [-0.85, 0.85].forEach((dx) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.50, 0.44), steelMat);
        leg.position.set(x0 + bx + dx, 0.34, z0 - 0.42);
        stopGrp.add(leg);
      });
    });

    // Subtle evaporative mist droplets along canopy lip
    const mCount = 44;
    const mPos = new Float32Array(mCount * 3);
    this.mistVel = [];
    for (let i = 0; i < mCount; i++) {
      mPos[i * 3] = x0 - 3.3 + Math.random() * 6.6;
      mPos[i * 3 + 1] = 3.1 - Math.random() * 1.9;
      mPos[i * 3 + 2] = z0 + 1.55 + (Math.random() - 0.5) * 0.32;
      this.mistVel.push(0.28 + Math.random() * 0.32);
    }
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    this.mistParticles = new THREE.Points(
      mGeo,
      new THREE.PointsMaterial({ color: 0xe2f3f5, size: 0.16, transparent: true, opacity: 0.30, depthWrite: false })
    );
    stopGrp.add(this.mistParticles);

    this.afterGroups.push({ obj: stopGrp, mode: 'rise' });
    this.scene.add(stopGrp);
  }

  _buildElectricBus() {
    // Sculpted Almaty low-floor electric bus + 2 moving Kenney cars on the 4-lane avenue
    const bus = new THREE.Group();
    const shape = new THREE.Shape();
    const L = 8.4;
    const H = 2.45;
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
      depth: 2.12,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 4,
    });
    bodyGeo.translate(0, 0.36, -1.06);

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

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(8.36, 0.82, 2.34), greenMat);
    skirt.position.set(0, 0.79, 0);
    skirt.castShadow = true;
    bus.add(skirt);

    const winBand = new THREE.Mesh(new THREE.BoxGeometry(7.90, 0.98, 2.35), glassMat);
    winBand.position.set(0.05, 1.94, 0);
    bus.add(winBand);

    [-2.5, -0.6, 1.3, 2.9].forEach((mx) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.04, 2.37), trimMat);
      post.position.set(mx, 1.94, 0);
      bus.add(post);
    });
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.22, 1.92, 0.04), trimMat);
    doorFrame.position.set(-1.55, 1.42, -1.185);
    bus.add(doorFrame);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.24, 2.02), glassMat);
    windshield.position.set(-4.22, 1.84, 0);
    windshield.rotation.z = -0.06;
    bus.add(windshield);

    const dest = new THREE.Mesh(
      new THREE.PlaneGeometry(1.48, 0.32),
      new THREE.MeshStandardMaterial({
        map: this.tex.busHead,
        emissiveMap: this.tex.busHead,
        emissive: 0x4cc38a,
        emissiveIntensity: 0.72,
      })
    );
    dest.position.set(-4.31, 2.58, 0);
    dest.rotation.y = -Math.PI / 2;
    bus.add(dest);

    [-1.18, 1.18].forEach((mz) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.09), trimMat);
      m.position.set(-4.05, 2.0, mz);
      bus.add(m);
    });

    const batt = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.22, 1.52), bodyMat);
    batt.position.set(0.15, 2.94, 0);
    batt.castShadow = true;
    bus.add(batt);
    const battTrim = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.08, 1.36), greenMat);
    battTrim.position.set(0.15, 3.07, 0);
    bus.add(battTrim);

    [[-2.6, -1.10], [-2.6, 1.10], [2.6, -1.10], [2.6, 1.10]].forEach(([wx, wz]) => {
      const well = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.50, 0.24, 18), trimMat);
      well.rotation.x = Math.PI / 2;
      well.position.set(wx, 0.46, wz * 0.96);
      bus.add(well);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.28, 20), tireMat);
      tire.rotation.x = Math.PI / 2;
      tire.position.set(wx, 0.43, wz);
      tire.castShadow = true;
      bus.add(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.30, 14), rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(wx, 0.43, wz);
      bus.add(rim);
    });

    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffe6, emissive: 0xffe8a8, emissiveIntensity: 0.2 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xd9382e, emissive: 0xff2222, emissiveIntensity: 0.2 });
    this.ledMaterials.push(headMat, tailMat);
    [-0.72, 0.72].forEach((lz) => {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.36), headMat);
      h.position.set(-4.28, 0.78, lz);
      bus.add(h);
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.36), tailMat);
      t.position.set(4.28, 0.82, lz);
      bus.add(t);
    });

    bus.position.set(12.5, 0.02, 9.02);
    this.ebus = bus;
    this.afterGroups.push({ obj: bus, mode: 'fade' });
    this.scene.add(bus);

    // 2 moving Kenney CC0 cars centered in their respective lanes
    const sedan = this._placeModel('sedan', { x: -14, y: 0.03, z: 11.20, height: 1.48, ry: -Math.PI / 2 });
    if (sedan) {
      this.scene.add(sedan);
      this.movingCars.push({ obj: sedan, dir: -1, speed: 6.2, offset: 14 });
    }
    const suv = this._placeModel('suv', { x: -6, y: 0.03, z: 15.80, height: 1.66, ry: Math.PI / 2 });
    if (suv) {
      this.scene.add(suv);
      this.movingCars.push({ obj: suv, dir: 1, speed: 5.4, offset: 6 });
    }
  }

  _buildBeforeClutter() {
    // 6 parked Kenney CC0 cars + rubble rocks cluttering the barren 52×34 lot in Қазір (0%) mode
    const carGrp = new THREE.Group();
    const specs = [
      ['sedan', -18.2, -3.5, 0.08, 1.44],
      ['suv', -13.0, -4.1, -0.06, 1.64],
      ['taxi', -7.2, -2.6, 0.12, 1.44],
      ['sedan', -1.8, -4.8, 3.05, 1.44],
      ['suv', 14.5, -2.2, 0.04, 1.64],
      ['taxi', 20.5, -3.2, -0.14, 1.44],
    ];
    specs.forEach(([key, x, z, ry, h]) => {
      const c = this._placeModel(key, { x, y: 0.05, z, height: h, ry });
      if (c) carGrp.add(c);
    });
    for (let i = 0; i < 8; i++) {
      const rk = this._placeModel(i % 2 === 0 ? 'rockQ1' : 'rockQ2', {
        x: -16 + i * 4.6,
        y: 0.05,
        z: -0.2 + ((i * 5) % 6) - 3,
        height: 0.42,
        ry: i * 1.1,
        tint: '#a89f93',
      });
      if (rk) carGrp.add(rk);
    }
    this.beforeGroups.push(carGrp);
    this.scene.add(carGrp);
  }

  _buildInclusiveFigures() {
    const figGrp = new THREE.Group();
    const makeScaleFigure = (x, y, z, color, ry = 0, scale = 1.0) => {
      const p = new THREE.Group();
      p.position.set(x, y, z);
      p.rotation.y = ry;
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.68, metalness: 0.05 });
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
      p.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.11 * scale, 14, 12), mat);
      head.position.y = 1.54 * scale;
      head.castShadow = true;
      p.add(head);
      return p;
    };

    const makeWheelchairFigure = (x, y, z, ry = 0) => {
      const wc = new THREE.Group();
      wc.position.set(x, y, z);
      wc.rotation.y = ry;
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x242624, roughness: 0.45, metalness: 0.6 });
      const personMat = new THREE.MeshStandardMaterial({ color: 0x1b5e43, roughness: 0.65, metalness: 0.06 });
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

    // 12 architectural maquette scale figures across the 52×34 m quarter
    [
      [-9.0, 0.08, -2.0, 0x3b3d3a, 0.4, 1.02],
      [-10.2, 0.08, -1.6, 0x7c7265, -0.2, 0.94],
      [-18.8, 0.08, -0.4, 0x454745, 0.3, 0.98],
      [-16.0, 0.18, -5.2, 0x1b5e43, -0.5, 0.78],
      [-17.4, 0.18, -5.6, 0x857867, 0.2, 0.96],
      [-4.2, 0.08, 1.5, 0x1b5e43, -0.4, 0.98],
      [2.6, 0.08, -3.2, 0x5c5347, 0.6, 1.0],
      [11.2, 0.17, 1.3, 0x454745, 0.15, 1.0],
      [13.4, 0.17, 1.35, 0x857867, -0.25, 0.96],
      [15.4, 0.17, 1.4, 0x1b5e43, 0.4, 0.92],
      [21.6, 0.08, 0.8, 0x3b3d3a, -0.8, 0.99],
    ].forEach(([x, y, z, col, ry, sc]) => {
      figGrp.add(makeScaleFigure(x, y, z, col, ry, sc));
    });
    figGrp.add(makeWheelchairFigure(-5.0, 0.15, 4.1, 0.0));

    this.afterGroups.push({ obj: figGrp, mode: 'fade' });
    this.scene.add(figGrp);
  }

  _buildWindOverlay() {
    const grp = new THREE.Group();
    [-22, -17.6, -13.2, -8.8, -4.4, 0, 4.4, 8.8, 13.2, 17.6, 22].forEach((x, idx) => {
      const hBase = 3.8 + (idx % 3) * 1.45;
      const pts = [
        new THREE.Vector3(x, hBase + 3.2, -17.0),
        new THREE.Vector3(x + 0.6, hBase + 1.4, -7.5),
        new THREE.Vector3(x - 0.4, hBase - 0.5, 1.5),
        new THREE.Vector3(x + 0.5, hBase + 0.4, 10.5),
        new THREE.Vector3(x, hBase + 1.0, 18.0),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const tGeo = new THREE.TubeGeometry(curve, 38, 0.075, 6, false);

      const count = tGeo.attributes.position.count;
      const colors = new Float32Array(count * 3);
      const cWarm = new THREE.Color(0xd98a2b);
      const cCool = new THREE.Color(0x1e9cb8);
      const posAttr = tGeo.attributes.position;
      for (let i = 0; i < count; i++) {
        const z = posAttr.getZ(i);
        const t = THREE.MathUtils.clamp((z + 10) / 22, 0, 1);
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
        new THREE.SphereGeometry(0.20, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0x67d8ed, transparent: true, opacity: 0.92 })
      );
      grp.add(pulse);
      this.windPulses.push({ mesh: pulse, curve, offset: idx * 0.09 });
    });
    grp.visible = false;
    this.windGroup = grp;
    this.scene.add(grp);
  }

  _buildRainOverlay() {
    const grp = new THREE.Group();
    const rCount = 500;
    const positions = new Float32Array(rCount * 6);
    this.rainSeeds = [];
    for (let i = 0; i < rCount; i++) {
      const x = (Math.random() - 0.5) * 52;
      const y = Math.random() * 19;
      const z = (Math.random() - 0.5) * 34;
      this.rainSeeds.push({ x, y, z, sp: 12 + Math.random() * 5 });
      positions[i * 6] = x;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = z;
      positions[i * 6 + 3] = x;
      positions[i * 6 + 4] = y - 0.8;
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
    for (let i = 0; i < 28; i++) {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.10, 8, 6), dMat);
      const dx = -21.0 + (i / 27) * 26.0;
      drop.position.set(dx, -0.2 - Math.random() * 1.6, 17.12);
      grp.add(drop);
      this.percolationDrops.push({ mesh: drop, x: dx, sp: 0.6 + Math.random() * 0.45 });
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
      this.aquiferWater.position.y = -2.14 + targetScale * 0.39;
      this.sideAquiferWater.scale.y = targetScale;
      this.sideAquiferWater.position.y = -2.14 + targetScale * 0.39;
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
        sunCol: 0xffd3a6, sunInt: 2.15, sunPos: [-32, 18, 22],
        hemiSky: 0xffe9d2, hemiGround: 0x6b6456, hemiInt: 0.56,
        rimCol: 0xa2c3dd, rimInt: 0.32, led: 0.06, win: 0.08, pt: 0, exp: 1.0,
        envKey: 'day',
      },
      day: {
        bg: 0xeae6df, fog: 0xeae6df, floor: 0xdfd9cf,
        sunCol: 0xfff5e6, sunInt: 2.55, sunPos: [28, 36, 22],
        hemiSky: 0xf4f2ee, hemiGround: 0x686157, hemiInt: 0.56,
        rimCol: 0xa9c5db, rimInt: 0.36, led: 0.04, win: 0.0, pt: 0, exp: 1.02,
        envKey: 'day',
      },
      dusk: {
        bg: 0x1e222b, fog: 0x262b36, floor: 0x16181d,
        sunCol: 0xffa46e, sunInt: 0.72, sunPos: [-36, 11.0, 12],
        hemiSky: 0x61738a, hemiGround: 0x201f1b, hemiInt: 0.46,
        rimCol: 0x7096c2, rimInt: 0.50, led: 1.9, win: 1.15, pt: 8.5, exp: 1.04,
        mtnTint: 0x6e7886,
        envKey: 'dusk',
      },
    };
    const p = presets[tod];
    this.scene.background.setHex(p.bg);
    this.scene.fog.color.setHex(p.fog);
    if (this.studioFloor) this.studioFloor.material.color.setHex(p.floor);
    if (this.mountainMat) this.mountainMat.color.setHex(p.mtnTint || 0xffffff);
    if (p.envKey === 'dusk' && !this.envs.dusk) {
      this._loadDuskEnv();
    } else if (this.envs[p.envKey]) {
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
    this.pergolaLight.intensity = p.pt * 1.1;
    if (this.pergolaLight2) this.pergolaLight2.intensity = p.pt * 0.9;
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
    this.controls.autoRotateSpeed = 0.65;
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
    this.flyTo([34.0, 20.0, 38.0], [-0.5, 2.8, -1.0]);
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _tick() {
    if (!this.running || this.tabHidden) {
      this.rafId = null;
      return;
    }
    this.rafId = requestAnimationFrame(() => this._tick());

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
      const waveAmp = this.rainOn ? 0.04 : 0.018;
      for (let i = 0; i < pos.count; i++) {
        const bx = this.arykWaterBase[i * 3];
        const bz = this.arykWaterBase[i * 3 + 2];
        arr[i * 3 + 1] = Math.sin(bx * 0.7 - this.elapsed * (this.rainOn ? 4.4 : 2.1) + bz * 1.5) * waveAmp;
      }
      pos.needsUpdate = true;
    }

    if (this.ebus && this.ebus.visible) {
      const cycle = this.elapsed % 26;
      let bx = 12.5;
      if (cycle < 5.5) {
        bx = 12.5;
      } else if (cycle < 14.0) {
        const t = (cycle - 5.5) / 8.5;
        bx = 12.5 - Math.pow(t, 1.45) * 44;
      } else if (cycle < 17.5) {
        bx = 32;
      } else {
        const t = (cycle - 17.5) / 8.5;
        bx = 32 - (1 - Math.pow(1 - t, 2.2)) * 19.5;
      }
      this.ebus.position.x = bx;
    }

    this.movingCars.forEach(({ obj, dir, speed, offset }) => {
      const span = 50;
      const pos = ((this.elapsed * speed + offset) % span) - span / 2;
      obj.position.x = dir > 0 ? pos : -pos;
    });

    if (this.mistParticles && this.mistParticles.visible) {
      const mp = this.mistParticles.geometry.attributes.position;
      for (let i = 0; i < mp.count; i++) {
        let my = mp.getY(i) - this.mistVel[i] * dt;
        if (my < 0.85) my = 3.12;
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
        if (sd.y < 0.1) sd.y = 18.8;
        arr[i * 6] = sd.x;
        arr[i * 6 + 1] = sd.y;
        arr[i * 6 + 2] = sd.z;
        arr[i * 6 + 3] = sd.x;
        arr[i * 6 + 4] = sd.y - 0.78;
        arr[i * 6 + 5] = sd.z;
      }
      rp.needsUpdate = true;

      this.percolationDrops.forEach((pd) => {
        pd.mesh.position.y -= pd.sp * dt;
        if (pd.mesh.position.y < -2.06) pd.mesh.position.y = -0.18;
      });
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
