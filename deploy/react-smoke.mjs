import { compileReact } from "./dist/artifact/react-project.js";

const html = await compileReact([
  { path: "index.html", content: '<!doctype html><html><head><title>Smoke</title></head><body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body></html>' },
  { path: "src/main.jsx", content: 'import {createRoot} from "react-dom/client"; import "./style.css"; createRoot(document.getElementById("root")).render(<main>React ready</main>);' },
  { path: "src/style.css", content: 'main { color: navy; }' },
]);
if (!html.includes("React ready") || !html.includes("navy")) {
  throw new Error("Target-platform React compilation failed");
}
console.log("Target-platform React compilation passed");
