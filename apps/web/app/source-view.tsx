"use client";

import { useEffect, useState } from "react";
import { Download, FileCode2 } from "lucide-react";

export function SourceView({
  html,
  download,
}: {
  html: string;
  download: string;
}) {
  const [result, setResult] = useState<{
    input: string;
    text: string;
    highlighted?: string;
    formatted: boolean;
  }>();
  const current = result?.input === html ? result : undefined;

  useEffect(() => {
    let disposed = false;
    async function prepare() {
      let text = html;
      let formatted = false;
      try {
        const [prettier, markup, css, babel, estree] = await Promise.all([
          import("prettier/standalone"),
          import("prettier/plugins/html"),
          import("prettier/plugins/postcss"),
          import("prettier/plugins/babel"),
          import("prettier/plugins/estree"),
        ]);
        text = await prettier.format(html, {
          parser: "html",
          plugins: [markup.default, css.default, babel.default, estree.default],
        });
        formatted = true;
      } catch {
        // Keep the original source available if the formatter cannot parse it.
      }
      let highlighted: string | undefined;
      try {
        const [core, xml, css, js] = await Promise.all([
          import("highlight.js/lib/core"),
          import("highlight.js/lib/languages/xml"),
          import("highlight.js/lib/languages/css"),
          import("highlight.js/lib/languages/javascript"),
        ]);
        const highlighter = core.default.newInstance();
        highlighter.registerLanguage("xml", xml.default);
        highlighter.registerLanguage("css", css.default);
        highlighter.registerLanguage("javascript", js.default);
        // highlight.js escapes source text before adding token spans.
        highlighted = highlighter.highlight(text, { language: "xml" }).value;
      } catch {}
      if (!disposed) setResult({ input: html, text, highlighted, formatted });
    }
    void prepare();
    return () => {
      disposed = true;
    };
  }, [html]);

  const text = current?.text ?? html;
  const lineCount = text.replace(/\n$/, "").split("\n").length;
  return (
    <>
      <div className="sourceToolbar">
        <span>
          <FileCode2 size={16} /> index.html
        </span>
        <small>
          {current
            ? (current.formatted ? "已格式化" : "原始格式") +
              " · " +
              lineCount +
              " 行"
            : "正在格式化…"}
        </small>
        <a download href={download}>
          <Download size={15} /> 下载源码
        </a>
      </div>
      <div className="sourceEditor" tabIndex={0} aria-label="HTML 源码">
        <div className="sourceGutter" aria-hidden="true">
          {Array.from({ length: lineCount }, (_, i) => i + 1).join("\n")}
        </div>
        <pre>
          {current?.highlighted !== undefined ? (
            <code dangerouslySetInnerHTML={{ __html: current.highlighted }} />
          ) : (
            <code>{text}</code>
          )}
        </pre>
      </div>
    </>
  );
}
