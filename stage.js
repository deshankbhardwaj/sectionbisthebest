'use strict';

/* The stage. Most of the time nothing happens here. Then something does.
   When, who and what are worked out from the date, so people looking at the same moment see the same thing. */

const SCENES = {};                     // each one gets a set: { W, line, r, me, ... } and plays for a few seconds
const OPENERS = 3;                     // week 1 starts with three, then one new one arrives every week
const RUNNING_ORDER = ['peek', 'sunswap', 'nap', 'trip', 'dangle', 'balloon', 'thief', 'ghost', 'delivery', 'snack', 'eclipse', 'floating', 'orbit', 'colours', 'bow'];
const DRAWN_ONLY = ['nap', 'trip', 'thief', 'snack'];   // the clumsy parts never go to a real person
const SMALL = ['shiver', 'blink', 'almost'];

let playing = false, lastPlayed = '';
const pick = (list, r) => list[Math.floor(r() * list.length)];
const drawing = name => fun.drawings.find(d => d.file === name + '.webp');

/* Casting: the face fits the day */
/* Expressions are filed under weather: sunny, breeze, clear, overcast, dusk, rain, thunder.
   Worked out at the moment someone appears, from the sheet as it is right then. */
const heavy = s => !s.off && (/^(Quiz|Exam|Presentation)$/.test(s.type) || s.due);
const overBy = s => s.stop || s.start || 1020;      // something with no time weighs until 5 PM
function dayFeeling(key, min) {
  const all = sessions.filter(s => s.date === key), timed = all.filter(s => !s.off && s.timed);
  const today = all.filter(heavy), ahead = today.filter(s => overBy(s) > min), tomorrow = sessions.filter(s => s.date === addDays(key, 1) && heavy(s));
  if (ahead.length > 1) return ['rain', 'thunder'];
  if (ahead.length) return ['rain', 'thunder', 'dusk', 'rain', 'overcast'];
  if (min >= 1020 && tomorrow.length) return ['thunder', 'rain', 'dusk'];         // the night before
  if (today.length) return ['sunny', 'breeze', 'sunny'];                          // over and done with
  if (all.some(s => s.status === 'Cancelled')) return ['sunny', 'breeze'];
  if (!timed.length) return ['sunny', 'breeze', 'sunny'];
  if (min < 300) return ['dusk'];
  if (timed.length >= 4) return ['dusk', 'rain'];
  const now = timed.find(s => s.start <= min && min < s.stop), last = Math.max(...timed.map(s => s.stop)), first = Math.min(...timed.map(s => s.start));
  if (min >= last) return ['sunny', 'breeze'];
  if (min < first) return first <= 540 ? ['dusk', 'rain'] : ['clear', 'dusk', 'sunny'];
  if (now) return now.stop - min <= 12 ? ['sunny', 'thunder'] : ['overcast', 'clear', 'dusk', 'overcast'];
  return ['breeze', 'sunny', 'clear'];
}
const withMood = mood => fun.people.filter(p => (p.mood || '').split(' ').includes(mood));
function cast(key, min, turn, r, scene) {
  const wild = r() < .22, mood = pick(dayFeeling(key, min), r);
  if (fun.drawings.length && (!fun.people.length || DRAWN_ONLY.includes(scene) || r() < .2)) return pick(fun.drawings, r);
  const fit = wild ? fun.people : withMood(mood), from = fit.length ? fit : fun.people;
  return shuffled(from, 'cast' + mood + Math.floor(turn / from.length))[turn % from.length];
}

/* Motion. A move is a list of moments, [time in ms, pose]. One smooth curve runs through all of them: it slows down only where two moments are the same or it turns back.
   Every move is worked out for every frame, so nothing has corners and nothing stops half way. */
const REST = { x: 0, y: 0, r: 0, s: 1, sx: 1, sy: 1, q: 0, o: 1 };
function curve(moments) {
  let last = REST; const T = moments.map(m => m[0]), P = moments.map(m => last = Object.assign({}, last, m[1])), n = T.length, slope = {};
  for (const k in REST) {
    const d = [], h = [], m = Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) { h[i] = T[i + 1] - T[i]; d[i] = (P[i + 1][k] - P[i][k]) / h[i]; }
    for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i]); }
    slope[k] = m;
  }
  return t => {
    let i = 0; while (i < n - 2 && t > T[i + 1]) i++;
    const h = T[i + 1] - T[i], u = Math.max(0, Math.min(1, (t - T[i]) / h)), u2 = u * u, u3 = u2 * u, out = {};
    for (const k in REST) out[k] = (2 * u3 - 3 * u2 + 1) * P[i][k] + (u3 - 2 * u2 + u) * h * slope[k][i] + (3 * u2 - 2 * u3) * P[i + 1][k] + (u3 - u2) * h * slope[k][i + 1];
    return out;
  };
}
const TAU = Math.PI * 2, bump = u => u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2;        // up and down again, at rest at both ends
const swell = (t, from, to, edge) => smooth((t - from) / edge) * smooth((to - t) / edge);         // 0, then 1 between the two times, then 0
const drawnAs = (e, p) => ({ transform: 'translate(' + (p.x - (e.w || 0) / 2).toFixed(2) + 'px,' + (p.y - (e.h || 0) / 2).toFixed(2) + 'px) rotate(' + p.r.toFixed(3) + 'deg) skewX(' + p.q.toFixed(3) + 'deg) scale(' + (p.s * p.sx).toFixed(4) + ',' + (p.s * p.sy).toFixed(4) + ')', opacity: Math.max(0, Math.min(1, p.o)).toFixed(3) });

