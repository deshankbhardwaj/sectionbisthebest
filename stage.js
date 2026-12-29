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

/* The set */
const nothing = () => new Promise(() => {});
function build(r, me) {
  const dial = document.querySelector('.dial'), W = dial.clientWidth, H = dial.clientHeight, k = W / 360, line = 186 * k;
  const back = $('back'), front = $('front'), clock = $('face'), sun = $('sun');
  back.style.clipPath = 'inset(-500px -60px ' + (H - line) + 'px -60px)';
  const S = { W, k, line, r, me, back, front, clock, sun, dead: false, moves: [], extras: [], flip: r() < .5 ? -1 : 1 };
  S.arc = (f, out) => [180 * k - (158 * k + (out || 0)) * Math.cos(Math.PI * f), line - (150 * k + (out || 0)) * Math.sin(Math.PI * f)];
  S.sunAt = () => { const h = sun.querySelector('.halo').getBoundingClientRect(), d = dial.getBoundingClientRect(); return [h.x + h.width / 2 - d.x, h.y + h.height / 2 - d.y]; };
  S.wait = async ms => { await new Promise(ok => setTimeout(ok, ms)); if (S.dead) await nothing(); };
  S.move = async (what, frames, duration, more) => {
    const a = what.animate(frames, Object.assign({ duration, easing: 'linear', fill: 'both' }, more));
    S.moves.push(a);
    try { await a.finished; } catch (e) { /* stopped */ }
    if (S.dead) await nothing();
  };
  S.add = (cls, w, h, layer) => {
    const e = el('div', cls); e.style.width = w + 'px'; e.style.height = h + 'px'; (layer || back).append(e);
    e.at = (x, y, turn, sx, sy) => 'translate(' + (x - w / 2).toFixed(1) + 'px,' + (y - h / 2).toFixed(1) + 'px) rotate(' + (turn || 0) + 'deg) scale(' + (sx === undefined ? 1 : sx) + ',' + (sy === undefined ? (sx === undefined ? 1 : Math.abs(sx)) : sy) + ')';
    return e;
  };
  S.actor = (item, size, layer) => { const e = S.add('actor', size * k, size * k, layer); const p = picture(item); p.alt = ''; e.append(p); e.style.transform = e.at(-900, 0); return e; };
  S.letters = () => {                  // the clock taken apart, so its digits can be moved
    const copy = clock.cloneNode(true); copy.removeAttribute('id'); copy.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
    const hm = copy.firstElementChild, chars = [...hm.textContent].map(c => el('span', 'char', c));
    hm.replaceChildren(...chars); copy.classList.remove('ghosted'); clock.after(copy); S.extras.push(copy); clock.classList.add('ghosted');
    const ss = copy.lastElementChild.lastElementChild, keep = setInterval(() => { if (S.dead) clearInterval(keep); else ss.textContent = $('ss').textContent; }, 200);
    return { copy, chars, side: copy.lastElementChild };
  };
  S.middle = e => { const b = e.getBoundingClientRect(), d = dial.getBoundingClientRect(); return [b.x + b.width / 2 - d.x, b.y + b.height / 2 - d.y, b.width]; };
  S.clear = () => {
    S.dead = true; S.moves.forEach(a => a.cancel()); back.replaceChildren(); front.replaceChildren(); S.extras.forEach(e => e.remove());
    clock.classList.remove('ghosted'); document.documentElement.style.setProperty('--stars', S.stars || ''); skyAt = -1; drawSky(minutesOf(now()));
  };
  return S;
}
const spring = 'cubic-bezier(.2,1.55,.4,1)', soft = 'cubic-bezier(.45,0,.25,1)', fall = 'cubic-bezier(.55,0,.9,.5)', lift = 'cubic-bezier(.15,.6,.4,1)';
const f = (transform, offset, easing) => Object.assign({ transform }, offset === undefined ? {} : { offset }, easing ? { easing } : {});

/* Small things: did you see that? */
SCENES.shiver = async S => {
  const { chars } = S.letters(); await S.wait(60);
  await Promise.all(chars.map((c, i) => S.move(c, [f('none'), f('translate(1px,-3px) rotate(-3deg)', .2), f('translate(-1px,2px) rotate(3deg)', .4), f('translate(1px,-1px) rotate(-2deg)', .6), f('none')], 420, { delay: i * 45 })));
};
SCENES.blink = async S => {
  await S.move(S.sun, [{ opacity: 1 }, { opacity: 0, offset: .08 }, { opacity: 0, offset: .3 }, { opacity: 1, offset: .36 }, { opacity: 1, offset: .55 }, { opacity: 0, offset: .6 }, { opacity: 0, offset: .72 }, { opacity: 1, offset: .78 }, { opacity: 1 }], 1500, { fill: 'none' });
};
SCENES.almost = async S => {           // the top of a head, gone at once
  const a = S.actor(S.me, 118), x = S.W * (.3 + .4 * S.r());
  await S.move(a, [f(a.at(x, S.line + 70 * S.k), 0, lift), f(a.at(x, S.line - 36 * S.k), .3), f(a.at(x, S.line - 36 * S.k), .62, fall), f(a.at(x, S.line + 70 * S.k))], 1300);
};

