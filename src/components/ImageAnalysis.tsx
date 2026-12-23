import { useEffect, useRef, useState } from "react";
import normalSample from "../assets/cxr-normal.svg";
import pneumoniaSample from "../assets/cxr-pneumonia.svg";
import { inspectImagePixels, type ImageResult } from "../lib/pixel";
import { CXR_MODEL_CARD, scoreFrontalChestXray } from "../lib/cxrModel";
import { FRACTURE_MODEL_CARD, scoreOrthopedicXray, type Region } from "../lib/fractureModel";
import { BOX_THRESHOLD, WRIST_MODEL_CARD } from "../lib/wrist";
import { XrayOverlay } from "./XrayOverlay";
import { displayFractureScore } from "../lib/fractureScores";
import { ageWarning, ORTHO_REPORT, SHOULDER_LIMIT, WRIST_LIMIT } from "../lib/orthoHeads";

interface Props {
  patientAge?: number;
  onComplete: (result: ImageResult | null) => void;
}

type Study = Region | "chest" | "other" | "";
const names = { chest: "Frontal chest", wrist: "Pediatric wrist", adultWrist: "Adult wrist", hip: "Hip", shoulder: "Shoulder", hand: "Hand", leg: "Leg", other: "Other / unsure" };
const guidance = {
  chest: "Use a frontal chest X-ray. Select any of the 18 chest findings to see its activation map. These scores are not calibrated probabilities or a diagnosis.",
  wrist: "Use a single pediatric wrist X-ray. YOLOv7 marks possible fracture regions. The first run downloads the 73 MB detector.",
  adultWrist: "Experimental adult wrist model. Most training images lack age information.",
  hip: "Use an adult hip or pelvic radiograph showing the upper femur. The model scores femoral neck and intertrochanteric fractures together.",
  shoulder: "Experimental adult shoulder localization only. The model cannot classify a film as normal or fractured.",
  hand: "Use a single hand X-ray. This research model often flags normal hands. It cannot determine fracture type or severity.",
  leg: "Use a single leg X-ray. The research model can miss fractures. It cannot determine fracture type or severity.",
  other: "Pixel inspection only. Use this option for other anatomy or uncertain views.",
};
const button = "border border-ink/40 px-3 py-2 text-xs font-semibold aria-pressed:bg-pine aria-pressed:text-paper hover:border-teal focus-visible:outline-teal";

