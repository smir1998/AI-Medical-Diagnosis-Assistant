"""Convert the pinned YOLOv7 wrist release for browser storage (numpy and onnx)."""
import argparse
from hashlib import sha256
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

SOURCE_SHA256 = "bf65ea16ed4a6b7cc911e60420100aeae0eb748eb8ab8ff7e88544c7c00a9320"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="yolov7-p6-bonefracture.onnx from the trained-models release")
    parser.add_argument("--output", type=Path, default=Path("public/models/wrist-yolov7-fp16.onnx"))
    args = parser.parse_args()
    if sha256(args.source.read_bytes()).hexdigest() != SOURCE_SHA256:
        raise ValueError("Unexpected upstream ONNX file. Check the release and checksum.")

    model = onnx.load(args.source)
    casts = []
    for value in model.graph.initializer:
        # Keep all computation, biases, small constants and the NMS graph in FP32.
        if value.data_type != TensorProto.FLOAT or len(value.dims) != 4:
            continue
        name = value.name
        compressed = numpy_helper.to_array(value).astype(np.float16)
        if not np.isfinite(compressed).all():
            raise ValueError(f"Weight exceeds half precision range in {name}")
        value.CopyFrom(numpy_helper.from_array(compressed, name + "_half"))
        casts.append(helper.make_node("Cast", [value.name], [name], to=TensorProto.FLOAT))

    nodes = list(model.graph.node)
    del model.graph.node[:]
    model.graph.node.extend(casts + nodes)
    onnx.checker.check_model(model)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    onnx.save(model, args.output)
    print(args.output, args.output.stat().st_size, sha256(args.output.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
