import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, relative } from "node:path";
import { hashDocument } from "../domain/brief-schema.js";
import type { DiffPacket } from "../domain/diff-types.js";
import { extractDiffPacketFromGit } from "../infra/git.js";
import { parseTap } from "./analyze.js";
import { containsSensitive, safeLabel } from "./artifacts.js";
import { createRun, verifyPacketDigest } from "./plan.js";
import { readPlan, readRuns, saveRuns } from "./records.js";
import { type CommandRecord, MiB } from "./schema.js";

interface CommandOptions {
  cwd: string;
  argv: string[];
  timeout: number;
  saveOutput: boolean;
  tap: boolean;
}
function observe(packet: DiffPacket, cwd: string) {
  try {
    if (!packet.includeWorkingTree)
      execFileSync("git", ["diff", "--no-ext-diff", "--quiet", "HEAD", "--"], {
        cwd,
        timeout: 15000,
        stdio: "ignore",
      });
    return extractDiffPacketFromGit({
      cwd,
      baseRef: packet.baseRef,
      includeWorkingTree: packet.includeWorkingTree,
    }).packetHash;
  } catch {
    // Dirty tracked files on a commit-only plan, a vanished ref or an inaccessible repository.
    return null;
  }
}

async function execute(options: CommandOptions) {
  const { cwd, argv, timeout } = options;
  const executable = argv[0];
  if (
    !executable ||
    !Number.isSafeInteger(timeout) ||
    timeout < 1 ||
    timeout > 1800000
  )
    throw new Error("Expected a command and timeout of 1–1800000 ms");
  for (const arg of argv) {
    safeLabel(arg);
    if (
      arg.length > 8192 ||
      arg.includes("\0") ||
      /^--?(?:password|token|secret|api-key|authorization|cookie)$/i.test(arg)
    )
      throw new Error("Unsafe command argument");
  }
  const start = performance.now();
  const startedAt = new Date().toISOString();
  const grouped = process.platform !== "win32";
  const child = spawn(executable, argv.slice(1), {
    cwd,
    stdio: ["ignore", "pipe", "pipe"],
    shell: false,
    detached: grouped,
  });
  let status: CommandRecord["status"] | undefined;
  let size = 0;
  const stdout: Buffer[] = [];
  const stderr: Buffer[] = [];
  function killGroup() {
    if (!child.pid) return;
    try {
      if (grouped) process.kill(-child.pid, "SIGKILL");
      else if (child.exitCode === null) child.kill("SIGKILL");
    } catch (err) {
      if (!(err instanceof Error && "code" in err && err.code === "ESRCH"))
        throw err;
    }
  }
  function stop(reason: CommandRecord["status"]) {
    if (status) return;
    status = reason;
    killGroup();
    child.stdout.destroy();
    child.stderr.destroy();
  }
  const interrupt = () => stop("interrupted");
  const timer = setTimeout(() => stop("timeout"), timeout);
  process.once("SIGTERM", interrupt);
  process.once("SIGINT", interrupt);
  const collect = (to: Buffer[]) => (chunk: Buffer) => {
    size += chunk.length;
    if (size > MiB) stop("output-limit");
    else to.push(chunk);
  };
  child.stdout.on("data", collect(stdout));
  child.stderr.on("data", collect(stderr));
  child.once("error", () => stop("unavailable"));
  // A descendant retaining a pipe must not keep the recorder alive after its parent exits.
  child.once("exit", killGroup);
  try {
    await new Promise<void>((resolve) => child.once("close", () => resolve()));
  } finally {
    clearTimeout(timer);
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
  }
  const out = Buffer.concat(stdout)
    .toString("utf8")
    .replaceAll(homedir(), "<home>");
  const err = Buffer.concat(stderr)
    .toString("utf8")
    .replaceAll(homedir(), "<home>");
  const tests = options.tap && !status ? parseTap(out) : undefined;
  const omitted =
    status === "unavailable"
      ? "Could not start the command"
      : status === "output-limit"
        ? "Output exceeded 1 MiB"
        : !options.saveOutput
          ? "Raw output was not requested"
          : containsSensitive(`${out}\n${err}`)
            ? "Potentially sensitive output excluded"
            : undefined;
  return {
    startedAt,
    durationMs: Math.round(performance.now() - start),
    exitCode: child.exitCode,
    signal: child.signalCode,
    status:
      status ??
      (child.exitCode === 0 ? ("completed" as const) : ("failed" as const)),
    stdout: omitted ? "" : out,
    stderr: omitted ? "" : err,
    ...(omitted ? { omitted } : {}),
    ...(tests ? { tests } : {}),
  };
}

export async function captureCommand(
  packet: DiffPacket,
  planPath: string,
  recordsPath: string,
  scenarioId: string,
  options: CommandOptions,
) {
  verifyPacketDigest(packet);
  const plan = readPlan(planPath);
  const scenario = plan.scenarios.find((s) => s.id === scenarioId);
  if (!scenario || plan.packetHash !== packet.packetHash)
    throw new Error("Scenario or plan packetHash mismatch");
  const prior = existsSync(recordsPath) ? readRuns(recordsPath) : [];
  const { cwd, argv } = options;
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
    cwd,
    timeout: 15000,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
  const location =
    basename(root) + (relative(root, cwd) ? `/${relative(root, cwd)}` : "");
  const before = observe(packet, cwd);
  const result = await execute(options);
  const after = observe(packet, cwd);
  let planAfter: string | null;
  try {
    planAfter = hashDocument(readPlan(planPath));
  } catch {
    planAfter = null;
  }
  const run = createRun(plan, scenario, {
    kind: "command",
    argv: argv.map((arg) =>
      arg.replaceAll(root, "<repo>").replaceAll(homedir(), "<home>"),
    ),
    cwd: location,
    before,
    after,
    planAfter,
    ...result,
  });
  saveRuns(recordsPath, prior, [...prior, run]);
  return { id: run.id, ok: result.status === "completed" };
}
