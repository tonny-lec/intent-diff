import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { hashDocument } from "../domain/brief-schema.js";
import {
  extractBundleFromHtml,
  type HtmlBundle,
  type PreviousReview,
} from "../domain/bundle-schema.js";
import { readTextFile, writeTextFileAtomic } from "../infra/fs.js";
import { renderHtmlReport } from "../render/html-renderer.js";
import { assetPath, inspectAttachments } from "../verification/artifacts.js";
import type { Run } from "../verification/schema.js";

type EvidenceBundle = Extract<HtmlBundle, { schemaVersion: "2.1" }>;
export function targetHash(bundle: HtmlBundle) {
  return bundle.schemaVersion === "2.1" ? bundle.verificationHash : undefined;
}

function history(previous: EvidenceBundle): PreviousReview[] {
  return previous.review
    ? [
        ...previous.previousReviews,
        {
          review: previous.review,
          runHashes: previous.verification.runs.map((r) => r.runHash),
        },
      ]
    : previous.previousReviews;
}

export function readReport(path: string): HtmlBundle {
  const bundle = extractBundleFromHtml(readTextFile(resolve(path)));
  if (bundle.schemaVersion === "2.0") return bundle;
  const verification = {
    ...bundle.verification,
    attachmentIssues: inspectAttachments(bundle.verification.runs, path),
  };
  const verificationHash = hashDocument(verification);
  if (verificationHash === bundle.verificationHash) return bundle;
  const { review: _, ...rest } = bundle;
  return {
    ...rest,
    verification,
    verificationHash,
    previousReviews: history(bundle),
  };
}

/** A light review context can refer to validated local files instead of inline media. */
export function reviewEvidence(
  bundle: EvidenceBundle,
  source: string,
  assets?: string,
) {
  const { verification } = bundle;
  if (assets === undefined) return verification;
  const issues = inspectAttachments(verification.runs, source, {
    root: resolve(assets),
    includeInline: true,
  });
  if (hashDocument(issues) !== hashDocument(verification.attachmentIssues))
    throw new Error("Attachments changed during unpack");
  return {
    ...verification,
    runs: verification.runs.map((run) => ({
      ...run,
      artifacts: run.artifacts.map((artifact) => {
        const { data: _, ...info } = artifact;
        return issues.some(
          (i) => i.runId === run.id && i.artifact === artifact.id,
        )
          ? info
          : { ...info, path: assetPath(run, artifact) };
      }),
    })),
  };
}

function appendOnly(before: Run, after: Run | undefined) {
  if (!after || before.id !== after.id) return false;
  if (before.runHash === after.runHash) return true;
  const { runHash: _, ...oldRun } = before;
  const { runHash: __, ...newRun } = after;
  return (
    hashDocument(oldRun) ===
    hashDocument({
      ...newRun,
      artifacts: newRun.artifacts.slice(0, before.artifacts.length),
      omissions: newRun.omissions.slice(0, before.omissions.length),
    })
  );
}

function retainHistory(old: EvidenceBundle, next: EvidenceBundle) {
  const runs = next.verification.runs;
  if (old.verification.runs.some((r, i) => !appendOnly(r, runs[i])))
    throw new Error(
      "Refusing to drop or replace previous runs. Keep the original records or choose a new report path.",
    );
  const same =
    old.verificationHash === next.verificationHash &&
    old.briefHash === next.briefHash &&
    old.packet.packetHash === next.packet.packetHash;
  return {
    ...next,
    previousReviews: same ? old.previousReviews : history(old),
    ...(same && old.review ? { review: old.review } : {}),
  };
}

export function writeReport(
  bundle: HtmlBundle,
  out?: string,
  assetSource?: string,
  merge = false,
) {
  const target = out === undefined ? undefined : resolve(out);
  const original =
    target && existsSync(target) ? readTextFile(target) : undefined;
  if (original?.trim()) {
    const old =
      merge && target && assetSource && target === resolve(assetSource)
        ? readReport(target)
        : extractBundleFromHtml(original);
    if (old.schemaVersion === "2.1") {
      if (bundle.schemaVersion === "2.0")
        throw new Error(
          "Refusing to overwrite an evidence report with a legacy report",
        );
      if (!merge) bundle = retainHistory(old, bundle);
      else if (
        old.verificationHash !== bundle.verificationHash ||
        old.briefHash !== bundle.briefHash ||
        old.packet.packetHash !== bundle.packet.packetHash
      )
        throw new Error("Output belongs to a different verification");
    }
  }
  if (bundle.schemaVersion === "2.1") {
    if (
      !target &&
      bundle.verification.runs.some((r) =>
        r.artifacts.some((a) => a.data === undefined),
      )
    )
      throw new Error("--out is required for external attachments");
    if (target && assetSource) {
      const issues = inspectAttachments(bundle.verification.runs, assetSource, {
        root: dirname(target),
      });
      if (
        hashDocument(issues) !==
        hashDocument(bundle.verification.attachmentIssues)
      )
        throw new Error("Attachments changed during update");
    }
  }
  const html = renderHtmlReport(
    bundle.packet,
    bundle.brief,
    bundle.briefHash,
    bundle.review,
    bundle.schemaVersion === "2.1"
      ? {
          verification: bundle.verification,
          previousReviews: bundle.previousReviews,
        }
      : undefined,
  );
  if (target) {
    if ((existsSync(target) ? readTextFile(target) : undefined) !== original)
      throw new Error("Output changed during update");
    writeTextFileAtomic(target, html);
    process.stdout.write(`${target}\n`);
  } else process.stdout.write(html);
}
