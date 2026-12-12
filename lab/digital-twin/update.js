(() => {
  "use strict";

  const root = document.getElementById("update");
  if (!root) return;
  const find = selector => root.querySelector(selector);
  const controls = find(".tu-controls");
  const sliders = [...controls.querySelectorAll("input")];
  const reset = find("#tu-reset");

  // Keep a common 16–24 mm axis for all settings, including both SD endpoints.
  const position = mm => (mm - 16) * 100 / 8 + "%";
  function plot(selector, center, sd) {
    const track = find(selector);
    const bar = track.querySelector(".tu-range");
    const mark = track.querySelector(".tu-center");
    const label = center.toFixed(2) + " ± " + sd.toFixed(2) + " mm";
    track.querySelector(".tu-stat").textContent = label;
    bar.setAttribute("x1", position(center - sd));
    bar.setAttribute("x2", position(center + sd));
    mark.setAttribute(mark.localName === "circle" ? "cx" : "x", position(center));
    return label;
  }

  function refresh() {
    const steps = find("#tu-steps").valueAsNumber;
    const noise = find("#tu-noise").valueAsNumber;
    const reading = find("#tu-reading").valueAsNumber;
    const forecast = 20;
    const variance = 0.3 ** 2 + steps * 0.2 ** 2;
    const gain = variance / (variance + noise ** 2);
    const updated = forecast + gain * (reading - forecast);
    const sd = Math.sqrt((1 - gain) * variance);

    for (const input of sliders) {
      const number = input.valueAsNumber;
      const isStep = input.id === "tu-steps";
      const text = isStep ? String(number) : number.toFixed(1) + " mm";
      find("#" + input.id + "-value").textContent = text;
      input.setAttribute("aria-valuetext", isStep ? text + (number === 1 ? " step" : " steps") : text);
    }

    const prior = plot(".tu-forecast", forecast, Math.sqrt(variance));
    const measurement = plot(".tu-measure", reading, noise);
    const posterior = plot(".tu-estimate", updated, sd);
    find("#tu-chart-desc").textContent = "The forecast is " + prior + ". The measurement is "
      + measurement + ". The updated estimate is " + posterior + ". Each interval extends one standard deviation on either side.";

    const weights = Math.abs(gain - 0.5) < 1e-10
      ? "the sensor reading and forecast have equal weight."
      : (gain > 0.5 ? "the sensor reading" : "the forecast") + " gets more weight.";
    find("#tu-outcome").textContent = "After " + steps + (steps === 1 ? " step, " : " steps, ")
      + weights + " The Kalman gain is " + gain.toFixed(2) + ", so the updated radius is " + updated.toFixed(2) + " mm.";
  }

  controls.addEventListener("input", refresh);
  reset.addEventListener("click", () => {
    for (const input of sliders) input.value = input.defaultValue;
    refresh();
  });
  refresh();
  controls.hidden = reset.hidden = false;
})();
