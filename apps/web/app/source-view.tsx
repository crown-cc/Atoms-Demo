"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  FileCode2,
  Folder,
  ChevronRight,
  Search,
  PanelLeft,
  Copy,
  Check,
  X,
  Hash,
} from "lucide-react";

import highlighter from "highlight.js/lib/core";
import xml from "highlight.js/lib/languages/xml";
import css from "highlight.js/lib/languages/css";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import json from "highlight.js/lib/languages/json";

const syntax=highlighter.newInstance();
syntax.registerLanguage("xml",xml);
syntax.registerLanguage("css",css);
syntax.registerLanguage("javascript",javascript);
syntax.registerLanguage("typescript",typescript);
syntax.registerLanguage("json",json);

type SourceFile = { path: string; content: string };

function FileTree({
  files,
  prefix = "",
  active,
  select,
}: {
  files: SourceFile[];
  prefix?: string;
  active: string;
  select: (path: string) => void;
}) {
  const groups = new Map<string, SourceFile[]>();
  const leaves: SourceFile[] = [];
  for (const file of files) {
    const rest = file.path.slice(prefix.length);
    const slash = rest.indexOf("/");
    if (slash < 0) {
      leaves.push(file);
      continue;
    }
    const name = rest.slice(0, slash);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(file);
  }
  return (
    <>
      {[...groups].map(([name, children]) => (
        <details key={name} open>
          <summary>
            <ChevronRight size={13} />
            <Folder size={15} />
            {name}
          </summary>
          <div>
            <FileTree
              files={children}
              prefix={prefix + name + "/"}
              active={active}
              select={select}
            />
          </div>
        </details>
      ))}
      {leaves.map(({ path }) => (
        <button
          key={path}
          title={path}
          aria-current={path === active ? "page" : undefined}
          onClick={() => select(path)}
        >
          <FileCode2 size={15} />
          <span>{path.slice(prefix.length)}</span>
        </button>
      ))}
    </>
  );
}

