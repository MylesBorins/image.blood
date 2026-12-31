import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { convert, createSolid, crop, diff, flatten, probe, resize } from "../index.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "bin", "image.blood.mjs");

/** A 4x3 image where each pixel's red is its column and its green is its row. */
const GRID = Buffer.concat([
  Buffer.from("P6 4 3 255\n"),
  Buffer.from(Array.from({ length: 12 }, (_, i) => [i % 4, Math.floor(i / 4), 7]).flat()),
]);
const pixels = (ppm) => [...ppm.subarray(-probe(ppm).width * probe(ppm).height * 3)];

describe("image.blood library", () => {
  it("creates and probes PNG images without decoding pixels", () => {
    const opaque = createSolid({ width: 64, height: 32, r: 220, g: 20, b: 60 });
    assert.ok(Buffer.isBuffer(opaque));
    assert.deepEqual(probe(opaque), {
      format: "png",
      mime: "image/png",
      width: 64,
      height: 32,
      channels: 3,
      hasAlpha: false,
    });

    const translucent = createSolid({ width: 16, height: 16, r: 220, g: 20, b: 60, a: 128 });
    assert.equal(probe(translucent).hasAlpha, true);
    assert.equal(probe(translucent).channels, 4);
  });

  it("resizes images with defaults and named options", () => {
    const src = createSolid({ width: 128, height: 64, r: 10, g: 120, b: 240 });
    const small = resize(src, { width: 32, height: 16 });
    const info = probe(small);
    assert.equal(info.width, 32);
    assert.equal(info.height, 16);
    assert.equal(info.format, "png");

    const bicubic = resize(src, { width: 16, height: 8, filter: "bicubic", format: "qoi" });
    assert.equal(probe(bicubic).format, "qoi");
    assert.equal(probe(bicubic).width, 16);
  });

  it("crops to the exact pixels asked for", () => {
    const part = crop(GRID, { x: 1, y: 1, width: 2, height: 2, format: "ppm" });
    assert.deepEqual(pixels(part), [1, 1, 7, 2, 1, 7, 1, 2, 7, 2, 2, 7]);
    assert.deepEqual(pixels(crop(GRID, { width: 1, height: 1, format: "ppm" })), [0, 0, 7]);
    assert.deepEqual(crop(GRID, { width: 4, height: 3, format: "ppm" }), convert(GRID, "ppm"));
    assert.equal(probe(crop(GRID, { width: 1, height: 1 })).format, "png");
  });

  it("resizes part of an image without mixing in the pixels around it", () => {
    const options = { width: 5, height: 4, format: "ppm" };
    const area = { x: 1, y: 1, width: 2, height: 2 };
    for (const filter of ["nearest", "lanczos"]) {
      const twoSteps = resize(crop(GRID, area), { ...options, filter });
      assert.deepEqual(resize(GRID, { ...options, filter, crop: area }), twoSteps);
    }
  });

  it("refuses crops that extend past the image", () => {
    const expected = {
      name: "BloodError", type: "image_blood.CropError", code: "outOfBounds",
      value: { $: "outOfBounds", imageWidth: 4, imageHeight: 3 },
    };
    const areas = [
      { x: 3, width: 2, height: 1 }, { y: 3, width: 1, height: 1 }, { width: 4, height: 4 }, { x: 2 ** 32 - 1, width: 2, height: 1 },
    ];
    for (const area of areas) {
      assert.throws(() => crop(GRID, area), expected);
      assert.throws(() => resize(GRID, { width: 1, height: 1, crop: area }), expected);
    }
  });

  it("converts between png, qoi, bmp, gif, and ppm", () => {
    const png = createSolid({ width: 16, height: 16, r: 40, g: 180, b: 90 });
    for (const fmt of ["qoi", "bmp", "gif", "ppm"]) {
      const converted = convert(png, fmt);
      const info = probe(converted);
      assert.equal(info.format, fmt);
      assert.equal(info.width, 16);
      assert.equal(info.height, 16);
    }
  });

  it("flattens semi-transparent images onto a background color", () => {
    const translucent = createSolid({ width: 8, height: 8, r: 255, g: 0, b: 0, a: 128 });
    const flat = flatten(translucent, { background: 0x000000 });
    const info = probe(flat);
    assert.equal(info.width, 8);
    assert.equal(info.height, 8);
    assert.equal(probe(flatten(translucent)).hasAlpha, false);
  });

  it("computes per-pixel diffs with tolerance and dirty bounds", () => {
    const a = createSolid({ width: 16, height: 16, r: 100, g: 100, b: 100 });
    const b = createSolid({ width: 16, height: 16, r: 100, g: 100, b: 100 });
    const c = createSolid({ width: 16, height: 16, r: 105, g: 100, b: 100 });

    const exact = diff(a, b);
    assert.equal(exact.passed, true);
    assert.equal(exact.mismatched, 0);
    assert.equal(exact.maxDelta, 0);
    assert.equal(exact.dirty, undefined);

    const strict = diff(a, c);
    assert.equal(strict.passed, false);
    assert.equal(strict.mismatched, 256);
    assert.equal(strict.maxDelta, 5);
    assert.deepEqual(strict.dirty, { x: 0, y: 0, width: 16, height: 16 });

    const tolerant = diff(a, c, { tolerance: 5 });
    assert.equal(tolerant.passed, true);
    assert.equal(tolerant.mismatched, 0);
    assert.equal(tolerant.withinTolerance, 256);
  });

  it("throws TypeErrors that name the bad argument", () => {
    const png = createSolid({ width: 8, height: 8, r: 0, g: 0, b: 0 });
    const cases = [
      [() => probe(), "input: expected Uint8Array, got undefined"],
      [() => resize(png), "options: expected object, got undefined"],
      [() => resize(png, { width: 0, height: 10 }), "options.width: must satisfy `value > 0`"],
      [() => resize(png, { width: "8", height: 8 }), "options.width: expected number, got string"],
      [() => resize(png, { width: 1.5, height: 8 }), "options.width: expected an integer from 0 to 4294967295"],
      [() => crop(png, { width: 0, height: 1 }), "options.width: must satisfy `value > 0`"],
      [() => crop(png, { x: -1, width: 1, height: 1 }), "options.x: expected an integer from 0 to 4294967295"],
      [() => resize(png, { width: 8, height: 8, crop: { width: 1 } }), "options.crop.height: expected number, got undefined"],
      [() => diff(png, png, { tolerance: 256 }), "options.tolerance: expected an integer from 0 to 255"],
      [() => convert(png, "jpeg"), 'format: expected "png" or "gif" or "bmp" or "qoi" or "ppm"'],
    ];
    for (const [call, message] of cases) assert.throws(call, { name: "TypeError", message });
    assert.throws(() => resize(png, { width: 8, height: 8, filter: "nope" }), { name: "TypeError" });
  });

  it("throws coded errors for images it cannot read", () => {
    assert.throws(() => probe(new Uint8Array([1, 2, 3])), { name: "BloodError", type: "image.Error", code: "unsupported" });
  });
});

