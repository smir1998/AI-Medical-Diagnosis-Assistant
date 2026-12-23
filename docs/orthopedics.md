# Adult wrist, hip and shoulder research models

**Do not use these models to diagnose patients, exclude injury, or guide care.** The wrist classifier failed to identify any of the five fracture-positive images in the age-verified holdout. The shoulder model showed no map on any of ten external fracture-positive images. A qualified clinician must review the original study. Use only de-identified images.

## What the app runs

The app downloads [DINOv2-S](https://huggingface.co/facebook/dinov2-small) once per active session for these views, verifies its SHA-256 and runs it in a browser worker. It uses an unchanged [88.5 MB ONNX export](https://huggingface.co/onnx-community/dinov2-small/blob/8b1f705a3a7f6f062f6bdd21986c1583d3ef105d/onnx/model.onnx). This is a general visual encoder. We kept its weights frozen and trained [three separate linear models](../src/data/orthoHeads.json) on real X-rays. No radiographs are bundled or uploaded for scoring.

Each input is a single grayscale film resized to 224 × 224 without cropping. Three copies are normalized using the encoder's RGB means and standard deviations. Images with multiple panels, other anatomy, implants or different acquisition conditions can give misleading results. The app checks for age conflicts with an active chart. It cannot verify age, anatomy or view from pixels.

The hip and wrist classifiers use L2-regularized logistic regression on the global token and the mean of 256 patch tokens. Their scores are uncalibrated. The optional heatmap displays relative positive contributions from the patch portion only. The global token also affects the score. Heatmaps cannot establish fracture location.

## Image classification results

The table uses a fixed threshold of 0.50 for comparison. AUROC measures ranking across all thresholds. Counts are per image and comparisons are against dataset labels. A false alarm is a flag on an image labeled negative. Repeated views and small positive counts limit interpretation.

| Dataset and partition | Images | Labeled fractures | Flagged fractures | Missed fractures | False alarms | AUROC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Hip, KAUH validation | 149 | 93 | 88 | 5 | 7 | 0.9574 |
| Hip, KAUH holdout | 156 | 93 | 90 | 3 | 10 | 0.9768 |
| Hip, FracAtlas external | 179 | 10 | 8 | 2 | 17 | 0.9308 |
| Wrist, BoneFract validation | 561 | 165 | 103 | 62 | 34 | 0.8512 |
| Wrist, BoneFract holdout | 575 | 184 | 115 | 69 | 37 | 0.8770 |
| Wrist, Multan external | 193 | 111 | 92 | 19 | 10 | 0.9074 |
| Wrist, Graz age 18+ holdout | 29 | 5 | 0 | 5 | 2 | 0.4417 |

### Hip

[KAUH-HipFX](https://www.kaggle.com/datasets/mohammadaminalqasem/kauh-hipfx) includes adults with normal radiographs, femoral neck fractures or intertrochanteric fractures. The two fracture classes were combined. Seven repeated inputs were removed from 768 images. Numeric filename prefixes were grouped and assigned deterministically by class to approximately 60% training, 20% validation and 20% test. Training included 456 films, 277 positive. The split is specific to this project. Filenames cannot guarantee patient independence. Differences in acquisition, age and image selection may affect scores. [FracAtlas](https://doi.org/10.6084/m9.figshare.22363012) has broader fracture labels and unknown ages. Its results are a cross-dataset check only.

### Adult wrist

The classifier trained on 4,156 images, including 1,241 positives. Only 30 images from 12 people had explicit adult age metadata. The remaining 4,126 training images came from [BoneFract](https://datasetcatalog.nlm.nih.gov/dataset?q=0003297515), whose wrist records lack age metadata. We preserved the publisher's partitions, removed repeated pixel inputs and excluded conflicting labels. The separate [Multan collection](https://data.mendeley.com/datasets/xbdsnzr8ct/1) also lacks age metadata and contains multiple views. Its positive and negative files differ in size and framing, which can affect performance.

[GRAZPEDWRI-DX](https://doi.org/10.6084/m9.figshare.14825193.v2) comes from a pediatric hospital. We selected only records with numeric age at least 18 and removed casts and uncertain diagnoses. This left 59 images from 24 people aged 18–19. A deterministic patient split kept 12 people for training and 12 for the holdout. The target was whether the film had a class 3 fracture annotation. The five missed positives came from three people. The age-known group is too small and narrow for a claim of reliability in adults.

Three additional public examples from Mikael Häggström were checked separately. The [33-year-old's fracture](https://commons.wikimedia.org/wiki/File:Radiograph_of_Barton%27s_fracture.jpg) scored above 0.50. Two views of the same 31-year-old's normal wrist ([frontal](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_wrist_by_dorsoplantar_projection.jpg) and [lateral](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_wrist_by_lateral_projection.jpg)) scored below 0.50. These two cases are functional checks. Older adult performance remains untested.

## Shoulder localization

The [Arm and Shoulder archive](https://www.kaggle.com/datasets/andrewwageh111/arm-and-shoulder-fracture-dataset) combines several sources. We used only the 730 images with the Fracture_Shoulder prefix and associated boxes. Patient IDs in their filenames separated the original train/validation pool (554 images, 267 people) from test (176 images, 74 people). Ages are unavailable. The secondary fracture annotations have uncertain quality. [MURA](https://stanfordmlgroup.github.io/competitions/mura/) abnormality labels alone do not identify fractures.

All selected films have boxes. A ridge regression model learned whether the center of each 16 × 16 grid cell fell within a box. The display floor is the 99.5th percentile of training responses outside boxes. A map is available only when a patch exceeds that floor. No image-level shoulder score is computed.

| Check | Films | Maps available | Highest displayed response inside a box |
| --- | ---: | ---: | ---: |
| Shoulder holdout with boxes | 176 | 108 | 105 |
| FracAtlas with fracture | 10 | 0 | 0 |
| FracAtlas without fracture | 88 | 1 | N/A |

Before thresholding, the peak fell inside a box in 131/176 source films and 1/10 external positive films. A fixed central patch hit 75/176 source boxes by image. The external failure shows that source performance does not generalize. Three truncated negative JPEGs were excluded (IMG0004079, IMG0004084 and IMG0004098).

## Reproduction

Use Python 3.12, NumPy 2.5.5, Pillow 10.2.0 and ONNX Runtime 1.32.0. Start with an empty cache. Prepare a local data root outside the repository as follows.

- Extract [BoneFract](https://www.kaggle.com/datasets/ornob22/bonefract-a-bone-fracture-dataset) wrist files into `ortho-bone/BoneFract A Bone Fracture Dataset/{train,valid,test}/wrist`. Preserve patient and label subdirectories.
- Place [KAUH-HipFX](https://www.kaggle.com/datasets/mohammadaminalqasem/kauh-hipfx) in `ortho-kauh/Dataset` with the three original class folders. Preserve filenames and extensions.
- Save [Arm and Shoulder v2](https://www.kaggle.com/datasets/andrewwageh111/arm-and-shoulder-fracture-dataset) as `ortho-shoulder.zip`, [FracAtlas](https://ndownloader.figshare.com/files/65518038) as `fracatlas.zip`, and [Multan](https://www.kaggle.com/datasets/praymabishshash/wrist-fracture) as `ortho-wrists.zip`.
- Save [Graz annotations](https://ndownloader.figshare.com/files/34268819) as `wrist-annotations.zip`. Put [dataset.csv](https://ndownloader.figshare.com/files/35026432) and the eligible original PNGs from the four Graz image archives directly in `ortho-18`. Optionally add the three original Wikimedia JPEGs linked above with underscores in their filenames.

Run from the app root. The training command creates `ortho-cache`, writes fitted parameters to the app and prints all evaluation counts. Remove or change the cache directory when changing sources or preprocessing. The cache contains derived image features and should stay private.

```sh
python scripts/train_orthopedics.py /path/to/data
npm test
npm run build -- --base=./
```

The scripts check exact input hashes and split groups. They cannot detect every near duplicate or unknown patient overlap. Browser JPEG decoding and WebAssembly arithmetic may vary slightly from CPU measurements. No prospective or clinical validation has been performed. See [model and data notices](../public/models/NOTICE.md) for reuse constraints.
