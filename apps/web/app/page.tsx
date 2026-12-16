"use client";
import { useEffect, useState, useRef } from "react";
import {
  ArrowUp,
  PanelRight,
  LoaderCircle,
  PanelLeft,
  SquarePen,
  Search,
  GalleryVerticalEnd,
  ChevronDown,
  Brain,
  Check,
  Zap,
  Sparkles,
  X,
  Square,
  ArrowUpRight,
} from "lucide-react";
import type { Task, Project, Model, Effort } from "@atoms/contracts";
import {
  responseFor,
  type Answers,
  Clarify,
  Trace,
  Sources,
} from "./workspace";
import { SourceView } from "./source-view";
import { Templates } from "./templates";
import { Preview } from "./preview";
const models = {
  "deepseek-flash": "DeepSeek V4.1 Flash",
  "deepseek-v4-pro": "DeepSeek V4 Pro",
};
const hints = {
  off: "直接回答，适合简单修改",
  low: "快速推理，适合日常任务",
  high: "默认强度，适合多步任务",
  max: "深入推理，可能需要更长时间",
};
const modes = { off: "关闭", low: "低", high: "高", max: "最高" };
async function request(path = "", data?: object) {
  const r = await fetch(
    "/api/projects" + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : { cache: "no-store" },
  );
  if (!r.ok)
    throw Error(
      r.status === 429 ? "请求过于频繁，请稍后再试" : "请刷新项目后重试",
    );
  return r;
}
export default function Home() {
  const [task, selectTask] = useState<Task>();
  const [p, set] = useState<Project>(),
    [text, input] = useState(""),
    [list, recent] = useState<Project[]>([]),
    [pending, setPending] = useState<Record<string, boolean>>({}),
    [error, warn] = useState(""),
    [tab, show] = useState(0),
    [ver, select] = useState(-1),
    [drawer, toggle] = useState(false),
    [compact, narrow] = useState(false);
  const searchField = useRef<HTMLInputElement>(null);
  const [model, choose] = useState<Model>("deepseek-flash"),
    [effort, think] = useState<Effort>("high"),
    [filter, search] = useState(""),
    [menu, expand] = useState(""),
    [panel, view] = useState<boolean>();
  const [answers, change] = useState<Answers>({});

  const selected = useRef<string | undefined>(undefined);
  const snapshots = useRef(new Map<string, Project>());
  const busy = !!pending[p?.id ?? ""];
  function updateProject(next: Project) {
    snapshots.current.set(next.id, next);
    recent((old) =>
      old.some((item) => item.id === next.id)
        ? old.map((item) => (item.id === next.id ? next : item))
        : [next, ...old],
    );
    if (selected.current === next.id) set(next);
  }
  function markPending(id: string, value: boolean) {
    setPending((old) => ({ ...old, [id]: value }));
  }

  const draftKey = p?.question ? "forma:answers:" + p.id + ":" + p.run : "";
  useEffect(() => {
    change({});
    if (!draftKey) return;
    try {
      const draft = JSON.parse(sessionStorage.getItem(draftKey) || "null");
      if (draft) {
        change(draft.answers);
        input(draft.note);
      }
    } catch {}
  }, [draftKey]);
  useEffect(() => {
    if (!draftKey) return;
    const timer = setTimeout(() => {
      try {
        sessionStorage.setItem(
          draftKey,
          JSON.stringify({ answers, note: text }),
        );
      } catch {}
    }, 100);
    return () => clearTimeout(timer);
  }, [draftKey, answers, text]);
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [p?.id, p?.history.length, p?.status]);
  useEffect(() => {
    const media = matchMedia("(max-width: 740px)");
    const resize = () => {
      narrow(media.matches);
      view(undefined);
    };
    resize();
    media.addEventListener("change", resize);
    const savedEffort = localStorage.getItem("forma-effort") as Effort;
    if (Object.hasOwn(modes, savedEffort)) think(savedEffort);
    toggle(innerWidth >= 900 && !location.hash);
    const saved = localStorage.getItem("forma-model") as Model;
    if (Object.hasOwn(models, saved)) choose(saved);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        expand("");
        if (document.activeElement === searchField.current) {
          search("");
          area.current?.focus();
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        expand("");
        toggle(true);
        requestAnimationFrame(() => searchField.current?.select());
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      media.removeEventListener("change", resize);
    };
  }, []);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }, [text, compact, p?.id, panel, drawer]);
  useEffect(() => {
    request()
      .then((r) => r.json())
      .then((items: Project[]) =>
        recent((old) => [
          ...old,
          ...items.filter((item) => !old.some((known) => known.id === item.id)),
        ]),
      )
      .catch(() => warn("服务暂时不可用"));
    const id = location.hash.slice(1);
    if (id) openProject(id);
  }, []);
  const pollingIds = list
    .filter(
      (item) =>
        ["running", "waiting_preview"].includes(item.status) &&
        !pending[item.id] &&
        !item.candidate,
    )
    .map((item) => item.id)
    .sort()
    .join(",");
  useEffect(() => {
    if (!pollingIds) return;
    let disposed = false;
    const timer = setInterval(() => {
      for (const id of pollingIds.split(",")) {
        request("/" + id)
          .then((r) => r.json())
          .then((state: Project) => {
            if (!disposed) updateProject(state);
          })
          .catch(() => {
            if (!disposed && selected.current === id)
              warn("无法获取任务状态，请刷新重试");
          });
      }
    }, 2000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [pollingIds]);
  async function openProject(id: string) {
    selected.current = id;
    try {
      const cached = pending[id] ? snapshots.current.get(id) : undefined;
      const loaded: Project =
        cached ?? (await (await request("/" + id)).json());
      if (selected.current !== id) return;
      updateProject(loaded);
      if (loaded.model) choose(loaded.model);
      think(loaded.effort || "off");
      view(undefined);
      input("");
      location.hash = id;
      if (innerWidth <= 1080) toggle(false);
      select(-1);
      show(0);
      warn("");
    } catch {
      if (selected.current === id) {
        selected.current = p?.id;
        warn("项目暂不可用");
      }
    }
  }
  async function act(
    project: Project,
    kind: string,
    ok?: boolean,
    issue?: string,
    message = text,
  ) {
    const isCurrent = () => selected.current === project.id;
    const actionKey = kind === "cancel" ? undefined : project.id;
    if (actionKey) markPending(actionKey, true);
    try {
      const r = await request("/" + project.id + "/action", {
        run: project.run,
        kind,
        model: kind === "preview" ? project.model : model,
        effort: kind === "preview" ? project.effort : effort,
        ok,
        issue,
        baseIndex: project.baseIndex,
        text: message,
      });
      if (draftKey && isCurrent()) {
        try {
          sessionStorage.removeItem(draftKey);
        } catch {}
      }
      if (!r.headers.get("content-type")?.includes("text/event-stream")) {
        const next: Project = await r.json();
        updateProject(next);
        if (isCurrent()) {
          if (kind === "cancel") input("");
          if (next.status === "idle") {
            if (kind === "preview" && ok && panel === undefined) view(true);
            select(-1);
            show(0);
          }
        }
        return;
      }
      if (kind === "send") {
        if (isCurrent()) input("");
      } else
        updateProject({ ...project, candidate: undefined, status: "running" });
      const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        buffer += part.value;
        const rows = buffer.split("\n");
        buffer = rows.pop()!;
        for (const row of rows) {
          if (!row.startsWith("data: ")) continue;
          const event = JSON.parse(row.slice(6));
          const prev = snapshots.current.get(project.id) ?? project;
          if (prev.status === "已停止") continue;
          if (event.project) {
            updateProject(event.project);
            if (isCurrent() && event.project.question) view(undefined);
          } else if (event.run) updateProject({ ...prev, run: event.run });
          else if (event.patch)
            updateProject({
              ...prev,
              progress: { ...prev.progress, ...event.patch },
            });
          else updateProject({ ...prev, steps: [...prev.steps, event.text] });
        }
      }
    } catch (e) {
      if (isCurrent()) warn(String(e));
      try {
        updateProject(await (await request("/" + project.id)).json());
      } catch {}
    } finally {
      if (actionKey) markPending(actionKey, false);
    }
  }
  function respond() {
    send(p?.question ? responseFor(p, answers, text) : text);
  }
  async function send(message = text) {
    if (!message.trim() || busy || p?.candidate || p?.status === "running")
      return;
    if (message.length > 3000) {
      warn("本轮内容超过 3000 字，请精简补充内容");
      return;
    }
    const origin = p?.id ?? "";
    markPending(origin, true);
    warn("");
    show(0);
    try {
      const current: Project =
        p || (await (await request("", { text: message, task })).json());
      const project = {
        ...current,
        progress: undefined,
        fields: undefined,
        question: undefined,
        baseIndex: current.question
          ? current.baseIndex
          : ver === -1
            ? current.versions.length - 1
            : ver,
      };
      if (selected.current === p?.id) {
        selected.current = project.id;
        location.hash = project.id;
        if (innerWidth <= 1080) toggle(false);
        if (!p) view(undefined);
      }
      recent((old) => [
        project,
        ...old.filter((item) => item.id !== project.id),
      ]);
      updateProject({
        ...project,
        status: "running",
        steps: [],
        history: [...project.history, { text: message, role: "user" }],
      });
      await act(project, "send", undefined, undefined, message);
    } catch {
      warn("无法连接服务");
    } finally {
      markPending(origin, false);
    }
  }
  const running = busy || p?.status === "running";
  const box = (
    <div className="box">
      <textarea
        ref={area}
        value={text}
        onChange={(e) => input(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            respond();
          }
        }}
        placeholder={
          p
            ? p.question
              ? "直接回答，或在这里补充偏好…"
              : "描述下一步修改…"
            : "描述你的任务，或从下方选择类型…"
        }
      />
      <footer>
        <button
          className="pick"
          disabled={busy}
          aria-expanded={menu === "model"}
          onClick={() => expand(menu === "model" ? "" : "model")}
        >
          {model === "deepseek-flash" ? (
            <Zap size={16} />
          ) : (
            <Sparkles size={16} />
          )}
          {models[model]}
          <ChevronDown size={14} />
        </button>
        <button
          className="pick"
          aria-expanded={menu === "effort"}
          title={"思考强度 · " + hints[effort]}
          disabled={busy}
          onClick={() => expand(menu === "effort" ? "" : "effort")}
        >
          <Brain size={16} />
          {effort === "off" ? "思考关闭" : "思考 · " + modes[effort]}
          <ChevronDown size={14} />
        </button>
        {menu && (
          <>
            <div className="dismiss" onClick={() => expand("")} />
            <div className="menu">
              <small>{menu === "model" ? "选择模型" : "思考强度"}</small>
              {menu === "model"
                ? (Object.keys(models) as Model[]).map((id) => (
                    <button
                      key={id}
                      onClick={() => {
                        choose(id);
                        localStorage.setItem("forma-model", id);
                        expand("");
                      }}
                    >
                      <span>
                        {models[id]}
                        <small>
                          {id === "deepseek-flash"
                            ? "快速响应，适合日常构建"
                            : "复杂设计与多步任务"}
                        </small>
                      </span>
                      {model === id && <Check size={16} />}
                    </button>
                  ))
                : (Object.keys(modes) as Effort[]).map((id) => (
                    <button
                      key={id}
                      onClick={() => {
                        think(id);
                        localStorage.setItem("forma-effort", id);
                        expand("");
                      }}
                    >
                      <span>
                        {modes[id]}
                        <small>{hints[id]}</small>
                      </span>
                      {effort === id && <Check size={16} />}
                    </button>
                  ))}
            </div>
          </>
        )}
        <button
          className="go"
          aria-label={running ? "停止" : "发送"}
          disabled={
            running
              ? !p?.run
              : (!text.trim() &&
                  !(
                    p?.question &&
                    Object.values(answers).some(
                      (a) => a.picks.length || a.custom.trim(),
                    )
                  )) ||
                !!p?.candidate
          }
          onClick={() => (running && p ? act(p, "cancel") : respond())}
        >
          {running ? <Square size={15} /> : <ArrowUp />}
        </button>
      </footer>
    </div>
  );
  const v = p?.versions.at(ver);
  const tracking = p && p.status !== "idle";
  const live = running && !p?.question && !p?.candidate;
  const sources = live && !!p?.progress?.results?.length;
  const available = !!v || live;
  const visible = available && (panel ?? (!compact && !p?.question));
  const activeTab = v
    ? tab === 3 && !live
      ? 0
      : tab
    : tab === 2 && sources
      ? 2
      : 3;
  const versionNumber = p ? (ver === -1 ? p.versions.length : ver + 1) : 0;
  const versionPath = p
    ? `/api/projects/${p.id}/versions/${versionNumber}`
    : "";
  const matches = list.filter((item) =>
    item.title.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const retry = () =>
    send(
      p?.history.filter((m) => m.role === "user").at(-1)?.text ||
        p?.title ||
        "",
    );
  return (
    <>
      <div
        className={
          "shell " + (drawer ? "expanded " : "") + (visible ? "split" : "solo")
        }
      >
        {drawer && (
          <>
            <div className="shade" onClick={() => toggle(false)} />
            <aside>
              <div className="row">
                <a href="/" className="brand">
                  <GalleryVerticalEnd size={22} />
                  Forma
                </a>
                <button aria-label="收起侧栏" onClick={() => toggle(false)}>
                  <PanelLeft size={19} />
                </button>
              </div>
              <a href="/">
                <SquarePen size={18} />
                新建对话
              </a>
              <label>
                <Search size={18} />
                <input
                  value={filter}
                  onChange={(e) => search(e.target.value)}
                  ref={searchField}
                  placeholder="搜索对话"
                />
                <kbd>⌘K</kbd>
              </label>
              <small>最近对话</small>
              <div className="list">
                {matches.map((item) => (
                  <button
                    className={p?.id === item.id ? "on" : ""}
                    key={item.id}
                    onClick={() => openProject(item.id)}
                  >
                    <span>{item.title}</span>
                    {(pending[item.id] ||
                      ["running", "waiting_preview"].includes(item.status)) && (
                      <em
                        className="processing"
                        aria-label="处理中"
                        title="处理中"
                      >
                        <LoaderCircle size={14} aria-hidden="true" />
                      </em>
                    )}
                  </button>
                ))}
                {!matches.length && (
                  <small>
                    {filter ? "没有匹配的对话" : "对话会保存在这里"}
                  </small>
                )}
              </div>
            </aside>
          </>
        )}
        <div className="body">
          <header>
            {!drawer && (
              <>
                <button aria-label="展开侧栏" onClick={() => toggle(true)}>
                  <PanelLeft size={20} />
                </button>
                <a href="/" aria-label="新建对话">
                  <SquarePen size={19} />
                </a>
              </>
            )}
            <span>{p?.title || "Forma"}</span>
            {p?.task && <small className="taskBadge">{p.task.name}</small>}
            {available && (
              <button
                className="switch"
                aria-expanded={visible}
                onClick={() => view(!visible)}
              >
                <PanelRight size={17} />
                {visible
                  ? compact
                    ? "对话"
                    : "收起工作台"
                  : v
                    ? "查看作品"
                    : "打开工作台"}
              </button>
            )}
          </header>
          {error && (
            <strong>
              {error}
              <button onClick={() => warn("")}>
                <X size={16} />
              </button>
            </strong>
          )}
          {!p ? (
            <main>
              <div className="hero">
                <h1>今天想创建什么？</h1>
                {box}
                <Templates
                  task={task}
                  select={selectTask}
                  text={text}
                  input={input}
                  focus={() => area.current?.focus()}
                />
              </div>
            </main>
          ) : (
            <article>
              <div className="chat">
                <div className="messages">
                  {p.history.map((m, i) =>
                    p.question && i === p.history.length - 1 ? null : (
                      <p className={m.role} key={i}>
                        {m.text}
                      </p>
                    ),
                  )}
                  {p.question ? (
                    <Clarify
                      key={p.run}
                      project={p}
                      submit={respond}
                      answers={answers}
                      change={change}
                      note={text}
                      cancel={() => act(p, "cancel")}
                    />
                  ) : (
                    <>
                      {tracking && (
                        <div className="taskStatus" role="status">
                          {p.candidate
                            ? "正在检查预览…"
                            : running
                              ? p.steps.at(-1) || "正在理解需求…"
                              : p.status}
                        </div>
                      )}
                      <Trace steps={p.steps} />
                      {!tracking && v && (
                        <button
                          className="artifact"
                          onClick={() => {
                            select(-1);
                            show(0);
                            view(true);
                          }}
                        >
                          <GalleryVerticalEnd size={19} />
                          查看作品 · 版本 {p.versions.length}
                          <ArrowUpRight size={16} />
                        </button>
                      )}
                      {tracking && !running && !p.candidate && (
                        <button onClick={retry}>重新生成</button>
                      )}
                    </>
                  )}
                  <div ref={bottom} />
                </div>
                {ver !== -1 && !running && (
                  <small className="branch">
                    基于版本 {ver + 1} 继续修改，原版本会保留
                  </small>
                )}
                {box}
              </div>
              <div className="work">
                <nav>
                  {[
                    v ? "预览" : "",
                    v ? "源码" : "",
                    v?.assets?.length
                      ? "来源"
                      : !v && sources
                        ? "检索结果"
                        : "",
                    live ? "实时进度" : "",
                  ].map(
                    (s, i) =>
                      s && (
                        <button
                          className={activeTab === i ? "on" : ""}
                          key={s}
                          onClick={() => show(i)}
                        >
                          {s}
                        </button>
                      ),
                  )}
                  {v && (
                    <div className="downloads" aria-label="作品下载">
                      <a download href={versionPath + "/index.html"}>
                        下载 HTML
                      </a>
                      {(p.task?.id === "slides" ||
                        /data-slide(?:\s|=|>)|aria-roledescription=["']幻灯片|class=["']slide[\s"']/i.test(
                          v.html,
                        )) && (
                        <a download href={versionPath + "/slides.pptx"}>
                          下载 PPTX
                        </a>
                      )}
                      {p.task?.id === "document" && (
                        <a download href={versionPath + "/document.docx"}>
                          下载 DOCX
                        </a>
                      )}
                      {v.csv && (
                        <a
                          download="table.csv"
                          href={
                            "data:text/csv;charset=utf-8,%EF%BB%BF" +
                            encodeURIComponent(v.csv)
                          }
                        >
                          下载 CSV
                        </a>
                      )}
                    </div>
                  )}
                  {v && (
                    <select
                      value={ver}
                      aria-label="选择作品版本"
                      onChange={(e) => {
                        select(+e.target.value);
                        show(0);
                      }}
                    >
                      {p.versions.map((_, i) => (
                        <option
                          key={i}
                          value={i === p.versions.length - 1 ? -1 : i}
                        >
                          版本 {i + 1}
                        </option>
                      ))}
                    </select>
                  )}
                </nav>
                {v && (
                  <div className="view" hidden={activeTab !== 0}>
                    <Preview v={v} id={p.id} readonly={ver !== -1} />
                  </div>
                )}
                {v && activeTab === 1 && (
                  <SourceView
                    html={v.html}
                    download={versionPath + "/index.html"}
                  />
                )}
                {live && activeTab === 3 && (
                  <div
                    className="liveProgress"
                    role="log"
                    aria-label="任务进展"
                  >
                    {p.steps.length ? (
                      <ol>
                        {p.steps.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ol>
                    ) : (
                      <p>正在理解需求…</p>
                    )}
                  </div>
                )}
                {available &&
                  activeTab === 2 &&
                  ((v?.assets ?? p.progress?.results)?.length ? (
                    <Sources assets={v?.assets ?? p.progress?.results ?? []} />
                  ) : (
                    <center>本版本未引用外部资料</center>
                  ))}
              </div>
            </article>
          )}
        </div>
        {list
          .filter((item) => item.candidate)
          .map((item) => (
            <Preview
              key={item.id + ":" + item.run}
              check={(ok, issue) => act(item, "preview", ok, issue)}
              id={item.id}
              readonly
              v={item.candidate!}
            />
          ))}
      </div>
    </>
  );
}