export function SourceView({
  html: fallback,
  files,
  download,
  writing,
  activePath,
}: {
  html: string;
  files?: { path: string; content: string }[];
  download?: string;
  writing?: string;
  activePath?: string;
}) {
  const [scaffold,setScaffold]=useState<SourceFile[]>([]);
  const reactProject=!!files?.some(file=>/\.[jt]sx$/.test(file.path));
  useEffect(()=>{
    if(!reactProject)return;
    const controller=new AbortController();
    fetch("/api/web-project/scaffold",{signal:controller.signal})
      .then(async response=>{if(response.ok)setScaffold(await response.json());})
      .catch(()=>{});
    return ()=>controller.abort();
  },[reactProject]);
  const sources = files?.length
    ? [...files,...(reactProject?scaffold:[])]
    : [{ path: "index.html", content: fallback }];
  const [tabs, setTabs] = useState([sources[0].path]);
  const [active, setActive] = useState(sources[0].path);
  const [filter, setFilter] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [numbers, setNumbers] = useState(true);
  const [copyState, setCopyState] = useState("");
  useEffect(() => {
    if (!activePath) return;
    setTabs((tabs) =>
      tabs.includes(activePath) ? tabs : [...tabs, activePath],
    );
    setActive(activePath);
  }, [activePath]);
  const matches = sources.filter((file) =>
    file.path.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const file = sources.find((item) => item.path === active) ?? sources[0];
  function select(next: string) {
    if (!tabs.includes(next)) setTabs([...tabs, next]);
    setActive(next);
    setCopyState("");
    if (window.matchMedia("(max-width:740px)").matches) setCollapsed(true);
  }
  function close(tab: string) {
    const rest = tabs.filter((item) => item !== tab);
    setTabs(rest);
    if (tab === active)
      setActive(rest[Math.min(tabs.indexOf(tab), rest.length - 1)]);
    setCopyState("");
  }
  const html = file?.content ?? fallback;
  const path = file?.path ?? "index.html";
  const language = path.endsWith(".json") ? "json" : /\.tsx?$/.test(path) ? "typescript" : /\.jsx?$/.test(path)
    ? "javascript"
    : path.endsWith(".css")
      ? "css"
      : "xml";
  const [result, setResult] = useState<{
    input: string;
    language: string;
    text: string;
    formatted: boolean;
  }>();
  const current =
    result?.input === html && result.language === language ? result : undefined;

  useEffect(() => {
    let disposed = false;
    async function prepare() {
      let text = html;
      let formatted = false;
      if (writing === path) return;
      try {
        const [prettier, markup, css, babel, estree] = await Promise.all([
          import("prettier/standalone"),
          import("prettier/plugins/html"),
          import("prettier/plugins/postcss"),
          import("prettier/plugins/babel"),
          import("prettier/plugins/estree"),
        ]);
        text = await prettier.format(html, {
          parser: path.endsWith(".json")
            ? "json"
            : /\.tsx?$/.test(path)
              ? "babel-ts"
              : language === "xml"
                ? "html"
                : language === "javascript"
                  ? "babel"
                  : "css",
          plugins: [markup.default, css.default, babel.default, estree.default],
        });
        formatted = true;
      } catch {
        // Keep the original source available if the formatter cannot parse it.
      }
      if (!disposed) setResult({ language, input: html, text, formatted });
    }
    void prepare();
    return () => {
      disposed = true;
    };
  }, [html, language, path, writing]);

  const text = writing===path?html:current?.text??html;
  const highlighted=useMemo(()=>syntax.highlight(text,{language,ignoreIllegals:true}).value,[text,language]);
  const editorRef=useRef<HTMLDivElement>(null);
  const tabsRef=useRef<HTMLDivElement>(null);
  const [followTail,setFollowTail]=useState(true);
  useLayoutEffect(()=>{setFollowTail(true);},[path,writing]);
  useLayoutEffect(()=>{
    const editor=editorRef.current;
    if(!editor||writing!==path||!followTail)return;
    const follow=()=>{editor.scrollTop=editor.scrollHeight;};
    follow();
    const frame=requestAnimationFrame(follow);
    const observer=new ResizeObserver(follow);
    observer.observe(editor);
    if(editor.firstElementChild)observer.observe(editor.firstElementChild);
    const code=editor.querySelector("pre");
    if(code)observer.observe(code);
    return ()=>{cancelAnimationFrame(frame);observer.disconnect();};
  },[text,path,writing,followTail]);
  useLayoutEffect(()=>{
    const tabs=tabsRef.current;
    const selected=tabs?.querySelector<HTMLElement>(".selectedFile");
    if(!tabs||!selected)return;
    const left=selected.offsetLeft-tabs.offsetLeft;
    if(left<tabs.scrollLeft)tabs.scrollLeft=left;
    else if(left+selected.offsetWidth>tabs.scrollLeft+tabs.clientWidth)
      tabs.scrollLeft=left+selected.offsetWidth-tabs.clientWidth;
  },[path,tabs]);
  const lineCount = text.replace(/\n$/, "").split("\n").length;
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopyState("已复制");
    } catch {
      setCopyState("复制失败");
    }
  }
  return (
    <section className="sourceSpace">
      {!collapsed && (
        <div className="sourceFiles">
          <label>
            <Search size={15} />
            <input
              type="search"
              aria-label="搜索文件"
              placeholder="搜索文件"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches.length)
                  select(matches[0].path);
              }}
            />
          </label>
          <div className="sourceTree" key={filter}>
            <FileTree files={matches} active={path} select={select} />
            {!matches.length && <small>没有匹配的文件</small>}
          </div>
        </div>
      )}
      <div className="sourcePane">
        <div className="sourceTabs">
          <button
            className="iconButton"
            title="切换文件树"
            aria-label="切换文件树"
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
          >
            <PanelLeft size={16} />
          </button>
          <div className="openFiles" ref={tabsRef}>
            {tabs.map((tab) => (
              <div key={tab} className={tab === path ? "selectedFile" : ""}>
                <button
                  title={tab}
                  aria-pressed={tab === path}
                  onClick={() => select(tab)}
                >
                  {tab.split("/").at(-1)}
                </button>
                {tabs.length > 1 && (
                  <button aria-label={"关闭 " + tab} onClick={() => close(tab)}>
                    <X size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {download && (
            <a download href={download}>
              <Download size={15} />
              {files?.length ? "下载工程 ZIP" : "下载 HTML"}
            </a>
          )}
        </div>
        <div className="sourceTools">
          <span title={path}>{path}</span>
          {writing===path&&<button className="followCode" aria-pressed={followTail} onClick={()=>setFollowTail(!followTail)}>跟随滚动</button>}
          <small>
            {writing === path ? "正在写入 · " : ""}
            {lineCount} 行
          </small>
          <button
            className="iconButton"
            aria-label="显示行号"
            title="显示行号"
            aria-pressed={numbers}
            onClick={() => setNumbers(!numbers)}
          >
            <Hash size={15} />
          </button>
          <button
            className="iconButton"
            title="复制代码"
            aria-label="复制代码"
            onClick={copy}
          >
            {copyState === "已复制" ? <Check size={15} /> : <Copy size={15} />}
          </button>
          <span role="status">{copyState}</span>
          <a
            title="下载当前文件"
            aria-label="下载当前文件"
            download={path.split("/").at(-1)}
            href={"data:text/plain;charset=utf-8," + encodeURIComponent(html)}
          >
            <Download size={15} />
          </a>
        </div>
        <div
          key={path}
          className="sourceEditor"
          ref={editorRef}
          onWheel={event=>{if(event.deltaY<0)setFollowTail(false);}}
          onPointerDown={()=>{if(writing===path)setFollowTail(false);}}
          onKeyDown={event=>{if(["ArrowUp","PageUp","Home"].includes(event.key))setFollowTail(false);}}
          tabIndex={0}
          aria-label={path + " 源码"}
        >
          {numbers && (
            <div className="sourceGutter" aria-hidden="true">
              {Array.from({ length: lineCount }, (_, i) => i + 1).join("\n")}
            </div>
          )}
          <pre>
            <code dangerouslySetInnerHTML={{ __html: highlighted }} />
          </pre>
        </div>
      </div>
    </section>
  );
}
