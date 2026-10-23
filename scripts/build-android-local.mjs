import { spawnSync, execFileSync } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
} from "node:fs";
import { createRequire } from "node:module";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const mobile = resolve(root, "apps/mobile");
const local = resolve(root, ".local");
const portableFile = resolve(local, "android-tools/paths.json");
const portable = existsSync(portableFile)
  ? JSON.parse(readFileSync(portableFile, "utf8"))
  : {};
const javaHome = process.env.JAVA_HOME ?? portable.javaHome;
const sdkRoot =
  process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? portable.sdkRoot;
if (!javaHome || !sdkRoot)
  throw new Error(
    "JAVA_HOME and ANDROID_HOME are required. See docs/ANDROID_APP.md.",
  );
const env = {
  ...process.env,
  JAVA_HOME: javaHome,
  ANDROID_HOME: sdkRoot,
  ANDROID_SDK_ROOT: sdkRoot,
  GRADLE_USER_HOME:
    process.env.GRADLE_USER_HOME ?? resolve(homedir(), ".cache/mykeep/g"),
  EXPO_NO_TELEMETRY: "1",
  CI: "1",
  SENTRY_DISABLE_AUTO_UPLOAD: "true",
  NODE_ENV: "production",
  MYKEEP_CXX_ROOT: resolve(homedir(), ".cache/mykeep/android-cxx"),
};
mkdirSync(env.MYKEEP_CXX_ROOT, { recursive: true });
function run(command, args, cwd = mobile, capture = false) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    windowsHide: true,
    encoding: "utf8",
    stdio: capture ? "pipe" : "inherit",
    shell: false,
  });
  if (result.error || result.status !== 0)
    throw new Error(
      `${command} failed (${result.status ?? result.error?.message})${capture ? `: ${result.stderr}` : ""}`,
    );
  return result.stdout;
}
const require = createRequire(resolve(mobile, "package.json"));
const expo = resolve(dirname(require.resolve("expo/package.json")), "bin/cli");
// Deliberately never uses prebuild --clean, deploys to a device, or changes OS settings.
run(process.execPath, [
  expo,
  "prebuild",
  "--platform",
  "android",
  "--no-install",
  "--no-clean",
]);
const gradle = resolve(
  mobile,
  "android",
  process.platform === "win32" ? "gradlew.bat" : "gradlew",
);
const gradleArgs = [
  ":app:assembleRelease",
  "-PreactNativeArchitectures=arm64-v8a",
  "--no-daemon",
  "--max-workers=2",
  "--console=plain",
];
if (process.platform === "win32") {
  // A fixed batch file and fixed arguments; no user text or secrets enter cmd.
  run(
    process.env.ComSpec ?? "C:\\Windows\\System32\\cmd.exe",
    ["/d", "/c", "gradlew.bat", ...gradleArgs],
    resolve(mobile, "android"),
  );
} else run(gradle, gradleArgs, resolve(mobile, "android"));
const signing = resolve(local, "android-signing");
mkdirSync(signing, { recursive: true });
const credentials = resolve(signing, "credentials.json");
if (!existsSync(credentials))
  writeFileSync(
    credentials,
    JSON.stringify({ password: randomBytes(32).toString("base64url") }),
    { mode: 0o600 },
  );
env.MYKEEP_SIGNING_PASSWORD = JSON.parse(
  readFileSync(credentials, "utf8"),
).password;
const keystore = resolve(signing, "mykeep.jks");
if (!existsSync(keystore))
  run(
    resolve(
      javaHome,
      "bin",
      process.platform === "win32" ? "keytool.exe" : "keytool",
    ),
    [
      "-genkeypair",
      "-keystore",
      keystore,
      "-alias",
      "mykeep",
      "-keyalg",
      "RSA",
      "-keysize",
      "3072",
      "-validity",
      "10000",
      "-storepass:env",
      "MYKEEP_SIGNING_PASSWORD",
      "-keypass:env",
      "MYKEEP_SIGNING_PASSWORD",
      "-dname",
      "CN=mykeep Personal",
    ],
    signing,
    true,
  );
const apksignerJar = resolve(sdkRoot, "build-tools/36.0.0/lib/apksigner.jar");
const java = resolve(
  javaHome,
  "bin",
  process.platform === "win32" ? "java.exe" : "java",
);
// Candidate builds can be executed before replacing the download served to users.
const outputDir = resolve(
  local,
  process.argv.includes("--candidate") ? "releases/candidate" : "releases",
);
mkdirSync(outputDir, { recursive: true });
const output = resolve(outputDir, "mykeep-android.apk");
run(
  java,
  [
    "-jar",
    apksignerJar,
    "sign",
    "--ks",
    keystore,
    "--ks-key-alias",
    "mykeep",
    "--ks-pass",
    "env:MYKEEP_SIGNING_PASSWORD",
    "--key-pass",
    "env:MYKEEP_SIGNING_PASSWORD",
    "--out",
    output + ".pending",
    resolve(mobile, "android/app/build/outputs/apk/release/app-release.apk"),
  ],
  mobile,
  true,
);
const certificate = run(
  java,
  [
    "-jar",
    apksignerJar,
    "verify",
    "--verbose",
    "--print-certs",
    output + ".pending",
  ],
  mobile,
  true,
);
const badging = run(
  resolve(
    sdkRoot,
    "build-tools/36.0.0",
    process.platform === "win32" ? "aapt.exe" : "aapt",
  ),
  ["dump", "badging", output + ".pending"],
  mobile,
  true,
);
if (
  !badging.includes("package: name='app.kutetama.mykeep'") ||
  !badging.includes("native-code: 'arm64-v8a'")
)
  throw new Error("Unexpected Android package/ABI");
if (
  badging.includes("android.permission.RECORD_AUDIO") ||
  badging.includes("application-debuggable")
)
  throw new Error("Unexpected microphone permission or debug build");
renameSync(output + ".pending", output);
const bytes = readFileSync(output);
const sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], {
  cwd: root,
  encoding: "utf8",
}).trim();
writeFileSync(
  resolve(outputDir, "mykeep-android.json"),
  JSON.stringify(
    {
      builtAt: new Date().toISOString(),
      sourceCommit,
      package: "app.kutetama.mykeep",
      architecture: "arm64-v8a",
      sha256: createHash("sha256").update(bytes).digest("hex"),
      bytes: bytes.length,
      certificate,
      badging,
    },
    null,
    2,
  ),
);
console.log(
  `Verified signed APK: ${output} (${Math.round(bytes.length / 1024 / 1024)} MiB)`,
);
