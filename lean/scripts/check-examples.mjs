// Refresh the static edition's receipts from an actual running local checker.
import { lessons, translate } from "../public/translate.mjs";
import { writeFile } from "node:fs/promises";
const base = "http://127.0.0.1:" + (process.env.PORT || 4371);
const { lean } = await fetch(base + "/status").then((r) => r.json());
const receipts = [];
for (const lesson of lessons) {
  const source = lesson.text;
  const reply = await fetch(base + "/check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source }),
  });
  const data = await reply.json();
  if (data.state !== "verified")
    throw Error(lesson.name + " failed: " + JSON.stringify(data));
  receipts.push({
    source,
    code: translate(source).code,
    goals: data.goals,
    lean,
  });
}
await writeFile(
  new URL("../public/examples.json", import.meta.url),
  JSON.stringify(receipts, null, 2) + "\n",
);
console.log("Checked " + receipts.length + " lessons with Lean " + lean);
