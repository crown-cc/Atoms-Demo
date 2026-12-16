---
name: web-guidelines
description: Original Forma interface and accessibility checklist.
---
使用语义 HTML：表单 label 与 input 关联，按钮使用 button，链接使用 a，图标按钮设置 aria-label。键盘可达、焦点可见；不以颜色作为唯一状态提示。
响应式优先：使用 minmax、flex-wrap、max-width、媒体查询；窄屏避免固定大宽度。表格可在局部滚动，页面整体不应横向溢出。触屏操作目标尽量达到 44px。
有实际交互就实现真实事件监听和状态更新。持久化通过 window.appState（加载时处理 null/无效数据，保存时处理失败）。禁止用静态示例冒充已完成的业务操作。
弹窗可关闭且有焦点管理；表单校验给出明确错误；新增/删除/筛选/恢复等流程需检查边界与刷新后的状态。考虑 prefers-reduced-motion。
不能声称测试通过，除非平台实际执行了相应测试。
