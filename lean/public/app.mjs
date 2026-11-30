import { drawConstruction, explainSetup } from "./notebook.mjs";
import { setupCollection, proofModel } from "./collection.mjs";
import { lessons, translate } from "./translate.mjs";
const $ = (id) => document.getElementById(id);
const source = $("source"),
  select = $("lesson"),
  canvas = $("pad"),
  ctx = canvas.getContext("2d");
let model,
  selected = 0,
  revision = 0,
  checking = false,
  timer,
  goals = {},
  diagnostic = "",
  active = "0";
let examples = [],
  services = null,
  readerTimer,
  readerBusy = false,
  badRow = null,
  proposed = "";
const localEdition = document.documentElement.dataset.edition === "local";
source.readOnly = !localEdition;
drawConstruction($("construction"));
$("skip").onclick = (event) => {
  event.preventDefault();
  $("notebook").focus();
};
const paneButtons = document.querySelectorAll(".mobile-panes button");
for (const button of paneButtons) {
  button.onclick = () => {
    document.querySelector(".spread").dataset.mobilePane = button.dataset.pane;
    for (const tab of paneButtons)
      tab.setAttribute("aria-pressed", String(tab === button));
  };
}

const navToggle = $("nav-toggle");
function toggleNav(open) {
  navToggle.setAttribute("aria-expanded", String(open));
}
navToggle.onclick = () =>
  toggleNav(navToggle.getAttribute("aria-expanded") !== "true");
document.querySelector(".studio-header").addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    navToggle.getAttribute("aria-expanded") === "true"
  ) {
    toggleNav(false);
    navToggle.focus();
  }
});
let classic = null,
  catalog = null;
function measure(name, extra = {}) {
  if (localEdition || !window.gtag) return;
  const lesson = lessons[Number(active)];
  window.gtag("event", name, {
    proof_id: classic?.id || "intro-" + active,
    proof_topic: classic?.topic || lesson?.topic,
    ...extra,
  });
}
function stepSelected(moveCursor = false) {
  inspect(moveCursor);
  measure("proof_step_select", { step_number: selected + 1 });
}
$("goalbox").addEventListener("toggle", () => {
  if ($("goalbox").open && !$("goalbox").hidden)
    measure("proof_goal_view", { step_number: selected + 1 });
});
let saved = {};
try {
  if (localEdition)
    saved =
      JSON.parse(
        localStorage.getItem("proof-notebook-v1") ??
          localStorage.getItem("folio-v1"),
      ) || {};
} catch {}
const drafts =
  saved.drafts && typeof saved.drafts === "object" ? saved.drafts : {};
function persist() {
  if (!localEdition) return;
  try {
    localStorage.setItem(
      "proof-notebook-v1",
      JSON.stringify({ active, drafts }),
    );
  } catch {}
}
function option(value, name) {
  const o = document.createElement("option");
  o.value = value;
  o.textContent = name;
  select.add(o);
}
lessons.forEach((l, i) => option(String(i), l.name));
function draftTitle(id) {
  return (
    drafts[id]
      ?.split("\n")
      .find((s) => s.trim())
      ?.slice(0, 45) || "Untitled proof"
  );
}
for (const k of Object.keys(drafts).filter((k) => k.startsWith("draft-")))
  option(k, draftTitle(k));
