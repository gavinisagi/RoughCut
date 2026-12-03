# Contributing to RoughCut

Thanks for your interest! RoughCut is a focused tool — precise, parameterized pause-tightening for talking-head videos — and contributions that sharpen that focus are the most welcome.

## Dev setup

```bash
# Prereqs: Node >= 20, ffmpeg + ffprobe on PATH
npm install
npm run build        # builds @roughcut/core and @roughcut/cli
npm test             # core unit tests
npm run test:e2e     # CLI e2e (synthesizes test media with ffmpeg)
npm run dev:desktop  # Electron GUI with HMR
```

In China, set `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` before `npm install`.

## Project layout & docs contract

This repo follows a four-document convention (see [CLAUDE.md](CLAUDE.md)):

| File | Role |
|---|---|
| `CLAUDE.md` | Stable engineering contract & invariants — read this first |
| `docs/PRD.md` | Product rationale + append-only decision log (D001, D002, …) |
| `docs/DESIGN.md` | Architecture & algorithms, kept in sync with the code |
| `docs/STATUS.md` | Done / In Progress / Backlog board |

Adding a feature: append the decision to `docs/PRD.md`, register it in `docs/STATUS.md`, then implement. Changing an invariant listed in `CLAUDE.md` (e.g. the CutPlan schema) needs a schemaVersion bump and explicit discussion.

## Rules of the road

- **Times are seconds (float) everywhere.** No frame alignment outside the export layer.
- **detect/plan stay pure** (no IO) — that's what makes instant re-planning and unit testing possible.
- All ffmpeg calls go through `packages/core/src/ffmpeg.ts`.
- Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`).
- Code comments in English; user-facing docs bilingual (EN + zh-CN) when reasonable.
- `npm run typecheck && npm test && npm run test:e2e` must pass before a PR.

## Good first contributions

Check the Backlog in [docs/STATUS.md](docs/STATUS.md) — adaptive threshold, NVENC export, batch queue, keyboard shortcuts, cut-boundary dragging are all scoped and waiting.

## Debugging transcript review with Codex

Install and authenticate the Codex CLI, then use a synthetic transcribed plan:

```bash
node packages/cli/bin/roughcut.js review --plan synthetic.json --review-provider codex -o reviewed.json --json
node packages/cli/bin/roughcut.js transcribe sample.wav --review --review-provider codex -o reviewed.json
```

Codex receives the text, segment IDs and time ranges via stdin using its configured service.
Set `ROUGHCUT_CODEX` to the native executable path if it is outside PATH (on Windows use codex.exe).
Each run uses a temporary working directory and a two-minute timeout. A successful response
records `reviewedBy: "codex"`; review the suggestions before applying them. Choose a separate
output path to keep the original plan. Without the provider flag, existing HTTP and offline
review settings apply.

### Optional desktop Mandarin alignment

Set `ROUGHCUT_PARAFORMER_HOME` to an external directory containing `env/bin/python`
(Python 3.11 with CPU PyTorch, FunASR 1.4.29 and soundfile) and `model/` (local
`funasr/paraformer-zh`, revision `d7811ee3ac581fbcfdeb37c98c6ba674028433dc`).
The macOS default is under the user's Application Support/RoughCut/models directory.
Only the Python adapter ships with the source. It consumes the same temporary
16 kHz WAV as Whisper, in 25-second windows. Review requires a unique local text
match and at most 80 ms difference at each end for an agreement label. This
provisional threshold does not authorize unattended deletion. Old plans need
fresh transcription for dual alignment.
## 新功能规格的设计示意图

新增功能的 OpenSpec 在设计评审前须使用适合该设计的绘图 Skill 生成示意图。将图片随变更保存在 `assets/`，在 `design.md` 中以相对路径嵌入图片，提供描述关键场景的替代文本，并单独写一行 `生成 Skill：<实际使用的 Skill 名>`。评审时核对图中行为与规格场景一致。

运行 `npm run lint:spec` 检查所有含 ADDED Requirements 的活动变更。对于以 MODIFIED Requirements 描述的新功能，用 `npm run lint:spec -- <change-id>` 显式检查。该命令检查来源记录和本地图片引用，图意由评审者核对。

在编写新功能 proposal 时列出需要验证的界面状态。进入 spec apply 前，先在 design.md 附上已有界面的真实截图；界面尚未实现时，用设计示意图说明预期行为。来源行使用“截图来源：产品版本、场景”或“生成 Skill：实际技能名”。截图使用合成素材与隔离配置。对已有实现补图优先实拍软件窗口。

涉及 UI 的变更在 `spec apply` 验收时须保留两份证据：评审时的设计示意图，以及实现后在实际运行的 App 中拍摄的截图。将两图分别保存在本次变更的 `assets/`，在 `design.md` 中按同一关键场景并列引用，注明设计图来源、实测构建版本、操作和可见差异。归档时随变更一并保留两图及说明；清理分支 App 前确认这些证据已入库。

规格提交前同时运行 OpenSpec 严格校验和 `npm run lint:spec -- <change-id>`。整合旧工作树、准备 PR 时再运行全量 `npm run lint:spec`。PR 检查会自动执行全量配图校验，避免分支缺少脚本时漏检。

### UI 变更的 PR 正文配图

涉及界面或可见交互变化的 PR，必须在 **PR 正文**再次嵌入展示该变化的设计示意图，让评审者打开 PR 即可看到。使用 Markdown 图片语法 `![关键场景](图片地址)`，保留 `design.md` 中的图片与来源记录。引用仓库图片时，使用指向评审版本的 GitHub 文件地址并加上 `?raw=true`。更新正文后检查 GitHub 上的实际渲染。

已有可运行界面时，优先将**设计示意图与实机截图**放在正文同一个两列表格中，分别标明「预期设计」和「实际运行」，也可合成一张带这两个标签的对比图。两侧尽量使用相同的素材、选区、操作步骤和界面状态；在图下说明值得评审的差异。实机截图取自隔离环境，使用合成素材，并注明构建版本和场景。仍处于设计阶段时，正文先展示示意图，待实现后再补实机对照。

## Spec-driven changes

For a change to observable behavior or a shared contract, start a feature branch
and dedicated worktree from `dev`. Target the PR at `dev`. Merging to `main`
and publishing a release each require separate maintainer authorization.

OpenSpec tooling requires Node 22.20+ and has its own lockfile. From the repository root:

```bash
npm ci --prefix openspec/tooling
npm run spec -- list --specs
npm run spec -- new change <change-id>
npm run spec -- instructions proposal --change <change-id>
npm run spec -- status --change <change-id>
```

1. Under `openspec/changes/<change-id>/`, write the proposal, capability deltas,
   design and tasks. Use the instructions command for each artifact. Link product
   decisions in PRD and register the work in STATUS. Review the proposed scenarios
   before implementation.
2. Implement the tasks and verify each scenario. Update DESIGN when architecture
   changes. Discuss changes to CLAUDE.md invariants explicitly and bump the schema
   version when changing the CutPlan contract.
3. Run `npm run spec -- validate <change-id> --strict` and the build, typecheck,
   unit and end-to-end tests. Once the change is complete, run
   `npm run spec -- archive <change-id>`, review the resulting capability specs
   and archive, then run `npm run spec -- validate --all --strict`. Before each
   authorized merge from `dev` into `main`, batch-archive any remaining completed
   and verified changes on `dev` following [the repository merge workflow](AGENTS.md).
4. Include the specs, implementation and verification in the same PR. Recheck
   the latest candidate after any update. The initial baseline covers interior
   pause tightening and vetoed cuts. Extend coverage as other capabilities change.
