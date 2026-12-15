import { gunzipSync, gzipSync } from "node:zlib";
import { z } from "zod";
import { validateVerification } from "../verification/plan.js";
import { Hash, VerificationSchema } from "../verification/schema.js";
import {
  AuthorBriefSchema,
  computeBriefHash,
  hashDocument,
} from "./brief-schema.js";
import { DiffPacketSchema } from "./packet-schema.js";
import { ReviewSchema } from "./review-schema.js";

export const BUNDLE_GZIP_THRESHOLD_BYTES = 256 * 1024;
export const MAX_DECOMPRESSED_BUNDLE_BYTES = 256 * 1024 * 1024;

const common = {
  packet: DiffPacketSchema,
  brief: AuthorBriefSchema,
  briefHash: z.string().regex(/^[0-9a-f]{64}$/),
  review: ReviewSchema.optional(),
};
const PreviousReviewSchema = z.strictObject({
  review: ReviewSchema,
  runHashes: z.array(Hash),
});
export type PreviousReview = z.infer<typeof PreviousReviewSchema>;
export const HtmlBundleSchema = z.discriminatedUnion("schemaVersion", [
  z.object({ schemaVersion: z.literal("2.0"), ...common }),
  z.strictObject({
    schemaVersion: z.literal("2.1"),
    ...common,
    verification: VerificationSchema,
    verificationHash: Hash,
    previousReviews: z.array(PreviousReviewSchema),
  }),
]);

export type HtmlBundle = z.infer<typeof HtmlBundleSchema>;

export class BundleExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BundleExtractionError";
  }
}

const BUNDLE_SCRIPT_REGEX =
  /<script\b([^>]*\bid=["']intent-diff-bundle["'][^>]*)>([\s\S]*?)<\/script>/i;
const DATA_ENCODING_REGEX = /\bdata-encoding\s*=\s*["']([^"']+)["']/i;
const BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;

function escapeJsonStringForScriptTag(rawJson: string): string {
  return rawJson
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

/** Encodes a v2 HtmlBundle into a `<script id="intent-diff-bundle">` tag, using gzip+base64 above the byte threshold. */
export function encodeBundleScriptTag(
  bundle: HtmlBundle,
  gzipThresholdBytes = BUNDLE_GZIP_THRESHOLD_BYTES,
): string {
  const rawJson = JSON.stringify(bundle);
  if (
    bundle.schemaVersion === "2.1" &&
    Buffer.byteLength(rawJson) > MAX_DECOMPRESSED_BUNDLE_BYTES
  )
    throw new Error("Report exceeds decompressed size limit");
  if (Buffer.byteLength(rawJson, "utf8") <= gzipThresholdBytes) {
    return `<script id="intent-diff-bundle" type="application/json">${escapeJsonStringForScriptTag(rawJson)}</script>`;
  }

  const compressed = gzipSync(Buffer.from(rawJson, "utf8"), { level: 6 });
  const base64 = compressed.toString("base64");
  return `<script id="intent-diff-bundle" type="application/octet-stream" data-encoding="gzip-base64">${base64}</script>`;
}

/** Extracts and validates the embedded v2 bundle JSON from a rendered intent-diff HTML file. */
export function extractBundleFromHtml(html: string): HtmlBundle {
  const match = BUNDLE_SCRIPT_REGEX.exec(html);
  const attrs = match?.[1];
  const body = match?.[2];
  if (attrs === undefined || body === undefined) {
    throw new BundleExtractionError(
      'HTML does not contain an embedded <script id="intent-diff-bundle"> payload.',
    );
  }

  const encodingMatch = DATA_ENCODING_REGEX.exec(attrs);
  const encoding = encodingMatch?.[1]?.toLowerCase();

  let rawJson: string;
  if (encoding === undefined) {
    rawJson = body;
  } else if (encoding === "gzip-base64") {
    const cleaned = body.replaceAll(/\s+/g, "");
    if (
      cleaned.length === 0 ||
      cleaned.length % 4 !== 0 ||
      !BASE64_REGEX.test(cleaned)
    ) {
      throw new BundleExtractionError(
        "Invalid base64 payload inside gzip-base64 intent-diff-bundle script tag.",
      );
    }
    try {
      const compressed = Buffer.from(cleaned, "base64");
      const decompressed = gunzipSync(compressed, {
        maxOutputLength: MAX_DECOMPRESSED_BUNDLE_BYTES,
      });
      rawJson = decompressed.toString("utf8");
    } catch (err: unknown) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new BundleExtractionError(
        `Failed to decompress gzip-base64 intent-diff-bundle payload: ${detail}`,
      );
    }
  } else {
    throw new BundleExtractionError(
      `Unsupported intent-diff-bundle encoding "${encoding}".`,
    );
  }

  if (Buffer.byteLength(rawJson) > MAX_DECOMPRESSED_BUNDLE_BYTES)
    throw new BundleExtractionError("Embedded bundle exceeds size limit");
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

  if (bundle.schemaVersion === "2.1") {
    if (hashDocument(bundle.verification) !== bundle.verificationHash)
      throw new BundleExtractionError("Embedded verificationHash mismatch");
    if (
      bundle.review &&
      (bundle.review.verificationHash !== bundle.verificationHash ||
        bundle.review.packetHash !== bundle.packet.packetHash ||
        bundle.review.briefHash !== bundle.briefHash)
    )
      throw new BundleExtractionError("Review target mismatch");
    validateVerification(bundle.packet, bundle.brief, bundle.verification);
  }
  return bundle;
}