function state(s, text) {
  $("state").dataset.state = s;
  $("state").textContent = text;
}
function notify(s) {
  $("notice").textContent = s;
}
function showDialog(title, html) {
  $("dialogtitle").textContent = title;
  $("dialogbody").replaceChildren();
  if (typeof html === "string") $("dialogbody").innerHTML = html;
  else $("dialogbody").append(html);
  $("dialog").showModal();
}
$("guide").onclick = () =>
  showDialog(
    "Notation guide",
    !localEdition
      ? `<p>Select a proof, then select a passage to see the corresponding Lean lines. Use the arrows in the step explorer to walk through the argument.</p>
    <ul><li><code>(a : Int)</code> introduces an integer named <code>a</code>.</li><li><code>∀</code> means “for every”. <code>∃</code> means “there exists”.</li><li><code>by</code> begins a proof. <code>have</code> establishes an intermediate claim. <code>exact</code> supplies a proof of the current goal.</li></ul>
    <p>Open “Goal before this step” to see the assumptions Lean had and the proposition it still needed to prove, marked with ⊢.</p>`
      : `<p>Start with a formula such as <code>2(x + 1)</code> for an immediate Lean preview. Bare arithmetic variables default to integers. Use mathematical notation and short proof steps. Each statement, assumption and deduction becomes selectable Lean code.</p>
<ul><li>Introduce variables with <code>Let a, b ∈ ℤ.</code>, <code>Let n be an odd integer.</code> or <code>Let P and Q be propositions.</code></li>
<li>Type quantifiers in words or symbols, for example <code>∀ x : ℚ, ∃ n m : ℕ, x = n / m</code>. Lean can display the statement while its proof is open.</li><li>State assumptions with <code>Suppose x ≤ y.</code> and a goal with <code>Show that x &lt; z.</code></li>
<li>Use parentheses, powers, implicit multiplication, inequalities and logic. For example <code>2(x + y)</code>, <code>n²</code>, <code>P → Q</code>. Common LaTeX operators work too. A textbook chain such as <code>x + x = (1 + 1)x = 2x</code> becomes a Lean calc block.</li>
<li>Unpack parity with <code>Write n = 2k + 1.</code> and build a witness with <code>Choose k as the witness.</code></li>
<li>State the intermediate equations you need. End a claim with <code>by algebra</code>, <code>by substitution</code>, <code>by transitivity</code>, <code>by arithmetic</code>, <code>by modus ponens</code>, <code>by reflexivity</code> or <code>by assumption</code>.</li></ul>
<p>Write mode transcribes after you lift the pen. Import image accepts a photograph or screenshot. Compare symbols against the original and edit the transcript. Lean checks the formal statement displayed here. An unsupported passage is marked in the preview.</p>`,
  );
