(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  // The complete table is available without scripting.
  const comparison = byId("comparison");
  const study = byId("study");
  const studyRows = [...study.tBodies[0].rows];
  function filterStudy() {
    const mode = comparison.value;
    for (const row of studyRows) {
      row.hidden = mode === "size" ? row.dataset.rate !== "80" : mode !== "all" && row.dataset.n !== mode;
    }
    const label = comparison.selectedOptions[0].textContent;
    study.caption.textContent = label + " · Mean RMSE on missing entries over 50 runs per setting";
    const size = mode === "100" ? "100" : "200";
    const example = studyRows.find(row => row.dataset.n === size && row.dataset.rate === "80");
    const difference = example.cells[3];
    byId("paired-example").textContent = "At " + size + " × " + size + " with 80% missing, the mean difference was "
      + difference.firstChild.textContent + ". I computed the difference within each of the 50 test runs. "
      + "The standard deviation of these differences divided by √50 gives a Monte Carlo standard error of "
      + difference.querySelector("small").textContent.slice(1) + ".";
  }
  filterStudy();
  comparison.addEventListener("change", filterStudy);
  byId("study-picker").hidden = false;

  const data = window.matrixDemo;
  const canvases = [...document.querySelectorAll(".panels canvas")];
  if (!data || !canvases.every(canvas => canvas.getContext("2d"))) return;

  const controls = byId("controls");
  const goals = document.querySelector(".goal");
  const scores = document.querySelector(".score-table tbody").rows;
  const row = byId("row");
  const col = byId("col");
  const outputs = ["truth", "observed", "estimate", "error"].map(byId);
  const { n, truth } = data;
  let matrices, current;

  // Each palette and its legend use the same stops for every setting.
  function palette(id, min, max, stops) {
    const colors = stops.map(rgb => "rgb(" + rgb.join(",") + ")");
    byId(id).style.background = "linear-gradient(to right, " + colors.join(", ") + ")";
    return value => {
      if (value == null) return "#ffffff";
      const t = Math.min(1, Math.max(0, (value - min) / (max - min))) * (stops.length - 1);
      const left = Math.min(Math.floor(t), stops.length - 2);
      const rgb = stops[left].map((v, k) => Math.round(v + (stops[left + 1][k] - v) * (t - left)));
      return "rgb(" + rgb.join(",") + ")";
    };
  }
  const valueColor = palette("values", -0.1, 1.2,
    [[249, 225, 163], [193, 216, 190], [94, 166, 160], [34, 104, 117], [12, 45, 66]]);
  const errorColor = palette("errors", 0, 0.85,
    [[255, 248, 229], [249, 199, 133], [220, 120, 62], [160, 63, 34], [87, 29, 30]]);

  // Cache the cells so that moving the shared selection only redraws its outline.
  const layers = canvases.map(() => document.createElement("canvas"));
  function drawMaps() {
    layers.forEach((layer, index) => {
      layer.width = layer.height = canvases[index].width;
      const side = layer.width / n;
      const ctx = layer.getContext("2d");
      const color = index === 3 ? errorColor : valueColor;
      matrices[index].forEach((value, i) => {
        ctx.fillStyle = color(value);
        ctx.fillRect((i % n) * side, Math.floor(i / n) * side, side, side);
      });
    });
  }

  function selectCell() {
    const y = row.valueAsNumber - 1, x = col.valueAsNumber - 1;
    const valid = [x, y].every(k => Number.isInteger(k) && k >= 0 && k < n);
    canvases.forEach((canvas, index) => {
      const ctx = canvas.getContext("2d");
      ctx.drawImage(layers[index], 0, 0);
      if (!valid) {
        outputs[index].textContent = "—";
        return;
      }
      const side = canvas.width / n;
      for (const [color, width] of [["#fff", 7], ["#111", 3]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.strokeRect(x * side, y * side, side, side);
      }
      const value = matrices[index][y * n + x];
      outputs[index].textContent = value === null ? "Missing" : value.toFixed(4);
    });
  }

  function showDecision() {
    const cross = goals.querySelector(":checked").value === "cross";
    const score = cross ? "lowRmse" : "rmse";
    const delta = current.difference[score];
    const se = current.difference[cross ? "lowSe" : "se"];
    const change = (100 * Math.abs(delta) / current.unweighted[score]).toFixed(2);
    const target = cross ? "the other genre" : "all missing ratings";
    const finding = byId("finding");
    const decision = document.createElement("strong");
    let reason;
    if (current.pattern === "uniform") {
      decision.textContent = "Both methods give the same predictions.";
      reason = "Every rating has the same chance of appearing, so every normalized weight is one. The fits agree for either scoring choice.";
    } else if (Math.abs(delta) < se) {
      decision.textContent = "I would keep the unweighted fit for " + target + ".";
      reason = "The difference in mean RMSE (" + delta.toFixed(5).replace("-", "−")
        + ") is smaller than one Monte Carlo standard error (" + se.toFixed(5) + ").";
    } else {
      decision.textContent = "I would use " + (delta < 0 ? "IPW" : "the unweighted fit") + " for " + target + ".";
      reason = "In these 20 runs, weighting " + (delta < 0 ? "reduced" : "increased")
        + " mean RMSE by " + change + "%, from " + current.unweighted[score].toFixed(5)
        + " to " + current.ipw[score].toFixed(5) + ".";
    }
    scores[0].classList.toggle("selected", !cross);
    scores[1].classList.toggle("selected", cross);
    finding.replaceChildren(decision, " " + reason);
  }

  function showScores(run, method) {
    const methods = [run.unweighted, run.ipw, run.difference];
    [["rmse", "se"], ["lowRmse", "lowSe"]].forEach(([metric, error], i) => {
      methods.forEach((method, j) => {
        const cell = scores[i].cells[j + 1];
        const se = document.createElement("small");
        se.textContent = "±" + method[error].toFixed(5);
        cell.replaceChildren(method[metric].toFixed(5).replace("-", "−"), se);
      });
    });

    const peer = data.cases.find(c => c.missing === run.missing && c.noise === run.noise && c.pattern !== run.pattern);
    const [uniform, block] = run.pattern === "block" ? [peer, run] : [run, peer];
    const name = method === "ipw" ? "IPW" : "the unweighted fit";
    byId("pattern-finding").textContent = "With " + name + ", mean RMSE on missing ratings is " + uniform[method].rmse.toFixed(5)
      + " under uniform sampling and " + block[method].rmse.toFixed(5) + " under block sampling.";
    byId("score-context").textContent = (run.pattern === "uniform" ? "Uniform" : "By block")
      + " · " + run.missing + "% missing · Noise SD " + run.noise;
    showDecision();
  }

  function update() {
    const { pattern, noise, missing, method } = Object.fromEntries(new FormData(controls));
    const run = data.cases.find(c => c.missing === Number(missing) && c.pattern === pattern && c.noise === Number(noise));
    current = run;
    const fit = run[method].fit;
    const rate = 100 - run.missing;
    const description = pattern === "uniform"
      ? "Each rating has a " + rate + "% chance of appearing."
      : "We observe " + rate / 2 + "% of each block in the upper right and lower left, and " + 1.5 * rate + "% of each remaining block.";
    byId("sampling").textContent = run.observed.filter(x => x !== null).length + " of 1,600 ratings observed. " + description;
    byId("estimate-title").textContent = method === "ipw" ? "IPW estimate" : "Unweighted fit";
    matrices = [truth, run.observed, fit, fit.map((x, i) => Math.abs(x - truth[i]))];
    drawMaps();
    selectCell();
    showScores(run, method);
  }

  for (const canvas of canvases) {
    canvas.addEventListener("click", event => {
      const rect = canvas.getBoundingClientRect();
      const position = fraction => Math.max(1, Math.min(n, 1 + Math.floor(fraction * n)));
      col.value = position((event.clientX - rect.left) / rect.width);
      row.value = position((event.clientY - rect.top) / rect.height);
      selectCell();
    });
  }
  for (const input of [row, col]) {
    input.addEventListener("input", selectCell);
    input.addEventListener("change", () => {
      const value = Math.round(input.valueAsNumber) || 1;
      input.value = Math.min(n, Math.max(1, value));
      selectCell();
    });
  }
  byId("reset").addEventListener("click", () => {
    controls.reset();
    goals.querySelector('[value="all"]').checked = true;
    row.value = row.defaultValue;
    col.value = col.defaultValue;
    update();
  });
  controls.addEventListener("change", update);
  goals.addEventListener("change", showDecision);
  update();
  byId("fallback").hidden = true;
  byId("demo").hidden = false;
  byId("priority-fallback").hidden = true;
  byId("score-controls").hidden = false;
})();
