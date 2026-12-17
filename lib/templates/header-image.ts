import "server-only";
import { createHash } from "node:crypto";
import { imageDimensions } from "@/lib/whatsapp/business-profile-model";

export type HeaderImage = { id: string; type: string; bytes: Uint8Array };
export class HeaderImageError extends Error {}

/** Under the 1 MB limit of a server action. The editor shrinks pictures before sending them. */
const maxBytes = 900_000;
const minWidth = 600;

/** Checks an uploaded header picture by its bytes, not by what the browser says it is. */
export async function readHeaderImage(file: unknown): Promise<HeaderImage> {
  if (!(file instanceof Blob) || !file.size) throw new HeaderImageError("Choose a picture.");
  if (file.size > maxBytes) throw new HeaderImageError("Use a picture under 900 KB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const size = imageDimensions(bytes);
  if (!size) throw new HeaderImageError("This picture couldn't be read. Use a JPG or PNG.");
  if (size.width < minWidth) throw new HeaderImageError(`Use a picture at least ${minWidth} pixels wide.`);
  return { id: createHash("sha256").update(bytes).digest("hex"), type: bytes[0] === 0x89 ? "image/png" : "image/jpeg", bytes };
}
