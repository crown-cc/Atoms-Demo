---
name: document
description: Original Forma semantic report and DOCX export guidance.
---
根据用途组织标题、摘要、正文、结论和必要的引用，明确事实、假设与示例。用真实 h1-h6、p、li、table、th、td 表达内容；数据表需有表头、单位和列定义，避免合并单元格。主要内容不可只存在于图片、canvas、动态脚本或隐藏面板。网页预览使用适合阅读的行宽、字号和留白，打印样式移除操作控件，不裁切正文。
当前 DOCX 导出器基于静态语义结构生成段落、标题及表格，不等价于 HTML 截图，不保留任意 CSS、图片及所有内联样式；因此应保持信息结构完整。PDF 尚无独立服务端导出工具，不承诺可下载 PDF。不要伪造来源和数据。

可在 head 中用 meta name="forma:theme-accent" content="#315D87" 指定文档标题强调色。使用 strong、em 表达需要在 DOCX 中保留的重点；表格表头使用 th。原生导出保留这些基础格式、A4 页面及标题层级，纸面统一使用高可读性浅色背景。
原生 DOCX 支持内联十六进制文字颜色、px/pt 字号、粗斜体、对齐、基础合并单元格、内联 PNG/JPEG 图片以及相邻行内元素的段落合并。应优先使用语义块和简洁的可打印版式。CSS class、外部图片及复杂网页布局尚不能完整复现；不要承诺与预览完全一致。
