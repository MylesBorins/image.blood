import native from "../index.mjs";

export function probe(input) {
  return native.probe(input);
}

export function resize(input, widthOrOptions, height, filter, format) {
  if (typeof widthOrOptions === "object" && widthOrOptions !== null) {
    const { width, height: h, filter: f, format: fmt } = widthOrOptions;
    return native.resize(input, width, h, f, fmt);
  }
  return native.resize(input, widthOrOptions, height, filter, format);
}

export function convert(input, format) {
  return native.convert(input, format);
}

export function flatten(input, backgroundOrOptions, format) {
  if (typeof backgroundOrOptions === "object" && backgroundOrOptions !== null) {
    const { background, format: fmt } = backgroundOrOptions;
    return native.flatten(input, background, fmt);
  }
  return native.flatten(input, backgroundOrOptions, format);
}

export function diff(expected, actual, toleranceOrOptions) {
  const tolerance =
    typeof toleranceOrOptions === "object" && toleranceOrOptions !== null
      ? toleranceOrOptions.tolerance
      : toleranceOrOptions;
  const report = native.diff(expected, actual, tolerance);
  return { ...report, dirty: report.dirty ?? null };
}

export function createSolid(width, height, r, g, b, a, format) {
  return native.createSolid(width, height, r, g, b, a, format);
}

export default {
  probe,
  resize,
  convert,
  flatten,
  diff,
  createSolid,
};
