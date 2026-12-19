import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function finalizeTex(c, repeatX = 1, repeatY = 1, isColor = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  if (isColor) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Seeded noise helper so textures stay crisp & deterministic
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createAsphaltTexture() {
  const [c, g] = makeCanvas(512, 512);
  const rnd = mulberry(42);
  g.fillStyle = '#363b40';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16000; i++) {
    const v = 42 + Math.floor(rnd() * 34);
    g.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    g.fillRect(rnd() * 512, rnd() * 512, 2, 2);
  }
  // Faint wear streaks
  g.fillStyle = 'rgba(255,255,255,0.03)';
  g.fillRect(0, 120, 512, 70);
  g.fillRect(0, 320, 512, 70);
  // Subtle road lane dashes
  g.fillStyle = 'rgba(235,238,240,0.82)';
  for (let x = 20; x < 512; x += 128) {
    g.fillRect(x, 248, 66, 12);
  }
  return finalizeTex(c, 3, 1);
}

export function createEcoPaverTexture() {
  const [c, g] = makeCanvas(512, 512);
  const rnd = mulberry(77);
  // Lush grass joint base
  g.fillStyle = '#4e7c44';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3200; i++) {
    const green = 105 + Math.floor(rnd() * 48);
    g.fillStyle = `rgb(${55 + Math.floor(rnd() * 25)},${green},${42 + Math.floor(rnd() * 22)})`;
    g.fillRect(rnd() * 512, rnd() * 512, 3, 3);
  }
  // Hexagonal concrete eco-stones
  const r = 34;
  const dx = r * 1.74;
  const dy = r * 1.5;
  for (let row = -1; row < 12; row++) {
    for (let col = -1; col < 10; col++) {
      const cx = col * dx + (row % 2 === 0 ? 0 : dx / 2);
      const cy = row * dy;
      const shade = 208 + Math.floor((rnd() - 0.5) * 20);
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 6 + (k * Math.PI) / 3;
        const px = cx + Math.cos(a) * (r - 6);
        const py = cy + Math.sin(a) * (r - 6);
        if (k === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.fillStyle = `rgb(${shade},${shade - 2},${shade - 8})`;
      g.fill();
      g.strokeStyle = 'rgba(70,82,66,0.22)';
      g.lineWidth = 2;
      g.stroke();
    }
  }
  return finalizeTex(c, 3.2, 2.2);
}

export function createBarrenGroundTexture() {
  const [c, g] = makeCanvas(512, 512);
  const rnd = mulberry(11);
  g.fillStyle = '#8b857c';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12000; i++) {
    const v = 110 + Math.floor(rnd() * 48);
    g.fillStyle = `rgb(${v + 4},${v},${v - 7})`;
    g.fillRect(rnd() * 512, rnd() * 512, 3, 3);
  }
  // Cracks in sun-baked asphalt/dirt
  g.strokeStyle = 'rgba(54,48,44,0.45)';
  g.lineWidth = 2;
  for (let i = 0; i < 14; i++) {
    let x = rnd() * 512;
    let y = rnd() * 512;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rnd() - 0.5) * 65;
      y += (rnd() - 0.5) * 65;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  return finalizeTex(c, 2.6, 1.8);
}

export function createCedarWoodTexture() {
  const [c, g] = makeCanvas(512, 256);
  const rnd = mulberry(91);
  g.fillStyle = '#9e6b43';
  g.fillRect(0, 0, 512, 256);
  const planks = 8;
  const ph = 256 / planks;
  for (let p = 0; p < planks; p++) {
    const y0 = p * ph;
    const tone = (rnd() - 0.5) * 26;
    g.fillStyle = `rgb(${Math.round(162 + tone)},${Math.round(112 + tone * 0.72)},${Math.round(70 + tone * 0.5)})`;
    g.fillRect(0, y0, 512, ph - 2);
    for (let i = 0; i < 160; i++) {
      g.fillStyle = `rgba(74,42,18,${0.06 + rnd() * 0.08})`;
      g.fillRect(0, y0 + rnd() * (ph - 2), 512, 1.4);
    }
    g.fillStyle = '#4f311b';
    g.fillRect(0, y0 + ph - 2, 512, 2);
  }
  return finalizeTex(c, 2, 1);
}

