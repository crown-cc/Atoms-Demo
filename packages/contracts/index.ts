export type Asset = {
  id: string;
  title: string;
  url: string;
  image?: string;
  summary?: string;
};
export type Field = { label: string; options: string[] };
export type Progress = { draft?: string; summary?: string; results?: Asset[] };
export type Version = {
  parent?: number;
  steps?: string[];
  html: string;
  assets: Asset[];
  summary: string;
};
export type Model = "deepseek-flash" | "deepseek-v4-pro";
export type Effort = "off" | "low" | "high" | "max";
export type Project = {
  model?: Model;
  effort?: Effort;
  id: string;
  title: string;
  history: { role: string; text: string }[];
  versions: Version[];
  question?: string;
  fields?: Field[];
  baseIndex?: number;
  progress?: Progress;
  repaired?: boolean;
  candidate?: Version;
  status: string;
  run?: string;
  steps: string[];
};