/* Week 1: someone looks over the clock */
SCENES.peek = async S => {
  const a = S.actor(S.me, 126), k = S.k, x = S.W * (.3 + .36 * S.r()), d = S.flip, low = S.line + 74 * k, eyes = S.line - 90 * k, high = S.line - 122 * k;
  await S.move(a, [f(a.at(x, low), 0, spring), f(a.at(x, eyes), 1)], 620);
  await S.wait(500);
  await S.move(a, [f(a.at(x, eyes), 0, soft), f(a.at(x - 13 * d * k, eyes, -11 * d), .22), f(a.at(x - 13 * d * k, eyes, -11 * d), .46, soft), f(a.at(x + 17 * d * k, eyes - 3 * k, 13 * d), .72), f(a.at(x + 17 * d * k, eyes - 3 * k, 13 * d))], 1900);
  await S.move(a, [f(a.at(x + 17 * d * k, eyes, 13 * d), 0, spring), f(a.at(x, high, 0, 1.06), 1)], 420);
  await S.wait(760);
  await S.move(a, [f(a.at(x, high, 0, 1.06), 0, 'ease-out'), f(a.at(x, high - 7 * k, 0, 1, 1.09), .3, fall), f(a.at(x, low))], 380);
};

/* Week 1: asleep on the line */
SCENES.nap = async S => {
  const k = S.k, d = S.flip, size = 74, a = S.actor(S.me, size, S.front), x = S.W * (d > 0 ? .12 : .88), y = S.line - size * k * .3, lie = 78 * d;
  await S.move(a, [f(a.at(x, S.line - 320 * k, lie - 30), 0, fall), f(a.at(x, y, lie), .5, 'ease-out'), f(a.at(x, y - 13 * k, lie - 5), .7, 'ease-in'), f(a.at(x, y, lie), .86, 'ease-out'), f(a.at(x, y, lie))], 1050);
  for (let i = 0; i < 4; i++) {
    const z = S.add('snore', 30 * k, 30 * k, S.front); z.textContent = 'z'; z.style.fontSize = (25 + i * 5) * k + 'px';
    S.move(z, [Object.assign(f(z.at(x + 18 * d * k, y - 24 * k, 0, .5)), { opacity: 0 }), Object.assign(f(z.at(x + 34 * d * k, y - 54 * k, 12 * d, 1), .3), { opacity: 1 }), Object.assign(f(z.at(x + 26 * d * k, y - 116 * k, -10 * d, 1.25)), { opacity: 0 })], 2100, { delay: 500 + i * 760, easing: 'ease-out' });
  }
  await S.move(a, [0, 1, 2, 3, 4, 5, 6].map(i => f(a.at(x, y - (i % 2 ? 2.5 * k : 0), lie + (i % 2 ? 3 : 0), i % 2 ? 1.05 : 1), i / 6, 'ease-in-out')), 3700);
  await S.move(a, [f(a.at(x, y, lie), 0, spring), f(a.at(x, S.line - size * k * .62, 0, 1.12), .4), f(a.at(x, S.line - size * k * .46, 0, 1), 1)], 420);
  await S.wait(620);
  await S.move(a, [0, 1, 2, 3, 4, 5, 6].map(i => f(a.at(x - d * 150 * k * i / 6, S.line - size * k * .46 - (i % 2 ? 17 * k : 0), i % 2 ? -8 * d : 8 * d), i / 6, 'ease-in-out')), 900);
};

/* Week 1: someone takes the sun's place, and the sun wants it back */
SCENES.sunswap = async S => {
  const k = S.k, [x, y] = S.sunAt(), g = S.add('glow', 150 * k, 150 * k), a = S.actor(S.me, 66, S.front), d = x > S.W / 2 ? -1 : 1;
  g.style.transform = g.at(x, y); S.back.style.clipPath = 'none';
  S.move(g, [{ opacity: 0 }, { opacity: 1 }], 500);
  S.move(S.sun, [{ opacity: 1 }, { opacity: 0 }], 260);
  await S.move(a, [f(a.at(x, y, -160, 0), 0, spring), f(a.at(x, y, 0, 1), 1)], 760);
  await S.move(a, [f(a.at(x, y), 0, soft), f(a.at(x, y - 4 * k, -7, 1.05), .25, soft), f(a.at(x, y, 6, 1), .5, soft), f(a.at(x, y - 4 * k, -5, 1.05), .75, soft), f(a.at(x, y))], 3000);
  S.move(S.sun, [{ opacity: 0 }, { opacity: 1 }], 140); S.move(g, [{ opacity: 1 }, { opacity: 0 }], 500);
  await S.move(a, [f(a.at(x, y), 0, 'ease-out'), f(a.at(x + 34 * d * k, y - 34 * k, 70 * d), .26, fall), f(a.at(x + 92 * d * k, S.line + 260 * k, 420 * d))], 1050);
};

/* Week 2: rolls in, hits the clock, takes the long way round */
SCENES.trip = async S => {
  const k = S.k, d = S.flip, size = 62, a = S.actor(S.me, size, S.front), X = q => d > 0 ? q : S.W - q, y = S.line - size * k / 2 + 3 * k, box = S.letters(), [cx, , cw] = S.middle(box.copy.firstElementChild);
  const wall = d > 0 ? cx - cw / 2 - size * k * .42 : S.W - (cx + cw / 2) - size * k * .42, start = -70 * k, turn = (q, from) => d * (q - from) / (size * k * Math.PI) * 360;
  await S.move(a, [f(a.at(X(start), y, turn(start, wall)), 0, 'cubic-bezier(.3,.2,.6,1)'), f(a.at(X(wall), y, 0))], 1250);
  S.move(box.copy, [f('none', 0, 'ease-out'), f('translateX(' + 9 * d * k + 'px) rotate(' + 2.5 * d + 'deg)', .2, spring), f('none')], 620);
  await S.move(a, [f(a.at(X(wall), y, 0, .8, 1.14), 0, 'ease-out'), f(a.at(X(wall - 30 * k), y - 12 * k, -38 * d), .45, 'ease-in'), f(a.at(X(wall - 40 * k), y, -52 * d), 1)], 520);
  await S.move(a, [f(a.at(X(wall - 40 * k), y, -52 * d), 0, soft), f(a.at(X(wall - 40 * k), y, -40 * d), .3, soft), f(a.at(X(wall - 40 * k), y, -60 * d), .6, soft), f(a.at(X(wall - 40 * k), y + 5 * k, -8 * d, 1.12, .86))], 1050);
  const far = cx + cw / 2 + 62 * k, land = d > 0 ? Math.min(far, S.W - 30 * k) : Math.min(S.W - (cx - cw / 2) + 40 * k, S.W - 26 * k), from = wall - 40 * k, hop = [];
  for (let i = 0; i <= 14; i++) { const t = i / 14; hop.push(f(a.at(X(from + (land - from) * t), y - 4 * 116 * k * t * (1 - t), -8 * d + 368 * d * t), t)); }
  await S.move(a, hop, 980);
  await S.move(a, [f(a.at(X(land), y, 0, 1.18, .78), 0, spring), f(a.at(X(land), y), 1)], 300);
  await S.move(a, [f(a.at(X(land), y, 0), 0, 'ease-in'), f(a.at(X(S.W + 120 * k), y, turn(S.W + 120 * k, land)))], 760);
};

