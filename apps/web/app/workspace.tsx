import { useEffect, useRef, useState } from "react";
import {
  Check,
  ArrowUpRight,
  FileCode2,
  Globe2,
  LoaderCircle,
  MessageCircleQuestion,
  Image as Photo,
  ChevronRight,
  Layers3,
  RotateCcw,
} from "lucide-react";
import type { Project, Asset } from "@atoms/contracts";

export function Clarify({
  project: p,
  submit,
  cancel,
  note,
}: {
  project: Project;
  submit: (value: string) => void;
  cancel: () => void;
  note: string;
}) {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const fields = p.fields ?? [];
  const set = (i: number, v: string) => setAnswers((a) => ({ ...a, [i]: v }));
  const complete =
    fields.length > 0 && fields.every((_, i) => answers[i]?.trim());
  return (
    <div className="clarify">
      <div className="eyeline">
        <MessageCircleQuestion size={17} />
        等你确认
      </div>
      <p>{p.question}</p>
      {fields.map(({ label, options }, i) => (
        <fieldset key={i}>
          <legend>{label}</legend>
          <div className="choices">
            {options.map((o, j) => (
              <button
                key={j}
                aria-pressed={answers[i] === o}
                onClick={() => set(i, answers[i] === o ? "" : o)}
              >
                {answers[i] === o && <Check size={14} />}
                {o}
              </button>
            ))}
          </div>
          <input
            maxLength={180}
            aria-label={label + " 自定义"}
            placeholder="或填写自己的答案"
            value={options.includes(answers[i]) ? "" : answers[i] || ""}
            onChange={(e) => set(i, e.target.value)}
          />
        </fieldset>
      ))}
      <div className="choices">
        <button
          className="primary"
          onClick={() =>
            submit(
              [
                ...fields.map(
                  (f, i) => f.label + " " + (answers[i]?.trim() || "请你推荐"),
                ),
                !fields.length ? "按推荐方案继续" : "",
                note.trim(),
              ]
                .filter(Boolean)
                .join("\n"),
            )
          }
        >
          {complete
            ? "确认并继续"
            : Object.values(answers).some(Boolean)
              ? "其余由你推荐"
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
export function Draft({ code }: { code: string }) {
  const ref = useRef<HTMLPreElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    if (follow.current && ref.current)
      ref.current.scrollTop = ref.current.scrollHeight;
  }, [code]);
  return (
    <pre
      className="draft"
      ref={ref}
      onScroll={(e) => {
        const el = e.currentTarget;
        follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
      }}
    >
      {code || "等待生成 HTML…"}
    </pre>
  );
}
export function Workspace({ p, retry }: { p: Project; retry: () => void }) {
  const results = p.progress?.results ?? [],
    code = p.progress?.draft || "";
  const ask = !!p.question,
    preview = !!p.candidate,
    working = p.status === "running" || preview;
  const current = preview
    ? "正在检查预览"
    : ask
      ? "确认创作需求"
      : !working
        ? p.status
        : code
          ? "正在编写网页"
          : p.steps.at(-1) || "正在理解需求";
  const requests = p.history.filter((m) => m.role === "user");
  const headings = Array.from(
    code.matchAll(/<h[1-3]\b[^>]*>([^<]{1,80})<\/h[1-3]>/gi),
    (m) => m[1],
  ).slice(0, 6);
  return (
    <div className="studio">
      <div className="paper">
        <div className="eyeline">
          {working ? (
            <LoaderCircle className="spinner" size={17} />
          ) : ask ? (
            <MessageCircleQuestion size={17} />
          ) : (
            <Layers3 size={17} />
          )}{" "}
          {working ? "实时进度" : ask ? "需要你的选择" : "本轮已结束"}
        </div>
        <h2>{current}</h2>
        {ask ? (
          <p>
            选择适合你的选项，或者在对话中直接补充。未确定的部分可以交给我推荐。
          </p>
        ) : null}
        {!working && !ask && (
          <button className="primary" onClick={retry}>
            <RotateCcw size={15} />
            重新生成
          </button>
        )}
        <div className="brief">
          <small>创作需求</small>
          {requests.slice(-3).map((m, i) => (
            <p key={i}>{m.text}</p>
          ))}
        </div>
        {ask &&
          p.fields?.map((f, i) => (
            <div className="pending" key={i}>
              <span>{i + 1}</span>
              {f.label}
            </div>
          ))}
        {p.progress?.summary && <p>{p.progress.summary}</p>}
        {code && (
          <>
            <div className="eyeline">
              <FileCode2 size={16} />
              index.html · {code.length.toLocaleString()} 字符
            </div>
            {headings.length > 0 && (
              <div className="outline">
                {headings.map((h, i) => (
                  <div key={i}>{h}</div>
                ))}
              </div>
            )}
            <Draft code={code} />
          </>
        )}
        {!!results.length && (
          <>
            <small>检索候选 · {results.length} 条，最终引用以作品为准</small>
            <Sources assets={results} />
          </>
        )}
        {!code && !ask && working && !results.length && (
          <div className="skeleton" aria-hidden>
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
    </div>
  );
}
