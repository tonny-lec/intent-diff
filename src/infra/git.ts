import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename } from "node:path";
import { buildDiffPacket } from "../domain/diff-parser.js";
import type { DiffPacket } from "../domain/diff-types.js";

export class GitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GitError";
  }
}

export interface ExtractFromGitOptions {
  readonly cwd: string;
  readonly baseRef?: string;
  readonly includeWorkingTree: boolean;
}

const MAX_DIFF_BUFFER_BYTES = 50 * 1024 * 1024;
const GIT_TIMEOUT_MS = 30_000;

function runGit(cwd: string, args: readonly string[]): string {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      maxBuffer: MAX_DIFF_BUFFER_BYTES,
      timeout: GIT_TIMEOUT_MS,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err: unknown) {
    if (err instanceof Error && "code" in err && err.code === "ENOENT") {
      throw new GitError(
        "Failed to execute git: binary not found or working directory missing.",
      );
    }
    const stderr =
      err instanceof Error && "stderr" in err ? String(err.stderr).trim() : "";
    const msg = err instanceof Error ? err.message : String(err);
    throw new GitError(stderr.length > 0 ? stderr : msg);
  }
}

function tryRunGit(cwd: string, args: readonly string[]): string | null {
  try {
    return runGit(cwd, args).trim();
  } catch {
    return null;
  }
}

function resolveCommit(cwd: string, ref: string): string | null {
  return tryRunGit(cwd, ["rev-parse", "--verify", `${ref}^{commit}`]);
}

function detectBaseRef(cwd: string): { ref: string; commit: string } {
  const originHead = tryRunGit(cwd, [
    "symbolic-ref",
    "--short",
    "refs/remotes/origin/HEAD",
  ]);
  if (originHead !== null) {
    const shortName = originHead.startsWith("origin/")
      ? originHead.slice("origin/".length)
      : originHead;
    const localCommit = resolveCommit(cwd, shortName);
    if (localCommit !== null) {
      return { ref: shortName, commit: localCommit };
    }
    const remoteCommit = resolveCommit(cwd, originHead);
    if (remoteCommit !== null) {
      return { ref: originHead, commit: remoteCommit };
    }
  }

  for (const candidate of ["main", "master"]) {
    const commit = resolveCommit(cwd, candidate);
    if (commit !== null) {
      return { ref: candidate, commit };
    }
  }

  throw new GitError(
    "Could not auto-detect base branch (checked origin/HEAD, main, master). Pass --base <ref>.",
  );
}

/** Extracts a deterministic DiffPacket from a local Git repository against its merge target. */
export function extractDiffPacketFromGit(
  options: ExtractFromGitOptions,
): DiffPacket {
  if (!existsSync(options.cwd)) {
    throw new GitError(`Directory does not exist: ${options.cwd}`);
  }

  const topLevel = tryRunGit(options.cwd, ["rev-parse", "--show-toplevel"]);
  if (topLevel === null) {
    throw new GitError(`Not a Git repository: ${options.cwd}`);
  }

  const headCommit = resolveCommit(options.cwd, "HEAD");
  if (headCommit === null) {
    throw new GitError(
      "Repository has no commits yet (HEAD could not be resolved).",
    );
  }

  const rawHeadRef =
    tryRunGit(options.cwd, ["rev-parse", "--abbrev-ref", "HEAD"]) ?? "HEAD";
  const headRef = rawHeadRef === "HEAD" ? headCommit.slice(0, 12) : rawHeadRef;

  let baseRef: string;
  let baseCommit: string;
  if (options.baseRef !== undefined) {
    const resolved = resolveCommit(options.cwd, options.baseRef);
    if (resolved === null) {
      throw new GitError(
        `Base ref "${options.baseRef}" could not be resolved to a commit.`,
      );
    }
    baseRef = options.baseRef;
    baseCommit = resolved;
  } else {
    const detected = detectBaseRef(options.cwd);
    baseRef = detected.ref;
    baseCommit = detected.commit;
  }

  const mergeBaseCommit = tryRunGit(options.cwd, [
    "merge-base",
    baseCommit,
    headCommit,
  ]);
  if (mergeBaseCommit === null) {
    throw new GitError(
      `No common merge-base found between "${baseRef}" and HEAD.`,
    );
  }

  const diffArgs = [
    "-c",
    "core.quotepath=false",
    "diff",
    "--unified=3",
    "--find-renames",
    "--no-color",
    "--no-ext-diff",
    "--src-prefix=a/",
    "--dst-prefix=b/",
    mergeBaseCommit,
  ];
  if (!options.includeWorkingTree) {
    diffArgs.push(headCommit);
  }

  const rawDiff = runGit(options.cwd, diffArgs);

  return buildDiffPacket({
    rawDiff,
    repoName: basename(topLevel),
    baseRef,
    baseCommit,
    mergeBaseCommit,
    headRef,
    headCommit,
    includeWorkingTree: options.includeWorkingTree,
  });
}
