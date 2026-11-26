/*
 * Custom metrics: a chair's formula over an event's figures. Parsed here by a
 * small recursive-descent parser into a tree, and evaluated by walking it.
 * **Never `eval`, never `new Function`**: the only things a formula can
 * contain are numbers, the variables below, + − × ÷, and parentheses.
 * Pure; `npm run check:formula` covers it.
 */

export const VARIABLES = {
  invites: "Headcount submitted",
  submissions: "Rows submitted",
  approved: "Approved headcount",
  girls: "Approved girls",
  guys: "Approved guys",
  paid: "Paid headcount",
  attended: "At the door: the scanner's check-ins, or the hand count",
  door_girls: "Door girls, counted by hand",
  door_guys: "Door guys, counted by hand",
  sorority_girls: "Sorority girls let in free",
  free_entries: "Free entries under a promo",
  unpaid_guests: "Submitted, not paid",
  unpaid_value: "Owed by unpaid submissions",
  submitted_revenue: "Revenue as submitted",
  revenue: "Confirmed revenue",
  walk_in_revenue: "Walk-in revenue",
  expenses: "Total expenses",
  floors: "Floors, 1 or 2",
} as const;
export type Variable = keyof typeof VARIABLES;

type Node =
  | { kind: "num"; value: number }
  | { kind: "var"; name: Variable }
  | { kind: "neg"; arg: Node }
  | { kind: "bin"; op: "+" | "-" | "*" | "/"; left: Node; right: Node };

type Token = { kind: "num"; value: number } | { kind: "id"; name: string } | { kind: "op"; op: string };

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    if (/\s/.test(c)) {
      i++;
    } else if (/[0-9.]/.test(c)) {
      const match = source.slice(i).match(/^\d*\.?\d+/);
      if (!match) throw new Error(`“${c}” is not a number.`);
      tokens.push({ kind: "num", value: Number(match[0]) });
      i += match[0].length;
    } else if (/[a-z_]/i.test(c)) {
      const match = source.slice(i).match(/^[a-z_][a-z0-9_]*/i)!;
      tokens.push({ kind: "id", name: match[0].toLowerCase() });
      i += match[0].length;
    } else if ("+-*/()×÷−".includes(c)) {
      tokens.push({ kind: "op", op: c === "×" ? "*" : c === "÷" ? "/" : c === "−" ? "-" : c });
      i++;
    } else {
      throw new Error(`“${c}” is not allowed. Use numbers, variables, + − × ÷ and brackets.`);
    }
  }
  return tokens;
}

/** expression := term (("+" | "-") term)* ; term := factor (("*" | "/") factor)* ; factor := number | variable | "(" expression ")" | "-" factor */
function parse(tokens: Token[]): Node {
  let at = 0;
  const peek = () => tokens[at];
  const isOp = (op: string) => peek()?.kind === "op" && (peek() as { op: string }).op === op;

  function factor(): Node {
    const token = peek();
    if (!token) throw new Error("The formula ends too soon.");
    if (isOp("-")) {
      at++;
      return { kind: "neg", arg: factor() };
    }
    if (isOp("(")) {
      at++;
      const inner = expression();
      if (!isOp(")")) throw new Error("A bracket is not closed.");
      at++;
      return inner;
    }
    if (token.kind === "num") {
      at++;
      return { kind: "num", value: token.value };
    }
    if (token.kind === "id") {
      at++;
      if (!Object.hasOwn(VARIABLES, token.name)) throw new Error(`“${token.name}” is not a variable. Use one from the list.`);
      return { kind: "var", name: token.name as Variable };
    }
    throw new Error(`“${token.op}” is out of place.`);
  }
  function term(): Node {
    let left = factor();
    while (isOp("*") || isOp("/")) {
      const op = (tokens[at++] as { op: "*" | "/" }).op;
      left = { kind: "bin", op, left, right: factor() };
    }
    return left;
  }
  function expression(): Node {
    let left = term();
    while (isOp("+") || isOp("-")) {
      const op = (tokens[at++] as { op: "+" | "-" }).op;
      left = { kind: "bin", op, left, right: term() };
    }
    return left;
  }

  const tree = expression();
  if (at < tokens.length) {
    const extra = tokens[at];
    throw new Error(`Unexpected “${extra.kind === "num" ? extra.value : extra.kind === "id" ? extra.name : extra.op}”.`);
  }
  return tree;
}

