"""Reproduce the 99-image pediatric wrist check in docs/fracture-models.md."""
import argparse
import csv
from collections import Counter
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import onnxruntime as ort
from PIL import Image

MODEL = Path("public/models/wrist-yolov7-fp16.onnx")


def select_images(split):
    seen = set()
    with split.open(encoding="utf-8") as stream:
        for row in csv.DictReader(stream):
            patient = int(row["patient_id"])
            if (250 <= patient < 1500 and patient not in seen
                    and row["initial_exam"] == "1.0" and row["projection"] == "1"
                    and not row["diagnosis_uncertain"] and not row["cast"]):
                seen.add(patient)
                yield row["filestem"]


def preprocess(path):
    # Use the high byte of the 16-bit source. Replicate the app's bilinear resize.
    with Image.open(path) as image:
        pixels = np.asarray(image)
    if pixels.ndim != 2 or pixels.max() <= 255:
        raise ValueError(f"Expected original grayscale wrist film at {path}")
    gray = (pixels // 256).astype(np.float32)
    h, w = gray.shape

    def indices(size):
        d = np.maximum(0, (np.arange(640) + 0.5) * size / 640 - 0.5)
        i = d.astype(int)
        return i, np.minimum(i + 1, size - 1), d - i

    x, x1, dx = indices(w)
    y, y1, dy = indices(h)
    horizontal = gray[:, x] * (1 - dx) + gray[:, x1] * dx
    resized = horizontal[y, :] * (1 - dy[:, None]) + horizontal[y1, :] * dy[:, None]
    plane = np.floor(resized + 0.5).astype(np.float32) / 255
    return np.stack([plane] * 3)[None]


def iou(box, annotation):
    x, y, w, h = annotation
    left, top, right, bottom = box
    width = max(0, min(right, x + w/2) - max(left, x - w/2))
    height = max(0, min(bottom, y + h/2) - max(top, y - h/2))
    intersection = width * height
    return intersection / ((right-left) * (bottom-top) + w*h - intersection)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("split", type=Path)
    parser.add_argument("annotations", type=Path)
    parser.add_argument("images", type=Path, help="Directory of extracted PNGs from images_part1.zip")
    args = parser.parse_args()
    for path, expected in (
        (args.split, "9d0152573e78b6cbba24e2999bad115951472159c53ffa8f9cc5757a06b37df2"),
        (args.annotations, "eac47bc5dfc01c1487289df53fc6bbfbfefd2e4a3bbcdeaa1b2dd73fe202919a"),
        (MODEL, "7688d5b70057a12dc90e902924e37274187da338d8b684272ad7763d82b6e3e2"),
    ):
        if sha256(path.read_bytes()).hexdigest() != expected:
            raise ValueError(f"Unexpected checksum for {path}")
    selected = list(select_images(args.split))
    if len(selected) != 99:
        raise ValueError("Unexpected test subset")
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    session = ort.InferenceSession(str(MODEL), options, providers=["CPUExecutionProvider"])
    counts = Counter()
    annotated = predicted = matched = localized = 0
    with ZipFile(args.annotations) as archive:
        for stem in selected:
            labels = archive.read(f"yolov5/labels/{stem}.txt").decode().splitlines()
            targets = [list(map(float, line.split()[1:])) for line in labels if line.startswith("3 ")]
            tensor = preprocess(args.images / f"{stem}.png")
            rows = session.run(["detections"], {"images": tensor})[0]
            if rows.ndim != 2 or rows.shape[1] != 14 or not np.isfinite(rows).all():
                raise ValueError("Invalid predictions")
            boxes = [(d[:4] / 640).clip(0, 1) for d in sorted(rows, key=lambda r: -r[4])
                     if d[5] == 3 and d[4] > np.float32(0.30)]
            counts[bool(targets), bool(boxes)] += 1
            annotated += len(targets)
            predicted += len(boxes)
            before = matched
            for box in boxes:
                if not targets:
                    break
                scores = [iou(box, target) for target in targets]
                if max(scores) >= 0.50:
                    targets.pop(int(np.argmax(scores)))
                    matched += 1
            localized += int(matched > before)
    print("Images by (annotated, marked)", counts)
    print("Annotations, boxes, matches, images with a match", annotated, predicted, matched, localized)


if __name__ == "__main__":
    main()
