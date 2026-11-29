import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeJobs, makeCrews, weeklyRevenue, summary, pointAt, AREA } from '../data.js';

const map = JSON.parse(readFileSync(new URL('../data/map.json', import.meta.url)));

test('map file has every layer and the OSM credit', () => {
  for (const k of ['major', 'minor', 'service', 'river', 'water', 'building']) assert.ok(map.layers[k].length > 0, k);
  assert.match(map.attribution, /OpenStreetMap/);
});

test('jobs are repeatable for a seed and sit inside the job area', () => {
  const a = makeJobs(map);
  assert.deepEqual(a, makeJobs(map));
  assert.ok(a.length >= 18, `only ${a.length} jobs`);
  for (const j of a) {
    assert.ok(j.x > map.width * AREA.x0 && j.x < map.width * AREA.x1);
    assert.ok(j.y > map.height * AREA.y0 && j.y < map.height * AREA.y1);
  }
  assert.equal(new Set(a.map((j) => j.id)).size, a.length);
});

test('summary counts add up', () => {
  const jobs = makeJobs(map);
  const s = summary(jobs);
  assert.equal(s.total, jobs.length);
  assert.equal(Object.values(s.mix).reduce((x, y) => x + y, 0), jobs.length);
  assert.equal(s.revenue, jobs.filter((j) => j.status === 'done').reduce((x, j) => x + j.value, 0));
  assert.ok(s.onTime >= 0 && s.onTime <= 100);
});

test('crews drive on roads and pointAt stays on the line', () => {
  const crews = makeCrews(map);
  assert.equal(crews.length, 4);
  const road = [0, 0, 10, 0, 10, 10];
  assert.deepEqual(pointAt(road, 0), [0, 0]);
  assert.deepEqual(pointAt(road, 0.5), [10, 0]);
  assert.deepEqual(pointAt(road, 1), [10, 10]);
});

test('weekly revenue never drops below the floor', () => {
  const w = weeklyRevenue();
  assert.equal(w.length, 12);
  assert.ok(w.every((x) => x.value >= 8000));
});
