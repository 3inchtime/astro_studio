# Astro Studio 的 Hallmark 实践

本机使用 Hallmark 2.0.0。本轮核对了上游源码、作者发布帖和社区的实际操作演示。[GitHub 源码](https://github.com/Nutlope/hallmark/tree/04977e15f3dfd6ee4b74c887dac3eb52665d6c92) · [作者的 X 发布帖](https://x.com/nutlope/status/2113316017510191578) · [X 上的 audit / redesign 演示](https://x.com/just_v3ra/status/2115438773169524988)

## 下次改页面时怎么用

1. **先记录真实页面。** 在当前代码和本地演示数据上打开路由，给列表、编辑器和设置加上各自的子模式。用同一套数据和 URL 做前后对比。Astro Studio 的生成节点、建模、主视觉制作和排版各占一个检查位置。[上游重构流程](https://github.com/Nutlope/hallmark/blob/04977e15f3dfd6ee4b74c887dac3eb52665d6c92/skills/hallmark/references/redesign.md)
2. **每屏按实际操作布置。** 编辑器的主要空间给作品或节点图，日志以行展示，图库保留图片比例。上一层提供稳定的导航，下一层决定工具和操作按钮的位置。这一轮的配色和动效已写入项目根目录的 DESIGN.md。[上游应用界面规则](https://github.com/Nutlope/hallmark/blob/04977e15f3dfd6ee4b74c887dac3eb52665d6c92/skills/hallmark/references/flow.md#app-screens)
3. **让对照和操作测试各回答一个问题。** `sloplint --scope app --render --before` 记录改动前的屏幕；以同一目标和 `--kept` 检查链接、字段、表单和标题。再实际操作输入、批量选择、编辑、撤销、保存、重开和焦点返回。浏览器使用独立 IPC 测试数据，原生验证使用临时资料库。[上游验收流程](https://github.com/Nutlope/hallmark/blob/04977e15f3dfd6ee4b74c887dac3eb52665d6c92/skills/hallmark/references/redesign.md#after)

## 这轮的验收范围

在对照页可以查看 17 个页面及子模式。图像、项目名和会话是本地测试样本。已核对 900×600 窗口的工具可达性、画布抽屉与焦点、预览对比、设置分区、主题持久化和提示词提取时切换历史记录的行为。[逐屏前后对照](compare.html)

Hallmark 的控件高度检查也会识别可点击的整张图片、文档缩略图、项目记录和服务商选项。这里保留整个可见对象作为操作目标。画布和节点图的自适应缩放百分比随工作面实际尺寸计算，前后截图的数值有变化。浏览器截图以减少动态效果模式采集，便于逐像素比较。

原生验证覆盖 macOS WebView 的设计文件保存、关闭后重开、导出透明区域、文本位置和模型尺寸。Windows 原生界面和真实付费供应商调用留待对应环境验收。
