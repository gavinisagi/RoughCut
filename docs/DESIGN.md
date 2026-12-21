# RoughCut · 技术设计（DESIGN）

> 面向贡献者的架构说明。需求与决策论证见 [PRD.md](PRD.md)。

## 1. 总体架构

```
┌─────────────────────────────────────────────────┐
│                  apps/desktop                   │
│   Electron (main ← IPC → renderer/React)        │
│   main: 会话管理、调 core、进度事件              │
│   renderer: 波形 Canvas、参数面板、Web Audio 预览 │
├─────────────────────────────────────────────────┤
│                  packages/cli                   │
│   roughcut probe / analyze / cut（JSON in/out）  │
├─────────────────────────────────────────────────┤
│                  packages/core                  │
│   ffmpeg.ts    探测/提取/导出（spawn ffmpeg）     │
│   analysis.ts  PCM → RMS 帧 + 波形 peaks         │
│   detect.ts    RMS 帧 → 停顿区间（纯函数）        │
│   plan.ts      停顿 → CutPlan / keepSegments     │
│   export.ts    CutPlan → filtergraph → 成片      │
│   types.ts     CutPlan schema（跨端契约）         │
└─────────────────────────────────────────────────┘
                     ↓ 外部依赖
              ffmpeg / ffprobe（系统 PATH 或 ROUGHCUT_FFMPEG）
```

数据流：

```
输入视频 ─ffprobe→ MediaInfo
        ─ffmpeg→ PCM s16le 16kHz mono ─→ RmsFrame[]（10ms/帧）─→ 波形 peaks
                                              │
                params ──────────────────────→ detectPauses() → Pause[]
                                              │
                                       buildCutPlan() → CutPlan{cuts[], keepSegments[]}
                                              │
              ┌───────────────┬───────────────┤
              ↓               ↓               ↓
        GUI 波形标记     GUI/CLI 预览     export(): filter_complex_script
                                              → ffmpeg 重编码 → out.mp4 + report.json
```

## 2. 停顿检测（detect.ts）

输入：RMS 帧序列（帧长 20ms、步进 10ms、16kHz mono PCM 计算 dBFS）。

1. `speech[i] = rmsDb[i] >= thresholdDb`（默认 -38 dBFS）
2. 连续非语音帧构成候选静音段；**时长 ≥ minSilence（默认 0.45s）才判定为停顿**，短于该值的呼吸/字间隙不动。
3. 停顿区间的补集即语音段。片头/片尾静音同样产生停顿区间（左/右边界开放）。

纯函数、无 IO，参数变化时对缓存的 RMS 帧重算，GUI 得以做到"拖滑块即时刷新切点"。

## 3. 剪辑计划（plan.ts）

对每个停顿 `[s, e]`（s=上句语音尾，e=下句语音头）：

```
gap        = e - s
若 gap ≤ targetGap → 不剪
否则：
  spare     = targetGap - padAfter - padBefore   （targetGap 不足两 pad 之和时按比例压缩 pad）
  keepAfter = padAfter  + spare / 2              （贴上句尾保留的底噪）
  keepBefore= padBefore + spare / 2              （贴下句头保留的底噪）
  删除区间  = [s + keepAfter, e - keepBefore]
```

- 剪完后该处停顿总时长恰为 `targetGap`，其中至少 `padAfter` 贴前、`padBefore` 贴后（防切字尾/字头）。
- 保留的间隔全部是**原片底噪**，绝不插入数字静音（避免噪底突变）。
- 片头停顿：`keepAfter` 侧无语音，删除区间为 `[0, e - keepBefore - spare/2 - padAfter…]` 的简化——按"虚拟片头语音边界"同规则处理，剪完片头留约 `targetGap/2`。片尾对称。
- `cuts[].enabled` 默认 true；禁用的切点不进入删除集合。
- `keepSegments = [0, duration] 减去所有 enabled 删除区间`，导出与预览共用。

## 4. CutPlan schema（types.ts，跨端契约）

