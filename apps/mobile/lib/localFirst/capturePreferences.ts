import type { CaptureMode, LocalRecord } from "./model";
import { z } from "zod";

export const CAPTURE_SOURCES = "capture:source-defaults";
interface CapturePreset {
  captureMode: CaptureMode;
  labels: string[];
}
const presetsSchema = z
  .array(
    z.tuple([
      z.string().max(253),
      z.object({
        captureMode: z.enum(["link", "article"]),
        labels: z.array(z.string().max(200)).max(30),
      }),
    ]),
  )
  .max(50);

export function captureHost(value: string) {
  try {
    const url = new URL(value.trim());
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return undefined;
    const host = url.hostname;
    return /^(?:www\.|mobile\.|m\.)?(?:twitter\.com|x\.com)$/.test(host)
      ? "x.com"
      : host;
  } catch {
    return undefined;
  }
}

function xPost(value: string) {
  if (captureHost(value) !== "x.com") return undefined;
  return new URL(value).pathname.match(
    /^\/(?:[\w]+|i\/web)\/status\/(\d+)\/?$/,
  )?.[1];
}

export function findSavedCapture(records: LocalRecord[], url: string) {
  const live = records.filter((record) => !record.deleted && record.url);
  const exact = live.find((record) => record.url === url);
  if (exact) return exact;
  const post = xPost(url);
  if (!post) return undefined;
  const matches = live.filter((record) => xPost(record.url!) === post);
  return new Set(matches.map((record) => record.id)).size === 1
    ? matches[0]
    : undefined;
}

export function readCapturePresets(value?: string) {
  if (!value || value.length > 500_000) return new Map<string, CapturePreset>();
  try {
    return new Map(presetsSchema.parse(JSON.parse(value)));
  } catch {
    return new Map<string, CapturePreset>();
  }
}
