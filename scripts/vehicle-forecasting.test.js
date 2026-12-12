// From the site root: node --experimental-default-type=module --test scripts/vehicle-forecasting.test.js
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";

const dir = new URL("../lab/vehicle-forecasting/", import.meta.url);
const read = name => readFileSync(new URL(name, dir), "utf8");
const bundle = read("forecast-data.js").trim();
const study = JSON.parse(bundle.slice("window.vehicleStudy = ".length, -1));
const channels = ["lateral_position", "heading", "speed", "slip_proxy"];
const models = ["learned", "arx", "persistence"];
const lateral = study.channels.lateral_position;
const keys = (object, expected) => assert.deepEqual(Object.keys(object).sort(), [...expected].sort());

test("only four sensor summaries, combined scores and the first test window are exposed", () => {
  assert.match(bundle, /^window\.vehicleStudy = \{.*\};$/);
  keys(study, ["dt", "trajectories", "origins", "checkpoints", "channels", "overall"]);
  assert.deepEqual([study.dt, study.trajectories, study.origins], [0.05, 64, [16, 40, 64]]);
  keys(study.channels, channels);
  const examples = [];
  for (const name of [...channels, "overall"]) {
    const combined = name === "overall";
    const rows = combined ? study.overall : study.channels[name];
    assert.ok(Array.isArray(rows) && rows.length === 32);
    rows.forEach((r, i) => {
      keys(r, combined ? ["step", ...models] : ["step", ...models, "width", "covered", "example"]);
      assert.equal(r.step, i + 1);
      for (const m of models) assert.ok(Number.isFinite(r[m]) && r[m] >= 0);
      if (combined) return;
      assert.ok(Number.isFinite(r.width) && r.width > 0);
      assert.ok(Number.isInteger(r.covered) && r.covered >= 0 && r.covered <= 192);
      keys(r.example, ["observed", "mean", "low", "high"]);
      const {observed, mean, low, high} = r.example;
      assert.ok([observed, mean, low, high].every(Number.isFinite) && low <= high);
      examples.push([observed, mean, low, high]);
    });
  }
  // The original pilot diagnostic shows window zero. Pin the rounded values for all 128 points.
  assert.equal(createHash("sha256").update(JSON.stringify(examples)).digest("hex"),
    "32fdf47912f6539316247039453407984e9632a263ae82c1cc4093652b950ba5");
});

test("downloaded CSV matches all 160 aggregate rows and excludes individual forecasts", () => {
  const csv = read("metrics.csv").trim().split(/\r?\n/);
  assert.equal(csv.shift(), "step,seconds,channel,forecasts,covered_90,coverage_90,mean_width_90," +
    "learned_rmse,arx_rmse,persistence_rmse,learned_normalized_mse,arx_normalized_mse,persistence_normalized_mse");
  assert.equal(csv.length, 160);
  for (const [i, overall] of study.overall.entries()) {
    const start = [overall.step, (overall.step * study.dt).toFixed(2)];
    for (const name of channels) {
      const r = study.channels[name][i];
      assert.equal(csv.shift(), [...start, name, 192, r.covered, +(r.covered / 192).toFixed(8), r.width,
        ...models.map(m => r[m]), "", "", ""].join(","));
    }
    assert.equal(csv.shift(), [...start, "overall", 192, "", "", "", "", "", "", ...models.map(m => overall[m])].join(","));
  }
});

test("six lateral coverage counts and all 32 plotted positions agree with the study", () => {
  assert.deepEqual(study.checkpoints, [1, 3, 5, 10, 20, 32]);
  assert.deepEqual(study.checkpoints.map(h => lateral[h-1].covered), [163, 157, 160, 151, 111, 61]);
  const points = read("coverage.svg").match(/<polyline\b[^>]*?points="([^"]+)"/)[1].trim().split(/\s+/);
  assert.equal(points.length, 32);
  lateral.forEach(({covered}, i) => {
    assert.ok(covered / 192 < 0.9);
    const [x, y] = points[i].split(",").map(Number);
    assert.ok(Math.abs(x - (14 + 228 * i / 31)) <= 0.00501, "x at step " + (i+1));
    assert.ok(Math.abs(y - (122 - 110 * covered / 192)) <= 0.00501, "y at step " + (i+1));
  });
});

test("the static table matches each reported horizon without JavaScript", () => {
  const table = read("index.html").match(/<table class="note-table checkpoints">([\s\S]*?)<\/table>/)[1];
  const rows = Array.from(table.matchAll(/<tr><th scope="row">(.+?)<\/tr>/g), match =>
    match[1].replaceAll(/<\/t[dh]>/g, " ").replaceAll("<td>", "").trim().split(/\s+/));
  const total = study.trajectories * study.origins.length;
  assert.deepEqual(rows, study.checkpoints.map(step => {
    const {covered, width} = lateral[step - 1];
    return [String(step), (step * study.dt).toFixed(2), covered + "/" + total,
      (100 * covered / total).toFixed(1) + "%", width.toFixed(3)];
  }));
});

test("the reported winners beat both alternatives at every horizon", () => {
  for (const [name, winner] of [["speed", "learned"], ["slip_proxy", "arx"], ["overall", "arx"]]) {
    for (const r of study.channels[name] ?? study.overall) {
      assert.ok(models.every(m => m === winner || r[winner] < r[m]), name + " at step " + r.step);
    }
  }
});