/* Week 3: lets themselves down from the arc */
SCENES.dangle = async S => {
  const k = S.k, q = .36 + .28 * S.r(), [x, top] = S.arc(q), size = 78, rope = 62 * k, box = S.add('actor', 1, 1, S.front), t = el('div', 'thread'), a = S.actor(S.me, size, S.front);
  S.front.style.clipPath = 'inset(' + (top - 1) + 'px -80px -80px -80px)';
  box.append(t, a); t.style.height = rope + 'px'; a.style.transform = a.at(0, rope + size * k * .42, 180); box.style.transformOrigin = '0 0';
  const g = (deg, down) => 'translate(' + x + 'px,' + top + 'px) rotate(' + deg + 'deg) translateY(' + down + 'px)', up = -(rope + size * k), d = S.flip;
  await S.move(box, [f(g(0, up), 0, 'cubic-bezier(.3,0,.5,1)'), f(g(0, up * .45), .34), f(g(0, up * .45), .5, spring), f(g(0, 0))], 1700);
  await S.move(box, [f(g(0, 0), 0, 'ease-out'), f(g(17 * d, 0), .14, 'ease-in-out'), f(g(-14 * d, 0), .34, 'ease-in-out'), f(g(10 * d, 0), .54, 'ease-in-out'), f(g(-6 * d, 0), .74, 'ease-in-out'), f(g(2 * d, 0), .9, 'ease-in-out'), f(g(0, 0))], 3100);
  await S.move(box, [f(g(0, 0), 0, 'ease-out'), f(g(0, 9 * k), .3, 'ease-in'), f(g(0, up))], 460);
};

/* Week 4: a balloon, briefly */
SCENES.balloon = async S => {
  const k = S.k, d = S.flip, hue = pick(['#ffa9a1', '#ffcf9e', '#a9d0ff', '#cdbbff', '#9be5d2'], S.r), b = S.add('float', 54 * k, 64 * k, S.front), t = S.add('thread', 1.5, 34 * k, S.front), a = S.actor(S.me, 72, S.front), n = 20, B = [], T = [], A = [], x0 = S.W * (d > 0 ? .3 : .7), top = S.line - 214 * k;
  b.style.background = 'radial-gradient(circle at 34% 28%, #fff 0 7%, transparent 9%), ' + hue; t.style.transformOrigin = '50% 50%';
  const at = q => [x0 + d * S.W * .3 * q + Math.sin(q * 9) * 9 * k, S.line + 90 * k - (S.line + 90 * k - top) * q];
  for (let i = 0; i <= n; i++) { const q = i / n, [x, y] = at(q), s = Math.sin(q * 11) * 8; B.push(f(b.at(x, y, s * .6), q)); T.push(f(t.at(x - s * .4 * k, y + 48 * k, s), q)); A.push(f(a.at(x - s * k, y + 94 * k, s), q)); }
  S.front.style.clipPath = 'inset(-500px -60px ' + (document.querySelector('.dial').clientHeight - S.line) + 'px -60px)';
  S.move(t, T, 4300, { easing: 'cubic-bezier(.3,0,.6,1)' }); S.move(a, A, 4300, { easing: 'cubic-bezier(.3,0,.6,1)' }); await S.move(b, B, 4300, { easing: 'cubic-bezier(.3,0,.6,1)' });
  const [x, y] = at(1), s = Math.sin(11) * 8;
  S.move(b, [{ transform: b.at(x, y, 0, 1), opacity: 1 }, { transform: b.at(x, y, 0, 1.5), opacity: 0 }], 130); t.remove();
  for (let i = 0; i < 9; i++) { const c = S.add('scrap', 9 * k, 9 * k, S.front), w = i / 9 * 6.28; c.style.background = hue; S.move(c, [Object.assign(f(c.at(x, y), 0, 'ease-out'), { opacity: 1 }), Object.assign(f(c.at(x + Math.cos(w) * 58 * k, y + Math.sin(w) * 46 * k + 26 * k, 200)), { opacity: 0 })], 720); }
  await S.move(a, [f(a.at(x - s * k, y + 94 * k, s), 0), f(a.at(x - s * k, y + 91 * k, s, 1.06), .5), f(a.at(x - s * k, y + 94 * k, 0))], 560);
  await S.move(a, [f(a.at(x - s * k, y + 94 * k), 0, fall), f(a.at(x - s * k, S.line + 90 * k, 30 * d))], 420); await S.wait(300);
};

