import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { hashDocument } from "../domain/brief-schema.js";
import { analyze } from "./analyze.js";
import {
  type Artifact,
  INLINE_LIMIT,
  MAX_FILE,
  type Requirement,
  type Run,
  type Verification,
} from "./schema.js";

export function containsSensitive(text: string): boolean {
  return /-----BEGIN [^\n]*PRIVATE KEY-----|(?:bearer|basic)\s+[\w+/.=-]{8,}|\b(?:password|passwd|secret|token|access[_-]?token|refresh[_-]?token|api[_-]?key|authorization|cookie|set-cookie)["']?\s*[:=]\s*\S|\b(?:gh[pousr]_|sk-|AKIA)[\w-]{12,}|[\w.+-]@[\w.-]{1,255}\.[a-z]{2,}|https?:\/\/[^/\s]+:[^/\s]+@/i.test(
    text,
  );
}
export function safeLabel(label: string): string {
  if (!label.trim() || containsSensitive(label))
    throw new Error(
      "Empty or potentially sensitive metadata. Use a safe test label.",
    );
  return label;
}

function digest(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}
function extension(req: Requirement, bytes: Buffer): Artifact["extension"] {
  const sig = (s: string, at = 0) =>
    bytes.subarray(at, at + s.length).toString("latin1") === s;
  if (req.kind === "image") {
    if (sig("\x89PNG\r\n\x1a\n") && sig("IHDR", 12) && bytes.length >= 33)
      return "png";
    if (sig("\xff\xd8\xff") && bytes.length >= 12) return "jpg";
    if (sig("RIFF") && sig("WEBP", 8) && bytes.length >= 20) return "webp";
    throw new Error("Expected PNG, JPEG or WebP image");
  }
  if (req.kind === "video") {
    if (sig("\x1a\x45\xdf\xa3") && bytes.subarray(0, 128).includes("webm"))
      return "webm";
    if (sig("ftyp", 4) && bytes.length >= 24) return "mp4";
    throw new Error("Expected WebM or MP4 video");
  }
  if (bytes.includes(0)) throw new Error("Binary content in text attachment");
  if (containsSensitive(bytes.toString("utf8")))
    throw new Error(
      "Potentially sensitive attachment. Exclude it and record the reason.",
    );
  return req.kind === "json" || req.kind === "csv" ? req.kind : "txt";
}

// Storage names are generated from validated IDs and digests, never from supplied filenames.
export function assetPath(run: Run, a: Artifact) {
  return `intent-diff-assets/${run.id}/${a.sha256}.${a.extension}`;
}
function safeRead(root: string, path: string) {
  if (isAbsolute(path) || !path || path.split(/[\\/]/).includes(".."))
    throw new Error("Expected a path within the artifact root");
  const base = realpathSync(root);
  const absolute = resolve(base, path);
  const rel = relative(base, absolute);
  if (
    !rel ||
    rel === ".." ||
    rel.startsWith(`..${sep}`) ||
    isAbsolute(rel) ||
    realpathSync(absolute) !== absolute
  )
    throw new Error("Unsafe artifact path or symlink");
  if (!lstatSync(absolute).isFile()) throw new Error("Expected a regular file");
  const fd = openSync(absolute, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_FILE)
      throw new Error("Artifact exceeds 32 MiB or is not a regular file");
    const bytes = readFileSync(fd);
    if (bytes.length !== stat.size)
      throw new Error("File changed while reading");
    return bytes;
  } finally {
    closeSync(fd);
  }
}

export function importArtifact(
  root: string,
  path: string,
  req: Requirement,
  run: Run,
  source: string,
) {
  const bytes = safeRead(root, path);
  const artifact: Artifact = {
    id: req.id,
    source: safeLabel(source),
    recordedAt: new Date().toISOString(),
    size: bytes.length,
    sha256: digest(bytes),
    extension: extension(req, bytes),
    analysis: analyze(req, bytes, run.scenario.checks),
    ...(bytes.length <= INLINE_LIMIT ? { data: bytes.toString("base64") } : {}),
  };
  return { artifact, bytes };
}

export function publish(root: string, run: Run, a: Artifact, bytes: Buffer) {
  mkdirSync(root, { recursive: true });
  const base = realpathSync(root);
  for (const sub of [
    "intent-diff-assets",
    join("intent-diff-assets", run.id),
  ]) {
    const path = join(base, sub);
    if (!existsSync(path)) mkdirSync(path, { mode: 0o700 });
    if (!lstatSync(path).isDirectory() || realpathSync(path) !== path)
      throw new Error("Unsafe attachment directory");
  }
  const rel = assetPath(run, a);
  const dest = join(base, rel);
  if (existsSync(dest)) {
    if (digest(safeRead(base, rel)) !== a.sha256)
      throw new Error("Refusing to replace a different attachment");
    return;
  }
  writeFileSync(dest, bytes, { flag: "wx", mode: 0o600 });
  if (digest(safeRead(base, rel)) !== a.sha256)
    throw new Error("Attachment integrity check failed");
}

/** Recheck facts from the bytes. Missing external files never turn into passing observations. */
export function inspectAttachments(
  runs: Run[],
  sourceFile: string,
  destination?: { root: string; includeInline?: boolean },
) {
  const issues: Verification["attachmentIssues"] = [];
  const root = dirname(resolve(sourceFile));
  for (const run of runs) {
    for (const a of run.artifacts) {
      const req = run.scenario.required.find((r) => r.id === a.id);
      if (!req) throw new Error("Unexpected attachment");
      let bytes: Buffer;
      if (a.data !== undefined) {
        bytes = Buffer.from(a.data, "base64");
        if (
          bytes.toString("base64") !== a.data ||
          bytes.length !== a.size ||
          digest(bytes) !== a.sha256
        )
          throw new Error("Embedded attachment hash mismatch");
      } else {
        try {
          bytes = safeRead(root, assetPath(run, a));
        } catch (err) {
          const missing =
            err instanceof Error && "code" in err && err.code === "ENOENT";
          if (!missing) throw err;
          issues.push({ runId: run.id, artifact: a.id, status: "missing" });
          continue;
        }
        if (bytes.length !== a.size || digest(bytes) !== a.sha256) {
          issues.push({ runId: run.id, artifact: a.id, status: "mismatch" });
          continue;
        }
      }
      if (
        extension(req, bytes) !== a.extension ||
        hashDocument(analyze(req, bytes, run.scenario.checks)) !==
          hashDocument(a.analysis)
      )
        throw new Error(`Attachment analysis mismatch for ${a.id}`);
      if (destination && (destination.includeInline || a.data === undefined))
        publish(destination.root, run, a, bytes);
    }
  }
  return issues;
}
