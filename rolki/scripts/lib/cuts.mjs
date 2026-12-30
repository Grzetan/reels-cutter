const PAD_BEFORE_SEC = 0.06;
const PAD_AFTER_SEC = 0.15;
const MAX_LAST_WORD_SEC = 1.15;

function round3(value) {
  return Number(value.toFixed(3));
}

export function formatTranscriptForAgent(words) {
  const parts = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (i > 0) {
      const gap = word.start - words[i - 1].end;
      if (gap >= 0.4) {
        parts.push(`\n[PAUSE ${gap.toFixed(2)}s]\n`);
      }
    }
    parts.push(`[${word.id}] ${word.text}`);
  }
  return parts.join(" ").replace(/ \n/g, "\n").replace(/\n /g, "\n");
}

export function normalizeTakeRanges(rawTakes, totalWords) {
  const valid = rawTakes
    .map((take) => ({
      start_word_id: Math.max(0, Math.min(totalWords - 1, Math.trunc(Number(take.start_word_id)))),
      end_word_id: Math.max(0, Math.min(totalWords - 1, Math.trunc(Number(take.end_word_id)))),
      reason: String(take.reason ?? ""),
    }))
    .filter((take) => take.start_word_id <= take.end_word_id)
    .sort((a, b) => a.start_word_id - b.start_word_id);

  const merged = [];
  for (const take of valid) {
    const prev = merged[merged.length - 1];
    if (prev && take.start_word_id <= prev.end_word_id) {
      prev.end_word_id = Math.max(prev.end_word_id, take.end_word_id);
      if (take.reason && prev.reason !== take.reason) {
        prev.reason = [prev.reason, take.reason].filter(Boolean).join("; ");
      }
    } else {
      merged.push(take);
    }
  }
  return merged;
}

function spokenEnd(word) {
  const letters = word.text.replace(/[^\p{L}\p{N}]/gu, "").length || 1;
  const estimate = Math.min(MAX_LAST_WORD_SEC, Math.max(0.35, letters * 0.08));
  return Math.min(word.end, word.start + estimate);
}

export function buildCutPlan(words, takes, { duration } = {}) {
  const rawGroups = [];

  for (const take of takes) {
    const group = [];
    for (let id = take.start_word_id; id <= take.end_word_id; id++) {
      const word = words[id];
      if (word) group.push(word);
    }
    if (group.length > 0) {
      rawGroups.push({ words: group, reason: take.reason });
    }
  }

  const paddedSegments = rawGroups.map(({ words: group, reason }) => {
    const first = group[0];
    const last = group[group.length - 1];
    const prevWordEnd = first.id > 0 ? words[first.id - 1].end : 0;
    const nextWordStart = last.id < words.length - 1 ? words[last.id + 1].start : duration;

    const start = Math.max(
      0,
      Math.min(first.start, Math.max(prevWordEnd, first.start - PAD_BEFORE_SEC)),
    );
    const lastSpoken = spokenEnd(last);
    const end = Math.min(duration, nextWordStart, lastSpoken + PAD_AFTER_SEC);

    return {
      start: round3(start),
      end: round3(Math.max(end, start + 0.05)),
      reason,
      words: group,
    };
  });

  const segments = [];
  for (const seg of paddedSegments) {
    const prev = segments[segments.length - 1];
    if (prev && seg.start <= prev.end + 0.02) {
      prev.end = Math.max(prev.end, seg.end);
      prev.words = [...prev.words, ...seg.words];
    } else {
      segments.push(seg);
    }
  }

  let offset = 0;
  const keptWords = [];
  const cleanSegments = segments.map((seg) => {
    const segDuration = seg.end - seg.start;
    for (const word of seg.words) {
      const mappedStart = round3(offset + Math.max(0, word.start - seg.start));
      const mappedEnd = round3(offset + Math.min(segDuration, Math.max(0, word.end - seg.start)));
      keptWords.push({
        id: keptWords.length,
        sourceId: word.id,
        text: word.text,
        start: mappedStart,
        end: Math.max(mappedStart + 0.02, mappedEnd),
      });
    }
    const summary = {
      start: seg.start,
      end: seg.end,
      text: seg.words.map((w) => w.text).join(" "),
      reason: seg.reason,
    };
    offset += segDuration;
    return summary;
  });

  return {
    originalDuration: round3(duration),
    cutDuration: round3(offset),
    takes,
    segments: cleanSegments,
    keptWords,
  };
}
