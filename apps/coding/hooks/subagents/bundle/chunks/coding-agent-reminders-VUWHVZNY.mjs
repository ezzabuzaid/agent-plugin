// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  require_dist
} from "./chunk-OB2PXJHX.mjs";
import {
  __toESM
} from "./chunk-KTVEKAIS.mjs";

// ../../../../node_modules/@deepagents/trajectory/dist/index.js
import { readFile, readdir } from "node:fs/promises";
import { join as join2 } from "node:path";
import { basename, dirname, join } from "node:path";
var import_yaml = __toESM(require_dist(), 1);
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
  const claudeCode = {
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
    extra: { claude_code: claudeCode }
  };
}
function agentStep(entry, messages, nextStepId) {
  const message = record2(entry.message) ?? {};
  const id = stringOr(message.id) ?? stringOr(entry.uuid) ?? String(nextStepId);
  let known = messages.get(id);
  if (!known) {
    const claudeCode2 = { ...identity(entry), message_id: id };
    known = {
      claudeCode: claudeCode2,
      step: {
        step_id: nextStepId,
        source: "agent",
        timestamp: stringOr(entry.timestamp),
        message: "",
        extra: { claude_code: claudeCode2 }
      }
    };
    messages.set(id, known);
  }
  const { step, claudeCode } = known;
  const model = stringOr(message.model);
  if (model && model !== SYNTHETIC_MODEL) step.model_name = model;
  const requestId = stringOr(entry.requestId);
  if (requestId) claudeCode.request_id = requestId;
  const stopReason = stringOr(message.stop_reason);
  if (stopReason) claudeCode.stop_reason = stopReason;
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
var HEAD_BYTES = 64 * 1024;
var UUID = "[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}";
var ROLLOUT_FILE_NAME = new RegExp(
  `^rollout-(\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2})-(${UUID})(?:_(${UUID}))?\\.jsonl$`
);

// ../../../../node_modules/tiny-tfidf/src/Document.js
var Document = class {
  // Expects a single one of the texts originally passed into Corpus
  constructor(text) {
    this._text = text;
    const matches = text.match(/[a-zA-ZÀ-ÖØ-öø-ÿ0-9]+/g);
    this._words = (matches || []).map((word) => word.toLowerCase()).filter((word) => {
      if (word.length < 2 && !["i", "a"].includes(word)) {
        return false;
      }
      if (word.match(/^\d+$/)) {
        return false;
      }
      return true;
    });
    this._termFrequencies = null;
  }
  // Internal method to count how often each term appears in this document
  _calculateTermFrequencies() {
    this._termFrequencies = /* @__PURE__ */ new Map();
    this._words.forEach((word) => {
      if (this._termFrequencies.has(word)) {
        this._termFrequencies.set(word, this._termFrequencies.get(word) + 1);
      } else {
        this._termFrequencies.set(word, 1);
      }
    });
  }
  // Returns a count of how often the given term appears in this document
  getTermFrequency(term) {
    if (!this._termFrequencies) {
      this._calculateTermFrequencies();
    }
    if (this._termFrequencies.has(term)) {
      return this._termFrequencies.get(term);
    } else {
      return null;
    }
  }
  // Returns a string containing the full text of this document (e.g. for display)
  getText() {
    return this._text;
  }
  // Returns the total number of terms in the document (including stopwords)
  getLength() {
    return this._words.length;
  }
  // Returns an array of the unique terms that appear in the document (including stopwords)
  getUniqueTerms() {
    if (!this._termFrequencies) {
      this._calculateTermFrequencies();
    }
    return Array.from(this._termFrequencies.keys());
  }
};

// ../../../../node_modules/tiny-tfidf/src/Stopwords.js
var defaultStopwords = [
  "i",
  "a",
  "me",
  "my",
  "myself",
  "we",
  "our",
  "ours",
  "ourselves",
  "you",
  "your",
  "yours",
  "yourself",
  "yourselves",
  "he",
  "him",
  "his",
  "himself",
  "she",
  "her",
  "hers",
  "herself",
  "it",
  "its",
  "itself",
  "they",
  "them",
  "their",
  "theirs",
  "themselves",
  "what",
  "which",
  "who",
  "whom",
  "this",
  "that",
  "these",
  "those",
  "am",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "have",
  "has",
  "had",
  "having",
  "do",
  "does",
  "did",
  "doing",
  "an",
  "the",
  "and",
  "but",
  "if",
  "or",
  "because",
  "as",
  "until",
  "while",
  "of",
  "at",
  "by",
  "for",
  "with",
  "about",
  "against",
  "between",
  "into",
  "through",
  "during",
  "before",
  "after",
  "above",
  "below",
  "to",
  "from",
  "up",
  "down",
  "in",
  "out",
  "on",
  "off",
  "over",
  "under",
  "again",
  "further",
  "then",
  "once",
  "here",
  "there",
  "when",
  "where",
  "why",
  "how",
  "all",
  "any",
  "both",
  "each",
  "few",
  "more",
  "most",
  "other",
  "some",
  "such",
  "no",
  "nor",
  "not",
  "only",
  "own",
  "same",
  "so",
  "than",
  "too",
  "very",
  "can",
  "will",
  "just",
  "don",
  "could",
  "should",
  "would",
  "now",
  "ll",
  "re",
  "ve",
  "aren",
  "couldn",
  "didn",
  "doesn",
  "hadn",
  "hasn",
  "haven",
  "isn",
  "mustn",
  "needn",
  "shouldn",
  "wasn",
  "weren",
  "won",
  "wouldn"
];
var Stopwords = class {
  // "useDefaultStopwords" and "customStopwords" are optional parameters, as specified in the
  // constructor for Corpus, which control whether the default stopword list should be used, and to
  // specify any custom stopwords. If the default stopword list is to be used, any custom stopwords
  // are added to that list; if not, the custom stopwords are used instead of the default list.
  constructor(useDefaultStopwords = true, customStopwords = []) {
    const stopwords = useDefaultStopwords ? customStopwords.concat(defaultStopwords) : customStopwords;
    this._stopwords = new Map(stopwords.map((d) => [d, true]));
  }
  // Returns true if the current stopword list contains the given term, or false otherwise
  includes(word) {
    return this._stopwords.has(word);
  }
  // Returns an array of the stopword list currently in use (for inspection or debugging)
  getStopwordList() {
    return Array.from(this._stopwords.keys());
  }
};

// ../../../../node_modules/tiny-tfidf/src/Corpus.js
var Corpus = class {
  // - "names" and "texts" are parallel arrays containing the document identifiers and the full
  //   texts of each document
  // - "options" is an optional object with the following properties:
  //   - useDefaultStopwords: boolean (default: true) - whether to use the built-in stopword list
  //   - customStopwords: array (default: []) - additional stopwords to add
  //   - K1: number (default: 2.0) - BM25 term frequency tuning constant (higher values increase influence)
  //   - b: number (default: 0.75) - BM25 document length tuning constant (0-1 range; 1 = repetitive, 0 = multitopic)
  //
  // For backward compatibility with v0.9, the old signature is still supported:
  //   constructor(names, texts, useDefaultStopwords, customStopwords, K1, b)
  constructor(names, texts, options = {}) {
    if (typeof options === "boolean") {
      const useDefaultStopwords2 = options;
      const customStopwords2 = arguments[3] || [];
      const K12 = arguments[4] || 2;
      const b2 = arguments[5] || 0.75;
      options = { useDefaultStopwords: useDefaultStopwords2, customStopwords: customStopwords2, K1: K12, b: b2 };
    }
    const {
      useDefaultStopwords = true,
      customStopwords = [],
      K1 = 2,
      b = 0.75
    } = options;
    this._stopwords = new Stopwords(useDefaultStopwords, customStopwords);
    this._K1 = K1;
    this._b = b;
    this._documents = /* @__PURE__ */ new Map();
    for (let i = 0; i < texts.length; i++) {
      this._documents.set(names[i], new Document(texts[i]));
    }
    this._collectionFrequencies = null;
    this._collectionFrequencyWeights = null;
    this._documentVectors = null;
  }
  // Internal method that determines how many documents in the collection contain each term
  _calculateCollectionFrequencies() {
    this._collectionFrequencies = /* @__PURE__ */ new Map();
    for (const document of this._documents.values()) {
      document.getUniqueTerms().filter((t) => !this._stopwords.includes(t)).forEach((term) => {
        if (this._collectionFrequencies.has(term)) {
          const n = this._collectionFrequencies.get(term);
          this._collectionFrequencies.set(term, n + 1);
        } else {
          this._collectionFrequencies.set(term, 1);
        }
      });
    }
  }
  // Returns an array containing the unique terms used in the corpus (excluding stopwords)
  getTerms() {
    if (!this._collectionFrequencies) {
      this._calculateCollectionFrequencies();
    }
    return Array.from(this._collectionFrequencies.keys());
  }
  // Returns the number of documents in the collection that contain the given term
  getCollectionFrequency(term) {
    if (!this._collectionFrequencies) {
      this._calculateCollectionFrequencies();
    }
    if (this._collectionFrequencies.has(term)) {
      return this._collectionFrequencies.get(term);
    } else {
      return null;
    }
  }
  // Returns the Document corresponding to the given identifier
  getDocument(identifier) {
    return this._documents.get(identifier);
  }
  // Returns an array of all identifiers in the corpus
  getDocumentIdentifiers() {
    return Array.from(this._documents.keys());
  }
  // Returns an array of the terms that the documents with these two identifiers have in common;
  // each array entry is a pair of a term and a score, and the array is sorted in descending order
  // by the score, with a maximum length of "maxTerms" (which is optional and defaults to 10)
  getCommonTerms(identifier1, identifier2, maxTerms = 10) {
    const vector1 = this.getDocumentVector(identifier1);
    const vector2 = this.getDocumentVector(identifier2);
    const commonTerms = Array.from(vector1.entries()).map(([term, cw]) => [term, cw * vector2.get(term)]).filter((d) => d[1] > 0);
    return commonTerms.sort((a, b) => b[1] - a[1]).slice(0, maxTerms);
  }
  // Internal method to calculate collection frequency weight (a.k.a. inverse document frequency).
  // Compared to the formula in the original paper, we add 1 to N (the number of documents in the
  // collection) so that terms which appear in every document (and are not stopwords) get a very
  // small CFW instead of zero (and therefore, later, get a very small Combined Weight instead of
  // zero, meaning that they can still be retrieved by queries and appear in similarity
  // calculations).
  _calculateCollectionFrequencyWeights() {
    if (!this._collectionFrequencies) {
      this._calculateCollectionFrequencies();
    }
    this._collectionFrequencyWeights = /* @__PURE__ */ new Map();
    const N = this._documents.size;
    for (const [term, n] of this._collectionFrequencies.entries()) {
      this._collectionFrequencyWeights.set(term, Math.log(N + 1) - Math.log(n));
    }
  }
  // Returns the collection frequency weight (or inverse document frequency) for the given term
  getCollectionFrequencyWeight(term) {
    if (!this._collectionFrequencyWeights) {
      this._calculateCollectionFrequencyWeights();
    }
    if (this._collectionFrequencyWeights.has(term)) {
      return this._collectionFrequencyWeights.get(term);
    } else {
      return null;
    }
  }
  // Internal method that creates, for each document, a Map from each term to its corresponding
  // combined (TF-IDF) weight for that document
  _calculateDocumentVectors() {
    if (!this._collectionFrequencyWeights) {
      this._calculateCollectionFrequencyWeights();
    }
    this._documentVectors = /* @__PURE__ */ new Map();
    const K1 = this._K1;
    const b = this._b;
    const totalLength = Array.from(this._documents.values()).map((d) => d.getLength()).reduce((a, b2) => a + b2, 0);
    const avgLength = totalLength / this._documents.size;
    for (const [identifier, document] of this._documents) {
      const vector = /* @__PURE__ */ new Map();
      const ndl = document.getLength() / avgLength;
      for (const [term, idf] of this._collectionFrequencyWeights.entries()) {
        const tf = document.getTermFrequency(term);
        const cw = tf ? idf * tf * (K1 + 1) / (K1 * (1 - b + b * ndl) + tf) : 0;
        vector.set(term, cw);
      }
      this._documentVectors.set(identifier, vector);
    }
  }
  // Returns a Map from terms to their corresponding combined (TF-IDF) weights, for the document
  // with the given identifier
  getDocumentVector(identifier) {
    if (!this._documentVectors) {
      this._calculateDocumentVectors();
    }
    return this._documentVectors.get(identifier);
  }
  // Returns an array containing the terms with the highest combined (TF-IDF) weights for the
  // document with the given identifier; each array entry is a pair of a term and a weight, and
  // the array is sorted in descending order by the weight, with a maximum length of "maxTerms"
  getTopTermsForDocument(identifier, maxTerms = 30) {
    const vector = this.getDocumentVector(identifier);
    if (!vector) return [];
    const sortedTerms = Array.from(vector.entries()).filter((d) => d[1] > 0).sort((a, b) => b[1] - a[1]);
    return sortedTerms.slice(0, maxTerms);
  }
  // Returns an array representing the highest scoring documents for the given query; each array
  // entry is a pair of a document identifier and a score, and the array is sorted in descending
  // order by the score. The score for a document is the total combined weight of each query term
  // that appears in the document.
  getResultsForQuery(query) {
    if (!query || typeof query !== "string" || query.length === 0) {
      return [];
    }
    const terms = new Document(query).getUniqueTerms();
    const scores = this.getDocumentIdentifiers().map((d) => {
      const vector = this.getDocumentVector(d);
      let score = 0;
      terms.forEach((t) => {
        const weight = vector.get(t);
        if (weight) {
          score += weight;
        }
      });
      return [d, score];
    });
    return scores.filter((d) => d[1] > 0).sort((a, b) => b[1] - a[1]);
  }
  // Returns the Stopwords instance that is being used by this corpus (for inspection or debugging)
  getStopwords() {
    return this._stopwords;
  }
  // Adds a new document to the corpus dynamically. This is useful when the document repository
  // grows over time. After adding the document, all cached calculations (collection frequencies,
  // weights, and vectors) are invalidated and will be recalculated on next access.
  // - identifier: unique identifier for the new document
  // - text: the full text content of the document
  // Returns true if the document was added, false if the identifier already exists
  addDocument(identifier, text) {
    if (this._documents.has(identifier)) {
      return false;
    }
    this._documents.set(identifier, new Document(text));
    this._collectionFrequencies = null;
    this._collectionFrequencyWeights = null;
    this._documentVectors = null;
    return true;
  }
};

// ../../../../node_modules/@deepagents/experimental/dist/coding-agent-reminders/index.js
async function evaluateReminderHook(input, config) {
  const guardMatch = input.hook_event_name === "PreToolUse" ? await firstMatchingGuard(input, config.guards) : void 0;
  if (guardMatch) {
    return {
      hookSpecificOutput: {
        hookEventName: input.hook_event_name,
        permissionDecision: "deny",
        permissionDecisionReason: `[guard:${guardMatch.rule.id}]
${guardMatch.errorReason ?? resolveGuardReason(guardMatch.rule, input)}`
      }
    };
  }
  const reminders = await matchingReminders(input, config.reminders);
  if (reminders.length === 0) return void 0;
  return {
    hookSpecificOutput: {
      hookEventName: input.hook_event_name,
      additionalContext: reminders.join("\n\n")
    }
  };
}
async function firstMatchingGuard(input, guards) {
  for (const rule of guards) {
    try {
      if (await rule.when(input)) return { rule };
    } catch (error) {
      console.error(`Guard "${rule.id}" predicate failed`, error);
      return {
        rule,
        errorReason: `Guard "${rule.id}" failed to evaluate; denying by default.`
      };
    }
  }
  return void 0;
}
async function matchingReminders(input, reminders) {
  const continued = input.stop_hook_active === true && (input.hook_event_name === "Stop" || input.hook_event_name === "SubagentStop");
  let chainFeedback;
  const matched = [];
  for (const rule of reminders) {
    if (!rule.events.some((event) => event === input.hook_event_name)) continue;
    if (continued && rule.continuedStops !== "once") continue;
    const marker = `[${rule.target}:${rule.id}]`;
    try {
      if (continued) {
        chainFeedback ??= feedbackSinceHumanTurn(input.transcript_path);
        if (hasMarker(await chainFeedback, marker)) continue;
      }
      if (!await rule.when(input)) continue;
      matched.push(`${marker}
${resolveText(rule.message, input)}`);
    } catch (error) {
      console.error(`Reminder "${rule.id}" evaluation failed`, error);
    }
  }
  return matched;
}
async function feedbackSinceHumanTurn(transcriptPath) {
  if (transcriptPath === void 0) {
    throw new Error(
      "The continued stop has no transcript_path, so the chain feedback cannot be read."
    );
  }
  const { trajectory } = await new ClaudeCodeAdapter().read(
    ClaudeCodeSession.fromTranscriptPath(transcriptPath),
    { subagents: false }
  );
  const feedback = [];
  for (const step of trajectory.steps.toReversed()) {
    const claudeCode = step.extra?.claude_code;
    if (!isRecord3(claudeCode)) continue;
    if (step.source === "user" && claudeCode.origin === "human" && claudeCode.queued !== true)
      break;
    const { attachment } = claudeCode;
    if (step.source === "system" && isRecord3(attachment) && attachment.type === "hook_additional_context" && Array.isArray(attachment.content)) {
      feedback.push(
        ...attachment.content.filter(
          (part) => typeof part === "string"
        )
      );
    }
  }
  return feedback;
}
function isRecord3(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function hasMarker(feedback, marker) {
  return feedback.some((text) => text.split("\n").includes(marker));
}
function resolveText(value, input) {
  return typeof value === "function" ? value(input) : value;
}
function resolveGuardReason(rule, input) {
  try {
    return resolveText(rule.deny, input);
  } catch (error) {
    console.error(`Guard "${rule.id}" denial message failed`, error);
    return `Guard "${rule.id}" matched but its denial message failed; denying by default.`;
  }
}
async function readStdin() {
  const chunks = await Array.fromAsync(
    process.stdin,
    (chunk) => Buffer.from(chunk)
  );
  return Buffer.concat(chunks).toString("utf8");
}
function writeOutput(output) {
  process.stdout.write(`${JSON.stringify(output)}
`);
}
var BM25Classifier = class {
  #corpus;
  #itemsByName;
  constructor(items) {
    const names = items.map((item) => item.name);
    const texts = items.map((item) => `${item.name} ${item.description}`);
    this.#corpus = new Corpus(names, texts);
    this.#itemsByName = new Map(items.map((item) => [item.name, item]));
  }
  match(query, options) {
    const topN = options?.topN ?? 5;
    const threshold = options?.threshold ?? 0;
    return this.#corpus.getResultsForQuery(query).filter(([, score]) => score > threshold).slice(0, topN).map(([name, score]) => {
      const item = this.#itemsByName.get(name);
      if (!item) return null;
      return { item, score };
    }).filter((match) => match !== null);
  }
};
var always = () => true;
var and = (...predicates) => async (ctx) => {
  for (const predicate of predicates) {
    if (!await predicate(ctx)) return false;
  }
  return true;
};
var or = (...predicates) => async (ctx) => {
  for (const predicate of predicates) {
    if (await predicate(ctx)) return true;
  }
  return false;
};
var not = (predicate) => async (ctx) => !await predicate(ctx);
function contentText(ctx) {
  return [ctx.prompt, ctx.command_name, ctx.command_args].filter((value) => typeof value === "string").join(" ");
}
function bashCommand(ctx) {
  if (ctx.tool_name !== "Bash") return "";
  const command = ctx.tool_input?.command;
  return typeof command === "string" ? command : "";
}
function outputText(ctx) {
  if (ctx.hook_event_name === "PostToolBatch" && ctx.tool_calls) {
    return ctx.tool_calls.map((call) => textOf3(call.tool_response)).filter(Boolean).join("\n");
  }
  const output = ctx.tool_output ?? ctx.tool_response;
  return textOf3(output);
}
function textOf3(value) {
  if (typeof value === "string") return value;
  if (value === void 0) return "";
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
function toolCallsOf(ctx) {
  if (ctx.hook_event_name === "PostToolBatch" && ctx.tool_calls) {
    return ctx.tool_calls.map((call) => ({
      name: call.tool_name,
      state: "output-available",
      input: call.tool_input,
      output: call.tool_response
    }));
  }
  const calls = [];
  const toolName = ctx.tool_name;
  if (typeof toolName === "string") {
    calls.push({
      name: toolName,
      state: stateOf(ctx.hook_event_name),
      input: ctx.tool_input,
      output: ctx.tool_output ?? ctx.tool_response,
      errorText: errorTextOf(ctx)
    });
  }
  return calls;
}
function matchesName(spec, name) {
  return typeof spec === "function" ? spec(name) : spec === name;
}
function stateOf(eventName) {
  if (eventName === "PostToolUseFailure") return "output-error";
  if (eventName === "PostToolUse") return "output-available";
  return "input-available";
}
function errorTextOf(ctx) {
  const error = ctx.tool_error ?? ctx.error ?? ctx.reason ?? ctx.tool_output ?? ctx.tool_response;
  return textOf3(error);
}
function contentMatches(topics, options) {
  const classifier = new BM25Classifier(
    topics.map((topic, index) => ({
      name: `t${index}`,
      description: topic
    }))
  );
  return (ctx) => classifier.match(contentText(ctx), {
    threshold: options?.threshold
  }).length > 0;
}
function classifies(classifier, options) {
  return (ctx) => classifier.match(contentText(ctx), options).length > 0;
}
function contentIncludes(keywords) {
  const lower = keywords.map((keyword) => keyword.toLowerCase());
  return (ctx) => {
    const text = contentText(ctx).toLowerCase();
    return lower.some((keyword) => text.includes(keyword));
  };
}
var contentPattern = (pattern) => (ctx) => {
  pattern.lastIndex = 0;
  return pattern.test(contentText(ctx));
};
var promptMatches = contentPattern;
function assertCountSpec(spec) {
  const hasEq = spec.eq !== void 0;
  const hasRange = spec.gte !== void 0 || spec.lte !== void 0;
  if (!hasEq && !hasRange) {
    throw new Error("CountSpec must include at least one of gte/lte/eq");
  }
  if (hasEq && hasRange) {
    throw new Error("CountSpec.eq cannot be combined with gte/lte");
  }
}
function checkCount(count, spec) {
  if (spec.eq !== void 0) return count === spec.eq;
  if (spec.gte !== void 0 && count < spec.gte) return false;
  if (spec.lte !== void 0 && count > spec.lte) return false;
  return true;
}
var envFlag = (name) => () => process.env[name] === "1" || process.env[name] === "true";
var eventIs = (...events) => (ctx) => events.some((event) => event === ctx.hook_event_name);
var toolIs = (name) => (ctx) => ctx.tool_name === name;
var bashCommandMatches = (pattern) => (ctx) => {
  pattern.lastIndex = 0;
  return pattern.test(bashCommand(ctx));
};
function toolCall(options) {
  return (ctx) => {
    return toolCallsOf(ctx).some((call) => {
      if (options.state && call.state !== options.state) return false;
      if (options.name !== void 0 && !matchesName(options.name, call.name)) {
        return false;
      }
      if (options.input && !options.input(call.input)) return false;
      if (options.output) {
        if (call.state !== "output-available") return false;
        if (!options.output(call.output)) return false;
      }
      if (options.errorText) {
        if (call.state !== "output-error") return false;
        if (!options.errorText(call.errorText ?? "")) return false;
      }
      return true;
    });
  };
}
function toolCalled(name) {
  return toolCall({ name });
}
function toolFailed(name) {
  return toolCall({ name, state: "output-error" });
}
function anyToolCalled() {
  return (ctx) => toolCallsOf(ctx).length > 0;
}
function toolCallCount(name, spec) {
  assertCountSpec(spec);
  return (ctx) => checkCount(
    toolCallsOf(ctx).filter((call) => matchesName(name, call.name)).length,
    spec
  );
}
var outputMatches = (pattern) => (ctx) => {
  pattern.lastIndex = 0;
  return pattern.test(outputText(ctx));
};
var toolOutputMatches = (pattern) => toolCall({
  output: (output) => {
    pattern.lastIndex = 0;
    return pattern.test(textOf3(output));
  }
});
export {
  BM25Classifier,
  always,
  and,
  anyToolCalled,
  assertCountSpec,
  bashCommandMatches,
  checkCount,
  classifies,
  contentIncludes,
  contentMatches,
  contentPattern,
  envFlag,
  evaluateReminderHook,
  eventIs,
  not,
  or,
  outputMatches,
  promptMatches,
  readStdin,
  toolCall,
  toolCallCount,
  toolCalled,
  toolFailed,
  toolIs,
  toolOutputMatches,
  writeOutput
};
