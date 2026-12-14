const byId = (id) => document.getElementById(id);
const form = byId('settings');
const pointsField = byId('points');
const cityCount = byId('city-count');
const slider = byId('generation');
const map = byId('map');
const map3dContainer = byId('map-3d');
const mapWrap = document.querySelector('.map-wrap');
const chart = byId('chart');
const population = byId('population');
const status = byId('status');
const submitBtn = byId('submit');
const mapTooltip = byId('map-tooltip');
const chartTooltip = byId('chart-tooltip');
const segmented = document.querySelector('.segmented');
const copyBtn = byId('copy-route');
const routeCaption = byId('route-caption');
const debugPhaseText = byId('debug-phase-text');

const demoPoints = [
  [11, 42], [16, 75], [30, 60], [36, 90], [49, 75], [63, 85],
  [81, 70], [88, 42], [76, 19], [49, 15], [60, 41], [30, 22],
];

const decimal = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const shortNum = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const intFmt = new Intl.NumberFormat('ru-RU');
const fitnessFmt = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 4 });
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const SPEED_CONFIG = {
  '0.25': { ms: 1650, slowDebug: true },
  '0.5':  { ms: 930,  slowDebug: true },
  '0.75': { ms: 570,  slowDebug: true },
  '1':    { ms: 320,  slowDebug: false },
  '2':    { ms: 150,  slowDebug: false },
};

let currentSpeedKey = '1';
let result = null;
let displayedPoints = demoPoints.map((p) => [...p]);
let generation = 0;
let individual = 0;
let previewOverride = null; // { label, route, length }
let popFilter = 'unique'; // 'unique' | 'all'
let chartMode = 'length'; // 'length' | 'fitness'
let showArrows2D = true;

let playbackTimer = null;
let phaseTimers = [];

// Map mode & 3D instance
let mapMode = '2d';
let diorama3d = null;
let dioramaLoading = null;

// 2D interaction state
let hoveredCity = -1;
let draggedCity = -1;
let pointerDownPos = null;
let didDrag = false;
let last2dProjection = null;

// Chart interaction state
let chartGeometry = null;
let chartHoverIndex = -1;

// KaTeX Math Rendering Helper
function renderMath(root = document.body) {
  if (typeof window.renderMathInElement === 'function') {
    window.renderMathInElement(root, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false },
      ],
      throwOnError: false,
    });
  }
}

window.addEventListener('load', () => renderMath(document.body));
renderMath(document.body);

// Theory Panel Toggle
const theoryPanel = byId('theory-panel');
const openTheoryBtn = byId('open-theory');
openTheoryBtn.addEventListener('click', () => {
  const nextHidden = !theoryPanel.hidden;
  theoryPanel.hidden = nextHidden;
  openTheoryBtn.classList.toggle('is-open', !nextHidden);
  if (!nextHidden) renderMath(theoryPanel);
});
byId('close-theory').addEventListener('click', () => {
  theoryPanel.hidden = true;
  openTheoryBtn.classList.remove('is-open');
});

// Custom Range Track Fill
function updateRangeVisual(rangeEl) {
  if (!rangeEl) return;
  const min = Number(rangeEl.min) || 0;
  const max = Number(rangeEl.max) || 100;
  const val = Number(rangeEl.value) || 0;
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  rangeEl.style.setProperty('--range-pct', `${Math.max(0, Math.min(100, pct)).toFixed(2)}%`);
}

// Theme Management
function isDarkTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

function getThemeColors() {
  return isDarkTheme()
    ? {
        gridDot: 'rgba(255, 255, 255, 0.08)',
        gridLine: 'rgba(255, 255, 255, 0.07)',
        accent: '#5291ff',
        accentGlow: 'rgba(82, 145, 255, 0.28)',
        accentFill: 'rgba(82, 145, 255, 0.16)',
        preview: '#fbbf24',
        previewGlow: 'rgba(251, 191, 36, 0.26)',
        teal: '#2dd4bf',
        tealFill: 'rgba(45, 212, 191, 0.13)',
        nodeFill: '#1a2230',
        nodeText: '#eef2f8',
        startText: '#081224',
        muted: '#9ba8ba',
      }
    : {
        gridDot: 'rgba(17, 29, 46, 0.09)',
        gridLine: 'rgba(17, 29, 46, 0.075)',
        accent: '#185ee0',
        accentGlow: 'rgba(24, 94, 224, 0.20)',
        accentFill: 'rgba(24, 94, 224, 0.11)',
        preview: '#d97706',
        previewGlow: 'rgba(217, 119, 6, 0.22)',
        teal: '#0d8a7e',
        tealFill: 'rgba(13, 138, 126, 0.10)',
        nodeFill: '#ffffff',
        nodeText: '#111d2e',
        startText: '#ffffff',
        muted: '#4a5c73',
      };
}

function applyTheme(theme) {
  const dark = theme === 'dark';
  if (dark) {
    document.documentElement.setAttribute('data-theme', 'dark');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#0c1017');
  } else {
    document.documentElement.removeAttribute('data-theme');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#f5f7fb');
  }
  try {
    localStorage.setItem('tsp-theme', theme);
  } catch (_) {}
  diorama3d?.setTheme(dark);
  drawMap2D();
  drawChart();
}

const savedTheme = (() => {
  try {
    return localStorage.getItem('tsp-theme');
  } catch (_) {
    return null;
  }
})();
if (savedTheme === 'dark') applyTheme('dark');

byId('theme-toggle').addEventListener('click', () => {
  applyTheme(isDarkTheme() ? 'light' : 'dark');
});