$("close").onclick = () => $("dialog").close();
$("details").onclick = () => {
  const p = document.createElement("pre");
  p.textContent = diagnostic;
  showDialog("Lean diagnostic", p);
};
function showMobileStep(row) {
  if (localEdition || !window.matchMedia("(max-width:650px)").matches) return;
  const body = document.createElement("div");
  body.className = "step-reading";
  const passage = document.createElement("blockquote");
  passage.textContent = row.source;
  const code = document.createElement("pre");
  code.textContent = row.code.join("\n");
  const note = document.createElement("p");
  note.textContent = row.note;
  body.append(passage, code, note);
  if (goals[row.index]) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Goal before this step";
    const pre = document.createElement("pre");
    pre.textContent = goals[row.index];
    details.append(summary, pre);
    details.ontoggle = () => {
      if (details.open)
        measure("proof_goal_view", { step_number: row.index + 1 });
    };
    body.append(details);
  }
  showDialog(row.title, body);
}
function syntax(line, el) {
  if (line.trim().startsWith("--")) {
    const s = document.createElement("span");
    s.className = "comment";
    s.textContent = line;
    el.append(s);
    return;
  }
  for (const token of line.split(
    /(\b(?:import|open|scoped|namespace|end|theorem|by|obtain|refine|have|exact|Int|Nat|Prop|grind|omega|rfl|assumption|solve_by_elim|\d+)\b|∃|∀)/g,
  )) {
    if (!token) continue;
    const s = document.createElement("span");
    s.textContent = token;
    if (
      /^(import|open|scoped|namespace|end|theorem|by|obtain|refine|have|exact|∃|∀)$/.test(
        token,
      )
    )
      s.className = "kw";
    else if (
      /^(Int|Nat|Prop|grind|omega|rfl|assumption|solve_by_elim)$/.test(token)
    )
      s.className = "typ";
    else if (/^\d+$/.test(token)) s.className = "num";
    el.append(s);
  }
}
function inspect(moveCursor = false) {
  const rs = model.rows;
  selected = Math.min(Math.max(0, selected), Math.max(0, rs.length - 1));
  const r = rs[selected];
  $("position").textContent = rs.length
    ? selected + 1 + " / " + rs.length
    : "0 / 0";
  $("back").disabled = !selected;
  $("next").disabled = selected >= rs.length - 1;
  $("passage").textContent =
    r?.source || "Your first proof step will appear here.";
  $("whytitle").textContent = r?.title || "Start a proof";
  $("why").textContent =
    r?.note || "Introduce a variable or hypothesis to see its Lean form.";
  $("goalbox").hidden = !r || !goals[r.index];
  $("goals").textContent = (r && goals[r.index]) || "";
  for (const el of $("code").children)
    el.classList.toggle("active", r && el.dataset.row === String(r.index));
  for (const passage of $("passages").children) {
    if (Number(passage.dataset.row) === selected)
      passage.setAttribute("aria-current", "step");
    else passage.removeAttribute("aria-current");
  }
  if (localEdition && moveCursor && r) {
    const start = r.start;
    source.focus({ preventScroll: true });
    source.setSelectionRange(start, start + r.source.length);
  }
}
function problem(index, title, message, evidence = "", line = null) {
  const row = model.rows[index];
  badRow = row ? index : null;
  $("problem").hidden = false;
  $("problemtitle").textContent = title;
  $("problemtext").textContent = message;
  $("evidence").textContent = evidence;
  $("jump").hidden = !row;
  if (row) {
    const mark = document.createElement("mark");
    mark.textContent = row.source;
    $("highlight").replaceChildren(
      source.value.slice(0, row.start),
      mark,
      source.value.slice(row.start + row.source.length),
    );
    $("highlight").scrollTop = source.scrollTop;
  }
  for (const el of $("code").children)
    el.classList.toggle(
      "invalid",
      line
        ? el.dataset.line === String(line)
        : row && el.dataset.row === String(row.index),
    );
}
source.addEventListener("scroll", () => {
  $("highlight").scrollTop = source.scrollTop;
});
$("jump").onclick = () => {
  selected = badRow;
  inspect(true);
};
function explainFailure(data) {
  const d =
    data.problems?.find(
      (x) => x.row != null && !x.message.startsWith("unsolved goals"),
    ) ||
    data.problems?.[0] ||
    {};
  if (d.message?.startsWith("unsolved goals")) {
    d.row = model.rows.at(-1)?.index;
    d.line = model.code.split("\n").length;
  }
  const row = model.rows[d.row],
    msg = d.message || data.detail || "";
  const title = row
    ? "Step " + (row.index + 1) + " needs work"
    : "Lean could not complete the check";
  const mismatch = msg.match(
    /has type\s+([\s\S]+?)\n(?:but|of sort).*?expected to have type\s+([\s\S]+)/,
  );
  let text,
    proof = "";
  if (mismatch) {
    text =
      "The final claim and the current goal are different. Compare the two expressions, including any chosen witness.";
    proof =
      "This step proves  " +
      mismatch[1].trim() +
      "\nLean needs        " +
      mismatch[2].trim();
  } else if (/grind|omega|solve_by_elim|assumption|rfl/.test(msg)) {
    text =
      "Lean could not derive this claim from the preceding facts. Check the equation or inequality and whether an intermediate step is missing.";
    proof = row?.source || "";
    const line = model.code.split("\n")[d.line - 1]?.trim() || "";
    if (line.includes(":= by ")) proof = "Failed Lean step  " + line;
    const target = msg.match(/^\s*⊢\s*(.+)$/m)?.[1];
    if (target && target !== "False") proof += "\nUnresolved goal  " + target;
  } else {
    text = msg.split("\n")[0] || "The proof did not finish.";
    proof = msg.split("\n").slice(1, 10).join("\n");
  }
  if (d.counterexample) {
    text = "This claim is false for a value allowed by the hypotheses.";
    proof = "Counterexample   " + d.counterexample + "\n" + proof;
  }
  problem(d.row, title, text, proof, d.line);
}
async function tryReader() {
  if (
    !services?.reader ||
    readerBusy ||
    !model.rows.some((r) => r.issue) ||
    source.value.length < 30 ||
    source.value.length > 3500
  )
    return;
  const rev = revision;
  readerBusy = true;
  $("reader").hidden = false;
  $("readtitle").textContent = "Reading the prose on this Mac…";
  try {
    const res = await fetch("./interpret", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source: source.value }),
    });
    if (!res.ok) throw Error();
    const data = await res.json();
    if (rev !== revision) return;
    proposed = data.reading || "";
    $("readtitle").textContent = proposed
      ? "Suggested reading · compare with your source"
      : "The local reader could not express this passage. Try the notation guide.";
    $("reading").textContent = proposed;
    $("applyreading").hidden = !proposed;
  } catch {
    if (rev === revision)
      $("readtitle").textContent = "Local prose reader unavailable.";
  } finally {
    readerBusy = false;
    if (rev !== revision) {
      clearTimeout(readerTimer);
      readerTimer = setTimeout(tryReader, 900);
    }
  }
}
$("applyreading").onclick = () => {
  if (proposed) newDraft(proposed);
};
function renderPassages() {
  const passages = $("passages");
  passages.replaceChildren();
  let offset = 0;
  for (const [index, row] of model.rows.entries()) {
    const button = document.createElement("button");
    button.textContent = row.source;
    button.dataset.row = index;
    button.onclick = () => {
      selected = index;
      stepSelected();
      showMobileStep(row);
    };
    passages.append(source.value.slice(offset, row.start), button);
    offset = row.start + row.source.length;
  }
  passages.append(source.value.slice(offset));
}
function render() {
  ++revision;
  clearTimeout(timer);
  clearTimeout(readerTimer);
  $("reader").hidden = true;
  $("applyreading").hidden = true;
  $("reading").textContent = "";
  proposed = "";
  $("problem").hidden = true;
  $("highlight").replaceChildren();
  badRow = null;
  goals = {};
  diagnostic = "";
  $("details").hidden = true;
  model = classic
    ? proofModel(classic, catalog.prelude)
    : translate(source.value);
  if (!localEdition) renderPassages();
  const code = $("code");
  code.replaceChildren();
  let n = 0;
  function add(line, r) {
    const explanation = !r && classic ? explainSetup(line, classic) : null;
    const el = document.createElement(r || explanation ? "button" : "div");
    el.className = "codeline";
    const no = document.createElement("span");
    no.className = "ln";
    no.textContent = ++n;
    el.dataset.line = n;
    no.ariaHidden = "true";
    el.append(no);
    const content = document.createElement("span");
    syntax(line, content);
    el.append(content);
    if (r) {
      el.dataset.row = r.index;
      el.onclick = () => {
        selected = model.rows.indexOf(r);
        stepSelected(true);
        showMobileStep(r);
      };
    }
    if (explanation) {
      el.dataset.setup = line;
      el.setAttribute("aria-haspopup", "dialog");
      el.setAttribute("aria-label", "Explain " + line);
      el.title = "Explain " + line;
      el.onclick = () => {
        const body = document.createElement("div");
        for (const text of explanation) {
          const paragraph = document.createElement("p");
          paragraph.textContent = text;
          body.append(paragraph);
        }
        showDialog(line, body);
      };
    }
    code.append(el);
  }
  if (classic) model.prefix.forEach((line) => add(line));
  else if (!model.fragment) add("theorem notebook_proof");
  for (const r of model.rows) for (const line of r.code) add(line, r);
  for (const line of model.code.split("\n").slice(n)) add(line);
  $("count").textContent =
    model.rows.length +
    " proof " +
    (model.rows.length === 1 ? "step" : "steps");
  inspect();
  if (classic) {
    goals = classic.goals;
    state("verified", "Checked with Lean " + catalog.lean);
    inspect();
    return;
  }
  if (!model.complete) {
    const issues = model.rows.filter((r) => r.issue);
    if (issues.length) {
      problem(
        issues[0].index,
        "Passage " + (issues[0].index + 1) + " is untranslated",
        issues[0].issue,
      );
      readerTimer = setTimeout(tryReader, 1000);
    }
    state(
      "draft",
      issues.length
        ? issues.length +
            " untranslated " +
            (issues.length === 1 ? "passage" : "passages")
        : model.code.includes(" := by")
          ? "Proof open · add a step"
          : "Draft",
    );
  } else if (!services?.lean) {
    const receipt = examples.find(
      (x) => x.source === source.value && x.code === model.code,
    );
    if (receipt) {
      goals = receipt.goals;
      state("verified", "Example checked with Lean " + receipt.lean);
      inspect();
    } else
      state(
        "draft",
        services === null ? "Connecting to Lean…" : "Preview · unchecked",
      );
  } else {
    state("checking", "Checking with Lean…");
    timer = setTimeout(check, 160);
  }
}
async function check() {
  if (checking || !model.complete) return;
  const rev = revision;
  checking = true;
  try {
    const res = await fetch("./check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source: source.value }),
    });
    const data = await res.json();
    if (rev !== revision) return;
    goals = data.goals || {};
    diagnostic = data.detail || data.error || "";
    state(
      data.state || "error",
      data.state === "verified"
        ? "Verified by Lean"
        : data.state === "failed"
          ? "Proof needs work"
          : "Checker unavailable",
    );
    $("details").hidden = !diagnostic;
    if (data.state === "failed") explainFailure(data);
    inspect();
  } catch {
    if (rev === revision) state("error", "Local checker offline");
  } finally {
    checking = false;
    if (rev !== revision && model.complete) {
      clearTimeout(timer);
      timer = setTimeout(check, 0);
    }
  }
}
function saveText() {
  drafts[active] = source.value;
  if (active.startsWith("draft-"))
    select.selectedOptions[0].textContent = draftTitle(active);
  persist();
  render();
}
function caret() {
  const p = source.selectionStart;
  let i = model.rows.findLastIndex((r) =>
    r.start != null
      ? r.start <= p
      : r.index <= source.value.slice(0, p).split("\n").length - 1,
  );
  selected = Math.max(0, i);
  inspect();
}
source.addEventListener("input", () => {
  ++inkRev;
  clearTimeout(inkTimer);
  inkBase = source.value;
  inkSealed = strokes.length > 0;
  saveText();
  caret();
});
source.addEventListener("keyup", caret);
source.addEventListener("click", caret);
$("back").onclick = () => {
  selected--;
  stepSelected(true);
};
$("next").onclick = () => {
  selected++;
  stepSelected(true);
};
let inkSealed = false,
  strokes = [],
  drawing = false,
  inkRev = 0,
  inkTimer,
  inkBase = "",
  importRev = 0,
  inkMode = false,
  ocrBusy = false;
