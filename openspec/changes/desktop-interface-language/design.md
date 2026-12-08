## Design
The selector is always reachable in the top bar. Each language is named in its own language. The renderer stores a per-profile preference and re-renders the current tree in place. App-owned file dialog labels follow the preference through the preload bridge. Transcript text, model responses and user filenames retain their original language.
| Proposed selector | English editor with an open clip |
|---|---|
| ![Switch between Simplified Chinese and English in the top bar](assets/switch-design.png) | ![English workspace with the original clip still selected](assets/english-editor.jpg) |

生成 Skill：imagegen

截图来源：0.2.1 开发构建，隐藏窗口导入合成口播，中文切换为 English 后截图。
