(() => {
  "use strict";
  const study = window.vehicleStudy;
  if (!study) return;
  const get = id => document.getElementById(id);
  const count = study.trajectories * study.origins.length;
  const size = study.overall.length;
  const sensor = get("sensor"), horizon = get("horizon"), plot = get("plot");
  const choices = Array.from(document.querySelectorAll('input[name="view"]'));
  const allSensors = new Option("All four sensors", "overall");
  const units = {lateral_position:"m", heading:"rad", speed:"m/s", slip_proxy:"m/s²", overall:""};
  // Each sensor uses fixed limits across all steps of the example.
  const domains = {lateral_position:[0,6,1], heading:[0,.7,.1], speed:[4.5,6.5,.5], slip_proxy:[-.5,2,.5]};
  const params = new URLSearchParams(location.search);
  let view = choices.find(el => el.value === params.get("view"))?.value || "coverage";
  const initial = Number(params.get("step"));
  let step = Number.isInteger(initial) && initial > 0 && initial <= size ? initial : 20;
  let channel = Object.hasOwn(study.channels, params.get("sensor")) ? params.get("sensor") : "lateral_position";
  const scores = ["learned","arx","persistence"];
  const models = ["PyTorch","Ridge ARX","Persistence"];
  const coverage = row => 100 * row.covered / count;
  const seconds = n => (n * study.dt).toFixed(2);
  const inside = e => e.observed >= e.low && e.observed <= e.high;
  const selected = () => sensor.value === "overall" ? study.overall : study.channels[channel];
  const unit = () => units[sensor.value];
  const label = () => sensor.selectedOptions[0].textContent;
  const el = (tag, text) => {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  };
  function svg(tag, attrs, text) {
    const e = document.createElementNS("http://www.w3.org/2000/svg",tag);
    for (const [name,value] of Object.entries(attrs)) e.setAttribute(name,value);
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function describe() {
    const rows = selected(), combined = sensor.value === "overall";
    if (view === "coverage") return {
      title:label() + " · Observed coverage (%)",
      purpose:"How often did the model’s 90% prediction interval contain the reading at each horizon? Each step compares 192 forecasts from 64 simulated drives.",
      keys:[["learned","Observed coverage"],["arx","90% target"]],
      fields:["Inside","Coverage","Mean width (" + unit() + ")"],
      values:r => [r.covered + "/" + count,coverage(r).toFixed(1) + "%", r.width.toFixed(4)],
      lines:[["learned",coverage]], axis:[0,100,20]
    };
    if (view === "interval") return {
      title:label() + " · One forecast (" + unit() + ")",
      purpose:"Follow one forecast from step 16 of the first test drive. The band spans the middle 90% of 64 simulated paths. Check where the recorded reading falls outside it.",
      keys:[["band","90% interval"],["learned","Mean forecast"],["observed","Reading (" + unit() + ")"]],
      fields:["Lower","Upper","Mean","Reading"],
      values:r => ["low","high","mean","observed"].map(k => r.example[k].toFixed(5)),
      lines:[["learned",r => r.example.mean],["observed",r => r.example.observed]],
      axis:domains[channel]
    };
    const high = Math.max(...rows.flatMap(r => scores.map(k => r[k])));
    const tick = [.01,.02,.05,.1,.2,.25,.5,1,2,5].find(n => n*6 >= high);
    return {
      title:combined ? "All sensors · Normalized MSE" : label() + " · RMSE (" + unit() + ")",
      purpose:combined ? "Compare all four sensors with equal weight. I scaled each error by the sensor’s training standard deviation before averaging squared errors. Lower is better." :
        "Compare root mean squared error (RMSE) on the same 192 forecasts. Lower is better. Choose “All four sensors” to compare normalized errors across signals.",
      keys:scores.map((k,i) => [k,models[i]]),
      fields:models, values:r => scores.map(k => r[k].toFixed(4)),
      lines:scores.map(k => [k,r => r[k]]), axis:[0, Math.ceil(high/tick)*tick,tick]
    };
  }

  let chart, x, y, firstX, span;
  function marker(style, px, py, big) {
    const r = big ? 5.5 : 2.8;
    const attrs = {class:"point " + style + (big ? " active" : "")};
    if (style === "arx") return svg("rect",{...attrs,x:px-r,y:py-r,width:2*r,height:2*r});
    if (style === "persistence" || style === "observed") {
      return svg("path",{...attrs,d:"M"+px+" "+(py-r*1.25)+"l"+r+" "+(2.1*r)+"h"+(-2*r)+"Z"});
    }
    return svg("circle",{...attrs,cx:px,cy:py,r});
  }
  function draw() {
    const w = plot.clientWidth, h = plot.clientHeight;
    if (!w || !h) return;
    const [min,max,inc] = chart.axis;
    const top = 15, base = h-42;
    firstX = view === "coverage" ? 44 : 40;
    span = w - firstX - 15;
    x = n => firstX + span * (n-1) / (size-1);
    y = v => base - (base-top) * (v-min) / (max-min);
    const rows = selected();
    const line = fn => rows.map(r => x(r.step)+","+y(fn(r)));
    const g = get("series");
    g.replaceChildren();
    for (let i=0; i<=Math.round((max-min)/inc); ++i) {
      const value = min+i*inc, py = y(value);
      const tick = Number(value.toFixed(3)) + (view === "coverage" ? "%" : "");
      g.append(svg("line",{x1:x(1),x2:x(size),y1:py,y2:py,class:"grid"}));
      g.append(svg("text",{x:firstX-9,y:py+4,"text-anchor":"end"},tick));
    }
    for (const n of (w<450 ? [1,8,16,24,32] : [1,4,8,12,16,20,24,28,32])) {
      g.append(svg("text",{x:x(n),y:base+18,"text-anchor":"middle"},n));
    }
    g.append(svg("text",{x:x(16.5),y:h-2,"text-anchor":"middle"},"Steps ahead"));
    if (view === "coverage") {
      g.append(svg("line",{class:"curve arx",x1:x(1),x2:x(size),y1:y(90),y2:y(90)}));
    } else if (view === "interval") {
      const upper = line(r=>r.example.high), lower = line(r=>r.example.low);
      g.append(svg("polygon",{class:"ribbon",points:upper.concat(lower.slice().reverse()).join(" ")}));
      for (const points of [lower,upper]) g.append(svg("polyline",{class:"edge",points:points.join(" ")}));
    }
    for (const [style,fn] of chart.lines) {
      if (style !== "observed") g.append(svg("polyline",{class:"curve "+style,points:line(fn).join(" ")}));
      for (const r of rows) {
        if (view !== "models" || r.step === 1 || r.step%4 === 0) g.append(marker(style,x(r.step),y(fn(r)),false));
      }
    }
    mark();
  }
  function mark() {
    if (!x) return;
    const row = selected()[step-1];
    get("cursor").replaceChildren(
      svg("line",{x1:x(step),x2:x(step),y1:8,y2:plot.clientHeight-40,class:"guide"}),
      ...chart.lines.map(([style,fn])=>marker(style,x(step),y(fn(row)),true))
    );
  }

  function populateTable() {
    const table = get("values");
    table.caption.textContent = chart.title + (view === "interval" ? " · First test window" : " · 192 forecasts per step");
    const header = el("tr","");
    for (const name of ["Step", ...chart.fields]) {
      const th = el("th",name);
      th.scope = "col";
      header.append(th);
    }
    table.tHead.replaceChildren(header);
    table.tBodies[0].replaceChildren(...selected().map(r => {
      const tr = el("tr",""), stepCell = el("th",r.step);
      stepCell.scope = "row";
      tr.append(stepCell,...chart.values(r).map(t=>el("td",t)));
      return tr;
    }));
  }

  function update() {
    const row = selected()[step-1];
    const combined = sensor.value === "overall";
    const title = step + (step === 1 ? " step" : " steps") + " · " + seconds(step) + " s";
    get("time").textContent = title;
    horizon.value = step;
    horizon.setAttribute("aria-valuetext",title);
    get("previous").disabled = step === 1;
    get("next").disabled = step === size;
    const stats = get("statistics");
    stats.replaceChildren();
    function stat(name, number, suffix="") {
      const group = el("div",""), dd = el("dd",number);
      if (suffix) dd.append(" ",el("small",suffix));
      group.append(el("dt",name),dd);
      stats.append(group);
    }
    let note;
    if (view === "coverage") {
      const pct = coverage(row);
      stat("Coverage",pct.toFixed(1)+"%");
      stat("Inside",row.covered,"of "+count);
      stat("Mean width",row.width.toFixed(3),unit());
      const gap = Math.abs(pct-90).toFixed(1);
      note = "At " + seconds(step) + " s, " + (count-row.covered) + " of " + count +
        " readings fell outside the interval. Coverage was " + gap + " percentage points " + (pct<90?"below":"above") + " the 90% target.";
    } else if (view === "interval") {
      const e = row.example;
      // Preserve the direction of misses even when a point is close to a bound.
      const digits = new Set([e.observed,e.low,e.high].map(v=>v.toFixed(3))).size < 3 ? 5 : 3;
      const fmt = v => v.toFixed(digits);
      stat("Reading",fmt(e.observed),unit());
      stat("Mean forecast",fmt(e.mean),unit());
      stat("90% interval",inside(e) ? "Inside" : "Outside");
      note = "At " + seconds(step) + " s, the interval ran from " + fmt(e.low) + " to " + fmt(e.high) + " " + unit() +
        ". The reading was " + (inside(e) ? "inside it." : e.observed < e.low ? "below its lower bound." : "above its upper bound.");
    } else {
      const best = scores.reduce((a,b)=>row[a] < row[b] ? a : b);
      scores.forEach((k,i)=>stat(models[i],row[k].toFixed(4),unit()));
      const score = combined ? "normalized MSE" : "RMSE for " + label().toLowerCase();
      note = models[scores.indexOf(best)] + " had the lowest " + score + " at " + seconds(step) + " s. " +
        (combined ? "This score gives each sensor equal weight." : "The ranking can change with the sensor or horizon.");
    }
    get("plot-desc").textContent = title + ". " + note;
    get("interpretation").textContent = note;
    const tbody = get("values").tBodies[0];
    tbody.querySelector("[aria-current]")?.removeAttribute("aria-current");
    tbody.rows[step-1].setAttribute("aria-current","step");
    resetShare();
    mark();
  }

  function refresh() {
    chart = describe();
    get("purpose").textContent = chart.purpose;
    get("plot-title").textContent = chart.title;
    get("key").replaceChildren(...chart.keys.map(([style,name])=>{
      const item = el("span",name);
      item.className = style;
      return item;
    }));
    if (view === "models") get("key").prepend(el("strong",sensor.value === "overall" ? "Normalized MSE" : "RMSE (" + unit() + ")"));
    populateTable();
    draw();
    update();
  }
  function changeView(next, combined=false) {
    view = next;
    if (view === "models") sensor.append(allSensors);
    else allSensors.remove();
    sensor.value = combined && view === "models" ? "overall" : channel;
    refresh();
  }
  function setStep(n) {
    step = Math.max(1,Math.min(size,n));
    update();
  }
  const share = get("share"), shareURL = get("share-url");
  let copied;
  function resetShare() {
    clearTimeout(copied);
    share.textContent = "Copy view link";
    shareURL.hidden = true;
  }
  share.addEventListener("click",async () => {
    const url = new URL(location.href);
    url.search = new URLSearchParams({view,sensor:sensor.value,step});
    url.hash = "experiment";
    resetShare();
    history.replaceState(history.state,"",url);
    try {
      await navigator.clipboard.writeText(url.href);
      share.textContent = "Link copied";
      copied = setTimeout(resetShare,2400);
    } catch {
      shareURL.value = url.href;
      shareURL.hidden = false;
      shareURL.select();
    }
  });
  for (const input of choices) {
    input.checked = input.value === view;
    input.addEventListener("change",()=>changeView(input.value));
  }
  sensor.addEventListener("change",()=>{
    if (sensor.value !== "overall") channel = sensor.value;
    refresh();
  });
  get("previous").addEventListener("click",()=>setStep(step-1));
  get("next").addEventListener("click",()=>setStep(step+1));
  horizon.addEventListener("input",()=>setStep(horizon.valueAsNumber));
  plot.addEventListener("click",event=>{
    const fraction = (event.clientX - plot.getBoundingClientRect().left - firstX) / span;
    setStep(1 + Math.round(fraction*(size-1)));
  });
  get("interactive").hidden = false;
  get("sensor-picker").hidden = false;
  changeView(view,params.get("sensor")==="overall");
  get("static-view").hidden = true;
  if ("ResizeObserver" in window) new ResizeObserver(draw).observe(plot);
  else window.addEventListener("resize",draw);
})();
