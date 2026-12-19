import { JasylStreetScene } from './scene.js';

const HOTSPOTS = {
  busstop: {
    kicker: '01 · «Қалқаман» модулі',
    title: 'Күн батареялы жасыл аялдама',
    pos: [12.4, 4.4, 8.6],
    target: [8.4, 1.8, 0.8],
    specs: [
      ['Шатыр', '3 күн панелі + седум жамылғысы'],
      ['Салқындату', 'Мүк қабырға + микро-тұман бүрку'],
      ['Қуат', 'LED табло мен түнгі жарық автономды'],
      ['Бағалау құны', '≈ 8,4 млн ₸ / 1 аялдама'],
    ],
    foot: 'Аялдамадағы күн соққысын азайтып, қоғамдық көлік күтуін жайлы етеді',
  },
  park: {
    kicker: '02 · «Саялы» шағын саябағы',
    title: 'Қалта-сквер және эко-төсеніш',
    pos: [-11.8, 6.2, 11.4],
    target: [-5.6, 1.2, -0.6],
    specs: [
      ['Төсеніш', 'Шөп жікті өткізгіш эко-тас'],
      ['Көлеңке', 'Балқарағай пергола + аралас ағаштар'],
      ['Инфрақұрылым', 'Орындық, велотұрақ, инклюзивті жол'],
      ['Бағалау құны', '≈ 24,5 млн ₸ (пилот құрамында)'],
    ],
    foot: 'Бос автотұрақтың орнында 300 м радиустағы тұрғындарға демалыс аймағы ашылады',
  },
  aryk: {
    kicker: '03 · Алматы гидрологиясы',
    title: 'Био-арық және жерасты резервуар',
    pos: [6.8, 3.2, 11.8],
    target: [-1.0, -0.4, 3.6],
    specs: [
      ['Арна', 'Өзен қиыршығы, мүк тас, қырыққұлақ'],
      ['Сіңіру', '12% → 78% (жаңбыр суын ұстау)'],
      ['Өткел', 'Инклюзивті ағаш көпіршелер мен тор'],
      ['Бағалау құны', '≈ 6,2 млн ₸ / 28 м қима'],
    ],
    foot: 'Тау суын асфальттан өткізбей, ағаш тамырына және қиыршық қабатына сіңіреді',
  },
  facade: {
    kicker: '04 · Пассивті салқындату',
    title: 'Вертикалды жасыл фасад',
    pos: [9.2, 7.6, 7.2],
    target: [0.4, 4.8, -4.6],
    specs: [
      ['Құрылым', 'Болат тор + модульдік өсімдік кассетасы'],
      ['Суару', 'Био-арықтан жиналған тамшылатып суару'],
      ['Әсер (модель)', 'Қабырғаның қызуы ~5–7 °C төмендейді'],
      ['Бағалау құны', '≈ 9,4 млн ₸ / 1 қаптама'],
    ],
    foot: 'Оңтүстік бос қабырғаны табиғи термосқа айналдырып, үй ішін ыстықтан қорғайды',
  },
};

const wrap = document.getElementById('canvas-wrap');
const loader = document.getElementById('loader');
const loaderFill = document.getElementById('loader-fill');
const loaderMeta = document.getElementById('loader-meta');
const errorBox = document.getElementById('webgl-error');
const metricTemp = document.getElementById('metric-temp');
const metricWater = document.getElementById('metric-water');
const slider = document.getElementById('morph-slider');
const btnBefore = document.getElementById('btn-before');
const btnAfter = document.getElementById('btn-after');
const btnWind = document.getElementById('btn-wind');
const btnRain = document.getElementById('btn-rain');
const btnOrbit = document.getElementById('btn-orbit');
const btnReset = document.getElementById('btn-reset');
const card = document.getElementById('hotspot-card');
const cardClose = document.getElementById('card-close');
const cardKicker = document.getElementById('card-kicker');
const cardTitle = document.getElementById('card-title');
const cardSpecs = document.getElementById('card-specs');
const cardFoot = document.getElementById('card-foot');