// Sync Range + Number Inputs
function syncPair(numId, rangeId) {
  const num = byId(numId);
  const rng = byId(rangeId);
  updateRangeVisual(rng);
  num.addEventListener('input', () => {
    rng.value = num.value;
    updateRangeVisual(rng);
  });
  rng.addEventListener('input', () => {
    num.value = rng.value;
    updateRangeVisual(rng);
  });
}
syncPair('population-size', 'population-size-range');
syncPair('mutation', 'mutation-range');
syncPair('generations', 'generations-range');
updateRangeVisual(slider);

// Euclidean Route Length Calculation (matches algorithm.py)
function calcRouteLength(route, pts = displayedPoints) {
  if (!route || route.length < 2 || pts.length < route.length) return 0;
  let sum = 0;
  for (let i = 0; i < route.length; i += 1) {
    const a = pts[route[(i - 1 + route.length) % route.length]];
    const b = pts[route[i]];
    if (!a || !b) return 0;
    sum += Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  return sum;
}

// 6 Distinct Deterministic Topologies
function makePreset(name) {
  if (name === 'demo') {
    return demoPoints.map((p) => [...p]);
  }
  if (name === 'circle') {
    const n = 16;
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return [
        Math.round((50 + Math.cos(a) * 38) * 10) / 10,
        Math.round((50 + Math.sin(a) * 38) * 10) / 10,
      ];
    });
  }
  if (name === 'clusters') {
    const centers = [[22, 22], [22, 78], [78, 78], [78, 22]];
    const offsets = [[0, 0], [-8, 5], [7, 6], [-6, -7], [8, -5]];
    const pts = [];
    centers.forEach(([cx, cy]) => {
      offsets.forEach(([ox, oy]) => {
        pts.push([cx + ox, cy + oy]);
      });
    });
    return pts;
  }
  if (name === 'grid') {
    const coords = [18, 39, 61, 82];
    const pts = [];
    coords.forEach((x) => {
      coords.forEach((y) => {
        pts.push([x, y]);
      });
    });
    return pts;
  }
  if (name === 'spiral') {
    const n = 18;
    return Array.from({ length: n }, (_, i) => {
      const angle = 0.4 + i * 0.64;
      const radius = 7 + i * 2.35;
      return [
        Math.round((50 + Math.cos(angle) * radius) * 10) / 10,
        Math.round((50 + Math.sin(angle) * radius) * 10) / 10,
      ];
    });
  }
  if (name === 'doubleRing') {
    const inner = Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2;
      return [
        Math.round((50 + Math.cos(a) * 16) * 10) / 10,
        Math.round((50 + Math.sin(a) * 16) * 10) / 10,
      ];
    });
    const outer = Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
      return [
        Math.round((50 + Math.cos(a) * 40) * 10) / 10,
        Math.round((50 + Math.sin(a) * 40) * 10) / 10,
      ];
    });
    return [...inner, ...outer];
  }
  return demoPoints.map((p) => [...p]);
}

function setPoints(points) {
  pointsField.value = points
    .map((p) => p.map((v) => Math.round(v * 100) / 100).join(', '))
    .join('\n');
  cityCount.value = points.length;
}

function readPoints() {
  const lines = pointsField.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 4 || lines.length > 50) throw new Error('Введите от 4 до 50 городов.');
  const points = lines.map((line, index) => {
    const parts = line.split(/\s*,\s*|\s*;\s*|\s+/).filter((p) => p.length > 0);
    const point = parts.map(Number);
    if (parts.length !== 2 || point.some((value) => !Number.isFinite(value) || Math.abs(value) > 1e6)) {
      throw new Error(`Проверьте координаты в строке ${index + 1}.`);
    }
    return point;
  });
  if (new Set(points.map((point) => point.join(','))).size !== points.length) {
    throw new Error('Координаты городов должны быть уникальными.');
  }
  return points;
}

function generatePoints(count) {
  const keys = new Set();
  while (keys.size < count) {
    const x = 6 + Math.floor(Math.random() * 89);
    const y = 6 + Math.floor(Math.random() * 89);
    keys.add(`${x},${y}`);
  }
  return [...keys].map((pair) => pair.split(',').map(Number));
}

function clearActivePreset() {
  document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('is-active'));
}

byId('preset-buttons').addEventListener('click', (e) => {
  const btn = e.target.closest('.preset-btn');
  if (!btn) return;
  clearActivePreset();
  btn.classList.add('is-active');
  const pts = makePreset(btn.dataset.preset);
  setPoints(pts);
  displayedPoints = pts;
  run();
});

byId('reset-defaults').addEventListener('click', () => {
  clearActivePreset();
  document.querySelector('[data-preset="demo"]')?.classList.add('is-active');
  byId('population-size').value = 36;
  byId('population-size-range').value = 36;
  byId('mutation').value = 20;
  byId('mutation-range').value = 20;
  byId('generations').value = 50;
  byId('generations-range').value = 50;
  byId('seed').value = 26;
  updateRangeVisual(byId('population-size-range'));
  updateRangeVisual(byId('mutation-range'));
  updateRangeVisual(byId('generations-range'));
  displayedPoints = makePreset('demo');
  setPoints(displayedPoints);
  run();
});

byId('random-seed').addEventListener('click', () => {
  byId('seed').value = Math.floor(Math.random() * 100000);
});

// Tooltip Positioning Clamped Inside Container
function showClampedTooltip(tooltipEl, containerEl, x, y, text) {
  tooltipEl.textContent = text;
  tooltipEl.hidden = false;
  const cw = containerEl.clientWidth;
  const ch = containerEl.clientHeight;
  const tw = tooltipEl.offsetWidth || 160;
  const th = tooltipEl.offsetHeight || 30;
  let left = x + 14;
  let top = y - th / 2;
  if (left + tw > cw - 8) left = Math.max(8, x - tw - 14);
  if (top < 8) top = 8;
  if (top + th > ch - 8) top = Math.max(8, ch - th - 8);
  tooltipEl.style.left = `${left}px`;
  tooltipEl.style.top = `${top}px`;
}

