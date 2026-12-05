// Built from hook.ts and rules/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  typedByUser
} from "./chunk-EFD5S43J.mjs";
import {
  promptEvents
} from "./chunk-4XOMYMQU.mjs";
import {
  and,
  contentPattern
} from "./chunk-RGYLUK5V.mjs";
import "./chunk-GSEBAQ72.mjs";
import "./chunk-66BOEFZ3.mjs";

// rules/infra.ts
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