/* Week 5: walks off with a digit, then thinks better of it */
SCENES.thief = async S => {
  const k = S.k, size = 74, box = S.letters(), c = box.chars[box.chars.length - 1], a = S.actor(S.me, size), [x] = S.middle(c), low = S.line + size * k * .6, y = S.line - size * k * .42, up = -size * k * .74, out = S.W - x + 90 * k;
  await S.move(a, [f(a.at(x, low), 0, soft), f(a.at(x, S.line + size * k * .12))], 620);
  await S.wait(420);
  S.move(c, [f('none', 0, spring), f('translateY(' + up + 'px) rotate(-7deg)')], 460);
  await S.move(a, [f(a.at(x, S.line + size * k * .12), 0, spring), f(a.at(x, y))], 460);
  await S.wait(360);
  const walk = [], carry = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12, hop = i % 2 ? 7 * k : 0, w = i % 2 ? 6 : -6; walk.push(f(a.at(x + out * t, y - hop, w), t, 'ease-in-out')); carry.push(f('translate(' + out * t + 'px,' + (up - hop) + 'px) rotate(' + -w * 1.4 + 'deg)', t, 'ease-in-out')); }
  S.move(box.side, [{ opacity: 1 }, { opacity: 0 }], 260, { delay: 160 });
  S.move(c, carry, 1700); await S.move(a, walk, 1700);
  await S.wait(900);
  S.move(c, carry.slice().reverse().map((q, i) => f(q.transform, i / 12, 'ease-in-out')), 2100); await S.move(a, walk.slice().reverse().map((q, i) => f(q.transform, i / 12, 'ease-in-out')), 2100);
  S.move(box.side, [{ opacity: 0 }, { opacity: 1 }], 260);
  S.move(c, [f('translateY(' + up + 'px)', 0, 'cubic-bezier(.4,0,.8,.6)'), f('none', .5, 'ease-out'), f('translateY(' + -7 * k + 'px)', .72, 'ease-in'), f('none')], 560, { delay: 120 });
  await S.move(a, [f(a.at(x, y), 0, 'ease-in'), f(a.at(x, low))], 340); await S.wait(420);
};

/* Week 6: under the sheet */
SCENES.ghost = async S => {
  const k = S.k, d = S.flip, sheet = drawing('ghost') || pick(fun.drawings, S.r), g = S.actor(sheet, 112, S.front), a = S.actor(S.me, 100, S.front), x = S.W / 2, y = S.line - 118 * k, path = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12; path.push(Object.assign(f(g.at(x - d * (1 - t) * (S.W * .62), y + Math.sin(t * 9) * 13 * k, Math.sin(t * 7) * 8), t, 'ease-in-out'), { opacity: Math.min(1, t * 3) * .92 })); }
  await S.move(g, path, 2300);
  await S.move(g, [f(g.at(x, y), 0, spring), f(g.at(x, y - 6 * k, 0, 1.32), .5), f(g.at(x, y, 0, 1))], 700);
  S.move(g, [f(g.at(x, y, 0, 1), 0, 'ease-in'), f(g.at(x, y, 0, 0, 1))], 190);
  await S.wait(190);
  await S.move(a, [f(a.at(x, y, 0, 0, 1), 0, 'ease-out'), f(a.at(x, y, 0, 1))], 210);
  await S.move(a, [f(a.at(x, y), 0, soft), f(a.at(x, y - 6 * k, -8), .3, soft), f(a.at(x, y, 8), .65, soft), f(a.at(x, y))], 1500);
  await S.move(a, [f(a.at(x, y, 0, 1), 0, 'ease-in'), f(a.at(x, y, 0, 0, 1))], 170); a.remove();
  await S.move(g, [f(g.at(x, y, 0, 0, 1), 0, 'ease-out'), f(g.at(x, y), .16, 'ease-in'), Object.assign(f(g.at(x + 26 * d * k, y - 170 * k, 14 * d, .8), 1), { opacity: 0 })], 1300);
};

/* Week 7: special delivery */
SCENES.delivery = async S => {
  const k = S.k, d = -S.flip, bird = S.actor(drawing('pigeon') || pick(fun.drawings, S.r), 66, S.front), t = S.add('thread', 1.5, 30 * k, S.front), a = S.actor(S.me, 72, S.front), y = S.line - 176 * k, n = 22;
  t.style.transformOrigin = '50% 50%';
  const at = q => { const x = S.W / 2 - d * (S.W / 2 + 80 * k) * (1 - 2 * q); return [x, y + Math.sin(q * 15) * 8 * k]; }, drop = .5, F = [], T = [], A = [], face = d > 0 ? 1 : -1;
  for (let i = 0; i <= n; i++) { const q = i / n, [x, h] = at(q), up = q > drop ? (q - drop) * 60 * k : 0; F.push(f(bird.at(x, h - up, Math.sin(q * 30) * 5, face, 1), q)); if (q <= drop) { const s = Math.sin(q * 13) * 9; T.push(f(t.at(x, h + 40 * k, s), q / drop)); A.push(f(a.at(x - s * k * .5, h + 86 * k, s), q / drop)); } }
  S.move(bird, F, 4600); S.move(t, T, 2300); await S.move(a, A, 2300);
  t.remove(); const [x, h] = at(drop), low = S.line - 124 * k;
  S.back.append(a);
  await S.move(a, [f(a.at(x, h + 86 * k), 0, 'cubic-bezier(.5,0,.9,.6)'), f(a.at(x, S.line + 60 * k, 14))], 420);
  await S.wait(950);
  await S.move(a, [f(a.at(x, S.line + 60 * k), 0, soft), f(a.at(x, low + 34 * k, 0))], 700);
  await S.move(a, [f(a.at(x, low + 34 * k), 0, soft), f(a.at(x + 9 * d * k, low + 32 * k, 14 * d), .4), f(a.at(x + 9 * d * k, low + 32 * k, 14 * d), .8, fall), f(a.at(x, S.line + 60 * k))], 1700);
};

