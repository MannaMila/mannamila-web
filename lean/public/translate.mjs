// The same parser runs in the browser and on the checker. Only parsed notation
// and generated tactics reach Lean. Every nonempty source line keeps its origin.
export const lessons = [
  {
    name: "The sum of two even integers",
    topic: "Number theory",
    text: `Let a and b be even integers.
Show that a + b is even.
Write a = 2r.
Write b = 2s.
Choose r + s as the witness.
Then a + b = 2(r + s) by substitution.`,
  },
  {
    name: "The square of an odd integer",
    topic: "Number theory",
    text: `Let n be an odd integer.
Show that n² is odd.
Write n = 2k + 1.
Choose 2k² + 2k as the witness.
Thus n² = 2(2k² + 2k) + 1 by algebra.`,
  },
  {
    name: "A chain of implications",
    topic: "Logic",
    text: `Let P, Q and R be propositions.
Assume P → Q.
Assume Q → R.
Assume P.
Show that R.
Hence Q by modus ponens.
Thus R by modus ponens.`,
  },
  {
    name: "Transitivity of order",
    topic: "Inequalities",
    text: `Let x, y and z be integers.
Suppose x < y.
Suppose y ≤ z.
Show that x < z.
Therefore x < z by transitivity.`,
  },
  {
    name: "Commuting a sum",
    topic: "Algebra",
    text: `Let x and y be natural numbers.
Prove x + y + 1 = y + x + 1.
Thus x + y + 1 = y + x + 1 by algebra.`,
  },
  {
    name: "A rational witness",
    topic: "Quantifiers",
    text: `For every rational number x, there exists y ∈ ℚ such that y = x + 1.
Choose x + 1 as the witness.
Thus x + 1 = x + 1 by reflexivity.`,
  },
  {
    name: "Expanding a binomial",
    topic: "Algebra",
    text: `For any integers x and y, (x + y)² = x² + 2xy + y².

Proof. (x + y)² = (x + y)(x + y) = x² + xy + yx + y² = x² + 2xy + y².`,
  },
];

