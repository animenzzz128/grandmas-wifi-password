"""
Design 奶奶's voice (docs/17) with Qwen3-TTS, open source (Apache 2.0), on your own GPU: no account, no API key.

Qwen3-TTS VoiceDesign makes a voice from a written description. A description gives a slightly different voice every
time, so the game designs her once, keeps the clip you like as her reference, and clones it (the Base model) for every
line after that. Same voice, every line.

Setup (once; about 5 GB with the models, needs an NVIDIA GPU with ~8 GB+):
    uv venv --python 3.12 var/tts/.venv
    uv pip install --python var/tts/.venv/Scripts/python.exe qwen-tts soundfile
    uv pip install --python var/tts/.venv/Scripts/python.exe --reinstall "torch==2.11.0" "torchaudio==2.11.0" --index-url https://download.pytorch.org/whl/cu128
  (The GPU build of PyTorch goes in last: qwen-tts otherwise pulls a CPU-only one. Tested on an RTX 5070 Ti, Windows.)

Run (from the repo root):
    var/tts/.venv/Scripts/python.exe tools/design-nainai-voice.py design            every voice -> var/voice-design/nainai-A..H.wav
    var/tts/.venv/Scripts/python.exe tools/design-nainai-voice.py design --only B --seed 7   one again, another take (or several: --only E,F)
    var/tts/.venv/Scripts/python.exe tools/design-nainai-voice.py age E --amount 1.5  an older-sounding copy of take E (audio effects)
    var/tts/.venv/Scripts/python.exe tools/design-nainai-voice.py keep B             that clip becomes her voice (apps/server/voices/)
    var/tts/.venv/Scripts/python.exe tools/design-nainai-voice.py try                three game lines in the kept voice
    var/tts/.venv/Scripts/python.exe tools/design-nainai-voice.py bank               record her voice bank (see bank() below)

The voice bank (`bank`) records, once, every line of hers that is fixed in data, plus a few short sounds per mood, into
apps/web/public/voice/nainai/. The game plays those files for free, every visit; a reply the model words fresh shows as
text with one of her mood sounds ("哎哟……"), so no line costs money to speak. First list the lines:
    npx tsx tools/voice-bank-lines.mts nainai > var/voice-design/nainai-bank-lines.json
Each clip is checked by speech recognition (Whisper) and recorded again if it doesn't say its line. Clips already in the
bank are kept, so after a data change only new lines are recorded. Extra setup: uv pip install ... zhconv
"""
import argparse
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "var" / "voice-design"
VOICES = ROOT / "apps" / "server" / "voices"

# What she says in every design take: her own words, so you hear her, not a narrator.
SAMPLE = (
    "哎哟，乖囡你来啦！快坐快坐，外面冷吧？桌上有桃酥，奶奶都数过了，别以为我不知道。"
    "我跟你讲，你爷爷那个人啊，年轻的时候在屋顶上养了十几只鸽子，天一亮就上去喂，比上班还准时。"
    "哎，你看我，一说起来就停不下来。你想问什么就问吧。"
)