/* The set */
const nothing = () => new Promise(() => {});
function build(r, me) {
  const dial = document.querySelector('.dial'), W = dial.clientWidth, H = dial.clientHeight, k = W / 360, line = 186 * k;
  const back = $('back'), front = $('front'), clock = $('face'), sun = $('sun');
  back.style.clipPath = 'inset(-500px -60px ' + (H - line) + 'px -60px)';
  const roomy = dial.getBoundingClientRect().left > 40;             // on a wide screen people fade at the sides of the dial, there is no screen edge to leave by
  const S = { W, k, line, r, me, back, front, clock, sun, dead: false, moves: [], extras: [], flip: r() < .5 ? -1 : 1 };
  S.arc = (f, out) => [180 * k - (158 * k + (out || 0)) * Math.cos(Math.PI * f), line - (150 * k + (out || 0)) * Math.sin(Math.PI * f)];
  S.sunAt = () => { const h = sun.querySelector('.disc').parentNode.getAttribute('transform').match(/[\d.-]+/g); return [+h[0] * k, (+h[1] + 14) * k]; };
  S.wait = async ms => { await pause(ms); if (S.dead) await nothing(); };
  S.move = async (what, frames, duration, more) => {
    const a = what.animate(frames, Object.assign({ duration, easing: 'linear', fill: 'both' }, more));
    S.moves.push(a);
    try { await a.finished; } catch (e) { /* stopped */ }
    if (S.dead) await nothing();
  };
  /* film: a pose for any moment. ride: a list of moments, plus small additions on top. */
  S.film = (e, ms, pose, more) => { const n = Math.max(2, Math.ceil(ms / 1000 * 60)); return S.move(e, Array.from({ length: n + 1 }, (_, i) => { const p = Object.assign({}, REST, pose(ms * i / n)); if (roomy && e.w && e.parentNode.classList.contains('stage')) p.o *= smooth((p.x + 45) / 70) * smooth((W + 45 - p.x) / 70); return drawnAs(e, p); }), ms, more); };
  S.ride = (e, moments, extra) => { const c = curve(moments); return S.film(e, moments[moments.length - 1][0], t => { const p = c(t); if (extra) { const m = extra(t, p); for (const q in m) p[q] += m[q]; } return p; }); };
  S.fade = (e, from, to, ms, delay) => S.move(e, [{ opacity: from }, { opacity: to }], ms, { easing: 'cubic-bezier(.45,0,.55,1)', delay: delay || 0 });
  /* stroll: from here to there in small soft bounces */
  S.strolling = (from, to, steps, high) => u => { const g = smooth(u), w = Math.PI * steps * g; return { x: from + (to - from) * g, dy: -high * Math.sin(w) ** 2, r: 5 * Math.sin(w) * Math.sign(to - from) }; };
  S.add = (cls, w, h, layer) => { const e = el('div', cls); e.w = w; e.h = h; e.style.width = w + 'px'; e.style.height = h + 'px'; e.style.opacity = 0; (layer || back).append(e); return e; };
  S.actor = (item, size, layer) => { const e = S.add('actor', size * k, size * k, layer), p = picture(item); p.alt = ''; e.append(p); return e; };
  S.letters = () => {                  // a copy of the clock whose digits can be moved; the page keeps its time right
    const copy = clock.cloneNode(true); copy.removeAttribute('id'); copy.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
    copy.classList.remove('ghosted'); copy.classList.add('copy'); copy.setAttribute('aria-hidden', 'true'); clock.after(copy); S.extras.push(copy); clock.classList.add('ghosted'); twin = copy;
    const chars = [...copy.firstElementChild.querySelectorAll('.char')]; chars.forEach(c => { const was = c.querySelector('.was'); if (was) was.remove(); });
    return { copy, chars, side: copy.lastElementChild };
  };
  S.middle = e => { const b = e.getBoundingClientRect(), d = dial.getBoundingClientRect(); return [b.x + b.width / 2 - d.x, b.y + b.height / 2 - d.y, b.width]; };
  S.clear = () => {
    S.dead = true; twin = null; S.moves.forEach(a => a.cancel()); back.replaceChildren(); front.replaceChildren(); S.extras.forEach(e => e.remove());
    clock.classList.remove('ghosted'); if (S.stars !== undefined) document.documentElement.style.setProperty('--stars', S.stars);
  };
  return S;
}

/* Small things: did you see that? */
SCENES.shiver = async S => {           // a soft wave runs through the digits
  const { chars } = S.letters();
  await Promise.all(chars.map((c, i) => S.film(c, 1000 + i * 150 + 300, t => { const b = bump((t - i * 150) / 1000); return { y: -9 * S.k * b, r: 2.5 * b * S.flip }; })));
};
SCENES.blink = async S => {            // the sun winks, slowly
  await S.move(S.sun, Array.from({ length: 100 }, (_, i) => ({ opacity: (1 - .88 * bump(i / 99)).toFixed(3) })), 1700, { fill: 'none' });
};
SCENES.almost = async S => {           // the top of a head, gone again
  const a = S.actor(S.me, 118), k = S.k, x = S.W * (.3 + .4 * S.r()), low = S.line + 70 * k, up = S.line - 36 * k;
  await S.ride(a, [[0, { x, y: low }], [800, { y: up }], [1250, { y: up + 1 }], [1900, { y: low }]]);
};

/* Week 1: someone looks over the clock */
SCENES.peek = async S => {
  const a = S.actor(S.me, 126), k = S.k, x = S.W * (.3 + .36 * S.r()), d = S.flip, low = S.line + 74 * k, eyes = S.line - 90 * k, high = S.line - 122 * k;
  await S.ride(a, [[0, { x, y: low }], [820, { y: eyes - 5 * k }], [1150, { y: eyes }], [1500, {}], [2150, { x: x - 13 * d * k, r: -11 * d }], [2700, {}], [3650, { x: x + 17 * d * k, y: eyes - 3 * k, r: 13 * d }], [4250, {}], [4850, { x, y: high - 3 * k, r: 0, s: 1.07 }], [5100, { y: high, s: 1.05 }], [5850, { y: high + 1 }], [6600, { y: low, s: 1 }]]);
};

/* Week 1: asleep on the line */
SCENES.nap = async S => {
  const k = S.k, d = S.flip, size = 74, a = S.actor(S.me, size, S.front), x = S.W * (d > 0 ? .14 : .86), y = S.line - size * k * .3, up = S.line - size * k * .46, lie = 78 * d;
  await S.ride(a, [[0, { x: x + 40 * d * k, y: y - 250 * k, r: lie - 50 * d, o: 0 }], [500, { o: 1 }], [2200, { x, y, r: lie }]], t => { const e = Math.sin(t / 2200 * Math.PI) * (1 - t / 2200); return { x: 26 * k * e * Math.sin(t / 330), r: 14 * e * Math.sin(t / 330 + 1) }; });
  for (let i = 0; i < 4; i++) {
    const z = S.add('snore', 30 * k, 30 * k, S.front); z.textContent = 'z'; z.style.fontSize = (25 + i * 5) * k + 'px';
    pause(300 + i * 850).then(() => S.dead || S.film(z, 2600, t => { const u = t / 2600; return { x: x + (18 + 16 * Math.sin(u * 5)) * d * k, y: y - (22 + 100 * u) * k, r: 12 * Math.sin(u * 6) * d, s: .5 + .8 * u, o: bump(u * .98 + .01) ** .6 }; }));
  }
  await S.film(a, 4400, t => { const e = swell(t, 0, 4400, 500), w = 1 - Math.cos(t / 4400 * TAU * 3); return { x, y: y - 1.6 * k * w * e, r: lie + 1.6 * w * e, sx: 1 + .03 * w * e }; });
  await S.ride(a, [[0, { x, y, r: lie }], [900, { y: up - 9 * k, r: -4 * d, sy: 1.05 }], [1250, { y: up, r: 0, sy: 1 }], [1800, {}]]);
  const go = S.strolling(x, x - d * 130 * k, 5, 13 * k); await S.film(a, 1700, t => { const p = go(t / 1700); return { x: p.x, y: up + p.dy, r: p.r }; });
};

