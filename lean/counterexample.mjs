// Search only flat integer/natural contexts that we can reproduce in full.
// Lean evaluates each concrete assignment with the same arithmetic as the proof.
export function counterexampleQuery(context, line) {
  if (!context || !line) return null;
  const claim = line.trim().match(/^have \w+ : (.+?) := by \w+$/)?.[1];
  const operands = claim?.match(/^(.+?) (≤|≥|<|>|=|≠) (.+)$/);
  if (!operands) return null;
  const variables = new Map(),
    premises = [];
  for (const entry of context.split("\n")) {
    if (entry.startsWith("⊢ ")) break;
    const field = entry.match(/^([\w₀-₉' ]+) : (.+)$/);
    if (!field) return null;
    if (field[2] === "Int" || field[2] === "Nat") {
      for (const name of field[1].split(" ")) variables.set(name, field[2]);
    } else premises.push(field[2]);
  }
  if (variables.size > 3) return null;
  const safe = (s) =>
    /^[a-zA-Z0-9_+'*()^ <>≤≥≠=/\-]+$/.test(s) &&
    (s.match(/[a-zA-Z_][\w']*/g) || []).every((n) => variables.has(n)) &&
    !s.includes("--") &&
    !s.includes("/-") &&
    !s.includes("-/");
  if (![claim, ...premises].every(safe)) return null;
  const condition = [
    ...premises.map((p) => "(" + p + ")"),
    "¬ (" + claim + ")",
  ].join(" ∧ ");
  const assignments = [...variables.keys()]
    .map((n) => n + " = {" + n + "}")
    .join(", ");
  const reading =
    (assignments ? assignments + " gives " : "") +
    "{" +
    operands[1] +
    "} " +
    operands[2] +
    " {" +
    operands[3] +
    "}";
  let search = "if " + condition + ' then some s!"' + reading + '" else none';
  for (const [name, type] of [...variables.entries()].reverse()) {
    const values = type === "Int" ? "0, 1, -1, 2, -2, 3, -3" : "0, 1, 2, 3";
    search =
      "([" +
      values +
      "] : List " +
      type +
      ").findSome? (fun " +
      name +
      " => " +
      search +
      ")";
  }
  return "#eval IO.println ((" + search + ').getD "")';
}
