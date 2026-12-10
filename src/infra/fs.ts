import { randomBytes } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

export class FileSystemError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FileSystemError";
  }
}

/** Reads UTF-8 text from disk with contextual errors. */
export function readTextFile(filePath: string): string {
  try {
    return readFileSync(filePath, "utf8");
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new FileSystemError(`Failed to read "${filePath}": ${detail}`);
  }
}

/** Reads and parses a JSON file from disk with contextual errors. */
export function readJsonFile(filePath: string): unknown {
  const raw = readTextFile(filePath);
  try {
    return JSON.parse(raw) as unknown;
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new FileSystemError(`Invalid JSON in "${filePath}": ${detail}`);
  }
}

/** Writes UTF-8 text to disk, creating parent directories if needed. */
export function writeTextFile(filePath: string, content: string): void {
  try {
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, content, "utf8");
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new FileSystemError(`Failed to write "${filePath}": ${detail}`);
  }
}

/** Atomically writes UTF-8 text via a sibling temporary file + rename. */
export function writeTextFileAtomic(filePath: string, content: string): void {
  const dir = dirname(filePath);
  const rand = randomBytes(6).toString("hex");
  const tempPath = join(dir, `.intent-diff-tmp-${process.pid}-${rand}`);

  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(tempPath, content, { encoding: "utf8", flag: "wx" });
    renameSync(tempPath, filePath);
  } catch (err: unknown) {
    try {
      unlinkSync(tempPath);
    } catch {
      // ignore cleanup error if temp file was never created
    }
    const detail = err instanceof Error ? err.message : String(err);
    throw new FileSystemError(
      `Failed to atomically write "${filePath}": ${detail}`,
    );
  }
}
