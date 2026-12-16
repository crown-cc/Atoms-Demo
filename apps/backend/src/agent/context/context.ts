import type { Project } from "@atoms/contracts";
export function contextFor(p: Project, base?: Project["candidate"]) {
  const history = p.history.slice(-6);
  const initial = p.history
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
      assets: base.assets.map(({ id, title, image }) => ({
        id,
        title,
        type: image ? "photo" : "web",
      })),
    },
  };
}
