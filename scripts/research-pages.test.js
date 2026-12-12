import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync, statSync} from "node:fs";

const origin = "https://tomy-ksfan.github.io";
const file = path => new URL(".." + path, import.meta.url);
const read = path => readFileSync(file(path), "utf8");
const cases = ["digital-twin", "matrix-completion", "toy-car"].map(slug => "/lab/" + slug + "/");
const pages = new Map(["/", ...cases].map(path => [path, read(path + "index.html")]));

function nav(html, name) {
  const match = [...html.matchAll(/<nav\b[^>]*>[\s\S]*?<\/nav>/g)].find(([tag]) =>
    tag.match(/\bclass="([^"]*)"/)?.[1].split(/\s+/).includes(name));
  assert.ok(match, "Missing navigation " + name);
  return match[0];
}

function links(html, path) {
  return Array.from(html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g), m =>
    new URL(m[1].replaceAll("&amp;", "&"), origin + path));
}

test("the homepage separates the teaching demo from the four-size simulation study", () => {
  const path = "/lab/matrix-completion/";
  const home = pages.get("/");
  const targets = links(home, "/").filter(url => url.pathname === path).map(url => url.hash);
  for (const id of ["#experiment", "#results"]) assert.ok(targets.includes(id), path + id);
  const data = read(path + "study.csv").trim().split(/\r?\n/).slice(1).map(s => s.split(","));
  const fixed = data.filter(([, missing]) => +missing === 80);
  assert.deepEqual(fixed.map(([n]) => +n), [80, 100, 200, 400]);
  for (const [n,, count, baseline,, ipw,, reduction] of fixed) {
    assert.equal(+count, 50);
    const percent = (100 * (1 - ipw / baseline)).toFixed(2);
    assert.equal(percent, (+reduction).toFixed(2));
    assert.ok(home.includes(percent + "%"), "Missing reduction at n=" + n);
  }
});

test("Projects preserves the work anchor and internal links, assets and fragments resolve", () => {
  for (const [path, html] of pages) {
    assert.match(html, /<a\b[^>]*href="[^"]*#work"[^>]*>\s*Projects\s*<\/a>/);
    for (const [, ref] of html.matchAll(/<(?:a|link|script|img|source)\b[^>]*?\b(?:href|src)="([^"]+)"/g)) {
      const url = new URL(ref.replaceAll("&amp;", "&"), origin + path);
      if (url.origin !== origin) continue;
      const target = url.pathname.endsWith("/") ? url.pathname + "index.html" : url.pathname;
      assert.ok(statSync(file(target), {throwIfNoEntry:false})?.isFile(), path + " → " + ref);
      if (url.hash) {
        const body = pages.get(url.pathname) ?? read(target);
        assert.ok(body.includes('id="' + decodeURIComponent(url.hash.slice(1)) + '"'), path + " → " + ref);
      }
    }
  }
});

test("every case links to its main sections, both related cases and the research index", () => {
  for (const path of cases) {
    const html = pages.get(path);
    const jumps = links(nav(html, "case-nav"), path).filter(url => url.pathname === path);
    for (const [, id] of html.matchAll(/<section\b[^>]*\bid="([^"]+)"/g)) {
      assert.ok(jumps.some(url => url.hash === "#" + id), path + "#" + id);
    }
    const related = links(nav(html, "case-links"), path);
    assert.ok(related.some(url => url.pathname === "/" && url.hash === "#research"), path);
    for (const other of cases) {
      if (other !== path) assert.ok(related.some(url => url.pathname === other), path + " → " + other);
    }
  }
});

test("each case has a distinct 1200 × 630 PNG with Open Graph and Twitter descriptions", () => {
  const images = new Set(), lengths = new Set();
  for (const path of cases) {
    const meta = new Map(Array.from(pages.get(path).matchAll(/<meta\b[^>]*>/g), ([tag]) =>
      [tag.match(/(?:name|property)="([^"]+)"/)?.[1], tag.match(/content="([^"]*)"/)?.[1]]));
    for (const platform of ["og", "twitter"]) {
      assert.equal(meta.get(platform + ":image"), origin + path + "share.png");
      assert.ok(meta.get(platform + ":image:alt")?.trim(), path + platform);
    }
    assert.equal(meta.get("twitter:card"), "summary_large_image");
    const png = readFileSync(file(path + "share.png"));
    lengths.add(png.length);
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(png.toString("ascii", 12, 16), "IHDR");
    const size = [png.readUInt32BE(16), png.readUInt32BE(20)];
    assert.deepEqual(size, [1200, 630]);
    assert.deepEqual([+meta.get("og:image:width"), +meta.get("og:image:height")], size);
    images.add(createHash("sha256").update(png).digest("hex"));
  }
  assert.equal(images.size, cases.length);
  assert.equal(lengths.size, cases.length);
});
