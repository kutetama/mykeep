// Hourly check; creates at most one full snapshot per 24 hours. Runs only while
// this user is logged in, without waking the notebook or changing power policy.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const action = process.argv[2] ?? "status";
if (
  process.platform !== "win32" ||
  !["install", "status", "remove", "run"].includes(action)
)
  throw new Error("Use install, status, run or remove on Windows.");
const quote = (value) => `'${value.replaceAll("'", "''")}'`;
const name = `Karakeep-Backup-${createHash("sha256").update(root.toLowerCase()).digest("hex").slice(0, 12)}`;
const executable = resolve(
  process.env.SystemRoot ?? "C:/Windows",
  "System32/WindowsPowerShell/v1.0/powershell.exe",
);
const command = `& ${quote(process.execPath)} ${quote(resolve(root, "scripts/local-backup.mjs"))} ensure *>> ${quote(resolve(root, ".local/backup.log"))}; exit $LASTEXITCODE`;
const args = `-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ${Buffer.from(command, "utf16le").toString("base64")}`;
const script = `
$ErrorActionPreference = 'Stop'
$name = ${quote(name)}
$executable = ${quote(executable)}
$arguments = ${quote(args)}
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$existing = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
if ($existing) {
  $owner = $existing.Principal.UserId
  $ownerSid = if ($owner -match '^S-1-') { $owner } else { ([Security.Principal.NTAccount]::new($owner)).Translate([Security.Principal.SecurityIdentifier]).Value }
  if (@($existing.Actions).Count -ne 1 -or $existing.Actions[0].Execute -ne $executable -or $existing.Actions[0].Arguments -ne $arguments -or $ownerSid -ne [Security.Principal.WindowsIdentity]::GetCurrent().User.Value -or [string]$existing.Principal.RunLevel -ne 'Limited' -or [string]$existing.Principal.LogonType -ne 'Interactive') { throw 'Backup task owner or action differs; refusing to change it.' }
}
switch (${quote(action)}) {
  'install' {
    $taskAction = New-ScheduledTaskAction -Execute $executable -Argument $arguments -WorkingDirectory ${quote(root)}
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Hours 1)
    $logon = New-ScheduledTaskTrigger -AtLogOn -User $user
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
    Register-ScheduledTask -TaskName $name -Action $taskAction -Principal $principal -Trigger @($trigger,$logon) -Settings $settings -Description 'Verified local full backup at most once every 24 hours; pauses during explicit Stop.' -Force | Out-Null
  }
  'remove' { if ($existing) { Unregister-ScheduledTask -TaskName $name -Confirm:$false } }
  'run' { if (!$existing) { throw 'Backup task is not installed.' }; Start-ScheduledTask -TaskName $name }
}
$task = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
if ($task) {
  $info = Get-ScheduledTaskInfo -TaskName $name
  [pscustomobject]@{ taskName=$name; installed=$true; state=[string]$task.State; lastResult=$info.LastTaskResult; nextRun=$info.NextRunTime } | ConvertTo-Json -Compress
} else { [pscustomobject]@{ taskName=$name; installed=$false } | ConvertTo-Json -Compress }
`;
console.log(
  execFileSync(
    executable,
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { encoding: "utf8", windowsHide: true },
  ).trim(),
);
