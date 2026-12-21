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
- 清理失效登记时，先用 `git worktree list` 查看 `prunable` 条目，再用 `git worktree prune --dry-run --verbose` 预览。确认目录已永久移除，并排除挂载盘临时离线后，才运行 `git worktree prune --verbose`，最后用 `git worktree list` 复核。
- 正式发布须取得维护者单独授权。发布前核对版本号、目标提交和发布内容，确保产物来自已验证的提交。
- 各 session 可以在自己的 worktree 或专属临时目录并行构建和打包 RoughCut Mac App。测试时按包的实际路径启动，使用独立的 Electron 用户数据目录。每个 session 只清理自己生成的临时包；自动或人工验收结束即可清理，worktree 仍按上面的合并后流程回收。
- 调试、自动化 UI 验收和截图必须保留用户当前屏幕的焦点。优先使用离屏渲染或隐藏窗口，将输入直接发给测试窗口；需要可见窗口、原生对话框或全屏时，使用与用户输入焦点隔离的虚拟桌面或独立图形会话。普通副屏和同一登录会话的其他 macOS 空间仍共享焦点。验收包默认只交付路径；只有 Gavin 明确要求在当前桌面演示或打开时才激活窗口。缺少隔离环境时，先完成后台可测项，再询问是否允许前台验证。
- 合并前试用使用隔离测试包。`spec apply`、打测试包和推送分支仅授权对应操作。日常安装的固定路径为 `~/Applications/RoughCut.app`。

### 桌面版版本号

以最新 `origin/dev` 的 `apps/desktop/package.json` 中的 `version` 为基准。每个 PR 按实际交付内容计算一次目标版本，包含新功能和修复时按新功能计。仅改文档、测试或仓库维护流程时沿用原版本，明确指定升级版本的任务除外。CLI 和 core 独立管理版本。

| 阶段 | 规则 | 示例 |
| --- | --- | --- |
| `spec apply` 试用包 | 在目标版本后加 `-beta.N`，同一变更从 1 起，每轮新试用包递增 | `0.4.0-beta.1` → `0.4.0-beta.2` |
| 仅修复问题合入 `dev` | 补丁号加 1 | `0.4.0` → `0.4.1` |
| 新增功能合入 `dev` | 次版本号加 1，补丁号归零 | `0.4.1` → `0.5.0` |
| `dev` 合入 `main` | 沿用已验收的 `dev` 版本 | `0.5.0` → `0.5.0` |

- 每次改版本时，同步更新 `apps/desktop/package.json` 和根目录 `package-lock.json` 中的 `packages["apps/desktop"].version`。构建前检查两者一致，构建后核对包内版本及完整源码 SHA。
- 试用包在提交源码前写入预发布版本。`merge` 或 `spec merge` 时先核对验收 SHA，再按最新 `dev` 复核目标版本，在同一 PR 中写入不带 `-beta.N` 的目标版本。若其他 PR 已更新基准，重新计算并验证。重复构建同一提交、重跑 CI 或重试交付时沿用该提交的版本。

### 试用包源码保护

2026-12-07 复盘：试用包 .13 的新增源码只保存在临时 worktree，目录消失后，分支仍指向旧提交。后续每次 apply 将源码工作树建在持久项目目录；验收包和运行数据可放临时目录。试用前逐项审查、提交源码与规格，再运行 `npm run lint:delivery`。从通过检查的提交构建包，在包内和交付说明中记录完整 SHA。merge 从该 SHA 核对验收内容后继续。

### `merge` / `spec merge` 完整交付流程

Gavin 发出任一指令，即授权依次执行以下步骤，包括更新本机日常安装。若已有本次变更的 PR，沿用该 PR。若 PR 已合并，从确认远端目标分支开始，继续完成剩余步骤。

1. **提交 PR。** 按[桌面版版本号](#桌面版版本号)规则核对目标版本和锁文件，完成首次推送前的审查与验证，推送独立分支，用 GitHub CLI（`gh`）创建或更新面向 `dev` 的 PR。涉及 UI 或可见交互时，在 PR 正文直接嵌入设计示意图，写明关键场景、操作及预期结果。已有可运行界面时，优先并排展示同一场景的实机截图，说明构建版本和差异，并核对正文渲染。详见 [PR 正文配图要求](CONTRIBUTING.md#ui-变更的-pr-正文配图)。
2. **验证并合并。** 审查最终 PR 差异，核对候选 SHA、验收结果及规定的构建、测试和 CI 检查。合并前用 `gh pr view <PR> --json headRefOid,statusCheckRollup` 读取最终 PR SHA、检查结论和运行链接，确认 `Spec visuals` 的 `check` 和 `track-ui` 均为 `SUCCESS`。检查缺失、排队、跳过、取消或失败时暂停合并。检查失败时用 `gh run view <run-id> --log-failed` 查看失败日志。候选更新后重新验证。将本次核对的 SHA、两项结论和运行链接记入交付报告，用 `gh pr merge <PR> --match-head-commit <SHA>` 锁定已核对的提交合并，刷新远端引用，确认合并提交已进入目标分支。
3. **清理本次 worktree 和测试 App。** 按实际路径核对本次 worktree 生成的测试 App，包括放在专属临时目录中的包。待验收结束、测试 App 退出后清理这些包。保留用户数据及其他 session 的工作树和产物。从主工作树运行 `git -C "<工作树路径>" status --short` 检查待移除的工作树。确认输出为空，且需要保留的本地文件均已另存，再运行 `git worktree remove "<工作树路径>"`。遇到未提交改动或锁定状态先核实原因，避免使用 `--force`。
4. **重新打包并更新日常安装。** 由一个 session 刷新远端目标分支，从包含本次合并的最新提交干净构建并记录 SHA。以合并提交中的 `apps/desktop/package.json` 为桌面版本号来源，核对新包的版本元数据与来源 SHA，并对照当前日常安装。同一版本号可能对应不同的开发提交，应按 SHA 判断是否已安装最新构建。验证新包后，等正在使用的旧版退出，再替换 `~/Applications/RoughCut.app`。从该固定路径启动，核对实际运行路径、构建版本和来源 SHA。失败时保留或恢复上一份可用安装；成功后清理本次替换产生的旧应用包，保留用户设置、剪辑工程、素材和模型。
5. **报告交付结果。** 列出 PR、合并提交、worktree 和测试包清理结果，以及日常 App 的实际路径、版本和构建 SHA。若某一步受阻，说明已完成的步骤和剩余事项。

### `dev` 合入 `main` 前批量归档

Gavin 明确授权本次 `dev → main` 合并时，沿用已验收的桌面版本，先盘点 `dev` 上的活动 OpenSpec 变更。将实现已进入本次候选提交、任务已完成且验收通过的变更列入归档清单；未完成的保留在活动目录，已归档的跳过。对修改同一能力的变更按依赖和实际合入顺序核对，确保最终规格反映本次候选行为。

从最新 `dev` 建独立工作树，按清单逐项运行 `npm run spec -- archive <change-id>`。审查正式规格和归档内容，确认设计示意图、实测图及说明随变更保留，再运行 `npm run spec -- validate --all --strict` 和 `npm run lint:spec`。将归档差异通过 PR 合回 `dev`，再以包含归档的最新 `dev` 提交验证并完成本次 `dev → main` 合并。若清单为空，记录结果并继续合并检查。