```jsonc
{
  "schemaVersion": 1,
  "generator": "roughcut@0.1.0",
  "input": { "path": "...", "duration": 324.5, "video": {...}, "audio": {...} },
  "params": { "targetGap": 0.3, "minSilence": 0.45, "thresholdDb": -38,
               "padBefore": 0.06, "padAfter": 0.15 },
  "cuts": [
    { "id": 1, "pause": [12.31, 13.94], "remove": [12.53, 13.72],
      "removedDuration": 1.19, "enabled": true }
  ],
  "keepSegments": [[0, 12.53], [13.72, ...]],
  "stats": { "originalDuration": 324.5, "outputDuration": 238.1,
              "removedDuration": 86.4, "cutCount": 47 }
}
```

`analyze` 输出、`cut --plan` 输入、GUI 计划保存、导出报告全部使用该结构（报告附加 `output` 段）。消费方须校验 `schemaVersion`。

**`cuts` 是 source of truth，`keepSegments`/`stats` 是派生缓存**：加载计划执行时一律从 `cuts`（按 `enabled`）重算派生字段（`normalizePlan`）。手工编辑计划只需翻转 `enabled`，无须同步维护 keepSegments。

### schemaVersion 2（转录与段删除）

```jsonc
{
  "schemaVersion": 2,
  // v1 字段不变，新增：
  "cuts": [ { "id": 1, "kind": "pause" | "segment", "segmentIds": [3], ... } ],
  "transcript": {                    // 可选；消费者必须容忍缺失
    "engine": "whisper-cli/ggml-large-v3-turbo",
    "language": "zh",
    "reviewedBy": "deepseek-chat" | "similarity-rule" | null,
    "segments": [
      { "id": 3, "start": 24.1, "end": 27.8, "text": "……",
        "verdict": "drop", "reason": "与下一段重复（重说）", "dropped": true }
    ]
  }
}
```

- **段删除的时间轴语义**：`dropped` 段的语音区间与两侧停顿**合并为虚拟大停顿**，连续被删段继续并入，然后对虚拟停顿应用与 pause 完全相同的 targetGap/padding 收缩公式——衔接间隔恒为 targetGap 且全部来自原片底噪。产生的 cut 标记 `kind:"segment"` 并携带 `segmentIds`。
- **执行时重算**（normalizePlan v2）：由 pauses（从 cuts 反推）+ dropped 段重建虚拟停顿 → 重建 cuts → keepSegments/stats；pause 类 cut 的 `enabled` 按停顿区间匹配继承，段类 cut 恒 enabled。
- 读入 v1 计划自动迁移：cuts 补 `kind:"pause"`；写出一律 v2。

## 4b. 转录与审查（transcribe.ts / review.ts）

```
语音段(检测补集) ─┐
输入音频 ─ffmpeg→ 16k WAV ─whisper-cli(-oj)→ 带时间片段 ─按重叠对齐→ segments[].text
                                                              │
                     LLM(OpenAI-compatible /chat/completions) ┴→ verdict/reason
                     （未配置时：相邻段 bigram 相似度规则，检测"重说删前留后"）
```

- whisper-cli 定位：`ROUGHCUT_WHISPER` env（二进制或目录）→ PATH；模型：`ROUGHCUT_WHISPER_MODEL` env 或参数。所有外部进程走 core 的 runner（不变量 4）。
- 对齐：whisper 输出片段按与语音段的时间重叠归属（whisper 分段本身跟随语音活动，交叉极少）。
- LLM：`{baseUrl, apiKey, model}` 三元组（GUI 设置面板 / CLI env `ROUGHCUT_LLM_BASE_URL|KEY|MODEL`），Node 原生 fetch，提示词要求输出 JSON verdicts，宽容解析；审查为纯推荐，不自动删除。
- 纯函数边界：对齐计算、虚拟停顿合并、规则相似度都是纯函数（可单测）；whisper/LLM/文件 IO 在各自 runner 层。

## 5. 导出（export.ts）

由 `keepSegments` 生成 filtergraph：

```
[0:v]trim=start=A:end=B,setpts=PTS-STARTPTS[v0];
[0:a]atrim=start=A:end=B,asetpts=PTS-STARTPTS[a0];
...
[v0][a0][v1][a1]...concat=n=K:v=1:a=1[vout][aout]
```

