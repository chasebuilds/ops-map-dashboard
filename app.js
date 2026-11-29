import {
  makeJobs, makeCrews, weeklyRevenue, summary, pointAt, length,
  JOB_TYPES, STATUS_LABEL,
} from './data.js';

const NS = 'http://www.w3.org/2000/svg';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const TYPE_COLOR = { repair: 'var(--accent)', install: 'var(--green)', maint: '#ffffff' };

const mapEl = $('#map');
const svg = $('#mapSvg');
const overlay = $('#overlay');

const state = {
  jobs: [], crews: [], weeks: weeklyRevenue(), range: 12, pickedBar: null,
  sel: null, view: 'overview', query: '', vb: null,
  messages: [
    { from: 'Crew 3', text: 'Parts picked up, heading out now.', time: '9:12 am', unread: true },
    { from: 'Crew 1', text: 'Customer asked to move the visit to after 2.', time: '9:40 am', unread: true },
    { from: 'Office', text: 'Two new booking requests from the website.', time: '10:05 am', unread: true },
    { from: 'Crew 4', text: 'Finished early, can take one more job.', time: '8:31 am', unread: false },
  ],
};

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

function el(tag, attrs = {}, parent) {
  const isSvg = ['svg', 'g', 'path', 'polyline', 'polygon', 'circle', 'rect', 'defs', 'filter', 'feTurbulence',
    'feColorMatrix', 'feComposite', 'radialGradient', 'linearGradient', 'stop', 'use', 'text', 'feGaussianBlur'].includes(tag);
  const node = isSvg ? document.createElementNS(NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else node.setAttribute(k, v);
  }
  if (parent) parent.appendChild(node);
  return node;
}

const icon = (id, cls = 'ic') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const pts = (a) => a.join(' ');

/* ---------------- map drawing ---------------- */
function drawMap(map) {
  const { width: W, height: H, layers } = map;
  state.W = W;
  state.H = H;
  state.vb = { x: W * 0.13, y: H * 0.13, w: W * 0.74, h: H * 0.74 };

  const defs = el('defs', {}, svg);
  defs.innerHTML = `
    <filter id="canopy" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="4" seed="4" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.12  0 0 0 0 0.26  0 0 0 0 0.15  0 0 0 2.4 -1.05"/>
    </filter>
    <filter id="leaves" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="9" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.3  0 0 0 0 0.5  0 0 0 0 0.3  0 0 0 1.6 -0.75"/>
    </filter>
    <radialGradient id="heatG"><stop offset="0" stop-color="#c8f560" stop-opacity="0.55"/><stop offset="1" stop-color="#c8f560" stop-opacity="0"/></radialGradient>
    <radialGradient id="ground" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#16271c"/><stop offset="1" stop-color="#0a140e"/></radialGradient>
    <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8f560" stop-opacity="0.35"/><stop offset="1" stop-color="#c8f560" stop-opacity="0"/></linearGradient>`;

  const base = el('g', { id: 'mapBase' }, svg);
  el('rect', { width: W, height: H, fill: 'url(#ground)' }, base);
  el('rect', { width: W, height: H, filter: 'url(#canopy)' }, base);
  el('rect', { width: W, height: H, filter: 'url(#leaves)', opacity: 0.55 }, base);
  for (const p of layers.water) el('polygon', { points: pts(p), class: 'water' }, base);
  for (const p of layers.river) {
    el('polyline', { points: pts(p), class: 'river' }, base);
    el('polyline', { points: pts(p), class: 'river-hi' }, base);
  }
  for (const p of layers.building) el('polygon', { points: pts(p), class: 'bld' }, base);
  for (const p of layers.service) el('polyline', { points: pts(p), class: 'r-service' }, base);
  for (const p of layers.minor) el('polyline', { points: pts(p), class: 'r-minor' }, base);
  for (const p of layers.major) el('polyline', { points: pts(p), class: 'r-major' }, base);

  const hi = el('g', {}, svg);
  for (const p of layers.major) el('polyline', { points: pts(p), class: 'r-glow' }, hi);
  for (const p of layers.major) el('polyline', { points: pts(p), class: 'r-major-hi' }, hi);

  state.heat = el('g', { class: 'heat' }, svg);
  state.route = el('path', { class: 'route', d: '' }, svg);
}

