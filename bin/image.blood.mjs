#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { extname } from "node:path";
import { performance } from "node:perf_hooks";
import { convert, createSolid, crop, diff, flatten, probe, resize } from "../index.mjs";

function parseArgs(argv) {
  const flags = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      pos.push(a);
    }
  }
  return { flags, pos };
}

function inferFormat(outPath, explicit) {
  if (explicit) return explicit.toLowerCase();
  const ext = extname(outPath).replace(/^\./, "").toLowerCase();
  if (["png", "gif", "bmp", "qoi", "ppm"].includes(ext)) return ext;
  return "png";
}

function usage() {
  console.log(`Usage: image.blood <command> [options]

Commands:
  probe <file>                                         Inspect image metadata without decoding pixels
  resize <in> <out> --width W --height H [--filter F]  Resize image (default filter: lanczos)
         [--crop X,Y,W,H]                              Resize only this part of the image
  crop <in> <out> --width W --height H [--x X] [--y Y] Cut out part of an image
  convert <in> <out> [--format png|gif|bmp|qoi|ppm]    Convert between image formats
  flatten <in> <out> [--bg RRGGBB] [--format F]        Flatten alpha onto a background color
  diff <expected> <actual> [--tolerance N]             Per-pixel diff (exits 1 on mismatch)
  bench                                                Run built-in native benchmark`);
}

const [cmd, ...rest] = process.argv.slice(2);
const { flags, pos } = parseArgs(rest);

try {
  if (cmd === "probe") {
    if (!pos[0]) throw new Error("Usage: image.blood probe <file>");
    const info = probe(readFileSync(pos[0]));
    console.log(JSON.stringify(info, null, 2));
  } else if (cmd === "resize") {
    if (!pos[0] || !pos[1] || !flags.width || !flags.height) {
      throw new Error("Usage: image.blood resize <in> <out> --width <W> --height <H> [--crop X,Y,W,H] [--filter lanczos] [--format png]");
    }
    const fmt = inferFormat(pos[1], flags.format);
    const [x, y, width, height] = String(flags.crop ?? "").split(",").map(Number);
    const out = resize(readFileSync(pos[0]), {
      crop: flags.crop === undefined ? undefined : { x, y, width, height },
      width: Number(flags.width),
      height: Number(flags.height),
      filter: flags.filter,
      format: fmt,
    });
    writeFileSync(pos[1], out);
    console.log(`ok: wrote ${pos[1]} (${out.length} bytes, ${flags.width}x${flags.height} ${fmt})`);
  } else if (cmd === "crop") {
    if (!pos[0] || !pos[1] || !flags.width || !flags.height) {
      throw new Error("Usage: image.blood crop <in> <out> --width <W> --height <H> [--x 0] [--y 0] [--format png]");
    }
    const fmt = inferFormat(pos[1], flags.format);
    const out = crop(readFileSync(pos[0]), {
      x: Number(flags.x ?? 0),
      y: Number(flags.y ?? 0),
      width: Number(flags.width),
      height: Number(flags.height),
      format: fmt,
    });
    writeFileSync(pos[1], out);
    console.log(`ok: wrote ${pos[1]} (${out.length} bytes, ${flags.width}x${flags.height} ${fmt})`);
  } else if (cmd === "convert") {
    if (!pos[0] || !pos[1]) throw new Error("Usage: image.blood convert <in> <out> [--format png|gif|bmp|qoi|ppm]");
    const fmt = inferFormat(pos[1], flags.format);
    const out = convert(readFileSync(pos[0]), fmt);
    writeFileSync(pos[1], out);
    console.log(`ok: converted ${pos[0]} -> ${pos[1]} (${out.length} bytes, ${fmt})`);
  } else if (cmd === "flatten") {
    if (!pos[0] || !pos[1]) throw new Error("Usage: image.blood flatten <in> <out> [--bg ffffff] [--format png]");
    const bg = flags.bg ? Number.parseInt(String(flags.bg).replace(/^#/, ""), 16) : 0xffffff;
    const fmt = inferFormat(pos[1], flags.format);
    const out = flatten(readFileSync(pos[0]), { background: bg, format: fmt });
    writeFileSync(pos[1], out);
    console.log(`ok: flattened ${pos[0]} -> ${pos[1]} (${out.length} bytes)`);
  } else if (cmd === "diff") {
    if (!pos[0] || !pos[1]) throw new Error("Usage: image.blood diff <expected> <actual> [--tolerance 0]");
    const tol = flags.tolerance !== undefined ? Number(flags.tolerance) : 0;
    const report = diff(readFileSync(pos[0]), readFileSync(pos[1]), { tolerance: tol });
    console.log(JSON.stringify(report, null, 2));
    if (!report.passed) process.exit(1);
  } else if (cmd === "bench") {
    const t0 = performance.now();
    const img1024 = createSolid({ width: 1024, height: 1024, r: 180, g: 20, b: 40 });
    const t1 = performance.now();
    const hdr = probe(img1024);
    const t2 = performance.now();
    const resized = resize(img1024, { width: 512, height: 512 });
    const t3 = performance.now();
    const qoi = convert(resized, "qoi");
    const t4 = performance.now();
    const rep = diff(resized, qoi);
    const t5 = performance.now();

    console.log(`image.blood native benchmark (Blood SIMD image engine via bloodpact)`);
    console.log(`  create 1024x1024 PNG : ${(t1 - t0).toFixed(2)} ms (${img1024.length} bytes)`);
    console.log(`  probe  1024x1024 PNG : ${(t2 - t1).toFixed(3)} ms (${hdr.width}x${hdr.height} ${hdr.format})`);
    console.log(`  resize 1024->512 PNG : ${(t3 - t2).toFixed(2)} ms (lanczos, ${resized.length} bytes)`);
    console.log(`  convert 512 PNG->QOI : ${(t4 - t3).toFixed(2)} ms (${qoi.length} bytes)`);
    console.log(`  diff   512x512 exact : ${(t5 - t4).toFixed(2)} ms (passed=${rep.passed})`);
  } else {
    usage();
    process.exit(cmd ? 1 : 0);
  }
} catch (err) {
  console.error(`image.blood error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
