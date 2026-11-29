import { parseApiResponse } from "@/lib/api-client";

// Screenshots on feedback and on help messages. The picture is shrunk in the browser first, then
// uploaded on its own; the message later refers to it by id.

export const MAX_ATTACHMENTS = 4;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_EDGE = 1600;
const KEEP_AS_IS_BYTES = 1.2 * 1024 * 1024;
const ACCEPTED = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

export type UploadedAttachment = { id: string; url: string; contentType: string };

export function isAcceptedImage(file: File): boolean {
  return ACCEPTED.has(file.type);
}

/** Pulls the images out of a paste or drop. Anything that is not a picture is ignored. */
export function imagesFrom(list: DataTransfer | null | undefined): File[] {
  if (!list) return [];
  const files: File[] = [];
  for (const item of Array.from(list.items ?? [])) {
    if (item.kind !== "file") continue;
    const file = item.getAsFile();
    if (file && file.type.startsWith("image/")) files.push(file);
  }
  if (files.length === 0) {
    for (const file of Array.from(list.files ?? [])) {
      if (file.type.startsWith("image/")) files.push(file);
    }
  }
  return files;
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Scales a big screenshot down so the upload is quick. Small images and GIFs go up untouched. */
export async function shrinkImage(file: File): Promise<Blob> {
  if (file.type === "image/gif") return file;
  if (typeof createImageBitmap !== "function") return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    if (longest <= MAX_EDGE && file.size <= KEEP_AS_IS_BYTES) return file;
    const scale = Math.min(1, MAX_EDGE / longest);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const shrunk = (await toBlob(canvas, "image/webp", 0.88)) ?? (await toBlob(canvas, "image/jpeg", 0.88));
    if (!shrunk || shrunk.size === 0) return file;
    return shrunk.size < file.size || file.size > MAX_UPLOAD_BYTES ? shrunk : file;
  } finally {
    bitmap.close();
  }
}

export async function uploadHelpAttachment(file: File): Promise<UploadedAttachment> {
  if (!isAcceptedImage(file)) throw new Error("Use a PNG, JPEG, WebP or GIF image.");
  const blob = await shrinkImage(file);
  if (blob.size > MAX_UPLOAD_BYTES) throw new Error("That image is too large. Try a smaller screenshot.");
  const response = await fetch("/api/v1/help/attachments", {
    method: "POST",
    headers: { "Content-Type": blob.type || file.type, Accept: "application/json" },
    body: blob,
    credentials: "same-origin",
  });
  return parseApiResponse<UploadedAttachment>(response);
}
