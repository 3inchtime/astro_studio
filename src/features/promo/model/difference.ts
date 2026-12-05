type Raster = Pick<ImageData, "width" | "height" | "data">;

// Colours represent occupancy at one coordinate of the oriented reference image.
export const differenceColors = {
  referenceOnly: [176, 72, 26],
  modelOnly: [43, 109, 179],
  sharedArea: [75, 80, 84],
} as const;
const background = [247, 246, 243] as const;

// Sample the whole border; a single foreground object can cover a corner.
// Reject a textured border rather than interpreting it as part of the subject.
function paperColor({ data, width, height }: Raster) {
  const samples: number[] = [];
  for (let x = 0; x < width; x++)
    samples.push(x * 4, ((height - 1) * width + x) * 4);
  for (let y = 1; y < height - 1; y++)
    samples.push(y * width * 4, (y * width + width - 1) * 4);
  const paper = [0, 1, 2].map((channel) => {
    const values = samples.map((i) => data[i + channel]).sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  });
  const matches = samples.filter(
    (i) => Math.max(...paper.map((v, c) => Math.abs(data[i + c] - v))) <= 20,
  );
  if (matches.length < samples.length * 0.8) throw new Error("maskUnavailable");
  return paper;
}

export function differencePixels(reference: Raster, model: Raster) {
  const { width, height, data } = reference;
  if (width !== model.width || height !== model.height || !width || !height)
    throw new Error("maskUnavailable");
  const count = width * height;
  let transparent = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 20) transparent++;
  const paper =
    transparent >= Math.max(1, count * 0.01)
      ? undefined
      : paperColor(reference);
  let occupied = 0;
  const rgba = new Uint8ClampedArray(count * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    const original = paper
      ? Math.max(
          Math.abs(data[i] - paper[0]),
          Math.abs(data[i + 1] - paper[1]),
          Math.abs(data[i + 2] - paper[2]),
        ) > 40 && data[i + 3] >= 128
      : data[i + 3] >= 128;
    if (original) occupied++;
    const rendered = model.data[i + 3] >= 128;
    const color = original
      ? rendered
        ? differenceColors.sharedArea
        : differenceColors.referenceOnly
      : rendered
        ? differenceColors.modelOnly
        : background;
    rgba.set(color, i);
    rgba[i + 3] = 255;
  }
  if (occupied < 2 || occupied === count) throw new Error("maskUnavailable");
  return rgba;
}
