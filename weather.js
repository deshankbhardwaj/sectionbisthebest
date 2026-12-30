'use strict';

/* The real weather over campus, from Open-Meteo (free, no key). If it does not answer, the sky stays as it was. */
const PLACE = { lat: 28.47, lon: 77.07 };   // Gurgaon
const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=' + PLACE.lat + '&longitude=' + PLACE.lon + '&current=temperature_2m,apparent_temperature,precipitation,weather_code,cloud_cover&timezone=Asia%2FKolkata';
const ASK_EVERY = 25 * 60000, TOO_OLD = 2 * 3600000;
const COLD = 12, HOT = 34;             // what it feels like, in degrees C

let weather = null;                    // { sky: clear | cloud | fog | rain | storm, heavy, band: cold | mild | hot, temp, feels }

function readWeather(c) {
  const code = Number(c.weather_code), temp = Number(c.temperature_2m), feels = Number(c.apparent_temperature), wet = Number(c.precipitation) || 0, cover = Number(c.cloud_cover) || 0;
  if (![code, temp, feels].every(Number.isFinite) || c.weather_code === null || c.temperature_2m === null) return null;
  const sky = code >= 95 ? 'storm' : (code >= 51 && code <= 67) || (code >= 80 && code <= 82) ? 'rain' : code === 45 || code === 48 ? 'fog' : cover >= 70 ? 'cloud' : 'clear';
  return { sky, heavy: Math.min(1, .3 + wet / 5 + (code >= 95 || code === 65 || code === 82 ? .4 : 0)), band: feels <= COLD ? 'cold' : feels >= HOT ? 'hot' : 'mild', temp, feels };
}

/* The sky takes the weather's colour. app.js calls this for each of its three colours. */
function weatherColour(rgbIn) {
  if (!weather) return rgbIn;
  let [r, g, b] = rgbIn; const grey = .3 * r + .59 * g + .11 * b, m = { clear: [0, 1, 0], cloud: [.38, .92, 0], fog: [.62, .86, 12], rain: [.5, .8, 0], storm: [.55, .6, 0] }[weather.sky];
  [r, g, b] = [r, g, b].map(v => (v + (grey - v) * m[0]) * m[1] + m[2]);
  if (weather.band === 'cold') { r *= .82; g *= .96; b *= 1.07; }
  if (weather.band === 'hot') { const l = .3 * r + .59 * g + .11 * b, q = weather.sky === 'clear' ? .82 : .4; r += (l * 2 - r) * q; g += (l * .88 - g) * q; b += (l * .52 - b) * q; }
  return [r, g, b].map(v => Math.max(0, Math.min(255, v)));
}

const outside = document.querySelector('.outside'), air = document.querySelector('.air'), wet = air.getContext('2d'), panes = [...document.querySelectorAll('.pane')], ice = panes.map(p => p.getContext('2d'));
const area = () => [outside.clientWidth, outside.clientHeight];
function sizeUp(c, most, w, h) { const d = Math.min(most, devicePixelRatio || 1); c.width = Math.round(w * d); c.height = Math.round(h * d); c.getContext('2d').setTransform(d, 0, 0, d, 0, 0); }

