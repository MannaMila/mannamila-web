# Proof notebook

The maintained source is in [MannaMila/proof-notebook](https://github.com/MannaMila/proof-notebook).

The local edition pairs a live mathematical notebook with a Lean 4 translation. Typing updates the preview in the browser on every input event. Click a generated line to select its source passage, read the explanation and inspect the goal Lean saw before that step.

## Run locally

1. Install [Node.js](https://nodejs.org/en/download) 20 or later and [Lean via elan](https://lean-lang.org/install/). The included `lean-toolchain` pins Lean 4.33.1. The proofs use Lean's standard installation.
2. Get the notebook from GitHub and start it:

   ```sh
   git clone https://github.com/MannaMila/proof-notebook.git
   cd proof-notebook
   lean --version
   npm start
   ```

3. Open **http://127.0.0.1:4371**. The project has zero npm runtime dependencies. A first use of elan may download the pinned toolchain. An existing native Lean 4 binary can be selected with `LEAN_BIN=/absolute/path/to/lean npm start`. Set `PORT` to use another port.

On macOS, installing the Xcode Command Line Tools enables building the Apple Vision text reader. On macOS 26 with the Foundation Models SDK and an available Apple Intelligence model, a second optional helper suggests a structured reading of free-form prose. The first launch compiles these small helpers into `.cache/`. On systems without Vision, install Tesseract with its English language data and make `tesseract` available on PATH for image and ink recognition. Text entry and translation work independently of OCR. The full local edition was tested on macOS with Lean 4.33.1.

## Try it

- Select **The sum of two even integers**. Click the `refine` line. The explorer shows the witness you supplied and the existential goal Lean was trying to prove.
- Change “Choose r + s” to “Choose r - s”. The final claim still proves an equation with a plus sign. The error panel highlights the source passage and Lean line and displays the claim beside the goal that uses the new witness.
- Start a new proof and type `2(x + 1)`. The notation preview introduces an integer variable and inserts the multiplication sign. Explicit declarations control variable domains.
- Try a quantified statement such as `∀ x : ℚ, ∃ q m : ℕ, x = q / m`. The statement is translated immediately and its proof stays open.
- Select **Write** and use a mouse, stylus or finger. Recognition runs after a brief pen-up pause and the editable transcript feeds the translator. Writing on an untouched lesson starts a new draft. **Import image** or paste a screenshot for a printed page. Compare the transcript with the source, especially signs, subscripts, fractions and superscripts. Image quality and handwriting style affect recognition.

A green live check means the local Lean compiler accepted the displayed formal proof. Read the statement and assumptions alongside the original to check the interpretation. For a failed step, the notebook displays the diagnostic, and for simple arithmetic contexts it asks Lean to evaluate small assignments and show a counterexample when it finds one. Draft text is saved in local storage for this browser origin, including after a restart. The local page restricts network requests to its own server. Images, ink strokes and computed diagnostics are session data.

## Supported mathematics

The immediate translator understands short proof sentences, formulas and equation chains. It covers elementary integer and natural arithmetic, rational variables and division, parity witnesses, inequalities, propositional deductions and typed quantifiers. The guide in the notebook gives accepted phrases. In the local edition, the seven examples are editable. Common textbook notation includes juxtaposition, squared and cubed powers, arrows, comparison symbols and selected LaTeX commands.

The instant reader uses a grammar. Unrecognized passages remain visible for correction. The optional on-device prose reader can suggest a draft in that grammar. Its suggestions can change a mathematical detail or miss a step. Compare them with the original before opening the suggested draft and inspecting the checked result. Advanced textbook proofs, arbitrary LaTeX documents, page layout reconstruction and general Lean tactics extend beyond the current reader.

## Host the lightweight edition

Serve the files in **public/** on a static host. The local-edition link points to the standalone GitHub repository and its setup instructions. Paths are relative, so a subdirectory works. A local static-only preview can be started with:

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory public
```

The static edition contains 30 classic proofs in six subjects, plus the seven introductory examples from the local editor. Open the index to browse by topic or filter by proof technique. Each classic has a shareable URL fragment. Clicking a passage or a Lean line displays its explanation and the saved goal before that step. The static host serves files; the reader needs no Lean installation.

The collection is authored in `proofs/Classics.lean`. Each annotation links a mathematical passage and explanation to the actual code below it. To regenerate `public/classics.json`, run `python3 scripts/build-classics.py /path/to/mathlib-workspace` with Lean 4.33.1 and Mathlib revision `0df444a360eaa60ab8c11dca51a86af692955474` already built in that workspace. The script compiles the annotated proofs with goal traces, rejects warnings or errors, and writes the collection only after all 30 pass.

Only the production static reader on lean.mannamila.com loads the MannaMila Websites GA4 tag. In addition to page views it reports `proof_open`, `proof_step_select`, and `proof_goal_view` using catalog IDs, subjects and step numbers. Local drafts are excluded.

## Development

- `public/translate.mjs` contains the notation parser, source mapping, explanations and example inputs. Both browser and server use this module.
- `server.mjs` runs Lean checks, maps diagnostics to displayed lines and coordinates local recognition. Only code produced by the parser is checked. Checks are debounced in the browser, bounded on the server and cached in memory.
- `counterexample.mjs` constructs finite Lean evaluations for supported arithmetic claims and all hypotheses in the current context.
- `npm test` checks translations, source positions, quantifier scope and bundled receipts. With the local checker running, `node scripts/check-examples.mjs` regenerates the receipts by compiling every example.

The project is distributed under the [MIT License](LICENSE).
