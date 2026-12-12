"""Extract only aggregate benchmark statistics from existing project summaries.

Run with the path of the research checkout. No raw ratings, records or
research code are needed by the static website. --check compares without writing.
"""
import argparse
import csv
import io
from math import isclose, sqrt
from pathlib import Path

DEST = Path(__file__).parent
METHODS = ("Unweighted_ADMM", "IPW_ADMM")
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


def measures(path, metric, count):
    with (args.research_root / path).open(encoding="utf-8-sig") as file:
        for row in csv.DictReader(file):
            if row["metric"] != metric or row["method"] not in METHODS:
                continue
            mean, error = float(row["mean"]), float(row["mcse"])
            assert int(row["n_valid"]) == count and mean > 0 and error > 0
            assert isclose(error, float(row["sd"]) / sqrt(count))
            yield row, (mean, error)


scores = {}
for study in ("n_size_comparison_20261112", "fixed_missing_n_comparison_20261112"):
    for row, pair in measures(f"simulation/{study}/analysis/combined_summary.csv", "missing_rmse", 50):
        key = (int(row["matrix_n"]), round(100 * float(row["missing_rate"])))
        fits = scores.setdefault(key, {})
        if row["method"] in fits:
            assert all(isclose(a, b) for a, b in zip(fits[row["method"]], pair))
        fits[row["method"]] = pair

conditions = [(n, 80) for n in (80, 100, 200, 400)]
conditions += [(n, h) for n in (100, 200) for h in range(10, 80, 10)]
assert set(scores) == set(conditions)
rows, markup = [], []
for n, h in sorted(conditions):
    baseline, ipw = [scores[n, h][m] for m in METHODS]
    drop = 100 * (1 - ipw[0] / baseline[0])
    rows.append((n, h, 50, *baseline, *ipw, drop))
    cells = ""
    for mean, se in (baseline, ipw):
        assert mean < 0.25
        cells += (f'<td>{mean:.5f}<small>±{se:.5f}</small>'
                  f'<i style="width:{400*mean:.3f}%"></i></td>')
    markup.append(f'              <tr data-n="{n}" data-rate="{h}"><th scope="row">{n}<small>{h}%</small></th>'
                  f'{cells}<td>{drop:.2f}%</td></tr>')

write_csv("study.csv", ("n", "target_missing_percent", "runs", "unweighted_missing_rmse",
                       "unweighted_mcse", "estimated_ipw_missing_rmse", "estimated_ipw_mcse",
                       "relative_reduction_percent"), rows)

source = (DEST / "index.html").read_text(encoding="utf-8")
start = source.index("<tbody>", source.index('id="study"')) + len("<tbody>")
end = source.index("            </tbody>", start)
save("index.html", source[:start] + "\n" + "\n".join(markup) + "\n" + source[end:])
