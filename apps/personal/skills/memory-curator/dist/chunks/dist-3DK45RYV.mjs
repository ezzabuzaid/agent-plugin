import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  require_auth_errors,
  require_token_error,
  require_token_util
} from "./chunk-CADXOTS3.mjs";
import {
  __commonJS,
  __require
} from "./chunk-JVZTSKKL.mjs";

// ../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/version.js
var require_version = __commonJS({
  "../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/version.js"(exports, module) {
    "use strict";
    var __defProp = Object.defineProperty;
    var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames = Object.getOwnPropertyNames;
    var __hasOwnProp = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames(from))
          if (!__hasOwnProp.call(to, key) && key !== except)
            __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
    var version_exports = {};
    __export(version_exports, {
      version: () => version
    });
    module.exports = __toCommonJS(version_exports);
    var version = "6.0.4";
  }
});

// ../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/exchange-vercel-oidc-token.js
var require_exchange_vercel_oidc_token = __commonJS({
  "../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/exchange-vercel-oidc-token.js"(exports, module) {
    "use strict";
    var __defProp = Object.defineProperty;
    var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames = Object.getOwnPropertyNames;
    var __hasOwnProp = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames(from))
          if (!__hasOwnProp.call(to, key) && key !== except)
            __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
    var exchange_vercel_oidc_token_exports = {};
    __export(exchange_vercel_oidc_token_exports, {
      exchangeVercelOidcToken: () => exchangeVercelOidcToken2
    });
    module.exports = __toCommonJS(exchange_vercel_oidc_token_exports);
    var import_version = require_version();
    var TokenCache = class {
      constructor(maxEntries) {
        this.maxEntries = maxEntries;
        this.entries = /* @__PURE__ */ new Map();
      }
      /**
       * Returns a cached token for the key when present and unexpired, refreshing
       * its recency for LRU eviction. Expired entries are removed on access.
       */
      get(key) {
        const entry = this.entries.get(key);
        if (entry === void 0) {
          return void 0;
        }
        if (entry.expiresAt <= Date.now()) {
          this.entries.delete(key);
          return void 0;
        }
        this.entries.delete(key);
        this.entries.set(key, entry);
        return entry.token;
      }
      /**
       * Stores a token under the key and evicts the least-recently-used entries
       * once the cache exceeds its size limit.
       */
      set({
        key,
        token,
        expiresAt
      }) {
        this.entries.delete(key);
        this.entries.set(key, { token, expiresAt });
        while (this.entries.size > this.maxEntries) {
          const oldest = this.entries.keys().next().value;
          if (oldest === void 0) {
            break;
          }
          this.entries.delete(oldest);
        }
      }
    };
    var MAX_CACHE_ENTRIES = 1e3;
    var tokenCache = new TokenCache(MAX_CACHE_ENTRIES);
    async function getCacheKey(options) {
      const input = JSON.stringify([options.token, options.audience, options.jti]);
      const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(input)
      );
      return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
    }
    async function exchangeVercelOidcToken2(options) {
      const cacheKey = await getCacheKey(options);
      if (!options.skipCache) {
        const cached = tokenCache.get(cacheKey);
        if (cached !== void 0) {
          return cached;
        }
      }
      const response = await fetch("https://oidc.vercel.com/~token", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": `@vercel/oidc@${import_version.version}`
        },
        body: JSON.stringify({
          token: options.token,
          aud: options.audience,
          ...options.jti ? { jti: options.jti } : void 0
        })
      });
      if (!response.ok) {
        throw new Error(
          `Failed to exchange token: ${await readErrorMessage(response)}`
        );
      }
      let data;
      try {
        data = await response.json();
      } catch (_error) {
        throw new Error("Failed to exchange token: response was not valid JSON");
      }
      if (!data || typeof data !== "object" || !("token" in data) || typeof data.token !== "string") {
        throw new Error(
          "Failed to exchange token: response did not contain a token"
        );
      }
      const { token } = data;
      const expiry = "expiry" in data && typeof data.expiry === "number" ? data.expiry : void 0;
      if (expiry !== void 0) {
        const expiresAt = expiry * 1e3;
        if (expiresAt > Date.now()) {
          tokenCache.set({ key: cacheKey, token, expiresAt });
        }
      }
      return token;
    }
    async function readErrorMessage(response) {
      try {
        const data = await response.json();
        if (data && typeof data === "object" && "error" in data && typeof data.error === "string") {
          return data.error;
        }
      } catch (_error) {
      }
      return response.statusText || `HTTP ${response.status}`;
    }
  }
});

