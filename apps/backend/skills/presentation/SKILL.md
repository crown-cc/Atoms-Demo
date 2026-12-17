---
name: presentation
description: Original Forma slide composition and native PPTX export guidance.
---
围绕受众与演示目标组织叙事，一页一个中心结论，使用短标题、简洁正文和证据；避免在每页堆积长段落。先确定页数和顺序，采用 16:9，使用有节奏的构图、适当留白和可阅读字号。每页使用独立静态 section data-slide，包含 h2 等真实标题及可选择的静态文本；不要把主要文字仅画进 canvas 或 SVG。翻页按钮、键盘和页码属于 HTML 交互。
目前 PPTX 导出器从 HTML 提取标题和正文，以内置版式生成可编辑文字，不保留任意 CSS、图片或网页动画。重要图表和图片的核心结论同时用文字表达。不要承诺 PPTX 与预览像素一致或宣称未经执行的测试通过。

可选导出主题：在 head 中加入 meta name="forma:theme-background"、"forma:theme-foreground"、"forma:theme-accent"，content 为六位十六进制颜色（如 #FFFFFF），与网页设计令牌保持一致。可为 section data-slide 增加 data-slide-layout="cover" 或 "two-column"；双栏需恰好两个 data-slide-column 容器，所有关键正文应在这两栏中。导出器支持封面/双栏/普通正文的原生排版及安全对比度；仍不支持任意 CSS 和图片的像素级复现。
若双栏容器外还有正文，导出回退为普通正文版式以保留全部文字，不擅自删除内容。

若用户给出页数范围（如 10–12 页），选择范围内符合内容需求的页数即可，不必取上限；明确指定总页数时严格遵守。修改某一页的指令不是新的总页数要求。

导出器会保留每页独立的内联纯色 background/background-color 与 color（六位或三位十六进制）。使用明确的语义内容与本地嵌入 PNG/JPEG 时，PPTX 会保留可编辑文字及栅格图片；含图时采用图文布局，非图片文字仍保留。远程配图只有在获得可信本地图片数据后才能嵌入，未嵌入图片以明确的 alt 文本表示。不能承诺 CSS 卡片、渐变、SVG、图表和交互的像素级复现。

优先调用 generateSlides：六套主题（business、dark、editorial、minimal、creative、academic）及九种版式（cover、bullets、columns、cards、timeline、chart、table、image-text、closing）。items 为标题与简短正文，chart 为数值及标签，table 为表头与数据行，imageId 必须是真实资源 ID。每页保持信息密度合理，不重复生成 CSS/JS。用户明确风格时选择对应主题，未指定则根据内容自行选择。结构化作品修改时保留已有 deck 中未要求变更的内容。旧 HTML 幻灯片仍可沿用原导出器。