# Four ways to describe the same woman: 周玉兰, born 1949 in Shanghai, chatty, teasing, soft-hearted.
DESIGNS = {
    "A": "七十多岁的上海老奶奶，说普通话，带一点上海口音。声音温暖慈祥，略带沙哑，语速偏慢，不紧不慢，"
         "说着说着自己先笑了，像在客厅里一边喝热茶一边给孙子讲往事。自然、生活化，不像播音员。",
    "B": "七十七岁的上海奶奶，嗓音偏细，有一点老年人的轻微颤音，说普通话带上海腔。性格嘴硬心软、爱开玩笑，"
         "语气俏皮又有点唠叨，句尾常常往上扬，语速中等偏慢。像真实的家里老人，不是配音演员。",
    "C": "一位七十多岁的老年女性，嗓音偏低，带着岁月的沙哑和气声，说普通话，略带吴语口音。语调柔和，"
         "节奏缓慢，常有停顿和轻轻的笑声，亲切又有点絮叨。",
    "D": "女，77岁，上海人，说带上海口音的普通话。中低音，声音有些沙哑，气息偏弱，有轻微颤音。"
         "语速慢，语气慈祥、爱笑、略带调侃。生活化，不要播音腔。",
    # A-D sounded too young (team feedback, 2026-12-11): E-H push age much harder.
    "E": "一位八十多岁的上海老太太，声音明显苍老：嗓子发干、沙哑，音色薄而松，带着老年人特有的颤音。"
         "说话气短，一句话中间要换好几次气，偶尔有点漏风。语速很慢，拖着尾音，语气慈祥又爱唠叨。"
         "绝对不是年轻人或中年人的声音，也不是播音腔。",
    "F": "很老的老奶奶，快八十岁了，满口假牙，说话含糊一点、有点漏气。声音嘶哑、苍老、发颤，音调偏低，"
         "中气不足，说几个字就停一下喘口气，笑起来是低低的、哑哑的笑声。说普通话，带上海口音。",
    "G": "A very old Chinese grandmother, about 80, from Shanghai, speaking Mandarin with a Shanghai accent. "
         "Her voice is clearly aged: thin, dry and raspy, with a noticeable elderly tremor and wobble on long vowels. "
         "Weak breath support, she pauses to take small breaths mid-sentence, slow and drawling, soft chuckles. "
         "Warm and teasing. Definitely not young or middle-aged, not a narrator.",
    "H": "女，82岁，老年音色，嗓音苍老沙哑、干涩，带明显颤抖，音量偏小，气息很弱，常常停顿换气。"
         "语速非常慢，咬字有点松，尾音拖长。性格慈祥、爱开玩笑。像真实的高龄老人在家里聊天。",
    # E was picked, but "not Shanghai enough, not old enough" (2026-12-12): I-L keep E's age and spell the accent out.
    "I": "一位八十多岁的上海老太太，说一口很重的上海普通话（沪普）：平舌翘舌不分，'是'说成'丝'，前后鼻音不分，"
         "声调平平的、带吴语的软糯腔调，句尾爱带'伐''啦''呀'。声音苍老、干哑、发颤，气短，说几句就要喘口气，"
         "语速很慢。一听就是上海弄堂里土生土长的老阿婆，不是播音腔。",
    "J": "上海本地老阿婆，八十二岁，平时只讲上海话，普通话讲得很吃力，带着浓浓的上海腔：咬字软、"
         "翘舌音全发成平舌，语调像吴语一样一句一句往下落。嗓子沙哑苍老、颤巍巍的，气息很弱，慢吞吞的，慈祥又爱唠叨。",
    "K": "A very old woman from Shanghai, about 82, who grew up speaking Shanghainese (Wu Chinese) and speaks "
         "Mandarin with a heavy Shanghai accent: soft, flat Wu-style tones, no retroflex sounds, slurred nasal endings. "
         "Her voice is very aged, dry, raspy and trembling, with weak breath and frequent small pauses. Very slow, warm, teasing.",
    "L": "用上海话（沪语）来讲。一位八十多岁的上海老太太，嗓音苍老沙哑、发颤，气息很弱，语速很慢，"
         "语气慈祥、爱唠叨，像在弄堂里跟孙子讲老早的事体。",
}

# I-L read a sample in her Shanghai way of talking (伐, 啦, 老早): the words carry some of the accent too.
SAMPLE_SH = (
    "哎哟，乖囡侬来啦！快坐快坐，外头冷伐？台子上有桃酥，奶奶都数过了，覅以为我不晓得。"
    "我跟你讲，你爷爷那个人啊，老早在屋顶上养了十几只鸽子，天一亮就上去喂，比上班还准时。"
    "哎，你看我，一讲起来就停不下来。你想问啥就问吧。"
)
SAMPLE_FOR = {k: SAMPLE_SH for k in "IJKL"}

# Lines from the game for `try`: a memory, a deflection, a nudge.
TRY_LINES = [
    "1972年国庆节，就是你爷爷把缝纫机扛回家的第二年，我们在弄堂里摆了四桌喜酒，你爷爷喝得脸比喜字还红。",
    "密码？奶奶连眼镜放哪儿都记不住。你问我以前的事，那些我记得清。",
    "电话号码我是真记不住。电话机上贴着号码条，冰箱门上你爸爸也贴过通讯录，你去找找。",
]


# Short sounds by mood, for replies the model words fresh: only a feeling, never a fact, so they fit any reply.
MOOD_LINES = {
    "happy": ["呵呵呵。", "哎哟，好呀。", "乖囡哦。"],
    "teasing": ["嘿嘿，侬呀。", "小滑头。", "哼哼，想得美。"],
    "nostalgic": ["唉，老早的事体了……", "让我想想啊……", "那辰光啊……"],
    "confused": ["啊？", "嗯……啥？", "侬讲啥？"],
    "suspicious": ["嗯？", "侬想做啥？", "哼……"],
    "worried": ["哎哟哟……", "哎呀，当心点。", "唉……"],
    "sleepy": ["哈……困了。", "嗯……眼睛睁不开了。", "哈欠……"],
}
BANK = ROOT / "apps" / "web" / "public" / "voice" / "nainai"


