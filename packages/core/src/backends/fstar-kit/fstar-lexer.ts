/*
 * Adapted from F* (https://github.com/FStarLang/FStar), src/parser/FStarC.Parser.Lexer.fst at the commits
 * `auditedFStarCommits` names: its rules, matchers and token choice, translated to TypeScript and changed to blank
 * comments and strings and to mark escapes instead of producing tokens.
 *
 * Copyright 2008-2025 Microsoft Research
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 * LICENSE-FStar.txt, beside this file in pdd-kit's source, holds a copy of the License, and so does the trust gate
 * pdd-kit writes.
 */

/**
 * The F* source scan's lexer: which text of an F* or Pulse file F* reads as code, as F*'s tokens, the text with what
 * F* doesn't read as code blanked, and the option pragmas. fstar-lexer-rules.ts, which LemmaScript proves, decides all of
 * it from the text's units and the Unicode tables this file reads (`fstarMarks`); this file reads the tables, turns the
 * marks back into the blanked text, the tokens and the pragmas, and reads a pragma's string as F* does. report.ts's scan marks what fstar-scan-rules.ts's rules pick
 * out of them. The lexer is a port of F*'s own lexer at the pinned commits (FStarC.Parser.Lexer, which Pulse's grammar
 * lexes fenced blocks and `#lang-` sections with too): at each token it takes the longest match among F*'s rules, a tie
 * going to the earlier rule, so every token ends where F*'s ends. A comment or a string starts only where F* starts one: never inside a longer token (`.(*` is `.(` and `*`,
 * `\//` is `\/` and `/`, `'a''"'` is the name `'a''` and a string), and always after one (`#check'"'` is a pragma and
 * a character literal). The scan blanks every comment and string body and keeps every line feed, so each mark lands on
 * the line F* reports.
 */

import { fstarMarks, type Tables } from "./fstar-lexer-rules.ts";
import { isFieldName } from "./fstar-scan-rules.ts";
import { lowercaseLetters, mathSymbols, modifierLetters, otherLetters, spaceSeparators, titlecaseLetters, uppercaseLetters } from "./fstar-unicode.ts";

/**
 * The F* commits whose lexer (src/parser/FStarC.Parser.Lexer.fst), Unicode tables (src/parser/FStarC.Parser.Unicode.fst)
 * and code point reading (src/basic/FStarC.String-ocaml.fst) this scan follows: pulse-c's release and pal-csharp's
 * nightly. The nightly rejects malformed UTF-8 and surrogate escapes, and changes file-name token values and how
 * string_of_char encodes a character. Neither the Unicode tables nor token boundaries on accepted input changed.
 * When fstar-lexer.test.ts flags a new pin, compare those files and port any changes to the scan.
 */
export const auditedFStarCommits: readonly string[] = ["362e792b3aa882f1766b95c7450e3fe63081163d", "c095e34473bef93c632c80b6db7111b3075626c8"];

/** A pragma that sets options, where its text starts in the source, and the value of the string F* reads after it, if any. */
export interface Pragma {
  at: number;
  options: string | undefined;
}

/** A token F* reads as code: where it starts and ends, and whether it is a name, a capitalized name, a double-backtick name or something else. */
export interface Token {
  start: number;
  end: number;
  rule: Rule;
}

/** The code point at `i` in `text`, a surrogate pair read as one, or -1 past the end. */
function codePointAt(text: string, i: number): number {
  return i >= 0 && i < text.length ? text.codePointAt(i)! : -1;
}

/** Where the code point at `i` in `text` ends. */
function nextAt(text: string, i: number): number {
  return codePointAt(text, i) > 0xffff ? i + 2 : i + 1;
}

/** A table of `fstar-unicode.ts` as a flat list of its ranges' bounds: `[lo0, hi0, lo1, hi1, …]`. */
function decode(ranges: string): number[] {
  return ranges.split(/[,-]/).map(hex => parseInt(hex, 16));
}

const lowercase = decode(lowercaseLetters);
const uppercase = decode(uppercaseLetters);
const titlecase = decode(titlecaseLetters);
const otherLetter = decode(otherLetters);
const modifierLetter = decode(modifierLetters);
const spaceSeparator = decode(spaceSeparators);
const mathSymbol = decode(mathSymbols);

/** Whether the code point `c` is in one of `table`'s ranges, found by binary search as F* finds it. */
function inCategory(c: number, table: number[]): boolean {
  let lo = 0;
  let hi = table.length / 2;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (c < table[2 * mid]!) hi = mid;
    else if (c > table[2 * mid + 1]!) lo = mid + 1;
    else return true;
  }
  return false;
}

function isDigit(c: number): boolean {
  return c >= 48 && c <= 57;
}

function isHex(c: number): boolean {
  return isDigit(c) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102);
}

function isLower(c: number): boolean {
  return c < 128 ? c >= 97 && c <= 122 : inCategory(c, lowercase);
}

function isIdentStart(c: number): boolean {
  return c === 95 || c === 39 || isLower(c);
}

