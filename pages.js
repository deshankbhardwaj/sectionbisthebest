'use strict';

/* Pages side by side: days, or weeks. Pull one with a finger and the next is already there. An arrow does the same thing by itself.
   o.make(key) builds a page. o.stamp(key) says what it was built from, so it is only built again when that changes.
   o.next(key, n) is the key beside it, or null at the end. o.placed(pos, keyAt) runs on every move. */
function pager(box, o) {
  const at = new Map(), STIFF = .0155;                     // page number -> { key, stamp, el, h }
  let pos = 0, speed = 0, goal = 0, moving = false, held = false, last = 0, from = 0, trail = [];
  const keyAt = i => at.has(i) ? at.get(i).key : null;
  const fill = (i, key) => {
    const old = at.get(i), stamp = o.stamp(key);
    if (old && old.key === key && old.stamp === stamp) return;
    const e = o.make(key); e.classList.add('page');
    if (old) old.el.replaceWith(e); else box.append(e);
    const p = { key, stamp, el: e, h: 0 }; at.set(i, p); if (moving) p.h = e.offsetHeight;
  };
  const place = () => {
    if (moving) {
      const phone = innerWidth < 1000, far = phone ? box.clientWidth : 64, a = at.get(Math.floor(pos)), b = at.get(Math.ceil(pos)), f = pos - Math.floor(pos), ha = (a || b).h, hb = (b || a).h;
      for (const [i, p] of at) {
        const d = i - pos; p.el.style.transform = 'translateX(' + (d * far).toFixed(2) + 'px)'; p.el.style.visibility = Math.abs(d) >= 1 ? 'hidden' : '';
        p.el.style.opacity = phone ? '' : Math.max(0, 1 - 1.5 * Math.abs(d)).toFixed(3); p.el.inert = i !== goal;
      }
      box.style.height = (ha + (hb - ha) * f).toFixed(1) + 'px';
    }
    o.placed(pos, keyAt);
  };
  const rest = () => {                   // keep the one that is showing, drop the others
    const p = at.get(goal); for (const q of at.values()) if (q !== p) q.el.remove();
    at.clear(); at.set(0, p); pos = goal = speed = 0; moving = held = false; p.el.style.cssText = ''; p.el.inert = false; box.style.height = ''; box.classList.remove('moving'); place();
  };
  const step = t => {
    if (!moving) return;
    const dt = last ? Math.min(64, t - last) : 16; last = t;
    if (!held) {                         // a spring that never overshoots, and keeps the speed the finger had
      const x = pos - goal, c = speed + STIFF * x, e = Math.exp(-STIFF * dt); pos = goal + (x + c * dt) * e; speed = c * e - STIFF * (pos - goal);
      if (Math.abs(pos - goal) < .0006 && Math.abs(speed) < .00002) { rest(); return; }
    }
    place(); requestAnimationFrame(step);
  };
  const start = () => { if (moving) return; moving = true; last = 0; for (const p of at.values()) p.h = p.el.offsetHeight; box.classList.add('moving'); requestAnimationFrame(step); };
  return {
    get moving() { return moving; },
    show(key) {                          // show this one. If it is the one showing, only bring it up to date.
      if (at.size && keyAt(goal) === key) { for (const [i, p] of [...at]) fill(i, p.key); place(); return; }
      for (const p of at.values()) p.el.remove();
      at.clear(); pos = goal = speed = 0; moving = held = false; box.style.height = ''; box.classList.remove('moving'); fill(0, key); place();
    },
    go(key) {                            // slide to this one
      const now = keyAt(goal); if (key === now) return;
      if (CALM.matches || !box.clientWidth || !now) { this.show(key); return; }
      start(); goal += key > now ? 1 : -1; fill(goal, key); place();
    },
    grab() { if (!box.clientWidth || !at.size) return false; start(); held = true; from = pos; trail = []; return true; },
    drag(dx) {
      let want = from - dx / box.clientWidth; const n = want > goal ? 1 : -1, key = o.next(keyAt(goal), n), end = key ? goal + n : goal;
      if (key && keyAt(goal + n) !== key) fill(goal + n, key);
      if ((want - end) * n > 0) want = end + (want - end) * .22;      // pulls back at the ends
      pos = want; const t = performance.now(); trail.push([t, pos]); while (trail.length > 2 && t - trail[0][0] > 90) trail.shift();
    },
    drop(cancel) {                       // let go: on to the next page, or back. Answers with the new key if it moved on.
      held = false; const [a, b] = [trail[0], trail[trail.length - 1]], idle = b && performance.now() - b[0] > 70; speed = a && b && b[0] > a[0] && !idle ? (b[1] - a[1]) / (b[0] - a[0]) : 0;
      const d = pos - goal, n = Math.sign(d); if (cancel || CALM.matches || Math.abs(d + speed * 200) < .33 || Math.sign(d + speed * 200) !== n || !at.has(goal + n)) return null;
      goal += n; return keyAt(goal);
    }
  };
}
