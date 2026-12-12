"""Rebuild the public summaries and first forecast window from a saved pilot.

Pass the run directory as the positional argument. Add --check to compare both
assets byte for byte. This reads saved forecasts and two audit reports only.
"""
import argparse
import csv
import hashlib
import io
import json
from pathlib import Path

import numpy as np


SHA256 = {
    "test_predictions.npz": "4ee590e76f177836fedad6aa47c75421e0f69cbe7a672a843d3062f90fa0573c",
    "forecast_metrics.json": "c5650109efc1e3d4c820bbe19d51e900ca40ce2a61def9587d02c2ed82a6106f",
    "scientific_checks.json": "7f6ed46a65a744837253fa1e3a58ba571220f6d1c3970abce48a88b0c56aa1aa",
}
CHANNELS = ("lateral_position", "heading", "speed", "slip_proxy")
MODELS = ("learned", "arx", "persistence")
ORIGINS = (16, 40, 64)
CHECKPOINTS = (1, 3, 5, 10, 20, 32)
TRAJECTORIES, STEPS, DT = 64, 32, 0.05
COUNT = TRAJECTORIES * len(ORIGINS)


def require(ok, message):
    if not ok:
        raise ValueError(message)


def extract(directory):
    def load(name):
        raw = (directory / name).read_bytes()
        require(hashlib.sha256(raw).hexdigest() == SHA256[name], f"Wrong study version for {name}")
        return raw

    audit = json.loads(load("scientific_checks.json"))
    require(audit["passed"] and audit["trajectory_split_counts"] == [384, 64, 64]
            and audit["saved_metrics_reproduced"] and audit["future_prefix_invariance"]
            and audit["preprocessing_uses_training_only"] and audit["selected_checkpoint_is_validation_minimum"]
            and audit["learner_dataset_contains_no_truth"], "Pilot audit failed")
    report = json.loads(load("forecast_metrics.json"))
    require(report["test_trajectories"] == TRAJECTORIES and report["origins_per_trajectory"] == len(ORIGINS)
            and report["nominal_interval"] == 0.9 and report["particles"] == 64
            and sorted(map(int, report["horizons"])) == list(CHECKPOINTS), "Unexpected evaluation protocol")
    with np.load(io.BytesIO(load("test_predictions.npz")), allow_pickle=False) as data:
        ids, origins, scale = data["trajectory_id"], data["origin"], data["observation_scale"]
        target, low, high = data["target"], data["lower_90"], data["upper_90"]
        models = dict(learned=data["predicted"], arx=data["arx"], persistence=data["persistence"])
    require(ids.shape == (COUNT,) and len(np.unique(ids)) == TRAJECTORIES
            and np.all(ids.reshape(len(ORIGINS), -1) == ids[:TRAJECTORIES])
            and np.array_equal(origins, np.repeat(ORIGINS, TRAJECTORIES)), "Unexpected forecast windows")
    require(scale.shape == (len(CHANNELS),) and np.isfinite(scale).all() and (scale > 0).all(), "Invalid scales")
    for values in (target, low, high, *models.values()):
        require(values.shape == (COUNT, STEPS, len(CHANNELS)) and np.isfinite(values).all(), "Invalid series")
    require((low <= high).all(), "Reversed interval")

    inside = (low <= target) & (target <= high)
    covered = inside.sum(axis=0)
    width = (high - low).mean(axis=0)
    rmse, overall = {}, {}
    for name, predictions in models.items():
        residual = predictions - target
        rmse[name] = np.sqrt(np.mean(residual**2, axis=0))
        overall[name] = np.mean((residual / scale)**2, axis=(0, 2))

    # The six originally reported horizons provide independent reference values.
    for step in CHECKPOINTS:
        ref = report["horizons"][str(step)]
        k = step - 1
        for c, channel in enumerate(CHANNELS):
            actual = {name + "_rmse": rmse[name][k, c] for name in MODELS}
            actual.update(coverage_90=covered[k, c] / COUNT, mean_width_90=width[k, c])
            for key, value in actual.items():
                require(abs(value - ref[channel][key]) < 1e-12, f"{step} {channel} {key} mismatch")
        for name in MODELS:
            require(abs(overall[name][k] - ref["normalized_mse"][name]) < 1e-12,
                    f"{step} {name} normalized MSE mismatch")

    # Index 0 is the first test window in the pilot's original diagnostic plot.
    series = dict(observed=target, mean=models["learned"], low=low, high=high)
    channels = {name: [] for name in CHANNELS}
    combined = []
    for k in range(STEPS):
        for c, channel in enumerate(CHANNELS):
            example = {key: round(float(v[0, k, c]), 5) for key, v in series.items()}
            displayed = example["low"] <= example["observed"] <= example["high"]
            require(displayed == inside[0, k, c], "Example rounding changed interval membership")
            scores = {name: round(float(rmse[name][k, c]), 8) for name in MODELS}
            channels[channel].append(dict(step=k+1, covered=int(covered[k, c]),
                                          width=round(float(width[k, c]), 8), **scores, example=example))
        combined.append(dict(step=k+1, **{name: round(float(overall[name][k]), 8) for name in MODELS}))
    return dict(dt=DT, trajectories=TRAJECTORIES, origins=ORIGINS, checkpoints=CHECKPOINTS,
                channels=channels, overall=combined)


def metrics_csv(study):
    text = io.StringIO()
    writer = csv.writer(text, lineterminator="\n")
    writer.writerow(["step", "seconds", "channel", "forecasts", "covered_90", "coverage_90", "mean_width_90",
                     *[m + "_rmse" for m in MODELS], *[m + "_normalized_mse" for m in MODELS]])
    for k, overall in enumerate(study["overall"]):
        step = overall["step"]
        seconds = f"{step * DT:.2f}"
        for name, rows in study["channels"].items():
            r = rows[k]
            writer.writerow([step, seconds, name, COUNT, r["covered"], round(r["covered"] / COUNT, 8),
                             r["width"], *[r[m] for m in MODELS], "", "", ""])
        writer.writerow([step, seconds, "overall", COUNT, "", "", "", "", "", "", *[overall[m] for m in MODELS]])
    return text.getvalue()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    study = extract(args.directory)
    script = "window.vehicleStudy = " + json.dumps(study, allow_nan=False, separators=(",", ":")) + ";\n"
    for name, contents in (("forecast-data.js", script), ("metrics.csv", metrics_csv(study))):
        path = Path(__file__).with_name(name)
        if args.check:
            require(path.read_bytes() == contents.encode("utf-8"), f"Out of date: {name}")
        else:
            path.write_bytes(contents.encode("utf-8"))
        print(("Verified " if args.check else "Wrote ") + name)
