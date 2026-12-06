import assert from 'node:assert/strict';
import test from 'node:test';
import { camera2Inventory } from '../src/utils/camera2Inventory.ts';

const camera = (id, facing, extra = {}) => ({
  id,
  facing,
  public: true,
  logical: false,
  focalMm: null,
  sensorWidthMm: null,
  sensorHeightMm: null,
  ...extra,
});

test('selects a rear when available and preserves selection across review', () => {
  const inventories = [
    [camera('rear', 1)],
    [camera('front', 0)],
    [camera('wide', 1), camera('ultra', 1)],
    [camera('wide', 1), camera('tele', 1)],
    [camera('wide', 1), camera('ultra', 1), camera('tele', 1)],
    [camera('a', 1), camera('b', 1), camera('c', 1), camera('d', 1)],
  ];
  for (const inventory of inventories) {
    const result = camera2Inventory(inventory);
    assert.equal(result.selected?.facing, inventory.some((c) => c.facing === 1) ? 1 : 0);
    const selected = inventory.at(-1).id;
    assert.equal(camera2Inventory(inventory, selected).selected.id, selected);
  }
  assert.equal(camera2Inventory([]).selected, undefined);
});

test('deduplicates identical IDs without guessing that logical and physical IDs are interchangeable', () => {
  const inventory = [camera('logical', 1, { logical: true }), camera('aux', 1, { public: false })];
  assert.equal(camera2Inventory([...inventory, inventory[0]]).candidates.length, 2);
  assert.equal(camera2Inventory(inventory, 'aux').selected.id, 'aux');
});
