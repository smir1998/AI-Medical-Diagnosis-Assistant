import type { ImageResult } from "../lib/pixel";
import { activationMapDataUrl } from "../lib/cxrModel";
import { GRID } from "../lib/orthoHeads";
import { BONE_SIZE, boneGeometry, FRACTURE_CAM_SIZE } from "../lib/fractureModel";

export function XrayOverlay({ result, index }: { result: ImageResult; index: number }) {
  const { model, fractureModel, width, height } = result;
  const layer = "pointer-events-none absolute inset-0 h-full w-full";
  if (fractureModel?.region === "wrist") {
    return (
      <svg viewBox="0 0 640 640" preserveAspectRatio="none" className={layer} role="img" aria-label="Candidate fracture regions">
        {fractureModel.boxes.map(({ x, y, width: w, height: h }, i) => (
          <g key={i}>
            <rect x={640 * x} y={640 * y} width={640 * w} height={640 * h} fill="none"
              stroke="#ffcc55" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            <text x={Math.min(610, 640 * x)} y={Math.max(28, 640 * y - 6)} fill="#ffcc55"
              stroke="#132420" strokeWidth="5" paintOrder="stroke" fontSize="28" fontWeight="bold">{i + 1}</text>
          </g>
        ))}
      </svg>
    );
  }
  if (fractureModel) {
    if (fractureModel.region === "adultWrist" || fractureModel.region === "hip" || fractureModel.region === "shoulder") {
      return <img className={layer + " opacity-60"} alt={fractureModel.region === "shoulder" ? "Experimental shoulder map" : "Patch contributions"}
        src={activationMapDataUrl(fractureModel.camMap, GRID)} />;
    }
    // Zoom the padded square back to the exact image content before drawing.
    const { w, h, left, top } = boneGeometry(width, height);
    return <img className="pointer-events-none absolute max-w-none opacity-60" alt="Fracture score activation map"
      src={activationMapDataUrl(fractureModel.camMap, FRACTURE_CAM_SIZE, BONE_SIZE)}
      style={{ width: `${100 * BONE_SIZE / w}%`, height: `${100 * BONE_SIZE / h}%`,
        left: `${-100 * left / w}%`, top: `${-100 * top / h}%` }} />;
  }
  if (!model?.camMaps[index]) return null;
  const side = Math.min(width, height);
  return <img className="pointer-events-none absolute opacity-60" alt="Selected chest finding activation map"
    src={activationMapDataUrl(model.camMaps[index])}
    style={{ width: `${100 * side / width}%`, height: `${100 * side / height}%`,
      left: `${100 * Math.floor((width - side) / 2) / width}%`, top: `${100 * Math.floor((height - side) / 2) / height}%` }} />;
}
