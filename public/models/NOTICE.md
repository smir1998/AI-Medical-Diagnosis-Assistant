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

## Adult wrist, hip and shoulder

MedLens uses the [DINOv2 small encoder](https://huggingface.co/facebook/dinov2-small) from Meta AI, Oquab et al., [DINOv2](https://arxiv.org/abs/2304.07193). The unchanged [ONNX Community export](https://huggingface.co/onnx-community/dinov2-small/tree/8b1f705a3a7f6f062f6bdd21986c1583d3ef105d) is included as `dinov2-small.onnx` with the [Apache 2.0 license](DINOv2-LICENSE.txt). MedLens trained additional linear models for research and education only. The source licenses apply independently of the app's MIT license.

- Asghar Ali and Raheel Noor, [BoneFract](https://doi.org/10.17632/gv5wrv5fyz.1) via [Kaggle](https://www.kaggle.com/datasets/ornob22/bonefract-a-bone-fracture-dataset), CC BY 4.0. Wrist inputs were resized and converted to grayscale. Age-tagged wrist images from GRAZPEDWRI-DX are credited above.
- Mohaidat, Amin, Khasawneh et al., [KAUH-HipFX](https://www.kaggle.com/datasets/mohammadaminalqasem/kauh-hipfx), [associated study](https://doi.org/10.1007/s10278-026-02395-z), [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/). Used for noncommercial research. No altered radiographs are distributed.
- Andrew Wageh, [Arm and Shoulder Fracture Dataset v2](https://www.kaggle.com/datasets/andrewwageh111/arm-and-shoulder-fracture-dataset), [project documentation](https://github.com/Andrew-Wageh/AETHEA-Fracture-Detection/blob/main/datasets/datasets/shoulder_arm_dataset_info.md). Only the Fracture_Shoulder subset was used. The project describes academic/research use. Kaggle lists an unknown license. Image identifiers reference [MURA](https://stanfordmlgroup.github.io/competitions/mura/), Rajpurkar et al. The fracture boxes are from the secondary collection.
- External wrist films from Hassaan Malik, Jahangir Jabbar and Hussain Mehmood, [Wrist Fracture – X-rays](https://doi.org/10.17632/xbdsnzr8ct.1), CC BY 4.0. Additional examples by Mikael Häggström, CC0. Sources and test protocol are in [the evaluation report](https://github.com/smir1998/AI-Medical-Diagnosis-Assistant/blob/main/docs/orthopedics.md).

The application does not redistribute the radiograph datasets. Review source terms before any further use.
