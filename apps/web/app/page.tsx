"use client";
import { useEffect, useState, useRef } from "react";
import {
  ArrowUp,
  Paperclip,
  PanelRight,
  LoaderCircle,
  PanelLeft,
  SquarePen,
  Trash2,
  Ellipsis,
  Pencil,
  Pin,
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
import type { Task, Project, Model, Effort, Activity, AttachmentRef } from "@atoms/contracts";
import {
  responseFor,
  type Answers,
  Clarify,
  Trace,
  Sources,
} from "./workspace";
import { ArtifactWorkspace, type WorkspaceMode } from "./artifact-workspace";
import {artifactName,artifactFormat} from "./artifact-format";
import {FormaMark} from "./brand";
import { ActivityTimeline } from "./activity";
import { ActionDialog } from "./action-dialog";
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
  if(!r.ok){const body=await r.text();let message=body;try{const json=JSON.parse(body);message=Array.isArray(json.message)?json.message.join("；"):json.message}catch{};throw Error(message&&message.length<300?message:"请求失败（HTTP "+r.status+"）");}
  return r;
}
export default function Home() {
  const [task, selectTask] = useState<Task>();
  const [p, set] = useState<Project>(),
    [text, input] = useState(""),
    [list, recent] = useState<Project[]>([]),
    [pending, setPending] = useState<Record<string, boolean>>({}),
    [error, warn] = useState(""),
    [ver, select] = useState(-1),
    [drawer, toggle] = useState(false),
    [compact, narrow] = useState(false);
  const searchField = useRef<HTMLInputElement>(null);
  const [model, choose] = useState<Model>("deepseek-flash"),
    [effort, think] = useState<Effort>("low"),
    [filter, search] = useState(""),
    [menu, expand] = useState(""),
    [panel, view] = useState<boolean>();
  const [answers, change] = useState<Answers>({});
  const [files,setFiles]=useState<File[]>([]);
  const readingFiles=false;
  const fileInput=useRef<HTMLInputElement>(null);

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>("preview");
  const [reasoningPreview,setReasoningPreview]=useState<{project:string; excerpts:Record<string,string>}>();
  const [projectMenu,setProjectMenu]=useState<string>();
  const [projectDialog,setProjectDialog]=useState<{item:Project;kind:"rename"|"delete"}>();
  const [projectName,setProjectName]=useState("");
  const openMenuRow=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!projectMenu)return;
    function dismiss(event:PointerEvent){
      if(event.target instanceof Node && !openMenuRow.current?.contains(event.target))
        setProjectMenu(undefined);
    }
    document.addEventListener("pointerdown",dismiss);
    return ()=>document.removeEventListener("pointerdown",dismiss);
  },[projectMenu]);
  const [activityId, setActivityId] = useState<string>();
  const activities = [...(p?.history.flatMap(m=>m.activity??[])??[]),...(p?.activity??[])];
  function inspectActivity(id:string){setActivityId(id);setWorkspaceMode("activity");view(true);}
  function openVersion(index:number){select(index);setWorkspaceMode("preview");view(true);}
  function editVersion(index:number){openVersion(index);requestAnimationFrame(()=>area.current?.focus());}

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
  const keepFollowing = useRef(true);
  useEffect(()=>{
    keepFollowing.current=true;
  },[p?.id,p?.run]);
  useEffect(()=>{
    if (keepFollowing.current && reasoningPreview?.project===p?.id)
      bottom.current?.scrollIntoView({block:"end"});
  },[reasoningPreview,p?.id]);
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
    toggle(innerWidth > 1080 && !location.hash);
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
      think(loaded.effort ?? "low");
      view(undefined);
      setActivityId(undefined);
      setReasoningPreview(undefined);
      setWorkspaceMode(loaded.status==="running" && loaded.progress?.workspace ? "source" : loaded.versions.length?"preview":"activity");
      input("");setFiles([]);
      location.hash = id;
      if (innerWidth <= 1080) toggle(false);
      select(-1);
      warn("");
    } catch {
      if (selected.current === id) {
        selected.current = p?.id;
        warn("项目暂不可用");
      }
    }
  }
  async function organizeProject(item:Project,patch:{title:string}|{pinned:boolean}) {
    setProjectMenu(undefined);
    const project:Project=await (await request("/"+item.id+"/organize",patch)).json();
    updateProject(project);
    recent(items=>items.map(entry=>entry.id===item.id?{...entry,...patch}:entry));
  }
  async function deleteProject(item: Project) {
    markPending(item.id,true);
    try {
      await request("/"+item.id+"/delete",{});
      snapshots.current.delete(item.id);
      recent(items=>items.filter(entry=>entry.id!==item.id));
      if(selected.current===item.id){
        selected.current=undefined;
        history.replaceState(null,"",location.pathname+location.search);
        set(undefined);
        input("");
        selectTask(undefined);
        change({});
        setActivityId(undefined);
        setReasoningPreview(undefined);
      }
    } finally {
      markPending(item.id,false);
    }
  }
  async function act(
    project: Project,
    kind: string,
    ok?: boolean,
    issue?: string,
    message = text,
    attachments:AttachmentRef[]=[],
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
        ...(kind==="send"&&attachments.length?{attachments:attachments.map(f=>({id:f.id}))}:{}),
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
            select(-1);
            setWorkspaceMode("preview");
          }
        }
        return;
      }
      if (kind === "send") {
        if (isCurrent()) { input(""); setFiles([]); setReasoningPreview(undefined); }
      } else
        updateProject({ ...project, candidate: undefined, status: "running" });
      const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      let streamRun: string | undefined;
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
          if (event.run) {
            if (streamRun && streamRun !== event.run) continue;
            streamRun = event.run;
            if (prev.run !== project.run && prev.run !== streamRun) continue;
            updateProject({ ...prev, run: streamRun, progress: undefined });
            continue;
          }
          if (!streamRun || prev.run !== streamRun || (event.runId && event.runId !== streamRun)) continue;
          if (event.project) {
            updateProject(event.project);
            if (isCurrent() && event.project.question) view(undefined);
          } else if (event.reasoningPreview && isCurrent()) {
            const {id,text}=event.reasoningPreview;
            if(typeof id==="string" && typeof text==="string")setReasoningPreview(previous=>{
              const excerpts=previous?.project===project.id?previous.excerpts:{};
              return {project:project.id,excerpts:{...excerpts,[id]:(excerpts[id]??"")+text}};
            });
          } else if (event.activity) {
            const activity=event.activity as Activity;
            const items=[...(prev.activity??[])];
            const index=items.findIndex(a=>a.id===activity.id);
            if(index<0)items.push(activity);else items[index]=activity;
            updateProject({...prev,activity:items});
          } else if (event.patch) {
            const nextWorkspace=event.patch.workspace;
            const currentPath=nextWorkspace?.writing?.path??nextWorkspace?.activePath;
            const previousPath=prev.progress?.workspace?.writing?.path??prev.progress?.workspace?.activePath;
            if(isCurrent() && ((currentPath && currentPath!==previousPath) || (nextWorkspace?.files.length && !prev.progress?.workspace))){
              setWorkspaceMode("source");
              view(true);
            }
            updateProject({
              ...prev,
              progress: { ...prev.progress, ...event.patch },
            });
          } else if (typeof event.text === "string") updateProject({ ...prev, steps: [...prev.steps, event.text] });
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
    if (!message.trim() || busy || readingFiles || p?.candidate || p?.status === "running")
      return;
    const origin = p?.id ?? "";
    markPending(origin, true);
    warn("");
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
      markPending(project.id,true);
      const uploaded:AttachmentRef[]=[];
      try{
        for(const file of files){
          if(selected.current!==project.id)throw Error("已切换对话，附件发送已停止");
          const response=await fetch("/api/projects/"+project.id+"/attachments",{method:"POST",headers:{"Content-Type":"application/octet-stream","X-File-Name":encodeURIComponent(file.name)},body:file});
          if(!response.ok){const detail=await response.json().catch(()=>({}));throw Error(typeof detail.message==="string"?detail.message:"上传失败（HTTP "+response.status+"）");}
          uploaded.push(await response.json());
        }
      }catch(e){markPending(project.id,false);updateProject(project);throw e;}
      updateProject({
        ...project,
        status: "running",
        steps: [],
        activity: [],
        history: [...project.history, { text: message, role: "user", ...(uploaded.length?{attachments:uploaded}:{}) }],
      });
      setActivityId(undefined);
      if(!project.versions.length)setWorkspaceMode("activity");
      await act(project, "send", undefined, undefined, message, uploaded);
    } catch(e) {
      warn(e instanceof Error?e.message:"无法连接服务");
    } finally {
      markPending(origin, false);
    }
  }
  const running = busy || p?.status === "running";
  function addFiles(selectedFiles:FileList|null){
    if(!selectedFiles?.length)return;
    const selected=Array.from(selectedFiles);
    if(selected.some(f=>!/\.(txt|md|csv|tsv|json|log|pdf|docx?|pptx?|xlsx|png|jpe?g|webp|gif)$/i.test(f.name)||!f.size)){warn("请选择支持的非空文件");return;}
    setFiles(old=>[...old,...selected]);warn("");
    if(fileInput.current)fileInput.current.value="";
  }
  const box = (
    <div className="box">
      <input ref={fileInput} type="file" hidden multiple accept=".txt,.md,.csv,.tsv,.json,.log,.pdf,.doc,.docx,.ppt,.pptx,.xlsx,.png,.jpg,.jpeg,.webp,.gif" onChange={e=>void addFiles(e.currentTarget.files)}/>
      {!!files.length&&<div className="attachedFiles">{files.map((f,i)=><span key={i}><Paperclip size={13}/>{f.name}<button type="button" aria-label={"移除 "+f.name} disabled={running} onClick={()=>setFiles(old=>old.filter((_,j)=>j!==i))}><X size={13}/></button></span>)}</div>}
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
        <button type="button" className="pick" aria-label="添加文件和图片" title="添加文件和图片（PDF/Office 或图片文字按需解析，可能发送至配置的 OCR 服务）" disabled={running||readingFiles} onClick={()=>fileInput.current?.click()}><Paperclip size={17}/></button>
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
  const available = !!p;
  const visible = !!p && (!compact || panel === true);
  const matches = list.filter((item) =>
    item.title.toLowerCase().includes(filter.trim().toLowerCase()),
  ).sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned));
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
                  <FormaMark size={26} />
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
                  <div key={item.id} ref={projectMenu===item.id?openMenuRow:undefined} className={"projectListRow "+(p?.id===item.id?"on":"")}>
                  <button
                    className="projectOpen"
                    aria-current={p?.id===item.id?"true":undefined}
                    onClick={() => {setProjectMenu(undefined);void openProject(item.id);}}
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
                  <button type="button" className="projectMore" title="对话操作"
                    aria-label={"对话操作 "+item.title} aria-expanded={projectMenu===item.id}
                    onClick={()=>setProjectMenu(projectMenu===item.id?undefined:item.id)}><Ellipsis size={17}/></button>
                  {projectMenu===item.id&&<div className="projectMenu" onKeyDown={event=>{
                    if(event.key==="Escape")setProjectMenu(undefined);
                  }}>
                    <button type="button" onClick={()=>{setProjectMenu(undefined);setProjectName(item.title);setProjectDialog({item,kind:"rename"});}}><Pencil size={15}/>重命名</button>
                    <button type="button" onClick={()=>void organizeProject(item,{pinned:!item.pinned}).catch(error=>warn(String(error.message??error)))}><Pin size={15}/>{item.pinned?"取消置顶":"置顶"}</button>
                    <hr/>
                    <button type="button" className="danger" aria-label={"删除对话 "+item.title}
                      disabled={!!pending[item.id] || item.status==="waiting_preview"}
                      onClick={()=>{setProjectMenu(undefined);setProjectDialog({item,kind:"delete"});}}><Trash2 size={15}/>删除</button>
                  </div>}
                  </div>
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
        <div className={p ? "body" : "body landing"}>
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
            <span className="projectTitle">{p?<GalleryVerticalEnd size={17}/>:<FormaMark size={24}/>} {p?.title || "Forma"}</span>
            {p?.task && <small className="taskBadge">{p.task.name}</small>}
            {available && compact && (
              <button
                className="switch"
                aria-expanded={visible}
                onClick={() => view(!visible)}
              >
                <PanelRight size={17} />
                {visible ? "对话" : "应用预览"}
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
                <div className="messages" onScroll={event=>{
                  const el=event.currentTarget;
                  keepFollowing.current=el.scrollHeight-el.scrollTop-el.clientHeight<64;
                }}>
                  {p.history.map((m,i)=>(
                    <div key={i} className={"messageBlock "+m.role+"Block"}>
                      {m.role==="assistant"&&<div className="agentIdentity"><FormaMark size={26}/><b>Forma</b></div>}
                      {!!m.activity?.length&&<ActivityTimeline events={m.activity} selected={activityId} onSelect={inspectActivity} liveReasoning={reasoningPreview?.project===p.id?reasoningPreview.excerpts:undefined}/>}
                      {!(p.question && i===p.history.length-1)&&<p className={m.role}>{m.text}</p>}
                      {m.attachments?.length ? <small>附件 · {m.attachments.map(file => file.name).join("、")}</small> : null}
                      {m.version && p.versions[m.version-1] && <button className="artifact versionCard" onClick={()=>openVersion(m.version===p.versions.length?-1:m.version!-1)}>
                        <GalleryVerticalEnd size={20}/><span><b>{artifactName(p.versions[m.version-1],p)}</b><small>{p.versions[m.version-1].files?.length?"工程 ZIP":artifactFormat(p.versions[m.version-1],p).toUpperCase()} · 版本 {m.version}</small></span><ArrowUpRight size={16}/>
                      </button>}
                    </div>
                  ))}
                  {!!p.activity?.length&&<ActivityTimeline events={p.activity} selected={activityId} onSelect={inspectActivity} liveReasoning={reasoningPreview?.project===p.id?reasoningPreview.excerpts:undefined}/>}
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
                      {tracking && (running || !!p.candidate || p.history.at(-1)?.text!==p.status) && p.status!=="已停止" && (
                        <div className="taskStatus" role="status">
                          {p.candidate
                            ? "正在检查预览…"
                            : running
                              ? p.steps.at(-1) || "正在理解需求…"
                              : p.status}
                        </div>
                      )}
                      {!p.activity?.length && !p.history.some(m=>m.activity?.length) && p.steps.length > 0 && <Trace steps={p.steps} />}
                      {p.versions.map((artifact, i) => !p.history.some(m=>m.version===i+1) && (
                        <button className={"artifact versionCard " + ((ver === i || (ver === -1 && i === p.versions.length - 1)) ? "selectedVersion" : "")}
                          key={i} onClick={() => openVersion(i === p.versions.length - 1 ? -1 : i)}>
                          <GalleryVerticalEnd size={22} />
                          <span><b>{artifactName(artifact,p)} · v{i + 1}</b><small>{artifact.summary}</small></span>
                          <ArrowUpRight size={16} />
                        </button>
                      ))}
                      {!!v?.assets.length && <details className="trace"><summary>参考资料</summary><Sources assets={v.assets}/></details>}
                      {tracking && !running && !p.candidate && (
                        <div className={p.status==="已停止"?"stoppedRun":"choices"}>{p.status==="已停止"&&<span role="status">已停止</span>}{p.failedDraft&&<button onClick={()=>void act(p,"retryDraft")}>继续修复草稿</button>}<button onClick={retry}>重新生成</button></div>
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
              <ArtifactWorkspace key={p.id} project={p} version={ver} selectVersion={select} running={running} mode={workspaceMode} setMode={setWorkspaceMode} activities={activities} activityId={activityId} setActivityId={setActivityId} editVersion={editVersion} />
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
      {projectDialog && <ActionDialog
        title={projectDialog.kind==="delete"?"删除对话？":"重命名对话"}
        action={projectDialog.kind==="delete"?"删除对话":"保存名称"}
        danger={projectDialog.kind==="delete"}
        disabled={projectDialog.kind==="rename"&&(!projectName.trim()||projectName.trim()===projectDialog.item.title)}
        onClose={()=>setProjectDialog(undefined)}
        onSubmit={()=>projectDialog.kind==="delete"?deleteProject(projectDialog.item):organizeProject(projectDialog.item,{title:projectName.trim()})}>
        {projectDialog.kind==="delete"
          ? <><p className="actionDialogName">{projectDialog.item.title}</p><p>对话、作品版本和分享链接将一并删除，且无法恢复。</p></>
          : <input autoFocus aria-label="对话名称" value={projectName} maxLength={120} onChange={event=>setProjectName(event.target.value)}/>}
      </ActionDialog>}
    </>
  );
}
