import type { Project } from "@atoms/contracts";
export function contextFor(p: Project, base?: Project["candidate"]) {
  const messages = p.history.map(({role,text})=>({role,text}));
  const history = messages.slice(-6);
  const initial = messages
    .slice(0, -6)
    .filter((m) => m.role === "user")
    .slice(0, 3);
  return {
    initial,
    history,
    plan: p.plan,
    current: base && {
      html: base.html,
      summary: base.summary,
      format:base.format,
      assets: base.assets.map(({ id, title, image }) => ({
        id,
        title,
        type: image ? "photo" : "web",
      })),
    },
  };
}
