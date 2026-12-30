'use strict';

/* Settings */
const SHEET_ID = '11CkfUNyomw-hIAZfGujbIpXM9W1StsYh4rAmRLa1l-0';
const SHEET_URL = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID;
const SESSIONS_TAB = 100;            // gid of "All sessions"
const COURSES_TAB = 101;             // gid of "Courses and dates"
const REFRESH_MS = 30000;
const DRAWINGS = 'stickers/';          // '' turns the drawn stickers off
const PEOPLE = '/sectionb-stickers/';  // cut-outs of people live in their own repository; '' turns them off
const USUAL_ROOM = 'L-6';
const SLOTS = [[510, 600], [615, 705], [720, 810], [855, 945], [960, 1050]];
const PX_PER_MIN = 1.2;
const CALM = matchMedia('(prefers-reduced-motion: reduce)');
const NAMES = {
  'L&D': 'Learning and Development', 'SM-I': 'Strategic Management I', 'RM': 'Research Methods',
  'OPD': 'Organizational Planning and Design', 'CM': 'Compensation Management',
  'HRIS': 'Human Resource Information System', 'CF': 'Corporate Finance'
};
const TINT = { 'L&D': 'ld', 'SM-I': 'sm', 'RM': 'rm', 'OPD': 'opd', 'CM': 'cm', 'HRIS': 'hris', 'CF': 'cf' };

/* Time: always India time, whatever the device is set to */
const IST = 5.5 * 3600000, DAY = 86400000;
const params = new URLSearchParams(location.search);
const previewAt = (() => {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)$/.exec(params.get('at') || '');
  return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : null;
})();
const startedAt = Date.now();
const now = () => previewAt === null ? Date.now() + IST : previewAt + (Date.now() - startedAt);
const dayKey = ms => new Date(ms).toISOString().slice(0, 10);
const keyMs = key => Date.parse(key + 'T00:00:00Z');
const minutesOf = ms => { const d = new Date(ms); return d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60; };
const mondayOf = key => { const ms = keyMs(key); return dayKey(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY); };
const addDays = (key, n) => dayKey(keyMs(key) + n * DAY);
const fmt = (key, o) => new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: 'UTC' }, o)).format(keyMs(key));
const longDay = key => fmt(key, { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = key => fmt(key, { weekday: 'short', day: 'numeric', month: 'short' });
function clockText(min) {
  const h = Math.floor(min / 60), m = Math.floor(min % 60);
  return (h % 12 || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' AM' : ' PM');
}
function lengthText(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  const n = (x, w) => x + ' ' + w + (x === 1 ? '' : 's');
  if (d) return n(d, 'day') + (h ? ' ' + n(h, 'hour') : '');
  if (h) return h + ' h ' + m + ' min';
  return m + ':' + String(s).padStart(2, '0');
}

/* State */
let sessions = null, edition = '', lastSynced = '', fetchedAt = 0, stale = false, problem = '';
let pickedDay = null, pickedWeek = null, drawn = '';

/* Page helpers. Sheet text only ever goes in through textContent. */
const $ = id => document.getElementById(id);
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  return e;
}
function put(id, text) { const e = $(id); if (e.textContent !== text) e.textContent = text; }
const pause = ms => new Promise(ok => setTimeout(ok, ms));
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10);      // starts and ends at rest

