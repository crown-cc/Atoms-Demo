"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import type { Version } from "@atoms/contracts";
import { SourceView } from "../../source-view";
import { Preview } from "../../preview";

export default function SharedApplication() {
  const { slug } = useParams<{ slug: string }>();
  const [result, setResult] = useState<{
    version: number;
    artifact: Version;
  }>();
  const [source, setSource] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/publications/" + encodeURIComponent(slug), {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setResult)
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [slug]);
  return (
    <div
      style={{
        height: "100dvh",
        display: "flex",
        flexDirection: "column",
        position: "relative",
        background: "white",
      }}
    >
      {result?.artifact.files?.length ? (
        <div className="publicSourceBar">
          <button aria-pressed={!source} onClick={() => setSource(false)}>
            运行应用
          </button>
          <button aria-pressed={source} onClick={() => setSource(true)}>
            工程源码
          </button>
          <small>v{result.version}</small>
        </div>
      ) : null}
      {result ? (
        <>
          <div className="view" hidden={source}>
            <Preview
              v={result.artifact}
              id={"public:" + slug}
              readonly={false}
            />
          </div>
          {source && result.artifact.files && (
            <SourceView
              files={result.artifact.files}
              html={result.artifact.html}
              download={"/api/publications/" + slug + "/project.zip"}
            />
          )}
        </>
      ) : (
        <div className="workspaceEmpty" role="status">
          {error ? "应用不存在或暂时不可访问" : "正在加载应用…"}
        </div>
      )}
    </div>
  );
}
