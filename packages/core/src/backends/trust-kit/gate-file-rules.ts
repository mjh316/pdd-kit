/**
 * How a project's committed trust gate stands for a backend, decided on what the caller read from its folder: whether the
 * gate is there and serves the backend, whether an earlier pdd-kit's trust-check.mjs for Verus is beside it, and each
 * file the gate command writes as it was found. The caller refuses a link on the way before reading anything, reads the
 * files and says what to do; these rules only decide. They also read which backends a gate serves, and whether a
 * trust-check.mjs looks like the one an earlier pdd-kit wrote for Verus.
 */

/** A file the gate command writes, as the caller found it in the folder: whether it is there, its text, and what the command writes. */
export interface CommittedFile {
  found: boolean;
  text: string;
  written: string;
}

/**
 * How the gate stands: `missing`, `unserved`, `stale`, `leftover` or `current`, and for `missing` the index of the file
 * the command writes that isn't there, the gate itself being the first (0 otherwise).
 */
export interface Standing {
  state: string;
  missing: number;
}

/** `s` from index `i` with each CR LF pair, read from there, taken as one LF: what a checkout with CRLF line endings holds as `s`. */
//@ pure
function crlfAsLf(s: string, i: number): string {
  //@ type i nat
  //@ decreases s.length - i
  if (i >= s.length) return "";
  if (s.slice(i, i + 2) === "\r\n") return "\n" + crlfAsLf(s, i + 2);
  return s.slice(i, i + 1) + crlfAsLf(s, i + 1);
}

/** `text` with each CR LF pair taken as one LF, as `text.replace(/\r\n/g, "\n")` gives it. A loop, so a long file needs no stack. */
export function lineEndingsAside(text: string): string {
  // Note: the rule itself, so a proof that uses it can read a file's text as the gate compares it.
  //@ ensures \result === crlfAsLf(text, 0)
  //@ type i nat
  let out = "";
  let i = 0;
  while (i < text.length) {
    //@ invariant out + crlfAsLf(text, i) === crlfAsLf(text, 0)
    //@ decreases text.length - i
    if (text.slice(i, i + 2) === "\r\n") {
      out = out + "\n";
      i = i + 2;
    } else {
      out = out + text.slice(i, i + 1);
      i = i + 1;
    }
  }
  return out;
}

/** Whether `file` is in the folder and holds what the command writes, line endings aside. */
//@ pure
export function holdsWritten(file: CommittedFile): boolean {
  return file.found && crlfAsLf(file.text, 0) === file.written;
}

/**
 * How the gate stands. A gate that isn't there is `missing` (index 0), and one that doesn't serve the backend is
 * `unserved`. Otherwise the first file the command writes that isn't there makes it `missing` at
 * that file, and the first that holds other text, line endings aside, makes it `stale`. With every file as the command
 * writes it, it is `current`, or `leftover` while an earlier pdd-kit's trust-check.mjs for Verus is beside it.
 */
