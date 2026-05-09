import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const extensionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(extensionRoot, "..");
const runtimeRoot = path.join(extensionRoot, "runtime", "bridge-backend");

const copyMap = [
  ["server.py", "server.py"],
  ["requirements.txt", "requirements.txt"],
  ["ACTIVATION_PROMPT.md", "ACTIVATION_PROMPT.md"],
  ["backend", "backend"],
  ["shared", "shared"],
];

const shouldSkip = (name) => {
  const base = path.basename(name);
  return (
    base === "__pycache__"
    || base === "temp_images"
    || base === "data"
    || base === "logs"
    || base.endsWith(".pyc")
    || base.endsWith(".pyo")
    || base.endsWith(".db")
    || base.endsWith(".db-wal")
    || base.endsWith(".db-shm")
  );
};

function rmIfExists(target) {
  if (fs.existsSync(target)) {
    fs.rmSync(target, { recursive: true, force: true });
  }
}

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (shouldSkip(entry)) continue;
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
    return;
  }
  if (shouldSkip(src)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

rmIfExists(runtimeRoot);
fs.mkdirSync(runtimeRoot, { recursive: true });

for (const [srcRel, destRel] of copyMap) {
  const src = path.join(repoRoot, srcRel);
  const dest = path.join(runtimeRoot, destRel);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing runtime source: ${src}`);
  }
  copyRecursive(src, dest);
}

console.log(`Prepared backend runtime at ${runtimeRoot}`);
