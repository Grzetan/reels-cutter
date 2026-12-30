#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateAssCaptions } from "./lib/captions.mjs";
import { buildCutPlan, normalizeTakeRanges } from "./lib/cuts.mjs";
import { probeVideo, renderCutVideoWithCaptions } from "./lib/ffmpeg.mjs";

const rolkiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const opts = {
    input: null,
    takes: null,
    out: null,
    maxWords: 6,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--takes" && argv[i + 1]) {
      opts.takes = argv[++i];
    } else if (arg === "--out" && argv[i + 1]) {
      opts.out = argv[++i];
    } else if (arg === "--max-words" && argv[i + 1]) {
      opts.maxWords = Number(argv[++i]);
    } else if (!arg.startsWith("-") && !opts.input) {
      opts.input = arg;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!opts.input) {
    console.error(
      "Usage: node scripts/render.mjs <input.mp4> [--takes work/<name>/takes.json] [--out out/<name>.mp4] [--max-words 6]",
    );
    process.exit(1);
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const inputPath = path.resolve(opts.input);
  if (!existsSync(inputPath)) {
    throw new Error(`Input file not found: ${inputPath}`);
  }

  const slug = path.basename(inputPath, path.extname(inputPath));
  const workDir = path.join(rolkiRoot, "work", slug);
  const outDir = path.join(rolkiRoot, "out");
  mkdirSync(workDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });

  const transcriptPath = path.join(workDir, "transcript.json");
  const takesPath = path.resolve(opts.takes ?? path.join(workDir, "takes.json"));
  const cutsPath = path.join(workDir, "cuts.json");
  const assPath = path.join(workDir, "captions.ass");
  const outputPath = path.resolve(opts.out ?? path.join(outDir, `${slug}.mp4`));
  mkdirSync(path.dirname(outputPath), { recursive: true });

  if (!existsSync(transcriptPath)) {
    throw new Error(`Transcript not found: ${transcriptPath}. Run scripts/transcribe.mjs first.`);
  }
  if (!existsSync(takesPath)) {
    throw new Error(`Takes file not found: ${takesPath}`);
  }

  const meta = probeVideo(inputPath);
  const transcript = JSON.parse(readFileSync(transcriptPath, "utf8"));
  const rawTakesJson = JSON.parse(readFileSync(takesPath, "utf8"));
  const rawTakes = Array.isArray(rawTakesJson) ? rawTakesJson : rawTakesJson.takes;
  if (!Array.isArray(rawTakes) || rawTakes.length === 0) {
    throw new Error(`Invalid takes file (${takesPath}): expected non-empty array of takes`);
  }

  const takes = normalizeTakeRanges(rawTakes, transcript.words.length);
  const cutPlan = buildCutPlan(transcript.words, takes, {
    duration: meta.duration,
  });
  writeFileSync(cutsPath, `${JSON.stringify(cutPlan, null, 2)}\n`);
  console.log(
    `Cut plan: ${cutPlan.segments.length} segments (${cutPlan.originalDuration}s -> ${cutPlan.cutDuration}s)`,
  );

  const assContent = generateAssCaptions(cutPlan.keptWords, {
    width: meta.width,
    height: meta.height,
    maxWords: opts.maxWords,
  });
  writeFileSync(assPath, assContent, "utf8");

  renderCutVideoWithCaptions({
    inputPath,
    outputPath,
    segments: cutPlan.segments,
    assPath,
    workDir,
    hasAudio: meta.hasAudio,
  });

  console.log(`Done! Output video: ${outputPath}`);
}

main();