export function gateStanding(gateFound: boolean, serves: boolean, retired: boolean, files: CommittedFile[]): Standing {
  // The gate file rule calls a committed gate current only when it serves the backend and every committed file equals what the command writes, line endings aside
  //@ ensures \result.state === "current" <==> (gateFound && serves && !retired && files.length >= 1 && forall(k: nat, k < files.length ==> holdsWritten(files[k])))
  //@ ensures \result.state === "leftover" <==> (gateFound && serves && retired && files.length >= 1 && forall(k: nat, k < files.length ==> holdsWritten(files[k])))
  //@ ensures \result.state === "unserved" <==> (gateFound && !serves)
  //@ ensures \result.state === "stale" <==> (gateFound && serves && exists(k: nat, k < files.length && files[k].found && !holdsWritten(files[k]) && forall(j: nat, j < k ==> holdsWritten(files[j]))))
  //@ ensures \result.state === "missing" <==> (!gateFound || (serves && (files.length === 0 || exists(k: nat, k < files.length && !files[k].found && forall(j: nat, j < k ==> holdsWritten(files[j]))))))
  //@ ensures \result.state === "missing" && gateFound ==> ((files.length === 0 && \result.missing === 0) || (\result.missing < files.length && !files[\result.missing].found && forall(j: nat, j < \result.missing ==> holdsWritten(files[j]))))
  //@ ensures \result.state !== "missing" || gateFound || \result.missing === 0
  //@ ensures \result.state === "missing" || \result.missing === 0
  //@ ensures \result.missing >= 0
  //@ type k nat
  if (!gateFound) return { state: "missing", missing: 0 };
  if (!serves) return { state: "unserved", missing: 0 };
  if (files.length === 0) return { state: "missing", missing: 0 };
  let k = 0;
  while (k < files.length) {
    //@ invariant k <= files.length
    //@ invariant forall(j: nat, j < k ==> holdsWritten(files[j]))
    //@ done_with k >= files.length || !holdsWritten(files[k])
    //@ decreases files.length - k
    if (!files[k]!.found || lineEndingsAside(files[k]!.text) !== files[k]!.written) break;
    k = k + 1;
  }
  if (k < files.length) {
    if (!files[k]!.found) return { state: "missing", missing: k };
    return { state: "stale", missing: 0 };
  }
  return { state: retired ? "leftover" : "current", missing: 0 };
}

/** The one character of `t` at index `m`, or nothing past its end. */
//@ pure
function charOf(t: string, m: number): string {
  // Note: the call is the function itself, which the loops' proofs rely on.
  //@ ensures \result === charOf(t, m)
  //@ type m nat
  return t.slice(m, m + 1);
}

/** Whether the one character `c` is one that JavaScript's trim takes off: white space or a line terminator. */
//@ pure
function isTrimmed(c: string): boolean {
  // Note: the call is the function itself, which the loops' proofs rely on.
  //@ ensures \result === isTrimmed(c)
  return c === "\t" || c === "\n" || c === "\v" || c === "\f" || c === "\r" || c === " " || c === "\u00a0" || c === "\u1680"
    || c === "\u2000" || c === "\u2001" || c === "\u2002" || c === "\u2003" || c === "\u2004" || c === "\u2005" || c === "\u2006"
    || c === "\u2007" || c === "\u2008" || c === "\u2009" || c === "\u200a" || c === "\u2028" || c === "\u2029" || c === "\u202f"
    || c === "\u205f" || c === "\u3000" || c === "\ufeff";
}

/** Whether a line of `t` starts at index `i` with the line that names the backends a gate serves. */
//@ pure
function servesAt(t: string, i: number): boolean {
  // Note: the call is the function itself, which the search for the line relies on.
  //@ ensures \result === servesAt(t, i)
  //@ type i nat
  return (i === 0 || charOf(t, i - 1) === "\n") && t.slice(i, i + 27) === "// pdd-kit trust gate for: ";
}

/** Whether `t` holds `trustGateModule` anywhere, as every gate an earlier pdd-kit wrote did. */
function mentionsGateModule(t: string): boolean {
  //@ ensures \result <==> exists(m: nat, m < t.length && t.slice(m, m + 15) === "trustGateModule")
  //@ type m nat
  let m = 0;
  while (m < t.length) {
    //@ invariant forall(j: nat, j < m ==> t.slice(j, j + 15) !== "trustGateModule")
    //@ done_with m >= t.length || t.slice(m, m + 15) === "trustGateModule"
    //@ decreases t.length - m
    if (t.slice(m, m + 15) === "trustGateModule") break;
    m = m + 1;
  }
  return m < t.length;
}

/** Whether only characters trim takes off sit between index `p` and the comma before it, or `n` where the names start. */
function clearBefore(t: string, n: number, p: number): boolean {
  //@ type n nat
  //@ type p nat
  //@ requires n <= p
  //@ ensures \result <==> exists(a: nat, n <= a && a <= p && (a === n || charOf(t, a - 1) === ",") && forall(m: nat, a <= m && m < p ==> isTrimmed(charOf(t, m))))
  //@ type a nat
  let a = p;
  while (a > n) {
    //@ invariant n <= a && a <= p
    //@ invariant forall(m: nat, a <= m && m < p ==> isTrimmed(charOf(t, m)))
    //@ done_with a <= n || !isTrimmed(charOf(t, a - 1))
    //@ decreases a
    if (!isTrimmed(charOf(t, a - 1))) break;
    a = a - 1;
  }
  return a <= n || charOf(t, a - 1) === ",";
}

