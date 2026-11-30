import test from "node:test";
import assert from "node:assert/strict";
import { translate, lessons } from "./public/translate.mjs";
import { readFile } from "node:fs/promises";

test("every lesson matches its checked Lean artifact", async () => {
  const receipts = JSON.parse(
    await readFile(new URL("./public/examples.json", import.meta.url)),
  );
  for (const lesson of lessons) {
    const r = translate(lesson.text);
    const receipt = receipts.find((x) => x.source === lesson.text);
    assert.equal(r.complete, true, lesson.name);
    assert.equal(r.code, receipt.code);
    for (const row of r.rows) {
      assert.equal(
        lesson.text.slice(row.start, row.start + row.source.length),
        row.source,
      );
      if (row.body) assert.match(receipt.goals[row.index], /⊢/);
    }
  }
});
test("unknown and partial input never appears complete", () => {
  for (const s of [
    "",
    "2(",
    "Let x be an integer. Show that x is even.",
    "La théorie des ensembles.",
    lessons[0].text + "\nQ?",
  ]) {
    assert.equal(translate(s).complete, false);
  }
});
test("edits and mathematical notation change the actual proof", () => {
  assert.equal(
    translate("2(x + 1)").code,
    "#check fun (x : Int) => 2 * (x + 1)",
  );
  const r = translate("Let t ∈ ℤ. Show that t² = tt. Thus t² = t*t.");
  assert.equal(r.complete, true);
  assert.match(r.code, /t \^ 2 = t \* t/);
  const changed = translate(
    lessons[0].text.replace("Choose r + s", "Choose r - s"),
  );
  assert.match(changed.code, /refine ⟨r - s/);
});

test("typed quantifiers preserve domains, scope and open goals", () => {
  for (const text of [
    "For all x - where x is a rational number; there exist q,m (both natural numbers) such that x = q/m.",
    "∀ x : ℚ, ∃ q m : ℕ, x = q / m.",
  ]) {
    const r = translate(text);
    assert.match(r.code, /∀ x : Rat, ∃ q m : Nat, x = q \/ m/);
    assert.equal(r.complete, false);
    assert.ok(r.rows.every((row) => !row.issue));
  }
});
