"""Train three regional heads on frozen DINOv2 features. See docs/orthopedics.md."""
import argparse
import hashlib
import json
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

import numpy as np

from ortho_features import (extract, fracatlas_records, graz_records, hip_records, multan_records,
                            shoulder_records, wrist_records)

MODEL = Path("public/models/dinov2-small.onnx")
OUTPUT = Path("src/data/orthoHeads.json")


def stable(value):
    return hashlib.sha256(value.encode()).hexdigest()


def load(rows, cache):
    for r in rows:
        with np.load(cache / (r["id"] + ".npz")) as data:
            r["hash"] = str(data["digest"])
            if "boxes" in r:
                r["x"] = data["patches"]
            else:
                r["x"] = np.concatenate([data["cls"], data["mean"]]).astype(float)
    return rows


def deduplicate(rows):
    # Remove conflicts and keep one identical input, preferring original test assignments.
    by_digest = defaultdict(list)
    for r in rows:
        by_digest[r["hash"]].append(r)
    kept = []
    for group in by_digest.values():
        if len({r.get("label") for r in group}) != 1:
            continue
        kept.append(min(group, key=lambda r: ({"test": 0, "valid": 1}.get(r.get("split"), 2), r["id"])))
    return kept


def partitions(rows):
    result = [[r for r in rows if r["split"] == s] for s in ("train", "valid", "test")]
    for key in ("group", "hash"):
        sets = [{r[key] for r in subset} for subset in result]
        if any(a & b for i, a in enumerate(sets) for b in sets[:i]):
            raise ValueError(f"Split overlap on {key}")
    return result


def split_by_group(rows, wrist=False):
    groups = defaultdict(list)
    for r in rows:
        groups[r["group"]].append(r)
    for y in (0, 1):
        ids = sorted((k for k, v in groups.items() if max(r["label"] for r in v) == y), key=stable)
        for i, group in enumerate(ids):
            if wrist:
                split = "test" if i % 2 == 0 else "train"
            else:
                split = "test" if i % 10 < 2 else "valid" if i % 10 < 4 else "train"
            for r in groups[group]:
                r["split"] = split


def vector(w):
    return [round(float(v), 9) for v in w]


def logistic(rows):
    # Penalized logistic regression on CLS + mean patch features. Fold standardization
    # into the parameters for direct application to unmodified browser outputs.
    features = np.stack([r["x"] for r in rows])
    y = np.array([r["label"] for r in rows])
    mean = features.mean(0)
    scale = np.maximum(features.std(0), 1e-6)
    x = np.column_stack([(features - mean) / scale, np.ones(len(y))])
    w = np.zeros(x.shape[1])
    reg = np.eye(len(w)) * 0.1
    reg[-1, -1] = 0
    for _ in range(25):
        scores = 1 / (1 + np.exp(-np.clip(x @ w, -50, 50)))
        h = x.T @ (x * (scores * (1 - scores))[:, None]) / len(y) + reg
        step = np.linalg.solve(h, x.T @ (scores - y) / len(y) + reg @ w)
        w -= step
        if np.max(np.abs(step)) < 1e-8:
            break
    weights = w[:-1] / scale
    return dict(weights=vector(weights), bias=float(w[-1] - weights @ mean))


def score(rows, head):
    x = np.stack([r["x"] for r in rows])
    return 1 / (1 + np.exp(-(x @ head["weights"] + head["bias"])))


def auc(y, scores):
    pos = scores[y == 1, None]
    neg = scores[y == 0]
    if not len(pos) or not len(neg):
        return None
    return round(float(np.mean((pos > neg) + 0.5 * (pos == neg))), 4)


def metrics(rows, head):
    y = np.array([r["label"] for r in rows])
    v = score(rows, head)
    pos = v >= 0.5
    return dict(n=len(y), positive=int(y.sum()), auc=auc(y, v),
                tp=int(pos[y == 1].sum()), fp=int(pos[y == 0].sum()),
                fn=int((~pos[y == 1]).sum()), tn=int((~pos[y == 0]).sum()))


def fit_image(rows, external):
    train, valid, test = partitions(rows)
    head = logistic(train)
    stats = dict(train=len(train), trainPositive=sum(r["label"] for r in train),
                 valid=metrics(valid, head), test=metrics(test, head))
    hashes = {r["hash"] for r in rows}
    for name, subset in external.items():
        clean = deduplicate([r for r in subset if r["hash"] not in hashes])
        stats[name] = metrics(clean, head)
    return head, stats


def mask(boxes):
    a = (np.arange(16) + 0.5) / 16
    x, y = np.meshgrid(a, a)
    inside = np.zeros((16, 16), dtype=bool)
    for cx, cy, w, h in boxes:
        inside |= (np.abs(x-cx) <= w/2) & (np.abs(y-cy) <= h/2)
    return inside.ravel()


