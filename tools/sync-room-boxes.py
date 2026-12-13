"""
Copy the boxes a Blender room script prints (a line starting "BOXES {...}") into a scene's interactables, so the
tap boxes and the examine close-ups match the model after it changes (docs/17).

    blender -b --factory-startup --python art/blender/room_nainai.py -- apps/web/public/models/house/room_nainai.glb > var/room.log
    py -X utf8 tools/sync-room-boxes.py var/room.log data/scenes/nainai-living-room.json

Only interactables whose `model` names a printed node change; their position and size are rewritten.
"""
import json
import sys

log, scene_path = sys.argv[1], sys.argv[2]
line = next(l for l in open(log, encoding="utf8", errors="replace") if l.startswith("BOXES "))
boxes = json.loads(line[len("BOXES "):])
raw = open(scene_path, encoding="utf8", newline="").read()
crlf = "\r\n" in raw
scene = json.loads(raw)
changed = []
for it in scene["interactables"]:
    b = boxes.get(it.get("model") or "")
    size = [max(0.02, v) for v in b["size"]] if b else None  # a sheet of paper still gets a tappable box
    if b and (it["position"] != b["position"] or it["size"] != size):
        it["position"], it["size"] = b["position"], size
        changed.append(it["id"])
out = json.dumps(scene, indent=2, ensure_ascii=False) + "\n"
open(scene_path, "w", encoding="utf8", newline="").write(out.replace("\n", "\r\n") if crlf else out)
print(f"{len(changed)} updated: {', '.join(changed) or 'none'}")
