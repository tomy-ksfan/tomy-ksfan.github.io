(() => {
  "use strict";
  const study = window.toyRuns;
  if (!study) return;
  const {runs, drop, steps, dt} = study;
  const get = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const methods = {ekf:"EKF + grid", enkf:"EnKF", direct:"Direct + grid"};
  const descriptions = {
    ekf: {
      mu:"The extended Kalman filter (EKF) tracks the car’s motion. A separate Bayesian grid estimates friction from a noisy slip reading. Move one step past the drop to see the next update.",
      y:"The extended Kalman filter (EKF) combines a prediction from the motion model with new measurements. Zero marks the lane center. The friction grid updates separately."
    },
    enkf: {
      mu:"The ensemble Kalman filter (EnKF) updates 100 possible vehicle states with each reading. It estimates friction and motion together. Watch the first two updates after the drop.",
      y:"The ensemble Kalman filter (EnKF) estimates the car’s position by averaging 100 updated vehicle states. Zero marks the lane center."
    },
    direct: {
      mu:"The car uses sensor readings directly for motion. The separate friction grid gets the same inputs as in the EKF run, so the two friction curves match.",
      y:"The car uses the noisy lateral position reading directly. Compare it with the filtered estimates. Zero marks the lane center."
    }
  };
  const timeline = get("timeline"), signal = get("signal"), plot = get("plot");
  const share = get("share"), shareURL = get("share-url"), table = get("values");
  const focusStart = 55, focusEnd = 70;
  const initial = Number(params.get("step"));
  let method = Object.hasOwn(methods,params.get("method")) ? params.get("method") : "ekf";
  let step = Number.isInteger(initial) && initial >= 1 && initial <= steps ? initial : drop;
  let all = params.get("range") === "all" || step < focusStart || step > focusEnd;
  signal.value = params.get("signal") === "y" ? "y" : "mu";
  const friction = () => signal.value === "mu";
  const readings = () => runs[method][signal.value];
  const units = () => friction() ? "" : " m";
  const heading = () => methods[method] + " · " + (friction() ? "Friction coefficient" : "Lateral position (m)");
  const inside = ([truth,,low,high]) => truth >= low && truth <= high;
  const el = (tag,text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  function svg(tag, attrs, text) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key,value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  let start, end, x, y, bottom;
  function draw() {
    const w = plot.clientWidth, h = plot.clientHeight;
    if (!w || !h) return;
    const top = 32, left = 40, right = w - 17;
    bottom = h - 42;
    const ticks = friction() ? [0,0.2,0.4,0.6,0.8,1] : [-1.2,-0.8,-0.4,0,0.4,0.8,1.2];
    const low = ticks[0], high = ticks[ticks.length - 1];
    x = n => left + (right-left) * (n-start)/(end-start);
    y = v => bottom - (bottom-top)*(v-low)/(high-low);
    const values = readings().slice(start-1,end);
    const line = col => values.map((row,i) => x(start+i)+","+y(row[col]));
    const g = get("series");
    g.replaceChildren();
    for (const tick of ticks) {
      g.append(svg("line",{class:"grid",x1:left,x2:right,y1:y(tick),y2:y(tick)}));
      g.append(svg("text",{x:left-8,y:y(tick)+4,"text-anchor":"end"},tick));
    }
    const labels = all ? (w < 460 ? [1,30,60,90,120] : [1,20,40,60,80,100,120]) :
      (w < 460 ? [55,60,65,70] : [55,57,60,62,64,66,68,70]);
    for (const n of labels) g.append(svg("text",{x:x(n),y:bottom+18,"text-anchor":"middle"},n));
    g.append(svg("text",{x:(left+right)/2,y:h-2,"text-anchor":"middle"},"Simulation step"));
    const upper = line(3), lower = line(2);
    g.append(svg("polygon",{class:"ribbon",points:upper.concat(lower.slice().reverse()).join(" ")}));
    for (const points of [upper,lower]) g.append(svg("polyline",{class:"edge",points:points.join(" ")}));
    g.append(svg("text",{x:x(drop),y:16,"text-anchor":"middle",class:"event"},"Friction drop"));
    g.append(svg("line",{x1:x(drop),x2:x(drop),y1:21,y2:bottom,stroke:"var(--rust)","stroke-dasharray":"2 4"}));
    // The scenario switches at step 60. Only the simulator's friction path is a step function.
    const truth = friction() ? [[left,y(values[0][0])],[x(drop),y(values[0][0])],
        [x(drop),y(values[drop-start][0])],[right,y(values[drop-start][0])]] : line(0);
    g.append(svg("polyline",{class:"curve truth",points:truth.join(" ")}));
    g.append(svg("polyline",{class:"curve estimate",points:line(1).join(" ")}));
    if (!all) values.forEach((row,i) => g.append(svg("circle",{
      cx:x(start+i),cy:y(row[1]),r:3.4,class:"point estimate"
    })));
    mark();
  }
  function mark() {
    if (!x) return;
    const [truth,estimate] = readings()[step-1];
    const px = x(step);
    get("cursor").replaceChildren(
      svg("line",{x1:px,x2:px,y1:25,y2:bottom+2,class:"guide"}),
      svg("rect",{x:px-5.5,y:y(truth)-5.5,width:11,height:11,class:"point truth active"}),
      svg("circle",{cx:px,cy:y(estimate),r:5.5,class:"point estimate active"})
    );
  }
  function buildTable() {
    table.caption.textContent = heading() + " · Steps " + start + "–" + end + " · 95% interval";
    table.tBodies[0].replaceChildren(...readings().slice(start-1,end).map((row,i)=>{
      const tr = document.createElement("tr"), th = el("th",start+i);
      th.scope = "row";
      tr.append(th,...row.map(v => el("td",v.toFixed(5))));
      return tr;
    }));
  }
  let copied;
  function resetShare() {
    clearTimeout(copied);
    share.textContent = "Copy view link";
    shareURL.hidden = true;
  }
  function update(n) {
    step = Math.min(end,Math.max(start,n));
    const row = readings()[step-1], [truth,estimate,low,high] = row;
    const time = "Step " + step + " · " + (step*dt).toFixed(2) + " s";
    get("time").textContent = time;
    timeline.value = step;
    timeline.setAttribute("aria-valuetext",time);
    get("previous").disabled = step === start;
    get("next").disabled = step === end;
    const gap = Math.abs(truth-estimate);
    const digits = [low,high,estimate].some(v => truth !== v && truth.toFixed(3) === v.toFixed(3)) ? 5 : 3;
    for (const [id,v] of [["truth",truth],["estimate",estimate],["error",gap]]) {
      const field = get(id);
      field.textContent = v.toFixed(digits);
      if (!friction()) field.append(el("small",units()));
    }
    const note = (step === drop ? "Friction fell from 0.85 to 0.30. " : "") +
      "The simulated " + (friction() ? "friction coefficient" : "position") +
      " was " + (inside(row) ? "inside" : "outside") + " the 95% interval from " +
      low.toFixed(digits) + " to " + high.toFixed(digits) + units() + ".";
    get("interpretation").textContent = note;
    get("plot-desc").textContent = time + ". Simulated " + truth.toFixed(digits) + units() +
      ", estimated " + estimate.toFixed(digits) + units() + ". " + note;
    const body = table.tBodies[0];
    body.querySelector("[aria-current]")?.removeAttribute("aria-current");
    body.rows[step-start].setAttribute("aria-current","step");
    resetShare();
    mark();
  }
  function refresh() {
    start = all ? 1 : focusStart;
    end = all ? steps : focusEnd;
    if (step < start || step > end) step = drop;
    timeline.min = start;
    timeline.max = end;
    get("zoom").textContent = all ? "Zoom to friction drop" : "Show all 120 steps";
    get("purpose").textContent = descriptions[method][signal.value];
    get("plot-title").textContent = heading() + " · Steps " + start + "–" + end;
    buildTable();
    draw();
    update(step);
  }
  for (const choice of document.querySelectorAll('input[name="method"]')) {
    choice.checked = choice.value === method;
    choice.addEventListener("change",()=>{method=choice.value; refresh();});
  }
  signal.addEventListener("change",refresh);
  get("previous").addEventListener("click",()=>update(step-1));
  get("next").addEventListener("click",()=>update(step+1));
  get("drop").addEventListener("click",()=>update(drop));
  get("zoom").addEventListener("click",()=>{all=!all; refresh();});
  timeline.addEventListener("input",()=>update(timeline.valueAsNumber));
  plot.addEventListener("click",event=>{
    const value = event.clientX - plot.getBoundingClientRect().left;
    update(start + Math.round((value-x(start)) / (x(end)-x(start)) * (end-start)));
  });
  share.addEventListener("click",async () => {
    const url = new URL(location.href);
    url.search = new URLSearchParams({method,signal:signal.value,step,range:all?"all":"drop"});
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
  get("interactive").hidden = false;
  get("signal-picker").hidden = false;
  refresh();
  get("static-view").hidden = true;
  if ("ResizeObserver" in window) new ResizeObserver(draw).observe(plot);
  else window.addEventListener("resize",draw);
})();