- filtergraph **一律写入临时文件**经 `-filter_complex_script` 传入（Windows 命令行 8191 字符上限；口播素材常见 50+ 切点）。
- 默认编码 `libx264 -crf 18 -preset veryfast` + `aac 192k` + `+faststart`；纯音频导出走同一 keepSegments 的 atrim/concat。
- 进度：解析 ffmpeg stderr 的 `time=`，除以预期输出时长得百分比，经回调上报（CLI 进度条 / GUI 事件）。
- ffmpeg 定位次序：`ROUGHCUT_FFMPEG` 环境变量 → 系统 PATH。找不到给出安装指引（winget/scoop/官网）。

## 6. GUI 预览引擎（renderer）

- **导入时准备**：主进程提取
  1) 分析 PCM（16kHz mono s16le，计算 RMS 帧与波形 peaks，不落盘原始 PCM）；
  2) 预览 WAV（44.1kHz mono，供 `decodeAudioData`；**以 ArrayBuffer 经 IPC 传给渲染进程**——`file://` 页面对自定义协议的 `fetch` 会被 CORS 拦截，`<video>` 标签则不受限，故视频走 `rcmedia://` 协议、音频走 IPC）；
  3) 源视频编码若 Chromium 不可解码（如 HEVC）→ 生成 480p H.264 代理（`-preset ultrafast -crf 28`），H.264 源直接用原文件。
- **紧凑预览**：Web Audio 对每个保留段调度一个 `AudioBufferSourceNode`（`start(when, offset, duration)`），样本级无缝拼接；`requestAnimationFrame` 由 AudioContext 时钟反推"当前原始时间"驱动播放头在波形上跳跃前进；`<video muted>` 在段边界 seek 跟随，段内自然播放。
- **`rcmedia://` 协议必须支持 HTTP Range（206）**：Chromium 媒体栈靠 Range 请求实现 seek，返回 200 全文件会被判定为不可寻址源、所有 seek 回落到 0（表现为"画面冻在第一帧"）。协议处理器自行解析 `Range: bytes=` 并以文件流返回 206。
- **播放降级**：>1080p 或不可解码的源，播放一律用 480p 短 GOP（`-g 30`）代理，seek 即时；代理就绪前直播原片（能播则播）。缩略图 filmstrip（`fps≈1`、120p JPEG）作为 seek 间隙与代理等待期的画面保底，也渲染在波形上方作胶片条。
- **回归工具**：`electron . --smoke <video> --smoke-play` 自动导入、播放并连拍 8 帧截图，检查烧录时间码递增即可验证画面实时跟随。
- **切点试听**：即紧凑预览限定窗口——切点前后各 1.2s 的保留内容。
- 参数或 enabled 变化 → 重建调度表；音频缓冲不变，无需重新解码。

## 7. 波形渲染

- peaks：每 10ms 一对 [min, max]（归一化 s16），5 分钟素材约 3 万对，单 Canvas 全量绘制无压力。
- 双层 Canvas：底层波形（青色，删除区内降亮度），上层 overlay（红色半透明删除区、切点竖线、播放头、悬停高亮）。
- 缩放/滚动：水平 zoom 1x–32x，wheel + 拖拽；重绘按可视窗口裁剪。

## 8. 测试策略

- **单测（Vitest）**：detect/plan 纯函数——合成 RMS 序列覆盖：无停顿、全静音、停顿恰等于阈值、pad 超过 targetGap、首尾静音、禁用切点重算。
- **e2e**：`ffmpeg` 合成测试媒体（正弦音"语音段" + 数字静音"停顿"，位置已知）→ CLI `analyze` 断言切点位置（±30ms）→ `cut` 断言输出时长（±100ms）与报告一致性。
- **GUI 冒烟**：Electron `--smoke` 启动参数：加载完成后自动截图退出，CI 可跑。

## 9. 目录结构

```
roughcut/
├── CLAUDE.md            # 工程契约（稳定层）
├── docs/                # PRD / DESIGN / STATUS / design 稿
├── packages/
│   ├── core/            # @roughcut/core
│   └── cli/             # @roughcut/cli（bin: roughcut）
└── apps/
    └── desktop/         # Electron GUI（electron-vite + React）
```

### 口播画面编排

