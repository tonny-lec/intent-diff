import { existsSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  type AuthorBriefDocument,
  hashDocument,
} from "../domain/brief-schema.js";
import type { DiffPacket } from "../domain/diff-types.js";
import { readJsonFile, writeTextFileAtomic } from "../infra/fs.js";
import {
  importArtifact,
  inspectAttachments,
  publish,
  safeLabel,
} from "./artifacts.js";
import {
  createRun,
  isCurrent,
  parsePlan,
  sealRun,
  validateRuns,
  validateVerification,
} from "./plan.js";
import {
  MAX_METADATA,
  MAX_TOTAL,
  type Plan,
  RecordsSchema,
  type Run,
  type Verification,
} from "./schema.js";

export function readPlan(path: string): Plan {
  if (statSync(path).size > MAX_METADATA)
    throw new Error("Plan exceeds 16 MiB");
  return parsePlan(readJsonFile(path));
}
export function readRuns(path: string): Run[] {
  if (statSync(path).size > MAX_TOTAL + MAX_METADATA)
    throw new Error("Verification data exceeds 80 MiB");
  const runs = RecordsSchema.parse(readJsonFile(path)).runs;
  validateRuns(runs);
  return runs;
}
export function saveRuns(path: string, before: Run[], runs: Run[]) {
  validateRuns(runs);
  const serialized = JSON.stringify({ schemaVersion: "1.0", runs });
  if (Buffer.byteLength(serialized) + 1 > MAX_TOTAL + MAX_METADATA)
    throw new Error("Verification data exceeds 80 MiB");
  if (
    hashDocument(existsSync(path) ? readRuns(path) : []) !==
    hashDocument(before)
  )
    throw new Error(
      "Verification data changed during execution. Use the latest copy.",
    );
  writeTextFileAtomic(resolve(path), `${serialized}\n`);
}

export function loadVerification(
  packet: DiffPacket,
  brief: AuthorBriefDocument,
  planPath?: string,
  recordsPath?: string,
): Verification | undefined {
  if (planPath === undefined && recordsPath === undefined) return;
  if (!planPath || !recordsPath)
    throw new Error("Supply both --plan and --verification");
  const plan = readPlan(planPath);
  const runs = readRuns(recordsPath);
  const verification = {
    plan,
    runs,
    attachmentIssues: inspectAttachments(runs, recordsPath),
  };
  validateVerification(packet, brief, verification);
  return verification;
}

interface ImportOptions {
  plan: string;
  verification: string;
  scenario: string;
  root?: string | undefined;
  source?: string | undefined;
  run?: string | undefined;
  file?: string[] | undefined;
  missing?: string[] | undefined;
  unavailable?: string | undefined;
  "not-run"?: string | undefined;
}
function pair(value: string): [string, string] {
  const pos = value.indexOf("=");
  if (pos <= 0 || pos === value.length - 1)
    throw new Error("Expected id=value");
  return [value.slice(0, pos), value.slice(pos + 1)];
}

export function recordImport(options: ImportOptions) {
  const { verification: path, root, source } = options;
  const plan = readPlan(options.plan);
  const scenario = plan.scenarios.find((s) => s.id === options.scenario);
  if (!scenario) throw new Error("Unknown scenario");
  const prior = existsSync(path) ? readRuns(path) : [];
  const reason = options.unavailable ?? options["not-run"];
  if (
    reason !== undefined &&
    (options.file ||
      options.run ||
      (options.unavailable !== undefined && options["not-run"] !== undefined))
  )
    throw new Error("Unexecuted cases require one reason and no files");
  if (reason === undefined && !options.file && !options.missing)
    throw new Error("Specify --file, --missing, --unavailable or --not-run");
  const run =
    options.run !== undefined
      ? prior.find((r) => r.id === options.run)
      : createRun(
          plan,
          scenario,
          reason === undefined
            ? { kind: "imported" }
            : {
                kind:
                  options.unavailable !== undefined ? "unavailable" : "not-run",
                reason: safeLabel(reason),
              },
        );
  if (
    !run ||
    run.scenario.id !== scenario.id ||
    !isCurrent(plan, run) ||
    run.planHash !== hashDocument(plan)
  )
    throw new Error("Run does not match the frozen plan or scenario");
  const omissions = [
    ...run.omissions,
    ...(options.missing ?? []).map((value) => {
      const [id, msg] = pair(value);
      return { id, reason: safeLabel(msg) };
    }),
  ];
  const additions = [];
  let total = prior
    .flatMap((r) => r.artifacts)
    .reduce((sum, a) => sum + a.size, 0);
  for (const item of options.file ?? []) {
    if (!root || !source)
      throw new Error("--file requires --root and --source");
    const [id, relativePath] = pair(item);
    const req = scenario.required.find((r) => r.id === id);
    if (!req) throw new Error(`Unknown artifact ${id}`);
    const entry = importArtifact(root, relativePath, req, run, source);
    total += entry.bytes.length;
    if (total > MAX_TOTAL)
      throw new Error("Combined attachments exceed 64 MiB");
    additions.push(entry);
  }
  const next = sealRun({
    ...run,
    artifacts: [...run.artifacts, ...additions.map((a) => a.artifact)],
    omissions,
  });
  const runs = options.run
    ? prior.map((r) => (r.id === next.id ? next : r))
    : [...prior, next];
  validateRuns(runs);
  for (const { artifact, bytes } of additions)
    if (artifact.data === undefined)
      publish(dirname(resolve(path)), next, artifact, bytes);
  saveRuns(path, prior, runs);
  return next.id;
}