/* Digits roll over, and only the ones that changed. `hold` leaves the text alone when its shape is about to change. */
const shapeOf = t => t.replace(/\d/g, '0');
function roll(e, text, hold, ms) {
  const had = e.dataset.text;
  if (had === text) return;
  if (had === undefined || shapeOf(had) !== shapeOf(text)) {
    if (hold && had !== undefined) return;
    const seen = el('span'); seen.setAttribute('aria-hidden', 'true');
    for (const part of text.split(/(\s+)/)) {
      if (!/\d/.test(part)) { seen.append(part); continue; }
      const word = el('span', 'num'); for (const c of part) { const cell = el('span', 'char'); cell.append(el('span', '', c)); word.append(cell); } seen.append(word);
    }
    e.replaceChildren(el('span', 'sr', text), seen);
  } else {
    const chars = text.split(/\s+/).filter(p => /\d/.test(p)).join('');
    e.firstChild.textContent = text;
    e.querySelectorAll('.char').forEach((cell, i) => {
      const old = cell.lastChild; if (old.textContent === chars[i]) return;
      while (cell.firstChild !== old) cell.firstChild.remove();
      const fresh = el('span', '', chars[i]); cell.append(fresh);
      if (CALM.matches || document.hidden) { old.remove(); return; }
      const how = { duration: ms || 460, easing: 'cubic-bezier(.3,.1,.2,1)' }; old.className = 'was';
      fresh.animate([{ transform: 'translateY(.3em)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }], how);
      old.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-.3em)', opacity: 0 }], { ...how, fill: 'forwards' }).onfinish = () => old.remove();
    });
  }
  e.dataset.text = text;
}

/* Reading the sheet */
function parseDate(c) {
  if (!c) return null;
  const m = /^Date\((\d+),(\d+),(\d+)/.exec(String(c.v));
  if (m) return dayKey(Date.UTC(+m[1], +m[2], +m[3]));
  const t = Date.parse(String(c.f || c.v || '').replace(/^\w+,\s*/, '') + ' UTC');
  return isNaN(t) ? null : dayKey(t);
}
function parseTime(c) {
  if (!c || c.v === null || c.v === undefined || c.v === '') return null;
  if (Array.isArray(c.v)) return c.v[0] * 60 + c.v[1];
  let m = /^Date\(\d+,\d+,\d+,(\d+),(\d+)/.exec(String(c.v));
  if (m) return +m[1] * 60 + +m[2];
  m = /(\d{1,2})[:.](\d\d)\s*([ap])?\.?m?/i.exec(String(c.f || c.v));
  if (!m) return null;
  let h = +m[1];
  if (m[3]) h = h % 12 + (m[3].toLowerCase() === 'p' ? 12 : 0);
  return h * 60 + +m[2];
}
const text = c => !c || c.v === null || c.v === undefined ? '' : String(typeof c.v === 'string' ? c.v : (c.f || c.v)).trim();

function toSessions(table) {
  return table.rows.map(r => {
    const c = r.c || [];
    const s = {
      date: parseDate(c[0]), start: parseTime(c[1]), end: parseTime(c[2]), title: text(c[3]), prof: text(c[4]),
      room: text(c[5]), type: text(c[6]) || 'Class', status: text(c[7]) || 'Scheduled', note: text(c[8])
    };
    if (s.end !== null && s.start !== null && s.end <= s.start) s.end = null;
    s.off = s.status === 'Cancelled' || s.status === 'Moved';
    s.due = s.type === 'Deadline';
    s.timed = s.start !== null && !s.due;
    s.stop = s.timed ? (s.end !== null ? s.end : s.start + 60) : null;
    s.name = s.title + (/^(Quiz|Guest session|Presentation)$/.test(s.type) && !s.title.toLowerCase().includes(s.type.toLowerCase()) ? ' ' + s.type.toLowerCase() : '');
    s.tint = TINT[Object.keys(TINT).find(k => s.title === k || s.title.startsWith(k + ' ')) || ''] || 'other';
    return s;
  }).filter(s => s.date && s.title).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.start === null ? -1 : a.start) - (b.start === null ? -1 : b.start));
}

let jobs = 0;
function viaScript(url) {            // fallback if the browser blocks the direct request
  return new Promise((ok, no) => {
    const cb = 'sheetReply' + (++jobs), tag = document.createElement('script');
    const end = (f, x) => { clearTimeout(t); delete window[cb]; tag.remove(); f(x); };
    const t = setTimeout(() => end(no, new Error('timeout')), 12000);
    window[cb] = r => end(ok, r);
    tag.onerror = () => end(no, new Error('blocked'));
    tag.src = url + '&tqx=responseHandler:' + cb;
    document.head.append(tag);
  });
}
async function query(gid, tq, headers) {
  const url = SHEET_URL + '/gviz/tq?gid=' + gid + '&headers=' + headers + '&tq=' + encodeURIComponent(tq);
  let reply;
  try {
    const r = await fetch(url + '&tqx=out:json', { credentials: 'omit', cache: 'no-store' });
    const body = await r.text();
    reply = JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1));
  } catch (e) {
    reply = await viaScript(url);
  }
  if (reply.status === 'error') throw new Error(reply.errors && reply.errors[0] ? reply.errors[0].reason : 'error');
  return reply.table;
}

let heardBack; const firstData = new Promise(ok => { heardBack = ok; });
function lastCopy() {
  try {
    const old = JSON.parse(localStorage.getItem('sectionB'));
    if (old && old.sessions && old.sessions.length) { ({ sessions, lastSynced, fetchedAt } = old); edition = JSON.stringify(sessions); }
  } catch (e) { /* nothing saved */ }
}
let loading = false;
async function load() {
  if (loading) return;
  loading = true;
  try {
    const [a, b] = await Promise.all([
      query(SESSIONS_TAB, 'select A,B,C,D,E,F,G,H,I where A is not null', 1),
      query(COURSES_TAB, 'select A,B limit 13', 0).catch(() => null)
    ]);
    const list = toSessions(a);
    if (!list.length) throw new Error('empty');
    sessions = list;
    if (b) for (const r of b.rows) {
      const k = text(r.c[0]), v = text(r.c[1]);
      if (/^last synced$/i.test(k)) lastSynced = v;
      else if (TINT[k] && v) NAMES[k] = v;
    }
    fetchedAt = Date.now(); stale = false; problem = '';
    try { localStorage.setItem('sectionB', JSON.stringify({ sessions, lastSynced, fetchedAt })); } catch (e) { /* private mode */ }
  } catch (e) {
    stale = true;
    problem = navigator.onLine === false ? 'You are offline.' : 'The Google Sheet could not be reached.';
    if (!sessions) lastCopy();
  }
  loading = false;
  edition = JSON.stringify(sessions);
  tick(); heardBack();
}

/* The sky: three colours (top, middle, bottom) and the stars, by minute of the day */
const SKY = [
  [0,    '#070a1f', '#120f33', '#1f1744', 1],
  [300,  '#0a0d28', '#1f1743', '#3a2050', .8],
  [390,  '#141641', '#3d2355', '#75395c', .25],
  [510,  '#10284f', '#1f4570', '#2d4c70', 0],
  [750,  '#0a2c4a', '#104459', '#1b585f', 0],
  [960,  '#1a2457', '#3b3272', '#6d3f6e', 0],
  [1065, '#1a1a4c', '#54285f', '#7a3350', .1],
  [1155, '#0e1034', '#2b1a50', '#522657', .6],
  [1260, '#070a1f', '#120f33', '#1f1744', 1],
  [1440, '#070a1f', '#120f33', '#1f1744', 1]
];
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
let skyAt = -1;
function drawSky(min) {
  if (Math.abs(min - skyAt) < .5) return;
  skyAt = min;
  const i = Math.max(0, SKY.findIndex(k => k[0] > min) - 1), a = SKY[i], b = SKY[i + 1], f = (min - a[0]) / (b[0] - a[0]);
  const tint = typeof weatherColour === 'function' ? weatherColour : c => c;   // weather.js, when it has something to say
  const mix = n => 'rgb(' + tint(rgb(a[n]).map((v, k) => v + (rgb(b[n])[k] - v) * f)).map(Math.round).join(' ') + ')';
  const root = document.documentElement.style;
  root.setProperty('--sky1', mix(1)); root.setProperty('--sky2', mix(2)); root.setProperty('--sky3', mix(3));
  root.setProperty('--stars', (a[4] + (b[4] - a[4]) * f).toFixed(2));
  document.querySelector('meta[name=theme-color]').content = mix(1);
}

