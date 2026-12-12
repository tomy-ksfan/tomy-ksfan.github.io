"""Build surfaces/viewer.bin from the verified 30-round uncertainty plots.

Pass the archived run directory. Use --check to compare without writing.
Only NumPy and the Python standard library are needed. No scripts embedded
in the archived figures are executed.

TFV1 stores little-endian 16-bit values after the four-byte magic. The
header holds the counts (rounds, points, triangles), a reserved zero and
the target box (min XYZ, max XYZ). Each round holds three XYZ arrays
(before, after, truth), two pointwise distance arrays (before, after)
and two original IJK face arrays (before, after). Positions are signed
hundredths of a millimeter. Distances are unsigned ten-thousandths of a
millimeter, computed BEFORE rounding any coordinates.
"""
import argparse
import base64
import hashlib
import json
import math
import struct
from pathlib import Path

import numpy as np

from export_study import extract, require


POINTS, TRIANGLES = 1024, 2044
OUTPUT = Path(__file__).parent / "surfaces" / "viewer.bin"


def vectors(trace, fields="xyz"):
    dtype, count = ("f8", POINTS) if fields == "xyz" else ("i4", TRIANGLES)
    columns = []
    for key in fields:
        data = trace[key]
        require(data["dtype"] == dtype, "Unexpected plot field type")
        values = np.frombuffer(base64.b64decode(data["bdata"], validate=True), "<" + dtype)
        require(len(values) == count and np.isfinite(values).all(), "Invalid plot field")
        columns.append(values)
    return np.column_stack(columns)


def quantize(values, scale=100, dtype="<i2"):
    rounded = np.rint(values * scale)
    bounds = np.iinfo(dtype)
    require(rounded.min() >= bounds.min and rounded.max() <= bounds.max, "TFV1 overflow")
    return rounded.astype(dtype)


def surface(traces, offset, rmse):
    mesh, mean, clean = traces[offset + 2:offset + 5]
    target = traces[offset + 6]
    require([t["name"] for t in (mesh, mean, clean, target)] ==
            ["Mean surface", "Estimated mean points", "Clean truth points", "MPC target points"],
            "Unexpected plot traces")
    scene = "scene2" if offset else "scene"
    require(all(t["scene"] == scene for t in (mesh, mean, clean, target)), "Wrong plot panel")
    estimate, truth = vectors(mean), vectors(clean)
    require(np.array_equal(estimate, vectors(mesh)), "Mesh does not match scored points")
    distances = np.linalg.norm(estimate - truth, axis=1)
    require(math.isclose(np.sqrt(np.mean(distances ** 2)), rmse, rel_tol=0, abs_tol=1e-10),
            "Surface RMSE differs from the study")
    faces = vectors(mesh, "ijk")
    require(faces.min() >= 0 and faces.max() < POINTS, "Invalid triangle index")
    return estimate, truth, vectors(target), distances, faces


def frame(traces, row):
    before, truth, target, prior_error, prior_faces = surface(traces, 0, row["before"])
    after, actual, goal, post_error, post_faces = surface(traces, 7, row["after"])
    require(np.array_equal(truth, actual) and np.array_equal(target, goal),
            "Truth or target changed during a sensor update")
    require(np.array_equal(prior_faces, post_faces), "Surface correspondence changed")

    # The truth view uses the same connectivity. Avoid collapsing any faces
    # when reducing precision, and preserve the archived triangle order.
    points = quantize(np.stack([before, after, truth]))
    a, b, c = points[:, post_faces].astype(np.int64).transpose(2, 0, 1, 3)
    require(np.any(np.cross(b - a, c - a) != 0, axis=-1).all(), "Collapsed display triangle")
    errors = quantize(np.stack([prior_error, post_error]), 10000, "<u2")
    faces = np.stack([prior_faces, post_faces]).astype("<u2")
    return target, points.tobytes() + errors.tobytes() + faces.tobytes()


def export(directory):
    rows = extract(directory)  # Pins the archive version and checks study metadata.
    checks = json.loads((directory / "export_checksums.json").read_bytes())
    output = bytearray(struct.pack("<4s4H", b"TFV1", len(rows), POINTS, TRIANGLES, 0))
    for row in rows:
        path = directory / f"round_{row['round']:02d}_uncertainty.html"
        raw = path.read_bytes()
        require(hashlib.sha256(raw).hexdigest() == checks[path.name]["sha256"],
                "Plot checksum mismatch for " + path.name)
        text = raw.decode("utf-8")
        start = text.index("[", text.rindex("Plotly.newPlot("))
        traces, _ = json.JSONDecoder().raw_decode(text, start)
        target, payload = frame(traces, row)
        if row["round"] == 1:
            reference = target
            box = np.stack([target.min(axis=0), target.max(axis=0)])
            face_distance = np.abs(target[:, None, :] - box).min(axis=(1, 2))
            require(face_distance.max() < 1e-6, "Target is not a rectangular surface")
            output.extend(quantize(box).tobytes())
        require(np.array_equal(target, reference), "Target changed between rounds")
        output.extend(payload)
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("results", type=Path)
    parser.add_argument("--check", action="store_true", help="verify without writing")
    args = parser.parse_args()
    content = export(args.results)
    if args.check:
        require(OUTPUT.read_bytes() == content, "viewer.bin is out of date")
    else:
        OUTPUT.parent.mkdir(exist_ok=True)
        OUTPUT.write_bytes(content)
    print("Verified" if args.check else "Wrote", OUTPUT.name, f"({len(content)} bytes).")
    print("Checked one fixed target, 30 paired meshes and 60 surface RMSE values.")