// Canvas High-DPI Helper
function surface(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  const scale = window.devicePixelRatio || 1;
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const context = canvas.getContext('2d');
  context.setTransform(scale, 0, 0, scale, 0, 0);
  return { context, width, height };
}

function getNormalizedBounds(points) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    minX, maxX, minY, maxY,
    midX: (minX + maxX) / 2,
    midY: (minY + maxY) / 2,
    spanX: maxX - minX || 1,
    spanY: maxY - minY || 1,
  };
}

function getActiveRouteInfo() {
  if (previewOverride) {
    return {
      route: previewOverride.route,
      length: previewOverride.length,
      caption: `Просмотр: ${previewOverride.label}`,
      isPreview: true,
    };
  }
  const selected = result?.history[generation]?.population[individual];
  if (!selected) {
    return { route: null, length: 0, caption: 'Ожидание запуска', isPreview: false };
  }
  return {
    route: selected.route,
    length: selected.length,
    caption: individual === 0 ? 'Лучший в поколении' : `Маршрут № ${individual + 1}`,
    isPreview: false,
  };
}

function syncDioramaData() {
  if (!diorama3d) return;
  const info = getActiveRouteInfo();
  diorama3d.updateData({
    points: displayedPoints,
    route: info.route,
    isPreview: info.isPreview,
  });
}

async function ensureDiorama3D() {
  if (diorama3d) return diorama3d;
  if (dioramaLoading) return dioramaLoading;

  dioramaLoading = import('/static/scene3d.js')
    .then(({ RouteDiorama3D }) => {
      diorama3d = new RouteDiorama3D(map3dContainer, {
        reducedMotion,
        onHoverCity: (info) => {
          if (!info || mapMode !== '3d') {
            mapTooltip.hidden = true;
            return;
          }
          const [px, py] = info.point;
          const stepSuffix = info.step ? ` · шаг ${info.step}` : '';
          const text = `Город ${info.index + 1} (${shortNum.format(px)}; ${shortNum.format(py)})${stepSuffix}`;
          if (info.screen) {
            showClampedTooltip(mapTooltip, mapWrap, info.screen[0], info.screen[1], text);
          }
        },
      });
      diorama3d.setTheme(isDarkTheme());
      syncDioramaData();
      return diorama3d;
    })
    .catch((err) => {
      console.error('Failed to initialize 3D scene:', err);
      dioramaLoading = null;
      return null;
    });

  return dioramaLoading;
}

