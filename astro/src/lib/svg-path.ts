// Shorter SVG path data for the same drawing: absolute commands (M L H V Q C Z z, numbers to at
// most one decimal, as the chart code writes them) rewritten as relative ones, with no leading
// zeros, no repeated command letters and no separators the parser does not need. The steps are
// worked out in whole tenths, so every point lands exactly where it did. Any other path is
// returned as it is.

const TOKEN = /([MLHVQCZz])|(-?(?:\d+\.?\d*|\.\d+))|[\s,]+|(.)/gy;
const ARITY: Readonly<Record<string, number>> = { M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6, Z: 0 };

type Command = readonly [letter: string, tenths: readonly number[]];

/** The commands with their numbers in tenths, or undefined for a path this does not handle. */
function parse(d: string): readonly Command[] | undefined {
  const out: [string, number[]][] = [];
  TOKEN.lastIndex = 0;
  for (let match = TOKEN.exec(d); match !== null; match = TOKEN.exec(d)) {
    const [, letter, number, other] = match;
    if (other !== undefined) return undefined;
    if (letter !== undefined) out.push([letter === "z" ? "Z" : letter, []]); // z and Z both close
    if (number !== undefined) {
      const tenths = Number(number) * 10;
      const current = out.at(-1);
      if (current === undefined || Math.abs(tenths - Math.round(tenths)) > 1e-6) return undefined;
      current[1].push(Math.round(tenths));
    }
  }
  const valid = out.every(([letter, numbers]) => {
    const arity = ARITY[letter] ?? -1;
    return arity === 0 ? numbers.length === 0 : arity > 0 && numbers.length > 0 && numbers.length % arity === 0;
  });
  return valid && out[0]?.[0] === "M" ? out : undefined;
}

/** Tenths as the shortest number: 5 -> ".5", -15 -> "-1.5", 20 -> "2". */
function format(tenths: number): string {
  return String(tenths / 10).replace(/^(-?)0\./, "$1.");
}

/** Letters and numbers, run together wherever the parser can still tell them apart. */
function join(tokens: readonly string[]): string {
  let out = "";
  let previous = "";
  for (const token of tokens) {
    const isNumber = /^[-.\d]/.test(token);
    const afterNumber = /\d$/.test(previous);
    const clear = token.startsWith("-") || (token.startsWith(".") && previous.includes("."));
    out += isNumber && afterNumber && !clear ? ` ${token}` : token;
    previous = token;
  }
  return out;
}

/** The same path, written as short as it goes. */
export function compactPath(d: string): string {
  const parsed = parse(d);
  if (parsed === undefined) return d;
  const tokens: string[] = [];
  let letter = "";
  let x = 0;
  let y = 0;
  let start: readonly [number, number] = [0, 0];
  const put = (next: string, numbers: readonly number[]): void => {
    // a letter repeats itself (a move never: its numbers run on as lines), and numbers
    // straight after a relative move are relative lines
    const implied = (next === letter && next !== "m" && next !== "z") || (next === "l" && letter === "m");
    if (!implied) tokens.push(next);
    letter = next;
    tokens.push(...numbers.map(format));
  };
  for (const [command, numbers] of parsed) {
    if (command === "Z") {
      put("z", []);
      [x, y] = start;
      continue;
    }
    const arity = ARITY[command] ?? 2;
    for (let i = 0; i < numbers.length; i += arity) {
      const group = numbers.slice(i, i + arity);
      if (command === "H") {
        const nx = group[0] ?? x;
        put("h", [nx - x]);
        x = nx;
        continue;
      }
      if (command === "V") {
        const ny = group[0] ?? y;
        put("v", [ny - y]);
        y = ny;
        continue;
      }
      const isMove = command === "M" && i === 0;
      if (isMove && tokens.length === 0) {
        put("M", group);
        // absolute numbers after an M would be absolute lines: make the next letter show
        letter = "M";
      } else {
        const relative = group.map((value, index) => value - (index % 2 === 0 ? x : y));
        put(isMove ? "m" : command === "M" ? "l" : command.toLowerCase(), relative);
        if (isMove) letter = "m";
      }
      x = group.at(-2) ?? x;
      y = group.at(-1) ?? y;
      if (isMove) start = [x, y];
    }
  }
  const out = join(tokens);
  return out.length < d.length ? out : d;
}