function drawHeat() {
  state.heat.replaceChildren();
  for (const j of state.jobs) {
    el('circle', { cx: j.x, cy: j.y, r: 30 + Math.sqrt(j.value) * 2.4, fill: 'url(#heatG)' }, state.heat);
  }
}

function toScreen(x, y) {
  const { vb } = state;
  const cw = mapEl.clientWidth;
  const ch = mapEl.clientHeight;
  const s = Math.max(cw / vb.w, ch / vb.h);
  return [(cw - vb.w * s) / 2 + (x - vb.x) * s, (ch - vb.h * s) / 2 + (y - vb.y) * s];
}

const place = (node, x, y) => {
  const [sx, sy] = toScreen(x, y);
  node.style.left = `${sx}px`;
  node.style.top = `${sy}px`;
};

/* ---------------- pins and crews ---------------- */
function buildPins() {
  for (const j of state.jobs) {
    const b = el('button', { type: 'button', class: 'pin', 'aria-label': '' }, overlay);
    b.innerHTML = '<span class="d"></span><span class="tag"><i></i><span class="tid"></span><small></small></span>';
    b.addEventListener('click', () => select(j.id, true));
    j.node = b;
  }
  state.ring = el('div', { class: 'selring', hidden: '' }, overlay);
  for (const c of state.crews) {
    c.node = el('div', { class: 'crew', html: `${icon('truck')}<b>${c.id}</b>` }, overlay);
  }
}

function paintPins() {
  const narrow = innerWidth < 900;
  const q = state.query.trim().toLowerCase();
  let matches = 0;
  for (const j of state.jobs) {
    const hit = !q || [j.id, j.task, j.typeLabel, STATUS_LABEL[j.status], `crew ${j.crew}`]
      .some((s) => s.toLowerCase().includes(q));
    if (hit) matches++;
    const n = j.node;
    n.className = `pin s-${j.status}` + (state.sel === j.id ? ' sel' : '') + (!hit ? ' dim' : '')
      + (!narrow && (j.status === 'late' || (q && hit)) ? ' labeled' : '');
    $('.tid', n).textContent = j.id;
    $('small', n).textContent = '· ' + STATUS_LABEL[j.status];
    n.setAttribute('aria-label', `${j.id}, ${j.task}, ${STATUS_LABEL[j.status]}`);
    n.setAttribute('aria-pressed', String(state.sel === j.id));
  }
  $('#searchCount').textContent = q ? `${matches} match${matches === 1 ? '' : 'es'}` : '';
  return matches;
}

// Frame the jobs inside the part of the map that panels do not cover.
function fitView() {
  const m = mapEl.getBoundingClientRect();
  const cw = m.width;
  const ch = m.height;
  if (!cw || !ch || !state.jobs.length) return;
  const wide = innerWidth > 900;
  const r = (s) => $(s).getBoundingClientRect();
  const free = wide
    ? { l: r('.rail').right - m.left + 20, r: r('.detail').left - m.left - 10, t: r('.layers').bottom - m.top + 30, b: r('.dock').top - m.top - 30 }
    : { l: 64, r: cw - 64, t: 90, b: ch - 46 };
  if (wide && free.r - free.l < 360) free.r = r('.side').left - m.left - 20;
  const xs = state.jobs.map((j) => j.x);
  const ys = state.jobs.map((j) => j.y);
  const bx = [Math.min(...xs), Math.max(...xs)];
  const by = [Math.min(...ys), Math.max(...ys)];
  let s = Math.min((free.r - free.l) / (bx[1] - bx[0]), (free.b - free.t) / (by[1] - by[0]));
  s = Math.max(s, cw / state.W, ch / state.H);
  const vw = cw / s;
  const vh = ch / s;
  const cx = (bx[0] + bx[1]) / 2;
  const cy = (by[0] + by[1]) / 2;
  const x = Math.min(Math.max(cx - ((free.l + free.r) / 2) / s, 0), state.W - vw);
  const y = Math.min(Math.max(cy - ((free.t + free.b) / 2) / s, 0), state.H - vh);
  state.vb = { x, y, w: vw, h: vh };
  svg.setAttribute('viewBox', `${x} ${y} ${vw} ${vh}`);
}