export function createBarkTexture() {
  const [c, g] = makeCanvas(256, 256);
  const rnd = mulberry(33);
  g.fillStyle = '#5a4636';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    const w = 2 + rnd() * 7;
    const x = rnd() * 256;
    const shade = 65 + Math.floor(rnd() * 44);
    g.fillStyle = `rgba(${shade + 12},${shade},${shade - 10},0.55)`;
    g.fillRect(x, rnd() * 256, w, 20 + rnd() * 65);
  }
  return finalizeTex(c, 1, 2);
}

export function createGravelTexture() {
  const [c, g] = makeCanvas(256, 256);
  const rnd = mulberry(123);
  g.fillStyle = '#6c7370';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const r = 3 + rnd() * 8;
    const v = 90 + Math.floor(rnd() * 80);
    g.fillStyle = `rgb(${v},${v - 2 + Math.floor(rnd() * 8)},${v - 6})`;
    g.beginPath();
    g.ellipse(rnd() * 256, rnd() * 256, r, r * (0.6 + rnd() * 0.4), rnd() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  return finalizeTex(c, 4, 1);
}

export function createSoilCutawayTexture() {
  const [c, g] = makeCanvas(512, 256);
  const rnd = mulberry(2026);
  // Layer 1: dark rich topsoil
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#4c3a2b');
  grad.addColorStop(0.24, '#5a4330');
  grad.addColorStop(0.26, '#7b5f42');
  grad.addColorStop(0.56, '#765c41');
  grad.addColorStop(0.58, '#4f5a5d'); // Engineered gravel aquifer zone
  grad.addColorStop(0.84, '#434d52');
  grad.addColorStop(0.86, '#655f57');
  grad.addColorStop(1.0, '#4b4640');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 256);

  // Pebbles & alluvial Almaty boulders inside lower strata
  for (let i = 0; i < 700; i++) {
    const y = rnd() * 256;
    const x = rnd() * 512;
    if (y > 148 && y < 214) {
      const v = 95 + Math.floor(rnd() * 60);
      g.fillStyle = `rgba(${v},${v + 8},${v + 12},0.75)`;
      g.beginPath();
      g.ellipse(x, y, 4 + rnd() * 8, 2.5 + rnd() * 4.5, rnd(), 0, Math.PI * 2);
      g.fill();
    } else {
      const v = 65 + Math.floor(rnd() * 55);
      g.fillStyle = `rgba(${v + 20},${v + 4},${v - 10},0.35)`;
      g.fillRect(x, y, 3 + rnd() * 6, 2 + rnd() * 3);
    }
  }
  // Subtle layer divider lines
  g.fillStyle = 'rgba(255,255,255,0.1)';
  g.fillRect(0, 64, 512, 1.5);
  g.fillRect(0, 146, 512, 2);
  g.fillRect(0, 218, 512, 1.5);
  return finalizeTex(c, 2, 1);
}

export function createBuildingFacadeTexture() {
  const [c, g] = makeCanvas(512, 512);
  const rnd = mulberry(505);
  // Warm modernist Almaty concrete/stucco
  g.fillStyle = '#ddd7cb';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6000; i++) {
    const d = (rnd() - 0.5) * 14;
    g.fillStyle = `rgb(${221 + d},${215 + d},${203 + d})`;
    g.fillRect(rnd() * 512, rnd() * 512, 4, 4);
  }
  // Architectural panel seams
  g.strokeStyle = 'rgba(90,84,74,0.28)';
  g.lineWidth = 3;
  for (let y = 0; y <= 512; y += 128) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke();
  }
  for (let x = 0; x <= 512; x += 128) {
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 512); g.stroke();
  }
  return finalizeTex(c, 1, 1);
}

