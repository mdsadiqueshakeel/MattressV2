import test from 'node:test';
import assert from 'node:assert/strict';
import {
  layout,
  height,
  display,
  toMM,
  restore,
  initial,
  layerIssue,
  sizeIssue,
} from '../src/studio/model.js';
const c = {
  foams: ['a', 'b', 'c'].map((id) => ({ id, options: [{ id, thicknesses: [25, 50] }] })),
  fabrics: [{ id: 'x' }],
  sizes: [],
  policy: {
    max_layers: 3,
    stacks: [['a', 'b', 'c']],
    covers: [],
    finishes: [],
    height_mm: [20, 200],
    foams: Object.fromEntries(['a', 'b', 'c'].map((id) => [id, { thickness_mm: [25, 50] }])),
  },
};
test('mm and display precision', () => {
  assert.equal(toMM(78, 'in'), 1981);
  assert.equal(toMM(152.4, 'cm'), 1524);
  for (const unit of ['mm', 'cm', 'in'])
    for (let v = 700; v <= 2400; v++) assert.equal(toMM(display(v, unit), unit), v);
});
test('unequal layers meet without overlap and explode symmetrically', () => {
  const layers = [{ mm: 30 }, { mm: 70 }, { mm: 100 }];
  assert.equal(height(layers), 200);
  assert.deepEqual(layout(layers), [85, 35, -50]);
  assert.deepEqual(layout(layers, 120), [205, 35, -170]);
});
test('legacy dimension boundaries and layer rules', () => {
  const d = initial(c);
  assert.equal(sizeIssue({ length_mm: 1500, width_mm: 2200 }), '');
  assert.ok(sizeIssue({ length_mm: 2401, width_mm: 2200 }));
  assert.equal(layerIssue(d, c.policy), '');
  assert.ok(layerIssue({ ...d, layers: d.layers.toReversed() }, c.policy));
  assert.ok(layerIssue({ ...d, layers: d.layers.concat(d.layers) }, c.policy));
});
test('saved configuration rejects removed grades or fabrics', () => {
  const d = initial(c);
  assert.deepEqual(restore(c, JSON.parse(JSON.stringify(d))), d);
  assert.equal(restore({ ...c, fabrics: [] }, d), null);
  assert.equal(restore({ ...c, foams: c.foams.slice(1) }, d), null);
});

import { quiltGeometry, weltGeometry } from '../src/studio/upholstery.js';
test('all quilt patterns produce indexed, finite surfaces with real relief', () => {
  for (const pattern of ['tufted', 'diamond', 'channel', 'wave', 'plain']) {
    const g = quiltGeometry(1.524, 1.981, pattern);
    g.computeBoundingBox();
    assert.ok(g.attributes.normal.array.every(Number.isFinite));
    assert.ok(g.attributes.position.array.every(Number.isFinite));
    assert.ok(g.index.count / 3 < 45000);
    assert.ok(g.boundingBox.max.y - g.boundingBox.min.y > (pattern === 'plain' ? 0.007 : 0.019));
    assert.ok(Math.abs(g.boundingBox.max.x - 0.762) < 0.0001);
    assert.ok(Math.abs(g.boundingBox.max.z - 0.9905) < 0.0001);
    g.dispose();
  }
});
test('piping closes around the perimeter without gaps', () => {
  const g = weltGeometry(1.5, 2, 0.008, 0);
  const p = g.attributes.position;
  for (let k = 0; k < 11; k++) {
    const j = p.count - 11 + k;
    assert.ok(Math.hypot(p.getX(j) - p.getX(k), p.getY(j) - p.getY(k), p.getZ(j) - p.getZ(k)) < 0.00001);
  }
});
