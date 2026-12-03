'use strict';

const byId = (id) => document.getElementById(id);
const form = byId('settings');
const pointsField = byId('points');
const cityCount = byId('city-count');
const slider = byId('generation');
const map = byId('map');
const chart = byId('chart');
const population = byId('population');
const status = byId('status');
const demoPoints = [[11, 42], [16, 75], [30, 60], [36, 90], [49, 75], [63, 85],
  [81, 70], [88, 42], [76, 19], [49, 15], [60, 41], [30, 22]];
const decimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const fitness = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 4 });

let result;
let displayedPoints = demoPoints;
let generation = 0;
let individual = 0;
let timer;

function setPoints(points) {
  pointsField.value = points.map((point) => point.join(', ')).join('\n');
  cityCount.value = points.length;
}

function readPoints() {
  const lines = pointsField.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 4 || lines.length > 50) throw new Error('Введите от 4 до 50 городов.');
  const points = lines.map((line, index) => {
    const parts = line.split(/\s*,\s*|\s*;\s*|\s+/);
    const point = parts.map(Number);
    if (parts.length !== 2 || parts.some((part) => !part) ||
        point.some((value) => !Number.isFinite(value) || Math.abs(value) > 1e6)) {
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
    const x = 5 + Math.floor(Math.random() * 91);
    const y = 5 + Math.floor(Math.random() * 91);
    keys.add(`${x},${y}`);
  }
  return [...keys].map((pair) => pair.split(',').map(Number));
}

function surface(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  context.scale(scale, scale);
  return { context, width, height };
}

function drawMap() {
  const { context: ctx, width, height } = surface(map);
  const xs = displayedPoints.map(([x]) => x);
  const ys = displayedPoints.map(([, y]) => y);
  const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);
  const padding = 28;
  const scale = Math.min((width - padding * 2) / spanX, (height - padding * 2) / spanY);
  const cities = displayedPoints.map(([x, y]) => [
    width / 2 + (x - midX) * scale, height / 2 - (y - midY) * scale,
  ]);

  ctx.fillStyle = '#d1dfed';
  for (let x = 12; x < width; x += 16) {
    for (let y = 12; y < height; y += 16) {
      ctx.fillRect(x, y, 1.4, 1.4);
    }
  }

  const route = result?.history[generation].population[individual].route;
  if (route) {
    ctx.beginPath();
    route.forEach((city, index) => {
      if (index === 0) ctx.moveTo(...cities[city]);
      else ctx.lineTo(...cities[city]);
    });
    ctx.closePath();
    ctx.strokeStyle = '#2775e2';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  const radius = cities.length > 24 ? 7 : 10;
  cities.forEach(([x, y], city) => {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = city === route?.[0] ? '#175cd3' : '#fff';
    ctx.fill();
    ctx.lineWidth = 1.7;
    ctx.strokeStyle = '#175cd3';
    ctx.stroke();
    ctx.fillStyle = city === route?.[0] ? '#fff' : '#163d70';
    ctx.font = `700 ${radius + 1}px system-ui`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(city + 1, x, y);
  });
}

function drawChart() {
  const { context: ctx, width, height } = surface(chart);
  if (!result) return;

  const left = width < 400 ? 72 : 87;
  const right = width - 18;
  const top = 14;
  const bottom = height - 31;
  const frames = result.history;
  const values = frames.flatMap((frame) => [frame.best_fitness, frame.mean_fitness]);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const spread = max - min || max * 0.1;
  const low = Math.max(0, min - spread * 0.12);
  const high = max + spread * 0.12;
  const x = (index) => left + index / (frames.length - 1) * (right - left);
  const y = (value) => bottom - (value - low) / (high - low) * (bottom - top);

  ctx.font = '12px system-ui';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#52657c';
  ctx.strokeStyle = '#dce5ef';
  for (let tick = 0; tick <= 4; tick += 1) {
    const value = low + (high - low) * tick / 4;
    ctx.beginPath();
    ctx.moveTo(left, y(value));
    ctx.lineTo(right, y(value));
    ctx.stroke();
    const label = value >= 1e6 || (value > 0 && value < 1e-5) ? value.toExponential(2) : fitness.format(value);
    ctx.fillText(label, left - 8, y(value));
  }

  ctx.textAlign = 'center';
  const ticks = Math.min(width < 400 ? 3 : 5, frames.length - 1);
  for (let tick = 0; tick <= ticks; tick += 1) {
    const index = Math.round((frames.length - 1) * tick / ticks);
    ctx.fillText(index, x(index), bottom + 12);
  }
  ctx.fillText('Поколение', (left + right) / 2, height - 6);
  for (const [key, color] of [['mean_fitness', '#008477'], ['best_fitness', '#175cd3']]) {
    ctx.beginPath();
    frames.forEach((frame, index) => {
      if (index === 0) ctx.moveTo(x(index), y(frame[key]));
      else ctx.lineTo(x(index), y(frame[key]));
    });
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(x(generation), top);
  ctx.lineTo(x(generation), bottom);
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = '#52657c';
  ctx.stroke();
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = value;
  return node;
}

function sequence(label, route, range, accent) {
  const row = element('div', 'sequence', '');
  row.append(element('span', 'sequence-label', label));
  route.forEach((city, index) => {
    const marked = range && index >= range[0] && index < range[1];
    row.append(element('span', marked ? `gene ${accent}` : 'gene', city + 1));
  });
  return row;
}

function showOperations(example) {
  const target = byId('operation');
  if (!example) {
    target.replaceChildren(element('p', 'hint', 'В поколении 0 маршруты созданы случайно.'));
    return;
  }
  target.replaceChildren(
    element('h3', '', 'Скрещивание по порядку'),
    sequence('Родитель 1', example.parents[0], example.crossover, 'cross'),
    sequence('Родитель 2', example.parents[1]),
    sequence('Потомок', example.child, example.crossover, 'cross'),
    element('h3', '', 'Инверсия участка'),
  );
  if (example.mutation) {
    target.append(sequence('После мутации', example.offspring, example.mutation, 'mutated'));
  } else {
    target.append(element('p', 'hint', 'Для этого потомка мутация не выпала.'));
  }
}

function showSelectedRoute(frame) {
  const selected = frame.population[individual];
  byId('route-caption').textContent = individual === 0 ? 'Лучший в поколении' : `Маршрут № ${individual + 1}`;
  byId('route-text').textContent = `${[...selected.route, selected.route[0]].map((city) => city + 1).join(' → ')} · ${decimal.format(selected.length)}`;
  [...population.children].forEach((row, index) => row.setAttribute('aria-pressed', index === individual));
  drawMap();
}

function showGeneration(index) {
  generation = index;
  individual = 0;
  const frame = result.history[index];
  const last = result.history.length - 1;
  slider.value = index;
  byId('generation-label').textContent = `Поколение ${index} из ${last}`;
  byId('prev').disabled = index === 0;
  byId('next').disabled = index === last;
  byId('population-count').textContent = `${frame.population.length} маршрутов`;
  population.replaceChildren(...frame.population.map((item, rowIndex) => {
    const button = element('button', 'individual', '');
    button.type = 'button';
    button.append(
      element('span', 'individual-route', `${rowIndex + 1}. ${item.route.map((city) => city + 1).join(' · ')}`),
      element('span', 'individual-length', decimal.format(item.length)),
    );
    button.addEventListener('click', () => {
      individual = rowIndex;
      showSelectedRoute(frame);
    });
    return button;
  }));
  population.scrollTop = 0;
  showSelectedRoute(frame);
  showOperations(frame.example);
  drawChart();
}

function stopPlayback() {
  clearInterval(timer);
  timer = undefined;
  byId('play').textContent = 'Воспроизвести';
}

async function run(event) {
  event?.preventDefault();
  const submit = byId('submit');
  if (submit.disabled) return;
  stopPlayback();
  submit.disabled = true;
  status.classList.remove('error');
  status.textContent = 'Алгоритм выполняется…';
  try {
    const points = readPoints();
    const response = await fetch('/api/solve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        points,
        population_size: byId('population-size').valueAsNumber,
        mutation_rate: byId('mutation').valueAsNumber / 100,
        generations: byId('generations').valueAsNumber,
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
    byId('best-length').textContent = decimal.format(result.best_length);
    byId('improvement').textContent = `${decimal.format(100 * (1 - result.best_length / initialLength))}%`;
    byId('elapsed').textContent = `${decimal.format(result.elapsed_ms)} мс`;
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
    submit.disabled = false;
  }
}

function chooseGeneration(index) {
  stopPlayback();
  showGeneration(index);
}

byId('generate').addEventListener('click', () => {
  if (cityCount.reportValidity()) {
    setPoints(generatePoints(cityCount.valueAsNumber));
    status.classList.remove('error');
    status.textContent = 'Города созданы. Запустите алгоритм.';
  }
});
pointsField.addEventListener('input', () => {
  cityCount.value = pointsField.value.split(/\r?\n/).filter((line) => line.trim()).length;
});
form.addEventListener('submit', run);
slider.addEventListener('input', () => chooseGeneration(slider.valueAsNumber));
byId('prev').addEventListener('click', () => chooseGeneration(generation - 1));
byId('next').addEventListener('click', () => chooseGeneration(generation + 1));
byId('play').addEventListener('click', () => {
  if (timer) {
    stopPlayback();
    return;
  }
  const last = result.history.length - 1;
  if (generation === last) showGeneration(0);
  byId('play').textContent = 'Пауза';
  timer = setInterval(() => {
    showGeneration(generation + 1);
    if (generation === last) stopPlayback();
  }, 320);
});

const resize = new ResizeObserver(() => {
  drawMap();
  drawChart();
});
resize.observe(map);
resize.observe(chart);
setPoints(demoPoints);
run();
