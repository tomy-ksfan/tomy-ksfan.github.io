import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";

const read = file => readFileSync(new URL("../lab/toy-car/" + file, import.meta.url), "utf8").trim();
const script = read("runs.js");
const study = JSON.parse(script.slice("window.toyRuns = ".length, -1));
const {runs, steps} = study;
const [header, ...rows] = read("comparison.csv").split(/\r?\n/);
const fields = header.split(",");
const scores = rows.map(row => Object.fromEntries(row.split(",").map((v, i) => [fields[i], i ? +v : v])));
const pairs = {
  direct: ["Direct + grid", "Rule"], ekf: ["EKF + grid", "Rule"], grid: ["EKF + grid", "Grid MPC"],
  enkf: ["EnKF", "Rule"], mpc0: ["EnKF", "Ensemble MPC (λ = 0)"], mpc1: ["EnKF", "Ensemble MPC (λ = 1)"]
};

test("the public files contain only three rule-controlled traces and six summaries", () => {
  assert.match(script, /^window\.toyRuns = \{.*\};$/);
  assert.deepEqual(study, {dt: 0.05, drop: 60, steps: 120, runs});
  assert.deepEqual(Object.keys(runs), ["direct", "ekf", "enkf"]);
  assert.equal(header, "method,y_rmse,y_inside,mu_rmse,mu_inside,mean_cost,outside_steps");
  assert.deepEqual(scores.map(r => r.method), Object.keys(pairs));
  for (const row of rows) assert.match(row, /^\w+,\d+\.\d{8},\d+,\d+\.\d{8},\d+,\d+\.\d{8},\d+$/);
  assert.equal(createHash("sha256").update(JSON.stringify(runs)).digest("hex"),
    "507d5c21df6ff584db5b2ba119e335ee2bbfa9b8d46a785c3ff53b2fa5dbdc70");
});

test("all 720 state estimates reproduce RMSE and inclusive interval counts", () => {
  for (const [method, run] of Object.entries(runs)) {
    const score = scores.find(r => r.method === method);
    for (const [signal, points] of Object.entries(run)) {
      assert.equal(points.length, steps);
      let inside = 0, squaredError = 0;
      for (const point of points) {
        assert.ok(point.length === 4 && point.every(Number.isFinite));
        const [truth, estimate, low, high] = point;
        assert.ok(low <= high);
        if (low <= truth && truth <= high) inside++;
        squaredError += (truth - estimate) ** 2;
      }
      assert.equal(inside, score[signal + "_inside"]);
      // Each stored coordinate is rounded to five decimals before display.
      assert.ok(Math.abs(Math.sqrt(squaredError / steps) - score[signal + "_rmse"]) < 0.000011);
    }
  }
});

test("the drop begins at step 60 and the two grids give identical friction estimates", () => {
  for (const run of Object.values(runs)) run.mu.forEach(([truth], i) =>
    assert.equal(truth, i + 1 < 60 ? 0.85 : 0.30));
  assert.deepEqual(runs.direct.mu, runs.ekf.mu);
  assert.deepEqual(runs.ekf.mu.slice(59, 62).map(p => p[1]), [0.74781, 0.36535, 0.23328]);
  assert.deepEqual(runs.enkf.mu.slice(59, 62).map(p => p[1]), [0.76494, 0.542, 0.30260]);
});

test("the two comparison tables agree with the downloadable summaries", () => {
  const html = read("index.html");
  function body(id) {
    const table = html.split('id="' + id + '"')[1].split("</table>")[0].split("<tbody>")[1];
    return Array.from(table.matchAll(/<tr>([\s\S]*?)<\/tr>/g), row =>
      Array.from(row[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g), c => c[1].replace(/<[^>]+>/g, "").trim()));
  }
  assert.deepEqual(body("estimates"), scores.filter(r => runs[r.method]).map(r => [
    pairs[r.method][0], r.y_rmse.toFixed(4), r.y_inside + "/" + steps, r.mu_rmse.toFixed(4)]));
  assert.deepEqual(body("controllers"), scores.map(r => [
    ...pairs[r.method], r.mean_cost.toFixed(2), String(r.outside_steps)]));
});

test("the thumbnail line and markers show the 16 EKF grid estimates for steps 55–70", () => {
  const svg = read("drop.svg");
  const expected = runs.ekf.mu.slice(54, 70).map(([, estimate], i) => [35 + i * 14, +(124 - estimate * 100).toFixed(3)]);
  const points = svg.match(/<polyline\b[^>]*points="([^"]+)"/)[1].trim().split(/\s+/);
  assert.deepEqual(points.map(p => p.split(",").map(Number)), expected);
  const markers = svg.match(/<g\b[^>]*>([\s\S]*?)<\/g>/)[1];
  assert.deepEqual(Array.from(markers.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g), p => [+p[1], +p[2]]), expected);
});