/* Week 1: someone takes the sun's place, and the sun wants it back */
SCENES.sunswap = async S => {
  const k = S.k, [x, y] = S.sunAt(), g = S.add('glow', 150 * k, 150 * k), a = S.actor(S.me, 66, S.front); S.back.style.clipPath = 'none';
  S.film(g, 6200, t => { const e = swell(t, 0, 5900, 1000); return { x, y, s: .7 + .3 * e + .03 * Math.sin(t / 500) * e, o: e }; });
  S.move(S.sun, Array.from({ length: 380 }, (_, i) => ({ opacity: (1 - swell(i / 379 * 6200, 0, 6000, 900)).toFixed(3) })), 6200);
  await S.ride(a, [[0, { x, y, r: -130, s: 0 }], [950, { r: 5, s: 1.1 }], [1350, { r: 0, s: 1 }], [4900, {}], [6000, { r: 120, s: 0 }]], t => { const e = swell(t, 1000, 5100, 700); return { y: -4 * k * e * Math.sin(t / 420) ** 2, r: 6 * e * Math.sin(t / 420) }; });
  await S.wait(200);
};

/* Week 2: rolls in, bumps the clock, takes the long way round */
SCENES.trip = async S => {
  const k = S.k, d = S.flip, size = 62, a = S.actor(S.me, size, S.front), X = q => d > 0 ? q : S.W - q, y = S.line - size * k / 2 + 3 * k, box = S.letters(), [cx, , cw] = S.middle(box.copy.firstElementChild);
  const wall = d > 0 ? cx - cw / 2 - size * k * .42 : S.W - (cx + cw / 2) - size * k * .42, start = -70 * k, turn = (q, from) => d * (q - from) / (size * k * Math.PI) * 360, off = wall - 40 * k;
  pause(1330).then(() => S.dead || S.film(box.copy.firstElementChild, 1300, t => { const e = Math.exp(-t / 260) * Math.sin(t / 105) * smooth((1300 - t) / 500); return { x: 9 * d * k * e, r: 1.6 * d * e }; }));
  await S.ride(a, [[0, { x: X(start), y, r: turn(start, wall) }], [1400, { x: X(wall), r: 0, sx: .88, sy: 1.08 }], [2000, { x: X(off), r: -52 * d, sx: 1, sy: 1 }], [2700, { r: -44 * d }], [3250, { y: y + 5 * k, r: -6 * d, sx: 1.12, sy: .86 }]]);
  const far = cx + cw / 2 + 62 * k, land = d > 0 ? Math.min(far, S.W - 30 * k) : Math.min(S.W - (cx - cw / 2) + 40 * k, S.W - 26 * k), LEAP = 1350;
  await S.film(a, LEAP, t => { const u = t / LEAP, g = u * u * (3 - 2 * u), e = smooth(u * 6), f = smooth((1 - u) * 6); return { x: X(off + (land - off) * g), y: y + 5 * k * (1 - e) - 4 * 118 * k * g * (1 - g), r: -6 * d + 366 * d * g, sx: 1 + .12 * (1 - e) + .1 * (1 - f), sy: 1 - .14 * (1 - e) - .12 * (1 - f) }; });
  await S.ride(a, [[0, { x: X(land), y, r: 360 * d, sx: 1.1, sy: .88 }], [320, { sx: 1, sy: 1 }], [520, {}], [1500, { x: X(S.W + 120 * k), r: 360 * d + turn(S.W + 120 * k, land) }]]);
};

/* Week 3: lets themselves down from the arc */
SCENES.dangle = async S => {
  const k = S.k, d = S.flip, [x, top] = S.arc(.36 + .28 * S.r()), size = 78, rope = 62 * k, box = S.add('actor', 0, 0, S.front), t = el('div', 'thread'), a = S.actor(S.me, size, S.front), up = -(rope + size * k), len = 7000;
  S.front.style.clipPath = 'inset(' + (top - 1) + 'px -80px -80px -80px)';
  box.append(t, a); t.style.height = rope + 'px'; Object.assign(a.style, drawnAs(a, { ...REST, x: 0, y: rope + size * k * .42, r: 180 })); box.style.transformOrigin = '0 0';
  const down = curve([[0, { y: up }], [1100, { y: up * .42 }], [1500, { y: up * .4 }], [2500, { y: 4 * k }], [2900, { y: 0 }], [5700, {}], [6000, { y: 7 * k }], [len, { y: up }]]);
  const n = 420; await S.move(box, Array.from({ length: n + 1 }, (_, i) => { const at = len * i / n, w = 17 * d * smooth((at - 1500) / 1100) * smooth((6300 - at) / 1800) * Math.sin((at - 1500) / 290); return { transform: 'translate(' + x.toFixed(2) + 'px,' + top.toFixed(2) + 'px) rotate(' + w.toFixed(3) + 'deg) translateY(' + down(at).y.toFixed(2) + 'px)', opacity: 1 }; }), len);
};

/* Week 4: a balloon ride, over the clock and down the other side */
SCENES.balloon = async S => {
  const k = S.k, d = S.flip, hue = pick(['#ffa9a1', '#ffcf9e', '#a9d0ff', '#cdbbff', '#9be5d2'], S.r), b = S.add('float', 54 * k, 64 * k, S.front), t = S.add('thread', 1.5, 34 * k, S.front), a = S.actor(S.me, 72, S.front), long = 7600;
  b.style.background = 'radial-gradient(circle at 34% 28%, #fff 0 7%, transparent 9%), ' + hue; t.style.transformOrigin = '50% 50%'; S.front.style.clipPath = 'inset(-500px -60px ' + (document.querySelector('.dial').clientHeight - S.line) + 'px -60px)';
  const at = ms => { const u = ms / long; return { x: S.W / 2 + d * S.W * .3 * (2 * smooth(u) - 1) + Math.sin(ms / 640) * 7 * k, y: S.line + 90 * k - 304 * k * Math.sin(Math.PI * u) ** .8, s: Math.sin(ms / 640 + .7) * 8 }; };
  S.film(t, long, ms => { const p = at(ms); return { x: p.x - p.s * .4 * k, y: p.y + 48 * k, r: p.s }; }); S.film(a, long, ms => { const p = at(ms); return { x: p.x - p.s * k, y: p.y + 94 * k, r: p.s }; });
  await S.film(b, long, ms => { const p = at(ms); return { x: p.x, y: p.y, r: p.s * .6 }; });
};

