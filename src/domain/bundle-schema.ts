import { z } from "zod";
import { AuthorBriefSchema, computeBriefHash } from "./brief-schema.js";
import { DiffPacketSchema } from "./packet-schema.js";
import { ReviewSchema } from "./review-schema.js";

export const HtmlBundleSchema = z.object({
  schemaVersion: z.literal("2.0"),
  packet: DiffPacketSchema,
  brief: AuthorBriefSchema,
  briefHash: z.string().regex(/^[0-9a-f]{64}$/),
  review: ReviewSchema.optional(),
});

export type HtmlBundle = z.infer<typeof HtmlBundleSchema>;

export class BundleExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BundleExtractionError";
  }
}

const BUNDLE_SCRIPT_REGEX =
  /<script\b[^>]*\bid=["']intent-diff-bundle["'][^>]*>([\s\S]*?)<\/script>/i;

/** Extracts and validates the embedded v2 bundle JSON from a rendered intent-diff HTML file. */
export function extractBundleFromHtml(html: string): HtmlBundle {
  const match = BUNDLE_SCRIPT_REGEX.exec(html);
  const rawJson = match?.[1];
  if (rawJson === undefined) {
    throw new BundleExtractionError(
      'HTML does not contain an embedded <script id="intent-diff-bundle"> payload.',
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJson);
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new BundleExtractionError(
      `Invalid JSON inside intent-diff-bundle script tag: ${detail}`,
    );
  }

  const parsed = HtmlBundleSchema.safeParse(parsedJson);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const loc = first && first.path.length > 0 ? first.path.join(".") : "$";
    throw new BundleExtractionError(
      `Invalid v2 bundle schema at ${loc}: ${first?.message ?? "unknown error"}`,
    );
  }

  const bundle = parsed.data;
  const actualBriefHash = computeBriefHash(bundle.brief);
  if (actualBriefHash !== bundle.briefHash) {
    throw new BundleExtractionError(
      `Embedded briefHash mismatch: expected "${actualBriefHash}", found "${bundle.briefHash}".`,
    );
  }

  if (bundle.brief.packetHash !== bundle.packet.packetHash) {
    throw new BundleExtractionError(
      `Embedded brief packetHash "${bundle.brief.packetHash}" does not match packet "${bundle.packet.packetHash}".`,
    );
  }

  return bundle;
}
