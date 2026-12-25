import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  external_exports
} from "./chunks/chunk-UZK2D3FD.mjs";
import "./chunks/chunk-JVZTSKKL.mjs";

// memory/launch.ts
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
function nativeSet(data2) {
  const installer = fileURLToPath(
    new URL("../../../hooks/native-deps/install.ts", import.meta.url)
  );
  try {
    return execFileSync(process.execPath, [installer, "ensure", data2], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"]
    }).trim();
  } catch (error) {
    if (Error.isError(error) && "status" in error && error.status === 1)
      process.exit(1);
    throw error;
  }
}
var data = process.env.CLAUDE_PLUGIN_DATA;
if (data !== void 0 && data !== "") {
  const folder = nativeSet(data);
  const { dependencies } = external_exports.object({ dependencies: external_exports.record(external_exports.string(), external_exports.string()) }).parse(JSON.parse(readFileSync(join(folder, "package.json"), "utf8")));
  const names = Object.keys(dependencies);
  const parentURL = pathToFileURL(join(folder, "package.json")).href;
  registerHooks({
    resolve: (specifier, context, nextResolve) => {
      if (!names.some(
        (name) => specifier === name || specifier.startsWith(`${name}/`)
      ))
        return nextResolve(specifier, context);
      return context.conditions.includes("require") ? nextResolve(join(folder, "node_modules", specifier), context) : nextResolve(specifier, { ...context, parentURL });
    }
  });
}
try {
  await import("./chunks/cli-VSDB2H5S.mjs");
} catch (error) {
  if (data !== void 0 && data !== "" || !(Error.isError(error) && "code" in error) || error.code !== "ERR_MODULE_NOT_FOUND")
    throw error;
  process.stderr.write(
    `${error.message}
CLAUDE_PLUGIN_DATA is not set, so the packages resolve from the node_modules beside the skill. From the personal plugin, run the command as SKILL.md writes it.
`
  );
  process.exit(1);
}
