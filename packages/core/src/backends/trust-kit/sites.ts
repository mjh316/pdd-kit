/**
 * The trust account of a TypeScript, C, C#, Go or F* source, as the LemmaScript, pulse-c, pulse-csharp, gobra and
 * fstar-fsharp gates check it: each
 * assumption the tool's own output shows (a site) carries its own `// TRUSTED: <why>` comment in the comments directly
 * above it (and, in C#, the attribute lines among them), and every TRUSTED comment sits on one. Where several sites
 * share one block of comments, as two attributes of one member do, the block holds one TRUSTED comment for each.
 * Nothing here parses a language: it reads which characters are comments, literals and code, enough to find comment
 * blocks and to keep a comment or a string from faking or hiding one. A C source is read as every C dialect gcc and
 * clang lex alike (c-rules.ts). It imports only Node's own modules and pdd-kit modules that do, since the committed
 * trust gate carries it.
 */
import { shownPath } from "../../workflows/lib/repository-paths.ts";
import { agreeReadings, commentLines } from "./c-rules.ts";
import { maskGoSource } from "../../workflows/lib/go-lex.ts";
import { attributeLineFlags, maskText } from "./trust-mask-rules.ts";
import { anchorIndex, blockStart, commentOnlyLine, isTrustedText, siteOrder, siteStanding, strayComments, strayInSource } from "./site-rules.ts";
import { blankFStar, fstarComments } from "../fstar-kit/fstar-lexer.ts";

export type Language = "typescript" | "c" | "csharp" | "go" | "fstar";

/** One line comment: the line it is on (1-based) and its text, `//` included. */
export type LineComment = { line: number; text: string };

/**
 * A source file as the gates read it: its lines, the line end each is written with (`ends[k]` after line k + 1, the
 * last line's empty), the same lines with comments and the contents of string and character literals blanked (C's
 * preprocessor lines blanked too), with only the comments blanked, its line comments, the lines that hold only
 * attributes, and whether each line (`inBlock[k]` for line k + 1) is one a block of comments holds: a comment-only line
 * or an attribute line.
 */
export type SourceText = { path: string; language: Language; lines: string[]; ends: string[]; code: string[]; uncommented: string[]; comments: LineComment[]; attributeOnly: Set<number>; inBlock: boolean[] };

/** The text of `source` as it is written: each line with the line end it is written with, byte for byte. */
export const writtenText = (source: SourceText) => source.lines.map((line, index) => line + source.ends[index]!).join("");

/** `text` with comments and literal contents blanked to spaces (newlines kept), the same with only the comments blanked, and its line comments. */
export function maskSource(text: string, language: Language): { code: string; uncommented: string; comments: LineComment[] } {
  if (language === "c") {
    const agreed = agreeReadings(text);
    const lines = commentLines(text, agreed.starts);
    return { code: agreed.code, uncommented: agreed.uncommented, comments: agreed.starts.map((start, index) => ({ line: lines[index]!, text: text.slice(start, agreed.ends[index]) })) };
  }
  if (language === "go") return maskGoSource(text);
  if (language === "fstar") {
    // F*'s own lexer says what is a comment, a string or code (fstar-lexer.ts); only a `//` comment can be a TRUSTED one.
    const { uncommented, lineComments } = fstarComments(text);
    let line = 1;
    let at = 0;
    const comments = lineComments.map(({ start, end }) => {
      for (; at < start; at++) if (text[at] === "\n") line++;
      return { line, text: text.slice(start, end) };
    });
    return { code: blankFStar(text), uncommented, comments };
  }
  const masked = maskText(text, language !== "typescript", language === "csharp");
  const comments = masked.starts.map((start, index) => ({ line: masked.lines[index]!, text: text.slice(start, masked.ends[index]) }));
  return { code: masked.code, uncommented: masked.uncommented, comments };
}

/** The 1-based lines of C# `code` on which every character of code belongs to an attribute list, `[...]` opening a line. */
function attributeOnlyLines(code: string): Set<number> {
  const only = attributeLineFlags(code);
  return new Set(only.flatMap((flag, index) => flag ? [index + 1] : []));
}

export function readSourceText(path: string, text: string, language: Language): SourceText {
  // C, C# and TypeScript all end a line at \r\n and at a lone \r, as at \n, so the lines are the ones the tools count.
  // C# also ends one at U+0085, U+2028 and U+2029, inside a string or a comment alike, so they become line feeds too.
  // TypeScript ends a line and a line comment at U+2028 and U+2029 but keeps them in a string, so the masking reads
  // them, keeps them in both masked texts, and the lines split at them.
  const normalize = (written: string) => written.replace(language === "csharp" ? /\r\n?|[\u0085\u2028\u2029]/g : /\r\n?/g, "\n");
  const normalized = normalize(text);
  const lineBreak = language === "typescript" ? /[\n\u2028\u2029]/ : "\n";
  // C is masked as written, since clang reads \n\r after a backslash as one newline; the masks keep every \r and \n
  // where the text has it, so they split into the same lines.
  const masked = language === "c" ? maskSource(text, language) : maskSource(normalized, language);
  const code = language === "c" ? normalize(masked.code) : masked.code;
  const uncommented = language === "c" ? normalize(masked.uncommented) : masked.uncommented;
  const comments = language === "c" ? masked.comments.map(comment => ({ line: comment.line, text: normalize(comment.text) })) : masked.comments;
  // The lines as written, each with its own line end kept beside it, so a copy of the file is the file byte for byte.
  const parts = text.split(language === "typescript" ? /(\r\n|\r|\n|\u2028|\u2029)/ : language === "csharp" ? /(\r\n|\r|\n|\u0085|\u2028|\u2029)/ : /(\r\n|\r|\n)/);
  const lines = parts.filter((_, index) => index % 2 === 0);
  const ends = [...parts.filter((_, index) => index % 2 === 1), ""];
  const codeLines = code.split(lineBreak);
  const attributeOnly = language === "csharp" ? attributeOnlyLines(code) : new Set<number>();
  const inBlock = lines.map((line, index) => commentOnlyLine(codeLines[index] ?? "", line) || attributeOnly.has(index + 1));
  return { path, language, lines, ends, code: codeLines, uncommented: uncommented.split(lineBreak), comments, attributeOnly, inBlock };
}