function layoutOverlay() {
  fitView();
  for (const j of state.jobs) place(j.node, j.x, j.y);
  const s = state.jobs.find((j) => j.id === state.sel);
  state.ring.hidden = !s;
  if (s) place(state.ring, s.x, s.y);
  for (const c of state.crews) place(c.node, ...crewPos(c));
  const scale = $('.scale span');
  const [a] = toScreen(0, 0);
  const [b] = toScreen(1600 * (500 / 3970), 0);
  scale.style.width = `${Math.max(20, b - a)}px`;
}

function crewPos(c) {
  if (c.trip) {
    const k = Math.min(1, c.trip.k);
    const { from: [x0, y0], ctrl: [cx, cy], to: [x1, y1] } = c.trip;
    const u = 1 - k;
    return [u * u * x0 + 2 * u * k * cx + k * k * x1, u * u * y0 + 2 * u * k * cy + k * k * y1];
  }
  if (c.parked) return c.parked;
  const t = c.t % 2;
  return pointAt(c.road, t > 1 ? 2 - t : t);
}

let last = 0;
let running = false;
function tick(now) {
  if (!running) return;
  const dt = Math.min(0.05, (now - (last || now)) / 1000);
  last = now;
  for (const c of state.crews) {
    if (c.trip) {
      c.trip.k += dt / c.trip.secs;
      if (c.trip.k >= 1) arrive(c);
    } else if (!c.parked) {
      c.t += (c.speed * dt * 900) / length(c.road);
    }
    place(c.node, ...crewPos(c));
  }
  requestAnimationFrame(tick);
}

function startLoop() {
  if (running || reduced) return;
  running = true;
  last = 0;
  requestAnimationFrame(tick);
}

/* ---------------- actions ---------------- */
function select(id, fromMap) {
  state.sel = id;
  paintPins();
  layoutOverlay();
  renderDetail();
  if (state.view === 'jobs') renderSide();
  const j = state.jobs.find((x) => x.id === id);
  if (j && fromMap && innerWidth < 900) toast(`${j.id} selected, details below the map`);
}

function dispatch(j) {
  const c = state.crews.find((x) => x.id === j.crew);
  const from = crewPos(c);
  const to = [j.x, j.y];
  const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  const ctrl = [mid[0] - (to[1] - from[1]) * 0.25, mid[1] + (to[0] - from[0]) * 0.25];
  j.status = 'enroute';
  c.parked = null;
  c.trip = { from, to, ctrl, k: 0, secs: 3.2, job: j.id };
  state.route.setAttribute('d', `M${from} Q${ctrl} ${to}`);
  toast(`${c.name} dispatched to ${j.id}, about ${j.eta} min`);
  refresh();
  // Arrive even if the animation loop is paused (reduced motion, hidden tab).
  const trip = c.trip;
  setTimeout(() => { if (c.trip === trip) arrive(c); }, reduced ? 0 : trip.secs * 1000 + 400);
}

function arrive(c) {
  const j = state.jobs.find((x) => x.id === c.trip.job);
  c.parked = c.trip.to;
  c.trip = null;
  state.route.setAttribute('d', '');
  if (j && j.status === 'enroute') {
    j.status = 'onsite';
    toast(`${c.name} arrived at ${j.id}`);
  }
  place(c.node, ...crewPos(c));
  refresh();
}