// ../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/get-context.js
var require_get_context = __commonJS({
  "../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/get-context.js"(exports, module) {
    "use strict";
    var __defProp = Object.defineProperty;
    var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames = Object.getOwnPropertyNames;
    var __hasOwnProp = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames(from))
          if (!__hasOwnProp.call(to, key) && key !== except)
            __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
    var get_context_exports = {};
    __export(get_context_exports, {
      SYMBOL_FOR_REQ_CONTEXT: () => SYMBOL_FOR_REQ_CONTEXT,
      getContext: () => getContext2
    });
    module.exports = __toCommonJS(get_context_exports);
    var SYMBOL_FOR_REQ_CONTEXT = /* @__PURE__ */ Symbol.for("@vercel/request-context");
    function getContext2() {
      const fromSymbol = globalThis;
      return fromSymbol[SYMBOL_FOR_REQ_CONTEXT]?.get?.() ?? {};
    }
  }
});

// ../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/get-vercel-oidc-token-sync.js
var require_get_vercel_oidc_token_sync = __commonJS({
  "../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/get-vercel-oidc-token-sync.js"(exports, module) {
    "use strict";
    var __defProp = Object.defineProperty;
    var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames = Object.getOwnPropertyNames;
    var __hasOwnProp = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames(from))
          if (!__hasOwnProp.call(to, key) && key !== except)
            __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
    var get_vercel_oidc_token_sync_exports = {};
    __export(get_vercel_oidc_token_sync_exports, {
      getVercelOidcTokenSync: () => getVercelOidcTokenSync2
    });
    module.exports = __toCommonJS(get_vercel_oidc_token_sync_exports);
    var import_get_context = require_get_context();
    function getVercelOidcTokenSync2() {
      const token = (0, import_get_context.getContext)().headers?.["x-vercel-oidc-token"] ?? process.env.VERCEL_OIDC_TOKEN;
      if (!token) {
        throw new Error(
          `The 'x-vercel-oidc-token' header is missing from the request.`
        );
      }
      return token;
    }
  }
});

// ../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/get-vercel-oidc-token-with-refresh.js
var require_get_vercel_oidc_token_with_refresh = __commonJS({
  "../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/get-vercel-oidc-token-with-refresh.js"(exports, module) {
    "use strict";
    var __defProp = Object.defineProperty;
    var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames = Object.getOwnPropertyNames;
    var __hasOwnProp = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames(from))
          if (!__hasOwnProp.call(to, key) && key !== except)
            __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
    var get_vercel_oidc_token_with_refresh_exports = {};
    __export(get_vercel_oidc_token_with_refresh_exports, {
      getVercelOidcToken: () => getVercelOidcToken2
    });
    module.exports = __toCommonJS(get_vercel_oidc_token_with_refresh_exports);
    var import_promises = __require("node:fs/promises");
    var import_exchange_vercel_oidc_token = require_exchange_vercel_oidc_token();
    var import_get_context = require_get_context();
    var import_get_vercel_oidc_token_sync = require_get_vercel_oidc_token_sync();
    var import_token_error = require_token_error();
    async function getVercelOidcToken2(options) {
      let token = "";
      let err;
      const tokenFromFile = (0, import_get_context.getContext)().headers?.["x-vercel-oidc-token"] ? null : await tryOidcTokenFromFile();
      try {
        token = tokenFromFile ?? (0, import_get_vercel_oidc_token_sync.getVercelOidcTokenSync)();
      } catch (error) {
        err = error;
      }
      try {
        const [{ getTokenPayload, isExpired }, { refreshToken }] = await Promise.all([
          await import("./token-util-DUYCJHOL.mjs"),
          await import("./token-QWO22TRN.mjs")
        ]);
        if (!token || isExpired(getTokenPayload(token), options?.expirationBufferMs)) {
          await refreshToken(options);
          token = (0, import_get_vercel_oidc_token_sync.getVercelOidcTokenSync)();
        }
      } catch (error) {
        let message = err instanceof Error ? err.message : "";
        if (error instanceof Error) {
          message = `${message}
${error.message}`;
        }
        if (message) {
          throw new import_token_error.VercelOidcTokenError(message);
        }
        throw error;
      }
      if (options?.audience) {
        token = await (0, import_exchange_vercel_oidc_token.exchangeVercelOidcToken)({
          token,
          audience: options.audience,
          jti: options.jti,
          skipCache: options.skipCache
        });
      }
      return token;
    }
    async function tryOidcTokenFromFile() {
      const tokenFile = process.env.VERCEL_OIDC_TOKEN_FILE;
      if (!tokenFile) {
        return null;
      }
      const token = (await (0, import_promises.readFile)(tokenFile, "utf8")).trim();
      if (!token) {
        throw new import_token_error.VercelOidcTokenError(
          `The Vercel OIDC token file is empty: ${tokenFile}`
        );
      }
      return token;
    }
  }
});