/** Whether only characters trim takes off, on the same line, sit between index `q` and the next comma or the line's end. */
function clearAfter(t: string, q: number): boolean {
  //@ type q nat
  //@ ensures \result <==> exists(z: nat, q <= z && z <= t.length && (z === t.length || charOf(t, z) === "," || charOf(t, z) === "\n") && forall(m: nat, q <= m && m < z ==> isTrimmed(charOf(t, m)) && charOf(t, m) !== "\n"))
  //@ type z nat
  let z = q;
  while (z < t.length) {
    //@ invariant q <= z && (z === q || z <= t.length)
    //@ invariant forall(m: nat, q <= m && m < z ==> isTrimmed(charOf(t, m)) && charOf(t, m) !== "\n")
    //@ done_with z >= t.length || !isTrimmed(charOf(t, z)) || charOf(t, z) === "\n"
    //@ decreases t.length - z
    if (!isTrimmed(charOf(t, z)) || charOf(t, z) === "\n") break;
    z = z + 1;
  }
  return z <= t.length && (z === t.length || charOf(t, z) === "," || charOf(t, z) === "\n");
}

/** Whether `name` is one of the comma-separated names, trim aside, from index `n` to the end of its line in `t`. */
function namedFrom(t: string, n: number, name: string): boolean {
  //@ type n nat
  //@ ensures \result <==> exists(p: nat, n <= p && p < t.length && forall(m: nat, n <= m && m <= p ==> charOf(t, m) !== "\n") && t.slice(p, p + name.length) === name && exists(a: nat, n <= a && a <= p && (a === n || charOf(t, a - 1) === ",") && forall(m: nat, a <= m && m < p ==> isTrimmed(charOf(t, m)))) && exists(z: nat, p + name.length <= z && z <= t.length && (z === t.length || charOf(t, z) === "," || charOf(t, z) === "\n") && forall(m: nat, p + name.length <= m && m < z ==> isTrimmed(charOf(t, m)) && charOf(t, m) !== "\n")))
  //@ type p nat
  let p = n;
  while (p < t.length) {
    //@ invariant n <= p
    //@ invariant forall(m: nat, n <= m && m < p ==> charOf(t, m) !== "\n")
    //@ invariant forall(k: nat, n <= k && k < p ==> !(t.slice(k, k + name.length) === name && exists(a: nat, n <= a && a <= k && (a === n || charOf(t, a - 1) === ",") && forall(m: nat, a <= m && m < k ==> isTrimmed(charOf(t, m)))) && exists(z: nat, k + name.length <= z && z <= t.length && (z === t.length || charOf(t, z) === "," || charOf(t, z) === "\n") && forall(m: nat, k + name.length <= m && m < z ==> isTrimmed(charOf(t, m)) && charOf(t, m) !== "\n"))))
    //@ done_with p >= t.length || charOf(t, p) === "\n" || (t.slice(p, p + name.length) === name && exists(a: nat, n <= a && a <= p && (a === n || charOf(t, a - 1) === ",") && forall(m: nat, a <= m && m < p ==> isTrimmed(charOf(t, m)))) && exists(z: nat, p + name.length <= z && z <= t.length && (z === t.length || charOf(t, z) === "," || charOf(t, z) === "\n") && forall(m: nat, p + name.length <= m && m < z ==> isTrimmed(charOf(t, m)) && charOf(t, m) !== "\n")))
    //@ decreases t.length - p
    if (charOf(t, p) === "\n") break;
    // Only around the name itself: reading the runs from every place would take time quadratic in a long one.
    if (t.slice(p, p + name.length) === name) {
      const before = clearBefore(t, n, p);
      const after = clearAfter(t, p + name.length);
      if (before && after) break;
    }
    p = p + 1;
  }
  return p < t.length && charOf(t, p) !== "\n";
}