function fadeSky(change, ms) {          // the old sky lies on top of the new one and thins out
  const sky = document.querySelector('.sky'), root = getComputedStyle(document.documentElement), old = sky.cloneNode(true);
  if (CALM.matches) { change(); return; }
  for (const v of ['--sky1', '--sky2', '--sky3', '--stars']) old.style.setProperty(v, root.getPropertyValue(v));
  sky.after(old); change();
  old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'forwards' }).onfinish = () => old.remove();
}

/* The arc: the sun crosses the teaching day, the moon crosses the night */
const NS = 'http://www.w3.org/2000/svg';
function shape(tag, attrs, words) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (words) e.textContent = words;
  return e;
}
const onArc = (f, dx, dy) => [180 - (158 + (dx || 0)) * Math.cos(Math.PI * f), 172 - (150 + (dy || 0)) * Math.sin(Math.PI * f)];
const arcPath = (a, b) => { const p = onArc(a), q = onArc(b); return 'M' + p + ' A158 150 0 0 1 ' + q; };
let span = { from: 480, to: 1080 };
function drawArc(key, min) {
  const today = sessions ? live(key).filter(s => s.timed) : [];
  span = { from: Math.min(480, ...today.map(s => s.start)), to: Math.max(1080, ...today.map(s => s.stop)) };
  const day = min >= span.from && min < span.to, g = $('arcBase');
  g.replaceChildren(shape('path', { d: 'M4 172H356', class: 'horizon' }), shape('path', { d: arcPath(0, 1), class: 'track' }));
  const at = m => (m - span.from) / (span.to - span.from);
  if (day) {
    for (const s of today) {
      const seg = shape('path', { d: arcPath(at(s.start) + .008, at(s.stop) - .008), class: 'seg' + (s.stop <= min ? ' past' : s.start <= min ? ' on' : '') });
      seg.dataset.tint = s.tint;
      const [x, y] = onArc((at(s.start) + at(s.stop)) / 2, 19, 16);
      const word = shape('text', { x, y: y + 4, class: 'code' + (s.stop <= min ? ' past' : '') }, TINT[s.title] ? s.title : '');
      word.dataset.tint = s.tint;
      g.append(seg, word);
    }
  }
  const ends = day ? [span.from, span.to] : [span.to, span.from];
  put('endA', clockText(ends[0]).replace(':00', '')); put('endB', clockText(ends[1]).replace(':00', ''));
}
function moveSun(min) {
  const day = min >= span.from && min < span.to, night = 1440 - span.to + span.from;
  const f = day ? (min - span.from) / (span.to - span.from) : ((min - span.to + 1440) % 1440) / night;
  const [x, y] = onArc(Math.min(1, Math.max(0, f)));
  $('sun').setAttribute('transform', 'translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ')');
  $('sun').setAttribute('class', day ? 'sun' : 'moon');
}

