import {renderer, ramp} from "./mesh.js?v=20261212-3d2";
import {clamp, initialCamera, limits, readView, viewURL} from "./view-state.js?v=20261212-compare";

const get = id => document.getElementById(id);

function decode(buffer, study) {
  const header = new Uint16Array(buffer,0,6);
  const points = header[3], triangles = header[4];
  const bytes = 24 + study.length * (22*points + 12*triangles);
  if (new TextDecoder().decode(new Uint8Array(buffer,0,4)) !== "TFV1" ||
      header[2] !== study.length || points !== 1024 || triangles !== 2044 ||
      header[5] !== 0 || buffer.byteLength !== bytes) throw Error("Unexpected mesh data");
  const bounds = new Int16Array(buffer,12,6);
  let offset = 24;
  function read(Kind, count) {
    const result = new Kind(buffer,offset,count);
    offset += result.byteLength;
    return result;
  }
  const frames = study.map(row => {
    const frame = {};
    for (const type of ["before","after","truth"]) frame[type] = {xyz: read(Int16Array,3*points)};
    let end = 0;
    for (let i=0; i<frame.truth.xyz.length; i+=3) end = Math.max(end,frame.truth.xyz[i]);
    for (const mesh of Object.values(frame)) mesh.center = end/2;
    for (const stage of ["before","after"]) {
      const mesh = frame[stage];
      mesh.errors = read(Uint16Array,points);
      const rms = Math.sqrt(mesh.errors.reduce((sum,d) => sum + d*d,0) / points) / 10000;
      if (Math.abs(rms - row[stage]) > .000051) throw Error("Inconsistent round data");
      mesh.max = Math.max(...mesh.errors) / 10000;
      mesh.high = mesh.errors.reduce((n, d) => n + (d >= 2000), 0);
    }
    for (const stage of ["before","after"]) {
      const faces = read(Uint16Array,3*triangles);
      if (faces.some(i => i >= points)) throw Error("Invalid mesh index");
      frame[stage].faces = faces;
    }
    frame.truth.faces = frame.after.faces;
    return frame;
  });
  return {frames, bounds};
}

function orbit(scene, camera, redraw) {
  const pointers = new Map();
  const reset = () => { Object.assign(camera, initialCamera); redraw(); };
  function zoom(factor) {
    camera.zoom = clamp(camera.zoom*factor,limits.near,limits.far);
    redraw();
  }
  function rotate(dx,dy) {
    camera.az += dx;
    camera.el = clamp(camera.el+dy, -limits.tilt, limits.tilt);
    redraw();
  }
  scene.addEventListener("pointerdown", e => {
    if (e.target.tagName !== "CANVAS" || e.button !== 0 || pointers.size >= 2) return;
    e.target.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,e);
  });
  scene.addEventListener("pointermove", e => {
    const old = pointers.get(e.pointerId);
    if (!old) return;
    pointers.set(e.pointerId,e);
    if (pointers.size === 1) {
      rotate((e.clientX-old.clientX)*.012,(e.clientY-old.clientY)*.012);
    } else {
      const other = [...pointers.values()].find(p => p.pointerId !== e.pointerId);
      const dist = p => Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY);
      if (dist(old) > 5) zoom(dist(e)/dist(old));
    }
  });
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
    scene.addEventListener(type, e => pointers.delete(e.pointerId));
  }
  scene.addEventListener("wheel", e => {
    if (document.activeElement !== e.target || e.target.tagName !== "CANVAS" || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    zoom(Math.exp(-.002*clamp(e.deltaY,-120,120)));
  }, {passive:false});
  scene.addEventListener("keydown", e => {
    if (e.target.tagName !== "CANVAS" || e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key) {
      case "ArrowLeft": rotate(-.16,0); break;
      case "ArrowRight": rotate(.16,0); break;
      case "ArrowDown": rotate(0,.16); break;
      case "ArrowUp": rotate(0,-.16); break;
      case "+": case "=": zoom(1.25); break;
      case "-": zoom(.8); break;
      case "Home": reset(); break;
      default: return;
    }
    e.preventDefault();
  });
  get("zoom-out").addEventListener("click",() => zoom(.8));
  get("zoom-in").addEventListener("click",() => zoom(1.25));
  get("reset-view").addEventListener("click",reset);
}

