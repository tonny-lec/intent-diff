import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export class FileSystemError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FileSystemError";
  }
}

/** Reads and parses a JSON file from disk with contextual errors. */
export function readJsonFile(filePath: string): unknown {
  let raw: string;
  try {
    raw = readFileSync(filePath, "utf8");
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new FileSystemError(`Failed to read "${filePath}": ${detail}`);
  }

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