def load(name: str):
    import torch
    from qwen_tts import Qwen3TTSModel

    if not torch.cuda.is_available():
        sys.exit("No CUDA GPU found: Qwen3-TTS needs one (see the setup in this file).")
    return Qwen3TTSModel.from_pretrained(name, device_map="cuda:0", dtype=torch.bfloat16)


def design(only: list[str] | None, seed: int) -> None:
    import soundfile as sf
    import torch

    model = load("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign")
    OUT.mkdir(parents=True, exist_ok=True)
    for key, instruct in DESIGNS.items():
        if only and key not in only:
            continue
        torch.manual_seed(seed)
        wavs, sr = model.generate_voice_design(text=SAMPLE_FOR.get(key, SAMPLE), language="Chinese", instruct=instruct)
        path = OUT / f"nainai-{key}.wav"
        sf.write(path, wavs[0], sr)
        print(f"{key}: {path}  ({len(wavs[0]) / sr:.1f} s)")
    print("\nListen, then keep one:  tools/design-nainai-voice.py keep <A-L>")


def age(key: str, amount: float) -> None:
    """
    Make a take sound older with plain signal processing (free, no model): play it a little slower and lower,
    as voices drop and slow with age, then add the wobble of an old voice, a slow vibrato and tremolo.
    `amount` 1 is gentle; 2 is a lot.
    """
    import numpy as np
    import soundfile as sf
    import torch
    import torchaudio.functional as AF

    src = OUT / f"nainai-{key}.wav"
    if not src.exists():
        sys.exit(f"No {src}: run `design` first.")
    x, sr = sf.read(src, dtype="float32")
    if x.ndim > 1:
        x = x.mean(axis=1)
    # Slower and lower together, like a record played a touch slow: 5% per step of `amount`.
    rate = 1 - 0.05 * amount
    y = AF.resample(torch.from_numpy(x), sr, int(sr / rate)).numpy()
    n = np.arange(len(y))
    t = n / sr
    # Vibrato: a slow, uneven pitch waver (an old voice can't hold a note), made with a moving delay.
    wobble = np.sin(2 * np.pi * 5.2 * t) + 0.5 * np.sin(2 * np.pi * 3.1 * t + 1.3)
    depth = 0.012 * amount * sr / (2 * np.pi * 5.2)  # about 1.2% pitch swing per step
    pos = np.clip(n - depth * (1 + wobble / 1.5), 0, len(y) - 1)
    y = np.interp(pos, n, y)
    # Tremolo: the breath shaking the loudness a little.
    y = y * (1 - 0.08 * amount * (0.5 + 0.5 * np.sin(2 * np.pi * 5.7 * t)))
    y = y / max(1e-6, np.abs(y).max()) * 0.9
    tag = f"{key}-aged{amount:g}".replace(".", "_")
    path = OUT / f"nainai-{tag}.wav"
    sf.write(path, y.astype("float32"), sr)
    print(f"{tag}: {path}  ({len(y) / sr:.1f} s)   keep it with: keep {tag}")


