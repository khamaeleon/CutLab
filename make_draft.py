"""제1화.mov → 무음/필러 컷 + 자막 + 9:16 흐린 배경 CapCut 드래프트 생성.

사용: python3 make_draft.py <whisper.json> <silence.txt> <원본영상> <템플릿 드래프트 폴더> <새 드래프트 이름>
CapCut이 꺼져 있을 때 실행할 것.
"""
import copy, json, os, re, shutil, sys, time, uuid

WHISPER, SILENCE, SRC, TEMPLATE, NAME = sys.argv[1:6]
SRC_DUR_US = int(float(os.popen(f'ffprobe -v error -show_entries format=duration -of csv=p=0 "{SRC}"').read()) * 1e6)
SRC_W, SRC_H = 1920, 1080
CANVAS_W, CANVAS_H = 1080, 1920

FILLERS = {"어", "음", "으음", "어어", "음음", "엄", "흠", "에", "아아", "어..", "음.."}
MERGE_GAP = 0.45   # 이보다 짧은 단어 사이 틈은 붙임 (초)
PAD_BEFORE, PAD_AFTER = 0.08, 0.15
MIN_SEG = 0.30
SUB_MAX_CHARS = 16


def uid():
    return str(uuid.uuid4()).upper()


def us(t):
    return int(round(t * 1e6))


# ---------- 1. 말하는 구간 계산 ----------
silences = []
cur = None
for line in open(SILENCE):
    m = re.search(r"silence_start: ([\d.]+)", line)
    if m:
        cur = float(m.group(1))
    m = re.search(r"silence_end: ([\d.]+)", line)
    if m and cur is not None:
        silences.append((cur, float(m.group(1))))
        cur = None


def inside_silence(s, e):
    return any(a - 0.05 <= s and e <= b + 0.05 for a, b in silences)


words = []
HALLUCINATIONS = ("자막 by", "다음 영상에서", "아멘", "시청해 주셔서")
for seg in json.load(open(WHISPER))["segments"]:
    if any(h in seg["text"] for h in HALLUCINATIONS) or seg.get("compression_ratio", 0) > 2.4:
        continue  # Whisper 환각(반복·자막 크레딧 문구) 제외
    for w in seg.get("words", []):
        txt = w["word"].strip()
        if not txt or w["end"] <= w["start"]:
            continue
        if inside_silence(w["start"], w["end"]):  # 무음 속 환각 단어
            continue
        bare = txt.strip(".,?!~… ")
        w = {"text": txt, "start": w["start"], "end": w["end"], "filler": bare in FILLERS}
        words.append(w)

spoken = [w for w in words if not w["filler"]]
keeps = []
for w in spoken:
    s, e = max(0.0, w["start"] - PAD_BEFORE), w["end"] + PAD_AFTER
    if keeps and s - keeps[-1][1] < MERGE_GAP:
        keeps[-1][1] = max(keeps[-1][1], e)
    else:
        keeps.append([s, e])
# 필러 단어가 구간 안에 남아 있으면 그 부분을 도려냄
for w in words:
    if not w["filler"]:
        continue
    out = []
    for s, e in keeps:
        if w["start"] > s + 0.05 and w["end"] < e - 0.05 and (w["end"] - w["start"]) > 0.15:
            out += [[s, w["start"]], [w["end"], e]]
        else:
            out.append([s, e])
    keeps = out
src_end = SRC_DUR_US / 1e6
keeps = [[s, min(e, src_end)] for s, e in keeps if min(e, src_end) - s >= MIN_SEG]
if os.environ.get("KEEPS_FILE"):
    # 외부에서 정한 [시작, 끝](초) 구간 목록을 순서대로 이어 붙임 (공백 압축, 하이라이트 등)
    _raw = json.load(open(os.environ["KEEPS_FILE"]))
    keeps = [[float(k[0]), min(float(k[1]), src_end)] for k in _raw]
    KEEP_VOLS = [float(k[2]) if len(k) > 2 else 1.0 for k in _raw]  # 3번째 값: 원본 소리 음량(B롤 등)
elif os.environ.get("NO_CUT"):
    keeps = [[0.0, src_end]]