def fit_shoulder(rows, external):
    # Learn patch membership in an annotation, never an image-level binary label.
    train, _, test = partitions(deduplicate(rows))
    size = 385
    gram = np.zeros((size, size))
    rhs = np.zeros(size)
    for r in train:
        x = np.column_stack([r["x"], np.ones(256)])
        gram += x.T @ x
        rhs += x.T @ mask(r["boxes"])
    gram[:-1, :-1] += np.eye(size - 1) * len(train) * 256 * 0.01
    params = np.linalg.solve(gram, rhs)
    head = dict(weights=vector(params[:-1]), bias=float(params[-1]))
    scores = lambda r: r["x"] @ head["weights"] + head["bias"]
    # Fix a display floor from train patches outside boxes.
    background = np.concatenate([scores(r)[~mask(r["boxes"])] for r in train])
    head["floor"] = float(np.quantile(background, 0.995))
    head["ceiling"] = float(np.quantile(background, 0.9999))

    def localize(subset):
        hits = shown = qualified = center = 0
        for r in subset:
            v = scores(r)
            m = mask(r["boxes"])
            hit = bool(m[np.argmax(v)])
            display = bool(np.max(v) > head["floor"])
            hits += int(hit)
            shown += int(display)
            qualified += int(hit and display)
            center += int(m[8*16 + 8])
        return dict(n=len(subset), peakInside=hits, displayed=shown, displayedInside=qualified, center=center)

    hashes = {r["hash"] for r in rows}
    clean = deduplicate([r for r in external if r["hash"] not in hashes])
    stats = dict(train=len(train), groups=len({r["group"] for r in train}),
                 testGroups=len({r["group"] for r in test}), test=localize(test),
                 externalPositive=localize([r for r in clean if r["label"]]),
                 externalNegative=localize([r for r in clean if not r["label"]]))
    return head, stats


def train_wrist(bone, graz, spot, multan):
    # Fit on BoneFract training and a patient-disjoint portion with verified adult ages.
    split_by_group(graz, wrist=True)
    all_wrist = deduplicate(bone + graz)
    train, valid, test = partitions(all_wrist)
    head = logistic(train)
    seen = {r["hash"] for r in all_wrist}
    stats = dict(train=len(train), trainPositive=sum(r["label"] for r in train),
                 ageKnownTrain=sum(r["group"].startswith("graz-") for r in train),
                 valid=metrics(valid, head),
                 test=metrics([r for r in test if not r["group"].startswith("graz-")], head),
                 multan=metrics(deduplicate([r for r in multan if r["hash"] not in seen]), head),
                 ageKnownTest=metrics([r for r in test if r["group"].startswith("graz-")], head))
    if spot:
        if {r["hash"] for r in spot} & {r["hash"] for r in all_wrist}:
            raise ValueError("Spot check duplicates")
        stats["spot"] = metrics(spot, head)
    return head, stats


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, help="Local data directory, see docs/orthopedics.md")
    args = parser.parse_args()
    root = args.root
    cache = root / "ortho-cache"
    hip = hip_records(root / "ortho-kauh/Dataset")
    bone = wrist_records(root / "ortho-bone/BoneFract A Bone Fracture Dataset")
    with ZipFile(root / "wrist-annotations.zip") as annotations:
        graz = graz_records(root / "ortho-18", annotations)
    examples = ["Radiograph_of_Barton's_fracture.jpg", "X-ray_of_normal_wrist_by_dorsoplantar_projection.jpg",
                "X-ray_of_normal_wrist_by_lateral_projection.jpg"]
    spot = [dict(id="spot-" + Path(name).stem, file=root / "ortho-18" / name, label=int(i == 0))
            for i, name in enumerate(examples) if (root / "ortho-18" / name).is_file()]
    extract(hip + bone + graz + spot, lambda r: r["file"].read_bytes(), MODEL, cache)
    with ZipFile(root / "ortho-wrists.zip") as archive:
        multan = multan_records(archive)
        extract(multan, lambda r: archive.read(r["file"]), MODEL, cache)
    with ZipFile(root / "ortho-shoulder.zip") as source, ZipFile(root / "fracatlas.zip") as external:
        shoulder = shoulder_records(source)
        frac = fracatlas_records(external)
        extract(shoulder, lambda r: source.read(r["file"]), MODEL, cache)
        extract(frac, lambda r: external.read(r["file"]), MODEL, cache)

    heads, results = {}, {}
    for rows in (frac, shoulder, hip, bone, graz, spot, multan):
        load(rows, cache)
    heads["shoulder"], results["shoulder"] = fit_shoulder(shoulder, [r for r in frac if "boxes" in r])
    hip = deduplicate(hip)
    split_by_group(hip)
    heads["hip"], results["hip"] = fit_image(hip, {"external": [r for r in frac if "boxes" not in r]})
    heads["adultWrist"], results["adultWrist"] = train_wrist(bone, graz, spot, multan)
    print(json.dumps(results, indent=2))
    OUTPUT.write_text(json.dumps(heads, allow_nan=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
