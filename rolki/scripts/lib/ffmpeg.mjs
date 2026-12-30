import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";

export function probeVideo(videoPath) {
  const raw = execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      videoPath,
    ],
    { encoding: "utf8" },
  );
  const info = JSON.parse(raw);
  const videoStream = info.streams?.find((s) => s.codec_type === "video");
  const audioStream = info.streams?.find((s) => s.codec_type === "audio");
  if (!videoStream) {
    throw new Error(`No video stream found in ${videoPath}`);
  }

  let width = Number(videoStream.width);
  let height = Number(videoStream.height);
  const rotation =
    Number(videoStream.tags?.rotate ?? 0) ||
    Number(videoStream.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0);

  if (Math.abs(rotation) % 180 === 90) {
    [width, height] = [height, width];
  }

  const duration = Number(info.format?.duration ?? videoStream.duration ?? 0);
  return {
    width,
    height,
    duration,
    hasAudio: Boolean(audioStream),
  };
}

export function extractAudio(videoPath, audioPath) {
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      videoPath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "64k",
      audioPath,
    ],
    { stdio: "inherit" },
  );
}

function escapeFilterPath(filePath) {
  return filePath.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

export function renderCutVideoWithCaptions({
  inputPath,
  outputPath,
  segments,
  assPath,
  workDir,
  hasAudio = true,
}) {
  if (segments.length === 0) {
    throw new Error("Cut plan contains zero segments");
  }

  const args = ["-y"];
  const lines = [];
  const concatInputs = [];

  segments.forEach((seg, index) => {
    const start = seg.start.toFixed(3);
    const duration = Math.max(0.01, seg.end - seg.start).toFixed(3);
    args.push("-ss", start, "-t", duration, "-i", inputPath);
    lines.push(`[${index}:v]setpts=PTS-STARTPTS[v${index}];`);
    if (hasAudio) {
      lines.push(`[${index}:a]asetpts=PTS-STARTPTS[a${index}];`);
      concatInputs.push(`[v${index}][a${index}]`);
    } else {
      concatInputs.push(`[v${index}]`);
    }
  });

  const escapedAss = escapeFilterPath(path.resolve(assPath));
  if (hasAudio) {
    lines.push(`${concatInputs.join("")}concat=n=${segments.length}:v=1:a=1[vcat][acat];`);
    lines.push(`[vcat]ass='${escapedAss}'[vout]`);
  } else {
    lines.push(`${concatInputs.join("")}concat=n=${segments.length}:v=1:a=0[vcat];`);
    lines.push(`[vcat]ass='${escapedAss}'[vout]`);
  }

  const filterScriptPath = path.join(workDir, "filter.txt");
  writeFileSync(filterScriptPath, lines.join("\n"));

  args.push(
    "-filter_complex_script",
    filterScriptPath,
    "-map",
    "[vout]",
  );

  if (hasAudio) {
    args.push("-map", "[acat]", "-c:a", "aac", "-b:a", "192k");
  }

  args.push(
    "-c:v",
    "libx264",
    "-preset",
    "fast",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    outputPath,
  );

  execFileSync("ffmpeg", args, { stdio: "inherit" });
}