// In a narrow viewport, move a clipping boundary between two full-size
// canvases. This never changes the geometry, camera or measured errors.
function comparisonSlider(scene, initial) {
  const divider = get("divider");
  let percent, pointer;
  function set(next) {
    percent = clamp(Math.round(next), 0, 100);
    scene.style.setProperty("--split", percent + "%");
    divider.setAttribute("aria-valuenow", percent);
    divider.setAttribute("aria-valuetext", percent + "% before, " + (100-percent) + "% after");
  }
  divider.addEventListener("pointerdown", e => {
    if (e.button !== 0 || pointer !== undefined) return;
    divider.setPointerCapture(e.pointerId);
    pointer = e.pointerId;
  });
  divider.addEventListener("pointermove", e => {
    if (pointer !== e.pointerId) return;
    const rect = scene.getBoundingClientRect();
    set(100 * (e.clientX - rect.left) / rect.width);
  });
  divider.addEventListener("lostpointercapture", () => { pointer = undefined; });
  divider.addEventListener("keydown", e => {
    const step = e.shiftKey ? 10 : 1;
    const values = {ArrowLeft:percent-step, ArrowRight:percent+step, ArrowDown:percent-step,
      ArrowUp:percent+step, Home:0, End:100, PageUp:percent+10, PageDown:percent-10};
    if (e.ctrlKey || e.metaKey || e.altKey || !Object.hasOwn(values,e.key)) return;
    e.preventDefault();
    set(values[e.key]);
  });
  set(initial);
  return {set, value:() => percent};
}

function shareView(pause, urlForView) {
  const button = get("copy-view"), label = get("copy-label"), fallback = get("copy-fallback");
  let timer;
  function clear() {
    clearTimeout(timer);
    if (label.textContent !== "Copy view link") label.textContent = "Copy view link";
    fallback.hidden = true;
  }
  button.addEventListener("click", async () => {
    pause();
    clear();
    const url = urlForView();
    // Bookmark or reload the exact shared view without adding a history entry.
    if (location.protocol === "http:" || location.protocol === "https:") {
      history.replaceState(history.state, "", url);
    }
    try {
      await navigator.clipboard.writeText(url);
      label.textContent = "Link copied";
      timer = setTimeout(clear, 2400);
    } catch {
      // The Clipboard API can be disabled or unavailable in embedded previews.
      const input = get("view-link");
      input.value = url;
      fallback.hidden = false;
      input.focus();
      input.select();
    }
  });
  return clear;
}

