import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const extensionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const builtWebviewRoot = path.join(extensionRoot, "webview-src", "dist");
const packagedWebviewRoot = path.join(extensionRoot, "webview-dist");

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
    return;
  }

  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

if (!fs.existsSync(builtWebviewRoot)) {
  throw new Error(`Missing built webview assets: ${builtWebviewRoot}`);
}

if (fs.existsSync(packagedWebviewRoot)) {
  fs.rmSync(packagedWebviewRoot, { recursive: true, force: true });
}

copyRecursive(builtWebviewRoot, packagedWebviewRoot);
console.log(`Prepared webview bundle at ${packagedWebviewRoot}`);
