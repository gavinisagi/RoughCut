# RoughCut contributor instructions

Read [CLAUDE.md](CLAUDE.md) for engineering invariants and
[CONTRIBUTING.md](CONTRIBUTING.md#spec-driven-changes) for the OpenSpec workflow.
Use a dedicated worktree and branch based on dev for each independent change.

## 仓库维护

- 默认以 `dev` 为开发基线和 PR 目标。每项独立改动从 `dev` 创建单独分支和 worktree，由一名写入者负责，通过 PR 合入 `dev`。如果尚无 `dev`，先核对远端分支和基线提交。合入 `main` 前必须取得 Gavin 对该次合并的明确授权。
- 所有 PR 管理操作（包括创建、查看、编辑、审查、检查 CI 和合并）必须使用 GitHub CLI（`gh`）。若 `gh` 不可用，先排查安装、PATH、认证或权限，再继续操作。
- 涉及 UI 变更的 PR 必须在正文中直接嵌入示意图，展示本次变更后的界面或关键交互，并用简短的替代文本说明图中场景。
- 只提交逐项审查过、可公开的源码、文档、构建配置和合成测试数据。凭据、私人资料、真实用户数据、本机配置和测试产物放在仓库外，或通过 `.gitignore` 排除。
- 首次推送前，核对 `.gitignore`、已跟踪文件、暂存区和待推送的完整提交历史，扫描凭据与私人内容。在干净的 worktree 中按文档安装依赖、构建并运行测试。
- 合并前审查 PR 差异，确认最新候选提交满足验收要求，且规定的构建、测试和仓库检查均已通过。候选提交更新后重新验证。
- 合并后确认 PR 已进入目标分支。从主工作树运行 `git -C "<工作树路径>" status --short` 检查待移除的工作树。确认输出为空，且需要保留的本地文件均已另存，再运行 `git worktree remove "<工作树路径>"`。遇到未提交改动或锁定状态先核实原因，避免使用 `--force`。
- 清理失效登记时，先用 `git worktree list` 查看 `prunable` 条目，再用 `git worktree prune --dry-run --verbose` 预览。确认目录已永久移除，并排除挂载盘临时离线后，才运行 `git worktree prune --verbose`，最后用 `git worktree list` 复核。
- 正式发布须取得维护者单独授权。发布前核对版本号、目标提交和发布内容，确保产物来自已验证的提交。
- 各 session 可以在自己的 worktree 或专属临时目录并行构建和打包 RoughCut Mac App。测试时按包的实际路径启动，使用独立的 Electron 用户数据目录。每个 session 只清理自己生成的临时包；自动或人工验收结束即可清理，worktree 仍按上面的合并后流程回收。
- `~/Applications/RoughCut.app` 是唯一的日常安装。只有本次改动已通过 PR 合入远端目标分支（默认 `origin/dev`），且 Gavin 明确要求更新本机安装时，才可替换。`spec apply`、打测试包、推送分支和 `spec merge` 本身均不授权安装。合并前需要试用时，交付隔离测试包，不改动日常安装。
- 更新日常安装由一个 session 执行。先刷新远端引用，确认本次涉及的 PR 均已合入，再从包含这些改动的远端目标分支提交干净构建并记录 SHA。验证新包后，等正在使用的旧版退出再替换；从固定路径启动，核对实际路径、构建版本和来源 SHA。失败时保留或恢复上一份可用安装。成功后仅清理本次替换产生的旧应用包，保留其他 session 的测试包及用户设置、剪辑工程、素材和模型。
