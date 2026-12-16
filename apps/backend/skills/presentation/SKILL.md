---
name: presentation
description: Original Forma slide composition and native PPTX export guidance.
---
围绕受众与演示目标组织叙事，一页一个中心结论，使用短标题、简洁正文和证据；避免在每页堆积长段落。先确定页数和顺序，采用 16:9，使用有节奏的构图、适当留白和可阅读字号。每页使用独立静态 section data-slide，包含 h2 等真实标题及可选择的静态文本；不要把主要文字仅画进 canvas 或 SVG。翻页按钮、键盘和页码属于 HTML 交互。
目前 PPTX 导出器从 HTML 提取标题和正文，以内置版式生成可编辑文字，不保留任意 CSS、图片或网页动画。重要图表和图片的核心结论同时用文字表达。不要承诺 PPTX 与预览像素一致或宣称未经执行的测试通过。
