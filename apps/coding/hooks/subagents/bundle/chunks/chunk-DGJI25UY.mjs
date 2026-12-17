// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  require_dist
} from "./chunk-OB2PXJHX.mjs";
import {
  codeOf
} from "./chunk-HFXJQWYZ.mjs";
import {
  __toESM
} from "./chunk-KTVEKAIS.mjs";

// node_modules/@deepagents/trajectory/dist/index.js
import { readFile, readdir } from "node:fs/promises";
import { join as join2 } from "node:path";
import { basename, dirname, join } from "node:path";
var import_yaml = __toESM(require_dist(), 1);
import { join as join4 } from "node:path";
var ATIF_SCHEMA_VERSION = "ATIF-v1.8";
var SessionReadError = class extends Error {
  name = "SessionReadError";
  path;
  constructor(path, message, options) {
    super(`${message}: ${path}`, options);
    this.path = path;
  }
};
function* walkSteps(trajectory) {
  const trajectoryId = trajectory.trajectory_id ?? trajectory.session_id;
  if (trajectoryId == null) {
    throw new TypeError(
      "the trajectory has neither a trajectory_id nor a session_id"
    );
  }
  for (const step of trajectory.steps) yield { trajectoryId, step };
  for (const subagent of trajectory.subagent_trajectories ?? []) {
    yield* walkSteps(subagent);
  }
}
var INTERRUPTS = /* @__PURE__ */ new Map([
  ["[Request interrupted by user]", "response"],
  ["[Request interrupted by user for tool use]", "tool_use"]
]);
var PASTED = /<pasted_content(?:\s[^>]*)?>([\s\S]*?)<\/pasted_content(?:\s[^>]*)?>/g;
function claudeCodeInterrupts(trajectory) {
  return [...walkSteps(trajectory)].flatMap(({ trajectoryId, step }) => {
    const during = interruptDuring(step);
    return during ? [{ trajectoryId, stepId: step.step_id, during }] : [];
  });
}
function claudeCodeToolDenials(trajectory) {
  return [...callResults(trajectory)].flatMap(
    (call) => {
      const denialKind = call.claudeCode?.tool_denial_kind;
      if (typeof denialKind !== "string") return [];
      const text3 = textOf(call.result.content);
      const decision = rejection(record(call.claudeCode?.permission_decision));
      const located = {
        trajectoryId: call.trajectoryId,
        stepId: call.stepId,
        toolCallId: call.toolCallId,
        tool: call.tool
      };
      if (decision?.reasonType === "hook") {
        const event = decision.reasonCode?.replace(/^hook:/, "") ?? "";
        const prefix = `${event}:${call.tool} hook error: `;
        return [
          {
            kind: "hook",
            ...located,
            event,
            reason: text3.startsWith(prefix) ? text3.slice(prefix.length) : text3
          }
        ];
      }
      return [
        {
          kind: "permission",
          ...located,
          denialKind,
          ...decision ? { decision } : {},
          message: text3
        }
      ];
    }
  );
}
function claudeCodeAnswers(trajectory) {
  return [...callResults(trajectory)].flatMap((call) => {
    if (call.tool !== "AskUserQuestion") return [];
    if (call.claudeCode?.tool_denial_kind !== void 0) return [];
    const result = record(call.claudeCode?.tool_use_result);
    const answers = record(result?.answers);
    if (!answers) return [];
    const annotations = record(result?.annotations);
    const questions = Array.isArray(result?.questions) ? result.questions : [];
    return [
      {
        trajectoryId: call.trajectoryId,
        stepId: call.stepId,
        toolCallId: call.toolCallId,
        answers: questions.flatMap((entry) => {
          const question = record(entry)?.question;
          if (typeof question !== "string") return [];
          const chosen = answers[question];
          if (typeof chosen !== "string") return [];
          const notes = record(annotations?.[question])?.notes;
          return [
            {
              question,
              answer: chosen,
              ...typeof notes === "string" ? { notes } : {}
            }
          ];
        })
      }
    ];
  });
}
function claudeCodePrompts(trajectory) {
  return [...walkSteps(trajectory)].flatMap(
    ({ trajectoryId, step }) => {
      if (step.source !== "user" || typeof step.message !== "string") return [];
      const origin = record(step.extra?.claude_code)?.origin;
      if (origin !== void 0 && origin !== "human") return [];
      const located = { trajectoryId, stepId: step.step_id };
      const message = step.message;
      const bash = /^\s*<bash-input>([\s\S]*?)<\/bash-input>/.exec(message);
      if (bash) return [{ form: "bash", ...located, text: bash[1] ?? "" }];
      const name = /<command-name>([\s\S]*?)<\/command-name>/.exec(message);
      if (name && /^\s*<command-(?:name|message)>/.test(message)) {
        const command = name[1] ?? "";
        const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(message)?.[1] ?? "";
        return [
          {
            form: "command",
            ...located,
            text: args === "" ? command : `${command} ${args}`,
            name: command,
            args
          }
        ];
      }
      if (origin !== "human") return [];
      const pasted = [];
      const text3 = message.replace(PASTED, (_block, content) => {
        pasted.push(content.trim());
        return "";
      });
      return [{ form: "typed", ...located, text: text3.trim(), pasted }];
    }
  );
}
function interruptDuring(step) {
  if (step.source !== "user" || typeof step.message !== "string") {
    return void 0;
  }
  if (record(step.extra?.claude_code)?.origin !== void 0) return void 0;
  return INTERRUPTS.get(step.message);
}
function* callResults(trajectory) {
  for (const { trajectoryId, step } of walkSteps(trajectory)) {
    if (step.source !== "agent") continue;
    for (const result of step.observation?.results ?? []) {
      const toolCallId = result.source_call_id ?? "";
      yield {
        trajectoryId,
        stepId: step.step_id,
        toolCallId,
        tool: step.tool_calls?.find((call) => call.tool_call_id === toolCallId)?.function_name ?? "",
        result,
        claudeCode: record(result.extra?.claude_code)
      };
    }
  }
}
function rejection(decision) {
  if (decision?.decision !== "reject" || typeof decision.source !== "string") {
    return void 0;
  }
  const optional = ["reasonType", "reasonCode", "ruleSource", "classifierCategory"].flatMap((key) => {
    const value = decision[key];
    return typeof value === "string" ? [[key, value]] : [];
  });
  return {
    decision: "reject",
    source: decision.source,
    ...Object.fromEntries(optional)
  };
}
function textOf(content) {
  if (typeof content === "string") return content;
  return (content ?? []).flatMap((part) => part.type === "text" ? [part.text] : []).join("\n");
}
function record(value) {
  return isRecord(value) ? value : void 0;
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
var claudeCodeFacts = {
  interrupts: (trajectory) => claudeCodeInterrupts(trajectory).map(({ trajectoryId, stepId }) => ({
    trajectoryId,
    stepId
  })),
  toolDenials: (trajectory) => claudeCodeToolDenials(trajectory).map((denial) => ({
    trajectoryId: denial.trajectoryId,
    stepId: denial.stepId,
    toolCallId: denial.toolCallId,
    tool: denial.tool,
    by: denial.kind,
    reason: denial.kind === "hook" ? denial.reason : denial.message
  })),
  answers: (trajectory) => claudeCodeAnswers(trajectory).map(({ trajectoryId, stepId, answers }) => ({
    trajectoryId,
    stepId,
    answers
  })),
  prompts: (trajectory) => claudeCodePrompts(trajectory).map(
    ({ trajectoryId, stepId, form, text: text3 }) => ({
      trajectoryId,
      stepId,
      form,
      text: text3
    })
  )
};
var SUBAGENT_FILE = /^agent-(.+)\.jsonl$/;
var placeInChain = /* @__PURE__ */ Symbol("placeInChain");
var ClaudeCodeSession = class _ClaudeCodeSession {
  sessionId;
  transcriptPath;
  /** The run this segment belongs to: the first session id of its /clear chain (ADR 0007). */
  runId;
  /** The next segment's transcript, when the chain continues after this one. */
  continuedBy;
  constructor(sessionId, transcriptPath, runId, continuedBy) {
    this.sessionId = sessionId;
    this.transcriptPath = transcriptPath;
    this.runId = runId;
    this.continuedBy = continuedBy;
  }
  /** The session of a main transcript path, such as a hook's `transcript_path`. */
  static fromTranscriptPath(path) {
    const name = basename(path);
    if (!name.endsWith(".jsonl") || basename(dirname(path)) === "subagents") {
      throw new TypeError(
        `not a Claude Code main transcript (expected <session-id>.jsonl; a subagent file is a ClaudeCodeSubagent): ${path}`
      );
    }
    const sessionId = name.slice(0, -".jsonl".length);
    return new _ClaudeCodeSession(sessionId, path, sessionId, void 0);
  }
  /** The chain gives each segment its run and its successor. */
  static [placeInChain](session, runId, continuedBy) {
    return new _ClaudeCodeSession(
      session.sessionId,
      session.transcriptPath,
      runId,
      continuedBy
    );
  }
  /** The folder that holds this session's subagent transcripts. */
  get subagentsPath() {
    return join(dirname(this.transcriptPath), this.sessionId, "subagents");
  }
};
var ClaudeCodeSubagent = class _ClaudeCodeSubagent {
  agentId;
  /** The session that started this subagent. */
  sessionId;
  transcriptPath;
  constructor(agentId, sessionId, transcriptPath) {
    this.agentId = agentId;
    this.sessionId = sessionId;
    this.transcriptPath = transcriptPath;
  }
  /** The subagent of a subagent transcript path, such as a hook's `agent_transcript_path`. */
  static fromTranscriptPath(path) {
    const match = SUBAGENT_FILE.exec(basename(path));
    const subagents = dirname(path);
    if (!match || basename(subagents) !== "subagents") {
      throw new TypeError(
        `not a Claude Code subagent transcript (expected <session-id>/subagents/agent-<id>.jsonl): ${path}`
      );
    }
    return new _ClaudeCodeSubagent(match[1], basename(dirname(subagents)), path);
  }
  /** The `.meta.json` file beside the transcript, which names the call that spawned it. */
  get metaPath() {
    return this.transcriptPath.replace(/\.jsonl$/, ".meta.json");
  }
  /** ATIF's per-document id of this subagent's trajectory. */
  get trajectoryId() {
    return `agent-${this.agentId}`;
  }
};
var ClaudeCodeAdapter = class {
  agent = "claude-code";
  facts = claudeCodeFacts;
  async read(session, options = {}) {
    const path = session.transcriptPath;
    let text3;
    try {
      text3 = await readFile(path, "utf8");
    } catch (cause) {
      throw new SessionReadError(path, "could not read the transcript", {
        cause
      });
    }
    const diagnostics = [];
    const steps = [];
    const messages = /* @__PURE__ */ new Map();
    const calls = /* @__PURE__ */ new Map();
    const meta = {};
    const unmapped = /* @__PURE__ */ new Map();
    let version;
    const isMain = session instanceof ClaudeCodeSession;
    for (const { entry, line } of entries(text3, path, diagnostics)) {
      version ??= stringOr(entry.version);
      if (isMain && entry.isSidechain === true) {
        diagnostics.push({
          code: "sidechain_entry",
          path,
          line,
          message: "an isSidechain row inside a main transcript belongs to a subagent"
        });
        continue;
      }
      if (entry.type === "assistant") {
        const step = agentStep(entry, messages, steps.length + 1);
        if (step.step_id === steps.length + 1) steps.push(step);
        for (const call of step.tool_calls ?? [])
          calls.set(call.tool_call_id, step);
      } else if (entry.type === "user" && toolResults(entry).length > 0) {
        for (const block of toolResults(entry)) {
          const id = stringOr(block.tool_use_id) ?? "";
          const caller = calls.get(id);
          if (!caller) {
            diagnostics.push({
              code: "orphan_tool_result",
              path,
              line,
              message: `no call ${id} in the transcript for this tool result`
            });
            continue;
          }
          caller.observation ??= { results: [] };
          caller.observation.results.push(observationResult(entry, block));
        }
      } else if (entry.type === "user") {
        steps.push(personStep(entry, steps.length + 1));
      } else if (entry.type === "attachment" && record2(entry.attachment)?.type === "queued_command") {
        steps.push(queuedStep(entry, steps.length + 1));
      } else if (entry.type === "attachment") {
        steps.push(attachmentStep(entry, steps.length + 1));
      } else if (entry.type === "system") {
        steps.push(systemRowStep(entry, steps.length + 1));
      } else if (!collectSessionEntry(entry, meta)) {
        const type = stringOr(entry.type) ?? "(no type)";
        unmapped.set(type, (unmapped.get(type) ?? 0) + 1);
      }
    }
    for (const [entryType, count] of unmapped) {
      diagnostics.push({
        code: "unmapped_entry",
        path,
        entryType,
        count,
        message: `${count} ${entryType} entries are bookkeeping with no step`
      });
    }
    const [first, ...rest] = steps;
    if (!first) {
      throw new SessionReadError(path, "the transcript holds no step");
    }
    const model = steps.find(
      (step) => step.source === "agent" && step.model_name != null
    )?.model_name;
    const trajectory = {
      schema_version: ATIF_SCHEMA_VERSION,
      ...isMain ? {
        session_id: session.runId,
        ...session.continuedBy ? { continued_trajectory_ref: session.continuedBy } : {}
      } : {
        session_id: session.sessionId,
        trajectory_id: session.trajectoryId
      },
      agent: {
        name: this.agent,
        version: version ?? "unknown",
        ...model ? { model_name: model } : {}
      },
      steps: [first, ...rest],
      final_metrics: finalMetrics(steps),
      ...Object.keys(meta).length > 0 ? { extra: { claude_code: meta } } : {}
    };
    if (isMain && options.subagents !== false) {
      const embedded = await this.#subagents(session, trajectory, diagnostics);
      if (embedded.length > 0) trajectory.subagent_trajectories = embedded;
    }
    return { trajectory, diagnostics };
  }
  /**
   * Each `<session>/subagents/agent-*.jsonl`, in name order, as an embedded
   * trajectory. The spawning call's result refers to it through the meta
   * file's `toolUseId`, searched in the root and in every other subagent, so a
   * subagent that another subagent started links too.
   */
  async #subagents(session, root, diagnostics) {
    let names;
    try {
      names = await readdir(session.subagentsPath);
    } catch (error) {
      if (errnoCode(error) === "ENOENT") return [];
      throw new SessionReadError(
        session.subagentsPath,
        "could not list the subagents",
        {
          cause: error
        }
      );
    }
    const embedded = [];
    for (const name of names.filter((file) => /^agent-.+\.jsonl$/.test(file)).toSorted()) {
      const subagent = ClaudeCodeSubagent.fromTranscriptPath(
        join2(session.subagentsPath, name)
      );
      try {
        const result = await this.read(subagent, { subagents: false });
        diagnostics.push(...result.diagnostics);
        embedded.push({ subagent, trajectory: result.trajectory });
      } catch (error) {
        if (!(error instanceof SessionReadError)) throw error;
        diagnostics.push({
          code: "unreadable_subagent",
          path: subagent.transcriptPath,
          message: error.message
        });
      }
    }
    const results = /* @__PURE__ */ new Map();
    for (const trajectory of [
      root,
      ...embedded.map((entry) => entry.trajectory)
    ]) {
      for (const step of trajectory.steps) {
        for (const result of step.observation?.results ?? []) {
          if (result.source_call_id) results.set(result.source_call_id, result);
        }
      }
    }
    for (const { subagent, trajectory } of embedded) {
      const spawnedBy = stringOr(
        record2(await readJson(subagent.metaPath))?.toolUseId
      );
      const result = spawnedBy ? results.get(spawnedBy) : void 0;
      if (!result) {
        diagnostics.push({
          code: "unlinked_subagent",
          path: subagent.transcriptPath,
          message: spawnedBy ? `no result of call ${spawnedBy} spawned this subagent` : "no meta file names the call that spawned this subagent"
        });
        continue;
      }
      result.subagent_trajectory_ref = [
        ...result.subagent_trajectory_ref ?? [],
        {
          trajectory_id: trajectory.trajectory_id,
          session_id: trajectory.session_id
        }
      ];
    }
    return embedded.map((entry) => entry.trajectory);
  }
};
function personStep(entry, stepId) {
  const origin = record2(entry.origin)?.kind;
  const isMeta = entry.isMeta === true;
  const message = textOf2(record2(entry.message)?.content);
  const claudeCode2 = {
    ...identity(entry),
    ...typeof origin === "string" ? { origin } : {},
    ...isMeta ? { is_meta: true } : {},
    ...typeof entry.sourceToolUseID === "string" ? { source_tool_use_id: entry.sourceToolUseID } : {}
  };
  const source = typeof origin === "string" || !isMeta ? "user" : "system";
  return {
    step_id: stepId,
    source,
    timestamp: stringOr(entry.timestamp),
    message,
    extra: { claude_code: claudeCode2 }
  };
}
function agentStep(entry, messages, nextStepId) {
  const message = record2(entry.message) ?? {};
  const id = stringOr(message.id) ?? stringOr(entry.uuid) ?? String(nextStepId);
  let known = messages.get(id);
  if (!known) {
    const claudeCode22 = { ...identity(entry), message_id: id };
    known = {
      claudeCode: claudeCode22,
      step: {
        step_id: nextStepId,
        source: "agent",
        timestamp: stringOr(entry.timestamp),
        message: "",
        extra: { claude_code: claudeCode22 }
      }
    };
    messages.set(id, known);
  }
  const { step, claudeCode: claudeCode2 } = known;
  const model = stringOr(message.model);
  if (model && model !== SYNTHETIC_MODEL) step.model_name = model;
  const requestId = stringOr(entry.requestId);
  if (requestId) claudeCode2.request_id = requestId;
  const stopReason = stringOr(message.stop_reason);
  if (stopReason) claudeCode2.stop_reason = stopReason;
  const usage = record2(message.usage);
  if (usage) step.metrics = metricsOf(usage);
  for (const block of Array.isArray(message.content) ? message.content : []) {
    const part = record2(block);
    if (part?.type === "text" && typeof part.text === "string") {
      step.message = step.message === "" ? part.text : `${String(step.message)}
${part.text}`;
    } else if (part?.type === "thinking" && typeof part.thinking === "string") {
      step.reasoning_content = step.reasoning_content == null ? part.thinking : `${step.reasoning_content}
${part.thinking}`;
    } else if (part?.type === "tool_use") {
      step.tool_calls ??= [];
      step.tool_calls.push({
        tool_call_id: stringOr(part.id) ?? "",
        function_name: stringOr(part.name) ?? "",
        arguments: record2(part.input) ?? {}
      });
    }
  }
  return step;
}
var SYNTHETIC_MODEL = "<synthetic>";
function metricsOf(usage) {
  const input = numberOr(usage.input_tokens);
  const cacheCreation = numberOr(usage.cache_creation_input_tokens);
  const cacheRead = numberOr(usage.cache_read_input_tokens);
  return {
    prompt_tokens: input + cacheCreation + cacheRead,
    completion_tokens: numberOr(usage.output_tokens),
    cached_tokens: cacheRead,
    extra: {
      input_tokens: input,
      cache_creation_input_tokens: cacheCreation,
      cache_read_input_tokens: cacheRead
    }
  };
}
function toolResults(entry) {
  const content = record2(entry.message)?.content;
  return Array.isArray(content) ? content.flatMap(
    (block) => isRecord2(block) && block.type === "tool_result" ? [block] : []
  ) : [];
}
function observationResult(entry, block) {
  const content = typeof block.content === "string" ? block.content : textParts(block.content);
  return {
    source_call_id: stringOr(block.tool_use_id),
    content,
    extra: {
      claude_code: {
        ...identity(entry),
        is_error: block.is_error === true,
        ...entry.toolUseResult === void 0 ? {} : { tool_use_result: entry.toolUseResult },
        ...typeof entry.toolDenialKind === "string" ? { tool_denial_kind: entry.toolDenialKind } : {},
        ...isRecord2(entry.permissionDecision) ? { permission_decision: entry.permissionDecision } : {}
      }
    }
  };
}
function textParts(content) {
  if (!Array.isArray(content)) return [];
  return content.flatMap(
    (block) => isRecord2(block) && block.type === "text" && typeof block.text === "string" ? [{ type: "text", text: block.text }] : []
  );
}
function numberOr(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
function attachmentStep(entry, stepId) {
  const attachment = record2(entry.attachment) ?? {};
  const content = attachment.content;
  let message = "";
  if (Array.isArray(content)) {
    message = content.filter((part) => typeof part === "string").join("\n");
  } else if (typeof content === "string") {
    message = content;
  }
  return {
    step_id: stepId,
    source: "system",
    timestamp: stringOr(entry.timestamp),
    message,
    extra: { claude_code: { ...identity(entry), attachment } }
  };
}
function systemRowStep(entry, stepId) {
  return {
    step_id: stepId,
    source: "system",
    timestamp: stringOr(entry.timestamp),
    message: typeof entry.content === "string" ? entry.content : "",
    extra: { claude_code: { ...identity(entry), system: entry } }
  };
}
function collectSessionEntry(entry, meta) {
  switch (entry.type) {
    case "derived-from":
      meta.derived_from = Array.isArray(entry.sessions) ? entry.sessions : [];
      return true;
    case "ai-title":
      if (typeof entry.aiTitle === "string") meta.ai_title = entry.aiTitle;
      return true;
    case "custom-title":
      if (typeof entry.customTitle === "string")
        meta.custom_title = entry.customTitle;
      return true;
    case "summary":
      if (typeof entry.summary === "string") {
        const summaries = Array.isArray(meta.summaries) ? meta.summaries : [];
        meta.summaries = [...summaries, entry.summary];
      }
      return true;
    case "pr-link": {
      const links = Array.isArray(meta.pr_links) ? meta.pr_links : [];
      meta.pr_links = [...links, entry];
      return true;
    }
    default:
      return false;
  }
}
function finalMetrics(steps) {
  let prompt = 0;
  let completion = 0;
  let cached = 0;
  for (const step of steps) {
    if (step.source !== "agent" || !step.metrics) continue;
    prompt += step.metrics.prompt_tokens ?? 0;
    completion += step.metrics.completion_tokens ?? 0;
    cached += step.metrics.cached_tokens ?? 0;
  }
  return {
    total_prompt_tokens: prompt,
    total_completion_tokens: completion,
    total_cached_tokens: cached,
    total_steps: steps.length
  };
}
function queuedStep(entry, stepId) {
  const attachment = record2(entry.attachment) ?? {};
  const origin = record2(attachment.origin)?.kind;
  return {
    step_id: stepId,
    source: "user",
    timestamp: stringOr(entry.timestamp),
    message: typeof attachment.prompt === "string" ? attachment.prompt : "",
    extra: {
      claude_code: {
        ...identity(entry),
        ...typeof origin === "string" ? { origin } : {},
        queued: true
      }
    }
  };
}
function identity(entry) {
  const keys = {
    uuid: entry.uuid,
    parent_uuid: entry.parentUuid,
    timestamp: entry.timestamp,
    cwd: entry.cwd,
    entrypoint: entry.entrypoint,
    prompt_id: entry.promptId
  };
  return Object.fromEntries(
    Object.entries(keys).filter(([, value]) => value !== void 0)
  );
}
function textOf2(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.flatMap(
    (block) => isRecord2(block) && block.type === "text" && typeof block.text === "string" ? [block.text] : []
  ).join("\n");
}
function isRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function record2(value) {
  return isRecord2(value) ? value : void 0;
}
function errnoCode(error) {
  return isRecord2(error) ? error.code : void 0;
}
function stringOr(value) {
  return typeof value === "string" ? value : void 0;
}
function* entries(text3, path, diagnostics) {
  const lines = text3.split("\n");
  for (const [index, raw] of lines.entries()) {
    if (raw.trim() === "") continue;
    const line = index + 1;
    const entry = parseObject(raw);
    if (entry) {
      yield { entry, line };
    } else if (index === lines.length - 1) {
      diagnostics.push({
        code: "partial_last_line",
        path,
        line,
        message: "the last line is not yet complete JSON; the agent may still be writing it"
      });
    } else {
      diagnostics.push({
        code: "invalid_json_line",
        path,
        line,
        message: "the line is not a JSON object"
      });
    }
  }
}
function parseObject(raw) {
  try {
    const value = JSON.parse(raw);
    return record2(value);
  } catch {
    return void 0;
  }
}
async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return void 0;
  }
}
function claudeCodeRoot(env) {
  return env.CLAUDE_CONFIG_DIR || join4(env.HOME, ".claude");
}
var HEAD_BYTES = 64 * 1024;
var UUID = "[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}";
var ROLLOUT_FILE_NAME = new RegExp(
  `^rollout-(\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2})-(${UUID})(?:_(${UUID}))?\\.jsonl$`
);

