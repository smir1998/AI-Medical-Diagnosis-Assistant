# Orthopedic X-ray models

These are technical checks on public research datasets. They cannot establish safety, clinical performance or an individual patient's risk. A low score or an empty overlay can occur on a film with an annotated fracture. Use only de-identified images. A qualified clinician must evaluate the original study.

## Pediatric wrist

The lab runs [mdciri's YOLOv7-P6 detector](https://github.com/mdciri/YOLOv7-Bone-Fracture-Detection/tree/eb6a7a8cc1a0ab15c8aeea54e0654488cf8bbeab) trained on [GRAZPEDWRI-DX](https://www.nature.com/articles/s41597-022-01328-z). The upstream project splits the dataset by patient. This app uses the released weights. It stores convolution weights at half precision, casts them to float32 for inference and keeps the original postprocessing graph. The first download is about 73 MB.

The app resizes the whole image to 640 × 640, scales RGB values to [0, 1] and restores box coordinates to the displayed image. It shows only fracture candidates (class 3) with detector scores above 0.30 after the graph's non-maximum suppression. Scores belong to boxes. They cannot measure the probability of an injury. Other classes, including hardware and text, are suppressed.

### Check on 99 test images

The check used the first eligible film per patient in the [author's test split](https://raw.githubusercontent.com/mdciri/YOLOv7-Bone-Fracture-Detection/eb6a7a8cc1a0ab15c8aeea54e0654488cf8bbeab/GRAZPEDWRI-DX_dataset/test_data.csv), limited to patient IDs 250–1499, projection 1, initial exam, no cast tag and no uncertain diagnosis tag. The range permits reproduction from the first image archive. This is a convenience subset from one dataset and one projection. No sample was selected by detector output.

| Reference annotations | Box displayed | No box displayed |
| --- | ---: | ---: |
| At least one fracture | 35 | 5 |
| No fracture box | 8 | 51 |

A displayed box can be in the wrong place. Of 57 predictions, 43 matched one of the 60 reference fracture boxes. At least one location matched in 34 of 40 annotated films. The script matches by descending score, one prediction per annotation, requiring intersection over union of at least 0.50. These counts depend on the annotations and threshold. They cannot be extrapolated to adult wrists, other joints, casts or different imaging conditions.

## Hand and leg

The existing [ConvNeXt-Tiny](https://huggingface.co/akinchanJain7/fracture-detection-model) backbone remains fixed. It produces one fracture logit and a 12 × 12 Grad-CAM map from the padded grayscale image. The app removes padding when displaying the map. Activation indicates which parts of the input influenced the score and cannot establish fracture location or severity.

Two logistic adjustments were fitted separately on the [published FracAtlas validation split](https://github.com/Akinchan-Jain-7/fracatlas-fracture-detection/blob/a16d576d8ef4a837246361867e08805d0620331a/splits/split_v1.csv). The hand fit used 179 films including 54 positives. The leg fit used 310 including 31 positives. No split group crossed train, validation and test. These group checks cannot guarantee patient-level separation without verified identifiers.

The score is `sigmoid(slope × logit + intercept)` with [fitted parameters](../src/data/fractureCalibration.json). It preserves ranking within each region. The display bands were fixed before the test run. Scores below 10/100 are low, 10 to under 50 are inconclusive and 50 or more are strong. These are research display bands without clinically established cutoffs.

### Check on all 487 hand and leg test images

| Region and test label | Images | Previous flags at 9.68/100 | New low | New inconclusive | New strong |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hand, fracture | 54 | 52 | 4 | 12 | 38 |
| Hand, no fracture | 124 | 87 | 77 | 38 | 9 |
| Leg, fracture | 30 | 24 | 8 | 0 | 22 |
| Leg, no fracture | 279 | 37 | 258 | 20 | 1 |

The new strong band includes fewer false alarms and fewer labeled fractures than the old binary flag. The two decisions use different thresholds. The inconclusive group includes 12 fractures. Eight of 30 labeled leg fractures scored low. A low result cannot exclude a fracture.

Mean squared error against the binary labels (Brier score, lower is better) decreased from 0.1285 to 0.1186 for hand and 0.0313 to 0.0284 for leg. The test labels did not fit the adjustments. This comparison uses the same public dataset as the upstream model and a previously exported ONNX file. The original export used sample images for quantization checks and removed activation quantization. Those sample images were not verified as disjoint from test. The results are internal checks with small positive counts. They do not establish better clinical sensitivity or generalization.

Hip and shoulder are limited to pixel inspection because of the sparse positive cases in the [upstream evaluation](https://github.com/Akinchan-Jain-7/fracatlas-fracture-detection/blob/a16d576d8ef4a837246361867e08805d0620331a/results/phase3_p5_convnext_tiny_s44/report.md). Adult wrist and uncertain views also use pixel inspection. Select the correct anatomy and age group manually. The app cannot verify them from pixels.

## Reproduce the checks

Run from the project root with Python 3.12, NumPy, Pillow, ONNX and ONNX Runtime. Versions used were 2.5.5, 10.2.0, 1.24.0 and 1.32.0 respectively. Keep all source data outside the repository. The evaluation scripts run the packaged models with CPU ONNX Runtime. Browser image decoding, resizing and WebAssembly arithmetic can differ slightly, especially for 16-bit PNGs. The browser reads the rendered 8-bit channels. These results do not measure every browser or device.

1. Download the [original wrist ONNX graph](https://github.com/mdciri/YOLOv7-Bone-Fracture-Detection/releases/download/trained-models/yolov7-p6-bonefracture.onnx), the test CSV linked above, [folder_structure.zip](https://ndownloader.figshare.com/files/34268819) and [images_part1.zip](https://ndownloader.figshare.com/files/34268828). Extract the image archive to a folder of PNGs.
2. Download [FracAtlas.zip](https://ndownloader.figshare.com/files/65518038) and [split_v1.csv](https://raw.githubusercontent.com/Akinchan-Jain-7/fracatlas-fracture-detection/a16d576d8ef4a837246361867e08805d0620331a/splits/split_v1.csv). Use the committed hand/leg ONNX model.
3. Replace the example paths below. The conversion and fit commands overwrite their respective model file and parameter JSON. The scripts check source hashes and stop on mismatch.

```sh
python scripts/prepare_wrist_model.py /data/yolov7-p6-bonefracture.onnx
python scripts/evaluate_wrist.py /data/test_data.csv /data/folder_structure.zip /data/images_part1
python scripts/fit_fracture_scores.py /data/FracAtlas.zip /data/split_v1.csv
npm test
```

See [model notices and source links](../public/models/NOTICE.md) for authors, modifications and licenses.