/**
 * Whether the gate whose text, line endings aside, is `t` serves `backend`. Its first line that starts with
 * `// pdd-kit trust gate for: ` names the backends it serves, separated by commas, each trim aside. A gate written
 * before it had that line served LemmaScript, pulse-c and pulse-csharp, and holds `trustGateModule`; one with neither
 * serves none. `t` holds that word exactly when the text it came from does, since the word holds no CR or LF.
 */
export function servesBackend(t: string, backend: string): boolean {
  //@ requires backend === "lemmascript" || backend === "pulse-c" || backend === "pulse-csharp" || backend === "verus" || backend === "gobra" || backend === "fstar-fsharp"
  // The gate file rule says a gate serves the backends its first serves line names between commas, trim aside; with no such line, one holding trustGateModule serves LemmaScript, pulse-c and pulse-csharp
  //@ ensures forall(i: nat, i < t.length ==> !servesAt(t, i)) ==> (\result <==> ((backend === "lemmascript" || backend === "pulse-c" || backend === "pulse-csharp") && exists(m: nat, m < t.length && t.slice(m, m + 15) === "trustGateModule")))
  //@ ensures forall(s: nat, s < t.length && servesAt(t, s) && forall(j: nat, j < s ==> !servesAt(t, j)) ==> (\result <==> exists(p: nat, s + 27 <= p && p < t.length && forall(m: nat, s + 27 <= m && m <= p ==> charOf(t, m) !== "\n") && t.slice(p, p + backend.length) === backend && exists(a: nat, s + 27 <= a && a <= p && (a === s + 27 || charOf(t, a - 1) === ",") && forall(m: nat, a <= m && m < p ==> isTrimmed(charOf(t, m)))) && exists(z: nat, p + backend.length <= z && z <= t.length && (z === t.length || charOf(t, z) === "," || charOf(t, z) === "\n") && forall(m: nat, p + backend.length <= m && m < z ==> isTrimmed(charOf(t, m)) && charOf(t, m) !== "\n")))))
  //@ type s nat
  // The first line that starts with the serves line's prefix, or the end of `t`.
  let s = 0;
  while (s < t.length) {
    //@ invariant s <= t.length
    //@ invariant forall(j: nat, j < s ==> !servesAt(t, j))
    //@ done_with s >= t.length || servesAt(t, s)
    //@ decreases t.length - s
    if (servesAt(t, s)) break;
    s = s + 1;
  }
  if (s >= t.length) {
    if (!(backend === "lemmascript" || backend === "pulse-c" || backend === "pulse-csharp")) return false;
    return mentionsGateModule(t);
  }
  return namedFrom(t, s + 27, backend);
}

/** Whether the one character `c` ends a line for a regular expression's `.`: LF, CR, U+2028 or U+2029. */
//@ pure
function isLineBreak(c: string): boolean {
  // Note: the call is the function itself, which the loop's proof relies on.
  //@ ensures \result === isLineBreak(c)
  return c === "\n" || c === "\r" || c === "\u2028" || c === "\u2029";
}

/** Where the first `i` characters of `t` end once trim takes characters off their end: `t.slice(0, i).trimEnd()` ends there. */
//@ pure
export function trimmedEndOf(t: string, i: number): number {
  //@ type i nat
  //@ decreases i
  if (i === 0) return 0;
  if (isTrimmed(charOf(t, i - 1))) return trimmedEndOf(t, i - 1);
  return i;
}

/** Where the line of `t` that ends at index `i` starts: just after the last LF before `i`, or at 0. */
//@ pure
export function lineStartOf(t: string, i: number): number {
  //@ type i nat
  //@ decreases i
  if (i === 0) return 0;
  if (charOf(t, i - 1) === "\n") return i;
  return lineStartOf(t, i - 1);
}

/** Whether no character of `t` from index `a` up to `b` is a double quote. */
function noQuote(t: string, a: number, b: number): boolean {
  //@ type a nat
  //@ type b nat
  //@ ensures \result <==> forall(m: nat, a <= m && m < b ==> charOf(t, m) !== "\"")
  //@ type m nat
  let m = a;
  while (m < b) {
    //@ invariant a <= m
    //@ invariant forall(j: nat, a <= j && j < m ==> charOf(t, j) !== "\"")
    //@ done_with m >= b || charOf(t, m) === "\""
    //@ decreases b - m
    if (charOf(t, m) === "\"") break;
    m = m + 1;
  }
  return m >= b;
}

