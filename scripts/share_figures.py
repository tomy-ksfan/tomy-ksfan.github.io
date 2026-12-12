"""Draw the three link preview figures from the public simulation outputs."""
import argparse
import csv
import io
import json
from pathlib import Path
import struct

import numpy as np
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.collections import PolyCollection
from matplotlib.colors import LinearSegmentedColormap
from matplotlib.figure import Figure

LAB = Path(__file__).resolve().parents[1] / "lab"
INK, TEAL, RUST, MUTED, LINE = "#182d36", "#1b6067", "#a3471d", "#485f68", "#cadad9"
PAPER = "#f8faf8"


def base(topic, title, takeaway):
    # Coordinates are expressed directly in the exported 1200 by 630 pixel canvas.
    fig = Figure(figsize=(12, 6.30), dpi=100, facecolor=PAPER)
    FigureCanvasAgg(fig)
    ax = fig.add_axes([0, 0, 1, 1], xlim=(0, 1200), ylim=(630, 0))
    ax.set_axis_off()
    ax.plot([68, 1132], [112, 112], color=LINE, lw=1.2)
    ax.plot([68, 130], [112, 112], color=TEAL, lw=3.2, solid_capstyle="butt")
    ax.text(68, 79, "Tomy Fan", weight="bold", color=INK, size=23)
    ax.text(1132, 78, topic, ha="right", color=TEAL, size=19)
    ax.text(64, 180, title, va="top", family="DejaVu Serif", linespacing=1.12, size=40, color=INK)
    ax.text(68, 478, takeaway, va="top", linespacing=1.35, size=18.5, color=MUTED)
    return ax


def forging():
    folder = LAB / "digital-twin"
    with (folder / "rounds.csv").open() as file:
        rows = list(csv.DictReader(file))
    improved = sum(float(r["analysis_rmse_mm"]) < float(r["forecast_rmse_mm"]) for r in rows)
    ax = base("Bayesian digital twins", "When do sensors\nimprove a shape\nestimate?",
              f"A Kalman update reduced surface\nerror after {improved} of {len(rows)} simulated hits.")
    # TFV1 layout is documented in lab/digital-twin/export_viewer.py.
    data = (folder / "surfaces/viewer.bin").read_bytes()
    magic, count, n, m = struct.unpack_from("<4s3H", data)
    assert magic == b"TFV1" and count == len(rows)
    stride = 2 * (11*n + 6*m)
    assert len(data) == 24 + count * stride
    frame = 24 + 14 * stride
    points = np.frombuffer(data, "<i2", 3*n, frame + 6*n).reshape(-1, 3).astype(float)
    faces = np.frombuffer(data, "<u2", 3*m, frame + stride - 6*m).reshape(-1, 3)
    # Orthographic projection and depth ordering for the updated round 15 mesh.
    a, b = np.cos(-.54), np.sin(-.54)
    u, v = np.cos(.49), np.sin(.49)
    camera = np.array([[a, b, 0], [b*v, -a*v, -u], [b*u, -a*u, v]])
    projected = points @ camera.T
    xy = projected[:, :2]
    xy -= (xy.max(0) + xy.min(0)) / 2
    xy *= min(495 / np.ptp(xy[:, 0]), 295 / np.ptp(xy[:, 1]))
    xy += [885, 320]
    triangles = projected[faces]
    normals = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    normals /= np.linalg.norm(normals, axis=1)[:, None]
    normals *= np.where(normals[:, 2:] < 0, -1, 1)
    shade = np.clip(normals @ [-.28, -.76, .52], 0, 1)
    palette = LinearSegmentedColormap.from_list("steel", ["#103642", "#236170", "#52a6a6", "#a3d8c9"])
    order = np.argsort(triangles[:, :, 2].mean(axis=1))
    ax.add_collection(PolyCollection(xy[faces[order]], facecolors=palette(shade[order]),
                                     edgecolors=(.03, .18, .21, .34), linewidths=.55))
    ax.text(885, 522, "Estimated surface after hit 15", ha="center", size=16, color=TEAL)
    return ax


def matrix():
    with (LAB / "matrix-completion/study.csv").open() as file:
        rows = [r for r in csv.DictReader(file) if r["target_missing_percent"] == "80"]
    assert len(rows) == 4 and all(r["runs"] == "50" for r in rows)
    ax = base("Matrix completion", "Does it matter\nwhich 80%\nis missing?",
              "I compared two ways to estimate\nmissing values across four sizes.")
    ax.text(655, 203, "Reduction in mean RMSE", color=TEAL, size=19, weight="bold")
    for i, row in enumerate(rows):
        n = row["n"]
        value = float(row["relative_reduction_percent"])
        y = 256 + i*61
        ax.text(653, y, f"{n} × {n}", va="center", size=15, color=INK)
        ax.barh(y, value*12, height=23, left=796, color=TEAL)
        ax.text(1132, y, f"{value:.2f}%", va="center", ha="right", size=16, weight="bold", color=INK)
    ax.text(655, 519, "Weighted vs. unweighted · 50 runs per size", size=14, color=MUTED)
    return ax


def car():
    raw = (LAB / "toy-car/runs.js").read_text().strip()
    study = json.loads(raw.removeprefix("window.toyRuns = ")[:-1])
    ax = base("Toy Car Digital Twin", "How quickly can\na car detect a\nloss of grip?",
              "In this simulation, road friction\nfell from 0.85 to 0.30 in one step.")
    stages = np.arange(55, 71)
    x = 680 + (stages-55) * 29
    data = study["runs"]
    grid = np.array(data["ekf"]["mu"])[stages-1]
    ensemble = np.array(data["enkf"]["mu"])[stages-1]
    ax.text(640, 187, "Road friction coefficient", color=TEAL, size=19, weight="bold")
    for tick in (0, .3, .6, .85):
        y = 432 - 210*tick
        ax.plot([680, 1115], [y, y], color=LINE, lw=1)
        ax.text(664, y, str(tick), va="center", ha="right", size=13, color=MUTED)
    ax.step(x, 432-210*grid[:, 0], where="post", color=INK, linestyle="--", lw=2)
    ax.plot(x, 432-210*grid[:, 1], "o-", markersize=6, lw=2.6, color=TEAL)
    ax.plot(x, 432-210*ensemble[:, 1], "s:", markersize=5.5, lw=2.1, color=RUST)
    for i in (0, 5, 10, 15):
        ax.text(x[i], 467, str(stages[i]) if i else "Step 55", ha="center", color=MUTED, size=13)
    for left, label, color, style in [(631, "Simulated", INK, "--"), (830, "Grid", TEAL, "o-"), (983, "EnKF", RUST, "s:")]:
        ax.plot([left, left+36], [517, 517], style, color=color, lw=2, markersize=5.5)
        ax.text(left+46, 517, label, color=color, size=14, va="center")
    return ax


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    for slug, draw in [("digital-twin", forging), ("matrix-completion", matrix), ("toy-car", car)]:
        buf = io.BytesIO()
        draw().figure.canvas.print_png(buf, metadata={"Software": "Matplotlib"})
        path = LAB / slug / "share.png"
        if args.check:
            if path.read_bytes() != buf.getvalue():
                raise ValueError(f"Preview differs for {slug}")
        else:
            path.write_bytes(buf.getvalue())
        print(slug, len(buf.getvalue()))
