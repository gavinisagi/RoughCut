"""JSON-lines bridge for the optional local Qwen forced aligner."""
import json
import sys

import torch
from qwen_asr import Qwen3ForcedAligner

device = "mps" if torch.backends.mps.is_available() else "cpu"
model = Qwen3ForcedAligner.from_pretrained(
    sys.argv[1], dtype=torch.float32, device_map=device
)
for line in sys.stdin:
    try:
        request = json.loads(line)
        result = model.align(audio=request["wav"], text=request["text"], language="Chinese")[0]
        words = [dict(text=w.text, start=w.start_time, end=w.end_time) for w in result]
        print(json.dumps(dict(words=words), ensure_ascii=False), flush=True)
    except Exception as error:
        print(json.dumps(dict(error=type(error).__name__)), flush=True)