/* Week 5: walks off with a digit, then thinks better of it */
SCENES.thief = async S => {
  const k = S.k, size = 74, box = S.letters(), c = box.chars[box.chars.length - 1], a = S.actor(S.me, size), [x] = S.middle(c), low = S.line + size * k * .6, half = S.line + size * k * .12, y = S.line - size * k * .42, up = -size * k * .74, out = S.W - x + 90 * k;
  const gone = curve([[0, { x: 0 }], [2400, {}], [4600, { x: out }], [5300, {}], [7600, { x: 0 }], [9200, {}]]), step = t => { const w = Math.PI * 7 * gone(t).x / out; return [9 * k * Math.sin(w) ** 2, 6 * Math.sin(w)]; };
  S.fade(box.side, 1, 0, 500, 2300); pause(7300).then(() => S.dead || S.fade(box.side, 0, 1, 600));
  S.ride(c, [[0, {}], [1250, {}], [1950, { y: up }], [7700, {}], [8500, { y: 0 }], [9200, {}]], t => { const [h, r] = step(t); return { x: gone(t).x, y: -h, r: -r * 1.1 }; });
  await S.ride(a, [[0, { x, y: low }], [800, { y: half }], [1200, {}], [1900, { y }], [8000, {}], [8900, { y: low }], [9200, {}]], t => { const [h, r] = step(t); return { x: gone(t).x, y: -h, r }; });
};

/* Week 7: under the sheet */
SCENES.ghost = async S => {
  const k = S.k, d = S.flip, sheet = drawing('ghost') || pick(fun.drawings, S.r), a = S.actor(S.me, 100, S.front), g = S.actor(sheet, 112, S.front), x = S.W / 2, y = S.line - 118 * k, long = 8200;
  const at = curve([[0, { x: x - d * S.W * .66, y }], [2600, { x }], [6300, {}], [long, { x: x + 40 * d * k, y: y - 150 * k }]]), pose = t => { const p = at(t); p.y += Math.sin(t / 430) * 7 * k; p.r = Math.sin(t / 560) * 6; return p; };
  const under = t => swell(t, 3000, 5900, 800);
  S.film(a, long, t => Object.assign(pose(t), { o: under(t), s: .94 + .06 * under(t) }));
  await S.film(g, long, t => { const u = under(t); return Object.assign(pose(t), { o: .94 * (1 - u) * smooth(t / 700) * smooth((long - t) / 1100), s: 1 + .16 * u }); });
};

/* Week 8: special delivery */
SCENES.delivery = async S => {
  const k = S.k, d = -S.flip, bird = S.actor(drawing('pigeon') || pick(fun.drawings, S.r), 66, S.front), t = S.add('thread', 1.5, 30 * k), a = S.actor(S.me, 72), high = S.line - 176 * k, long = 5600, let_go = long * .47, g = .0011 * k; t.style.transformOrigin = '50% 50%';
  const at = ms => { const q = ms / long; return [S.W / 2 - d * (S.W / 2 + 90 * k) * (1 - 2 * q), high + Math.sin(ms / 380) * 7 * k - 44 * k * smooth((ms - let_go) / 1800)]; }, sway = ms => Math.sin(ms / 400) * 9;
  const held = ms => { const [x, y] = at(ms), s = sway(ms); return { x: x - s * .5 * k, y: y + 86 * k, r: s }; }, p0 = held(let_go), p1 = held(let_go - 10), drop = 900;
  S.film(bird, long, ms => { const [x, y] = at(ms); return { x, y, r: Math.sin(ms / 190) * 4, sx: d > 0 ? 1 : -1 }; });
  S.film(t, let_go + 500, ms => { const [x, y] = at(Math.min(ms, long)), s = sway(ms); return { x, y: y + 40 * k, r: s, o: 1 - smooth((ms - let_go) / 450) }; });
  await S.film(a, let_go + drop, ms => { if (ms <= let_go) return held(ms); const u = ms - let_go; return { x: p0.x + (p0.x - p1.x) / 10 * u, y: p0.y + (p0.y - p1.y) / 10 * u + g * u * u / 2, r: p0.r + (p0.r - p1.r) / 10 * u * Math.exp(-u / 400) }; });
  const x = Math.max(60 * k, Math.min(S.W - 60 * k, p0.x + (p0.x - p1.x) / 10 * drop)), low = S.line + 60 * k, y = S.line - 92 * k; await S.wait(500);
  await S.ride(a, [[0, { x, y: low }], [1100, { y }], [1500, {}], [2200, { x: x + 9 * d * k, r: 13 * d }], [3000, {}], [3900, { x, y: low, r: 0 }]]);
};

/* Week 9: lunch */
SCENES.snack = async S => {
  const k = S.k, a = S.actor(S.me, 118), food = S.actor(drawing(pick(['samosa', 'chai'], S.r)) || pick(fun.drawings, S.r), 48, S.front), x = S.W * (.36 + .28 * S.r()), top = S.line - 84 * k, y = S.line - 104 * k, low = S.line + 74 * k, half = S.line - 44 * k;
  S.ride(food, [[0, { x, y: top - 130 * k, r: -50, o: 0 }], [500, { o: 1 }], [1500, { y: top + 3 * k, r: 5 }], [1850, { y: top, r: 0 }], [3650, {}], [4250, { x: x + 4 * k, y: y + 26 * k, r: 30, s: 0 }], [4300, {}]]);
  await S.ride(a, [[0, { x: x + 8 * k, y: low }], [2100, {}], [3000, { y: half }], [3500, {}], [4200, { x, y: y - 3 * k, s: 1.08 }], [4600, { y, s: 1.03 }], [7000, {}], [7500, { s: 1 }], [8500, { y: low }]], t => { const e = swell(t, 4500, 7200, 500), w = Math.sin(t / 150) ** 2; return { y: 2.5 * k * w * e, sy: -.05 * w * e, sx: .04 * w * e, r: 2.5 * Math.sin(t / 300) * e }; });
};

/* Week 10: totality */
SCENES.eclipse = async S => {
  const k = S.k, [x, y] = S.sunAt(), night = el('div', 'night'), ring = S.add('corona', 74 * k, 74 * k, S.front), a = S.actor(S.me, 92, S.front), d = x > S.W / 2 ? 1 : -1, dark = picture(S.me), root = document.documentElement.style, long = 9600;
  dark.alt = ''; dark.style.filter = 'brightness(.03)'; a.append(dark); document.querySelector('.sky').after(night); S.extras.push(night);
  S.stars = root.getPropertyValue('--stars'); pause(1500).then(() => S.dead || root.setProperty('--stars', '1')); pause(6700).then(() => S.dead || root.setProperty('--stars', S.stars));
  S.film(night, long, t => ({ o: .86 * smooth((t - 300) / 3000) * smooth((8900 - t) / 2300) }));
  S.film(ring, long, t => { const e = swell(t, 3000, 7000, 900); return { x, y, s: .85 + .2 * e + .02 * Math.sin(t / 300) * e, o: e }; });
  S.move(dark, Array.from({ length: 200 }, (_, i) => ({ opacity: (1 - smooth((i / 199 * long - 4600) / 1100)).toFixed(3) })), long);
  await S.ride(a, [[0, { x: d > 0 ? S.W + 80 * k : -80 * k, y: y - 26 * k, r: 10 * d }], [3500, { x, y, r: 0 }], [6700, {}], [long, { x: d > 0 ? -90 * k : S.W + 90 * k, y: y - 50 * k, r: -16 * d }]]);
};