/* Rain. The canvas fades in and out, the drops never start or stop in mid-air. */
let drops = [], raining = 0, dryAt = 0, flashAt = 0, wetAt = 0;
function rainFrame(t) {
  const [W, H] = area();
  if (!raining && performance.now() > dryAt) { wet.clearRect(0, 0, W, H); drops = []; return; }
  const dt = Math.min(64, wetAt ? t - wetAt : 16); wetAt = t;
  wet.clearRect(0, 0, W, H); wet.lineCap = 'round';
  for (let far = 0; far < 5; far++) {
    wet.strokeStyle = 'rgba(200,220,255,' + (.15 + far * .065).toFixed(3) + ')'; wet.lineWidth = .8 + far * .2; wet.beginPath();
    for (const d of drops) {
      if (d.far !== far) continue;
      d.y += d.v * dt; d.x += d.v * dt * .16;
      if (d.y > H + 40) { d.y = -40 - Math.random() * 90; d.x = Math.random() * (W + 120) - 120; }
      wet.moveTo(d.x, d.y); wet.lineTo(d.x - d.l * .16, d.y - d.l);
    }
    wet.stroke();
  }
  if (weather && weather.sky === 'storm' && t > flashAt) {
    if (flashAt) document.querySelector('.bolt').animate([0, .1, .2, .24, .2, .16, .2, .22, .19, .15, .11, .08, .05, .03, .01, 0].map(opacity => ({ opacity })), { duration: 1300 });
    flashAt = t + 9000 + Math.random() * 16000;
  }
  requestAnimationFrame(rainFrame);
}
function setRain(on, heavy) {
  on = on && !CALM.matches; if (!!on === !!raining) return;
  raining = on ? 1 : 0; air.classList.toggle('on', !!on);
  if (!on) { dryAt = performance.now() + 2800; return; }
  const still = drops.length > 0, [W, H] = area(); if (still) return;
  sizeUp(air, 1.5, W, H);
  drops = Array.from({ length: Math.min(300, Math.round(W * H / 4300 * (.6 + 1.5 * heavy))) }, () => { const z = Math.random(); return { x: Math.random() * (W + 120) - 120, y: Math.random() * (H + 80) - 40, v: .5 + z * .7, l: 10 + z * 18, far: Math.min(4, Math.floor(z * 5)) }; });
  wetAt = 0; requestAnimationFrame(rainFrame);
}

