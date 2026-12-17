import { build, type Loader } from "esbuild";
import { createRequire } from "node:module";
import { posix } from "node:path";
import { parse, type DefaultTreeAdapterMap } from "parse5";
import type { Version } from "@atoms/contracts";
import { checkEnvelope } from "../agent/qa/validation.js";

const require = createRequire(import.meta.url);
type Files = NonNullable<Version["files"]>;
const extensions = [".tsx", ".ts", ".jsx", ".js", ".json", ".css"];
const packages = new Set([
  "react",
  "react-dom",
  "react-dom/client",
  "react/jsx-runtime",
]);

export function isReactProject(files: Files) {
  return files.some((file) => /\.[jt]sx$/.test(file.path));
}

export function viteScaffold() {
  return {
    "package.json": JSON.stringify(
      {
        name: "forma-app",
        private: true,
        type: "module",
        scripts: { dev: "vite", build: "vite build", preview: "vite preview" },
        dependencies: {
          react: require("react/package.json").version,
          "react-dom": require("react-dom/package.json").version,
        },
        devDependencies: { vite: require("vite/package.json").version },
      },
      null,
      2,
    ),
    "vite.config.js":
      'export default { base: "./", esbuild: { jsx: "automatic" } };\n',
  };
}

function moduleEntry(html: string) {
  checkEnvelope(html);
  const entries: { path: string; start: number; end: number }[] = [];
  function visit(node: DefaultTreeAdapterMap["node"]) {
    if ("tagName" in node && node.tagName === "script") {
      const attrs = new Map(node.attrs.map((a) => [a.name, a.value]));
      const loc = node.sourceCodeLocation;
      if (attrs.get("type") === "module" && attrs.has("src") && loc?.endTag)
        entries.push({
          path: attrs.get("src")!.replace(/^\.?\//, ""),
          start: loc.startOffset,
          end: loc.endOffset,
        });
    }
    if ("childNodes" in node) node.childNodes.forEach(visit);
  }
  visit(parse(html, { sourceCodeLocationInfo: true }));
  if (entries.length !== 1)
    throw Error(
      'React 工程需要一个 <script type="module" src="/src/main.jsx"></script> 入口',
    );
  return entries[0];
}

export async function compileReact(files: Files) {
  const sources = new Map<string, string>();
  const names = new Set<string>();
  for (const { path, content } of files) {
    if (
      path !== "index.html" &&
      !/^src\/(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*\.(?:[jt]sx?|css|json)$/.test(
        path,
      )
    )
      throw Error("React 工程仅允许 index.html 和 src/ 下的源码文件：" + path);
    if (names.has(path.toLowerCase())) throw Error("重复路径 " + path);
    names.add(path.toLowerCase());
    sources.set(path, content);
  }
  const html = sources.get("index.html") ?? "";
  const entry = moduleEntry(html);
  if (!sources.has(entry.path) || !/\.[jt]sx?$/.test(entry.path))
    throw Error("缺少 React 入口 " + entry.path);
  // User modules never fall through to esbuild's filesystem resolver.
  const result = await build({
    entryPoints: [entry.path],
    bundle: true,
    write: false,
    outdir: "out",
    format: "iife",
    platform: "browser",
    target: "es2020",
    minify: true,
    legalComments: "none",
    logLevel: "silent",
    jsx: "automatic",
    define: {
      "process.env.NODE_ENV": '"production"',
      "import.meta.env.PROD": "true",
      "import.meta.env.DEV": "false",
    },
    plugins: [
      {
        name: "project",
        setup(builder) {
          builder.onResolve({ filter: /.*/ }, (args) => {
            if (args.kind === "entry-point")
              return { path: entry.path, namespace: "project" };
            if (args.namespace !== "project") return;
            if (packages.has(args.path))
              return { path: require.resolve(args.path) };
            if (args.kind === "url-token" && args.path.startsWith("data:"))
              return { path: args.path, external: true };
            if (!/^\.{1,2}\//.test(args.path))
              throw Error("仅支持相对路径和 React 运行库：" + args.path);
            const base = posix.join(posix.dirname(args.importer), args.path);
            const path = [
              base,
              ...extensions.map((ext) => base + ext),
              ...extensions.map((ext) => base + "/index" + ext),
            ].find((key) => key.startsWith("src/") && sources.has(key));
            if (!path) throw Error(args.importer + " 找不到 " + args.path);
            return { path, namespace: "project" };
          });
          builder.onLoad(
            { filter: /.*/, namespace: "project" },
            ({ path }) => ({
              contents: sources.get(path)!,
              loader: posix.extname(path).slice(1) as Loader,
            }),
          );
        },
      },
    ],
  });
  const js = result.outputFiles.find((file) => file.path.endsWith(".js"))!.text;
  const css =
    result.outputFiles.find((file) => file.path.endsWith(".css"))?.text ?? "";
  if (/<\/style/i.test(css) || /<\/script/i.test(js))
    throw Error("无法安全嵌入编译结果");
  const markup = html.slice(0, entry.start) + html.slice(entry.end);
  const doc = parse(markup, { sourceCodeLocationInfo: true });
  const root = doc.childNodes.find((node) => node.nodeName === "html");
  if (!root || !("childNodes" in root)) throw Error("缺少 HTML 根元素");
  const body = root.childNodes.find((node) => node.nodeName === "body");
  if (!body || !("tagName" in body) || !body.sourceCodeLocation?.endTag)
    throw Error("React 入口需要完整 body");
  const offset = body.sourceCodeLocation.endTag.startOffset;
  return (
    markup.slice(0, offset) +
    "<style>" +
    css +
    "</style><script>" +
    js +
    "</script>" +
    markup.slice(offset)
  );
}
