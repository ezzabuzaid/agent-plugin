// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import "./chunk-2UR44S2X.mjs";

// ../../../../node_modules/@agent-plugin/ezzs-way-rules/src/rules/index.ts
async function load(file, importModule) {
  try {
    return await importModule();
  } catch (error) {
    process.stderr.write(
      `ezzs-way-of-coding: rules/${file} failed to load, its rules are off: ${Error.isError(error) ? error.message : String(error)}
`
    );
    return void 0;
  }
}
var [
  changeSafety,
  collaboration,
  defaults,
  dialog,
  evidence,
  failures,
  frontend,
  infra,
  memory,
  records,
  scope,
  stop,
  subagents,
  testing,
  verification
] = await Promise.all([
  load("change-safety.ts", () => import("./change-safety-GMAMPZXK.mjs")),
  load("collaboration.ts", () => import("./collaboration-7EAQL2EZ.mjs")),
  load("defaults.ts", () => import("./defaults-ULYEHIDS.mjs")),
  load("dialog.ts", () => import("./dialog-J6GY2B5H.mjs")),
  load("evidence.ts", () => import("./evidence-QHEJBRNR.mjs")),
  load("failures.ts", () => import("./failures-WRFYQTSF.mjs")),
  load("frontend.ts", () => import("./frontend-J7RELTHH.mjs")),
  load("infra.ts", () => import("./infra-63AQ636K.mjs")),
  load("memory.ts", () => import("./memory-3U42D3LT.mjs")),
  load("records.ts", () => import("./records-2EVLYMRT.mjs")),
  load("scope.ts", () => import("./scope-XTDXDUR3.mjs")),
  load("stop.ts", () => import("./stop-KZD44OLQ.mjs")),
  load("subagents.ts", () => import("./subagents-EMPK7KQN.mjs")),
  load("testing.ts", () => import("./testing-MZHF3FQN.mjs")),
  load("verification.ts", () => import("./verification-R6RR7DZB.mjs"))
]);
var reminderRules = [
  ...defaults?.defaultsRules ?? [],
  ...evidence?.evidenceRules ?? [],
  ...changeSafety?.changeSafetyRules ?? [],
  ...testing?.testingRules ?? [],
  ...collaboration?.collaborationRules ?? [],
  ...scope?.scopeRules ?? [],
  ...frontend?.frontendRules ?? [],
  ...infra?.infraRules ?? [],
  ...failures?.failuresRules ?? [],
  ...verification?.verificationRules ?? [],
  ...stop?.stopRules ?? []
];
var guardRules = [
  ...verification?.verificationGuards ?? [],
  ...memory?.memoryGuards ?? [],
  ...subagents?.subagentGuards ?? [],
  ...dialog?.dialogGuards ?? [],
  ...records?.recordGuards ?? []
];
var ezzsWayOfCodingConfig = {
  reminders: reminderRules,
  guards: guardRules
};
export {
  ezzsWayOfCodingConfig
};
