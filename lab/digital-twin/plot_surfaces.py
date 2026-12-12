"""Plot the archived posterior meshes in one orthographic view.

The export is a set of fixed-view scientific plots, with no raw geometry.
Use only the JSON plot data embedded in the checked archive, never its scripts.
Requires NumPy, Numba, and Pillow for the WebP encoder.
"""
import argparse
import base64
import hashlib
import io
import json
import math
from itertools import product
from pathlib import Path

import numpy as np
from numba import njit
from PIL import Image

from export_study import extract, require

W, H = 1080, 480
# Side view with the left end closer to the observer.
az, el = np.radians([-25, 23])
right = np.array([np.cos(az), np.sin(az), 0])
eye = np.array([np.sin(az) * np.cos(el), -np.cos(az) * np.cos(el), np.sin(el)])
camera = np.stack([right, np.cross(right, eye), eye], axis=1)


def project(xyz):
    points = (xyz - [68, 0, 0]) @ camera * 6.6
    points[:, :2] += [W / 2, H / 2]
    require(((points[:, :2] > 0) & (points[:, :2] < [W, H])).all(), 'Clipped geometry')
    return points


def array(trace, fields):
    def column(field):
        data = trace[field]
        require(data['dtype'] in ('f8', 'i4'), 'Unexpected type')
        return np.frombuffer(base64.b64decode(data['bdata']), dtype='<' + data['dtype'])
    return np.column_stack([column(key) for key in fields])


def read_plot(path, checksum, row):
    raw = path.read_bytes()
    require(hashlib.sha256(raw).hexdigest() == checksum, 'Plot checksum mismatch')
    text = raw.decode()
    start = text.index('[', text.rindex('Plotly.newPlot('))
    traces, _ = json.JSONDecoder().raw_decode(text, start)
    for offset, key in [(0, 'before'), (7, 'after')]:
        estimated = array(traces[offset + 3], 'xyz')
        truth = array(traces[offset + 4], 'xyz')
        error = np.sqrt(np.mean(np.sum((estimated - truth)**2, axis=1)))
        require(math.isclose(error, row[key], abs_tol=1e-10), 'Surface error mismatch')
    mesh = traces[9]
    require(mesh['name'] == 'Mean surface' and mesh['scene'] == 'scene2' and
            np.array_equal(estimated, array(mesh, 'xyz')), 'Unexpected surface')
    target = array(traces[13], 'xyz')
    return estimated, array(mesh, 'ijk'), np.stack([target.min(axis=0), target.max(axis=0)])


@njit
def render(vertices, triangles, brightness):
    # Depth test every sample so folds and end faces obscure the far surface.
    depth = np.full((H, W), -np.inf)
    image = np.full((H, W, 3), 255, dtype=np.uint8)
    for i, j, k in triangles:
        x, y, z = vertices[i]
        u, v, w = vertices[j]
        a, b, c = vertices[k]
        det = (u-x)*(b-y) - (a-x)*(v-y)
        if abs(det) < 1e-6:
            continue
        for py in range(math.floor(min(y,v,b)), math.ceil(max(y,v,b))):
            for px in range(math.floor(min(x,u,a)), math.ceil(max(x,u,a))):
                r = ((px-x)*(b-y) - (py-y)*(a-x)) / det
                s = ((py-y)*(u-x) - (px-x)*(v-y)) / det
                t = 1 - r - s
                if min(r,s,t) < -1e-7:
                    continue
                d = t*z + r*w + s*c
                if d <= depth[py,px]:
                    continue
                depth[py,px] = d
                f = t*brightness[i] + r*brightness[j] + s*brightness[k]
                # A fine mesh line shows the actual surface triangulation.
                wire = 0.15 * max(0., 1. - 32. * min(r,s,t))
                for channel in range(3):
                    base = (14, 48, 59)[channel]
                    mid = (62, 138, 146)[channel]
                    top = (199, 231, 222)[channel]
                    value = base + min(1., f*1.6)*(mid-base) + max(0., (f-.625)/.375)*(top-mid)
                    image[py,px,channel] = round(min(255., value*(1-wire)+255*wire))
    return image


def surface(xyz, triangles):
    a, b, c = xyz[triangles].transpose(1, 0, 2)
    face = np.cross(b-a, c-a)
    # Face orientations in the triangulation are arbitrary.
    radial = (a+b+c)/3
    left = np.all(xyz[triangles, 0] == xyz[:, 0].min(), axis=1)
    right_end = np.all(xyz[triangles, 0] == xyz[:, 0].max(), axis=1)
    radial[:, 0] = 0
    radial[left] = [-1, 0, 0]
    radial[right_end] = [1, 0, 0]
    face[np.sum(face * radial, axis=1) < 0] *= -1
    normal = np.zeros_like(xyz)
    for col in triangles.T:
        np.add.at(normal, col, face)
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-12)
    normals = normal @ camera
    light = normals @ [-0.17, -0.85, 0.49]
    spec = np.maximum(normals @ [-0.1, -0.5, 0.86], 0)**16
    brightness = np.clip(0.27 + 0.45*light + 0.25*spec + 0.10*(1-abs(normals[:,2])), 0, 1)
    pixels = render(project(xyz), triangles, brightness)
    output = io.BytesIO()
    Image.fromarray(pixels).save(output, format='WEBP', quality=90, method=5)
    return output.getvalue()


def outline(bounds):
    corners = project(np.array(list(product(*bounds.T))))
    segments = []
    for i, (x,y,_) in enumerate(corners):
        for bit in (1,2,4):
            if not (i & bit):
                u,v,_ = corners[i+bit]
                segments.append(f'M{x:.2f} {y:.2f}L{u:.2f} {v:.2f}')
    path = ''.join(segments)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}">\n'
            f'  <path d="{path}" fill="none" stroke="#fff" stroke-width="4" opacity=".72"/>\n'
            f'  <path d="{path}" fill="none" stroke="#994322" stroke-dasharray="9 6" stroke-width="2.5"/>\n'
            '</svg>\n').encode()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('results', type=Path)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    rows = extract(args.results)
    checks = json.loads((args.results / 'export_checksums.json').read_bytes())
    folder = Path(__file__).parent / 'surfaces'
    if not args.check:
        folder.mkdir(exist_ok=True)

    def emit(name, data):
        if args.check:
            require((folder/name).read_bytes() == data, 'Image differs: ' + name)
        else:
            (folder/name).write_bytes(data)

    for row in rows:
        number = row['round']
        path = args.results / f'round_{number:02d}_uncertainty.html'
        vertices, faces, frame = read_plot(path, checks[path.name]['sha256'], row)
        if number == 1:
            box = frame
            emit('target.svg', outline(frame))
        require(np.allclose(frame, box), 'Target must be fixed across rounds')
        emit(f'{number:02d}.webp', surface(vertices, faces))
    print('Checked 60 surface errors and plotted 30 posterior meshes with one target envelope.')
