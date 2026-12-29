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
    if (!sessions) try {
      const old = JSON.parse(localStorage.getItem('sectionB'));
      if (old) ({ sessions, lastSynced, fetchedAt } = old);
    } catch (e2) { /* nothing saved */ }
  }
  loading = false;
  edition = JSON.stringify(sessions);
  tick();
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
  if (drawings.length + people.length) { fun = { drawings, people }; drawn = ''; tick(); }
}
const dayStickers = key => dealt(fun.drawings, key, 3);
function drawShelf(key) {
  if (!fun || shelfDay === key) return;
  shelfDay = key;
  const row = $('stickers'), r = seeded('tilt' + key), today = dayStickers(key), soon = dayStickers(addDays(key, 1)).filter(s => !today.includes(s)), next = soon[0];
  row.replaceChildren(); touched = new Set();
  const add = (item, lines, cls, label) => {
    const b = el('button', cls); b.type = 'button';
    if (label) b.setAttribute('aria-label', label);
    b.style.setProperty('--tilt', (r() * 26 - 13).toFixed(1) + 'deg'); b.style.setProperty('--drop', (r() * 14).toFixed(0) + 'px'); b.style.setProperty('--size', (76 + r() * 16).toFixed(0) + 'px');
    let n = Math.floor(r() * lines.length);
    b.addEventListener('click', () => {
      const hour = Math.floor(minutesOf(now()) / 60);
      say(hour < 4 && n % 2 ? 'It is ' + clockText(minutesOf(now())) + '. Sleep.' : lines[n % lines.length]); n++;
      touchedAll(b);
      if (!CALM.matches) b.firstChild.animate([{ rotate: '0deg' }, { rotate: '-14deg', scale: 1.12 }, { rotate: '11deg', scale: 1.12 }, { rotate: '-6deg' }, { rotate: '0deg' }], { duration: 520, easing: 'ease-out' });
    });
    b.append(picture(item)); row.append(b);
  };
  for (const s of today) add(s, s.lines && s.lines.length ? s.lines : ['Hello.'], 'sticker');
  if (next) add(next, ['Not yet.', 'Shh.', 'You saw nothing.'], 'sticker secret', 'A shadow');
  $('shelf').hidden = !today.length;
}
let hush = 0;
function say(words) {
  put('said', words); $('said').classList.add('on');
  clearTimeout(hush); hush = setTimeout(() => $('said').classList.remove('on'), 4200);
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
  touched = new Set(); dark.classList.add('seen'); setTimeout(() => dark.classList.remove('seen'), 1300);
}
/* What is happening now */
const live = key => sessions.filter(s => s.date === key && !s.off);
const joined = list => [...new Set(list.map(s => s.name))].join(' and ');
const elsewhere = s => s.room && s.room !== USUAL_ROOM ? ' in ' + s.room : '';
const nextAfter = (key, min) => sessions.find(s => !s.off && s.timed && (s.date > key || (s.date === key && s.start > min)));
const dayOff = key => live(key).filter(s => !s.timed && !s.due);
const who = s => [NAMES[s.title] || s.name, s.prof && 'with ' + s.prof, s.room && 'in ' + s.room].filter(Boolean).join(' ');
const whenText = (s, key) => (s.date === key ? '' : s.date === addDays(key, 1) ? 'tomorrow ' : 'on ' + longDay(s.date) + ' ') + 'at ' + clockText(s.start);

function drawNow(ms, key, min) {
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
  $('now').dataset.tint = tint;
  $('big').classList.toggle('long', big.length > 17);
  put('signDate', fmt(key, { weekday: 'long' }) + ', ' + fmt(key, { day: 'numeric', month: 'long' }));
  put('big', big); put('count', count); put('detail', detail); put('next', next);
  document.title = sessions ? (count ? big + ', ' + count : big) : 'Section B timetable';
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
  if (p.firstChild.textContent !== clock) p.firstChild.textContent = clock;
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
    if (i === 6 && !list.length) continue;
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
    if (notes.childElementCount) row.append(notes);
    grid.append(row);
  }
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

/* Every second */
function tick() {
  const ms = now(), key = dayKey(ms), min = minutesOf(ms), sec = String(new Date(ms).getUTCSeconds()).padStart(2, '0');
  const [hm, half] = clockText(min).split(' ');
  put('hm', hm); put('ss', sec); put('half', half);
  drawNow(ms, key, min);
  if (!rising) { drawSky(min); moveSun(min); }
  const state = [key, Math.floor(min), pickedDay, pickedWeek, edition].join('|');
  if (state !== drawn) {
    drawArc(key, min);
    drawShelf(key);
    if (sessions) { drawDay(key, min); drawWeek(key, min); drawSoon(key, min); }
    if (!rising) moveSun(min);
    drawn = state;
  }
  movePointer(min, hm + ':' + sec);
  if (fun && hm === '11:11' && sec === '11') say('Make a wish.');
  const ago = Math.round((Date.now() - fetchedAt) / 1000);
  put('fresh', !sessions ? '' : stale
    ? problem + ' Showing the copy from ' + new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(fetchedAt) + '.'
    : 'Live from the Google Sheet, checked ' + (ago < 5 ? 'just now' : ago + ' seconds ago') + '.');
  put('synced', lastSynced ? 'Emails and CR remarks last added ' + lastSynced + '.' : '');
  $('fresh').classList.toggle('bad', stale);
}

/* On opening, the sun (or moon) travels to the present and the sky changes with it */
let rising = false;
function rise() {
  const min = minutesOf(now()), day = min >= span.from && min < span.to;
  const back = Math.min(300, day ? min - span.from : (min - span.to + 1440) % 1440);
  if (CALM.matches || back < 20) return;
  rising = true;
  const t0 = performance.now();
  const step = t => {
    const p = Math.min(1, Math.max(0, (t - t0) / 1600)), e = 1 - Math.pow(1 - p, 3), m = (min - back * (1 - e) + 1440) % 1440;
    drawSky(m); moveSun(m);
    if (p < 1) requestAnimationFrame(step); else { rising = false; tick(); }
  };
  requestAnimationFrame(step);
}

/* Controls */
$('sheetLink').href = SHEET_URL + '/edit?gid=0#gid=0';
const change = f => { const go = () => { f(); drawn = ''; tick(); }; if (document.startViewTransition && !CALM.matches) document.startViewTransition(go); else go(); };
const views = document.querySelector('.views');
function show(v) {
  if (document.body.dataset.view !== v && innerWidth < 1000) scrollTo(0, 0);
  document.body.dataset.view = v;
  for (const b of views.children) b.setAttribute('aria-pressed', String(b.dataset.view === v));
}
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
rise();
tick();
load();
loadFun();
