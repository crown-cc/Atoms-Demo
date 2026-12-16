import { tool } from "ai";
import { z } from "zod";
import type { Asset, Progress } from "@atoms/contracts";
import { limits } from "../../config/limits.js";
// A generic exact subject check, not a topic whitelist. Provider results are not hard-filtered by this heuristic.
export function matchesSubject(query:string,evidence:string) {
  const subject=query.normalize("NFKC").trim().split(/\s+/)[0]?.toLowerCase();
  return !subject || evidence.normalize("NFKC").toLowerCase().includes(subject);
}
function httpsUrl(raw:unknown):string|undefined {
  if(typeof raw!=="string")return;
  try{const url=new URL(raw);if(url.protocol==="https:"&&!url.username&&!url.password)return url.href;}catch{}
}
export function createResearchTools(assets: Asset[], signal: AbortSignal, step: (s:string)=>void, update?: (patch:Progress)=>void) {
  const policy=limits();
  const cache = new Map<string, Promise<any>>();
  let searched = false, searches = 0, photoNo = 0, webNo = 0;
  const results: Asset[] = [];
  const photoQueries = new Set<string>();
  function nextId(image: boolean) {
    let id: string;
    do {
      id = image ? "img" + ++photoNo : "web" + ++webNo;
    } while (assets.some((a) => a.id === id));
    return id;
  }
  async function queryOne(query:string,image:boolean):Promise<Asset[]|string> {
        if (!image) searched = true;

        try {
          const provider = (process.env.SEARCH_PROVIDER || "bocha").trim().toLowerCase();
          const endpoint = process.env.SEARCH_URL || "https://api.bochaai.com/v1/web-search";
          const key = process.env.SEARCH_API_KEY || process.env.BOCHA_API_KEY;
          if(provider!=="bocha"||!key||!endpoint.startsWith("https://")) {
            step("请检查 SEARCH_PROVIDER、SEARCH_URL 和 SEARCH_API_KEY");
            return "搜索未配置，不得虚构来源或图片";
          }
          let pending=cache.get(query);
          if(!pending){
            if(searches>=policy.maxSearches)return "检索已结束，使用已有结果直接生成页面";
            step((image ? "查找图片 · " : "联网检索 · ") + query);
            searches++;
            pending=(async()=>{
              const res=await fetch(endpoint,{
                redirect:"error",method:"POST",
                signal:AbortSignal.any([signal,AbortSignal.timeout(policy.searchTimeout)]),
                headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},
                body:JSON.stringify({query,count:policy.searchCandidates,summary:true})
              });
              if (!res.ok) {
                const reason = res.status === 429 ? "服务限流" :
                  res.status === 401 || res.status === 403 ? "服务拒绝访问" :
                  "服务返回 HTTP " + res.status;
                return {failure:reason};
              }
              const body=await res.json();
              if(!body.data)return {failure:"服务未返回搜索数据"};
              return body.data;
            })();
            cache.set(query,pending);
          }
          if(image)photoQueries.add(query);
          const data=await pending;
          if (data.failure) return "检索失败 · " + data.failure;
          const list: Asset[] = [];
          for (const x of data[image ? "images" : "webPages"]?.value || []) {
            const url=httpsUrl(image?x.hostPageUrl:x.url);
            const imageUrl=image?httpsUrl(x.contentUrl):undefined;
            if(!url || (image&&!imageUrl))continue;
            if (
              image &&
              (/-sign\.|[?&](?:expires|signature)=/i.test(x.contentUrl) ||
                list.some((a) => a.image === imageUrl))
            )
              continue;
            const page = image
              ? data.webPages?.value?.find(
                  (item: { url: string }) => item.url === url,
                )
              : undefined;
            if (!image && list.some((a) => a.url === url)) continue;
            const a = {
              id: nextId(image),
              url,
              title: x.name || page?.name || query,
              image: imageUrl,
              summary: String(
                x.summary || x.snippet || page?.snippet || "",
              ).slice(0, 300),
            };
            list.push(a);
            assets.push(a);
            if (list.length >= policy.searchResults) break;
          }
          results.push(...list);
          update?.({ results: results.slice() });
          step("找到 " + list.length + " 条结果");
          return list.map(({ image, id, title, summary, url }) => ({id,title,summary,url,image}));
        } catch (error) {
          step("博查不可用，未核实资料");
          const timeout = error instanceof Error && error.name === "TimeoutError";
          return timeout ? "检索失败 · 服务响应超时" : "检索失败 · 无法读取服务响应";
        }
  }
  function search(image:boolean) {
    return tool({
      description:(image?"查找实景照片":"联网核对事实")+"。多个互不依赖的查询可合并一次调用；每个查询独立计入现有搜索预算。",
      inputSchema:z.object({query:z.string().min(1).max(160),additionalQueries:z.array(z.string().min(1).max(160)).max(19).optional()}),
      execute:async({query,additionalQueries})=>{
        const queries=[...new Set([query,...(additionalQueries??[])].map(q=>q.trim()).filter(Boolean))];
        // Bocha returns both channels in one response. When the network budget
        // is spent, surface unused photos from this run with their original context.
        const cachedOnly=image && searches>=policy.maxSearches && !queries.some(q=>cache.has(q));
        const selected=cachedOnly?[...cache.keys()].filter(q=>!photoQueries.has(q)):queries;
        if(!selected.length)return "检索已结束，使用已有结果直接生成页面";
        if(cachedOnly)step("从本轮已有检索结果提取图片候选，请核对相关性");
        const groups=await Promise.all(selected.map(q=>queryOne(q,image)));
        const found=groups.flatMap(g=>Array.isArray(g)?g:[]);
        if(!found.length&&groups.some(g=>typeof g==="string"))return [...new Set(groups.filter(g=>typeof g==="string"))].join("；");
        // Keep source ids and URLs, and avoid duplicate sources within the batch.
        const unique=found.filter((a,i)=>found.findIndex(b=>image?b.image===a.image:b.url===a.url)===i);
        return cachedOnly?unique.map(item=>({...item,origin:"来自本轮已检索资料，未执行新查询，请核对相关性"})):unique;
      }
    });
  }

  return { searchWeb: search(false), searchImages: search(true),
    get hasCachedPhotosToInspect(){return cache.size>photoQueries.size}, get searched(){return searched}, get searches(){return searches} };
}