桌面按口播源路径在本机保存构图与素材排布，编辑草稿经过区间校验后生效。播放头从源时间换算为粗剪后的成片时间。定格选择使用 ffprobe 解码帧时间戳；合成时对定格之后的素材帧延后呈现时间。口播视频和音频仍按同一组保留区间生成。编排窗口的成片预览使用与导出相同的滤镜图，在当前媒体会话的临时目录内生成。

### 手动剪辑

CutPlan v5 的 manual 切点使用独立负整数 ID，按源时间（秒）保存。撤销只禁用该切点。播放和导出取所有启用删除区间的并集，自动切点或转写重算时携带手动记录。v1–v4 继续按原有语义读取。含手动剪辑的 MP4 按保留区间写入可选字幕轨；已保存的画面编排通过编排时的保留区间映射回源时间，再投影到新的成片时间。

### 字幕文字校正

CutPlan v6 在转写行中可选保存 captionParts。存在可靠词时间时，文字片段按识别词顺序保存，便于剪后过滤。无词时间时，显示文字使用整行的时间范围。批量替换逐行从末尾应用字面匹配。播放器与 MP4 字幕轨均读取同一显示文字；v1–v5 计划默认使用原始转写。

画面编排以波形选区对应的成片保留区间创建背景片段。每段可保存源裁切圆的尺寸和焦点、输出圆窗的位置和尺寸；缺少片段构图时继承已有全局参数。画布按原片比例映射指针，FFmpeg 合成与编辑器共用圆窗几何。

主播放器在保存的编排包含有效背景片段时，通过现有成片渲染入口生成会话预览。暂停定位使用源时间到成片时间的映射；播放时以渲染视频为音画时钟，反向更新波形与字幕。原片、剪点试听继续使用源素材。换素材、调整保留区间或更换构图后重新生成，释放过期预览文件。

## 多素材主轨剪辑

桌面项目格式 roughcut-project-v1 分开存储素材表和有序片段。单段沿用 CutPlan，主轨起点由前段有效时长累加。整轨预览与导出复用相同的逐段渲染、画布归一化和拼接流程。

Confirmed rough-cut plans (schema 7) store both the immediate parent intervals and their composition into original source time. Confirmation and rollback persist JSON only. The editor projects cached source waveform frames and schedules audio/video using the retained intervals. Explicit transcription extracts retained audio into its temporary 16 kHz WAV. Export projects the final intervals directly onto the original source.

### 主轨批量剪辑

多选保存在桌面会话中，批次按点击时的轨道实例及计划版本排队。静音检测复用单段参数重算逻辑；语义任务使用各实例范围内的已校对文本，结果供逐段采纳。阶段文件按素材指纹和实例 ID 隔离。

### 桌面编辑工作区

ProjectTrack 绘制一个项目时间尺。每个实例由 TrackStrip 绘制胶片与音频概览，WaveRange 将项目偏移转换为当前实例的源范围。胶片负责重排，波形负责框选，范围与文字定位共用编辑器选区。右侧检查器处理停顿和语义候选，右上保存菜单负责项目文件与当前实例阶段历史。

素材库在卡片上维护独立的选择范围，菜单命令使用打开菜单时的素材 ID 集合。多选轨道实例时保留监看器，任务检查器与结果共同占用右栏。音量作用于 Web Audio 的输出增益和编排预览播放器。项目时钟累加前序实例的有效时长，原片播放使用源时钟。

源媒体的准备与轨道实例的激活分开。主进程按源路径、大小和修改时间共用进行中的探测、音频分析、稀疏抽帧和详细胶片任务；详细胶片也供监看使用。渲染层按素材复用已解码的试听缓冲和可见概览。分割与移动仍使用原有实例的源范围及项目顺序，阶段和选择属于实例。编辑器用选择请求序号避免延迟返回的请求覆盖新选区。

主轨工具栏保留分割和编排；轨道命令位于片段右键菜单。编排从播放头开始，默认一秒。

主轨字幕以实例和保留区间投影到工程时间。CutPlan v8 的 transcript.boundaries 与 cueEdits 为可选字段。语义分析仍按原始段号决定切点，使用确认后的字幕分组理解上下文。