function isConstructorStart(c: number): boolean {
  if (c < 0) return false;
  return c < 128 ? c >= 65 && c <= 90 : inCategory(c, uppercase) || inCategory(c, titlecase);
}

function isIdentChar(c: number): boolean {
  if (c < 0) return false;
  if (c < 128) return (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || isDigit(c) || c === 39 || c === 95;
  return inCategory(c, lowercase) || inCategory(c, uppercase) || inCategory(c, otherLetter) || inCategory(c, modifierLetter);
}

function isAnyWhite(c: number): boolean {
  return c === 32 || c === 9 || c === 11 || c === 12 || c === 0xa0 || c === 0xfeff || (c >= 128 && inCategory(c, spaceSeparator));
}

function isNewlineChar(c: number): boolean {
  return c === 10 || c === 13 || c === 0x2028 || c === 0x2029;
}

function star(text: string, i: number, f: (c: number) => boolean): number {
  let j = i;
  while (f(codePointAt(text, j))) j = nextAt(text, j);
  return j;
}

function matchNewline(text: string, i: number): number {
  const c = codePointAt(text, i);
  if (c === 13 && text.charCodeAt(i + 1) === 10) return i + 2;
  return isNewlineChar(c) ? nextAt(text, i) : -1;
}

/** Where the escape at `i` ends: `\` and one of `\"'bfntrv0`, `\x` and two hex digits, or `\u` and four; -1 for none. */
function matchEscape(text: string, i: number): number {
  if (text.charAt(i) !== "\\") return -1;
  const c = text.charAt(i + 1);
  const hex = (k: number) => isHex(text.charCodeAt(i + k));
  if (c !== "" && "\\\"'bfntrv0".includes(c)) return i + 2;
  if (c === "x" && hex(2) && hex(3)) return i + 4;
  if (c === "u" && hex(2) && hex(3) && hex(4) && hex(5)) return i + 6;
  return -1;
}

/** The code point the escape or character at `i` stands for. */
function unescape(text: string, i: number): number {
  if (text.charAt(i) !== "\\") return codePointAt(text, i);
  const c = text.charAt(i + 1);
  const simple: Record<string, number> = { "0": 0, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13 };
  if (c in simple) return simple[c]!;
  if (c === "u") return parseInt(text.slice(i + 2, i + 6), 16);
  if (c === "x") return parseInt(text.slice(i + 2, i + 4), 16);
  return codePointAt(text, i + 1);
}

export type Rule = "any" | "code" | "ident" | "name" | "backtick" | "white" | "early" | "block" | "lang" | "keywordOperator" | "comment" | "inFStar" | "lineComment" | "string" | "greater" | "operator";

/** The string whose body starts at `i`: where its body ends, whether a quote closes it, and its value with the escapes read. */
function stringLiteral(text: string, i: number): { body: number; closed: boolean; value: string } {
  let value = "";
  let j = i;
  for (;;) {
    const c = codePointAt(text, j);
    if (c < 0) return { body: j, closed: false, value };
    if (c === 34) return { body: j, closed: true, value };
    if (c === 92 && matchNewline(text, j + 1) >= 0) {
      j = star(text, matchNewline(text, j + 1), isAnyWhite);
    } else if (c === 92 && matchEscape(text, j) >= 0) {
      value += String.fromCodePoint(unescape(text, j));
      j = matchEscape(text, j);
    } else if (isNewlineChar(c)) {
      value += text.slice(j, matchNewline(text, j));
      j = matchNewline(text, j);
    } else {
      value += String.fromCodePoint(c);
      j = nextAt(text, j);
    }
  }
}

/** The rule each token mark stands for (see `fstarMarks`). */
const markRules: Record<string, Rule> = {
  a: "any", b: "backtick", c: "code", e: "early", g: "greater", i: "ident", k: "block", l: "lang", n: "name", o: "operator", p: "early", s: "string", v: "string", w: "keywordOperator",
};

/**
 * `text` as fstar-lexer-rules.ts reads it: `units`, each UTF-16 unit that is ASCII as itself and each other as U+007F,
 * and the tables, each set at a code point's first unit from F*'s Unicode tables (see `Tables`).
 */
function unitsOf(text: string): { units: string; tables: Tables } {
  const units: string[] = [];
  const columns: string[][] = [[], [], [], [], [], [], [], []];
  for (let i = 0; i < text.length; ) {
    const c = codePointAt(text, i);
    const width = c > 0xffff ? 2 : 1;
    const flags = [
      isIdentStart(c),
      isIdentChar(c),
      isConstructorStart(c),
      isAnyWhite(c),
      false,
      c >= 128 && inCategory(c, mathSymbol),
      c === 0x2203 || c === 0x2200,
      width === 2,
    ];
    for (let unit = 0; unit < width; unit++) {
      const code = text.charCodeAt(i + unit);
      units.push(code < 128 ? text.charAt(i + unit) : "\u007f");
      flags.forEach((flag, k) => columns[k]!.push(k === 4 ? (unit === 0 && c === 13 ? "2" : unit === 0 && isNewlineChar(c) ? "1" : "0") : unit === 0 && flag ? "1" : "0"));
    }
    i += width;
  }
  const [identStart, identChar, ctorStart, white, lineBreak, math, quant, wide] = columns.map(column => column.join(""));
  return { units: units.join(""), tables: { identStart: identStart!, identChar: identChar!, ctorStart: ctorStart!, white: white!, lineBreak: lineBreak!, math: math!, quant: quant!, wide: wide! } };
}

/** `text` lexed as F* lexes it from its start: the text with comments and string bodies blanked, the tokens F* reads as code, and its option pragmas. */
export function lex(text: string): { blanked: string; tokens: Token[]; pragmas: Pragma[] } {
  const { units, tables } = unitsOf(text);
  const marks = fstarMarks(units, tables);
  let blanked = "";
  for (let k = 0; k < text.length; k++) blanked += (marks[k] === "#" || marks[k] === "*") && text[k] !== "\n" ? " " : text[k];
  const tokens: Token[] = [];
  const letters: string[] = [];
  for (let k = 0; k < marks.length; ) {
    const letter = marks[k]!;
    if (!(letter in markRules)) {
      k++;
      continue;
    }
    const inString = letter === "s" || letter === "v";
    let end = k + 1;
    while (end < marks.length && (marks[end] === "-" || (inString && marks[end] === "*"))) end++;
    tokens.push({ start: k, end, rule: markRules[letter]! });
    letters.push(letter);
    k = end;
  }
  const pragmas: Pragma[] = [];
  tokens.forEach((token, index) => {
    if (letters[index] !== "p") return;
    const next = tokens[index + 1];
    let options: string | undefined;
    if (next !== undefined && letters[index + 1] === "v") {
      let body = next.start + 1;
      while (body < marks.length && marks[body] === "*") body++;
      options = stringLiteral(text.slice(0, body), next.start + 1).value;
    }
    pragmas.push({ at: token.start, options });
  });
  return { blanked, tokens, pragmas };
}

/**
/**
 * `text` as F* lexes it, for the trust gate's reading of TRUSTED comments: the text with only its comments blanked (each
 * comment unit a space, line feeds kept), and each comment F* reads that starts with `//`, by where it starts and ends.
 * A `//` inside a string or a block comment starts none, and one that F* reads as white space (`// IN F*:`) is no comment.
 */
export function fstarComments(text: string): { uncommented: string; lineComments: { start: number; end: number }[] } {
  const { units, tables } = unitsOf(text);
  const marks = fstarMarks(units, tables);
  let uncommented = "";
  for (let k = 0; k < text.length; k++) uncommented += marks[k] === "#" && text[k] !== "\n" ? " " : text[k];
  const lineComments: { start: number; end: number }[] = [];
  for (let k = 0; k < text.length; k++) {
    if (marks[k] !== "#" || (k > 0 && marks[k - 1] === "#" && text[k - 1] !== "\n") || text.slice(k, k + 2) !== "//") continue;
    let end = k;
    while (end < text.length && marks[end] === "#" && text[end] !== "\n" && text[end] !== "\r") end++;
    lineComments.push({ start: k, end });
  }
  return { uncommented, lineComments };
}

/**
 * `source` with what F* doesn't read as code blanked: each character of a comment and of a string's body becomes a
 * space, except a line feed, which stays. Everything else, the quotes around strings included, is kept as it is, so
 * the result has the source's length and its line feeds in the same places.
 */
export function blankFStar(source: string): string {
  return lex(source).blanked;
}

/**
 * The name each of `tokens` that names something holds, where `source` is the text they were read from: a name's text,
 * a double-backtick name's text and the part after its last dot, or none. A name right after a dot that comes right
 * after a name in lowercase, a literal or a bracket is a record's field (`x.admit`) and isn't one; a name after a
 * capitalized name and a dot is in that module (`Prims.admit`), and one after a dot with white space or a comment
 * before it is one too, since F* reads `Prims .admit` as `Prims.admit`.
 */
export function namesOf(source: string, tokens: Token[]): (string[] | undefined)[] {
  return tokens.map((token, index) => {
    const text = source.slice(token.start, token.end);
    if (token.rule === "backtick") {
      const inner = text.slice(2, -2);
      return [inner, inner.slice(inner.lastIndexOf(".") + 1)];
    }
    if (token.rule !== "ident") return undefined;
    const dot = tokens[index - 1];
    const before = tokens[index - 2];
    const field = dot !== undefined && before !== undefined && isFieldName(source.slice(dot.start, dot.end), dot.end === token.start, before.end === dot.start, before.rule === "name");
    return field ? undefined : [text];
  });
}

/** The start of each line of `text` as F* counts lines, which a line feed, a carriage return, both, or Unicode's line or paragraph separator ends. */
export function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    const end = matchNewline(text, i);
    if (end >= 0) {
      starts.push(end);
      i = end - 1;
    }
  }
  return starts;
}