/* Week 8: lunch */
SCENES.snack = async S => {
  const k = S.k, food = S.actor(drawing(pick(['samosa', 'chai'], S.r)) || pick(fun.drawings, S.r), 48, S.front), a = S.actor(S.me, 118), x = S.W * (.36 + .28 * S.r()), top = S.line - 84 * k, y = S.line - 104 * k, low = S.line + 74 * k;
  await S.move(food, [f(food.at(x, -150 * k, -80), 0, fall), f(food.at(x, top, 0), .4, 'ease-out'), f(food.at(x, top - 34 * k, 12), .6, 'ease-in'), f(food.at(x, top, 0), .78, 'ease-out'), f(food.at(x, top - 9 * k, -4), .88, 'ease-in'), f(food.at(x, top))], 1250);
  await S.wait(650);
  await S.move(a, [f(a.at(x + 8 * k, low), 0, soft), f(a.at(x + 8 * k, S.line - 44 * k), .5), f(a.at(x + 8 * k, S.line - 44 * k), 1)], 1300);
  S.move(food, [f(food.at(x, top), 0, 'ease-in'), f(food.at(x + 4 * k, y + 30 * k, 40, 0))], 330);
  await S.move(a, [f(a.at(x + 8 * k, S.line - 44 * k), 0, spring), f(a.at(x, y, 0, 1.08))], 330);
  await S.move(a, [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => f(a.at(x, y + (i % 2 ? 3 * k : 0), i % 4 === 1 ? -3 : i % 4 === 3 ? 3 : 0, i % 2 ? 1.1 : 1.02, i % 2 ? .93 : 1.05), i / 8, 'ease-in-out')), 1900);
  await S.wait(380);
  await S.move(a, [f(a.at(x, y), 0, 'ease-in-out'), f(a.at(x, low))], 900);
};

/* Week 9: totality */
SCENES.eclipse = async S => {
  const k = S.k, [x, y] = S.sunAt(), night = el('div', 'night'), size = 92, a = S.actor(S.me, size, S.front), ring = S.add('corona', 74 * k, 74 * k, S.front), d = x > S.W / 2 ? 1 : -1, img = a.firstChild, root = document.documentElement.style;
  S.stars = root.getPropertyValue('--stars'); document.querySelector('.sky').after(night); S.extras.push(night); ring.style.opacity = 0; S.front.insertBefore(ring, a);
  img.style.filter = 'brightness(.04)';
  S.move(night, [{ opacity: 0 }, { opacity: .86 }], 2700, { easing: 'ease-in' });
  setTimeout(() => { if (!S.dead) root.setProperty('--stars', '1'); }, 1500);
  await S.move(a, [f(a.at(x + 150 * d * k, y - 26 * k, 10 * d), 0, 'cubic-bezier(.3,.3,.4,1)'), f(a.at(x, y))], 2900);
  S.move(ring, [{ opacity: 0, transform: ring.at(x, y, 0, .8) }, { opacity: 1, transform: ring.at(x, y, 0, 1.06), offset: .4 }, { opacity: 1, transform: ring.at(x, y) }], 900);
  await S.wait(1700);
  S.move(img, [{ filter: 'brightness(.04)' }, { filter: 'brightness(1)' }], 500);
  await S.wait(1500);
  S.move(ring, [{ opacity: 1, transform: ring.at(x, y) }, { opacity: 0, transform: ring.at(x, y, 0, 1.5) }], 700); S.move(night, [{ opacity: .86 }, { opacity: 0 }], 1500);
  root.setProperty('--stars', S.stars);
  await S.move(a, [f(a.at(x, y), 0, 'cubic-bezier(.6,0,.8,.6)'), f(a.at(x - 190 * d * k, y - 60 * k, -16 * d))], 1500);
};

/* Week 10: gravity takes a break */
SCENES.floating = async S => {
  const k = S.k, box = S.letters(), d = S.flip, a = S.actor(S.me, 84, S.front), bits = [...box.chars, box.side], to = bits.map(() => [(S.r() - .5) * 46 * k, (-34 - 62 * S.r()) * k, (S.r() - .5) * 90]);
  const float = bits.map((b, i) => S.move(b, [f('none', 0, 'cubic-bezier(.5,0,.6,1)'), f('translate(' + to[i][0] + 'px,' + to[i][1] + 'px) rotate(' + to[i][2] + 'deg)', .5, 'ease-in-out'), f('translate(' + to[i][0] * 1.4 + 'px,' + (to[i][1] - 12 * k) + 'px) rotate(' + to[i][2] * 1.5 + 'deg)')], 4300, { delay: i * 90 }));
  const path = []; for (let i = 0; i <= 16; i++) { const t = i / 16; path.push(f(a.at(S.W / 2 + d * (t - .5) * S.W * 1.05, S.line - (40 + 96 * t) * k + Math.sin(t * 6) * 12 * k, d * 210 * t - 60 * d), t)); }
  S.move(a, path, 4700, { delay: 300 }); await Promise.all(float); await S.wait(260);
  const end = getComputedStyle(a).transform; S.move(a, [f(end, 0, fall), f('translateY(' + 460 * k + 'px) ' + end)], 760);
  await Promise.all(bits.map((b, i) => S.move(b, [f('translate(' + to[i][0] * 1.4 + 'px,' + (to[i][1] - 12 * k) + 'px) rotate(' + to[i][2] * 1.5 + 'deg)', 0, 'cubic-bezier(.5,0,1,.7)'), f('none', .42, 'ease-out'), f('translateY(' + -11 * k + 'px) rotate(' + (i % 2 ? 3 : -3) + 'deg)', .62, 'ease-in'), f('none', .8, 'ease-out'), f('translateY(' + -3 * k + 'px)', .9, 'ease-in'), f('none')], 900, { delay: i * 35 })));
};

