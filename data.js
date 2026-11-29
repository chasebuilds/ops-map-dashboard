// Seeded sample data for the demo. Pure functions, no DOM, so node:test can check them.

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const JOB_TYPES = [
  { key: 'repair', label: 'Repair', base: 180 },
  { key: 'install', label: 'Install', base: 1450 },
  { key: 'maint', label: 'Maintenance', base: 120 },
];

export const STATUSES = ['scheduled', 'enroute', 'onsite', 'done', 'late'];
export const STATUS_LABEL = {
  scheduled: 'Scheduled',
  enroute: 'En route',
  onsite: 'On site',
  done: 'Done',
  late: 'Running late',
};

const TASKS = {
  repair: ['Furnace not igniting', 'Leaking water heater', 'Breaker keeps tripping', 'AC blowing warm'],
  install: ['Heat pump install', 'Water heater swap', 'Panel upgrade', 'Mini-split, 2 zones'],
  maint: ['Fall furnace tune-up', 'Filter and coil clean', 'Annual safety check', 'Duct inspection'],
};

export function centroid(pts) {
  let x = 0;
  let y = 0;
  const n = pts.length / 2;
  for (let i = 0; i < pts.length; i += 2) {
    x += pts[i];
    y += pts[i + 1];
  }
  return [x / n, y / n];
}

// Jobs and crews stay in this part of the map (fractions of width and height).
export const AREA = { x0: 0.22, x1: 0.58, y0: 0.36, y1: 0.64 };
const inArea = ([x, y], w, h) => x > w * AREA.x0 && x < w * AREA.x1 && y > h * AREA.y0 && y < h * AREA.y1;

// Jobs sit on real building footprints.
export function makeJobs(map, seed = 7, count = 22) {
  const r = rng(seed);
  const { width: w, height: h } = map;
  const spots = map.layers.building
    .map(centroid)
    .filter((c) => inArea(c, w, h));
  const picked = [];
  const minGap = 44;
  for (let tries = 0; picked.length < count && tries < 5000; tries++) {
    const s = spots[Math.floor(r() * spots.length)];
    if (s && picked.every((p) => Math.hypot(p[0] - s[0], p[1] - s[1]) > minGap)) picked.push(s);
  }
  const statusBag = ['done', 'done', 'done', 'done', 'done', 'done', 'onsite', 'onsite', 'onsite',
    'enroute', 'enroute', 'scheduled', 'scheduled', 'scheduled', 'scheduled', 'late'];
  return picked.map(([x, y], i) => {
    const type = JOB_TYPES[i % 3 === 1 && r() < 0.6 ? 1 : Math.floor(r() * 3)];
    const status = statusBag[Math.floor(r() * statusBag.length)];
    const hour = 8 + Math.floor(r() * 9);
    return {
      id: `J-${1040 + i}`,
      x: Math.round(x),
      y: Math.round(y),
      type: type.key,
      typeLabel: type.label,
      task: TASKS[type.key][Math.floor(r() * 4)],
      status,
      crew: 1 + Math.floor(r() * 4),
      value: Math.round((type.base * (0.7 + r() * 0.9)) / 5) * 5,
      window: `${hour > 12 ? hour - 12 : hour}:${r() < 0.5 ? '00' : '30'} ${hour >= 12 ? 'pm' : 'am'}`,
      eta: 5 + Math.floor(r() * 35),
    };
  });
}

// Each crew drives back and forth along one of the longest roads that cross the job area.
export function makeCrews(map, seed = 11) {
  const r = rng(seed);
  const { width: w, height: h } = map;
  const roads = [...map.layers.major, ...map.layers.minor]
    .filter((p) => inArea(centroid(p), w, h))
    .sort((a, b) => length(b) - length(a))
    .slice(0, 8);
  return [1, 2, 3, 4].map((n, i) => ({
    id: n,
    name: `Crew ${n}`,
    road: roads[(i * 2) % roads.length],
    t: r(),
    speed: 0.012 + r() * 0.01,
    hours: Math.round((3 + r() * 5) * 10) / 10,
  }));
}

export function length(pts) {
  let d = 0;
  for (let i = 2; i < pts.length; i += 2) d += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
  return d;
}

// Point at fraction t (0..1) along a polyline.
export function pointAt(pts, t) {
  const total = length(pts);
  let want = Math.max(0, Math.min(1, t)) * total;
  for (let i = 2; i < pts.length; i += 2) {
    const seg = Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    if (want <= seg || i === pts.length - 2) {
      const k = seg ? Math.min(1, want / seg) : 0;
      return [pts[i - 2] + (pts[i] - pts[i - 2]) * k, pts[i - 1] + (pts[i + 1] - pts[i - 1]) * k];
    }
    want -= seg;
  }
  return [pts[0], pts[1]];
}

export function weeklyRevenue(seed = 3, weeks = 12) {
  const r = rng(seed);
  let v = 14000;
  return Array.from({ length: weeks }, (_, i) => {
    v = Math.max(8000, v + (r() - 0.42) * 3200);
    return { label: `W${i + 1}`, value: Math.round(v / 10) * 10 };
  });
}

export function summary(jobs) {
  const done = jobs.filter((j) => j.status === 'done');
  const late = jobs.filter((j) => j.status === 'late').length;
  const started = jobs.filter((j) => j.status !== 'scheduled').length;
  const mix = Object.fromEntries(JOB_TYPES.map((t) => [t.key, jobs.filter((j) => j.type === t.key).length]));
  return {
    total: jobs.length,
    done: done.length,
    revenue: done.reduce((s, j) => s + j.value, 0),
    booked: jobs.reduce((s, j) => s + j.value, 0),
    onTime: started ? Math.round(((started - late) / started) * 100) : 100,
    mix,
  };
}
