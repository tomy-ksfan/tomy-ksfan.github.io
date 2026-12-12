"""Rebuild demo-data.js with Python 3 and NumPy (reference version 1.26.4).

This standalone teaching example uses known observation probabilities and a
fixed penalty. It does not reproduce the separate matrix-size research study.
Each repetition draws one noise field and one random cell ordering, shared by
all settings. Only repetition 1 supplies heatmaps. Summary statistics use all
repetitions at full precision. Run with --check to verify the checked-in data.
"""
import argparse
import json
import os
from pathlib import Path

for name in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ[name] = "1"

import numpy as np


N, SEED, REPS, PENALTY = 40, 20261212, 20, 0.5
X = (np.arange(N) + 0.5) * (2 * np.pi / N)
TRUTH = 0.5 + 0.45 * np.outer(np.cos(X), np.sin(X))
ROW, COL = np.indices(TRUTH.shape)
QUADRANT = 2 * (ROW >= N // 2) + (COL >= N // 2)
LOW = (QUADRANT == 1) | (QUADRANT == 2)  # upper right and lower left


def sample(order, missing, pattern):
    """Return an exact-size sample and weights p/p_ij for observed entries."""
    count = N * N * (100 - missing) // 100
    mask = np.zeros(N * N, dtype=bool)
    if pattern == "uniform":
        mask[order[:count]] = True
        weights = np.ones(TRUTH.shape)
    else:
        # The relative order within each quadrant is itself uniformly random.
        # A low-coverage quadrant receives 1/8 of all observations, each of
        # the others 3/8, giving inclusion rates p/2 and 3p/2 respectively.
        labels = QUADRANT.ravel()[order]
        for quadrant, shares in enumerate((3, 1, 1, 3)):
            size = count * shares // 8
            mask[order[labels == quadrant][:size]] = True
        weights = np.where(LOW, 2.0, 2.0 / 3.0)
    mask = mask.reshape(TRUTH.shape)
    assert mask.sum() == count and (LOW & ~mask).any()
    assert np.isclose(weights[mask].sum(), count)
    return mask, weights


def complete(observed, weights):
    """Minimize 0.5 * sum w_ij (M_ij - Y_ij)^2 + PENALTY * nuclear_norm(M).

    Missing cells have weight zero. An accelerated proximal gradient step
    uses the largest weight as the Lipschitz constant. Singular value soft
    thresholding is the proximal operator for the nuclear norm.
    """
    lipschitz = weights.max()
    step = weights / lipschitz
    estimate = point = np.zeros_like(observed)
    momentum = 1.0
    for _ in range(2000):
        gradient_step = point - step * (point - observed)
        u, s, vt = np.linalg.svd(gradient_step, full_matrices=False)
        updated = (u * np.maximum(s - PENALTY / lipschitz, 0)) @ vt
        # Test the proximal gradient mapping, not just adjacent iterates.
        residual = point - updated
        if lipschitz * np.linalg.norm(residual) <= 1e-8 * max(1, np.linalg.norm(point)):
            return updated
        if np.sum(residual * (updated - estimate)) > 0:
            momentum = 1.0  # restart acceleration after overshooting
        following = (1 + np.sqrt(1 + 4 * momentum**2)) / 2
        point = updated + ((momentum - 1) / following) * (updated - estimate)
        momentum = following
        estimate = updated
    raise RuntimeError("Proximal gradient did not converge")


def score(estimate, mask):
    # Both scores compare with the noise-free truth at unobserved positions.
    squared = (estimate - TRUTH) ** 2
    return np.sqrt([squared[~mask].mean(), squared[LOW & ~mask].mean()])


def summarize(scores):
    means = scores.mean(axis=0)
    errors = scores.std(axis=0, ddof=1) / np.sqrt(REPS)
    return dict(rmse=means[0], se=errors[0], lowRmse=means[1], lowSe=errors[1])


def heatmap(matrix):
    return matrix.ravel().round(5).tolist()


def simulate(draws, missing, pattern, noise):
    scores = np.empty((REPS, 2, 2))  # repetition, method, evaluation region
    for i, (order, errors) in enumerate(draws):
        mask, weights = sample(order, missing, pattern)
        observed = np.where(mask, TRUTH + noise * errors, 0)
        baseline = complete(observed, mask.astype(float))
        weighted = baseline if pattern == "uniform" else complete(observed, mask * weights)
        scores[i] = score(baseline, mask), score(weighted, mask)
        if i == 0:
            values = [v if seen else None for v, seen in zip(heatmap(observed), mask.ravel())]
            first = heatmap(baseline), heatmap(weighted)
    assert np.isfinite(scores).all()
    # Compute uncertainty from paired run differences, not independent SEs.
    delta = scores[:, 1] - scores[:, 0]
    if pattern == "uniform":
        assert (delta == 0).all()
    return dict(missing=missing, pattern=pattern, noise=noise, observed=values,
                unweighted=dict(fit=first[0], **summarize(scores[:, 0])),
                ipw=dict(fit=first[1], **summarize(scores[:, 1])),
                difference=summarize(delta))


def build():
    assert np.linalg.matrix_rank(TRUTH) == 2
    rng = np.random.default_rng(SEED)
    draws = [(rng.permutation(N * N), rng.standard_normal(TRUTH.shape)) for _ in range(REPS)]
    cases = [simulate(draws, missing, pattern, noise)
             for missing in (60, 70, 80)
             for pattern in ("uniform", "block")
             for noise in (0, 0.1)]
    return dict(n=N, seed=SEED, reps=REPS, penalty=PENALTY, truth=heatmap(TRUTH), cases=cases)


def mask_svg(observed):
    """Draw the observed positions in the first replicate at 80% missing."""
    squares = "".join(f"M{i % N} {i // N}h1v1h-1z"
                      for i, value in enumerate(observed) if value is not None)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {N} {N}">\n'
            f'  <rect width="{N}" height="{N}" fill="#f1f6f6"/>\n'
            f'  <path fill="#286471" d="{squares}"/>\n</svg>\n')


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="compare without writing")
    args = parser.parse_args()
    data = build()
    payload = "window.matrixDemo = " + json.dumps(data, separators=(",", ":"), allow_nan=False) + ";\n"
    files = {"demo-data.js": payload}
    for case in data["cases"]:
        if case["missing"] == 80 and case["noise"] == 0.1:
            files[case["pattern"] + ".svg"] = mask_svg(case["observed"])
    for name, contents in files.items():
        path = Path(__file__).with_name(name)
        if args.check:
            if contents != path.read_text(encoding="utf-8"):
                raise SystemExit(f"{name} differs. Check Python, NumPy and BLAS versions.")
            print("Verified", name)
        else:
            path.write_text(contents, encoding="utf-8")
            print("Wrote", name)