// src/transcript.ts
import { join as join3 } from "node:path";
function toolArguments(steps, name) {
  return steps.flatMap(
    (step) => step.source === "agent" ? (step.tool_calls ?? []).filter((call) => call.function_name === name).map((call) => call.arguments) : []
  );
}
async function subagentSteps(input) {
  const { transcript_path: sessionPath, agent_id: agentId } = input;
  if (typeof sessionPath !== "string" || !sessionPath.endsWith(".jsonl") || typeof agentId !== "string" || !agentId)
    return void 0;
  try {
    const { trajectory, diagnostics } = await new ClaudeCodeAdapter().read(
      ClaudeCodeSubagent.fromTranscriptPath(
        join3(
          sessionPath.slice(0, -".jsonl".length),
          "subagents",
          `agent-${agentId}.jsonl`
        )
      ),
      { subagents: false }
    );
    return diagnostics.some(({ code }) => code === "invalid_json_line") ? void 0 : trajectory.steps;
  } catch (error) {
    if (error instanceof SessionReadError) return void 0;
    throw error;
  }
}
function claudeCode(extra) {
  const value = extra?.claude_code;
  return typeof value === "object" && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {};
}
function startsAgentTurn(step) {
  if (step.source !== "user" || typeof step.message !== "string") return false;
  const { is_meta: isMeta, origin } = claudeCode(step.extra);
  return isMeta === true ? origin === "coordinator" : step.message.length > 0;
}
function handedBackThisTurn(steps, toolUseId) {
  let earlier = false;
  for (const step of steps) {
    if (startsAgentTurn(step)) earlier = false;
    else if (step.source === "agent" && (step.tool_calls ?? []).some(
      (call) => call.function_name === "SubagentHandback" && call.tool_call_id !== toolUseId
    ))
      earlier = true;
  }
  return earlier;
}
function lastReply(steps) {
  for (const step of steps.toReversed()) {
    if (step.source !== "agent") continue;
    const text = typeof step.message === "string" ? step.message : step.message.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n");
    if (text.trim()) return text;
  }
  return "";
}

