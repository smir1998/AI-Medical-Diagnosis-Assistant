import assert from "node:assert/strict";
import { test } from "node:test";
import { wristBoxes, wristPixels, WRIST_SIZE } from "../src/lib/wrist.ts";
import { assets } from "../src/lib/modelTypes.ts";
import { adjustedFractureScore, displayFractureScore } from "../src/lib/fractureScores.ts";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const rows = (...values) => ({
  dims: [values.length, 14],
  data: Float32Array.from(values.flatMap(row => [...row, ...Array(8).fill(0)])),
});

test("hand and leg use their own fitted scores and preserve the inconclusive range", () => {
  const hand = adjustedFractureScore(0, "hand");
  const leg = adjustedFractureScore(0, "leg");
  assert.equal(displayFractureScore(hand.score), "30.3");
  assert.equal(displayFractureScore(leg.score), "32.8");
  assert.match(hand.summary, /Inconclusive/);
  assert.match(adjustedFractureScore(-4, "leg").summary, /cannot rule out/);
  assert.match(adjustedFractureScore(4, "hand").summary, /Strong fracture signal/);
  assert.throws(() => adjustedFractureScore(NaN, "hand"));
});

test("rounding does not show a score at a higher band boundary", () => {
  assert.equal(displayFractureScore(0.09999), "<10.0");
  assert.equal(displayFractureScore(0.10), "10.0");
  assert.equal(displayFractureScore(0.4999), "<50.0");
  assert.equal(displayFractureScore(0.50), "50.0");
});

test("wrist detector filters markers, hardware and weak candidates and restores normalized coordinates", () => {
  const detections = rows(
    [0, 0, 32, 64, 0.99, 8], [0, 0, 64, 32, 0.85, 4],
    [20, 40, 48, 90, 0.30, 3], [160, 320, 480, 480, 0.75, 3],
    [-10, 64, 128, 650, 0.875, 3],
  );
  assert.deepEqual(wristBoxes(detections), [
    { x: 0, y: 0.1, width: 0.2, height: 0.9, score: 0.875 },
    { x: 0.25, y: 0.5, width: 0.5, height: 0.25, score: 0.75 },
  ]);
});

test("empty detections stay empty and invalid inference never becomes a negative result", () => {
  assert.deepEqual(wristBoxes(rows()), []);
  assert.throws(() => wristBoxes({ dims: [1, 6], data: new Float32Array(6) }));
  assert.throws(() => wristBoxes(rows([20, 20, 1, 1, 0.8, 3])));
  assert.throws(() => wristBoxes(rows([0, 0, 10, 10, NaN, 3])));
  assert.throws(() => wristBoxes(rows([0, 0, 10, 10, 1.2, 3])));
});

test("wrist input is RGB in channel-first order with normalized intensities and no padding", () => {
  const plane = WRIST_SIZE ** 2;
  const x = wristPixels(new Uint8ClampedArray([255, 128, 0, 255, 0, 0, 255, 255]), 1, 2);
  assert.equal(x.length, plane * 3);
  assert.equal(x[0], 1);
  assert.equal(x[plane], Math.fround(128 / 255));
  assert.equal(x[2 * plane], 0);
  assert.equal(x[plane - 1], 0);
  assert.equal(x[3 * plane - 1], 1);
});

test("each packaged model matches its browser integrity manifest", async () => {
  for (const { file, bytes, sha256 } of Object.values(assets)) {
    const data = await readFile(new URL("../public/models/" + file, import.meta.url));
    assert.equal(data.length, bytes, file);
    assert.equal(createHash("sha256").update(data).digest("hex"), sha256, file);
  }
});