/* Week 11: gravity takes a break */
SCENES.floating = async S => {
  const k = S.k, box = S.letters(), d = S.flip, a = S.actor(S.me, 84, S.front), bits = [...box.chars, box.side], long = 7600;
  const parts = bits.map((b, i) => { const w = [(S.r() - .5) * 50 * k, (-34 - 62 * S.r()) * k, (S.r() - .5) * 80, S.r() * 6], late = i * 130; return S.film(b, long, t => { const e = smooth((t - 200 - late) / 2600) * smooth((7000 - (bits.length - i) * 90 - t) / 2300); return { x: e * (w[0] + 8 * k * Math.sin(t / 900 + w[3])), y: e * (w[1] + 7 * k * Math.sin(t / 700 + w[3])), r: e * (w[2] + 8 * Math.sin(t / 1000 + w[3])) }; }); });
  S.film(a, long, t => { const u = t / long; return { x: S.W / 2 + d * (u - .5) * (S.W + 170 * k), y: S.line - (62 + 70 * u) * k + Math.sin(t / 760) * 12 * k, r: d * (230 * u - 70) }; });
  await Promise.all(parts);
};

/* Week 6: round and round the clock, in front of it and behind it */
SCENES.orbit = async S => {
  const k = S.k, d = S.flip, near = S.actor(S.me, 70, S.front), far = S.actor(S.me, 70), long = 7000, turns = 2.5, cx = S.W / 2, cy = S.line - 46 * k; S.back.style.clipPath = 'none';
  const at = t => { const q = t / long, g = q + Math.sin(q * TAU) * -.06, w = g * turns * TAU - Math.PI, open = smooth(q * 4) * smooth((1 - q) * 4), rx = S.W * .47 + (1 - open) * S.W * .45, up = Math.sin(w); return { up, x: cx + d * Math.cos(w) * rx, y: cy + up * 20 * k - Math.cos(w) * d * 9 * k, r: Math.cos(w) * 12 * d, s: 1 + up * .24, o: up >= 0 ? 1 : 1 + up * .2 }; };
  S.film(far, long, t => { const p = at(t); return p.up > .12 ? { ...p, o: 0 } : p; }); await S.film(near, long, t => { const p = at(t); return p.up < -.12 ? { ...p, o: 0 } : p; });
};

/* News: the sheet changed while nobody was looking. A quiz turns the mood, a cancelled class turns it back. */
const newsFaces = (bad, me, r) => { const one = (m, not) => pick(withMood(m).filter(p => p !== not).concat(fun.people.length ? [] : fun.drawings), r) || me, first = one(bad ? 'sunny' : 'rain'); return [first, one(bad ? 'thunder' : 'breeze', first)]; };
SCENES.news = async S => {
  const k = S.k, bad = S.news ? S.news.bad : true, size = 120, x = S.W / 2, y = S.line - 96 * k, low = S.line + 74 * k, b = S.actor(S.faces[1], size), a = S.actor(S.faces[0], size), p = S.add('paper', 104 * k, 128 * k, S.front), long = bad ? 9400 : 9000;
  p.append(el('b', '', S.news ? S.news.word : 'Quiz'), el('i'), el('i'), el('i')); p.style.fontSize = 23 * k + 'px';
  /* the paper drifts down like a leaf, rests over the face, and slides away */
  S.film(p, 6600, t => { const u = Math.min(1, t / 3900) , g = smooth(Math.max(0, (t - 1500) / 2400)), e = (1 - g) ** 1.2, off = curveOut((t - 4900) / 1500); return { x: x + Math.sin(t / 330) * 44 * k * e + 50 * k * off, y: -210 * k + (y + 210 * k) * g + (S.line + 250 * k - y) * off, r: Math.sin(t / 330 + .6) * 19 * e + 34 * off, o: smooth((t - 1500) / 300) * smooth((6500 - t) / 500) }; });
  S.ride(a, [[0, { x, y: low }], [900, { y: y - 4 * k }], [1250, { y }], [3950, {}], [4350, { o: 0 }], [4400, {}]], t => { const e = swell(t, 1200, 3800, 600); return { y: -4 * k * e * Math.sin(t / 330) ** 2, r: 5 * e * Math.sin(t / 330) }; });
  if (bad) await S.ride(b, [[0, { x, y, o: 0 }], [3900, {}], [4300, { o: 1 }], [6000, {}], [7000, { y: y + 7 * k, r: -7 }], [8000, { y: y + 8 * k, r: -8 }], [long, { y: low, r: -4 }]]);
  else await S.ride(b, [[0, { x, y, o: 0 }], [3900, {}], [4300, { o: 1 }], [8000, {}], [long, { y: low }]], t => { const e = swell(t, 5700, 8000, 500); return { y: -20 * k * e * Math.sin(t / 260) ** 2, r: 7 * e * Math.sin(t / 260) }; });
};
const curveOut = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (2 - u);

