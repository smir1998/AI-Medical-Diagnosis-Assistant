# MedLens AI

MedLens AI is an educational demonstration of medical software concepts. It is not a medical device, diagnostic tool, or source of personal medical advice. Do not use its results to make healthcare decisions.

## What the app does

- **Patient list:** keeps sample patient entries in page memory, shows a demo-data notice, and provides a clear-all control. Data persistence and clinical record management are not implemented; do not enter real patient information.
- **Symptom Lab:** produces hand-weighted relative scores from a small set of built-in disease profiles. These are not calibrated probabilities or diagnoses.
- **Radiology Lab** works on de-identified images. TorchXRayVision `densenet121-res224-all` returns 18 independent findings and a selectable class activation map for frontal chest images. YOLOv7-P6 marks candidate fracture regions on pediatric wrists. The FracAtlas-trained orthopedic model scores hand and leg images. Adult wrist and hip have separate DINOv2-based classifiers. The shoulder model offers experimental localization only. Other views and synthetic samples allow pixel inspection. After the model download, inference runs in the browser. You can cancel an analysis or switch back to the original image.
- **Chatbot:** matches keywords to a small static set of educational answers. It is not a medical language model and cannot assess symptoms or urgency.
- **Model Registry:** links to external model projects for reference.
- **Training Grounds:** trains a separate multinomial logistic model on rows from the bundled `public/Training.csv` teaching dataset and reports metrics on a deterministic grouped holdout split. This model does not power Symptom Lab, and its metrics do not establish clinical performance.
- **Reports:** summarizes the current demo results and their educational context.

## Dataset

The bundled `Training.csv` contains 4,920 rows, 41 labels, and 131 unique symptom features after normalization. Identical symptom profiles are kept in the same split to avoid profile leakage between training and holdout evaluation. The dataset is a curated teaching dataset, not a verified cohort of real patient records. See the [dataset notice](public/DATASET-NOTICE.md) for attribution and license details.

## Run locally

```bash
npm ci
npm run dev
```

Create a production build with:

```bash
npm run build
```

Run the unit and integration checks with Node.js 22 or newer:

```bash
npm test
```

## Limitations

Read the [adult wrist, hip and shoulder test report](docs/orthopedics.md) before using these features. Most wrist training images lack age data. All five fracture-positive images in the age-verified holdout scored below the research cutoff. The experimental shoulder map failed to flag any of the ten fracture-positive FracAtlas films in an external check. An empty map provides no reassurance.

The app has not been clinically validated. Its research scores cannot establish a diagnosis, estimate individual risk, exclude injury or guide care. A clinician must interpret the original study. The app checks file size, resolution, contrast and model integrity. Users must identify anatomy, age group and projection. The app cannot verify these from the pixels. Do not enter identifiable patient information.

The chest checkpoint is [TorchXRayVision DenseNet](https://mlmed.org/torchxrayvision/models.html), which combines multiple public chest radiograph datasets. TorchXRayVision's source code and weights are distributed under Apache-2.0; this app's code is MIT-licensed. Read the linked model documentation and benchmark tables for its intended outputs and dataset-specific performance. The included export utility is `scripts/export_xrv_onnx.py`.

The pediatric wrist detector comes from [mdciri's YOLOv7 project](https://github.com/mdciri/YOLOv7-Bone-Fracture-Detection). The hand and leg pipeline uses [Akinchan Jain's FracAtlas ConvNeXt-Tiny](https://huggingface.co/akinchanJain7/fracture-detection-model) with two logistic adjustments fitted to validation images. See [model sources, reproduction steps and results](docs/fracture-models.md) and [model notices](public/models/NOTICE.md). The app does not redistribute the X-ray datasets.

FracAtlas attribution: Abedeen et al., [“FracAtlas: A Dataset for Fracture Classification, Localization and Segmentation of Musculoskeletal Radiographs”](https://doi.org/10.1038/s41597-023-02432-4), Scientific Data 10, 521 (2023), [dataset DOI](https://doi.org/10.6084/m9.figshare.22363012), CC BY 4.0. Model weights and data are not included together: the app redistributes the author's model checkpoint converted to ONNX and does not include FracAtlas images.

## License

The application code is licensed under MIT; see [LICENSE](LICENSE). Dataset terms may differ; review the [dataset notice](public/DATASET-NOTICE.md) before reuse.
