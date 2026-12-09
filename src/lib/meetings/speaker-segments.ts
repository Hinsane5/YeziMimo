export type SpeakerSegment = {
  speaker: string;
  start_sec: number;
  end_sec: number;
  text: string;
};

export const MAX_SPEAKER_SEGMENTS = 2_000;
export const MAX_SPEAKER_LABEL_LENGTH = 100;
export const MAX_SEGMENT_TEXT_LENGTH = 20_000;
const MAX_SEGMENTS_JSON_LENGTH = 500_000;

export type SpeakerSegmentsValidation =
  | { ok: true; value: SpeakerSegment[] }
  | { ok: false; reason: "invalid" | "too_large" };

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function isSpeakerSegment(value: unknown): value is SpeakerSegment {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.speaker === "string" &&
    candidate.speaker.trim().length > 0 &&
    candidate.speaker.trim().length <= MAX_SPEAKER_LABEL_LENGTH &&
    isFiniteNonNegative(candidate.start_sec) &&
    isFiniteNonNegative(candidate.end_sec) &&
    candidate.end_sec >= candidate.start_sec &&
    typeof candidate.text === "string" &&
    candidate.text.trim().length > 0 &&
    candidate.text.trim().length <= MAX_SEGMENT_TEXT_LENGTH
  );
}

export function parseSpeakerSegments(value: unknown): SpeakerSegment[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_SPEAKER_SEGMENTS) {
    return null;
  }

  const normalized: SpeakerSegment[] = [];
  for (const item of value) {
    if (!isSpeakerSegment(item)) return null;
    normalized.push({
      speaker: item.speaker.trim(),
      start_sec: item.start_sec,
      end_sec: item.end_sec,
      text: item.text.trim(),
    });
  }
  return normalized;
}

export function parseEditableSpeakerSegments(value: string): SpeakerSegmentsValidation {
  if (value.length > MAX_SEGMENTS_JSON_LENGTH) {
    return { ok: false, reason: "too_large" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return { ok: false, reason: "invalid" };
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    return { ok: false, reason: "invalid" };
  }

  if (parsed.length > MAX_SPEAKER_SEGMENTS) {
    return { ok: false, reason: "too_large" };
  }

  const segments = parseSpeakerSegments(parsed);
  if (!segments) {
    return { ok: false, reason: "invalid" };
  }

  return { ok: true, value: segments };
}

export function getUniqueSpeakers(segments: SpeakerSegment[]): string[] {
  const seen = new Set<string>();
  const speakers: string[] = [];
  for (const segment of segments) {
    if (!seen.has(segment.speaker)) {
      seen.add(segment.speaker);
      speakers.push(segment.speaker);
    }
  }
  return speakers;
}

export function renameSpeakerLabel(
  segments: SpeakerSegment[],
  fromSpeaker: string,
  toSpeaker: string,
): SpeakerSegment[] {
  const nextLabel = toSpeaker.trim();
  if (!nextLabel || nextLabel.length > MAX_SPEAKER_LABEL_LENGTH || fromSpeaker === nextLabel) {
    return segments;
  }
  return segments.map((segment) =>
    segment.speaker === fromSpeaker ? { ...segment, speaker: nextLabel } : segment,
  );
}

export function formatSegmentTimestamp(seconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatSpeakerSegmentsAsText(segments: SpeakerSegment[]): string {
  return segments
    .map(
      (segment) =>
        `[${formatSegmentTimestamp(segment.start_sec)}–${formatSegmentTimestamp(segment.end_sec)}] ${segment.speaker}: ${segment.text}`,
    )
    .join("\n");
}
