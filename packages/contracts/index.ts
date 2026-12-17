export type Task = {
  id: "web" | "game" | "slides" | "document" | "research";
  name: string;
  deckTheme?:import("./deck.js").DeckTheme;
};
export type Preset = Task & {
  examples: string[];
};
export type Asset = {
  id: string;
  title: string;
  url: string;
  image?: string;
  summary?: string;
};
export type Field = { label: string; options: string[]; multiple?: boolean };
export type ActivityStatus = "running" | "completed" | "failed";
export type Activity = {
  id: string; role: "product" | "engineer" | "runtime"; tool: string;
  status: ActivityStatus; startedAt: string; durationMs?: number;
  input?: unknown; result?: unknown; summary?: string;
  reasoningText?: string;
};
export type Progress = { workspace?: {files:NonNullable<Version["files"]>; activePath?:string; writing?: {path:string;content:string}}; draft?: string; summary?: string; results?: Asset[] };
export type ArtifactFormat = "html" | "pptx" | "docx";
export type {DeckSpec,DeckSlide,DeckTheme} from "./deck.js";
import type {DeckSpec} from "./deck.js";
export type Version = {
  deck?:DeckSpec;
  files?: {path:string;content:string}[];
  format?: ArtifactFormat;
  filename?: string;
  createdAt?: string;
  csv?: string;
  parent?: number;
  steps?: string[];
  html: string;
  assets: Asset[];
  summary: string;
};
export type Model = "deepseek-flash" | "deepseek-v4-pro";
export type Effort = "off" | "low" | "high" | "max";
export type ProductPlan = { goal:string; features:string[]; design:string; acceptance:string[] };
export type FailedDraft = { version:Version; issue:string; failedAt:string };
export type AttachmentRef = {id:string;name:string;mime:string;size:number};
export type MessageAttachment = AttachmentRef | {name:string;content:string};
export type Project = {
  plan?: ProductPlan;
  pinned?: boolean;
  task?: Task;
  model?: Model;
  effort?: Effort;
  id: string;
  title: string;
  history: { role: string; text: string; attachments?: MessageAttachment[]; activity?: Activity[]; version?: number }[];
  activity?: Activity[];
  versions: Version[];
  question?: string;
  fields?: Field[];
  baseIndex?: number;
  progress?: Progress;
  repaired?: boolean;
  candidate?: Version;
  failedDraft?: FailedDraft;
  status: string;
  run?: string;
  steps: string[];
};
