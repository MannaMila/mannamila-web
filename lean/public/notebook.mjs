// The setup is shared by the collection. Look only at the theorem body when
// explaining which parts of the shared environment a particular example uses.
export function explainSetup(line, proof) {
  if (!line.trim()) return null;
  const body = proof.rows.flatMap((row) => row.code).join("\n");
  switch (line) {
    case "import Mathlib": {
      const examples = [
        [
          "Nat.exists_prime_and_dvd",
          "Euclid’s proof uses Nat.exists_prime_and_dvd to choose a prime factor of n! + 1.",
        ],
        [
          "Fintype.card_le_of_injective",
          "The pigeonhole proof uses Fintype.card_le_of_injective to compare the sizes of two finite types.",
        ],
        [
          "sum_range_succ",
          "Here sum_range_succ rewrites a finite sum as the previous partial sum plus its last term.",
        ],
        [
          "Real.sq_sqrt",
          "Here Real.sq_sqrt turns the square of a nonnegative number’s square root back into that number.",
        ],
        [
          "linear_combination",
          "Here linear_combination multiplies or adds known equations to establish a new one.",
        ],
        [
          "ring",
          "Here the ring tactic establishes a polynomial identity by expanding both sides into the same normal form.",
        ],
        [
          "linarith",
          "Here the linarith tactic combines linear equalities and inequalities to close a goal.",
        ],
        [
          "tauto",
          "Here tauto checks the propositional reasoning once the set membership conditions have been exposed.",
        ],
      ];
      const example = examples.find(([token]) => body.includes(token));
      return [
        "Mathlib is Lean’s community mathematics library. This command loads its definitions, proved theorems, notation, and tactics for the rest of the file.",
        example?.[1] ??
          "The collection uses a common import so each theorem can be copied into its own Lean file with the same mathematical tools available.",
      ];
    }
    case "open Finset":
      return [
        "Finset is the namespace for finite sets. Opening it lets you write a short name such as range instead of Finset.range.",
        /\brange\b/.test(body)
          ? "In this proof, range n is the finite set of natural numbers from 0 up to, but excluding, n. It tells Lean exactly which indices to sum over."
          : "This line is shared with the summation proofs in the notebook. This theorem does not use the short name range.",
      ];
    case "open scoped BigOperators":
      return [
        "In Lean, open scoped activates declarations registered in a named scope. BigOperators is associated with notation for combining a whole family of terms, such as a sum (∑) or product (∏).",
        body.includes("∑")
          ? "Here ∑ i ∈ range n means to add the expression after the comma once for each i in that finite set. In the notebook’s Mathlib version this basic sum syntax is already available after import."
          : "The notebook keeps this line in its shared setup. This theorem contains no finite sum or product written with those symbols.",
      ];
    case "namespace ProofNotebook": {
      const name = body.match(/\btheorem\s+(\w+)/)?.[1];
      return [
        "A namespace groups related declarations under a common prefix.",
        name
          ? "This theorem’s full name is ProofNotebook." +
            name +
            ". Other Lean files can refer to that name after importing its module."
          : "Declarations in this section receive the prefix ProofNotebook.",
      ];
    }
    case "end ProofNotebook":
      return [
        "This closes the namespace opened above the theorem. The theorem keeps its full name beginning with ProofNotebook; subsequent declarations are outside this section.",
      ];
    default:
      return null;
  }
}

// A compass-and-straightedge construction: a square on each side of a right
// triangle. The projection is drawn once in the studio's teal, gold and copper.
export function drawConstruction(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(2, 2);
  const a = [136, 96],
    b = [196, 69],
    c = [152.2, 132];
  function path(points, stroke, fill, closed = true) {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (closed) ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
  ctx.setLineDash([2, 4]);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(a[0], a[1], 77, 0, Math.PI * 2);
  ctx.strokeStyle = "#90aaa3";
  ctx.stroke();
  path(
    [
      [22, 148],
      [307, 19],
    ],
    "#8caca7",
    null,
    false,
  );
  ctx.setLineDash([]);
  function square(p, q, edge, face) {
    const dx = q[0] - p[0],
      dy = q[1] - p[1];
    const r = [q[0] + dy, q[1] - dx],
      s = [p[0] + dy, p[1] - dx];
    path([p, q, r, s], edge, face);
    path([p, r], edge, null, false);
  }
  ctx.lineWidth = 1;
  square(a, b, "#aa834c", "rgba(217,184,111,.28)");
  square(b, c, "#45998c", "rgba(84,214,198,.25)");
  square(c, a, "#b47252", "rgba(200,119,82,.18)");
  path([a, b, c], "#33665f", "#f4f5f0");
  path(
    [
      [142, 93.3],
      [144.7, 99.3],
      [138.7, 102],
    ],
    "#33665f",
    null,
    false,
  );
  for (const [x, y] of [a, b, c]) {
    ctx.beginPath();
    ctx.arc(x, y, 2.3, 0, 2 * Math.PI);
    ctx.fillStyle = "#246259";
    ctx.fill();
  }
}