def keep(key: str) -> None:
    src = OUT / f"nainai-{key}.wav"
    if not src.exists():
        sys.exit(f"No {src}: run `design` first.")
    VOICES.mkdir(parents=True, exist_ok=True)
    shutil.copy(src, VOICES / "nainai.wav")
    base = key.split("-")[0]  # "E-aged1" is take E with the aging effect
    (VOICES / "nainai.json").write_text(
        json.dumps({"ref_text": SAMPLE_FOR.get(base, SAMPLE), "design": DESIGNS[base], "take": key, "model": "Qwen3-TTS-12Hz-1.7B-VoiceDesign"}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf8",
    )
    print(f"Kept {key} as {VOICES / 'nainai.wav'} (with its transcript in nainai.json).")


def try_lines() -> None:
    import soundfile as sf

    ref = VOICES / "nainai.wav"
    if not ref.exists():
        sys.exit("Keep a voice first: tools/design-nainai-voice.py keep <A-L>")
    meta = json.loads((VOICES / "nainai.json").read_text(encoding="utf8"))
    model = load("Qwen/Qwen3-TTS-12Hz-1.7B-Base")
    prompt = model.create_voice_clone_prompt(ref_audio=str(ref), ref_text=meta["ref_text"])
    wavs, sr = model.generate_voice_clone(text=TRY_LINES, language=["Chinese"] * len(TRY_LINES), voice_clone_prompt=prompt)
    for i, w in enumerate(wavs, 1):
        path = OUT / f"nainai-line-{i}.wav"
        sf.write(path, w, sr)
        print(f"{path}  ({len(w) / sr:.1f} s)")


def _norm(text: str) -> str:
    """Simplified characters only, no punctuation or spaces: what speech recognition is compared on."""
    import re
    import zhconv

    return re.sub(r"[^0-9a-z\u4e00-\u9fff]", "", zhconv.convert(text, "zh-cn").lower())


def bank(tries: int, only: list[str] | None = None) -> None:
    """Record every fixed line and the mood sounds in the kept voice; check each with Whisper; write the manifest."""
    import difflib
    import hashlib

    import numpy as np
    import soundfile as sf
    import torch
    import torchaudio.functional as AF
    from transformers import pipeline

    src = OUT / "nainai-bank-lines.json"
    if not src.exists():
        sys.exit(f"No {src}: npx tsx tools/voice-bank-lines.mts nainai > var/voice-design/nainai-bank-lines.json")
    lines = json.loads(src.read_text(encoding="utf8"))["lines"]
    meta = json.loads((VOICES / "nainai.json").read_text(encoding="utf8"))
    BANK.mkdir(parents=True, exist_ok=True)
    manifest_path = BANK / "manifest.json"
    old = json.loads(manifest_path.read_text(encoding="utf8")) if manifest_path.exists() else {}
    same_voice = old.get("take") == meta.get("take")

    file_of = lambda text: hashlib.sha1(text.encode("utf8")).hexdigest()[:12] + ".mp3"
    wanted = list(dict.fromkeys(lines + [t for ts in MOOD_LINES.values() for t in ts]))
    moods = set(t for ts in MOOD_LINES.values() for t in ts)
    # Reuse: a clip already recorded in this voice is kept; only new or changed lines are recorded.
    todo = [t for t in wanted if not (same_voice and (BANK / file_of(t)).exists()) or (only and t in only)]
    print(f"{len(wanted)} clips in the bank, {len(todo)} to record (voice {meta.get('take')}).")

    model = load("Qwen/Qwen3-TTS-12Hz-1.7B-Base")
    prompt = model.create_voice_clone_prompt(ref_audio=str(VOICES / "nainai.wav"), ref_text=meta["ref_text"])
    asr = pipeline("automatic-speech-recognition", model="openai/whisper-small", device=0, torch_dtype=torch.float16)

    def heard(w, sr) -> str:
        y = AF.resample(torch.from_numpy(np.asarray(w, dtype="float32")), sr, 16000).numpy()
        return asr({"raw": y, "sampling_rate": 16000}, generate_kwargs={"language": "chinese", "task": "transcribe"})["text"]

    def trimmed(w, sr):
        w = np.asarray(w, dtype="float32")
        hop = int(sr * 0.02)
        e = np.array([np.sqrt((w[i : i + hop] ** 2).mean()) for i in range(0, max(1, len(w) - hop), hop)])
        loud = np.where(e > 0.03 * (e.max() or 1))[0]
        if len(loud):
            w = w[max(0, (loud[0] - 5) * hop) : min(len(w), (loud[-1] + 10) * hop)]
        return w / max(1e-6, float(np.abs(w).max())) * 0.9

    failed = []
    pending = todo
    for attempt in range(1, tries + 1):
        if not pending:
            break
        torch.manual_seed(1949 + attempt * 101)
        retry = []
        for i in range(0, len(pending), 8):
            batch = pending[i : i + 8]
            wavs, sr = model.generate_voice_clone(text=batch, language=["Chinese"] * len(batch), voice_clone_prompt=prompt)
            for text, w in zip(batch, wavs):
                w = trimmed(w, sr)
                secs = len(w) / sr
                got = heard(w, sr)
                score = difflib.SequenceMatcher(None, _norm(text), _norm(got)).ratio()
                # Mood sounds are mostly sighs and "嗯", which recognition can't spell: check only their length.
                ok = (0.3 < secs < 5) if text in moods else (score >= 0.8 and secs < 2.5 + 0.5 * len(text))
                if ok or attempt == tries:
                    sf.write(BANK / file_of(text), w, sr, format="MP3")
                    if not ok:
                        failed.append((text, got, score))
                else:
                    retry.append(text)
                print(f"  try {attempt} {'ok ' if ok else 'BAD'} {score:.2f} {secs:4.1f}s  {text[:24]}  | heard: {got[:24]}")
        pending = retry

    manifest = {
        "take": meta.get("take"),
        "lines": {t: file_of(t) for t in lines if (BANK / file_of(t)).exists()},
        "moods": {m: [file_of(t) for t in ts if (BANK / file_of(t)).exists()] for m, ts in MOOD_LINES.items()},
    }
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", encoding="utf8")
    size = sum(f.stat().st_size for f in BANK.glob("*.mp3"))
    print(f"\nBank: {len(manifest['lines'])} lines + {sum(map(len, manifest['moods'].values()))} mood sounds, {size / 1e6:.1f} MB in {BANK}")
    if failed:
        print(f"{len(failed)} still unclear after {tries} tries (kept; listen to these):")
        for text, got, score in failed:
            print(f"  {score:.2f}  {text}  | heard: {got}")


def grains(count: int = 32) -> None:
    """
    Cut her voice into short syllables for the cute babble (Animal Crossing style, docs/17): every line she says,
    the model's fresh replies too, plays as quick syllables of her own voice, one per character, for free.
    Takes the syllable peaks from the recorded bank clips, keeps the voiced ones (vowels, not hiss), and writes one
    sprite file plus its offsets: apps/web/public/voice/nainai/grains.wav (WAV: an MP3 would shift the offsets) and grains.json.
    """
    import numpy as np
    import soundfile as sf

    files = sorted(BANK.glob("*.mp3"))
    if not files:
        sys.exit("No bank clips: run `bank` first.")
    cands = []
    for f in files:
        if f.name.startswith("grains"):
            continue
        x, sr = sf.read(f, dtype="float32")
        x = x.mean(axis=1) if x.ndim > 1 else x
        hop = int(sr * 0.01)
        rms = np.array([np.sqrt((x[i : i + hop] ** 2).mean()) for i in range(0, len(x) - hop, hop)])
        if not len(rms):
            continue
        sm = np.convolve(rms, np.ones(5) / 5, mode="same")
        top = sm.max()
        last = -100
        for i in range(2, len(sm) - 2):
            if sm[i] >= sm[i - 1] and sm[i] >= sm[i + 1] and sm[i] > 0.45 * top and i - last >= 15:
                last = i
                a, b = (i - 5) * hop, (i + 6) * hop  # 110 ms around the peak: one syllable's vowel
                if a < 0 or b > len(x):
                    continue
                g = x[a:b].copy()
                zcr = np.mean(np.abs(np.diff(np.sign(g)))) / 2  # low for vowels, high for hiss
                cands.append((zcr, -float(np.sqrt((g**2).mean())), f.name, g, sr))
    cands.sort(key=lambda c: (c[0], c[1]))
    # Voiced first, then spread over many clips so the syllables differ.
    chosen, per_clip = [], {}
    for c in cands:
        if per_clip.get(c[2], 0) >= 2:
            continue
        per_clip[c[2]] = per_clip.get(c[2], 0) + 1
        chosen.append(c)
        if len(chosen) >= count:
            break
    sr = chosen[0][4]
    gap = np.zeros(int(sr * 0.05), dtype="float32")
    fade = int(sr * 0.012)
    parts, offsets, t = [], [], 0.0
    for zcr, _, name, g, _ in chosen:
        g = g / max(1e-6, float(np.abs(g).max())) * 0.85
        g[:fade] *= np.linspace(0, 1, fade)
        g[-fade:] *= np.linspace(1, 0, fade)
        offsets.append([round(t, 4), round(len(g) / sr, 4)])
        parts += [g, gap]
        t += (len(g) + len(gap)) / sr
    sf.write(BANK / "grains.wav", np.concatenate(parts), sr, subtype="PCM_16")
    (BANK / "grains.json").write_text(json.dumps({"file": "grains.wav", "grains": offsets}) + "\n", encoding="utf8")
    print(f"{len(offsets)} syllables from {len(per_clip)} clips, zcr {chosen[0][0]:.3f}..{chosen[-1][0]:.3f} -> {BANK / 'grains.wav'}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("step", choices=["design", "age", "keep", "try", "bank", "grains"])
    ap.add_argument("--tries", type=int, default=3, help="for bank: records per line before keeping an unclear one")
    ap.add_argument("--amount", type=float, default=1, help="for age: 1 gentle, 2 a lot")
    ap.add_argument("key", nargs="?", help="A-L (or E-aged1), for keep")
    ap.add_argument("--only", help="design just these, e.g. E or E,F,G")
    ap.add_argument("--seed", type=int, default=1949)
    a = ap.parse_args()
    if a.step == "design":
        design([k.strip().upper() for k in a.only.split(",")] if a.only else None, a.seed)
    elif a.step == "age":
        age((a.key or "").upper(), a.amount)
    elif a.step == "keep":
        keep((a.key or "").upper().replace("AGED", "aged"))
    elif a.step == "bank":
        bank(a.tries)
    elif a.step == "grains":
        grains()
    else:
        try_lines()
