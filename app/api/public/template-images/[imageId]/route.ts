import { platformBusiness } from "@/lib/messaging/platform-business";
import { headerImagePattern } from "@/lib/templates/model";
import { publicHeaderImage } from "@/lib/templates/repository";

/** Header pictures of Tany's vendor templates. Public, because WhatsApp downloads them without signing in. */
export async function GET(_request: Request, context: { params: Promise<{ imageId: string }> }) {
  const { imageId } = await context.params;
  const missing = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!headerImagePattern.test(imageId)) return missing();
  try {
    const image = await publicHeaderImage(platformBusiness.id, imageId);
    if (!image) return missing();
    return new Response(image.bytes as BodyInit, { headers: {
      "Content-Type": image.type, "Content-Length": String(image.bytes.length), "X-Content-Type-Options": "nosniff",
      // The id is the picture's own hash, so a link never changes what it shows.
      "Cache-Control": "public, max-age=31536000, immutable",
    } });
  } catch {
    console.error("[TEMPLATE_IMAGE_FAILED]");
    return new Response("Unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
