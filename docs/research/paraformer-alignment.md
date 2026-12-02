# 中文重复起句定位实验

2026-12-01。目的为验证第二个识别器能否保留连续两次发音并指出第二次起音。本次没有修改应用运行时依赖。

## 可复现实验

- Apple M5 Pro、48 GB，原生 arm64 Python 3.11、FunASR 1.4.29、PyTorch 2.15.0、CPU 6 线程。使用 [Paraformer-zh 固定版本](https://huggingface.co/funasr/paraformer-zh/tree/d7811ee3ac581fbcfdeb37c98c6ba674028433dc)，model.pt SHA-256 为 `5bba782a5e9196166233b9ab12ba04cadff9ef9212b4ff6153ed9290ff679025`。对照为 whisper.cpp v1.8.2、large-v3-turbo，Metal，中文，完整 JSON。
- 用 macOS Tingting 分别合成「我今天」和「我今天想讲粗剪」。转为单声道 16 kHz PCM；以 5 ms 窗、16-bit PCM RMS > 50 去除每段首尾空白。前置 200 ms 静音，两段间分别加入 0、120、350 ms 静音，末尾补 300 ms。第二段样本的拼接点是本实验的起音参考，精度受裁边规则影响。
- Paraformer 从本地固定快照加载，`AutoModel(model=path, device="cpu", ncpu=6, disable_update=True)`，将 16 kHz float32 数组传给 `generate(input=audio, output_timestamp=True)`。Whisper 对相同 WAV 执行 `whisper-cli -m MODEL -l zh -f AUDIO -ojf -of OUTPUT`。按第二次出现的「我」取起点，不用字数推算。

| 两遍间隔 | 第二遍起点参考 | Paraformer 第二个「我」 | Whisper 第二个「我」 |
|---|---:|---:|---:|
| 0 ms | 980 ms | 990 ms (+10) | 漏掉一次，无法定位 |
| 120 ms | 1100 ms | 1109 ms (+9) | 880 ms (−220) |
| 350 ms | 1330 ms | 1349 ms (+19) | 1380 ms (+50) |

三个样本复用了同一对发音，只改变间隔。两套模型都将「粗剪」识别为「粗简」。另取一段 25 秒真实中文口播，本地 CPU 单次热推理 0.955 秒，输出 95 个文本单元和 95 对时间戳；此项只验证运行和耗时。模型构造 0.973 秒，均未计入 Python 进程启动与依赖导入。真实录音、模型、环境和推理结果均不随仓库发布。

## 对剪辑的意义

Paraformer 在上述三个合成样本找到了第二次发音。它的最后一个单元也越过音频末尾约 44–55 ms，真实样本越过 80 ms。原始毫秒数不能未经校验直接下发剪切。优先作为候选区间的第二个证据源，独立记录来源和置信状态；两路识别次数不同或边界冲突时降级试听。下一轮用独立录制、人工标注的自然重说、强调和自我修正样本检验保留起音和剪后听感，再决定 App 集成。