### 工程字幕与整轨导出
桌面工程保存成片时间上的手工字幕，以及被替换或移除的识别字幕来源。未编辑的识别字幕继续按保留区间生成。字幕面板、预览、SRT 和烧录共用工程字幕序列；烧录时再与每个片段的成片时间窗相交。整轨导出复用成片设置表单，把画质和编码速度传入合成与规格统一的编码阶段。

### 成片字幕章节

桌面一键口播审查提交结果后，章节任务对当前工程的主轨字幕投影生成快照。Codex 返回章节起始字幕行、短标题和摘要，应用将行标识还原为成片秒数。可选章节记录随项目保存，快照指纹用于判断结果是否仍适用。章节任务可独立取消和重试。

### 背景录屏导出时间

导出将成片窗口映射到背景源时钟。对可快速定位的录屏先验证解码预卷并保留实际时间戳，稀疏采样期间保持前一帧。切割、变速和定格在该时间基准上计算。背景尾段使用同一验证和合成逻辑。

### 导出接缝图层连续性

先按工程字幕区间分页再截取各片段的显示页。烧录时主画面与 PNG 字幕图层按输出帧率衔接，工程字幕区间决定可见性。圆窗输入从片段起点开始采样，使用该片段的首张保留人物帧覆盖起始采样差。

## 自适应口播粗剪（D022）

