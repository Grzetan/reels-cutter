function formatAssTime(seconds) {
  const clamped = Math.max(0, seconds);
  const totalCentis = Math.round(clamped * 100);
  const cs = totalCentis % 100;
  const totalSec = Math.floor(totalCentis / 100);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function escapeAssText(text) {
  return text.replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}");
}

export function groupCaptionWords(words, { maxWords = 6, maxChars = 40, maxPauseSec = 0.35 } = {}) {
  const groups = [];
  let current = [];
  let chars = 0;

  const flush = () => {
    if (current.length === 0) return;
    groups.push(current);
    current = [];
    chars = 0;
  };

  for (const word of words) {
    const nextChars = chars + word.text.length + (current.length > 0 ? 1 : 0);
    const pause = current.length > 0 ? word.start - current[current.length - 1].end : 0;

    if (
      current.length > 0 &&
      (current.length >= maxWords || nextChars > maxChars || pause > maxPauseSec)
    ) {
      flush();
    }

    current.push(word);
    chars += word.text.length + (current.length > 1 ? 1 : 0);

    if (/[.!?]$/.test(word.text)) {
      flush();
    }
  }
  flush();

  return groups;
}

function splitIntoTwoLines(group, maxLineChars) {
  const total = group.reduce((sum, w) => sum + w.text.length, 0) + group.length - 1;
  if (group.length < 2 || total <= maxLineChars) return group.length;

  let best = 1;
  let bestDiff = Infinity;
  let left = 0;
  for (let i = 1; i < group.length; i++) {
    left += group[i - 1].text.length + (i > 1 ? 1 : 0);
    const right = total - left - 1;
    const diff = Math.abs(left - right);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return best;
}

export function generateAssCaptions(
  words,
  { width = 1080, height = 1920, maxWords = 6, maxChars = 40 } = {},
) {
  const fontSize = Math.round(height * 0.036);
  const outline = 2;
  const shadow = 0;
  const marginH = Math.round(width / 12);
  const maxLineChars = 22;
  const marginV = Math.round(height / 5);
  const fadeMs = 120;

  const header = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,Inter,${fontSize},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,${outline},${shadow},2,${marginH},${marginH},${marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const groups = groupCaptionWords(words, { maxWords, maxChars });
  const events = [];

  for (let g = 0; g < groups.length; g++) {
    const group = groups[g];
    const nextGroupStart = groups[g + 1]?.[0]?.start;
    const lastWord = group[group.length - 1];
    const groupEnd =
      nextGroupStart !== undefined
        ? Math.min(nextGroupStart, lastWord.end + 0.15)
        : lastWord.end + 0.15;

    const breakAt = splitIntoTwoLines(group, maxLineChars);

    for (let i = 0; i < group.length; i++) {
      const start = group[i].start;
      const rawEnd = i + 1 < group.length ? group[i + 1].start : groupEnd;
      const end = Math.max(start + 0.04, rawEnd);
      const text = group
        .map((w, index) => {
          const escaped = escapeAssText(w.text);
          const separator = index === 0 ? "" : index === breakAt ? "\\N" : " ";
          if (index < i) return `${separator}${escaped}`;
          if (index === i) return `${separator}{\\alpha&HFF&\\t(0,${fadeMs},\\alpha&H00&)}${escaped}`;
          return `${separator}{\\alpha&HFF&}${escaped}`;
        })
        .join("");

      events.push(`Dialogue: 0,${formatAssTime(start)},${formatAssTime(end)},Default,,0,0,0,,${text}`);
    }
  }

  return `${[...header, ...events].join("\n")}\n`;
}
