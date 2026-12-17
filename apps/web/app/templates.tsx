import {
  Globe,
  PanelsTopLeft,
  Presentation,
  Gamepad2,
  Table2,
} from "lucide-react";
import { useState, useEffect } from "react";
import type { Preset, Task, DeckTheme } from "@atoms/contracts";
const icons = {
  research: Globe,
  document: Table2,
  slides: Presentation,
  web: PanelsTopLeft,
  game: Gamepad2,
};
export function Templates({
  text,
  input,
  focus,
  task,
  select,
}: {
  text: string;
  input: (s: string) => void;
  focus: () => void;
  task?: Task;
  select: (t?: Task) => void;
}) {
  const [modes, setModes] = useState<Preset[]>([]);
  const [error, fail] = useState(false);
  const [last, track] = useState("");
  const [original, remember] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/presets", { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => {
        if (!Array.isArray(data)) throw Error();
        setModes(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, []);
  function choose(mode: Preset) {
    const same = mode.id === task?.id;
    const untouched = text === last;
    const base = untouched ? original : text;
    const next = same || base.trim() ? base : (mode.examples[0] ?? "");
    remember(base);
    track(next);
    input(next);
    select(same ? undefined : { id: mode.id, name: mode.name });
    focus();
  }
  return (
    <section className="presets" aria-label="推荐任务">
      {error && <small>暂时无法加载分类，可以直接输入需求</small>}
      {modes.map((m) => {
        const Icon = icons[m.id];
        return (
          <button
            key={m.id}
            aria-pressed={task?.id === m.id}
            title={task?.id === m.id ? "取消选择" : m.name}
            onClick={() => choose(m)}
          >
            <Icon size={17} />
            {m.name}
          </button>
        );
      })}
      {task?.id==="slides"&&<div className="deckThemePicker" style={{width:"100%",display:"flex",flexWrap:"wrap",gap:6,justifyContent:"center",marginTop:8}} aria-label="幻灯片主题">
       {([{id:undefined,label:"AI 自动选择",color:"transparent"},{id:"business",label:"商务简约",color:"#235F9B"},{id:"dark",label:"科技深色",color:"#111C2C"},{id:"editorial",label:"杂志风格",color:"#9A5033"},{id:"minimal",label:"现代极简",color:"#505C68"},{id:"creative",label:"活力创意",color:"#7446B2"},{id:"academic",label:"学术报告",color:"#306C54"}] as {id?:DeckTheme;label:string;color:string}[]).map(theme=><button key={theme.label} type="button" aria-pressed={task.deckTheme===theme.id} onClick={()=>select({...task,deckTheme:theme.id})}><span aria-hidden="true" style={{width:12,height:12,borderRadius:3,background:theme.color,border:"1px solid currentColor"}}/>{theme.label}</button>)}
      </div>}
    </section>
  );
}
