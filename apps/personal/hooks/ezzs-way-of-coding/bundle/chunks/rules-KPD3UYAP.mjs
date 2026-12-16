// Built from hook.ts and rules/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import "./chunk-66BOEFZ3.mjs";

// rules/index.ts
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
  load("change-safety.ts", () => import("./change-safety-FKO5J6AJ.mjs")),
  load("collaboration.ts", () => import("./collaboration-NV73IVYQ.mjs")),
  load("defaults.ts", () => import("./defaults-6VHDXPKY.mjs")),
  load("dialog.ts", () => import("./dialog-G2A4H24E.mjs")),
  load("evidence.ts", () => import("./evidence-NBZOZPPL.mjs")),
  load("failures.ts", () => import("./failures-HYSCDPPK.mjs")),
  load("frontend.ts", () => import("./frontend-7RBTFVTR.mjs")),
  load("infra.ts", () => import("./infra-TCORBH6Y.mjs")),
  load("memory.ts", () => import("./memory-V77ZUPTS.mjs")),
  load("records.ts", () => import("./records-ZDI3TDUN.mjs")),
  load("scope.ts", () => import("./scope-A3AEDMZH.mjs")),
  load("stop.ts", () => import("./stop-7X4YKBR2.mjs")),
  load("subagents.ts", () => import("./subagents-MCT6C5QN.mjs")),
  load("testing.ts", () => import("./testing-T5DKMXBJ.mjs")),
  load("verification.ts", () => import("./verification-H34FO752.mjs"))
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
  ezzsWayOfCodingConfig,
  guardRules,
  reminderRules
};
