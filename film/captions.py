"""Captions from the script text, timed by Whisper's word times: writes two-silences.srt (committed).
Each line is cut at punctuation into cues of at most 42 characters; a cue's times come from the Whisper word at the
same relative position, since the script spells numbers out and Whisper writes digits."""
import json, re

s = json.load(open("script.json")); W = json.load(open("vo/words.json")); tl = json.load(open("out/timeline.json"))
def ts(x):
    ms = round(x * 1000); return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"
cues = []
for sc in s["scenes"]:
    words, ww, v0 = sc["line"].replace("Saint Croix", "St Croix").split(), W[sc["id"]], tl["T"][sc["id"]]["voice"]
    chunks, cur = [], []
    for w in words:
        if cur and len(" ".join(cur + [w])) > 42: chunks.append(cur); cur = []
        cur.append(w)
        if re.search(r"[.?!]$", w) or (re.search(r"[,:]$", w) and len(" ".join(cur)) > 18): chunks.append(cur); cur = []
    if cur: chunks.append(cur)
    i = 0
    for c in chunks:
        a = ww[min(len(ww) - 1, round(i * len(ww) / len(words)))][1]
        i += len(c)
        b = ww[min(len(ww) - 1, round(i * len(ww) / len(words)) - 1)][2]
        cues.append((v0 + a, v0 + max(b, a + 0.8), " ".join(c)))
with open("two-silences.srt", "w") as f:
    for k, (a, b, t) in enumerate(cues, 1):
        nxt = cues[k][0] if k < len(cues) else b
        f.write(f"{k}\n{ts(a)} --> {ts(min(b + 0.15, nxt - 0.02))}\n{t}\n\n")
print("captions", len(cues))
