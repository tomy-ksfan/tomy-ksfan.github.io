"""Export the three rule-controlled runs and six method summaries from Toy Car.

Pass the original results directory. Add --check to verify the published files.
This script requires only the Python standard library.
"""
import argparse
import csv
import hashlib
import io
import json
import math
from pathlib import Path


SHA256 = {
    "main_comparison.csv": "8daa53014ae241e1369016b5b55572236dd22dad58ea36050c44cf07eee9fbdc",
    "main_00/settings.json": "7b618a46a299615593e5f6960fcb2925233fe121314517d5a9e5b99d1c85625d",
    "main_00/trajectory.csv": "12f036df22d924819f275ab2163f6c69b237cca1a420771681049bbce6bd8ffb",
    "main_01/settings.json": "85ea9fa79937142358adae1aac8f27691c8bdbfa60c4733dd6824c5ebadddbe9",
    "main_01/trajectory.csv": "1eb44c15d68186f937517ff7d2ba8ff572a69eedee55aa49d8868ebf895afd7d",
    "main_03/settings.json": "b297c5c35ed4e7c93f1bab60e432f4795cbd412cbc2e4789ddd3648b64ce95c4",
    "main_03/trajectory.csv": "255c6aafb4f9cbf7a02fbf3ce40fc80beb95abf8c257556398610bf7e4509e50",
}
METHODS = {
    "direct": "Direct + rule",
    "ekf": "EKF + rule",
    "grid": "EKF + grid MPC",
    "enkf": "EnKF + rule",
    "mpc0": "EnKF + MPC (lambda=0)",
    "mpc1": "EnKF + MPC (lambda=1)",
}
STEPS, DROP, DT = 120, 60, 0.05


def require(ok, message):
    if not ok:
        raise ValueError(message)


def close(a, b):
    return math.isclose(float(a), float(b), rel_tol=0, abs_tol=1e-12)


def inside(values):
    truth, _, low, high = values
    return low <= truth <= high


def export_series(rows, channel, summary):
    values = [[float(row[channel + suffix]) for suffix in ("", "_hat", "_low", "_high")]
              for row in rows]
    require(all(low <= high for _, _, low, high in values), "Reversed interval")
    rmse = math.sqrt(math.fsum((truth - estimate)**2 for truth, estimate, _, _ in values) / STEPS)
    covered = [inside(point) for point in values]
    require(close(rmse, summary[channel + "_rmse"]) and
            close(sum(covered) / STEPS, summary[channel + "_coverage"]), "Estimation metric mismatch")
    rounded = [[round(x, 5) for x in point] for point in values]
    require(covered == [inside(point) for point in rounded], "Rounding changed interval membership")
    return rounded


def extract(directory):
    def load(name):
        data = (directory / name).read_bytes()
        require(hashlib.sha256(data).hexdigest() == SHA256[name], f"Unexpected input version for {name}")
        return data.decode("utf-8")

    table = list(csv.DictReader(io.StringIO(load("main_comparison.csv"))))
    require([r["label"] for r in table] == list(METHODS.values()), "Unexpected experiment order")
    result = io.StringIO()
    writer = csv.writer(result, lineterminator="\n")
    writer.writerow(["method", "y_rmse", "y_inside", "mu_rmse", "mu_inside", "mean_cost", "outside_steps"])
    runs = {}
    for i, (key, row) in enumerate(zip(METHODS, table)):
        require(row["scenario"] == "friction_drop" and int(row["steps"]) == STEPS
                and int(row["seed"]) == 123, "Unexpected simulation")
        cells = [key]
        for var in ("y", "mu"):
            fraction = float(row[var + "_coverage"])
            count = round(fraction * STEPS)
            require(0 <= count <= STEPS and close(fraction, count / STEPS), "Non-integral coverage")
            cells.extend([format(float(row[var + "_rmse"]), ".8f"), count])
        writer.writerow([*cells, format(float(row["mean_cost"]), ".8f"), int(row["lane_departure_steps"])])

        # The MPC comparisons appear only in the aggregate table.
        if row["controller"] != "rule":
            continue
        settings = json.loads(load(f"main_{i:02d}/settings.json"))
        config, scenario = settings["config"], settings["scenario"]
        require(all(settings[k] == row[k] for k in ("label", "controller", "estimator"))
                and config["steps"] == STEPS and config["seed"] == 123
                and config["physical"]["dt"] == config["digital"]["dt"] == DT
                and config["cost"]["y_max"] == 1 and config["enkf"]["size"] == 100
                and scenario["name"] == row["scenario"] and scenario["change_step"] == DROP
                and scenario["mu_high"] == 0.85 and scenario["mu_low"] == 0.30, "Unexpected run settings")
        trajectory = list(csv.DictReader(io.StringIO(load(f"main_{i:02d}/trajectory.csv"))))
        require(len(trajectory) == STEPS + 1, "Unexpected trajectory length")
        for t, entry in enumerate(trajectory):
            require(int(entry["step"]) == t and close(entry["time"], t * DT)
                    and (not t or float(entry["action_step"]) == t - 1)
                    and close(entry["mu"], 0.85 if t < DROP else 0.30), f"Incorrect timing at step {t}")
        rows = trajectory[1:]  # Exclude the initialization row, as in the original scoring code.
        cost = math.fsum(float(r["cost"]) for r in rows) / STEPS
        departures = sum(abs(float(r["y"])) > config["cost"]["y_max"] for r in rows)
        require(close(cost, row["mean_cost"]) and departures == int(row["lane_departure_steps"]),
                "Control metric mismatch")
        runs[key] = {var: export_series(rows, var, row) for var in ("y", "mu")}
    require(list(runs) == ["direct", "ekf", "enkf"], "Unexpected rule-controlled runs")
    return dict(dt=DT, drop=DROP, steps=STEPS, runs=runs), result.getvalue()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("results", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    study, comparison = extract(args.results)
    script = "window.toyRuns = " + json.dumps(study, separators=(",", ":"), allow_nan=False) + ";\n"
    for name, data in (("runs.js", script), ("comparison.csv", comparison)):
        path = Path(__file__).with_name(name)
        if args.check:
            require(path.read_bytes() == data.encode("utf-8"), f"Out of date: {name}")
        else:
            path.write_bytes(data.encode("utf-8"))
        print(("Verified " if args.check else "Wrote ") + name)
