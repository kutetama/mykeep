// Windows local preview: background start/stop with an owned-process check.
import { spawn, execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  openSync,
  closeSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const script = resolve(root, "scripts/run-local.mjs");
const statePath = resolve(root, ".local/service.json");
const action = process.argv[2] ?? "start";
if (process.platform !== "win32")
  throw new Error(
    "On this OS, run node scripts/run-local.mjs --production directly.",
  );
process.loadEnvFile(resolve(root, ".env.local"));

function ownedRuntime() {
  if (!existsSync(statePath)) return null;
  const state = JSON.parse(readFileSync(statePath, "utf8"));
  if (!Number.isSafeInteger(state.pid) || state.pid <= 0)
    throw new Error("Invalid saved process id.");
  const result = execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `(Get-CimInstance Win32_Process -Filter 'ProcessId=${state.pid}') | Select-Object Name,CommandLine | ConvertTo-Json -Compress`,
    ],
    { encoding: "utf8", windowsHide: true },
  ).trim();
  if (!result) return null;
  const processInfo = JSON.parse(result);
  if (
    processInfo.Name !== "node.exe" ||
    !processInfo.CommandLine?.toLowerCase().includes(script.toLowerCase())
  ) {
    throw new Error(
      "The saved PID belongs to a different process; refusing to control it.",
    );
  }
  return state;
}

const current = ownedRuntime();
if (action === "stop") {
  if (current)
    execFileSync("taskkill.exe", ["/PID", String(current.pid), "/T", "/F"], {
      windowsHide: true,
      stdio: "ignore",
    });
  rmSync(statePath, { force: true });
  console.log("Karakeep stopped. Saved data was preserved.");
} else if (action === "start") {
  if (current) {
    console.log(`Karakeep is already running: ${process.env.NEXTAUTH_URL}`);
  } else {
    mkdirSync(dirname(statePath), { recursive: true });
    const output = openSync(resolve(root, ".local/service.log"), "a");
    const errors = openSync(resolve(root, ".local/service-error.log"), "a");
    const child = spawn(process.execPath, [script, "--production"], {
      cwd: root,
      detached: true,
      windowsHide: true,
      stdio: ["ignore", output, errors],
      env: process.env,
    });
    child.on("error", (error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
    if (child.pid)
      writeFileSync(
        statePath,
        JSON.stringify({
          pid: child.pid,
          script,
          startedAt: new Date().toISOString(),
        }),
      );
    child.unref();
    closeSync(output);
    closeSync(errors);
    let ready = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      try {
        const response = await fetch(
          new URL("/signin", process.env.NEXTAUTH_URL),
          { signal: AbortSignal.timeout(2000) },
        );
        if (response.ok) {
          ready = true;
          break;
        }
      } catch {
        /* Wait for migration and Next startup. */
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    if (!ready) {
      console.error(
        "Startup could not be confirmed. See .local/service-error.log.",
      );
      process.exitCode = 1;
    } else console.log(`Karakeep is ready: ${process.env.NEXTAUTH_URL}`);
  }
} else throw new Error("Use start or stop.");
