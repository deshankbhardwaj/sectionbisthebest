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

const pane = document.querySelector('.pane'), ice = pane.getContext('2d'), air = document.querySelector('.air'), wet = air.getContext('2d');
function sizeUp(c) { const d = Math.min(2, devicePixelRatio || 1); c.width = innerWidth * d; c.height = innerHeight * d; c.getContext('2d').setTransform(d, 0, 0, d, 0, 0); }

/* Rain */
let drops = [], raining = 0, flashAt = 0;
function rainFrame(t) {
  if (!raining) return;
  if (document.hidden) { setTimeout(() => requestAnimationFrame(rainFrame), 500); return; }
  const dt = Math.min(50, t - (rainFrame.last || t)); rainFrame.last = t;
  wet.clearRect(0, 0, innerWidth, innerHeight); wet.lineCap = 'round';
  for (const d of drops) {
    d.y += d.v * dt; d.x += d.v * dt * .16;
    if (d.y > innerHeight + 30) { d.y = -40 - Math.random() * 120; d.x = Math.random() * (innerWidth + 80) - 80; }
    wet.strokeStyle = 'rgba(200,220,255,' + d.a + ')'; wet.lineWidth = d.w; wet.beginPath(); wet.moveTo(d.x, d.y); wet.lineTo(d.x - d.l * .16, d.y - d.l); wet.stroke();
  }
  if (weather && weather.sky === 'storm' && t > flashAt) {
    if (flashAt) document.querySelector('.bolt').animate([{ opacity: 0 }, { opacity: .34, offset: .08 }, { opacity: .05, offset: .2 }, { opacity: .24, offset: .28 }, { opacity: 0 }], { duration: 620 });
    flashAt = t + 9000 + Math.random() * 16000;
  }
  requestAnimationFrame(rainFrame);
}
function setRain(on, heavy) {
  const was = raining; raining = on && !CALM.matches ? 1 : 0;
  if (!raining) { wet.clearRect(0, 0, innerWidth, innerHeight); return; }
  sizeUp(air); const n = Math.round(innerWidth * innerHeight / 4300 * (.6 + 1.5 * heavy));
  drops = Array.from({ length: Math.min(300, n) }, () => { const z = Math.random(); return { x: Math.random() * (innerWidth + 80) - 80, y: Math.random() * innerHeight, v: .55 + z * .75, l: 9 + z * 17, w: .7 + z * .9, a: (.14 + z * .3).toFixed(2) }; });
  if (!was) { rainFrame.last = 0; requestAnimationFrame(rainFrame); }
}

/* Frost: ferns that grow in from the edges once, then stay */
let frosted = false;
function setFrost(on) {
  if (on === frosted) return;
  frosted = on; sizeUp(pane); if (!on) return;
  const r = seeded('frost' + dayKey(now())), W = innerWidth, H = innerHeight, twigs = [], reach = Math.min(W, 520);
  const grow = (x, y, a, len, depth, at) => {
    if (depth > 3 || len < 3) return;
    const steps = depth ? 5 : 11, s = len / steps;
    for (let i = 0; i < steps; i++) {
      const nx = x + Math.cos(a) * s, ny = y + Math.sin(a) * s; twigs.push([x, y, nx, ny, at + i * 55 / (depth + 1), Math.max(.5, 1.7 - depth * .45), (.34 - depth * .06) * (1 - i / steps * .7)]);
      if (i && i < steps - 1) for (const side of [1, -1]) if (r() < .86) grow(nx, ny, a + side * (.85 + r() * .25), (len - i * s) * .42, depth + 1, at + i * 55 / (depth + 1) + 60);
      x = nx; y = ny; a += (r() - .5) * .16;
    }
  };
  for (const [cx, cy, a0] of [[0, 0, .78], [W, 0, 2.36], [0, H, -.78], [W, H, -2.36]]) for (let i = 0; i < 4; i++) { const far = r() * reach * .3, along = r() < .5; grow(cx + (along ? (cx ? -far : far) : 0), cy + (along ? 0 : (cy ? -far : far)), a0 + (r() - .5) * .9, reach * (.1 + r() * .15), 0, r() * 500); }
  const draw = q => { ice.strokeStyle = 'rgba(214,234,255,' + q[6].toFixed(2) + ')'; ice.lineWidth = q[5]; ice.beginPath(); ice.moveTo(q[0], q[1]); ice.lineTo(q[2], q[3]); ice.stroke(); };
  if (CALM.matches) { twigs.forEach(draw); return; }
  twigs.sort((p, q) => p[4] - q[4]); let i = 0, t0 = 0;
  const step = t => { if (!frosted) return; t0 = t0 || t; while (i < twigs.length && twigs[i][4] < (t - t0) * .55) draw(twigs[i++]); if (i < twigs.length) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

function showWeather() {
  const b = document.body.dataset;
  if (weather) { b.sky = weather.sky; b.feel = weather.band; } else { delete b.sky; delete b.feel; }
  setRain(!!weather && (weather.sky === 'rain' || weather.sky === 'storm'), weather ? weather.heavy : 0);
  setFrost(!!weather && weather.band === 'cold');
  put('temp', weather ? Math.round(weather.temp) + '\u00b0' : '');
  $('credit').hidden = !weather;
  skyAt = -1; if (!rising) drawSky(minutesOf(now()));
}

async function askWeather() {
  const made = params.get('sky') || params.get('feels');
  if (made) {                          // ?sky=rain&feels=8 for trying things out
    const f0 = Number(params.get('feels') || 22), s = params.get('sky') || 'clear';
    weather = { sky: ['clear', 'cloud', 'fog', 'rain', 'storm'].includes(s) ? s : 'clear', heavy: s === 'storm' ? .9 : .5, band: f0 <= COLD ? 'cold' : f0 >= HOT ? 'hot' : 'mild', temp: f0, feels: f0 };
    return showWeather();
  }
  if (previewAt !== null) return;
  let kept = null; try { kept = JSON.parse(localStorage.getItem('weather')); } catch (e) { /* none */ }
  if (kept && Date.now() - kept.at < ASK_EVERY) { weather = kept.weather; return showWeather(); }
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000);
  try {
    const r = await fetch(WEATHER_URL, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    const w = r.ok ? readWeather((await r.json()).current || {}) : null;
    if (!w) throw new Error('no weather');
    weather = w; try { localStorage.setItem('weather', JSON.stringify({ at: Date.now(), weather })); } catch (e) { /* private mode */ }
  } catch (e) { weather = kept && Date.now() - kept.at < TOO_OLD ? kept.weather : null; }
  clearTimeout(t); showWeather();
}
askWeather();
setInterval(() => { if (!document.hidden) askWeather(); }, 5 * 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) askWeather(); });
let resized = 0;
addEventListener('resize', () => { clearTimeout(resized); resized = setTimeout(() => { if (pane.clientWidth && Math.abs(pane.width / Math.min(2, devicePixelRatio || 1) - innerWidth) > 2) { if (frosted) { frosted = false; setFrost(true); } if (raining) setRain(true, weather.heavy); } }, 250); });
