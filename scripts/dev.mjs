// Runs the API/WebSocket server (restarting on change) and the Vite client together.
import { spawn } from "node:child_process";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

const children = [
  // The client proxies /api and /ws to port 3000 (see vite.config.mjs)
  spawn(process.execPath, ["--watch", "netlify/server/index.mjs"], {
    cwd: root,
    env: { ...process.env, PORT: "3000" },
    stdio: "inherit",
  }),
  spawn(process.execPath, ["node_modules/vite/bin/vite.js"], {
    cwd: root,
    stdio: "inherit",
  }),
];

function stopAll(exitCode) {
  for (const child of children) child.kill("SIGTERM");
  process.exit(exitCode);
}

for (const child of children) {
  child.on("exit", (code) => stopAll(code ?? 0));
}
process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));