/* Stickers that change at midnight. The date picks them, so everyone sees the same ones. */
function seeded(str) {                 // the same text always gives the same run of random numbers
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = h + 0x6d2b79f5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function shuffled(list, seed) {
  const a = [...list], r = seeded(seed);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
let fun = null, shelfDay = '';
function dealt(list, key, n) {         // deals the whole pack before any sticker comes back
  const day = Math.round(keyMs(key) / DAY), turns = Math.max(1, Math.floor(list.length / n)), turn = day % turns;
  return shuffled(list, 'pack' + n + ':' + Math.floor(day / turns)).slice(turn * n, turn * n + n);
}
function picture(item) {
  const i = el('img'); i.src = item.from + item.file; i.alt = item.alt || ''; i.decoding = 'sync'; i.draggable = false;
  i.addEventListener('error', () => (i.closest('.actor') || i.closest('button') || i).remove());
  return i;
}
async function loadFun() {
  const read = async from => {
    try {
      const all = await (await fetch(from + 'list.json')).json();
      return (all.stickers || []).filter(x => x && /^[\w-]+\.(webp|png|jpe?g|gif)$/i.test(x.file)).map(x => ({ ...x, from }));
    } catch (e) { return []; }
  };
  const [drawings, people] = await Promise.all([DRAWINGS, PEOPLE].map(from => from ? read(from) : []));
  if (!(drawings.length + people.length)) return;
  await Promise.all(drawings.length ? dealt(drawings, dayKey(now()), 3).map(s => { const i = new Image(); i.src = s.from + s.file; return i.decode().catch(() => {}); }) : []);
  fun = { drawings, people }; tick();
}
const dayStickers = key => dealt(fun.drawings, key, 3);
function drawShelf(key) {
  if (!fun || shelfDay === key) return;
  shelfDay = key;
  const row = $('stickers'), r = seeded('tilt' + key), today = dayStickers(key), soon = dayStickers(addDays(key, 1)).filter(s => !today.includes(s)), next = soon[0] || fun.drawings.find(s => !today.includes(s));      // always four
  row.replaceChildren(); touched = new Set();
  const add = (item, lines, cls, label) => {
    const b = el('button', cls); b.type = 'button';
    if (label) b.setAttribute('aria-label', label);
    b.style.setProperty('--tilt', (r() * 26 - 13).toFixed(1) + 'deg'); b.style.setProperty('--drop', (r() * 14).toFixed(0) + 'px'); b.style.setProperty('--size', (76 + r() * 16).toFixed(0) + 'px');
    let n = Math.floor(r() * lines.length);
    b.addEventListener('click', () => {
      const hour = Math.floor(minutesOf(now()) / 60);
      say(hour < 4 && n % 2 ? 'It is ' + clockText(minutesOf(now())) + '. Sleep.' : lines[n % lines.length]); n++;
      touchedAll(b); tapped([...row.children].indexOf(b) + 1);
      if (!CALM.matches) b.firstChild.animate(Array.from({ length: 55 }, (_, i) => { const t = i / 54, e = Math.sin(Math.PI * Math.min(1, t * 1.02)) * Math.exp(-2.2 * t); return { rotate: (-30 * e * Math.sin(t * 15)).toFixed(2) + 'deg', scale: (1 + .22 * e).toFixed(4) }; }), { duration: 900, composite: 'add' });      // quick taps add up instead of starting over
    });
    b.append(picture(item)); row.append(b);
  };
  for (const s of today) add(s, s.lines && s.lines.length ? s.lines : ['Hello.'], 'sticker');
  if (next) add(next, ['Not yet.', 'Shh.', 'You saw nothing.'], 'sticker secret', 'A shadow');
  $('shelf').hidden = !today.length;
}
/* Positions count from the left, 1 to 4 */
const CODES = { 2142: () => summon(), 2112332442: () => pour() };
let keyed = '', keyedAt = 0;
function tapped(n) {
  const t = Date.now(); if (t - keyedAt > 6000) keyed = '';      // a long pause starts over
  keyedAt = t; keyed = (keyed + n).slice(-10);
  if (keyed.endsWith('211233')) faces();                         // fetch the pictures while the rest is typed
  for (const code in CODES) if (keyed.endsWith(code)) { keyed = ''; CODES[code](); return; }
}
let hush = 0, turn = 0;
function say(words) {                  // one line fades out before the next fades in
  const line = $('said'), show = () => { put('said', words); line.classList.add('on'); };
  clearTimeout(hush); clearTimeout(turn);
  if (line.classList.contains('on') && line.textContent !== words) { line.classList.remove('on'); turn = setTimeout(show, 280); } else show();
  hush = setTimeout(() => line.classList.remove('on'), 4600);
}
function rain() {
  if (!fun || !fun.drawings.length || CALM.matches) return;
  const all = fun.drawings;
  for (let n = 0; n < 22; n++) {
    const i = picture(all[Math.floor(Math.random() * all.length)]), spin = Math.random() * 540 - 270;
    i.className = 'drop'; i.alt = ''; i.style.left = Math.random() * 88 + '%'; document.body.append(i);
    i.animate([{ transform: 'translateY(-130px) rotate(0deg)' }, { transform: 'translateY(' + (innerHeight + 130) + 'px) rotate(' + spin + 'deg)' }],
      { duration: 1900 + Math.random() * 1700, delay: Math.random() * 1100, easing: 'cubic-bezier(.4,.1,.8,.7)', fill: 'both' }).onfinish = () => i.remove();
  }
}
function taps(need, within, then) {    // runs `then` after enough quick taps
  let at = [];
  return () => { const t = Date.now(); at = [...at.filter(x => t - x < within), t]; if (at.length >= need) { at = []; then(); } };
}
const sunTap = taps(5, 3000, rain), nameTap = taps(7, 4000, () => { say('Best section. Citation needed.'); rain(); });
document.querySelector('.dial').addEventListener('click', e => {
  const r = document.querySelector('#sun .halo').getBoundingClientRect();
  if (Math.hypot(e.clientX - r.x - r.width / 2, e.clientY - r.y - r.height / 2) < 44) sunTap();
});
document.querySelector('h1').addEventListener('click', nameTap);
let touched = new Set();
function touchedAll(button) {          // tap all four and the shadow gives itself away, briefly
  touched.add(button);
  const row = $('stickers'), dark = row.querySelector('.secret');
  if (!dark || touched.size < row.children.length) return;
  touched = new Set(); dark.classList.add('seen'); setTimeout(() => dark.classList.remove('seen'), 1900);
}
/* What is happening now */
const live = key => sessions.filter(s => s.date === key && !s.off);
const joined = list => [...new Set(list.map(s => s.name))].join(' and ');
const elsewhere = s => s.room && s.room !== USUAL_ROOM ? ' in ' + s.room : '';
const nextAfter = (key, min) => sessions.find(s => !s.off && s.timed && (s.date > key || (s.date === key && s.start > min)));
const dayOff = key => live(key).filter(s => !s.timed && !s.due);
const who = s => [NAMES[s.title] || s.name, s.prof && 'with ' + s.prof, s.room && 'in ' + s.room].filter(Boolean).join(' ');
const whenText = (s, key) => (s.date === key ? '' : s.date === addDays(key, 1) ? 'tomorrow ' : 'on ' + longDay(s.date) + ' ') + 'at ' + clockText(s.start);

function nowText(ms, key, min) {
  let tint = 'none', big, count = '', detail = '', next = '';
  if (!sessions) {
    big = problem ? 'No timetable yet' : 'One moment';
    count = problem || 'Loading the timetable';
    detail = problem ? 'Open the Google Sheet from the link above, or try again in a minute.' : '';
  } else {
    const today = live(key).filter(s => s.timed), on = today.filter(s => s.start <= min && min < s.stop);
    const coming = nextAfter(key, min), away = s => lengthText((keyMs(s.date) + s.start * 60000 - ms) / 1000);
    if (on.length) {
      const stop = Math.min(...on.map(s => s.stop)), starts = [...new Set(today.map(s => s.start))];
      tint = on[0].tint;
      big = joined(on);
      count = lengthText((keyMs(key) + stop * 60000 - ms) / 1000) + ' left';
      detail = on.map(who).join('. ') + '. Ends at ' + clockText(stop) + '. Session ' + (starts.indexOf(on[0].start) + 1) + ' of ' + starts.length + ' today.';
      if (on.some(s => s.status === 'To confirm')) detail += ' Still to be confirmed.';
      next = coming && coming.date === key ? 'Up next, ' + coming.name + ' at ' + clockText(coming.start) + elsewhere(coming) + '.' : 'Last one for today.';
    } else if (coming && coming.date === key) {
      tint = coming.tint;
      big = today.some(s => s.stop <= min) ? 'A little breather' : min < 300 ? 'Up late?' : min < 720 ? 'Good morning' : 'Good afternoon';
      count = coming.name + ' in ' + away(coming);
      detail = who(coming) + ', ' + clockText(coming.start) + '.';
    } else {
      const off = dayOff(key), first = sessions.find(s => s.type === 'Class');
      if (first && key < first.date) {
        big = 'Term III awaits';
        count = away(first) + ' to go';
        detail = 'It starts ' + (first.date === addDays(key, 1) ? 'tomorrow' : 'on ' + longDay(first.date)) + ' with ' + first.name + ' at ' + clockText(first.start) + ' in ' + (first.room || USUAL_ROOM) + '.';
      } else {
        big = today.length ? 'That\u2019s a wrap' : off.length ? joined(off) : coming ? 'Nothing on today' : 'Term III is over';
        if (coming) { tint = coming.tint; count = coming.name + ' ' + whenText(coming, key); detail = who(coming) + '.'; }
        else detail = 'Nothing is left in the timetable.';
      }
    }
  }
  return { tint, big, count, detail, next };
}
function drawNow(t, key) {
  $('now').dataset.tint = t.tint;
  $('big').classList.toggle('long', t.big.length > 17);
  put('signDate', fmt(key, { weekday: 'long' }) + ', ' + fmt(key, { day: 'numeric', month: 'long' }));
  put('big', t.big); put('detail', t.detail); put('next', t.next);
}
/* Day */
let scale = { from: 480, to: 1080 };
function drawStrip(day, todayKey) {
  const strip = $('strip'), mon = mondayOf(day);
  strip.replaceChildren();
  for (let i = 0; i < 7; i++) {
    const key = addDays(mon, i), b = el('button', key === todayKey ? 'today' : ''), dots = el('span', 'dots');
    b.type = 'button'; b.dataset.day = key;
    b.setAttribute('aria-pressed', String(key === day));
    const on = live(key).filter(s => s.timed);
    b.setAttribute('aria-label', longDay(key) + ', ' + (on.length ? on.map(s => s.name).join(', ') : 'nothing on'));
    b.append(el('span', '', fmt(key, { weekday: 'short' }).slice(0, 3)), el('b', '', fmt(key, { day: 'numeric' })), dots);
    for (const s of on.slice(0, 5)) { const d = el('i'); d.dataset.tint = s.tint; dots.append(d); }
    strip.append(b);
  }
}
function drawDay(todayKey, min) {
  const day = pickedDay || todayKey, all = sessions.filter(s => s.date === day), timed = all.filter(s => s.timed);
  drawStrip(day, todayKey);
  put('dayTitle', day === todayKey ? 'Today' : longDay(day));
  $('backToday').hidden = day === todayKey;
  const banners = $('banners'); banners.replaceChildren();
  for (const s of all.filter(x => !x.timed)) {
    const p = el('p', s.off ? 'banner off' : 'banner');
    p.append(el('b', '', s.name));
    const extra = [s.due && s.start !== null ? 'Due by ' + clockText(s.start) : '', s.off ? s.status : '', s.note].filter(Boolean).join('. ');
    if (extra) p.append(el('span', '', extra + '.'));
    banners.append(p);
  }
  const ruler = $('ruler');
  ruler.replaceChildren();
  if (!timed.length) {
    ruler.style.height = 'auto';
    const box = el('div', 'free'), then = sessions.find(s => s.timed && !s.off && s.date > day);
    box.append(el('p', '', all.length ? 'No classes' : 'Nothing on this day'));
    if (then) { const b = el('button', 'link', 'Go to ' + longDay(then.date)); b.type = 'button'; b.dataset.day = then.date; box.append(b); }
    ruler.append(box);
    return;
  }
  scale.from = Math.min(480, ...timed.map(s => Math.floor(s.start / 60) * 60));
  scale.to = Math.max(1080, ...timed.map(s => Math.ceil(s.stop / 60) * 60));
  const y = m => (m - scale.from) * PX_PER_MIN;
  ruler.style.height = y(scale.to) + 'px';
  for (let m = scale.from; m <= scale.to; m += 60) {
    const h = el('div', 'hour', clockText(m).replace(':00', '')); h.style.top = y(m) + 'px'; ruler.append(h);
  }
  const lane = el('ol', 'lane'); ruler.append(lane);
  for (const s of timed) {
    const mates = timed.filter(o => o.start < s.stop && s.start < o.stop), i = mates.indexOf(s);
    const past = day < todayKey || (day === todayKey && s.stop <= min), on = day === todayKey && !s.off && s.start <= min && min < s.stop;
    const b = el('li', 'block' + (s.off ? ' off' : past ? ' past' : '') + (on ? ' on' : ''));
    b.dataset.tint = s.tint;
    b.style.top = y(s.start) + 'px';
    b.style.minHeight = (s.stop - s.start) * PX_PER_MIN + 'px';
    b.dataset.from = s.start; b.dataset.to = s.stop;
    b.style.left = 100 * i / mates.length + '%';
    b.style.width = 'calc(' + 100 / mates.length + '% - ' + (mates.length > 1 ? 4 : 0) + 'px)';
    const top = el('div', 'top');
    top.append(el('b', s.name.length > 12 ? 'long' : '', s.name), el('span', 'room', s.room));
    b.append(top, el('span', '', clockText(s.start) + (s.end !== null ? ' to ' + clockText(s.end) : '')));
    if (s.prof) b.append(el('span', '', s.prof));
    const tag = [s.status !== 'Scheduled' ? s.status : '', s.note].filter(Boolean).join(': ');
    if (tag) b.append(el('span', 'tag', tag));
    lane.append(b);
  }
  if (day === todayKey && min >= scale.from && min <= scale.to) {
    const p = el('div', 'pointer'); p.id = 'pointer'; p.append(el('span', 'chip')); ruler.append(p);
  }
}
function movePointer(min, clock) {
  const p = $('pointer');
  if (!p) return;
  p.style.transform = 'translateY(' + ((min - scale.from) * PX_PER_MIN).toFixed(2) + 'px)';
  roll(p.firstChild, clock);
  let inside = false;                  // the line stops at a block, so it never strikes through its text
  for (const b of document.querySelectorAll('.block')) {
    const from = +b.dataset.from, to = +b.dataset.to;
    if (min >= from && min < to) inside = true;
    if (b.classList.contains('on')) b.style.setProperty('--done', ((min - from) * PX_PER_MIN).toFixed(1) + 'px');
  }
  p.classList.toggle('short', inside);
}

/* Week */
function drawWeek(todayKey, min) {
  const mon = pickedWeek || mondayOf(todayKey), first = sessions.find(s => s.type === 'Class');
  const week1 = mondayOf(first ? first.date : sessions[0].date), last = mondayOf(sessions[sessions.length - 1].date);
  const nth = key => Math.round((keyMs(key) - keyMs(week1)) / (7 * DAY)) + 1, n = nth(mon), weeks = nth(last);
  put('weekTitle', n >= 1 && n <= weeks ? 'Week ' + n : n < 1 ? 'Before term' : 'After term');
  put('weekRange', fmt(mon, { day: 'numeric', month: 'long' }) + ' to ' + fmt(addDays(mon, 6), { day: 'numeric', month: 'long' }));
  $('prevWeek').disabled = n <= Math.min(1, nth(mondayOf(todayKey)));
  $('nextWeek').disabled = n >= weeks;
  $('thisWeek').disabled = mon === mondayOf(todayKey);
  const grid = $('grid'); grid.replaceChildren();
  const head = el('div', 'row slots'); head.append(el('span'));
  for (const [a, b] of SLOTS) {
    const h = el('span'); h.append(el('b', '', clockText(a).replace(/ [AP]M/, '')), el('i', '', ' to ' + clockText(b))); head.append(h);
  }
  head.append(el('span', 'othertime', 'Other times')); grid.append(head);
  for (let i = 0; i < 7; i++) {
    const key = addDays(mon, i), list = sessions.filter(s => s.date === key);
    if (i === 6 && !list.length && key !== todayKey) continue;
    const row = el('div', 'row' + (key === todayKey ? ' today' : ''));
    const b = el('button', 'dayname'); b.type = 'button'; b.dataset.day = key;
    b.setAttribute('aria-label', 'Show ' + longDay(key));
    b.append(el('span', '', fmt(key, { weekday: 'short' })), el('b', '', fmt(key, { day: 'numeric' }))); row.append(b);
    const cells = Array.from({ length: 6 }, (_, k) => el('div', k === 5 ? 'cell other' : 'cell')), notes = el('ul', 'notes');
    for (const s of list) {
      const k = s.timed ? SLOTS.findIndex(x => x[0] === s.start) : -1, slot = k >= 0 && !!TINT[s.title] && cells[k].childElementCount < 2 ? k : 5;
      const past = key < todayKey || (key === todayKey && s.timed && s.stop <= min), on = key === todayKey && s.timed && !s.off && s.start <= min && min < s.stop;
      const c = el('div', 'item' + (s.off ? ' off' : past ? ' past' : '') + (on ? ' on' : ''));
      c.dataset.tint = s.timed ? s.tint : 'other';
      const words = [slot < 5 && s.name !== s.title ? s.type : '', elsewhere(s).slice(4), [s.status !== 'Scheduled' ? s.status : '', s.note].filter(Boolean).join(': ')].filter(Boolean);
      c.append(el('b', '', slot < 5 ? s.title : s.name));
      if (slot === 5 && s.start !== null) c.append(el('span', 'at', (s.due ? 'by ' : '') + clockText(s.start)));
      if (words.length) c.append(el('span', 'tag', words.join('. ')));
      if (words.length && slot < 5) { c.classList.add('noted'); const li = el('li'); li.append(el('b', '', s.title), ' ' + words.join('. ')); notes.append(li); }
      cells[slot].append(c);
    }
    if (!list.length) { cells[0].classList.add('none'); cells[0].textContent = 'No classes'; }
    if (!cells[5].childElementCount) cells[5].classList.add('empty');
    row.append(...cells);
    if (key === todayKey) { const line = el('i', 'nowline'); line.id = 'weekLine'; line.setAttribute('aria-hidden', 'true'); line.append(el('span', 'tab')); row.append(line); }
    if (notes.childElementCount) row.append(notes);
    grid.append(row);
  }
}

/* The same line in Week: time runs from left to right across today's row. Breaks are only as wide as the gap between two columns. */
let swept = 1, sweepNo = 0;
function moveWeekLine(min) {
  const line = $('weekLine'); if (!line || !line.offsetParent) return;      // another week, or another view
  roll(line.firstChild, clockText(min).split(' ')[0], false, 900);
  const row = line.parentNode, box = row.getBoundingClientRect(), cells = row.querySelectorAll('.cell');
  const cols = [...$('grid').firstElementChild.children].slice(1, 6).map(c => { const b = c.getBoundingClientRect(); return [b.left - box.left, b.right - box.left]; });
  const way = [[0, cols[0][0] - 5], ...SLOTS.flatMap(([a, b], i) => [[a, cols[i][0]], [b, cols[i][1]]]), [1440, Math.min(box.width - 1, cols[4][1] + 4)]];
  const i = Math.max(1, way.findIndex(p => p[0] > min)), [t0, x0] = way[i - 1], [t1, x1] = way[i], here = x0 + (x1 - x0) * (min - t0) / (t1 - t0), x = way[0][1] + (here - way[0][1]) * swept;
  const items = [...cells].slice(0, 5).flatMap(c => [...c.children]).map(e => { const b = e.getBoundingClientRect(); return [e, x - (b.left - box.left), b.width]; }), tall = cells[0].offsetTop + cells[0].offsetHeight, tab = line.firstChild, half = tab.offsetWidth / 2;
  line.style.transform = 'translateX(' + (x - 1).toFixed(2) + 'px)'; line.style.height = tall + 'px';
  tab.style.transform = 'translateX(' + (Math.max(half - 14, Math.min(box.width - half + 14, x)) - x - half + 1).toFixed(2) + 'px)';
  for (const [e, at, wide] of items) { e.classList.toggle('here', at > 0 && at < wide); e.style.setProperty('--at', Math.max(0, Math.min(wide, at)).toFixed(2) + 'px'); }
}
function sweep() {                     // when Week opens, the line runs from the morning to now
  if (CALM.matches) return;
  const no = ++sweepNo; let spent = 0, last = 0; swept = 0;
  const step = t => {
    if (no !== sweepNo) return;
    spent += last ? Math.min(64, t - last) : 0; last = t; swept = smooth(spent / 1500);
    moveWeekLine(minutesOf(now()));
    if (swept < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* Coming up: everything that is not an ordinary class */
function drawSoon(todayKey, min) {
  const ul = $('soon'), groups = []; ul.replaceChildren();
  for (const s of sessions) {
    if (s.off || (s.type === 'Class' && s.status === 'Scheduled') || s.date < todayKey) continue;
    if (s.date === todayKey && s.start !== null && (s.stop || s.start) <= min) continue;
    const g = groups[groups.length - 1];
    if (g && s.start === null && g.s.title === s.title && g.last === addDays(s.date, -1)) g.last = s.date;
    else groups.push({ s, last: s.date });
  }
  for (const { s, last } of groups.slice(0, 12)) {
    const li = el('li'), days = Math.round((keyMs(s.date) - keyMs(todayKey)) / DAY), date = el('span', 'date'), body = el('div');
    date.append(el('b', '', fmt(s.date, { day: 'numeric' })), el('span', '', fmt(s.date, { month: 'short' })));
    body.append(el('b', '', s.name));
    const line = [last !== s.date ? 'Until ' + shortDay(last) : fmt(s.date, { weekday: 'long' }) + (s.start !== null ? (s.due ? ', by ' : ', ') + clockText(s.start) : ''), elsewhere(s).slice(4)].filter(Boolean).join(', ');
    body.append(el('span', '', line));
    if (s.note) body.append(el('span', '', s.note));
    li.append(date, body, el('span', 'in', days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : 'In ' + days + ' days'));
    ul.append(li);
  }
  if (!groups.length) ul.append(el('li', 'none', 'No quizzes, presentations or deadlines are in the sheet yet.'));
}

/* Every second. Digits roll. Anything bigger waits for a quiet moment and then the whole page turns at once. */
let twin = null, rising = false, turning = null, setting = false;       // twin: the clock's copy while a scene is on
const ready = () => document.body.classList.contains('ready');
const busy = () => rising || turning || (typeof playing !== 'undefined' && (playing || pouring));
function tick() {
  const ms = now(), key = dayKey(ms), min = minutesOf(ms), sec = String(new Date(ms).getUTCSeconds()).padStart(2, '0');
  const [hm, half] = clockText(min).split(' '), t = nowText(ms, key, min);
  const marks = sessions ? sessions.filter(s => s.date === key && s.start !== null).map(s => (min >= s.start) + (min >= (s.stop || s.start))).join('') : '';
  const lookNow = () => [key, marks, min >= span.from && min < span.to, min >= scale.from && min <= scale.to, pickedDay, pickedWeek, edition, !!fun, shapeOf(hm), half, t.big, shapeOf(t.count), t.detail, t.next].join('|');
  const look = lookNow();
  if (look !== drawn && drawn && !setting && ready()) { if (!busy() && Date.now() - keyedAt > 1500) change(() => {}); }
  else if (look !== drawn) {
    drawNow(t, key); drawArc(key, min); drawShelf(key); put('half', half);
    if (sessions) { drawDay(key, min); drawWeek(key, min); drawSoon(key, min); }
    drawn = lookNow();
  }
  const hold = lookNow() !== drawn;
  roll($('hm'), hm, hold, 900); roll($('ss'), sec, hold); roll($('count'), t.count, hold);
  if (twin) { roll(twin.firstElementChild, hm, true, 900); roll(twin.lastElementChild.lastElementChild, sec, true); }
  document.title = sessions ? (t.count ? t.big + ', ' + t.count : t.big) : 'Section B timetable';
  if (!rising) { drawSky(min); moveSun(min); }
  movePointer(min, hm + ':' + sec); moveWeekLine(min);
  if (fun && hm === '11:11' && sec === '11') say('Make a wish.');
  const ago = Math.round((Date.now() - fetchedAt) / 60000);
  put('fresh', !sessions ? '' : stale
    ? problem + ' Showing the copy from ' + new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(fetchedAt) + '.'
    : 'Live from the Google Sheet, checked ' + (ago < 1 ? 'just now' : ago === 1 ? 'a minute ago' : ago < 60 ? ago + ' minutes ago' : 'a while ago') + '.');
  put('synced', lastSynced ? 'Emails and CR remarks last added ' + lastSynced + '.' : '');
  $('fresh').classList.toggle('bad', stale);
}

/* The page turns: the old one dissolves into the new one */
function change(f) {
  const go = () => { setting = true; try { f(); drawn = ''; tick(); } finally { setting = false; } };
  if (!ready() || CALM.matches || document.hidden) { go(); return; }
  if (!document.startViewTransition) { go(); document.querySelector('.layout').animate([{ opacity: .15 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }); return; }
  const t = turning = document.startViewTransition(go), done = () => { if (turning === t) turning = null; };
  t.ready.catch(() => {}); t.updateCallbackDone.catch(() => {}); t.finished.then(done, done);
}

/* While the page turns, the browser gives every tap to the page as a whole. Pass it on to what is really there, in order, once the turn is over. */
const held = new Map();
addEventListener('pointerdown', e => { if (turning && e.isPrimary && e.button === 0 && e.target === document.documentElement) held.set(e.pointerId, [e.clientX, e.clientY, turning.finished]); }, true);
addEventListener('pointercancel', e => held.delete(e.pointerId), true);
addEventListener('pointerup', e => {
  const h = held.get(e.pointerId); held.delete(e.pointerId);
  if (!h || Math.hypot(e.clientX - h[0], e.clientY - h[1]) > 12) return;      // a swipe, not a tap
  const [x, y, over] = h, on = () => { const it = document.elementFromPoint(x, y); if (it) it.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y, view: window })); };
  over.then(on, on);
}, true);

/* On opening: everything is set out first, then the page fades in while the sun (or moon) travels to the present */
function rise() {
  const min = minutesOf(now()), day = min >= span.from && min < span.to;
  const back = Math.min(300, day ? min - span.from : (min - span.to + 1440) % 1440);
  if (CALM.matches || back < 20) return;
  rising = true;
  const at = e => (min - back * (1 - e) + 1440) % 1440, long = 2600; let spent = 0, last = 0;
  skyAt = -1; drawSky(at(0)); moveSun(at(0)); fadeSky(() => { skyAt = -1; drawSky(min); }, long);
  const step = t => {
    spent += last ? Math.min(64, t - last) : 0; last = t;
    moveSun(at(smooth(spent / long)));
    if (spent < long) requestAnimationFrame(step); else rising = false;
  };
  requestAnimationFrame(step);
}
async function open() {
  const fonts = document.fonts ? Promise.all(['500 80px "Bodoni Moda"', 'italic 500 60px "Bodoni Moda"', '400 17px Jost'].map(f => document.fonts.load(f))).catch(() => {}) : 0;
  await Promise.race([Promise.all([firstData, loadFun(), fonts]), pause(2200)]);
  tick(); placePill();
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  document.body.classList.add('ready'); rise(); sweep();
}

/* Controls */
$('sheetLink').href = SHEET_URL + '/edit?gid=0#gid=0';
const views = document.querySelector('.views');
function show(v) {
  if (document.body.dataset.view !== v && innerWidth < 1000) scrollTo(0, 0);
  if (document.body.dataset.view !== v && v === 'week') sweep();
  document.body.dataset.view = v;
  for (const b of views.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.view === v));
  placePill();
}
function placePill() {                 // the light patch glides to the button that is on
  const b = views.querySelector('[aria-pressed=true]'), p = views.querySelector('.pill');
  if (!b.offsetWidth) return;
  p.style.width = b.offsetWidth + 'px'; p.style.transform = 'translateX(' + b.offsetLeft + 'px)';
}
addEventListener('resize', placePill);
views.addEventListener('click', e => { const b = e.target.closest('button'); if (b) change(() => show(b.dataset.view)); });
const goDay = key => change(() => { pickedDay = key === dayKey(now()) ? null : key; show('day'); });
document.addEventListener('click', e => { const b = e.target.closest('[data-day]'); if (b) goDay(b.dataset.day); });
$('backToday').addEventListener('click', () => goDay(dayKey(now())));
$('thisWeek').addEventListener('click', () => change(() => { pickedWeek = null; }));
const step = n => () => change(() => { pickedWeek = addDays(pickedWeek || mondayOf(dayKey(now())), 7 * n); });
$('prevWeek').addEventListener('click', step(-1));
$('nextWeek').addEventListener('click', step(1));

/* Swipe: a day at a time in Day, a week at a time in Week */
let touch = null;
$('main').addEventListener('touchstart', e => { touch = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY, Date.now()] : null; }, { passive: true });
$('main').addEventListener('touchend', e => {
  if (!touch || !sessions) return;
  const dx = e.changedTouches[0].clientX - touch[0], dy = e.changedTouches[0].clientY - touch[1], quick = Date.now() - touch[2] < 600, by = dx < 0 ? 1 : -1;
  touch = null;
  if (!quick || Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) * .6) return;
  if (document.body.dataset.view === 'day') goDay(addDays(pickedDay || dayKey(now()), by));
  else if (document.body.dataset.view === 'week') { const b = $(by > 0 ? 'nextWeek' : 'prevWeek'); if (!b.disabled) b.click(); }
}, { passive: true });

if (previewAt !== null) {
  const p = $('preview'), a = el('a', '', 'Go to the live time'); a.href = location.pathname;
  p.append('Preview, the clock is set to ' + shortDay(dayKey(previewAt)) + ', ' + clockText(minutesOf(previewAt)) + '. ', a); p.hidden = false;
}

setInterval(() => { if (!document.hidden) tick(); }, 1000);
setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); load(); } });
window.addEventListener('online', load);
lastCopy();
tick();
if (sessions) heardBack();
load();
open();