elif os.environ.get("SILENCE_ONLY"):
    # 완화 모드: 실제 오디오가 조용한 구간(SILENCE 파일, 예: 1.5초 이상)만 잘라냄. 필러·대사 없는 장면은 유지.
    MARGIN = 0.3
    keeps, pos = [], 0.0
    for a, b in silences:
        if b - a > 2 * MARGIN:
            if a + MARGIN - pos >= MIN_SEG:
                keeps.append([pos, a + MARGIN])
            pos = b - MARGIN
    if src_end - pos >= MIN_SEG:
        keeps.append([pos, src_end])

# 원본 시각 → 새 타임라인 시각
offsets, t = [], 0.0
for s, e in keeps:
    offsets.append((s, e, t))
    t += e - s
TOTAL = t


def remap(x):
    for s, e, o in offsets:
        if s <= x <= e:
            return o + (x - s)
    return None


# ---------- 2. 자막 줄 만들기 ----------
subs, buf = [], []


def flush():
    if not buf:
        return
    a, b = remap(buf[0]["start"]), remap(buf[-1]["end"])
    if a is not None and b is not None and b > a:
        subs.append([a, b, " ".join(x["text"] for x in buf)])
    buf.clear()


for w in spoken:
    if buf and (len(" ".join(x["text"] for x in buf + [w])) > SUB_MAX_CHARS
                or remap(w["start"]) is None or remap(buf[-1]["end"]) is None
                or not (0 <= remap(w["start"]) - remap(buf[-1]["end"]) <= 0.6)):
        flush()
    buf.append(w)
    if re.search(r"[.?!]$", w["text"]):
        flush()
flush()
subs.sort()
for i in range(len(subs) - 1):  # 짧은 틈은 다음 자막까지 이어서 깜빡임 방지
    if subs[i + 1][0] - subs[i][1] < 0.3:
        subs[i][1] = subs[i + 1][0]

# ---------- 3. 드래프트 JSON ----------
tpl = json.load(open(os.path.join(TEMPLATE, "draft_info.json")))
tm = tpl["materials"]
seg_tpl = tpl["tracks"][0]["segments"][0]
vid_tpl = tm["videos"][0]
aux_tpl = {k: tm[k][0] for k in ["speeds", "placeholder_infos", "canvases", "sound_channel_mappings",
                                   "material_colors", "vocal_separations", "material_animations"]}
fade_tpl = tm["audio_fades"][0]

d = copy.deepcopy(tpl)
for k, v in d["materials"].items():
    if isinstance(v, list):
        v.clear()
M = d["materials"]
d["canvas_config"] = {"ratio": "9:16", "width": CANVAS_W, "height": CANVAS_H, "background": None}
d["duration"] = us(TOTAL)
d["name"] = ""

vtrack = copy.deepcopy(tpl["tracks"][0]); vtrack["id"] = uid(); vtrack["segments"] = []
local_mid = vid_tpl["local_material_id"]
cursor = 0
for s, e, o in offsets:
    vid = copy.deepcopy(vid_tpl)
    vid.update(id=uid(), path=SRC, material_name=os.path.basename(SRC), width=SRC_W, height=SRC_H,
               duration=SRC_DUR_US, has_audio=True, unique_id="", local_material_id=local_mid)
    fade = copy.deepcopy(fade_tpl); fade["id"] = uid(); vid["audio_fade"] = fade
    if os.environ.get("CROP_Y"):  # "위,아래" 비율(0~1). 원본에 박힌 레터박스 제거용
        cy0, cy1 = (float(v) for v in os.environ["CROP_Y"].split(","))
        vid["crop"] = {"upper_left_x": 0.0, "upper_left_y": cy0, "upper_right_x": 1.0, "upper_right_y": cy0,
                       "lower_left_x": 0.0, "lower_left_y": cy1, "lower_right_x": 1.0, "lower_right_y": cy1}
    M["videos"].append(vid); M["audio_fades"].append(fade)
    refs = []
    for k, a in aux_tpl.items():
        a = copy.deepcopy(a); a["id"] = uid()
        if k == "canvases":
            if os.environ.get("BG_COLOR"):  # 예: #000000 → 위아래를 단색으로
                a.update(type="canvas_color", color=os.environ["BG_COLOR"], blur=0.0)
            else:
                a.update(type="canvas_blur", blur=0.375)
        M[k].append(a); refs.append(a["id"])
    seg = copy.deepcopy(seg_tpl)
    dur = us(e - s)
    seg.update(id=uid(), material_id=vid["id"], extra_material_refs=refs,
               source_timerange={"start": us(s), "duration": dur},
               target_timerange={"start": cursor, "duration": dur})
    _sc = float(os.environ.get("VIDEO_SCALE", "1.0"))  # 1보다 크면 확대해서 좌우를 잘라냄
    seg["clip"]["scale"] = {"x": _sc, "y": _sc}
    seg["uniform_scale"] = {"on": True, "value": _sc}
    seg["clip"]["transform"] = {"x": 0.0, "y": 0.0}
    if "KEEP_VOLS" in globals():
        v = KEEP_VOLS[len(vtrack["segments"])]
        seg["volume"] = v; seg["last_nonzero_volume"] = v
    vtrack["segments"].append(seg)
    cursor += dur
