# Forma · Atoms Demo

使用 Next.js 工作台、NestJS API 和 PostgreSQL 持久化项目。工作台通过 SSE 接收 Agent 步骤，预览在受限 iframe 运行。生成应用需要配置 DeepSeek，检索能力需要相应服务配置。

## 本地开发

使用 Node 22.14.0、pnpm 10.15.0 和独立 PostgreSQL 数据库。

1. 在根目录执行 `pnpm install`。首次安装用 `createdb atoms_demo_local` 建库。
2. 若尚未配置，将 apps/backend/.env.example 复制为同目录的 .env。按实际环境设置 DATABASE_URL、DEEPSEEK_API_KEY（需要联网搜索时再配置 SEARCH_API_KEY），密钥仅留在后端。默认使用 deepseek-flash。
3. 执行 `pnpm --filter @atoms/backend migration:run`，再执行 `pnpm dev`。浏览器打开 http://localhost:4000 ，本地 API 端口 3090。
4. 从任务清单开始，生成后新增任务，刷新，再要求增加筛选。旅行攻略可测试澄清和检索。

## 验证

- `pnpm type-check`、`pnpm build`
- `pnpm --filter @atoms/backend exec tsx --test test/agent.test.ts` 使用模拟响应。
- 先构建并迁移专用测试库，再在 apps/backend 下设置测试 DATABASE_URL 并执行 `node test/flow.mjs`。它会启动临时模拟模型和 API，向测试库写入匿名项目。

## 共享主机部署

当前入口为 https://atoms-demo.odddh.xin 。使用 .nvmrc 对应的 Node、pnpm、Docker 和本机 SSH 凭据。deploy/.env.production 仅配置 SERVER_HOST，apps/backend/.env 只上传 DeepSeek 和博查相关变量，两个文件均不提交。服务器 /opt/atoms-demo 单独保存数据库密码及 backend.env，勿丢失或覆盖。

- `pnpm server:deploy` 本机构建并通过 SSH 上传 amd64 镜像，执行迁移，启动并绑定域名。
- `pnpm server:status` 查看四个容器。通过 `curl -fsS https://atoms-demo.odddh.xin/api/health` 检查数据库连接。
- `pnpm server:down` 取消域名路由，移除专用入口网络、应用容器和项目网络。保留 atoms-demo_data、服务器配置、镜像和 DNS 记录。长期下线后可另行删除 DNS 记录。
- `pnpm server:up` 使用原镜像和数据重启。域名须仍解析到本机。
- `pnpm server:route` 恢复入口。Pinly 重新发布可能覆盖服务器 Caddyfile 或重建网关，届时重新执行此命令。

仅两个网关加入 atoms-demo-edge，应用与数据库保持独立。deploy/route.sh 加锁、校验并热加载共享 Caddy 配置，仅管理带 atoms-demo 标记的区块。如果网关内外的其他配置不一致会中止。公开演示没有登录门槛，外部用户生成内容会消耗模型和检索额度。

## 独立主机部署

使用独立主机与已解析域名。将服务端密钥和独立的 PostgreSQL 连接写入服务器 apps/backend/.env，保持 PORT=3090。根目录执行以下命令，先替换示例域名。

```sh
export DOMAIN=demo.example.com
docker compose -f deploy/compose.yml build
docker compose -f deploy/compose.yml run --rm api node dist/migrate.js
docker compose -f deploy/compose.yml up -d
```

上线前验证 HTTPS、/api/health、费用上限及匿名用户隔离。当前以单实例运行，任务和历史版本存为每项目一条 JSONB 快照，应用数据保存在浏览器。长历史会增加传输成本。尚无分布式限流、后台续跑、自动回滚和独立预览域。设计与测试案例见 [开发说明](docs/Atoms-Demo-技术设计.md)。

### 生成技能和自动修复

后端在 `apps/backend/src/skills/index.ts` 注册技能。页面生成和修改时，`skillsFor` 注入通用 UI 基线，`loadSkill` 根据 Agent 实际选择读取专业指南；通用产物校验独立执行，不受可选技能选择影响。部署时保留与 dist 同级的 skills 目录。

UI 规则在 `apps/backend/skills/ui/SKILL.md`。配色摘自 [UI UX Pro Max colors.csv](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/src/ui-ux-pro-max/data/colors.csv) 第 1、16、33、37 号方案，保留同目录 MIT LICENSE。运行时仅读本地数据，没有下载或执行第三方脚本。用户指定的设计优先。

静态检查失败最多回传两次，在单轮八步限制内重新生成。浏览器检查脚本初始化和检索图片加载，失败时把草稿与错误类别交回 Agent，最多追加一次修复。再次失败不发布，不增加虚假用户消息。图片内容匹配依赖搜索元数据，无法保证识别图片内的广告。

### 分类如何影响 Agent

