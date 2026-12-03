## Context

当前预览按实际画面安全区测量字宽，一屏最多两行。样式切换须同时更新 canvas 测量和可见文本的字族、字重与字号。

## Decisions

- 默认沿用当前系统无衬线白字深描边。预设「清晰口播」用 Noto Sans SC 半粗体及深色描边，「访谈」用 Noto Serif SC 中等字重及半透明深底，「手写」用 Ma Shan Zheng 常规字重。预设之外可独立调整字体和外观。
- 本机偏好存储字体 ID 及样式值。按平台应用数据目录查找 fonts/<字体 ID>/，Mac 对应 RoughCut 的 Application Support 目录。渲染层仅加载支持列表中的本地资源。字库和许可证一起分发或下载。
- 等待字体加载完成再测量；缺字使用系统中文字体回退。字号按画幅缩放，描边与底板留出内边距。保留源字幕起止，仅重算段内换行和分页。
- 本轮字体来源为 google/fonts 的 ofl/notosanssc、ofl/notoserifsc、ofl/mashanzheng，固定提交 3be84ecb1cb6f259e6766badc72d86fcb28f5232，各目录随附 OFL.txt。

## 设计示意图

生成 Skill：imagegen

![字幕字体、描边与大小设置](assets/design.jpg)
