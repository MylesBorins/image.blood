# image.blood

Fast native image probing, cropping, resizing, format conversion, alpha flattening, and per-pixel diffing for Node.js, written in [Blood](https://github.com/anomalyco/blood) and bound to Node with [bloodpact](https://github.com/MylesBorins/bloodpact).

No C++, no `node-gyp`, no `libvips`.

## Features

- Header-only probing (`probe`) without decoding pixels (PNG, JPEG, WebP, GIF, BMP, QOI, PPM, TGA, TIFF).
- SIMD-accelerated resampling (`resize`) with `nearest`, `box`, `bilinear`, `hamming`, `bicubic`, `lanczos`, `mks2013`, and `mks2021` filters.
- Cropping (`crop`), or cropping and resizing in one step.
- Format conversion (`convert`) to `png`, `gif`, `bmp`, `qoi`, and `ppm`.
- Alpha flattening (`flatten`) onto an RGB background color.
- Per-pixel visual diffing (`diff`) with configurable tolerance, exact/mismatch counts, max channel delta, and dirty bounding box.
- Both a Node.js ESM library with TypeScript types and a CLI (`image.blood`).

## Install

```bash
npm install image.blood
```

Prebuilt native binaries are installed automatically via `optionalDependencies` for macOS (`darwin-arm64`) and Linux (`linux-x64-gnu`, `linux-arm64-gnu`).

## Library usage

```js
import { readFileSync, writeFileSync } from "node:fs";
import { probe, crop, resize, convert, flatten, diff } from "image.blood";

const input = readFileSync("photo.png");

const info = probe(input);
// { format: "png", mime: "image/png", width: 1024, height: 1024, channels: 3, hasAlpha: false }

const thumb = resize(input, { width: 256, height: 256, filter: "lanczos" });
writeFileSync("thumb.png", thumb);

const corner = crop(input, { x: 0, y: 0, width: 200, height: 200 });
const face = resize(input, { width: 64, height: 64, crop: { x: 300, y: 120, width: 256, height: 256 } });

const qoi = convert(thumb, "qoi");
const flat = flatten(thumb, { background: 0xffffff });

const report = diff(thumb, flat, { tolerance: 2 });
```

Options left out use their defaults: `lanczos`, `png`, the top left corner, a white background and a tolerance of 0. Bad arguments throw a `TypeError`. Images that cannot be read throw an error whose `code` is `malformed`, `unsupported` or `pixelLimit`. A crop that extends past the image throws an error whose `code` is `outOfBounds`.

## CLI usage

```bash
npx image.blood probe photo.png
npx image.blood resize photo.png thumb.png --width 256 --height 256 --filter lanczos
npx image.blood resize photo.png face.png --width 64 --height 64 --crop 300,120,256,256
npx image.blood crop photo.png corner.png --width 200 --height 200
npx image.blood convert photo.png photo.qoi
npx image.blood flatten icon.png icon-flat.png --bg ffffff
npx image.blood diff expected.png actual.png --tolerance 2
npx image.blood bench
```

`image.blood diff` exits with code `0` when the diff passes and `1` when pixels exceed the tolerance, so it can be used directly in CI.

## Building from source

Requires [Blood](https://blood-lang.org), Clang 16+, and Node.js >= 22:

```bash
npm install
npm run build
npm test
npm run bench
```

## Credits and license

Built with [bloodpact](https://github.com/MylesBorins/bloodpact) and the MIT-licensed `image` package from [anomalyco/blood](https://github.com/anomalyco/blood).

Apache-2.0. See [LICENSE](LICENSE).
