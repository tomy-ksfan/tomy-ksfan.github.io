// Small orthographic software renderer. Each pixel uses the nearest triangle.
// The recorded topology changes after each hit, so only recorded frames are drawn.
const stops = [[39, 54, 110], [30, 123, 153], [53, 177, 149], [246, 197, 91], [179, 53, 25]];
export const ramp = "linear-gradient(to right, " + stops.map(c => "rgb(" + c.join(",") + ")").join(",") + ")";

function palette(colors, steps) {
  const table = new Uint8ClampedArray(3 * (steps + 1));
  for (let k = 0; k <= steps; k++) {
    const u = k / steps * (colors.length - 1);
    const i = Math.min(colors.length - 2, Math.floor(u));
    for (let j = 0; j < 3; j++) table[3*k+j] = colors[i][j] + (u-i)*(colors[i+1][j]-colors[i][j]);
  }
  return table;
}
// Distances are rounded to 0.0001 mm. Saturate only the color at 0.20 mm.
const colors = {
  error: palette(stops, 2000),
  estimate: palette([[11,44,56],[35,97,108],[65,142,149],[138,192,189],[220,242,229]], 255),
  truth: palette([[24,40,65],[53,78,111],[98,132,163],[152,184,209],[227,243,251]], 255),
  target: palette([[88,45,26],[157,78,41],[200,125,79],[228,172,117],[255,235,187]], 255)
};

function rectangle(bounds) {
  const corners = [];
  for (let i = 0; i < 8; i++) {
    for (let k = 0; k < 3; k++) corners.push(bounds[k + ((i >> k & 1) * 3)]);
  }
  // Separate vertices along hard edges keep the box faces flat.
  const xyz = [], faces = [], lines = [];
  for (const bit of [1,2,4]) {
    for (let i = 0; i < 8; i++) if (!(i & bit)) lines.push([i,i+bit]);
    const [a,b] = [1,2,4].filter(key => key !== bit);
    for (const start of [0,bit]) {
      const v = xyz.length / 3;
      for (const i of [start,start+a,start+a+b,start+b]) xyz.push(...corners.slice(i*3,i*3+3));
      faces.push(v,v+1,v+2,v,v+2,v+3);
    }
  }
  return {xyz, faces, corners, lines};
}

// Mesh winding in the archived plots varies. Orient lateral faces radially and
// end faces axially before accumulating area-weighted vertex normals.
function normals({xyz, faces}) {
  const out = new Float32Array(xyz.length);
  let end = 0;
  for (let k=0; k<xyz.length; k+=3) end = Math.max(end,xyz[k]);
  for (let f=0; f<faces.length; f+=3) {
    const a = 3*faces[f], b = 3*faces[f+1], c = 3*faces[f+2];
    const ux = xyz[b]-xyz[a], uy = xyz[b+1]-xyz[a+1], uz = xyz[b+2]-xyz[a+2];
    const vx = xyz[c]-xyz[a], vy = xyz[c+1]-xyz[a+1], vz = xyz[c+2]-xyz[a+2];
    const x = uy*vz-uz*vy, y = uz*vx-ux*vz, z = ux*vy-uy*vx;
    const cap = ux === 0 && vx === 0 && (xyz[a] === 0 || xyz[a] === end);
    const dir = cap ? x*(xyz[a] === 0 ? -1 : 1)
      : y*(xyz[a+1]+xyz[b+1]+xyz[c+1]) + z*(xyz[a+2]+xyz[b+2]+xyz[c+2]);
    const sign = dir < 0 ? -1 : 1;
    for (const j of [a,b,c]) {
      out[j] += sign*x; out[j+1] += sign*y; out[j+2] += sign*z;
    }
  }
  for (let i=0; i<out.length; i+=3) {
    const length = Math.hypot(out[i],out[i+1],out[i+2]) || 1;
    out[i] /= length; out[i+1] /= length; out[i+2] /= length;
  }
  return out;
}

function project(points, camera, width, height, factor, center, n, errors) {
  const a = Math.cos(camera.az), b = Math.sin(camera.az);
  const u = Math.cos(camera.el), v = Math.sin(camera.el);
  const output = new Float32Array(points.length / 3 * 4);
  for (let i=0, j=0; i<points.length; i+=3, j+=4) {
    const x = points[i]-center, y = points[i+1], z = points[i+2];
    const t = b*x-a*y;
    output[j] = width/2 + (a*x + b*y)*factor;
    output[j+1] = height/2 + (v*t - u*z)*factor;
    output[j+2] = u*t + v*z;
    if (errors) {
      output[j+3] = errors[i/3];
    } else if (n) {
      const nx = a*n[i] + b*n[i+1], side = b*n[i]-a*n[i+1];
      const ny = v*side - u*n[i+2], nz = u*side + v*n[i+2];
      const diffuse = -0.30*nx - 0.77*ny + 0.48*nz;
      const specular = Math.pow(Math.max(0, -0.16*nx - 0.46*ny + 0.87*nz), 22);
      output[j+3] = 255 * Math.min(1, .16 + .54*Math.max(0,diffuse) + .26*specular + .10*(1-Math.abs(nz)));
    }
  }
  return output;
}

