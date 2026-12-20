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

// фасады алматинских домов (панельки, 9-этажки, новые жк, бизнес-башни)
export function createAlmatyFacadeTexture(variant = 'panel5') {
  const [c, g] = makeCanvas(512, 512);
  const rnd = mulberry(variant.length * 137 + variant.charCodeAt(0) * 19);

  if (variant === 'glass20') {
    g.fillStyle = '#536875';
    g.fillRect(0, 0, 512, 512);
    const cols = 8;
    const rows = 16;
    const cw = 512 / cols;
    const rh = 512 / rows;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const shade = 0.8 + rnd() * 0.35;
        const gr = Math.round(92 * shade);
        const gg = Math.round(122 * shade);
        const gb = Math.round(142 * shade);
        g.fillStyle = `rgb(${gr},${gg},${gb})`;
        g.fillRect(col * cw + 3, r * rh + 3, cw - 6, rh - 6);
        g.fillStyle = 'rgba(225,240,248,0.16)';
        g.fillRect(col * cw + 4, r * rh + 4, cw - 8, (rh - 8) * 0.32);
      }
      g.fillStyle = '#38464f';
      g.fillRect(0, r * rh, 512, 4);
    }
    return finalizeTex(c, 1, 1);
  }

  const cfg = {
    panel5: { base: '#c4baa8', alt: '#b8ad9b', seam: '#918777', cols: 6, rows: 5, win: '#2a373e', bal: '#aba292', warm: 0.14 },
    tower9: { base: '#bcae94', alt: '#af9f85', seam: '#8f8168', cols: 6, rows: 9, win: '#27343b', bal: '#d4cab8', warm: 0.18 },
    modern14: { base: '#cfc7b9', alt: '#c2b9aa', seam: '#9e9484', cols: 8, rows: 12, win: '#233037', bal: '#747c80', warm: 0.2 },
  }[variant] || { base: '#c4baa8', alt: '#b8ad9b', seam: '#918777', cols: 6, rows: 5, win: '#2a373e', bal: '#aba292', warm: 0.14 };

  g.fillStyle = cfg.base;
  g.fillRect(0, 0, 512, 512);

  // легкая зернистость штукатурки/бетона
  for (let i = 0; i < 2200; i++) {
    const a = 0.03 + rnd() * 0.04;
    g.fillStyle = rnd() > 0.5 ? `rgba(255,252,245,${a})` : `rgba(80,72,62,${a})`;
    g.fillRect(rnd() * 512, rnd() * 512, 6 + rnd() * 14, 6 + rnd() * 14);
  }

  const cw = 512 / cfg.cols;
  const rh = 512 / cfg.rows;

  // швы панелей
  g.strokeStyle = cfg.seam;
  g.lineWidth = variant === 'modern14' ? 2 : 3;
  for (let r = 0; r <= cfg.rows; r++) {
    g.beginPath();
    g.moveTo(0, r * rh);
    g.lineTo(512, r * rh);
    g.stroke();
  }
  for (let col = 0; col <= cfg.cols; col++) {
    g.beginPath();
    g.moveTo(col * cw, 0);
    g.lineTo(col * cw, 512);
    g.stroke();
  }

  for (let r = 0; r < cfg.rows; r++) {
    for (let col = 0; col < cfg.cols; col++) {
      const x = col * cw;
      const y = r * rh;

      // вертикальная полоса подъезда в 9-этажках
      if (variant === 'tower9' && col === Math.floor(cfg.cols / 2)) {
        g.fillStyle = cfg.alt;
        g.fillRect(x + 2, y + 2, cw - 4, rh - 4);
      }

      const ww = cw * (variant === 'modern14' ? 0.62 : 0.52);
      const wh = rh * (variant === 'modern14' ? 0.58 : 0.50);
      const wx = x + (cw - ww) / 2;
      const wy = y + (rh - wh) / 2 - rh * 0.04;

      // откос и рама
      g.fillStyle = '#3f423e';
      g.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
      g.fillStyle = rnd() < cfg.warm ? '#5a6360' : cfg.win;
      g.fillRect(wx, wy, ww, wh);

      // переплет рамы
      g.fillStyle = '#dcd9d0';
      g.fillRect(wx + ww * 0.48, wy, 2, wh);
      g.fillRect(wx, wy + wh * 0.36, ww, 2);

      // лоджии/балконы на типовых советских домах
      const hasBalcony = (variant === 'panel5' && r < cfg.rows - 1 && (col % 2 === 1))
        || (variant === 'tower9' && (col === 1 || col === 4))
        || (variant === 'modern14' && (col % 3 === 0));
      if (hasBalcony) {
        g.fillStyle = cfg.bal;
        g.fillRect(wx - 6, wy + wh * 0.56, ww + 12, rh * 0.34);
        g.strokeStyle = 'rgba(40,42,38,0.45)';
        g.lineWidth = 2;
        g.strokeRect(wx - 6, wy + wh * 0.56, ww + 12, rh * 0.34);
      }

      // редкие кондеры как в реальной алмате
      if (variant !== 'modern14' && rnd() > 0.78) {
        g.fillStyle = '#e7e5df';
        g.fillRect(wx + ww + 4, wy + wh * 0.62, 10, 7);
        g.fillStyle = '#5c5b57';
        g.fillRect(wx + ww + 6, wy + wh * 0.64, 4, 4);
      }
    }
  }
  return finalizeTex(c, 1, 1);
}

