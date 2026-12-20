import * as THREE from 'three';

// процедурные канвас текстуры для табличек, крыш и стен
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
  t.anisotropy = 8;
  return t;
}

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

export function createBarrenGroundTexture() {
  const [c, g] = makeCanvas(512, 512);
  const rnd = mulberry(11);
  g.fillStyle = '#8b857c';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12000; i++) {
    const v = 108 + Math.floor(rnd() * 48);
    g.fillStyle = `rgb(${v + 4},${v},${v - 7})`;
    g.fillRect(rnd() * 512, rnd() * 512, 3, 3);
  }
  g.strokeStyle = 'rgba(54,48,44,0.48)';
  g.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    let x = rnd() * 512;
    let y = rnd() * 512;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rnd() - 0.5) * 68;
      y += (rnd() - 0.5) * 68;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  return finalizeTex(c, 2.8, 1.9);
}

export function createBusSignTexture() {
  const [c, g] = makeCanvas(512, 128);
  g.fillStyle = '#141715';
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = 'rgba(239,233,222,0.22)';
  g.lineWidth = 4;
  g.strokeRect(4, 4, 504, 120);
  g.fillStyle = '#1b5e43';
  g.fillRect(22, 24, 96, 80);
  g.fillStyle = '#fdfbf7';
  g.font = '600 44px "IBM Plex Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('12', 70, 66);
  g.fillStyle = '#efe9de';
  g.textAlign = 'left';
  g.font = '600 30px "IBM Plex Sans", sans-serif';
  g.fillText('САЯЛЫ → АБАЙ', 142, 52);
  g.fillStyle = '#9fe0be';
  g.font = '400 22px "IBM Plex Mono", monospace';
  g.fillText('3 мин · электр автобус', 142, 88);
  return finalizeTex(c, 1, 1);
}

export function createBusHeadSignTexture() {
  const [c, g] = makeCanvas(256, 64);
  g.fillStyle = '#101412';
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#9fe0be';
  g.font = '600 32px "IBM Plex Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('12 САЯЛЫ', 128, 34);
  return finalizeTex(c, 1, 1);
}

export function createLivingWallTexture() {
  const [c, g] = makeCanvas(512, 512);
  const rnd = mulberry(888);
  g.fillStyle = '#1e3c28';
  g.fillRect(0, 0, 512, 512);
  const palette = ['#2a5e39', '#387444', '#49864c', '#5e9952', '#1d462d', '#6d9454', '#3b6c46'];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const bx = col * 128;
      const by = row * 128;
      const base = palette[(row * 3 + col * 5) % palette.length];
      g.fillStyle = base;
      g.fillRect(bx + 3, by + 3, 122, 122);
      for (let i = 0; i < 85; i++) {
        g.fillStyle = palette[Math.floor(rnd() * palette.length)];
        g.beginPath();
        g.ellipse(
          bx + 10 + rnd() * 108,
          by + 10 + rnd() * 108,
          5 + rnd() * 13,
          4 + rnd() * 9,
          rnd() * Math.PI,
          0,
          Math.PI * 2
        );
        g.fill();
      }
      g.strokeStyle = 'rgba(20,24,20,0.62)';
      g.lineWidth = 4;
      g.strokeRect(bx + 2, by + 2, 124, 124);
    }
  }
  return finalizeTex(c, 1.5, 1.5);
}

export function createSolarPanelTexture() {
  const [c, g] = makeCanvas(512, 256);
  g.fillStyle = '#121d2d';
  g.fillRect(0, 0, 512, 256);
  const cols = 8;
  const rows = 4;
  const cw = 512 / cols;
  const rh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    for (let cc = 0; cc < cols; cc++) {
      const grad = g.createLinearGradient(cc * cw, r * rh, (cc + 1) * cw, (r + 1) * rh);
      grad.addColorStop(0, '#172940');
      grad.addColorStop(1, '#1e395c');
      g.fillStyle = grad;
      g.fillRect(cc * cw + 3, r * rh + 3, cw - 6, rh - 6);
    }
  }
  g.strokeStyle = 'rgba(205,220,240,0.22)';
  g.lineWidth = 1.5;
  for (let x = 0; x <= 512; x += 32) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, 256);
    g.stroke();
  }
  return finalizeTex(c, 1, 1);
}

export function createSedumRoofTexture() {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = '#3f633b';
  g.fillRect(0, 0, 256, 256);
  const rnd = mulberry(999);
  for (let i = 0; i < 700; i++) {
    const col = ['#4a7443', '#608c4e', '#7b9952', '#527848', '#b5a664'][Math.floor(rnd() * 5)];
    g.fillStyle = col;
    g.beginPath();
    g.arc(rnd() * 256, rnd() * 256, 2.5 + rnd() * 5.5, 0, Math.PI * 2);
    g.fill();
  }
  return finalizeTex(c, 2, 1);
}
