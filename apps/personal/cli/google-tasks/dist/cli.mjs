import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  external_exports
} from "./chunks/chunk-VDF536B7.mjs";
import "./chunks/chunk-JVZTSKKL.mjs";

// src/launch.ts
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
function nativeSet(data) {
  const installer = fileURLToPath(
    new URL("../../../hooks/native-deps/install.ts", import.meta.url)
  );
  try {
    return execFileSync(process.execPath, [installer, "ensure", data], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"]
    }).trim();
  } catch (error) {
    if (Error.isError(error) && "status" in error && error.status === 1)
      process.exit(1);
    throw error;
  }
}
if (process.env.CLAUDE_PLUGIN_DATA !== void 0 && process.env.CLAUDE_PLUGIN_DATA !== "") {
  const folder = nativeSet(process.env.CLAUDE_PLUGIN_DATA);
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
  await import("./main.mjs");
} catch (error) {
  if (process.env.CLAUDE_PLUGIN_DATA !== void 0 && process.env.CLAUDE_PLUGIN_DATA !== "" || !(Error.isError(error) && "code" in error) || error.code !== "ERR_MODULE_NOT_FOUND")
    throw error;
  process.stderr.write(
    `${error.message}
CLAUDE_PLUGIN_DATA is not set, so the packages resolve from the checkout's node_modules. From the personal plugin, run the google-tasks command.
`
  );
  process.exit(1);
}
