import { test } from "node:test";
import assert from "node:assert/strict";
import heads from "../src/data/orthoHeads.json" with { type: "json" };
import { ageWarning, applyOrthoHead } from "../src/lib/orthoHeads.ts";
import { grayscale, normalizedRgb, resizeHorizontal, resizeVertical } from "../src/lib/xrayPixels.ts";

const tensor = () => ({ dims: [1, 257, 384], data: new Float32Array(257 * 384) });

test("age conflicts block the inappropriate adult or pediatric research model", () => {
  for (const region of ["adultWrist", "hip", "shoulder"]) {
    assert.match(ageWarning(region, 17), /child|adult studies/);
    assert.equal(ageWarning(region, 18), "");
    assert.equal(ageWarning(region, undefined), "");
  }
  assert.match(ageWarning("wrist", 18), /Adult wrist/);
  assert.equal(ageWarning("wrist", 17), "");
  assert.equal(ageWarning("chest", 40), "");
});

test("adult wrist and hip use distinct fitted global and patch coefficients", () => {
  const t = tensor();
  t.data[0] = 2;
  t.data[384] = 4;
  for (const region of ["adultWrist", "hip"]) {
    const head = heads[region];
    const result = applyOrthoHead(region, t);
    const expected = head.bias + 2 * head.weights[0] + 4 * head.weights[384] / 256;
    assert.equal(result.score, 1 / (1 + Math.exp(-expected)));
    assert.equal(result.camMap.length, 256);
    assert.equal(result.region, region);
    assert.match(result.summary, /cannot exclude/);
  }
  assert.notEqual(applyOrthoHead("hip", t).score, applyOrthoHead("adultWrist", t).score);
  assert.match(applyOrthoHead("adultWrist", t).summary, /missed all five/);
});

test("shoulder map uses a fixed training floor and never produces an image score", () => {
  const t = tensor();
  const head = heads.shoulder;
  const peak = 37;
  const scale = (head.ceiling - head.bias + 1) / head.weights.reduce((sum, w) => sum + w*w, 0);
  t.data.set(head.weights.map(w => w * scale), (peak+1) * 384);
  const result = applyOrthoHead("shoulder", t);
  assert.equal(result.camMap[peak], 1);
  assert.equal(result.camMap.filter(Boolean).length, 1);
  assert.equal("score" in result, false);
  assert.match(result.summary, /missed all 10/);
  assert.match(applyOrthoHead("shoulder", tensor()).summary, /No region/);
});

test("invalid spatial features fail before returning a result", () => {
  const t = tensor();
  assert.throws(() => applyOrthoHead("hip"));
  assert.throws(() => applyOrthoHead("shoulder", { ...t, dims: [257, 384] }));
  assert.throws(() => applyOrthoHead("adultWrist", { ...t, data: new Float32Array(10) }));
  t.data[t.data.length - 1] = NaN;
  assert.throws(() => applyOrthoHead("adultWrist", t));
});

test("non-square grayscale input retains edges and normalizes channels independently", () => {
  const raw = grayscale(Uint8ClampedArray.from([0,0,0,255,255,255,255,255]));
  const x = normalizedRgb(resizeVertical(resizeHorizontal(raw, 2, 1, 224), 224, 1, 224));
  const plane = 224 ** 2;
  assert.equal(x.length, 3 * plane);
  assert.equal(x[0], Math.fround(-0.485 / 0.229));
  assert.equal(x[plane-1], Math.fround((1-0.485) / 0.229));
  assert.equal(x[2*plane], Math.fround(-0.406 / 0.225));
});