// ../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/create-vercel-app-token-provider.js
var require_create_vercel_app_token_provider = __commonJS({
  "../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/create-vercel-app-token-provider.js"(exports, module) {
    "use strict";
    var __defProp = Object.defineProperty;
    var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames = Object.getOwnPropertyNames;
    var __hasOwnProp = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames(from))
          if (!__hasOwnProp.call(to, key) && key !== except)
            __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
    var create_vercel_app_token_provider_exports = {};
    __export(create_vercel_app_token_provider_exports, {
      createVercelAppAuthHeaders: () => createVercelAppAuthHeaders2,
      createVercelAppTokenProvider: () => createVercelAppTokenProvider2
    });
    module.exports = __toCommonJS(create_vercel_app_token_provider_exports);
    var import_auth_errors = require_auth_errors();
    var import_version = require_version();
    var TOKEN_ENDPOINT = "https://api.vercel.com/login/oauth/token";
    var OIDC_BEARER_ASSERTION_TYPE = "urn:vercel:params:oauth:client-assertion-type:oidc-bearer";
    var DEFAULT_EXPIRATION_BUFFER_MS = 6e4;
    var REQUEST_TIMEOUT_MS = 3e4;
    var RETRY_DELAY_MS = 5e3;
    var MAX_RETRY_DELAY_MS = 3e4;
    var MAX_RETRY_AFTER_MS = 3e5;
    function createVercelAppTokenProvider2(options) {
      const { clientId, teamId } = options;
      if (!clientId) {
        throw new TypeError("`clientId` is required.");
      }
      if (options.oidcToken === void 0 === (options.clientSecret === void 0)) {
        throw new TypeError("Pass exactly one of `oidcToken` or `clientSecret`.");
      }
      if (options.clientSecret !== void 0 && !options.clientSecret) {
        throw new TypeError("`clientSecret` must not be empty.");
      }
      if (options.oidcToken === "") {
        throw new TypeError("`oidcToken` must not be empty.");
      }
      const bufferMs = options.expirationBufferMs ?? DEFAULT_EXPIRATION_BUFFER_MS;
      if (!(bufferMs >= 0)) {
        throw new TypeError("`expirationBufferMs` must be 0 or more.");
      }
      let cached;
      let pending;
      let failure;
      let failures = 0;
      async function getNewToken() {
        try {
          const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
          const auth = options.clientSecret !== void 0 ? { clientSecret: options.clientSecret } : {
            oidcToken: await untilAborted(
              readOidcToken(options.oidcToken),
              signal
            )
          };
          const requestedAt = Date.now();
          const { accessToken, expiresIn } = await requestVercelAppToken({
            clientId,
            teamId: teamId || ("oidcToken" in auth ? getOwnerId(auth.oidcToken) : void 0),
            auth,
            signal
          });
          const lifetimeMs = expiresIn * 1e3;
          const expiresAt = requestedAt + lifetimeMs;
          const refreshMs = Math.min(bufferMs, lifetimeMs / 2);
          cached = {
            token: accessToken,
            expiresAt,
            refreshAt: expiresAt - refreshMs,
            waitAt: expiresAt - refreshMs / 2
          };
          failure = void 0;
          failures = 0;
          return accessToken;
        } catch (error) {
          failures += 1;
          failure = {
            error,
            retryAt: Date.now() + getRetryDelayMs(failures, error)
          };
          if (cached !== void 0 && Date.now() < cached.expiresAt) {
            return cached.token;
          }
          throw error;
        }
      }
      return () => {
        const now = Date.now();
        if (cached !== void 0 && now < cached.refreshAt) {
          return Promise.resolve(cached.token);
        }
        const validToken = cached !== void 0 && now < cached.expiresAt ? cached.token : void 0;
        if (pending === void 0 && failure !== void 0 && now < failure.retryAt) {
          return validToken !== void 0 ? Promise.resolve(validToken) : Promise.reject(failure.error);
        }
        if (pending === void 0) {
          pending = getNewToken().finally(() => {
            pending = void 0;
          });
          pending.catch(() => {
          });
        }
        if (cached === void 0 || now >= cached.expiresAt) {
          return pending;
        }
        if (now < cached.waitAt) {
          return Promise.resolve(cached.token);
        }
        return waitAtMost(pending, (cached.expiresAt - now) / 2, cached.token);
      };
    }
    function createVercelAppAuthHeaders2(options) {
      const getVercelAppToken = createVercelAppTokenProvider2(options);
      return async () => ({
        authorization: `Bearer ${await getVercelAppToken()}`
      });
    }
    function getRetryDelayMs(failures, error) {
      const backoffMs = Math.min(RETRY_DELAY_MS * 2 ** (failures - 1), MAX_RETRY_DELAY_MS) * (0.5 + Math.random());
      const retryAfterMs = error instanceof import_auth_errors.VercelAppTokenError && error.retryAfterMs !== void 0 ? Math.min(error.retryAfterMs, MAX_RETRY_AFTER_MS) : 0;
      return Math.max(backoffMs, retryAfterMs);
    }
    function parseRetryAfterMs(value) {
      if (value === null || !value.trim()) {
        return void 0;
      }
      const seconds = Number(value);
      if (Number.isFinite(seconds)) {
        return Math.max(0, seconds * 1e3);
      }
      const date = Date.parse(value);
      return Number.isNaN(date) ? void 0 : Math.max(0, date - Date.now());
    }
    var VERCEL_OIDC_ISSUER = "https://oidc.vercel.com";
    function getOwnerId(oidcToken) {
      const payload = oidcToken.split(".")[1];
      if (!payload) {
        return void 0;
      }
      try {
        const claims = asRecord(
          JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")))
        );
        const iss = asString(claims?.iss);
        if (iss !== VERCEL_OIDC_ISSUER && !iss?.startsWith(`${VERCEL_OIDC_ISSUER}/`)) {
          return void 0;
        }
        const ownerId = asString(claims?.owner_id);
        return ownerId?.startsWith("team_") ? ownerId : void 0;
      } catch {
        return void 0;
      }
    }
    function untilAborted(promise, signal) {
      return new Promise((resolve, reject) => {
        const onAbort = () => reject(signal.reason);
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
        promise.then(
          (value) => {
            signal.removeEventListener("abort", onAbort);
            resolve(value);
          },
          (error) => {
            signal.removeEventListener("abort", onAbort);
            reject(error);
          }
        );
      });
    }
    function waitAtMost(promise, ms, fallback) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(fallback), ms);
        promise.then(
          (value) => {
            clearTimeout(timer);
            resolve(value);
          },
          (error) => {
            clearTimeout(timer);
            reject(error);
          }
        );
      });
    }
    async function readOidcToken(oidcToken) {
      const token = typeof oidcToken === "function" ? await oidcToken() : oidcToken;
      if (typeof token !== "string" || !token.trim()) {
        throw new import_auth_errors.VercelAppTokenError("The OIDC token is empty.");
      }
      return token.trim();
    }
    async function requestVercelAppToken({
      clientId,
      teamId,
      auth,
      signal
    }) {
      const form = new URLSearchParams({
        grant_type: "client_credentials",
        client_id: clientId
      });
      if ("clientSecret" in auth) {
        form.set("client_secret", auth.clientSecret);
      } else {
        form.set("client_assertion_type", OIDC_BEARER_ASSERTION_TYPE);
        form.set("client_assertion", auth.oidcToken);
      }
      if (teamId) {
        form.set("team_id", teamId);
      }
      const response = await fetch(TOKEN_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
          "User-Agent": `@vercel/oidc@${import_version.version}`
        },
        body: form,
        signal
      });
      let data;
      try {
        data = await response.json();
      } catch (error) {
        if (response.ok && !(error instanceof SyntaxError)) {
          throw error;
        }
        data = void 0;
      }
      if (!response.ok) {
        throw createErrorFromResponse(response, data);
      }
      if (!data || typeof data !== "object") {
        throw new import_auth_errors.VercelAppTokenError(
          "Failed to get a Vercel App token: response was not a JSON object",
          { status: response.status }
        );
      }
      const body = data;
      if (typeof body.access_token !== "string" || !body.access_token) {
        throw new import_auth_errors.VercelAppTokenError(
          "Failed to get a Vercel App token: response did not contain an access token",
          { status: response.status }
        );
      }
      if (typeof body.token_type !== "string" || body.token_type.toLowerCase() !== "bearer") {
        throw new import_auth_errors.VercelAppTokenError(
          "Failed to get a Vercel App token: response did not contain a Bearer token",
          { status: response.status }
        );
      }
      const expiresIn = typeof body.expires_in === "number" && Number.isFinite(body.expires_in) && body.expires_in > 0 ? body.expires_in : 0;
      return { accessToken: body.access_token, expiresIn };
    }
    function createErrorFromResponse(response, data) {
      const body = asRecord(data);
      const apiError = asRecord(body?.error);
      const code = asString(body?.error) ?? asString(apiError?.code);
      const description = asString(body?.error_description) ?? asString(apiError?.message);
      const reason = [code, description].filter(Boolean).join(": ") || response.statusText || "unknown error";
      return new import_auth_errors.VercelAppTokenError(
        `Failed to get a Vercel App token (HTTP ${response.status}): ${reason}`,
        {
          code,
          status: response.status,
          retryAfterMs: parseRetryAfterMs(response.headers.get("retry-after"))
        }
      );
    }
    function asRecord(value) {
      return value && typeof value === "object" ? value : void 0;
    }
    function asString(value) {
      return typeof value === "string" ? value : void 0;
    }
  }
});