/* Week 11: round and round the clock, in front of it and behind it */
SCENES.orbit = async S => {
  const k = S.k, d = S.flip, size = 70, near = S.actor(S.me, size, S.front), far = S.actor(S.me, size, S.back), n = 72, N = [], F = [], turns = 2.5, cx = S.W / 2, cy = S.line - 46 * k; S.back.style.clipPath = 'none';
  for (let i = 0; i <= n; i++) {
    const q = i / n, w = q * turns * 2 * Math.PI - Math.PI, open = Math.min(1, q * 7, (1 - q) * 7), rx = S.W * .47 + (1 - open) * S.W * .4, x = cx + d * Math.cos(w) * rx, y = cy + Math.sin(w) * 20 * k - Math.cos(w) * d * 9 * k, front = Math.sin(w) >= 0, deep = 1 + Math.sin(w) * .24, tr = Math.cos(w) * 12 * d;
    N.push({ transform: near.at(x, y, tr, deep), opacity: front ? 1 : 0, offset: q }); F.push({ transform: far.at(x, y, tr, deep), opacity: front ? 0 : .82, offset: q });
  }
  S.move(far, F, 6200, { easing: 'cubic-bezier(.35,.1,.65,.9)' }); await S.move(near, N, 6200, { easing: 'cubic-bezier(.35,.1,.65,.9)' });
};

/* News: the sheet changed while nobody was looking. A quiz turns the mood, a cancelled class turns it back. */
SCENES.news = async S => {
  const k = S.k, bad = S.news ? S.news.bad : true, size = 120, x = S.W / 2, y = S.line - 96 * k, low = S.line + 74 * k, r = S.r, before = pick(withMood(bad ? 'sunny' : 'rain').concat(fun.people.length ? [] : fun.drawings), r) || S.me, after = pick(withMood(bad ? 'thunder' : 'breeze').filter(p => p !== before).concat(fun.people.length ? [] : fun.drawings), r) || S.me;
  const a = S.actor(before, size), b = S.actor(after, size), p = S.add('paper', 104 * k, 128 * k, S.front); p.append(el('b', '', S.news ? S.news.word : 'Quiz'), el('i'), el('i'), el('i')); p.style.fontSize = 23 * k + 'px'; p.style.transform = p.at(-900, 0);
  await S.move(a, [f(a.at(x, low), 0, spring), f(a.at(x, y))], 640);
  await S.move(a, [f(a.at(x, y), 0, soft), f(a.at(x, y - 5 * k, -5), .3, soft), f(a.at(x, y, 5), .7, soft), f(a.at(x, y))], 1300);
  const sway = []; for (let i = 0; i <= 14; i++) { const q = i / 14; sway.push(f(p.at(x + Math.sin(q * 8) * 46 * k * (1 - q), -190 * k + (y + 190 * k) * q, Math.sin(q * 8 + .6) * 20 * (1 - q)), q, 'ease-in-out')); }
  await S.move(p, sway, 1700);
  a.remove(); b.style.transform = b.at(x, y);
  await S.wait(620);
  await S.move(p, [f(p.at(x, y), 0, soft), f(p.at(x + 7 * k, y + 4 * k, 5), .3, fall), f(p.at(x + 46 * k, S.line + 330 * k, 64))], 760);
  if (bad) await S.move(b, [f(b.at(x, y), 0), ...[1, 2, 3, 4, 5, 6].map(i => f(b.at(x + (i % 2 ? 3 : -3) * k, y), .04 * i)), f(b.at(x, y), .3), f(b.at(x, y), .62, soft), f(b.at(x, low))], 2600);
  else await S.move(b, [f(b.at(x, y), 0, 'ease-out'), f(b.at(x, y - 26 * k, -9, 1.05), .16, 'ease-in'), f(b.at(x, y), .3, 'ease-out'), f(b.at(x, y - 22 * k, 9, 1.05), .46, 'ease-in'), f(b.at(x, y), .6), f(b.at(x, y), .74, fall), f(b.at(x, low))], 2400);
};

