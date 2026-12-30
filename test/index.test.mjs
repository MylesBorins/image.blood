import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { convert, createSolid, diff, flatten, probe, resize } from "../src/index.mjs";
import native from "../index.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "bin", "image.blood.mjs");

describe("image.blood library", () => {
  it("creates and probes PNG images without decoding pixels", () => {
    const opaque = createSolid(64, 32, 220, 20, 60, 255, "png");
    assert.ok(Buffer.isBuffer(opaque));
    assert.deepEqual(probe(opaque), {
      format: "png",
      mime: "image/png",
      width: 64,
      height: 32,
      channels: 3,
      hasAlpha: false,
    });

    const translucent = createSolid(16, 16, 220, 20, 60, 128, "png");
    assert.equal(probe(translucent).hasAlpha, true);
    assert.equal(probe(translucent).channels, 4);
  });

  it("resizes images with options object or positional args", () => {
    const src = createSolid(128, 64, 10, 120, 240, 255, "png");
    const small = resize(src, { width: 32, height: 16, filter: "lanczos", format: "png" });
    const info = probe(small);
    assert.equal(info.width, 32);
    assert.equal(info.height, 16);
    assert.equal(info.format, "png");

    const bicubic = resize(src, 16, 8, "bicubic", "qoi");
    assert.equal(probe(bicubic).format, "qoi");
    assert.equal(probe(bicubic).width, 16);
  });

  it("converts between png, qoi, bmp, gif, and ppm", () => {
    const png = createSolid(16, 16, 40, 180, 90, 255, "png");
    for (const fmt of ["qoi", "bmp", "gif", "ppm"]) {
      const converted = convert(png, fmt);
      const info = probe(converted);
      assert.equal(info.format, fmt);
      assert.equal(info.width, 16);
      assert.equal(info.height, 16);
    }
  });

  it("flattens semi-transparent images onto a background color", () => {
    const translucent = createSolid(8, 8, 255, 0, 0, 128, "png");
    const flat = flatten(translucent, { background: 0x000000, format: "png" });
    const info = probe(flat);
    assert.equal(info.width, 8);
    assert.equal(info.height, 8);
  });

  it("computes per-pixel diffs with tolerance and dirty bounds", () => {
    const a = createSolid(16, 16, 100, 100, 100, 255, "png");
    const b = createSolid(16, 16, 100, 100, 100, 255, "png");
    const c = createSolid(16, 16, 105, 100, 100, 255, "png");

    const exact = diff(a, b, 0);
    assert.equal(exact.passed, true);
    assert.equal(exact.mismatched, 0);
    assert.equal(exact.maxDelta, 0);
    assert.equal(exact.dirty, null);

    const strict = diff(a, c, 0);
    assert.equal(strict.passed, false);
    assert.equal(strict.mismatched, 256);
    assert.equal(strict.maxDelta, 5);
    assert.deepEqual(strict.dirty, { x: 0, y: 0, width: 16, height: 16 });

    const tolerant = diff(a, c, { tolerance: 5 });
    assert.equal(tolerant.passed, true);
    assert.equal(tolerant.mismatched, 0);
    assert.equal(tolerant.withinTolerance, 256);
  });

  it("throws TypeError on invalid dimensions or filter", () => {
    const png = createSolid(8, 8, 0, 0, 0, 255, "png");
    assert.throws(() => resize(png, 0, 10), { name: "TypeError" });
    assert.throws(() => resize(png, 8, 8, "not-a-filter"), { name: "TypeError" });
    assert.throws(() => convert(png, "not-a-format"), { name: "TypeError" });
  });
});

describe("typed exports", () => {
  const png = createSolid(4, 4, 1, 2, 3, 255, "png");

  it("throws declared failures as BloodError", () => {
    assert.throws(() => probe(new Uint8Array([1, 2, 3])), (err) => {
      assert.ok(err instanceof Error);
      assert.equal(err.name, "BloodError");
      assert.equal(err.type, "image_blood.ImageError");
      assert.equal(typeof err.value.kind, "string");
      assert.equal(err.message, err.value.message);
      return true;
    });
  });

  it("names the argument in TypeErrors", () => {
    assert.throws(() => native.probe(), { name: "TypeError", message: "input: expected Uint8Array, got undefined" });
    assert.throws(() => native.resize(png, "8", 8), { name: "TypeError", message: "width: expected number, got string" });
    for (const bad of [1.5, -1, 2 ** 32, NaN, Infinity]) {
      assert.throws(() => native.resize(png, bad, 8), { name: "TypeError", message: "width: expected an integer from 0 to 4294967295" });
    }
    assert.throws(() => native.diff(png, png, 256), { name: "TypeError", message: "tolerance: expected an integer from 0 to 255" });
  });

  it("accepts a plain Uint8Array and null or missing optionals", () => {
    const plain = new Uint8Array(png);
    assert.equal(native.probe(plain).width, 4);
    assert.equal(native.probe(native.resize(plain, 2, 2, null, undefined)).width, 2);
  });

  it("hides its metadata", () => {
    assert.equal(Object.keys(native).includes("__bloodpact"), false);
  });
});

describe("image.blood CLI", () => {
  it("probes, resizes, converts, and diffs files on disk", () => {
    const tmp = mkdtempSync(join(tmpdir(), "image-blood-cli-"));
    try {
      const inFile = join(tmp, "in.png");
      const outFile = join(tmp, "out.qoi");
      const diffFile = join(tmp, "other.png");
      writeFileSync(inFile, createSolid(32, 32, 200, 30, 50, 255, "png"));
      writeFileSync(diffFile, createSolid(32, 32, 10, 10, 10, 255, "png"));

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

      const rDiffPass = spawnSync(process.execPath, [CLI, "diff", inFile, inFile], { encoding: "utf8" });
      assert.equal(rDiffPass.status, 0, rDiffPass.stderr);

      const rDiffFail = spawnSync(process.execPath, [CLI, "diff", inFile, diffFile], { encoding: "utf8" });
      assert.equal(rDiffFail.status, 1);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