首页显示五个快捷入口。点击填入示例，再点切换示例，输入过的自定义内容会保留。也可直接输入需求。创建项目时由后端从 `GET /api/presets` 使用的目录解析分类，保存到项目。后续回答和修改沿用该分类。历史项目未选择分类时使用通用流程。

复杂初始需求可由 Product Agent 制定计划，Engineer Agent 通过统一工具注册和预算策略完成生成。`apps/backend/src/tasks.ts` 定义分类交付要求与格式校验。UI Skill 负责视觉和通用检查。用户无需提前配置所有参数。缺少关键条件时，askUser 暂停本轮，保存问题，用户可点选、多选或手填。未提交的回答只在当前标签页暂存。

| 类型 | 执行与交付 |
| --- | --- |
| 深度调研 | 按需澄清或检索。检查引用编号，内容是否支持结论仍需核实。 |
| 文档表格 | 生成可打印 HTML 与静态表格，检查列数并导出 CSV。 |
| 幻灯片 | 通过结构化 deck 共享预览和可编辑 PPTX 的坐标、字号、换行和嵌入图片。历史 HTML 版本继续使用兼容导出。 |
| 交互网页 | 使用通用网页工具，保留版本和预览状态。 |
| 小游戏 | 按需检索，检查交互脚本。具体玩法仍需试玩验收。 |

校验失败时把具体原因交回模型修正。生成中展示结构化工具事件，校验通过后才进入隔离预览。工具调用记录与最终来源分开展示，避免把检索候选当成实际引用。

## Workspace refactor (2026-12-16)

New web apps default to Vite + React. The sandbox uses an in-memory esbuild bundle of JSX/TSX, local modules, plain CSS and JSON. The downloaded ZIP includes the Vite configuration and package manifest. Run pnpm install and pnpm dev in the extracted directory, or pnpm build for production. Classic HTML/CSS/JS projects remain supported. The desktop workspace remains visible throughout clarification, generation and failed edits; files are deliverables rather than a source editor. The user explicitly publishes an approved version to a stable public `/s/:slug` URL. The public route reads a version snapshot. By default it exposes the runnable bundle only. Owners can explicitly include source browsing and ZIP download for that version. Updating the link changes access for everyone who has it. The visitor page uses the published bundle and executes it in the existing opaque-origin iframe sandbox; visitor state is local and isolated from the owner's preview. Run the database migrations before using publication. HTML exports include a standalone appState bridge and image mapping.

Backend entrypoint now bootstraps AppModule; project access, run lifecycle, publication, and the artifact builder are separate modules. The agent orchestrator routes complex initial tasks through a distinct Product Agent (structured plan or clarification), then an Engineer tool loop with research tools, design skills, deterministic QA validation, and bounded repair. Simple edits skip planning and can use exact-match patches. QA is currently static and startup validation, not a claim of full automated functional browser tests. No virtual project filesystem, terminal or arbitrary dependency installation is introduced.

Use `pnpm test` for backend regression cases. `test/flow.mjs` additionally checks public snapshot access, ownership, updating the stable URL, and revocation. Publication must be migrated and deployed before links work online.

The public demo keeps a single-process concurrency guard (default 4; `MAX_ACTIVE_RUNS`). An optional global `MAX_DAILY_RUNS` is disabled when unset; there is no per-session daily quota. Counters reset on restart and are not billing-grade.

### Configurable runtime and execution details
- Agent tool activity is emitted from the actual SDK stream and archived in assistant messages. The UI shows tool inputs, sanitized outputs, duration and status, not hidden chain-of-thought or raw HTML.
- Search and skill selection no longer filter by hard-coded demo subject words. Presets remain optional examples and output-format hints; tools are available based on runtime budget.
- Artifact names are derived from generated HTML titles with safe fallbacks. Public links may expire after 7 or 30 days, or remain until revoked.
- Run database migrations when upgrading an existing database. Local tsx development also runs pending migrations automatically. A localhost link is not internet-accessible.
- See `apps/backend/.env.example` for the minimal deployment configuration. Execution and attachment defaults live in `apps/backend/src/config/limits.ts`. `API_ORIGIN` optionally overrides Next.js's local API proxy target.

## 内置能力与测试范围

- `src/tools/registry.ts` 统一组装工程 Agent 可调用工具与运行阶段策略；`GET /api/capabilities` 提供只读能力目录，工作台可查看 Tools 与 Skills。
- `src/skills/index.ts` 管理本地可信 Markdown。UI 基础规范始终生效，其余 Frontend Design、UI/UX Design Knowledge、Web Interface Guidelines 由 Agent 按需通过 loadSkill 加载。三个指南为本项目原创精简规则，不声称完整集成第三方 Skill；原有 UI UX Pro Max 配色资料保留原授权。
- getCurrentTime 返回真实时区时间；getIcons 返回本地原创通用 SVG，零网络与额外运行依赖。可选能力占用现有 Agent 步数预算，不增加独立规划模型。
- 无用户上传技能、脚本运行、云端工程构建或额外数据库表。详见 [验收指南](docs/acceptance.md)。

