import fs from "fs";
import path from "path";

const root =
  "C:\\Users\\Admin\\.cursor\\projects\\c-Users-Admin-Desktop-almaza-map\\agent-transcripts";

function walk(dir, acc = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, acc);
    else if (ent.name.endsWith(".jsonl")) acc.push(p);
  }
  return acc;
}

const files = walk(root).sort();
const ops = [];

for (const fp of files) {
  const lines = fs.readFileSync(fp, "utf8").split(/\n/);
  for (const line of lines) {
    if (!line.includes('"Write"') && !line.includes('"StrReplace"')) continue;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      continue;
    }
    const msg = obj.message || obj;
    let contents = msg.content;
    if (!contents) continue;
    if (!Array.isArray(contents)) contents = [contents];
    for (const block of contents) {
      if (!block || typeof block !== "object") continue;
      const name = block.name;
      const inp = block.input || {};
      if (name === "Write" && inp.path != null && inp.contents != null) {
        ops.push({ kind: "Write", path: inp.path, contents: inp.contents });
      } else if (
        name === "StrReplace" &&
        inp.path &&
        inp.old_string != null &&
        inp.new_string != null
      ) {
        ops.push({
          kind: "StrReplace",
          path: inp.path,
          old: inp.old_string,
          neu: inp.new_string,
          replaceAll: !!inp.replace_all,
        });
      }
    }
  }
}

console.log(
  "ops",
  ops.length,
  "writes",
  ops.filter((o) => o.kind === "Write").length,
  "str",
  ops.filter((o) => o.kind === "StrReplace").length
);

let written = 0;
let replaced = 0;
const failed = [];

for (const op of ops) {
  const p = op.path;
  if (!/almaza-map/i.test(p)) continue;
  if (op.kind === "Write") {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, op.contents, "utf8");
    written++;
  } else {
    if (!fs.existsSync(p)) {
      failed.push(["missing", p]);
      continue;
    }
    let text = fs.readFileSync(p, "utf8");
    if (!text.includes(op.old)) {
      failed.push(["no-match", p]);
      continue;
    }
    if (op.replaceAll) text = text.split(op.old).join(op.neu);
    else text = text.replace(op.old, op.neu);
    fs.writeFileSync(p, text, "utf8");
    replaced++;
  }
}

console.log(
  "Applied Write",
  written,
  "StrReplace",
  replaced,
  "Failed",
  failed.length
);

const counts = {};
for (const [, p] of failed) counts[p] = (counts[p] || 0) + 1;
Object.entries(counts)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 30)
  .forEach(([p, n]) => console.log(" fail", n, p));
