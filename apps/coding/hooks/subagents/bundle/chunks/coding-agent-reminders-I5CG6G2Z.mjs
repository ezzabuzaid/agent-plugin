// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  ClaudeCodeAdapter,
  ClaudeCodeSession
} from "./chunk-PLCFBX5Y.mjs";
import "./chunk-KTVEKAIS.mjs";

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
    if (!isRecord(claudeCode)) continue;
    if (step.source === "user" && claudeCode.origin === "human" && claudeCode.queued !== true)
      break;
    const { attachment } = claudeCode;
    if (step.source === "system" && isRecord(attachment) && attachment.type === "hook_additional_context" && Array.isArray(attachment.content)) {
      feedback.push(
        ...attachment.content.filter(
          (part) => typeof part === "string"
        )
      );
    }
  }
  return feedback;
}
function isRecord(value) {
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
    return ctx.tool_calls.map((call) => textOf(call.tool_response)).filter(Boolean).join("\n");
  }
  const output = ctx.tool_output ?? ctx.tool_response;
  return textOf(output);
}
function textOf(value) {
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
  return textOf(error);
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
    return pattern.test(textOf(output));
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
