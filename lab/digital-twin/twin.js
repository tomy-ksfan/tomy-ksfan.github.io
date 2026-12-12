(() => {
  "use strict";
  const study = window.forgingStudy;
  if (!Array.isArray(study) || study.length !== 30) return;
  const get = id => document.getElementById(id);
  const round = get("round"), planRound = get("plan-round"), weight = get("weight");
  const metric = get("metric"), chart = get("history"), surface = get("billet");
  const nisRound = get("nis-round"), zoom = get("nis-zoom");
  const sliders = [round, nisRound, planRound];
  const peak = study.reduce((best, row) => row.projected > best.projected ? row : best);
  const mean = key => study.reduce((sum, row) => sum + row[key], 0) / study.length;
  const normalized = study.flatMap(row => [row.projected, row.full]);
  const sharedScale = {ticks: [1, 3, 5, 7], low: Math.min(...normalized) - 0.35, high: Math.max(...normalized) + 0.35};
  const fullScale = {ticks: [1, 1.004, 1.008], low: Math.min(...study.map(r => r.full)) - 0.0008,
    high: Math.max(...study.map(r => r.full)) + 0.0008};
  const rows = document.querySelector(".plan-table tbody").rows;
  const modes = {
    estimate: {
      lines: [["before", "Before update"], ["after", "After update"]],
      ticks: [0, .05, .10, .15, .20], digits: 5, unit: " mm",
      note: "How close is the estimate to the true shape? This is the root mean squared distance between 1,024 pairs of corresponding surface points. A lower value after the sensor update means the estimate improved."
    },
    target: {
      lines: [["target", "First-hit forecast"]],
      ticks: [0, 150, 300, 450, 600], digits: 2, unit: " mm²",
      note: "Mean squared coordinate error to the target after the selected plan’s first predicted hit. This measures progress toward the desired shape."
    },
    nis: {
      lines: [["full", "All coordinates"], ["projected", "52 modes"]],
      ...sharedScale, digits: 3, unit: "",
      note: "Normalized innovation squared per dimension. A value near 1 is the reference. The average over all coordinates can hide large discrepancies in the 52 directions the filter tracks."
    }
  };
  const node = (tag, attributes, label) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    if (label !== undefined) element.textContent = label;
    return element;
  };
  let current = study[2], timer = null, showSurface = null;
  const left = 50, right = 16;
  function drawPlot(svg, lines, {ticks, low = 0, high}, decimals) {
    const width = svg.clientWidth;
    if (!width) return;
    const group = svg.querySelector("g");
    const bottom = svg.clientHeight - 31;
    const x = i => left + (width - left - right) * (i - 1) / (study.length - 1);
    high ??= Math.max(...ticks, ...study.flatMap(row => lines.map(([key]) => row[key])));
    const y = value => bottom - (bottom - 12) * (value - low) / (high - low);
    group.replaceChildren();
    for (const tick of ticks) {
      group.append(node("line", {x1:x(1), x2:x(30), y1:y(tick), y2:y(tick),
        class:tick === 1 ? "reference" : "gridline"}));
      group.append(node("text", {x:x(1)-9, y:y(tick)+4, "text-anchor":"end"}, tick.toFixed(decimals)));
    }
    for (const tick of [1,5,10,15,20,25,30]) {
      group.append(node("text", {x:x(tick), y:bottom+22, "text-anchor":"middle"}, tick));
    }
    group.append(node("line", {x1:x(current.round), x2:x(current.round), y1:4, y2:bottom+3, class:"cursor-line"}));
    for (const [key, style] of lines) {
      const points = study.map(row => x(row.round) + "," + y(row[key])).join(" ");
      group.append(node("polyline", {points, class:style}));
      for (const row of study) {
        const radius = row === current ? 5 : (width < 400 ? 2 : 2.5);
        const cx = x(row.round), cy = y(row[key]);
        group.append(style === "primary" ?
          node("circle", {cx, cy, r:radius, class:style}) :
          node("rect", {x:cx-radius, y:cy-radius, width:2*radius, height:2*radius, class:style}));
      }
    }
  }

  function drawDiagnostics() {
    drawPlot(get("nis-modes"), [["projected", "primary"]], sharedScale, 0);
    drawPlot(get("nis-full"), [["full", "comparison"]], zoom.checked ? fullScale : sharedScale, zoom.checked ? 3 : 0);
    get("nis-scale").textContent = zoom.checked
      ? "The lower plot uses a magnified vertical scale. Compare the tick labels."
      : "Both plots use the same vertical scale.";
    const projected = current.projected.toFixed(3), full = current.full.toFixed(5);
    get("nis-number").textContent = current.round;
    get("nis-modes-value").textContent = projected;
    get("nis-full-value").textContent = full;
    nisRound.setAttribute("aria-valuetext", "Round " + current.round + " of 30. 52 modes " + projected + ". All coordinates " + full + ".");
  }

  function drawHistory() {
    const config = modes[metric.value];
    const lines = config.lines.map(([key], i) => [key, config.lines.length === 2 && i === 0 ? "comparison" : "primary"]);
    drawPlot(chart, lines, config, metric.value === "estimate" ? 2 : 0);
    const readings = [];
    const description = [];
    config.lines.forEach(([key, label], index) => {
      const legend = document.createElement("span");
      legend.className = lines[index][1];
      const value = document.createElement("strong");
      value.textContent = current[key].toFixed(config.digits) + config.unit;
      legend.append(label + " ", value);
      readings.push(legend);
      description.push(legend.textContent);
    });
    const hit = document.createElement("strong");
    hit.textContent = "Round " + current.round;
    get("readout").replaceChildren(hit, ...readings);
    get("chart-title").textContent = metric.selectedOptions[0].textContent + " by round";
    get("chart-desc").textContent = hit.textContent + ". " + description.join(". ") + ". " + config.note;
    get("metric-note").textContent = config.note;
  }

  function choosePlan() {
    const percent = weight.valueAsNumber, w = percent / 100;
    const scores = current.plans.map(([first, last]) => w * first + (1-w) * last);
    const best = scores.indexOf(Math.min(...scores)) + 1;
    get("first-weight").textContent = percent + "%";
    get("last-weight").textContent = (100-percent) + "%";
    weight.setAttribute("aria-valuetext", percent + "% first hit, " + (100-percent) + "% fourth hit");
    get("plan-caption").textContent = "Round " + current.round + " · Predicted target MSE and weighted score (mm²). Lower is better.";
    current.plans.forEach((plan, i) => {
      const row = rows[i];
      row.classList.toggle("chosen", i+1 === best);
      row.cells[0].textContent = i+1;
      if (i+1 === best) {
        const flag = document.createElement("span");
        flag.textContent = "Best";
        row.cells[0].append(" ", flag);
      }
      [...plan,scores[i]].forEach((v,j) => row.cells[j+1].textContent = v.toFixed(4));
    });
    const changed = study.filter(r => {
      const costs = r.plans.map(([first, last]) => w * first + (1-w) * last);
      return costs.indexOf(Math.min(...costs)) + 1 !== r.selected;
    }).length;
    const winner = "Plan " + best + " has the lowest score. ";
    const recorded = best === current.selected ? "The recorded choice agrees." :
      "The recorded choice was plan " + current.selected + ".";
    const count = changed === 1 ? "1 round" : changed + " rounds";
    const effect = percent === 30 ? " This is the original weighting." :
      " Across all 30 shortlists, this weighting would change the choice in " + count + ".";
    get("winner").textContent = winner + recorded + effect;
  }

  function pause() {
    clearInterval(timer);
    timer = null;
    get("play").textContent = "Play";
    get("readout").setAttribute("aria-live", "polite");
    get("winner").setAttribute("aria-live", "polite");
    get("view-caption").setAttribute("aria-live", "polite");
  }

  function setRound(number) {
    current = study[number - 1];
    for (const slider of sliders) {
      slider.value = number;
      slider.setAttribute("aria-valuetext", number + " of 30");
    }
    get("round-number").textContent = get("plan-number").textContent = number;
    get("previous").disabled = number === 1;
    get("next").disabled = number === 30;
    if (showSurface) showSurface(current);
    else showPoster(number);
    drawHistory();
    drawDiagnostics();
    choosePlan();
    if (number === 30) pause();
  }

  function showPoster(number) {
    get("frame-caption").textContent = "Estimated surface after hit " + number;
    const url = "surfaces/" + String(number).padStart(2,"0") + ".webp";
    if (surface.getAttribute("src") !== url) {
      surface.src = url;
      surface.style.visibility = surface.complete && surface.naturalWidth ? "" : "hidden";
    }
    surface.alt = "Updated estimate of the billet surface after simulated hit " + number + ".";
    if (timer !== null && number < 30) {
      const next = new Image();
      next.src = "surfaces/" + String(number + 1).padStart(2, "0") + ".webp";
    }
  }

  function manual(number) {
    pause();
    setRound(number);
  }
  surface.addEventListener("load", () => {
    surface.style.visibility = "";
    get("frame-error").hidden = true;
  });
  surface.addEventListener("error", () => {
    if (showSurface) return;
    pause();
    get("frame-error").hidden = false;
  });
  for (const slider of sliders) slider.addEventListener("input", () => manual(slider.valueAsNumber));
  get("mean-modes").textContent = mean("projected").toFixed(3);
  get("mean-full").textContent = mean("full").toFixed(3);
  get("nis-peak").textContent = "Show peak at round " + peak.round;
  get("nis-peak").addEventListener("click", () => manual(peak.round));
  zoom.addEventListener("change", () => { pause(); drawDiagnostics(); });
  get("previous").addEventListener("click", () => manual(current.round-1));
  get("next").addEventListener("click", () => manual(current.round+1));
  get("play").addEventListener("click", () => {
    if (timer !== null) return pause();
    if (current.round === 30) setRound(1);
    get("play").textContent = "Pause";
    get("readout").setAttribute("aria-live", "off");
    get("winner").setAttribute("aria-live", "off");
    get("view-caption").setAttribute("aria-live", "off");
    timer = setInterval(() => {
      if (showSurface || surface.complete) setRound(current.round+1);
    }, 900);
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
  window.addEventListener("pagehide", pause);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(entries => {
      if (!entries[0].isIntersecting) pause();
    }).observe(get("experiment"));
  }
  get("overlay").addEventListener("change", event => get("target").hidden = !event.target.checked);
  get("restore").addEventListener("click", () => {
    weight.value = 30;
    manual(3);
  });
  weight.addEventListener("input", () => { pause(); choosePlan(); });
  metric.addEventListener("change", drawHistory);
  for (const plot of document.querySelectorAll(".round-plot")) {
    plot.addEventListener("click", event => {
      const fraction = (event.clientX - plot.getBoundingClientRect().left - left) / (plot.clientWidth - left - right);
      manual(Math.min(study.length, Math.max(1, 1 + Math.round(fraction * (study.length - 1)))));
    });
  }
  const redraw = () => { drawHistory(); drawDiagnostics(); };
  if ("ResizeObserver" in window) new ResizeObserver(redraw).observe(chart);
  else window.addEventListener("resize", redraw);
  document.querySelectorAll(".run-controls, .shape label, .trace-panel, .nis-figure, .plan-controls").forEach(el => el.hidden = false);
  get("static-nis").hidden = true;
  get("static-run").hidden = true;
  get("target").hidden = !get("overlay").checked;
  const first = Number(new URLSearchParams(location.search).get("round"));
  setRound(Number.isInteger(first) && first >= 1 && first <= study.length ? first : 3);

  // Keep the original 30 fixed views usable even on a slow or offline connection.
  const status = get("view-status");
  status.textContent = "Loading the 3D view…";
  status.hidden = false;
  import("./viewer.js?v=20261212-compare")
    .then(module => module.mount(study, pause, manual))
    .then(show => {
      show(current);
      showSurface = show;
      const hadFocus = get("fixed-shape").contains(document.activeElement);
      get("fixed-shape").hidden = true;
      get("frame-error").hidden = true;
      status.hidden = true;
      get("viewer").hidden = false;
      get("view-examples").hidden = false;
      if (hadFocus) get("outline").focus({preventScroll:true});
    })
    .catch(() => {
      status.textContent = "The 3D view is unavailable. Use the round slider to see the recorded estimates and the chart to compare errors.";
    });
})();
