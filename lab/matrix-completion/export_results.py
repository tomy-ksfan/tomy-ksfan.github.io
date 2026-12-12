"""Export aggregate statistics from benchmark summaries and matched test fits.

Run with the path of the research checkout. No raw ratings, records or
research code are needed by the static website. --check compares without writing.
"""
import argparse
import csv
import io
from math import isclose, isfinite, sqrt
from pathlib import Path
from statistics import mean, stdev

DEST = Path(__file__).parent
METHODS = ("Unweighted_ADMM", "IPW_ADMM")
TEST_SEEDS = range(20001, 20051)
FIXED = Path("simulation/fixed_missing_n_comparison_20261112")
SIZES = Path("simulation/n_size_comparison_20261112")
TEST_FILES = {
    80: FIXED / "n80/test_results.csv",
    100: Path("output/manuscript_simulation_20261016/verified_results/replication_results.csv"),
    200: SIZES / "test_results.csv",
    400: FIXED / "n400/test_results.csv",
}
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("research_root", type=Path)
parser.add_argument("--check", action="store_true")
args = parser.parse_args()


def save(name, text):
    path = DEST / name
    if args.check:
        if text != path.read_text(encoding="utf-8"):
            raise SystemExit(f"{name} is out of date")
        print("Verified", name)
    else:
        path.write_text(text, encoding="utf-8")


def write_csv(name, headers, rows):
    output = io.StringIO()
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(headers)
    writer.writerows(rows)
    save(name, output.getvalue())


def read_rows(path):
    with (args.research_root / path).open(encoding="utf-8-sig") as file:
        yield from csv.DictReader(file)


def rate(row):
    percent = 100 * float(row["missing_rate"])
    if not isclose(percent, round(percent)):
        raise ValueError(f"Unexpected missing rate: {percent}%")
    return round(percent)


def test_pairs():
    """Match methods only within one size, target missing rate and replication."""
    groups = {}
    for n, path in TEST_FILES.items():
        for row in read_rows(path):
            method = row["method"]
            if method not in METHODS:
                continue
            key = n, rate(row)
            seed = int(row["seed"])
            rmse = float(row["missing_rmse"])
            if (int(row.get("n", n)) != n or seed not in TEST_SEEDS
                    or row["status"] != "ok" or row["stop_met"].lower() != "true"
                    or not isfinite(rmse) or rmse < 0):
                raise ValueError(f"Invalid test fit: {key}, {seed}, {method}")
            pair = groups.setdefault(key, {}).setdefault(seed, {})
            if method in pair:
                raise ValueError(f"Duplicate test fit: {key}, {seed}, {method}")
            # A shared case has the same observation-pattern diagnostics.
            design = (row["propensity_rmse"], row.get("realized_missing_rate"))
            pair[method] = (rmse, design)
    return groups


def paired_stats(key, pairs, summary):
    if set(pairs) != set(TEST_SEEDS):
        raise ValueError(f"Unexpected test seeds: {key}")
    differences = []
    for seed, pair in pairs.items():
        if set(pair) != set(METHODS) or pair[METHODS[0]][1] != pair[METHODS[1]][1]:
            raise ValueError(f"Unmatched test fits: {key}, {seed}")
        differences.append(pair[METHODS[1]][0] - pair[METHODS[0]][0])
    for method in METHODS:
        errors = [pair[method][0] for pair in pairs.values()]
        observed = mean(errors), stdev(errors) / sqrt(len(errors))
        if not all(isclose(a, b, rel_tol=1e-10, abs_tol=1e-13)
                   for a, b in zip(observed, summary[method])):
            raise ValueError(f"Test fits disagree with summary: {key}, {method}")
    return mean(differences), stdev(differences) / sqrt(len(differences))


scores = {}
for study in (SIZES, FIXED):
    for row in read_rows(study / "analysis/combined_summary.csv"):
        if row["metric"] != "missing_rmse" or row["method"] not in METHODS:
            continue
        key = (int(row["matrix_n"]), rate(row))
        pair = float(row["mean"]), float(row["mcse"])
        if (int(row["n_valid"]) != len(TEST_SEEDS) or min(pair) <= 0
                or not isclose(pair[1], float(row["sd"]) / sqrt(len(TEST_SEEDS)))):
            raise ValueError(f"Invalid summary: {key}, {row['method']}")
        fits = scores.setdefault(key, {})
        if row["method"] in fits and not all(isclose(a, b) for a, b in zip(fits[row["method"]], pair)):
            raise ValueError(f"Inconsistent summaries: {key}, {row['method']}")
        fits[row["method"]] = pair

conditions = [(n, 80) for n in (80, 100, 200, 400)]
conditions += [(n, h) for n in (100, 200) for h in range(10, 80, 10)]
tests = test_pairs()
if not set(scores) == set(conditions) == set(tests):
    raise ValueError("The test fits and summaries must cover all 18 settings.")
rows, markup = [], []
for n, h in sorted(conditions):
    baseline, ipw = [scores[n, h][m] for m in METHODS]
    drop = 100 * (1 - ipw[0] / baseline[0])
    delta, paired_mcse = paired_stats((n, h), tests[n, h], scores[n, h])
    rows.append((n, h, len(TEST_SEEDS), *baseline, *ipw, drop, delta, paired_mcse))
    cells = ""
    for rmse, se in (baseline, ipw):
        if rmse >= 0.25:
            raise ValueError("Increase the chart scale before exporting.")
        cells += (f'<td>{rmse:.5f}<small>±{se:.5f}</small>'
                  f'<i style="width:{400*rmse:.3f}%"></i></td>')
    signed = f"{delta:.5f}".replace("-", "−")
    cells += f'<td>{signed}<small>±{paired_mcse:.5f}</small></td>'
    markup.append(f'              <tr data-n="{n}" data-rate="{h}"><th scope="row">{n}<small>{h}%</small></th>'
                  f'{cells}<td>{drop:.2f}%</td></tr>')

write_csv("study.csv", ("n", "target_missing_percent", "runs", "unweighted_missing_rmse",
                       "unweighted_mcse", "estimated_ipw_missing_rmse", "estimated_ipw_mcse",
                       "relative_reduction_percent", "paired_difference", "paired_mcse"), rows)

source = (DEST / "index.html").read_text(encoding="utf-8")
start = source.index("<tbody>", source.index('id="study"')) + len("<tbody>")
end = source.index("            </tbody>", start)
save("index.html", source[:start] + "\n" + "\n".join(markup) + "\n" + source[end:])
