#!/usr/bin/env node
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatTranscriptForAgent } from "./lib/cuts.mjs";
import { loadEnv } from "./lib/env.mjs";
import { extractAudio, probeVideo } from "./lib/ffmpeg.mjs";
import { transcribeWithSoniox } from "./lib/soniox.mjs";

const rolkiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
loadEnv(rolkiRoot);

const inputArg = process.argv[2];
if (!inputArg) {
  console.error("Usage: node scripts/transcribe.mjs <input.mp4>");
  process.exit(1);
}

async function main() {
  const inputPath = path.resolve(inputArg);
  if (!existsSync(inputPath)) {
    throw new Error(`Input file not found: ${inputPath}`);
  }

  const slug = path.basename(inputPath, path.extname(inputPath));
  const workDir = path.join(rolkiRoot, "work", slug);
  mkdirSync(workDir, { recursive: true });

  const audioPath = path.join(workDir, "audio.mp3");
  const transcriptJsonPath = path.join(workDir, "transcript.json");
  const transcriptTxtPath = path.join(workDir, "transcript.txt");

  const meta = probeVideo(inputPath);
  console.log(`Input: ${inputPath} (${meta.width}x${meta.height}, ${meta.duration.toFixed(2)}s)`);

  console.log("1/2 Extracting audio...");
  extractAudio(inputPath, audioPath);

  console.log("2/2 Transcribing with Soniox...");
  const transcript = await transcribeWithSoniox(audioPath);
  writeFileSync(transcriptJsonPath, `${JSON.stringify(transcript, null, 2)}\n`);
  writeFileSync(transcriptTxtPath, `${formatTranscriptForAgent(transcript.words)}\n`);

  console.log(`Done! ${transcript.words.length} words saved to:`);
  console.log(`  ${transcriptTxtPath}`);
  console.log(`  ${transcriptJsonPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