/** Whether no character of `t` from index `a` up to `b` ends a line for a regular expression's `.`. */
function noLineBreak(t: string, a: number, b: number): boolean {
  //@ type a nat
  //@ type b nat
  //@ ensures \result <==> forall(m: nat, a <= m && m < b ==> !isLineBreak(charOf(t, m)))
  //@ type m nat
  let m = a;
  while (m < b) {
    //@ invariant a <= m
    //@ invariant forall(j: nat, a <= j && j < m ==> !isLineBreak(charOf(t, j)))
    //@ done_with m >= b || isLineBreak(charOf(t, m))
    //@ decreases b - m
    if (isLineBreak(charOf(t, m))) break;
    m = m + 1;
  }
  return m >= b;
}

/**
 * Whether `t`, a trust-check.mjs with line endings aside, looks like the one an earlier pdd-kit wrote for Verus: once
 * trim takes characters off its end, its first line opens with its comment and its last line is the call that ran the
 * check, the release given either as a quoted string or as an object that opens with its version.
 */
export function looksRetired(t: string): boolean {
  // The gate file rule names a trust-check.mjs as an earlier pdd-kit's for Verus only when its first line opens with Verus's comment and its last line, trim aside, is the call that ran the check
  //@ ensures forall(w: nat, w === trimmedEndOf(t, t.length) ==> forall(l: nat, l === lineStartOf(t, w) ==> (\result <==> (t.slice(0, 28) === "// Verus's trust account of " && ((l + 81 <= w && t.slice(l, l + 77) === "process.exitCode = await checkTrust(process.argv.slice(2), import.meta.url, \"" && t.slice(w - 3, w) === "\");" && forall(m: nat, l + 77 <= m && m < w - 3 ==> charOf(t, m) !== "\"")) || (t.slice(l, l + 88) === "process.exitCode = await checkTrust(process.argv.slice(2), import.meta.url, {\"version\":\"" && t.slice(w - 3, w) === "});" && exists(g: nat, l + 89 <= g && g + 4 <= w && charOf(t, g) === "\"" && forall(m: nat, l + 88 <= m && m < g ==> charOf(t, m) !== "\"") && forall(m: nat, g < m && m < w - 3 ==> !isLineBreak(charOf(t, m))))))))))
  //@ type w nat
  //@ type l nat
  //@ type g nat
  // Where `t` ends once trim takes characters off its end.
  let w = t.length;
  while (w > 0) {
    //@ invariant w <= t.length
    //@ invariant trimmedEndOf(t, w) === trimmedEndOf(t, t.length)
    //@ done_with w === 0 || !isTrimmed(charOf(t, w - 1))
    //@ decreases w
    if (!isTrimmed(charOf(t, w - 1))) break;
    w = w - 1;
  }
  // Where its last line starts.
  let l = w;
  while (l > 0) {
    //@ invariant l <= w
    //@ invariant lineStartOf(t, l) === lineStartOf(t, w)
    //@ done_with l === 0 || charOf(t, l - 1) === "\n"
    //@ decreases l
    if (charOf(t, l - 1) === "\n") break;
    l = l - 1;
  }
  if (t.slice(0, 28) !== "// Verus's trust account of ") return false;
  if (l + 81 <= w && t.slice(l, l + 77) === "process.exitCode = await checkTrust(process.argv.slice(2), import.meta.url, \"" && t.slice(w - 3, w) === "\");") {
    const plain = noQuote(t, l + 77, w - 3);
    if (plain) return true;
  }
  if (!(l + 93 <= w && t.slice(l, l + 88) === "process.exitCode = await checkTrust(process.argv.slice(2), import.meta.url, {\"version\":\"" && t.slice(w - 3, w) === "});")) return false;
  // The version's closing quote: the first after its opening one.
  let g = l + 88;
  while (g < t.length) {
    //@ invariant l + 88 <= g
    //@ invariant forall(m: nat, l + 88 <= m && m < g ==> charOf(t, m) !== "\"")
    //@ done_with g >= t.length || charOf(t, g) === "\""
    //@ decreases t.length - g
    if (charOf(t, g) === "\"") break;
    g = g + 1;
  }
  if (!(l + 89 <= g && g + 4 <= w)) return false;
  return noLineBreak(t, g + 1, w - 3);
}