/* Only in the right weather */
const inWeather = () => typeof weather === 'undefined' || !weather ? '' : weather.sky === 'rain' || weather.sky === 'storm' ? 'umbrella' : weather.sky === 'fog' ? 'lost' : weather.band === 'cold' ? 'brr' : weather.band === 'hot' ? 'droop' : '';
SCENES.umbrella = async S => {         // floats down under it, waits a moment, strolls off dry
  const k = S.k, d = S.flip, u = S.add('brolly', 118 * k, 110 * k, S.front), a = S.actor(S.me, 66, S.front), x0 = S.W * (d > 0 ? .3 : .7), x = x0 + d * S.W * .2, y = S.line - 33 * k, gap = 62 * k, two = pick([['#ffa9a1', '#ffe0a0'], ['#a9d0ff', '#fbf6ff'], ['#cdbbff', '#ffb0d9']], S.r);
  u.style.setProperty('--c1', two[0]); u.style.setProperty('--c2', two[1]);
  const FALL = 4000, STAY = 1300, WALK = 3000, go = S.strolling(x, x + d * S.W, 8, 7 * k);
  const at = t => { if (t < FALL) { const g = smooth(t / FALL * .5 + .5) * 2 - 1, w = Math.sin(t / 430) * (1 - g); return { x: x0 + (x - x0) * g + w * 17 * k, y: y - (1 - g) * 220 * k, r: w * 8, o: smooth(t / 500) }; } if (t < FALL + STAY) return { x, y, r: -7 * d * bump((t - FALL) / STAY), o: 1 }; const p = go((t - FALL - STAY) / WALK); return { x: p.x, y: y + p.dy, r: p.r, o: 1 }; };
  S.film(u, FALL + STAY + WALK, t => { const p = at(t), q = at(Math.max(0, t - 90)); return { ...p, x: p.x + (q.r - p.r) * .4 * k, y: p.y - gap, r: q.r * .8 }; }); await S.film(a, FALL + STAY + WALK, at);
};
SCENES.lost = async S => {             // there, and there, and there
  const k = S.k, a = S.actor(S.me, 104), clear = picture(S.me), y = S.line - 92 * k; clear.alt = ''; a.firstChild.style.filter = 'blur(' + 8 * k + 'px)'; a.append(clear);
  for (const [x, d, ms] of [[S.W * .24, 1, 2700], [S.W * .74, -1, 2700], [S.W * .5, 1, 3400]]) {
    S.move(clear, Array.from({ length: 160 }, (_, i) => ({ opacity: swell(i / 159, .14, .86, .28).toFixed(3) })), ms);
    await S.film(a, ms, t => { const u = t / ms; return { x: x + (u - .5) * 26 * d * k, y: y + 6 * k * (1 - smooth(u * 2)), r: d * (-8 + 19 * smooth((u - .3) / .4)), o: .95 * swell(u, 0, 1, .36) }; });
  }
};
SCENES.brr = async S => {              // wrapped up, breath showing
  const k = S.k, x = S.W * (.36 + .28 * S.r()), a = S.actor(S.me, 116), b = S.add('blanket', 136 * k, 92 * k), y = S.line - 92 * k, by = S.line - 34 * k, low = 150 * k, long = 7400, rise = [[0, low], [1200, 0], [long - 1100, 0], [long, low]].map(([t, v]) => [t, { y: v }]);
  for (let i = 0; i < 4; i++) { const p = S.add('breath', 26 * k, 26 * k, S.front); pause(1300 + i * 1200).then(() => S.dead || S.film(p, 2200, t => { const u = t / 2200; return { x: x + (24 + 62 * u) * k, y: y + (8 - 40 * u) * k, s: .4 + 1.8 * u, o: .85 * bump(Math.min(1, u * .8 + .2 * u * u)) }; })); }
  const rock = t => swell(t, 1100, long - 1000, 700) * Math.sin(t / 170);
  S.ride(b, rise, t => ({ x: x - rock(t) * .8 * k, y: by })); await S.ride(a, rise, t => ({ x: x + rock(t) * 1.6 * k, y, r: rock(t) * 1.5 }));
};
SCENES.droop = async S => {            // the clock melts, someone watches it go
  const k = S.k, { chars } = S.letters(), a = S.actor(S.me, 92), x = S.W * .5, y = S.line - 118 * k, low = S.line + 64 * k, long = 7600; chars.forEach(c => { c.style.transformOrigin = '50% 0'; });
  chars.map((c, i) => { const w = [.22 + .18 * S.r(), S.r() * 16 - 8, S.r() * 6]; S.film(c, long, t => { const e = smooth((t - 200 - i * 160) / 3000) * smooth((7300 - t) / 1700); return { sx: 1 - .07 * e, sy: 1 + e * (w[0] + .04 * Math.sin(t / 600 + w[2])), q: e * (w[1] + 2 * Math.sin(t / 800 + w[2])) }; }); });
  await S.ride(a, [[0, { x, y: low }], [700, {}], [2100, { y }], [2700, {}], [3500, { r: 7 }], [4500, { y: y + 3 * k, r: -7 }], [5200, {}], [6700, { y: low, r: 0 }], [long, {}]]);
};

/* Week 12: colours */
SCENES.colours = async S => {
  const k = S.k, hues = ['#ffcf9e', '#ffa9a1', '#9be5d2', '#cdbbff', '#cbe89c', '#a9d0ff', '#ffb0d9', '#ffe0a0'], x = S.W / 2, y = S.line - 92 * k, box = S.letters(), a = S.actor(S.me, 122, S.front); S.back.style.clipPath = 'none';
  const burst = (n, after, spread) => Promise.all(Array.from({ length: n }, (_, i) => {
    const w = (30 + 70 * S.r()) * k, s = S.add('splash', w, w), t0 = i / n * TAU + S.r(), q = (.45 + .55 * S.r()) * spread * k, late = S.r() * 260; s.style.background = pick(hues, S.r);
    return pause(after + late).then(() => S.dead ? nothing() : S.film(s, 3600, t => { const u = t / 3600, g = 1 - (1 - u) ** 4; return { x: x + Math.cos(t0) * q * g, y: y + Math.sin(t0) * q * .74 * g + 16 * k * u * u, s: .15 + 1.1 * g, o: .92 * smooth(u * 9) * smooth((1 - u) * 1.35) }; }));
  }));
  box.chars.forEach((c, i) => S.move(c, [{ color: '#fbf6ff' }, { color: hues[(i * 3) % hues.length], offset: .18 }, { color: hues[(i * 3 + 2) % hues.length], offset: .72 }, { color: '#fbf6ff' }], 6400, { easing: 'ease-in-out' }));
  const all = [burst(16, 0, 150), burst(12, 1100, 170)];
  await S.ride(a, [[0, { x, y, r: -30, s: 0 }], [900, { r: 4, s: 1.1 }], [1300, { r: 0, s: 1 }], [4700, {}], [5700, { r: 40, s: 0 }]], t => { const e = swell(t, 1100, 4900, 600); return { y: -12 * k * e * Math.sin(t / 300) ** 2, r: 9 * e * Math.sin(t / 300) }; });
  await Promise.all(all); await S.wait(300);
};

/* Week 13: take a bow */
SCENES.bow = async S => {
  const k = S.k, props = shuffled(fun.drawings, 'bow' + S.r()).filter(x => x !== S.me).slice(0, 4), y = S.line - 32 * k, all = [props[0], props[1], S.me, props[2], props[3]].filter(Boolean), n = all.length, mid = (n - 1) / 2, long = 9000;
  S.move(S.clock, Array.from({ length: 200 }, (_, i) => ({ opacity: (1 - .88 * swell(i / 199 * long, 0, long - 100, 900)).toFixed(3) })), long);
  await Promise.all(all.map((p, i) => {
    const star = p === S.me, e = S.actor(p, star ? 84 : 56, S.front), at = S.W * (i + .5) / n, h = star ? y - 12 * k : y, late = Math.abs(i - mid) * 170, side = (i - mid || .4) * 5, off = i < n / 2 ? -80 * k : S.W + 80 * k, go = S.strolling(off, at, 6, 12 * k);
    return S.film(e, long, t => {
      const p = go((t - 200 - late) / 2300), b = bump((t - 3500 - i * 60) / 1500) + bump((t - 5200 - i * 60) / 1500), out = curveOut((t - 7300 - late * .7) / 1300);
      return { x: p.x, y: h + p.dy + 10 * k * b - 26 * k * bump((t - 6900 - late * .7) / 1100) + out * (S.line + 120 * k - h), r: p.r + side * b, sx: 1 + .05 * b, sy: 1 - .26 * b, o: 1 - smooth((out - .55) / .45) };
    });
  }));
};