d["duration"] = cursor

# 텍스트 클립 생성 (자막·제목 공용)
def add_text(track, text, a, b, y, size=9.0, color=(1.0, 1.0, 1.0), render_index=14000, track_index=1):
    anim = copy.deepcopy(aux_tpl["material_animations"]); anim["id"] = uid()
    M["material_animations"].append(anim)
    content = {"text": text, "styles": [{
        "fill": {"alpha": 1.0, "content": {"render_type": "solid", "solid": {"alpha": 1.0, "color": list(color)}}},
        "strokes": [{"content": {"render_type": "solid", "solid": {"alpha": 1.0, "color": [0.0, 0.0, 0.0]}}, "width": 0.08}],
        "font": {"id": "", "path": ""}, "size": size, "bold": True, "range": [0, len(text)]}]}
    tmat = {"id": uid(), "type": "text", "content": json.dumps(content, ensure_ascii=False),
            "font_size": size, "text_size": 30, "text_color": "#%02X%02X%02X" % tuple(int(c * 255) for c in color),
            "border_color": "#000000",
            "border_width": 0.08, "border_alpha": 1.0, "bold_width": 0.0, "alignment": 1, "typesetting": 0,
            "line_spacing": 0.02, "letter_spacing": 0.0, "line_max_width": 0.82, "global_alpha": 1.0,
            "check_flag": 15, "base_content": "", "name": "", "words": {"start_time": [], "end_time": [], "text": []},
            "fonts": [], "font_path": "", "font_name": "", "background_alpha": 1.0, "background_color": "",
            "background_style": 0, "has_shadow": False, "add_type": 0, "text_alpha": 1.0,
            "recognize_type": 0, "sub_type": 0, "shape_clip_x": False, "shape_clip_y": False,
            "use_effect_default_color": True, "is_rich_text": False, "language": ""}
    M["texts"].append(tmat)
    seg = copy.deepcopy(seg_tpl)
    for k in ["is_tone_modify", "reverse", "intensifies_audio", "cartoon", "hdr_settings"]:
        seg.pop(k, None)
    seg.update(id=uid(), material_id=tmat["id"], extra_material_refs=[anim["id"]], source_timerange=None,
               target_timerange={"start": us(a), "duration": max(us(b - a), 100000)},
               render_index=render_index, track_render_index=track_index, volume=1.0)
    seg["clip"] = {"scale": {"x": 1.0, "y": 1.0}, "rotation": 0.0, "transform": {"x": 0.0, "y": y},
                   "flip": {"vertical": False, "horizontal": False}, "alpha": 1.0}
    track["segments"].append(seg)


# 자막 트랙
ttrack = {"id": uid(), "type": "text", "segments": [], "flag": 0, "attribute": 0, "name": "", "is_default_name": True}
for a, b, text in subs:
    add_text(ttrack, text, a, b, y=-0.62)
d["tracks"] = [vtrack, ttrack]

# 첫 화면 제목 (TITLE="1줄|2줄", TITLE_SEC 동안 위쪽에 크게)
if os.environ.get("TITLE"):
    title_track = {"id": uid(), "type": "text", "segments": [], "flag": 0, "attribute": 0, "name": "", "is_default_name": True}
    lines = os.environ["TITLE"].split("|")
    sec = float(os.environ.get("TITLE_SEC", "3"))
    ys = [0.66, 0.53][:len(lines)] if len(lines) > 1 else [0.62]
    colors = [(1.0, 1.0, 1.0), (1.0, 0.85, 0.0)]  # 1줄 흰색, 2줄 노란색
    for i, (line, y) in enumerate(zip(lines, ys)):
        add_text(title_track, line, 0, min(sec, d["duration"] / 1e6), y=y, size=13.0,
                 color=colors[i % 2], render_index=15000 + i, track_index=2)
    d["tracks"].append(title_track)