function clean(s) {
  return s
    .trim()
    .replace(/[.;。]$/, "")
    .replace(/\\\(|\\\)|\$/g, "")
    .replace(/\\(cdot|times)\b|[·×]/g, "*")
    .replace(/[−–]/g, "-")
    .replace(/\\(?:leq?|leqslant)\b|<=/g, "≤")
    .replace(/\\geq?\b|>=/g, "≥")
    .replace(/\\(?:to|implies|rightarrow)\b|->|⇒/g, "→")
    .replace(/\\land\b|\s+and\s+(?=[A-Z]\b)/g, " ∧ ")
    .replace(/\\lor\b/g, "∨")
    .replace(/\\forall\b/g, "∀")
    .replace(/\\exists\b/g, "∃")
    .replace(/\\in\b/g, "∈")
    .replace(/!=|\\ne(?:q)?\b/g, "≠")
    .replace(/\\mathbb\{Q\}/g, "ℚ")
    .replace(/\\mathbb\{Z\}/g, "ℤ")
    .replace(/\\mathbb\{N\}/g, "ℕ")
    .replace(/\^\{(\d+)\}/g, "^$1")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/\s+/g, " ")
    .trim();
}
const priority = {
  "→": 1,
  "∨": 2,
  "∧": 3,
  "≠": 4,
  "=": 4,
  "<": 4,
  ">": 4,
  "≤": 4,
  "≥": 4,
  "+": 5,
  "-": 5,
  "*": 6,
  "/": 6,
  "%": 6,
  "^": 8,
};
function expression(s, names) {
  const words = s.match(/[A-Za-z][A-Za-z0-9_']*|\d+|[^\s]/g) || [];
  // Adjacent single-letter variables denote a product unless the full name was declared.
  const tokens = words.flatMap((w) =>
    !names.has(w) &&
    /^[A-Za-z]{2,}$/.test(w) &&
    [...w].every((c) => names.has(c))
      ? [...w]
      : [w],
  );
  let i = 0;
  function parse(minimum) {
    const token = tokens[i++];
    let left;
    if (token === "(") {
      left = "(" + parse(1) + ")";
      if (tokens[i++] !== ")") throw Error("Close the parentheses.");
    } else if (token === "-" || token === "¬")
      left = token + parse(token === "-" ? 7 : 4);
    else if (token && (/^\d+$/.test(token) || names.has(token))) left = token;
    else
      throw Error(
        token
          ? "Unknown symbol “" +
              token +
              "”. Introduce variables with Let or Write."
          : "Continue the expression.",
      );
    while (i < tokens.length) {
      let op = tokens[i],
        implicit = op === "(" || names.has(op);
      if (implicit) op = "*";
      const p = priority[op];
      if (!p || p < minimum) break;
      if (!implicit) i++;
      left += " " + op + " " + parse(p + (["^", "→"].includes(op) ? 0 : 1));
    }
    return left;
  }
  const result = parse(1);
  if (i !== tokens.length) throw Error("Unexpected “" + tokens[i] + "”.");
  return result;
}
const id = /^[a-zA-Z][a-zA-Z0-9_']*$/;
const domainPattern =
  /^(?:(?:an?|the|both|each|arbitrary|any)\s+)*(?:an?\s+)?(rational(?: numbers?)?|integers?|natural(?: numbers?)?|propositions?|Rat|Int|Nat|Prop|ℕ|ℤ|ℚ)$/i;
function domain(s) {
  const match = s.trim().match(domainPattern);
  if (!match) return null;
  if (/^(rational|Rat|ℚ)/i.test(match[1])) return "Rat";
  if (/^(natural|Nat|ℕ)/i.test(match[1])) return "Nat";
  if (/^(proposition|Prop)/i.test(match[1])) return "Prop";
  return "Int";
}
function boundVariables(text) {
  const words = text
    .trim()
    .replace(
      /\s*(?:[-–—]\s*)?where\s+([\w]+)\s+(?:is|are)\s+/i,
      " where $1 : ",
    );
  let names, type;
  const where = words.match(/^([\w]+)\s+where\s+([\w]+) : (.*)$/i);
  if (where && where[1] === where[2]) {
    names = where[1];
    type = domain(where[3]);
  }
  const typed = words.match(/^(.+?)\s*(?:∈|:|\()\s*(.+?)\)?$/);
  if (!type && typed) {
    names = typed[1];
    type = domain(typed[2]);
  }
  if (!type) {
    for (const m of [...words.matchAll(/\s+/g)].reverse()) {
      const t = domain(words.slice(0, m.index));
      if (t) {
        type = t;
        names = words.slice(m.index).trim();
        break;
      }
    }
  }
  if (!type) return null;
  const vars = names.split(/\s*(?:,|\band\b|\s+)\s*/).filter(Boolean);
  if (!vars.length || vars.some((v) => !id.test(v))) return null;
  return { vars, type };
}
// Find the delimiter after a complete typed binder ("q, m : Nat" contains a comma).
function quantifier(s) {
  const prefix = s.match(
    /^(∀|∃|for (?:all|any|every|each)\b|there exists?\b)\s*/i,
  );
  if (!prefix) return null;
  const rest = s.slice(prefix[0].length);
  for (const m of rest.matchAll(/[,;]|\s+such that\s+/gi)) {
    const binder = boundVariables(rest.slice(0, m.index));
    if (binder)
      return {
        ...binder,
        kind: /^(∃|there)/i.test(prefix[1]) ? "∃" : "∀",
        rest: rest.slice(m.index + m[0].length).trim(),
      };
  }
  throw Error(
    "Give the bound variables a domain, then a comma and a proposition.",
  );
}

function formulaInput(s) {
  if (!/^[a-zA-Z0-9_()+\-*/%^=<>≤≥≠∧∨→¬\s]+$/.test(s)) return null;
  const words = s.match(/[A-Za-z][A-Za-z0-9_]*/g) || [];
  if (words.some((w) => !/^([a-zA-Z][0-9]*|[a-z]{2})$/.test(w))) return null;
  const logic = /[∧∨→¬]/.test(s);
  const variables = new Set(
    words.flatMap((w) =>
      w.length === 2 && /^[a-z]{2}$/.test(w) ? [...w] : [w],
    ),
  );
  return {
    variables,
    type: logic ? "Prop" : "Int",
    relation: /[=<>≤≥≠∧∨→¬]/.test(s),
  };
}
export function translate(source) {
  const rows = [],
    names = new Set(),
    facts = [],
    parity = new Map();
  let goal = "",
    haveBody = false,
    proofIndex = 0;
  function proposition(s, scope = names) {
    const q = quantifier(s);
    if (q) {
      const nested = new Set(scope);
      q.vars.forEach((v) => nested.add(v));
      return (
        q.kind +
        " " +
        q.vars.join(" ") +
        " : " +
        q.type +
        ", " +
        proposition(q.rest, nested)
      );
    }
    const m = s.match(/^(.+?) is (even|odd)$/i);
    if (!m) return expression(s, scope);
    const value = expression(m[1], scope);
    let k = "k";
    while (scope.has(k)) k += "₀";
    return (
      "∃ " +
      k +
      ", " +
      value +
      " = 2 * " +
      k +
      (m[2].toLowerCase() === "odd" ? " + 1" : "")
    );
  }
  function addName(n) {
    if (
      !id.test(n) ||
      names.has(n) ||
      /^(by|fun|let|in|theorem|example|do|if|then|else|match|with|import|where|end|have|show|exact|Prop|Nat|Int)$/.test(
        n,
      )
    )
      throw Error("Choose a fresh variable name for “" + n + "”.");
    names.add(n);
  }
  function assumption(statement, row) {
    const prop = proposition(statement);
    const h =
      facts.length < 9
        ? "h" + "₁₂₃₄₅₆₇₈₉"[facts.length]
        : "hypothesis" + facts.length;
    facts.push(h);
    row.code.push("    (" + h + " : " + prop + ")");
    const m = statement.match(/^(\w+) is (even|odd)$/i);
    if (m) parity.set(m[1], { h, odd: m[2].toLowerCase() === "odd" });
  }
  for (const match of source.matchAll(
    /[^\s](?:.*?)(?:[.](?=\s|$)|(?=\r?$))/gm,
  )) {
    const raw = match[0],
      start = match.index;
    const row = {
      index: rows.length,
      start,
      source: raw,
      code: [],
      title: "",
      note: "",
      body: false,
    };
    let sentence = raw.replace(/^(?:theorem|proposition|proof)\s*:\s*/i, "");
    if (/^(proof|qed|q\.e\.d)[.:]?$/i.test(sentence) || sentence === "□")
      continue;
    rows.push(row);
    let conclusion = "";
    const conditional = sentence.match(
      /^if (.+?) (?:are|is) ((?:(?:an?|the) )?(?:(?:even|odd) )?(?:integers?|natural numbers?)),\s*(?:then )?(.+)$/i,
    );
    if (conditional) {
      sentence = "Let " + conditional[1] + " be " + conditional[2];
      conclusion = clean(conditional[3]);
    }
    const line = /^let\b/i.test(sentence.trim())
      ? clean(sentence.replace(/\band\b/gi, ","))
      : clean(sentence);
    let m;
    try {
      const quantified =
        !goal &&
        /^(?:∀|∃|for (?:all|every|each|any)\b|there exists?\b)/i.test(line);
      const bare =
        !names.size && !goal && rows.length === 1 && formulaInput(line);
      if (quantified) {
        goal = proposition(line);
        row.code.push("    : " + goal + " := by");
        let head = quantifier(line);
        while (head?.kind === "∀") {
          head.vars.forEach(addName);
          row.code.push("  intro " + head.vars.join(" "));
          head = quantifier(head.rest);
        }
        row.title = "Bind the quantified variables";
        row.note =
          "∀ means “for every” and ∃ means “there exists”. The type after each colon sets the domain. intro brings a universally quantified variable into the proof.";
      } else if (bare) {
        for (const v of bare.variables) addName(v);
        const binder = names.size
          ? "(" + [...names].join(" ") + " : " + bare.type + ")"
          : "";
        const term = expression(line, names);
        row.title = "Read the notation";
        row.note = binder
          ? "Undeclared variables here are interpreted as " +
            bare.type +
            ". Add an explicit Let sentence to change their type."
          : "Lean reads this as a numerical expression.";
        if (bare.relation) {
          if (binder) row.code.push("    " + binder);
          goal = term;
          row.code.push("    : " + goal + " := by");
        } else if (source.trim() === raw) {
          const code =
            "#check " + (binder ? "fun " + binder + " => " : "") + term;
          row.code = [code];
          return {
            rows,
            code,
            complete: false,
            traced: "",
            traceMap: {},
            locations: {},
            fragment: true,
          };
        } else throw Error("State a goal using an equation or a proposition.");
      } else if (
        (m = line.match(
          /^let (.+?) (?:be |∈ |: )?(?:(?:an?|the) )?(?:arbitrary )?(?:(even|odd) )?(integers?|natural numbers?|naturals?|rational(?: numbers?)?|propositions?|ℤ|ℕ|ℚ)$/i,
        ))
      ) {
        if (goal) throw Error("Place variable declarations before the goal.");
        const type = domain(m[3]) || "Nat";
        const vars = m[1].split(/\s*,\s*/).filter(Boolean);
        vars.forEach(addName);
        row.code.push("    (" + vars.join(" ") + " : " + type + ")");
        if (m[2])
          vars.forEach((v) => assumption(v + " is " + m[2].toLowerCase(), row));
        row.title = "Introduce the variables";
        row.note =
          "A binder gives each variable a type. " +
          (m[2]
            ? "Each parity assumption supplies a witness k and an equation describing the number."
            : "These variables are available throughout the theorem.");
        if (conclusion) {
          goal = proposition(conclusion);
          row.code.push("    : " + goal + " := by");
          row.title = "Translate the theorem statement";
          row.note += " The expression after the final colon is the goal.";
        }
      } else if (
        (m = line.match(/^(?:suppose|assume|given)(?: that)? (.+)$/i))
      ) {
        if (goal) throw Error("Place assumptions before the goal.");
        assumption(m[1], row);
        row.title = "Name a hypothesis";
        row.note =
          "A named hypothesis is evidence you can refer to later in the proof.";
      } else if (
        (m = line.match(/^(?:show|prove|goal)(?: that)?[ :]+(.+)$/i))
      ) {
        if (goal)
          throw Error(
            "This worksheet has one goal. Start a new draft for another theorem.",
          );
        goal = proposition(m[1]);
        row.code.push("    : " + goal + " := by");
        row.title = "State the goal";
        row.note =
          "The colon introduces the proposition to prove. “by” opens a sequence of tactics for constructing its proof.";
      } else {
        if (!goal)
          throw Error(
            "Introduce the statement with “Let”, “Assume”, or “Show that”.",
          );
        row.body = true;
        if (
          (m = line.match(
            /^write (\w+)\s*=\s*2\s*\*?\s*([a-zA-Z][\w']*)(\s*\+\s*1)?$/i,
          ))
        ) {
          const info = parity.get(m[1]);
          if (!info || info.odd !== Boolean(m[3]))
            throw Error(
              "Write a factorization that matches a stated parity hypothesis.",
            );
          addName(m[2]);
          row.code.push(
            "  obtain ⟨" + m[2] + ", eq_" + m[2] + "⟩ := " + info.h,
          );
          row.title = "Unpack the witness";
          row.note =
            "obtain opens the existential hypothesis. The pair names its witness and the equation that comes with it.";
        } else if (
          (m = line.match(
            /^(?:choose|take|use) (.+?)(?: as (?:the |a )?witness)?$/i,
          ))
        ) {
          row.code.push("  refine ⟨" + expression(m[1], names) + ", ?_⟩");
          row.title = "Supply a witness";
          row.note =
            "The first slot of ⟨…, …⟩ supplies a value. The hole ?_ asks Lean to turn the remaining obligation into the next goal.";
        } else {
          const claim = line.replace(
            /^(?:then|thus|hence|therefore|so|since|have|we get|it follows that)[ ,]+/i,
            "",
          );
          const parts = claim.split(/\s+by\s+/i);
          if (parts.length > 2) throw Error("Use one justification per step.");
          const reason = (parts[1] || "deduction").toLowerCase();
          const tactics = {
            algebra: "grind",
            substitution: "grind",
            transitivity: "omega",
            arithmetic: "omega",
            "modus ponens": "solve_by_elim",
            assumption: "assumption",
            reflexivity: "rfl",
            deduction: "grind",
          };
          if (!Object.hasOwn(tactics, reason))
            throw Error(
              "Unknown justification. Try “by algebra”, “by arithmetic”, or “by assumption”.",
            );
          const chain = parts[0].split("=");
          const name = "step" + ++proofIndex;
          if (chain.length > 2) {
            const terms = chain.map((term) => expression(term.trim(), names));
            row.code.push(
              "  have " +
                name +
                " : " +
                terms[0] +
                " = " +
                terms.at(-1) +
                " := calc",
            );
            for (let i = 1; i < terms.length; i++)
              row.code.push(
                "    " +
                  (i === 1 ? terms[0] : "_") +
                  " = " +
                  terms[i] +
                  " := by " +
                  tactics[reason],
              );
            row.title = "Chain the equalities";
            row.note =
              "calc preserves each intermediate expression. An underscore repeats the previous right-hand side. Lean checks every equality in order.";
          } else {
            const prop = proposition(parts[0]);
            row.code.push(
              "  have " + name + " : " + prop + " := by " + tactics[reason],
            );
            row.title = "Justify the claim";
            row.note =
              "have adds this claim to the context once " +
              tactics[reason] +
              " proves it. Lean checks the claim using the preceding hypotheses.";
          }
          // Only the last mathematical claim will be offered to the current goal.
          row.fact = name;
        }
        haveBody = true;
      }
    } catch (e) {
      row.issue = e.message;
      row.title = "Untranslated line";
      row.note = e.message;
      row.code = ["-- " + e.message.replace(/[\r\n]/g, " ")];
    }
  }
  const last = rows.at(-1);
  if (last?.fact) {
    last.code.push("  exact " + last.fact);
    last.note += " exact submits that claim as the final proof.";
  }
  const complete = Boolean(goal && haveBody && rows.every((r) => !r.issue));
  const lines = ["theorem notebook_proof"],
    lineMap = [null],
    traceMap = {};
  function push(s, r) {
    lines.push(s);
    lineMap.push(r?.index ?? null);
  }
  for (const r of rows) for (const s of r.code) push(s, r);
  if (!goal) push("    -- Add a goal with “Show that …”.");
  else if (!haveBody) push("  -- Add the first proof step.");
  const traced = [],
    locations = {};
  for (let i = 0; i < lines.length; i++) {
    const r = rows[lineMap[i]];
    if (r?.body && (i === 0 || lineMap[i - 1] !== r.index)) {
      traced.push("  trace_state");
      traceMap[traced.length] = r.index;
    }
    traced.push(lines[i]);
    locations[traced.length] = { row: lineMap[i], line: i + 1 };
  }
  return {
    rows,
    code: lines.join("\n"),
    complete,
    traced: traced.join("\n"),
    traceMap,
    locations,
  };
}
