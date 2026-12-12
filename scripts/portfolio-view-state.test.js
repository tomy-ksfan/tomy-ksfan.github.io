// From the site root: node --experimental-default-type=module --test scripts/portfolio-view-state.test.js
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {readView, viewURL, initialCamera, limits} from "../lab/digital-twin/view-state.js";

const href = "https://tomy-ksfan.github.io/lab/digital-twin/?unrelated=abc#plans";
const site = new URL("../lab/digital-twin/", import.meta.url);
const source = name => readFileSync(new URL(name,site),"utf8");
const twin = source("twin.js");
const rounds = source("rounds.js");

test("round trips visible state for 30 rounds, 4 layers and all applicable stages", () => {
  for (let round=1; round<=30; round++) for (const layer of ["estimate","error","target","truth"]) {
    const paired = ["estimate","error"].includes(layer);
    for (const stage of paired ? ["before","after","compare"] : ["after"]) {
      const camera = {az: 8*Math.PI-0.6, el:-0.5249812, zoom:1.235};
      const outline = round%2===0;
      const url = new URL(viewURL(href, {round,layer,stage,outline,split:37,camera}));
      assert.equal(url.origin+url.pathname+url.hash, "https://tomy-ksfan.github.io/lab/digital-twin/#experiment");
      assert.equal(url.searchParams.has("unrelated"),false);
      assert.equal(Number(url.searchParams.get("round")),round);
      assert.equal(url.searchParams.has("stage"),paired);
      assert.equal(url.searchParams.has("split"),stage==="compare");
      const state=readView(url.search);
      assert.deepEqual(state,{layer,stage,outline:layer==="target"?undefined:outline,
        split:stage==="compare"?37:50,camera:{az:5.683185,el:-0.524981,zoom:1.235}});
    }
  }
});

test("blank, unknown, nonfinite and injected parameters cannot escape view defaults", () => {
  const expected={layer:"estimate",stage:"after",split:50,outline:undefined,camera:initialCamera};
  for (const bad of ["", "  ", "null", "Infinity", "-Infinity", "1e999", "NaN", "0<script>", "__proto__", "a&layer=target", "x%00"]) {
    const query = new URLSearchParams(["layer","stage","split","outline","az","el","zoom"].map(k=>[k,bad]));
    assert.deepEqual(readView(query.toString()), expected);
  }
  assert.deepEqual(readView("?layer=%E0%A4%A&stage=a%27%5D&__proto__=true"),expected);
});

test("extremes are bounded and split is an integer", () => {
  for(const sign of [-1,1]) {
    const v=sign*10000;
    const state=readView("?az="+v+"&el="+v+"&zoom="+v+"&split="+v);
    assert.deepEqual(state.camera,{az:sign*2*Math.PI,el:sign*limits.tilt,zoom:sign>0?3.5:.55});
    assert.equal(state.split,sign>0?100:0);
  }
  assert.equal(readView("?split=36.6").split,37);
  assert.equal(readView("?layer=error&layer=target").layer,"error");
});

// Run the real initialisation with a minimal offline DOM. No browser or 3D rendering.
function open(search) {
  const element=()=>({style:{},classList:{toggle(){}},setAttribute(){},getAttribute(){},
    append(){},replaceChildren(){},addEventListener(name,fn){this[name]=fn;}});
  const elements={metric:{...element(),value:"estimate",selectedOptions:[{textContent:"RMSE"}]},
    weight:{...element(),valueAsNumber:30}};
  const get=id=>elements[id]??=element();
  const rows=Array.from({length:4},()=>({...element(),cells:Array.from({length:4},element)}));
  const document={...element(),getElementById:get,querySelector:()=>({rows}),querySelectorAll:()=>[],createElement:element};
  runInNewContext(rounds+"\n"+twin,{window:element(),document,URLSearchParams,location:{search},clearInterval});
  return get;
}

test("twin.js accepts rounds 1-30 and synchronizes viewer, diagnostics and planning", () => {
  for (let i=1;i<=30;i++) {
    const get=open("?round="+i);
    for(const id of ["round","nis-round","plan-round"]) assert.equal(get(id).value,i);
    assert.equal(get("previous").disabled,i===1);
    assert.equal(get("next").disabled,i===30);
    if(i<30) { get("next").click(); assert.equal(get("nis-round").value,i+1); }
  }
});

test("missing, malformed, fractional and out-of-range rounds fall back to hit 3", () => {
  for(const query of ["","?round=","?round=-1","?round=0","?round=31","?round=2.5","?round=NaN",
    "?round=Infinity","?round=20%3Cscript%3E","?round=bad&round=16"]) {
    assert.equal(open(query)("round").value,3);
  }
});
