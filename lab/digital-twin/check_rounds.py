"""Check the published summary of one 30-hit forging simulation.

Save rounds.csv beside this file and run python3 check_rounds.py.
An optional argument gives the path to the CSV. Only Python 3.8+ is needed.
The checks use the recorded errors and scores. They do not rerun the simulator.
"""
import argparse
import csv
import math
from pathlib import Path
from statistics import fmean


def best_plan(row, weight):
    """Rank the same four plans by weighted first- and fourth-hit target MSE."""
    def score(plan):
        first = row[f"plan_{plan}_first_mse_mm2"]
        fourth = row[f"plan_{plan}_fourth_mse_mm2"]
        return weight * first + (1 - weight) * fourth

    return min(range(1, 5), key=score)


def check(path):
    with path.open(encoding="utf-8-sig", newline="") as source:
        rows = [{k: float(v) for k, v in row.items()} for row in csv.DictReader(source)]
    if [r["round"] for r in rows] != list(range(1, 31)):
        raise ValueError("Expected rounds 1 through 30 in order.")

    for number, row in enumerate(rows, 1):
        if any(not math.isfinite(v) or v < 0 for v in row.values()):
            raise ValueError(f"Invalid measurement in round {number}.")
        winner = best_plan(row, 0.30)
        if winner != row["selected_terminal_rank"]:
            raise ValueError(f"The 30% choice disagrees with the record in round {number}.")
        if row[f"plan_{winner}_first_mse_mm2"] != row["selected_first_hit_mse_mm2"]:
            raise ValueError(f"The selected plan's first-hit MSE disagrees in round {number}.")

    before = [r["forecast_rmse_mm"] for r in rows]
    after = [r["analysis_rmse_mm"] for r in rows]
    improved = sum(a < b for a, b in zip(after, before))
    print(f"Surface estimation RMSE fell after the update in {improved} of 30 rounds.")
    print(f"The mean RMSE across rounds was {fmean(before):.5f} mm before "
          f"and {fmean(after):.5f} mm after.")

    # Both NIS columns have already been divided by their respective dimensions.
    full = [r["full_nis_per_dof"] for r in rows]
    modes = [r["projected_nis_per_mode"] for r in rows]
    peak = modes.index(max(modes))
    print(f"Mean NIS per dimension was {fmean(full):.3f} across all coordinates "
          f"and {fmean(modes):.3f} in the 52 modes.")
    print(f"NIS per mode peaked at {modes[peak]:.3f} in round {peak + 1}, "
          f"when NIS across all coordinates was {full[peak]:.5f} per dimension.")

    terminal = sum(best_plan(r, 0) != r["selected_terminal_rank"] for r in rows)
    changed = sum(best_plan(r, 0.40) != r["selected_terminal_rank"] for r in rows)
    print("A 30% first-hit weight reproduces all 30 recorded choices.")
    print(f"Using only fourth-hit error changes the top plan in {terminal} rounds.")
    print(f"A 40% first-hit weight changes the top plan in {changed} rounds.")
    print(f"In round 3, plan {best_plan(rows[2], 0.30)} wins at 30% "
          f"and plan {best_plan(rows[2], 0.40)} wins at 40%.")
    print("These comparisons rescore saved plans. Later rounds stay fixed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", nargs="?", type=Path, default=Path(__file__).with_name("rounds.csv"))
    check(parser.parse_args().csv)
