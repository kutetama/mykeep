// Read-only remote-access preparation. Never installs software or changes network settings.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function remoteAccessPlan({
  origin,
  tailscaleInstalled = false,
  status = null,
  executable = "tailscale",
}) {
  const current = new URL(origin);
  const port = Number(current.port || 3000);
  const dns =
    typeof status?.Self?.DNSName === "string"
      ? status.Self.DNSName.replace(/\.$/, "")
      : "";
  const validDns = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+\.ts\.net$/i.test(dns);
  const connected = status?.BackendState === "Running" && validDns;
  const command = `& '${executable.replace(/'/g, "''")}'`;
  return {
    state: !tailscaleInstalled
      ? "needs_installation_and_login"
      : !connected
        ? "needs_login"
        : "ready_to_configure",
    currentOrigin: current.origin,
    proposedOrigin: connected ? `https://${dns}` : null,
    localTarget: `http://127.0.0.1:${port}`,
    changesApplied: false,
    commands: connected
      ? [
          `${command} serve --bg --https=443 http://127.0.0.1:${port}`,
          `${command} serve status --json`,
          `node scripts/set-public-origin.mjs https://${dns}`,
          "node scripts/local-service.mjs stop",
          "node scripts/local-service.mjs start",
        ]
      : [],
    requirements: [
      "노트북과 휴대폰에서 같은 Tailscale 계정으로 로그인",
      "개인 네트워크의 HTTPS 활성화",
      "앱을 실행하는 기기의 전원·네트워크 유지",
      "휴대폰 이동통신에서 HTTPS 로그인·저장·읽기 확인",
    ],
    docs: [
      "https://tailscale.com/docs/how-to/quickstart",
      "https://tailscale.com/docs/install/windows",
      "https://tailscale.com/docs/features/tailscale-serve",
    ],
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  process.loadEnvFile(resolve(root, ".env.local"));
  const executable = resolve(
    process.env.ProgramFiles ?? "C:/Program Files",
    "Tailscale/tailscale.exe",
  );
  const installed = existsSync(executable);
  let status = null;
  if (installed) {
    const result = spawnSync(executable, ["status", "--json"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 10000,
    });
    try {
      if (result.stdout) status = JSON.parse(result.stdout);
    } catch {
      /* Report login/configuration as unverified. */
    }
  }
  const plan = remoteAccessPlan({
    origin: process.env.NEXTAUTH_URL ?? "http://localhost:3000",
    tailscaleInstalled: installed,
    status,
    executable,
  });
  mkdirSync(resolve(root, ".local"), { recursive: true });
  writeFileSync(
    resolve(root, ".local/remote-access-plan.json"),
    JSON.stringify(plan, null, 2),
  );
  console.log(JSON.stringify(plan, null, 2));
}