/* Only in the right weather */
const inWeather = () => typeof weather === 'undefined' || !weather ? '' : weather.sky === 'rain' || weather.sky === 'storm' ? 'umbrella' : weather.sky === 'fog' ? 'lost' : weather.band === 'cold' ? 'brr' : weather.band === 'hot' ? 'droop' : '';
SCENES.umbrella = async S => {         // floats down under it, waits a moment, strolls off dry
  const k = S.k, d = S.flip, u = S.add('brolly', 118 * k, 110 * k, S.front), a = S.actor(S.me, 66, S.front), n = 18, x0 = S.W * (d > 0 ? .3 : .7), U = [], A = [], y = S.line - 33 * k, y0 = -190 * k, gap = 62 * k, two = pick([['#ffa9a1', '#ffe0a0'], ['#a9d0ff', '#fbf6ff'], ['#cdbbff', '#ffb0d9']], S.r), x = x0 + d * S.W * .2;
  u.style.setProperty('--c1', two[0]); u.style.setProperty('--c2', two[1]);
  for (let i = 0; i <= n; i++) { const t = i / n, w = Math.sin(t * 10) * (1 - t), px = x0 + d * S.W * .2 * t + w * 16 * k, py = y0 + (y - y0) * t; U.push(f(u.at(px + w * 6 * k, py - gap, w * 10), t)); A.push(f(a.at(px, py, w * 6), t)); }
  S.move(u, U, 3400, { easing: 'cubic-bezier(.2,.4,.5,1)' }); await S.move(a, A, 3400, { easing: 'cubic-bezier(.2,.4,.5,1)' });
  S.move(u, [f(u.at(x, y - gap), 0, soft), f(u.at(x, y - gap, 7 * d), .5, soft), f(u.at(x, y - gap))], 1500);
  await S.move(a, [f(a.at(x, y), 0, soft), f(a.at(x, y, -7 * d), .5, soft), f(a.at(x, y))], 1500);
  const far = d * (S.W * .95), W1 = [], W2 = []; for (let i = 0; i <= 10; i++) { const q = i / 10, up = i % 2 ? 7 * k : 0; W1.push(f(u.at(x + far * q, y - gap - up, i % 2 ? 3 : -3), q, 'ease-in-out')); W2.push(f(a.at(x + far * q, y - up, i % 2 ? 5 : -5), q, 'ease-in-out')); }
  S.move(u, W1, 2300); await S.move(a, W2, 2300);
};
SCENES.lost = async S => {             // there, and there, and there
  const k = S.k, a = S.actor(S.me, 104), at = (x, y, z, b, o) => ({ transform: a.at(x, y, z), filter: 'blur(' + b + 'px)', opacity: o }), y = S.line - 92 * k;
  for (const [x, d] of [[S.W * .24, 1], [S.W * .74, -1], [S.W * .5, 1]]) {
    await S.move(a, [{ ...at(x, y + 6 * k, 0, 14, 0), easing: 'ease-out' }, { ...at(x, y, -8 * d, 1.2, .92), offset: .36, easing: 'ease-in-out' }, { ...at(x + 6 * d * k, y, 11 * d, 1.2, .92), offset: .68, easing: 'ease-in' }, at(x + 14 * d * k, y, 4 * d, 14, 0)], x === S.W * .5 ? 2600 : 1900);
    await S.wait(180);
  }
};
SCENES.brr = async S => {              // wrapped up, breath showing
  const k = S.k, x = S.W * (.36 + .28 * S.r()), a = S.actor(S.me, 116), b = S.add('blanket', 136 * k, 92 * k), y = S.line - 92 * k, by = S.line - 34 * k, low = 150 * k, chat = [];
  S.move(b, [f(b.at(x, by + low), 0, soft), f(b.at(x, by))], 1100); await S.move(a, [f(a.at(x, y + low), 0, soft), f(a.at(x, y))], 1100);
  for (let i = 0; i < 4; i++) { const p = S.add('breath', 26 * k, 26 * k, S.front); p.style.opacity = 0; S.move(p, [{ transform: p.at(x + 22 * k, y + 8 * k, 0, .3), opacity: 0 }, { transform: p.at(x + 46 * k, y - 6 * k, 0, 1), opacity: .8, offset: .3 }, { transform: p.at(x + 92 * k, y - 34 * k, 0, 2.1), opacity: 0 }], 1500, { delay: 250 + i * 950, easing: 'ease-out' }); }
  for (let i = 0; i <= 80; i++) { const q = i % 20 > 13 ? .2 : 1; chat.push([(i % 2 ? 1.5 : -1.5) * k * q, (i % 2 ? .7 : -.7) * q]); }
  S.move(b, chat.map((c, i) => f(b.at(x - c[0] * .7, by), i / 80)), 4000); await S.move(a, chat.map((c, i) => f(a.at(x + c[0], y, c[1]), i / 80)), 4000);
  S.move(b, [f(b.at(x, by), 0, 'ease-in'), f(b.at(x, by + low))], 620); await S.move(a, [f(a.at(x, y), 0, 'ease-in'), f(a.at(x, y + low))], 620);
};
SCENES.droop = async S => {            // the clock melts, someone watches it go
  const k = S.k, { chars } = S.letters(), a = S.actor(S.me, 92), x = S.W * .5, y = S.line - 118 * k, low = S.line + 64 * k; chars.forEach(c => { c.style.transformOrigin = '50% 0'; });
  const melt = chars.map((c, i) => S.move(c, [f('none', 0, 'cubic-bezier(.5,0,.6,1)'), f('scale(' + (.94 - .05 * (i % 2)) + ',' + (1.22 + .16 * S.r()) + ') skewX(' + (S.r() * 16 - 8) + 'deg)', .55, 'ease-in-out'), f('scale(.95,' + (1.26 + .16 * S.r()) + ') skewX(' + (S.r() * 14 - 7) + 'deg)', .82, spring), f('none')], 5200, { delay: i * 120 }));
  S.move(a, [f(a.at(x, low), 0, soft), f(a.at(x, y), .24, soft), f(a.at(x, y, 7), .45, soft), f(a.at(x, y + 3 * k, -7), .72, 'ease-in'), f(a.at(x, low))], 5200, { delay: 500 });
  await Promise.all(melt); await S.wait(500);
};

/* Week 12: colours */
SCENES.colours = async S => {
  const k = S.k, hues = ['#ffcf9e', '#ffa9a1', '#9be5d2', '#cdbbff', '#cbe89c', '#a9d0ff', '#ffb0d9', '#ffe0a0'], x = S.W / 2, y = S.line - 92 * k, a = S.actor(S.me, 122, S.front), box = S.letters();
  const burst = (n, delay, spread) => Array.from({ length: n }, (_, i) => {
    const w = (30 + 70 * S.r()) * k, s = S.add('splash', w, w), t = i / n * 6.28 + S.r(), q = (.45 + .55 * S.r()) * spread * k; s.style.background = pick(hues, S.r); S.back.style.clipPath = 'none';
    return S.move(s, [Object.assign(f(s.at(x, y, 0, .1), 0, 'cubic-bezier(.1,.8,.3,1)'), { opacity: 0 }), Object.assign(f(s.at(x + Math.cos(t) * q * .9, y + Math.sin(t) * q * .7, 0, 1), .3), { opacity: .92 }), Object.assign(f(s.at(x + Math.cos(t) * q, y + Math.sin(t) * q * .75 + 14 * k, 0, 1.25)), { opacity: 0 })], 3000, { delay: delay + S.r() * 160 });
  });
  const first = burst(16, 0, 150); box.chars.forEach((c, i) => S.move(c, [{ color: '#fbf6ff' }, { color: hues[(i * 3) % hues.length], offset: .12 }, { color: hues[(i * 3 + 2) % hues.length], offset: .8 }, { color: '#fbf6ff' }], 5200, { delay: 200 }));
  await S.move(a, [f(a.at(x, y, -30, 0), 0, spring), f(a.at(x, y, 0, 1))], 620, { delay: 180 });
  burst(12, 700, 170);
  await S.move(a, [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => f(a.at(x, y - (i % 2 ? 11 * k : 0), i % 4 === 1 ? -9 : i % 4 === 3 ? 9 : 0, i % 2 ? 1.04 : 1), i / 8, 'ease-in-out')), 2600);
  await S.move(a, [f(a.at(x, y), 0, 'ease-in'), f(a.at(x, y, 40, 0))], 320); await Promise.all(first); await S.wait(700);
};

