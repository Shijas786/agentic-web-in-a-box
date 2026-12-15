import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVE = path.join(ROOT, "tools", "serve_site.mjs");

const services = [
  ["mission-control", path.join(ROOT, "demo", "mission-control"), "127.0.0.1", 8080, null],
  ["bakery", path.join(ROOT, "demo", "sites", "bakery"), "127.0.0.1", 8081, "localhost"],
  ["hotel", path.join(ROOT, "demo", "sites", "hotel"), "127.0.0.2", 8082, null],
  ["event", path.join(ROOT, "demo", "sites", "event"), "::1", 8083, null],
];

const children = [];
for (const [name, folder, host, port, openAs] of services) {
  const args = [SERVE, folder, "--host", host, "--port", String(port)];
  if (openAs) args.push("--open-as", openAs);
  const child = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (chunk) => process.stdout.write(`[${name}] ${chunk}`));
  child.stderr.on("data", (chunk) => process.stderr.write(`[${name}] ${chunk}`));
  child.on("exit", (code) => {
    console.error(`[${name}] exited with ${code}`);
    shutdown(code || 1);
  });
  children.push(child);
}

function shutdown(code = 0) {
  for (const child of children) child.kill("SIGTERM");
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

console.log("Open mission control: http://127.0.0.1:8080/");
console.log("Peer origins: http://localhost:8081/ · http://127.0.0.2:8082/ · http://[::1]:8083/");
