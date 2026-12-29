export type InputFormat = "png" | "jpeg" | "gif" | "webp" | "bmp" | "qoi" | "ppm" | "tga" | "tiff";
export type OutputFormat = "png" | "gif" | "bmp" | "qoi" | "ppm";
export type ResizeFilter =
  | "nearest"
  | "box"
  | "bilinear"
  | "hamming"
  | "bicubic"
  | "lanczos"
  | "mks2013"
  | "mks2021";

export interface ImageHeader {
  format: InputFormat;
  mime: string;
  width: number;
  height: number;
  channels: number;
  hasAlpha: boolean;
}

export interface ResizeOptions {
  width: number;
  height: number;
  filter?: ResizeFilter;
  format?: OutputFormat;
}

export interface FlattenOptions {
  background?: number;
  format?: OutputFormat;
}

export interface DiffRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DiffReport {
  width: number;
  height: number;
  totalPixels: number;
  exact: number;
  withinTolerance: number;
  mismatched: number;
  maxDelta: number;
  passed: boolean;
  dirty: DiffRect | null;
}

export declare function probe(input: Buffer): ImageHeader;
export declare function resize(input: Buffer, options: ResizeOptions): Buffer;
export declare function resize(
  input: Buffer,
  width: number,
  height: number,
  filter?: ResizeFilter,
  format?: OutputFormat,
): Buffer;
export declare function convert(input: Buffer, format: OutputFormat): Buffer;
export declare function flatten(input: Buffer, options?: FlattenOptions): Buffer;
export declare function flatten(input: Buffer, background?: number, format?: OutputFormat): Buffer;
export declare function diff(
  expected: Buffer,
  actual: Buffer,
  tolerance?: number | { tolerance?: number },
): DiffReport;
export declare function createSolid(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
  a?: number,
  format?: OutputFormat,
): Buffer;

declare const imageBlood: {
  probe: typeof probe;
  resize: typeof resize;
  convert: typeof convert;
  flatten: typeof flatten;
  diff: typeof diff;
  createSolid: typeof createSolid;
};

export default imageBlood;