export const isTrusted = (comment: LineComment) => isTrustedText(comment.text);

/** The first line of the comments (and, in C#, attribute lines) directly above `line`; a blank line or code ends them. `line` itself when there are none. */
export function blockTop(source: SourceText, line: number): number {
  if (line <= 1 || line > source.inBlock.length + 1) return line;
  return blockStart(source.inBlock, line);
}

/** The TRUSTED comments of `source` from line `top` to line `line`, inclusive. */
export const trustedBetween = (source: SourceText, top: number, line: number) => source.comments.filter(comment => comment.line >= top && comment.line <= line && isTrusted(comment));

/**
 * An assumption the tool's output shows and the place the output points to. `anchors` are the lines it may be written
 * on, in order of preference; the first whose comments hold a TRUSTED comment is its place, else the first. A site with
 * no anchor couldn't be placed in any source read, and fails. `through` widens the place to the lines from the anchor
 * down to it, as a C declaration whose `_inline_pulse` sits in its body is one place. An `optional` site may take a
 * TRUSTED comment and needs none: what the tool shows proved elsewhere.
 */
export type Site = { label: string; source?: SourceText; anchors: number[]; through?: number; optional?: boolean };

/** What a gate found: the lines to print and how many of them fail the gate. */
export type Account = { lines: string[]; problems: number };

const where = (source: SourceText, line: number, root: string) => `${shownPath(root, source.path)}:${line}`;

/**
 * Each site with its TRUSTED comment or MISSING, then each TRUSTED comment in an `owned` source that sits on no site as
 * STRAY. Sites whose comment blocks start on the same line are one group, and the group needs exactly one TRUSTED
 * comment per site that isn't optional (and takes at most one more per optional site), so one comment never covers
 * two assumptions.
 */
export function matchTrusted(sites: readonly Site[], sources: readonly SourceText[], owned: (path: string) => boolean, root: string): Account {
  const lines: string[] = [];
  let problems = 0;
  const groups = new Map<string, { source: SourceText; top: number; bottom: number; sites: { label: string; line: number; optional: boolean }[] }>();
  for (const site of sites) {
    if (site.source === undefined || !site.anchors.length) {
      if (site.optional) continue;
      problems++;
      lines.push(`MISSING    ${site.label}  (no source this gate read holds it, so its TRUSTED comment can't be checked)`);
      continue;
    }
    const source = site.source;
    const line = site.anchors[anchorIndex(site.anchors.map(anchor => trustedBetween(source, blockTop(source, anchor), anchor).length))]!;
    const top = blockTop(source, line);
    const key = `${source.path}\0${top}`;
    const group = groups.get(key) ?? { source, top, bottom: line, sites: [] };
    group.bottom = Math.max(group.bottom, line, site.through ?? line);
    group.sites.push({ label: site.label, line, optional: site.optional === true });
    groups.set(key, group);
  }
  const claimed = new Set<LineComment>();
  for (const group of [...groups.values()].sort((a, b) => a.source.path.localeCompare(b.source.path) || a.top - b.top)) {
    const comments = trustedBetween(group.source, group.top, group.bottom);
    group.sites.sort((a, b) => siteOrder(a.optional, a.line, b.optional, b.line));
    const required = group.sites.filter(site => !site.optional).length;
    for (const comment of comments.slice(0, group.sites.length)) claimed.add(comment);
    for (const [index, site] of group.sites.entries()) {
      const standing = siteStanding(index, site.optional, comments.length);
      if (standing === "justified") lines.push(`justified  ${site.label}  ${where(group.source, site.line, root)}  ${comments[index]!.text.trim()}`);
      else if (standing === "MISSING") {
        problems++;
        lines.push(`MISSING    ${site.label}  ${where(group.source, site.line, root)}  (${comments.length ? `${required} assumptions share the comments above it and only ${comments.length} TRUSTED comment(s) sit there: each needs its own` : "no \"// TRUSTED: <why>\" in the comments directly above it"})`);
      }
    }
    for (const extra of comments.slice(comments.length - strayComments(group.sites.length, comments.length))) {
      problems++;
      claimed.add(extra);
      lines.push(`STRAY      ${where(group.source, extra.line, root)}  "${extra.text.trim()}" is one TRUSTED comment more than the ${group.sites.length} assumption(s) it sits above`);
    }
  }
  for (const source of sources) {
    const mine = owned(source.path);
    if (!mine) continue;
    for (const comment of source.comments) {
      if (!strayInSource(mine, isTrusted(comment), claimed.has(comment))) continue;
      problems++;
      lines.push(`STRAY      ${where(source, comment.line, root)}  "${comment.text.trim()}" sits on nothing the tool takes on trust`);
    }
  }
  return { lines, problems };
}
