"use client";
import { useEffect, useState, useRef } from "react";
import {
  ArrowUp,
  Plane,
  Headphones,
  ListChecks,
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
import type { Project, Model, Effort } from "@atoms/contracts";
import { Preview, example } from "./preview";
const models = {
  "deepseek-flash": "DeepSeek V4.1 Flash",
  "deepseek-v4-pro": "DeepSeek V4 Pro",
};
const modes = { off: "关闭", low: "低", high: "高", max: "最高" };
const samples = [
  ["旅游方案", "给我一份旅游攻略"],
  [
    "苹果风格网站",
    "为 Aero One 耳机设计苹果风格的中文产品网站。用清晰内联 SVG 绘制耳机，三种带名称配色按钮实时改变耳机颜色与选中名称，原生 details 展开技术规格。适配手机，不要滤镜遮挡。",
  ],
  [
    "任务清单",
    "做一个中文任务清单，初始为空，回车新增、勾选完成与撤销、删除、统计进度，刷新保留数据。",
  ],
];
const icons = [Plane, Headphones, ListChecks];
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
  const [p, set] = useState<Project>(),
    [text, input] = useState(""),
    [list, recent] = useState<Project[]>([]),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [tab, show] = useState(0),
    [ver, select] = useState(-1),
    [drawer, toggle] = useState(false),
    [demo, trial] = useState(false);
  const [model, choose] = useState<Model>("deepseek-flash"),
    [effort, think] = useState<Effort>("off"),
    [filter, search] = useState(""),
    [menu, expand] = useState(""),
    [mobile, view] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [p]);
  useEffect(() => {
    toggle(innerWidth >= 900 && !location.hash);
    const saved = localStorage.getItem("forma-model") as Model;
    if (Object.hasOwn(models, saved)) choose(saved);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        expand("");
        trial(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    request()
      .then((r) => r.json())
      .then(recent)
      .catch(() => warn("服务暂时不可用"));
    const id = location.hash.slice(1);
    if (id) openProject(id);
  }, []);
  useEffect(() => {
    if (!p || p.status !== "running" || busy) return;
    let disposed = false;
    const timer = setInterval(async () => {
      try {
        const state: Project = await (await request("/" + p.id)).json();
        if (!disposed && state.status !== "running") set(state);
      } catch {
        if (!disposed) warn("无法获取任务状态，请刷新重试");
      }
    }, 2000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [p?.id, p?.status, busy]);
  async function openProject(id: string) {
    try {
      const loaded: Project = await (await request("/" + id)).json();
      set(loaded);
      if (loaded.model) choose(loaded.model);
      think(loaded.effort || "off");
      view(false);
      input("");
      location.hash = id;
      toggle(false);
      select(-1);
      show(0);
      warn("");
    } catch {
      warn("项目暂不可用");
    }
  }
  async function act(
    project: Project,
    kind: string,
    ok?: boolean,
    issue?: string,
  ) {
    try {
      const r = await request("/" + project.id + "/action", {
        run: project.run,
        kind,
        model,
        effort,
        ok,
        issue,
        text,
      });
      if (!r.headers.get("content-type")?.includes("text/event-stream")) {
        set(await r.json());
        return;
      }
      if (kind === "send") input("");
      else {
        wait(true);
        set({ ...project, candidate: undefined, status: "running" });
      }
      const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        buffer += part.value;
        const rows = buffer.split("\n");
        buffer = rows.pop()!;
        for (const row of rows)
          if (row.startsWith("data: ")) {
            const event = JSON.parse(row.slice(6));
            if (event.project) set(event.project);
            else
              set(
                (prev) =>
                  prev && { ...prev, steps: [...prev.steps, event.text] },
              );
          }
      }
    } catch (e) {
      warn(String(e));
    } finally {
      wait(false);
    }
  }
  async function send() {
    if (!text.trim() || busy || p?.candidate) return;
    wait(true);
    warn("");
    select(-1);
    show(0);
    try {
      const project: Project =
        p || (await (await request("", { text })).json());
      location.hash = project.id;
      recent((old) => [
        project,
        ...old.filter((item) => item.id !== project.id),
      ]);
      toggle(false);
      view(false);
      set({
        ...project,
        status: "running",
        steps: [],
        history: [...project.history, { text, role: "user" }],
      });
      await act(project, "send");
    } catch {
      warn("无法连接服务");
      wait(false);
    }
  }
  const box = (
    <div className="box">
      <textarea
        ref={area}
        value={text}
        onChange={(e) => input(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
        placeholder={
          p
            ? p.question
              ? "补充你的需求…"
              : "描述下一步修改…"
            : "描述你想创建的网站或应用…"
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
          className={"pick " + (effort === "off" ? "" : "chosen")}
          disabled={busy}
          onClick={() => expand(menu === "effort" ? "" : "effort")}
        >
          <Brain size={16} />
          {effort === "off" ? "思考" : modes[effort]}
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
                        expand("");
                      }}
                    >
                      {modes[id]}
                      {effort === id && <Check size={16} />}
                    </button>
                  ))}
            </div>
          </>
        )}
        <button
          className="go"
          aria-label={busy ? "停止" : "发送"}
          disabled={!busy && (!text.trim() || !!p?.candidate)}
          onClick={() =>
            busy && p
              ? openProject(p.id).then(async () => {
                  const state = await (await request("/" + p.id)).json();
                  if (state.status === "running") act(state, "cancel");
                })
              : send()
          }
        >
          {busy ? <Square size={15} /> : <ArrowUp />}
        </button>
      </footer>
    </div>
  );
  const v = p?.versions.at(ver);
  return (
    <>
      <div
        className={
          "shell " + (drawer ? "expanded " : "") + (mobile ? "mobile" : "")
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
                  placeholder="搜索项目"
                />
              </label>
              <button onClick={() => trial(true)}>
                <ListChecks size={18} />
                清单示例
                <ArrowUpRight size={14} />
              </button>
              <small>最近项目</small>
              <div className="list">
                {list
                  .filter((item) => item.title.includes(filter))
                  .map((item) => (
                    <button
                      disabled={busy}
                      className={p?.id === item.id ? "on" : ""}
                      key={item.id}
                      onClick={() => openProject(item.id)}
                    >
                      <span>{item.title}</span>
                    </button>
                  ))}
                {!list.length && <small>创建的网页会保存在这里</small>}
              </div>
              <div className="profile">
                <b>访</b>访客工作区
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
            {p && (
              <button className="switch" onClick={() => view(!mobile)}>
                {mobile ? "对话" : "作品"}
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
                <section>
                  {samples.map(([name, value], i) => {
                    const Icon = icons[i];
                    return (
                      <button
                        key={name}
                        onClick={() => {
                          input(value);
                          area.current?.focus();
                        }}
                      >
                        <Icon size={17} />
                        {name}
                      </button>
                    );
                  })}
                </section>
              </div>
            </main>
          ) : (
            <article>
              <div className="chat">
                <div className="messages">
                  {p.history.map((m, i) => (
                    <p className={m.role} key={i}>
                      {m.text}
                    </p>
                  ))}
                  {p.steps.map((s, i) => (
                    <small key={i}>↳ {s}</small>
                  ))}
                  {p.status !== "idle" && (
                    <p>
                      {(
                        {
                          running: "正在构建…",
                          waiting_preview: "正在检查预览…",
                          waiting_input: "等待补充信息",
                        } as Record<string, string>
                      )[p.status] || p.status}
                    </p>
                  )}
                  <div ref={bottom} />
                  {p.question && (
                    <button onClick={() => act(p, "cancel")}>取消任务</button>
                  )}
                </div>
                {box}
              </div>
              <div className="work">
                <nav>
                  {["预览", "代码", "来源"].map((s, i) => (
                    <button
                      className={i === tab ? "on" : ""}
                      key={s}
                      onClick={() => show(i)}
                    >
                      {s}
                    </button>
                  ))}
                  {v && (
                    <select
                      value={ver}
                      onChange={(e) => select(+e.target.value)}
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
                {p.candidate && (
                  <Preview
                    check={(ok, issue) => act(p, "preview", ok, issue)}
                    id={p.id}
                    readonly
                    v={p.candidate}
                  />
                )}
                {v ? (
                  <>
                    <div className="view" hidden={tab !== 0}>
                      <Preview v={v} id={p.id} readonly={ver !== -1} />
                    </div>
                    {tab === 1 && <pre>{v.html}</pre>}
                    {tab === 2 && (
                      <div>
                        {v.assets.length
                          ? v.assets.map((a) => (
                              <p key={a.id}>
                                <a
                                  href={a.url}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {a.title} ↗
                                </a>
                              </p>
                            ))
                          : "未使用外部来源"}
                      </div>
                    )}
                  </>
                ) : (
                  <center>网页生成后将在这里显示</center>
                )}
              </div>
            </article>
          )}
        </div>
      </div>
      {demo && (
        <div className="overlay">
          <div>
            <nav>
              本地示例 · 无需模型
              <button onClick={() => trial(false)}>关闭</button>
            </nav>
            <Preview id="example" readonly={false} v={example} />
          </div>
        </div>
      )}
    </>
  );
}
