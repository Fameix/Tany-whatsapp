import "server-only";
import { revalidatePath } from "next/cache";
import { DashboardAuthorizationError } from "@/lib/admin/dashboard-session";
import { emptyTemplate, templateContentFrom, type TemplateContent } from "@/lib/templates/model";
import { HeaderImageError, readHeaderImage } from "@/lib/templates/header-image";
import { refreshTemplateStatus, submitTemplateToMeta, TemplateSubmissionError } from "@/lib/templates/meta-templates";
import { createBusinessTemplate, deleteBusinessTemplate, getBusinessTemplate, listBusinessTemplates, TemplateNameTakenError, updateBusinessTemplate } from "@/lib/templates/repository";
import type { StarterTemplate } from "@/lib/templates/starters";

export type TemplateActionResult = { ok: true; id: string; message?: string; headerImage?: string } | { ok: false; message: string };

/** Whose templates an action manages. Callers authorize before building one. */
export type TemplateScope = {
  /** The business the templates are stored under and submitted for. */
  ownerId: string;
  /** The page to refresh after a change. */
  path: string;
  product?: string;
  /** Limits the scope to some of the owner's templates. */
  includes?: (name: string) => boolean;
  /** An extra rule for saved and submitted content; returns the problem to show. */
  check?: (content: TemplateContent) => string | undefined;
  /** Whether these templates may carry a header picture. Only the vendor sender can send one. */
  pictures?: boolean;
};

function failure(error: unknown): TemplateActionResult {
  if (error instanceof DashboardAuthorizationError) return { ok: false, message: "You don't have access to this business." };
  if (error instanceof TemplateNameTakenError) return { ok: false, message: "A template with this name and language already exists. Choose another name." };
  if (error instanceof HeaderImageError) return { ok: false, message: error.message };
  if (error instanceof TemplateSubmissionError) return { ok: false, message: error.message };
  console.error("[TEMPLATE_ACTION_FAILED]", { error: error instanceof Error ? error.name : typeof error });
  return { ok: false, message: "Something went wrong. Please try again." };
}

/** Authorizes by building the scope, then runs the action; every failure becomes a message. */
export async function withScope(scope: () => Promise<TemplateScope>, action: (scope: TemplateScope) => Promise<TemplateActionResult>): Promise<TemplateActionResult> {
  try {
    const resolved = await scope();
    const result = await action(resolved);
    if (result.ok) revalidatePath(resolved.path);
    return result;
  } catch (error) { return failure(error); }
}

const missing: TemplateActionResult = { ok: false, message: "Template not found." };
async function find(scope: TemplateScope, id: string) {
  const template = await getBusinessTemplate(scope.ownerId, id);
  return template && (scope.includes?.(template.name) ?? true) ? template : null;
}

/** Only the editable fields, normalised; ids and lifecycle fields never come from the client. */
function cleanContent(input: unknown): TemplateContent {
  const value = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const content = templateContentFrom(value);
  return { ...content, name: content.name.trim().toLowerCase(), examples: content.examples.slice(0, 20) };
}

/** Copies a read-only starter into a draft owned by the scope's business. */
export async function copyStarter(scope: TemplateScope, starter: StarterTemplate | null | undefined, picture?: unknown): Promise<TemplateActionResult> {
  if (!starter) return { ok: false, message: "This starter template isn't available for your product." };
  const image = scope.pictures && starter.picture ? await readHeaderImage(picture) : undefined;
  const taken = new Set((await listBusinessTemplates(scope.ownerId)).map(template => `${template.name}:${template.language}`));
  let name = starter.name;
  for (let n = 2; taken.has(`${name}:en`); n++) name = `${starter.name}_${n}`;
  const id = await createBusinessTemplate(scope.ownerId, { ...emptyTemplate(), headerImage: image?.id ?? "", name, category: starter.category, body: starter.body, buttons: starter.buttons.map(button => ({ ...button })), examples: [...starter.examples] }, { starterKey: starter.key, product: scope.product, image });
  return { ok: true, id };
}

export async function save(scope: TemplateScope, id: string | null, input: unknown, picture?: unknown): Promise<TemplateActionResult> {
  const cleaned = cleanContent(input);
  const image = scope.pictures && picture ? await readHeaderImage(picture) : undefined;
  const current = id ? await find(scope, id) : null;
  if (id && !current) return missing;
  // The client can keep the saved picture or remove it; only an upload adds one.
  const headerImage = image?.id ?? (cleaned.headerImage && cleaned.headerImage === current?.headerImage ? current.headerImage : "");
  const content = { ...cleaned, headerImage };
  if (!/^[a-z0-9_]{1,120}$/.test(content.name)) return { ok: false, message: "Give the template a name using lowercase letters, numbers and underscores." };
  const problem = scope.check?.(content);
  if (problem) return { ok: false, message: problem };
  if (!id || !current) return { ok: true, id: await createBusinessTemplate(scope.ownerId, content, { product: scope.product, image }), message: "Draft saved.", headerImage };
  if (current.status !== "draft" && current.status !== "rejected") return { ok: false, message: "Templates in review or approved by Meta can't be edited." };
  // A submitted template keeps its name and language; Meta identifies it by them.
  if (current.metaTemplateId && (content.name !== current.name || content.language !== current.language))
    return { ok: false, message: "A template submitted to Meta keeps its name and language. Create a new template to change them." };
  await updateBusinessTemplate(scope.ownerId, id, { content, image, status: current.status });
  return { ok: true, id, message: "Draft saved.", headerImage };
}

export async function submit(scope: TemplateScope, id: string): Promise<TemplateActionResult> {
  const current = await find(scope, id);
  if (!current) return missing;
  const problem = scope.check?.(current);
  if (problem) return { ok: false, message: problem };
  const template = await submitTemplateToMeta(scope.ownerId, id);
  return { ok: true, id, message: template.status === "approved" ? "Approved by Meta." : "Submitted to Meta for review." };
}

export async function refresh(scope: TemplateScope, id: string): Promise<TemplateActionResult> {
  if (!await find(scope, id)) return missing;
  const template = await refreshTemplateStatus(scope.ownerId, id);
  return { ok: true, id, message: template.status === "pending" ? "Still in review with Meta." : `Status: ${template.status}.` };
}

export async function remove(scope: TemplateScope, id: string): Promise<TemplateActionResult> {
  const current = await find(scope, id);
  if (!current || current.status !== "draft" || current.metaTemplateId) return { ok: false, message: "Only drafts that were never submitted can be deleted." };
  await deleteBusinessTemplate(scope.ownerId, id);
  return { ok: true, id, message: "Draft deleted." };
}