### Navigation and export formats
Preview and public sharing use the same sandbox runtime. Fragment-only links scroll within the artifact rather than resolving against the host route; application event handlers retain priority. Standalone HTML preserves native fragment behavior and inserts its storage bridge inside the parsed document head. The UI baseline documents sticky navigation and anchor requirements. Chromium smoke coverage includes preview, public share and downloaded-file anchors.

Presentation and Document are built-in, original format-specific guides automatically included for explicit slide/document categories. Legacy HTML-to-PPTX export extracts editable slide titles/body text into a native fixed layout; DOCX converts semantic headings, paragraphs and tables. Neither is a faithful HTML-to-Office visual renderer. PDF download is not implemented; browser print is a possible next step, not an advertised export capability.

Native export uses optional validated six-digit color metadata (forma:theme-background, forma:theme-foreground, forma:theme-accent). PPTX supports standard, cover, and explicit two-column layouts; DOCX uses A4, heading styles, basic bold/italic and repeated table headings. Existing artifacts without metadata use neutral defaults. Versions may declare a format (html/pptx/docx) through the existing generation tool, so explicitly requested Office outputs need not rely on a manually selected preset. No extra model call, dependency or database migration is required. PDF remains a browser-print/manual export workflow; no server-side PDF endpoint is advertised.

### Generation latency and validation
Execution defaults allow 24 steps, 8 search queries and 5 write attempts per loop. Product planning uses the same selected model and effort. No application-level HTML byte limit or forced output-token limit is applied; obsolete MAX_ARTIFACT_BYTES, AGENT_MAX_OUTPUT_TOKENS and PLANNER_MAX_OUTPUT_TOKENS entries are ignored. Model/provider limits and existing deployment concurrency/rate/timeout controls still apply. HTML completeness, script syntax and sandbox safety checks remain. A complete failed draft is eligible for local patching. Independent searches can be submitted in a batch using additionalQueries, executed concurrently within the existing query budget, with in-flight requests shared by query. Model step telemetry reports real duration and available usage without exposing raw reasoning or prompts. No claim of a specific real-model latency is made without measurement.

### Delivery labels and live execution
HTML remains the visible, previewable artifact. Office requests offer explicit HTML and PPTX/DOCX downloads side by side, backed by the same version. Export is still on demand using the existing native Office exporter, not arbitrary HTML-to-Office visual conversion. Model round and reasoning phase events report first streamed output latency, duration, received chunks and usage when supplied by the provider. Private reasoning and raw HTML are not transmitted in execution details. Skills already in the baseline are not requested again in the generation prompt. Navigation guidance uses measured sticky header height and consistent scrollspy offsets rather than fixed offsets or a viewport-center observer. Existing generated application scripts are not silently rewritten.

The original Forma SVG mark lives in `apps/web/app/icon.svg` and is reused by the sidebar and assistant identity; Next serves it as favicon. No external image or font dependency.

### Experimental artifact-quality branch
Office exports remain native and editable: inline raster images, per-slide color metadata, mixed inline DOCX text, basic text formatting and table spans are supported. Arbitrary web CSS is not an Office layout model; remote photos still require a separately secured asset ingestion path. Text attachments (TXT/MD/CSV/JSON) are validated and stored with the owner-only project; the model sees a short index and can read bounded ranges. Binary uploads use the dedicated attachment route, not the JSON request body. Failed drafts remain private, are not published, and may be repaired explicitly; normal successful runs do not call an additional reviewer.

Office download resolves embedded image asset IDs from the saved version before conversion, so uploaded PNG/JPEG used in preview are included in the native exports. Remote URL fetching is deliberately not performed by the exporter. Attachments now use only the local filesystem; Docker Compose mounts a persistent attachments volume at /var/lib/forma/attachments. Local development retains the existing temporary-directory default; use ATTACHMENT_LOCAL_DIR for a durable custom directory. Original files remain owner-only. Defaults are 64 MiB per file, 1 GiB per project, four uploads globally (one per project), and 32,000 characters per tool read. Existing objects stored remotely must be copied to local storage and their metadata updated, or uploaded again; disabling remote storage does not migrate or delete them. OCR still requires a compatible endpoint for formats without local extraction. Upload size is not a guarantee that a large file can be fully parsed within the host memory budget.

### Structured presentations
New slide tasks require generateSlides with six built-in themes and nine layout families. A shared 1280×720 scene generates HTML preview and editable PPTX using the same coordinates, text and shape colors. HTML remains downloadable and shareable. Existing HTML slides retain legacy conversion. Embedded raster assets are supported; arbitrary remote images are not fetched by the native exporter. Font substitution, text wrapping and Office layout behavior can still differ from browsers. No new production dependency or database migration.