// The examples below pin the rules at one concrete reading each. They sit in this file, not in its tests: lsc writes an
// imported function's contract into the importing module with this file's pure helpers unqualified and undeclared, so
// a module that imports gateStanding can't build.

// pdd_spot: a gate and its audit program, each as the command writes it, are current.
//@ ensures \result === "current"
export function spotCurrent(): string {
  const standing = gateStanding(true, true, false, [{ found: true, text: "gate\n", written: "gate\n" }, { found: true, text: "audit\n", written: "audit\n" }]);
  return standing.state;
}

// pdd_spot: a checkout with CRLF line endings holds the same files, so the gate is current.
//@ ensures \result === "current"
export function spotCrlfCurrent(): string {
  const standing = gateStanding(true, true, false, [{ found: true, text: "a\r\nb\r\n", written: "a\nb\n" }]);
  return standing.state;
}

// pdd_spot: an earlier trust-check.mjs for Verus beside a current gate leaves it leftover.
//@ ensures \result === "leftover"
export function spotLeftover(): string {
  const standing = gateStanding(true, true, true, [{ found: true, text: "gate\n", written: "gate\n" }]);
  return standing.state;
}

// pdd_spot: a gate that isn't there is missing at the gate itself.
//@ ensures \result.state === "missing"
//@ ensures \result.missing === 0
export function spotGateMissing(): Standing {
  return gateStanding(false, false, false, []);
}

// pdd_spot: a gate that doesn't serve the backend is unserved.
//@ ensures \result === "unserved"
export function spotUnserved(): string {
  const standing = gateStanding(true, false, false, [{ found: true, text: "gate\n", written: "gate\n" }]);
  return standing.state;
}

// pdd_spot: a current gate without its audit program is missing at the audit program.
//@ ensures \result.state === "missing"
//@ ensures \result.missing === 1
export function spotAuditMissing(): Standing {
  return gateStanding(true, true, false, [{ found: true, text: "gate\n", written: "gate\n" }, { found: false, text: "", written: "audit\n" }]);
}

// pdd_spot: a gate that serves the backend but for which nothing was read is missing at the gate, never current.
//@ ensures \result === "missing"
export function spotNoFilesMissing(): string {
  const standing = gateStanding(true, true, false, []);
  return standing.state;
}

// pdd_spot: a gate that holds other text is stale.
//@ ensures \result === "stale"
export function spotStale(): string {
  const standing = gateStanding(true, true, false, [{ found: true, text: "older gate\n", written: "gate\n" }]);
  return standing.state;
}

// pdd_spot: a lone CR is no line ending, so a gate that has one where the command writes LF is stale.
//@ ensures \result === "stale"
export function spotLoneCrStale(): string {
  const standing = gateStanding(true, true, false, [{ found: true, text: "a\rb", written: "a\nb" }]);
  return standing.state;
}

// pdd_spot: CR CR LF reads as CR LF, since pairs are read from the start, so it equals a written CR LF.
//@ ensures \result === "current"
export function spotCrCrLfCurrent(): string {
  const standing = gateStanding(true, true, false, [{ found: true, text: "a\r\r\nb", written: "a\r\nb" }]);
  return standing.state;
}

// pdd_spot: each CR LF pair becomes one LF, and nothing else changes.
//@ ensures \result === "x\ny\n\rz"
export function spotLineEndings(): string {
  return lineEndingsAside("x\r\ny\r\n\rz");
}

// pdd_spot: a gate serves each backend its serves line names, after a comma and a space.
//@ ensures \result === true
export function spotServesNamed(): boolean {
  return servesBackend("// pdd-kit trust gate for: lemmascript, verus", "verus");
}