桌面主进程按源路径、大小和修改时间复用 16 kHz 单声道 PCM 的分析结果。每条录音独立初始化 [libfvad WASM](https://www.npmjs.com/package/@ozymandiasthegreat/vad/v/2.0.7)（WebRTC VAD，10 ms 帧），只保存逐帧标记和既有 RMS、峰值。npm 包标注 MIT，底层 WebRTC/libfvad 的 BSD 许可及 PATENTS 随构建写入 libfvad-NOTICES.txt。WASM 内嵌，无运行时下载或音频外发；加载失败保留手动检测。

合成样本 speechFixture 各重复 10 次（60 秒音频，Apple Silicon，Node 26）。模式 1 在 −35 / −65 dBFS 下耗时约 6 / 4 ms（仅推理，非性能承诺），首段活动截止于 1.32 / 1.47 秒，覆盖到 1.32 秒的轻声。模式 2、3 在高噪样本中止于 1.27 秒，模式 0 在第二个空隙误报较多，因此选择模式 1。

按选区取非语音第 80 分位作为底噪，人声中位数和第 75 分位至少高出底噪 4 和 8 dB 才试剪。以底噪上方 3 dB 为下界，人声第 75 分位减去至少 3 dB（或与底噪间距的 10%，取较大者）为上界，在滑杆范围内从高到低逐 dB 调用相同的停顿检测和切点规划。按原始 RMS 折算线性能量，扣除底噪并将峰值限制在人声第 99 分位，前缀和只累计语音活动帧。选取两侧留量后预计剪去这部分能量不超过 0.5% 的最高候选。该比例是工程上的风险预算，不能解释为丢字率。无可靠候选则回退手动。

人声证据只用于参数估计和录音可信度判断。低于阈值的轻声和换气与普通静音同样处理。对明显噪声突变保护前后各半秒。长空白可以在保护区两侧分别收紧。手调时按新参数重算受保护的区间。仅用两侧有稳定人声的 0.1 至 3 秒间隔推断节奏。按短隙第 60 分位估计目标，长隙第 25 分位的 65% 估计最短停顿，起落边缘的弱声持续时间调整两侧留量。保留手调字段，约束冲突时提示修正，禁用决定按原区间相交匹配。纯函数只向既有规划器开放可信窗口，继续使用中间裁剪和原片底噪。

## 口播语义审查与残余停顿（D023）

一次语义请求读取校对后的每行全文、组号、按源词排序的词表和长于目标的行内空隙。Codex 和 HTTP 共用同一输入。词序从 1 起，区间含首尾。每项必须匹配 id 和 anchor。drop 指出本行要删的词段，keep 用 id、anchor、span 标出本行或同组相邻行的承接词。gap 表示前词序号，只在输入列出的间隔中选择。旧版只有 id、anchor、reason 三个键时，仍按完整行处理。任一新字段无效都不能回退为整行删除。

剪辑端按校对后的词序回到源词界，保留词优先于所有删除建议。无法唯一还原的文本、跨素材接缝、变速、用户否决及有声风险进入试听。已剪停顿按保留区间的剩余时长计算，目标至少覆盖首尾保护量，沿用原片底噪。操作在工程快照上校验，字幕与背景按同一次历史记录恢复。已有局部补听入口保持独立，语义审查不触发新一轮 Whisper。

若 Whisper JSON 将同一个 UTF-8 字符拆入相邻 token，保留原始字节，按时间顺序合并至可解码，再与整行校验。时间为零、逆序或文字不符时放弃词段定位，不补字、不生成时间戳。

## 成片字幕自动整理（D024）

在主轨投影后，以来源片段、转录序号和源时间范围记录分组。一键口播在语义剪切后、章节分析前整理字幕，也支持单独点击自动整理。结果写入可选的 captionChanges，不改 CutPlan。每次从校对结果重建显示文本。手改后将相关分组转为锚定字幕，保留重分的相邻部分。局部重剪使来源失配时只回退该组，残缺手调标记复核。

连续窗口的间隔上限为 0.30 秒。合并上限为 28 个非空白可见字素，每秒不超过 10 个。中英口播校准中，手调样本字数中位数为 21、上四分位为 27，阅读速度第 95 百分位约为每秒 9.91 字。超过 21 字逐渐增加断句倾向。动态规划比较各断法，对孤词、句末连词和拆开的英文专名扣分。优先句末、标点及短语边界。无可靠词时只使用已有显示边界，单条超限则标记复核。字序校验仅忽略空白。

### D024 · 模型分组

旧工程保留上面的本地布局。自动整理按当前审查配置请求模型，字幕编号从 1 递增。选取可靠的 Whisper 段，任意长度均开放可靠短语词界。目标为 20–30 等效字，超过 45 字或每秒超过 10 字提示复核。人工编辑、时间重叠、超过 1.5 秒的停顿是不可跨越的边界。请求仅含编号、原文、间隔、时长和边界类型。返回组末编号、同一英文单词粘连的位置和白名单标点。单元内插入须匹配唯一原文锚点，模型无权替换字幕。新布局按第二版词界回放，旧布局仍按原规则读取。程序校验有序、全覆盖和原文守恒。分组作为可选 modelLayout 保存在 captionChanges 中，按来源锚点回放，手改与重新剪切可局部失效。内容指纹一致时直接复用。模型不可用时显示本地回退状态，已有模型布局不被失败的重试替换。

## AI 剪辑一键采纳（D028）

用户单独发起。单片段第一次用 Codex 时，将未修改的有效原文只送一次，分别校验校对与整段审查结果。局部锚点不能扩大成整段剪除。保留本地切口核验。HTTP、自定义校对和已有部分分析走原流程，跳过已完成的阶段。审批前建立候选计划，在保留区间上执行 D024。以同一编辑记录提交采纳和字幕。取消或工程变化时丢弃未提交结果。

多选及连续主轨校对时使用连续临时编号，返回后恢复片段内编号并拒绝跨片段的断句调整。联合审查只采用有合法时间边界的建议。未变化的审查快照、字幕和章节输入可以复用，手动重分析仍发起请求。模型连接检测与本地声学复核不计入正文模型请求数。

### D029 · Agent 智能粗剪与一键采纳

`auto-edit --accept-all` 和桌面版共用 16 kHz PCM 语音检测、参数推荐和粗剪阶段映射。CLI 独立包内嵌 libfvad，并附带许可声明。Whisper 只转录粗剪后保留的音频，审查需要时可在本地复查剪口。Codex 联合校对和审查仅一次，存在可分组字幕时再请求一次。整段采纳规则、分组指纹和显示时间轴由 core 共用。

剪辑计划仍以秒记录。工程保存原素材引用、确认阶段和最终字幕分组，SRT 从同一时间轴导出。结果中的 `summary.pauses` 单列粗剪统计，`summary.cuts` 仅计语义删段。每次创建新目录，写入失败时清理本次目录。未显式传入该选项时沿用原流程。