function complete(j) {
  j.status = 'done';
  state.weeks[state.weeks.length - 1].value += j.value;
  const c = state.crews.find((x) => x.id === j.crew);
  if (c && !c.trip) c.parked = null;
  toast(`${j.id} marked done, ${money(j.value)} added to this week`);
  refresh();
}

function invoice(j) {
  if (j.invoiced) {
    toast(`Invoice for ${j.id} was already sent`);
    return;
  }
  j.invoiced = true;
  toast(`Invoice for ${j.id} sent, ${money(j.value)}`);
  renderDetail();
}

function refresh() {
  paintPins();
  layoutOverlay();
  drawHeat();
  renderDetail();
  renderSide();
  renderDock();
}

/* ---------------- detail card ---------------- */
// A static copy of the street layers; <use> across SVGs drops the filtered texture in some browsers.
let miniSvg;
function miniMap() {
  if (!miniSvg) {
    miniSvg = el('svg', { class: 'map-svg', preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' });
    const g = $('#mapBase').cloneNode(true);
    g.removeAttribute('id');
    g.querySelectorAll('[filter]').forEach((n) => n.remove());
    miniSvg.appendChild(g);
  }
  return miniSvg;
}

function renderDetail() {
  const box = $('#detail');
  const j = state.jobs.find((x) => x.id === state.sel);
  if (!j) {
    box.innerHTML = `<h2>No job selected</h2><p class="empty">Tap a pin on the map, or a job in the list, to see it here.</p>`;
    return;
  }
  const w = 150;
  const crew = state.crews.find((c) => c.id === j.crew);
  let actions = '';
  if (j.status === 'scheduled' || j.status === 'late') {
    actions = `<button type="button" class="btn primary" data-act="dispatch">${icon('bolt')}Dispatch ${crew.name}</button>`;
  } else if (j.status === 'enroute' || j.status === 'onsite') {
    actions = `<button type="button" class="btn primary" data-act="done" ${j.status === 'enroute' ? 'disabled' : ''}>${icon('check')}${j.status === 'enroute' ? 'Crew on the way' : 'Mark done'}</button>`;
  } else {
    actions = `<button type="button" class="btn ${j.invoiced ? '' : 'primary'}" data-act="invoice">${icon('check')}${j.invoiced ? 'Invoice sent' : 'Send invoice'}</button>`;
  }
  box.innerHTML = `
    <div class="mini">
      <span class="mk"></span>
      <span class="st s-${j.status}"><i></i>${STATUS_LABEL[j.status]}</span>
      <button type="button" class="close" data-act="close" aria-label="Close job details">${icon('x')}</button>
    </div>
    <div>
      <h2>${j.id} &middot; ${j.task}</h2>
      <p class="meta">${j.typeLabel} &middot; ${crew.name} &middot; window ${j.window}</p>
      <div class="big"><b>${money(j.value)}</b><small>${j.status === 'done' ? 'invoiced today' : 'quoted'}</small></div>
    </div>
    <dl class="facts">
      <div><dt>ETA</dt><dd>${j.status === 'done' ? 'Done' : j.status === 'onsite' ? 'On site' : j.eta + ' min'}</dd></div>
      <div><dt>Crew</dt><dd>${crew.id} of 4</dd></div>
      <div><dt>Type</dt><dd>${j.typeLabel}</dd></div>
    </dl>
    <div class="actions">${actions}</div>`;
  const mini = miniMap();
  mini.setAttribute('viewBox', `${j.x - w} ${j.y - w * 0.4} ${w * 2} ${w * 0.8}`);
  $('.mini', box).prepend(mini);
  box.querySelector('[data-act]:not(.close)')?.addEventListener('click', (e) => {
    const act = e.currentTarget.dataset.act;
    e.currentTarget.classList.add('flash');
    if (act === 'dispatch') dispatch(j);
    if (act === 'done') complete(j);
    if (act === 'invoice') invoice(j);
  });
  $('.close', box).addEventListener('click', () => {
    state.sel = null;
    refresh();
    toast('Job closed');
  });
}

/* ---------------- side panel ---------------- */
function spark(values, w = 140, h = 46) {
  const max = Math.max(...values, 1);
  const p = values.map((v, i) => [(i / (values.length - 1)) * w, h - (v / max) * (h - 6) - 2]);
  const line = p.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path class="spark-area" d="${line}L${w},${h}L0,${h}Z"/><path class="spark-line" d="${line}"/></svg>`;
}

function hourly(jobs) {
  const order = ['8', '9', '10', '11', '12', '1', '2', '3', '4'];
  let run = 0;
  return order.map((h) => {
    run += jobs.filter((j) => j.window.startsWith(h + ':')).reduce((s, j) => s + j.value, 0);
    return run;
  });
}

function renderSide() {
  const side = $('#side');
  const s = summary(state.jobs);
  const v = state.view;
  if (v === 'overview') {
    const done = state.jobs.filter((j) => j.status === 'done');
    const attention = state.jobs.filter((j) => j.status === 'late' || j.status === 'scheduled').slice(0, 4);
    const maxH = Math.max(...state.crews.map((c) => c.hours));
    const arc = Math.PI * 46;
    side.innerHTML = `
      <header><div><h2>Today</h2><p class="sub">Sample Co. &middot; ${s.total} jobs booked</p></div><span class="pill">Live</span></header>
      <div class="tiles">
        <div class="tile"><span class="k">Revenue <span class="tag-up">of $${(s.booked / 1000).toFixed(1)}k</span></span><span class="v">${money(s.revenue)}</span>${spark(hourly(done))}</div>
        <div class="tile"><span class="k">Crews out</span><span class="v">${state.crews.length}<small>of 4</small></span>
          <div class="crewbars">${state.crews.map((c) => `<span class="${c.hours === maxH ? 'hi' : ''}" style="height:${(c.hours / 9) * 100}%"></span>`).join('')}</div></div>
        <div class="tile"><span class="k">Jobs done <span class="tag-up">${Math.round((s.done / s.total) * 100)}%</span></span><span class="v">${s.done}<small>/ ${s.total}</small></span>${spark(hourly(done).map((_, i, a) => a.slice(0, i + 1).filter(Boolean).length))}</div>
        <div class="tile"><span class="k">On time</span>
          <svg class="gauge" viewBox="0 0 120 66" aria-hidden="true"><path class="g-track" d="M14,60 A46,46 0 0 1 106,60"/><path class="g-val" d="M14,60 A46,46 0 0 1 106,60" stroke-dasharray="${arc}" stroke-dashoffset="${arc * (1 - s.onTime / 100)}"/><text x="60" y="58">${s.onTime}%</text></svg></div>
      </div>
      <div><h2>Needs attention</h2></div>
      <div class="list">${attention.map(jobRow).join('') || '<p class="empty">Nothing waiting.</p>'}</div>`;
  } else if (v === 'jobs') {
    const q = state.query.trim().toLowerCase();
    const list = state.jobs.filter((j) => !q || [j.id, j.task, j.typeLabel, STATUS_LABEL[j.status], `crew ${j.crew}`].some((x) => x.toLowerCase().includes(q)));
    side.innerHTML = `<header><div><h2>Jobs</h2><p class="sub">${list.length} shown${q ? ` for "${escapeHtml(state.query)}"` : ''}</p></div><span class="pill">${s.done} done</span></header>
      <div class="list">${list.map(jobRow).join('') || '<p class="empty">No jobs match that search.</p>'}</div>`;
  } else if (v === 'crews') {
    side.innerHTML = `<header><div><h2>Crews</h2><p class="sub">Tap a crew to find it on the map</p></div><span class="pill">4 out</span></header>
      <div class="list">${state.crews.map((c) => {
        const jobs = state.jobs.filter((j) => j.crew === c.id);
        const busy = jobs.find((j) => j.status === 'onsite' || j.status === 'enroute');
        return `<button type="button" class="row" data-crew="${c.id}"><span class="av acc">C${c.id}</span>
          <span><b>${c.name}</b><small>${busy ? `${STATUS_LABEL[busy.status]} &middot; ${busy.id}` : 'Driving'} &middot; ${jobs.length} jobs</small>
          <span class="hours"><span style="width:${(c.hours / 9) * 100}%"></span></span></span>
          <span class="r">${c.hours} h</span></button>`;
      }).join('')}</div>`;
  } else {
    side.innerHTML = `<header><div><h2>Messages</h2><p class="sub">From crews and the office</p></div><span class="pill">${state.messages.filter((m) => m.unread).length} new</span></header>
      <div class="list">${state.messages.map((m, i) => `<button type="button" class="row ${m.unread ? 'on' : ''}" data-msg="${i}">
        <span class="av ${m.unread ? 'acc' : ''}">${m.from === 'Office' ? 'OF' : 'C' + m.from.slice(-1)}</span>
        <span><b>${m.from}</b><small>${m.text}</small></span><span class="r">${m.time}</span></button>`).join('')}</div>`;
  }
  $$('[data-job]', side).forEach((b) => b.addEventListener('click', () => select(b.dataset.job)));
  $$('[data-crew]', side).forEach((b) => b.addEventListener('click', () => {
    const c = state.crews.find((x) => x.id === +b.dataset.crew);
    c.node.classList.remove('found');
    void c.node.offsetWidth;
    c.node.classList.add('found');
    mapEl.classList.remove('no-crews');
    syncChip('crews', true);
    $$('[data-crew]', side).forEach((x) => x.classList.toggle('on', x === b));
    toast(`${c.name} is flashing on the map`);
    if (innerWidth < 900) mapEl.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
  }));
  $$('[data-msg]', side).forEach((b) => b.addEventListener('click', () => {
    const m = state.messages[+b.dataset.msg];
    toast(m.unread ? `Marked read: ${m.from}` : `${m.from}: ${m.text}`);
    m.unread = false;
    renderSide();
    updateBadge();
  }));
}

function jobRow(j) {
  return `<button type="button" class="row ${state.sel === j.id ? 'on' : ''}" data-job="${j.id}">
    <span class="av">${j.typeLabel[0]}</span>
    <span><b>${j.id} &middot; ${j.task}</b><small>${j.window} &middot; Crew ${j.crew} &middot; ${money(j.value)}</small></span>
    <span class="st s-${j.status}"><i></i>${STATUS_LABEL[j.status]}</span></button>`;
}

function escapeHtml(s) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function updateBadge() {
  const n = state.messages.filter((m) => m.unread).length;
  $('#msgBadge').textContent = n ? String(n) : '';
}

/* ---------------- dock: ring + bars ---------------- */
function renderDock() {
  const s = summary(state.jobs);
  const ring = $('#ring');
  const radii = [66, 52, 38];
  ring.innerHTML = JOB_TYPES.map((t, i) => {
    const r = radii[i];
    const c = 2 * Math.PI * r;
    const share = s.mix[t.key] / s.total;
    return `<circle class="track" cx="80" cy="80" r="${r}" stroke-width="9"/>
      <circle class="arc" cx="80" cy="80" r="${r}" stroke-width="9" stroke="${TYPE_COLOR[t.key]}" stroke-dasharray="${(c * share).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 80 80)"/>`;
  }).join('') + `<text x="80" y="86">${s.total}</text><text class="small" x="80" y="102">JOBS</text>`;
  $('#legend').innerHTML = JOB_TYPES.map((t) => `<li><i style="background:${TYPE_COLOR[t.key]}"></i>${t.label}<b>${Math.round((s.mix[t.key] / s.total) * 100)}%</b></li>`).join('');

  const weeks = state.weeks.slice(-state.range);
  const max = Math.max(...weeks.map((w) => w.value));
  const min = Math.min(...weeks.map((w) => w.value));
  const h = (v) => 22 + (78 * (v - min)) / Math.max(1, max - min);
  const bars = $('#bars');
  bars.innerHTML = weeks.map((w, i) => `<button type="button" class="bar ${i === weeks.length - 1 ? 'hi' : ''} ${state.pickedBar === w.label ? 'pick' : ''}" data-w="${w.label}" aria-label="${w.label}, ${money(w.value)}">
    <span class="col" style="height:0"></span><small>${w.label}</small></button>`).join('');
  requestAnimationFrame(() => $$('.col', bars).forEach((c, i) => { c.style.height = `${h(weeks[i].value)}%`; }));
  let tip = $('.bar-tip');
  if (!tip) tip = el('p', { class: 'bar-tip' }, bars.parentElement);
  const picked = weeks.find((w) => w.label === state.pickedBar) || weeks[weeks.length - 1];
  tip.textContent = `${picked.label}${picked === weeks[weeks.length - 1] ? ' (this week)' : ''}: ${money(picked.value)}`;
  $$('.bar', bars).forEach((b) => b.addEventListener('click', () => {
    state.pickedBar = b.dataset.w;
    renderDock();
  }));
}

/* ---------------- controls ---------------- */
function syncChip(layer, on) {
  const b = $(`.chip[data-layer="${layer}"]`);
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
}

function wire() {
  $$('.chip').forEach((b) => b.addEventListener('click', () => {
    const layer = b.dataset.layer;
    const on = b.getAttribute('aria-pressed') !== 'true';
    syncChip(layer, on);
    if (layer === 'jobs') mapEl.classList.toggle('no-jobs', !on);
    if (layer === 'crews') mapEl.classList.toggle('no-crews', !on);
    if (layer === 'heat') mapEl.classList.toggle('heat', on);
    if (layer === 'roads') mapEl.classList.toggle('roads', on);
    toast(`${b.textContent} layer ${on ? 'on' : 'off'}`);
  }));
  $$('.nav').forEach((b) => b.addEventListener('click', () => {
    state.view = b.dataset.view;
    $$('.nav').forEach((x) => {
      x.classList.toggle('on', x === b);
      x.setAttribute('aria-pressed', String(x === b));
    });
    renderSide();
    if (innerWidth < 900) toast(`${$('span', b).textContent} shown below`);
  }));
  $$('.seg button').forEach((b) => b.addEventListener('click', () => {
    state.range = +b.dataset.weeks;
    state.pickedBar = null;
    $$('.seg button').forEach((x) => {
      x.classList.toggle('on', x === b);
      x.setAttribute('aria-pressed', String(x === b));
    });
    $('#revSub').textContent = `Invoiced per week, last ${state.range}`;
    renderDock();
    toast(`Showing the last ${state.range} weeks`);
  }));
  const search = $('#search');
  search.addEventListener('input', () => {
    state.query = search.value;
    paintPins();
    if (state.view === 'jobs') renderSide();
  });
  search.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const first = state.jobs.find((j) => !j.node.classList.contains('dim'));
    if (first) select(first.id, true);
    else toast('No jobs match that search');
  });
  new ResizeObserver(() => { paintPins(); layoutOverlay(); }).observe(mapEl);
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting) startLoop();
    else running = false;
  }).observe(mapEl);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) running = false;
    else startLoop();
  });
}

async function main() {
  const map = await (await fetch('data/map.json')).json();
  drawMap(map);
  state.jobs = makeJobs(map);
  state.crews = makeCrews(map);
  buildPins();
  drawHeat();
  state.sel = (state.jobs.find((j) => j.status === 'late') || state.jobs.find((j) => j.status === 'scheduled') || state.jobs[0]).id;
  wire();
  updateBadge();
  refresh();
  if (reduced) layoutOverlay();
}

main().catch((err) => {
  console.error(err);
  toast('The map data did not load. Serve this folder over http, not file://');
});
