# Forma 验收指南

## 目标与取舍

产品主流程：匿名创建项目 → 对话与必要澄清 → 工具调用 → 单文件 HTML 生成/校验 → 可交互预览 → 保存版本 → 修改/发布分享。应用生成以单文件 HTML/CSS/JS 为边界，避免云端工程构建与任意依赖执行。项目与消息由 PostgreSQL 持久化；生成应用数据通过受限 iframe 的 appState 桥接写入当前浏览器。访客应用数据与创建者隔离，不提供共享业务数据库。

## 本地运行

Node 22.14.0、pnpm 10.15.0、PostgreSQL。配置 apps/backend/.env 中的 DATABASE_URL、DEEPSEEK_API_KEY 及可选搜索配置。
```bash
pnpm install --frozen-lockfile
pnpm --filter @atoms/backend migration:run
pnpm dev
```
打开 http://localhost:4000 。如端口变化，设置 API_ORIGIN 并重启 Web。

## 回归验证

```bash
pnpm type-check
pnpm test
pnpm build
```
使用独立测试数据库执行迁移及 apps/backend/test/flow.mjs。浏览器烟雾测试由 CI 使用固定模型响应与 Chromium 运行，避免实际模型费用。它验证平台交互，不代表真实模型输出的视觉质量已验收。

## 人工真实模型验收（上线前执行）

| 场景 | 操作 | 验收条件 |
|---|---|---|
| 初始交互 | 创建一个带增删改、筛选的个人任务清单 | 右侧工作区固定；生成过程有真实事件；按钮可用 |
| 持久化 | 添加任务并刷新、关闭再打开项目 | 项目历史与作品版本恢复，当前浏览器的任务仍在 |
| 多轮修改 | 请求增加统计与修改配色 | 保留原任务数据与原交互，生成新版本；旧版可查看 |
| 调研 | 制作指定地点与日期的旅行攻略 | 必要时澄清；真实检索输入与返回可查；引用、图像与事实相符 |
| 视觉 | 制作有品牌风格的产品介绍网页 | 视觉层次明确，桌面/手机无整体溢出，主题或其他交互有效 |
| 额外产物 | 选择幻灯片或文档分类，要求 3 页或表格 | HTML 预览及适用导出可用；实际 PPTX/DOCX 排版独立核对 |
| 分享 | 发布 v1，生成 v2；新无痕窗口访问分享链接 | 无需注册，仍为已发布 v1；手动更新才改变；取消发布后链接失效 |
| 错误与取消 | 生成时停止，重试；测试无效搜索配置 | 不覆盖旧版本；提示可定位；历史步骤留存 |
| 能力 | 打开平台能力，查看 Tools 与 Skills | 与后端实际目录一致；加载技能时执行详情有记录 |

## 当前边界

静态检查和浏览器启动检查不是任意生成应用的完整功能测试。CI 浏览器测试使用固定交互产物；真实模型生成、第三方检索、视觉质量及线上网络仍需要人工验收。没有分布式任务恢复、计费级配额、独立预览域或虚拟工程环境。公网部署必须配置 HTTPS、真实密钥和数据库迁移；localhost 分享只供本机。部署之后在无痕窗口执行分享测试，确认公开链接后再作为交付地址。

上线前将实际测试结果、失败修复及部署地址记录在提交说明，不预填未执行的通过记录。

### 校验边界
HTML 完整性、可执行 JavaScript 语法、禁止外部依赖及嵌套页面仍为硬性检查。静态 JSON/JSON-LD 数据块不作为 JavaScript 解析。未知资源不猜测编号，保留内容并明确占位或待核实；远程图片失败不会阻止应用启动。交互脚本存在与否只是提示，实际功能需通过浏览器操作验收。独立 Office 导出仍检查结构与明确页数要求。

### Experimental branch acceptance
Check owner-only failed draft retention and explicit retry; failed HTML must never enter the public version list. Upload a UTF-8 TXT/MD/CSV/JSON file, remove/re-add it, submit, and verify filename persistence on reload. Confirm long text is not injected in full unless readAttachment is used, and public snapshots contain no attachment history. Office native exports preserve supported inline colors/images and text structure; manually inspect the actual exported Office files, not merely ZIP validity. Browser CI uses a fixture rather than a real DeepSeek request. Binary file parsing and high-fidelity screenshot output remain separate future work.
