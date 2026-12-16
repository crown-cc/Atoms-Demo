import {
  Check,
  ArrowUpRight,
  Globe2,
  MessageCircleQuestion,
  Image as Photo,
  ChevronRight,
} from "lucide-react";
import type { Project, Asset } from "@atoms/contracts";

type Choice = { picks: string[]; custom: string };
export type Answers = Record<number, Choice>;
export function responseFor(p: Project, answers: Answers, note: string) {
  const fields = p.fields ?? [];
  if (
    note.trim() &&
    !fields.some(
      (_, i) => answers[i]?.picks.length || answers[i]?.custom.trim(),
    )
  )
    return note.trim();
  const lines = fields.map(({ label }, i) => {
    const a = answers[i];
    const val = a
      ? [...a.picks, a.custom.trim()].filter(Boolean).join("、")
      : "";
    return label + " " + (val || "请你推荐");
  });
  return [...lines, note.trim()].filter(Boolean).join("\n") || "按推荐方案继续";
}
export function Clarify({
  project: p,
  answers,
  change,
  submit,
  cancel,
  note,
}: {
  project: Project;
  answers: Answers;
  change: (a: Answers) => void;
  submit: () => void;
  cancel: () => void;
  note: string;
}) {
  const fields = p.fields ?? [];
  const count = fields.filter(
    (_, i) => answers[i]?.picks.length || answers[i]?.custom.trim(),
  ).length;
  return (
    <div className="clarify">
      <div className="eyeline">
        <MessageCircleQuestion size={17} />
        {fields.length ? "已回答 " + count + " / " + fields.length : "等你确认"}
      </div>
      <p>{p.question}</p>
      {fields.map(({ label, options, multiple }, i) => {
        const a = answers[i] ?? { picks: [], custom: "" };
        const set = (value: Choice) => change({ ...answers, [i]: value });
        return (
          <fieldset key={i}>
            <legend>
              {label}
              {multiple && !label.includes("多选") && " · 可多选"}
            </legend>
            <div className="choices">
              {options.map((o) => {
                const selected = a.picks.includes(o);
                return (
                  <button
                    key={o}
                    aria-pressed={selected}
                    onClick={() =>
                      set({
                        custom: multiple ? a.custom : "",
                        picks: selected
                          ? a.picks.filter((x) => x !== o)
                          : multiple
                            ? [...a.picks, o]
                            : [o],
                      })
                    }
                  >
                    {selected && <Check size={14} />}
                    {o}
                  </button>
                );
              })}
            </div>
            <input
              maxLength={180}
              aria-label={label + " 自定义"}
              placeholder={multiple ? "还可以添加其他偏好" : "或填写自己的答案"}
              value={a.custom}
              onChange={(e) =>
                set({
                  custom: e.target.value,
                  picks: multiple ? a.picks : [],
                })
              }
            />
          </fieldset>
        );
      })}
      <div className="choices">
        <button className="primary" onClick={submit}>
          {count && count === fields.length
            ? "确认并继续"
            : count
              ? "其余由你推荐"
              : note.trim()
                ? "提交回答"
                : "按推荐方案继续"}
          <ChevronRight size={15} />
        </button>
        <button onClick={cancel}>取消任务</button>
      </div>
    </div>
  );
}
export function Sources({ assets }: { assets: Asset[] }) {
  return (
    <div className="references">
      {assets.map((a) => (
        <a key={a.id} href={a.url} target="_blank" rel="noreferrer">
          {a.image ? <Photo size={17} /> : <Globe2 size={17} />}
          <div>
            <small>
              {a.image ? "图片" : "网页"} · {a.url.split("/")[2]}
            </small>
            {a.title}
          </div>
          <ArrowUpRight size={15} />
        </a>
      ))}
    </div>
  );
}
export function Trace({ steps }: { steps: string[] }) {
  if (!steps.length) return null;
  return (
    <details className="trace">
      <summary>执行记录 · {steps.length} 项</summary>
      {steps.map((s, i) => (
        <small key={i}>{s}</small>
      ))}
    </details>
  );
}