// src/handback-rules.ts
function handbackRules({
  agent,
  id,
  problems
}) {
  const found = /* @__PURE__ */ new WeakMap();
  const notReady = (input) => [
    `${agent}'s report is not ready to hand back:`,
    ...(found.get(input) ?? []).map((problem) => `- ${problem}`)
  ];
  return {
    guard: {
      // Refused once per turn: a second hand-back goes through, so a check that
      // is wrong for one report cannot trap the agent. An unreadable transcript
      // lets the hand-back through.
      id: `${id}-handback-evidence`,
      when: async (input) => {
        const message = input.tool_input?.message;
        if (input.agent_type !== agent || input.tool_name !== "SubagentHandback" || typeof message !== "string")
          return false;
        const steps = await subagentSteps(input);
        if (!steps || handedBackThisTurn(steps, input.tool_use_id))
          return false;
        const list = await problems(message, steps);
        found.set(input, list);
        return list.length > 0;
      },
      deny: (input) => [
        ...notReady(input),
        "Fix these. If a check is wrong for this report, say why in the report and call SubagentHandback again; that call goes through."
      ].join("\n")
    },
    reminder: {
      // A subagent does not always get SubagentHandback: in the 2026-12-03 eval
      // (claude -p with dontAsk, project-only settings or a Haiku main thread)
      // the researcher ended with plain text, so its hand-back guard never ran.
      // Every run ends with SubagentStop, so the same checks run there. Feedback
      // on a stop makes the agent continue once; a continued stop goes through
      // (the library skips rules when stop_hook_active). A turn that already
      // called SubagentHandback was judged by the guard and is left alone.
      id: `${id}-report-evidence`,
      target: "stop-feedback",
      events: ["SubagentStop"],
      when: async (input) => {
        if (input.agent_type !== agent) return false;
        const steps = await subagentSteps(input);
        if (!steps || handedBackThisTurn(steps, void 0)) return false;
        const list = await problems(lastReply(steps), steps);
        found.set(input, list);
        return list.length > 0;
      },
      message: (input) => [
        ...notReady(input),
        "Fix these, then end your turn again. If a check is wrong for this report, say why in the report; your next stop goes through."
      ].join("\n")
    }
  };
}

