# Orthopedic model notices

These research models are provided without warranty. The application's MIT license does not replace the model licenses.

## Pediatric wrist

The file `wrist-yolov7-fp16.onnx` is a modified copy of the [YOLOv7 Bone Fracture Detection release](https://github.com/mdciri/YOLOv7-Bone-Fracture-Detection/releases/tag/trained-models) by mdciri and contributors. The upstream project and this modified model are distributed under [GNU GPL version 3](YOLOv7-LICENSE.txt).

MedLens contributors modified the model on 2026-12-23 to store four-dimensional convolution weights in half precision and cast them back to single precision for computation. No training or label changes were made to this detector.

- [Corresponding upstream source, training scripts, split and export instructions](https://github.com/mdciri/YOLOv7-Bone-Fracture-Detection/tree/eb6a7a8cc1a0ab15c8aeea54e0654488cf8bbeab)
- [Original training checkpoint](https://github.com/mdciri/YOLOv7-Bone-Fracture-Detection/releases/download/trained-models/yolov7-p6-bonefracture.pt) and [original ONNX graph](https://github.com/mdciri/YOLOv7-Bone-Fracture-Detection/releases/download/trained-models/yolov7-p6-bonefracture.onnx)
- [Conversion source](https://github.com/smir1998/AI-Medical-Diagnosis-Assistant/blob/main/scripts/prepare_wrist_model.py) and [instructions](https://github.com/smir1998/AI-Medical-Diagnosis-Assistant/blob/main/docs/fracture-models.md)

Data credit goes to Eszter Nagy, Michael Janisch, Franko Hržic, Erich Sorantin and Sebastian Tschauner for [GRAZPEDWRI-DX v2](https://doi.org/10.6084/m9.figshare.14825193.v2), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The evaluation resizes films and compares predictions to the fracture annotations.

## Hand and leg

The file `fracatlas-fracture-int8.onnx` is derived from [Akinchan Jain's ConvNeXt-Tiny model](https://huggingface.co/akinchanJain7/fracture-detection-model), copyright 2026 Akinchan Jain, under the [MIT license](FracAtlas-model-LICENSE.txt). Changes include ONNX conversion, weight quantization and a heatmap output. MedLens applies separate fitted score adjustments outside the network.

Data credit goes to Abedeen et al. for [FracAtlas](https://doi.org/10.6084/m9.figshare.22363012), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Fitting and evaluation use resized grayscale images with padding.

The application does not redistribute either radiograph dataset.
