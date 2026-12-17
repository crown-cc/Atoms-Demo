import { parse, type DefaultTreeAdapterMap } from "parse5";
import type { Version } from "@atoms/contracts";
import {isReactProject,viteScaffold} from "./react-project.js";
import JSZip from "jszip";
import { standaloneHtml } from "./standalone.js";
import { checkEnvelope } from "../agent/qa/validation.js";

type Files = NonNullable<Version["files"]>;

// Older model responses may still contain inline styles and scripts.
export function splitInline(html: string): Files | undefined {
  const files: Files = [];
  const edits: { start: number; end: number; text: string }[] = [];
  function visit(node: DefaultTreeAdapterMap["node"]) {
    if (
      "tagName" in node &&
      !node.attrs.length &&
      (node.tagName === "style" || node.tagName === "script")
    ) {
      const loc = node.sourceCodeLocation;
      if (loc?.startTag && loc.endTag) {
        const content = html.slice(
          loc.startTag.endOffset,
          loc.endTag.startOffset,
        );
        if (!content.trim() || /@import/i.test(content)) return;
        const css = node.tagName === "style";
        const path =
          (css ? "styles" : "app") + files.length + (css ? ".css" : ".js");
        files.push({ path, content });
        const text = css
          ? '<link rel="stylesheet" href="' + path + '">'
          : '<script src="' + path + '"></script>';
        edits.push({ start: loc.startOffset, end: loc.endOffset, text });
      }
    }
    if ("childNodes" in node) node.childNodes.forEach(visit);
  }
  visit(parse(html, { sourceCodeLocationInfo: true }));
  if (!files.length) return;
  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start))
    html = html.slice(0, start) + text + html.slice(end);
  return [{ path: "index.html", content: html }, ...files];
}

// Keep the original files for edits. Resolve references only within this version.
export function bundle(files: Files) {
  const sources = new Map<string, string>();
  const names = new Set<string>();
  for (const { path, content } of files) {
    if (path !== "index.html" && !/^(?:[\w-]+\/)*[\w.-]+\.(css|js)$/.test(path))
      throw Error("无效工程路径 " + path);
    if (names.has(path.toLowerCase())) throw Error("重复路径 " + path);
    names.add(path.toLowerCase());
    sources.set(path, content);
  }
  let html = sources.get("index.html") ?? "";
  checkEnvelope(html);
  const unused = new Set(sources.keys());
  unused.delete("index.html");
  const replacements: { start: number; end: number; text: string }[] = [];
  function visit(node: DefaultTreeAdapterMap["node"]) {
    if ("tagName" in node) {
      const attr = (key: string) =>
        node.attrs.find((a) => a.name === key)?.value;
      const css =
        node.tagName === "link" && attr("rel")?.toLowerCase() === "stylesheet";
      const script = node.tagName === "script" && attr("src") !== undefined;
      if (css || script) {
        const path = (attr(css ? "href" : "src") ?? "").replace(/^\.\//, "");
        const content = sources.get(path);
        if (content === undefined || !path.endsWith(css ? ".css" : ".js"))
          throw Error("缺少工程文件 " + path);
        const loc = node.sourceCodeLocation;
        if (
          !loc ||
          (script && !loc.endTag) ||
          node.attrs.some(
            (a) => !(css ? ["rel", "href"] : ["src"]).includes(a.name),
          )
        )
          throw Error(
            "请仅使用 link rel=stylesheet href 或 body 末尾的普通 script src 标签：" +
              path,
          );
        if (
          css ? /<\/style|@import/i.test(content) : /<\/script/i.test(content)
        )
          throw Error("文件含不支持的结束标签或外部样式导入：" + path);
        unused.delete(path);
        const tag = css ? "style" : "script";
        replacements.push({
          start: loc.startOffset,
          end: loc.endOffset,
          text: "<" + tag + ">" + content + "</" + tag + ">",
        });
      }
    }
    if ("childNodes" in node) node.childNodes.forEach(visit);
  }
  visit(parse(html, { sourceCodeLocationInfo: true }));
  if (unused.size) throw Error("index.html 未引用 " + [...unused].join(", "));
  for (const { start, end, text } of replacements.sort(
    (a, b) => b.start - a.start,
  ))
    html = html.slice(0, start) + text + html.slice(end);
  return html;
}

export async function projectZip(version: Version, id: string) {
  const archive = new JSZip();
  if(version.files && isReactProject(version.files)){
    for(const [path,content] of Object.entries(viteScaffold()))archive.file(path,content);
  }
  for (const { path, content } of version.files ?? []) {
    archive.file(
      path,
      path === "index.html"
        ? standaloneHtml({ ...version, html: content }, id)
        : content,
    );
  }
  return archive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
