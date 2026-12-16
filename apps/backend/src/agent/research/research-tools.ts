import { tool } from "ai";
import { z } from "zod";
import type { Asset, Progress } from "@atoms/contracts";
// Require evidence for the search subject, not just dates or generic terms.
export function matchesSubject(query: string, evidence: string) {
  const subject = query
    .toLowerCase()
    .match(/[a-z]{3,}|[\p{Script=Han}]{2,}/gu)
    ?.find(
      (t) =>
        ![
          "中国",
          "日本",
          "旅游",
          "攻略",
          "冬季",
          "官方",
          "交通",
          "天气",
          "最新",
          "travel",
          "the",
        ].includes(t),
    );
  if (!subject) return true;
  const body = evidence.toLowerCase();
  if (body.includes(subject)) return true;
  if (!/^[\p{Script=Han}]+$/u.test(subject)) return false;
  return (
    body.includes(subject.slice(0, 2)) ||
    (subject.length >= 4 && body.includes(subject.slice(2, 4)))
  );
}

export function createResearchTools(assets: Asset[], signal: AbortSignal, step: (s:string)=>void, update?: (patch:Progress)=>void) {
  const cache = new Map<string, any>();
  let searched = false, searches = 0, photoNo = 0, webNo = 0;
  const results: Asset[] = [];
  function nextId(image: boolean) {
    let id: string;
    do {
      id = image ? "img" + ++photoNo : "web" + ++webNo;
    } while (assets.some((a) => a.id === id));
    return id;
  }
  function search(image: boolean) {
    return tool({
      description: image ? "查找实景照片" : "联网核对事实",
      inputSchema: z.object({ query: z.string().min(1).max(160) }),
      execute: async ({ query }) => {
        if (!image) searched = true;
        step((image ? "查找图片 · " : "联网检索 · ") + query);
        try {
          const provider = (process.env.SEARCH_PROVIDER || "bocha")
            .trim()
            .toLowerCase();
          const endpoint =
            process.env.SEARCH_URL || "https://api.bocha.cn/v1/web-search";
          const key = process.env.SEARCH_API_KEY || process.env.BOCHA_API_KEY;
          if (
            provider !== "bocha" ||
            !key ||
            !endpoint.startsWith("https://")
          ) {
            step("请检查 SEARCH_PROVIDER、SEARCH_URL 和 SEARCH_API_KEY");
            return "搜索未配置，不得虚构来源或图片";
          }
          let data = cache.get(query);
          if (!data) {
            if (++searches > 4) return "检索已结束，使用已有结果直接生成页面";
            const res = await fetch(endpoint, {
              redirect: "error",
              method: "POST",
              signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]),
              headers: {
                Authorization: "Bearer " + key,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                query,
                count: 20,
                summary: true,
              }),
            });
            data = (await res.json()).data;
            if (!res.ok || !data) throw Error();
            cache.set(query, data);
          }
          const list: Asset[] = [];
          for (const x of data[image ? "images" : "webPages"]?.value || []) {
            const url = image ? x.hostPageUrl : x.url;
            if (
              !/^https:\/\//.test(url) ||
              (image && !/^https:\/\//.test(x.contentUrl))
            )
              continue;
            if (
              image &&
              (/-sign\.|[?&](?:expires|signature)=/i.test(x.contentUrl) ||
                list.some((a) => a.image === x.contentUrl))
            )
              continue;
            const page = image
              ? data.webPages?.value?.find(
                  (item: { url: string }) => item.url === url,
                )
              : undefined;
            if (
              image &&
              /\.(docx?|pdf|pptx?)\b|延保|广告位|促销|优惠券|banner[_-]|camera sale/i.test(
                [x.name, page?.name, x.contentUrl].join(" "),
              )
            )
              continue;
            const evidence = [
              x.name,
              x.summary,
              x.snippet,
              page?.name,
              page?.snippet,
            ]
              .filter(Boolean)
              .join(" ");
            if (evidence && !matchesSubject(query, evidence)) continue;
            if (!image && list.some((a) => a.url === url)) continue;
            const a = {
              id: nextId(image),
              url,
              title: x.name || page?.name || query,
              image: image ? x.contentUrl : undefined,
              summary: String(
                x.summary || x.snippet || page?.snippet || "",
              ).slice(0, 300),
            };
            list.push(a);
            assets.push(a);
            if (list.length >= 5) break;
          }
          results.push(...list);
          update?.({ results: results.slice() });
          step("找到 " + list.length + " 条结果");
          return list.map(({ image, id, title, summary }) => ({
            id,
            title,
            summary,
          }));
        } catch {
          step("博查不可用，未核实资料");
          return "检索失败，不得虚构来源或图片";
        }
      },
    });
  }

  return { searchWeb: search(false), searchImages: search(true),
    get searched(){return searched}, get searches(){return searches} };
}
