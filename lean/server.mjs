import http from "node:http";
import { counterexampleQuery } from "./counterexample.mjs";
import { spawn } from "node:child_process";
import { access, readFile, mkdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { translate } from "./public/translate.mjs";

const root = path.dirname(fileURLToPath(import.meta.url)),
  port = Number(process.env.PORT || 4371);
function run(bin, args, input, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { cwd: root, stdio: ["pipe", "pipe", "pipe"] });
    let output = "",
      errors = "";
    const timer = setTimeout(() => p.kill("SIGKILL"), timeout);
    p.stdout.on("data", (b) => {
      output += b;
      if (output.length > 300000) p.kill("SIGKILL");
    });
    p.stderr.on("data", (b) => {
      errors += b;
    });
    p.on("error", reject);
    p.stdin.on("error", () => {});
    p.stdin.end(input);
    p.on("close", (status, signal) => {
      clearTimeout(timer);
      resolve({ output, errors, status, signal });
    });
  });
}
const localLean = path.join(
  root,
  "../.lean-env/elan/toolchains/leanprover--lean4---v4.33.1/bin/lean",
);
const lean =
  process.env.LEAN_BIN ||
  (await access(localLean).then(
    () => localLean,
    () => "lean",
  ));
const version = await run(lean, ["--version"], "").then(
  (r) => (r.status === 0 ? r.output.match(/version ([^, )]+)/)?.[1] : null),
  () => null,
);
let vision = null;
if (
  process.platform === "darwin" &&
  (await run("xcrun", ["--find", "swiftc"], "").then(
    (r) => r.status === 0,
    () => false,
  ))
) {
  const src = path.join(root, "recognize.swift"),
    exe = path.join(root, ".cache/recognize");
  await mkdir(path.dirname(exe), { recursive: true });
  const fresh = await stat(exe).then(
    async (s) => s.mtimeMs >= (await stat(src)).mtimeMs,
    () => false,
  );
  if (fresh || (await run("swiftc", [src, "-o", exe], "", 90000)).status === 0)
    vision = exe;
}
let reader = null;
if (vision) {
  const src = path.join(root, "interpret.swift"),
    exe = path.join(root, ".cache/interpret");
  const fresh = await stat(exe).then(
    async (s) => s.mtimeMs >= (await stat(src)).mtimeMs,
    () => false,
  );
  if (
    fresh ||
    (await run("swiftc", ["-parse-as-library", src, "-o", exe], "", 90000))
      .status === 0
  ) {
    if ((await run(exe, ["--available"], "")).status === 0) reader = exe;
  }
}
const cache = new Map();
function remember(key, value) {
  if (cache.size >= 96) cache.delete(cache.keys().next().value);
  cache.set(key, value);
  return value;
}
let interpreting = false;
async function body(req, limit) {
  const chunks = [];
  let n = 0;
  for await (const b of req) {
    n += b.length;
    if (n > limit) throw Error("Input too large.");
    chunks.push(b);
  }
  return Buffer.concat(chunks);
}
const ocr = vision
  ? "Apple Vision"
  : await run("tesseract", ["--version"], "").then(
      (r) => (r.status === 0 ? "Tesseract" : null),
      () => null,
    );
const files = {
  "/": "index.html",
  "/app.mjs": "app.mjs",
  "/collection.mjs": "collection.mjs",
  "/analytics.js": "analytics.js",
  "/style.css": "style.css",
  "/translate.mjs": "translate.mjs",
  "/examples.json": "examples.json",
};
const mime = {
  html: "text/html",
  mjs: "text/javascript",
  js: "text/javascript",
  json: "application/json",
  css: "text/css",
};
let checks = 0,
  reads = 0;