let scene;
try {
  scene = new JasylStreetScene(wrap, {
    onProgress: (ratio, label) => {
      loaderFill.style.width = `${Math.max(8, Math.round(ratio * 100))}%`;
      if (label) loaderMeta.textContent = label;
    },
    onReady: () => {
      loaderFill.style.width = '100%';
      requestAnimationFrame(() => requestAnimationFrame(() => loader.classList.add('done')));
    },
  });
  scene.onMetrics = (temp, water) => {
    metricTemp.textContent = `${temp} °C`;
    metricWater.textContent = `${water}%`;
  };
  scene._applyMorph(1.0);
} catch (err) {
  console.error('WebGL init failed:', err);
  loader.classList.add('done');
  errorBox.hidden = false;
}

function setMorphUI(val) {
  const pct = Math.max(0, Math.min(100, val));
  slider.value = String(pct);
  btnBefore.classList.toggle('active', pct <= 35);
  btnAfter.classList.toggle('active', pct >= 65);
  scene?.setMorph(pct / 100);
}

slider.addEventListener('input', () => setMorphUI(Number(slider.value)));
btnBefore.addEventListener('click', () => setMorphUI(0));
btnAfter.addEventListener('click', () => setMorphUI(100));

function openHotspot(key) {
  const hs = HOTSPOTS[key];
  if (!hs || !scene) return;
  document.querySelectorAll('[data-hotspot]').forEach((b) => {
    b.classList.toggle('active', b.dataset.hotspot === key);
  });
  cardKicker.textContent = hs.kicker;
  cardTitle.textContent = hs.title;
  cardSpecs.innerHTML = hs.specs
    .map(([k, v]) => `<div class="spec-row"><dt class="spec-k">${k}</dt><dd class="spec-v">${v}</dd></div>`)
    .join('');
  cardFoot.textContent = hs.foot;
  card.hidden = false;
  scene.flyTo(hs.pos, hs.target);
}

function closeHotspot() {
  card.hidden = true;
  document.querySelectorAll('[data-hotspot]').forEach((b) => b.classList.remove('active'));
}

document.querySelectorAll('[data-hotspot]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.hotspot;
    if (btn.classList.contains('active')) {
      closeHotspot();
      scene?.resetCamera();
    } else {
      openHotspot(key);
    }
  });
});

cardClose.addEventListener('click', closeHotspot);

btnWind.addEventListener('click', () => {
  const on = btnWind.getAttribute('aria-pressed') !== 'true';
  btnWind.setAttribute('aria-pressed', String(on));
  scene?.setWind(on);
});

btnRain.addEventListener('click', () => {
  const on = btnRain.getAttribute('aria-pressed') !== 'true';
  btnRain.setAttribute('aria-pressed', String(on));
  scene?.setRain(on);
});

document.querySelectorAll('[data-tod]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-tod]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    scene?.setTOD(btn.dataset.tod);
  });
});

btnOrbit.addEventListener('click', () => {
  const on = btnOrbit.getAttribute('aria-pressed') !== 'true';
  btnOrbit.setAttribute('aria-pressed', String(on));
  scene?.setAutoOrbit(on);
});

btnReset.addEventListener('click', () => {
  closeHotspot();
  scene?.resetCamera();
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === '1') openHotspot('busstop');
  else if (e.key === '2') openHotspot('park');
  else if (e.key === '3') openHotspot('aryk');
  else if (e.key === '4') openHotspot('facade');
  else if (e.key.toLowerCase() === 'r') { closeHotspot(); scene?.resetCamera(); }
  else if (e.key === ' ') {
    e.preventDefault();
    btnOrbit.click();
  } else if (e.key.toLowerCase() === 'w') btnWind.click();
  else if (e.key.toLowerCase() === 's') btnRain.click();
  else if (e.key === 'Escape') closeHotspot();
});