// ../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/oidc-token-from-file.js
var require_oidc_token_from_file = __commonJS({
  "../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/oidc-token-from-file.js"(exports, module) {
    "use strict";
    var __defProp = Object.defineProperty;
    var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames = Object.getOwnPropertyNames;
    var __hasOwnProp = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames(from))
          if (!__hasOwnProp.call(to, key) && key !== except)
            __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
    var oidc_token_from_file_exports = {};
    __export(oidc_token_from_file_exports, {
      oidcTokenFromFile: () => oidcTokenFromFile2
    });
    module.exports = __toCommonJS(oidc_token_from_file_exports);
    var import_promises = __require("node:fs/promises");
    var import_auth_errors = require_auth_errors();
    function oidcTokenFromFile2(filePath) {
      if (!filePath) {
        throw new TypeError("`filePath` is required.");
      }
      let pendingRead;
      return () => {
        pendingRead ??= readTokenFile(filePath).finally(() => {
          pendingRead = void 0;
        });
        return pendingRead;
      };
    }
    async function readTokenFile(filePath) {
      const token = (await (0, import_promises.readFile)(filePath, "utf8")).trim();
      if (!token) {
        throw new import_auth_errors.VercelAppTokenError(`The OIDC token file is empty: ${filePath}`);
      }
      return token;
    }
  }
});