// 2D Cartographic Map Rendering
function drawMap2D() {
  if (mapMode !== '2d') return;
  const { context: ctx, width, height } = surface(map);
  if (width <= 2 || height <= 2) return;
  const c = getThemeColors();
  ctx.clearRect(0, 0, width, height);

  // Clean Dot Grid
  ctx.fillStyle = c.gridDot;
  for (let x = 18; x < width; x += 22) {
    for (let y = 18; y < height; y += 22) {
      ctx.beginPath();
      ctx.arc(x, y, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (!displayedPoints.length) return;
  const bounds = getNormalizedBounds(displayedPoints);
  const padding = 38;
  const scale = Math.min((width - padding * 2) / bounds.spanX, (height - padding * 2) / bounds.spanY);
  const cities = displayedPoints.map(([x, y]) => [
    width / 2 + (x - bounds.midX) * scale,
    height / 2 - (y - bounds.midY) * scale,
  ]);
  last2dProjection = { bounds, scale, width, height, cities };

  const { route, isPreview } = getActiveRouteInfo();
  const strokeMain = isPreview ? c.preview : c.accent;
  const glowMain = isPreview ? c.previewGlow : c.accentGlow;

  if (route && route.length > 1) {
    ctx.beginPath();
    route.forEach((city, idx) => {
      if (idx === 0) ctx.moveTo(...cities[city]);
      else ctx.lineTo(...cities[city]);
    });
    ctx.closePath();
    ctx.strokeStyle = strokeMain;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Clean Directional Arrowheads at Segment Midpoints
    if (showArrows2D) {
      ctx.fillStyle = strokeMain;
      for (let i = 0; i < route.length; i += 1) {
        const [x1, y1] = cities[route[i]];
        const [x2, y2] = cities[route[(i + 1) % route.length]];
        const segLen = Math.hypot(x2 - x1, y2 - y1);
        if (segLen < 34) continue;
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const angle = Math.atan2(y2 - y1, x2 - x1);
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(5, 0);
        ctx.lineTo(-4, -3.6);
        ctx.lineTo(-2.5, 0);
        ctx.lineTo(-4, 3.6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  const radius = cities.length > 26 ? 9 : 11.5;
  cities.forEach(([x, y], city) => {
    const isStart = city === route?.[0];
    const isHovered = city === hoveredCity || city === draggedCity;

    if (isHovered || isStart) {
      ctx.beginPath();
      ctx.arc(x, y, radius + 5, 0, Math.PI * 2);
      ctx.fillStyle = glowMain;
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = isStart ? strokeMain : c.nodeFill;
    ctx.fill();
    ctx.lineWidth = isHovered ? 2.4 : 1.8;
    ctx.strokeStyle = strokeMain;
    ctx.stroke();

    ctx.fillStyle = isStart ? c.startText : c.nodeText;
    ctx.font = `600 ${Math.round(radius * 0.92)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(city + 1, x, y + 0.5);
  });
}

// 2D / 3D Mode Switcher
async function setMapMode(mode) {
  mapMode = mode;
  segmented.dataset.mode = mode;
  byId('mode-2d').classList.toggle('is-active', mode === '2d');
  byId('mode-2d').setAttribute('aria-selected', mode === '2d');
  byId('mode-3d').classList.toggle('is-active', mode === '3d');
  byId('mode-3d').setAttribute('aria-selected', mode === '3d');
  mapTooltip.hidden = true;

  byId('toggle-arrows-2d').hidden = mode !== '2d';
  byId('reset-3d').hidden = mode !== '3d';

  if (mode === '3d') {
    map.hidden = true;
    map3dContainer.hidden = false;
    byId('map-interaction-hint').textContent =
      'Левая кнопка мыши — вращение сцены · Правая кнопка — панорама · Колёсико — масштаб';
    const scene = await ensureDiorama3D();
    if (scene && mapMode === '3d') {
      syncDioramaData();
      scene.setActive(true);
    }
  } else {
    diorama3d?.setActive(false);
    map3dContainer.hidden = true;
    map.hidden = false;
    byId('map-interaction-hint').textContent =
      'Клик по пустому месту — добавить город · Перетаскивание — сдвинуть узел · Правый клик по узлу — удалить';
    drawMap2D();
  }
}

byId('mode-2d').addEventListener('click', () => setMapMode('2d'));
byId('mode-3d').addEventListener('click', () => setMapMode('3d'));

byId('toggle-arrows-2d').addEventListener('click', (e) => {
  showArrows2D = !showArrows2D;
  e.currentTarget.classList.toggle('is-active', showArrows2D);
  drawMap2D();
});

byId('reset-3d').addEventListener('click', () => {
  diorama3d?.resetView();
});

// 2D Map Mouse Interactions (Hover, Drag, Click-to-Add, Right-Click-to-Delete)
function canvasCoords(e) {
  const rect = map.getBoundingClientRect();
  return [e.clientX - rect.left, e.clientY - rect.top];
}

function findHitCity2D(mx, my) {
  if (!last2dProjection) return -1;
  const hitR = 14;
  for (let i = last2dProjection.cities.length - 1; i >= 0; i -= 1) {
    const [cx, cy] = last2dProjection.cities[i];
    if (Math.hypot(mx - cx, my - cy) <= hitR) return i;
  }
  return -1;
}

map.addEventListener('pointerdown', (e) => {
  if (mapMode !== '2d' || e.button !== 0) return;
  const [mx, my] = canvasCoords(e);
  const hit = findHitCity2D(mx, my);
  pointerDownPos = [mx, my];
  didDrag = false;
  if (hit !== -1) {
    draggedCity = hit;
    map.setPointerCapture(e.pointerId);
  }
});

map.addEventListener('pointermove', (e) => {
  if (mapMode !== '2d') return;
  const [mx, my] = canvasCoords(e);

  if (draggedCity !== -1 && last2dProjection) {
    if (pointerDownPos && Math.hypot(mx - pointerDownPos[0], my - pointerDownPos[1]) > 3) {
      didDrag = true;
    }
    const { bounds, scale, width, height } = last2dProjection;
    const worldX = bounds.midX + (mx - width / 2) / scale;
    const worldY = bounds.midY - (my - height / 2) / scale;
    displayedPoints[draggedCity] = [
      Math.round(worldX * 10) / 10,
      Math.round(worldY * 10) / 10,
    ];
    setPoints(displayedPoints);
    clearActivePreset();
    const [px, py] = displayedPoints[draggedCity];
    showClampedTooltip(mapTooltip, mapWrap, mx, my, `Город ${draggedCity + 1} (${shortNum.format(px)}; ${shortNum.format(py)})`);
    drawMap2D();
    return;
  }

  const hit = findHitCity2D(mx, my);
  if (hit !== hoveredCity) {
    hoveredCity = hit;
    drawMap2D();
  }
  map.style.cursor = hit !== -1 ? 'grab' : 'crosshair';
  if (hit !== -1) {
    const [px, py] = displayedPoints[hit];
    const { route } = getActiveRouteInfo();
    const step = route ? route.indexOf(hit) + 1 : 0;
    const stepText = step > 0 ? ` · шаг ${step}` : '';
    showClampedTooltip(mapTooltip, mapWrap, mx, my, `Город ${hit + 1} (${shortNum.format(px)}; ${shortNum.format(py)})${stepText}`);
  } else {
    mapTooltip.hidden = true;
  }
});

map.addEventListener('pointerup', (e) => {
  if (mapMode !== '2d' || e.button !== 0) return;
  const [mx, my] = canvasCoords(e);
  if (draggedCity !== -1) {
    const moved = didDrag;
    draggedCity = -1;
    if (moved) run();
    return;
  }

  if (pointerDownPos && Math.hypot(mx - pointerDownPos[0], my - pointerDownPos[1]) < 4 && last2dProjection) {
    if (displayedPoints.length >= 50) {
      status.classList.add('error');
      status.textContent = 'Достигнут максимум: 50 городов.';
      return;
    }
    const { bounds, scale, width, height } = last2dProjection;
    const worldX = Math.round((bounds.midX + (mx - width / 2) / scale) * 10) / 10;
    const worldY = Math.round((bounds.midY - (my - height / 2) / scale) * 10) / 10;
    const key = `${worldX},${worldY}`;
    if (!new Set(displayedPoints.map((p) => p.join(','))).has(key)) {
      displayedPoints.push([worldX, worldY]);
      setPoints(displayedPoints);
      clearActivePreset();
      run();
    }
  }
  pointerDownPos = null;
});

map.addEventListener('contextmenu', (e) => {
  if (mapMode !== '2d') return;
  const [mx, my] = canvasCoords(e);
  const hit = findHitCity2D(mx, my);
  if (hit === -1) return;
  e.preventDefault();
  if (displayedPoints.length <= 4) {
    status.classList.add('error');
    status.textContent = 'Для скрещивания нужно минимум 4 города.';
    return;
  }
  displayedPoints.splice(hit, 1);
  hoveredCity = -1;
  mapTooltip.hidden = true;
  setPoints(displayedPoints);
  clearActivePreset();
  run();
});

map.addEventListener('pointerleave', () => {
  if (hoveredCity !== -1) {
    hoveredCity = -1;
    drawMap2D();
  }
  mapTooltip.hidden = true;
});

// Dual-Mode Convergence Chart (Length L vs Fitness 1/L)
function frameMeanLength(frame) {
  if (!frame.population.length) return frame.best_length;
  const total = frame.population.reduce((acc, item) => acc + item.length, 0);
  return total / frame.population.length;
}

function drawChart() {
  const { context: ctx, width, height } = surface(chart);
  const c = getThemeColors();
  ctx.clearRect(0, 0, width, height);
  if (!result) return;

  const left = width < 420 ? 68 : 84;
  const right = width - 20;
  const top = 16;
  const bottom = height - 30;
  const frames = result.history;

  const isLen = chartMode === 'length';
  const bestSeries = frames.map((f) => (isLen ? f.best_length : f.best_fitness));
  const meanSeries = frames.map((f) => (isLen ? frameMeanLength(f) : f.mean_fitness));

  const values = [...bestSeries, ...meanSeries];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const spread = max - min || max * 0.1 || 1;
  const low = Math.max(0, min - spread * 0.14);
  const high = max + spread * 0.14;
  const denom = Math.max(1, frames.length - 1);
  const x = (index) => left + (index / denom) * (right - left);
  const y = (value) => bottom - ((value - low) / (high - low)) * (bottom - top);

  ctx.font = '11px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = c.muted;
  ctx.strokeStyle = c.gridLine;
  ctx.lineWidth = 1;

  for (let tick = 0; tick <= 4; tick += 1) {
    const value = low + ((high - low) * tick) / 4;
    const yPos = y(value);
    ctx.beginPath();
    ctx.moveTo(left, yPos);
    ctx.lineTo(right, yPos);
    ctx.stroke();
    let label;
    if (isLen) {
      label = shortNum.format(value);
    } else {
      label = value >= 1e6 || (value > 0 && value < 1e-5) ? value.toExponential(2) : fitnessFmt.format(value);
    }
    ctx.fillText(label, left - 10, yPos);
  }

  ctx.textAlign = 'center';
  const ticks = Math.min(width < 420 ? 4 : 6, Math.max(1, frames.length - 1));
  for (let tick = 0; tick <= ticks; tick += 1) {
    const idx = Math.round(((frames.length - 1) * tick) / ticks);
    ctx.fillText(idx, x(idx), bottom + 15);
  }

  const curves = [
    { data: meanSeries, stroke: c.teal, fill: c.tealFill },
    { data: bestSeries, stroke: c.accent, fill: c.accentFill },
  ];

  curves.forEach(({ data, stroke, fill }) => {
    ctx.beginPath();
    data.forEach((val, idx) => {
      if (idx === 0) ctx.moveTo(x(idx), y(val));
      else ctx.lineTo(x(idx), y(val));
    });
    ctx.lineTo(x(data.length - 1), bottom);
    ctx.lineTo(x(0), bottom);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.beginPath();
    data.forEach((val, idx) => {
      if (idx === 0) ctx.moveTo(x(idx), y(val));
      else ctx.lineTo(x(idx), y(val));
    });
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  });

  // Active Generation Vertical Line & Point
  const gx = x(generation);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(gx, top);
  ctx.lineTo(gx, bottom);
  ctx.lineWidth = 1.25;
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = c.muted;
  ctx.stroke();
  ctx.restore();

  if (bestSeries[generation] !== undefined) {
    const dotY = y(bestSeries[generation]);
    ctx.beginPath();
    ctx.arc(gx, dotY, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = c.accent;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = c.nodeFill;
    ctx.stroke();
  }

  if (chartHoverIndex >= 0 && chartHoverIndex < frames.length) {
    const hx = x(chartHoverIndex);
    ctx.beginPath();
    ctx.moveTo(hx, top);
    ctx.lineTo(hx, bottom);
    ctx.lineWidth = 1;
    ctx.strokeStyle = c.accent;
    ctx.stroke();
  }

  chartGeometry = { left, right, frames, bestSeries, meanSeries };
}

byId('chart-mode-bar').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-chart-mode]');
  if (!btn) return;
  chartMode = btn.dataset.chartMode;
  document.querySelectorAll('[data-chart-mode]').forEach((b) => {
    b.classList.toggle('is-active', b === btn);
  });
  drawChart();
});

chart.addEventListener('pointermove', (e) => {
  if (!chartGeometry || !result) return;
  const rect = chart.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;
  const { left, right, frames } = chartGeometry;
  if (mx < left || mx > right) {
    chartHoverIndex = -1;
    chartTooltip.hidden = true;
    drawChart();
    return;
  }
  const ratio = Math.max(0, Math.min(1, (mx - left) / Math.max(1, right - left)));
  const idx = Math.round(ratio * (frames.length - 1));
  chartHoverIndex = idx;
  const f = frames[idx];
  const meanL = frameMeanLength(f);
  const text = `Пок. ${idx} · мин: ${decimal.format(f.best_length)} · сред: ${decimal.format(meanL)}`;
  showClampedTooltip(chartTooltip, chart.parentElement, mx, my, text);
  drawChart();
});

chart.addEventListener('pointerleave', () => {
  chartHoverIndex = -1;
  chartTooltip.hidden = true;
  drawChart();
});

chart.addEventListener('click', () => {
  if (chartHoverIndex >= 0 && result) {
    chooseGeneration(chartHoverIndex);
  }
});

// DOM Helper
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== '') node.textContent = text;
  return node;
}

// Update Active Route Header, Text Bar, and Canvases
function refreshRouteView() {
  const info = getActiveRouteInfo();
  routeCaption.textContent = info.caption;
  routeCaption.classList.toggle('is-preview', info.isPreview);

  if (info.route) {
    byId('route-text').textContent =
      `${[...info.route, info.route[0]].map((c) => c + 1).join(' → ')}  ·  L = ${decimal.format(info.length)}`;
    copyBtn.disabled = false;
  } else {
    byId('route-text').textContent = '';
    copyBtn.disabled = true;
  }

  document.querySelectorAll('.chrom-row').forEach((btn) => {
    btn.classList.toggle('is-previewed', previewOverride?.label === btn.dataset.previewLabel);
  });

  document.querySelectorAll('.pop-row').forEach((row) => {
    const rowIdx = Number(row.dataset.popIndex);
    row.setAttribute('aria-pressed', !previewOverride && rowIdx === individual);
  });

  drawMap2D();
  syncDioramaData();
}

function buildChromosomeRow({ label, route, geneClassifier }) {
  const length = calcRouteLength(route);
  const btn = el('button', 'chrom-row');
  btn.type = 'button';
  btn.dataset.previewLabel = label;

  const role = el('span', 'chrom-role', label);
  const strip = el('span', 'genes-scroll');
  route.forEach((city, idx) => {
    const cls = geneClassifier ? geneClassifier(city, idx) : '';
    strip.append(el('span', cls ? `gene ${cls}` : 'gene', String(city + 1)));
  });

  const meta = el('span', 'chrom-meta');
  meta.append(el('span', 'chrom-length', `L = ${decimal.format(length)}`));

  btn.append(role, strip, meta);
  btn.addEventListener('click', () => {
    if (previewOverride && previewOverride.label === label) {
      previewOverride = null;
    } else {
      previewOverride = { label, route, length };
    }
    refreshRouteView();
  });
  return btn;
}

// Spacious Genetic Operator Breakdown
function showOperations(example) {
  const target = byId('operation');
  if (!example) {
    const step = el('div', 'op-step');
    const head = el('div', 'op-step-head');
    head.append(el('span', 'op-step-title', 'Инициализация · Поколение 0'));
    step.append(
      head,
      el('p', 'op-note', 'Начальная популяция сгенерирована случайными перестановками городов. Перейдите к поколению 1 или запустите воспроизведение, чтобы увидеть работу операторов отбора, скрещивания OX и мутации.')
    );
    target.replaceChildren(step);
    return;
  }

  const [cStart, cEnd] = example.crossover;
  const takenFromP1 = new Set(example.parents[0].slice(cStart, cEnd));

  // Phase 1: Elitism
  const stepElite = el('div', 'op-step');
  stepElite.dataset.phase = '1';
  const headElite = el('div', 'op-step-head');
  headElite.append(
    el('span', 'op-step-title', '1. Элитарный отбор'),
    el('span', 'op-step-desc', 'Лучший маршрут предыдущего поколения переходит без изменений')
  );
  const listElite = el('div', 'chrom-list');
  listElite.append(
    buildChromosomeRow({
      label: 'Элитная особь',
      route: example.elite,
    })
  );
  stepElite.append(headElite, listElite);

  // Phase 2: Tournament & Ordered Crossover (OX)
  const stepCross = el('div', 'op-step');
  stepCross.dataset.phase = '2';
  const headCross = el('div', 'op-step-head');
  headCross.append(
    el('span', 'op-step-title', '2. Турнирный отбор и скрещивание OX'),
    el('span', 'op-step-desc', `Срез позиций ${cStart + 1}…${cEnd} из Родителя 1, остальные города — в порядке Родителя 2`)
  );
  const listCross = el('div', 'chrom-list');
  listCross.append(
    buildChromosomeRow({
      label: 'Родитель 1',
      route: example.parents[0],
      geneClassifier: (_, idx) => (idx >= cStart && idx < cEnd ? 'cross' : ''),
    }),
    buildChromosomeRow({
      label: 'Родитель 2',
      route: example.parents[1],
      geneClassifier: (city) => (takenFromP1.has(city) ? 'dimmed' : 'inherited'),
    }),
    buildChromosomeRow({
      label: 'Потомок OX',
      route: example.child,
      geneClassifier: (_, idx) => (idx >= cStart && idx < cEnd ? 'cross' : 'inherited'),
    })
  );
  stepCross.append(headCross, listCross);

  // Phase 3: Inversion Mutation
  const stepMut = el('div', 'op-step');
  stepMut.dataset.phase = '3';
  const headMut = el('div', 'op-step-head');

  if (example.mutation) {
    const [mStart, mEnd] = example.mutation;
    const beforeLen = calcRouteLength(example.child);
    const afterLen = calcRouteLength(example.offspring);
    const diff = afterLen - beforeLen;
    const diffText = diff < -1e-6
      ? `путь короче на ${decimal.format(Math.abs(diff))}`
      : diff > 1e-6
        ? `длина изменилась на +${decimal.format(diff)}`
        : 'длина не изменилась';

    headMut.append(
      el('span', 'op-step-title', '3. Инверсионная мутация'),
      el('span', 'op-step-desc', `Разворот участка позиций ${mStart + 1}…${mEnd} · ${diffText}`)
    );
    const listMut = el('div', 'chrom-list');
    listMut.append(
      buildChromosomeRow({
        label: 'После мутации',
        route: example.offspring,
        geneClassifier: (_, idx) => (idx >= mStart && idx < mEnd ? 'mutated' : ''),
      })
    );
    stepMut.append(headMut, listMut);
  } else {
    headMut.append(
      el('span', 'op-step-title', '3. Инверсионная мутация'),
      el('span', 'op-step-desc', 'Мутация не применена')
    );
    stepMut.append(
      headMut,
      el('p', 'op-note', 'Случайное значение превысило вероятность мутации — хромосома перешла в следующее поколение без изменений.')
    );
  }

  target.replaceChildren(stepElite, stepCross, stepMut);
}

// Clean Airy Population Table
function renderPopulationList(frame) {
  const bestLen = frame.best_length;

  // Group unique routes while remembering their top rank & copy count
  const groups = [];
  const seenMap = new Map();
  frame.population.forEach((item, idx) => {
    const key = item.route.join(',');
    if (!seenMap.has(key)) {
      const entry = { item, firstIndex: idx, count: 1 };
      seenMap.set(key, entry);
      groups.push(entry);
    } else {
      seenMap.get(key).count += 1;
    }
  });

  byId('population-count').textContent =
    `Всего особей: ${frame.population.length} · Уникальных маршрутов: ${groups.length}`;

  const rowsData = popFilter === 'unique'
    ? groups
    : frame.population.map((item, idx) => ({ item, firstIndex: idx, count: 1 }));

  population.replaceChildren(...rowsData.map(({ item, firstIndex, count }) => {
    const row = el('button', 'pop-row');
    row.type = 'button';
    row.dataset.popIndex = String(firstIndex);
    row.setAttribute('aria-pressed', !previewOverride && firstIndex === individual);

    const rankCell = el('span', 'pop-rank-cell');
    rankCell.append(el('span', '', `#${firstIndex + 1}`));
    if (firstIndex === 0) {
      rankCell.append(el('span', 'pop-badge', 'Лучший'));
    }
    if (popFilter === 'unique' && count > 1) {
      rankCell.append(el('span', 'pop-badge copies', `×${count}`));
    }

    const routeStr = item.route.map((c) => c + 1).join(' → ');
    const routeCell = el('span', 'pop-route-cell', routeStr);

    const delta = item.length - bestLen;
    const deltaText = delta < 1e-6 ? '0,00' : `+${decimal.format(delta)}`;
    const deltaCell = el('span', 'pop-delta-cell', deltaText);

    const lenCell = el('span', 'pop-length-cell', decimal.format(item.length));

    row.append(rankCell, routeCell, deltaCell, lenCell);
    row.addEventListener('click', () => {
      previewOverride = null;
      individual = firstIndex;
      refreshRouteView();
    });
    return row;
  }));
}

byId('pop-filter-bar').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-pop-filter]');
  if (!btn) return;
  popFilter = btn.dataset.popFilter;
  document.querySelectorAll('[data-pop-filter]').forEach((b) => {
    b.classList.toggle('is-active', b === btn);
  });
  if (result) renderPopulationList(result.history[generation]);
});

function setHighlightedPhase(phaseNum, labelText = '') {
  document.querySelectorAll('.op-step').forEach((step) => {
    step.classList.toggle('is-phase-active', String(phaseNum) === step.dataset.phase);
  });
  if (labelText) {
    debugPhaseText.textContent = labelText;
    debugPhaseText.hidden = false;
  } else {
    debugPhaseText.hidden = true;
  }
}

function clearPhaseTimers() {
  phaseTimers.forEach((id) => clearTimeout(id));
  phaseTimers = [];
}

function showGeneration(index) {
  generation = index;
  individual = 0;
  previewOverride = null;
  const frame = result.history[index];
  const last = result.history.length - 1;

  slider.value = index;
  updateRangeVisual(slider);
  byId('generation-label').textContent = `Поколение ${index} из ${last}`;
  byId('first-gen').disabled = index === 0;
  byId('prev').disabled = index === 0;
  byId('next').disabled = index === last;
  byId('last-gen').disabled = index === last;

  // Update Generation Slice Telemetry Card
  const meanL = frameMeanLength(frame);
  byId('gen-best-length').textContent = decimal.format(frame.best_length);
  byId('gen-spread-sub').textContent = `Средняя: ${decimal.format(meanL)}`;

  renderPopulationList(frame);
  population.scrollTop = 0;
  showOperations(frame.example);
  refreshRouteView();
  drawChart();
}

// Smooth Metric Number Counter
function tweenMetric(targetEl, targetValue, formatter, suffix = '') {
  if (reducedMotion) {
    targetEl.textContent = `${formatter.format(targetValue)}${suffix}`;
    return;
  }
  const start = performance.now();
  const duration = 380;
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    targetEl.textContent = `${formatter.format(targetValue * eased)}${suffix}`;
    if (t < 1) requestAnimationFrame(step);
    else targetEl.textContent = `${formatter.format(targetValue)}${suffix}`;
  };
  requestAnimationFrame(step);
}

// Slow-Motion Debugger & Playback Engine
function stopPlayback() {
  clearInterval(playbackTimer);
  playbackTimer = null;
  clearPhaseTimers();
  setHighlightedPhase(0, '');
  const playBtn = byId('play');
  playBtn.classList.remove('is-playing');
  playBtn.querySelector('.play-text').textContent = 'Воспроизвести';
}

function scheduleSlowSubPhases(intervalMs) {
  clearPhaseTimers();
  const cfg = SPEED_CONFIG[currentSpeedKey];
  if (!cfg.slowDebug || generation === 0) {
    setHighlightedPhase(0, cfg.slowDebug ? `Шаг ${currentSpeedKey}× · Инициализация` : '');
    return;
  }
  const stepMs = Math.floor(intervalMs / 3);
  setHighlightedPhase(1, `Шаг ${currentSpeedKey}× · 1/3 Элитарный отбор`);
  phaseTimers.push(
    setTimeout(() => {
      setHighlightedPhase(2, `Шаг ${currentSpeedKey}× · 2/3 Скрещивание OX`);
    }, stepMs),
    setTimeout(() => {
      setHighlightedPhase(3, `Шаг ${currentSpeedKey}× · 3/3 Мутация`);
    }, stepMs * 2)
  );
}

function startPlayback() {
  if (!result) return;
  const last = result.history.length - 1;
  if (generation === last) showGeneration(0);

  const playBtn = byId('play');
  playBtn.classList.add('is-playing');
  playBtn.querySelector('.play-text').textContent = 'Пауза';

  clearInterval(playbackTimer);
  const { ms } = SPEED_CONFIG[currentSpeedKey];
  scheduleSlowSubPhases(ms);

  playbackTimer = setInterval(() => {
    const nextGen = generation + 1;
    showGeneration(nextGen);
    if (nextGen >= last) {
      stopPlayback();
    } else {
      scheduleSlowSubPhases(ms);
    }
  }, ms);
}

byId('speed-bar').addEventListener('click', (e) => {
  const pill = e.target.closest('[data-speed]');
  if (!pill) return;
  currentSpeedKey = pill.dataset.speed;
  document.querySelectorAll('.speed-pill').forEach((b) => {
    b.classList.toggle('is-active', b === pill);
  });
  if (playbackTimer) startPlayback();
});

// Run Genetic Algorithm via FastAPI
async function run(event) {
  event?.preventDefault();
  if (submitBtn.disabled) return;
  stopPlayback();
  submitBtn.disabled = true;
  submitBtn.classList.add('is-loading');
  submitBtn.querySelector('.btn-label').textContent = 'Расчёт…';
  status.classList.remove('error');
  status.textContent = 'Алгоритм выполняется…';

  try {
    const points = readPoints();
    const popSize = byId('population-size').valueAsNumber;
    const genCount = byId('generations').valueAsNumber;

    const response = await fetch('/api/solve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        points,
        population_size: popSize,
        mutation_rate: byId('mutation').valueAsNumber / 100,
        generations: genCount,
        seed: byId('seed').valueAsNumber,
      }),
    });

    if (!response.ok) {
      if (response.status === 422) {
        const { detail } = await response.json();
        const message = detail?.find?.((issue) => issue.ctx?.error)?.msg;
        if (message) throw new Error(message.replace(/^Value error, /, ''));
        throw new Error('Проверьте параметры запуска и координаты.');
      }
      throw new Error(`Сервер вернул код ${response.status}.`);
    }

    result = await response.json();
    displayedPoints = points;
    const initialLength = result.history[0].best_length;
    const pct = Math.max(0, 100 * (1 - result.best_length / initialLength));
    const totalEvaluations = (genCount + 1) * popSize;

    tweenMetric(byId('best-length'), result.best_length, decimal);
    tweenMetric(byId('improvement'), pct, decimal, '%');
    tweenMetric(byId('elapsed'), result.elapsed_ms, decimal, ' мс');

    byId('initial-length-sub').textContent = `В пок. 0: ${decimal.format(initialLength)}`;
    byId('improvement-bar').style.width = `${Math.min(100, Math.round(pct))}%`;
    byId('gen-summary-sub').textContent = `${intFmt.format(totalEvaluations)} оценок маршрута`;

    slider.max = result.history.length - 1;
    slider.disabled = false;
    byId('play').disabled = false;
    stopPlayback();
    showGeneration(result.history.length - 1);
    status.textContent = 'Расчёт завершён.';
  } catch (error) {
    status.classList.add('error');
    status.textContent = error.message;
  } finally {
    submitBtn.disabled = false;
    submitBtn.classList.remove('is-loading');
    submitBtn.querySelector('.btn-label').textContent = 'Запустить алгоритм';
  }
}

