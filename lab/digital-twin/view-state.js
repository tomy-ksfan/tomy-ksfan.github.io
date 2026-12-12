// Only the camera, display controls and round travel with a link. All geometry
// and measurements come from the same local, verified study on every visit.
export const initialCamera = {az: -.45, el: .34, zoom: 1};
export const limits = {tilt: Math.PI / 2, near: .55, far: 3.5};
export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export function readView(search) {
  const p = new URLSearchParams(search);
  function number(name, fallback, low, high) {
    const raw = p.get(name);
    if (!raw || !raw.trim() || !Number.isFinite(Number(raw))) return fallback;
    return clamp(Number(raw), low, high);
  }
  const layer = ["estimate","error","target","truth"].includes(p.get("layer")) ? p.get("layer") : "estimate";
  const stage = ["before","compare"].includes(p.get("stage")) ? p.get("stage") : "after";
  return {
    layer, stage,
    outline: p.get("outline") === "1" ? true : p.get("outline") === "0" ? false : undefined,
    split: Math.round(number("split", 50, 0, 100)),
    camera: {
      az: number("az", initialCamera.az, -2 * Math.PI, 2 * Math.PI),
      el: number("el", initialCamera.el, -limits.tilt, limits.tilt),
      zoom: number("zoom", initialCamera.zoom, limits.near, limits.far)
    }
  };
}

export function viewURL(href, {round, layer, stage, outline, split, camera}) {
  const url = new URL(href);
  url.search = "";
  url.hash = "experiment";
  const p = url.searchParams;
  p.set("round", round);
  p.set("layer", layer);
  if (layer === "estimate" || layer === "error") {
    p.set("stage", stage);
    if (stage === "compare") p.set("split", split);
  }
  if (layer !== "target") p.set("outline", outline ? 1 : 0);
  for (const key of ["az","el","zoom"]) {
    const value = key === "az" ? camera.az % (2 * Math.PI) : camera[key];
    if (value !== initialCamera[key]) p.set(key, +value.toFixed(6));
  }
  return url.href;
}