/* Playing one. A tap while it plays takes a photo. */
const spring = 'cubic-bezier(.2,1.3,.4,1)';
const inView = () => { const d = document.querySelector('.dial').getBoundingClientRect(); return !document.hidden && d.width > 0 && d.top > -d.height * .35 && d.bottom < innerHeight + d.height * .35; };
async function play(name, me, seed, news) {
  if (playing || rising || turning || !fun || !SCENES[name] || !me || !inView()) return false;
  playing = true; lastPlayed = name;
  const S = build(seeded(seed), me); S.news = news; S.faces = name === 'news' ? newsFaces(news ? news.bad : true, me, S.r) : [];
  try {
    await Promise.all([...new Set([me, ...S.faces, ...(['ghost', 'delivery', 'snack', 'bow'].includes(name) ? fun.drawings : [])])].map(p => { const i = new Image(); i.src = p.from + p.file; return i.decode().catch(() => {}); }));
    if (CALM.matches) { const a = S.actor(me, 110); await S.film(a, 4000, t => ({ x: S.W / 2, y: S.line - 70 * S.k, o: swell(t, 0, 4000, 600) })); }
    else await Promise.race([SCENES[name](S), new Promise(done => { S.caught = done; stageNow = S; })]);
  } finally { stageNow = null; S.clear(); $('front').style.clipPath = ''; playing = false; }
  return true;
}
let stageNow = null;
document.querySelector('.dial').addEventListener('click', async e => {
  const S = stageNow; if (!S || lastPlayed === 'news' || SMALL.includes(lastPlayed)) return;
  const who = [...document.querySelectorAll('.stage .actor img')].find(i => i.src.endsWith(S.me.from + S.me.file)); if (!who) return;
  const b = who.getBoundingClientRect(); if (Math.hypot(e.clientX - b.x - b.width / 2, e.clientY - b.y - b.height / 2) > Math.max(48, b.width * .6)) return;
  stageNow = null; S.dead = true; S.moves.forEach(a => a.pause());
  const flash = el('div', 'flash'), p = el('div', 'polaroid'), shot = el('div'), pic = picture(S.me), t = now();
  pic.alt = ''; shot.append(pic); p.append(shot, el('p', '', shortDay(dayKey(t)).replace(',', '') + ', ' + clockText(minutesOf(t)))); document.body.append(flash);
  await flash.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 90, easing: 'ease-in', fill: 'both' }).finished;
  flash.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 800, easing: 'cubic-bezier(.3,0,.4,1)', fill: 'both' }).onfinish = () => flash.remove();
  twin = null; $('back').replaceChildren(); $('front').replaceChildren(p); $('front').style.clipPath = ''; S.extras.forEach(x => x.remove()); S.moves.forEach(a => a.cancel()); S.clock.classList.remove('ghosted'); if (S.stars !== undefined) document.documentElement.style.setProperty('--stars', S.stars);
  const lean = S.flip * 6;
  await p.animate([{ transform: 'scale(1.18) rotate(0deg)', easing: spring }, { transform: 'scale(1) rotate(' + lean + 'deg)' }], { duration: 700, fill: 'both' }).finished;
  await pause(2300);
  await p.animate([{ transform: 'translateY(0) rotate(' + lean + 'deg)' }, { transform: 'translateY(75vh) rotate(' + lean * 4 + 'deg)' }], { duration: 950, easing: 'cubic-bezier(.5,0,.8,.6)', fill: 'both' }).finished;
  S.caught();
});

/* When */
function week(key) {                   // 0 before term, then 1 to 13 and on
  const first = sessions.find(s => s.type === 'Class'); if (!first) return 0;
  return Math.max(0, Math.floor((keyMs(mondayOf(key)) - keyMs(mondayOf(first.date))) / (7 * DAY)) + 1);
}
function known(key) { return RUNNING_ORDER.slice(0, Math.min(RUNNING_ORDER.length, OPENERS + Math.max(0, week(key) - 1))); }
function draft(key, i) {               // small things a fifth of the time, otherwise often this week's new one
  const r = seeded('bill' + key + ':' + i), all = known(key);
  if (r() < .2) return pick(SMALL, r);
  return r() < .3 ? all[all.length - 1] : pick(all, r);
}
function bill(key, i) {                // the same answer on every phone, and not the one before it
  const name = draft(key, i), before = draft(key, i - 1);
  return name === before ? pick(known(key).filter(x => x !== name), seeded('swap' + key + i)) : name;
}
function secretMinutes(key) {          // some days none, most days a handful, now and then a lot
  const r = seeded('minutes' + key), mood = r(), n = mood < .1 ? 0 : mood > .92 ? 11 : 4 + Math.floor(r() * 4), out = [];
  for (let tries = 0; out.length < n && tries < 200; tries++) { const s = Math.floor((500 + r() * 900) * 60); if (out.every(x => Math.abs(x - s) > 1500)) out.push(s); }
  return out.sort((a, b) => a - b);
}
const turnOf = (key, i) => Math.round(keyMs(key) / DAY) * 14 + i;
function perform(key, min, i, seed) { const out = inWeather(), name = out && seeded('sky' + key + i)() < .3 ? out : bill(key, i); return play(name, cast(key, min, turnOf(key, i), seeded('who' + key + ':' + i), name), seed); }