export function ImageAnalysis({ patientAge, onComplete }: Props) {
  const [study, setStudy] = useState<Study>("");
  const [image, setImage] = useState<{ url: string; name: string; source: ImageResult["source"] } | null>(null);
  const [result, setResult] = useState<ImageResult | null>(null);
  const [progress, setProgress] = useState("");
  const [overlay, setOverlay] = useState(true);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => () => {
    if (image?.source === "upload") URL.revokeObjectURL(image.url);
  }, [image]);

  const clear = () => {
    active.current?.abort();
    setProgress("");
    setError("");
    setResult(null);
    setOverlay(true);
    setIndex(0);
    onComplete(null);
  };

  const handleFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";
    clear();
    setImage(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPEG, PNG or WebP image.");
    } else if (!file.size || file.size > 10 * 1024 * 1024) {
      setError("Choose a nonempty image up to 10 MB.");
    } else {
      setImage({ url: URL.createObjectURL(file), name: file.name, source: "upload" });
    }
  };

  const mismatch = ageWarning(study, patientAge);
  const regional = study === "adultWrist" || study === "hip" || study === "shoulder";
  const inspectionOnly = image?.source === "sample" ? "Synthetic chest illustration."
    : mismatch ? mismatch
    : study === "other" ? "Image outside the supported model scope." : "";

  const analyze = async () => {
    if (!image || !study || progress) return;
    clear();
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    const options = { signal, progress: setProgress };
    setProgress("Inspecting image…");
    try {
      const analysis = await inspectImagePixels(image.source, image.name, image.url);
      signal.throwIfAborted();
      if (inspectionOnly) {
        analysis.inspectionOnly = inspectionOnly;
      } else if (Math.min(analysis.width, analysis.height) < 128 || analysis.luminanceStdDev < 3) {
        throw new Error("Image too small or nearly uniform. Use a full-resolution X-ray with visible detail.");
      } else if (study === "chest") {
        analysis.model = await scoreFrontalChestXray(image.url, options);
      } else if (study !== "other") {
        analysis.fractureModel = await scoreOrthopedicXray(image.url, study, options);
      }
      signal.throwIfAborted();
      setIndex(analysis.model?.findings[0]?.modelIndex ?? 0);
      setOverlay(!regional);
      setResult(analysis);
      if (image.source === "upload") onComplete(analysis);
    } catch (cause) {
      if (!signal.aborted) setError(cause instanceof Error ? cause.message : "Could not inspect this image.");
    } finally {
      if (!signal.aborted) setProgress("");
    }
  };

  const fracture = result?.fractureModel;
  const selected = result?.model?.findings.find(finding => finding.modelIndex === index);
  const hasOverlay = fracture?.region === "wrist" ? fracture.boxes.length > 0
    : (fracture?.camMap ?? result?.model?.camMaps[index])?.some(value => value > 0.15);

  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="mb-2 font-display text-lg font-bold">Which X-ray are you viewing?</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(names) as Array<keyof typeof names>).map(key => (
            <button key={key} type="button" aria-pressed={study === key} className={button}
              onClick={() => {
                if (key === study) return;
                clear();
                setStudy(key);
                setImage(null);
              }}>{names[key]}</button>
          ))}
        </div>
        <p className="mt-3 text-sm text-inksoft">
          {mismatch ? mismatch + " Pixel inspection only." : study ? guidance[study] : "Select the body region to choose a model. The app cannot verify the anatomy or age from an image."}
        </p>
        {!mismatch && (study === "adultWrist" || study === "shoulder") &&
          <p className="mt-2 border-l-2 border-amber bg-amber/10 px-3 py-2 text-sm font-semibold">
            {study === "adultWrist" ? WRIST_LIMIT : SHOULDER_LIMIT} For model research only.
          </p>}
        {regional && !mismatch && <p className="mt-1 text-xs text-inksoft">
          The first run downloads an 89 MB model shared across these three views.{" "}
          <a className="underline" href={ORTHO_REPORT} target="_blank" rel="noreferrer">Review test results and limitations</a>
        </p>}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <label className={`${button} border-dashed border-teal text-teal focus-within:outline ${study ? "cursor-pointer" : "opacity-50"}`}>
          {image ? "Replace image" : "Upload image"}
          <input type="file" disabled={!study} accept="image/jpeg,image/png,image/webp" onChange={handleFile} className="sr-only" />
        </label>
        {study === "chest" && [normalSample, pneumoniaSample].map((url, i) => (
          <button key={url} type="button" className={button} onClick={() => {
            clear();
            setImage({ url, name: "Synthetic illustration " + (i + 1), source: "sample" });
          }}>Synthetic sample {i + 1}</button>
        ))}
        {image && <button type="button" className={button} onClick={() => { clear(); setImage(null); }}>Clear image</button>}
        <span className="text-xs text-inksoft">JPEG, PNG or WebP · 10 MB max · processed in this browser</span>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-alertdeep">{error}</p>}

      <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
        <div className="dark-grid flex min-h-[260px] min-w-0 flex-col items-center justify-center gap-3 border-2 border-pine p-4">
          {image ? <>
            <div className="relative w-fit max-w-full overflow-hidden">
              <img src={image.url} alt={image.name} className="block max-h-[480px] max-w-full"
                onError={() => setError("Image could not be decoded. Choose a different file.")} />
              {result && overlay && hasOverlay && <XrayOverlay result={result} index={index} />}
            </div>
            <p className="max-w-full break-all text-center font-mono text-xs text-mint">{image.name}</p>
            {hasOverlay && <button type="button" className="border border-mint/60 px-3 py-1.5 text-xs text-mint"
              onClick={() => setOverlay(!overlay)}>{overlay ? "Show original" : fracture?.region === "wrist" ? "Show regions" : "Show heatmap"}</button>}
          </> : <p className="text-sm text-mint">{study ? "Upload a de-identified image to begin" : "Select an X-ray type above"}</p>}
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <div aria-live="polite" className="flex-1 space-y-3 bg-pinedeep p-4 text-sm leading-relaxed text-mint">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-widest">
              {study ? names[study] : "Radiology Lab"} · {inspectionOnly ? "Pixel inspection" : "Research output"}
            </h3>
            {!result && <p>{progress || inspectionOnly || (image ? "Check the selected X-ray type before running the model." : "Results will appear here.")}</p>}
            {fracture && <>
              <p className="font-semibold text-paper">{fracture.summary}</p>
              {fracture.region === "wrist" ? <>
                {fracture.boxes.map((box, i) => <p key={i} className="font-mono text-xs">Region {i + 1} · detector score {(box.score * 100).toFixed(1)} / 100</p>)}
                <p className="text-xs">Only fracture candidates scoring above {BOX_THRESHOLD * 100} / 100 are shown. Boxes are approximate. Scores describe detections and cannot tell you the chance of a fracture.</p>
              </> : fracture.region === "shoulder" ? (
                <p className="text-xs">The experimental map measures similarity to annotated areas. There is no image-level score.</p>
              ) : fracture.region === "adultWrist" || fracture.region === "hip" ? <>
                <p className="font-mono text-base">Fracture model score · {(fracture.score * 100).toFixed(1)} / 100</p>
                <p className="text-xs">This score cannot estimate your chance of a fracture. The heatmap shows only the image patches that contributed positively to the score. It cannot locate an injury.</p>
              </> : <>
                <p className="font-mono text-base">Adjusted fracture score · {displayFractureScore(fracture.score)} / 100</p>
                <p className="text-xs">Below 10 is low, 10 to under 50 is inconclusive, and 50 or higher is strong. These research scores cannot estimate an individual’s risk. The heatmap shows activation and cannot locate a fracture precisely.</p>
              </>}
              <a className="block text-xs underline" href={regional ? ORTHO_REPORT : fracture.region === "wrist" ? WRIST_MODEL_CARD : FRACTURE_MODEL_CARD} target="_blank" rel="noreferrer">{fracture.modelId}</a>
              {!regional && <a className="block text-xs underline" href="https://github.com/smir1998/AI-Medical-Diagnosis-Assistant/blob/main/docs/fracture-models.md" target="_blank" rel="noreferrer">Test results and limitations</a>}
            </>}
            {result?.model && selected && <>
              <p className="font-bold text-paper">{selected.name} · {(selected.score * 100).toFixed(1)} / 100</p>
              <p className="text-xs">Select a finding to change the heatmap. Independent scores cannot identify the most likely disease.</p>
              <ol className="max-h-60 overflow-y-auto font-mono text-xs">
                {result.model.findings.map(finding => (
                  <li key={finding.modelIndex}>
                    <button type="button" aria-pressed={index === finding.modelIndex} onClick={() => { setIndex(finding.modelIndex); setOverlay(true); }}
                      className="flex w-full justify-between gap-3 px-2 py-1.5 text-left aria-pressed:bg-teal aria-pressed:text-paper">
                      <span>{finding.name}</span><span>{(finding.score * 100).toFixed(1)}</span>
                    </button>
                  </li>
                ))}
              </ol>
              <a className="block text-xs underline" href={CXR_MODEL_CARD} target="_blank" rel="noreferrer">{result.model.modelId}</a>
            </>}
            {result?.inspectionOnly && <p>{result.inspectionOnly} No model was run.</p>}
            {result && <dl className="grid grid-cols-[1fr_auto] gap-2 border-t border-mint/25 pt-3 font-mono text-xs">
              <dt>Image dimensions</dt><dd>{result.width} × {result.height}</dd>
              <dt>Mean luminance</dt><dd>{result.meanLuminance} / 255</dd>
              <dt>Variation</dt><dd>{result.luminanceStdDev} / 255</dd>
              <dt>Pixel range</dt><dd>{result.minLuminance}–{result.maxLuminance}</dd>
              <dt>Pixels sampled</dt><dd>{result.sampledPixels.toLocaleString()}</dd>
            </dl>}
          </div>
          {progress ? <button type="button" className={button} onClick={clear}>Cancel analysis</button>
            : <button type="button" onClick={analyze} disabled={!image}
              className="bg-teal px-5 py-3 font-display text-sm font-bold text-paper disabled:cursor-not-allowed disabled:opacity-50">
              {inspectionOnly ? "Inspect pixels" : "Run research model"}
            </button>}
        </div>
      </div>
      <p className="border-l-2 border-amber bg-amber/10 px-3 py-2 text-xs leading-relaxed">
        Research and education only. Models can miss findings or flag normal images. They cannot diagnose a patient or rule out injury.
        Use only de-identified X-rays that match the selected view. A clinician must interpret the original study.
      </p>
    </div>
  );
}