// src/writes.ts
import { execFile } from "node:child_process";
import { realpath, stat } from "node:fs/promises";
import { dirname as dirname2 } from "node:path";
import { promisify } from "node:util";
var WRITES = /* @__PURE__ */ new Set(["Edit", "Write", "NotebookEdit"]);
var git = promisify(execFile);
async function isFolder(path) {
  try {
    return (await stat(path)).isDirectory();
  } catch (error) {
    const code = codeOf(error);
    if (code === "ENOENT" || code === "ENOTDIR") return false;
    throw error;
  }
}
async function workTreeRoot(folder) {
  try {
    const { stdout } = await git("git", [
      "-C",
      folder,
      "rev-parse",
      "--show-toplevel"
    ]);
    return stdout.trim() === await realpath(folder);
  } catch (error) {
    if (codeOf(error) === 128) return false;
    throw error;
  }
}
async function committable(path) {
  if (await isFolder(path) && await workTreeRoot(path)) return true;
  let folder = dirname2(path);
  while (!await isFolder(folder)) {
    if (dirname2(folder) === folder) return false;
    folder = dirname2(folder);
  }
  try {
    await git("git", ["-C", folder, "check-ignore", "-q", "--", path]);
    return false;
  } catch (error) {
    const code = codeOf(error);
    if (code === 1) return true;
    if (code === 128) return false;
    throw error;
  }
}

export {
  claudeCodeRoot,
  toolArguments,
  subagentSteps,
  handbackRules,
  WRITES,
  isFolder,
  committable
};
