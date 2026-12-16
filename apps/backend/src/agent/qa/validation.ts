import type { Asset } from "@atoms/contracts";
import { parse, serialize } from "parse5";
import { parse as js } from "acorn";
import { limits } from "../../config/limits.js";
export function checkEnvelope(html:string) {
  const bytes=Buffer.byteLength(html);
  const max=limits().artifactBytes;
  if(bytes>max)throw Error("HTML 超出大小限制：实际 "+(bytes/1024).toFixed(1)+" KiB，上限 "+(max/1024).toFixed(0)+" KiB；精简重复样式和数据，保留核心功能");
  if(!/^<!doctype html>/i.test(html.trim()))throw Error("HTML 缺少 <!doctype html> 声明");
  if(!/<\/html>$/i.test(html.trim()))throw Error("HTML 缺少结束标签 </html>，可能输出被截断；请生成精简但完整的页面");
}
export function preparePage(
  html: string,
  assets: Asset[],
  inspect: (node: any) => void,
  step: (s: string) => void,
  fallback = false,
) {
  html = html.trim().replace(/^```(?:html)?\s*([\s\S]*?)\s*```$/i, "$1");
  // Recover a harmless omitted doctype only when the document has both wrappers.
  if(/^<html(?:\s|>)/i.test(html)&&/<\/html>$/i.test(html))html="<!doctype html>"+html;
  checkEnvelope(html);
  const doc = parse(html);
  let changed = false;
  const used = new Set<string>();
  const refs = new Map(assets.map((a) => [a.id, a]));
  function walk(node: any) {
    const attrs = node.attrs || [];
    const attr = (key: string) => attrs.find((x: any) => x.name === key);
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
        if (fallback && node.tagName === "sup" && key === "data-source-id") {
          node.attrs = attrs.filter((x: any) => x !== a);
          node.childNodes = [
            { nodeName: "#text", value: "[待核实]", parentNode: node },
          ];
          changed = true;
          step("无法确认的引用已标注待核实");
          continue;
        }
        if (fallback && node.tagName === "img" && key === "data-asset-id") {
          node.tagName = node.nodeName = "span";
          node.attrs = [];
          node.childNodes = [
            { nodeName: "#text", value: "配图待补充", parentNode: node },
          ];
          changed = true;
          step("已移除无效的配图引用");
          break;
        }
        const valid = assets
          .filter((x) => !!x.image === (key === "data-asset-id"))
          .map((x) => x.id);
        throw Error(
          (key === "data-asset-id" ? "图片" : "网页引用") +
            "编号无效，可用编号 " +
            (valid.join(", ") || "无，请移除该标记"),
        );
      }
      if (id !== a.value) {
        a.value = id;
        changed = true;
      }
      used.add(id);
    }
    node.childNodes?.forEach(walk);
  }
  walk(doc);
  if (changed) {
    html = serialize(doc);
    step("已自动修正图片或引用格式");
  }
  validate(html, inspect);
  return { html, assets: assets.filter((a) => used.has(a.id)) };
}

export function validate(html: string, inspect?: (node: any) => void) {
  checkEnvelope(html);
  function walk(n: any) {
    if (
      ["iframe", "base", "object", "embed"].includes(n.tagName) ||
      n.attrs?.some((a: any) => a.name === "http-equiv")
    )
      throw Error("不支持嵌套页面或外部策略");
    if (n.tagName) inspect?.(n);
    if (n.tagName === "script")
      js(n.childNodes[0]?.value || "", { ecmaVersion: "latest" });
    n.childNodes?.forEach(walk);
  }
  walk(parse(html));
}
