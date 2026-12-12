(() => {
  "use strict";
  const study = window.forgingStudy;
  if (!Array.isArray(study) || study.length !== 30) return;
  const get = id => document.getElementById(id);
  const round = get("round"), planRound = get("plan-round"), weight = get("weight");
  const metric = get("metric"), chart = get("history"), surface = get("billet");
  const rows = document.querySelector(".plan-table tbody").rows;
  const modes = {
    estimate: {
      lines: [["before", "Before update"], ["after", "After update"]],
      ticks: [0, .05, .10, .15, .20], digits: 5, unit: " mm",
      note: "Root mean squared distance between the estimated surface and simulated truth. A lower value after the update means the estimate improved."
    },
    target: {
      lines: [["target", "First-hit forecast"]],
      ticks: [0, 150, 300, 450, 600], digits: 2, unit: " mm²",
      note: "Mean squared coordinate error to the target after the selected plan’s first predicted hit. This measures progress toward the target, not accuracy against simulated truth."
    },
    nis: {
      lines: [["full", "All coordinates"], ["projected", "52 modes"]],
      ticks: [1, 2, 4, 6, 8], digits: 3, unit: "",
      note: "Normalized innovation squared per dimension. A value near 1 is the reference. The average over all coordinates can hide large discrepancies in the 52 directions the filter tracks."
    }
  };
  const node = (tag, attributes, label) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    if (label !== undefined) element.textContent = label;
    return element;
  };
  let current = study[2], timer = null;
  const xCoord = (i, width) => 44 + (width - 60) * (i - 1) / (study.length - 1);

  function drawHistory() {
    const config = modes[metric.value];
    const width = chart.clientWidth;
    if (!width) return;
    const group = get("plot");
    const x = i => xCoord(i, width);
    const values = study.flatMap(row => config.lines.map(([key]) => row[key]));
    const low = metric.value === "nis" ? Math.min(...values) - 0.25 : 0;
    const high = Math.max(...config.ticks, ...values);
    const y = value => 161 - 144 * (value - low) / (high - low);
    group.replaceChildren();
    for (const tick of config.ticks) {
      group.append(node("line", {x1:x(1), x2:x(30), y1:y(tick), y2:y(tick),
        class:metric.value === "nis" && tick === 1 ? "reference" : "gridline"}));
      group.append(node("text", {x:x(1)-9, y:y(tick)+4, "text-anchor":"end"},
        metric.value === "estimate" ? tick.toFixed(2) : tick));
    }
    for (const tick of [1,5,10,15,20,25,30]) {
      group.append(node("text", {x:x(tick), y:184, "text-anchor":"middle"}, tick));
    }
    group.append(node("line", {x1:x(current.round), x2:x(current.round), y1:7, y2:165, class:"cursor-line"}));
    const readings = [];
    const description = [];
    config.lines.forEach(([key, label], index) => {
      const style = config.lines.length === 2 && index === 0 ? "comparison" : "primary";
      const points = study.map(row => x(row.round) + "," + y(row[key])).join(" ");
      group.append(node("polyline", {points, class:style}));
      for (const row of study) {
        const radius = row === current ? 5 : 2.4;
        const cx = x(row.round), cy = y(row[key]);
        group.append(style === "primary" ?
          node("circle", {cx, cy, r:radius, class:style}) :
          node("rect", {x:cx-radius, y:cy-radius, width:2*radius, height:2*radius, class:style}));
      }
      const legend = document.createElement("span");
      legend.className = style;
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
  }

  function setRound(number) {
    current = study[number - 1];
    round.value = planRound.value = number;
    for (const slider of [round, planRound]) slider.setAttribute("aria-valuetext", number + " of 30");
    get("round-number").textContent = get("plan-number").textContent = number;
    get("previous").disabled = number === 1;
    get("next").disabled = number === 30;
    get("frame-caption").textContent = "Estimated surface after hit " + number;
    const url = "surfaces/" + String(number).padStart(2,"0") + ".webp";
    if (surface.getAttribute("src") !== url) {
      surface.src = url;
      surface.style.visibility = surface.complete && surface.naturalWidth ? "" : "hidden";
    }
    surface.alt = "Updated estimate of the billet surface after simulated hit " + number + ".";
    drawHistory();
    choosePlan();
    if (number === 30) pause();
    else if (timer !== null) {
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
    pause();
    get("frame-error").hidden = false;
  });
  for (const slider of [round, planRound]) slider.addEventListener("input", () => manual(slider.valueAsNumber));
  get("previous").addEventListener("click", () => manual(current.round-1));
  get("next").addEventListener("click", () => manual(current.round+1));
  get("play").addEventListener("click", () => {
    if (timer !== null) return pause();
    if (current.round === 30) setRound(1);
    get("play").textContent = "Pause";
    get("readout").setAttribute("aria-live", "off");
    get("winner").setAttribute("aria-live", "off");
    timer = setInterval(() => {
      if (surface.complete) setRound(current.round+1);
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
  chart.addEventListener("click", event => {
    const fraction = (event.clientX - chart.getBoundingClientRect().left - 44) / (chart.clientWidth - 60);
    manual(Math.min(30, Math.max(1, 1 + Math.round(fraction * 29))));
  });
  if ("ResizeObserver" in window) new ResizeObserver(drawHistory).observe(chart);
  else window.addEventListener("resize", drawHistory);
  document.querySelectorAll(".run-controls, .shape label, .trace-panel, .plan-controls").forEach(el => el.hidden = false);
  get("static-run").hidden = true;
  get("target").hidden = !get("overlay").checked;
  setRound(round.valueAsNumber);
})();
