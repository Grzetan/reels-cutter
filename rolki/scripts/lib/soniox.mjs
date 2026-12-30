import { readFileSync } from "node:fs";
import path from "node:path";
import { requireEnv } from "./env.mjs";

const SONIOX_API_BASE = "https://api.soniox.com/v1";
const DEFAULT_MODEL = "stt-async-v6";
const POLL_INTERVAL_MS = 1500;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sonioxFetch(endpoint, options = {}) {
  const apiKey = requireEnv("SONIOX_API_KEY");
  const res = await fetch(`${SONIOX_API_BASE}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...(options.headers ?? {}),
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Soniox ${options.method ?? "GET"} ${endpoint} failed (${res.status}): ${body}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

export function mergeTokensToWords(tokens) {
  const words = [];
  let current = null;
  let pendingSpace = true;

  for (const token of tokens ?? []) {
    const raw = token.text ?? "";
    if (!raw.trim()) {
      pendingSpace = true;
      continue;
    }

    const start = (token.start_ms ?? 0) / 1000;
    const end = (token.end_ms ?? token.start_ms ?? 0) / 1000;
    const startsNew = pendingSpace || /^\s/.test(raw);
    const cleaned = raw.trim();
    pendingSpace = /\s$/.test(raw);

    if (startsNew || !current) {
      if (current) words.push(current);
      current = { id: words.length, text: cleaned, start, end };
    } else {
      current.text += cleaned;
      current.end = Math.max(current.end, end);
    }
  }

  if (current) words.push(current);
  return words.map((word, id) => ({
    id,
    text: word.text,
    start: Number(word.start.toFixed(3)),
    end: Number(word.end.toFixed(3)),
  }));
}

export async function transcribeWithSoniox(audioPath, { languageHints = ["pl", "en"] } = {}) {
  const model = process.env.SONIOX_MODEL || DEFAULT_MODEL;
  const form = new FormData();
  const bytes = readFileSync(audioPath);
  form.append("file", new Blob([bytes]), path.basename(audioPath));

  const uploaded = await sonioxFetch("/files", {
    method: "POST",
    body: form,
  });

  const job = await sonioxFetch("/transcriptions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      file_id: uploaded.id,
      language_hints: languageHints,
    }),
  });

  try {
    let status = job.status;
    while (status !== "completed") {
      if (status === "error") {
        throw new Error(`Soniox transcription failed: ${job.error_message ?? "unknown error"}`);
      }
      await sleep(POLL_INTERVAL_MS);
      const current = await sonioxFetch(`/transcriptions/${job.id}`);
      status = current.status;
      if (status === "error") {
        throw new Error(`Soniox transcription failed: ${current.error_message ?? "unknown error"}`);
      }
    }

    const transcript = await sonioxFetch(`/transcriptions/${job.id}/transcript`);
    const words = mergeTokensToWords(transcript.tokens);

    return {
      model,
      text: transcript.text,
      words,
      tokens: transcript.tokens,
    };
  } finally {
    await sonioxFetch(`/transcriptions/${job.id}`, { method: "DELETE" }).catch(() => {});
    await sonioxFetch(`/files/${uploaded.id}`, { method: "DELETE" }).catch(() => {});
  }
}