const FINALE = ['colours', 'bow'];      // these two keep for the end of the term
let pouring = false, called = false, before = [];
const got = new Map(), face = p => { if (!got.has(p)) { const i = new Image(); i.src = p.from + p.file; got.set(p, i.decode().then(() => i, () => null)); } return got.get(p); }, faces = () => { if (fun) fun.people.forEach(face); };
async function summon() {              // anyone, doing anything, now
  if (!fun || called) return;
  called = true;
  try {
    while (busy()) await pause(120);
    if (document.querySelector('.dial').getBoundingClientRect().top < 0) { scrollTo({ top: 0, behavior: CALM.matches ? 'auto' : 'smooth' }); for (let n = 0; n < 40 && scrollY > 2; n++) await pause(50); }
    await pause(300);
    const all = fun.people.length ? fun.people : fun.drawings, acts = RUNNING_ORDER.filter(x => !DRAWN_ONLY.includes(x) && !FINALE.includes(x)).concat(inWeather() || []);
    const who = pick(all.filter(p => p !== before[0]), Math.random), what = pick(acts.filter(x => x !== before[1]), Math.random);
    before = [who, what]; called = false;
    await play(what, who, 'code' + Date.now());
  } finally { called = false; }
}
async function pour() {                // everyone once, on a single layer, so it stays light on any phone
  if (!fun || pouring) return;
  pouring = true;
  const sheet = el('canvas', 'shower');
  try {
    while (rising || turning || playing) await pause(120);
    faces();
    sheet.setAttribute('aria-hidden', 'true'); document.body.append(sheet);
    const W = sheet.clientWidth, H = sheet.clientHeight, d = Math.min(1.5, devicePixelRatio || 1), c = sheet.getContext('2d'), first = Math.random(), still = CALM.matches;
    sheet.width = Math.round(W * d); sheet.height = Math.round(H * d);
    const drops = shuffled(fun.people.length ? fun.people : fun.drawings, 'pour' + Date.now()).map((p, n) => {
      const near = Math.random(), size = (62 + 62 * near) * Math.min(1.35, Math.max(1, W / 700)), q = { near, size, from: n * 130, x: (first + n * .618034) % 1 * (W + size * .4) - size * .2, tilt: Math.random() * .62 - .31, turn: Math.random() * TAU, long: 5400 - 2000 * near, there: Math.random() * H, art: undefined, at: -1 };
      face(p).then(i => {              // drawn once at its final size, shadow included, then only moved
        if (!i) { q.art = null; return; }
        const o = document.createElement('canvas'), g = o.getContext('2d'), k = Math.min(size / i.naturalWidth, size / i.naturalHeight) * d, w = i.naturalWidth * k, h = i.naturalHeight * k, edge = 14 * d;
        o.width = Math.ceil(w + edge * 2); o.height = Math.ceil(h + edge * 2); g.imageSmoothingQuality = 'high'; g.shadowColor = 'rgba(4,3,18,.42)'; g.shadowBlur = 9 * d; g.shadowOffsetY = 5 * d; g.drawImage(i, edge, edge, w, h); q.art = o;
      });
      return q;
    }).sort((a, b) => a.near - b.near);
    await new Promise(done => {
      let spent = 0, last = 0;
      const step = t => {
        spent += last ? Math.min(64, t - last) : 0; last = t;
        c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, sheet.width, sheet.height);
        let left = 0;
        for (const q of drops) {
          if (q.art === null) continue;
          if (q.at < 0) { left++; if (!q.art || spent < q.from) continue; q.at = spent; }      // falls as soon as its own picture is here
          const ms = spent - q.at, u = ms / q.long; if (u >= 1) continue;
          left++;
          const x = q.x + (still ? 0 : Math.sin(ms / 620 + q.turn) * 15), y = still ? q.there : -q.size + (H + 2 * q.size) * (.72 * u + .28 * u * u), r = q.tilt + (still ? 0 : Math.sin(ms / 540 + q.turn) * .23), cos = Math.cos(r), sin = Math.sin(r);
          c.globalAlpha = still ? swell(u, 0, 1, .3) : 1; c.setTransform(cos, sin, -sin, cos, x * d, y * d); c.drawImage(q.art, -q.art.width / 2, -q.art.height / 2);
        }
        if (left && spent < 40000) requestAnimationFrame(step); else done();
      };
      requestAnimationFrame(step);
    });
  } finally { sheet.remove(); pouring = false; }
}

const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return store[k]; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { store[k] = v; } } };
let due = 0, dueFor = '', shared = '';
/* What this phone already knows about the coming week. Anything new is news, once. */
let read = '', fresh = null, freshAt = 0;
function checkNews(key) {
  if (read === edition) return; read = edition;
  const until = addDays(key, 7), soon = sessions.filter(s => s.date >= key && s.date <= until), id = s => [s.off ? 'off' : s.type, s.date, s.title].join('|');
  const notable = soon.filter(s => s.status === 'Cancelled' || (heavy(s) && s.type !== 'Exam')), ids = notable.map(id), old = store.get('knows');
  if (!old) { store.set('knows', JSON.stringify(ids)); return; }
  let had = []; try { had = JSON.parse(old); } catch (e) { /* start again */ }
  const s = notable.find(x => !had.includes(id(x)));
  if (s) { fresh = { bad: !s.off, word: s.off ? 'Cancelled' : s.type, ids }; freshAt = Date.now() + 2500 + Math.random() * 4000; }
  else store.set('knows', JSON.stringify(ids));
}
setInterval(() => {
  if (!fun || !sessions || !ready() || busy() || shownOff) return;
  const ms = now(), key = dayKey(ms), min = minutesOf(ms), sec = Math.floor(min * 60);
  checkNews(key);
  if (fresh && Date.now() >= freshAt && inView()) { const n = fresh; fresh = null; store.set('knows', JSON.stringify(n.ids)); play('news', pick(fun.drawings.concat(fun.people), Math.random), 'news' + key + n.word, n); return; }
  /* the same second for everyone who is looking */
  const i = secretMinutes(key).findIndex(s => sec >= s && sec < s + 2);
  if (i >= 0 && shared !== key + i) { shared = key + i; perform(key, min, 2 + i, 'shared' + key + i); return; }
  /* and one for you, each half of the day: not always on the first look, never at the same moment */
  const half = key + (min < 720 ? 'a' : 'p');
  if (store.get('seen') === half) return;
  if (dueFor !== half) { dueFor = half; const again = store.get('looked') === half; store.set('looked', half); due = again || Math.random() < .7 ? Date.now() + 3500 + Math.random() * 21000 : Infinity; }
  if (Date.now() >= due && inView()) { store.set('seen', half); perform(key, min, min < 720 ? 0 : 1, 'half' + half); }
}, 1000);

/* ?scene=peek plays one on demand, ?scene=all plays every one; &face=b14 picks who */
const shownOff = params.get('scene');
if (shownOff) (async () => {
  while (!fun || !sessions || !ready() || busy()) await pause(200);
  const list = shownOff === 'all' ? [...SMALL, ...RUNNING_ORDER, 'news', 'umbrella', 'lost', 'brr', 'droop'] : [shownOff], key = dayKey(now()), min = minutesOf(now());
  for (let n = 0; n < list.length; n++) { await pause(900); while (busy()) await pause(100); const who = fun.people.find(p => p.file === params.get('face') + '.webp'); await play(list[n], who || cast(key, min, turnOf(key, n), seeded('show' + n + key), list[n]), 'show' + list[n]); }
  document.body.dataset.done = '1';
})();