/* Week 13: take a bow */
SCENES.bow = async S => {
  const k = S.k, props = shuffled(fun.drawings, 'bow' + S.r()).filter(x => x !== S.me).slice(0, 4), y = S.line - 32 * k, all = [props[0], props[1], S.me, props[2], props[3]].filter(Boolean), n = all.length;
  S.move(S.clock, [{ opacity: 1 }, { opacity: .12 }], 500, { fill: 'both' });
  const line = all.map((p, i) => { const mid = p === S.me, e = S.actor(p, mid ? 84 : 56, S.front); e.x = S.W * (i + .5) / n; e.y = mid ? y - 12 * k : y; return e; });
  await Promise.all(line.map((e, i) => { const from = i < n / 2 ? -80 * k : S.W + 80 * k; return S.move(e, Array.from({ length: 9 }, (_, q) => f(e.at(from + (e.x - from) * q / 8, e.y - (q % 2 ? 12 * k : 0), q % 2 ? 6 : -6), q / 8, 'ease-in-out')), 1500, { delay: Math.abs(i - (n - 1) / 2) * 130 }); }));
  await S.wait(300);
  for (let twice = 0; twice < 2; twice++) await Promise.all(line.map((e, i) => S.move(e, [f(e.at(e.x, e.y, 0), 0, soft), f(e.at(e.x, e.y + 9 * k, (i - (n - 1) / 2 || .4) * 5, 1.05, .74), .35), f(e.at(e.x, e.y + 9 * k, (i - (n - 1) / 2 || .4) * 5, 1.05, .74), .6, spring), f(e.at(e.x, e.y, 0))], 950, { delay: i * 45 })));
  await Promise.all(line.map((e, i) => S.move(e, [f(e.at(e.x, e.y), 0, 'ease-out'), f(e.at(e.x, e.y - 40 * k, 10), .35, fall), f(e.at(e.x, S.line + 420 * k, 120))], 800, { delay: i * 80 })));
  await S.move(S.clock, [{ opacity: .12 }, { opacity: 1 }], 600);
};

/* Playing one. A tap while it plays takes a photo. */
const inView = () => { const d = document.querySelector('.dial').getBoundingClientRect(); return !document.hidden && d.width > 0 && d.top > -d.height * .35 && d.bottom < innerHeight + d.height * .35; };
async function play(name, me, seed, news) {
  if (playing || !fun || !SCENES[name] || !me || !inView()) return false;
  playing = true; lastPlayed = name;
  const S = build(seeded(seed), me); S.news = news;
  try {
    await Promise.all([...new Set([me, ...fun.drawings, ...(name === 'news' ? fun.people : [])])].map(p => { const i = new Image(); i.src = p.from + p.file; return i.decode().catch(() => {}); }));
    if (CALM.matches) { const a = S.actor(me, 110), at = f(a.at(S.W / 2, S.line - 70 * S.k)); await S.move(a, [{ ...at, opacity: 0 }, { ...at, opacity: 1, offset: .15 }, { ...at, opacity: 1, offset: .85 }, { ...at, opacity: 0 }], 4000); }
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
  flash.animate([{ opacity: .95 }, { opacity: 0 }], { duration: 520, easing: 'ease-out', fill: 'both' }).onfinish = () => flash.remove();
  $('back').replaceChildren(); $('front').replaceChildren(p); $('front').style.clipPath = ''; S.extras.forEach(x => x.remove()); S.moves.forEach(a => a.cancel()); S.clock.classList.remove('ghosted');
  const lean = S.flip * 6;
  await p.animate([{ transform: 'scale(1.25) rotate(0deg)', easing: spring }, { transform: 'scale(1) rotate(' + lean + 'deg)' }], { duration: 420, fill: 'both' }).finished;
  await new Promise(ok => setTimeout(ok, 2300));
  await p.animate([{ transform: 'scale(1) rotate(' + lean + 'deg)', opacity: 1, easing: 'ease-in' }, { transform: 'translateY(70vh) rotate(' + lean * 5 + 'deg)', opacity: 1 }], { duration: 620, fill: 'both' }).finished;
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
  if (!fun || !sessions || playing || shownOff) return;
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
  while (!fun || !sessions || rising) await new Promise(ok => setTimeout(ok, 200));
  const list = shownOff === 'all' ? [...SMALL, ...RUNNING_ORDER, 'news', 'umbrella', 'lost', 'brr', 'droop'] : [shownOff], key = dayKey(now()), min = minutesOf(now());
  for (let n = 0; n < list.length; n++) { await new Promise(ok => setTimeout(ok, 900)); const who = fun.people.find(p => p.file === params.get('face') + '.webp'); await play(list[n], who || cast(key, min, turnOf(key, n), seeded('show' + n + key), list[n]), 'show' + list[n]); }
  document.body.dataset.done = '1';
})();
