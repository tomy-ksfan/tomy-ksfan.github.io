import {renderer, ramp} from "./mesh.js?v=20261212-3d2";

const get = id => document.getElementById(id);
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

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

function orbit(canvas, camera, redraw) {
  const pointers = new Map();
  const defaults = {az:-.45, el:.34, zoom:1};
  const reset = () => { Object.assign(camera, defaults); redraw(); };
  function zoom(factor) {
    camera.zoom = clamp(camera.zoom*factor,.55,3.5);
    redraw();
  }
  function rotate(dx,dy) {
    camera.az += dx;
    camera.el = clamp(camera.el+dy, -Math.PI/2, Math.PI/2);
    redraw();
  }
  canvas.addEventListener("pointerdown", e => {
    if (e.button !== 0 || pointers.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,e);
  });
  canvas.addEventListener("pointermove", e => {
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
    canvas.addEventListener(type, e => pointers.delete(e.pointerId));
  }
  canvas.addEventListener("wheel", e => {
    if (document.activeElement !== canvas || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    zoom(Math.exp(-.002*clamp(e.deltaY,-120,120)));
  }, {passive:false});
  canvas.addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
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
  Object.assign(camera,defaults);
}

export async function mount(study, pause) {
  const res = await fetch(new URL("surfaces/viewer.bin?v=20261212-3d2", import.meta.url));
  if (!res.ok) throw Error("Mesh download failed");
  const {frames, bounds} = decode(await res.arrayBuffer(),study);
  const viewer = get("viewer"), canvas = get("surface-3d"), overlay = get("outline");
  const camera = {};
  const outlines = {shape:get("overlay").checked, error:false};
  const draw = renderer(canvas,bounds);
  const names = {estimate:"Estimated surface", truth:"Simulated true surface", target:"Rectangular target", error:"Surface error map"};
  const active = name => viewer.querySelector('input[name="' + name + '"]:checked').value;
  let current, mode, stage, pending;
  function render() {
    pending = null;
    const frame = frames[current.round-1];
    const pixelsPerMm = draw(mode === "truth" ? frame.truth : frame[stage],camera,mode,overlay.checked);
    if (!pixelsPerMm) return;
    const size = [50,20,10,5,2,1].find(mm => mm*pixelsPerMm <= 90) || 1;
    get("size-bar").style.width = size*pixelsPerMm+"px";
    get("size-label").textContent = size+" mm";
    get("zoom-in").disabled = camera.zoom >= 3.5;
    get("zoom-out").disabled = camera.zoom <= .55;
  }
  function redraw() {
    if (!pending) pending = requestAnimationFrame(render);
  }
  function show(row) {
    current = row;
    mode = active("layer");
    stage = active("stage");
    const pair = mode === "estimate" || mode === "error";
    const heat = mode === "error";
    overlay.checked = outlines[heat ? "error" : "shape"];
    get("outline-label").hidden = mode === "target";
    get("update-stage").hidden = !pair;
    get("error-legend").hidden = !heat;
    get("rmse-before").textContent = row.before.toFixed(5)+" mm";
    get("rmse-after").textContent = row.after.toFixed(5)+" mm";
    const largest = frames[row.round-1][stage].max.toFixed(4);
    get("map-max").textContent = "Maximum "+largest+" mm";
    let summary;
    const change = row.after - row.before;
    const direction = change < 0 ? "fell" : "rose";
    if (mode === "target") {
      summary = "The goal is a rectangular billet about 139.31 mm long with a 23.07 mm square cross-section. The target stays fixed through all 30 hits.";
    } else if (mode === "truth") {
      summary = "This is the simulated billet after hit " + row.round + ". The filter only receives noisy readings. The simulator gives us the true surface so we can measure the error.";
    } else if (heat) {
      const count = frames[row.round-1][stage].high;
      const when = stage === "before" ? "Before" : "After";
      summary = when + " the update, " + count + " of 1,024 points were at least 0.20 mm from their true positions. Red marks this range on the same scale in every round.";
    } else {
      summary = "In round " + row.round + ", the surface error " + direction + " by " + Math.abs(change).toFixed(5)
        + " mm after the sensor update. Try the error map to see where the estimate differs from the true shape.";
    }
    get("view-caption").textContent = summary;
    canvas.setAttribute("aria-label", names[mode] + ", round " + row.round +
      (pair ? ", " + stage + " update. Surface RMSE " + row[stage].toFixed(5) + " mm." : ".") +
      (heat ? " Maximum point error " + largest + " mm." : ""));
    redraw();
  }

  viewer.querySelector(".ramp").style.background = ramp;
  viewer.addEventListener("change", event => {
    if (event.target === overlay) outlines[mode === "error" ? "error" : "shape"] = overlay.checked;
    pause();
    show(current);
  });
  viewer.addEventListener("pointerdown",pause);
  orbit(canvas,camera,redraw);
  if ("ResizeObserver" in window) new ResizeObserver(redraw).observe(canvas);
  else window.addEventListener("resize",redraw);
  return show;
}
