import { spawn, spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

class ServiceGroup {
  constructor(onChange) {
    this.records = new Set();
    this.onChange = onChange;
    this.stopping = false;
    this.done = new Promise((resolve) => {
      this.finish = resolve;
    });
  }

  snapshot() {
    return [...this.records]
      .filter((record) => !record.exited)
      .map((record) => ({ name: record.name, pid: record.child.pid ?? null }));
  }

  run(name, command, args, options = {}, persistent = true) {
    if (this.stopping) throw new Error("Runtime is stopping");
    const child = spawn(command, args, { ...options, windowsHide: true });
    const record = { name, child, exited: false };
    record.exit = new Promise((resolve) => {
      let settled = false;
      const settle = (code, signal = null) => {
        if (settled) return;
        settled = true;
        record.exited = true;
        resolve({ code: code ?? 1, signal });
        this.onChange(this.snapshot());
        if (!this.stopping && (persistent || code !== 0)) {
          this.failure = { component: name, code: code || 1, signal };
          this.finish(this.failure);
        }
      };
      child.once("error", () => settle(1));
      child.once("exit", settle);
    });
    this.records.add(record);
    this.onChange(this.snapshot());
    return record;
  }

  stop() {
    if (this.stopped) return this.stopped;
    this.stopping = true;
    this.stopped = (async () => {
      for (const record of this.records) {
        if (record.exited || !record.child.pid) continue;
        if (process.platform === "win32") {
          const result = spawnSync(
            "taskkill.exe",
            ["/PID", String(record.child.pid), "/T", "/F"],
            { windowsHide: true, stdio: "ignore", timeout: 5000 },
          );
          if (result.error) record.child.kill("SIGKILL");
        } else record.child.kill("SIGTERM");
      }
      const complete = Promise.all(
        [...this.records].map((record) => record.exit),
      ).then(() => true);
      const timer = new AbortController();
      const result = await Promise.race([
        complete,
        delay(5000, false, { signal: timer.signal }).catch(() => false),
      ]);
      timer.abort();
      if (!result) throw new Error("Managed child shutdown timed out");
    })();
    return this.stopped;
  }
}

export async function superviseLocal({
  start,
  signal,
  restart = true,
  onState = () => {},
  initialDelayMs = 1000,
  maxDelayMs = 60000,
  stableMs = 120000,
}) {
  let generation = 0;
  let failures = 0;
  while (!signal.aborted) {
    generation++;
    let state = { phase: "starting", generation, components: [] };
    const publish = (values) => {
      state = { ...state, ...values };
      onState(state);
    };
    const group = new ServiceGroup((components) => publish({ components }));
    const started = Date.now();
    let outcome;
    let cleanupFailed = false;
    const abort = () => {
      group.finish({ component: null, code: 0, signal: "shutdown" });
      void group.stop().catch(() => {});
    };
    signal.addEventListener("abort", abort, { once: true });
    publish({});
    try {
      await start(group);
      if (!signal.aborted) {
        publish({ phase: "running" });
        outcome = await group.done;
      }
    } catch {
      outcome = group.failure ?? {
        component: "startup",
        code: 1,
        signal: null,
      };
    } finally {
      try {
        await group.stop();
      } catch {
        publish({ phase: "failed", reason: "shutdown_timeout" });
        signal.removeEventListener("abort", abort);
        cleanupFailed = true;
      }
      signal.removeEventListener("abort", abort);
    }
    if (cleanupFailed) return 1;
    if (signal.aborted) {
      publish({ phase: "stopped", components: [] });
      return 0;
    }
    if (!restart) {
      publish({ phase: "failed", failure: outcome, components: [] });
      return outcome?.code || 1;
    }
    failures = Date.now() - started >= stableMs ? 0 : failures + 1;
    const retryMs = Math.min(
      maxDelayMs,
      initialDelayMs * 2 ** Math.min(Math.max(failures - 1, 0), 10),
    );
    publish({
      phase: "recovering",
      failure: outcome,
      components: [],
      retryAt: new Date(Date.now() + retryMs).toISOString(),
    });
    try {
      await delay(retryMs, undefined, { signal });
    } catch {
      /* Shutdown cancels recovery. */
    }
  }
  onState({ phase: "stopped", generation, components: [] });
  return 0;
}
