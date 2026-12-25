// Built from hook.ts and @agent-plugin/ezzs-way-rules by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  typedByUser
} from "./chunk-5QAOXHLR.mjs";
import {
  promptEvents
} from "./chunk-XDVN5BCV.mjs";
import {
  and,
  contentPattern
} from "./chunk-VJJMXKR2.mjs";
import "./chunk-DZJQHPRY.mjs";
import "./chunk-2UR44S2X.mjs";

// ../../../../node_modules/@agent-plugin/ezzs-way-rules/src/rules/infra.ts
var infraRules = [
  // Mined from virtual-care/infra + global CLAUDE.md (reminders-curator, 2026-07-10).
  {
    id: "infra-as-code-only",
    target: "prompt",
    events: promptEvents,
    when: and(
      typedByUser,
      contentPattern(
        /\b(infra|infrastructure|terraform|pulumi|provision|deploy(?:ment)?)\b/i
      ),
      contentPattern(
        /\b(cloud|gcp|gcloud|aws|azure|resources?|buckets?|vms?|clusters?|iam|service accounts?)\b/i
      )
    ),
    message: "Infrastructure changes go through the IaC tool (terraform/pulumi) following the existing infra patterns \u2014 never mutate cloud resources directly via console or raw CLI; IaC owns everything, not CI/CD or manual edits."
  }
];
export {
  infraRules
};