const server = http.createServer(async (req, res) => {
  const json = (status, obj) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(obj));
  };
  try {
    if (!["127.0.0.1:" + port, "localhost:" + port].includes(req.headers.host))
      return json(403, { error: "Use the local notebook address." });
    if (
      req.headers.origin &&
      req.headers.origin !== "http://" + req.headers.host
    )
      return json(403, { error: "Local requests only." });
    if (
      ["GET", "HEAD"].includes(req.method) &&
      ["/proof-notebook-source.zip", "/folio-source.zip"].includes(req.url)
    ) {
      const archive = path.join(root, "public", "proof-notebook-source.zip");
      const file = await stat(archive).catch(() => null);
      if (!file)
        return json(404, {
          error: "Build the source bundle with scripts/package-source.py.",
        });
      res.writeHead(200, {
        "Content-Type": "application/zip",
        "Content-Length": file.size,
        "Content-Disposition":
          'attachment; filename="proof-notebook-source.zip"',
      });
      return res.end(
        req.method === "HEAD" ? undefined : await readFile(archive),
      );
    }
    if (req.method === "GET" && Object.hasOwn(files, req.url)) {
      const file = files[req.url];
      res.setHeader(
        "Content-Type",
        mime[file.split(".").pop()] + "; charset=utf-8",
      );
      const content = await readFile(path.join(root, "public", file), "utf8");
      return res.end(
        file === "index.html"
          ? content.replace('data-edition="static"', 'data-edition="local"')
          : content,
      );
    }
    if (req.method === "GET" && req.url === "/status")
      return json(200, { lean: version, reader: Boolean(reader), ocr });
    if (req.method === "POST" && req.url === "/interpret") {
      if (!reader)
        return json(503, { error: "On-device prose reader unavailable." });
      if (!req.headers["content-type"]?.startsWith("application/json"))
        return json(415, { error: "Expected JSON." });
      const { source } = JSON.parse((await body(req, 16000)).toString());
      if (typeof source !== "string" || source.length > 3500)
        return json(400, { error: "Select a shorter proof." });
      const key = "reading:" + source;
      if (cache.has(key)) return json(200, cache.get(key));
      if (interpreting)
        return json(429, { error: "The local reader is busy." });
      interpreting = true;
      try {
        const result = await run(reader, [], source, 30000);
        const reading = result.output.trim();
        return json(
          200,
          remember(key, {
            reading:
              result.status === 0 && translate(reading).complete
                ? reading
                : null,
          }),
        );
      } finally {
        interpreting = false;
      }
    }
    if (req.method === "POST" && req.url === "/check") {
      if (!req.headers["content-type"]?.startsWith("application/json"))
        return json(415, { error: "Expected JSON." });
      const { source } = JSON.parse((await body(req, 40000)).toString());
      if (typeof source !== "string" || source.length > 12000)
        return json(400, { error: "Use up to 12,000 characters." });
      const key = "check:" + source;
      if (cache.has(key)) return json(200, cache.get(key));
      const r = translate(source);
      if (!r.complete) return json(200, { state: "draft" });
      if (!version)
        return json(503, {
          error: "Install Lean 4 or set LEAN_BIN and restart.",
        });
      if (checks >= 3)
        return json(429, { error: "Lean is busy. Retry shortly." });
      checks++;
      try {
        const result = await run(
          lean,
          ["--stdin", "--json", "-T", "500000", "-M", "768"],
          r.traced,
          12000,
        );
        const goals = {},
          errors = [],
          problems = [];
        for (const line of result.output.trim().split("\n").filter(Boolean)) {
          try {
            const d = JSON.parse(line);
            if (d.kind === "trace") goals[r.traceMap[d.pos.line]] = d.data;
            if (d.severity === "error" || d.severity === "warning") {
              errors.push(d.data);
              const loc = r.locations[d.pos?.line] || {};
              problems.push({ ...loc, message: d.data.slice(0, 2500) });
            }
          } catch {
            errors.push(line);
          }
        }
        const state =
          result.status === 0 && !errors.length ? "verified" : "failed";
        const failure = problems.find(
          (p) => p.row != null && !p.message.startsWith("unsolved goals"),
        );
        if (failure) {
          const query = counterexampleQuery(
            goals[failure.row],
            r.code.split("\n")[failure.line - 1],
          );
          if (query) {
            const witness = await run(
              lean,
              ["--stdin", "-T", "100000", "-M", "768"],
              query,
              2000,
            );
            if (witness.status === 0 && witness.output.trim())
              failure.counterexample = witness.output.trim();
          }
        }
        return json(
          200,
          remember(key, {
            state,
            goals,
            problems,
            detail:
              errors.join("\n\n").slice(0, 5000) ||
              result.errors ||
              (result.signal ? "Lean exceeded the checking budget." : ""),
          }),
        );
      } finally {
        checks--;
      }
    }
    if (req.method === "POST" && req.url === "/recognize") {
      if (req.headers["content-type"] !== "image/png")
        return json(415, { error: "Expected a PNG image." });
      if (reads >= 3)
        return json(429, { error: "Recognition is busy. Try again." });
      const data = await body(req, 6000000);
      if (
        data.length < 24 ||
        data.readUInt32BE(0) !== 0x89504e47 ||
        data.readUInt32BE(16) * data.readUInt32BE(20) > 8000000
      )
        return json(400, { error: "Use a smaller PNG image." });
      reads++;
      try {
        const r = vision
          ? await run(vision, [], data, 25000)
          : await run("tesseract", ["stdin", "stdout", "--psm", "6"], data);
        if (r.status !== 0)
          throw Error(
            "Could not read the image. Check your local OCR installation.",
          );
        return json(200, { text: r.output.trim() });
      } finally {
        reads--;
      }
    }
    json(404, { error: "Unknown route." });
  } catch (e) {
    json(400, { error: e.message });
  }
});
server.listen(port, "127.0.0.1", () =>
  console.log(
    "Proof notebook at http://127.0.0.1:" +
      port +
      " · Lean " +
      (version || "unavailable") +
      " · " +
      (ocr || "OCR unavailable"),
  ),
);