// маска окон для вечера — светятся только случайные квартиры, не стены!
export function createAlmatyWindowEmissiveTexture(variant = 'panel5') {
  const [c, g] = makeCanvas(512, 512);
  g.fillStyle = '#000000';
  g.fillRect(0, 0, 512, 512);
  const rnd = mulberry(variant.length * 419 + variant.charCodeAt(0) * 53);

  if (variant === 'glass20') {
    const cols = 8;
    const rows = 16;
    const cw = 512 / cols;
    const rh = 512 / rows;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        if (rnd() < 0.42) {
          g.fillStyle = rnd() < 0.35 ? '#ffd89e' : '#9ed2f5';
          g.fillRect(col * cw + 5, r * rh + 4, cw - 10, rh - 8);
        }
      }
    }
    return finalizeTex(c, 1, 1);
  }

  const cfg = {
    panel5: { cols: 6, rows: 5, wf: 0.52, hf: 0.50 },
    tower9: { cols: 6, rows: 9, wf: 0.52, hf: 0.50 },
    modern14: { cols: 8, rows: 12, wf: 0.62, hf: 0.58 },
  }[variant] || { cols: 6, rows: 5, wf: 0.52, hf: 0.50 };

  const cw = 512 / cfg.cols;
  const rh = 512 / cfg.rows;
  for (let r = 0; r < cfg.rows; r++) {
    for (let col = 0; col < cfg.cols; col++) {
      if (rnd() > 0.36) continue;
      const x = col * cw;
      const y = r * rh;
      const ww = cw * cfg.wf;
      const wh = rh * cfg.hf;
      const wx = x + (cw - ww) / 2;
      const wy = y + (rh - wh) / 2 - rh * 0.04;
      g.fillStyle = rnd() < 0.25 ? '#ffe7b3' : '#ffbd69';
      g.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
    }
  }
  return finalizeTex(c, 1, 1);
}

// вывески на первом этаже (казахский, без кислотных цветов)
export function createAlmatyShopfrontTexture() {
  const [c, g] = makeCanvas(512, 128);
  g.fillStyle = '#252724';
  g.fillRect(0, 0, 512, 128);
  const items = [
    ['ДҮКЕН', '#1b5e43'],
    ['ДӘРІХАНА', '#2a6f8f'],
    ['КОФЕ', '#5c4b3a'],
    ['НАУБАЙХАНА', '#70583f'],
  ];
  const w = 512 / items.length;
  items.forEach(([label, col], i) => {
    const x = i * w;
    g.fillStyle = col;
    g.fillRect(x + 6, 10, w - 12, 34);
    g.fillStyle = '#f4f0e8';
    g.font = '600 18px "IBM Plex Sans", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, x + w / 2, 28);
    g.fillStyle = '#2a363c';
    g.fillRect(x + 8, 52, w - 16, 66);
    g.strokeStyle = 'rgba(255,244,220,0.22)';
    g.lineWidth = 2;
    g.strokeRect(x + 8, 52, w - 16, 66);
  });
  return finalizeTex(c, 1, 1);
}
