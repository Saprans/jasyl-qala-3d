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
  createAlmatyFacadeTexture,
  createAlmatyWindowEmissiveTexture,
  createAlmatyShopfrontTexture,
} from './textures.js?v=20261221c';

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
  return (
    hash2(ix, iz) * (1 - ux) * (1 - uz) +
    hash2(ix + 1, iz) * ux * (1 - uz) +
    hash2(ix, iz + 1) * (1 - ux) * uz +
    hash2(ix + 1, iz + 1) * ux * uz
  );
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
    this.facadeMats = {};
    this.afterGroups = [];
    this.beforeGroups = [];
    this.windPulses = [];
    this.lampLights = [];
    this.percolationDrops = [];
    this.movingCars = [];
    this.movingBuses = [];
    this.beaconMat = null;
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
    // тормозим рендер если вкладка свернута чтоб ноут не шумел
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

    // вечерний hdri грузим ток когда надо, зря трафик не жжем
    this._loadAllAssets()
      .then(() => {
        this._buildMountainsAndKokTobe();
        this._buildGroundAndAvenue();
        this._buildBioAryk();
        this._buildHeroBuildings();
        this._buildSurroundingCity();
        this._buildPocketPark();
        this._buildBusStops();
        this._buildTraffic();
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
    this.scene.fog = new THREE.FogExp2(0xeae6df, 0.0017);

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.5, 950);
    // панорамный ракурс на весь городской орам 220x180м, коктобе и алатау
    this.camera.position.set(36, 25, 62);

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
    this.hemi = new THREE.HemisphereLight(0xf6f3ee, 0x6b6358, 0.58);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff3e0, 2.55);
    this.sun.position.set(46, 62, 38);
    this.sun.castShadow = true;
    const sm = window.innerWidth > 900 ? 2048 : 1024;
    this.sun.shadow.mapSize.set(sm, sm);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 220;
    const d = 75;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun);

    this.rimLight = new THREE.DirectionalLight(0xa7c5dc, 0.36);
    this.rimLight.position.set(-55, 22, -45);
    this.scene.add(this.rimLight);

    // локальный теплый свет на вечер
    this.stopLight = new THREE.PointLight(0xffcb82, 0, 22, 1.5);
    this.stopLight.position.set(15.5, 3.2, 1.6);
    this.scene.add(this.stopLight);

    this.pergolaLight = new THREE.PointLight(0xffc97a, 0, 22, 1.5);
    this.pergolaLight.position.set(-10.5, 3.2, -3.5);
    this.scene.add(this.pergolaLight);

    this.pergolaLight2 = new THREE.PointLight(0xffc97a, 0, 18, 1.5);
    this.pergolaLight2.position.set(-22.5, 3.0, -2.0);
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
      shopfront: createAlmatyShopfrontTexture(),
      panel5: createAlmatyFacadeTexture('panel5'),
      tower9: createAlmatyFacadeTexture('tower9'),
      modern14: createAlmatyFacadeTexture('modern14'),
      glass20: createAlmatyFacadeTexture('glass20'),
      emPanel5: createAlmatyWindowEmissiveTexture('panel5'),
      emTower9: createAlmatyWindowEmissiveTexture('tower9'),
      emModern14: createAlmatyWindowEmissiveTexture('modern14'),
      emGlass20: createAlmatyWindowEmissiveTexture('glass20'),
    };
    // общие материалы для всех 28+ домов — экономим дро-коллы, ночью горят только окна
    this.facadeMats = {
      panel5: new THREE.MeshStandardMaterial({ color: 0xf4f0e8, map: this.tex.panel5, roughness: 0.9, metalness: 0.02, emissive: 0xffc677, emissiveMap: this.tex.emPanel5, emissiveIntensity: 0.0 }),
      panel5warm: new THREE.MeshStandardMaterial({ color: 0xe6cdb5, map: this.tex.panel5, roughness: 0.91, metalness: 0.02, emissive: 0xffc677, emissiveMap: this.tex.emPanel5, emissiveIntensity: 0.0 }),
      tower9: new THREE.MeshStandardMaterial({ color: 0xf2ece0, map: this.tex.tower9, roughness: 0.88, metalness: 0.03, emissive: 0xffc677, emissiveMap: this.tex.emTower9, emissiveIntensity: 0.0 }),
      tower9sage: new THREE.MeshStandardMaterial({ color: 0xd0d6cc, map: this.tex.tower9, roughness: 0.89, metalness: 0.03, emissive: 0xffc677, emissiveMap: this.tex.emTower9, emissiveIntensity: 0.0 }),
      modern14: new THREE.MeshStandardMaterial({ color: 0xece8e0, map: this.tex.modern14, roughness: 0.82, metalness: 0.05, emissive: 0xffc980, emissiveMap: this.tex.emModern14, emissiveIntensity: 0.0 }),
      glass20: new THREE.MeshStandardMaterial({ color: 0xdbe6ef, map: this.tex.glass20, roughness: 0.25, metalness: 0.52, emissive: 0xbfe2ff, emissiveMap: this.tex.emGlass20, emissiveIntensity: 0.0 }),
    };
    this.facadeBaseColors = {};
    Object.entries(this.facadeMats).forEach(([k, m]) => {
      this.facadeBaseColors[k] = m.color.clone();
    });
  }

  _initControls() {
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.482;
    this.controls.minDistance = 10;
    this.controls.maxDistance = 175;
    this.controls.target.set(-2, 7.5, -16);
    this.controls.update();
    this.controls.addEventListener('start', () => { this.activeFly = null; });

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
    const texLoader = new THREE.TextureLoader();

    const pbrDefs = [
      ['asphalt', 'asphalt_02', 20, 2.2],
      ['cobble', 'grassy_cobblestone', 16, 8.0],
      ['oak', 'oak_wood_planks', 2.4, 1],
      ['grass', 'leafy_grass', 8, 6.0],
      ['gravel', 'sandy_gravel_02', 16, 1.5],
      ['plaster', 'white_plaster_02', 3.0, 2.0],
      ['soil', 'excavated_soil_wall', 9.0, 1.2],
    ];

    const modelDefs = [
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
      ['fern', './assets/models/polyhaven/fern_02/fern_02_1k.gltf'],
      ['sorrel', './assets/models/polyhaven/shrub_sorrel_01/shrub_sorrel_01_1k.gltf'],
      ['rockPH', './assets/models/polyhaven/rock_moss_set_01/rock_moss_set_01_1k.gltf'],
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
        this.rgbeLoader.load(
          url,
          (hdr) => {
            hdr.mapping = THREE.EquirectangularReflectionMapping;
            this.envs[key] = this.pmrem.fromEquirectangular(hdr).texture;
            hdr.dispose();
            bump('HDRI жарықтандыру');
            resolve();
          },
          undefined,
          () => { bump('HDRI жарықтандыру'); resolve(); }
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
          () => { bump('PBR материалдар'); resolve(null); }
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
                if (obj.material && obj.material.map) obj.material.map.anisotropy = 8;
              }
            });
            this.models[key] = gltf.scene;
            bump('CC0 3D модельдер');
            resolve();
          },
          undefined,
          (err) => { console.warn('Model failed:', key, url, err); bump('CC0 3D модельдер'); resolve(); }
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
        if (this.tod === 'dusk' && this.scene) this.scene.environment = this.envs.dusk;
      },
      undefined,
      () => { this.duskLoading = false; }
    );
  }

  // клонируем модельку, подгоняем высоту и ставим ровно на землю
  _placeModel(key, { x = 0, y = 0, z = 0, height = 1, ry = 0, rx = 0, rz = 0, tint = null, subIndex = null, castShadow = true } = {}) {
    const src = this.models[key];
    if (!src) return null;
    const node = subIndex !== null && src.children.length > 0
      ? src.children[subIndex % src.children.length].clone(true)
      : src.clone(true);

    node.position.set(0, 0, 0);
    node.rotation.set(0, 0, 0);
    node.scale.set(1, 1, 1);

    node.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = castShadow;
        if (tint && o.material) {
          const m = o.material.clone();
          if (m.color) m.color.multiply(new THREE.Color(tint));
          o.material = m;
        }
      }
    });

    node.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(node);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const s = height / Math.max(size.y, 0.001);
    const holder = new THREE.Group();
    node.scale.setScalar(s);
    node.position.set(-center.x * s, -box.min.y * s, -center.z * s);
    holder.add(node);
    holder.position.set(x, y, z);
    holder.rotation.set(rx, ry, rz);
    return holder;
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

  // горы заилийского алатау + телебашня коктобе на восточном холме
  _buildMountainsAndKokTobe() {
    const ridgeGrp = new THREE.Group();
    const w = 760;
    const d = 240;
    const geo = new THREE.PlaneGeometry(w, d, 130, 46);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cFoothill = new THREE.Color(0x576e54);
    const cRock = new THREE.Color(0x60707c);
    const cSnow = new THREE.Color(0xf5f4f0);

    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      const nx = px / (w * 0.5);
      const nz = (pz + d * 0.5) / d;
      const edgeX = Math.max(0, 1 - nx * nx * 0.72);
      const ridgeCrest = Math.sin(Math.min(1, nz * 1.1) * Math.PI);
      const baseH = fbmRidge(px * 0.0085 + 2.3, pz * 0.011 + 1.1) * 112 * edgeX * (0.28 + 0.72 * ridgeCrest);
      const peaks = fbmRidge(px * 0.022 - 3.6, pz * 0.022) * 38 * edgeX * ridgeCrest;
      const py = Math.max(0, baseH + peaks - (1 - ridgeCrest) * 14);
      pos.setY(i, py - 4);

      const tRock = THREE.MathUtils.clamp((py - 22) / 38, 0, 1);
      const col = cFoothill.clone().lerp(cRock, tRock);
      if (py > 58) col.lerp(cSnow, THREE.MathUtils.clamp((py - 58) / 28, 0, 0.96));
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
    ridgeMesh.position.set(0, 0, -205);
    ridgeGrp.add(ridgeMesh);

    // коктобе — зеленый холм и узнаваемая телебашня прямо в видовом коридоре над городом
    const ktX = -18;
    const ktZ = -152;
    const hill = new THREE.Mesh(
      new THREE.ConeGeometry(44, 24, 28),
      new THREE.MeshStandardMaterial({ color: 0x56704e, roughness: 0.96 })
    );
    hill.position.set(ktX, 8, ktZ);
    ridgeGrp.add(hill);

    const tower = new THREE.Group();
    tower.position.set(ktX, 18, ktZ);
    tower.scale.setScalar(0.54);
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f0ec, roughness: 0.45, metalness: 0.12 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xc93b32, roughness: 0.48, metalness: 0.08 });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 4.2, 14, 12), whiteMat);
    base.position.y = 7;
    tower.add(base);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.95, 28, 12), whiteMat);
    shaft.position.y = 26;
    tower.add(shaft);
    const pod1 = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.7, 3.0, 14), redMat);
    pod1.position.y = 30;
    tower.add(pod1);
    const pod1Trim = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.85, 14), whiteMat);
    pod1Trim.position.y = 30.1;
    tower.add(pod1Trim);
    const pod2 = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 1.9, 2.4, 14), whiteMat);
    pod2.position.y = 40;
    tower.add(pod2);
    const pod2Band = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.55, 0.8, 14), redMat);
    pod2Band.position.y = 40;
    tower.add(pod2Band);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.9, 24, 8), whiteMat);
    spire.position.y = 53;
    tower.add(spire);
    const redBand = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.56, 7.0, 8), redMat);
    redBand.position.y = 55;
    tower.add(redBand);

    this.beaconMat = new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff2211, emissiveIntensity: 0.9 });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 8), this.beaconMat);
    beacon.position.y = 65.2;
    tower.add(beacon);

    ridgeGrp.add(tower);
    this.mountains = ridgeGrp;
    this.scene.add(ridgeGrp);
  }

  // сплошной горизонт города 560x560м + 6-полосный проспект 220м + срез грунта спереди
  _buildGroundAndAvenue() {
    const horizon = new THREE.Mesh(
      new THREE.PlaneGeometry(560, 560),
      new THREE.MeshStandardMaterial({ color: 0xd6d1c6, roughness: 0.98 })
    );
    horizon.rotation.x = -Math.PI / 2;
    horizon.position.y = -0.08;
    horizon.receiveShadow = true;
    this.studioFloor = horizon;
    this.scene.add(horizon);

    // асфальтовый проспект 220м x 13м (6 полос, Z: +8..+21, центр +14.5)
    const roadMat = this._pbrMat('asphalt', 0x3b3d3e, { normalScale: 0.75, extra: { metalness: 0.04 } });
    const road = new THREE.Mesh(new THREE.BoxGeometry(220, 0.08, 13.0), roadMat);
    road.position.set(0, -0.01, 14.5);
    road.receiveShadow = true;
    this.scene.add(road);

    // 2 поперечные улицы (перекрестки на X = -68 и X = +68)
    [-68, 68].forEach((cx) => {
      const crossRoad = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.07, 175), roadMat);
      crossRoad.position.set(cx, -0.02, -55);
      crossRoad.receiveShadow = true;
      this.scene.add(crossRoad);
    });

    // разметка проспекта: двойная сплошная и 4 пунктирные линии
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.76 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xd4a938, roughness: 0.78 });
    [-0.18, 0.18].forEach((dz) => {
      const mid = new THREE.Mesh(new THREE.BoxGeometry(218, 0.016, 0.12), yellowMat);
      mid.position.set(0, 0.036, 14.5 + dz);
      this.scene.add(mid);
    });
    const laneLines = [10.15, 12.3, 16.7, 18.85];
    for (let dx = -104; dx <= 104; dx += 5.5) {
      if (Math.abs(dx - 4) < 5.5 || Math.abs(dx + 68) < 7.5 || Math.abs(dx - 68) < 7.5) continue;
      laneLines.forEach((lz) => {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.014, 0.14), lineMat);
        dash.position.set(dx, 0.036, lz);
        this.scene.add(dash);
      });
    }

    // пешеходные зебры (центральная у сквера и на перекрестках)
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xefede8, roughness: 0.74 });
    [4, -60, 60].forEach((zx) => {
      for (let i = 0; i < 8; i++) {
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.016, 11.4), stripeMat);
        st.position.set(zx - 2.5 + i * 0.74, 0.038, 14.5);
        st.receiveShadow = true;
        this.scene.add(st);
      }
    });

    // зеленая велодорожка вдоль всего проспекта (Z: +5.9 .. +7.8)
    const bikeMat = new THREE.MeshStandardMaterial({ color: 0x2b614b, roughness: 0.80 });
    const bikeLane = new THREE.Mesh(new THREE.BoxGeometry(220, 0.09, 1.9), bikeMat);
    bikeLane.position.set(0, 0.025, 6.85);
    bikeLane.receiveShadow = true;
    this.afterGroups.push({ obj: bikeLane, mode: 'slab' });
    this.scene.add(bikeLane);
    for (let bx = -104; bx <= 104; bx += 4.5) {
      const bDash = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.014, 0.08), lineMat);
      bDash.position.set(bx, 0.075, 6.85);
      this.afterGroups.push({ obj: bDash, mode: 'fade' });
      this.scene.add(bDash);
    }

    // бордюры и южный тротуар через дорогу
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xbcb8af, roughness: 0.86 });
    [7.9, 5.75, 21.1].forEach((cz) => {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(220, 0.16, 0.30), curbMat);
      curb.position.set(0, 0.05, cz);
      curb.receiveShadow = true;
      this.scene.add(curb);
    });
    const southWalk = new THREE.Mesh(new THREE.BoxGeometry(220, 0.08, 4.2), new THREE.MeshStandardMaterial({ color: 0xb9b3a7, roughness: 0.92 }));
    southWalk.position.set(0, 0.0, 23.2);
    southWalk.receiveShadow = true;
    this.scene.add(southWalk);

    // срез грунта с аквифером спереди (Z=+25.4) для демонстрации впитывания дождя
    const soilMat = this._pbrMat('soil', 0x6b5643, { normalScale: 0.85, roughness: 0.98 });
    const cutBox = new THREE.Mesh(new THREE.BoxGeometry(56, 2.5, 0.8), soilMat);
    cutBox.position.set(-4, -1.25, 25.4);
    this.scene.add(cutBox);

    const cutFrame = new THREE.MeshStandardMaterial({ color: 0x22201d, roughness: 0.55, metalness: 0.45 });
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(56.4, 0.1, 0.95), cutFrame);
    barTop.position.set(-4, 0.02, 25.4);
    this.scene.add(barTop);

    const aquaMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e8cb5, roughness: 0.08, metalness: 0.14, clearcoat: 1.0,
      transparent: true, opacity: 0.78, emissive: 0x0a3c5c, emissiveIntensity: 0.18,
    });
    this.aquiferWater = new THREE.Mesh(new THREE.BoxGeometry(54.8, 0.9, 0.18), aquaMat);
    this.aquiferWater.position.set(-4, -1.6, 25.82);
    this.aquiferWater.scale.y = 0.42;
    this.scene.add(this.aquiferWater);
    this.sideAquiferWater = this.aquiferWater;

    // плиты двора «саялы» — режем на Z=+3.75 чтоб био-арык (Z=+4.6) был открыт!
    const barrenSlab = new THREE.Mesh(
      new THREE.BoxGeometry(124, 0.08, 44),
      new THREE.MeshStandardMaterial({ map: this.tex.barren, roughness: 0.96 })
    );
    barrenSlab.position.set(0, 0.01, -18.25);
    barrenSlab.receiveShadow = true;
    this.scene.add(barrenSlab);

    const cobbleMat = this._pbrMat('cobble', 0x7b896a, { normalScale: 0.92 });
    const ecoSlab = new THREE.Mesh(new THREE.BoxGeometry(124, 0.10, 44), cobbleMat);
    ecoSlab.position.set(0, 0.03, -18.25);
    ecoSlab.receiveShadow = true;
    this.afterGroups.push({ obj: ecoSlab, mode: 'slab' });
    this.scene.add(ecoSlab);

    // газоны в сквере и вдоль бульвара
    const grassMat = this._pbrMat('grass', 0x4b743f, { normalScale: 0.8 });
    grassMat.color.setHex(0x88b36d);
    const lawnGroup = new THREE.Group();
    [
      { x: -24, z: -7.0, sx: 16, sz: 12 },
      { x: -4, z: -6.5, sx: 13, sz: 10 },
      { x: 2.5, z: -18, sx: 11, sz: 11 },
      { x: 30, z: -5.5, sx: 14, sz: 12 },
      { x: -44, z: -6.5, sx: 13, sz: 11 },
    ].forEach((lp) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(lp.sx, 0.12, lp.sz), grassMat);
      m.position.set(lp.x, 0.08, lp.z);
      m.receiveShadow = true;
      lawnGroup.add(m);
    });
    this.afterGroups.push({ obj: lawnGroup, mode: 'rise' });
    this.scene.add(lawnGroup);

    // желтая тактильная плитка у остановок
    const tactileMat = new THREE.MeshStandardMaterial({ color: 0xd9a700, roughness: 0.72 });
    [[15.5, 22], [-46, 16]].forEach(([tx, tw]) => {
      const t = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.025, 0.44), tactileMat);
      t.position.set(tx, 0.095, 3.25);
      t.receiveShadow = true;
      this.afterGroups.push({ obj: t, mode: 'fade' });
      this.scene.add(t);
    });
  }

  // 160м непрерывный био-арык вдоль проспекта (вода на y=+0.035 поверх земли)
  _buildBioAryk() {
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0xa19e96, roughness: 0.9 });
    const gravelMat = this._pbrMat('gravel', 0x7b7871, { normalScale: 0.7 });
    const oakMat = this._pbrMat('oak', 0x9b6e44, { normalScale: 0.55 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x262826, roughness: 0.42, metalness: 0.7 });

    const channelFloor = new THREE.Mesh(new THREE.BoxGeometry(160, 0.04, 1.66), gravelMat);
    channelFloor.material.color.setHex(0x3a545e);
    channelFloor.position.set(0, -0.01, 4.6);
    channelFloor.receiveShadow = true;
    this.scene.add(channelFloor);

    [-0.84, 0.84].forEach((dz) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(160, 0.16, 0.16), concreteMat);
      wall.position.set(0, 0.02, 4.6 + dz);
      wall.receiveShadow = true;
      wall.castShadow = true;
      this.scene.add(wall);
    });

    const dryGrp = new THREE.Group();
    const dryBed = new THREE.Mesh(new THREE.BoxGeometry(159.6, 0.04, 1.48), new THREE.MeshStandardMaterial({ color: 0x867a69, roughness: 0.96 }));
    dryBed.position.set(0, 0.006, 4.6);
    dryGrp.add(dryBed);
    this.beforeGroups.push(dryGrp);
    this.scene.add(dryGrp);

    const waterGeo = new THREE.PlaneGeometry(159.6, 1.48, 84, 4);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e9bc4, roughness: 0.04, metalness: 0.14, clearcoat: 1.0,
      transparent: true, opacity: 0.88, emissive: 0x0c516e, emissiveIntensity: 0.28,
    });
    this.arykWater = new THREE.Mesh(waterGeo, waterMat);
    this.arykWater.position.set(0, 0.036, 4.6);
    this.arykWaterBase = waterGeo.attributes.position.array.slice();
    this.afterGroups.push({ obj: this.arykWater, mode: 'fade' });
    this.scene.add(this.arykWater);

    const bridgeXs = [-46, -26, -12, 4, 15.5, 34];
    const bioGrp = new THREE.Group();
    const rnd = mulberry(314);
    let ri = 0;
    for (let x = -74; x <= 74; x += 2.2) {
      if (bridgeXs.some((bx) => Math.abs(x - bx) < 2.1)) continue;
      if (rnd() > 0.35 && this.models.rockPH) {
        const rk = this._placeModel('rockPH', { x, y: -0.03, z: 4.6 + (rnd() - 0.5) * 0.72, height: 0.20 + rnd() * 0.14, ry: rnd() * Math.PI * 2, subIndex: ri++, castShadow: false });
        if (rk) bioGrp.add(rk);
      }
      if (rnd() > 0.3) {
        const fern = this._placeModel('fern', { x: x + (rnd() - 0.5) * 0.6, y: 0.02, z: rnd() > 0.5 ? 3.85 : 5.32, height: 0.4 + rnd() * 0.26, ry: rnd() * Math.PI * 2, subIndex: Math.floor(rnd() * 4), castShadow: false });
        if (fern) bioGrp.add(fern);
      }
    }

    bridgeXs.forEach((bx, bi) => {
      const bw = bi === 3 ? 3.8 : 2.8;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.10, 2.25), oakMat);
      deck.position.set(bx, 0.11, 4.6);
      deck.castShadow = true;
      deck.receiveShadow = true;
      bioGrp.add(deck);
      [-bw / 2 + 0.07, bw / 2 - 0.07].forEach((dx) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 2.16), steelMat);
        rail.position.set(bx + dx, 0.21, 4.6);
        bioGrp.add(rail);
      });
    });

    this.afterGroups.push({ obj: bioGrp, mode: 'rise' });
    this.scene.add(bioGrp);
  }

  _makeAlmatyBlock({ x, z, w, h, d, variant = 'panel5', ry = 0, castShadow = true, shopfront = false }) {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    grp.rotation.y = ry;

    const mat = this.facadeMats[variant] || this.facadeMats.panel5;
    const roofMat = new THREE.MeshStandardMaterial({ color: variant === 'glass20' ? 0x3b4952 : 0x56544e, roughness: 0.88 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    body.position.y = h / 2;
    body.castShadow = castShadow;
    body.receiveShadow = true;
    grp.add(body);

    const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.45, 0.45, d + 0.45), roofMat);
    parapet.position.y = h + 0.2;
    grp.add(parapet);

    if (variant !== 'glass20' && h >= 12) {
      const hvac = new THREE.Mesh(new THREE.BoxGeometry(Math.min(3.5, w * 0.22), 1.3, Math.min(2.6, d * 0.3)), new THREE.MeshStandardMaterial({ color: 0xb7b4ab, roughness: 0.65 }));
      hvac.position.set(-w * 0.2, h + 0.9, 0);
      grp.add(hvac);
    }

    if (shopfront) {
      const shop = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 0.86, 3.0),
        new THREE.MeshStandardMaterial({ map: this.tex.shopfront, roughness: 0.72 })
      );
      shop.position.set(0, 1.55, d / 2 + 0.06);
      grp.add(shop);
      const awning = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.16, 1.25), new THREE.MeshStandardMaterial({ color: 0x1b5e43, roughness: 0.72 }));
      awning.position.set(0, 3.08, d / 2 + 0.56);
      grp.add(awning);
    }

    return grp;
  }

  // 4 главных алматинских дома вокруг сквера + живые зеленые фасады
  _buildHeroBuildings() {
    const bGrp = new THREE.Group();
    bGrp.add(this._makeAlmatyBlock({ x: -41, z: -20, w: 22, h: 15, d: 9.5, variant: 'panel5warm', shopfront: true }));
    bGrp.add(this._makeAlmatyBlock({ x: -15, z: -22.5, w: 22, h: 15.5, d: 9.5, variant: 'panel5', shopfront: true }));
    // просвет на X: -4 .. +10 открывает вид на снежные пики
    bGrp.add(this._makeAlmatyBlock({ x: 22, z: -21, w: 20, h: 25, d: 10.5, variant: 'tower9', shopfront: true }));
    bGrp.add(this._makeAlmatyBlock({ x: 46, z: -18, w: 18, h: 16, d: 9.5, variant: 'modern14', shopfront: true }));
    this.scene.add(bGrp);

    // вертикальные зеленые фасады на южной и боковой стенах
    const lwGrp = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x242624, metalness: 0.7, roughness: 0.36 });
    const wallMat = new THREE.MeshStandardMaterial({ map: this.tex.livingWall, roughness: 0.9 });

    const panels = [
      { w: 7.4, h: 12.2, x: -7.5, y: 7.6, z: -17.65, ry: 0 },
      { w: 6.4, h: 11.4, x: -3.9, y: 7.4, z: -22.5, ry: Math.PI / 2 },
      { w: 7.2, h: 16.0, x: 11.88, y: 10.2, z: -21.0, ry: -Math.PI / 2 },
    ];
    panels.forEach((p) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, 0.28), wallMat);
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.y = p.ry;
      mesh.castShadow = true;
      lwGrp.add(mesh);
      const border = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.32, p.h + 0.32, 0.14), steelMat);
      border.position.set(p.x, p.y, p.z);
      border.rotation.y = p.ry;
      lwGrp.add(border);
    });
    this.afterGroups.push({ obj: lwGrp, mode: 'rise' });
    this.scene.add(lwGrp);
  }

  // фоновая застройка алматы (26+ домов до самых предгорий, без пустоты вокруг)
  _buildSurroundingCity() {
    const city = new THREE.Group();
    const blocks = [
      // левый квартал (за X = -68)
      [-86, -16, 22, 15, 9, 'panel5'], [-86, -34, 24, 24, 10, 'tower9sage'],
      [-88, -56, 20, 32, 11, 'modern14'], [-84, -84, 26, 20, 10, 'tower9'],
      [-52, -46, 20, 22, 9.5, 'tower9sage'], [-48, -74, 22, 34, 11, 'modern14'],
      // центральный задний план (оставляем узкий видовой коридор на алатау и коктобе)
      [-22, -48, 22, 16, 9, 'panel5warm'], [-24, -76, 18, 24, 10, 'tower9'],
      [26, -48, 20, 30, 11, 'modern14'], [28, -78, 22, 24, 10, 'tower9sage'],
      [4, -88, 16, 14, 9, 'panel5'],
      // правый квартал (за X = +68)
      [88, -16, 22, 16, 9.5, 'panel5warm'], [90, -36, 22, 30, 11, 'modern14'],
      [88, -60, 18, 42, 12, 'glass20'], [114, -22, 22, 24, 10, 'tower9'],
      [112, -52, 24, 34, 11, 'modern14'], [118, -82, 20, 38, 12, 'glass20'],
      // дальний скайлайн у подножия гор
      [-64, -108, 24, 26, 11, 'modern14'], [-32, -112, 20, 18, 10, 'panel5warm'],
      [18, -114, 22, 32, 12, 'glass20'], [54, -104, 22, 26, 11, 'tower9sage'],
      [88, -102, 20, 30, 12, 'modern14'], [-114, -30, 22, 22, 10, 'tower9'],
      [-116, -68, 22, 36, 12, 'glass20'],
      // пара домов на южной стороне через проспект для реального объема улицы
      [-92, 42, 24, 15, 10, 'panel5'], [92, 42, 24, 18, 10, 'tower9sage'],
    ];
    blocks.forEach(([x, z, w, h, d, v]) => {
      city.add(this._makeAlmatyBlock({ x, z, w, h, d, variant: v, castShadow: false }));
    });
    this.scene.add(city);
  }

  // 80+ деревьев по бульвару, во дворе саялы и на соседних улицах + перголы + площадка
  _buildPocketPark() {
    const grp = new THREE.Group();
    const oakMat = this._pbrMat('oak', 0x9b6e44, { normalScale: 0.55 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x262826, roughness: 0.44, metalness: 0.65 });
    const treeKeys = ['treeC1', 'treeC2', 'treeC3', 'birch1', 'birch2', 'pine1', 'pine2'];
    const rnd = mulberry(42);

    const addTree = (x, z, h, idx, shadow = true) => {
      const k = treeKeys[idx % treeKeys.length];
      const t = this._placeModel(k, { x, y: 0.08, z, height: h, ry: rnd() * Math.PI * 2, castShadow: shadow });
      if (t) {
        grp.add(t);
        if (shadow) this.swayTrees.push({ obj: t, phase: rnd() * 6.28, amp: 0.012 + rnd() * 0.01 });
      }
    };

    // аллея вдоль всего 220м проспекта (север и юг)
    for (let x = -98; x <= 98; x += 12) {
      if (Math.abs(x - 15.5) < 7.5 || Math.abs(x + 68) < 8 || Math.abs(x - 68) < 8 || Math.abs(x + 46) < 6) continue;
      addTree(x, 1.4 + (rnd() - 0.5) * 0.6, 5.8 + rnd() * 2.2, Math.floor(rnd() * 7), Math.abs(x) < 58);
      if (Math.abs(x) > 36 || x < -26) {
        addTree(x + 4, 23.4, 6.0 + rnd() * 2.0, Math.floor(rnd() * 7), false);
      }
    }

    // плотный зеленый массив внутри двора «саялы»
    const parkTrees = [
      [-48, -6], [-44, -10], [-36, -4], [-32, -10], [-28, -2], [-25, -13],
      [-21, -7], [-17, -12], [-14, -2], [-10, -10], [-5, -5], [-1, -12],
      [2, -3], [6, -9], [10, -4], [24, -6], [28, -11], [34, -4], [38, -10],
      [44, -5], [50, -9], [56, -4], [-55, -8], [-58, -14],
    ];
    parkTrees.forEach(([tx, tz], i) => addTree(tx, tz, 5.6 + (i % 4) * 0.9, i, true));

    // дальние деревья вдоль поперечных улиц и между домами
    for (let z = -22; z >= -74; z -= 13) {
      addTree(-60, z, 6.8 + rnd() * 2.0, Math.floor(rnd() * 7), false);
      addTree(60, z, 6.8 + rnd() * 2.0, Math.floor(rnd() * 7), false);
      addTree(2 + (rnd() - 0.5) * 4, z - 6, 7.2 + rnd() * 2.0, Math.floor(rnd() * 7), false);
    }

    // 2 перголы из бруса
    const makePergola = (px, pz, pw, pd) => {
      const pg = new THREE.Group();
      pg.position.set(px, 0.08, pz);
      [[-pw / 2, -pd / 2], [pw / 2, -pd / 2], [-pw / 2, pd / 2], [pw / 2, pd / 2]].forEach(([ox, oz]) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.0, 0.18), steelMat);
        post.position.set(ox, 1.5, oz);
        post.castShadow = true;
        pg.add(post);
      });
      for (let i = -3; i <= 3; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.5, 0.12, 0.16), oakMat);
        slat.position.set(0, 3.02, (i / 3) * (pd * 0.48));
        slat.castShadow = true;
        pg.add(slat);
      }
      return pg;
    };
    grp.add(makePergola(-11.5, -5.0, 8.2, 4.6));
    grp.add(makePergola(-25.0, -4.5, 5.6, 3.8));

    // 8 скамеек kenney
    [[-14, -4.8, 0], [-9, -4.8, 0], [-25, -4.4, 0], [-1.5, -1.6, 0], [5.5, -2.5, Math.PI / 2], [29, -4.0, 0], [34, -4.0, 0], [-40, -3.5, 0]].forEach(([bx, bz, ry]) => {
      const b = this._placeModel('benchK', { x: bx, y: 0.08, z: bz, height: 0.85, ry });
      if (b) grp.add(b);
    });

    // детская площадка с горкой и валуном
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 0.09, 28), new THREE.MeshStandardMaterial({ color: 0xb97a63, roughness: 0.92 }));
    pad.position.set(-22.5, 0.10, -10.0);
    pad.receiveShadow = true;
    grp.add(pad);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.2, 1.8), oakMat);
    tower.position.set(-23.2, 1.2, -10.2);
    tower.castShadow = true;
    grp.add(tower);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.65, 1.2, 4), new THREE.MeshStandardMaterial({ color: 0x1b5e43, roughness: 0.8 }));
    roof.position.set(-23.2, 2.85, -10.2);
    roof.rotation.y = Math.PI / 4;
    grp.add(roof);
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.12, 2.8), new THREE.MeshStandardMaterial({ color: 0x2f7d60, roughness: 0.45 }));
    slide.position.set(-21.3, 0.92, -9.8);
    slide.rotation.set(0, Math.PI / 2, -0.52);
    grp.add(slide);
    const rk = this._placeModel('rockPH', { x: -20.5, y: 0.08, z: -11.8, height: 0.9, ry: 0.8, subIndex: 0 });
    if (rk) grp.add(rk);

    // 3 смарт станции сортировки (пластик/бумага/общий)
    [[-1.8, 1.8], [21.5, 1.8], [-40.0, 1.8]].forEach(([sx, sz]) => {
      [['#1b5e43', -0.46], ['#2a6f8f', 0], ['#b58b35', 0.46]].forEach(([col, dx]) => {
        const bin = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.96, 0.42), new THREE.MeshStandardMaterial({ color: col, roughness: 0.65 }));
        bin.position.set(sx + dx, 0.56, sz);
        bin.castShadow = true;
        grp.add(bin);
      });
    });

    // 12 фонарей и 4 светофора на перекрестках
    [-52, -36, -20, -6, 8, 22, 36, 52].forEach((lx) => {
      const lamp = this._placeModel('streetlight', { x: lx, y: 0.08, z: 2.3, height: 4.5, ry: Math.PI });
      if (lamp) grp.add(lamp);
      if (Math.abs(lx) <= 22) {
        const pl = new THREE.PointLight(0xffcb82, 0, 16, 1.6);
        pl.position.set(lx, 4.3, 2.8);
        grp.add(pl);
        this.lampLights.push(pl);
      }
    });
    [[1.0, 7.92], [7.2, 7.92], [-62, 7.92], [62, 7.92]].forEach(([tx, tz]) => {
      const tl = this._placeModel('trafficlight', { x: tx, y: 0.05, z: tz, height: 4.8, ry: Math.PI });
      if (tl) grp.add(tl);
    });

    this.afterGroups.push({ obj: grp, mode: 'rise' });
    this.scene.add(grp);
  }

  _buildSingleBusStop(x0, z0, withMist = false) {
    const stopGrp = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x202321, roughness: 0.4, metalness: 0.68 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xc2d5d4, roughness: 0.08, transparent: true, opacity: 0.32 });
    const oakMat = this._pbrMat('oak', 0x9b6e44, { normalScale: 0.55 });

    const pad = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.14, 3.8), new THREE.MeshStandardMaterial({ color: 0xd0ccc3, roughness: 0.88 }));
    pad.position.set(x0, 0.07, z0);
    pad.receiveShadow = true;
    stopGrp.add(pad);

    [-3.7, 3.7].forEach((dx) => {
      [-1.3, 1.3].forEach((dz) => {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.05, 0.16), steelMat);
        col.position.set(x0 + dx, 1.66, z0 + dz);
        col.castShadow = true;
        stopGrp.add(col);
      });
    });

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.24, 3.5), steelMat);
    canopy.position.set(x0, 3.22, z0);
    canopy.castShadow = true;
    stopGrp.add(canopy);
    const sedum = new THREE.Mesh(new THREE.BoxGeometry(8.3, 0.14, 3.2), new THREE.MeshStandardMaterial({ map: this.tex.sedum, roughness: 0.94 }));
    sedum.position.set(x0, 3.40, z0);
    stopGrp.add(sedum);

    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.06, 1.55), new THREE.MeshStandardMaterial({ map: this.tex.solar, roughness: 0.2, metalness: 0.55 }));
      sp.position.set(x0 - 2.95 + i * 1.96, 3.56, z0 + 0.58);
      sp.rotation.x = 0.18;
      stopGrp.add(sp);
    }

    const mossWall = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.2, 0.18), new THREE.MeshStandardMaterial({ map: this.tex.livingWall, roughness: 0.92 }));
    mossWall.position.set(x0, 1.66, z0 - 1.25);
    stopGrp.add(mossWall);
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.2, 2.6), glassMat);
    sideGlass.position.set(x0 + 3.7, 1.66, z0);
    stopGrp.add(sideGlass);

    const signBox = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.65, 0.12), steelMat);
    signBox.position.set(x0 - 0.8, 2.75, z0 + 1.56);
    stopGrp.add(signBox);
    const signFace = new THREE.Mesh(
      new THREE.PlaneGeometry(2.48, 0.52),
      new THREE.MeshStandardMaterial({ map: this.tex.busSign, emissiveMap: this.tex.busSign, emissive: 0x4cc38a, emissiveIntensity: 0.55 })
    );
    signFace.position.set(x0 - 0.8, 2.75, z0 + 1.63);
    stopGrp.add(signFace);

    [-1.8, 1.1].forEach((bx) => {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.10, 0.54), oakMat);
      seat.position.set(x0 + bx, 0.64, z0 - 0.42);
      stopGrp.add(seat);
    });

    if (withMist) {
      const mCount = 44;
      const mPos = new Float32Array(mCount * 3);
      this.mistVel = [];
      for (let i = 0; i < mCount; i++) {
        mPos[i * 3] = x0 - 3.4 + Math.random() * 6.8;
        mPos[i * 3 + 1] = 3.1 - Math.random() * 1.9;
        mPos[i * 3 + 2] = z0 + 1.52 + (Math.random() - 0.5) * 0.3;
        this.mistVel.push(0.28 + Math.random() * 0.3);
      }
      const mGeo = new THREE.BufferGeometry();
      mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
      this.mistParticles = new THREE.Points(mGeo, new THREE.PointsMaterial({ color: 0xe2f3f5, size: 0.16, transparent: true, opacity: 0.3, depthWrite: false }));
      stopGrp.add(this.mistParticles);
    }

    return stopGrp;
  }

  _buildBusStops() {
    const heroStop = this._buildSingleBusStop(15.5, 1.6, true);
    const westStop = this._buildSingleBusStop(-46.0, 1.6, false);
    this.afterGroups.push({ obj: heroStop, mode: 'rise' });
    this.afterGroups.push({ obj: westStop, mode: 'rise' });
    this.scene.add(heroStop, westStop);
  }

  _makeElectricBusMesh() {
    const bus = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf0eee9, roughness: 0.28, metalness: 0.12 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x1b5e43, roughness: 0.30, metalness: 0.22 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x1a262c, roughness: 0.08, metalness: 0.45, clearcoat: 0.9 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1c1d, roughness: 0.88 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(8.8, 2.3, 2.28), bodyMat);
    body.position.y = 1.56;
    body.castShadow = true;
    bus.add(body);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(8.84, 0.82, 2.34), greenMat);
    skirt.position.y = 0.82;
    bus.add(skirt);
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.96, 2.35), glassMat);
    winBand.position.y = 1.98;
    bus.add(winBand);
    const batt = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.24, 1.56), greenMat);
    batt.position.y = 2.84;
    bus.add(batt);
    [[-2.7, -1.1], [-2.7, 1.1], [2.7, -1.1], [2.7, 1.1]].forEach(([wx, wz]) => {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.28, 16), tireMat);
      tire.rotation.x = Math.PI / 2;
      tire.position.set(wx, 0.44, wz);
      bus.add(tire);
    });
    const dest = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.32), new THREE.MeshStandardMaterial({ map: this.tex.busHead, emissiveMap: this.tex.busHead, emissive: 0x4cc38a, emissiveIntensity: 0.7 }));
    dest.position.set(-4.42, 2.48, 0);
    dest.rotation.y = -Math.PI / 2;
    bus.add(dest);
    return bus;
  }

  // 2 электробуса + 5 машин на 6-полосном проспекте
  _buildTraffic() {
    const bus1 = this._makeElectricBusMesh();
    bus1.position.set(16, 0.03, 9.05);
    this.movingBuses.push({ obj: bus1, dir: -1, speed: 6.5, offset: 80, span: 200 });
    this.afterGroups.push({ obj: bus1, mode: 'fade' });
    this.scene.add(bus1);

    const bus2 = this._makeElectricBusMesh();
    bus2.position.set(-42, 0.03, 19.95);
    bus2.rotation.y = Math.PI;
    this.movingBuses.push({ obj: bus2, dir: 1, speed: 6.8, offset: 30, span: 200 });
    this.afterGroups.push({ obj: bus2, mode: 'fade' });
    this.scene.add(bus2);

    const carDefs = [
      ['sedan', 11.2, -1, 10.5, 20, 1.48],
      ['taxi', 13.4, -1, 12.2, 110, 1.46],
      ['suv', 15.6, 1, 11.0, 50, 1.66],
      ['sedan', 17.8, 1, 9.6, 145, 1.48],
      ['taxi', 17.8, 1, 10.4, 25, 1.46],
    ];
    carDefs.forEach(([key, z, dir, speed, offset, h]) => {
      const car = this._placeModel(key, { x: 0, y: 0.03, z, height: h, ry: dir > 0 ? Math.PI / 2 : -Math.PI / 2 });
      if (car) {
        this.scene.add(car);
        this.movingCars.push({ obj: car, dir, speed, offset, span: 200 });
      }
    });
  }

  _buildBeforeClutter() {
    const grp = new THREE.Group();
    const specs = [
      ['sedan', -32, -6, 0.08], ['suv', -24, -7, -0.06], ['taxi', -16, -4, 0.14],
      ['sedan', -8, -8, 3.05], ['suv', 2, -5, 0.04], ['taxi', 10, -7, -0.12],
      ['sedan', 26, -6, 0.18], ['suv', 34, -8, -0.09], ['taxi', 42, -5, 0.06],
      ['sedan', -44, -8, 0.03], ['suv', -50, -5, -0.15], ['taxi', 50, -7, 0.11],
    ];
    specs.forEach(([key, x, z, ry]) => {
      const c = this._placeModel(key, { x, y: 0.05, z, height: key === 'suv' ? 1.64 : 1.44, ry });
      if (c) grp.add(c);
    });
    this.beforeGroups.push(grp);
    this.scene.add(grp);
  }

  _buildInclusiveFigures() {
    const figGrp = new THREE.Group();
    const makePerson = (x, y, z, col, sc = 1.0) => {
      const p = new THREE.Group();
      p.position.set(x, y, z);
      const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * sc, 0.12 * sc, 1.25 * sc, 10), mat);
      body.position.y = 0.65 * sc;
      p.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.12 * sc, 10, 8), mat);
      head.position.y = 1.42 * sc;
      p.add(head);
      return p;
    };
    [
      [-10, 0.08, -4.5, 0x3b3d3a], [-12, 0.08, -5.2, 0x7c7265], [-24, 0.08, -4.8, 0x1b5e43],
      [-21, 0.16, -9.8, 0x857867, 0.8], [-22, 0.16, -10.8, 0x3b3d3a, 0.95],
      [13.5, 0.14, 1.7, 0x454745], [16.5, 0.14, 1.7, 0x1b5e43], [18.5, 0.14, 1.8, 0x857867],
      [4, 0.16, 4.6, 0x1b5e43], [29, 0.08, -4.0, 0x5c5347], [34, 0.08, -3.6, 0x3b3d3a],
      [-45, 0.14, 1.7, 0x454745], [-47, 0.14, 1.7, 0x1b5e43], [-12, 0.16, 4.6, 0x7c7265],
      [15.5, 0.16, 4.6, 0x454745], [-26, 0.16, 4.6, 0x5c5347],
    ].forEach(([x, y, z, col, sc]) => figGrp.add(makePerson(x, y, z, col, sc || 1.0)));

    this.afterGroups.push({ obj: figGrp, mode: 'fade' });
    this.scene.add(figGrp);
  }

  _buildWindOverlay() {
    const grp = new THREE.Group();
    for (let x = -60; x <= 60; x += 10) {
      const hBase = 8 + (Math.abs(x) % 3) * 3;
      const pts = [
        new THREE.Vector3(x, hBase + 9, -56),
        new THREE.Vector3(x + 1.5, hBase + 4, -22),
        new THREE.Vector3(x - 1.0, hBase, 4),
        new THREE.Vector3(x + 1.0, hBase + 2, 28),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const tGeo = new THREE.TubeGeometry(curve, 32, 0.16, 6, false);
      const mat = new THREE.MeshBasicMaterial({ color: 0x2ba3c4, transparent: true, opacity: 0.46 });
      grp.add(new THREE.Mesh(tGeo, mat));
      const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), new THREE.MeshBasicMaterial({ color: 0x72dcf2 }));
      grp.add(pulse);
      this.windPulses.push({ mesh: pulse, curve, offset: (x + 60) / 120 });
    }
    grp.visible = false;
    this.windGroup = grp;
    this.scene.add(grp);
  }

  _buildRainOverlay() {
    const grp = new THREE.Group();
    const rCount = 700;
    const positions = new Float32Array(rCount * 6);
    this.rainSeeds = [];
    for (let i = 0; i < rCount; i++) {
      const x = (Math.random() - 0.5) * 140;
      const y = Math.random() * 34;
      const z = -45 + Math.random() * 75;
      this.rainSeeds.push({ x, y, z, sp: 16 + Math.random() * 6 });
      positions[i * 6] = x;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = z;
      positions[i * 6 + 3] = x;
      positions[i * 6 + 4] = y - 1.2;
      positions[i * 6 + 5] = z;
    }
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.rainLines = new THREE.LineSegments(rGeo, new THREE.LineBasicMaterial({ color: 0x4b93d6, transparent: true, opacity: 0.55 }));
    grp.add(this.rainLines);

    const dMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 });
    for (let i = 0; i < 32; i++) {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), dMat);
      const dx = -30 + (i / 31) * 52;
      drop.position.set(dx, -0.2 - Math.random() * 1.8, 25.95);
      grp.add(drop);
      this.percolationDrops.push({ mesh: drop, x: dx, sp: 0.7 + Math.random() * 0.5 });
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
        obj.position.y = -0.04 + ease * 0.07;
      } else {
        obj.visible = ease > 0.08;
      }
    });
    this.beforeGroups.forEach((grp) => {
      grp.visible = ease < 0.92;
      grp.scale.y = Math.max(0.001, 1 - ease);
    });
    if (this.aquiferWater) {
      const targetScale = 0.25 + ease * (this.rainOn ? 0.75 : 0.42);
      this.aquiferWater.scale.y = targetScale;
      this.aquiferWater.position.y = -2.0 + targetScale * 0.45;
    }
    if (this.onMetrics) {
      const temp = (34.0 - ease * 4.2 - (this.tod === 'dusk' ? 1.4 : this.tod === 'morning' ? 2.1 : 0)).toFixed(1).replace('.', ',');
      const water = Math.round(12 + ease * 66);
      this.onMetrics(temp, water);
    }
  }

  _applyTOD(tod, immediate = false) {
    this.tod = tod;
    document.body.dataset.tod = tod;
    const presets = {
      morning: { bg: 0xeee5d8, fog: 0xeee5d8, floor: 0xdfd6c6, sunCol: 0xffd3a6, sunInt: 2.15, sunPos: [-48, 28, 36], hemiSky: 0xffe9d2, hemiGround: 0x6b6456, hemiInt: 0.56, rimCol: 0xa2c3dd, rimInt: 0.34, win: 0.08, bTint: 0xfff6ea, pt: 0, exp: 1.0, mtnTint: 0xfff5e8, envKey: 'day' },
      day:     { bg: 0xeae6df, fog: 0xeae6df, floor: 0xd6d1c6, sunCol: 0xfff5e6, sunInt: 2.55, sunPos: [46, 62, 38],  hemiSky: 0xf4f2ee, hemiGround: 0x686157, hemiInt: 0.58, rimCol: 0xa9c5db, rimInt: 0.36, win: 0.0,  bTint: 0xffffff, pt: 0, exp: 1.02, mtnTint: 0xffffff, envKey: 'day' },
      dusk:    { bg: 0x1a1f2b, fog: 0x222836, floor: 0x171b24, sunCol: 0xff9b66, sunInt: 0.65, sunPos: [-52, 16, 20], hemiSky: 0x566982, hemiGround: 0x1a1916, hemiInt: 0.42, rimCol: 0x678cb8, rimInt: 0.48, win: 1.65, bTint: 0x626a7c, pt: 14, exp: 1.05, mtnTint: 0x606c7d, envKey: 'dusk' },
    };
    const p = presets[tod];
    this.scene.background.setHex(p.bg);
    this.scene.fog.color.setHex(p.fog);
    if (this.studioFloor) this.studioFloor.material.color.setHex(p.floor);
    if (this.mountainMat) this.mountainMat.color.setHex(p.mtnTint);
    if (p.envKey === 'dusk' && !this.envs.dusk) this._loadDuskEnv();
    else if (this.envs[p.envKey]) this.scene.environment = this.envs[p.envKey];

    this.sun.color.setHex(p.sunCol);
    this.sun.intensity = p.sunInt;
    this.sun.position.set(...p.sunPos);
    this.hemi.color.setHex(p.hemiSky);
    this.hemi.groundColor.setHex(p.hemiGround);
    this.hemi.intensity = p.hemiInt;
    this.rimLight.color.setHex(p.rimCol);
    this.rimLight.intensity = p.rimInt;
    this.renderer.toneMappingExposure = p.exp;

    const tint = new THREE.Color(p.bTint);
    Object.entries(this.facadeMats).forEach(([k, m]) => {
      m.emissiveIntensity = p.win;
      if (this.facadeBaseColors && this.facadeBaseColors[k]) {
        m.color.copy(this.facadeBaseColors[k]).multiply(tint);
      }
    });
    this.stopLight.intensity = p.pt;
    this.pergolaLight.intensity = p.pt;
    this.pergolaLight2.intensity = p.pt * 0.9;
    this.lampLights.forEach((l) => { l.intensity = p.pt * 0.85; });
    if (!immediate) this._applyMorph(this.morph);
  }

  setMorph(val) { this.targetMorph = THREE.MathUtils.clamp(val, 0, 1); }
  setWind(on) { this.windOn = on; if (this.windGroup) this.windGroup.visible = on; }
  setRain(on) { this.rainOn = on; if (this.rainGroup) this.rainGroup.visible = on; this._applyMorph(this.morph); }
  setTOD(tod) { this._applyTOD(tod); }
  setAutoOrbit(on) { this.autoOrbit = on; this.controls.autoRotate = on; this.controls.autoRotateSpeed = 0.55; }

  flyTo(pos, target) {
    this.activeFly = {
      t: 0, dur: 0.95,
      fromPos: this.camera.position.clone(), toPos: new THREE.Vector3(...pos),
      fromTgt: this.controls.target.clone(), toTgt: new THREE.Vector3(...target),
    };
  }

  resetCamera() { this.flyTo([36, 25, 62], [-2, 7.5, -16]); }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _tick() {
    if (!this.running || this.tabHidden) { this.rafId = null; return; }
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

    if (this.beaconMat) {
      this.beaconMat.emissiveIntensity = 0.5 + Math.abs(Math.sin(this.elapsed * 2.2)) * 2.2;
    }

    const swayBoost = this.windOn ? 2.0 : 1.0;
    this.swayTrees.forEach(({ obj, phase, amp }) => {
      obj.rotation.z = Math.sin(this.elapsed * 1.1 + phase) * amp * swayBoost;
    });

    if (this.arykWater && this.arykWater.visible) {
      const pos = this.arykWater.geometry.attributes.position;
      const arr = pos.array;
      const waveAmp = this.rainOn ? 0.036 : 0.014;
      for (let i = 0; i < pos.count; i++) {
        const bx = this.arykWaterBase[i * 3];
        arr[i * 3 + 1] = Math.sin(bx * 0.45 - this.elapsed * (this.rainOn ? 4.2 : 2.0)) * waveAmp;
      }
      pos.needsUpdate = true;
    }

    this.movingBuses.forEach(({ obj, dir, speed, offset, span }) => {
      const p = ((this.elapsed * speed + offset) % span) - span / 2;
      obj.position.x = dir > 0 ? p : -p;
    });
    this.movingCars.forEach(({ obj, dir, speed, offset, span }) => {
      const p = ((this.elapsed * speed + offset) % span) - span / 2;
      obj.position.x = dir > 0 ? p : -p;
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
        if (sd.y < 0.1) sd.y = 33.8;
        arr[i * 6] = sd.x;
        arr[i * 6 + 1] = sd.y;
        arr[i * 6 + 2] = sd.z;
        arr[i * 6 + 3] = sd.x;
        arr[i * 6 + 4] = sd.y - 1.2;
        arr[i * 6 + 5] = sd.z;
      }
      rp.needsUpdate = true;
      this.percolationDrops.forEach((pd) => {
        pd.mesh.position.y -= pd.sp * dt;
        if (pd.mesh.position.y < -2.0) pd.mesh.position.y = -0.2;
      });
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
