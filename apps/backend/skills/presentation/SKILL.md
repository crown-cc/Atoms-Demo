---
name: presentation
description: Original Forma slide composition and native PPTX export guidance.
---
围绕受众与演示目标组织叙事，一页一个中心结论，使用短标题、简洁正文和证据；避免在每页堆积长段落。先确定页数和顺序，采用 16:9，使用有节奏的构图、适当留白和可阅读字号。系统从同一份 deck 生成静态 section data-slide 和可编辑 PPTX。只提交结构化数据。图文页使用上传的 PNG/JPEG，无法嵌入时用简明 imageAlt 表达图片信息。

若用户给出页数范围（如 10–12 页），选择范围内符合内容需求的页数即可，不必取上限；明确指定总页数时严格遵守。修改某一页的指令不是新的总页数要求。

必须调用 generateSlides：六套主题（business、dark、editorial、minimal、creative、academic）及九种版式（cover、bullets、columns、cards、timeline、chart、table、image-text、closing）。items 为标题与简短正文，chart 为数值及标签，table 为表头与数据行，imageId 必须是真实资源 ID。每页保持信息密度合理，不重复生成 CSS/JS。用户明确风格时选择对应主题，未指定则根据内容自行选择。结构化作品修改时保留已有 deck 中未要求变更的内容。