function variablesOf(node: Node, into = new Set<Variable>()): Set<Variable> {
  if (node.kind === "var") into.add(node.name);
  if (node.kind === "neg") variablesOf(node.arg, into);
  if (node.kind === "bin") {
    variablesOf(node.left, into);
    variablesOf(node.right, into);
  }
  return into;
}

export type Compiled = { ok: true; tree: Node; variables: Variable[] } | { ok: false; reason: string };

export function compile(source: string): Compiled {
  if (!source.trim()) return { ok: false, reason: "Write a formula." };
  if (source.length > 300) return { ok: false, reason: "Keep a formula under 300 characters." };
  try {
    const tree = parse(tokenize(source));
    return { ok: true, tree, variables: [...variablesOf(tree)] };
  } catch (error) {
    return { ok: false, reason: (error as Error).message };
  }
}

export type Input = { value: number | null; flagged: boolean; reason?: string };
export type Result = { value: number | null; flagged: boolean; reason: string | null };

/**
 * A missing input or a division by zero is a dash with its reason, never a
 * number. A flagged input flags the result, as for any derived ratio.
 */
export function evaluate(tree: Node, inputs: Partial<Record<Variable, Input>>): Result {
  let flagged = false;
  function walk(node: Node): number {
    switch (node.kind) {
      case "num":
        return node.value;
      case "var": {
        const input = inputs[node.name];
        if (!input || input.value === null) throw new Missing(input?.reason ?? `No figure for ${node.name}.`);
        flagged ||= input.flagged;
        return input.value;
      }
      case "neg":
        return -walk(node.arg);
      case "bin": {
        const left = walk(node.left);
        const right = walk(node.right);
        if (node.op === "/" && right === 0) throw new Missing("Division by zero.");
        return node.op === "+" ? left + right : node.op === "-" ? left - right : node.op === "*" ? left * right : left / right;
      }
    }
  }
  try {
    const value = walk(tree);
    return { value: Number.isFinite(value) ? value : null, flagged, reason: Number.isFinite(value) ? null : "Not a finite number." };
  } catch (error) {
    if (error instanceof Missing) return { value: null, flagged, reason: error.message };
    throw error;
  }
}

class Missing extends Error {}

export const FORMATS = ["NUMBER", "PERCENT", "CURRENCY"] as const;
export type Format = (typeof FORMATS)[number];

export function formatResult(result: Result, format: Format) {
  if (result.value === null) return "—";
  if (format === "PERCENT") return `${(result.value * 100).toFixed(1).replace(/\.0$/, "")}%`;
  if (format === "CURRENCY") return `$${result.value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return Math.abs(result.value) >= 100 ? Math.round(result.value).toLocaleString("en-US") : String(Math.round(result.value * 100) / 100);
}

/**
 * A term total: the formula over the term's summed inputs — never an average
 * of per-event results, so a ratio comes out right — across the events where
 * every input it uses is present and unflagged, so numerator and denominator
 * cover the same events. The basis is returned with it.
 */
export function termTotal(tree: Node, variables: Variable[], events: { name: string; inputs: Partial<Record<Variable, Input>> }[]) {
  const usable = events.filter((event) => variables.every((name) => event.inputs[name]?.value !== null && event.inputs[name]?.value !== undefined && !event.inputs[name]?.flagged));
  const summed: Partial<Record<Variable, Input>> = {};
  for (const name of variables) {
    // Floors is a property, not an amount: its "sum" over a term is meaningless.
    if (name === "floors") return { result: { value: null, flagged: false, reason: "Floors does not sum across events." } as Result, events: [] as string[] };
    summed[name] = { value: usable.reduce((sum, event) => sum + event.inputs[name]!.value!, 0), flagged: false };
  }
  if (usable.length === 0) return { result: { value: null, flagged: false, reason: "No event has every input clean." } as Result, events: [] };
  return { result: evaluate(tree, summed), events: usable.map((event) => event.name) };
}