// pdd_spot: a name in the serves line is read with what trim takes off around it, a no-break space, a tab and a CR, aside.
//@ ensures \result === true
export function spotServesTrimmed(): boolean {
  return servesBackend("// pdd-kit trust gate for: pulse-c ,\u00a0verus\t\r", "verus");
}

// pdd_spot: the serves line counts on any line of the gate, after a first line such as a shebang.
//@ ensures \result === true
export function spotServesSecondLine(): boolean {
  return servesBackend("#!/usr/bin/env node\n// pdd-kit trust gate for: verus", "verus");
}

// pdd_spot: the serves line's text in the middle of a line isn't a serves line.
//@ ensures \result === false
export function spotServesMidLine(): boolean {
  return servesBackend("x // pdd-kit trust gate for: verus", "verus");
}

// pdd_spot: a gate serves a backend only by its whole name: pulse-csharp isn't pulse-c.
//@ ensures \result === false
export function spotServesWholeName(): boolean {
  return servesBackend("// pdd-kit trust gate for: pulse-csharp", "pulse-c");
}

// pdd_spot: a name on the line after the serves line isn't one the gate serves.
//@ ensures \result === false
export function spotServesOwnLine(): boolean {
  return servesBackend("// pdd-kit trust gate for: lemmascript\nverus", "verus");
}

// pdd_spot: a gate without a serves line that holds trustGateModule, as an earlier pdd-kit wrote it, serves pulse-csharp.
//@ ensures \result === true
export function spotServesEarlier(): boolean {
  return servesBackend("trustGateModule", "pulse-csharp");
}

// pdd_spot: a gate an earlier pdd-kit wrote, without a serves line, doesn't serve Verus.
//@ ensures \result === false
export function spotServesEarlierNotVerus(): boolean {
  return servesBackend("trustGateModule", "verus");
}

// pdd_spot: a trust-check.mjs that opens with Verus's comment and ends with the call, the release quoted, looks like an earlier pdd-kit's.
//@ ensures \result === true
export function spotRetiredQuoted(): boolean {
  return looksRetired("// Verus's trust account of x\nprocess.exitCode = await checkTrust(process.argv.slice(2), import.meta.url, \"1\");\n");
}

// pdd_spot: the release may be an object that opens with its version, whatever follows it on the line.
//@ ensures \result === true
export function spotRetiredObject(): boolean {
  return looksRetired("// Verus's trust account of x\nprocess.exitCode = await checkTrust(process.argv.slice(2), import.meta.url, {\"version\":\"1\",\"sha256\":\"a\"});");
}

// pdd_spot: a file that opens with another comment is the project's own.
//@ ensures \result === false
export function spotRetiredOtherComment(): boolean {
  return looksRetired("// Checks\nx");
}

// pdd_spot: the call an earlier pdd-kit wrote, under another first line, is the project's own.
//@ ensures \result === false
export function spotRetiredOtherFirstLine(): boolean {
  return looksRetired("// Checks\nprocess.exitCode = await checkTrust(process.argv.slice(2), import.meta.url, \"1\");");
}

// pdd_spot: with Verus's comment first, the call counts only on the last line, so a line after it makes the file the project's own.
//@ ensures \result === false
export function spotRetiredCallNotLast(): boolean {
  return looksRetired("// Verus's trust account of x\nprocess.exitCode = await checkTrust(process.argv.slice(2), import.meta.url, \"1\");\nmore");
}

// pdd_spot: an empty quoted release isn't the call an earlier pdd-kit wrote.
//@ ensures \result === false
export function spotRetiredEmptyRelease(): boolean {
  return looksRetired("// Verus's trust account of x\nprocess.exitCode = await checkTrust(process.argv.slice(2), import.meta.url, \"\");");
}

// pdd_spot: a CR inside the release object ends the line for the call's pattern, so the file is the project's own.
//@ ensures \result === false
export function spotRetiredCrInObject(): boolean {
  return looksRetired("// Verus's trust account of x\nprocess.exitCode = await checkTrust(process.argv.slice(2), import.meta.url, {\"version\":\"1\"\r});");
}
