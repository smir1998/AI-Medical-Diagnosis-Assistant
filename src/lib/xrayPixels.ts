export async function decodeImage(dataUrl: string) {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const { naturalWidth: width, naturalHeight: height } = image;
  if (!width || !height || width * height > 40_000_000) {
    throw new Error("This image is too large to safely process. Choose an image under 40 megapixels.");
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser could not decode the image pixels.");
  context.fillStyle = "#000";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  const rgba = context.getImageData(0, 0, width, height).data;

  return { rgba, width, height };
}

export function grayscale(rgba: Uint8ClampedArray) {
  const gray = new Uint8Array(rgba.length / 4);
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
    gray[i] = (rgba[j] * 19595 + rgba[j + 1] * 38470 + rgba[j + 2] * 7471 + 0x8000) >> 16;
  }
  return gray;
}

export function normalizedRgb(gray: Uint8Array) {
  const result = new Float32Array(3 * gray.length);
  const mean = [0.485, 0.456, 0.406];
  const std = [0.229, 0.224, 0.225];
  for (let channel = 0; channel < 3; channel++) {
    for (let i = 0; i < gray.length; i++) {
      result[channel * gray.length + i] = (gray[i] / 255 - mean[channel]) / std[channel];
    }
  }
  return result;
}

function coefficients(inputSize: number, outputSize: number) {
  const scale = inputSize / outputSize;
  const filterScale = Math.max(scale, 1);
  const weights: Array<[number, Int32Array]> = [];
  const one = 1 << 22;

  for (let output = 0; output < outputSize; output++) {
    const center = (output + 0.5) * scale;
    const start = Math.max(0, Math.trunc(center - filterScale + 0.5));
    const end = Math.min(inputSize, Math.trunc(center + filterScale + 0.5));
    const raw = new Float64Array(end - start);
    let total = 0;
    for (let i = 0; i < raw.length; i++) {
      const distance = Math.abs((i + start - center + 0.5) / filterScale);
      raw[i] = distance < 1 ? 1 - distance : 0;
      total += raw[i];
    }
    const normalized = new Int32Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      const value = total ? raw[i] / total : 0;
      normalized[i] = Math.trunc(value * one + (value < 0 ? -0.5 : 0.5));
    }
    weights.push([start, normalized]);
  }
  return weights;
}

export function resizeHorizontal(source: Uint8Array, width: number, height: number, outputWidth: number) {
  const weights = coefficients(width, outputWidth);
  const output = new Uint8Array(outputWidth * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < outputWidth; x++) {
      const [start, coeffs] = weights[x];
      let sum = 1 << 21;
      for (let i = 0; i < coeffs.length; i++) sum += source[y * width + start + i] * coeffs[i];
      output[y * outputWidth + x] = Math.max(0, Math.min(255, Math.floor(sum / 2 ** 22)));
    }
  }
  return output;
}

export function resizeVertical(source: Uint8Array, width: number, height: number, outputHeight: number) {
  const weights = coefficients(height, outputHeight);
  const output = new Uint8Array(width * outputHeight);
  for (let y = 0; y < outputHeight; y++) {
    const [start, coeffs] = weights[y];
    for (let x = 0; x < width; x++) {
      let sum = 1 << 21;
      for (let i = 0; i < coeffs.length; i++) sum += source[(start + i) * width + x] * coeffs[i];
      output[y * width + x] = Math.max(0, Math.min(255, Math.floor(sum / 2 ** 22)));
    }
  }
  return output;
}
