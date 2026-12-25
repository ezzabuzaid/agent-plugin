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
  load("change-safety.ts", () => import("./change-safety-MLTXONBK.mjs")),
  load("collaboration.ts", () => import("./collaboration-KX3YSTT2.mjs")),
  load("defaults.ts", () => import("./defaults-KN3QIYZO.mjs")),
  load("dialog.ts", () => import("./dialog-J6GY2B5H.mjs")),
  load("evidence.ts", () => import("./evidence-H7XJ4EOH.mjs")),
  load("failures.ts", () => import("./failures-R4U2S7A7.mjs")),
  load("frontend.ts", () => import("./frontend-SJZJP2AY.mjs")),
  load("infra.ts", () => import("./infra-5WHYC663.mjs")),
  load("memory.ts", () => import("./memory-3U42D3LT.mjs")),
  load("records.ts", () => import("./records-2EVLYMRT.mjs")),
  load("scope.ts", () => import("./scope-DWOB5GLY.mjs")),
  load("stop.ts", () => import("./stop-VCFCCGWR.mjs")),
  load("subagents.ts", () => import("./subagents-EMPK7KQN.mjs")),
  load("testing.ts", () => import("./testing-JNBWWSBM.mjs")),
  load("verification.ts", () => import("./verification-AF37Z6UA.mjs"))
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