describe("image.blood CLI", () => {
  it("probes, resizes, converts, and diffs files on disk", () => {
    const tmp = mkdtempSync(join(tmpdir(), "image-blood-cli-"));
    try {
      const inFile = join(tmp, "in.png");
      const outFile = join(tmp, "out.qoi");
      const diffFile = join(tmp, "other.png");
      writeFileSync(inFile, createSolid({ width: 32, height: 32, r: 200, g: 30, b: 50 }));
      writeFileSync(diffFile, createSolid({ width: 32, height: 32, r: 10, g: 10, b: 10 }));

      const rProbe = spawnSync(process.execPath, [CLI, "probe", inFile], { encoding: "utf8" });
      assert.equal(rProbe.status, 0, rProbe.stderr);
      assert.equal(JSON.parse(rProbe.stdout).width, 32);

      const rResize = spawnSync(
        process.execPath,
        [CLI, "resize", inFile, outFile, "--width", "16", "--height", "16", "--filter", "lanczos"],
        { encoding: "utf8" },
      );
      assert.equal(rResize.status, 0, rResize.stderr);
      const resizedInfo = probe(readFileSync(outFile));
      assert.equal(resizedInfo.format, "qoi");
      assert.equal(resizedInfo.width, 16);

      const rCrop = spawnSync(process.execPath, [CLI, "crop", inFile, outFile, "--x", "4", "--width", "8", "--height", "6"], { encoding: "utf8" });
      assert.equal(rCrop.status, 0, rCrop.stderr);
      assert.deepEqual([probe(readFileSync(outFile)).width, probe(readFileSync(outFile)).height], [8, 6]);

      const area = ["--width", "2", "--height", "2", "--crop"];
      const rCropResize = spawnSync(process.execPath, [CLI, "resize", inFile, outFile, ...area, "4,4,8,8"], { encoding: "utf8" });
      assert.equal(rCropResize.status, 0, rCropResize.stderr);
      const rPastEdge = spawnSync(process.execPath, [CLI, "resize", inFile, outFile, ...area, "30,0,8,8"], { encoding: "utf8" });
      assert.equal(rPastEdge.status, 1);
      assert.match(rPastEdge.stderr, /extends past the edge/);

      const rDiffPass = spawnSync(process.execPath, [CLI, "diff", inFile, inFile], { encoding: "utf8" });
      assert.equal(rDiffPass.status, 0, rDiffPass.stderr);

      const rDiffFail = spawnSync(process.execPath, [CLI, "diff", inFile, diffFile], { encoding: "utf8" });
      assert.equal(rDiffFail.status, 1);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
