---
name: ui
description: 生成或修改单页 HTML 时规划视觉层次、交互和窄屏布局，沿用已有作品的视觉语言。
---

先确定访客进入页面后最需要看到什么、完成什么动作。首屏直接展示主体。按内容组织信息，避免把所有段落套进同样的卡片。
用户指定的样式和现有设计优先。新页面可将建议配色映射为 CSS 变量，保持前景与背景成对。用字号、行距、留白区分层级。
检查 360px 窄屏和桌面布局，长文本换行，图片预留比例。按钮有可见焦点和名称，键盘可操作，触摸目标尽量达到 44px。装饰层禁用 pointer-events。减少动态效果时仍可操作。
照片使用带 alt 的 img 和检索 ID。来源不匹配时改用内联 SVG 示意图并标明示意。用原生控件落实每个承诺的交互，检查空数据、切换和刷新后状态。

页面内导航使用真实锚点 href="#section-id"，确保目标 id 存在且唯一；不要把页内链接写成主站路径或调用顶层窗口。吸顶导航使用 scroll-padding-top 或目标 scroll-margin-top（不要重复计算偏移），避免在 sticky 祖先上设置 overflow:hidden/auto 导致意外滚动容器；仅需裁切横向溢出时优先使用 overflow-x:clip，并核对窄屏。区分页内导航与真正的 tab 切换；检查锚点、返回顶部、键盘操作和所有交互在预览、分享与独立 HTML 中均可用。

页内导航与滚动高亮必须使用同一定位基准：若顶部导航 sticky/fixed，动态测量实际导航高度（包括手机换行），设置 document.documentElement 的 scrollPaddingTop 为导航高度加适度间距；不要写死 70px 等偏移量。高亮依据滚动容器中最后一个已越过该偏移基准的章节，使用 scroll + requestAnimationFrame 节流，resize/ResizeObserver 重新计算，页面末尾确保末章可选。不要用视口中部的 IntersectionObserver 窄带作为高亮基准。点击链接、手动滚动、切换宽度和到达底部时验证目标章节及 aria-current 一致。普通无高亮锚点不需要额外脚本。
未获取可信配图时，允许平台保留正文并显示明确的图片占位提示；未知来源标记待核实，不猜测引用编号。远程图片不可用不代表应用启动失败。若用 script type="application/json" 保存静态数据，不需要将其改写为 JavaScript。