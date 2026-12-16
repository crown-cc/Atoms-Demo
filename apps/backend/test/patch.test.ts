import {test} from "node:test";
import assert from "node:assert/strict";
import {applyExactPatch} from "../src/agent/engineer/artifact-tools.js";
import {standaloneHtml} from "../src/artifact/standalone.js";
test("patch is exact and rejects ambiguous or stale targets",()=>{
  assert.equal(applyExactPatch("<h1>old</h1>",[{before:"old",after:"new"}]),"<h1>new</h1>");
  assert.throws(()=>applyExactPatch("old old",[{before:"old",after:"new"}]));
  assert.throws(()=>applyExactPatch("new",[{before:"old",after:"new"}]));
});
test("HTML export includes standalone runtime and image references",()=>{
 const html=standaloneHtml({html:"<!doctype html><html><body>Demo</body></html>",summary:"demo",assets:[]},"fixture");
 assert.match(html,/^<!doctype html>/i);
 assert.match(html,/window.appState/);
 assert.match(html,/forma-export:fixture/);
});

test("export bridge is in head before application scripts and preserves anchors",()=>{
 const html=standaloneHtml({html:'<!doctype html><html lang="zh"><head><title>Demo</title><script>window.appState.load()</script></head><body><a href="#details">Go</a><section id="details">Details</section></body></html>',summary:"",assets:[]},"fixture");
 assert.match(html,/<html lang="zh"><head><title>Demo<\/title><script>/);
 assert.ok(html.indexOf("forma-export:fixture")<html.indexOf("window.appState.load()"));
 assert.match(html,/href="#details"/);
 assert.match(html,/id="details"/);
});
