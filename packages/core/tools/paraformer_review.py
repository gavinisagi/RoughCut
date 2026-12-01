"""Offline secondary alignment for RoughCut. All times in returned rows are source seconds."""
import contextlib
import json
import sys
import unicodedata
from pathlib import Path


def norm(text):
    return "".join(c for c in unicodedata.normalize("NFKC", text).lower() if c.isalnum())


def recognize(model_dir, wav):
    import soundfile as sf
    from funasr import AutoModel
    model = AutoModel(model=model_dir, device="cpu", ncpu=6, disable_update=True, disable_pbar=True)
    words = []
    with sf.SoundFile(wav) as audio:
        rate = audio.samplerate
        assert rate == 16000 and audio.channels == 1
        while audio.tell() < len(audio):
            offset = audio.tell() / rate
            chunk = audio.read(rate * 25, dtype="float32")
            result = model.generate(input=chunk, output_timestamp=True, disable_pbar=True)[0]
            text, times = result.get("text", "").split(), result.get("timestamp", [])
            if len(text) != len(times):
                continue
            for token, (start, end) in zip(text, times):
                if norm(token) and 0 <= start < end <= len(chunk) / rate * 1000:
                    words.append((norm(token), offset + start / 1000, offset + end / 1000))
    return words


def split_restart(row):
    # Split only when Whisper itself timed the second occurrence.
    units = [t for t in row.get("tokens", []) if not t["text"].startswith("[_") and norm(t["text"])]
    text = row["text"].strip()
    if "".join(norm(t["text"]) for t in units) != norm(text):
        return [row]
    for i in range(1, len(units)):
        prefix = "".join(norm(t["text"]) for t in units[:i])
        if len(prefix) > 12:
            break
        if len(prefix) < 2 or not norm(text)[len(prefix):].startswith(prefix):
            continue
        boundary = units[i].get("offsets", {}).get("from", -1)
        if not row["offsets"]["from"] < boundary < row["offsets"]["to"]:
            continue
        pos = next((j for j in range(1, len(text)) if norm(text[:j]) == prefix), None)
        if pos is not None:
            return [dict(text=text[:pos], offsets=dict(row["offsets"], to=boundary)),
                    dict(text=text[pos:], offsets=dict(row["offsets"], **{"from": boundary}))]
    return [row]


def compare(row, words, duration):
    offsets = row.get("offsets") or {}
    start, end = offsets.get("from", -1)/1000, offsets.get("to", -1)/1000
    text = row["text"]
    out = dict(start=start, end=end, text=text, alignment="时间或文字不一致，请试听")
    if not 0 <= start < end <= duration:
        out.update(start=0, end=0, timingUnavailable=True)
        return out
    local = [w for w in words if w[2] >= start-.8 and w[1] <= end+.8]
    target = norm(text)
    matches = []
    for i, (_, begin, _) in enumerate(local):
        value = ""
        for word, _, finish in local[i:]:
            value += word
            if value == target:
                matches.append((begin, finish))
            if not target.startswith(value) or value == target:
                break
    if len(matches) == 1:
        a, b = matches[0]
        out.update(paraStart=a, paraEnd=b)
        if max(abs(a-start), abs(b-end)) <= .080 + 1e-8:
            out["alignment"] = "两路一致"
    return out


if __name__ == "__main__":
    model_dir, wav, transcript, output = sys.argv[1:]
    with contextlib.redirect_stdout(sys.stderr):
        words = recognize(model_dir, wav)
    import soundfile as sf
    duration = sf.info(wav).duration
    rows = []
    for row in json.loads(Path(transcript).read_text(errors="replace"))["transcription"]:
        if row.get("text", "").strip():
            for piece in split_restart(row) if row.get("offsets") else [row]:
                aligned = compare(piece, words, duration)
                rows.append(dict(aligned, id=len(rows)+1, dropped=False))
    Path(output).write_text(json.dumps(rows, ensure_ascii=False))
