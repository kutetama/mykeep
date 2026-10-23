// Current-user Task Scheduler integration. No administrator privileges, password,
// execution-policy changes, power settings, or network changes are needed.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const action = process.argv[2] ?? "status";
if (process.platform !== "win32")
  throw new Error("This helper requires Windows.");
if (!["install", "remove", "status", "run"].includes(action))
  throw new Error("Use install, remove, status or run.");
if (
  action === "install" &&
  (!existsSync(resolve(root, ".env.local")) ||
    !existsSync(resolve(root, "apps/web/.next/BUILD_ID")))
)
  throw new Error(
    "Configure and build the local application before enabling startup.",
  );
const quote = (value) => `'${value.replace(/'/g, "''")}'`;
const hash = createHash("sha256")
  .update(root.toLowerCase())
  .digest("hex")
  .slice(0, 12);
const name = `Karakeep-Local-${hash}`;
const powershell = resolve(
  process.env.SystemRoot ?? "C:/Windows",
  "System32/WindowsPowerShell/v1.0/powershell.exe",
);
const launcher = resolve(root, "scripts/local-service.mjs");
const log = resolve(root, ".local/autostart.log");
const command = `& ${quote(process.execPath)} ${quote(launcher)} ensure *>> ${quote(log)}; exit $LASTEXITCODE`;
// Base64 encodes only these fixed executable paths and the ensure command. It
// carries no credentials and avoids nested Windows/PowerShell quoting mistakes.
const argumentsText = `-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ${Buffer.from(command, "utf16le").toString("base64")}`;
const script = `
$ErrorActionPreference = 'Stop'
$taskName = ${quote(name)}
$taskRoot = ${quote(root)}
$taskArguments = ${quote(argumentsText)}
$taskPowerShell = ${quote(powershell)}
$taskUser = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$taskExisting = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($taskExisting) {
  $taskOwnerId = $taskExisting.Principal.UserId
  $taskOwnerSid = if ($taskOwnerId -match '^S-1-') { $taskOwnerId } else { ([Security.Principal.NTAccount]::new($taskOwnerId)).Translate([Security.Principal.SecurityIdentifier]).Value }
  $taskExistingAction = @($taskExisting.Actions)
  if ($taskExistingAction.Count -ne 1 -or $taskExistingAction[0].Execute -ne $taskPowerShell -or
      $taskExistingAction[0].Arguments -ne $taskArguments -or
      [string]$taskExisting.Principal.LogonType -ne 'Interactive' -or
      [string]$taskExisting.Principal.RunLevel -ne 'Limited' -or
      $taskOwnerSid -ne [Security.Principal.WindowsIdentity]::GetCurrent().User.Value) {
    throw 'A task with this name has a different owner or action; refusing to change it.'
  }
}
switch (${quote(action)}) {
  'install' {
    $taskAction = New-ScheduledTaskAction -Execute $taskPowerShell -Argument $taskArguments -WorkingDirectory $taskRoot
    $taskPrincipal = New-ScheduledTaskPrincipal -UserId $taskUser -LogonType Interactive -RunLevel Limited
    $taskLogon = New-ScheduledTaskTrigger -AtLogOn -User $taskUser
    $taskPeriodic = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1)
    $taskSettings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    $taskDefinition = New-ScheduledTask -Action $taskAction -Principal $taskPrincipal -Trigger @($taskLogon, $taskPeriodic) -Settings $taskSettings -Description "Resume this workspace's local Karakeep while the current user is logged on. Explicit Stop remains stopped."
    Register-ScheduledTask -TaskName $taskName -InputObject $taskDefinition -Force | Out-Null
  }
  'remove' { if ($taskExisting) { Unregister-ScheduledTask -TaskName $taskName -Confirm:$false } }
  'run' {
    if (!$taskExisting) { throw 'The workspace startup task is not installed.' }
    Start-ScheduledTask -TaskName $taskName
  }
}
$taskCurrent = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($taskCurrent) {
  $taskInfo = Get-ScheduledTaskInfo -TaskName $taskName
  [pscustomobject]@{
    TaskName = $taskName
    Installed = $true
    State = [string]$taskCurrent.State
    User = $taskCurrent.Principal.UserId
    LogonType = [string]$taskCurrent.Principal.LogonType
    RunLevel = [string]$taskCurrent.Principal.RunLevel
    LastRunTime = $taskInfo.LastRunTime.ToUniversalTime().ToString('o')
    LastResult = $taskInfo.LastTaskResult
    NextRunTime = $taskInfo.NextRunTime.ToUniversalTime().ToString('o')
    ExplicitlyStopped = Test-Path -LiteralPath (Join-Path $taskRoot '.local/service-disabled')
    Limit = 'Requires this user to be logged on and the laptop to be powered on and awake.'
  } | ConvertTo-Json
} else {
  [pscustomobject]@{ TaskName = $taskName; Installed = $false } | ConvertTo-Json
}
`;
console.log(
  execFileSync(
    powershell,
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { encoding: "utf8", windowsHide: true, timeout: 30000 },
  ).trim(),
);