/* Frost. Ferns grow in from the corners: every branch lengthens a little in every frame, and side branches start as the stem passes them. */
let frost = null;
const shown = async () => { while (!ready()) await pause(100); await pause(500); };
const settled = async () => { do await pause(150); while (!ready() || rising || turning); };
const nextFrame = () => new Promise(ok => requestAnimationFrame(ok));
async function ferns(W, H) {               // worked out one fern per frame, so nothing else has to wait
  const r = seeded('frost' + dayKey(now())), reach = Math.min(W, 520), out = []; let low = 0;
  const grow = (x, y, a, len, depth, at, bend) => {
    if (depth > 2 || len < 4) return;
    const n = [13, 6, 3][depth], s = len / n, pace = [.052, .034, .024][depth];
    for (let i = 0; i < n; i++) {
      const nx = x + Math.cos(a) * s, ny = y + Math.sin(a) * s, long = s / pace;
      out.push({ x, y, nx, ny, at, long, done: 0, low, w: Math.max(.5, 1.7 - depth * .45), o: ((.4 - depth * .05) * (1 - i / n * .72)).toFixed(3) });
      at += long;
      if (i && i < n - 1) for (const side of [1, -1]) if (r() < .88) grow(nx, ny, a + side * (.85 + r() * .25), (len - i * s) * .44, depth + 1, at, 0);
      x = nx; y = ny; a += bend + (r() - .5) * .06;
    }
  };
  for (const [cx, cy, a0] of [[0, 0, .78], [W, 0, 2.36], [0, H, -.78], [W, H, -2.36]]) for (let i = 0; i < 4; i++) {
    low = cy ? 1 : 0; const far = r() * reach * .3, along = r() < .5;
    grow(cx + (along ? (cx ? -far : far) : 0), cy + (along ? 0 : (cy ? -far : far)), a0 + (r() - .5) * .9, reach * (.12 + r() * .15), 0, r() * 700, (r() - .5) * .05);
    await nextFrame();
  }
  await nextFrame();
  return out.sort((p, q) => p.at - q.at);
}
async function setFrost(on) {
  if (on === !!frost) return;
  panes.forEach(p => p.classList.toggle('on', on));
  if (!on) { frost = null; return; }
  const job = frost = {}; await settled(); if (frost !== job) return;
  const [W, H] = area(), all = await ferns(W, H), side = Math.round(Math.min(W, 520) * .62);
  for (const i of [0, 1]) { await nextFrame(); if (frost !== job) return; panes[i].style.height = side + 'px'; sizeUp(panes[i], 2, W, side); if (i) ice[1].translate(0, side - H); }      // one strip at the top, one at the bottom
  const end = Math.max(...all.map(q => q.at + q.long)), draw = (q, p) => { const c = ice[q.low], X = q.nx - q.x, Y = q.ny - q.y; c.strokeStyle = 'rgba(214,234,255,' + q.o + ')'; c.lineWidth = q.w; c.beginPath(); c.moveTo(q.x + X * q.done, q.y + Y * q.done); c.lineTo(q.x + X * p, q.y + Y * p); c.stroke(); q.done = p; };
  if (CALM.matches) { all.forEach(q => draw(q, 1)); return; }
  const LONG = 6500; let spent = 0, last = 0, next = 0, growing = [];
  const step = t => {
    if (frost !== job) return;
    spent += last ? Math.min(64, t - last) : 0; last = t;
    const u = Math.min(1, spent / LONG), at = (end + 1) * (1 - Math.pow(1 - u, 2));      // quick at first, then slower and slower
    while (next < all.length && all[next].at <= at) growing.push(all[next++]);
    growing = growing.filter(q => { const p = Math.min(1, (at - q.at) / q.long); if (p > q.done) draw(q, p); return p < 1; });      // only the new bit of each branch
    if (u < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function showWeather(next) {
  const b = document.body.dataset, was = weather, moved = !was !== !next || (was && (was.sky !== next.sky || was.band !== next.band));
  const recolour = () => { weather = next; skyAt = -1; if (!rising) drawSky(minutesOf(now())); };
  if (!moved || !ready()) recolour(); else if (rising) settled().then(() => fadeSky(recolour, 3200)); else fadeSky(recolour, 3200);
  if (next) { b.sky = next.sky; b.feel = next.band; } else { delete b.sky; delete b.feel; }
  const pours = !!next && (next.sky === 'rain' || next.sky === 'storm');
  if (ready()) setRain(pours, next ? next.heavy : 0); else shown().then(() => setRain(pours, next ? next.heavy : 0));
  setFrost(!!next && next.band === 'cold');
  const temp = $('temp'); if (next) roll(temp, Math.round(next.temp) + '\u00b0'); temp.classList.toggle('on', !!next);
  $('credit').hidden = !next;
}

async function askWeather() {
  const made = params.get('sky') || params.get('feels');
  if (made) {                          // ?sky=rain&feels=8 for trying things out
    const f0 = Number(params.get('feels') || 22), s = params.get('sky') || 'clear';
    return showWeather({ sky: ['clear', 'cloud', 'fog', 'rain', 'storm'].includes(s) ? s : 'clear', heavy: s === 'storm' ? .9 : .5, band: f0 <= COLD ? 'cold' : f0 >= HOT ? 'hot' : 'mild', temp: f0, feels: f0 });
  }
  if (previewAt !== null) return;
  let kept = null; try { kept = JSON.parse(localStorage.getItem('weather')); } catch (e) { /* none */ }
  if (kept && Date.now() - kept.at < ASK_EVERY) return showWeather(kept.weather);
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000);
  try {
    const r = await fetch(WEATHER_URL, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    const w = r.ok ? readWeather((await r.json()).current || {}) : null;
    if (!w) throw new Error('no weather');
    showWeather(w); try { localStorage.setItem('weather', JSON.stringify({ at: Date.now(), weather: w })); } catch (e) { /* private mode */ }
  } catch (e) { showWeather(kept && Date.now() - kept.at < TOO_OLD ? kept.weather : null); }
  clearTimeout(t);
}
askWeather();
setInterval(() => { if (!document.hidden) askWeather(); }, 5 * 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) askWeather(); });
let resized = 0, wide = innerWidth;
addEventListener('resize', () => { clearTimeout(resized); resized = setTimeout(() => {      // turning the phone, not the address bar hiding
  if (Math.abs(innerWidth - wide) < 3) return; wide = innerWidth;
  if (frost) { frost = null; setFrost(true); }
  if (raining) { drops = []; raining = 0; dryAt = 0; setTimeout(() => setRain(true, weather ? weather.heavy : .5), 60); }
}, 250); });