# 오디오 클립 생성 (배경음악·나레이션 공용). BGM_TEMPLATE=오디오가 들어있는 기존 드래프트 폴더
_atpl = None
def add_audio(track, path, pos, dur, vol, fade_in=0, fade_out=0, src_start=0):
    global _atpl
    if _atpl is None:
        at = json.load(open(os.path.join(os.environ["BGM_TEMPLATE"], "draft_info.json")))
        aseg = [t for t in at["tracks"] if t["type"] == "audio"][0]["segments"][0]
        aux = {k: [x for x in at["materials"][k] if x["id"] in aseg["extra_material_refs"]][0]
               for k in ["speeds", "placeholder_infos", "audio_fades", "beats", "sound_channel_mappings", "vocal_separations"]}
        _atpl = (aseg, at["materials"]["audios"][0], aux)
    aseg_tpl, amat_tpl, aux_a = _atpl
    # CapCut은 다운로드 폴더 등 일부 위치의 파일을 못 읽어서 ~/Movies/CapCut/BGM 으로 복사해 씀
    safe_dir = os.path.expanduser("~/Movies/CapCut")
    if not os.path.abspath(path).startswith(safe_dir):
        os.makedirs(os.path.join(safe_dir, "BGM"), exist_ok=True)
        dst_p = os.path.join(safe_dir, "BGM", os.path.basename(path)); shutil.copy(path, dst_p); path = dst_p
    full = int(float(os.popen(f'ffprobe -v error -show_entries format=duration -of csv=p=0 "{path}"').read()) * 1e6)
    amat = copy.deepcopy(amat_tpl)
    amat.update(id=uid(), name=os.path.basename(path), path=path, duration=full, type="extract_music",
                unique_id="", music_id=str(uuid.uuid4()), local_material_id=str(uuid.uuid4()))
    M["audios"].append(amat)
    refs = []
    for k, a in aux_a.items():
        a = copy.deepcopy(a); a["id"] = uid()
        if k == "audio_fades":
            a.update(fade_in_duration=fade_in, fade_out_duration=fade_out)
        M[k].append(a); refs.append(a["id"])
    seg = copy.deepcopy(aseg_tpl)
    dur = min(dur, full - src_start)
    seg.update(id=uid(), material_id=amat["id"], extra_material_refs=refs, volume=vol, last_nonzero_volume=vol,
               source_timerange={"start": src_start, "duration": dur}, target_timerange={"start": pos, "duration": dur},
               track_render_index=1)
    track["segments"].append(seg)
    return dur


def new_audio_track():
    return {"id": uid(), "type": "audio", "segments": [], "flag": 0, "attribute": 0, "name": "", "is_default_name": True}


# 나레이션 (NARRATION=[{"file":..., "keep": keeps 순번, "text": 자막}] — 해당 구간 시작 0.3초 뒤에 재생)
if os.environ.get("NARRATION"):
    ntrack = new_audio_track()
    for n in json.load(open(os.environ["NARRATION"])):
        at_s = offsets[n["keep"]][2] + 0.3
        nd = add_audio(ntrack, n["file"], us(at_s), 60 * 10**6, 1.0)
        if n.get("text"):
            # CapCut이 자동 줄바꿈을 안 해서 16자 이내 조각으로 나누고, 글자 수 비율로 시간 배분
            chunks, cur = [], ""
            for wd in n["text"].split():
                if cur and len(cur) + 1 + len(wd) > SUB_MAX_CHARS:
                    chunks.append(cur); cur = wd
                else:
                    cur = (cur + " " + wd).strip()
                if re.search(r"[.?!]$", cur):
                    chunks.append(cur); cur = ""
            if cur:
                chunks.append(cur)
            total_len, t0 = sum(len(c) for c in chunks), at_s
            for c in chunks:
                t1 = t0 + nd / 1e6 * len(c) / total_len
                add_text(ttrack, c, t0, t1, y=-0.62, color=(1.0, 0.85, 0.0))
                t0 = t1
    ttrack["segments"].sort(key=lambda x: x["target_timerange"]["start"])
    d["tracks"].append(ntrack)

