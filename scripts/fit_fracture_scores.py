"""Fit per-region logistic models on FracAtlas validation logits, then evaluate once on test.

Run from the project root with Python 3.10+, numpy, Pillow and onnxruntime.
See docs/fracture-models.md for data sources. Images stay outside the repository.
"""
import argparse
import csv
import hashlib
import io
import json
import math
from pathlib import Path
import zipfile

import numpy as np
import onnxruntime as ort
from PIL import Image

MODEL = Path("public/models/fracatlas-fracture-int8.onnx")
OUTPUT = Path("src/data/fractureCalibration.json")
REGIONS = ("hand", "leg")
# Fixed before test inference. Treat intermediate results as inconclusive.
LOW, HIGH = 0.10, 0.50
LEGACY_CUTOFF = 0.096791435


def check_file(path, digest):
    with path.open("rb") as f:
        h = hashlib.sha256()
        for block in iter(lambda: f.read(1024 * 1024), b""):
            h.update(block)
    if h.hexdigest() != digest:
        raise ValueError(f"Unexpected file checksum for {path}")


def preprocess(jpeg):
    with Image.open(io.BytesIO(jpeg)) as image:
        gray = image.convert("L")
        w, h = gray.size
        width, height = [max(1, int(v * 384 / max(w, h) + 0.5)) for v in (w, h)]
        square = Image.new("L", (384, 384))
        square.paste(gray.resize((width, height), Image.Resampling.BILINEAR),
                     ((384 - width) // 2, (384 - height) // 2))
        gray = np.asarray(square, dtype=np.float32) / 255
        return np.stack([(gray - mean) / std for mean, std in zip(
            (0.485, 0.456, 0.406), (0.229, 0.224, 0.225))])[None]


def fit(logits, labels):
    # Platt scaling with a small L2 penalty on the slope. Do not weight by class.
    x = np.column_stack([logits, np.ones(len(labels))])
    beta = np.array([1., 0.])
    penalty = np.diag([0.01, 0.])
    for _ in range(50):
        p = 1 / (1 + np.exp(-x @ beta))
        hessian = (x.T * (p * (1 - p))) @ x + penalty
        step = np.linalg.solve(hessian, x.T @ (p - labels) + penalty @ beta)
        beta -= step
        if np.max(np.abs(step)) < 1e-9:
            break
    if not np.isfinite(beta).all() or beta[0] <= 0:
        raise ValueError("Invalid fitted parameters")
    return dict(slope=round(float(beta[0]), 8), intercept=round(float(beta[1]), 8),
                validationImages=len(labels), positives=int(labels.sum()))


def arrays(rows, region):
    subset = [r for r in rows if r["region"] == region]
    return (np.array([float(r["logit"]) for r in subset]),
            np.array([int(r["label"]) for r in subset]))


def train(rows):
    if len(rows) != 489:
        raise ValueError("Expected all 489 hand and leg validation images")
    model = {region: fit(*arrays(rows, region)) for region in REGIONS}
    model["low"], model["high"] = LOW, HIGH
    OUTPUT.write_text(json.dumps(model, indent=2) + "\n", encoding="utf-8")
    print(model, flush=True)
    return model


def evaluate(rows, model):
    if len(rows) != 487:
        raise ValueError("Expected all 487 hand and leg test images")
    for region in REGIONS:
        x, y = arrays(rows, region)
        old = 1 / (1 + np.exp(-x))
        new = 1 / (1 + np.exp(-(x * model[region]["slope"] + model[region]["intercept"])))
        print(region, "Brier (raw, adjusted)", *(round(float(np.mean((v-y)**2)), 4) for v in (old, new)))
        for label in (1, 0):
            mask = y == label
            print("label", label, "original flags", int((old[mask] >= LEGACY_CUTOFF).sum()),
                  "adjusted counts [low, indeterminate, high]",
                  np.histogram(new[mask], bins=[0, LOW, HIGH, 1])[0].tolist())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("split", type=Path)
    args = parser.parse_args()
    check_file(args.archive, "b67ec2d290a022b3dcf47f78e9a37f7edcc80592c0571f439355bf00bd9f0e23")
    check_file(args.split, "9b7ee767b8b72b0bb99b2201f7a3b68efb6ebc1a2b1e149b881f39018100bc82")
    check_file(MODEL, "01cd35e3efba5596e045c8cb28246cffd165b734933547d2e5aecc9c173565d8")
    with args.split.open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    groups = [{r["split_group"] for r in rows if r["split"] == s} for s in ("train", "val", "test")]
    if any(a & b for i, a in enumerate(groups) for b in groups[:i]):
        raise ValueError("Image groups cross splits")
    opts = ort.SessionOptions()
    opts.log_severity_level = 3
    opts.intra_op_num_threads = 3
    opts.add_session_config_entry("session.intra_op.allow_spinning", "0")
    session = ort.InferenceSession(str(MODEL), opts, providers=["CPUExecutionProvider"])
    with zipfile.ZipFile(args.archive) as archive:
        paths = {Path(path).name: path for path in archive.namelist() if path.endswith(".jpg")}

        def score(split):
            selected = [r for r in rows if r["split"] == split and r["region"] in REGIONS]
            for row in selected:
                pixels = preprocess(archive.read(paths[row["image_id"]]))
                logit = float(session.run(None, {"image": pixels})[0][0, 0])
                if not math.isfinite(logit):
                    raise ValueError("Non-finite score")
                row["logit"] = logit
            return selected

        model = train(score("val"))
        evaluate(score("test"), model)


if __name__ == "__main__":
    main()
