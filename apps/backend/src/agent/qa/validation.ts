import type { Asset } from "@atoms/contracts";
import { parse, serialize } from "parse5";
import { parse as js } from "acorn";
const placeholderImage="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><rect width="640" height="360" fill="#eeeeee"/><text x="320" y="180" text-anchor="middle" font-size="20" fill="#666666">配图待补充</text></svg>');
export function checkEnvelope(html:string) {
  if(!/^<!doctype html>/i.test(html.trim()))throw Error("HTML 缺少 <!doctype html> 声明");
  if(!/<\/html>$/i.test(html.trim()))throw Error("HTML 缺少结束标签 </html>，可能输出被截断；请生成精简但完整的页面");
}
export function preparePage(
  html: string,
  assets: Asset[],
  inspect: (node: any) => void,
  step: (s: string) => void,
  _fallback = false,
) {
  html = html.trim().replace(/^```(?:html)?\s*([\s\S]*?)\s*```$/i, "$1");
  // Recover optional document tags only when a complete body/html ending is present.
  // Trailing comments are legal HTML, not a truncated model response.
  const trailing=html.match(/(?:\s*<!--(?:(?!-->)[\s\S])*-->\s*)+$/)?.[0];
  if(trailing)html=html.slice(0,-trailing.length).trimEnd();
  if(!/^<!doctype html>/i.test(html)&&/^<html(?:\s|>)/i.test(html)&&/<\/(?:html|body)>$/i.test(html))html="<!doctype html>"+html;
  if(/^<!doctype html>/i.test(html)&&/<\/body>$/i.test(html))html+="</html>";
  checkEnvelope(html);
  const doc = parse(html);
  let changed = false;
  const used = new Set<string>();
  const refs = new Map(assets.map((a) => [a.id, a]));
  function walk(node: any) {
    const attrs = node.attrs || [];
    const attr = (key: string) => (node.attrs||[]).find((x: any) => x.name === key);
    if (node.tagName === "img") {
      if (!attr("alt")) {
        attrs.push({ name: "alt", value: "" });
        changed = true;
      }
      const src = attr("src");
      if (src && !attr("data-asset-id")) {
        const photo = assets.find(
          (a) => a.image && (a.id === src.value || a.image === src.value),
        );
        if (photo) {
          src.name = "data-asset-id";
          src.value = photo.id;
          changed = true;
        }
      }
      if (attr("data-asset-id") && src?.name === "src") {
        node.attrs = attrs.filter((a: any) => a !== src);
        changed = true;
      }
    }
    for (const key of ["data-asset-id", "data-source-id"]) {
      const a = attr(key);
      if (!a) continue;
      const id = a.value.trim();
      const asset = refs.get(id);
      if (!asset || !!asset.image !== (key === "data-asset-id")) {
        // A missing asset is not a broken application. Never invent an alternate ID.
        if (key === "data-source-id") {
          node.attrs = (node.attrs || []).filter((x: any) => x.name !== key && !(node.tagName === "a" && x.name === "href"));
          const note={nodeName:"#text",value:" [待核实]",parentNode:node};
          if(node.tagName==="sup")node.childNodes=[note];
          else if(node.childNodes&&!["script","style","textarea","title"].includes(node.tagName))node.childNodes.push(note);
          changed=true;
          step("无法确认的引用 "+id+" 已标注待核实");
          continue;
        }
        if (node.tagName === "img") {
          // Keep the image element and its layout/event hooks. Use a local, explicitly labelled placeholder.
          node.attrs = (node.attrs||[]).filter((x:any)=>!["data-asset-id","src","srcset"].includes(x.name));
          if(!node.attrs.some((x:any)=>x.name==="alt"&&x.value))node.attrs=node.attrs.filter((x:any)=>x.name!=="alt").concat({name:"alt",value:"配图待补充"});
          node.attrs.push({name:"src",value:placeholderImage});
          changed=true;
          step("无法确认的配图 "+id+" 已替换为占位图");
          continue;
        }
        // A stray resource ID on a non-image element cannot be resolved by the preview runtime.
        node.attrs=(node.attrs||[]).filter((x:any)=>x.name!==key);
        changed=true;
        step("已移除非图片元素上的无效图片编号 "+id);
        continue;
      }
      if (id !== a.value) {
        a.value = id;
        changed = true;
      }
      used.add(id);
    }
    if(node.tagName==="img" && !node.attrs?.some((x:any)=>x.name==="data-asset-id"||x.name==="src"&&x.value.startsWith("data:image/"))){
      node.attrs=(node.attrs||[]).filter((x:any)=>!["src","srcset"].includes(x.name));
      node.attrs.push({name:"src",value:placeholderImage});
      changed=true;step("未获得可信图片资源，已使用本地占位图");
    }
    node.childNodes?.forEach(walk);
  }
  walk(doc);
  if (changed) {
    html = serialize(doc);
    step("已自动修正图片或引用格式");
  }
  // Reparse normalized markup only when serialization changed the input.
  if (changed) validate(html, inspect);
  else validateTree(doc, inspect);
  return { html, assets: assets.filter((a) => used.has(a.id)) };
}

export function validate(html: string, inspect?: (node: any) => void) {
  checkEnvelope(html);
  validateTree(parse(html), inspect);
}

function validateTree(doc: ReturnType<typeof parse>, inspect?: (node: any) => void) {
  function walk(n: any) {
    if (
      ["iframe", "base", "object", "embed"].includes(n.tagName) ||
      n.attrs?.some((a: any) => a.name === "http-equiv")
    )
      throw Error("不支持嵌套页面或外部策略");
    if (n.tagName) inspect?.(n);
    if (n.tagName === "script") {
      const type=String(n.attrs?.find((a:any)=>a.name==="type")?.value??"").trim().toLowerCase().split(";")[0].trim();
      const source=(n.childNodes??[]).map((child:any)=>child.value??"").join("");
      if(type==="module")js(source,{ecmaVersion:"latest",sourceType:"module"});
      else if(!type||/^(?:application|text)\/(?:x-)?(?:java|ecma)script$/.test(type)||/^text\/(?:javascript1\.[0-5]|jscript|livescript)$/.test(type))js(source,{ecmaVersion:"latest"});
      // JSON, JSON-LD and other script data blocks are not executable JavaScript.
    }
    n.childNodes?.forEach(walk);
  }
  walk(doc);
}
