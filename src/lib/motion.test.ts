import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeIndicatorRect,
  computeScrollProgress,
  getStaggerDelayMs,
  resolveMotionDurationMs,
} from './motion';

test('getStaggerDelayMs clamps large indexes and handles non-positive values', () => {
  assert.equal(getStaggerDelayMs(-3), 0);
  assert.equal(getStaggerDelayMs(0), 0);
  assert.equal(getStaggerDelayMs(2, 50, 300), 100);
  assert.equal(getStaggerDelayMs(20, 50, 300), 300);
  assert.equal(getStaggerDelayMs(Number.NaN), 0);
});

test('computeScrollProgress returns normalized ratio between 0 and 1', () => {
  assert.equal(computeScrollProgress(0, 2000, 1000), 0);
  assert.equal(computeScrollProgress(500, 2000, 1000), 0.5);
  assert.equal(computeScrollProgress(1500, 2000, 1000), 1);
  assert.equal(computeScrollProgress(-100, 2000, 1000), 0);
  assert.equal(computeScrollProgress(100, 800, 900), 0);
});

test('computeIndicatorRect calculates relative offset and width safely', () => {
  assert.deepEqual(computeIndicatorRect(100, 240.25, 96.5), {
    x: 140.25,
    width: 96.5,
    visible: true,
  });
  assert.deepEqual(computeIndicatorRect(100, 90, 80), {
    x: 0,
    width: 80,
    visible: true,
  });
  assert.deepEqual(computeIndicatorRect(100, 120, 0), {
    x: 0,
    width: 0,
    visible: false,
  });
});

test('resolveMotionDurationMs zeroes duration when reduced motion is enabled', () => {
  assert.equal(resolveMotionDurationMs(260, false), 260);
  assert.equal(resolveMotionDurationMs(260, true), 0);
  assert.equal(resolveMotionDurationMs(-10, false), 0);
});