function chooseGeneration(index) {
  stopPlayback();
  showGeneration(index);
}

// Copy Route Micro-interaction
let copyTimer;
copyBtn.addEventListener('click', async () => {
  const text = byId('route-text').textContent;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch (_) {}
  copyBtn.classList.add('is-copied');
  copyBtn.querySelector('.copy-label').textContent = 'Скопировано';
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copyBtn.classList.remove('is-copied');
    copyBtn.querySelector('.copy-label').textContent = 'Копировать';
  }, 1800);
});

byId('generate').addEventListener('click', () => {
  if (cityCount.reportValidity()) {
    clearActivePreset();
    const pts = generatePoints(cityCount.valueAsNumber);
    setPoints(pts);
    displayedPoints = pts;
    run();
  }
});

pointsField.addEventListener('input', () => {
  clearActivePreset();
  cityCount.value = pointsField.value.split(/\r?\n/).filter((line) => line.trim()).length;
});

form.addEventListener('submit', run);
slider.addEventListener('input', () => chooseGeneration(slider.valueAsNumber));
byId('first-gen').addEventListener('click', () => chooseGeneration(0));
byId('prev').addEventListener('click', () => chooseGeneration(Math.max(0, generation - 1)));
byId('next').addEventListener('click', () => chooseGeneration(Math.min(result.history.length - 1, generation + 1)));
byId('last-gen').addEventListener('click', () => chooseGeneration(result.history.length - 1));
byId('play').addEventListener('click', () => {
  if (playbackTimer) stopPlayback();
  else startPlayback();
});

// Keyboard Shortcuts
document.addEventListener('keydown', (e) => {
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (result) {
      if (playbackTimer) stopPlayback();
      else startPlayback();
    }
  } else if (e.code === 'ArrowLeft' && result && generation > 0) {
    e.preventDefault();
    chooseGeneration(generation - 1);
  } else if (e.code === 'ArrowRight' && result && generation < result.history.length - 1) {
    e.preventDefault();
    chooseGeneration(generation + 1);
  } else if (e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') {
    e.preventDefault();
    run();
  }
});

const resize = new ResizeObserver(() => {
  drawMap2D();
  drawChart();
});
resize.observe(map);
resize.observe(chart);

setPoints(demoPoints);
run();
