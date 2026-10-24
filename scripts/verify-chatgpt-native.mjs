import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const tools = JSON.parse(
  readFileSync(resolve(root, ".local/android-tools/paths.json"), "utf8"),
);
const java = resolve(process.env.JAVA_HOME ?? tools.javaHome, "bin");
const out = mkdtempSync(resolve(tmpdir(), "mykeep-chatgpt-test-"));
const module = resolve(root, "apps/mobile/modules/mykeep-chatgpt/android/src");
execFileSync(
  resolve(java, "javac"),
  [
    "-encoding",
    "UTF-8",
    "-d",
    out,
    resolve(module, "main/java/app/mykeep/chatgpt/LoopbackCallback.java"),
    resolve(module, "main/java/app/mykeep/chatgpt/RsaSignature.java"),
    resolve(module, "test/java/app/mykeep/chatgpt/ProtocolTest.java"),
  ],
  { stdio: "inherit", windowsHide: true },
);
execFileSync(
  resolve(java, "java"),
  ["-cp", out, "app.mykeep.chatgpt.ProtocolTest"],
  { stdio: "inherit", windowsHide: true },
);
