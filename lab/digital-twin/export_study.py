"""Export aggregate scores from the archived November 2, 2026 simulation.

Pass the recovered results directory as the single positional argument.
Use --check to verify both web assets without writing either file.
Only JSON summaries are required. No simulator or model is loaded.
"""
import argparse
import csv
import hashlib
import io
import json
import math
from pathlib import Path
from statistics import fmean


CHECKSUM_INDEX = "6e65b1141dca0e16487b8333fe57c2739b64d92f63d026c77e4364aa8255047c"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def extract(directory):
    index = (directory / "export_checksums.json").read_bytes()
    require(hashlib.sha256(index).hexdigest() == CHECKSUM_INDEX, "Wrong archive version")
    checksums = json.loads(index)

    def load(name):
        raw = (directory / name).read_bytes()
        expected = checksums[name]
        require(len(raw) == expected["bytes"] and hashlib.sha256(raw).hexdigest() == expected["sha256"],
                f"Checksum mismatch for {name}")
        return json.loads(raw)

    manifest = load("recovery_manifest.json")
    metadata = load("experiment_metadata.json")
    inputs = load("inputs.json")
    history = load("summary.json")
    candidates = load("top4_reranking.json")
    diagnostics = load("nis.json")
    require(all(manifest["validation"].values()) and not manifest["simulation_rerun"]
            and manifest["executed_hit_count"] == 30, "Unverified recovery")
    require(len(history) == len(diagnostics) == metadata["executed_hit_count"] == 30
            and len(candidates) == 120 and metadata["hits_applied_per_round"] == 1
            and metadata["prediction_horizon"] == 4 and inputs["billet"]["n_members"] == 6
            and metadata["uncertainty_source"] == "fixed_basis_reduced_covariance",
            "Unexpected study design")
    policy = metadata["selection_policy"]
    require(policy == inputs["selection_policy"] and policy["shortlist_size"] == 4
            and policy["first_hit_weight"] == 0.3 and policy["terminal_weight"] == 0.7,
            "Unexpected scoring rule")

    rows = []
    for number, (record, diagnostic) in enumerate(zip(history, diagnostics), 1):
        def check(ok, label):
            require(ok, f"Round {number} failed validation of {label}")

        check(record["round"] == diagnostic["round"] == number, "round order")
        check(record["covariance_modes"] == 52 and record["observation_dimension"] == 492480,
              "dimensions")
        check(all(record[key] == value for key, value in diagnostic.items())
              and record["nis"] == record["projected_nis"] + record["orthogonal_nis"]
              and record["nis_per_dof"] == record["nis"] / record["observation_dimension"], "NIS")

        plans = sorted((c for c in candidates if c["round"] == number),
                       key=lambda c: c["terminal_mse_mm2"])
        check([c["terminal_rank"] for c in plans] == [1, 2, 3, 4], "terminal ranking")
        for plan in plans:
            for step in ("first_hit", "terminal"):
                members = plan[step + "_member_mse_mm2"]
                check(len(members) == 6 and math.isclose(fmean(members), plan[step + "_mse_mm2"],
                                                         rel_tol=1e-12), "member mean")
            score = 0.3 * plan["first_hit_mse_mm2"] + 0.7 * plan["terminal_mse_mm2"]
            check(math.isclose(score, plan["score_j_mm2"], rel_tol=1e-12), "weighted score")

        ranked = sorted(plans, key=lambda c: c["score_j_mm2"])
        check([c["j_rank"] for c in ranked] == [1, 2, 3, 4]
              and [c["selected"] for c in ranked] == [True, False, False, False], "score ranks")
        winner = ranked[0]
        check(winner["candidate_id"] == record["selected_candidate_id"]
              and winner["terminal_rank"] == record["selected_terminal_rank"]
              and winner["score_j_mm2"] == record["selected_score_j_mm2"]
              and winner["first_hit_mse_mm2"] == record["first_hit_forecast_mse_mm2"]
              and winner["terminal_mse_mm2"] == record["plan_terminal_mse_mm2"], "selected plan")

        # Select fields explicitly. No actions, geometries or filesystem paths are exported.
        rows.append(dict(round=number, before=record["forecast_rmse_mm"],
                         after=record["analysis_rmse_mm"], target=record["first_hit_forecast_mse_mm2"],
                         full=record["nis_per_dof"], projected=record["projected_nis"] / 52,
                         selected=record["selected_terminal_rank"],
                         plans=[[c["first_hit_mse_mm2"], c["terminal_mse_mm2"]] for c in plans]))
    return rows


def assets(rows):
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    pairs = [f"plan_{rank}_{step}_mse_mm2" for rank in range(1, 5) for step in ("first", "fourth")]
    writer.writerow(["round", "forecast_rmse_mm", "analysis_rmse_mm", "selected_first_hit_mse_mm2",
                     "full_nis_per_dof", "projected_nis_per_mode", "selected_terminal_rank", *pairs])
    for row in rows:
        writer.writerow([row["round"], row["before"], row["after"], row["target"], row["full"],
                         row["projected"], row["selected"], *(v for pair in row["plans"] for v in pair)])
    payload = ",\n".join("  " + json.dumps(row, allow_nan=False) for row in rows)
    return {"rounds.csv": buffer.getvalue(), "rounds.js": "window.forgingStudy = [\n" + payload + "\n];\n"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("results", type=Path)
    parser.add_argument("--check", action="store_true", help="verify without writing")
    args = parser.parse_args()
    for name, text in assets(extract(args.results)).items():
        path = Path(__file__).with_name(name)
        if args.check:
            require(path.read_bytes() == text.encode("utf-8"), f"{name} is out of date")
            print("Verified", name)
        else:
            path.write_bytes(text.encode("utf-8"))
            print("Wrote", name)