function resetInk() {
  inkSealed = false;
  inkRev++;
  clearTimeout(inkTimer);
  strokes = [];
  drawing = false;
  inkBase = source.value;
  paint();
  $("inkstatus").textContent = "Write a new passage";
}
function openDraft(id) {
  active = id;
  $("paper-title").textContent =
    classic?.name ??
    (!localEdition ? lessons[Number(id)]?.name : null) ??
    "Mathematical proof";
  select.value = id;
  source.value = classic
    ? classic.rows.map((r) => r.source).join("\n\n")
    : (drafts[id] ?? lessons[Number(id)]?.text ?? "");
  $("proof-meta").hidden = !classic;
  $("proof-meta").textContent = classic
    ? classic.topic + " · " + classic.method
    : "";
  $("goalbox").open = false;
  selected = 0;
  resetInk();
  ++importRev;
  $("photo").hidden = true;
  $("transcript").hidden = !inkMode;
  notify("");
  persist();
  render();
}
function newDraft(value = "") {
  const id = "draft-" + Date.now();
  drafts[id] = value;
  option(id, draftTitle(id));
  openDraft(id);
}
select.onchange = () => openDraft(select.value);
$("new").onclick = () => {
  newDraft();
  if (!inkMode) source.focus();
};
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(model.code);
    $("copy").textContent = "Copied";
    setTimeout(() => ($("copy").textContent = "Copy code"), 1000);
  } catch {
    notify("Clipboard unavailable. Select and copy the Lean text.");
  }
};
function mode(ink) {
  inkMode = ink;
  $("inkbox").hidden = !ink;
  $("ink").setAttribute("aria-pressed", ink);
  $("type").setAttribute("aria-pressed", !ink);
  $("transcript").hidden = !ink && $("photo").hidden;
  if (ink) paint();
  else source.focus();
}
$("ink").onclick = () => mode(true);
$("type").onclick = () => mode(false);
canvas.width = 1500;
canvas.height = 500;
function paint() {
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#17291e";
  ctx.fillStyle = "#17291e";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = 5;
  for (const points of strokes) {
    const [x, y] = points[0];
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, 2 * Math.PI);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (const pt of points.slice(1)) ctx.lineTo(...pt);
    ctx.stroke();
  }
}
function point(e) {
  const r = canvas.getBoundingClientRect();
  return [
    ((e.clientX - r.left) * canvas.width) / r.width,
    ((e.clientY - r.top) * canvas.height) / r.height,
  ];
}
canvas.onpointerdown = (e) => {
  if (drawing) return;
  if (inkSealed) resetInk();
  if (
    !active.startsWith("draft-") &&
    !strokes.length &&
    source.value === lessons[Number(active)]?.text
  )
    newDraft();
  if (!strokes.length) inkBase = source.value;
  ++inkRev;
  clearTimeout(inkTimer);
  drawing = true;
  canvas.setPointerCapture(e.pointerId);
  strokes.push([point(e)]);
  paint();
  $("inkstatus").textContent = "Writing…";
};
canvas.onpointermove = (e) => {
  if (drawing && canvas.hasPointerCapture(e.pointerId)) {
    strokes.at(-1).push(point(e));
    paint();
  }
};
function queueInk() {
  clearTimeout(inkTimer);
  inkTimer = setTimeout(readInk, 180);
}
canvas.onpointerup = canvas.onpointercancel = (e) => {
  if (drawing) {
    drawing = false;
    queueInk();
  }
};
const blob = (c) => new Promise((resolve) => c.toBlob(resolve, "image/png"));
async function recognize(c) {
  const res = await fetch("./recognize", {
    method: "POST",
    headers: { "Content-Type": "image/png" },
    body: await blob(c),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data.text;
}
async function readInk() {
  if (inkSealed || ocrBusy || drawing || !strokes.length) return;
  const rev = inkRev;
  ocrBusy = true;
  $("inkstatus").textContent = "Reading ink…";
  try {
    const text = await recognize(canvas);
    if (rev !== inkRev) return;
    source.value = [inkBase, text].filter(Boolean).join("\n");
    saveText();
    selected = model.rows.length - 1;
    inspect();
    $("inkstatus").textContent = text
      ? "Transcript updated"
      : "No words recognized yet";
  } catch (e) {
    if (inkRev === rev) $("inkstatus").textContent = e.message;
  } finally {
    ocrBusy = false;
    if (rev !== inkRev && strokes.length && !drawing) queueInk();
  }
}
function removeInk(all) {
  if (inkSealed) {
    resetInk();
    return;
  }
  if (all) strokes = [];
  else strokes.pop();
  ++inkRev;
  paint();
  source.value = inkBase;
  saveText();
  if (strokes.length) queueInk();
  else $("inkstatus").textContent = "Write a new passage";
}
$("undo").onclick = () => removeInk(false);
$("clear").onclick = () => removeInk(true);
$("import").onclick = () => $("file").click();
async function importImage(file) {
  if (!file) return;
  let bitmap;
  const rev = ++importRev,
    prior = revision;
  try {
    bitmap = await createImageBitmap(file);
    const c = document.createElement("canvas");
    const scale = Math.min(1, 2050 / Math.max(bitmap.width, bitmap.height));
    c.width = Math.round(bitmap.width * scale);
    c.height = Math.round(bitmap.height * scale);
    const context = c.getContext("2d");
    context.fillStyle = "white";
    context.fillRect(0, 0, c.width, c.height);
    context.drawImage(bitmap, 0, 0, c.width, c.height);
    notify("Reading the page locally…");
    const text = await recognize(c);
    if (rev !== importRev || prior !== revision) {
      notify(
        "The notebook changed. Import the image again to start a new draft.",
      );
      return;
    }
    newDraft(text);
    mode(false);
    $("preview").src = c.toDataURL();
    $("photo").hidden = false;
    $("transcript").hidden = false;
    notify(
      text
        ? "Compare the transcript with the page and correct any symbols."
        : "No text recognized. Transcribe the visible page below.",
    );
  } catch (e) {
    notify("Image import failed. " + e.message);
  } finally {
    bitmap?.close();
    $("file").value = "";
  }
}
$("file").onchange = (e) => importImage(e.target.files[0]);
document.addEventListener("paste", (e) => {
  if (!localEdition) return;
  const f = [...(e.clipboardData?.files || [])].find((x) =>
    x.type.startsWith("image/"),
  );
  if (f) {
    e.preventDefault();
    importImage(f);
  }
});
$("closephoto").onclick = () => {
  $("photo").hidden = true;
  $("transcript").hidden = !inkMode;
};
if (localEdition)
  openDraft(
    [...select.options].some((o) => o.value === saved.active)
      ? saved.active
      : "0",
  );
Promise.all([
  localEdition
    ? fetch("./status")
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({}))
    : {},
  localEdition
    ? null
    : fetch("./classics.json")
        .then((r) => {
          if (!r.ok) throw Error("Collection unavailable");
          return r.json();
        })
        .catch(() => null),
  fetch("./examples.json")
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => []),
]).then(([data, collection, receipts]) => {
  examples = receipts;
  services = data;
  if (!localEdition && collection) {
    catalog = collection;
    setupCollection(catalog, select, (id, proof) => {
      classic = proof;
      openDraft(id);
      document.title =
        (proof?.name || lessons[Number(id)]?.name) + " · Proof notebook";
      measure("proof_open");
    });
    return;
  }
  if (!localEdition) {
    openDraft("0");
    notify(
      "The full collection could not be loaded. Showing introductory examples.",
    );
  }
  if (!data.ocr) {
    $("ink").disabled = true;
    $("import").disabled = true;
    $("ink").title = $("import").title =
      "Run the local edition to enable handwriting and image recognition.";
  }
  render();
});
