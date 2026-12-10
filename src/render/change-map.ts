import type { RiskSeverity } from "../domain/anchor-schema.js";
import type { BriefGroup, GroupRelation } from "../domain/brief-schema.js";
import type { FileDiff } from "../domain/diff-types.js";
import { escapeHtml } from "./html-escape.js";

interface NodeLayout {
  readonly group: BriefGroup;
  readonly col: number;
  readonly row: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const NODE_WIDTH = 212;
const NODE_HEIGHT = 46;
const COL_GAP = 44;
const ROW_GAP = 46;
const PAD_X = 12;
const PAD_Y = 14;
const MAX_COLS = 3;

function truncateLabel(text: string, maxChars: number): string {
  const chars = [...text];
  if (chars.length <= maxChars) {
    return text;
  }
  return `${chars.slice(0, Math.max(1, maxChars - 1)).join("")}…`;
}

function summarizeGroupFiles(
  group: BriefGroup,
  fileByPath: ReadonlyMap<string, FileDiff>,
): string {
  let additions = 0;
  let deletions = 0;
  for (const ref of group.files) {
    const file = fileByPath.get(ref.path);
    if (file !== undefined) {
      additions += file.additions;
      deletions += file.deletions;
    }
  }
  const firstPath = group.files[0]?.path ?? "";
  const basename = firstPath.split("/").pop() ?? firstPath;
  const extraCount =
    group.files.length > 1 ? ` (+${group.files.length - 1})` : "";
  const fileLabel = truncateLabel(`${basename}${extraCount}`, 22);
  return `${fileLabel} · +${additions} -${deletions}`;
}

function dotColorForRisk(risk: RiskSeverity | undefined): string {
  if (risk === "high") return "var(--danger)";
  if (risk === "medium") return "var(--warn)";
  if (risk === "low") return "var(--ok)";
  return "var(--text-muted)";
}

/** Renders a deterministic, offline inline SVG Change Map from topic groups and relations. */
export function renderChangeMapSvg(
  groups: readonly BriefGroup[],
  relations: readonly GroupRelation[],
  fileByPath: ReadonlyMap<string, FileDiff>,
  groupRiskById?: ReadonlyMap<string, RiskSeverity>,
): string {
  if (groups.length === 0) {
    return "";
  }

  const sorted = [...groups].sort((a, b) => a.order - b.order);
  const cols = Math.min(MAX_COLS, sorted.length);
  const rows = Math.ceil(sorted.length / cols);

  const layoutById = new Map<string, NodeLayout>();
  const layouts: NodeLayout[] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const group = sorted[i];
    if (group === undefined) {
      continue;
    }
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = PAD_X + col * (NODE_WIDTH + COL_GAP);
    const y = PAD_Y + row * (NODE_HEIGHT + ROW_GAP);
    const layout: NodeLayout = {
      group,
      col,
      row,
      x,
      y,
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
    };
    layouts.push(layout);
    layoutById.set(group.id, layout);
  }

  let extraBottom = 0;
  const edgeElements: string[] = [];

  for (const rel of relations) {
    const from = layoutById.get(rel.from);
    const to = layoutById.get(rel.to);
    if (from === undefined || to === undefined || from === to) {
      continue;
    }

    const label = truncateLabel(rel.label.trim(), 26);
    const labelWidth = Math.max(36, Math.min(180, label.length * 6.8 + 12));
    let d: string;
    let lx: number;
    let ly: number;

    if (from.row === to.row && Math.abs(from.col - to.col) === 1) {
      const forward = to.col > from.col;
      const sx = forward ? from.x + from.width : from.x;
      const ex = forward ? to.x : to.x + to.width;
      const sy = from.y + from.height / 2;
      d = `M ${sx} ${sy} L ${ex} ${sy}`;
      lx = (sx + ex) / 2;
      ly = sy - 9;
    } else if (from.row === to.row) {
      const sx = from.x + from.width / 2;
      const ex = to.x + to.width / 2;
      const sy = from.y + from.height;
      const arcDepth = 26;
      const cy = sy + arcDepth;
      d = `M ${sx} ${sy} C ${sx} ${cy}, ${ex} ${cy}, ${ex} ${sy}`;
      lx = (sx + ex) / 2;
      ly = sy + arcDepth - 3;
      if (from.row === rows - 1) {
        extraBottom = Math.max(extraBottom, 26);
      }
    } else {
      const downward = to.row > from.row;
      const sx = from.x + from.width / 2;
      const ex = to.x + to.width / 2;
      const sy = downward ? from.y + from.height : from.y;
      const ey = downward ? to.y : to.y + to.height;
      const midY = (sy + ey) / 2;
      d = `M ${sx} ${sy} C ${sx} ${midY}, ${ex} ${midY}, ${ex} ${ey}`;
      lx = (sx + ex) / 2;
      ly = midY;
    }

    edgeElements.push(
      `<path class="map-edge-line" d="${d}" marker-end="url(#map-arrow)" />` +
        `<rect class="map-edge-label-bg" x="${Math.round(lx - labelWidth / 2)}" y="${Math.round(ly - 10)}" width="${Math.round(labelWidth)}" height="14" rx="3" />` +
        `<text class="map-edge-label" x="${Math.round(lx)}" y="${Math.round(ly)}" text-anchor="middle">${escapeHtml(label)}</text>`,
    );
  }

  const nodeElements = layouts.map((n) => {
    const risk = groupRiskById?.get(n.group.id);
    const dotColor = dotColorForRisk(risk);
    const titleText = `#${n.group.order} ${truncateLabel(n.group.title, 18)}`;
    const subText = summarizeGroupFiles(n.group, fileByPath);
    const tooltip = `#${n.group.order} ${n.group.title} (${n.group.files.map((f) => f.path).join(", ")})`;

    return `<g class="map-node" tabindex="0" role="button" data-jump-group="${escapeHtml(n.group.id)}" aria-label="${escapeHtml(`Open ${n.group.title} in Code Diff`)}">
  <title>${escapeHtml(tooltip)}</title>
  <rect class="map-node-box" x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="7" />
  <circle cx="${n.x + 15}" cy="${n.y + 17}" r="4" fill="${dotColor}" />
  <text class="map-node-title" x="${n.x + 26}" y="${n.y + 21}">${escapeHtml(titleText)}</text>
  <text class="map-node-sub" x="${n.x + 26}" y="${n.y + 36}">${escapeHtml(subText)}</text>
</g>`;
  });

  const viewWidth = Math.max(
    480,
    PAD_X * 2 + cols * NODE_WIDTH + Math.max(0, cols - 1) * COL_GAP,
  );
  const viewHeight =
    PAD_Y * 2 +
    rows * NODE_HEIGHT +
    Math.max(0, rows - 1) * ROW_GAP +
    extraBottom;

  return `<svg class="change-map-svg" viewBox="0 0 ${viewWidth} ${viewHeight}" role="img" aria-label="Change Map across ${layouts.length} topic group(s)">
  <defs>
    <marker id="map-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" style="color: var(--text-muted);" />
    </marker>
  </defs>
  ${edgeElements.join("\n  ")}
  ${nodeElements.join("\n  ")}
</svg>`;
}