export function createBusSignTexture() {
  const [c, g] = makeCanvas(512, 128);
  g.fillStyle = '#0c1c18';
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#2dc48d';
  g.lineWidth = 6;
  g.strokeRect(8, 8, 496, 112);
  g.fillStyle = '#2dc48d';
  g.fillRect(26, 26, 98, 76);
  g.fillStyle = '#062018';
  g.font = '800 44px Inter, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('12', 75, 66);
  g.fillStyle = '#d9fff0';
  g.textAlign = 'left';
  g.font = '700 32px Inter, sans-serif';
  g.fillText('САЯЛЫ → АБАЙ', 146, 54);
  g.fillStyle = '#7ce8bc';
  g.font = '600 22px Inter, sans-serif';
  g.fillText('3 мин · электр-автобус', 146, 90);
  return finalizeTex(c, 1, 1);
}

export function createLivingWallTexture() {
  const [c, g] = makeCanvas(512, 512);
  const rnd = mulberry(888);
  g.fillStyle = '#21452d';
  g.fillRect(0, 0, 512, 512);
  // Modular vertical garden cassette pattern
  const palette = ['#2d6a3e', '#3d8b4e', '#4d9b51', '#6bb359', '#1e5032', '#78a85a', '#427f50'];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const bx = col * 128;
      const by = row * 128;
      const base = palette[(row * 3 + col * 5) % palette.length];
      g.fillStyle = base;
      g.fillRect(bx + 3, by + 3, 122, 122);
      // Leaf clusters inside cassette
      for (let i = 0; i < 65; i++) {
        g.fillStyle = palette[Math.floor(rnd() * palette.length)];
        g.beginPath();
        g.ellipse(
          bx + 10 + rnd() * 108,
          by + 10 + rnd() * 108,
          6 + rnd() * 14,
          4 + rnd() * 9,
          rnd() * Math.PI, 0, Math.PI * 2
        );
        g.fill();
      }
      // Thin steel modular frame
      g.strokeStyle = 'rgba(20,30,24,0.55)';
      g.lineWidth = 5;
      g.strokeRect(bx + 2.5, by + 2.5, 123, 123);
    }
  }
  return finalizeTex(c, 1.5, 1.5);
}

export function createSolarPanelTexture() {
  const [c, g] = makeCanvas(512, 256);
  g.fillStyle = '#0e1d36';
  g.fillRect(0, 0, 512, 256);
  const cols = 8;
  const rows = 4;
  const cw = 512 / cols;
  const rh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    for (let cc = 0; cc < cols; cc++) {
      const grad = g.createLinearGradient(cc * cw, r * rh, (cc + 1) * cw, (r + 1) * rh);
      grad.addColorStop(0, '#132a4f');
      grad.addColorStop(1, '#1c4075');
      g.fillStyle = grad;
      g.fillRect(cc * cw + 3, r * rh + 3, cw - 6, rh - 6);
    }
  }
  g.strokeStyle = 'rgba(180,210,255,0.28)';
  g.lineWidth = 1.5;
  for (let x = 0; x <= 512; x += 32) {
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke();
  }
  return finalizeTex(c, 1, 1);
}

export function createSolarRoofLabelTexture() {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = '#3f6c3d';
  g.fillRect(0, 0, 256, 256);
  const rnd = mulberry(999);
  for (let i = 0; i < 600; i++) {
    const col = ['#4a7f42', '#6fa14f', '#89ad54', '#58894c', '#c6b46b'][Math.floor(rnd() * 5)];
    g.fillStyle = col;
    g.beginPath();
    g.arc(rnd() * 256, rnd() * 256, 3 + rnd() * 6, 0, Math.PI * 2);
    g.fill();
  }
  return finalizeTex(c, 2, 1);
}