// ../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/index.js
var require_dist = __commonJS({
  "../../../../node_modules/@zukhruf/model-middleware/node_modules/@vercel/oidc/dist/index.js"(exports, module) {
    var __defProp = Object.defineProperty;
    var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
    var __getOwnPropNames = Object.getOwnPropertyNames;
    var __hasOwnProp = Object.prototype.hasOwnProperty;
    var __export = (target, all) => {
      for (var name in all)
        __defProp(target, name, { get: all[name], enumerable: true });
    };
    var __copyProps = (to, from, except, desc) => {
      if (from && typeof from === "object" || typeof from === "function") {
        for (let key of __getOwnPropNames(from))
          if (!__hasOwnProp.call(to, key) && key !== except)
            __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
      }
      return to;
    };
    var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
    var src_exports = {};
    __export(src_exports, {
      AccessTokenMissingError: () => import_auth_errors.AccessTokenMissingError,
      RefreshAccessTokenFailedError: () => import_auth_errors.RefreshAccessTokenFailedError,
      VercelAppTokenError: () => import_auth_errors.VercelAppTokenError,
      createVercelAppAuthHeaders: () => import_create_vercel_app_token_provider.createVercelAppAuthHeaders,
      createVercelAppTokenProvider: () => import_create_vercel_app_token_provider.createVercelAppTokenProvider,
      exchangeVercelOidcToken: () => import_exchange_vercel_oidc_token.exchangeVercelOidcToken,
      getContext: () => import_get_context.getContext,
      getVercelOidcToken: () => import_get_vercel_oidc_token_with_refresh.getVercelOidcToken,
      getVercelOidcTokenSync: () => import_get_vercel_oidc_token_sync.getVercelOidcTokenSync,
      getVercelToken: () => import_token_util.getVercelToken,
      oidcTokenFromFile: () => import_oidc_token_from_file.oidcTokenFromFile
    });
    module.exports = __toCommonJS(src_exports);
    var import_get_vercel_oidc_token_with_refresh = require_get_vercel_oidc_token_with_refresh();
    var import_get_vercel_oidc_token_sync = require_get_vercel_oidc_token_sync();
    var import_get_context = require_get_context();
    var import_auth_errors = require_auth_errors();
    var import_exchange_vercel_oidc_token = require_exchange_vercel_oidc_token();
    var import_token_util = require_token_util();
    var import_create_vercel_app_token_provider = require_create_vercel_app_token_provider();
    var import_oidc_token_from_file = require_oidc_token_from_file();
  }
});
export default require_dist();
