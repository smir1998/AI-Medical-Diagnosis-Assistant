"""Extract frozen DINOv2 features from local radiographs. No images leave the machine."""
import hashlib
import io
import csv
import re
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

ENCODER_HASH = "f22797eabf810a75e41de68d378541ebea372122b25c4ce3ef25ff618250c20a"
SIZE = 224


def preprocess(raw):
    with Image.open(io.BytesIO(raw)) as image:
        if image.mode.startswith("I"):
            gray = Image.fromarray((np.asarray(image) // 256).astype("uint8"))
        else:
            gray = image.convert("L")
        # Keep the whole radiograph. Browser and Python use the same separable filter.
        pixels = np.asarray(gray.resize((SIZE, SIZE), Image.Resampling.BILINEAR))
        x = pixels.astype(np.float32) / 255
        tensor = np.stack([(x - m) / s for m, s in zip(
            (0.485, 0.456, 0.406), (0.229, 0.224, 0.225))])
        return tensor, hashlib.sha256(pixels.tobytes()).hexdigest()


def extract(records, read, model, cache):
    if hashlib.sha256(model.read_bytes()).hexdigest() != ENCODER_HASH:
        raise ValueError("Unexpected DINOv2 encoder")
    config = ort.SessionOptions()
    config.intra_op_num_threads = 3
    config.add_session_config_entry("session.intra_op.allow_spinning", "0")
    session = ort.InferenceSession(str(model), config, providers=["CPUExecutionProvider"])
    cache.mkdir(parents=True, exist_ok=True)
    todo = [row for row in records if not (cache / (row["id"] + ".npz")).is_file()]
    for start in range(0, len(todo), 4):
        batch = todo[start:start+4]
        images, digests = zip(*(preprocess(read(r)) for r in batch))
        features = session.run(["last_hidden_state"], {"pixel_values": np.stack(images)})[0]
        if features.shape != (len(batch), 257, 384) or not np.isfinite(features).all():
            raise ValueError("Unexpected encoder output")
        for r, f, digest in zip(batch, features, digests):
            extra = {"patches": f[1:]} if "boxes" in r else {}
            np.savez(cache / (r["id"] + ".npz"), digest=digest,
                     cls=f[0], mean=f[1:].mean(axis=0), **extra)
        if start % 200 == 0:
            print(start, "/", len(todo), flush=True)


def wrist_records(root):
    rows = []
    for file in sorted(root.glob("*/wrist/*/*/*.png")):
        split, _, patient, label, _ = file.parts[-5:]
        if split not in ("train", "valid", "test") or label not in ("Positive", "Negative"):
            raise ValueError(file)
        rows.append(dict(id=file.stem, file=file, group=patient, split=split, label=int(label == "Positive")))
    if len(rows) != 6020:
        raise ValueError(f"Expected 6020 BoneFract wrist films, found {len(rows)}")
    return rows


def multan_records(archive):
    rows = []
    for file in sorted(archive.namelist()):
        if not file.lower().endswith(".jpg"):
            continue
        label = {"Normal": 0, "Fracture": 1}[Path(file).parent.name]
        rows.append(dict(id="multan-" + hashlib.sha256(file.encode()).hexdigest(),
                         file=file, label=label))
    if len(rows) != 193:
        raise ValueError("Expected 193 Multan images")
    return rows


def hip_records(root):
    classes = {"Normal": 0, "Intertrochantric fracture": 1, "Neck of femur fracture": 1}
    rows = []
    for file in sorted(root.glob("*/*"), key=lambda f: f.as_posix().lower()):
        if file.suffix.lower() not in (".png", ".jpg"):
            continue
        key = file.relative_to(root).as_posix()
        # Keep repeated numeric filename prefixes together, including KA-prefixed exports.
        group = str(int(re.search(r"\d+", file.stem)[0]))
        rows.append(dict(id="hip-" + hashlib.sha256(key.encode()).hexdigest(), group=group,
                         file=file, label=classes[file.parent.name]))
    if len(rows) != 768:
        raise ValueError("Expected 768 KAUH-HipFX images")
    return rows


def read_boxes(raw):
    boxes = [list(map(float, line.split()[1:])) for line in raw.decode().splitlines() if line.strip()]
    if any(len(b) != 4 or not all(0 <= x <= 1 for x in b) for b in boxes):
        raise ValueError("Invalid annotation")
    return boxes


def shoulder_records(archive):
    rows = []
    for file in sorted(archive.namelist()):
        if "/images/Fracture_Shoulder.v2i.yolov8_" not in file or not file.endswith(".jpg"):
            continue
        label = file.replace("/images/", "/labels/")[:-4] + ".txt"
        group = re.search(r"patient\d+", file)[0]
        # Respect the patient partition in the source filenames, not the mixed archive folders.
        split = "test" if "yolov8_test_" in file else "train"
        rows.append(dict(id="shoulder-" + hashlib.sha256(file.encode()).hexdigest(),
                         group=group, file=file, boxes=read_boxes(archive.read(label)), split=split))
    if len(rows) != 730 or not all(r["boxes"] for r in rows):
        raise ValueError("Expected 730 annotated shoulder images")
    return rows


def graz_records(root, annotations):
    rows = []
    with (root / "dataset.csv").open(encoding="utf-8-sig") as stream:
        for r in csv.DictReader(stream):
            if float(r["age"]) < 18 or r["diagnosis_uncertain"] or r["cast"]:
                continue
            stem = r["filestem"]
            labels = annotations.read("yolov5/labels/" + stem + ".txt").decode().splitlines()
            rows.append(dict(id="graz-" + stem, file=root / (stem + ".png"),
                             group="graz-" + r["patient_id"], label=int(any(x.startswith("3 ") for x in labels))))
    if len(rows) != 59:
        raise ValueError("Unexpected 18+ subset")
    return rows


def fracatlas_records(archive):
    files = {Path(f).name: f for f in archive.namelist() if f.endswith(".jpg")}
    rows = []
    for r in csv.DictReader(archive.read("FracAtlas/dataset.csv").decode().splitlines()):
        if r["mixed"] != "0" or (r["shoulder"] != "1" and r["hip"] != "1"):
            continue
        stem = Path(r["image_id"]).stem
        # Truncated JPEGs excluded by the original data cleaning split.
        if stem in {"IMG0004079", "IMG0004084", "IMG0004098"}:
            continue
        row = dict(id=stem, file=files[r["image_id"]], label=int(r["fractured"]))
        if r["shoulder"] == "1":
            row["boxes"] = read_boxes(archive.read("FracAtlas/Annotations/YOLO/" + stem + ".txt"))
        rows.append(row)
    return rows
