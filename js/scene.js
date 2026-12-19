import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  createAsphaltTexture,
  createEcoPaverTexture,
  createBarrenGroundTexture,
  createCedarWoodTexture,
  createBarkTexture,
  createGravelTexture,
  createSoilCutawayTexture,
  createBuildingFacadeTexture,
  createBusSignTexture,
  createLivingWallTexture,
  createSolarPanelTexture,
  createSolarRoofLabelTexture,
} from './textures.js';

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class JasylStreetScene {
  constructor(container) {
    this.container = container;
    this.morph = 1.0;        // 0 = before, 1 = after
    this.targetMorph = 1.0;
    this.windOn = false;
    this.rainOn = false;
    this.tod = 'day';        // 'morning' | 'day' | 'dusk'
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
    this.rainDrops = null;
    this.mistParticles = null;
    this.aquiferWater = null;
    this.arykWater = null;
    this.percolationDrops = [];

    this._initRenderer();
    this._initLightsAndEnv();
    this._initTextures();
    this._buildMountains();
    this._buildPlinthAndGround();
    this._buildBioAryk();
    this._buildBuildingAndLivingWall();
    this._buildPocketPark();
    this._buildSmartBusStop();
    this._buildElectricBus();
    this._buildBeforeClutter();
    this._buildScaleFigures();
    this._buildWindOverlay();
    this._buildRainOverlay();
    this._applyTOD('day', true);
    this._applyMorph(1.0);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minPolarAngle = 0.14;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 54;
    this.controls.target.set(0.5, 1.8, -0.3);
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.activeFly = null;
    });

    this._resizeBound = () => {
      if (this._resizeRaf) cancelAnimationFrame(this._resizeRaf);
      this._resizeRaf = requestAnimationFrame(() => this.resize());
    };
    this.ro = new ResizeObserver(this._resizeBound);
    this.ro.observe(container);
    window.addEventListener('resize', this._resizeBound);

    this.running = true;
    this._tick();
  }

  _initRenderer() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdbe8e4);
    this.scene.fog = new THREE.FogExp2(0xdbe8e4, 0.0085);

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.25, 260);
    this.camera.position.set(22, 14.5, 24);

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
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(this.renderer.domElement);
  }

  _initLightsAndEnv() {
    // Subtle studio sky environment via PMREM
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const envGeo = new THREE.SphereGeometry(20, 16, 12);
    const envMat = new THREE.MeshBasicMaterial({ color: 0xe6f0f2, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(envGeo, envMat));
    this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    pmrem.dispose();

    this.hemi = new THREE.HemisphereLight(0xf2f8ff, 0x6f7465, 0.78);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff5e4, 2.35);
    this.sun.position.set(19, 26, 14);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 85;
    const d = 24;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);

    this.rimLight = new THREE.DirectionalLight(0x9bd2ff, 0.48);
    this.rimLight.position.set(-22, 10, -18);
    this.scene.add(this.rimLight);

    // Local warm dusk lights (intensity controlled by TOD)
    this.stopLight = new THREE.PointLight(0xffcf87, 0, 11, 1.8);
    this.stopLight.position.set(8.4, 2.8, 0.5);
    this.scene.add(this.stopLight);

    this.pergolaLight = new THREE.PointLight(0xffc97d, 0, 12, 1.7);
    this.pergolaLight.position.set(-5.2, 2.7, -1.0);
    this.scene.add(this.pergolaLight);

    this.lampLights = [];
  }

  _initTextures() {
    this.tex = {
      asphalt: createAsphaltTexture(),
      ecoPaver: createEcoPaverTexture(),
      barren: createBarrenGroundTexture(),
      cedar: createCedarWoodTexture(),
      bark: createBarkTexture(),
      gravel: createGravelTexture(),
      soil: createSoilCutawayTexture(),
      building: createBuildingFacadeTexture(),
      busSign: createBusSignTexture(),
      livingWall: createLivingWallTexture(),
      solar: createSolarPanelTexture(),
      sedum: createSolarRoofLabelTexture(),
    };
  }

  _buildMountains() {
    // Distant Ile-Alatau ridge silhouette behind the building (-Z = south)
    const ridgeGroup = new THREE.Group();
    const layers = [
      { r: 78, h: 24, col: 0x9fb5be, snow: 0xeff6fa, seed: 12 },
      { r: 102, h: 36, col: 0xb7c8d1, snow: 0xf4f8fc, seed: 29 },
    ];
    layers.forEach((ly, li) => {
      const rnd = mulberry(ly.seed);
      const count = 28;
      for (let i = 0; i < count; i++) {
        const ang = Math.PI + (i / (count - 1)) * Math.PI; // Back semicircle
        const x = Math.cos(ang) * ly.r + (rnd() - 0.5) * 6;
        const z = Math.sin(ang) * ly.r * 0.72 - 12;
        const peakH = ly.h * (0.45 + rnd() * 0.75) * (0.65 + 0.55 * Math.sin((i / (count - 1)) * Math.PI));
        const rad = 11 + rnd() * 10;
        const mat = new THREE.MeshStandardMaterial({
          color: ly.col,
          roughness: 0.96,
          metalness: 0.0,
          flatShading: true,
        });
        const cone = new THREE.Mesh(new THREE.ConeGeometry(rad, peakH, 6), mat);
        cone.position.set(x, peakH * 0.42 - 3.5, z);
        cone.rotation.y = rnd() * Math.PI;
        ridgeGroup.add(cone);

        // Snow cap for higher Almaty peaks
        if (peakH > ly.h * 0.62) {
          const cap = new THREE.Mesh(
            new THREE.ConeGeometry(rad * 0.42, peakH * 0.41, 6),
            new THREE.MeshStandardMaterial({ color: ly.snow, roughness: 0.85, flatShading: true })
          );
          cap.position.set(x, peakH * 0.72 - 3.5, z);
          cap.rotation.y = cone.rotation.y;
          ridgeGroup.add(cap);
        }
      }
    });
    this.mountains = ridgeGroup;
    this.scene.add(ridgeGroup);

    // Subtle infinite studio ground below the floating cutaway plinth
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(140, 48),
      new THREE.MeshStandardMaterial({ color: 0xd0ded9, roughness: 0.96, metalness: 0.0 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.42;
    floor.receiveShadow = true;
    this.studioFloor = floor;
    this.scene.add(floor);
  }

  _buildPlinthAndGround() {
    const soilMat = new THREE.MeshStandardMaterial({
      map: this.tex.soil,
      roughness: 0.95,
      metalness: 0.0,
    });
    const darkBaseMat = new THREE.MeshStandardMaterial({ color: 0x33302c, roughness: 0.9 });

    // Main earth plinth (cutaway beneath the street, leaving hollow channel for aryk!)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(28, 2.38, 18), soilMat);
    plinth.position.set(0, -1.21, 0);
    plinth.receiveShadow = true;
    this.scene.add(plinth);

    // Crisp architectural plinth rim bevel
    const rim = new THREE.Mesh(new THREE.BoxGeometry(28.3, 0.16, 18.3), darkBaseMat);
    rim.position.set(0, -2.35, 0);
    this.scene.add(rim);

    // Cutaway glass aquifer showcase inset on the FRONT & LEFT sides of the plinth
    const aquiferBg = new THREE.Mesh(
      new THREE.BoxGeometry(15.2, 0.72, 0.12),
      new THREE.MeshStandardMaterial({ map: this.tex.gravel, color: 0x627379, roughness: 0.92 })
    );
    aquiferBg.position.set(-4.6, -1.48, 9.01);
    this.scene.add(aquiferBg);

    // Animated rising water layer visible right inside the front soil cutaway!
    const aquaMat = new THREE.MeshPhysicalMaterial({
      color: 0x2299d6,
      roughness: 0.12,
      transmission: 0.45,
      transparent: true,
      opacity: 0.72,
      emissive: 0x0b4b75,
      emissiveIntensity: 0.2,
    });
    this.aquiferWater = new THREE.Mesh(new THREE.BoxGeometry(15.1, 0.66, 0.16), aquaMat);
    this.aquiferWater.position.set(-4.6, -1.78, 9.02);
    this.aquiferWater.scale.y = 0.28;
    this.scene.add(this.aquiferWater);

    // Left cutaway glass strip matching aquifer depth
    const sideAqua = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 7.6), aquaMat);
    sideAqua.position.set(-14.01, -1.62, -0.8);
    sideAqua.scale.y = 0.35;
    this.sideAquiferWater = sideAqua;
    this.scene.add(sideAqua);

    // Stylized underground root silhouettes clinging to the front/side soil cutaway
    const rootMat = new THREE.MeshStandardMaterial({ color: 0x6e4e34, roughness: 0.9 });
    const rootX = [-10.5, -7.2, -3.5, 0.4];
    const rootGrp = new THREE.Group();
    rootX.forEach((rx, i) => {
      for (let b = -1; b <= 1; b++) {
        const pts = [
          new THREE.Vector3(rx, -0.05, -0.8 - (i % 2) * 1.4),
          new THREE.Vector3(rx + b * 0.45, -0.58, -0.8),
          new THREE.Vector3(rx + b * 0.9, -1.12, -0.8 + b * 0.3),
        ];
        const curve = new THREE.CatmullRomCurve3(pts);
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.045, 5, false), rootMat);
        // Also mirror thin root fibers along the cutaway glass side (-14.03)
        if (i === 0) {
          const ptsSide = [
            new THREE.Vector3(-14.02, -0.1, -1.2 + b * 0.8),
            new THREE.Vector3(-14.03, -0.68, -1.2 + b * 1.15),
            new THREE.Vector3(-14.03, -1.22, -1.2 + b * 1.45),
          ];
          rootGrp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ptsSide), 8, 0.04, 5, false), rootMat));
        }
        rootGrp.add(tube);
      }
    });
    this.afterGroups.push({ obj: rootGrp, mode: 'fade' });
    this.scene.add(rootGrp);

    // Roadway (z = 4.4 .. 8.95)
    const road = new THREE.Mesh(
      new THREE.BoxGeometry(28.02, 0.06, 4.65),
      new THREE.MeshStandardMaterial({ map: this.tex.asphalt, roughness: 0.88, metalness: 0.05 })
    );
    road.position.set(0, -0.01, 6.68);
    road.receiveShadow = true;
    this.scene.add(road);

    // Raised curb along the road
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xbcb9b1, roughness: 0.85 });
    const curb = new THREE.Mesh(new THREE.BoxGeometry(28.02, 0.14, 0.28), curbMat);
    curb.position.set(0, 0.04, 4.35);
    curb.receiveShadow = true;
    curb.castShadow = true;
    this.scene.add(curb);

    // Clean 3D road lane dashes (skipping the zebra crosswalk zone x ∈ [1.4, 6.9]!)
    const dashMat = new THREE.MeshStandardMaterial({ color: 0xeaebec, roughness: 0.74 });
    [-12.2, -9.2, -6.2, -3.2, -0.2, 8.2, 11.2].forEach((dx) => {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.012, 0.14), dashMat);
      dash.position.set(dx, 0.025, 6.68);
      dash.receiveShadow = true;
      this.scene.add(dash);
    });

    // Zebra crosswalk leading toward the smart bus stop
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf1f3f2, roughness: 0.72 });
    for (let i = 0; i < 6; i++) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.015, 3.6), stripeMat);
      st.position.set(2.3 + i * 0.72, 0.028, 6.7);
      st.receiveShadow = true;
      this.scene.add(st);
    }

    // Plaza / Park base slab: BEFORE (cracked dirt/asphalt) covers full plot behind aryk; AFTER (eco-pavers) lifts/fades smoothly
    const barrenSlab = new THREE.Mesh(
      new THREE.BoxGeometry(28.02, 0.08, 11.78),
      new THREE.MeshStandardMaterial({ map: this.tex.barren, roughness: 0.96 })
    );
    barrenSlab.position.set(0, 0.01, -3.05);
    barrenSlab.receiveShadow = true;
    this.scene.add(barrenSlab);

    const ecoSlab = new THREE.Mesh(
      new THREE.BoxGeometry(27.98, 0.1, 11.74),
      new THREE.MeshStandardMaterial({ map: this.tex.ecoPaver, roughness: 0.84 })
    );
    ecoSlab.position.set(0, 0.03, -3.05);
    ecoSlab.receiveShadow = true;
    this.ecoSlab = ecoSlab;
    this.afterGroups.push({ obj: ecoSlab, mode: 'slab' });
    this.scene.add(ecoSlab);

    // Lush lawn mounds inside Pocket Park + framing right back corner (AFTER)
    const lawnMat = new THREE.MeshStandardMaterial({ color: 0x4b8744, roughness: 0.92 });
    const lawnGroup = new THREE.Group();
    const lawnPatches = [
      { x: -10.8, z: -0.6, sx: 4.5, sz: 4.2, h: 0.16 },
      { x: -1.6, z: -2.2, sx: 4.8, sz: 3.0, h: 0.14 },
      { x: 1.8, z: 1.2, sx: 3.2, sz: 2.0, h: 0.11 },
      { x: 9.2, z: -5.4, sx: 8.6, sz: 6.2, h: 0.14 },
    ];
    lawnPatches.forEach((lp) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(lp.sx, lp.h, lp.sz), lawnMat);
      m.position.set(lp.x, 0.08, lp.z);
      m.receiveShadow = true;
      lawnGroup.add(m);
    });
    this.afterGroups.push({ obj: lawnGroup, mode: 'rise' });
    this.scene.add(lawnGroup);

    // Tactile yellow inclusive paving strip along the bus-stop sidewalk
    const tactileMat = new THREE.MeshStandardMaterial({ color: 0xe6b800, roughness: 0.68 });
    const tactile = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.02, 0.34), tactileMat);
    tactile.position.set(8.2, 0.095, 2.25);
    tactile.receiveShadow = true;
    this.afterGroups.push({ obj: tactile, mode: 'fade' });
    this.scene.add(tactile);
  }

  _buildBioAryk() {
    // Signature Almaty aryk channel running x ∈ [-14, 14], z ∈ [2.85, 4.22]
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x9b9994, roughness: 0.9 });
    const channelFloor = new THREE.Mesh(
      new THREE.BoxGeometry(28.04, 0.14, 1.38),
      new THREE.MeshStandardMaterial({ map: this.tex.gravel, roughness: 0.92 })
    );
    channelFloor.position.set(0, -0.28, 3.55);
    channelFloor.receiveShadow = true;
    this.scene.add(channelFloor);

    // Concrete trough walls (always visible in BEFORE; softened by plants in AFTER)
    [-0.68, 0.68].forEach((dz) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(28.04, 0.38, 0.14), concreteMat);
      wall.position.set(0, -0.11, 3.55 + dz);
      wall.receiveShadow = true;
      wall.castShadow = true;
      this.scene.add(wall);
    });

    // Dry dust & litter accent (BEFORE only)
    const dryGrp = new THREE.Group();
    const dryMat = new THREE.MeshStandardMaterial({ color: 0x867a69, roughness: 0.96 });
    const dryBed = new THREE.Mesh(new THREE.BoxGeometry(27.9, 0.06, 1.18), dryMat);
    dryBed.position.set(0, -0.21, 3.55);
    dryGrp.add(dryBed);
    this.beforeGroups.push(dryGrp);
    this.scene.add(dryGrp);

    // Translucent animated bio-aryk water surface (AFTER + boosted in Rain mode)
    const waterGeo = new THREE.PlaneGeometry(27.95, 1.18, 42, 4);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x1b8fb8,
      roughness: 0.14,
      metalness: 0.08,
      transmission: 0.38,
      transparent: true,
      opacity: 0.84,
      emissive: 0x0b4b6b,
      emissiveIntensity: 0.12,
    });
    this.arykWater = new THREE.Mesh(waterGeo, waterMat);
    this.arykWater.position.set(0, -0.11, 3.55);
    this.arykWaterBase = waterGeo.attributes.position.array.slice();
    this.afterGroups.push({ obj: this.arykWater, mode: 'fade' });
    this.scene.add(this.arykWater);

    // Bio-aryk native sedges, irises, and smooth river boulders (AFTER)
    const bioGrp = new THREE.Group();
    const rnd = mulberry(314);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x7c827e, roughness: 0.82, flatShading: true });
    const reedMats = [
      new THREE.MeshStandardMaterial({ color: 0x3b7a3f, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0x5d964c, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0x6f8f45, roughness: 0.8 }),
    ];
    for (let x = -13.2; x <= 13.2; x += 0.65) {
      // Skip directly under bridges
      if (Math.abs(x - 3.6) < 1.35 || Math.abs(x - 8.4) < 1.35 || Math.abs(x + 6.4) < 1.0) continue;
      if (rnd() > 0.32) {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14 + rnd() * 0.14, 0), rockMat);
        rock.scale.set(1.2, 0.58, 1.0);
        rock.position.set(x + (rnd() - 0.5) * 0.3, -0.17, 3.55 + (rnd() - 0.5) * 0.72);
        rock.castShadow = true;
        bioGrp.add(rock);
      }
      const tufts = 2 + Math.floor(rnd() * 3);
      for (let t = 0; t < tufts; t++) {
        const h = 0.28 + rnd() * 0.34;
        const blade = new THREE.Mesh(
          new THREE.ConeGeometry(0.055, h, 4),
          reedMats[Math.floor(rnd() * reedMats.length)]
        );
        blade.position.set(x + (rnd() - 0.5) * 0.45, -0.18 + h / 2, 3.05 + (rnd() > 0.5 ? 0.95 : 0.08) + (rnd() - 0.5) * 0.22);
        blade.rotation.z = (rnd() - 0.5) * 0.3;
        blade.castShadow = true;
        bioGrp.add(blade);
      }
    }

    // Two warm cedar pedestrian bridges crossing the bio-aryk
    const bridgeMat = new THREE.MeshStandardMaterial({ map: this.tex.cedar, roughness: 0.74 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x262e2c, roughness: 0.45, metalness: 0.65 });
    [3.8, 8.5, -6.4].forEach((bx, bi) => {
      const bw = bi === 2 ? 1.8 : 2.3;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.11, 1.78), bridgeMat);
      deck.position.set(bx, 0.09, 3.55);
      deck.castShadow = true;
      deck.receiveShadow = true;
      bioGrp.add(deck);
      [-bw / 2 + 0.06, bw / 2 - 0.06].forEach((dx) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 1.7), railMat);
        rail.position.set(bx + dx, 0.2, 3.55);
        bioGrp.add(rail);
      });
    });

    // Overflow perforated weir grate inside aryk
    const grateMat = new THREE.MeshStandardMaterial({ color: 0x2f3538, metalness: 0.7, roughness: 0.35 });
    const grate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.04, 1.15), grateMat);
    grate.position.set(-1.8, -0.2, 3.55);
    bioGrp.add(grate);

    this.afterGroups.push({ obj: bioGrp, mode: 'rise' });
    this.scene.add(bioGrp);
  }

  _buildBuildingAndLivingWall() {
    const bGrp = new THREE.Group();
    const bMat = new THREE.MeshStandardMaterial({ map: this.tex.building, roughness: 0.9, metalness: 0.02 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x4b4e4c, roughness: 0.7 });

    // Iconic 4-story Almaty modernist corner apartment block framing the back edge
    const bldg = new THREE.Mesh(new THREE.BoxGeometry(16.2, 10.6, 4.15), bMat);
    bldg.position.set(-4.6, 5.3, -6.78);
    bldg.castShadow = true;
    bldg.receiveShadow = true;
    bGrp.add(bldg);

    // Roof parapet + solar water heater / HVAC detail
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.38, 4.42), trimMat);
    parapet.position.set(-4.6, 10.75, -6.78);
    parapet.castShadow = true;
    bGrp.add(parapet);

    const hvac = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.9, 1.4),
      new THREE.MeshStandardMaterial({ color: 0xb9bcb7, roughness: 0.55, metalness: 0.35 })
    );
    hvac.position.set(-10.0, 11.2, -6.9);
    hvac.castShadow = true;
    bGrp.add(hvac);

    // Recessed windows on left portion of front facade (so right half is the blank gable for Living Wall!)
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2e3534, roughness: 0.5 });
    for (let fl = 0; fl < 4; fl++) {
      for (let col = 0; col < 3; col++) {
        const wx = -10.8 + col * 2.55;
        const wy = 1.65 + fl * 2.35;
        const winMat = new THREE.MeshStandardMaterial({
          color: 0x2c4452,
          roughness: 0.12,
          metalness: 0.7,
          emissive: 0xffc778,
          emissiveIntensity: 0.0,
        });
        this.windowEmissives.push(winMat);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.48, 1.38, 0.12), frameMat);
        frame.position.set(wx, wy, -4.68);
        bGrp.add(frame);
        const glass = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.2, 0.15), winMat);
        glass.position.set(wx, wy, -4.67);
        bGrp.add(glass);
        // Architectural window mullions so evening glow looks realistic, not flat yellow squares
        const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.26, 0.17), frameMat);
        mullV.position.set(wx, wy, -4.66);
        bGrp.add(mullV);
        const mullH = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.05, 0.17), frameMat);
        mullH.position.set(wx, wy + 0.14, -4.66);
        bGrp.add(mullH);

        // Minimalist balcony slab on alternate floors
        if (col === 1 && fl >= 1) {
          const bal = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.12, 0.58), trimMat);
          bal.position.set(wx, wy - 0.72, -4.4);
          bal.castShadow = true;
          bGrp.add(bal);
          const rail = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.55, 0.05),
            new THREE.MeshPhysicalMaterial({ color: 0x99bfc9, transparent: true, opacity: 0.45, roughness: 0.1 })
          );
          rail.position.set(wx, wy - 0.4, -4.14);
          bGrp.add(rail);
        }
      }
    }

    // Ground floor cafe entrance awning facing the Pocket Park
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(5.8, 0.16, 1.15),
      new THREE.MeshStandardMaterial({ color: 0x1e4a38, roughness: 0.55 })
    );
    awning.position.set(-8.2, 2.75, -4.15);
    awning.castShadow = true;
    bGrp.add(awning);

    // Modular steel trellis & Vertical Living Green Wall mounted on blank right bay (x ∈ [-2.7, 3.1])
    const wallGrp = new THREE.Group();
    const lwMat = new THREE.MeshStandardMaterial({ map: this.tex.livingWall, roughness: 0.85 });
    const lwPanel = new THREE.Mesh(new THREE.BoxGeometry(5.45, 8.75, 0.28), lwMat);
    lwPanel.position.set(0.18, 5.25, -4.55);
    lwPanel.castShadow = true;
    lwPanel.receiveShadow = true;
    wallGrp.add(lwPanel);

    // Return green facade panel wrapping cleanly around the right gable wall
    const lwSide = new THREE.Mesh(new THREE.BoxGeometry(0.26, 8.75, 3.6), lwMat);
    lwSide.position.set(3.62, 5.25, -6.78);
    lwSide.castShadow = true;
    wallGrp.add(lwSide);

    // Refined 3D botanical tufts along living wall so modular steel cassette grid stays crisp
    const rnd = mulberry(404);
    const leafCols = [0x3d8848, 0x4da053, 0x2c6838, 0x67b159];
    for (let i = 0; i < 42; i++) {
      const puff = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.14 + rnd() * 0.12, 1),
        new THREE.MeshStandardMaterial({
          color: leafCols[Math.floor(rnd() * leafCols.length)],
          roughness: 0.85,
          flatShading: true,
        })
      );
      puff.position.set(-2.35 + rnd() * 5.05, 1.25 + rnd() * 8.1, -4.39);
      puff.scale.set(1.15, 0.85, 0.36);
      puff.castShadow = true;
      wallGrp.add(puff);
    }

    // Subtle steel drip-irrigation frame bars
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x232a28, metalness: 0.72, roughness: 0.35 });
    [-2.58, -0.74, 1.1, 2.94].forEach((fx) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 9.1, 0.36), steelMat);
      bar.position.set(fx, 5.25, -4.55);
      wallGrp.add(bar);
    });

    this.afterGroups.push({ obj: wallGrp, mode: 'rise' });
    this.scene.add(wallGrp);
    this.scene.add(bGrp);
  }

  _makeTree(x, z, scale = 1.0, seed = 1) {
    const rnd = mulberry(seed);
    const grp = new THREE.Group();
    grp.position.set(x, 0.08, z);

    const trunkMat = new THREE.MeshStandardMaterial({ map: this.tex.bark, roughness: 0.94 });
    // Tapered slightly curved main trunk
    const trunkH = 2.4 * scale;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * scale, 0.2 * scale, trunkH, 7), trunkMat);
    trunk.position.y = trunkH / 2;
    trunk.rotation.z = (rnd() - 0.5) * 0.1;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    grp.add(trunk);

    // 3 diverging natural limbs
    const crown = new THREE.Group();
    crown.position.y = trunkH * 0.85;
    const leafCols = [0x3b7d42, 0x4b934d, 0x62ab52, 0x2e6637, 0x76b85c];

    for (let b = 0; b < 3; b++) {
      const ba = (b / 3) * Math.PI * 2 + rnd() * 0.8;
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * scale, 0.08 * scale, 1.25 * scale, 5), trunkMat);
      limb.position.set(Math.cos(ba) * 0.35 * scale, 0.42 * scale, Math.sin(ba) * 0.35 * scale);
      limb.rotation.z = -Math.cos(ba) * 0.55;
      limb.rotation.x = Math.sin(ba) * 0.55;
      limb.castShadow = true;
      crown.add(limb);

      // Multi-puff organic foliage clusters at branch tips
      for (let p = 0; p < 3; p++) {
        const r = (0.62 + rnd() * 0.42) * scale;
        const puff = new THREE.Mesh(
          new THREE.IcosahedronGeometry(r, 1),
          new THREE.MeshStandardMaterial({
            color: leafCols[Math.floor(rnd() * leafCols.length)],
            roughness: 0.82,
            flatShading: true,
          })
        );
        puff.position.set(
          Math.cos(ba) * (0.68 + rnd() * 0.48) * scale + (rnd() - 0.5) * 0.4 * scale,
          (0.88 + rnd() * 0.85) * scale,
          Math.sin(ba) * (0.68 + rnd() * 0.48) * scale + (rnd() - 0.5) * 0.4 * scale
        );
        puff.scale.set(1.1, 0.84 + rnd() * 0.25, 1.05);
        puff.castShadow = true;
        puff.receiveShadow = true;
        crown.add(puff);
      }
    }
    // Top crown cap puff
    const cap = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.95 * scale, 1),
      new THREE.MeshStandardMaterial({ color: leafCols[1], roughness: 0.8, flatShading: true })
    );
    cap.position.set(0, 1.65 * scale, 0);
    cap.scale.set(1.15, 0.78, 1.05);
    cap.castShadow = true;
    crown.add(cap);

    grp.add(crown);
    this.swayTrees.push({ obj: crown, phase: rnd() * Math.PI * 2, amp: 0.025 + rnd() * 0.015 });
    return grp;
  }

  _buildPocketPark() {
    const parkGrp = new THREE.Group();
    const cedarMat = new THREE.MeshStandardMaterial({ map: this.tex.cedar, roughness: 0.72 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x252c2b, metalness: 0.72, roughness: 0.32 });

    // Multi-layered Almaty elm/maple trees framing Pocket Park
    const treeSpecs = [
      { x: -11.4, z: -1.6, s: 1.32, seed: 11 },
      { x: -9.8, z: 1.4, s: 1.08, seed: 22 },
      { x: -1.7, z: -2.0, s: 1.24, seed: 33 },
      { x: 1.9, z: 1.25, s: 0.96, seed: 44 },
      { x: 12.6, z: -2.4, s: 1.15, seed: 55 },
    ];
    treeSpecs.forEach((ts) => parkGrp.add(this._makeTree(ts.x, ts.z, ts.s, ts.seed)));

    // Architectural Cedar Timber Pergola casting rhythmic shadow stripes
    const px = -5.6, pz = -0.7;
    const perg = new THREE.Group();
    const posts = [[-2.5, -1.6], [2.5, -1.6], [-2.5, 1.6], [2.5, 1.6]];
    posts.forEach(([ox, oz]) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.05, 0.16), steelMat);
      post.position.set(px + ox, 1.56, pz + oz);
      post.castShadow = true;
      perg.add(post);
    });
    // Perimeter beams
    [-1.6, 1.6].forEach((oz) => {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.18, 0.16), cedarMat);
      beam.position.set(px, 3.06, pz + oz);
      beam.castShadow = true;
      perg.add(beam);
    });
    // Vertical cedar louver rafters
    for (let i = -2.45; i <= 2.45; i += 0.38) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 3.5), cedarMat);
      slat.position.set(px + i, 3.16, pz);
      slat.castShadow = true;
      perg.add(slat);
    }
    // Climbing ivy drapes on pergola rafters
    const vineMat = new THREE.MeshStandardMaterial({ color: 0x3b8444, roughness: 0.85, flatShading: true });
    for (let i = 0; i < 14; i++) {
      const v = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), vineMat);
      v.position.set(px - 2.3 + i * 0.36, 3.24 + (i % 2) * 0.08, pz + Math.sin(i * 1.4) * 1.25);
      v.scale.set(1.2, 0.52, 0.9);
      v.castShadow = true;
      perg.add(v);
    }
    parkGrp.add(perg);

    // Sculptural cedar benches + warm dusk under-glow LEDs
    const benchLedMat = new THREE.MeshStandardMaterial({
      color: 0xffd796,
      emissive: 0xffba5c,
      emissiveIntensity: 0.0,
    });
    this.ledMaterials.push(benchLedMat);

    const benchCoords = [
      { x: -5.6, z: -1.6, ry: 0, w: 3.4 },
      { x: -5.6, z: 0.4, ry: 0, w: 2.8 },
      { x: -1.8, z: 0.55, ry: Math.PI / 2, w: 2.2 },
    ];
    benchCoords.forEach((bc) => {
      const b = new THREE.Group();
      b.position.set(bc.x, 0.08, bc.z);
      b.rotation.y = bc.ry;
      const base = new THREE.Mesh(new THREE.BoxGeometry(bc.w - 0.3, 0.38, 0.46), new THREE.MeshStandardMaterial({ color: 0xd0cec8, roughness: 0.85 }));
      base.position.y = 0.19;
      base.castShadow = true;
      b.add(base);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(bc.w, 0.1, 0.66), cedarMat);
      seat.position.y = 0.42;
      seat.castShadow = true;
      b.add(seat);
      const led = new THREE.Mesh(new THREE.BoxGeometry(bc.w - 0.4, 0.03, 0.04), benchLedMat);
      led.position.set(0, 0.34, 0.28);
      b.add(led);
      parkGrp.add(b);
    });

    // Timber children's play deck + climbing boulder (compact urban scale)
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.32, 1.8), cedarMat);
    deck.position.set(-10.2, 0.24, -0.5);
    deck.castShadow = true;
    deck.receiveShadow = true;
    parkGrp.add(deck);
    const boulder = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.62, 0),
      new THREE.MeshStandardMaterial({ color: 0x9b968c, roughness: 0.9, flatShading: true })
    );
    boulder.scale.set(1.25, 0.72, 1.0);
    boulder.position.set(-10.1, 0.62, -0.45);
    boulder.castShadow = true;
    parkGrp.add(boulder);

    // Waste sorting station (3 color-coded Almaty bins)
    const binColors = [0x2e8b57, 0x2563eb, 0xd97706];
    binColors.forEach((col, bi) => {
      const bin = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.72, 0.34),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.45, metalness: 0.25 })
      );
      bin.position.set(-1.5 + bi * 0.38, 0.44, 2.05);
      bin.castShadow = true;
      parkGrp.add(bin);
    });

    // Sleek bike rack + 2 minimalist bicycles
    for (let i = 0; i < 3; i++) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.032, 8, 16, Math.PI), steelMat);
      arch.position.set(1.6 + i * 0.62, 0.4, -0.35);
      arch.rotation.y = Math.PI / 2;
      arch.castShadow = true;
      parkGrp.add(arch);
    }
    const bikeMat = new THREE.MeshStandardMaterial({ color: 0x1e8f65, roughness: 0.4, metalness: 0.6 });
    [1.82, 2.44].forEach((bx) => {
      const bk = new THREE.Group();
      bk.position.set(bx, 0.33, -0.35);
      [-0.36, 0.36].forEach((wz) => {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.028, 6, 14), steelMat);
        wheel.position.z = wz;
        wheel.rotation.y = Math.PI / 2;
        bk.add(wheel);
      });
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.68), bikeMat);
      frame.position.y = 0.16;
      bk.add(frame);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.04), steelMat);
      bar.position.set(0, 0.44, -0.34);
      bk.add(bar);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.2), steelMat);
      seat.position.set(0, 0.39, 0.22);
      bk.add(seat);
      parkGrp.add(bk);
    });

    // Minimalist architectural park bollard lamps
    [[-8.3, 1.8], [-3.0, 1.8], [3.1, -1.8]].forEach(([lx, lz]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.95, 8), steelMat);
      post.position.set(lx, 1.55, lz);
      post.castShadow = true;
      parkGrp.add(post);
      const lampHead = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.18), benchLedMat);
      lampHead.position.set(lx, 3.04, lz);
      parkGrp.add(lampHead);
      const pl = new THREE.PointLight(0xffcb80, 0, 8, 2);
      pl.position.set(lx, 2.9, lz);
      this.lampLights.push(pl);
      this.scene.add(pl);
    });

    // Add crisp extra trees & meadow shrubs behind the bus stop (x ∈ [6, 12.6], z ∈ [-6.8, -3.5])
    parkGrp.add(this._makeTree(7.4, -5.6, 1.18, 71));
    parkGrp.add(this._makeTree(10.8, -6.2, 1.04, 83));
    const shrubCols = [0x3d7c43, 0x55964e, 0x6ca85a];
    [[5.8, -3.2], [6.7, -3.0], [11.8, -3.4], [12.4, -4.1], [8.8, -3.8], [9.6, -4.2]].forEach(([sx, sz], si) => {
      const sh = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.45 + (si % 2) * 0.14, 1),
        new THREE.MeshStandardMaterial({ color: shrubCols[si % shrubCols.length], roughness: 0.85, flatShading: true })
      );
      sh.scale.set(1.2, 0.72, 1.1);
      sh.position.set(sx, 0.36, sz);
      sh.castShadow = true;
      parkGrp.add(sh);
    });

    this.afterGroups.push({ obj: parkGrp, mode: 'rise' });
    this.scene.add(parkGrp);
  }

  _buildSmartBusStop() {
    const stopGrp = new THREE.Group();
    const x0 = 8.4, z0 = 0.75;
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e2524, metalness: 0.78, roughness: 0.28 });
    const cedarMat = new THREE.MeshStandardMaterial({ map: this.tex.cedar, roughness: 0.7 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdff2f5,
      transmission: 0.82,
      opacity: 0.55,
      transparent: true,
      roughness: 0.06,
      metalness: 0.05,
    });

    // BEFORE state: bare rusty bus-stop pole & cracked bench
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
      new THREE.MeshStandardMaterial({ color: 0xc29c46, roughness: 0.7 })
    );
    oldSign.position.set(x0 - 1.6, 2.85, z0 + 1.1);
    oldGrp.add(oldSign);
    this.beforeGroups.push(oldGrp);
    this.scene.add(oldGrp);

    // AFTER state: Architectural Solar Mist-Cooling Green Bus Stop
    const platform = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.14, 3.1),
      new THREE.MeshStandardMaterial({ color: 0xd6d9d5, roughness: 0.8 })
    );
    platform.position.set(x0, 0.1, z0 + 0.1);
    platform.receiveShadow = true;
    stopGrp.add(platform);

    // Portal steel frame
    [-2.85, 2.85].forEach((dx) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.1, 0.24), steelMat);
      col.position.set(x0 + dx, 1.65, z0 - 0.85);
      col.castShadow = true;
      stopGrp.add(col);
      // Side cantilevered roof arm
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 2.55), steelMat);
      arm.position.set(x0 + dx, 3.12, z0 + 0.35);
      arm.castShadow = true;
      stopGrp.add(arm);
    });

    // Main architectural canopy + warm cedar underside
    const roof = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.22, 2.85), steelMat);
    roof.position.set(x0, 3.22, z0 + 0.3);
    roof.castShadow = true;
    stopGrp.add(roof);

    const soffit = new THREE.Mesh(new THREE.BoxGeometry(5.85, 0.08, 2.5), cedarMat);
    soffit.position.set(x0, 3.09, z0 + 0.3);
    stopGrp.add(soffit);

    // Recessed warm LED ceiling strip
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xffe4b0,
      emissive: 0xffc66d,
      emissiveIntensity: 0.2,
    });
    this.ledMaterials.push(ledMat);
    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.04, 0.14), ledMat);
    ledStrip.position.set(x0, 3.04, z0 + 0.45);
    stopGrp.add(ledStrip);

    // Sedum green roof tray (back half) + angled Solar PV array (front half facing south/sun!)
    const greenRoof = new THREE.Mesh(
      new THREE.BoxGeometry(5.8, 0.16, 1.2),
      new THREE.MeshStandardMaterial({ map: this.tex.sedum, roughness: 0.9 })
    );
    greenRoof.position.set(x0, 3.39, z0 - 0.38);
    greenRoof.castShadow = true;
    stopGrp.add(greenRoof);

    const pvMat = new THREE.MeshStandardMaterial({
      map: this.tex.solar,
      roughness: 0.18,
      metalness: 0.82,
    });
    for (let i = 0; i < 3; i++) {
      const pv = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.05, 1.15), pvMat);
      pv.position.set(x0 - 1.9 + i * 1.9, 3.55, z0 + 0.88);
      pv.rotation.x = 0.28; // Tilted toward Almaty sun
      pv.castShadow = true;
      stopGrp.add(pv);
    }

    // Living mossy wall back panel + glass side wind-screens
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

    // Smart Kazakh LED digital route totem
    const signBox = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.54, 0.1), steelMat);
    signBox.position.set(x0 - 0.55, 2.55, z0 + 1.48);
    stopGrp.add(signBox);
    const signFace = new THREE.Mesh(
      new THREE.PlaneGeometry(2.02, 0.44),
      new THREE.MeshStandardMaterial({ map: this.tex.busSign, emissiveMap: this.tex.busSign, emissive: 0x38d9a9, emissiveIntensity: 0.65 })
    );
    signFace.position.set(x0 - 0.55, 2.55, z0 + 1.54);
    stopGrp.add(signFace);

    // Warm cedar stop bench
    const seat = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.1, 0.52), cedarMat);
    seat.position.set(x0 - 0.75, 0.62, z0 - 0.35);
    seat.castShadow = true;
    stopGrp.add(seat);
    [-1.9, 0.4].forEach((dx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.42), steelMat);
      leg.position.set(x0 + dx, 0.34, z0 - 0.35);
      stopGrp.add(leg);
    });

    // Subtle cool mist-cooling vapor particles along front edge of roof
    const mCount = 42;
    const mPos = new Float32Array(mCount * 3);
    this.mistVel = [];
    for (let i = 0; i < mCount; i++) {
      mPos[i * 3] = x0 - 2.3 + Math.random() * 4.6;
      mPos[i * 3 + 1] = 2.95 - Math.random() * 1.8;
      mPos[i * 3 + 2] = z0 + 1.35 + (Math.random() - 0.5) * 0.35;
      this.mistVel.push(0.28 + Math.random() * 0.35);
    }
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    this.mistParticles = new THREE.Points(
      mGeo,
      new THREE.PointsMaterial({ color: 0xcff8ff, size: 0.18, transparent: true, opacity: 0.36, depthWrite: false })
    );
    stopGrp.add(this.mistParticles);

    this.afterGroups.push({ obj: stopGrp, mode: 'rise' });
    this.scene.add(stopGrp);
  }

  _buildElectricBus() {
    const bus = new THREE.Group();
    const bodyWhite = new THREE.MeshStandardMaterial({ color: 0xf2f6f4, roughness: 0.28, metalness: 0.2 });
    const bodyGreen = new THREE.MeshStandardMaterial({ color: 0x0f7c55, roughness: 0.32, metalness: 0.25 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x182b33, roughness: 0.1, metalness: 0.85 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1e20, roughness: 0.9 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(6.6, 1.05, 2.0), bodyGreen);
    chassis.position.y = 0.85;
    chassis.castShadow = true;
    bus.add(chassis);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(6.5, 1.15, 1.96), bodyWhite);
    upper.position.y = 1.9;
    upper.castShadow = true;
    bus.add(upper);

    // Panoramic tinted glass band
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.82, 2.02), glassMat);
    winBand.position.y = 1.85;
    bus.add(winBand);

    // Roof electric battery pack
    const batt = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.28, 1.45), bodyGreen);
    batt.position.y = 2.6;
    batt.castShadow = true;
    bus.add(batt);

    // Wheels
    [[-2.0, -0.96], [-2.0, 0.96], [2.0, -0.96], [2.0, 0.96]].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.24, 14), tireMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(wx, 0.42, wz);
      w.castShadow = true;
      bus.add(w);
    });

    // Headlights & taillights glow in dusk
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffe6, emissive: 0xffe8a8, emissiveIntensity: 0.2 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff2222, emissiveIntensity: 0.2 });
    this.ledMaterials.push(headMat, tailMat);
    [-0.65, 0.65].forEach((lz) => {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.34), headMat);
      h.position.set(-3.3, 0.82, lz);
      bus.add(h);
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.34), tailMat);
      t.position.set(3.3, 0.82, lz);
      bus.add(t);
    });

    bus.position.set(7.5, 0.02, 5.55);
    this.ebus = bus;
    this.afterGroups.push({ obj: bus, mode: 'fade' });
    this.scene.add(bus);
  }

  _buildBeforeClutter() {
    // Dusty parked sedans cluttering the barren lot in BEFORE (0%) mode
    const carGrp = new THREE.Group();
    const carCols = [0x8b8e91, 0x9c8276, 0x5c6870];
    [[-9.5, -1.2, 0.04], [-6.2, -1.4, -0.05], [-1.2, 0.5, 0.08]].forEach(([cx, cz, ry], i) => {
      const c = new THREE.Group();
      c.position.set(cx, 0.06, cz);
      c.rotation.y = ry;
      const mat = new THREE.MeshStandardMaterial({ color: carCols[i], roughness: 0.48, metalness: 0.4 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.68, 1.55), mat);
      body.position.y = 0.56;
      body.castShadow = true;
      c.add(body);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.55, 1.38), mat);
      cab.position.set(-0.2, 1.12, 0);
      cab.castShadow = true;
      c.add(cab);
      const wMat = new THREE.MeshStandardMaterial({ color: 0x222526, roughness: 0.9 });
      [[-1.0, -0.78], [-1.0, 0.78], [1.0, -0.78], [1.0, 0.78]].forEach(([wx, wz]) => {
        const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.16, 10), wMat);
        wh.rotation.x = Math.PI / 2;
        wh.position.set(wx, 0.28, wz);
        c.add(wh);
      });
      carGrp.add(c);
    });
    this.beforeGroups.push(carGrp);
    this.scene.add(carGrp);
  }

  _buildScaleFigures() {
    // Minimalist architectural scale figures (white/accent matte silhouettes)
    const figGrp = new THREE.Group();
    const bodyCols = [0x264653, 0xe76f51, 0x2a9d8f, 0x457b9d, 0xf4a261, 0x5f6b73];
    const headMat = new THREE.MeshStandardMaterial({ color: 0xebd0bd, roughness: 0.75 });
    const makePerson = (x, z, col, scale = 1.0) => {
      const p = new THREE.Group();
      p.position.set(x, 0.08, z);
      const torso = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.16 * scale, 0.78 * scale, 4, 8),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.72 })
      );
      torso.position.y = 0.76 * scale;
      torso.castShadow = true;
      p.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.145 * scale, 10, 8), headMat);
      head.position.y = 1.46 * scale;
      head.castShadow = true;
      p.add(head);
      return p;
    };
    figGrp.add(makePerson(-5.0, -1.1, bodyCols[0], 1.0));
    figGrp.add(makePerson(-6.3, 1.05, bodyCols[1], 1.0));
    figGrp.add(makePerson(-6.8, 1.2, bodyCols[4], 0.68)); // child
    figGrp.add(makePerson(7.3, 1.35, bodyCols[2], 1.02));
    figGrp.add(makePerson(9.2, 1.15, bodyCols[3], 0.98));
    figGrp.add(makePerson(3.8, 3.6, bodyCols[5], 1.0));   // crossing aryk bridge
    this.afterGroups.push({ obj: figGrp, mode: 'fade' });
    this.scene.add(figGrp);
  }

  _buildWindOverlay() {
    // 7 smooth mountain-breeze streamlines (south -Z -> north +Z) cooling from warm amber to crisp cyan!
    const grp = new THREE.Group();
    const xs = [-11, -7.5, -4, -0.5, 3, 6.5, 10.5];
    xs.forEach((x, idx) => {
      const hBase = 3.2 + (idx % 3) * 1.15;
      const pts = [
        new THREE.Vector3(x, hBase + 2.4, -10.5),
        new THREE.Vector3(x + 0.5, hBase + 1.0, -4.5),
        new THREE.Vector3(x - 0.3, hBase - 0.4, 0.8),
        new THREE.Vector3(x + 0.4, hBase + 0.3, 6.5),
        new THREE.Vector3(x, hBase + 0.8, 11.2),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const tGeo = new THREE.TubeGeometry(curve, 36, 0.065, 6, false);

      // Vertex color gradient: warm urban heat (amber) -> cooled canopy air (cyan-mint)
      const count = tGeo.attributes.position.count;
      const colors = new Float32Array(count * 3);
      const cWarm = new THREE.Color(0xf59e0b);
      const cCool = new THREE.Color(0x06d6e6);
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

      const tube = new THREE.Mesh(
        tGeo,
        new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.46 })
      );
      grp.add(tube);

      const pulse = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.92 })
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
      positions[i * 6] = x; positions[i * 6 + 1] = y; positions[i * 6 + 2] = z;
      positions[i * 6 + 3] = x; positions[i * 6 + 4] = y - 0.7; positions[i * 6 + 5] = z;
    }
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const rLines = new THREE.LineSegments(
      rGeo,
      new THREE.LineBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.55 })
    );
    this.rainLines = rLines;
    grp.add(rLines);

    // Blue percolation droplets visibly descending down the front cutaway soil face into the aquifer!
    const dMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 });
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

    // Aquifer fill rises smoothly when AFTER is active (+ extra during Rain!)
    if (this.aquiferWater) {
      const targetScale = 0.22 + ease * (this.rainOn ? 0.78 : 0.44);
      this.aquiferWater.scale.y = targetScale;
      this.aquiferWater.position.y = -1.84 + targetScale * 0.33;
      this.sideAquiferWater.scale.y = targetScale;
      this.sideAquiferWater.position.y = -1.84 + targetScale * 0.33;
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
      morning: {
        bg: 0xe6e0d6, fog: 0xe6e0d6, floor: 0xd9d4c9,
        sunCol: 0xffd1a3, sunInt: 1.95, sunPos: [-24, 15, 16],
        hemiSky: 0xffe9d4, hemiGround: 0x6b6d5e, hemiInt: 0.72,
        rimCol: 0x9ec5e6, rimInt: 0.35, led: 0.08, win: 0.08, pt: 0, exp: 1.04,
      },
      day: {
        bg: 0xdbe8e4, fog: 0xdbe8e4, floor: 0xcfdcd7,
        sunCol: 0xfff5e4, sunInt: 2.38, sunPos: [19, 27, 15],
        hemiSky: 0xf2f8ff, hemiGround: 0x6c7366, hemiInt: 0.8,
        rimCol: 0x9cd2ff, rimInt: 0.45, led: 0.05, win: 0.0, pt: 0, exp: 1.06,
      },
      dusk: {
        bg: 0x16222c, fog: 0x16222c, floor: 0x111b23,
        sunCol: 0xff9b6a, sunInt: 0.65, sunPos: [-26, 7.5, 10],
        hemiSky: 0x456080, hemiGround: 0x1a2622, hemiInt: 0.48,
        rimCol: 0x5c8ad6, rimInt: 0.55, led: 1.9, win: 1.15, pt: 5.5, exp: 0.98,
      },
    };
    const p = presets[tod];
    this.scene.background.setHex(p.bg);
    this.scene.fog.color.setHex(p.fog);
    this.studioFloor.material.color.setHex(p.floor);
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
    this.lampLights.forEach((l) => { l.intensity = p.pt * 0.72; });

    if (!immediate) this._applyMorph(this.morph);
  }

  setMorph(val) {
    this.targetMorph = THREE.MathUtils.clamp(val, 0, 1);
  }

  setWind(on) {
    this.windOn = on;
    this.windGroup.visible = on;
  }

  setRain(on) {
    this.rainOn = on;
    this.rainGroup.visible = on;
    this._applyMorph(this.morph);
  }

  setTOD(tod) {
    this._applyTOD(tod);
  }

  setAutoOrbit(on) {
    this.autoOrbit = on;
    this.controls.autoRotate = on;
    this.controls.autoRotateSpeed = 0.75;
  }

  flyTo(pos, target) {
    this.activeFly = {
      t: 0,
      dur: 0.95,
      fromPos: this.camera.position.clone(),
      toPos: new THREE.Vector3(...pos),
      fromTgt: this.controls.target.clone(),
      toTgt: new THREE.Vector3(...target),
    };
  }

  resetCamera() {
    this.flyTo([22, 14.5, 24], [0.5, 1.8, -0.3]);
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

    // Smooth morph interpolation
    if (Math.abs(this.targetMorph - this.morph) > 0.002) {
      this._applyMorph(this.morph + (this.targetMorph - this.morph) * Math.min(1, dt * 11));
    }

    // Smooth camera fly-to easing
    if (this.activeFly) {
      this.activeFly.t += dt / this.activeFly.dur;
      const u = Math.min(1, this.activeFly.t);
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      this.camera.position.lerpVectors(this.activeFly.fromPos, this.activeFly.toPos, e);
      this.controls.target.lerpVectors(this.activeFly.fromTgt, this.activeFly.toTgt, e);
      if (u >= 1) this.activeFly = null;
    }

    // Gentle tree canopy sway (boosted when Wind overlay is ON)
    const swayBoost = this.windOn ? 2.1 : 1.0;
    this.swayTrees.forEach(({ obj, phase, amp }) => {
      obj.rotation.z = Math.sin(this.elapsed * 1.15 + phase) * amp * swayBoost;
      obj.rotation.x = Math.cos(this.elapsed * 0.85 + phase) * amp * 0.65 * swayBoost;
    });

    // Subtle aryk water shimmer
    if (this.arykWater && this.arykWater.visible) {
      const pos = this.arykWater.geometry.attributes.position;
      const arr = pos.array;
      const waveAmp = this.rainOn ? 0.042 : 0.018;
      for (let i = 0; i < pos.count; i++) {
        const bx = this.arykWaterBase[i * 3];
        const bz = this.arykWaterBase[i * 3 + 2];
        arr[i * 3 + 1] = Math.sin(bx * 0.9 - this.elapsed * (this.rainOn ? 4.4 : 2.1) + bz * 1.6) * waveAmp;
      }
      pos.needsUpdate = true;
    }

    // Animated electric bus smoothly rolling past and stopping right inside frame at «Қалқаман» stop
    if (this.ebus && this.ebus.visible) {
      const cycle = this.elapsed % 20;
      let bx = 7.4;
      if (cycle < 4.5) {
        bx = 7.4; // starts right at stop on initial hero load!
      } else if (cycle < 11.5) {
        const t = (cycle - 4.5) / 7.0;
        bx = 7.4 - Math.pow(t, 1.5) * 28;
      } else if (cycle < 14.0) {
        bx = 22;
      } else {
        const t = (cycle - 14.0) / 6.0;
        bx = 22 - (1 - Math.pow(1 - t, 2.2)) * 14.6;
      }
      this.ebus.position.x = bx;
    }

    // Mist vapor shimmer under smart bus stop canopy
    if (this.mistParticles && this.mistParticles.visible) {
      const mp = this.mistParticles.geometry.attributes.position;
      for (let i = 0; i < mp.count; i++) {
        let my = mp.getY(i) - this.mistVel[i] * dt;
        if (my < 0.75) my = 2.98;
        mp.setY(i, my);
      }
      mp.needsUpdate = true;
    }

    // Mountain breeze pulse spheres
    if (this.windOn) {
      this.windPulses.forEach((wp) => {
        const t = (this.elapsed * 0.34 + wp.offset) % 1;
        wp.curve.getPointAt(t, wp.mesh.position);
      });
    }

    // Rain & underground aquifer percolation drops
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