function paint(buffer, depth, points, faces, palette, heat, wire) {
  const {width, height, data} = buffer;
  for (let k=0; k<faces.length; k+=3) {
    const a = faces[k]*4, b = faces[k+1]*4, c = faces[k+2]*4;
    const x=points[a], y=points[a+1], bx=points[b], by=points[b+1], cx=points[c], cy=points[c+1];
    const x0=Math.max(0,Math.ceil(Math.min(x,bx,cx))), x1=Math.min(width-1,Math.max(x,bx,cx));
    const y0=Math.max(0,Math.ceil(Math.min(y,by,cy))), y1=Math.min(height-1,Math.max(y,by,cy));
    const det = (bx-x)*(cy-y)-(by-y)*(cx-x);
    if (Math.abs(det) < .00001) continue;
    const du = (cy-y)/det, dv = (y-by)/det;
    for (let py=y0; py<=y1; py++) {
      let u = (x0-x)*du + (py-y)*(x-cx)/det;
      let v = (x0-x)*dv + (py-y)*(bx-x)/det;
      for (let px=x0, p=py*width+x0; px<=x1; px++,p++,u+=du,v+=dv) {
        const w = 1-u-v;
        if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
        const z = w*points[a+2] + u*points[b+2] + v*points[c+2];
        if (z <= depth[p]) continue;
        depth[p] = z;
        const value = w*points[a+3] + u*points[b+3] + v*points[c+3];
        const col = 3*Math.min(heat ? 2000 : 255, Math.max(0,Math.round(value)));
        const edge = wire * Math.max(0,1-22*Math.min(w,u,v));
        for (let j=0; j<3; j++) data[4*p+j] = palette[col+j]*(1-edge) + 255*edge;
        data[4*p+3] = 255;
      }
    }
  }
}

function drawBox(ctx, box, points, ratio) {
  ctx.beginPath();
  for (const [i,j] of box.lines) {
    ctx.moveTo(points[4*i],points[4*i+1]);
    ctx.lineTo(points[4*j],points[4*j+1]);
  }
  ctx.strokeStyle = "rgba(255,255,255,.72)";
  ctx.lineWidth = 2.8*ratio;
  ctx.stroke();
  ctx.setLineDash([5*ratio,4*ratio]);
  ctx.lineWidth = 1.4*ratio;
  ctx.strokeStyle = "#a45125";
  ctx.stroke();
  ctx.setLineDash([]);
}

export function renderer(canvas, bounds) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  const box = rectangle(bounds);
  let buffer, depth;
  return (model, camera, mode, outline) => {
    const cssWidth = canvas.clientWidth, cssHeight = canvas.clientHeight;
    if (!cssWidth || !cssHeight) return;
    const ratio = Math.min(2, Math.max(1.5,window.devicePixelRatio || 1));
    const width = Math.round(cssWidth * ratio), height = Math.round(cssHeight * ratio);
    if (width !== canvas.width || height !== canvas.height || !buffer) {
      canvas.width = width; canvas.height = height;
      buffer = ctx.createImageData(width,height);
      depth = new Float32Array(width*height);
    }
    const target = mode === "target";
    const mesh = target ? box : model;
    const heat = mode === "error";
    if (!mesh.n && !heat) mesh.n = normals(mesh);
    // All geometry coordinates are hundredths of a millimetre. Hold the
    // target reference frame steady across hits and sensor updates.
    const wide = target || outline;
    const recenter = target ? 0 : Math.max(0, Math.min(1,(camera.zoom-1)*1.5));
    const center = wide ? bounds[3]/2 + recenter * (model.center-bounds[3]/2) : model.center;
    const radius = wide ? bounds[3]/2 + 120 : model.center + 180;
    const sa = Math.abs(Math.sin(camera.az)), ca = Math.abs(Math.cos(camera.az));
    const se = Math.abs(Math.sin(camera.el)), ce = Math.abs(Math.cos(camera.el));
    // All plotted surfaces fit inside a cylinder of radius 24 mm.
    const breadth = 2 * (ca*radius + sa*2400);
    const rise = 2 * (se*sa*radius + Math.hypot(se*ca,ce)*2400);
    const factor = camera.zoom * Math.min(width*.95 / breadth, height*.97 / rise);
    const p = project(mesh.xyz,camera,width,height,factor,center,mesh.n,heat && mesh.errors);
    depth.fill(-Infinity);
    buffer.data.fill(0);
    paint(buffer,depth,p,mesh.faces,colors[mode],heat,target ? 0 : heat ? .095 : .12);
    ctx.putImageData(buffer,0,0);
    if (!target && outline) drawBox(ctx,box,project(box.corners,camera,width,height,factor,center),ratio);
    return factor * 100 / ratio;
  };
}