# 배경음악 (BGM=파일, BGM_VOL=음량 배율). 곡이 짧으면 반복, 끝에서 2초 페이드아웃
if os.environ.get("BGM"):
    btrack = new_audio_track()
    vol = float(os.environ.get("BGM_VOL", "0.18"))
    pos, total = 0, d["duration"]
    while pos < total:
        pos += add_audio(btrack, os.environ["BGM"], pos, total - pos, vol,
                         fade_in=500000 if pos == 0 else 0, fade_out=2000000)
    d["tracks"].append(btrack)
else:
    d["tracks"].append(new_audio_track())

# ---------- 4. 폴더 만들기 ----------
root = os.path.dirname(TEMPLATE.rstrip("/"))
dst = os.path.join(root, NAME)
assert not os.path.exists(dst), f"이미 있음: {dst}"
shutil.copytree(TEMPLATE, dst, ignore=shutil.ignore_patterns("*.bak", "*.tmp", "mini_draft.json", "draft_cover.jpg"))
old_tl, new_tl = tpl["id"], uid()
proj = json.load(open(os.path.join(dst, "Timelines/project.json")))
old_proj, new_proj = proj["id"], uid()
d["id"] = new_tl
now_us = int(time.time() * 1e6)
for dirpath, _, files in os.walk(dst):
    for f in files:
        p = os.path.join(dirpath, f)
        if f.endswith(".json"):
            s = open(p, encoding="utf-8").read()
            if old_tl in s or old_proj in s:
                open(p, "w", encoding="utf-8").write(s.replace(old_tl, new_tl).replace(old_proj, new_proj))
os.rename(os.path.join(dst, "Timelines", old_tl), os.path.join(dst, "Timelines", new_tl))
blob = json.dumps(d, ensure_ascii=False)
for p in [os.path.join(dst, "draft_info.json"), os.path.join(dst, "Timelines", new_tl, "draft_info.json")]:
    open(p, "w", encoding="utf-8").write(blob)

meta = json.load(open(os.path.join(dst, "draft_meta_info.json")))
draft_id = uid()
meta.update(draft_fold_path=dst, draft_id=draft_id, draft_name=NAME, tm_duration=d["duration"],
            tm_draft_create=now_us, tm_draft_modified=now_us, draft_cover="")
for grp in meta["draft_materials"]:
    if grp["type"] == 0:
        for it in grp["value"]:
            if it["metetype"] == "video":
                it.update(file_Path=SRC, extra_info=os.path.basename(SRC), width=SRC_W, height=SRC_H,
                          duration=SRC_DUR_US, roughcut_time_range={"duration": SRC_DUR_US, "start": 0},
                          import_time=now_us // 10**6, import_time_ms=now_us, create_time=now_us // 10**6)
json.dump(meta, open(os.path.join(dst, "draft_meta_info.json"), "w"), ensure_ascii=False)

rp = os.path.join(root, "root_meta_info.json")
shutil.copy(rp, rp + f".before-{NAME}")
r = json.load(open(rp))
entry = copy.deepcopy(r["all_draft_store"][0])
entry.update(draft_fold_path=dst, draft_id=draft_id, draft_name=NAME, draft_cover="",
             draft_json_file=os.path.join(dst, "draft_info.json"), tm_draft_create=now_us,
             tm_draft_modified=now_us, tm_duration=d["duration"], draft_timeline_materials_size=0)
r["all_draft_store"].insert(0, entry)
r["draft_ids"] = r.get("draft_ids", 0) + 1
json.dump(r, open(rp, "w"), ensure_ascii=False)

# SRT도 같이 (CapCut '로컬 자막 가져오기' 대비용)
def ts(x):
    ms = int(round(x * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"
with open(os.path.join(os.path.dirname(os.path.abspath(WHISPER)), f"{NAME}.srt"), "w") as f:
    for i, (a, b, text) in enumerate(subs, 1):
        f.write(f"{i}\n{ts(a)} --> {ts(b)}\n{text}\n\n")

print(f"원본 {SRC_DUR_US/1e6/60:.1f}분 → 편집본 {TOTAL/60:.1f}분, 컷 {len(keeps)}개, 자막 {len(subs)}줄, "
      f"필러 제거 {sum(w['filler'] for w in words)}개")
print("드래프트:", dst)
