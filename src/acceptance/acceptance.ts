import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import {
  basename,
  dirname,
  isAbsolute,
  relative,
  resolve,
  sep,
} from "node:path";
import {
  extractRelativeMarkdownLinks,
  parseFrontmatter,
  parseH2Sections,
} from "../design-doc/markdown-parser.js";
import { hashDocument } from "../domain/brief-schema.js";
import type { DiffPacket } from "../domain/diff-types.js";
import { readJsonFile } from "../infra/fs.js";
import { unique } from "../verification/plan.js";
import {
  AcceptanceSchema,
  type Criterion,
  CriterionSchema,
  MiB,
  type Plan,
} from "../verification/schema.js";

export function parseAcceptance(text: string, document: string): Criterion[] {
  const front = parseFrontmatter(text);
  if (
    front.fields.schema_version !== "1.0" ||
    !front.fields.id ||
    !front.fields.title
  )
    throw new Error(`Expected schema_version 1.0, id and title in ${document}`);
  const header = text.split(/\r\n?|\n/).slice(1, front.bodyStartLine - 2);
  unique(
    header.flatMap((line) => {
      const key = /^([A-Za-z0-9_-]+)\s*:/.exec(line)?.[1];
      return key ? [key] : [];
    }),
    "frontmatter field",
  );
  const criteria: Criterion[] = [];
  const intents: string[] = [];
  let intent: string | undefined;
  let intentTitle: string | undefined;
  let current: Record<string, string> | undefined;
  let and: string[] = [];
  function finish() {
    if (!current) return;
    const parsed = CriterionSchema.safeParse({
      ...current,
      document,
      intent,
      intentTitle,
      and,
    });
    if (!parsed.success)
      throw new Error(
        "Invalid " +
          document +
          " " +
          current.id +
          " field " +
          parsed.error.issues[0]?.path.join("."),
      );
    criteria.push(parsed.data);
    current = undefined;
    and = [];
  }
  for (const [index, line] of front.body.split("\n").entries()) {
    const trimmed = line.trim();
    if (!trimmed || /^#\s/.test(trimmed)) continue;
    const where = `${document}:${front.bodyStartLine + index}`;
    const section = /^##\s+(\S+)\s+(.+)$/.exec(trimmed);
    if (section) {
      finish();
      if (intent && !criteria.some((c) => c.intent === intent))
        throw new Error(`Empty intent ${intent}`);
      intent = section[1];
      intentTitle = section[2];
      if (intent) intents.push(intent);
      continue;
    }
    const heading = /^###\s+(AC-[0-9]+)\s+(.+)$/.exec(trimmed);
    if (heading && intent) {
      finish();
      current = {
        id: `${front.fields.id}/${heading[1]}`,
        title: heading[2] ?? "",
      };
      continue;
    }
    const field = /^-\s+(Given|When|Then|And|Source|Reference):\s*(.+)$/.exec(
      trimmed,
    );
    if (!current || !field?.[1] || !field[2])
      throw new Error(`Invalid acceptance entry ${where}`);
    const key = field[1] === "Then" ? "expected" : field[1].toLowerCase();
    if (key === "and") and.push(field[2]);
    else {
      if (Object.hasOwn(current, key))
        throw new Error(`Duplicate ${key} at ${where}`);
      current[key] = field[2];
    }
  }
  finish();
  if (!criteria.length || !criteria.some((c) => c.intent === intent))
    throw new Error(`Missing criteria in ${document}`);
  unique(intents, "intent");
  unique(
    criteria.map((c) => c.id),
    "criterion",
  );
  return criteria;
}

function within(root: string, path: string) {
  const rel = relative(root, path);
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`);
}
function local(path: string, root?: string) {
  const stat = lstatSync(path);
  if (
    !stat.isFile() ||
    stat.size > MiB ||
    (root && !within(realpathSync(root), realpathSync(path)))
  )
    throw new Error(`Invalid acceptance path or size ${basename(path)}`);
  return readFileSync(path, "utf8");
}

interface Options {
  cwd: string;
  acceptance?: string[] | undefined;
  designDoc?: string | undefined;
  baseline?: string | undefined;
}
export function extractPlan(packet: DiffPacket, options: Options): Plan {
  const git = (args: string[]) =>
    execFileSync("git", args, {
      cwd: options.cwd,
      encoding: "utf8",
      timeout: 15000,
      maxBuffer: MiB,
      stdio: ["ignore", "pipe", "pipe"],
    });
  const root = git(["rev-parse", "--show-toplevel"]).trim();
  const docs = new Map<string, string>();
  const explicit = (path: string, limit?: string) => {
    const full = resolve(options.cwd, path);
    const key = within(root, full) ? relative(root, full) : basename(full);
    if (docs.has(key)) throw new Error(`Duplicate acceptance document ${key}`);
    docs.set(key, local(full, limit));
  };
  if (options.acceptance?.length) {
    for (const path of options.acceptance) explicit(path);
  } else if (options.designDoc) {
    const design = resolve(options.cwd, options.designDoc);
    const limit = within(root, design) ? root : dirname(design);
    const sections = parseH2Sections(local(design)).filter((s) =>
      [
        "完了条件と検証",
        "acceptance criteria",
        "acceptance criteria and verification",
      ].includes(s.normalized),
    );
    const paths = new Set(
      sections
        .flatMap((s) => extractRelativeMarkdownLinks(s.body))
        .map((l) => l.path)
        .filter((p) => p.endsWith(".acceptance.md")),
    );
    if (!paths.size)
      throw new Error(
        "Missing .acceptance.md link in the design document verification section",
      );
    for (const path of paths) explicit(resolve(dirname(design), path), limit);
  } else {
    for (const file of packet.files) {
      if (!file.path.endsWith(".acceptance.md") || file.status === "deleted")
        continue;
      if (packet.includeWorkingTree) explicit(resolve(root, file.path), root);
      else
        docs.set(
          file.path,
          git(["cat-file", "blob", `${packet.headCommit}:${file.path}`]),
        );
    }
  }
  const criteria: Criterion[] = [];
  const ids: string[] = [];
  for (const [name, text] of docs) {
    const parsed = parseAcceptance(text, name);
    ids.push(parsed[0]?.id.split("/")[0] ?? "");
    criteria.push(...parsed);
  }
  unique(ids, "document");
  let baseline: Plan["acceptance"]["baseline"];
  if (options.baseline) {
    const raw = readJsonFile(resolve(options.baseline));
    const previous = AcceptanceSchema.parse(
      raw && typeof raw === "object" && "acceptance" in raw
        ? raw.acceptance
        : raw,
    );
    if (previous.hash !== hashDocument(previous.criteria))
      throw new Error("Invalid acceptance baseline hash");
    baseline = { criteria: previous.criteria, hash: previous.hash };
  }
  return {
    schemaVersion: "1.0",
    packetHash: packet.packetHash,
    acceptance: {
      criteria,
      hash: hashDocument(criteria),
      ...(baseline ? { baseline } : {}),
    },
    postHoc: [],
    bindings: criteria.map((c) => ({ criterion: c.id, intentId: c.intent })),
    scenarios: [],
  };
}
