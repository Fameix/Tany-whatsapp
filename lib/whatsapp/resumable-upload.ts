import "server-only";

export const metaAppId = () => {
  const id = (process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID || "").trim();
  return /^\d{5,30}$/.test(id) ? id : "";
};

type Call = (path: string, init: { method: "POST"; headers?: Record<string, string>; body?: BodyInit }) => Promise<{ id?: string; h?: string }>;

/** Meta's Resumable Upload API: returns the file's handle, or null when Meta gives none. `call` sends each request and handles its errors. */
export async function resumableUpload(bytes: Uint8Array, type: string, call: Call): Promise<string | null> {
  const appId = metaAppId();
  if (!appId) return null;
  const session = await call(`${appId}/uploads?file_length=${bytes.length}&file_type=${encodeURIComponent(type)}`, { method: "POST" });
  if (!session.id || !/^upload:[\w=?&.-]+$/.test(session.id)) return null;
  const uploaded = await call(session.id, { method: "POST", headers: { file_offset: "0", "Content-Type": type }, body: bytes as BodyInit });
  return uploaded.h || null;
}
