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
import { withServiceControlLock } from "./service-control-lock.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const script = resolve(root, "scripts/run-local.mjs");
const statePath = resolve(root, ".local/service.json");
const disabledPath = resolve(root, ".local/service-disabled");
let action = process.argv[2] ?? "start";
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

function stopOrphanedComponents() {
  if (!existsSync(statePath)) return;
  const previous = JSON.parse(readFileSync(statePath, "utf8"));
  const runtime = runtimeState(previous.pid);
  if (!runtime?.components?.length) return;
  if (resolve(previous.script).toLowerCase() !== script.toLowerCase())
    throw new Error("Previous runtime belongs to another workspace.");
  const targets = [];
  for (const component of runtime.components) {
    if (!Number.isSafeInteger(component.pid) || component.pid <= 0)
      throw new Error("Invalid previous component PID.");
    const raw = execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `(Get-CimInstance Win32_Process -Filter 'ProcessId=${component.pid}') | Select-Object ParentProcessId,ExecutablePath,CommandLine,@{Name='Created';Expression={$_.CreationDate.ToUniversalTime().ToString('o')}} | ConvertTo-Json -Compress`,
      ],
      { encoding: "utf8", windowsHide: true },
    ).trim();
    if (!raw) continue;
    const info = JSON.parse(raw);
    const expectedExecutable =
      component.name === "search"
        ? resolve(root, ".local/bin/meilisearch-windows-amd64.exe")
        : process.execPath;
    const correctCommand =
      component.name === "search" ||
      (component.name === "web" &&
        info.CommandLine?.toLowerCase().includes(
          resolve(root, "node_modules/next/dist/bin/next").toLowerCase(),
        )) ||
      (component.name === "workers" &&
        /--import\s+tsx\s+index\.ts/.test(info.CommandLine ?? ""));
    const created = Date.parse(info.Created);
    if (
      !["search", "web", "workers"].includes(component.name) ||
      info.ParentProcessId !== previous.pid ||
      info.ExecutablePath?.toLowerCase() !== expectedExecutable.toLowerCase() ||
      !correctCommand ||
      !(
        created >= Date.parse(previous.startedAt) - 1000 &&
        created <= Date.parse(runtime.updatedAt) + 1000
      )
    ) {
      throw new Error(
        "A previous component could not be verified; refusing to control it.",
      );
    }
    targets.push(component.pid);
  }
  // Validate every target before stopping any. PID reuse never grants ownership.
  for (const pid of targets)
    execFileSync("taskkill.exe", ["/PID", String(pid), "/T", "/F"], {
      windowsHide: true,
      stdio: "ignore",
    });
}

function runtimeState(pid) {
  try {
    const state = JSON.parse(
      readFileSync(resolve(root, ".local/runtime.json"), "utf8"),
    );
    return state.ownerPid === pid ? state : null;
  } catch {
    return null;
  }
}

async function serviceStatus(current) {
  const state = current ? runtimeState(current.pid) : null;
  const components = (state?.components ?? []).map((component) => {
    let alive = false;
    if (Number.isSafeInteger(component.pid) && component.pid > 0) {
      try {
        process.kill(component.pid, 0);
        alive = true;
      } catch {
        /* Process has exited. */
      }
    }
    return { name: component.name, pid: component.pid, alive };
  });
  const port = new URL(process.env.NEXTAUTH_URL).port || "3000";
  const healthy = async (url) => {
    try {
      return (await fetch(url, { signal: AbortSignal.timeout(2000) })).ok;
    } catch {
      return false;
    }
  };
  const [web, search] = current
    ? await Promise.all([
        healthy(`http://127.0.0.1:${port}/signin`),
        process.env.MEILI_ADDR
          ? healthy(`${process.env.MEILI_ADDR.replace(/\/$/, "")}/health`)
          : Promise.resolve(true),
      ])
    : [false, false];
  const ready =
    !!current &&
    state?.phase === "running" &&
    components.length >= 2 &&
    components.every((component) => component.alive) &&
    web &&
    search;
  return {
    supervisorPid: current?.pid ?? null,
    phase: current ? (state?.phase ?? "starting") : "stopped",
    generation: state?.generation ?? null,
    components,
    checks: { web, search },
    ready,
  };
}

async function control() {
  const current = ownedRuntime();
  if (action === "backup") {
    if (process.env.ASSET_STORE_S3_BUCKET || process.env.ASSETS_DIR)
      throw new Error("Local backup requires assets inside DATA_DIR.");
    if (process.env.MEILI_ADDR !== "http://127.0.0.1:7700")
      throw new Error(
        "Local backup requires the workspace's local search server.",
      );
    const disabled = existsSync(disabledPath);
    action = "stop";
    await control();
    try {
      const { snapshot } = await import("./backup-store.mjs");
      const result = await snapshot({
        dataDir: resolve(process.env.DATA_DIR),
        meiliDir: resolve(root, ".local/meili"),
        destination: resolve(
          process.argv[3] ?? resolve(root, ".local/backups/full"),
        ),
        revision: execFileSync("git", ["rev-parse", "HEAD"], {
          cwd: root,
          encoding: "utf8",
          windowsHide: true,
        }).trim(),
      });
      writeFileSync(
        resolve(root, ".local/last-backup.json"),
        JSON.stringify(
          {
            ...result,
            verifiedAt: new Date().toISOString(),
            configurationIncluded: false,
          },
          null,
          2,
        ),
      );
      console.log(JSON.stringify(result, null, 2));
    } finally {
      if (current || !disabled) {
        action = "start";
        await control();
      }
      action = "backup";
    }
  } else if (action === "status") {
    console.log(JSON.stringify(await serviceStatus(current), null, 2));
  } else if (action === "stop") {
    mkdirSync(dirname(disabledPath), { recursive: true });
    writeFileSync(
      disabledPath,
      "Explicitly stopped; Start-Karakeep.cmd resumes automatic startup.\n",
    );
    if (current)
      execFileSync("taskkill.exe", ["/PID", String(current.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
    else stopOrphanedComponents();
    rmSync(statePath, { force: true });
    console.log("Karakeep stopped. Saved data was preserved.");
  } else if (action === "start" || action === "ensure") {
    if (action === "ensure" && existsSync(disabledPath)) {
      console.log("Karakeep remains explicitly stopped.");
      return;
    }
    if (action === "start") rmSync(disabledPath, { force: true });
    if (current) {
      const status = await serviceStatus(current);
      console.log(
        status.ready
          ? `Karakeep is ready: ${process.env.NEXTAUTH_URL}`
          : `Karakeep supervisor is running (${status.phase}); startup or recovery is not yet confirmed.`,
      );
    } else {
      stopOrphanedComponents();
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
      const deadline = Date.now() + 30000;
      while (Date.now() < deadline) {
        const running = ownedRuntime();
        if (!running) break;
        if ((await serviceStatus(running)).ready) {
          ready = true;
          break;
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
  } else throw new Error("Use start, stop, status or ensure.");
}

if (action === "status") await control();
else await withServiceControlLock(root, control);
