import { z } from "zod";

export const IMAGE_BUDGET = 20 * 1024 * 1024;
export const IMAGE_SOURCE_LIMIT = 20 * 1024 * 1024;
export const DEVICE_RECORD_LIMIT = 36 * 1024 * 1024;
export const IMAGE_DOWNLOAD_BUDGET = 128 * 1024 * 1024;
export const imageModeSchema = z.enum(["balanced", "clear", "original"]);
export type ImageMode = z.infer<typeof imageModeSchema>;
export const IMAGE_PRESETS = {
  balanced: { width: 2048, height: 12000, quality: 0.88 },
  clear: { width: 3072, height: 16000, quality: 0.96 },
};
export function imageSize(data: string) {
  const content = data.slice(data.indexOf(",") + 1);
  return (
    (content.length / 4) * 3 -
    (content.endsWith("==") ? 2 : content.endsWith("=") ? 1 : 0)
  );
}
export const storedImageSchema = z
  .string()
  .max(Math.ceil(IMAGE_BUDGET / 3) * 4 + 80)
  .regex(/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/)
  .refine((s) => s.slice(s.indexOf(",") + 1).length % 4 === 0);
export const imageLibrarySchema = z
  .record(z.string().regex(/^image_\d+$/), storedImageSchema)
  .refine(
    (images) =>
      Object.keys(images).length <= 32 &&
      Object.values(images).reduce((sum, value) => sum + imageSize(value), 0) <=
        IMAGE_BUDGET,
  );
export type ImageLibrary = z.infer<typeof imageLibrarySchema>;
export const imageUrl = (id: string) => `https://mykeep.invalid/images/${id}`;
export function imageSource(source: string, images?: ImageLibrary) {
  const id = source.match(
    /^https:\/\/mykeep\.invalid\/images\/(image_\d+)$/,
  )?.[1];
  return id && images?.[id] ? images[id] : source;
}
export function renderImages(body: string, images?: ImageLibrary) {
  return images
    ? body.replace(
        /(!\[[^\]]*\]\()https:\/\/mykeep\.invalid\/images\/(image_\d+)(\))/g,
        (match, before: string, id: string, after: string) =>
          images[id] ? `${before}${images[id]}${after}` : match,
      )
    : body;
}
export type ImageOptimizer = (data: string) => Promise<string>;