export async function mount(study, pause, selectRound) {
  const res = await fetch(new URL("surfaces/viewer.bin?v=20261212-3d2", import.meta.url));
  if (!res.ok) throw Error("Mesh download failed");
  const {frames, bounds} = decode(await res.arrayBuffer(),study);
  const viewer = get("viewer"), scene = get("scene"), overlay = get("outline");
  const canvas = get("surface-3d"), afterCanvas = get("surface-after");
  const draw = renderer(canvas,bounds), drawAfter = renderer(afterCanvas,bounds);
  const initial = readView(location.search), camera = initial.camera;
  const outlines = {shape:get("overlay").checked, error:false};
  const names = {estimate:"Estimated surface", truth:"Simulated true surface", target:"Rectangular target", error:"Surface error map"};
  const active = name => viewer.querySelector('input[name="' + name + '"]:checked').value;
  const select = (name,value) => { viewer.querySelector('input[name="' + name + '"][value="' + value + '"]').checked = true; };
  const examples = get("view-examples").querySelectorAll("[data-round]");
  const divider = comparisonSlider(scene,initial.split);
  const narrow = matchMedia("(max-width: 665px)");
  let current, mode, stage, first, comparing, pending;
  select("layer",initial.layer);
  select("stage",initial.stage);
  if (initial.outline !== undefined) outlines[initial.layer === "error" ? "error" : "shape"] = initial.outline;
  const clearShare = shareView(pause, () => viewURL(location.href, {
    round:current.round, layer:mode, stage, outline:overlay.checked, split:divider.value(), camera
  }));

  function render() {
    pending = null;
    const frame = frames[current.round-1];
    const primary = mode === "truth" ? frame.truth : frame[first];
    const pixelsPerMm = draw(primary,camera,mode,overlay.checked);
    if (!pixelsPerMm) return;
    if (comparing) drawAfter(frame.after,camera,mode,overlay.checked);
    const size = [50,20,10,5,2,1].find(mm => mm*pixelsPerMm <= 90) || 1;
    get("size-bar").style.width = size*pixelsPerMm+"px";
    get("size-label").textContent = size+" mm";
    get("zoom-in").disabled = camera.zoom >= limits.far;
    get("zoom-out").disabled = camera.zoom <= limits.near;
  }
  function redraw() {
    if (!pending) pending = requestAnimationFrame(render);
  }
  function updateHint() {
    get("orbit-hint").textContent = !comparing ? "Drag to rotate" :
      narrow.matches ? "Slide ↔ or drag to rotate" : "Drag either shape to rotate both";
  }
  function show(row) {
    clearShare();
    current = row;
    mode = active("layer");
    stage = active("stage");
    const pair = mode === "estimate" || mode === "error";
    const heat = mode === "error";
    comparing = pair && stage === "compare";
    const frame = frames[row.round-1];
    first = comparing || stage === "before" ? "before" : "after";
    overlay.checked = outlines[heat ? "error" : "shape"];
    viewer.classList.toggle("comparing",comparing);
    get("outline-label").hidden = mode === "target";
    get("update-stage").hidden = !pair;
    get("error-legend").hidden = !heat;
    get("rmse-before").textContent = row.before.toFixed(5)+" mm";
    get("rmse-after").textContent = row.after.toFixed(5)+" mm";
    for (const button of examples) {
      const chosen = comparing && heat && +button.dataset.round === row.round;
      if (chosen) button.setAttribute("aria-current","true");
      else button.removeAttribute("aria-current");
    }
    updateHint();
    const maximum = which => frame[which].max.toFixed(4) + " mm";
    get("map-max").textContent = comparing ? "Max " + maximum("before") + " → " + maximum("after")
      : "Maximum " + maximum(first);
    const change = row.after - row.before;
    const direction = change < 0 ? "fell" : "rose";
    const delta = "In round " + row.round + ", the sensor update moved the estimate " +
      (change < 0 ? "closer to" : "farther from") + " the true surface. RMSE " + direction + " by " + Math.abs(change).toFixed(5) + " mm.";
    let summary;
    if (mode === "target") {
      summary = "The goal is a rectangular billet about 139.31 mm long with a 23.07 mm square cross-section. The target stays fixed through all 30 hits.";
    } else if (mode === "truth") {
      summary = "This is the simulated billet after hit " + row.round + ". The filter only receives noisy readings. The simulator gives us the true surface so we can measure the error.";
    } else if (comparing && heat) {
      const high = frame.before.high, updated = frame.after.high;
      if (high === updated) {
        summary = delta + (high === 0 ? " All 1,024 points stayed within 0.20 mm of their true positions." :
          " Both estimates had " + high + " of 1,024 points at least 0.20 mm from their true positions.");
      } else {
        summary = delta + " The number of points with errors of at least 0.20 mm changed from " + high + " to " + updated + " out of 1,024.";
      }
    } else if (heat) {
      const when = stage === "before" ? "Before" : "After";
      summary = when + " the update, " + frame[stage].high + " of 1,024 points were at least 0.20 mm from their true positions. Red marks this range on the same scale in every round.";
    } else {
      summary = delta + " Try the error map to see where the estimate differs from the true shape.";
    }
    get("view-caption").textContent = summary;
    const describe = which => names[mode] + ", round " + row.round +
      (pair ? ", " + which + " update. Surface RMSE " + row[which].toFixed(5) + " mm." : ".") +
      (heat ? " Maximum point error " + maximum(which) + "." : "");
    canvas.setAttribute("aria-label",describe(first));
    if (comparing) afterCanvas.setAttribute("aria-label",describe("after"));
    redraw();
  }

  for (const button of examples) button.addEventListener("click", () => {
    select("layer","error");
    select("stage","compare");
    outlines.error = false;
    divider.set(50);
    Object.assign(camera,initialCamera);
    selectRound(+button.dataset.round);
  });
  viewer.querySelector(".ramp").style.background = ramp;
  viewer.addEventListener("change", event => {
    if (event.target === overlay) outlines[mode === "error" ? "error" : "shape"] = overlay.checked;
    pause();
    show(current);
  });
  viewer.addEventListener("pointerdown", () => { pause(); clearShare(); });
  viewer.addEventListener("keydown", () => { pause(); clearShare(); });
  orbit(scene,camera,redraw);
  narrow.addEventListener("change",updateHint);
  if ("ResizeObserver" in window) new ResizeObserver(redraw).observe(canvas);
  else window.addEventListener("resize",redraw);
  return show;
}
