// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  __commonJS,
  __require,
  __toESM
} from "./chunk-KTVEKAIS.mjs";

// node_modules/yaml/dist/nodes/identity.js
var require_identity = __commonJS({
  "node_modules/yaml/dist/nodes/identity.js"(exports) {
    "use strict";
    var ALIAS = /* @__PURE__ */ Symbol.for("yaml.alias");
    var DOC = /* @__PURE__ */ Symbol.for("yaml.document");
    var MAP = /* @__PURE__ */ Symbol.for("yaml.map");
    var PAIR = /* @__PURE__ */ Symbol.for("yaml.pair");
    var SCALAR = /* @__PURE__ */ Symbol.for("yaml.scalar");
    var SEQ = /* @__PURE__ */ Symbol.for("yaml.seq");
    var NODE_TYPE = /* @__PURE__ */ Symbol.for("yaml.node.type");
    var isAlias = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === ALIAS;
    var isDocument = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === DOC;
    var isMap = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === MAP;
    var isPair = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === PAIR;
    var isScalar = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SCALAR;
    var isSeq = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SEQ;
    function isCollection(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case MAP:
          case SEQ:
            return true;
        }
      return false;
    }
    function isNode(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case ALIAS:
          case MAP:
          case SCALAR:
          case SEQ:
            return true;
        }
      return false;
    }
    var hasAnchor = (node) => (isScalar(node) || isCollection(node)) && !!node.anchor;
    exports.ALIAS = ALIAS;
    exports.DOC = DOC;
    exports.MAP = MAP;
    exports.NODE_TYPE = NODE_TYPE;
    exports.PAIR = PAIR;
    exports.SCALAR = SCALAR;
    exports.SEQ = SEQ;
    exports.hasAnchor = hasAnchor;
    exports.isAlias = isAlias;
    exports.isCollection = isCollection;
    exports.isDocument = isDocument;
    exports.isMap = isMap;
    exports.isNode = isNode;
    exports.isPair = isPair;
    exports.isScalar = isScalar;
    exports.isSeq = isSeq;
  }
});

// node_modules/yaml/dist/visit.js
var require_visit = __commonJS({
  "node_modules/yaml/dist/visit.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var BREAK = /* @__PURE__ */ Symbol("break visit");
    var SKIP = /* @__PURE__ */ Symbol("skip children");
    var REMOVE = /* @__PURE__ */ Symbol("remove node");
    function visit(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity2.isDocument(node)) {
        const cd = visit_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        visit_(null, node, visitor_, Object.freeze([]));
    }
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    function visit_(key, node, visitor, path) {
      const ctrl = callVisitor(key, node, visitor, path);
      if (identity2.isNode(ctrl) || identity2.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visit_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity2.isCollection(node)) {
          path = Object.freeze(path.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = visit_(i, node.items[i], visitor, path);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity2.isPair(node)) {
          path = Object.freeze(path.concat(node));
          const ck = visit_("key", node.key, visitor, path);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = visit_("value", node.value, visitor, path);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    async function visitAsync(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity2.isDocument(node)) {
        const cd = await visitAsync_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        await visitAsync_(null, node, visitor_, Object.freeze([]));
    }
    visitAsync.BREAK = BREAK;
    visitAsync.SKIP = SKIP;
    visitAsync.REMOVE = REMOVE;
    async function visitAsync_(key, node, visitor, path) {
      const ctrl = await callVisitor(key, node, visitor, path);
      if (identity2.isNode(ctrl) || identity2.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visitAsync_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity2.isCollection(node)) {
          path = Object.freeze(path.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = await visitAsync_(i, node.items[i], visitor, path);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity2.isPair(node)) {
          path = Object.freeze(path.concat(node));
          const ck = await visitAsync_("key", node.key, visitor, path);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = await visitAsync_("value", node.value, visitor, path);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    function initVisitor(visitor) {
      if (typeof visitor === "object" && (visitor.Collection || visitor.Node || visitor.Value)) {
        return Object.assign({
          Alias: visitor.Node,
          Map: visitor.Node,
          Scalar: visitor.Node,
          Seq: visitor.Node
        }, visitor.Value && {
          Map: visitor.Value,
          Scalar: visitor.Value,
          Seq: visitor.Value
        }, visitor.Collection && {
          Map: visitor.Collection,
          Seq: visitor.Collection
        }, visitor);
      }
      return visitor;
    }
    function callVisitor(key, node, visitor, path) {
      if (typeof visitor === "function")
        return visitor(key, node, path);
      if (identity2.isMap(node))
        return visitor.Map?.(key, node, path);
      if (identity2.isSeq(node))
        return visitor.Seq?.(key, node, path);
      if (identity2.isPair(node))
        return visitor.Pair?.(key, node, path);
      if (identity2.isScalar(node))
        return visitor.Scalar?.(key, node, path);
      if (identity2.isAlias(node))
        return visitor.Alias?.(key, node, path);
      return void 0;
    }
    function replaceNode(key, path, node) {
      const parent = path[path.length - 1];
      if (identity2.isCollection(parent)) {
        parent.items[key] = node;
      } else if (identity2.isPair(parent)) {
        if (key === "key")
          parent.key = node;
        else
          parent.value = node;
      } else if (identity2.isDocument(parent)) {
        parent.contents = node;
      } else {
        const pt = identity2.isAlias(parent) ? "alias" : "scalar";
        throw new Error(`Cannot replace node with ${pt} parent`);
      }
    }
    exports.visit = visit;
    exports.visitAsync = visitAsync;
  }
});

// node_modules/yaml/dist/doc/directives.js
var require_directives = __commonJS({
  "node_modules/yaml/dist/doc/directives.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var visit = require_visit();
    var escapeChars = {
      "!": "%21",
      ",": "%2C",
      "[": "%5B",
      "]": "%5D",
      "{": "%7B",
      "}": "%7D"
    };
    var escapeTagName = (tn) => tn.replace(/[!,[\]{}]/g, (ch) => escapeChars[ch]);
    var Directives = class _Directives {
      constructor(yaml, tags) {
        this.docStart = null;
        this.docEnd = false;
        this.yaml = Object.assign({}, _Directives.defaultYaml, yaml);
        this.tags = Object.assign({}, _Directives.defaultTags, tags);
      }
      clone() {
        const copy = new _Directives(this.yaml, this.tags);
        copy.docStart = this.docStart;
        return copy;
      }
      /**
       * During parsing, get a Directives instance for the current document and
       * update the stream state according to the current version's spec.
       */
      atDocument() {
        const res = new _Directives(this.yaml, this.tags);
        switch (this.yaml.version) {
          case "1.1":
            this.atNextDocument = true;
            break;
          case "1.2":
            this.atNextDocument = false;
            this.yaml = {
              explicit: _Directives.defaultYaml.explicit,
              version: "1.2"
            };
            this.tags = Object.assign({}, _Directives.defaultTags);
            break;
        }
        return res;
      }
      /**
       * @param onError - May be called even if the action was successful
       * @returns `true` on success
       */
      add(line, onError) {
        if (this.atNextDocument) {
          this.yaml = { explicit: _Directives.defaultYaml.explicit, version: "1.1" };
          this.tags = Object.assign({}, _Directives.defaultTags);
          this.atNextDocument = false;
        }
        const parts = line.trim().split(/[ \t]+/);
        const name = parts.shift();
        switch (name) {
          case "%TAG": {
            if (parts.length !== 2) {
              onError(0, "%TAG directive should contain exactly two parts");
              if (parts.length < 2)
                return false;
            }
            const [handle, prefix] = parts;
            this.tags[handle] = prefix;
            return true;
          }
          case "%YAML": {
            this.yaml.explicit = true;
            if (parts.length !== 1) {
              onError(0, "%YAML directive should contain exactly one part");
              return false;
            }
            const [version] = parts;
            if (version === "1.1" || version === "1.2") {
              this.yaml.version = version;
              return true;
            } else {
              const isValid = /^\d+\.\d+$/.test(version);
              onError(6, `Unsupported YAML version ${version}`, isValid);
              return false;
            }
          }
          default:
            onError(0, `Unknown directive ${name}`, true);
            return false;
        }
      }
      /**
       * Resolves a tag, matching handles to those defined in %TAG directives.
       *
       * @returns Resolved tag, which may also be the non-specific tag `'!'` or a
       *   `'!local'` tag, or `null` if unresolvable.
       */
      tagName(source, onError) {
        if (source === "!")
          return "!";
        if (source[0] !== "!") {
          onError(`Not a valid tag: ${source}`);
          return null;
        }
        if (source[1] === "<") {
          const verbatim = source.slice(2, -1);
          if (verbatim === "!" || verbatim === "!!") {
            onError(`Verbatim tags aren't resolved, so ${source} is invalid.`);
            return null;
          }
          if (source[source.length - 1] !== ">")
            onError("Verbatim tags must end with a >");
          return verbatim;
        }
        const [, handle, suffix] = source.match(/^(.*!)([^!]*)$/s);
        if (!suffix)
          onError(`The ${source} tag has no suffix`);
        const prefix = this.tags[handle];
        if (prefix) {
          try {
            return prefix + decodeURIComponent(suffix);
          } catch (error) {
            onError(String(error));
            return null;
          }
        }
        if (handle === "!")
          return source;
        onError(`Could not resolve tag: ${source}`);
        return null;
      }
      /**
       * Given a fully resolved tag, returns its printable string form,
       * taking into account current tag prefixes and defaults.
       */
      tagString(tag) {
        for (const [handle, prefix] of Object.entries(this.tags)) {
          if (tag.startsWith(prefix))
            return handle + escapeTagName(tag.substring(prefix.length));
        }
        return tag[0] === "!" ? tag : `!<${tag}>`;
      }
      toString(doc) {
        const lines = this.yaml.explicit ? [`%YAML ${this.yaml.version || "1.2"}`] : [];
        const tagEntries = Object.entries(this.tags);
        let tagNames;
        if (doc && tagEntries.length > 0 && identity2.isNode(doc.contents)) {
          const tags = {};
          visit.visit(doc.contents, (_key, node) => {
            if (identity2.isNode(node) && node.tag)
              tags[node.tag] = true;
          });
          tagNames = Object.keys(tags);
        } else
          tagNames = [];
        for (const [handle, prefix] of tagEntries) {
          if (handle === "!!" && prefix === "tag:yaml.org,2002:")
            continue;
          if (!doc || tagNames.some((tn) => tn.startsWith(prefix)))
            lines.push(`%TAG ${handle} ${prefix}`);
        }
        return lines.join("\n");
      }
    };
    Directives.defaultYaml = { explicit: false, version: "1.2" };
    Directives.defaultTags = { "!!": "tag:yaml.org,2002:" };
    exports.Directives = Directives;
  }
});

// node_modules/yaml/dist/doc/anchors.js
var require_anchors = __commonJS({
  "node_modules/yaml/dist/doc/anchors.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var visit = require_visit();
    function anchorIsValid(anchor) {
      if (/[\x00-\x19\s,[\]{}]/.test(anchor)) {
        const sa = JSON.stringify(anchor);
        const msg = `Anchor must not contain whitespace or control characters: ${sa}`;
        throw new Error(msg);
      }
      return true;
    }
    function anchorNames(root) {
      const anchors = /* @__PURE__ */ new Set();
      visit.visit(root, {
        Value(_key, node) {
          if (node.anchor)
            anchors.add(node.anchor);
        }
      });
      return anchors;
    }
    function findNewAnchor(prefix, exclude) {
      for (let i = 1; true; ++i) {
        const name = `${prefix}${i}`;
        if (!exclude.has(name))
          return name;
      }
    }
    function createNodeAnchors(doc, prefix) {
      const aliasObjects = [];
      const sourceObjects = /* @__PURE__ */ new Map();
      let prevAnchors = null;
      return {
        onAnchor: (source) => {
          aliasObjects.push(source);
          prevAnchors ?? (prevAnchors = anchorNames(doc));
          const anchor = findNewAnchor(prefix, prevAnchors);
          prevAnchors.add(anchor);
          return anchor;
        },
        /**
         * With circular references, the source node is only resolved after all
         * of its child nodes are. This is why anchors are set only after all of
         * the nodes have been created.
         */
        setAnchors: () => {
          for (const source of aliasObjects) {
            const ref = sourceObjects.get(source);
            if (typeof ref === "object" && ref.anchor && (identity2.isScalar(ref.node) || identity2.isCollection(ref.node))) {
              ref.node.anchor = ref.anchor;
            } else {
              const error = new Error("Failed to resolve repeated object (this should not happen)");
              error.source = source;
              throw error;
            }
          }
        },
        sourceObjects
      };
    }
    exports.anchorIsValid = anchorIsValid;
    exports.anchorNames = anchorNames;
    exports.createNodeAnchors = createNodeAnchors;
    exports.findNewAnchor = findNewAnchor;
  }
});

// node_modules/yaml/dist/doc/applyReviver.js
var require_applyReviver = __commonJS({
  "node_modules/yaml/dist/doc/applyReviver.js"(exports) {
    "use strict";
    function applyReviver(reviver, obj, key, val) {
      if (val && typeof val === "object") {
        if (Array.isArray(val)) {
          for (let i = 0, len = val.length; i < len; ++i) {
            const v0 = val[i];
            const v1 = applyReviver(reviver, val, String(i), v0);
            if (v1 === void 0)
              delete val[i];
            else if (v1 !== v0)
              val[i] = v1;
          }
        } else if (val instanceof Map) {
          for (const k of Array.from(val.keys())) {
            const v0 = val.get(k);
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              val.delete(k);
            else if (v1 !== v0)
              val.set(k, v1);
          }
        } else if (val instanceof Set) {
          for (const v0 of Array.from(val)) {
            const v1 = applyReviver(reviver, val, v0, v0);
            if (v1 === void 0)
              val.delete(v0);
            else if (v1 !== v0) {
              val.delete(v0);
              val.add(v1);
            }
          }
        } else {
          for (const [k, v0] of Object.entries(val)) {
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              delete val[k];
            else if (v1 !== v0)
              val[k] = v1;
          }
        }
      }
      return reviver.call(obj, key, val);
    }
    exports.applyReviver = applyReviver;
  }
});

// node_modules/yaml/dist/nodes/toJS.js
var require_toJS = __commonJS({
  "node_modules/yaml/dist/nodes/toJS.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    function toJS(value, arg, ctx) {
      if (Array.isArray(value))
        return value.map((v, i) => toJS(v, String(i), ctx));
      if (value && typeof value.toJSON === "function") {
        if (!ctx || !identity2.hasAnchor(value))
          return value.toJSON(arg, ctx);
        const data = { aliasCount: 0, count: 1, res: void 0 };
        ctx.anchors.set(value, data);
        ctx.onCreate = (res2) => {
          data.res = res2;
          delete ctx.onCreate;
        };
        const res = value.toJSON(arg, ctx);
        if (ctx.onCreate)
          ctx.onCreate(res);
        return res;
      }
      if (typeof value === "bigint" && !ctx?.keep)
        return Number(value);
      return value;
    }
    exports.toJS = toJS;
  }
});

// node_modules/yaml/dist/nodes/Node.js
var require_Node = __commonJS({
  "node_modules/yaml/dist/nodes/Node.js"(exports) {
    "use strict";
    var applyReviver = require_applyReviver();
    var identity2 = require_identity();
    var toJS = require_toJS();
    var NodeBase = class {
      constructor(type) {
        Object.defineProperty(this, identity2.NODE_TYPE, { value: type });
      }
      /** Create a copy of this node.  */
      clone() {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** A plain JavaScript representation of this node. */
      toJS(doc, { mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        if (!identity2.isDocument(doc))
          throw new TypeError("A document argument is required");
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc,
          keep: true,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this, "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
    };
    exports.NodeBase = NodeBase;
  }
});

// node_modules/yaml/dist/nodes/Alias.js
var require_Alias = __commonJS({
  "node_modules/yaml/dist/nodes/Alias.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var visit = require_visit();
    var identity2 = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var Alias = class extends Node.NodeBase {
      constructor(source) {
        super(identity2.ALIAS);
        this.source = source;
        Object.defineProperty(this, "tag", {
          set() {
            throw new Error("Alias nodes cannot have tags");
          }
        });
      }
      /**
       * Resolve the value of this alias within `doc`, finding the last
       * instance of the `source` anchor before this node.
       */
      resolve(doc, ctx) {
        if (ctx?.maxAliasCount === 0)
          throw new ReferenceError("Alias resolution is disabled");
        let nodes;
        if (ctx?.aliasResolveCache) {
          nodes = ctx.aliasResolveCache;
        } else {
          nodes = [];
          visit.visit(doc, {
            Node: (_key, node) => {
              if (identity2.isAlias(node) || identity2.hasAnchor(node))
                nodes.push(node);
            }
          });
          if (ctx)
            ctx.aliasResolveCache = nodes;
        }
        let found = void 0;
        for (const node of nodes) {
          if (node === this)
            break;
          if (node.anchor === this.source)
            found = node;
        }
        if (found && ctx) {
          const { anchors: anchors2, doc: doc2, maxAliasCount } = ctx;
          let data = anchors2.get(found);
          if (!data) {
            toJS.toJS(found, null, ctx);
            data = anchors2.get(found);
          }
          if (data?.res === void 0) {
            const msg = "This should not happen: Alias anchor was not resolved?";
            throw new ReferenceError(msg);
          }
          if (maxAliasCount >= 0) {
            data.count += 1;
            if (data.aliasCount === 0)
              data.aliasCount = getAliasCount(doc2, found, anchors2);
            if (data.count * data.aliasCount > maxAliasCount) {
              const msg = "Excessive alias count indicates a resource exhaustion attack";
              throw new ReferenceError(msg);
            }
          }
        }
        return found;
      }
      toJSON(_arg, ctx) {
        if (!ctx)
          return { source: this.source };
        const source = this.resolve(ctx.doc, ctx);
        if (!source) {
          const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
          throw new ReferenceError(msg);
        }
        return ctx.anchors.get(source).res;
      }
      toString(ctx, _onComment, _onChompKeep) {
        const src = `*${this.source}`;
        if (ctx) {
          anchors.anchorIsValid(this.source);
          if (ctx.options.verifyAliasOrder && !ctx.anchors.has(this.source)) {
            const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
            throw new Error(msg);
          }
          if (ctx.implicitKey)
            return `${src} `;
        }
        return src;
      }
    };
    function getAliasCount(doc, node, anchors2) {
      if (identity2.isAlias(node)) {
        const source = node.resolve(doc);
        const anchor = anchors2 && source && anchors2.get(source);
        return anchor ? anchor.count * anchor.aliasCount : 0;
      } else if (identity2.isCollection(node)) {
        let count = 0;
        for (const item of node.items) {
          const c = getAliasCount(doc, item, anchors2);
          if (c > count)
            count = c;
        }
        return count;
      } else if (identity2.isPair(node)) {
        const kc = getAliasCount(doc, node.key, anchors2);
        const vc = getAliasCount(doc, node.value, anchors2);
        return Math.max(kc, vc);
      }
      return 1;
    }
    exports.Alias = Alias;
  }
});

// node_modules/yaml/dist/nodes/Scalar.js
var require_Scalar = __commonJS({
  "node_modules/yaml/dist/nodes/Scalar.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var isScalarValue = (value) => !value || typeof value !== "function" && typeof value !== "object";
    var Scalar = class extends Node.NodeBase {
      constructor(value) {
        super(identity2.SCALAR);
        this.value = value;
      }
      toJSON(arg, ctx) {
        return ctx?.keep ? this.value : toJS.toJS(this.value, arg, ctx);
      }
      toString() {
        return String(this.value);
      }
    };
    Scalar.BLOCK_FOLDED = "BLOCK_FOLDED";
    Scalar.BLOCK_LITERAL = "BLOCK_LITERAL";
    Scalar.PLAIN = "PLAIN";
    Scalar.QUOTE_DOUBLE = "QUOTE_DOUBLE";
    Scalar.QUOTE_SINGLE = "QUOTE_SINGLE";
    exports.Scalar = Scalar;
    exports.isScalarValue = isScalarValue;
  }
});

// node_modules/yaml/dist/doc/createNode.js
var require_createNode = __commonJS({
  "node_modules/yaml/dist/doc/createNode.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity2 = require_identity();
    var Scalar = require_Scalar();
    var defaultTagPrefix = "tag:yaml.org,2002:";
    function findTagObject(value, tagName, tags) {
      if (tagName) {
        const match = tags.filter((t) => t.tag === tagName);
        const tagObj = match.find((t) => !t.format) ?? match[0];
        if (!tagObj)
          throw new Error(`Tag ${tagName} not found`);
        return tagObj;
      }
      return tags.find((t) => t.identify?.(value) && !t.format);
    }
    function createNode(value, tagName, ctx) {
      if (identity2.isDocument(value))
        value = value.contents;
      if (identity2.isNode(value))
        return value;
      if (identity2.isPair(value)) {
        const map = ctx.schema[identity2.MAP].createNode?.(ctx.schema, null, ctx);
        map.items.push(value);
        return map;
      }
      if (value instanceof String || value instanceof Number || value instanceof Boolean || typeof BigInt !== "undefined" && value instanceof BigInt) {
        value = value.valueOf();
      }
      const { aliasDuplicateObjects, onAnchor, onTagObj, schema, sourceObjects } = ctx;
      let ref = void 0;
      if (aliasDuplicateObjects && value && typeof value === "object") {
        ref = sourceObjects.get(value);
        if (ref) {
          ref.anchor ?? (ref.anchor = onAnchor(value));
          return new Alias.Alias(ref.anchor);
        } else {
          ref = { anchor: null, node: null };
          sourceObjects.set(value, ref);
        }
      }
      if (tagName?.startsWith("!!"))
        tagName = defaultTagPrefix + tagName.slice(2);
      let tagObj = findTagObject(value, tagName, schema.tags);
      if (!tagObj) {
        if (value && typeof value.toJSON === "function") {
          value = value.toJSON();
        }
        if (!value || typeof value !== "object") {
          const node2 = new Scalar.Scalar(value);
          if (ref)
            ref.node = node2;
          return node2;
        }
        tagObj = value instanceof Map ? schema[identity2.MAP] : Symbol.iterator in Object(value) ? schema[identity2.SEQ] : schema[identity2.MAP];
      }
      if (onTagObj) {
        onTagObj(tagObj);
        delete ctx.onTagObj;
      }
      const node = tagObj?.createNode ? tagObj.createNode(ctx.schema, value, ctx) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx.schema, value, ctx) : new Scalar.Scalar(value);
      if (tagName)
        node.tag = tagName;
      else if (!tagObj.default)
        node.tag = tagObj.tag;
      if (ref)
        ref.node = node;
      return node;
    }
    exports.createNode = createNode;
  }
});

// node_modules/yaml/dist/nodes/Collection.js
var require_Collection = __commonJS({
  "node_modules/yaml/dist/nodes/Collection.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var identity2 = require_identity();
    var Node = require_Node();
    function collectionFromPath(schema, path, value) {
      let v = value;
      for (let i = path.length - 1; i >= 0; --i) {
        const k = path[i];
        if (typeof k === "number" && Number.isInteger(k) && k >= 0) {
          const a = [];
          a[k] = v;
          v = a;
        } else {
          v = /* @__PURE__ */ new Map([[k, v]]);
        }
      }
      return createNode.createNode(v, void 0, {
        aliasDuplicateObjects: false,
        keepUndefined: false,
        onAnchor: () => {
          throw new Error("This should not happen, please report a bug.");
        },
        schema,
        sourceObjects: /* @__PURE__ */ new Map()
      });
    }
    var isEmptyPath = (path) => path == null || typeof path === "object" && !!path[Symbol.iterator]().next().done;
    var Collection = class extends Node.NodeBase {
      constructor(type, schema) {
        super(type);
        Object.defineProperty(this, "schema", {
          value: schema,
          configurable: true,
          enumerable: false,
          writable: true
        });
      }
      /**
       * Create a copy of this collection.
       *
       * @param schema - If defined, overwrites the original's schema
       */
      clone(schema) {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (schema)
          copy.schema = schema;
        copy.items = copy.items.map((it) => identity2.isNode(it) || identity2.isPair(it) ? it.clone(schema) : it);
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /**
       * Adds a value to the collection. For `!!map` and `!!omap` the value must
       * be a Pair instance or a `{ key, value }` object, which may not have a key
       * that already exists in the map.
       */
      addIn(path, value) {
        if (isEmptyPath(path))
          this.add(value);
        else {
          const [key, ...rest] = path;
          const node = this.get(key, true);
          if (identity2.isCollection(node))
            node.addIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
      /**
       * Removes a value from the collection.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        const [key, ...rest] = path;
        if (rest.length === 0)
          return this.delete(key);
        const node = this.get(key, true);
        if (identity2.isCollection(node))
          return node.deleteIn(rest);
        else
          throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        const [key, ...rest] = path;
        const node = this.get(key, true);
        if (rest.length === 0)
          return !keepScalar && identity2.isScalar(node) ? node.value : node;
        else
          return identity2.isCollection(node) ? node.getIn(rest, keepScalar) : void 0;
      }
      hasAllNullValues(allowScalar) {
        return this.items.every((node) => {
          if (!identity2.isPair(node))
            return false;
          const n = node.value;
          return n == null || allowScalar && identity2.isScalar(n) && n.value == null && !n.commentBefore && !n.comment && !n.tag;
        });
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       */
      hasIn(path) {
        const [key, ...rest] = path;
        if (rest.length === 0)
          return this.has(key);
        const node = this.get(key, true);
        return identity2.isCollection(node) ? node.hasIn(rest) : false;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        const [key, ...rest] = path;
        if (rest.length === 0) {
          this.set(key, value);
        } else {
          const node = this.get(key, true);
          if (identity2.isCollection(node))
            node.setIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
    };
    exports.Collection = Collection;
    exports.collectionFromPath = collectionFromPath;
    exports.isEmptyPath = isEmptyPath;
  }
});

// node_modules/yaml/dist/stringify/stringifyComment.js
var require_stringifyComment = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyComment.js"(exports) {
    "use strict";
    var stringifyComment = (str) => str.replace(/^(?!$)(?: $)?/gm, "#");
    function indentComment(comment, indent) {
      if (/^\n+$/.test(comment))
        return comment.substring(1);
      return indent ? comment.replace(/^(?! *$)/gm, indent) : comment;
    }
    var lineComment = (str, indent, comment) => str.endsWith("\n") ? indentComment(comment, indent) : comment.includes("\n") ? "\n" + indentComment(comment, indent) : (str.endsWith(" ") ? "" : " ") + comment;
    exports.indentComment = indentComment;
    exports.lineComment = lineComment;
    exports.stringifyComment = stringifyComment;
  }
});

// node_modules/yaml/dist/stringify/foldFlowLines.js
var require_foldFlowLines = __commonJS({
  "node_modules/yaml/dist/stringify/foldFlowLines.js"(exports) {
    "use strict";
    var FOLD_FLOW = "flow";
    var FOLD_BLOCK = "block";
    var FOLD_QUOTED = "quoted";
    function foldFlowLines(text, indent, mode = "flow", { indentAtStart, lineWidth = 80, minContentWidth = 20, onFold, onOverflow } = {}) {
      if (!lineWidth || lineWidth < 0)
        return text;
      if (lineWidth < minContentWidth)
        minContentWidth = 0;
      const endStep = Math.max(1 + minContentWidth, 1 + lineWidth - indent.length);
      if (text.length <= endStep)
        return text;
      const folds = [];
      const escapedFolds = {};
      let end = lineWidth - indent.length;
      if (typeof indentAtStart === "number") {
        if (indentAtStart > lineWidth - Math.max(2, minContentWidth))
          folds.push(0);
        else
          end = lineWidth - indentAtStart;
      }
      let split = void 0;
      let prev = void 0;
      let overflow = false;
      let i = -1;
      let escStart = -1;
      let escEnd = -1;
      if (mode === FOLD_BLOCK) {
        i = consumeMoreIndentedLines(text, i, indent.length);
        if (i !== -1)
          end = i + endStep;
      }
      for (let ch; ch = text[i += 1]; ) {
        if (mode === FOLD_QUOTED && ch === "\\") {
          escStart = i;
          switch (text[i + 1]) {
            case "x":
              i += 3;
              break;
            case "u":
              i += 5;
              break;
            case "U":
              i += 9;
              break;
            default:
              i += 1;
          }
          escEnd = i;
        }
        if (ch === "\n") {
          if (mode === FOLD_BLOCK)
            i = consumeMoreIndentedLines(text, i, indent.length);
          end = i + indent.length + endStep;
          split = void 0;
        } else {
          if (ch === " " && prev && prev !== " " && prev !== "\n" && prev !== "	") {
            const next = text[i + 1];
            if (next && next !== " " && next !== "\n" && next !== "	")
              split = i;
          }
          if (i >= end) {
            if (split) {
              folds.push(split);
              end = split + endStep;
              split = void 0;
            } else if (mode === FOLD_QUOTED) {
              while (prev === " " || prev === "	") {
                prev = ch;
                ch = text[i += 1];
                overflow = true;
              }
              const j = i > escEnd + 1 ? i - 2 : escStart - 1;
              if (escapedFolds[j])
                return text;
              folds.push(j);
              escapedFolds[j] = true;
              end = j + endStep;
              split = void 0;
            } else {
              overflow = true;
            }
          }
        }
        prev = ch;
      }
      if (overflow && onOverflow)
        onOverflow();
      if (folds.length === 0)
        return text;
      if (onFold)
        onFold();
      let res = text.slice(0, folds[0]);
      for (let i2 = 0; i2 < folds.length; ++i2) {
        const fold = folds[i2];
        const end2 = folds[i2 + 1] || text.length;
        if (fold === 0)
          res = `
${indent}${text.slice(0, end2)}`;
        else {
          if (mode === FOLD_QUOTED && escapedFolds[fold])
            res += `${text[fold]}\\`;
          res += `
${indent}${text.slice(fold + 1, end2)}`;
        }
      }
      return res;
    }
    function consumeMoreIndentedLines(text, i, indent) {
      let end = i;
      let start = i + 1;
      let ch = text[start];
      while (ch === " " || ch === "	") {
        if (i < start + indent) {
          ch = text[++i];
        } else {
          do {
            ch = text[++i];
          } while (ch && ch !== "\n");
          end = i;
          start = i + 1;
          ch = text[start];
        }
      }
      return end;
    }
    exports.FOLD_BLOCK = FOLD_BLOCK;
    exports.FOLD_FLOW = FOLD_FLOW;
    exports.FOLD_QUOTED = FOLD_QUOTED;
    exports.foldFlowLines = foldFlowLines;
  }
});

// node_modules/yaml/dist/stringify/stringifyString.js
var require_stringifyString = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyString.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var foldFlowLines = require_foldFlowLines();
    var getFoldOptions = (ctx, isBlock) => ({
      indentAtStart: isBlock ? ctx.indent.length : ctx.indentAtStart,
      lineWidth: ctx.options.lineWidth,
      minContentWidth: ctx.options.minContentWidth
    });
    var containsDocumentMarker = (str) => /^(%|---|\.\.\.)/m.test(str);
    function lineLengthOverLimit(str, lineWidth, indentLength) {
      if (!lineWidth || lineWidth < 0)
        return false;
      const limit = lineWidth - indentLength;
      const strLen = str.length;
      if (strLen <= limit)
        return false;
      for (let i = 0, start = 0; i < strLen; ++i) {
        if (str[i] === "\n") {
          if (i - start > limit)
            return true;
          start = i + 1;
          if (strLen - start <= limit)
            return false;
        }
      }
      return true;
    }
    function doubleQuotedString(value, ctx) {
      const json = JSON.stringify(value);
      if (ctx.options.doubleQuotedAsJSON)
        return json;
      const { implicitKey } = ctx;
      const minMultiLineLength = ctx.options.doubleQuotedMinMultiLineLength;
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      let str = "";
      let start = 0;
      for (let i = 0, ch = json[i]; ch; ch = json[++i]) {
        if (ch === " " && json[i + 1] === "\\" && json[i + 2] === "n") {
          str += json.slice(start, i) + "\\ ";
          i += 1;
          start = i;
          ch = "\\";
        }
        if (ch === "\\")
          switch (json[i + 1]) {
            case "u":
              {
                str += json.slice(start, i);
                const code = json.substr(i + 2, 4);
                switch (code) {
                  case "0000":
                    str += "\\0";
                    break;
                  case "0007":
                    str += "\\a";
                    break;
                  case "000b":
                    str += "\\v";
                    break;
                  case "001b":
                    str += "\\e";
                    break;
                  case "0085":
                    str += "\\N";
                    break;
                  case "00a0":
                    str += "\\_";
                    break;
                  case "2028":
                    str += "\\L";
                    break;
                  case "2029":
                    str += "\\P";
                    break;
                  default:
                    if (code.substr(0, 2) === "00")
                      str += "\\x" + code.substr(2);
                    else
                      str += json.substr(i, 6);
                }
                i += 5;
                start = i + 1;
              }
              break;
            case "n":
              if (implicitKey || json[i + 2] === '"' || json.length < minMultiLineLength) {
                i += 1;
              } else {
                str += json.slice(start, i) + "\n\n";
                while (json[i + 2] === "\\" && json[i + 3] === "n" && json[i + 4] !== '"') {
                  str += "\n";
                  i += 2;
                }
                str += indent;
                if (json[i + 2] === " ")
                  str += "\\";
                i += 1;
                start = i + 1;
              }
              break;
            default:
              i += 1;
          }
      }
      str = start ? str + json.slice(start) : json;
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_QUOTED, getFoldOptions(ctx, false));
    }
    function singleQuotedString(value, ctx) {
      if (ctx.options.singleQuote === false || ctx.implicitKey && value.includes("\n") || /[ \t]\n|\n[ \t]/.test(value))
        return doubleQuotedString(value, ctx);
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      const res = "'" + value.replace(/'/g, "''").replace(/\n+/g, `$&
${indent}`) + "'";
      return ctx.implicitKey ? res : foldFlowLines.foldFlowLines(res, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function quotedString(value, ctx) {
      const { singleQuote } = ctx.options;
      let qs;
      if (singleQuote === false)
        qs = doubleQuotedString;
      else {
        const hasDouble = value.includes('"');
        const hasSingle = value.includes("'");
        if (hasDouble && !hasSingle)
          qs = singleQuotedString;
        else if (hasSingle && !hasDouble)
          qs = doubleQuotedString;
        else
          qs = singleQuote ? singleQuotedString : doubleQuotedString;
      }
      return qs(value, ctx);
    }
    var blockEndNewlines;
    try {
      blockEndNewlines = new RegExp("(^|(?<!\n))\n+(?!\n|$)", "g");
    } catch {
      blockEndNewlines = /\n+(?!\n|$)/g;
    }
    function blockString({ comment, type, value }, ctx, onComment, onChompKeep) {
      const { blockQuote, commentString, lineWidth } = ctx.options;
      if (!blockQuote || /\n[\t ]+$/.test(value)) {
        return quotedString(value, ctx);
      }
      const indent = ctx.indent || (ctx.forceBlockIndent || containsDocumentMarker(value) ? "  " : "");
      const literal = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar.Scalar.BLOCK_FOLDED ? false : type === Scalar.Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
      if (!value)
        return literal ? "|\n" : ">\n";
      let chomp;
      let endStart;
      for (endStart = value.length; endStart > 0; --endStart) {
        const ch = value[endStart - 1];
        if (ch !== "\n" && ch !== "	" && ch !== " ")
          break;
      }
      let end = value.substring(endStart);
      const endNlPos = end.indexOf("\n");
      if (endNlPos === -1) {
        chomp = "-";
      } else if (value === end || endNlPos !== end.length - 1) {
        chomp = "+";
        if (onChompKeep)
          onChompKeep();
      } else {
        chomp = "";
      }
      if (end) {
        value = value.slice(0, -end.length);
        if (end[end.length - 1] === "\n")
          end = end.slice(0, -1);
        end = end.replace(blockEndNewlines, `$&${indent}`);
      }
      let startWithSpace = false;
      let startEnd;
      let startNlPos = -1;
      for (startEnd = 0; startEnd < value.length; ++startEnd) {
        const ch = value[startEnd];
        if (ch === " ")
          startWithSpace = true;
        else if (ch === "\n")
          startNlPos = startEnd;
        else
          break;
      }
      let start = value.substring(0, startNlPos < startEnd ? startNlPos + 1 : startEnd);
      if (start) {
        value = value.substring(start.length);
        start = start.replace(/\n+/g, `$&${indent}`);
      }
      const indentSize = indent ? "2" : "1";
      let header = (startWithSpace ? indentSize : "") + chomp;
      if (comment) {
        header += " " + commentString(comment.replace(/ ?[\r\n]+/g, " "));
        if (onComment)
          onComment();
      }
      if (!literal) {
        const foldedValue = value.replace(/\n+/g, "\n$&").replace(/(?:^|\n)([\t ].*)(?:([\n\t ]*)\n(?![\n\t ]))?/g, "$1$2").replace(/\n+/g, `$&${indent}`);
        let literalFallback = false;
        const foldOptions = getFoldOptions(ctx, true);
        if (blockQuote !== "folded" && type !== Scalar.Scalar.BLOCK_FOLDED) {
          foldOptions.onOverflow = () => {
            literalFallback = true;
          };
        }
        const body = foldFlowLines.foldFlowLines(`${start}${foldedValue}${end}`, indent, foldFlowLines.FOLD_BLOCK, foldOptions);
        if (!literalFallback)
          return `>${header}
${indent}${body}`;
      }
      value = value.replace(/\n+/g, `$&${indent}`);
      return `|${header}
${indent}${start}${value}${end}`;
    }
    function plainString(item, ctx, onComment, onChompKeep) {
      const { type, value } = item;
      const { actualString, implicitKey, indent, indentStep, inFlow } = ctx;
      if (implicitKey && value.includes("\n") || inFlow && /[[\]{},]/.test(value)) {
        return quotedString(value, ctx);
      }
      if (/^[\n\t ,[\]{}#&*!|>'"%@`]|^[?-]$|^[?-][ \t]|[\n:][ \t]|[ \t]\n|[\n\t ]#|[\n\t :]$/.test(value)) {
        return implicitKey || inFlow || !value.includes("\n") ? quotedString(value, ctx) : blockString(item, ctx, onComment, onChompKeep);
      }
      if (!implicitKey && !inFlow && type !== Scalar.Scalar.PLAIN && value.includes("\n")) {
        return blockString(item, ctx, onComment, onChompKeep);
      }
      if (containsDocumentMarker(value)) {
        if (indent === "") {
          ctx.forceBlockIndent = true;
          return blockString(item, ctx, onComment, onChompKeep);
        } else if (implicitKey && indent === indentStep) {
          return quotedString(value, ctx);
        }
      }
      const str = value.replace(/\n+/g, `$&
${indent}`);
      if (actualString) {
        const test = (tag) => tag.default && tag.tag !== "tag:yaml.org,2002:str" && tag.test?.test(str);
        const { compat, tags } = ctx.doc.schema;
        if (tags.some(test) || compat?.some(test))
          return quotedString(value, ctx);
      }
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function stringifyString(item, ctx, onComment, onChompKeep) {
      const { implicitKey, inFlow } = ctx;
      const ss = typeof item.value === "string" ? item : Object.assign({}, item, { value: String(item.value) });
      let { type } = item;
      if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
        if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value))
          type = Scalar.Scalar.QUOTE_DOUBLE;
      }
      const _stringify = (_type) => {
        switch (_type) {
          case Scalar.Scalar.BLOCK_FOLDED:
          case Scalar.Scalar.BLOCK_LITERAL:
            return implicitKey || inFlow ? quotedString(ss.value, ctx) : blockString(ss, ctx, onComment, onChompKeep);
          case Scalar.Scalar.QUOTE_DOUBLE:
            return doubleQuotedString(ss.value, ctx);
          case Scalar.Scalar.QUOTE_SINGLE:
            return singleQuotedString(ss.value, ctx);
          case Scalar.Scalar.PLAIN:
            return plainString(ss, ctx, onComment, onChompKeep);
          default:
            return null;
        }
      };
      let res = _stringify(type);
      if (res === null) {
        const { defaultKeyType, defaultStringType } = ctx.options;
        const t = implicitKey && defaultKeyType || defaultStringType;
        res = _stringify(t);
        if (res === null)
          throw new Error(`Unsupported default string type ${t}`);
      }
      return res;
    }
    exports.stringifyString = stringifyString;
  }
});

// node_modules/yaml/dist/stringify/stringify.js
var require_stringify = __commonJS({
  "node_modules/yaml/dist/stringify/stringify.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var identity2 = require_identity();
    var stringifyComment = require_stringifyComment();
    var stringifyString = require_stringifyString();
    function createStringifyContext(doc, options) {
      const opt = Object.assign({
        blockQuote: true,
        commentString: stringifyComment.stringifyComment,
        defaultKeyType: null,
        defaultStringType: "PLAIN",
        directives: null,
        doubleQuotedAsJSON: false,
        doubleQuotedMinMultiLineLength: 40,
        falseStr: "false",
        flowCollectionPadding: true,
        indentSeq: true,
        lineWidth: 80,
        minContentWidth: 20,
        nullStr: "null",
        simpleKeys: false,
        singleQuote: null,
        trailingComma: false,
        trueStr: "true",
        verifyAliasOrder: true
      }, doc.schema.toStringOptions, options);
      let inFlow;
      switch (opt.collectionStyle) {
        case "block":
          inFlow = false;
          break;
        case "flow":
          inFlow = true;
          break;
        default:
          inFlow = null;
      }
      return {
        anchors: /* @__PURE__ */ new Set(),
        doc,
        flowCollectionPadding: opt.flowCollectionPadding ? " " : "",
        indent: "",
        indentStep: typeof opt.indent === "number" ? " ".repeat(opt.indent) : "  ",
        inFlow,
        options: opt
      };
    }
    function getTagObject(tags, item) {
      if (item.tag) {
        const match = tags.filter((t) => t.tag === item.tag);
        if (match.length > 0)
          return match.find((t) => t.format === item.format) ?? match[0];
      }
      let tagObj = void 0;
      let obj;
      if (identity2.isScalar(item)) {
        obj = item.value;
        let match = tags.filter((t) => t.identify?.(obj));
        if (match.length > 1) {
          const testMatch = match.filter((t) => t.test);
          if (testMatch.length > 0)
            match = testMatch;
        }
        tagObj = match.find((t) => t.format === item.format) ?? match.find((t) => !t.format);
      } else {
        obj = item;
        tagObj = tags.find((t) => t.nodeClass && obj instanceof t.nodeClass);
      }
      if (!tagObj) {
        const name = obj?.constructor?.name ?? (obj === null ? "null" : typeof obj);
        throw new Error(`Tag not resolved for ${name} value`);
      }
      return tagObj;
    }
    function stringifyProps(node, tagObj, { anchors: anchors$1, doc }) {
      if (!doc.directives)
        return "";
      const props = [];
      const anchor = (identity2.isScalar(node) || identity2.isCollection(node)) && node.anchor;
      if (anchor && anchors.anchorIsValid(anchor)) {
        anchors$1.add(anchor);
        props.push(`&${anchor}`);
      }
      const tag = node.tag ?? (tagObj.default ? null : tagObj.tag);
      if (tag)
        props.push(doc.directives.tagString(tag));
      return props.join(" ");
    }
    function stringify(item, ctx, onComment, onChompKeep) {
      if (identity2.isPair(item))
        return item.toString(ctx, onComment, onChompKeep);
      if (identity2.isAlias(item)) {
        if (ctx.doc.directives)
          return item.toString(ctx);
        if (ctx.resolvedAliases?.has(item)) {
          throw new TypeError(`Cannot stringify circular structure without alias nodes`);
        } else {
          if (ctx.resolvedAliases)
            ctx.resolvedAliases.add(item);
          else
            ctx.resolvedAliases = /* @__PURE__ */ new Set([item]);
          item = item.resolve(ctx.doc);
        }
      }
      let tagObj = void 0;
      const node = identity2.isNode(item) ? item : ctx.doc.createNode(item, { onTagObj: (o) => tagObj = o });
      tagObj ?? (tagObj = getTagObject(ctx.doc.schema.tags, node));
      const props = stringifyProps(node, tagObj, ctx);
      if (props.length > 0)
        ctx.indentAtStart = (ctx.indentAtStart ?? 0) + props.length + 1;
      const str = typeof tagObj.stringify === "function" ? tagObj.stringify(node, ctx, onComment, onChompKeep) : identity2.isScalar(node) ? stringifyString.stringifyString(node, ctx, onComment, onChompKeep) : node.toString(ctx, onComment, onChompKeep);
      if (!props)
        return str;
      return identity2.isScalar(node) || str[0] === "{" || str[0] === "[" ? `${props} ${str}` : `${props}
${ctx.indent}${str}`;
    }
    exports.createStringifyContext = createStringifyContext;
    exports.stringify = stringify;
  }
});

// node_modules/yaml/dist/stringify/stringifyPair.js
var require_stringifyPair = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyPair.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Scalar = require_Scalar();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyPair({ key, value }, ctx, onComment, onChompKeep) {
      const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx;
      let keyComment = identity2.isNode(key) && key.comment || null;
      if (simpleKeys) {
        if (keyComment) {
          throw new Error("With simple keys, key nodes cannot have comments");
        }
        if (identity2.isCollection(key) || !identity2.isNode(key) && typeof key === "object") {
          const msg = "With simple keys, collection cannot be used as a key value";
          throw new Error(msg);
        }
      }
      let explicitKey = !simpleKeys && (!key || keyComment && value == null && !ctx.inFlow || identity2.isCollection(key) || (identity2.isScalar(key) ? key.type === Scalar.Scalar.BLOCK_FOLDED || key.type === Scalar.Scalar.BLOCK_LITERAL : typeof key === "object"));
      ctx = Object.assign({}, ctx, {
        allNullValues: false,
        implicitKey: !explicitKey && (simpleKeys || !allNullValues),
        indent: indent + indentStep
      });
      let keyCommentDone = false;
      let chompKeep = false;
      let str = stringify.stringify(key, ctx, () => keyCommentDone = true, () => chompKeep = true);
      if (!explicitKey && !ctx.inFlow && str.length > 1024) {
        if (simpleKeys)
          throw new Error("With simple keys, single line scalar must not span more than 1024 characters");
        explicitKey = true;
      }
      if (ctx.inFlow) {
        if (allNullValues || value == null) {
          if (keyCommentDone && onComment)
            onComment();
          return str === "" ? "?" : explicitKey ? `? ${str}` : str;
        }
      } else if (allNullValues && !simpleKeys || value == null && explicitKey) {
        str = `? ${str}`;
        if (keyComment && !keyCommentDone) {
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        } else if (chompKeep && onChompKeep)
          onChompKeep();
        return str;
      }
      if (keyCommentDone)
        keyComment = null;
      if (explicitKey) {
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        str = `? ${str}
${indent}:`;
      } else {
        str = `${str}:`;
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
      }
      let vsb, vcb, valueComment;
      if (identity2.isNode(value)) {
        vsb = !!value.spaceBefore;
        vcb = value.commentBefore;
        valueComment = value.comment;
      } else {
        vsb = false;
        vcb = null;
        valueComment = null;
        if (value && typeof value === "object")
          value = doc.createNode(value);
      }
      ctx.implicitKey = false;
      if (!explicitKey && !keyComment && identity2.isScalar(value))
        ctx.indentAtStart = str.length + 1;
      chompKeep = false;
      if (!indentSeq && indentStep.length >= 2 && !ctx.inFlow && !explicitKey && identity2.isSeq(value) && !value.flow && !value.tag && !value.anchor) {
        ctx.indent = ctx.indent.substring(2);
      }
      let valueCommentDone = false;
      const valueStr = stringify.stringify(value, ctx, () => valueCommentDone = true, () => chompKeep = true);
      let ws = " ";
      if (keyComment || vsb || vcb) {
        ws = vsb ? "\n" : "";
        if (vcb) {
          const cs = commentString(vcb);
          ws += `
${stringifyComment.indentComment(cs, ctx.indent)}`;
        }
        if (valueStr === "" && !ctx.inFlow) {
          if (ws === "\n" && valueComment)
            ws = "\n\n";
        } else {
          ws += `
${ctx.indent}`;
        }
      } else if (!explicitKey && identity2.isCollection(value)) {
        const vs0 = valueStr[0];
        const nl0 = valueStr.indexOf("\n");
        const hasNewline = nl0 !== -1;
        const flow = ctx.inFlow ?? value.flow ?? value.items.length === 0;
        if (hasNewline || !flow) {
          let hasPropsLine = false;
          if (hasNewline && (vs0 === "&" || vs0 === "!")) {
            let sp0 = valueStr.indexOf(" ");
            if (vs0 === "&" && sp0 !== -1 && sp0 < nl0 && valueStr[sp0 + 1] === "!") {
              sp0 = valueStr.indexOf(" ", sp0 + 1);
            }
            if (sp0 === -1 || nl0 < sp0)
              hasPropsLine = true;
          }
          if (!hasPropsLine)
            ws = `
${ctx.indent}`;
        }
      } else if (valueStr === "" || valueStr[0] === "\n") {
        ws = "";
      }
      str += ws + valueStr;
      if (ctx.inFlow) {
        if (valueCommentDone && onComment)
          onComment();
      } else if (valueComment && !valueCommentDone) {
        str += stringifyComment.lineComment(str, ctx.indent, commentString(valueComment));
      } else if (chompKeep && onChompKeep) {
        onChompKeep();
      }
      return str;
    }
    exports.stringifyPair = stringifyPair;
  }
});

// node_modules/yaml/dist/log.js
var require_log = __commonJS({
  "node_modules/yaml/dist/log.js"(exports) {
    "use strict";
    var node_process = __require("process");
    function debug(logLevel, ...messages) {
      if (logLevel === "debug")
        console.log(...messages);
    }
    function warn(logLevel, warning) {
      if (logLevel === "debug" || logLevel === "warn") {
        if (typeof node_process.emitWarning === "function")
          node_process.emitWarning(warning);
        else
          console.warn(warning);
      }
    }
    exports.debug = debug;
    exports.warn = warn;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/merge.js
var require_merge = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/merge.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Scalar = require_Scalar();
    var MERGE_KEY = "<<";
    var merge = {
      identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
      default: "key",
      tag: "tag:yaml.org,2002:merge",
      test: /^<<$/,
      resolve: () => Object.assign(new Scalar.Scalar(Symbol(MERGE_KEY)), {
        addToJSMap: addMergeToJSMap
      }),
      stringify: () => MERGE_KEY
    };
    var isMergeKey = (ctx, key) => (merge.identify(key) || identity2.isScalar(key) && (!key.type || key.type === Scalar.Scalar.PLAIN) && merge.identify(key.value)) && ctx?.doc.schema.tags.some((tag) => tag.tag === merge.tag && tag.default);
    function addMergeToJSMap(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (identity2.isSeq(source))
        for (const it of source.items)
          mergeValue(ctx, map, it);
      else if (Array.isArray(source))
        for (const it of source)
          mergeValue(ctx, map, it);
      else
        mergeValue(ctx, map, source);
    }
    function mergeValue(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (!identity2.isMap(source))
        throw new Error("Merge sources must be maps or map aliases");
      const srcMap = source.toJSON(null, ctx, Map);
      for (const [key, value2] of srcMap) {
        if (map instanceof Map) {
          if (!map.has(key))
            map.set(key, value2);
        } else if (map instanceof Set) {
          map.add(key);
        } else if (!Object.prototype.hasOwnProperty.call(map, key)) {
          Object.defineProperty(map, key, {
            value: value2,
            writable: true,
            enumerable: true,
            configurable: true
          });
        }
      }
      return map;
    }
    function resolveAliasValue(ctx, value) {
      return ctx && identity2.isAlias(value) ? value.resolve(ctx.doc, ctx) : value;
    }
    exports.addMergeToJSMap = addMergeToJSMap;
    exports.isMergeKey = isMergeKey;
    exports.merge = merge;
  }
});

// node_modules/yaml/dist/nodes/addPairToJSMap.js
var require_addPairToJSMap = __commonJS({
  "node_modules/yaml/dist/nodes/addPairToJSMap.js"(exports) {
    "use strict";
    var log = require_log();
    var merge = require_merge();
    var stringify = require_stringify();
    var identity2 = require_identity();
    var toJS = require_toJS();
    function addPairToJSMap(ctx, map, { key, value }) {
      if (identity2.isNode(key) && key.addToJSMap)
        key.addToJSMap(ctx, map, value);
      else if (merge.isMergeKey(ctx, key))
        merge.addMergeToJSMap(ctx, map, value);
      else {
        const jsKey = toJS.toJS(key, "", ctx);
        if (map instanceof Map) {
          map.set(jsKey, toJS.toJS(value, jsKey, ctx));
        } else if (map instanceof Set) {
          map.add(jsKey);
        } else {
          const stringKey = stringifyKey(key, jsKey, ctx);
          const jsValue = toJS.toJS(value, stringKey, ctx);
          if (stringKey in map)
            Object.defineProperty(map, stringKey, {
              value: jsValue,
              writable: true,
              enumerable: true,
              configurable: true
            });
          else
            map[stringKey] = jsValue;
        }
      }
      return map;
    }
    function stringifyKey(key, jsKey, ctx) {
      if (jsKey === null)
        return "";
      if (typeof jsKey !== "object")
        return String(jsKey);
      if (identity2.isNode(key) && ctx?.doc) {
        const strCtx = stringify.createStringifyContext(ctx.doc, {});
        strCtx.anchors = /* @__PURE__ */ new Set();
        for (const node of ctx.anchors.keys())
          strCtx.anchors.add(node.anchor);
        strCtx.inFlow = true;
        strCtx.inStringifyKey = true;
        const strKey = key.toString(strCtx);
        if (!ctx.mapKeyWarned) {
          let jsonStr = JSON.stringify(strKey);
          if (jsonStr.length > 40)
            jsonStr = jsonStr.substring(0, 36) + '..."';
          log.warn(ctx.doc.options.logLevel, `Keys with collection values will be stringified due to JS Object restrictions: ${jsonStr}. Set mapAsMap: true to use object keys.`);
          ctx.mapKeyWarned = true;
        }
        return strKey;
      }
      return JSON.stringify(jsKey);
    }
    exports.addPairToJSMap = addPairToJSMap;
  }
});

// node_modules/yaml/dist/nodes/Pair.js
var require_Pair = __commonJS({
  "node_modules/yaml/dist/nodes/Pair.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyPair = require_stringifyPair();
    var addPairToJSMap = require_addPairToJSMap();
    var identity2 = require_identity();
    function createPair(key, value, ctx) {
      const k = createNode.createNode(key, void 0, ctx);
      const v = createNode.createNode(value, void 0, ctx);
      return new Pair(k, v);
    }
    var Pair = class _Pair {
      constructor(key, value = null) {
        Object.defineProperty(this, identity2.NODE_TYPE, { value: identity2.PAIR });
        this.key = key;
        this.value = value;
      }
      clone(schema) {
        let { key, value } = this;
        if (identity2.isNode(key))
          key = key.clone(schema);
        if (identity2.isNode(value))
          value = value.clone(schema);
        return new _Pair(key, value);
      }
      toJSON(_, ctx) {
        const pair = ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        return addPairToJSMap.addPairToJSMap(ctx, pair, this);
      }
      toString(ctx, onComment, onChompKeep) {
        return ctx?.doc ? stringifyPair.stringifyPair(this, ctx, onComment, onChompKeep) : JSON.stringify(this);
      }
    };
    exports.Pair = Pair;
    exports.createPair = createPair;
  }
});

// node_modules/yaml/dist/stringify/stringifyCollection.js
var require_stringifyCollection = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyCollection.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyCollection(collection, ctx, options) {
      const flow = ctx.inFlow ?? collection.flow;
      const stringify2 = flow ? stringifyFlowCollection : stringifyBlockCollection;
      return stringify2(collection, ctx, options);
    }
    function stringifyBlockCollection({ comment, items }, ctx, { blockItemPrefix, flowChars, itemIndent, onChompKeep, onComment }) {
      const { indent, options: { commentString } } = ctx;
      const itemCtx = Object.assign({}, ctx, { indent: itemIndent, type: null });
      let chompKeep = false;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment2 = null;
        if (identity2.isNode(item)) {
          if (!chompKeep && item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, chompKeep);
          if (item.comment)
            comment2 = item.comment;
        } else if (identity2.isPair(item)) {
          const ik = identity2.isNode(item.key) ? item.key : null;
          if (ik) {
            if (!chompKeep && ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, chompKeep);
          }
        }
        chompKeep = false;
        let str2 = stringify.stringify(item, itemCtx, () => comment2 = null, () => chompKeep = true);
        if (comment2)
          str2 += stringifyComment.lineComment(str2, itemIndent, commentString(comment2));
        if (chompKeep && comment2)
          chompKeep = false;
        lines.push(blockItemPrefix + str2);
      }
      let str;
      if (lines.length === 0) {
        str = flowChars.start + flowChars.end;
      } else {
        str = lines[0];
        for (let i = 1; i < lines.length; ++i) {
          const line = lines[i];
          str += line ? `
${indent}${line}` : "\n";
        }
      }
      if (comment) {
        str += "\n" + stringifyComment.indentComment(commentString(comment), indent);
        if (onComment)
          onComment();
      } else if (chompKeep && onChompKeep)
        onChompKeep();
      return str;
    }
    function stringifyFlowCollection({ items }, ctx, { flowChars, itemIndent }) {
      const { indent, indentStep, flowCollectionPadding: fcPadding, options: { commentString } } = ctx;
      itemIndent += indentStep;
      const itemCtx = Object.assign({}, ctx, {
        indent: itemIndent,
        inFlow: true,
        type: null
      });
      let reqNewline = false;
      let linesAtValue = 0;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment = null;
        if (identity2.isNode(item)) {
          if (item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, false);
          if (item.comment)
            comment = item.comment;
        } else if (identity2.isPair(item)) {
          const ik = identity2.isNode(item.key) ? item.key : null;
          if (ik) {
            if (ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, false);
            if (ik.comment)
              reqNewline = true;
          }
          const iv = identity2.isNode(item.value) ? item.value : null;
          if (iv) {
            if (iv.comment)
              comment = iv.comment;
            if (iv.commentBefore)
              reqNewline = true;
          } else if (item.value == null && ik?.comment) {
            comment = ik.comment;
          }
        }
        if (comment)
          reqNewline = true;
        let str = stringify.stringify(item, itemCtx, () => comment = null);
        reqNewline || (reqNewline = lines.length > linesAtValue || str.includes("\n"));
        if (i < items.length - 1) {
          str += ",";
        } else if (ctx.options.trailingComma) {
          if (ctx.options.lineWidth > 0) {
            reqNewline || (reqNewline = lines.reduce((sum, line) => sum + line.length + 2, 2) + (str.length + 2) > ctx.options.lineWidth);
          }
          if (reqNewline) {
            str += ",";
          }
        }
        if (comment)
          str += stringifyComment.lineComment(str, itemIndent, commentString(comment));
        lines.push(str);
        linesAtValue = lines.length;
      }
      const { start, end } = flowChars;
      if (lines.length === 0) {
        return start + end;
      } else {
        if (!reqNewline) {
          const len = lines.reduce((sum, line) => sum + line.length + 2, 2);
          reqNewline = ctx.options.lineWidth > 0 && len > ctx.options.lineWidth;
        }
        if (reqNewline) {
          let str = start;
          for (const line of lines)
            str += line ? `
${indentStep}${indent}${line}` : "\n";
          return `${str}
${indent}${end}`;
        } else {
          return `${start}${fcPadding}${lines.join(" ")}${fcPadding}${end}`;
        }
      }
    }
    function addCommentBefore({ indent, options: { commentString } }, lines, comment, chompKeep) {
      if (comment && chompKeep)
        comment = comment.replace(/^\n+/, "");
      if (comment) {
        const ic = stringifyComment.indentComment(commentString(comment), indent);
        lines.push(ic.trimStart());
      }
    }
    exports.stringifyCollection = stringifyCollection;
  }
});

// node_modules/yaml/dist/nodes/YAMLMap.js
var require_YAMLMap = __commonJS({
  "node_modules/yaml/dist/nodes/YAMLMap.js"(exports) {
    "use strict";
    var stringifyCollection = require_stringifyCollection();
    var addPairToJSMap = require_addPairToJSMap();
    var Collection = require_Collection();
    var identity2 = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    function findPair(items, key) {
      const k = identity2.isScalar(key) ? key.value : key;
      for (const it of items) {
        if (identity2.isPair(it)) {
          if (it.key === key || it.key === k)
            return it;
          if (identity2.isScalar(it.key) && it.key.value === k)
            return it;
        }
      }
      return void 0;
    }
    var YAMLMap = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:map";
      }
      constructor(schema) {
        super(identity2.MAP, schema);
        this.items = [];
      }
      /**
       * A generic collection parsing method that can be extended
       * to other node classes that inherit from YAMLMap
       */
      static from(schema, obj, ctx) {
        const { keepUndefined, replacer } = ctx;
        const map = new this(schema);
        const add = (key, value) => {
          if (typeof replacer === "function")
            value = replacer.call(obj, key, value);
          else if (Array.isArray(replacer) && !replacer.includes(key))
            return;
          if (value !== void 0 || keepUndefined)
            map.items.push(Pair.createPair(key, value, ctx));
        };
        if (obj instanceof Map) {
          for (const [key, value] of obj)
            add(key, value);
        } else if (obj && typeof obj === "object") {
          for (const key of Object.keys(obj))
            add(key, obj[key]);
        }
        if (typeof schema.sortMapEntries === "function") {
          map.items.sort(schema.sortMapEntries);
        }
        return map;
      }
      /**
       * Adds a value to the collection.
       *
       * @param overwrite - If not set `true`, using a key that is already in the
       *   collection will throw. Otherwise, overwrites the previous value.
       */
      add(pair, overwrite) {
        let _pair;
        if (identity2.isPair(pair))
          _pair = pair;
        else if (!pair || typeof pair !== "object" || !("key" in pair)) {
          _pair = new Pair.Pair(pair, pair?.value);
        } else
          _pair = new Pair.Pair(pair.key, pair.value);
        const prev = findPair(this.items, _pair.key);
        const sortEntries = this.schema?.sortMapEntries;
        if (prev) {
          if (!overwrite)
            throw new Error(`Key ${_pair.key} already set`);
          if (identity2.isScalar(prev.value) && Scalar.isScalarValue(_pair.value))
            prev.value.value = _pair.value;
          else
            prev.value = _pair.value;
        } else if (sortEntries) {
          const i = this.items.findIndex((item) => sortEntries(_pair, item) < 0);
          if (i === -1)
            this.items.push(_pair);
          else
            this.items.splice(i, 0, _pair);
        } else {
          this.items.push(_pair);
        }
      }
      delete(key) {
        const it = findPair(this.items, key);
        if (!it)
          return false;
        const del = this.items.splice(this.items.indexOf(it), 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const it = findPair(this.items, key);
        const node = it?.value;
        return (!keepScalar && identity2.isScalar(node) ? node.value : node) ?? void 0;
      }
      has(key) {
        return !!findPair(this.items, key);
      }
      set(key, value) {
        this.add(new Pair.Pair(key, value), true);
      }
      /**
       * @param ctx - Conversion context, originally set in Document#toJS()
       * @param {Class} Type - If set, forces the returned collection type
       * @returns Instance of Type, Map, or Object
       */
      toJSON(_, ctx, Type) {
        const map = Type ? new Type() : ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const item of this.items)
          addPairToJSMap.addPairToJSMap(ctx, map, item);
        return map;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        for (const item of this.items) {
          if (!identity2.isPair(item))
            throw new Error(`Map items must all be pairs; found ${JSON.stringify(item)} instead`);
        }
        if (!ctx.allNullValues && this.hasAllNullValues(false))
          ctx = Object.assign({}, ctx, { allNullValues: true });
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "",
          flowChars: { start: "{", end: "}" },
          itemIndent: ctx.indent || "",
          onChompKeep,
          onComment
        });
      }
    };
    exports.YAMLMap = YAMLMap;
    exports.findPair = findPair;
  }
});

// node_modules/yaml/dist/schema/common/map.js
var require_map = __commonJS({
  "node_modules/yaml/dist/schema/common/map.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var YAMLMap = require_YAMLMap();
    var map = {
      collection: "map",
      default: true,
      nodeClass: YAMLMap.YAMLMap,
      tag: "tag:yaml.org,2002:map",
      resolve(map2, onError) {
        if (!identity2.isMap(map2))
          onError("Expected a mapping for this tag");
        return map2;
      },
      createNode: (schema, obj, ctx) => YAMLMap.YAMLMap.from(schema, obj, ctx)
    };
    exports.map = map;
  }
});

// node_modules/yaml/dist/nodes/YAMLSeq.js
var require_YAMLSeq = __commonJS({
  "node_modules/yaml/dist/nodes/YAMLSeq.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyCollection = require_stringifyCollection();
    var Collection = require_Collection();
    var identity2 = require_identity();
    var Scalar = require_Scalar();
    var toJS = require_toJS();
    var YAMLSeq = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:seq";
      }
      constructor(schema) {
        super(identity2.SEQ, schema);
        this.items = [];
      }
      add(value) {
        this.items.push(value);
      }
      /**
       * Removes a value from the collection.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       *
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return false;
        const del = this.items.splice(idx, 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return void 0;
        const it = this.items[idx];
        return !keepScalar && identity2.isScalar(it) ? it.value : it;
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       */
      has(key) {
        const idx = asItemIndex(key);
        return typeof idx === "number" && idx < this.items.length;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       *
       * If `key` does not contain a representation of an integer, this will throw.
       * It may be wrapped in a `Scalar`.
       */
      set(key, value) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          throw new Error(`Expected a valid index, not ${key}.`);
        const prev = this.items[idx];
        if (identity2.isScalar(prev) && Scalar.isScalarValue(value))
          prev.value = value;
        else
          this.items[idx] = value;
      }
      toJSON(_, ctx) {
        const seq = [];
        if (ctx?.onCreate)
          ctx.onCreate(seq);
        let i = 0;
        for (const item of this.items)
          seq.push(toJS.toJS(item, String(i++), ctx));
        return seq;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "- ",
          flowChars: { start: "[", end: "]" },
          itemIndent: (ctx.indent || "") + "  ",
          onChompKeep,
          onComment
        });
      }
      static from(schema, obj, ctx) {
        const { replacer } = ctx;
        const seq = new this(schema);
        if (obj && Symbol.iterator in Object(obj)) {
          let i = 0;
          for (let it of obj) {
            if (typeof replacer === "function") {
              const key = obj instanceof Set ? it : String(i++);
              it = replacer.call(obj, key, it);
            }
            seq.items.push(createNode.createNode(it, void 0, ctx));
          }
        }
        return seq;
      }
    };
    function asItemIndex(key) {
      let idx = identity2.isScalar(key) ? key.value : key;
      if (idx && typeof idx === "string")
        idx = Number(idx);
      return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
    }
    exports.YAMLSeq = YAMLSeq;
  }
});

// node_modules/yaml/dist/schema/common/seq.js
var require_seq = __commonJS({
  "node_modules/yaml/dist/schema/common/seq.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var YAMLSeq = require_YAMLSeq();
    var seq = {
      collection: "seq",
      default: true,
      nodeClass: YAMLSeq.YAMLSeq,
      tag: "tag:yaml.org,2002:seq",
      resolve(seq2, onError) {
        if (!identity2.isSeq(seq2))
          onError("Expected a sequence for this tag");
        return seq2;
      },
      createNode: (schema, obj, ctx) => YAMLSeq.YAMLSeq.from(schema, obj, ctx)
    };
    exports.seq = seq;
  }
});

// node_modules/yaml/dist/schema/common/string.js
var require_string = __commonJS({
  "node_modules/yaml/dist/schema/common/string.js"(exports) {
    "use strict";
    var stringifyString = require_stringifyString();
    var string = {
      identify: (value) => typeof value === "string",
      default: true,
      tag: "tag:yaml.org,2002:str",
      resolve: (str) => str,
      stringify(item, ctx, onComment, onChompKeep) {
        ctx = Object.assign({ actualString: true }, ctx);
        return stringifyString.stringifyString(item, ctx, onComment, onChompKeep);
      }
    };
    exports.string = string;
  }
});

// node_modules/yaml/dist/schema/common/null.js
var require_null = __commonJS({
  "node_modules/yaml/dist/schema/common/null.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var nullTag = {
      identify: (value) => value == null,
      createNode: () => new Scalar.Scalar(null),
      default: true,
      tag: "tag:yaml.org,2002:null",
      test: /^(?:~|[Nn]ull|NULL)?$/,
      resolve: () => new Scalar.Scalar(null),
      stringify: ({ source }, ctx) => typeof source === "string" && nullTag.test.test(source) ? source : ctx.options.nullStr
    };
    exports.nullTag = nullTag;
  }
});

// node_modules/yaml/dist/schema/core/bool.js
var require_bool = __commonJS({
  "node_modules/yaml/dist/schema/core/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var boolTag = {
      identify: (value) => typeof value === "boolean",
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
      resolve: (str) => new Scalar.Scalar(str[0] === "t" || str[0] === "T"),
      stringify({ source, value }, ctx) {
        if (source && boolTag.test.test(source)) {
          const sv = source[0] === "t" || source[0] === "T";
          if (value === sv)
            return source;
        }
        return value ? ctx.options.trueStr : ctx.options.falseStr;
      }
    };
    exports.boolTag = boolTag;
  }
});

// node_modules/yaml/dist/stringify/stringifyNumber.js
var require_stringifyNumber = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyNumber.js"(exports) {
    "use strict";
    function stringifyNumber({ format, minFractionDigits, tag, value }) {
      if (typeof value === "bigint")
        return String(value);
      const num = typeof value === "number" ? value : Number(value);
      if (!isFinite(num))
        return isNaN(num) ? ".nan" : num < 0 ? "-.inf" : ".inf";
      let n = Object.is(value, -0) ? "-0" : JSON.stringify(value);
      if (!format && minFractionDigits && (!tag || tag === "tag:yaml.org,2002:float") && /^-?\d/.test(n) && !n.includes("e")) {
        let i = n.indexOf(".");
        if (i < 0) {
          i = n.length;
          n += ".";
        }
        let d = minFractionDigits - (n.length - i - 1);
        while (d-- > 0)
          n += "0";
      }
      return n;
    }
    exports.stringifyNumber = stringifyNumber;
  }
});

// node_modules/yaml/dist/schema/core/float.js
var require_float = __commonJS({
  "node_modules/yaml/dist/schema/core/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*)$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str));
        const dot = str.indexOf(".");
        if (dot !== -1 && str[str.length - 1] === "0")
          node.minFractionDigits = str.length - dot - 1;
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// node_modules/yaml/dist/schema/core/int.js
var require_int = __commonJS({
  "node_modules/yaml/dist/schema/core/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    var intResolve = (str, offset, radix, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str.substring(offset), radix);
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value) && value >= 0)
        return prefix + value.toString(radix);
      return stringifyNumber.stringifyNumber(node);
    }
    var intOct = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^0o[0-7]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 8, opt),
      stringify: (node) => intStringify(node, 8, "0o")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^0x[0-9a-fA-F]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// node_modules/yaml/dist/schema/core/schema.js
var require_schema = __commonJS({
  "node_modules/yaml/dist/schema/core/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.boolTag,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float
    ];
    exports.schema = schema;
  }
});

// node_modules/yaml/dist/schema/json/schema.js
var require_schema2 = __commonJS({
  "node_modules/yaml/dist/schema/json/schema.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var map = require_map();
    var seq = require_seq();
    function intIdentify(value) {
      return typeof value === "bigint" || Number.isInteger(value);
    }
    var stringifyJSON = ({ value }) => JSON.stringify(value);
    var jsonScalars = [
      {
        identify: (value) => typeof value === "string",
        default: true,
        tag: "tag:yaml.org,2002:str",
        resolve: (str) => str,
        stringify: stringifyJSON
      },
      {
        identify: (value) => value == null,
        createNode: () => new Scalar.Scalar(null),
        default: true,
        tag: "tag:yaml.org,2002:null",
        test: /^null$/,
        resolve: () => null,
        stringify: stringifyJSON
      },
      {
        identify: (value) => typeof value === "boolean",
        default: true,
        tag: "tag:yaml.org,2002:bool",
        test: /^true$|^false$/,
        resolve: (str) => str === "true",
        stringify: stringifyJSON
      },
      {
        identify: intIdentify,
        default: true,
        tag: "tag:yaml.org,2002:int",
        test: /^-?(?:0|[1-9][0-9]*)$/,
        resolve: (str, _onError, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str, 10),
        stringify: ({ value }) => intIdentify(value) ? value.toString() : JSON.stringify(value)
      },
      {
        identify: (value) => typeof value === "number",
        default: true,
        tag: "tag:yaml.org,2002:float",
        test: /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$/,
        resolve: (str) => parseFloat(str),
        stringify: stringifyJSON
      }
    ];
    var jsonError = {
      default: true,
      tag: "",
      test: /^/,
      resolve(str, onError) {
        onError(`Unresolved plain scalar ${JSON.stringify(str)}`);
        return str;
      }
    };
    var schema = [map.map, seq.seq].concat(jsonScalars, jsonError);
    exports.schema = schema;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/binary.js
var require_binary = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/binary.js"(exports) {
    "use strict";
    var node_buffer = __require("buffer");
    var Scalar = require_Scalar();
    var stringifyString = require_stringifyString();
    var binary = {
      identify: (value) => value instanceof Uint8Array,
      // Buffer inherits from Uint8Array
      default: false,
      tag: "tag:yaml.org,2002:binary",
      /**
       * Returns a Buffer in node and an Uint8Array in browsers
       *
       * To use the resulting buffer as an image, you'll want to do something like:
       *
       *   const blob = new Blob([buffer], { type: 'image/jpeg' })
       *   document.querySelector('#photo').src = URL.createObjectURL(blob)
       */
      resolve(src, onError) {
        if (typeof node_buffer.Buffer === "function") {
          return node_buffer.Buffer.from(src, "base64");
        } else if (typeof atob === "function") {
          const str = atob(src.replace(/[\n\r]/g, ""));
          const buffer = new Uint8Array(str.length);
          for (let i = 0; i < str.length; ++i)
            buffer[i] = str.charCodeAt(i);
          return buffer;
        } else {
          onError("This environment does not support reading binary tags; either Buffer or atob is required");
          return src;
        }
      },
      stringify({ comment, type, value }, ctx, onComment, onChompKeep) {
        if (!value)
          return "";
        const buf = value;
        let str;
        if (typeof node_buffer.Buffer === "function") {
          str = buf instanceof node_buffer.Buffer ? buf.toString("base64") : node_buffer.Buffer.from(buf.buffer).toString("base64");
        } else if (typeof btoa === "function") {
          let s = "";
          for (let i = 0; i < buf.length; ++i)
            s += String.fromCharCode(buf[i]);
          str = btoa(s);
        } else {
          throw new Error("This environment does not support writing binary tags; either Buffer or btoa is required");
        }
        type ?? (type = Scalar.Scalar.BLOCK_LITERAL);
        if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
          const lineWidth = Math.max(ctx.options.lineWidth - ctx.indent.length, ctx.options.minContentWidth);
          const n = Math.ceil(str.length / lineWidth);
          const lines = new Array(n);
          for (let i = 0, o = 0; i < n; ++i, o += lineWidth) {
            lines[i] = str.substr(o, lineWidth);
          }
          str = lines.join(type === Scalar.Scalar.BLOCK_LITERAL ? "\n" : " ");
        }
        return stringifyString.stringifyString({ comment, type, value: str }, ctx, onComment, onChompKeep);
      }
    };
    exports.binary = binary;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/pairs.js
var require_pairs = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/pairs.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLSeq = require_YAMLSeq();
    function resolvePairs(seq, onError) {
      if (identity2.isSeq(seq)) {
        for (let i = 0; i < seq.items.length; ++i) {
          let item = seq.items[i];
          if (identity2.isPair(item))
            continue;
          else if (identity2.isMap(item)) {
            if (item.items.length > 1)
              onError("Each pair must have its own sequence indicator");
            const pair = item.items[0] || new Pair.Pair(new Scalar.Scalar(null));
            if (item.commentBefore)
              pair.key.commentBefore = pair.key.commentBefore ? `${item.commentBefore}
${pair.key.commentBefore}` : item.commentBefore;
            if (item.comment) {
              const cn = pair.value ?? pair.key;
              cn.comment = cn.comment ? `${item.comment}
${cn.comment}` : item.comment;
            }
            item = pair;
          }
          seq.items[i] = identity2.isPair(item) ? item : new Pair.Pair(item);
        }
      } else
        onError("Expected a sequence for this tag");
      return seq;
    }
    function createPairs(schema, iterable, ctx) {
      const { replacer } = ctx;
      const pairs2 = new YAMLSeq.YAMLSeq(schema);
      pairs2.tag = "tag:yaml.org,2002:pairs";
      let i = 0;
      if (iterable && Symbol.iterator in Object(iterable))
        for (let it of iterable) {
          if (typeof replacer === "function")
            it = replacer.call(iterable, String(i++), it);
          let key, value;
          if (Array.isArray(it)) {
            if (it.length === 2) {
              key = it[0];
              value = it[1];
            } else
              throw new TypeError(`Expected [key, value] tuple: ${it}`);
          } else if (it && it instanceof Object) {
            const keys = Object.keys(it);
            if (keys.length === 1) {
              key = keys[0];
              value = it[key];
            } else {
              throw new TypeError(`Expected tuple with one key, not ${keys.length} keys`);
            }
          } else {
            key = it;
          }
          pairs2.items.push(Pair.createPair(key, value, ctx));
        }
      return pairs2;
    }
    var pairs = {
      collection: "seq",
      default: false,
      tag: "tag:yaml.org,2002:pairs",
      resolve: resolvePairs,
      createNode: createPairs
    };
    exports.createPairs = createPairs;
    exports.pairs = pairs;
    exports.resolvePairs = resolvePairs;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/omap.js
var require_omap = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/omap.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var toJS = require_toJS();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var pairs = require_pairs();
    var YAMLOMap = class _YAMLOMap extends YAMLSeq.YAMLSeq {
      constructor() {
        super();
        this.add = YAMLMap.YAMLMap.prototype.add.bind(this);
        this.delete = YAMLMap.YAMLMap.prototype.delete.bind(this);
        this.get = YAMLMap.YAMLMap.prototype.get.bind(this);
        this.has = YAMLMap.YAMLMap.prototype.has.bind(this);
        this.set = YAMLMap.YAMLMap.prototype.set.bind(this);
        this.tag = _YAMLOMap.tag;
      }
      /**
       * If `ctx` is given, the return type is actually `Map<unknown, unknown>`,
       * but TypeScript won't allow widening the signature of a child method.
       */
      toJSON(_, ctx) {
        if (!ctx)
          return super.toJSON(_);
        const map = /* @__PURE__ */ new Map();
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const pair of this.items) {
          let key, value;
          if (identity2.isPair(pair)) {
            key = toJS.toJS(pair.key, "", ctx);
            value = toJS.toJS(pair.value, key, ctx);
          } else {
            key = toJS.toJS(pair, "", ctx);
          }
          if (map.has(key))
            throw new Error("Ordered maps must not include duplicate keys");
          map.set(key, value);
        }
        return map;
      }
      static from(schema, iterable, ctx) {
        const pairs$1 = pairs.createPairs(schema, iterable, ctx);
        const omap2 = new this();
        omap2.items = pairs$1.items;
        return omap2;
      }
    };
    YAMLOMap.tag = "tag:yaml.org,2002:omap";
    var omap = {
      collection: "seq",
      identify: (value) => value instanceof Map,
      nodeClass: YAMLOMap,
      default: false,
      tag: "tag:yaml.org,2002:omap",
      resolve(seq, onError) {
        const pairs$1 = pairs.resolvePairs(seq, onError);
        const seenKeys = [];
        for (const { key } of pairs$1.items) {
          if (identity2.isScalar(key)) {
            if (seenKeys.includes(key.value)) {
              onError(`Ordered maps must not include duplicate keys: ${key.value}`);
            } else {
              seenKeys.push(key.value);
            }
          }
        }
        return Object.assign(new YAMLOMap(), pairs$1);
      },
      createNode: (schema, iterable, ctx) => YAMLOMap.from(schema, iterable, ctx)
    };
    exports.YAMLOMap = YAMLOMap;
    exports.omap = omap;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/bool.js
var require_bool2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function boolStringify({ value, source }, ctx) {
      const boolObj = value ? trueTag : falseTag;
      if (source && boolObj.test.test(source))
        return source;
      return value ? ctx.options.trueStr : ctx.options.falseStr;
    }
    var trueTag = {
      identify: (value) => value === true,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:Y|y|[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/,
      resolve: () => new Scalar.Scalar(true),
      stringify: boolStringify
    };
    var falseTag = {
      identify: (value) => value === false,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
      resolve: () => new Scalar.Scalar(false),
      stringify: boolStringify
    };
    exports.falseTag = falseTag;
    exports.trueTag = trueTag;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/float.js
var require_float2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str.replace(/_/g, "")),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str.replace(/_/g, "")));
        const dot = str.indexOf(".");
        if (dot !== -1) {
          const f = str.substring(dot + 1).replace(/_/g, "");
          if (f[f.length - 1] === "0")
            node.minFractionDigits = f.length;
        }
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/int.js
var require_int2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    function intResolve(str, offset, radix, { intAsBigInt }) {
      const sign = str[0];
      if (sign === "-" || sign === "+")
        offset += 1;
      str = str.substring(offset).replace(/_/g, "");
      if (intAsBigInt) {
        switch (radix) {
          case 2:
            str = `0b${str}`;
            break;
          case 8:
            str = `0o${str}`;
            break;
          case 16:
            str = `0x${str}`;
            break;
        }
        const n2 = BigInt(str);
        return sign === "-" ? BigInt(-1) * n2 : n2;
      }
      const n = parseInt(str, radix);
      return sign === "-" ? -1 * n : n;
    }
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value)) {
        const str = value.toString(radix);
        return value < 0 ? "-" + prefix + str.substr(1) : prefix + str;
      }
      return stringifyNumber.stringifyNumber(node);
    }
    var intBin = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "BIN",
      test: /^[-+]?0b[0-1_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 2, opt),
      stringify: (node) => intStringify(node, 2, "0b")
    };
    var intOct = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^[-+]?0[0-7_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 1, 8, opt),
      stringify: (node) => intStringify(node, 8, "0")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9][0-9_]*$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^[-+]?0x[0-9a-fA-F_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intBin = intBin;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/set.js
var require_set = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/set.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSet = class _YAMLSet extends YAMLMap.YAMLMap {
      constructor(schema) {
        super(schema);
        this.tag = _YAMLSet.tag;
      }
      add(key) {
        let pair;
        if (identity2.isPair(key))
          pair = key;
        else if (key && typeof key === "object" && "key" in key && "value" in key && key.value === null)
          pair = new Pair.Pair(key.key, null);
        else
          pair = new Pair.Pair(key, null);
        const prev = YAMLMap.findPair(this.items, pair.key);
        if (!prev)
          this.items.push(pair);
      }
      /**
       * If `keepPair` is `true`, returns the Pair matching `key`.
       * Otherwise, returns the value of that Pair's key.
       */
      get(key, keepPair) {
        const pair = YAMLMap.findPair(this.items, key);
        return !keepPair && identity2.isPair(pair) ? identity2.isScalar(pair.key) ? pair.key.value : pair.key : pair;
      }
      set(key, value) {
        if (typeof value !== "boolean")
          throw new Error(`Expected boolean value for set(key, value) in a YAML set, not ${typeof value}`);
        const prev = YAMLMap.findPair(this.items, key);
        if (prev && !value) {
          this.items.splice(this.items.indexOf(prev), 1);
        } else if (!prev && value) {
          this.items.push(new Pair.Pair(key));
        }
      }
      toJSON(_, ctx) {
        return super.toJSON(_, ctx, Set);
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        if (this.hasAllNullValues(true))
          return super.toString(Object.assign({}, ctx, { allNullValues: true }), onComment, onChompKeep);
        else
          throw new Error("Set items must all have null values");
      }
      static from(schema, iterable, ctx) {
        const { replacer } = ctx;
        const set2 = new this(schema);
        if (iterable && Symbol.iterator in Object(iterable))
          for (let value of iterable) {
            if (typeof replacer === "function")
              value = replacer.call(iterable, value, value);
            set2.items.push(Pair.createPair(value, null, ctx));
          }
        return set2;
      }
    };
    YAMLSet.tag = "tag:yaml.org,2002:set";
    var set = {
      collection: "map",
      identify: (value) => value instanceof Set,
      nodeClass: YAMLSet,
      default: false,
      tag: "tag:yaml.org,2002:set",
      createNode: (schema, iterable, ctx) => YAMLSet.from(schema, iterable, ctx),
      resolve(map, onError) {
        if (identity2.isMap(map)) {
          if (map.hasAllNullValues(true))
            return Object.assign(new YAMLSet(), map);
          else
            onError("Set items must all have null values");
        } else
          onError("Expected a mapping for this tag");
        return map;
      }
    };
    exports.YAMLSet = YAMLSet;
    exports.set = set;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/timestamp.js
var require_timestamp = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/timestamp.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    function parseSexagesimal(str, asBigInt) {
      const sign = str[0];
      const parts = sign === "-" || sign === "+" ? str.substring(1) : str;
      const num = (n) => asBigInt ? BigInt(n) : Number(n);
      const res = parts.replace(/_/g, "").split(":").reduce((res2, p) => res2 * num(60) + num(p), num(0));
      return sign === "-" ? num(-1) * res : res;
    }
    function stringifySexagesimal(node) {
      let { value } = node;
      let num = (n) => n;
      if (typeof value === "bigint")
        num = (n) => BigInt(n);
      else if (isNaN(value) || !isFinite(value))
        return stringifyNumber.stringifyNumber(node);
      let sign = "";
      if (value < 0) {
        sign = "-";
        value *= num(-1);
      }
      const _60 = num(60);
      const parts = [value % _60];
      if (value < 60) {
        parts.unshift(0);
      } else {
        value = (value - parts[0]) / _60;
        parts.unshift(value % _60);
        if (value >= 60) {
          value = (value - parts[0]) / _60;
          parts.unshift(value);
        }
      }
      return sign + parts.map((n) => String(n).padStart(2, "0")).join(":").replace(/000000\d*$/, "");
    }
    var intTime = {
      identify: (value) => typeof value === "bigint" || Number.isInteger(value),
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$/,
      resolve: (str, _onError, { intAsBigInt }) => parseSexagesimal(str, intAsBigInt),
      stringify: stringifySexagesimal
    };
    var floatTime = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*$/,
      resolve: (str) => parseSexagesimal(str, false),
      stringify: stringifySexagesimal
    };
    var timestamp = {
      identify: (value) => value instanceof Date,
      default: true,
      tag: "tag:yaml.org,2002:timestamp",
      // If the time zone is omitted, the timestamp is assumed to be specified in UTC. The time part
      // may be omitted altogether, resulting in a date format. In such a case, the time part is
      // assumed to be 00:00:00Z (start of day, UTC).
      test: RegExp("^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})(?:(?:t|T|[ \\t]+)([0-9]{1,2}):([0-9]{1,2}):([0-9]{1,2}(\\.[0-9]+)?)(?:[ \\t]*(Z|[-+][012]?[0-9](?::[0-9]{2})?))?)?$"),
      resolve(str) {
        const match = str.match(timestamp.test);
        if (!match)
          throw new Error("!!timestamp expects a date, starting with yyyy-mm-dd");
        const [, year, month, day, hour, minute, second] = match.map(Number);
        const millisec = match[7] ? Number((match[7] + "00").substr(1, 3)) : 0;
        let date = Date.UTC(year, month - 1, day, hour || 0, minute || 0, second || 0, millisec);
        const tz = match[8];
        if (tz && tz !== "Z") {
          let d = parseSexagesimal(tz, false);
          if (Math.abs(d) < 30)
            d *= 60;
          date -= 6e4 * d;
        }
        return new Date(date);
      },
      stringify: ({ value }) => value?.toISOString().replace(/(T00:00:00)?\.000Z$/, "") ?? ""
    };
    exports.floatTime = floatTime;
    exports.intTime = intTime;
    exports.timestamp = timestamp;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/schema.js
var require_schema3 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var binary = require_binary();
    var bool = require_bool2();
    var float = require_float2();
    var int = require_int2();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var set = require_set();
    var timestamp = require_timestamp();
    var schema = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.trueTag,
      bool.falseTag,
      int.intBin,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float,
      binary.binary,
      merge.merge,
      omap.omap,
      pairs.pairs,
      set.set,
      timestamp.intTime,
      timestamp.floatTime,
      timestamp.timestamp
    ];
    exports.schema = schema;
  }
});

// node_modules/yaml/dist/schema/tags.js
var require_tags = __commonJS({
  "node_modules/yaml/dist/schema/tags.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = require_schema();
    var schema$1 = require_schema2();
    var binary = require_binary();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var schema$2 = require_schema3();
    var set = require_set();
    var timestamp = require_timestamp();
    var schemas = /* @__PURE__ */ new Map([
      ["core", schema.schema],
      ["failsafe", [map.map, seq.seq, string.string]],
      ["json", schema$1.schema],
      ["yaml11", schema$2.schema],
      ["yaml-1.1", schema$2.schema]
    ]);
    var tagsByName = {
      binary: binary.binary,
      bool: bool.boolTag,
      float: float.float,
      floatExp: float.floatExp,
      floatNaN: float.floatNaN,
      floatTime: timestamp.floatTime,
      int: int.int,
      intHex: int.intHex,
      intOct: int.intOct,
      intTime: timestamp.intTime,
      map: map.map,
      merge: merge.merge,
      null: _null.nullTag,
      omap: omap.omap,
      pairs: pairs.pairs,
      seq: seq.seq,
      set: set.set,
      timestamp: timestamp.timestamp
    };
    var coreKnownTags = {
      "tag:yaml.org,2002:binary": binary.binary,
      "tag:yaml.org,2002:merge": merge.merge,
      "tag:yaml.org,2002:omap": omap.omap,
      "tag:yaml.org,2002:pairs": pairs.pairs,
      "tag:yaml.org,2002:set": set.set,
      "tag:yaml.org,2002:timestamp": timestamp.timestamp
    };
    function getTags(customTags, schemaName, addMergeTag) {
      const schemaTags = schemas.get(schemaName);
      if (schemaTags && !customTags) {
        return addMergeTag && !schemaTags.includes(merge.merge) ? schemaTags.concat(merge.merge) : schemaTags.slice();
      }
      let tags = schemaTags;
      if (!tags) {
        if (Array.isArray(customTags))
          tags = [];
        else {
          const keys = Array.from(schemas.keys()).filter((key) => key !== "yaml11").map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown schema "${schemaName}"; use one of ${keys} or define customTags array`);
        }
      }
      if (Array.isArray(customTags)) {
        for (const tag of customTags)
          tags = tags.concat(tag);
      } else if (typeof customTags === "function") {
        tags = customTags(tags.slice());
      }
      if (addMergeTag)
        tags = tags.concat(merge.merge);
      return tags.reduce((tags2, tag) => {
        const tagObj = typeof tag === "string" ? tagsByName[tag] : tag;
        if (!tagObj) {
          const tagName = JSON.stringify(tag);
          const keys = Object.keys(tagsByName).map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown custom tag ${tagName}; use one of ${keys}`);
        }
        if (!tags2.includes(tagObj))
          tags2.push(tagObj);
        return tags2;
      }, []);
    }
    exports.coreKnownTags = coreKnownTags;
    exports.getTags = getTags;
  }
});

// node_modules/yaml/dist/schema/Schema.js
var require_Schema = __commonJS({
  "node_modules/yaml/dist/schema/Schema.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var map = require_map();
    var seq = require_seq();
    var string = require_string();
    var tags = require_tags();
    var sortMapEntriesByKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    var Schema = class _Schema {
      constructor({ compat, customTags, merge, resolveKnownTags, schema, sortMapEntries, toStringDefaults }) {
        this.compat = Array.isArray(compat) ? tags.getTags(compat, "compat") : compat ? tags.getTags(null, compat) : null;
        this.name = typeof schema === "string" && schema || "core";
        this.knownTags = resolveKnownTags ? tags.coreKnownTags : {};
        this.tags = tags.getTags(customTags, this.name, merge);
        this.toStringOptions = toStringDefaults ?? null;
        Object.defineProperty(this, identity2.MAP, { value: map.map });
        Object.defineProperty(this, identity2.SCALAR, { value: string.string });
        Object.defineProperty(this, identity2.SEQ, { value: seq.seq });
        this.sortMapEntries = typeof sortMapEntries === "function" ? sortMapEntries : sortMapEntries === true ? sortMapEntriesByKey : null;
      }
      clone() {
        const copy = Object.create(_Schema.prototype, Object.getOwnPropertyDescriptors(this));
        copy.tags = this.tags.slice();
        return copy;
      }
    };
    exports.Schema = Schema;
  }
});

// node_modules/yaml/dist/stringify/stringifyDocument.js
var require_stringifyDocument = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyDocument.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyDocument(doc, options) {
      const lines = [];
      let hasDirectives = options.directives === true;
      if (options.directives !== false && doc.directives) {
        const dir = doc.directives.toString(doc);
        if (dir) {
          lines.push(dir);
          hasDirectives = true;
        } else if (doc.directives.docStart)
          hasDirectives = true;
      }
      if (hasDirectives)
        lines.push("---");
      const ctx = stringify.createStringifyContext(doc, options);
      const { commentString } = ctx.options;
      if (doc.commentBefore) {
        if (lines.length !== 1)
          lines.unshift("");
        const cs = commentString(doc.commentBefore);
        lines.unshift(stringifyComment.indentComment(cs, ""));
      }
      let chompKeep = false;
      let contentComment = null;
      if (doc.contents) {
        if (identity2.isNode(doc.contents)) {
          if (doc.contents.spaceBefore && hasDirectives)
            lines.push("");
          if (doc.contents.commentBefore) {
            const cs = commentString(doc.contents.commentBefore);
            lines.push(stringifyComment.indentComment(cs, ""));
          }
          ctx.forceBlockIndent = !!doc.comment;
          contentComment = doc.contents.comment;
        }
        const onChompKeep = contentComment ? void 0 : () => chompKeep = true;
        let body = stringify.stringify(doc.contents, ctx, () => contentComment = null, onChompKeep);
        if (contentComment)
          body += stringifyComment.lineComment(body, "", commentString(contentComment));
        if ((body[0] === "|" || body[0] === ">") && lines[lines.length - 1] === "---") {
          lines[lines.length - 1] = `--- ${body}`;
        } else
          lines.push(body);
      } else {
        lines.push(stringify.stringify(doc.contents, ctx));
      }
      if (doc.directives?.docEnd) {
        if (doc.comment) {
          const cs = commentString(doc.comment);
          if (cs.includes("\n")) {
            lines.push("...");
            lines.push(stringifyComment.indentComment(cs, ""));
          } else {
            lines.push(`... ${cs}`);
          }
        } else {
          lines.push("...");
        }
      } else {
        let dc = doc.comment;
        if (dc && chompKeep)
          dc = dc.replace(/^\n+/, "");
        if (dc) {
          if ((!chompKeep || contentComment) && lines[lines.length - 1] !== "")
            lines.push("");
          lines.push(stringifyComment.indentComment(commentString(dc), ""));
        }
      }
      return lines.join("\n") + "\n";
    }
    exports.stringifyDocument = stringifyDocument;
  }
});

// node_modules/yaml/dist/doc/Document.js
var require_Document = __commonJS({
  "node_modules/yaml/dist/doc/Document.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var Collection = require_Collection();
    var identity2 = require_identity();
    var Pair = require_Pair();
    var toJS = require_toJS();
    var Schema = require_Schema();
    var stringifyDocument = require_stringifyDocument();
    var anchors = require_anchors();
    var applyReviver = require_applyReviver();
    var createNode = require_createNode();
    var directives = require_directives();
    var Document = class _Document {
      constructor(value, replacer, options) {
        this.commentBefore = null;
        this.comment = null;
        this.errors = [];
        this.warnings = [];
        Object.defineProperty(this, identity2.NODE_TYPE, { value: identity2.DOC });
        let _replacer = null;
        if (typeof replacer === "function" || Array.isArray(replacer)) {
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const opt = Object.assign({
          intAsBigInt: false,
          keepSourceTokens: false,
          logLevel: "warn",
          prettyErrors: true,
          strict: true,
          stringKeys: false,
          uniqueKeys: true,
          version: "1.2"
        }, options);
        this.options = opt;
        let { version } = opt;
        if (options?._directives) {
          this.directives = options._directives.atDocument();
          if (this.directives.yaml.explicit)
            version = this.directives.yaml.version;
        } else
          this.directives = new directives.Directives({ version });
        this.setSchema(version, options);
        this.contents = value === void 0 ? null : this.createNode(value, _replacer, options);
      }
      /**
       * Create a deep copy of this Document and its contents.
       *
       * Custom Node values that inherit from `Object` still refer to their original instances.
       */
      clone() {
        const copy = Object.create(_Document.prototype, {
          [identity2.NODE_TYPE]: { value: identity2.DOC }
        });
        copy.commentBefore = this.commentBefore;
        copy.comment = this.comment;
        copy.errors = this.errors.slice();
        copy.warnings = this.warnings.slice();
        copy.options = Object.assign({}, this.options);
        if (this.directives)
          copy.directives = this.directives.clone();
        copy.schema = this.schema.clone();
        copy.contents = identity2.isNode(this.contents) ? this.contents.clone(copy.schema) : this.contents;
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** Adds a value to the document. */
      add(value) {
        if (assertCollection(this.contents))
          this.contents.add(value);
      }
      /** Adds a value to the document. */
      addIn(path, value) {
        if (assertCollection(this.contents))
          this.contents.addIn(path, value);
      }
      /**
       * Create a new `Alias` node, ensuring that the target `node` has the required anchor.
       *
       * If `node` already has an anchor, `name` is ignored.
       * Otherwise, the `node.anchor` value will be set to `name`,
       * or if an anchor with that name is already present in the document,
       * `name` will be used as a prefix for a new unique anchor.
       * If `name` is undefined, the generated anchor will use 'a' as a prefix.
       */
      createAlias(node, name) {
        if (!node.anchor) {
          const prev = anchors.anchorNames(this);
          node.anchor = // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          !name || prev.has(name) ? anchors.findNewAnchor(name || "a", prev) : name;
        }
        return new Alias.Alias(node.anchor);
      }
      createNode(value, replacer, options) {
        let _replacer = void 0;
        if (typeof replacer === "function") {
          value = replacer.call({ "": value }, "", value);
          _replacer = replacer;
        } else if (Array.isArray(replacer)) {
          const keyToStr = (v) => typeof v === "number" || v instanceof String || v instanceof Number;
          const asStr = replacer.filter(keyToStr).map(String);
          if (asStr.length > 0)
            replacer = replacer.concat(asStr);
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const { aliasDuplicateObjects, anchorPrefix, flow, keepUndefined, onTagObj, tag } = options ?? {};
        const { onAnchor, setAnchors, sourceObjects } = anchors.createNodeAnchors(
          this,
          // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          anchorPrefix || "a"
        );
        const ctx = {
          aliasDuplicateObjects: aliasDuplicateObjects ?? true,
          keepUndefined: keepUndefined ?? false,
          onAnchor,
          onTagObj,
          replacer: _replacer,
          schema: this.schema,
          sourceObjects
        };
        const node = createNode.createNode(value, tag, ctx);
        if (flow && identity2.isCollection(node))
          node.flow = true;
        setAnchors();
        return node;
      }
      /**
       * Convert a key and a value into a `Pair` using the current schema,
       * recursively wrapping all values as `Scalar` or `Collection` nodes.
       */
      createPair(key, value, options = {}) {
        const k = this.createNode(key, null, options);
        const v = this.createNode(value, null, options);
        return new Pair.Pair(k, v);
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        return assertCollection(this.contents) ? this.contents.delete(key) : false;
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        if (Collection.isEmptyPath(path)) {
          if (this.contents == null)
            return false;
          this.contents = null;
          return true;
        }
        return assertCollection(this.contents) ? this.contents.deleteIn(path) : false;
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      get(key, keepScalar) {
        return identity2.isCollection(this.contents) ? this.contents.get(key, keepScalar) : void 0;
      }
      /**
       * Returns item at `path`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        if (Collection.isEmptyPath(path))
          return !keepScalar && identity2.isScalar(this.contents) ? this.contents.value : this.contents;
        return identity2.isCollection(this.contents) ? this.contents.getIn(path, keepScalar) : void 0;
      }
      /**
       * Checks if the document includes a value with the key `key`.
       */
      has(key) {
        return identity2.isCollection(this.contents) ? this.contents.has(key) : false;
      }
      /**
       * Checks if the document includes a value at `path`.
       */
      hasIn(path) {
        if (Collection.isEmptyPath(path))
          return this.contents !== void 0;
        return identity2.isCollection(this.contents) ? this.contents.hasIn(path) : false;
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      set(key, value) {
        if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, [key], value);
        } else if (assertCollection(this.contents)) {
          this.contents.set(key, value);
        }
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        if (Collection.isEmptyPath(path)) {
          this.contents = value;
        } else if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, Array.from(path), value);
        } else if (assertCollection(this.contents)) {
          this.contents.setIn(path, value);
        }
      }
      /**
       * Change the YAML version and schema used by the document.
       * A `null` version disables support for directives, explicit tags, anchors, and aliases.
       * It also requires the `schema` option to be given as a `Schema` instance value.
       *
       * Overrides all previously set schema options.
       */
      setSchema(version, options = {}) {
        if (typeof version === "number")
          version = String(version);
        let opt;
        switch (version) {
          case "1.1":
            if (this.directives)
              this.directives.yaml.version = "1.1";
            else
              this.directives = new directives.Directives({ version: "1.1" });
            opt = { resolveKnownTags: false, schema: "yaml-1.1" };
            break;
          case "1.2":
          case "next":
            if (this.directives)
              this.directives.yaml.version = version;
            else
              this.directives = new directives.Directives({ version });
            opt = { resolveKnownTags: true, schema: "core" };
            break;
          case null:
            if (this.directives)
              delete this.directives;
            opt = null;
            break;
          default: {
            const sv = JSON.stringify(version);
            throw new Error(`Expected '1.1', '1.2' or null as first argument, but found: ${sv}`);
          }
        }
        if (options.schema instanceof Object)
          this.schema = options.schema;
        else if (opt)
          this.schema = new Schema.Schema(Object.assign(opt, options));
        else
          throw new Error(`With a null YAML version, the { schema: Schema } option is required`);
      }
      // json & jsonArg are only used from toJSON()
      toJS({ json, jsonArg, mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc: this,
          keep: !json,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this.contents, jsonArg ?? "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
      /**
       * A JSON representation of the document `contents`.
       *
       * @param jsonArg Used by `JSON.stringify` to indicate the array index or
       *   property name.
       */
      toJSON(jsonArg, onAnchor) {
        return this.toJS({ json: true, jsonArg, mapAsMap: false, onAnchor });
      }
      /** A YAML representation of the document. */
      toString(options = {}) {
        if (this.errors.length > 0)
          throw new Error("Document with errors cannot be stringified");
        if ("indent" in options && (!Number.isInteger(options.indent) || Number(options.indent) <= 0)) {
          const s = JSON.stringify(options.indent);
          throw new Error(`"indent" option must be a positive integer, not ${s}`);
        }
        return stringifyDocument.stringifyDocument(this, options);
      }
    };
    function assertCollection(contents) {
      if (identity2.isCollection(contents))
        return true;
      throw new Error("Expected a YAML collection as document contents");
    }
    exports.Document = Document;
  }
});

// node_modules/yaml/dist/errors.js
var require_errors = __commonJS({
  "node_modules/yaml/dist/errors.js"(exports) {
    "use strict";
    var YAMLError = class extends Error {
      constructor(name, pos, code, message) {
        super();
        this.name = name;
        this.code = code;
        this.message = message;
        this.pos = pos;
      }
    };
    var YAMLParseError = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLParseError", pos, code, message);
      }
    };
    var YAMLWarning = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLWarning", pos, code, message);
      }
    };
    var prettifyError = (src, lc) => (error) => {
      if (error.pos[0] === -1)
        return;
      error.linePos = error.pos.map((pos) => lc.linePos(pos));
      const { line, col } = error.linePos[0];
      error.message += ` at line ${line}, column ${col}`;
      let ci = col - 1;
      let lineStr = src.substring(lc.lineStarts[line - 1], lc.lineStarts[line]).replace(/[\n\r]+$/, "");
      if (ci >= 60 && lineStr.length > 80) {
        const trimStart = Math.min(ci - 39, lineStr.length - 79);
        lineStr = "\u2026" + lineStr.substring(trimStart);
        ci -= trimStart - 1;
      }
      if (lineStr.length > 80)
        lineStr = lineStr.substring(0, 79) + "\u2026";
      if (line > 1 && /^ *$/.test(lineStr.substring(0, ci))) {
        let prev = src.substring(lc.lineStarts[line - 2], lc.lineStarts[line - 1]);
        if (prev.length > 80)
          prev = prev.substring(0, 79) + "\u2026\n";
        lineStr = prev + lineStr;
      }
      if (/[^ ]/.test(lineStr)) {
        let count = 1;
        const end = error.linePos[1];
        if (end?.line === line && end.col > col) {
          count = Math.max(1, Math.min(end.col - col, 80 - ci));
        }
        const pointer = " ".repeat(ci) + "^".repeat(count);
        error.message += `:

${lineStr}
${pointer}
`;
      }
    };
    exports.YAMLError = YAMLError;
    exports.YAMLParseError = YAMLParseError;
    exports.YAMLWarning = YAMLWarning;
    exports.prettifyError = prettifyError;
  }
});

// node_modules/yaml/dist/compose/resolve-props.js
var require_resolve_props = __commonJS({
  "node_modules/yaml/dist/compose/resolve-props.js"(exports) {
    "use strict";
    function resolveProps(tokens, { flow, indicator, next, offset, onError, parentIndent, startOnNewline }) {
      let spaceBefore = false;
      let atNewline = startOnNewline;
      let hasSpace = startOnNewline;
      let comment = "";
      let commentSep = "";
      let hasNewline = false;
      let reqSpace = false;
      let tab = null;
      let anchor = null;
      let tag = null;
      let newlineAfterProp = null;
      let comma = null;
      let found = null;
      let start = null;
      for (const token of tokens) {
        if (reqSpace) {
          if (token.type !== "space" && token.type !== "newline" && token.type !== "comma")
            onError(token.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
          reqSpace = false;
        }
        if (tab) {
          if (atNewline && token.type !== "comment" && token.type !== "newline") {
            onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
          }
          tab = null;
        }
        switch (token.type) {
          case "space":
            if (!flow && (indicator !== "doc-start" || next?.type !== "flow-collection") && token.source.includes("	")) {
              tab = token;
            }
            hasSpace = true;
            break;
          case "comment": {
            if (!hasSpace)
              onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
            const cb = token.source.substring(1) || " ";
            if (!comment)
              comment = cb;
            else
              comment += commentSep + cb;
            commentSep = "";
            atNewline = false;
            break;
          }
          case "newline":
            if (atNewline) {
              if (comment)
                comment += token.source;
              else if (!found || indicator !== "seq-item-ind")
                spaceBefore = true;
            } else
              commentSep += token.source;
            atNewline = true;
            hasNewline = true;
            if (anchor || tag)
              newlineAfterProp = token;
            hasSpace = true;
            break;
          case "anchor":
            if (anchor)
              onError(token, "MULTIPLE_ANCHORS", "A node can have at most one anchor");
            if (token.source.endsWith(":"))
              onError(token.offset + token.source.length - 1, "BAD_ALIAS", "Anchor ending in : is ambiguous", true);
            anchor = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          case "tag": {
            if (tag)
              onError(token, "MULTIPLE_TAGS", "A node can have at most one tag");
            tag = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          }
          case indicator:
            if (anchor || tag)
              onError(token, "BAD_PROP_ORDER", `Anchors and tags must be after the ${token.source} indicator`);
            if (found)
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.source} in ${flow ?? "collection"}`);
            found = token;
            atNewline = indicator === "seq-item-ind" || indicator === "explicit-key-ind";
            hasSpace = false;
            break;
          case "comma":
            if (flow) {
              if (comma)
                onError(token, "UNEXPECTED_TOKEN", `Unexpected , in ${flow}`);
              comma = token;
              atNewline = false;
              hasSpace = false;
              break;
            }
          // else fallthrough
          default:
            onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.type} token`);
            atNewline = false;
            hasSpace = false;
        }
      }
      const last = tokens[tokens.length - 1];
      const end = last ? last.offset + last.source.length : offset;
      if (reqSpace && next && next.type !== "space" && next.type !== "newline" && next.type !== "comma" && (next.type !== "scalar" || next.source !== "")) {
        onError(next.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
      }
      if (tab && (atNewline && tab.indent <= parentIndent || next?.type === "block-map" || next?.type === "block-seq"))
        onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
      return {
        comma,
        found,
        spaceBefore,
        comment,
        hasNewline,
        anchor,
        tag,
        newlineAfterProp,
        end,
        start: start ?? end
      };
    }
    exports.resolveProps = resolveProps;
  }
});

// node_modules/yaml/dist/compose/util-contains-newline.js
var require_util_contains_newline = __commonJS({
  "node_modules/yaml/dist/compose/util-contains-newline.js"(exports) {
    "use strict";
    function containsNewline(key) {
      if (!key)
        return null;
      switch (key.type) {
        case "alias":
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          if (key.source.includes("\n"))
            return true;
          if (key.end) {
            for (const st of key.end)
              if (st.type === "newline")
                return true;
          }
          return false;
        case "flow-collection":
          for (const it of key.items) {
            for (const st of it.start)
              if (st.type === "newline")
                return true;
            if (it.sep) {
              for (const st of it.sep)
                if (st.type === "newline")
                  return true;
            }
            if (containsNewline(it.key) || containsNewline(it.value))
              return true;
          }
          return false;
        default:
          return true;
      }
    }
    exports.containsNewline = containsNewline;
  }
});

// node_modules/yaml/dist/compose/util-flow-indent-check.js
var require_util_flow_indent_check = __commonJS({
  "node_modules/yaml/dist/compose/util-flow-indent-check.js"(exports) {
    "use strict";
    var utilContainsNewline = require_util_contains_newline();
    function flowIndentCheck(indent, fc, onError) {
      if (fc?.type === "flow-collection") {
        const end = fc.end[0];
        if (end.indent === indent && (end.source === "]" || end.source === "}") && utilContainsNewline.containsNewline(fc)) {
          const msg = "Flow end indicator should be more indented than parent";
          onError(end, "BAD_INDENT", msg, true);
        }
      }
    }
    exports.flowIndentCheck = flowIndentCheck;
  }
});

// node_modules/yaml/dist/compose/util-map-includes.js
var require_util_map_includes = __commonJS({
  "node_modules/yaml/dist/compose/util-map-includes.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    function mapIncludes(ctx, items, search) {
      const { uniqueKeys } = ctx.options;
      if (uniqueKeys === false)
        return false;
      const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a, b) => a === b || identity2.isScalar(a) && identity2.isScalar(b) && a.value === b.value;
      return items.some((pair) => isEqual(pair.key, search));
    }
    exports.mapIncludes = mapIncludes;
  }
});

// node_modules/yaml/dist/compose/resolve-block-map.js
var require_resolve_block_map = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-map.js"(exports) {
    "use strict";
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    var utilMapIncludes = require_util_map_includes();
    var startColMsg = "All mapping items must start at the same column";
    function resolveBlockMap({ composeNode, composeEmptyNode }, ctx, bm, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLMap.YAMLMap;
      const map = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      let offset = bm.offset;
      let commentEnd = null;
      for (const collItem of bm.items) {
        const { start, key, sep, value } = collItem;
        const keyProps = resolveProps.resolveProps(start, {
          indicator: "explicit-key-ind",
          next: key ?? sep?.[0],
          offset,
          onError,
          parentIndent: bm.indent,
          startOnNewline: true
        });
        const implicitKey = !keyProps.found;
        if (implicitKey) {
          if (key) {
            if (key.type === "block-seq")
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "A block sequence may not be used as an implicit map key");
            else if ("indent" in key && key.indent !== bm.indent)
              onError(offset, "BAD_INDENT", startColMsg);
          }
          if (!keyProps.anchor && !keyProps.tag && !sep) {
            commentEnd = keyProps.end;
            if (keyProps.comment) {
              if (map.comment)
                map.comment += "\n" + keyProps.comment;
              else
                map.comment = keyProps.comment;
            }
            continue;
          }
          if (keyProps.newlineAfterProp || utilContainsNewline.containsNewline(key)) {
            onError(key ?? start[start.length - 1], "MULTILINE_IMPLICIT_KEY", "Implicit keys need to be on a single line");
          }
        } else if (keyProps.found?.indent !== bm.indent) {
          onError(offset, "BAD_INDENT", startColMsg);
        }
        ctx.atKey = true;
        const keyStart = keyProps.end;
        const keyNode = key ? composeNode(ctx, key, keyProps, onError) : composeEmptyNode(ctx, keyStart, start, null, keyProps, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bm.indent, key, onError);
        ctx.atKey = false;
        if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
          onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
        const valueProps = resolveProps.resolveProps(sep ?? [], {
          indicator: "map-value-ind",
          next: value,
          offset: keyNode.range[2],
          onError,
          parentIndent: bm.indent,
          startOnNewline: !key || key.type === "block-scalar"
        });
        offset = valueProps.end;
        if (valueProps.found) {
          if (implicitKey) {
            if (value?.type === "block-map" && !valueProps.hasNewline)
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "Nested mappings are not allowed in compact mappings");
            if (ctx.options.strict && keyProps.start < valueProps.found.offset - 1024)
              onError(keyNode.range, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit block mapping key");
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : composeEmptyNode(ctx, offset, sep, null, valueProps, onError);
          if (ctx.schema.compat)
            utilFlowIndentCheck.flowIndentCheck(bm.indent, value, onError);
          offset = valueNode.range[2];
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        } else {
          if (implicitKey)
            onError(keyNode.range, "MISSING_CHAR", "Implicit map keys need to be followed by map values");
          if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        }
      }
      if (commentEnd && commentEnd < offset)
        onError(commentEnd, "IMPOSSIBLE", "Map comment with trailing content");
      map.range = [bm.offset, offset, commentEnd ?? offset];
      return map;
    }
    exports.resolveBlockMap = resolveBlockMap;
  }
});

// node_modules/yaml/dist/compose/resolve-block-seq.js
var require_resolve_block_seq = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-seq.js"(exports) {
    "use strict";
    var YAMLSeq = require_YAMLSeq();
    var resolveProps = require_resolve_props();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    function resolveBlockSeq({ composeNode, composeEmptyNode }, ctx, bs, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLSeq.YAMLSeq;
      const seq = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = bs.offset;
      let commentEnd = null;
      for (const { start, value } of bs.items) {
        const props = resolveProps.resolveProps(start, {
          indicator: "seq-item-ind",
          next: value,
          offset,
          onError,
          parentIndent: bs.indent,
          startOnNewline: true
        });
        if (!props.found) {
          if (props.anchor || props.tag || value) {
            if (value?.type === "block-seq")
              onError(props.end, "BAD_INDENT", "All sequence items must start at the same column");
            else
              onError(offset, "MISSING_CHAR", "Sequence item without - indicator");
          } else {
            commentEnd = props.end;
            if (props.comment)
              seq.comment = props.comment;
            continue;
          }
        }
        const node = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, start, null, props, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bs.indent, value, onError);
        offset = node.range[2];
        seq.items.push(node);
      }
      seq.range = [bs.offset, offset, commentEnd ?? offset];
      return seq;
    }
    exports.resolveBlockSeq = resolveBlockSeq;
  }
});

// node_modules/yaml/dist/compose/resolve-end.js
var require_resolve_end = __commonJS({
  "node_modules/yaml/dist/compose/resolve-end.js"(exports) {
    "use strict";
    function resolveEnd(end, offset, reqSpace, onError) {
      let comment = "";
      if (end) {
        let hasSpace = false;
        let sep = "";
        for (const token of end) {
          const { source, type } = token;
          switch (type) {
            case "space":
              hasSpace = true;
              break;
            case "comment": {
              if (reqSpace && !hasSpace)
                onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
              const cb = source.substring(1) || " ";
              if (!comment)
                comment = cb;
              else
                comment += sep + cb;
              sep = "";
              break;
            }
            case "newline":
              if (comment)
                sep += source;
              hasSpace = true;
              break;
            default:
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${type} at node end`);
          }
          offset += source.length;
        }
      }
      return { comment, offset };
    }
    exports.resolveEnd = resolveEnd;
  }
});

// node_modules/yaml/dist/compose/resolve-flow-collection.js
var require_resolve_flow_collection = __commonJS({
  "node_modules/yaml/dist/compose/resolve-flow-collection.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilMapIncludes = require_util_map_includes();
    var blockMsg = "Block collections are not allowed within flow collections";
    var isBlock = (token) => token && (token.type === "block-map" || token.type === "block-seq");
    function resolveFlowCollection({ composeNode, composeEmptyNode }, ctx, fc, onError, tag) {
      const isMap = fc.start.source === "{";
      const fcName = isMap ? "flow map" : "flow sequence";
      const NodeClass = tag?.nodeClass ?? (isMap ? YAMLMap.YAMLMap : YAMLSeq.YAMLSeq);
      const coll = new NodeClass(ctx.schema);
      coll.flow = true;
      const atRoot = ctx.atRoot;
      if (atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = fc.offset + fc.start.source.length;
      for (let i = 0; i < fc.items.length; ++i) {
        const collItem = fc.items[i];
        const { start, key, sep, value } = collItem;
        const props = resolveProps.resolveProps(start, {
          flow: fcName,
          indicator: "explicit-key-ind",
          next: key ?? sep?.[0],
          offset,
          onError,
          parentIndent: fc.indent,
          startOnNewline: false
        });
        if (!props.found) {
          if (!props.anchor && !props.tag && !sep && !value) {
            if (i === 0 && props.comma)
              onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
            else if (i < fc.items.length - 1)
              onError(props.start, "UNEXPECTED_TOKEN", `Unexpected empty item in ${fcName}`);
            if (props.comment) {
              if (coll.comment)
                coll.comment += "\n" + props.comment;
              else
                coll.comment = props.comment;
            }
            offset = props.end;
            continue;
          }
          if (!isMap && ctx.options.strict && utilContainsNewline.containsNewline(key))
            onError(
              key,
              // checked by containsNewline()
              "MULTILINE_IMPLICIT_KEY",
              "Implicit keys of flow sequence pairs need to be on a single line"
            );
        }
        if (i === 0) {
          if (props.comma)
            onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
        } else {
          if (!props.comma)
            onError(props.start, "MISSING_CHAR", `Missing , between ${fcName} items`);
          if (props.comment) {
            let prevItemComment = "";
            loop: for (const st of start) {
              switch (st.type) {
                case "comma":
                case "space":
                  break;
                case "comment":
                  prevItemComment = st.source.substring(1);
                  break loop;
                default:
                  break loop;
              }
            }
            if (prevItemComment) {
              let prev = coll.items[coll.items.length - 1];
              if (identity2.isPair(prev))
                prev = prev.value ?? prev.key;
              if (prev.comment)
                prev.comment += "\n" + prevItemComment;
              else
                prev.comment = prevItemComment;
              props.comment = props.comment.substring(prevItemComment.length + 1);
            }
          }
        }
        if (!isMap && !sep && !props.found) {
          const valueNode = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, sep, null, props, onError);
          coll.items.push(valueNode);
          offset = valueNode.range[2];
          if (isBlock(value))
            onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
        } else {
          ctx.atKey = true;
          const keyStart = props.end;
          const keyNode = key ? composeNode(ctx, key, props, onError) : composeEmptyNode(ctx, keyStart, start, null, props, onError);
          if (isBlock(key))
            onError(keyNode.range, "BLOCK_IN_FLOW", blockMsg);
          ctx.atKey = false;
          const valueProps = resolveProps.resolveProps(sep ?? [], {
            flow: fcName,
            indicator: "map-value-ind",
            next: value,
            offset: keyNode.range[2],
            onError,
            parentIndent: fc.indent,
            startOnNewline: false
          });
          if (valueProps.found) {
            if (!isMap && !props.found && ctx.options.strict) {
              if (sep)
                for (const st of sep) {
                  if (st === valueProps.found)
                    break;
                  if (st.type === "newline") {
                    onError(st, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
                    break;
                  }
                }
              if (props.start < valueProps.found.offset - 1024)
                onError(valueProps.found, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit flow sequence key");
            }
          } else if (value) {
            if ("source" in value && value.source?.[0] === ":")
              onError(value, "MISSING_CHAR", `Missing space after : in ${fcName}`);
            else
              onError(valueProps.start, "MISSING_CHAR", `Missing , or : between ${fcName} items`);
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : valueProps.found ? composeEmptyNode(ctx, valueProps.end, sep, null, valueProps, onError) : null;
          if (valueNode) {
            if (isBlock(value))
              onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
          } else if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          if (isMap) {
            const map = coll;
            if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
              onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
            map.items.push(pair);
          } else {
            const map = new YAMLMap.YAMLMap(ctx.schema);
            map.flow = true;
            map.items.push(pair);
            const endRange = (valueNode ?? keyNode).range;
            map.range = [keyNode.range[0], endRange[1], endRange[2]];
            coll.items.push(map);
          }
          offset = valueNode ? valueNode.range[2] : valueProps.end;
        }
      }
      const expectedEnd = isMap ? "}" : "]";
      const [ce, ...ee] = fc.end;
      let cePos = offset;
      if (ce?.source === expectedEnd)
        cePos = ce.offset + ce.source.length;
      else {
        const name = fcName[0].toUpperCase() + fcName.substring(1);
        const msg = atRoot ? `${name} must end with a ${expectedEnd}` : `${name} in block collection must be sufficiently indented and end with a ${expectedEnd}`;
        onError(offset, atRoot ? "MISSING_CHAR" : "BAD_INDENT", msg);
        if (ce && ce.source.length !== 1)
          ee.unshift(ce);
      }
      if (ee.length > 0) {
        const end = resolveEnd.resolveEnd(ee, cePos, ctx.options.strict, onError);
        if (end.comment) {
          if (coll.comment)
            coll.comment += "\n" + end.comment;
          else
            coll.comment = end.comment;
        }
        coll.range = [fc.offset, cePos, end.offset];
      } else {
        coll.range = [fc.offset, cePos, cePos];
      }
      return coll;
    }
    exports.resolveFlowCollection = resolveFlowCollection;
  }
});

// node_modules/yaml/dist/compose/compose-collection.js
var require_compose_collection = __commonJS({
  "node_modules/yaml/dist/compose/compose-collection.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveBlockMap = require_resolve_block_map();
    var resolveBlockSeq = require_resolve_block_seq();
    var resolveFlowCollection = require_resolve_flow_collection();
    function resolveCollection(CN, ctx, token, onError, tagName, tag) {
      const coll = token.type === "block-map" ? resolveBlockMap.resolveBlockMap(CN, ctx, token, onError, tag) : token.type === "block-seq" ? resolveBlockSeq.resolveBlockSeq(CN, ctx, token, onError, tag) : resolveFlowCollection.resolveFlowCollection(CN, ctx, token, onError, tag);
      const Coll = coll.constructor;
      if (tagName === "!" || tagName === Coll.tagName) {
        coll.tag = Coll.tagName;
        return coll;
      }
      if (tagName)
        coll.tag = tagName;
      return coll;
    }
    function composeCollection(CN, ctx, token, props, onError) {
      const tagToken = props.tag;
      const tagName = !tagToken ? null : ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg));
      if (token.type === "block-seq") {
        const { anchor, newlineAfterProp: nl } = props;
        const lastProp = anchor && tagToken ? anchor.offset > tagToken.offset ? anchor : tagToken : anchor ?? tagToken;
        if (lastProp && (!nl || nl.offset < lastProp.offset)) {
          const message = "Missing newline after block sequence props";
          onError(lastProp, "MISSING_CHAR", message);
        }
      }
      const expType = token.type === "block-map" ? "map" : token.type === "block-seq" ? "seq" : token.start.source === "{" ? "map" : "seq";
      if (!tagToken || !tagName || tagName === "!" || tagName === YAMLMap.YAMLMap.tagName && expType === "map" || tagName === YAMLSeq.YAMLSeq.tagName && expType === "seq") {
        return resolveCollection(CN, ctx, token, onError, tagName);
      }
      let tag = ctx.schema.tags.find((t) => t.tag === tagName && t.collection === expType);
      if (!tag) {
        const kt = ctx.schema.knownTags[tagName];
        if (kt?.collection === expType) {
          ctx.schema.tags.push(Object.assign({}, kt, { default: false }));
          tag = kt;
        } else {
          if (kt) {
            onError(tagToken, "BAD_COLLECTION_TYPE", `${kt.tag} used for ${expType} collection, but expects ${kt.collection ?? "scalar"}`, true);
          } else {
            onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, true);
          }
          return resolveCollection(CN, ctx, token, onError, tagName);
        }
      }
      const coll = resolveCollection(CN, ctx, token, onError, tagName, tag);
      const res = tag.resolve?.(coll, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg), ctx.options) ?? coll;
      const node = identity2.isNode(res) ? res : new Scalar.Scalar(res);
      node.range = coll.range;
      node.tag = tagName;
      if (tag?.format)
        node.format = tag.format;
      return node;
    }
    exports.composeCollection = composeCollection;
  }
});

// node_modules/yaml/dist/compose/resolve-block-scalar.js
var require_resolve_block_scalar = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function resolveBlockScalar(ctx, scalar, onError) {
      const start = scalar.offset;
      const header = parseBlockScalarHeader(scalar, ctx.options.strict, onError);
      if (!header)
        return { value: "", type: null, comment: "", range: [start, start, start] };
      const type = header.mode === ">" ? Scalar.Scalar.BLOCK_FOLDED : Scalar.Scalar.BLOCK_LITERAL;
      const lines = scalar.source ? splitLines(scalar.source) : [];
      let chompStart = lines.length;
      for (let i = lines.length - 1; i >= 0; --i) {
        const content = lines[i][1];
        if (content === "" || content === "\r")
          chompStart = i;
        else
          break;
      }
      if (chompStart === 0) {
        const value2 = header.chomp === "+" && lines.length > 0 ? "\n".repeat(Math.max(1, lines.length - 1)) : "";
        let end2 = start + header.length;
        if (scalar.source)
          end2 += scalar.source.length;
        return { value: value2, type, comment: header.comment, range: [start, end2, end2] };
      }
      let trimIndent = scalar.indent + header.indent;
      let offset = scalar.offset + header.length;
      let contentStart = 0;
      for (let i = 0; i < chompStart; ++i) {
        const [indent, content] = lines[i];
        if (content === "" || content === "\r") {
          if (header.indent === 0 && indent.length > trimIndent)
            trimIndent = indent.length;
        } else {
          if (indent.length < trimIndent) {
            const message = "Block scalars with more-indented leading empty lines must use an explicit indentation indicator";
            onError(offset + indent.length, "MISSING_CHAR", message);
          }
          if (header.indent === 0)
            trimIndent = indent.length;
          contentStart = i;
          if (trimIndent === 0 && !ctx.atRoot) {
            const message = "Block scalar values in collections must be indented";
            onError(offset, "BAD_INDENT", message);
          }
          break;
        }
        offset += indent.length + content.length + 1;
      }
      for (let i = lines.length - 1; i >= chompStart; --i) {
        if (lines[i][0].length > trimIndent)
          chompStart = i + 1;
      }
      let value = "";
      let sep = "";
      let prevMoreIndented = false;
      for (let i = 0; i < contentStart; ++i)
        value += lines[i][0].slice(trimIndent) + "\n";
      for (let i = contentStart; i < chompStart; ++i) {
        let [indent, content] = lines[i];
        offset += indent.length + content.length + 1;
        const crlf = content[content.length - 1] === "\r";
        if (crlf)
          content = content.slice(0, -1);
        if (content && indent.length < trimIndent) {
          const src = header.indent ? "explicit indentation indicator" : "first line";
          const message = `Block scalar lines must not be less indented than their ${src}`;
          onError(offset - content.length - (crlf ? 2 : 1), "BAD_INDENT", message);
          indent = "";
        }
        if (type === Scalar.Scalar.BLOCK_LITERAL) {
          value += sep + indent.slice(trimIndent) + content;
          sep = "\n";
        } else if (indent.length > trimIndent || content[0] === "	") {
          if (sep === " ")
            sep = "\n";
          else if (!prevMoreIndented && sep === "\n")
            sep = "\n\n";
          value += sep + indent.slice(trimIndent) + content;
          sep = "\n";
          prevMoreIndented = true;
        } else if (content === "") {
          if (sep === "\n")
            value += "\n";
          else
            sep = "\n";
        } else {
          value += sep + content;
          sep = " ";
          prevMoreIndented = false;
        }
      }
      switch (header.chomp) {
        case "-":
          break;
        case "+":
          for (let i = chompStart; i < lines.length; ++i)
            value += "\n" + lines[i][0].slice(trimIndent);
          if (value[value.length - 1] !== "\n")
            value += "\n";
          break;
        default:
          value += "\n";
      }
      const end = start + header.length + scalar.source.length;
      return { value, type, comment: header.comment, range: [start, end, end] };
    }
    function parseBlockScalarHeader({ offset, props }, strict, onError) {
      if (props[0].type !== "block-scalar-header") {
        onError(props[0], "IMPOSSIBLE", "Block scalar header not found");
        return null;
      }
      const { source } = props[0];
      const mode = source[0];
      let indent = 0;
      let chomp = "";
      let error = -1;
      for (let i = 1; i < source.length; ++i) {
        const ch = source[i];
        if (!chomp && (ch === "-" || ch === "+"))
          chomp = ch;
        else {
          const n = Number(ch);
          if (!indent && n)
            indent = n;
          else if (error === -1)
            error = offset + i;
        }
      }
      if (error !== -1)
        onError(error, "UNEXPECTED_TOKEN", `Block scalar header includes extra characters: ${source}`);
      let hasSpace = false;
      let comment = "";
      let length = source.length;
      for (let i = 1; i < props.length; ++i) {
        const token = props[i];
        switch (token.type) {
          case "space":
            hasSpace = true;
          // fallthrough
          case "newline":
            length += token.source.length;
            break;
          case "comment":
            if (strict && !hasSpace) {
              const message = "Comments must be separated from other tokens by white space characters";
              onError(token, "MISSING_CHAR", message);
            }
            length += token.source.length;
            comment = token.source.substring(1);
            break;
          case "error":
            onError(token, "UNEXPECTED_TOKEN", token.message);
            length += token.source.length;
            break;
          /* istanbul ignore next should not happen */
          default: {
            const message = `Unexpected token in block scalar header: ${token.type}`;
            onError(token, "UNEXPECTED_TOKEN", message);
            const ts = token.source;
            if (ts && typeof ts === "string")
              length += ts.length;
          }
        }
      }
      return { mode, indent, chomp, comment, length };
    }
    function splitLines(source) {
      const split = source.split(/\n( *)/);
      const first = split[0];
      const m = first.match(/^( *)/);
      const line0 = m?.[1] ? [m[1], first.slice(m[1].length)] : ["", first];
      const lines = [line0];
      for (let i = 1; i < split.length; i += 2)
        lines.push([split[i], split[i + 1]]);
      return lines;
    }
    exports.resolveBlockScalar = resolveBlockScalar;
  }
});

// node_modules/yaml/dist/compose/resolve-flow-scalar.js
var require_resolve_flow_scalar = __commonJS({
  "node_modules/yaml/dist/compose/resolve-flow-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var resolveEnd = require_resolve_end();
    function resolveFlowScalar(scalar, strict, onError) {
      const { offset, type, source, end } = scalar;
      let _type;
      let value;
      const _onError = (rel, code, msg) => onError(offset + rel, code, msg);
      switch (type) {
        case "scalar":
          _type = Scalar.Scalar.PLAIN;
          value = plainValue(source, _onError);
          break;
        case "single-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_SINGLE;
          value = singleQuotedValue(source, _onError);
          break;
        case "double-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_DOUBLE;
          value = doubleQuotedValue(source, _onError);
          break;
        /* istanbul ignore next should not happen */
        default:
          onError(scalar, "UNEXPECTED_TOKEN", `Expected a flow scalar value, but found: ${type}`);
          return {
            value: "",
            type: null,
            comment: "",
            range: [offset, offset + source.length, offset + source.length]
          };
      }
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, strict, onError);
      return {
        value,
        type: _type,
        comment: re.comment,
        range: [offset, valueEnd, re.offset]
      };
    }
    function plainValue(source, onError) {
      let badChar = "";
      switch (source[0]) {
        /* istanbul ignore next should not happen */
        case "	":
          badChar = "a tab character";
          break;
        case ",":
          badChar = "flow indicator character ,";
          break;
        case "%":
          badChar = "directive indicator character %";
          break;
        case "|":
        case ">": {
          badChar = `block scalar indicator ${source[0]}`;
          break;
        }
        case "@":
        case "`": {
          badChar = `reserved character ${source[0]}`;
          break;
        }
      }
      if (badChar)
        onError(0, "BAD_SCALAR_START", `Plain value cannot start with ${badChar}`);
      return unfoldLines(source);
    }
    function singleQuotedValue(source, onError) {
      if (source[source.length - 1] !== "'" || source.length === 1)
        onError(source.length, "MISSING_CHAR", "Missing closing 'quote");
      return unfoldLines(source.slice(1, -1)).replace(/''/g, "'");
    }
    function unfoldLines(source) {
      const line = /(.*?)\r?\n/sy;
      let match = line.exec(source);
      if (!match)
        return source;
      let trimEnd, trimBoth;
      try {
        trimEnd = new RegExp("(?<![ 	])[ 	]+$");
        trimBoth = new RegExp("^[ 	]+|(?<![ 	])[ 	]+$", "g");
      } catch {
        trimEnd = /[ \t]+$/;
        trimBoth = /^[ \t]+|[ \t]+$/g;
      }
      let res = match[1].replace(trimEnd, "");
      let sep = " ";
      let pos = line.lastIndex;
      while (match = line.exec(source)) {
        const lm = match[1].replace(trimBoth, "");
        if (lm === "") {
          if (sep === "\n")
            res += sep;
          else
            sep = "\n";
        } else {
          res += sep + lm;
          sep = " ";
        }
        pos = line.lastIndex;
      }
      const last = /[ \t]*(.*)/sy;
      last.lastIndex = pos;
      match = last.exec(source);
      return res + sep + (match?.[1] ?? "");
    }
    function doubleQuotedValue(source, onError) {
      let res = "";
      for (let i = 1; i < source.length - 1; ++i) {
        const ch = source[i];
        if (ch === "\r" && source[i + 1] === "\n")
          continue;
        if (ch === "\n") {
          const { fold, offset } = foldNewline(source, i);
          res += fold;
          i = offset;
        } else if (ch === "\\") {
          let next = source[++i];
          const cc = escapeCodes[next];
          if (cc)
            res += cc;
          else if (next === "\n") {
            next = source[i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "\r" && source[i + 1] === "\n") {
            next = source[++i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "x" || next === "u" || next === "U") {
            const length = next === "x" ? 2 : next === "u" ? 4 : 8;
            res += parseCharCode(source, i + 1, length, onError);
            i += length;
          } else {
            const raw = source.substr(i - 1, 2);
            onError(i - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
            res += raw;
          }
        } else if (ch === " " || ch === "	") {
          const wsStart = i;
          let next = source[i + 1];
          while (next === " " || next === "	")
            next = source[++i + 1];
          if (next !== "\n" && !(next === "\r" && source[i + 2] === "\n"))
            res += i > wsStart ? source.slice(wsStart, i + 1) : ch;
        } else {
          res += ch;
        }
      }
      if (source[source.length - 1] !== '"' || source.length === 1)
        onError(source.length, "MISSING_CHAR", 'Missing closing "quote');
      return res;
    }
    function foldNewline(source, offset) {
      let fold = "";
      let ch = source[offset + 1];
      while (ch === " " || ch === "	" || ch === "\n" || ch === "\r") {
        if (ch === "\r" && source[offset + 2] !== "\n")
          break;
        if (ch === "\n")
          fold += "\n";
        offset += 1;
        ch = source[offset + 1];
      }
      if (!fold)
        fold = " ";
      return { fold, offset };
    }
    var escapeCodes = {
      "0": "\0",
      // null character
      a: "\x07",
      // bell character
      b: "\b",
      // backspace
      e: "\x1B",
      // escape character
      f: "\f",
      // form feed
      n: "\n",
      // line feed
      r: "\r",
      // carriage return
      t: "	",
      // horizontal tab
      v: "\v",
      // vertical tab
      N: "\x85",
      // Unicode next line
      _: "\xA0",
      // Unicode non-breaking space
      L: "\u2028",
      // Unicode line separator
      P: "\u2029",
      // Unicode paragraph separator
      " ": " ",
      '"': '"',
      "/": "/",
      "\\": "\\",
      "	": "	"
    };
    function parseCharCode(source, offset, length, onError) {
      const cc = source.substr(offset, length);
      const ok = cc.length === length && /^[0-9a-fA-F]+$/.test(cc);
      const code = ok ? parseInt(cc, 16) : NaN;
      try {
        return String.fromCodePoint(code);
      } catch {
        const raw = source.substr(offset - 2, length + 2);
        onError(offset - 2, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
        return raw;
      }
    }
    exports.resolveFlowScalar = resolveFlowScalar;
  }
});

// node_modules/yaml/dist/compose/compose-scalar.js
var require_compose_scalar = __commonJS({
  "node_modules/yaml/dist/compose/compose-scalar.js"(exports) {
    "use strict";
    var identity2 = require_identity();
    var Scalar = require_Scalar();
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    function composeScalar(ctx, token, tagToken, onError) {
      const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar.resolveBlockScalar(ctx, token, onError) : resolveFlowScalar.resolveFlowScalar(token, ctx.options.strict, onError);
      const tagName = tagToken ? ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
      let tag;
      if (ctx.options.stringKeys && ctx.atKey) {
        tag = ctx.schema[identity2.SCALAR];
      } else if (tagName)
        tag = findScalarTagByName(ctx.schema, value, tagName, tagToken, onError);
      else if (token.type === "scalar")
        tag = findScalarTagByTest(ctx, value, token, onError);
      else
        tag = ctx.schema[identity2.SCALAR];
      let scalar;
      try {
        const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx.options);
        scalar = identity2.isScalar(res) ? res : new Scalar.Scalar(res);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
        scalar = new Scalar.Scalar(value);
      }
      scalar.range = range;
      scalar.source = value;
      if (type)
        scalar.type = type;
      if (tagName)
        scalar.tag = tagName;
      if (tag.format)
        scalar.format = tag.format;
      if (comment)
        scalar.comment = comment;
      return scalar;
    }
    function findScalarTagByName(schema, value, tagName, tagToken, onError) {
      if (tagName === "!")
        return schema[identity2.SCALAR];
      const matchWithTest = [];
      for (const tag of schema.tags) {
        if (!tag.collection && tag.tag === tagName) {
          if (tag.default && tag.test)
            matchWithTest.push(tag);
          else
            return tag;
        }
      }
      for (const tag of matchWithTest)
        if (tag.test?.test(value))
          return tag;
      const kt = schema.knownTags[tagName];
      if (kt && !kt.collection) {
        schema.tags.push(Object.assign({}, kt, { default: false, test: void 0 }));
        return kt;
      }
      onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, tagName !== "tag:yaml.org,2002:str");
      return schema[identity2.SCALAR];
    }
    function findScalarTagByTest({ atKey, directives, schema }, value, token, onError) {
      const tag = schema.tags.find((tag2) => (tag2.default === true || atKey && tag2.default === "key") && tag2.test?.test(value)) || schema[identity2.SCALAR];
      if (schema.compat) {
        const compat = schema.compat.find((tag2) => tag2.default && tag2.test?.test(value)) ?? schema[identity2.SCALAR];
        if (tag.tag !== compat.tag) {
          const ts = directives.tagString(tag.tag);
          const cs = directives.tagString(compat.tag);
          const msg = `Value may be parsed as either ${ts} or ${cs}`;
          onError(token, "TAG_RESOLVE_FAILED", msg, true);
        }
      }
      return tag;
    }
    exports.composeScalar = composeScalar;
  }
});

// node_modules/yaml/dist/compose/util-empty-scalar-position.js
var require_util_empty_scalar_position = __commonJS({
  "node_modules/yaml/dist/compose/util-empty-scalar-position.js"(exports) {
    "use strict";
    function emptyScalarPosition(offset, before, pos) {
      if (before) {
        pos ?? (pos = before.length);
        for (let i = pos - 1; i >= 0; --i) {
          let st = before[i];
          switch (st.type) {
            case "space":
            case "comment":
            case "newline":
              offset -= st.source.length;
              continue;
          }
          st = before[++i];
          while (st?.type === "space") {
            offset += st.source.length;
            st = before[++i];
          }
          break;
        }
      }
      return offset;
    }
    exports.emptyScalarPosition = emptyScalarPosition;
  }
});

// node_modules/yaml/dist/compose/compose-node.js
var require_compose_node = __commonJS({
  "node_modules/yaml/dist/compose/compose-node.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity2 = require_identity();
    var composeCollection = require_compose_collection();
    var composeScalar = require_compose_scalar();
    var resolveEnd = require_resolve_end();
    var utilEmptyScalarPosition = require_util_empty_scalar_position();
    var CN = { composeNode, composeEmptyNode };
    function composeNode(ctx, token, props, onError) {
      const atKey = ctx.atKey;
      const { spaceBefore, comment, anchor, tag } = props;
      let node;
      let isSrcToken = true;
      switch (token.type) {
        case "alias":
          node = composeAlias(ctx, token, onError);
          if (anchor || tag)
            onError(token, "ALIAS_PROPS", "An alias node must not specify any properties");
          break;
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "block-scalar":
          node = composeScalar.composeScalar(ctx, token, tag, onError);
          if (anchor)
            node.anchor = anchor.source.substring(1);
          break;
        case "block-map":
        case "block-seq":
        case "flow-collection":
          try {
            node = composeCollection.composeCollection(CN, ctx, token, props, onError);
            if (anchor)
              node.anchor = anchor.source.substring(1);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            onError(token, "RESOURCE_EXHAUSTION", message);
          }
          break;
        default: {
          const message = token.type === "error" ? token.message : `Unsupported token (type: ${token.type})`;
          onError(token, "UNEXPECTED_TOKEN", message);
          isSrcToken = false;
        }
      }
      node ?? (node = composeEmptyNode(ctx, token.offset, void 0, null, props, onError));
      if (anchor && node.anchor === "")
        onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      if (atKey && ctx.options.stringKeys && (!identity2.isScalar(node) || typeof node.value !== "string" || node.tag && node.tag !== "tag:yaml.org,2002:str")) {
        const msg = "With stringKeys, all keys must be strings";
        onError(tag ?? token, "NON_STRING_KEY", msg);
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        if (token.type === "scalar" && token.source === "")
          node.comment = comment;
        else
          node.commentBefore = comment;
      }
      if (ctx.options.keepSourceTokens && isSrcToken)
        node.srcToken = token;
      return node;
    }
    function composeEmptyNode(ctx, offset, before, pos, { spaceBefore, comment, anchor, tag, end }, onError) {
      const token = {
        type: "scalar",
        offset: utilEmptyScalarPosition.emptyScalarPosition(offset, before, pos),
        indent: -1,
        source: ""
      };
      const node = composeScalar.composeScalar(ctx, token, tag, onError);
      if (anchor) {
        node.anchor = anchor.source.substring(1);
        if (node.anchor === "")
          onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        node.comment = comment;
        node.range[2] = end;
      }
      return node;
    }
    function composeAlias({ options }, { offset, source, end }, onError) {
      const alias = new Alias.Alias(source.substring(1));
      if (alias.source === "")
        onError(offset, "BAD_ALIAS", "Alias cannot be an empty string");
      if (alias.source.endsWith(":"))
        onError(offset + source.length - 1, "BAD_ALIAS", "Alias ending in : is ambiguous", true);
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, options.strict, onError);
      alias.range = [offset, valueEnd, re.offset];
      if (re.comment)
        alias.comment = re.comment;
      return alias;
    }
    exports.composeEmptyNode = composeEmptyNode;
    exports.composeNode = composeNode;
  }
});

// node_modules/yaml/dist/compose/compose-doc.js
var require_compose_doc = __commonJS({
  "node_modules/yaml/dist/compose/compose-doc.js"(exports) {
    "use strict";
    var Document = require_Document();
    var composeNode = require_compose_node();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    function composeDoc(options, directives, { offset, start, value, end }, onError) {
      const opts = Object.assign({ _directives: directives }, options);
      const doc = new Document.Document(void 0, opts);
      const ctx = {
        atKey: false,
        atRoot: true,
        directives: doc.directives,
        options: doc.options,
        schema: doc.schema
      };
      const props = resolveProps.resolveProps(start, {
        indicator: "doc-start",
        next: value ?? end?.[0],
        offset,
        onError,
        parentIndent: 0,
        startOnNewline: true
      });
      if (props.found) {
        doc.directives.docStart = true;
        if (value && (value.type === "block-map" || value.type === "block-seq") && !props.hasNewline)
          onError(props.end, "MISSING_CHAR", "Block collection cannot start on same line with directives-end marker");
      }
      doc.contents = value ? composeNode.composeNode(ctx, value, props, onError) : composeNode.composeEmptyNode(ctx, props.end, start, null, props, onError);
      const contentEnd = doc.contents.range[2];
      const re = resolveEnd.resolveEnd(end, contentEnd, false, onError);
      if (re.comment)
        doc.comment = re.comment;
      doc.range = [offset, contentEnd, re.offset];
      return doc;
    }
    exports.composeDoc = composeDoc;
  }
});

// node_modules/yaml/dist/compose/composer.js
var require_composer = __commonJS({
  "node_modules/yaml/dist/compose/composer.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var directives = require_directives();
    var Document = require_Document();
    var errors = require_errors();
    var identity2 = require_identity();
    var composeDoc = require_compose_doc();
    var resolveEnd = require_resolve_end();
    function getErrorPos(src) {
      if (typeof src === "number")
        return [src, src + 1];
      if (Array.isArray(src))
        return src.length === 2 ? src : [src[0], src[1]];
      const { offset, source } = src;
      return [offset, offset + (typeof source === "string" ? source.length : 1)];
    }
    function parsePrelude(prelude) {
      let comment = "";
      let atComment = false;
      let afterEmptyLine = false;
      for (let i = 0; i < prelude.length; ++i) {
        const source = prelude[i];
        switch (source[0]) {
          case "#":
            comment += (comment === "" ? "" : afterEmptyLine ? "\n\n" : "\n") + (source.substring(1) || " ");
            atComment = true;
            afterEmptyLine = false;
            break;
          case "%":
            if (prelude[i + 1]?.[0] !== "#")
              i += 1;
            atComment = false;
            break;
          default:
            if (!atComment)
              afterEmptyLine = true;
            atComment = false;
        }
      }
      return { comment, afterEmptyLine };
    }
    var Composer = class {
      constructor(options = {}) {
        this.doc = null;
        this.atDirectives = false;
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
        this.onError = (source, code, message, warning) => {
          const pos = getErrorPos(source);
          if (warning)
            this.warnings.push(new errors.YAMLWarning(pos, code, message));
          else
            this.errors.push(new errors.YAMLParseError(pos, code, message));
        };
        this.directives = new directives.Directives({ version: options.version || "1.2" });
        this.options = options;
      }
      decorate(doc, afterDoc) {
        const { comment, afterEmptyLine } = parsePrelude(this.prelude);
        if (comment) {
          const dc = doc.contents;
          if (afterDoc) {
            doc.comment = doc.comment ? `${doc.comment}
${comment}` : comment;
          } else if (afterEmptyLine || doc.directives.docStart || !dc) {
            doc.commentBefore = comment;
          } else if (identity2.isCollection(dc) && !dc.flow && dc.items.length > 0) {
            let it = dc.items[0];
            if (identity2.isPair(it))
              it = it.key;
            const cb = it.commentBefore;
            it.commentBefore = cb ? `${comment}
${cb}` : comment;
          } else {
            const cb = dc.commentBefore;
            dc.commentBefore = cb ? `${comment}
${cb}` : comment;
          }
        }
        if (afterDoc) {
          for (let i = 0; i < this.errors.length; ++i)
            doc.errors.push(this.errors[i]);
          for (let i = 0; i < this.warnings.length; ++i)
            doc.warnings.push(this.warnings[i]);
        } else {
          doc.errors = this.errors;
          doc.warnings = this.warnings;
        }
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
      }
      /**
       * Current stream status information.
       *
       * Mostly useful at the end of input for an empty stream.
       */
      streamInfo() {
        return {
          comment: parsePrelude(this.prelude).comment,
          directives: this.directives,
          errors: this.errors,
          warnings: this.warnings
        };
      }
      /**
       * Compose tokens into documents.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *compose(tokens, forceDoc = false, endOffset = -1) {
        for (const token of tokens)
          yield* this.next(token);
        yield* this.end(forceDoc, endOffset);
      }
      /** Advance the composer by one CST token. */
      *next(token) {
        if (node_process.env.LOG_STREAM)
          console.dir(token, { depth: null });
        switch (token.type) {
          case "directive":
            this.directives.add(token.source, (offset, message, warning) => {
              const pos = getErrorPos(token);
              pos[0] += offset;
              this.onError(pos, "BAD_DIRECTIVE", message, warning);
            });
            this.prelude.push(token.source);
            this.atDirectives = true;
            break;
          case "document": {
            const doc = composeDoc.composeDoc(this.options, this.directives, token, this.onError);
            if (this.atDirectives && !doc.directives.docStart)
              this.onError(token, "MISSING_CHAR", "Missing directives-end/doc-start indicator line");
            this.decorate(doc, false);
            if (this.doc)
              yield this.doc;
            this.doc = doc;
            this.atDirectives = false;
            break;
          }
          case "byte-order-mark":
          case "space":
            break;
          case "comment":
          case "newline":
            this.prelude.push(token.source);
            break;
          case "error": {
            const msg = token.source ? `${token.message}: ${JSON.stringify(token.source)}` : token.message;
            const error = new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg);
            if (this.atDirectives || !this.doc)
              this.errors.push(error);
            else
              this.doc.errors.push(error);
            break;
          }
          case "doc-end": {
            if (!this.doc) {
              const msg = "Unexpected doc-end without preceding document";
              this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg));
              break;
            }
            this.doc.directives.docEnd = true;
            const end = resolveEnd.resolveEnd(token.end, token.offset + token.source.length, this.doc.options.strict, this.onError);
            this.decorate(this.doc, true);
            if (end.comment) {
              const dc = this.doc.comment;
              this.doc.comment = dc ? `${dc}
${end.comment}` : end.comment;
            }
            this.doc.range[2] = end.offset;
            break;
          }
          default:
            this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", `Unsupported token ${token.type}`));
        }
      }
      /**
       * Call at end of input to yield any remaining document.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *end(forceDoc = false, endOffset = -1) {
        if (this.doc) {
          this.decorate(this.doc, true);
          yield this.doc;
          this.doc = null;
        } else if (forceDoc) {
          const opts = Object.assign({ _directives: this.directives }, this.options);
          const doc = new Document.Document(void 0, opts);
          if (this.atDirectives)
            this.onError(endOffset, "MISSING_CHAR", "Missing directives-end indicator line");
          doc.range = [0, endOffset, endOffset];
          this.decorate(doc, false);
          yield doc;
        }
      }
    };
    exports.Composer = Composer;
  }
});

// node_modules/yaml/dist/parse/cst-scalar.js
var require_cst_scalar = __commonJS({
  "node_modules/yaml/dist/parse/cst-scalar.js"(exports) {
    "use strict";
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    var errors = require_errors();
    var stringifyString = require_stringifyString();
    function resolveAsScalar(token, strict = true, onError) {
      if (token) {
        const _onError = (pos, code, message) => {
          const offset = typeof pos === "number" ? pos : Array.isArray(pos) ? pos[0] : pos.offset;
          if (onError)
            onError(offset, code, message);
          else
            throw new errors.YAMLParseError([offset, offset + 1], code, message);
        };
        switch (token.type) {
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return resolveFlowScalar.resolveFlowScalar(token, strict, _onError);
          case "block-scalar":
            return resolveBlockScalar.resolveBlockScalar({ options: { strict } }, token, _onError);
        }
      }
      return null;
    }
    function createScalarToken(value, context) {
      const { implicitKey = false, indent, inFlow = false, offset = -1, type = "PLAIN" } = context;
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey,
        indent: indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      const end = context.end ?? [
        { type: "newline", offset: -1, indent, source: "\n" }
      ];
      switch (source[0]) {
        case "|":
        case ">": {
          const he = source.indexOf("\n");
          const head = source.substring(0, he);
          const body = source.substring(he + 1) + "\n";
          const props = [
            { type: "block-scalar-header", offset, indent, source: head }
          ];
          if (!addEndtoBlockProps(props, end))
            props.push({ type: "newline", offset: -1, indent, source: "\n" });
          return { type: "block-scalar", offset, indent, props, source: body };
        }
        case '"':
          return { type: "double-quoted-scalar", offset, indent, source, end };
        case "'":
          return { type: "single-quoted-scalar", offset, indent, source, end };
        default:
          return { type: "scalar", offset, indent, source, end };
      }
    }
    function setScalarValue(token, value, context = {}) {
      let { afterKey = false, implicitKey = false, inFlow = false, type } = context;
      let indent = "indent" in token ? token.indent : null;
      if (afterKey && typeof indent === "number")
        indent += 2;
      if (!type)
        switch (token.type) {
          case "single-quoted-scalar":
            type = "QUOTE_SINGLE";
            break;
          case "double-quoted-scalar":
            type = "QUOTE_DOUBLE";
            break;
          case "block-scalar": {
            const header = token.props[0];
            if (header.type !== "block-scalar-header")
              throw new Error("Invalid block scalar header");
            type = header.source[0] === ">" ? "BLOCK_FOLDED" : "BLOCK_LITERAL";
            break;
          }
          default:
            type = "PLAIN";
        }
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey: implicitKey || indent === null,
        indent: indent !== null && indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      switch (source[0]) {
        case "|":
        case ">":
          setBlockScalarValue(token, source);
          break;
        case '"':
          setFlowScalarValue(token, source, "double-quoted-scalar");
          break;
        case "'":
          setFlowScalarValue(token, source, "single-quoted-scalar");
          break;
        default:
          setFlowScalarValue(token, source, "scalar");
      }
    }
    function setBlockScalarValue(token, source) {
      const he = source.indexOf("\n");
      const head = source.substring(0, he);
      const body = source.substring(he + 1) + "\n";
      if (token.type === "block-scalar") {
        const header = token.props[0];
        if (header.type !== "block-scalar-header")
          throw new Error("Invalid block scalar header");
        header.source = head;
        token.source = body;
      } else {
        const { offset } = token;
        const indent = "indent" in token ? token.indent : -1;
        const props = [
          { type: "block-scalar-header", offset, indent, source: head }
        ];
        if (!addEndtoBlockProps(props, "end" in token ? token.end : void 0))
          props.push({ type: "newline", offset: -1, indent, source: "\n" });
        for (const key of Object.keys(token))
          if (key !== "type" && key !== "offset")
            delete token[key];
        Object.assign(token, { type: "block-scalar", indent, props, source: body });
      }
    }
    function addEndtoBlockProps(props, end) {
      if (end)
        for (const st of end)
          switch (st.type) {
            case "space":
            case "comment":
              props.push(st);
              break;
            case "newline":
              props.push(st);
              return true;
          }
      return false;
    }
    function setFlowScalarValue(token, source, type) {
      switch (token.type) {
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          token.type = type;
          token.source = source;
          break;
        case "block-scalar": {
          const end = token.props.slice(1);
          let oa = source.length;
          if (token.props[0].type === "block-scalar-header")
            oa -= token.props[0].source.length;
          for (const tok of end)
            tok.offset += oa;
          delete token.props;
          Object.assign(token, { type, source, end });
          break;
        }
        case "block-map":
        case "block-seq": {
          const offset = token.offset + source.length;
          const nl = { type: "newline", offset, indent: token.indent, source: "\n" };
          delete token.items;
          Object.assign(token, { type, source, end: [nl] });
          break;
        }
        default: {
          const indent = "indent" in token ? token.indent : -1;
          const end = "end" in token && Array.isArray(token.end) ? token.end.filter((st) => st.type === "space" || st.type === "comment" || st.type === "newline") : [];
          for (const key of Object.keys(token))
            if (key !== "type" && key !== "offset")
              delete token[key];
          Object.assign(token, { type, indent, source, end });
        }
      }
    }
    exports.createScalarToken = createScalarToken;
    exports.resolveAsScalar = resolveAsScalar;
    exports.setScalarValue = setScalarValue;
  }
});

// node_modules/yaml/dist/parse/cst-stringify.js
var require_cst_stringify = __commonJS({
  "node_modules/yaml/dist/parse/cst-stringify.js"(exports) {
    "use strict";
    var stringify = (cst) => "type" in cst ? stringifyToken(cst) : stringifyItem(cst);
    function stringifyToken(token) {
      switch (token.type) {
        case "block-scalar": {
          let res = "";
          for (const tok of token.props)
            res += stringifyToken(tok);
          return res + token.source;
        }
        case "block-map":
        case "block-seq": {
          let res = "";
          for (const item of token.items)
            res += stringifyItem(item);
          return res;
        }
        case "flow-collection": {
          let res = token.start.source;
          for (const item of token.items)
            res += stringifyItem(item);
          for (const st of token.end)
            res += st.source;
          return res;
        }
        case "document": {
          let res = stringifyItem(token);
          if (token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
        default: {
          let res = token.source;
          if ("end" in token && token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
      }
    }
    function stringifyItem({ start, key, sep, value }) {
      let res = "";
      for (const st of start)
        res += st.source;
      if (key)
        res += stringifyToken(key);
      if (sep)
        for (const st of sep)
          res += st.source;
      if (value)
        res += stringifyToken(value);
      return res;
    }
    exports.stringify = stringify;
  }
});

// node_modules/yaml/dist/parse/cst-visit.js
var require_cst_visit = __commonJS({
  "node_modules/yaml/dist/parse/cst-visit.js"(exports) {
    "use strict";
    var BREAK = /* @__PURE__ */ Symbol("break visit");
    var SKIP = /* @__PURE__ */ Symbol("skip children");
    var REMOVE = /* @__PURE__ */ Symbol("remove item");
    function visit(cst, visitor) {
      if ("type" in cst && cst.type === "document")
        cst = { start: cst.start, value: cst.value };
      _visit(Object.freeze([]), cst, visitor);
    }
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    visit.itemAtPath = (cst, path) => {
      let item = cst;
      for (const [field, index] of path) {
        const tok = item?.[field];
        if (tok && "items" in tok) {
          item = tok.items[index];
        } else
          return void 0;
      }
      return item;
    };
    visit.parentCollection = (cst, path) => {
      const parent = visit.itemAtPath(cst, path.slice(0, -1));
      const field = path[path.length - 1][0];
      const coll = parent?.[field];
      if (coll && "items" in coll)
        return coll;
      throw new Error("Parent collection not found");
    };
    function _visit(path, item, visitor) {
      let ctrl = visitor(item, path);
      if (typeof ctrl === "symbol")
        return ctrl;
      for (const field of ["key", "value"]) {
        const token = item[field];
        if (token && "items" in token) {
          for (let i = 0; i < token.items.length; ++i) {
            const ci = _visit(Object.freeze(path.concat([[field, i]])), token.items[i], visitor);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              token.items.splice(i, 1);
              i -= 1;
            }
          }
          if (typeof ctrl === "function" && field === "key")
            ctrl = ctrl(item, path);
        }
      }
      return typeof ctrl === "function" ? ctrl(item, path) : ctrl;
    }
    exports.visit = visit;
  }
});

// node_modules/yaml/dist/parse/cst.js
var require_cst = __commonJS({
  "node_modules/yaml/dist/parse/cst.js"(exports) {
    "use strict";
    var cstScalar = require_cst_scalar();
    var cstStringify = require_cst_stringify();
    var cstVisit = require_cst_visit();
    var BOM = "\uFEFF";
    var DOCUMENT = "";
    var FLOW_END = "";
    var SCALAR = "";
    var isCollection = (token) => !!token && "items" in token;
    var isScalar = (token) => !!token && (token.type === "scalar" || token.type === "single-quoted-scalar" || token.type === "double-quoted-scalar" || token.type === "block-scalar");
    function prettyToken(token) {
      switch (token) {
        case BOM:
          return "<BOM>";
        case DOCUMENT:
          return "<DOC>";
        case FLOW_END:
          return "<FLOW_END>";
        case SCALAR:
          return "<SCALAR>";
        default:
          return JSON.stringify(token);
      }
    }
    function tokenType(source) {
      switch (source) {
        case BOM:
          return "byte-order-mark";
        case DOCUMENT:
          return "doc-mode";
        case FLOW_END:
          return "flow-error-end";
        case SCALAR:
          return "scalar";
        case "---":
          return "doc-start";
        case "...":
          return "doc-end";
        case "":
        case "\n":
        case "\r\n":
          return "newline";
        case "-":
          return "seq-item-ind";
        case "?":
          return "explicit-key-ind";
        case ":":
          return "map-value-ind";
        case "{":
          return "flow-map-start";
        case "}":
          return "flow-map-end";
        case "[":
          return "flow-seq-start";
        case "]":
          return "flow-seq-end";
        case ",":
          return "comma";
      }
      switch (source[0]) {
        case " ":
        case "	":
          return "space";
        case "#":
          return "comment";
        case "%":
          return "directive-line";
        case "*":
          return "alias";
        case "&":
          return "anchor";
        case "!":
          return "tag";
        case "'":
          return "single-quoted-scalar";
        case '"':
          return "double-quoted-scalar";
        case "|":
        case ">":
          return "block-scalar-header";
      }
      return null;
    }
    exports.createScalarToken = cstScalar.createScalarToken;
    exports.resolveAsScalar = cstScalar.resolveAsScalar;
    exports.setScalarValue = cstScalar.setScalarValue;
    exports.stringify = cstStringify.stringify;
    exports.visit = cstVisit.visit;
    exports.BOM = BOM;
    exports.DOCUMENT = DOCUMENT;
    exports.FLOW_END = FLOW_END;
    exports.SCALAR = SCALAR;
    exports.isCollection = isCollection;
    exports.isScalar = isScalar;
    exports.prettyToken = prettyToken;
    exports.tokenType = tokenType;
  }
});

// node_modules/yaml/dist/parse/lexer.js
var require_lexer = __commonJS({
  "node_modules/yaml/dist/parse/lexer.js"(exports) {
    "use strict";
    var cst = require_cst();
    function isEmpty(ch) {
      switch (ch) {
        case void 0:
        case " ":
        case "\n":
        case "\r":
        case "	":
          return true;
        default:
          return false;
      }
    }
    var hexDigits = new Set("0123456789ABCDEFabcdef");
    var tagChars = new Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-#;/?:@&=+$_.!~*'()");
    var flowIndicatorChars = new Set(",[]{}");
    var invalidAnchorChars = new Set(" ,[]{}\n\r	");
    var isNotAnchorChar = (ch) => !ch || invalidAnchorChars.has(ch);
    var Lexer = class {
      constructor() {
        this.atEnd = false;
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        this.buffer = "";
        this.flowKey = false;
        this.flowLevel = 0;
        this.indentNext = 0;
        this.indentValue = 0;
        this.lineEndPos = null;
        this.next = null;
        this.pos = 0;
      }
      /**
       * Generate YAML tokens from the `source` string. If `incomplete`,
       * a part of the last line may be left as a buffer for the next call.
       *
       * @returns A generator of lexical tokens
       */
      *lex(source, incomplete = false) {
        if (source) {
          if (typeof source !== "string")
            throw TypeError("source is not a string");
          this.buffer = this.buffer ? this.buffer + source : source;
          this.lineEndPos = null;
        }
        this.atEnd = !incomplete;
        let next = this.next ?? "stream";
        while (next && (incomplete || this.hasChars(1)))
          next = yield* this.parseNext(next);
      }
      atLineEnd() {
        let i = this.pos;
        let ch = this.buffer[i];
        while (ch === " " || ch === "	")
          ch = this.buffer[++i];
        if (!ch || ch === "#" || ch === "\n")
          return true;
        if (ch === "\r")
          return this.buffer[i + 1] === "\n";
        return false;
      }
      charAt(n) {
        return this.buffer[this.pos + n];
      }
      continueScalar(offset) {
        let ch = this.buffer[offset];
        if (this.indentNext > 0) {
          let indent = 0;
          while (ch === " ")
            ch = this.buffer[++indent + offset];
          if (ch === "\r") {
            const next = this.buffer[indent + offset + 1];
            if (next === "\n" || !next && !this.atEnd)
              return offset + indent + 1;
          }
          return ch === "\n" || indent >= this.indentNext || !ch && !this.atEnd ? offset + indent : -1;
        }
        if (ch === "-" || ch === ".") {
          const dt = this.buffer.substr(offset, 3);
          if ((dt === "---" || dt === "...") && isEmpty(this.buffer[offset + 3]))
            return -1;
        }
        return offset;
      }
      getLine() {
        let end = this.lineEndPos;
        if (typeof end !== "number" || end !== -1 && end < this.pos) {
          end = this.buffer.indexOf("\n", this.pos);
          this.lineEndPos = end;
        }
        if (end === -1)
          return this.atEnd ? this.buffer.substring(this.pos) : null;
        if (this.buffer[end - 1] === "\r")
          end -= 1;
        return this.buffer.substring(this.pos, end);
      }
      hasChars(n) {
        return this.pos + n <= this.buffer.length;
      }
      setNext(state) {
        this.buffer = this.buffer.substring(this.pos);
        this.pos = 0;
        this.lineEndPos = null;
        this.next = state;
        return null;
      }
      peek(n) {
        return this.buffer.substr(this.pos, n);
      }
      *parseNext(next) {
        switch (next) {
          case "stream":
            return yield* this.parseStream();
          case "line-start":
            return yield* this.parseLineStart();
          case "block-start":
            return yield* this.parseBlockStart();
          case "doc":
            return yield* this.parseDocument();
          case "flow":
            return yield* this.parseFlowCollection();
          case "quoted-scalar":
            return yield* this.parseQuotedScalar();
          case "block-scalar":
            return yield* this.parseBlockScalar();
          case "plain-scalar":
            return yield* this.parsePlainScalar();
        }
      }
      *parseStream() {
        let line = this.getLine();
        if (line === null)
          return this.setNext("stream");
        if (line[0] === cst.BOM) {
          yield* this.pushCount(1);
          line = line.substring(1);
        }
        if (line[0] === "%") {
          let dirEnd = line.length;
          let cs = line.indexOf("#");
          while (cs !== -1) {
            const ch = line[cs - 1];
            if (ch === " " || ch === "	") {
              dirEnd = cs - 1;
              break;
            } else {
              cs = line.indexOf("#", cs + 1);
            }
          }
          while (true) {
            const ch = line[dirEnd - 1];
            if (ch === " " || ch === "	")
              dirEnd -= 1;
            else
              break;
          }
          const n = (yield* this.pushCount(dirEnd)) + (yield* this.pushSpaces(true));
          yield* this.pushCount(line.length - n);
          this.pushNewline();
          return "stream";
        }
        if (this.atLineEnd()) {
          const sp = yield* this.pushSpaces(true);
          yield* this.pushCount(line.length - sp);
          yield* this.pushNewline();
          return "stream";
        }
        yield cst.DOCUMENT;
        return yield* this.parseLineStart();
      }
      *parseLineStart() {
        const ch = this.charAt(0);
        if (!ch && !this.atEnd)
          return this.setNext("line-start");
        if (ch === "-" || ch === ".") {
          if (!this.atEnd && !this.hasChars(4))
            return this.setNext("line-start");
          const s = this.peek(3);
          if ((s === "---" || s === "...") && isEmpty(this.charAt(3))) {
            yield* this.pushCount(3);
            this.indentValue = 0;
            this.indentNext = 0;
            return s === "---" ? "doc" : "stream";
          }
        }
        this.indentValue = yield* this.pushSpaces(false);
        if (this.indentNext > this.indentValue && !isEmpty(this.charAt(1)))
          this.indentNext = this.indentValue;
        return yield* this.parseBlockStart();
      }
      *parseBlockStart() {
        const [ch0, ch1] = this.peek(2);
        if (!ch1 && !this.atEnd)
          return this.setNext("block-start");
        if ((ch0 === "-" || ch0 === "?" || ch0 === ":") && isEmpty(ch1)) {
          const n = (yield* this.pushCount(1)) + (yield* this.pushSpaces(true));
          this.indentNext = this.indentValue + 1;
          this.indentValue += n;
          return "block-start";
        }
        return "doc";
      }
      *parseDocument() {
        yield* this.pushSpaces(true);
        const line = this.getLine();
        if (line === null)
          return this.setNext("doc");
        let n = yield* this.pushIndicators();
        switch (line[n]) {
          case "#":
            yield* this.pushCount(line.length - n);
          // fallthrough
          case void 0:
            yield* this.pushNewline();
            return yield* this.parseLineStart();
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel = 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            return "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "doc";
          case '"':
          case "'":
            return yield* this.parseQuotedScalar();
          case "|":
          case ">":
            n += yield* this.parseBlockScalarHeader();
            n += yield* this.pushSpaces(true);
            yield* this.pushCount(line.length - n);
            yield* this.pushNewline();
            return yield* this.parseBlockScalar();
          default:
            return yield* this.parsePlainScalar();
        }
      }
      *parseFlowCollection() {
        let nl, sp;
        let indent = -1;
        do {
          nl = yield* this.pushNewline();
          if (nl > 0) {
            sp = yield* this.pushSpaces(false);
            this.indentValue = indent = sp;
          } else {
            sp = 0;
          }
          sp += yield* this.pushSpaces(true);
        } while (nl + sp > 0);
        const line = this.getLine();
        if (line === null)
          return this.setNext("flow");
        if (indent !== -1 && indent < this.indentNext && line[0] !== "#" || indent === 0 && (line.startsWith("---") || line.startsWith("...")) && isEmpty(line[3])) {
          const atFlowEndMarker = indent === this.indentNext - 1 && this.flowLevel === 1 && (line[0] === "]" || line[0] === "}");
          if (!atFlowEndMarker) {
            this.flowLevel = 0;
            yield cst.FLOW_END;
            return yield* this.parseLineStart();
          }
        }
        let n = 0;
        while (line[n] === ",") {
          n += yield* this.pushCount(1);
          n += yield* this.pushSpaces(true);
          this.flowKey = false;
        }
        n += yield* this.pushIndicators();
        switch (line[n]) {
          case void 0:
            return "flow";
          case "#":
            yield* this.pushCount(line.length - n);
            return "flow";
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel += 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            this.flowKey = true;
            this.flowLevel -= 1;
            return this.flowLevel ? "flow" : "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "flow";
          case '"':
          case "'":
            this.flowKey = true;
            return yield* this.parseQuotedScalar();
          case ":": {
            const next = this.charAt(1);
            if (this.flowKey || isEmpty(next) || next === ",") {
              this.flowKey = false;
              yield* this.pushCount(1);
              yield* this.pushSpaces(true);
              return "flow";
            }
          }
          // fallthrough
          default:
            this.flowKey = false;
            return yield* this.parsePlainScalar();
        }
      }
      *parseQuotedScalar() {
        const quote = this.charAt(0);
        let end = this.buffer.indexOf(quote, this.pos + 1);
        if (quote === "'") {
          while (end !== -1 && this.buffer[end + 1] === "'")
            end = this.buffer.indexOf("'", end + 2);
        } else {
          while (end !== -1) {
            let n = 0;
            while (this.buffer[end - 1 - n] === "\\")
              n += 1;
            if (n % 2 === 0)
              break;
            end = this.buffer.indexOf('"', end + 1);
          }
        }
        const qb = this.buffer.substring(0, end);
        let nl = qb.indexOf("\n", this.pos);
        if (nl !== -1) {
          while (nl !== -1) {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = qb.indexOf("\n", cs);
          }
          if (nl !== -1) {
            end = nl - (qb[nl - 1] === "\r" ? 2 : 1);
          }
        }
        if (end === -1) {
          if (!this.atEnd)
            return this.setNext("quoted-scalar");
          end = this.buffer.length;
        }
        yield* this.pushToIndex(end + 1, false);
        return this.flowLevel ? "flow" : "doc";
      }
      *parseBlockScalarHeader() {
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        let i = this.pos;
        while (true) {
          const ch = this.buffer[++i];
          if (ch === "+")
            this.blockScalarKeep = true;
          else if (ch > "0" && ch <= "9")
            this.blockScalarIndent = Number(ch) - 1;
          else if (ch !== "-")
            break;
        }
        return yield* this.pushUntil((ch) => isEmpty(ch) || ch === "#");
      }
      *parseBlockScalar() {
        let nl = this.pos - 1;
        let indent = 0;
        let ch;
        loop: for (let i2 = this.pos; ch = this.buffer[i2]; ++i2) {
          switch (ch) {
            case " ":
              indent += 1;
              break;
            case "\n":
              nl = i2;
              indent = 0;
              break;
            case "\r": {
              const next = this.buffer[i2 + 1];
              if (!next && !this.atEnd)
                return this.setNext("block-scalar");
              if (next === "\n")
                break;
            }
            // fallthrough
            default:
              break loop;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("block-scalar");
        if (indent >= this.indentNext) {
          if (this.blockScalarIndent === -1)
            this.indentNext = indent;
          else {
            this.indentNext = this.blockScalarIndent + (this.indentNext === 0 ? 1 : this.indentNext);
          }
          do {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = this.buffer.indexOf("\n", cs);
          } while (nl !== -1);
          if (nl === -1) {
            if (!this.atEnd)
              return this.setNext("block-scalar");
            nl = this.buffer.length;
          }
        }
        let i = nl + 1;
        ch = this.buffer[i];
        while (ch === " ")
          ch = this.buffer[++i];
        if (ch === "	") {
          while (ch === "	" || ch === " " || ch === "\r" || ch === "\n")
            ch = this.buffer[++i];
          nl = i - 1;
        } else if (!this.blockScalarKeep) {
          do {
            let i2 = nl - 1;
            let ch2 = this.buffer[i2];
            if (ch2 === "\r")
              ch2 = this.buffer[--i2];
            const lastChar = i2;
            while (ch2 === " ")
              ch2 = this.buffer[--i2];
            if (ch2 === "\n" && i2 >= this.pos && i2 + 1 + indent > lastChar)
              nl = i2;
            else
              break;
          } while (true);
        }
        yield cst.SCALAR;
        yield* this.pushToIndex(nl + 1, true);
        return yield* this.parseLineStart();
      }
      *parsePlainScalar() {
        const inFlow = this.flowLevel > 0;
        let end = this.pos - 1;
        let i = this.pos - 1;
        let ch;
        while (ch = this.buffer[++i]) {
          if (ch === ":") {
            const next = this.buffer[i + 1];
            if (isEmpty(next) || inFlow && flowIndicatorChars.has(next))
              break;
            end = i;
          } else if (isEmpty(ch)) {
            let next = this.buffer[i + 1];
            if (ch === "\r") {
              if (next === "\n") {
                i += 1;
                ch = "\n";
                next = this.buffer[i + 1];
              } else
                end = i;
            }
            if (next === "#" || inFlow && flowIndicatorChars.has(next))
              break;
            if (ch === "\n") {
              const cs = this.continueScalar(i + 1);
              if (cs === -1)
                break;
              i = Math.max(i, cs - 2);
            }
          } else {
            if (inFlow && flowIndicatorChars.has(ch))
              break;
            end = i;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("plain-scalar");
        yield cst.SCALAR;
        yield* this.pushToIndex(end + 1, true);
        return inFlow ? "flow" : "doc";
      }
      *pushCount(n) {
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos += n;
          return n;
        }
        return 0;
      }
      *pushToIndex(i, allowEmpty) {
        const s = this.buffer.slice(this.pos, i);
        if (s) {
          yield s;
          this.pos += s.length;
          return s.length;
        } else if (allowEmpty)
          yield "";
        return 0;
      }
      *pushIndicators() {
        let n = 0;
        loop: while (true) {
          switch (this.charAt(0)) {
            case "!":
              n += yield* this.pushTag();
              n += yield* this.pushSpaces(true);
              continue loop;
            case "&":
              n += yield* this.pushUntil(isNotAnchorChar);
              n += yield* this.pushSpaces(true);
              continue loop;
            case "-":
            // this is an error
            case "?":
            // this is an error outside flow collections
            case ":": {
              const inFlow = this.flowLevel > 0;
              const ch1 = this.charAt(1);
              if (isEmpty(ch1) || inFlow && flowIndicatorChars.has(ch1)) {
                if (!inFlow)
                  this.indentNext = this.indentValue + 1;
                else if (this.flowKey)
                  this.flowKey = false;
                n += yield* this.pushCount(1);
                n += yield* this.pushSpaces(true);
                continue loop;
              }
            }
          }
          break loop;
        }
        return n;
      }
      *pushTag() {
        if (this.charAt(1) === "<") {
          let i = this.pos + 2;
          let ch = this.buffer[i];
          while (!isEmpty(ch) && ch !== ">")
            ch = this.buffer[++i];
          return yield* this.pushToIndex(ch === ">" ? i + 1 : i, false);
        } else {
          let i = this.pos + 1;
          let ch = this.buffer[i];
          while (ch) {
            if (tagChars.has(ch))
              ch = this.buffer[++i];
            else if (ch === "%" && hexDigits.has(this.buffer[i + 1]) && hexDigits.has(this.buffer[i + 2])) {
              ch = this.buffer[i += 3];
            } else
              break;
          }
          return yield* this.pushToIndex(i, false);
        }
      }
      *pushNewline() {
        const ch = this.buffer[this.pos];
        if (ch === "\n")
          return yield* this.pushCount(1);
        else if (ch === "\r" && this.charAt(1) === "\n")
          return yield* this.pushCount(2);
        else
          return 0;
      }
      *pushSpaces(allowTabs) {
        let i = this.pos - 1;
        let ch;
        do {
          ch = this.buffer[++i];
        } while (ch === " " || allowTabs && ch === "	");
        const n = i - this.pos;
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos = i;
        }
        return n;
      }
      *pushUntil(test) {
        let i = this.pos;
        let ch = this.buffer[i];
        while (!test(ch))
          ch = this.buffer[++i];
        return yield* this.pushToIndex(i, false);
      }
    };
    exports.Lexer = Lexer;
  }
});

// node_modules/yaml/dist/parse/line-counter.js
var require_line_counter = __commonJS({
  "node_modules/yaml/dist/parse/line-counter.js"(exports) {
    "use strict";
    var LineCounter = class {
      constructor() {
        this.lineStarts = [];
        this.addNewLine = (offset) => this.lineStarts.push(offset);
        this.linePos = (offset) => {
          let low = 0;
          let high = this.lineStarts.length;
          while (low < high) {
            const mid = low + high >> 1;
            if (this.lineStarts[mid] < offset)
              low = mid + 1;
            else
              high = mid;
          }
          if (this.lineStarts[low] === offset)
            return { line: low + 1, col: 1 };
          if (low === 0)
            return { line: 0, col: offset };
          const start = this.lineStarts[low - 1];
          return { line: low, col: offset - start + 1 };
        };
      }
    };
    exports.LineCounter = LineCounter;
  }
});

// node_modules/yaml/dist/parse/parser.js
var require_parser = __commonJS({
  "node_modules/yaml/dist/parse/parser.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var cst = require_cst();
    var lexer = require_lexer();
    function includesToken(list, type) {
      for (let i = 0; i < list.length; ++i)
        if (list[i].type === type)
          return true;
      return false;
    }
    function findNonEmptyIndex(list) {
      for (let i = 0; i < list.length; ++i) {
        switch (list[i].type) {
          case "space":
          case "comment":
          case "newline":
            break;
          default:
            return i;
        }
      }
      return -1;
    }
    function isFlowToken(token) {
      switch (token?.type) {
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "flow-collection":
          return true;
        default:
          return false;
      }
    }
    function getPrevProps(parent) {
      switch (parent.type) {
        case "document":
          return parent.start;
        case "block-map": {
          const it = parent.items[parent.items.length - 1];
          return it.sep ?? it.start;
        }
        case "block-seq":
          return parent.items[parent.items.length - 1].start;
        /* istanbul ignore next should not happen */
        default:
          return [];
      }
    }
    function getFirstKeyStartProps(prev) {
      if (prev.length === 0)
        return [];
      let i = prev.length;
      loop: while (--i >= 0) {
        switch (prev[i].type) {
          case "doc-start":
          case "explicit-key-ind":
          case "map-value-ind":
          case "seq-item-ind":
          case "newline":
            break loop;
        }
      }
      while (prev[++i]?.type === "space") {
      }
      return prev.splice(i, prev.length);
    }
    function arrayPushArray(target, source) {
      if (source.length < 1e5)
        Array.prototype.push.apply(target, source);
      else
        for (let i = 0; i < source.length; ++i)
          target.push(source[i]);
    }
    function fixFlowSeqItems(fc) {
      if (fc.start.type === "flow-seq-start") {
        for (const it of fc.items) {
          if (it.sep && !it.value && !includesToken(it.start, "explicit-key-ind") && !includesToken(it.sep, "map-value-ind")) {
            if (it.key)
              it.value = it.key;
            delete it.key;
            if (isFlowToken(it.value)) {
              if (it.value.end)
                arrayPushArray(it.value.end, it.sep);
              else
                it.value.end = it.sep;
            } else
              arrayPushArray(it.start, it.sep);
            delete it.sep;
          }
        }
      }
    }
    var Parser = class {
      /**
       * @param onNewLine - If defined, called separately with the start position of
       *   each new line (in `parse()`, including the start of input).
       */
      constructor(onNewLine) {
        this.atNewLine = true;
        this.atScalar = false;
        this.indent = 0;
        this.offset = 0;
        this.onKeyLine = false;
        this.stack = [];
        this.source = "";
        this.type = "";
        this.lexer = new lexer.Lexer();
        this.onNewLine = onNewLine;
      }
      /**
       * Parse `source` as a YAML stream.
       * If `incomplete`, a part of the last line may be left as a buffer for the next call.
       *
       * Errors are not thrown, but yielded as `{ type: 'error', message }` tokens.
       *
       * @returns A generator of tokens representing each directive, document, and other structure.
       */
      *parse(source, incomplete = false) {
        if (this.onNewLine && this.offset === 0)
          this.onNewLine(0);
        for (const lexeme of this.lexer.lex(source, incomplete))
          yield* this.next(lexeme);
        if (!incomplete)
          yield* this.end();
      }
      /**
       * Advance the parser by the `source` of one lexical token.
       */
      *next(source) {
        this.source = source;
        if (node_process.env.LOG_TOKENS)
          console.log("|", cst.prettyToken(source));
        if (this.atScalar) {
          this.atScalar = false;
          yield* this.step();
          this.offset += source.length;
          return;
        }
        const type = cst.tokenType(source);
        if (!type) {
          const message = `Not a YAML token: ${source}`;
          yield* this.pop({ type: "error", offset: this.offset, message, source });
          this.offset += source.length;
        } else if (type === "scalar") {
          this.atNewLine = false;
          this.atScalar = true;
          this.type = "scalar";
        } else {
          this.type = type;
          yield* this.step();
          switch (type) {
            case "newline":
              this.atNewLine = true;
              this.indent = 0;
              if (this.onNewLine)
                this.onNewLine(this.offset + source.length);
              break;
            case "space":
              if (this.atNewLine && source[0] === " ")
                this.indent += source.length;
              break;
            case "explicit-key-ind":
            case "map-value-ind":
            case "seq-item-ind":
              if (this.atNewLine)
                this.indent += source.length;
              break;
            case "doc-mode":
            case "flow-error-end":
              return;
            default:
              this.atNewLine = false;
          }
          this.offset += source.length;
        }
      }
      /** Call at end of input to push out any remaining constructions */
      *end() {
        while (this.stack.length > 0)
          yield* this.pop();
      }
      get sourceToken() {
        const st = {
          type: this.type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
        return st;
      }
      *step() {
        const top = this.peek(1);
        if (this.type === "doc-end" && top?.type !== "doc-end") {
          while (this.stack.length > 0)
            yield* this.pop();
          this.stack.push({
            type: "doc-end",
            offset: this.offset,
            source: this.source
          });
          return;
        }
        if (!top)
          return yield* this.stream();
        switch (top.type) {
          case "document":
            return yield* this.document(top);
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return yield* this.scalar(top);
          case "block-scalar":
            return yield* this.blockScalar(top);
          case "block-map":
            return yield* this.blockMap(top);
          case "block-seq":
            return yield* this.blockSequence(top);
          case "flow-collection":
            return yield* this.flowCollection(top);
          case "doc-end":
            return yield* this.documentEnd(top);
        }
        yield* this.pop();
      }
      peek(n) {
        return this.stack[this.stack.length - n];
      }
      *pop(error) {
        const token = error ?? this.stack.pop();
        if (!token) {
          const message = "Tried to pop an empty stack";
          yield { type: "error", offset: this.offset, source: "", message };
        } else if (this.stack.length === 0) {
          yield token;
        } else {
          const top = this.peek(1);
          if (token.type === "block-scalar") {
            token.indent = "indent" in top ? top.indent : 0;
          } else if (token.type === "flow-collection" && top.type === "document") {
            token.indent = 0;
          }
          if (token.type === "flow-collection")
            fixFlowSeqItems(token);
          switch (top.type) {
            case "document":
              top.value = token;
              break;
            case "block-scalar":
              top.props.push(token);
              break;
            case "block-map": {
              const it = top.items[top.items.length - 1];
              if (it.value) {
                top.items.push({ start: [], key: token, sep: [] });
                this.onKeyLine = true;
                return;
              } else if (it.sep) {
                it.value = token;
              } else {
                Object.assign(it, { key: token, sep: [] });
                this.onKeyLine = !it.explicitKey;
                return;
              }
              break;
            }
            case "block-seq": {
              const it = top.items[top.items.length - 1];
              if (it.value)
                top.items.push({ start: [], value: token });
              else
                it.value = token;
              break;
            }
            case "flow-collection": {
              const it = top.items[top.items.length - 1];
              if (!it || it.value)
                top.items.push({ start: [], key: token, sep: [] });
              else if (it.sep)
                it.value = token;
              else
                Object.assign(it, { key: token, sep: [] });
              return;
            }
            /* istanbul ignore next should not happen */
            default:
              yield* this.pop();
              yield* this.pop(token);
          }
          if ((top.type === "document" || top.type === "block-map" || top.type === "block-seq") && (token.type === "block-map" || token.type === "block-seq")) {
            const last = token.items[token.items.length - 1];
            if (last && !last.sep && !last.value && last.start.length > 0 && findNonEmptyIndex(last.start) === -1 && (token.indent === 0 || last.start.every((st) => st.type !== "comment" || st.indent < token.indent))) {
              if (top.type === "document")
                top.end = last.start;
              else
                top.items.push({ start: last.start });
              token.items.splice(-1, 1);
            }
          }
        }
      }
      *stream() {
        switch (this.type) {
          case "directive-line":
            yield { type: "directive", offset: this.offset, source: this.source };
            return;
          case "byte-order-mark":
          case "space":
          case "comment":
          case "newline":
            yield this.sourceToken;
            return;
          case "doc-mode":
          case "doc-start": {
            const doc = {
              type: "document",
              offset: this.offset,
              start: []
            };
            if (this.type === "doc-start")
              doc.start.push(this.sourceToken);
            this.stack.push(doc);
            return;
          }
        }
        yield {
          type: "error",
          offset: this.offset,
          message: `Unexpected ${this.type} token in YAML stream`,
          source: this.source
        };
      }
      *document(doc) {
        if (doc.value)
          return yield* this.lineEnd(doc);
        switch (this.type) {
          case "doc-start": {
            if (findNonEmptyIndex(doc.start) !== -1) {
              yield* this.pop();
              yield* this.step();
            } else
              doc.start.push(this.sourceToken);
            return;
          }
          case "anchor":
          case "tag":
          case "space":
          case "comment":
          case "newline":
            doc.start.push(this.sourceToken);
            return;
        }
        const bv = this.startBlockValue(doc);
        if (bv)
          this.stack.push(bv);
        else {
          yield {
            type: "error",
            offset: this.offset,
            message: `Unexpected ${this.type} token in YAML document`,
            source: this.source
          };
        }
      }
      *scalar(scalar) {
        if (this.type === "map-value-ind") {
          const prev = getPrevProps(this.peek(2));
          const start = getFirstKeyStartProps(prev);
          let sep;
          if (scalar.end) {
            sep = scalar.end;
            sep.push(this.sourceToken);
            delete scalar.end;
          } else
            sep = [this.sourceToken];
          const map = {
            type: "block-map",
            offset: scalar.offset,
            indent: scalar.indent,
            items: [{ start, key: scalar, sep }]
          };
          this.onKeyLine = true;
          this.stack[this.stack.length - 1] = map;
        } else
          yield* this.lineEnd(scalar);
      }
      *blockScalar(scalar) {
        switch (this.type) {
          case "space":
          case "comment":
          case "newline":
            scalar.props.push(this.sourceToken);
            return;
          case "scalar":
            scalar.source = this.source;
            this.atNewLine = true;
            this.indent = 0;
            if (this.onNewLine) {
              let nl = this.source.indexOf("\n") + 1;
              while (nl !== 0) {
                this.onNewLine(this.offset + nl);
                nl = this.source.indexOf("\n", nl) + 1;
              }
            }
            yield* this.pop();
            break;
          /* istanbul ignore next should not happen */
          default:
            yield* this.pop();
            yield* this.step();
        }
      }
      *blockMap(map) {
        const it = map.items[map.items.length - 1];
        switch (this.type) {
          case "newline":
            this.onKeyLine = false;
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              it.start.push(this.sourceToken);
            }
            return;
          case "space":
          case "comment":
            if (it.value) {
              map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              if (this.atIndentedComment(it.start, map.indent)) {
                const prev = map.items[map.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  map.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
        }
        if (this.indent >= map.indent) {
          const atMapIndent = !this.onKeyLine && this.indent === map.indent;
          const atNextItem = atMapIndent && (it.sep || it.explicitKey) && this.type !== "seq-item-ind";
          let start = [];
          if (atNextItem && it.sep && !it.value) {
            const nl = [];
            for (let i = 0; i < it.sep.length; ++i) {
              const st = it.sep[i];
              switch (st.type) {
                case "newline":
                  nl.push(i);
                  break;
                case "space":
                  break;
                case "comment":
                  if (st.indent > map.indent)
                    nl.length = 0;
                  break;
                default:
                  nl.length = 0;
              }
            }
            if (nl.length >= 2)
              start = it.sep.splice(nl[1]);
          }
          switch (this.type) {
            case "anchor":
            case "tag":
              if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start });
                this.onKeyLine = true;
              } else if (it.sep) {
                it.sep.push(this.sourceToken);
              } else {
                it.start.push(this.sourceToken);
              }
              return;
            case "explicit-key-ind":
              if (!it.sep && !it.explicitKey) {
                it.start.push(this.sourceToken);
                it.explicitKey = true;
              } else if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start, explicitKey: true });
              } else {
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start: [this.sourceToken], explicitKey: true }]
                });
              }
              this.onKeyLine = true;
              return;
            case "map-value-ind":
              if (it.explicitKey) {
                if (!it.sep) {
                  if (includesToken(it.start, "newline")) {
                    Object.assign(it, { key: null, sep: [this.sourceToken] });
                  } else {
                    const start2 = getFirstKeyStartProps(it.start);
                    this.stack.push({
                      type: "block-map",
                      offset: this.offset,
                      indent: this.indent,
                      items: [{ start: start2, key: null, sep: [this.sourceToken] }]
                    });
                  }
                } else if (it.value) {
                  map.items.push({ start: [], key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start, key: null, sep: [this.sourceToken] }]
                  });
                } else if (isFlowToken(it.key) && !includesToken(it.sep, "newline")) {
                  const start2 = getFirstKeyStartProps(it.start);
                  const key = it.key;
                  const sep = it.sep;
                  sep.push(this.sourceToken);
                  delete it.key;
                  delete it.sep;
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: start2, key, sep }]
                  });
                } else if (start.length > 0) {
                  it.sep = it.sep.concat(start, this.sourceToken);
                } else {
                  it.sep.push(this.sourceToken);
                }
              } else {
                if (!it.sep) {
                  Object.assign(it, { key: null, sep: [this.sourceToken] });
                } else if (it.value || atNextItem) {
                  map.items.push({ start, key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: [], key: null, sep: [this.sourceToken] }]
                  });
                } else {
                  it.sep.push(this.sourceToken);
                }
              }
              this.onKeyLine = true;
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (atNextItem || it.value) {
                map.items.push({ start, key: fs, sep: [] });
                this.onKeyLine = true;
              } else if (it.sep) {
                this.stack.push(fs);
              } else {
                Object.assign(it, { key: fs, sep: [] });
                this.onKeyLine = true;
              }
              return;
            }
            default: {
              const bv = this.startBlockValue(map);
              if (bv) {
                if (bv.type === "block-seq") {
                  if (!it.explicitKey && it.sep && !includesToken(it.sep, "newline")) {
                    yield* this.pop({
                      type: "error",
                      offset: this.offset,
                      message: "Unexpected block-seq-ind on same line with key",
                      source: this.source
                    });
                    return;
                  }
                } else if (atMapIndent) {
                  map.items.push({ start });
                }
                this.stack.push(bv);
                return;
              }
            }
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *blockSequence(seq) {
        const it = seq.items[seq.items.length - 1];
        switch (this.type) {
          case "newline":
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                seq.items.push({ start: [this.sourceToken] });
            } else
              it.start.push(this.sourceToken);
            return;
          case "space":
          case "comment":
            if (it.value)
              seq.items.push({ start: [this.sourceToken] });
            else {
              if (this.atIndentedComment(it.start, seq.indent)) {
                const prev = seq.items[seq.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  seq.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
          case "anchor":
          case "tag":
            if (it.value || this.indent <= seq.indent)
              break;
            it.start.push(this.sourceToken);
            return;
          case "seq-item-ind":
            if (this.indent !== seq.indent)
              break;
            if (it.value || includesToken(it.start, "seq-item-ind"))
              seq.items.push({ start: [this.sourceToken] });
            else
              it.start.push(this.sourceToken);
            return;
        }
        if (this.indent > seq.indent) {
          const bv = this.startBlockValue(seq);
          if (bv) {
            this.stack.push(bv);
            return;
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *flowCollection(fc) {
        const it = fc.items[fc.items.length - 1];
        if (this.type === "flow-error-end") {
          let top;
          do {
            yield* this.pop();
            top = this.peek(1);
          } while (top?.type === "flow-collection");
        } else if (fc.end.length === 0) {
          switch (this.type) {
            case "comma":
            case "explicit-key-ind":
              if (!it || it.sep)
                fc.items.push({ start: [this.sourceToken] });
              else
                it.start.push(this.sourceToken);
              return;
            case "map-value-ind":
              if (!it || it.value)
                fc.items.push({ start: [], key: null, sep: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                Object.assign(it, { key: null, sep: [this.sourceToken] });
              return;
            case "space":
            case "comment":
            case "newline":
            case "anchor":
            case "tag":
              if (!it || it.value)
                fc.items.push({ start: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                it.start.push(this.sourceToken);
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (!it || it.value)
                fc.items.push({ start: [], key: fs, sep: [] });
              else if (it.sep)
                this.stack.push(fs);
              else
                Object.assign(it, { key: fs, sep: [] });
              return;
            }
            case "flow-map-end":
            case "flow-seq-end":
              fc.end.push(this.sourceToken);
              return;
          }
          const bv = this.startBlockValue(fc);
          if (bv)
            this.stack.push(bv);
          else {
            yield* this.pop();
            yield* this.step();
          }
        } else {
          const parent = this.peek(2);
          if (parent.type === "block-map" && (this.type === "map-value-ind" && parent.indent === fc.indent || this.type === "newline" && !parent.items[parent.items.length - 1].sep)) {
            yield* this.pop();
            yield* this.step();
          } else if (this.type === "map-value-ind" && parent.type !== "flow-collection") {
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            fixFlowSeqItems(fc);
            const sep = fc.end.splice(1, fc.end.length);
            sep.push(this.sourceToken);
            const map = {
              type: "block-map",
              offset: fc.offset,
              indent: fc.indent,
              items: [{ start, key: fc, sep }]
            };
            this.onKeyLine = true;
            this.stack[this.stack.length - 1] = map;
          } else {
            yield* this.lineEnd(fc);
          }
        }
      }
      flowScalar(type) {
        if (this.onNewLine) {
          let nl = this.source.indexOf("\n") + 1;
          while (nl !== 0) {
            this.onNewLine(this.offset + nl);
            nl = this.source.indexOf("\n", nl) + 1;
          }
        }
        return {
          type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
      }
      startBlockValue(parent) {
        switch (this.type) {
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return this.flowScalar(this.type);
          case "block-scalar-header":
            return {
              type: "block-scalar",
              offset: this.offset,
              indent: this.indent,
              props: [this.sourceToken],
              source: ""
            };
          case "flow-map-start":
          case "flow-seq-start":
            return {
              type: "flow-collection",
              offset: this.offset,
              indent: this.indent,
              start: this.sourceToken,
              items: [],
              end: []
            };
          case "seq-item-ind":
            return {
              type: "block-seq",
              offset: this.offset,
              indent: this.indent,
              items: [{ start: [this.sourceToken] }]
            };
          case "explicit-key-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            start.push(this.sourceToken);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, explicitKey: true }]
            };
          }
          case "map-value-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, key: null, sep: [this.sourceToken] }]
            };
          }
        }
        return null;
      }
      atIndentedComment(start, indent) {
        if (this.type !== "comment")
          return false;
        if (this.indent <= indent)
          return false;
        return start.every((st) => st.type === "newline" || st.type === "space");
      }
      *documentEnd(docEnd) {
        if (this.type !== "doc-mode") {
          if (docEnd.end)
            docEnd.end.push(this.sourceToken);
          else
            docEnd.end = [this.sourceToken];
          if (this.type === "newline")
            yield* this.pop();
        }
      }
      *lineEnd(token) {
        switch (this.type) {
          case "comma":
          case "doc-start":
          case "doc-end":
          case "flow-seq-end":
          case "flow-map-end":
          case "map-value-ind":
            yield* this.pop();
            yield* this.step();
            break;
          case "newline":
            this.onKeyLine = false;
          // fallthrough
          case "space":
          case "comment":
          default:
            if (token.end)
              token.end.push(this.sourceToken);
            else
              token.end = [this.sourceToken];
            if (this.type === "newline")
              yield* this.pop();
        }
      }
    };
    exports.Parser = Parser;
  }
});

// node_modules/yaml/dist/public-api.js
var require_public_api = __commonJS({
  "node_modules/yaml/dist/public-api.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var errors = require_errors();
    var log = require_log();
    var identity2 = require_identity();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    function parseOptions(options) {
      const prettyErrors = options.prettyErrors !== false;
      const lineCounter$1 = options.lineCounter || prettyErrors && new lineCounter.LineCounter() || null;
      return { lineCounter: lineCounter$1, prettyErrors };
    }
    function parseAllDocuments(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      const docs = Array.from(composer$1.compose(parser$1.parse(source)));
      if (prettyErrors && lineCounter2)
        for (const doc of docs) {
          doc.errors.forEach(errors.prettifyError(source, lineCounter2));
          doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
        }
      if (docs.length > 0)
        return docs;
      return Object.assign([], { empty: true }, composer$1.streamInfo());
    }
    function parseDocument(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      let doc = null;
      for (const _doc of composer$1.compose(parser$1.parse(source), true, source.length)) {
        if (!doc)
          doc = _doc;
        else if (doc.options.logLevel !== "silent") {
          doc.errors.push(new errors.YAMLParseError(_doc.range.slice(0, 2), "MULTIPLE_DOCS", "Source contains multiple documents; please use YAML.parseAllDocuments()"));
          break;
        }
      }
      if (prettyErrors && lineCounter2) {
        doc.errors.forEach(errors.prettifyError(source, lineCounter2));
        doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
      }
      return doc;
    }
    function parse(src, reviver, options) {
      let _reviver = void 0;
      if (typeof reviver === "function") {
        _reviver = reviver;
      } else if (options === void 0 && reviver && typeof reviver === "object") {
        options = reviver;
      }
      const doc = parseDocument(src, options);
      if (!doc)
        return null;
      doc.warnings.forEach((warning) => log.warn(doc.options.logLevel, warning));
      if (doc.errors.length > 0) {
        if (doc.options.logLevel !== "silent")
          throw doc.errors[0];
        else
          doc.errors = [];
      }
      return doc.toJS(Object.assign({ reviver: _reviver }, options));
    }
    function stringify(value, replacer, options) {
      let _replacer = null;
      if (typeof replacer === "function" || Array.isArray(replacer)) {
        _replacer = replacer;
      } else if (options === void 0 && replacer) {
        options = replacer;
      }
      if (typeof options === "string")
        options = options.length;
      if (typeof options === "number") {
        const indent = Math.round(options);
        options = indent < 1 ? void 0 : indent > 8 ? { indent: 8 } : { indent };
      }
      if (value === void 0) {
        const { keepUndefined } = options ?? replacer ?? {};
        if (!keepUndefined)
          return void 0;
      }
      if (identity2.isDocument(value) && !_replacer)
        return value.toString(options);
      return new Document.Document(value, _replacer, options).toString(options);
    }
    exports.parse = parse;
    exports.parseAllDocuments = parseAllDocuments;
    exports.parseDocument = parseDocument;
    exports.stringify = stringify;
  }
});

// node_modules/yaml/dist/index.js
var require_dist = __commonJS({
  "node_modules/yaml/dist/index.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var Schema = require_Schema();
    var errors = require_errors();
    var Alias = require_Alias();
    var identity2 = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var cst = require_cst();
    var lexer = require_lexer();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    var publicApi = require_public_api();
    var visit = require_visit();
    exports.Composer = composer.Composer;
    exports.Document = Document.Document;
    exports.Schema = Schema.Schema;
    exports.YAMLError = errors.YAMLError;
    exports.YAMLParseError = errors.YAMLParseError;
    exports.YAMLWarning = errors.YAMLWarning;
    exports.Alias = Alias.Alias;
    exports.isAlias = identity2.isAlias;
    exports.isCollection = identity2.isCollection;
    exports.isDocument = identity2.isDocument;
    exports.isMap = identity2.isMap;
    exports.isNode = identity2.isNode;
    exports.isPair = identity2.isPair;
    exports.isScalar = identity2.isScalar;
    exports.isSeq = identity2.isSeq;
    exports.Pair = Pair.Pair;
    exports.Scalar = Scalar.Scalar;
    exports.YAMLMap = YAMLMap.YAMLMap;
    exports.YAMLSeq = YAMLSeq.YAMLSeq;
    exports.CST = cst;
    exports.Lexer = lexer.Lexer;
    exports.LineCounter = lineCounter.LineCounter;
    exports.Parser = parser.Parser;
    exports.parse = publicApi.parse;
    exports.parseAllDocuments = publicApi.parseAllDocuments;
    exports.parseDocument = publicApi.parseDocument;
    exports.stringify = publicApi.stringify;
    exports.visit = visit.visit;
    exports.visitAsync = visit.visitAsync;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/types/atif.types.js
var require_atif_types = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/types/atif.types.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.ATIF_SCHEMA_VERSION = void 0;
    exports.ATIF_SCHEMA_VERSION = "ATIF-v1.7";
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/types/constants.js
var require_constants = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/types/constants.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.AGENT_TRACE_CONTENT_SHA256_REGEX = exports.AGENT_TRACE_SESSION_ID_REGEX = exports.AGENT_TRACE_ENVIRONMENTS = exports.MAX_AGENT_TRACE_OBJECT_BYTES = exports.AGENT_TRACE_METADATA_OBJECT_FILENAME = exports.AGENT_TRACE_RAW_OBJECT_FILENAME = exports.AGENT_TRACE_ATIF_OBJECT_FILENAME = exports.isAgentTraceAgent = exports.AGENT_TRACE_AGENTS = void 0;
    exports.AGENT_TRACE_AGENTS = [
      "claude-code",
      "devin",
      "pi",
      "opencode",
      "codex",
      "cursor",
      "other"
    ];
    var isAgentTraceAgent = (value) => exports.AGENT_TRACE_AGENTS.includes(value);
    exports.isAgentTraceAgent = isAgentTraceAgent;
    exports.AGENT_TRACE_ATIF_OBJECT_FILENAME = "trajectory.atif.json.gz";
    exports.AGENT_TRACE_RAW_OBJECT_FILENAME = "raw.json.gz";
    exports.AGENT_TRACE_METADATA_OBJECT_FILENAME = "metadata.json";
    exports.MAX_AGENT_TRACE_OBJECT_BYTES = 100 * 1024 * 1024;
    exports.AGENT_TRACE_ENVIRONMENTS = [
      "local",
      "conductor-local",
      "conductor-cloud",
      "claude-code-web",
      "cursor-cloud",
      "devin-cloud",
      "github-actions",
      "ci",
      "imported"
    ];
    exports.AGENT_TRACE_SESSION_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;
    exports.AGENT_TRACE_CONTENT_SHA256_REGEX = /^[a-f0-9]{64}$/;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/types/ingest-api.types.js
var require_ingest_api_types = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/types/ingest-api.types.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/types/raw-envelope.types.js
var require_raw_envelope_types = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/types/raw-envelope.types.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/types/summary.types.js
var require_summary_types = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/types/summary.types.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/atif/step-token-breakdown.js
var require_step_token_breakdown = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/atif/step-token-breakdown.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.getAtifCacheCreationTokens = exports.getAtifStepTokens = void 0;
    var getAtifStepTokens = (metrics) => {
      if (!metrics) {
        return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
      }
      const cacheRead = metrics.cached_tokens ?? 0;
      const cacheWrite = (0, exports.getAtifCacheCreationTokens)(metrics);
      return {
        input: Math.max(0, (metrics.prompt_tokens ?? 0) - cacheRead - cacheWrite),
        output: metrics.completion_tokens ?? 0,
        cacheRead,
        cacheWrite
      };
    };
    exports.getAtifStepTokens = getAtifStepTokens;
    var getAtifCacheCreationTokens = (metrics) => {
      const cacheCreation = metrics.extra?.["cache_creation_input_tokens"];
      return typeof cacheCreation === "number" ? cacheCreation : 0;
    };
    exports.getAtifCacheCreationTokens = getAtifCacheCreationTokens;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/atif/tool-result-duration.js
var require_tool_result_duration = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/atif/tool-result-duration.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.getToolResultDurationMs = exports.ATIF_EXTRA_DURATION_MS = void 0;
    exports.ATIF_EXTRA_DURATION_MS = "duration_ms";
    var getToolResultDurationMs = (result) => {
      const value = result.extra?.[exports.ATIF_EXTRA_DURATION_MS];
      return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
    };
    exports.getToolResultDurationMs = getToolResultDurationMs;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/atif/walk-trajectories.js
var require_walk_trajectories = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/atif/walk-trajectories.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.walkAtifTrajectories = void 0;
    var walkAtifTrajectories = (root) => {
      const result = [];
      const visit = (trajectory, isSubagent) => {
        result.push({ index: result.length, isSubagent, trajectory });
        for (const subagent of trajectory.subagent_trajectories ?? []) {
          visit(subagent, true);
        }
      };
      visit(root, false);
      return result;
    };
    exports.walkAtifTrajectories = walkAtifTrajectories;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/git/branch-names.js
var require_branch_names = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/git/branch-names.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.normaliseBranchName = exports.isDefaultBranchName = exports.DEFAULT_BRANCH_NAMES = void 0;
    exports.DEFAULT_BRANCH_NAMES = /* @__PURE__ */ new Set([
      "main",
      "master",
      "develop",
      "development",
      "dev",
      "trunk",
      "staging",
      "production",
      "prod",
      "release",
      "head"
    ]);
    var isDefaultBranchName = (name) => exports.DEFAULT_BRANCH_NAMES.has(name.toLowerCase());
    exports.isDefaultBranchName = isDefaultBranchName;
    var REF_PREFIX_REGEX = /^(?:refs\/heads\/|refs\/remotes\/[^/]+\/|origin\/)/;
    var INVALID_BRANCH_REGEX = /[\s~^:?*[\\]|\.\.|@\{|^[-/.]|[/.]$|\.lock$/;
    var MAX_BRANCH_NAME_LENGTH = 255;
    var normaliseBranchName = (ref) => {
      const name = ref.trim().replace(/^\+/, "").replace(REF_PREFIX_REGEX, "");
      if (name.length === 0 || name.length > MAX_BRANCH_NAME_LENGTH || INVALID_BRANCH_REGEX.test(name) || (0, exports.isDefaultBranchName)(name)) {
        return null;
      }
      return name;
    };
    exports.normaliseBranchName = normaliseBranchName;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/git/normalize-git-remote-url.js
var require_normalize_git_remote_url = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/git/normalize-git-remote-url.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.normalizeGitRemoteUrl = void 0;
    var normalizeGitRemoteUrl = (url) => {
      const location = parseRemoteLocation(url.trim());
      if (!location) {
        return null;
      }
      const path = location.path.replace(/^\/+|\/+$/g, "").replace(/\.git$/, "");
      if (!location.host || !path) {
        return null;
      }
      return `${location.host.toLowerCase()}/${path}`;
    };
    exports.normalizeGitRemoteUrl = normalizeGitRemoteUrl;
    var SCP_LIKE_REMOTE_REGEX = /^(?:[^@/]+@)?([^:/]{2,}):(?!\/\/)(.+)$/;
    var parseRemoteLocation = (url) => {
      if (!url.includes("://")) {
        const match = SCP_LIKE_REMOTE_REGEX.exec(url);
        return match ? { host: match[1] ?? "", path: match[2] ?? "" } : null;
      }
      try {
        const parsed = new URL(url);
        return { host: parsed.hostname, path: decodeURIComponent(parsed.pathname) };
      } catch {
        return null;
      }
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/git/pull-request-url.js
var require_pull_request_url = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/git/pull-request-url.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parsePullRequestUrl = exports.findPullRequestUrls = void 0;
    var PULL_REQUEST_URL_REGEX = /https?:\/\/([A-Za-z0-9.-]+)(?::\d+)?\/([\w.~-]+(?:\/[\w.~-]+)+?)(?:\/-)?\/(?:pull|merge_requests|pull-requests)\/(\d{1,9})(?!\d)/g;
    var findPullRequestUrls = (text) => {
      const results = [];
      for (const match of text.matchAll(PULL_REQUEST_URL_REGEX)) {
        const [, host, path, number] = match;
        if (host && path && number) {
          results.push({
            repository: `${host}/${path}`.toLowerCase(),
            number: Number(number)
          });
        }
      }
      return results;
    };
    exports.findPullRequestUrls = findPullRequestUrls;
    var parsePullRequestUrl = (url) => (0, exports.findPullRequestUrls)(url)[0] ?? null;
    exports.parsePullRequestUrl = parsePullRequestUrl;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/utils/json-guards.js
var require_json_guards = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/utils/json-guards.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.asArray = exports.asNumber = exports.asNonEmptyString = exports.asString = exports.asRecord = void 0;
    var asRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value) ? value : null;
    exports.asRecord = asRecord;
    var asString = (value) => typeof value === "string" ? value : null;
    exports.asString = asString;
    var asNonEmptyString = (value) => typeof value === "string" && value.length > 0 ? value : null;
    exports.asNonEmptyString = asNonEmptyString;
    var asNumber = (value) => typeof value === "number" && Number.isFinite(value) ? value : null;
    exports.asNumber = asNumber;
    var asArray = (value) => Array.isArray(value) ? value : null;
    exports.asArray = asArray;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/atif/activity-stats.js
var require_activity_stats = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/atif/activity-stats.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.computeActivityStats = void 0;
    var computeActivityStats = (root, allTrajectories) => {
      const userSteps = root.steps.filter((step) => step.source === "user");
      const compactions = userSteps.filter((step) => step.extra?.["is_compact_summary"] === true);
      const prompts = userSteps.filter((step) => step.extra?.["is_compact_summary"] !== true && step.extra?.["origin_kind"] === void 0);
      const toolCallCounts = /* @__PURE__ */ new Map();
      let toolErrorCount = 0;
      for (const step of allTrajectories.flatMap((t) => t.steps)) {
        for (const call of step.tool_calls ?? []) {
          toolCallCounts.set(call.function_name, (toolCallCounts.get(call.function_name) ?? 0) + 1);
        }
        for (const result of step.observation?.results ?? []) {
          if (result.extra?.["is_error"] === true) {
            toolErrorCount++;
          }
        }
      }
      return {
        userPromptCount: prompts.length,
        compactionCount: compactions.length,
        toolCallCount: [...toolCallCounts.values()].reduce((a, b) => a + b, 0),
        toolErrorCount,
        toolCallCounts: [...toolCallCounts.entries()].map(([toolName, count]) => ({ toolName, count })).sort((a, b) => b.count - a.count || a.toolName.localeCompare(b.toolName))
      };
    };
    exports.computeActivityStats = computeActivityStats;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/atif/title-from-prompt.js
var require_title_from_prompt = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/atif/title-from-prompt.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.titleFromPrompt = void 0;
    var MAX_TITLE_CHARS = 200;
    var titleFromPrompt = (prompt) => {
      const firstLine = prompt?.split("\n").map((line) => line.trim()).find((line) => line.length > 0);
      if (!firstLine) {
        return null;
      }
      return firstLine.length > MAX_TITLE_CHARS ? `${firstLine.slice(0, MAX_TITLE_CHARS - 1)}\u2026` : firstLine;
    };
    exports.titleFromPrompt = titleFromPrompt;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/atif/token-totals.js
var require_token_totals = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/atif/token-totals.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.countModels = exports.addTokenTotals = exports.sumStepTokens = void 0;
    var step_token_breakdown_1 = require_step_token_breakdown();
    var ZERO_TOKEN_TOTALS = {
      promptTokens: 0,
      completionTokens: 0,
      cachedTokens: 0,
      cacheCreationTokens: 0
    };
    var sumStepTokens = (steps) => steps.reduce((totals, step) => {
      const metrics = step.metrics;
      if (!metrics) {
        return totals;
      }
      return (0, exports.addTokenTotals)(totals, {
        promptTokens: metrics.prompt_tokens ?? 0,
        completionTokens: metrics.completion_tokens ?? 0,
        cachedTokens: metrics.cached_tokens ?? 0,
        cacheCreationTokens: (0, step_token_breakdown_1.getAtifCacheCreationTokens)(metrics)
      });
    }, ZERO_TOKEN_TOTALS);
    exports.sumStepTokens = sumStepTokens;
    var addTokenTotals = (a, b) => ({
      promptTokens: a.promptTokens + b.promptTokens,
      completionTokens: a.completionTokens + b.completionTokens,
      cachedTokens: a.cachedTokens + b.cachedTokens,
      cacheCreationTokens: a.cacheCreationTokens + b.cacheCreationTokens
    });
    exports.addTokenTotals = addTokenTotals;
    var countModels = (trajectories) => {
      const counts = /* @__PURE__ */ new Map();
      for (const trajectory of trajectories) {
        for (const step of trajectory.steps) {
          if (step.source === "agent" && step.model_name) {
            counts.set(step.model_name, (counts.get(step.model_name) ?? 0) + 1);
          }
        }
      }
      return [...counts.entries()].sort((a, b) => b[1] - a[1]);
    };
    exports.countModels = countModels;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/atif/stats-from-atif.js
var require_stats_from_atif = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/atif/stats-from-atif.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.statsFromAtif = void 0;
    var json_guards_1 = require_json_guards();
    var activity_stats_1 = require_activity_stats();
    var title_from_prompt_1 = require_title_from_prompt();
    var token_totals_1 = require_token_totals();
    var walk_trajectories_1 = require_walk_trajectories();
    var statsFromAtif = (root) => {
      const all = (0, walk_trajectories_1.walkAtifTrajectories)(root).map(({ trajectory }) => trajectory);
      const extra = root.extra ?? {};
      const gitBranch = (0, json_guards_1.asNonEmptyString)(extra["gitBranch"]);
      const timestamps = all.flatMap((trajectory) => trajectory.steps).flatMap(({ timestamp }) => timestamp && !Number.isNaN(Date.parse(timestamp)) ? [new Date(timestamp).toISOString()] : []).sort();
      const models = (0, token_totals_1.countModels)(all).map(([model]) => model);
      const rootModel = (0, json_guards_1.asNonEmptyString)(root.agent.model_name);
      return {
        cwd: (0, json_guards_1.asNonEmptyString)(extra["cwd"]),
        gitBranch,
        gitBranches: gitBranch ? [gitBranch] : [],
        pullRequests: [],
        agentVersion: (0, json_guards_1.asNonEmptyString)(root.agent.version),
        entrypoint: null,
        permissionModes: [],
        title: (0, json_guards_1.asNonEmptyString)(extra["title"]) ?? (0, title_from_prompt_1.titleFromPrompt)(firstPrompt(root)),
        models: models.length === 0 && rootModel ? [rootModel] : models,
        startedAt: timestamps[0] ?? null,
        endedAt: timestamps.at(-1) ?? null,
        stepCount: root.steps.length,
        subagentCount: all.length - 1,
        totals: tokenTotals(root, all),
        reportedCostUsd: (0, json_guards_1.asNumber)(root.final_metrics?.total_cost_usd),
        activity: (0, activity_stats_1.computeActivityStats)(root, all)
      };
    };
    exports.statsFromAtif = statsFromAtif;
    var tokenTotals = (root, all) => {
      const summed = all.map((trajectory) => (0, token_totals_1.sumStepTokens)(trajectory.steps)).reduce(token_totals_1.addTokenTotals);
      const metrics = root.final_metrics;
      return {
        promptTokens: Math.round((0, json_guards_1.asNumber)(metrics?.total_prompt_tokens) ?? summed.promptTokens),
        completionTokens: Math.round((0, json_guards_1.asNumber)(metrics?.total_completion_tokens) ?? summed.completionTokens),
        cachedTokens: Math.round((0, json_guards_1.asNumber)(metrics?.total_cached_tokens) ?? summed.cachedTokens),
        cacheCreationTokens: Math.round((0, json_guards_1.asNumber)((0, json_guards_1.asRecord)(metrics?.extra)?.["total_cache_creation_tokens"]) ?? summed.cacheCreationTokens)
      };
    };
    var firstPrompt = (root) => {
      const message = root.steps.find((step) => step.source === "user")?.message;
      if (typeof message === "string") {
        return message;
      }
      return message?.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n") ?? null;
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/atif/validate-atif-trajectory.js
var require_validate_atif_trajectory = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/atif/validate-atif-trajectory.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.validateAtifTrajectory = void 0;
    var json_guards_1 = require_json_guards();
    var STEP_SOURCES = /* @__PURE__ */ new Set(["system", "user", "agent"]);
    var validateAtifTrajectory = (value) => {
      const record2 = (0, json_guards_1.asRecord)(value);
      const schemaVersion = (0, json_guards_1.asNonEmptyString)(record2?.["schema_version"]);
      if (!record2 || !schemaVersion?.startsWith("ATIF-")) {
        return invalid('schema_version must be a string starting "ATIF-"');
      }
      const error = findTrajectoryError(record2, "");
      return error ? invalid(error) : { trajectory: record2, error: null };
    };
    exports.validateAtifTrajectory = validateAtifTrajectory;
    var findTrajectoryError = (record2, path) => {
      if (!(0, json_guards_1.asNonEmptyString)((0, json_guards_1.asRecord)(record2["agent"])?.["name"])) {
        return `${path}agent.name must be a non-empty string`;
      }
      const steps = (0, json_guards_1.asArray)(record2["steps"]);
      if (!steps) {
        return `${path}steps must be an array`;
      }
      for (const [index, step] of steps.entries()) {
        const error = findStepError(step, `${path}steps[${index}]`);
        if (error) {
          return error;
        }
      }
      const subagents = record2["subagent_trajectories"];
      if (subagents === void 0) {
        return null;
      }
      if (!Array.isArray(subagents)) {
        return `${path}subagent_trajectories must be an array`;
      }
      for (const [index, subagent] of subagents.entries()) {
        const subagentPath = `${path}subagent_trajectories[${index}]`;
        const subagentRecord = (0, json_guards_1.asRecord)(subagent);
        const error = subagentRecord ? findTrajectoryError(subagentRecord, `${subagentPath}.`) : `${subagentPath} must be an object`;
        if (error) {
          return error;
        }
      }
      return null;
    };
    var findStepError = (value, path) => {
      const step = (0, json_guards_1.asRecord)(value);
      if (!step) {
        return `${path} must be an object`;
      }
      if (typeof step["step_id"] !== "number") {
        return `${path}.step_id must be a number`;
      }
      if (!STEP_SOURCES.has(step["source"])) {
        return `${path}.source must be "system", "user" or "agent"`;
      }
      const message = step["message"];
      if (typeof message !== "string" && !Array.isArray(message)) {
        return `${path}.message must be a string or an array`;
      }
      if (!isArrayOf(step["tool_calls"], isToolCall)) {
        return `${path}.tool_calls must be an array of calls with a tool_call_id and function_name`;
      }
      const observation = step["observation"];
      if (observation !== void 0 && !isArrayOf((0, json_guards_1.asRecord)(observation)?.["results"] ?? null, isObject)) {
        return `${path}.observation.results must be an array of objects`;
      }
      return null;
    };
    var isArrayOf = (value, isItem) => value === void 0 || Array.isArray(value) && value.every(isItem);
    var isObject = (value) => (0, json_guards_1.asRecord)(value) !== null;
    var isToolCall = (value) => {
      const call = (0, json_guards_1.asRecord)(value);
      return typeof call?.["tool_call_id"] === "string" && typeof call["function_name"] === "string";
    };
    var invalid = (error) => ({
      trajectory: null,
      error
    });
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/atif/link-subagent.js
var require_link_subagent = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/atif/link-subagent.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.linkSubagentToToolCall = void 0;
    var linkSubagentToToolCall = (trajectories, toolCallId, ref) => {
      const step = trajectories.flatMap((trajectory) => trajectory.steps).find((candidate) => candidate.tool_calls?.some((call) => call.tool_call_id === toolCallId));
      if (!step) {
        return false;
      }
      step.observation ??= { results: [] };
      let result = step.observation.results.find((candidate) => candidate.source_call_id === toolCallId);
      if (!result) {
        result = { source_call_id: toolCallId };
        step.observation.results.push(result);
      }
      result.subagent_trajectory_ref = [
        ...result.subagent_trajectory_ref ?? [],
        ref
      ];
      return true;
    };
    exports.linkSubagentToToolCall = linkSubagentToToolCall;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/atif/build-leaf-trajectory.js
var require_build_leaf_trajectory = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/atif/build-leaf-trajectory.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.buildLeafTrajectory = void 0;
    var atif_types_1 = require_atif_types();
    var token_totals_1 = require_token_totals();
    var buildLeafTrajectory = ({ sessionId, trajectoryId, agentName, agentVersion, steps, totals, extra, totalCostUsd }) => {
      const trajectory = {
        schema_version: atif_types_1.ATIF_SCHEMA_VERSION,
        session_id: sessionId,
        ...trajectoryId ? { trajectory_id: trajectoryId } : {},
        agent: { name: agentName, version: agentVersion },
        steps,
        final_metrics: {
          total_prompt_tokens: totals.promptTokens,
          total_completion_tokens: totals.completionTokens,
          total_cached_tokens: totals.cachedTokens,
          ...totalCostUsd !== void 0 ? { total_cost_usd: totalCostUsd } : {},
          total_steps: steps.length,
          extra: { total_cache_creation_tokens: totals.cacheCreationTokens }
        },
        extra
      };
      const mostUsedModel = (0, token_totals_1.countModels)([trajectory])[0]?.[0];
      if (mostUsedModel) {
        trajectory.agent.model_name = mostUsedModel;
      }
      return trajectory;
    };
    exports.buildLeafTrajectory = buildLeafTrajectory;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/utils/assert-never.js
var require_assert_never = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/utils/assert-never.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.assertNever = void 0;
    var assertNever = (value, message) => {
      throw new Error(message ?? `Unexpected value: ${JSON.stringify(value)}`);
    };
    exports.assertNever = assertNever;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/usage-to-metrics.js
var require_usage_to_metrics = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/usage-to-metrics.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.isZeroUsage = exports.usageToMetrics = exports.SYNTHETIC_MODEL = void 0;
    exports.SYNTHETIC_MODEL = "<synthetic>";
    var usageToMetrics = (usage) => ({
      prompt_tokens: usage.inputTokens + usage.cacheCreationInputTokens + usage.cacheReadInputTokens,
      completion_tokens: usage.outputTokens,
      cached_tokens: usage.cacheReadInputTokens,
      extra: {
        input_tokens: usage.inputTokens,
        cache_creation_input_tokens: usage.cacheCreationInputTokens,
        cache_read_input_tokens: usage.cacheReadInputTokens,
        ...usage.thinkingTokens !== null ? { thinking_tokens: usage.thinkingTokens } : {},
        ...usage.serviceTier ? { service_tier: usage.serviceTier } : {},
        ...usage.cacheCreation ? { cache_creation: usage.cacheCreation } : {}
      }
    });
    exports.usageToMetrics = usageToMetrics;
    var isZeroUsage = (usage) => usage.inputTokens === 0 && usage.outputTokens === 0 && usage.cacheCreationInputTokens === 0 && usage.cacheReadInputTokens === 0;
    exports.isZeroUsage = isZeroUsage;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/agent-step-accumulator.js
var require_agent_step_accumulator = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/agent-step-accumulator.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.finalizeAgentStep = exports.addAssistantEntry = exports.createAgentStepAccumulator = void 0;
    var usage_to_metrics_1 = require_usage_to_metrics();
    var createAgentStepAccumulator = (messageId, timestamp) => ({
      step: {
        step_id: 0,
        ...timestamp ? { timestamp } : {},
        source: "agent",
        message: ""
      },
      messageId,
      texts: [],
      reasoning: [],
      toolCalls: [],
      usage: null,
      model: null,
      stopReason: null,
      requestId: null,
      otherBlockTypes: /* @__PURE__ */ new Set()
    });
    exports.createAgentStepAccumulator = createAgentStepAccumulator;
    var addAssistantEntry = (accumulator, entry) => {
      const newToolCallIds = [];
      for (const block of entry.blocks) {
        switch (block.type) {
          case "text":
            accumulator.texts.push(block.text);
            break;
          case "thinking":
            accumulator.reasoning.push(block.thinking);
            break;
          case "tool_use":
            accumulator.toolCalls.push({
              tool_call_id: block.id,
              function_name: block.name,
              arguments: block.input
            });
            newToolCallIds.push(block.id);
            break;
          case "other":
            accumulator.otherBlockTypes.add(block.originalType);
            break;
        }
      }
      accumulator.usage = entry.usage ?? accumulator.usage;
      accumulator.model = entry.model ?? accumulator.model;
      accumulator.stopReason = entry.stopReason ?? accumulator.stopReason;
      accumulator.requestId = entry.requestId ?? accumulator.requestId;
      return newToolCallIds;
    };
    exports.addAssistantEntry = addAssistantEntry;
    var finalizeAgentStep = (accumulator) => {
      const { step, usage, model } = accumulator;
      const isSynthetic = model === usage_to_metrics_1.SYNTHETIC_MODEL;
      step.message = joinNonEmpty(accumulator.texts);
      const reasoning = joinNonEmpty(accumulator.reasoning);
      if (reasoning) {
        step.reasoning_content = reasoning;
      }
      if (model && !isSynthetic) {
        step.model_name = model;
      }
      if (accumulator.toolCalls.length > 0) {
        step.tool_calls = accumulator.toolCalls;
      }
      if (usage && !(isSynthetic && (0, usage_to_metrics_1.isZeroUsage)(usage))) {
        step.metrics = (0, usage_to_metrics_1.usageToMetrics)(usage);
      }
      if (!isSynthetic) {
        step.llm_call_count = 1;
      }
      step.extra = {
        ...step.extra,
        message_id: accumulator.messageId,
        ...accumulator.requestId ? { request_id: accumulator.requestId } : {},
        ...accumulator.stopReason ? { stop_reason: accumulator.stopReason } : {},
        ...isSynthetic ? { synthetic: true } : {},
        ...accumulator.otherBlockTypes.size > 0 ? { unconverted_block_types: [...accumulator.otherBlockTypes] } : {}
      };
    };
    exports.finalizeAgentStep = finalizeAgentStep;
    var joinNonEmpty = (parts) => parts.filter((part) => part.length > 0).join("\n\n");
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/atif/elapsed-ms.js
var require_elapsed_ms = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/atif/elapsed-ms.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.getElapsedMs = void 0;
    var getElapsedMs = (from, to) => {
      if (!from || !to) {
        return null;
      }
      const elapsedMs = Date.parse(to) - Date.parse(from);
      return Number.isFinite(elapsedMs) && elapsedMs >= 0 ? elapsedMs : null;
    };
    exports.getElapsedMs = getElapsedMs;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/atif/truncate-observation-content.js
var require_truncate_observation_content = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/atif/truncate-observation-content.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.truncateObservationContent = exports.MAX_OBSERVATION_CONTENT_CHARS = void 0;
    exports.MAX_OBSERVATION_CONTENT_CHARS = 256 * 1024;
    var truncateObservationContent = (content) => {
      if (content.length <= exports.MAX_OBSERVATION_CONTENT_CHARS) {
        return { content, originalLength: null };
      }
      return {
        content: `${content.slice(0, exports.MAX_OBSERVATION_CONTENT_CHARS)}
[truncated]`,
        originalLength: content.length
      };
    };
    exports.truncateObservationContent = truncateObservationContent;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/build-steps.js
var require_build_steps = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/build-steps.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.buildSteps = void 0;
    var tool_result_duration_1 = require_tool_result_duration();
    var assert_never_1 = require_assert_never();
    var agent_step_accumulator_1 = require_agent_step_accumulator();
    var elapsed_ms_1 = require_elapsed_ms();
    var truncate_observation_content_1 = require_truncate_observation_content();
    var buildSteps = (entries2) => {
      const context = {
        steps: [],
        accumulatorsByMessageId: /* @__PURE__ */ new Map(),
        stepsByToolCallId: /* @__PURE__ */ new Map(),
        toolCallTimestamps: /* @__PURE__ */ new Map(),
        anonymousMessageCount: 0
      };
      for (const entry of entries2) {
        switch (entry.kind) {
          case "assistant":
            addAssistant(context, entry);
            break;
          case "user":
            addUser(context, entry);
            break;
          default:
            (0, assert_never_1.assertNever)(entry);
        }
      }
      context.accumulatorsByMessageId.forEach(agent_step_accumulator_1.finalizeAgentStep);
      context.steps.forEach((step, index) => {
        step.step_id = index + 1;
      });
      return context.steps;
    };
    exports.buildSteps = buildSteps;
    var addAssistant = (context, entry) => {
      const messageId = entry.messageId ?? `anonymous-${++context.anonymousMessageCount}`;
      let accumulator = context.accumulatorsByMessageId.get(messageId);
      if (!accumulator) {
        accumulator = (0, agent_step_accumulator_1.createAgentStepAccumulator)(messageId, entry.timestamp);
        context.accumulatorsByMessageId.set(messageId, accumulator);
        context.steps.push(accumulator.step);
      }
      for (const toolCallId of (0, agent_step_accumulator_1.addAssistantEntry)(accumulator, entry)) {
        context.stepsByToolCallId.set(toolCallId, accumulator.step);
        if (entry.timestamp) {
          context.toolCallTimestamps.set(toolCallId, entry.timestamp);
        }
      }
    };
    var addUser = (context, entry) => {
      const texts = [];
      for (const block of entry.blocks) {
        if (block.type === "text") {
          texts.push(block.text);
        } else if (block.type === "tool_result") {
          attachToolResult(context, block, entry.timestamp);
        }
      }
      if (entry.isMeta || texts.length === 0) {
        return;
      }
      context.steps.push({
        step_id: 0,
        ...entry.timestamp ? { timestamp: entry.timestamp } : {},
        source: "user",
        message: texts.join("\n\n"),
        extra: {
          ...entry.uuid ? { uuid: entry.uuid } : {},
          ...entry.originKind ? { origin_kind: entry.originKind } : {},
          ...entry.isCompactSummary ? { is_compact_summary: true } : {}
        }
      });
    };
    var attachToolResult = (context, block, timestamp) => {
      const { content, originalLength } = (0, truncate_observation_content_1.truncateObservationContent)(block.content);
      const durationMs = (0, elapsed_ms_1.getElapsedMs)(context.toolCallTimestamps.get(block.toolUseId), timestamp);
      const extra = {
        is_error: block.isError,
        ...originalLength !== null ? { truncated: true, original_length_chars: originalLength } : {},
        ...durationMs !== null ? { [tool_result_duration_1.ATIF_EXTRA_DURATION_MS]: durationMs } : {}
      };
      const step = context.stepsByToolCallId.get(block.toolUseId);
      if (step) {
        step.observation ??= { results: [] };
        step.observation.results.push({
          source_call_id: block.toolUseId,
          content,
          extra
        });
        return;
      }
      context.steps.push({
        step_id: 0,
        ...timestamp ? { timestamp } : {},
        source: "system",
        message: "",
        observation: {
          results: [
            { content, extra: { ...extra, orphan_tool_use_id: block.toolUseId } }
          ]
        }
      });
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/parse-pull-request-link.js
var require_parse_pull_request_link = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/parse-pull-request-link.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parsePullRequestLink = void 0;
    var json_guards_1 = require_json_guards();
    var parsePullRequestLink = (line) => {
      const number = (0, json_guards_1.asNumber)(line["prNumber"]);
      const url = (0, json_guards_1.asNonEmptyString)(line["prUrl"]);
      if (number === null || url === null) {
        return null;
      }
      return {
        number,
        url,
        repository: (0, json_guards_1.asNonEmptyString)(line["prRepository"])
      };
    };
    exports.parsePullRequestLink = parsePullRequestLink;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/transcript.types.js
var require_transcript_types = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/transcript.types.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.IMAGE_PLACEHOLDER = void 0;
    exports.IMAGE_PLACEHOLDER = "[image omitted]";
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/tool-result-content.js
var require_tool_result_content = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/tool-result-content.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.flattenToolResultContent = void 0;
    var json_guards_1 = require_json_guards();
    var transcript_types_1 = require_transcript_types();
    var flattenToolResultContent = (content) => {
      if (typeof content === "string") {
        return content;
      }
      if (!Array.isArray(content)) {
        return content === null || content === void 0 ? "" : JSON.stringify(content);
      }
      return content.map(flattenContentItem).join("\n");
    };
    exports.flattenToolResultContent = flattenToolResultContent;
    var flattenContentItem = (item) => {
      const record2 = (0, json_guards_1.asRecord)(item);
      switch ((0, json_guards_1.asString)(record2?.["type"])) {
        case "text":
          return (0, json_guards_1.asString)(record2?.["text"]) ?? "";
        case "image":
          return transcript_types_1.IMAGE_PLACEHOLDER;
        case "tool_reference":
          return `[tool_reference: ${(0, json_guards_1.asString)(record2?.["tool_name"]) ?? "unknown"}]`;
        default:
          return typeof item === "string" ? item : JSON.stringify(item);
      }
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/parse-message-lines.js
var require_parse_message_lines = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/parse-message-lines.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseUserLine = exports.parseAssistantLine = void 0;
    var json_guards_1 = require_json_guards();
    var tool_result_content_1 = require_tool_result_content();
    var transcript_types_1 = require_transcript_types();
    var parseAssistantLine = (line) => {
      const message = (0, json_guards_1.asRecord)(line["message"]);
      if (!message) {
        return null;
      }
      return {
        kind: "assistant",
        timestamp: (0, json_guards_1.asNonEmptyString)(line["timestamp"]),
        messageId: (0, json_guards_1.asNonEmptyString)(message["id"]),
        model: (0, json_guards_1.asNonEmptyString)(message["model"]),
        stopReason: (0, json_guards_1.asNonEmptyString)(message["stop_reason"]),
        requestId: (0, json_guards_1.asNonEmptyString)(line["requestId"]),
        blocks: ((0, json_guards_1.asArray)(message["content"]) ?? []).flatMap(parseAssistantBlock),
        usage: parseUsage(message["usage"])
      };
    };
    exports.parseAssistantLine = parseAssistantLine;
    var parseUserLine = (line) => {
      const message = (0, json_guards_1.asRecord)(line["message"]);
      if (!message) {
        return null;
      }
      const content = message["content"];
      const blocks = typeof content === "string" ? [{ type: "text", text: content }] : ((0, json_guards_1.asArray)(content) ?? []).flatMap(parseUserBlock);
      return {
        kind: "user",
        uuid: (0, json_guards_1.asNonEmptyString)(line["uuid"]),
        timestamp: (0, json_guards_1.asNonEmptyString)(line["timestamp"]),
        isMeta: line["isMeta"] === true,
        isCompactSummary: line["isCompactSummary"] === true,
        originKind: injectedOriginKind((0, json_guards_1.asRecord)(line["origin"])?.["kind"]),
        blocks
      };
    };
    exports.parseUserLine = parseUserLine;
    var injectedOriginKind = (value) => {
      const kind = (0, json_guards_1.asNonEmptyString)(value);
      return kind === "human" ? null : kind;
    };
    var parseAssistantBlock = (value) => {
      const block = (0, json_guards_1.asRecord)(value);
      const type = (0, json_guards_1.asString)(block?.["type"]);
      if (!block || !type) {
        return [];
      }
      switch (type) {
        case "text":
          return [{ type: "text", text: (0, json_guards_1.asString)(block["text"]) ?? "" }];
        case "thinking":
          return [
            { type: "thinking", thinking: (0, json_guards_1.asString)(block["thinking"]) ?? "" }
          ];
        case "tool_use": {
          const id = (0, json_guards_1.asNonEmptyString)(block["id"]);
          if (!id) {
            return [];
          }
          return [
            {
              type: "tool_use",
              id,
              name: (0, json_guards_1.asString)(block["name"]) ?? "unknown",
              input: (0, json_guards_1.asRecord)(block["input"]) ?? {}
            }
          ];
        }
        default:
          return [{ type: "other", originalType: type }];
      }
    };
    var parseUserBlock = (value) => {
      const block = (0, json_guards_1.asRecord)(value);
      const type = (0, json_guards_1.asString)(block?.["type"]);
      if (!block || !type) {
        return [];
      }
      switch (type) {
        case "text":
          return [{ type: "text", text: (0, json_guards_1.asString)(block["text"]) ?? "" }];
        case "image":
          return [{ type: "text", text: transcript_types_1.IMAGE_PLACEHOLDER }];
        case "tool_result": {
          const toolUseId = (0, json_guards_1.asNonEmptyString)(block["tool_use_id"]);
          if (!toolUseId) {
            return [];
          }
          return [
            {
              type: "tool_result",
              toolUseId,
              content: (0, tool_result_content_1.flattenToolResultContent)(block["content"]),
              isError: block["is_error"] === true
            }
          ];
        }
        default:
          return [{ type: "other", originalType: type }];
      }
    };
    var parseUsage = (value) => {
      const usage = (0, json_guards_1.asRecord)(value);
      if (!usage) {
        return null;
      }
      return {
        inputTokens: (0, json_guards_1.asNumber)(usage["input_tokens"]) ?? 0,
        outputTokens: (0, json_guards_1.asNumber)(usage["output_tokens"]) ?? 0,
        cacheCreationInputTokens: (0, json_guards_1.asNumber)(usage["cache_creation_input_tokens"]) ?? 0,
        cacheReadInputTokens: (0, json_guards_1.asNumber)(usage["cache_read_input_tokens"]) ?? 0,
        thinkingTokens: (0, json_guards_1.asNumber)((0, json_guards_1.asRecord)(usage["output_tokens_details"])?.["thinking_tokens"]),
        serviceTier: (0, json_guards_1.asNonEmptyString)(usage["service_tier"]),
        cacheCreation: (0, json_guards_1.asRecord)(usage["cache_creation"])
      };
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/parse-transcript.js
var require_parse_transcript = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/parse-transcript.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseTranscript = void 0;
    var json_guards_1 = require_json_guards();
    var parse_pull_request_link_1 = require_parse_pull_request_link();
    var parse_message_lines_1 = require_parse_message_lines();
    var parseTranscript = (text) => {
      const entries2 = [];
      const metadata = createEmptyMetadata();
      for (const rawLine of text.split("\n")) {
        if (!rawLine.trim()) {
          continue;
        }
        const line = parseJsonLine(rawLine);
        if (!line) {
          metadata.malformedLineCount++;
          continue;
        }
        updateMetadata(metadata, line);
        const entry = toEntry(line);
        if (entry) {
          entries2.push(entry);
        }
      }
      return { entries: entries2, metadata };
    };
    exports.parseTranscript = parseTranscript;
    var toEntry = (line) => {
      switch (line["type"]) {
        case "assistant":
          return (0, parse_message_lines_1.parseAssistantLine)(line);
        case "user":
          return (0, parse_message_lines_1.parseUserLine)(line);
        default:
          return null;
      }
    };
    var updateMetadata = (metadata, line) => {
      metadata.cwd ??= (0, json_guards_1.asNonEmptyString)(line["cwd"]);
      metadata.slug ??= (0, json_guards_1.asNonEmptyString)(line["slug"]);
      metadata.entrypoint ??= (0, json_guards_1.asNonEmptyString)(line["entrypoint"]);
      const gitBranch = (0, json_guards_1.asNonEmptyString)(line["gitBranch"]);
      metadata.gitBranch = gitBranch ?? metadata.gitBranch;
      addUnique(metadata.gitBranches, gitBranch);
      addUnique(metadata.permissionModes, (0, json_guards_1.asNonEmptyString)(line["permissionMode"]));
      metadata.version = (0, json_guards_1.asNonEmptyString)(line["version"]) ?? metadata.version;
      const timestamp = (0, json_guards_1.asNonEmptyString)(line["timestamp"]);
      if (timestamp && !Number.isNaN(Date.parse(timestamp))) {
        if (!metadata.startedAt || timestamp < metadata.startedAt) {
          metadata.startedAt = timestamp;
        }
        if (!metadata.endedAt || timestamp > metadata.endedAt) {
          metadata.endedAt = timestamp;
        }
      }
      switch (line["type"]) {
        case "ai-title":
          metadata.aiTitle = (0, json_guards_1.asNonEmptyString)(line["aiTitle"]) ?? metadata.aiTitle;
          break;
        case "custom-title":
          metadata.customTitle = (0, json_guards_1.asNonEmptyString)(line["customTitle"]) ?? metadata.customTitle;
          break;
        case "summary":
          metadata.summaryTitle = (0, json_guards_1.asNonEmptyString)(line["summary"]) ?? metadata.summaryTitle;
          break;
        case "cost-state":
          metadata.reportedCostUsd = (0, json_guards_1.asNumber)(line["totalCostUSD"]) ?? metadata.reportedCostUsd;
          break;
        case "pr-link": {
          const pullRequest = (0, parse_pull_request_link_1.parsePullRequestLink)(line);
          if (pullRequest && !metadata.pullRequests.some(({ url }) => url === pullRequest.url)) {
            metadata.pullRequests.push(pullRequest);
          }
          break;
        }
      }
    };
    var addUnique = (values, value) => {
      if (value !== null && !values.includes(value)) {
        values.push(value);
      }
    };
    var parseJsonLine = (rawLine) => {
      try {
        const parsed = (0, json_guards_1.asRecord)(JSON.parse(rawLine));
        return parsed && (0, json_guards_1.asString)(parsed["type"]) !== null ? parsed : null;
      } catch {
        return null;
      }
    };
    var createEmptyMetadata = () => ({
      cwd: null,
      gitBranch: null,
      gitBranches: [],
      entrypoint: null,
      permissionModes: [],
      pullRequests: [],
      version: null,
      slug: null,
      startedAt: null,
      endedAt: null,
      aiTitle: null,
      customTitle: null,
      summaryTitle: null,
      reportedCostUsd: null,
      malformedLineCount: 0
    });
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/convert-transcript.js
var require_convert_transcript = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/convert-transcript.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.convertTranscript = void 0;
    var build_leaf_trajectory_1 = require_build_leaf_trajectory();
    var token_totals_1 = require_token_totals();
    var build_steps_1 = require_build_steps();
    var parse_transcript_1 = require_parse_transcript();
    var CLAUDE_CODE_AGENT_NAME = "claude-code";
    var convertTranscript = ({ text, sessionId, trajectoryId, extra }) => {
      const { entries: entries2, metadata } = (0, parse_transcript_1.parseTranscript)(text);
      const steps = (0, build_steps_1.buildSteps)(entries2);
      const totals = (0, token_totals_1.sumStepTokens)(steps);
      const trajectory = (0, build_leaf_trajectory_1.buildLeafTrajectory)({
        sessionId,
        trajectoryId,
        agentName: CLAUDE_CODE_AGENT_NAME,
        agentVersion: metadata.version ?? "unknown",
        steps,
        totals,
        extra: {
          ...extra,
          ...metadata.malformedLineCount > 0 ? { malformed_line_count: metadata.malformedLineCount } : {}
        }
      });
      return { trajectory, metadata, totals };
    };
    exports.convertTranscript = convertTranscript;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/parse-subagent-meta.js
var require_parse_subagent_meta = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/parse-subagent-meta.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseSubagentMeta = void 0;
    var json_guards_1 = require_json_guards();
    var parseSubagentMeta = (text) => {
      let record2 = null;
      try {
        record2 = text ? (0, json_guards_1.asRecord)(JSON.parse(text)) : null;
      } catch {
        record2 = null;
      }
      return {
        agentType: (0, json_guards_1.asNonEmptyString)(record2?.["agentType"]),
        description: (0, json_guards_1.asNonEmptyString)(record2?.["description"]),
        toolUseId: (0, json_guards_1.asNonEmptyString)(record2?.["toolUseId"]),
        spawnDepth: (0, json_guards_1.asNumber)(record2?.["spawnDepth"])
      };
    };
    exports.parseSubagentMeta = parseSubagentMeta;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/convert-session.js
var require_convert_session = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/convert-session.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.convertClaudeCodeSession = void 0;
    var activity_stats_1 = require_activity_stats();
    var link_subagent_1 = require_link_subagent();
    var token_totals_1 = require_token_totals();
    var convert_transcript_1 = require_convert_transcript();
    var parse_subagent_meta_1 = require_parse_subagent_meta();
    var convertClaudeCodeSession = (transcripts, converterVersion) => {
      const { sessionId } = transcripts;
      const main = (0, convert_transcript_1.convertTranscript)({
        text: transcripts.mainText,
        sessionId,
        trajectoryId: null,
        extra: {}
      });
      const subagents = transcripts.subagents.map((subagent) => convertSubagent(sessionId, subagent));
      const subagentTrajectories = subagents.map(({ converted }) => converted.trajectory);
      const allTrajectories = [main.trajectory, ...subagentTrajectories];
      for (const { trajectoryId, meta } of subagents) {
        if (meta.toolUseId) {
          (0, link_subagent_1.linkSubagentToToolCall)(allTrajectories, meta.toolUseId, {
            trajectory_id: trajectoryId,
            session_id: sessionId,
            extra: { agent_type: meta.agentType, description: meta.description }
          });
        }
      }
      const all = [main, ...subagents.map(({ converted }) => converted)];
      const totals = all.map((c) => c.totals).reduce(token_totals_1.addTokenTotals);
      const metadata = main.metadata;
      const title = metadata.customTitle ?? metadata.aiTitle ?? metadata.summaryTitle;
      const root = {
        ...main.trajectory,
        notes: `Converted from Claude Code transcripts by meticulous-agent-traces ${converterVersion}. final_metrics totals include every embedded subagent trajectory; total_steps counts root steps only.`,
        final_metrics: {
          total_prompt_tokens: totals.promptTokens,
          total_completion_tokens: totals.completionTokens,
          total_cached_tokens: totals.cachedTokens,
          total_steps: main.trajectory.steps.length,
          extra: {
            includes_subagent_trajectories: true,
            total_cache_creation_tokens: totals.cacheCreationTokens,
            total_steps_including_subagents: allTrajectories.reduce((sum, trajectory) => sum + trajectory.steps.length, 0),
            ...metadata.reportedCostUsd !== null ? { claude_code_reported_cost_usd: metadata.reportedCostUsd } : {}
          }
        },
        extra: {
          ...main.trajectory.extra,
          cwd: metadata.cwd,
          gitBranch: metadata.gitBranch,
          title,
          slug: metadata.slug
        },
        ...subagentTrajectories.length > 0 ? { subagent_trajectories: subagentTrajectories } : {}
      };
      return {
        trajectory: root,
        stats: {
          cwd: metadata.cwd,
          gitBranch: metadata.gitBranch,
          gitBranches: metadata.gitBranches,
          pullRequests: metadata.pullRequests,
          agentVersion: metadata.version,
          entrypoint: metadata.entrypoint,
          permissionModes: metadata.permissionModes,
          title,
          models: (0, token_totals_1.countModels)(allTrajectories).map(([model]) => model),
          ...getTimeRange(all.map((c) => c.metadata)),
          stepCount: main.trajectory.steps.length,
          subagentCount: subagents.length,
          totals,
          reportedCostUsd: metadata.reportedCostUsd,
          activity: (0, activity_stats_1.computeActivityStats)(root, allTrajectories)
        }
      };
    };
    exports.convertClaudeCodeSession = convertClaudeCodeSession;
    var convertSubagent = (sessionId, subagent) => {
      const meta = (0, parse_subagent_meta_1.parseSubagentMeta)(subagent.metaText);
      const trajectoryId = `agent-${subagent.agentId}`;
      const converted = (0, convert_transcript_1.convertTranscript)({
        text: subagent.text,
        sessionId,
        trajectoryId,
        extra: {
          agent_id: subagent.agentId,
          agent_type: meta.agentType,
          description: meta.description,
          parent_tool_use_id: meta.toolUseId,
          spawn_depth: meta.spawnDepth
        }
      });
      return { converted, meta, trajectoryId };
    };
    var getTimeRange = (metadatas) => {
      const starts = metadatas.flatMap((m) => m.startedAt ? [m.startedAt] : []);
      const ends = metadatas.flatMap((m) => m.endedAt ? [m.endedAt] : []);
      return {
        startedAt: starts.sort()[0] ?? null,
        endedAt: ends.sort().at(-1) ?? null
      };
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/build-claude-code-payload.js
var require_build_claude_code_payload = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/build-claude-code-payload.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.buildClaudeCodePayload = void 0;
    var convert_session_1 = require_convert_session();
    var buildClaudeCodePayload = ({ sessionId, projectDirName, main, subagents }, converterVersion) => {
      const { trajectory, stats } = (0, convert_session_1.convertClaudeCodeSession)({
        sessionId,
        mainText: main.content,
        subagents: subagents.map(({ agentId, jsonl, meta }) => ({
          agentId,
          text: jsonl.content,
          metaText: meta?.content ?? null
        }))
      }, converterVersion);
      return {
        envelope: {
          envelopeVersion: 1,
          agent: "claude-code",
          sessionId,
          projectDirName,
          files: [
            main,
            ...subagents.flatMap(({ jsonl, meta }) => meta ? [jsonl, meta] : [jsonl])
          ]
        },
        trajectory,
        stats
      };
    };
    exports.buildClaudeCodePayload = buildClaudeCodePayload;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/tool-output-exclusion/rewrite-raw-file.js
var require_rewrite_raw_file = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/tool-output-exclusion/rewrite-raw-file.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.keepOnly = exports.forEachObject = exports.rewriteJsonFile = exports.rewriteJsonLinesFile = void 0;
    var rewriteJsonLinesFile = (file, rewrite) => {
      let changed = false;
      const lines = file.content.split("\n").map((line) => {
        const parsed = parseJson(line);
        if (parsed === void 0 || !rewrite(parsed)) {
          return line;
        }
        changed = true;
        return JSON.stringify(parsed);
      });
      return changed ? withContent(file, lines.join("\n")) : file;
    };
    exports.rewriteJsonLinesFile = rewriteJsonLinesFile;
    var rewriteJsonFile = (file, rewrite, format = (value) => JSON.stringify(value)) => {
      const parsed = parseJson(file.content);
      if (parsed === void 0 || !rewrite(parsed)) {
        return file;
      }
      return withContent(file, format(parsed));
    };
    exports.rewriteJsonFile = rewriteJsonFile;
    var forEachObject = (value, visit) => {
      if (Array.isArray(value)) {
        value.forEach((item) => (0, exports.forEachObject)(item, visit));
        return;
      }
      if (typeof value !== "object" || value === null) {
        return;
      }
      const record2 = value;
      visit(record2);
      Object.values(record2).forEach((child) => (0, exports.forEachObject)(child, visit));
    };
    exports.forEachObject = forEachObject;
    var keepOnly = (record2, kept, extra) => {
      for (const key of Object.keys(record2)) {
        if (!kept.has(key)) {
          delete record2[key];
        }
      }
      Object.assign(record2, extra);
    };
    exports.keepOnly = keepOnly;
    var parseJson = (text) => {
      if (text.trim() === "") {
        return void 0;
      }
      try {
        return JSON.parse(text);
      } catch {
        return void 0;
      }
    };
    var withContent = (file, content) => ({
      ...file,
      content,
      sizeBytes: Buffer.byteLength(content, "utf8")
    });
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/tool-output-exclusion/tool-output-filter.js
var require_tool_output_filter = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/tool-output-exclusion/tool-output-filter.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.matchesAny = exports.createToolOutputFilter = exports.EXCLUDED_TOOL_OUTPUT = void 0;
    exports.EXCLUDED_TOOL_OUTPUT = "[OMITTED: tool output excluded by excludeToolOutputRegex]";
    var createToolOutputFilter = (regexes, excludedCallIds) => ({
      isExcluded: ({ names = [], callId }) => !!callId && excludedCallIds.has(callId) || names.some((name) => !!name && (0, exports.matchesAny)(regexes, name))
    });
    exports.createToolOutputFilter = createToolOutputFilter;
    var matchesAny = (regexes, name) => regexes.some((regex) => regex.test(name));
    exports.matchesAny = matchesAny;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/strip-claude-code-tool-outputs.js
var require_strip_claude_code_tool_outputs = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/claude-code/strip-claude-code-tool-outputs.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.stripClaudeCodeToolOutputs = void 0;
    var rewrite_raw_file_1 = require_rewrite_raw_file();
    var tool_output_filter_1 = require_tool_output_filter();
    var json_guards_1 = require_json_guards();
    var KEPT_RESULT_KEYS = /* @__PURE__ */ new Set(["type", "tool_use_id", "is_error"]);
    var LINE_OUTPUT_KEYS = ["toolUseResult", "mcpMeta"];
    var AGENT_PROGRESS = "agent_progress";
    var stripClaudeCodeToolOutputs = (files, filter) => {
      const namesById = collectToolNames(files);
      const isExcluded = (id) => !!id && filter.isExcluded({ callId: id, names: [namesById.get(id)] });
      return files.map((file) => isJsonLines(file) ? (0, rewrite_raw_file_1.rewriteJsonLinesFile)(file, (line) => stripLine(line, isExcluded)) : file);
    };
    exports.stripClaudeCodeToolOutputs = stripClaudeCodeToolOutputs;
    var stripLine = (line, isExcluded) => {
      const record2 = (0, json_guards_1.asRecord)(line);
      if (!record2) {
        return false;
      }
      let changed = stripProgress(record2, isExcluded);
      (0, rewrite_raw_file_1.forEachObject)(record2, (object) => {
        const type = (0, json_guards_1.asString)(object["type"]);
        if (type?.endsWith("tool_result") && isExcluded((0, json_guards_1.asNonEmptyString)(object["tool_use_id"]))) {
          (0, rewrite_raw_file_1.keepOnly)(object, KEPT_RESULT_KEYS, { content: tool_output_filter_1.EXCLUDED_TOOL_OUTPUT });
          changed = true;
        }
      });
      if (changed) {
        for (const key of LINE_OUTPUT_KEYS) {
          if (key in record2) {
            record2[key] = tool_output_filter_1.EXCLUDED_TOOL_OUTPUT;
          }
        }
      }
      return changed;
    };
    var stripProgress = (record2, isExcluded) => {
      const data = (0, json_guards_1.asRecord)(record2["data"]);
      const dataType = (0, json_guards_1.asString)(data?.["type"]);
      if (record2["type"] !== "progress" || !data || dataType === AGENT_PROGRESS || !(isExcluded((0, json_guards_1.asNonEmptyString)(record2["parentToolUseID"])) || isExcluded((0, json_guards_1.asNonEmptyString)(record2["toolUseID"])))) {
        return false;
      }
      record2["data"] = { type: dataType, output: tool_output_filter_1.EXCLUDED_TOOL_OUTPUT };
      return true;
    };
    var collectToolNames = (files) => {
      const names = /* @__PURE__ */ new Map();
      for (const file of files.filter(isJsonLines)) {
        for (const line of file.content.split("\n")) {
          if (!line.includes("tool_use")) {
            continue;
          }
          try {
            (0, rewrite_raw_file_1.forEachObject)(JSON.parse(line), (object) => {
              const id = (0, json_guards_1.asNonEmptyString)(object["id"]);
              const name = (0, json_guards_1.asNonEmptyString)(object["name"]);
              if (id && name && (0, json_guards_1.asString)(object["type"])?.endsWith("tool_use")) {
                names.set(id, name);
              }
            });
          } catch {
          }
        }
      }
      return names;
    };
    var isJsonLines = (file) => file.relativePath.endsWith(".jsonl");
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/identity/find-git-dirs.js
var require_find_git_dirs = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/identity/find-git-dirs.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.readTextOrNull = exports.findGitDirs = void 0;
    var fs_1 = __require("fs");
    var path_1 = __require("path");
    var MAX_PARENT_DIRS = 64;
    var findGitDirs = (startDir) => {
      let dir = (0, path_1.resolve)(startDir);
      for (let depth = 0; depth < MAX_PARENT_DIRS; depth++) {
        const dotGit = (0, path_1.join)(dir, ".git");
        const gitDir = resolveDotGit(dotGit);
        if (gitDir) {
          return { gitDir, commonDir: readCommonDir(gitDir) };
        }
        const parent = (0, path_1.dirname)(dir);
        if (parent === dir) {
          return null;
        }
        dir = parent;
      }
      return null;
    };
    exports.findGitDirs = findGitDirs;
    var resolveDotGit = (dotGit) => {
      try {
        const stats = (0, fs_1.statSync)(dotGit);
        if (stats.isDirectory()) {
          return dotGit;
        }
        if (!stats.isFile()) {
          return null;
        }
      } catch {
        return null;
      }
      const match = /^gitdir:\s*(.+)$/m.exec((0, exports.readTextOrNull)(dotGit) ?? "");
      const target = match?.[1]?.trim();
      if (!target) {
        return null;
      }
      return (0, path_1.isAbsolute)(target) ? target : (0, path_1.resolve)((0, path_1.dirname)(dotGit), target);
    };
    var readCommonDir = (gitDir) => {
      const commonDir = (0, exports.readTextOrNull)((0, path_1.join)(gitDir, "commondir"))?.trim();
      if (!commonDir) {
        return gitDir;
      }
      return (0, path_1.isAbsolute)(commonDir) ? commonDir : (0, path_1.resolve)(gitDir, commonDir);
    };
    var readTextOrNull = (path) => {
      try {
        return (0, fs_1.readFileSync)(path, "utf8");
      } catch {
        return null;
      }
    };
    exports.readTextOrNull = readTextOrNull;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/identity/read-git-branch.js
var require_read_git_branch = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/identity/read-git-branch.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.readGitBranch = void 0;
    var path_1 = __require("path");
    var find_git_dirs_1 = require_find_git_dirs();
    var readGitBranch = (cwd) => {
      const gitDirs = cwd ? (0, find_git_dirs_1.findGitDirs)(cwd) : null;
      const head = gitDirs ? (0, find_git_dirs_1.readTextOrNull)((0, path_1.join)(gitDirs.gitDir, "HEAD")) : null;
      return /^ref: refs\/heads\/(.+)$/m.exec(head ?? "")?.[1]?.trim() || null;
    };
    exports.readGitBranch = readGitBranch;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/usage-to-metrics.js
var require_usage_to_metrics2 = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/usage-to-metrics.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.usageToMetrics = void 0;
    var usageToMetrics = (usage, responseId) => ({
      prompt_tokens: usage.inputTokens,
      completion_tokens: usage.outputTokens,
      cached_tokens: usage.cachedInputTokens,
      extra: {
        cache_creation_input_tokens: usage.cacheWriteInputTokens,
        reasoning_output_tokens: usage.reasoningOutputTokens,
        total_tokens: usage.totalTokens,
        ...responseId ? { response_id: responseId } : {}
      }
    });
    exports.usageToMetrics = usageToMetrics;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/codex-step-accumulator.js
var require_codex_step_accumulator = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/codex-step-accumulator.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.finalizeStep = exports.addUsage = exports.addModelOutput = exports.createStepAccumulator = void 0;
    var usage_to_metrics_1 = require_usage_to_metrics2();
    var createStepAccumulator = (position, model, effort) => ({
      step: {
        step_id: 0,
        ...position.timestamp ? { timestamp: position.timestamp } : {},
        source: "agent",
        ...model ? { model_name: model } : {},
        ...effort ? { reasoning_effort: effort } : {},
        message: "",
        ...position.copied ? { is_copied_context: true } : {},
        ...position.reverted ? { extra: { reverted: true } } : {}
      },
      texts: [],
      reasoning: [],
      encryptedReasoning: false,
      toolCalls: [],
      messageIds: [],
      phases: [],
      sawToolOutput: false,
      metered: false
    });
    exports.createStepAccumulator = createStepAccumulator;
    var addModelOutput = (accumulator, entry) => {
      switch (entry.kind) {
        case "assistant":
          accumulator.texts.push(entry.text);
          addUnique(accumulator.messageIds, entry.messageId);
          addUnique(accumulator.phases, entry.phase);
          break;
        case "reasoning":
          accumulator.reasoning.push(entry.summary, entry.content);
          accumulator.encryptedReasoning ||= entry.encrypted;
          break;
        case "tool-call":
          accumulator.toolCalls.push(entry.call);
          break;
      }
    };
    exports.addModelOutput = addModelOutput;
    var addUsage = (accumulator, usage, responseId) => {
      accumulator.step.metrics = (0, usage_to_metrics_1.usageToMetrics)(usage, responseId);
      accumulator.metered = true;
    };
    exports.addUsage = addUsage;
    var finalizeStep = (accumulator) => {
      const { step } = accumulator;
      step.message = joinNonEmpty(accumulator.texts);
      const reasoning = joinNonEmpty(accumulator.reasoning);
      if (reasoning) {
        step.reasoning_content = reasoning;
      }
      if (accumulator.toolCalls.length > 0) {
        step.tool_calls = accumulator.toolCalls;
      }
      if (!step.is_copied_context) {
        step.llm_call_count = 1;
      }
      const isUsageOnly = accumulator.texts.length === 0 && accumulator.reasoning.length === 0 && accumulator.toolCalls.length === 0;
      const extra = {
        ...step.extra,
        ...accumulator.messageIds.length > 0 ? { message_ids: accumulator.messageIds } : {},
        ...accumulator.phases.length > 0 ? { phases: accumulator.phases } : {},
        ...accumulator.encryptedReasoning ? { encrypted_reasoning: true } : {},
        ...isUsageOnly ? { usage_only: true } : {}
      };
      if (Object.keys(extra).length > 0) {
        step.extra = extra;
      }
    };
    exports.finalizeStep = finalizeStep;
    var addUnique = (values, value) => {
      if (value !== null && !values.includes(value)) {
        values.push(value);
      }
    };
    var joinNonEmpty = (parts) => parts.filter((part) => part.length > 0).join("\n\n");
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/detect-tool-error.js
var require_detect_tool_error = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/detect-tool-error.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.outputLooksFailed = void 0;
    var json_guards_1 = require_json_guards();
    var HEADER_CHARS = 512;
    var EXIT_CODE_PATTERNS = [
      /^Process exited with code (-?\d+)$/m,
      /^Exit code: (-?\d+)$/m
    ];
    var outputLooksFailed = (content) => {
      const header = content.slice(0, HEADER_CHARS);
      for (const pattern of EXIT_CODE_PATTERNS) {
        const code = pattern.exec(header)?.[1];
        if (code !== void 0) {
          return Number(code) !== 0;
        }
      }
      return legacyShellExitCode(content) !== 0;
    };
    exports.outputLooksFailed = outputLooksFailed;
    var legacyShellExitCode = (content) => {
      if (!content.startsWith("{")) {
        return 0;
      }
      try {
        const parsed = (0, json_guards_1.asRecord)(JSON.parse(content));
        return (0, json_guards_1.asNumber)((0, json_guards_1.asRecord)(parsed?.["metadata"])?.["exit_code"]) ?? 0;
      } catch {
        return 0;
      }
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/build-codex-steps.js
var require_build_codex_steps = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/build-codex-steps.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.buildCodexSteps = void 0;
    var tool_result_duration_1 = require_tool_result_duration();
    var assert_never_1 = require_assert_never();
    var elapsed_ms_1 = require_elapsed_ms();
    var truncate_observation_content_1 = require_truncate_observation_content();
    var codex_step_accumulator_1 = require_codex_step_accumulator();
    var detect_tool_error_1 = require_detect_tool_error();
    var buildCodexSteps = (entries2, events) => {
      const context = {
        steps: [],
        open: null,
        stepsByCallId: /* @__PURE__ */ new Map(),
        callTimestamps: /* @__PURE__ */ new Map(),
        events,
        model: null,
        effort: null
      };
      for (const entry of entries2) {
        addEntry(context, entry);
      }
      closeStep(context);
      context.steps.forEach((step, index) => {
        step.step_id = index + 1;
      });
      return context.steps;
    };
    exports.buildCodexSteps = buildCodexSteps;
    var addEntry = (context, entry) => {
      switch (entry.kind) {
        case "turn-context":
          closeStep(context);
          context.model = entry.model ?? context.model;
          context.effort = entry.effort ?? context.effort;
          break;
        case "turn-boundary":
          closeStep(context);
          break;
        case "user":
        case "compaction":
          closeStep(context);
          context.steps.push(toUserStep(entry));
          break;
        case "assistant":
        case "reasoning":
        case "tool-call": {
          const accumulator = openStep(context, entry);
          (0, codex_step_accumulator_1.addModelOutput)(accumulator, entry);
          if (entry.kind === "tool-call") {
            context.stepsByCallId.set(entry.call.tool_call_id, accumulator.step);
            if (entry.timestamp) {
              context.callTimestamps.set(entry.call.tool_call_id, entry.timestamp);
            }
          }
          break;
        }
        case "tool-output":
          attachToolOutput(context, entry);
          break;
        case "usage":
          if (!entry.copied) {
            const accumulator = context.open && !context.open.metered ? context.open : openStep(context, entry, { fresh: true });
            (0, codex_step_accumulator_1.addUsage)(accumulator, entry.usage, entry.responseId);
            closeStep(context);
          }
          break;
        default:
          (0, assert_never_1.assertNever)(entry);
      }
    };
    var openStep = (context, entry, { fresh } = { fresh: false }) => {
      if (context.open && (fresh || context.open.sawToolOutput)) {
        closeStep(context);
      }
      if (!context.open) {
        context.open = (0, codex_step_accumulator_1.createStepAccumulator)(entry, context.model, context.effort);
        context.steps.push(context.open.step);
      }
      return context.open;
    };
    var closeStep = (context) => {
      if (context.open) {
        (0, codex_step_accumulator_1.finalizeStep)(context.open);
        context.open = null;
      }
    };
    var toUserStep = (entry) => {
      const extra = {
        ...entry.kind === "user" && entry.originKind ? { origin_kind: entry.originKind } : {},
        ...entry.kind === "compaction" ? { is_compact_summary: true } : {},
        ...entry.reverted ? { reverted: true } : {}
      };
      return {
        step_id: 0,
        ...entry.timestamp ? { timestamp: entry.timestamp } : {},
        source: "user",
        message: entry.kind === "user" ? entry.text : entry.summary,
        ...entry.copied ? { is_copied_context: true } : {},
        ...Object.keys(extra).length > 0 ? { extra } : {}
      };
    };
    var attachToolOutput = (context, entry) => {
      const { content, originalLength } = (0, truncate_observation_content_1.truncateObservationContent)(entry.content);
      const durationMs = context.events.durationMsByCallId.get(entry.callId) ?? (0, elapsed_ms_1.getElapsedMs)(context.callTimestamps.get(entry.callId), entry.timestamp);
      const extra = {
        is_error: context.events.failedCallIds.has(entry.callId) || (0, detect_tool_error_1.outputLooksFailed)(entry.content),
        ...originalLength !== null ? { truncated: true, original_length_chars: originalLength } : {},
        ...durationMs !== null ? { [tool_result_duration_1.ATIF_EXTRA_DURATION_MS]: durationMs } : {}
      };
      const step = context.stepsByCallId.get(entry.callId);
      if (step) {
        step.observation ??= { results: [] };
        step.observation.results.push({
          source_call_id: entry.callId,
          content,
          extra
        });
        if (context.open?.step === step) {
          context.open.sawToolOutput = true;
        }
        return;
      }
      context.steps.push({
        step_id: 0,
        ...entry.timestamp ? { timestamp: entry.timestamp } : {},
        source: "system",
        message: "",
        observation: {
          results: [
            { content, extra: { ...extra, orphan_tool_call_id: entry.callId } }
          ]
        }
      });
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/parse-token-usage.js
var require_parse_token_usage = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/parse-token-usage.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.isZeroUsage = exports.parseTokenUsage = void 0;
    var json_guards_1 = require_json_guards();
    var parseTokenUsage = (value) => {
      const usage = (0, json_guards_1.asRecord)(value);
      const inputTokens = (0, json_guards_1.asNumber)(usage?.["input_tokens"]);
      const outputTokens = (0, json_guards_1.asNumber)(usage?.["output_tokens"]);
      if (!usage || inputTokens === null || outputTokens === null) {
        return null;
      }
      return {
        inputTokens,
        cachedInputTokens: (0, json_guards_1.asNumber)(usage["cached_input_tokens"]) ?? 0,
        cacheWriteInputTokens: (0, json_guards_1.asNumber)(usage["cache_write_input_tokens"]) ?? 0,
        outputTokens,
        reasoningOutputTokens: (0, json_guards_1.asNumber)(usage["reasoning_output_tokens"]) ?? 0,
        totalTokens: (0, json_guards_1.asNumber)(usage["total_tokens"]) ?? inputTokens + outputTokens
      };
    };
    exports.parseTokenUsage = parseTokenUsage;
    var isZeroUsage = (usage) => usage.inputTokens === 0 && usage.outputTokens === 0;
    exports.isZeroUsage = isZeroUsage;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/parse-event-msg.js
var require_parse_event_msg = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/parse-event-msg.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.recordSpawnFromOutput = exports.parseEventMsg = exports.createEventMsgState = void 0;
    var json_guards_1 = require_json_guards();
    var parse_token_usage_1 = require_parse_token_usage();
    var FAILED_STATUSES = /* @__PURE__ */ new Set(["failed", "declined", "error"]);
    var createEventMsgState = () => ({
      usageRecordPending: false,
      lastTokenCountTotal: null,
      failedCallIds: /* @__PURE__ */ new Set(),
      durationMsByCallId: /* @__PURE__ */ new Map(),
      spawnCallIds: /* @__PURE__ */ new Map(),
      spawnAgentCallIds: /* @__PURE__ */ new Set()
    });
    exports.createEventMsgState = createEventMsgState;
    var parseEventMsg = (payload, state) => {
      switch (payload["type"]) {
        case "token_count":
          return parseTokenCount(payload, state);
        case "task_started":
        case "task_complete":
        case "turn_aborted":
          return [{ kind: "turn-boundary" }];
        case "item_completed":
          recordCompletedItem((0, json_guards_1.asRecord)(payload["item"]), state);
          return [];
        case "collab_agent_spawn_end":
          recordSpawn(state, payload["new_thread_id"], payload["call_id"]);
          return [];
        case "exec_command_end":
          if (((0, json_guards_1.asNumber)(payload["exit_code"]) ?? 0) !== 0) {
            recordFailure(state, payload["call_id"]);
          }
          recordDuration(state, payload["call_id"], payload["duration"]);
          return [];
        case "patch_apply_end":
          if (payload["success"] === false) {
            recordFailure(state, payload["call_id"]);
          }
          return [];
        default:
          return [];
      }
    };
    exports.parseEventMsg = parseEventMsg;
    var recordSpawnFromOutput = (body, state) => {
      if (body.kind === "tool-call" && body.call.function_name === "spawn_agent") {
        state.spawnAgentCallIds.add(body.call.tool_call_id);
      }
      if (body.kind !== "tool-output" || !state.spawnAgentCallIds.has(body.callId)) {
        return;
      }
      const agentId = /"agent_id"\s*:\s*"([^"]+)"/.exec(body.content)?.[1];
      if (agentId && !state.spawnCallIds.has(agentId)) {
        state.spawnCallIds.set(agentId, body.callId);
      }
    };
    exports.recordSpawnFromOutput = recordSpawnFromOutput;
    var parseTokenCount = (payload, state) => {
      const info = (0, json_guards_1.asRecord)(payload["info"]);
      const total = (0, parse_token_usage_1.parseTokenUsage)(info?.["total_token_usage"]);
      if (!info || !total) {
        return [];
      }
      const totalKey = JSON.stringify(total);
      const isRepeat = totalKey === state.lastTokenCountTotal;
      const supersededByRecord = state.usageRecordPending;
      state.lastTokenCountTotal = totalKey;
      state.usageRecordPending = false;
      const last = (0, parse_token_usage_1.parseTokenUsage)(info["last_token_usage"]);
      if (isRepeat || supersededByRecord || !last || (0, parse_token_usage_1.isZeroUsage)(last)) {
        return [];
      }
      return [{ kind: "usage", usage: last, responseId: null }];
    };
    var recordCompletedItem = (item, state) => {
      const callId = (0, json_guards_1.asNonEmptyString)(item?.["id"]);
      if (!item || !callId) {
        return;
      }
      const status = (0, json_guards_1.asNonEmptyString)(item["status"]);
      const exitCode = (0, json_guards_1.asNumber)(item["exit_code"]);
      if (status !== null && FAILED_STATUSES.has(status) || exitCode !== null && exitCode !== 0 || item["success"] === false) {
        state.failedCallIds.add(callId);
      }
      if (item["type"] === "CollabAgentToolCall" && item["tool"] === "spawn_agent") {
        for (const threadId of (0, json_guards_1.asArray)(item["receiver_thread_ids"]) ?? []) {
          recordSpawn(state, threadId, callId);
        }
      }
    };
    var recordSpawn = (state, threadId, callId) => {
      const thread = (0, json_guards_1.asNonEmptyString)(threadId);
      const call = (0, json_guards_1.asNonEmptyString)(callId);
      if (thread && call) {
        state.spawnCallIds.set(thread, call);
      }
    };
    var recordFailure = (state, callId) => {
      const call = (0, json_guards_1.asNonEmptyString)(callId);
      if (call) {
        state.failedCallIds.add(call);
      }
    };
    var recordDuration = (state, callId, duration) => {
      const call = (0, json_guards_1.asNonEmptyString)(callId);
      const record2 = (0, json_guards_1.asRecord)(duration);
      const secs = (0, json_guards_1.asNumber)(record2?.["secs"]);
      if (!call || secs === null || secs < 0) {
        return;
      }
      const nanos = (0, json_guards_1.asNumber)(record2?.["nanos"]) ?? 0;
      state.durationMsByCallId.set(call, Math.round(secs * 1e3 + nanos / 1e6));
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/classify-user-message.js
var require_classify_user_message = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/classify-user-message.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.classifyUserMessage = void 0;
    var json_guards_1 = require_json_guards();
    var KEPT_KINDS = /* @__PURE__ */ new Set([
      "multi_agent.subagent_notification",
      "multi_agent.inter_agent_message",
      "multi_agent.inter_agent_completion_message",
      "shell.user_command"
    ]);
    var KEPT_TAGS = [
      "subagent_notification",
      "user_shell_command",
      "turn_aborted"
    ];
    var CONTEXT_PREFIXES = [
      "<environment_context>",
      "<user_instructions>",
      "# AGENTS.md instructions",
      "<skill>",
      "<codex_internal_context",
      "<goal_context>",
      "<agent_message_board_notification>",
      "<permissions instructions>"
    ];
    var classifyUserMessage = (text, contentItemKinds) => {
      const kinds = ((0, json_guards_1.asArray)(contentItemKinds) ?? []).flatMap((kind) => {
        const value = (0, json_guards_1.asString)(kind);
        return value ? [value] : [];
      });
      if (kinds.length > 0) {
        if (kinds.some((kind) => kind.startsWith("user."))) {
          return { kind: "prompt" };
        }
        const kept = kinds.find((kind) => KEPT_KINDS.has(kind));
        return kept ? { kind: "injected", originKind: kept } : { kind: "context" };
      }
      const trimmed = text.trimStart();
      const tag = KEPT_TAGS.find((name) => trimmed.startsWith(`<${name}>`));
      if (tag) {
        return { kind: "injected", originKind: tag };
      }
      return CONTEXT_PREFIXES.some((prefix) => trimmed.startsWith(prefix)) ? { kind: "context" } : { kind: "prompt" };
    };
    exports.classifyUserMessage = classifyUserMessage;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/content-to-text.js
var require_content_to_text = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/content-to-text.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.contentToText = exports.IMAGE_PLACEHOLDER = void 0;
    var json_guards_1 = require_json_guards();
    exports.IMAGE_PLACEHOLDER = "[image omitted]";
    var AUDIO_PLACEHOLDER = "[audio omitted]";
    var contentToText = (content) => {
      const text = (0, json_guards_1.asString)(content);
      if (text !== null) {
        return text;
      }
      return ((0, json_guards_1.asArray)(content) ?? []).flatMap((item) => {
        const record2 = (0, json_guards_1.asRecord)(item);
        switch (record2?.["type"]) {
          case "input_text":
          case "output_text":
          case "text":
          case "reasoning_text":
          case "summary_text":
            return [(0, json_guards_1.asString)(record2["text"]) ?? ""];
          case "input_image":
          case "image":
            return [exports.IMAGE_PLACEHOLDER];
          case "input_audio":
            return [AUDIO_PLACEHOLDER];
          default:
            return [];
        }
      }).join("\n");
    };
    exports.contentToText = contentToText;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/parse-response-item.js
var require_parse_response_item = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/parse-response-item.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseResponseItem = void 0;
    var json_guards_1 = require_json_guards();
    var classify_user_message_1 = require_classify_user_message();
    var content_to_text_1 = require_content_to_text();
    var parseResponseItem = (item, syntheticId) => {
      switch (item["type"]) {
        case "message":
          return parseMessage(item);
        case "reasoning":
          return [
            {
              kind: "reasoning",
              summary: (0, content_to_text_1.contentToText)(item["summary"]),
              content: (0, content_to_text_1.contentToText)(item["content"]),
              encrypted: (0, json_guards_1.asNonEmptyString)(item["encrypted_content"]) !== null
            }
          ];
        case "function_call":
          return toolCall(item, (0, json_guards_1.asString)(item["call_id"]), {
            arguments: parseArguments(item["arguments"]),
            extra: withDefined({ namespace: (0, json_guards_1.asNonEmptyString)(item["namespace"]) })
          });
        case "custom_tool_call":
          return toolCall(item, (0, json_guards_1.asString)(item["call_id"]), {
            arguments: { input: (0, json_guards_1.asString)(item["input"]) ?? "" },
            extra: withDefined({ namespace: (0, json_guards_1.asNonEmptyString)(item["namespace"]) })
          });
        case "local_shell_call":
          return toolCall(item, (0, json_guards_1.asString)(item["call_id"]) ?? (0, json_guards_1.asString)(item["id"]), {
            name: "local_shell",
            arguments: (0, json_guards_1.asRecord)(item["action"]) ?? {}
          });
        case "tool_search_call":
          return toolCall(item, (0, json_guards_1.asString)(item["call_id"]) ?? syntheticId(), {
            name: "tool_search",
            arguments: (0, json_guards_1.asRecord)(item["arguments"]) ?? {}
          });
        case "web_search_call":
          return toolCall(item, (0, json_guards_1.asString)(item["id"]) ?? syntheticId(), {
            name: "web_search",
            arguments: (0, json_guards_1.asRecord)(item["action"]) ?? {},
            extra: withDefined({ status: (0, json_guards_1.asNonEmptyString)(item["status"]) })
          });
        case "image_generation_call":
          return parseImageGeneration(item, syntheticId);
        case "function_call_output":
        case "custom_tool_call_output":
          return toolOutput((0, json_guards_1.asString)(item["call_id"]), (0, content_to_text_1.contentToText)(item["output"]));
        case "tool_search_output":
          return toolOutput((0, json_guards_1.asString)(item["call_id"]), describeTools(item["tools"]));
        case "agent_message":
          return [
            {
              kind: "user",
              text: (0, content_to_text_1.contentToText)(item["content"]),
              originKind: "agent_message"
            }
          ];
        default:
          return [];
      }
    };
    exports.parseResponseItem = parseResponseItem;
    var parseMessage = (item) => {
      const text = (0, content_to_text_1.contentToText)(item["content"]);
      if (item["role"] === "assistant") {
        return [
          {
            kind: "assistant",
            messageId: (0, json_guards_1.asNonEmptyString)(item["id"]),
            text,
            phase: (0, json_guards_1.asNonEmptyString)(item["phase"])
          }
        ];
      }
      if (item["role"] !== "user") {
        return [];
      }
      const passthrough = (0, json_guards_1.asRecord)(item["internal_chat_message_metadata_passthrough"]);
      const classified = (0, classify_user_message_1.classifyUserMessage)(text, passthrough?.["content_item_kinds"]);
      switch (classified.kind) {
        case "prompt":
          return [{ kind: "user", text, originKind: null }];
        case "injected":
          return [{ kind: "user", text, originKind: classified.originKind }];
        case "context":
          return [];
      }
    };
    var parseImageGeneration = (item, syntheticId) => {
      const callId = (0, json_guards_1.asString)(item["id"]) ?? syntheticId();
      return [
        ...toolCall(item, callId, {
          name: "image_generation",
          arguments: withDefined({
            revised_prompt: (0, json_guards_1.asNonEmptyString)(item["revised_prompt"])
          })
        }),
        ...toolOutput(callId, content_to_text_1.IMAGE_PLACEHOLDER)
      ];
    };
    var toolCall = (item, callId, call) => {
      const name = call.name ?? (0, json_guards_1.asNonEmptyString)(item["name"]);
      if (!callId || !name) {
        return [];
      }
      const toolCallEntry = {
        tool_call_id: callId,
        function_name: name,
        arguments: call.arguments,
        ...call.extra && Object.keys(call.extra).length > 0 ? { extra: call.extra } : {}
      };
      return [{ kind: "tool-call", call: toolCallEntry }];
    };
    var toolOutput = (callId, content) => callId ? [{ kind: "tool-output", callId, content }] : [];
    var parseArguments = (value) => {
      const raw = (0, json_guards_1.asString)(value);
      if (raw === null) {
        return (0, json_guards_1.asRecord)(value) ?? {};
      }
      try {
        return (0, json_guards_1.asRecord)(JSON.parse(raw)) ?? { raw_arguments: raw };
      } catch {
        return { raw_arguments: raw };
      }
    };
    var describeTools = (tools) => ((0, json_guards_1.asArray)(tools) ?? []).map((tool) => {
      const record2 = (0, json_guards_1.asRecord)(tool);
      return (0, json_guards_1.asString)(record2?.["name"]) ?? (0, json_guards_1.asString)(record2?.["type"]) ?? "";
    }).filter((name) => name.length > 0).join("\n");
    var withDefined = (values) => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null));
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/parse-session-meta.js
var require_parse_session_meta = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/parse-session-meta.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseSessionMeta = void 0;
    var json_guards_1 = require_json_guards();
    var parseSessionMeta = (payload) => {
      const source = payload["source"];
      const threadSpawn = (0, json_guards_1.asRecord)((0, json_guards_1.asRecord)((0, json_guards_1.asRecord)(source)?.["subagent"])?.["thread_spawn"]);
      const historyBase = (0, json_guards_1.asRecord)(payload["history_base"]);
      const baseRolloutId = (0, json_guards_1.asNonEmptyString)(historyBase?.["thread_id"]);
      const baseEnd = (0, json_guards_1.asNumber)(historyBase?.["end_ordinal_exclusive"]);
      return {
        threadId: (0, json_guards_1.asNonEmptyString)(payload["id"]),
        sessionId: (0, json_guards_1.asNonEmptyString)(payload["session_id"]),
        parentThreadId: (0, json_guards_1.asNonEmptyString)(payload["parent_thread_id"]) ?? (0, json_guards_1.asNonEmptyString)(threadSpawn?.["parent_thread_id"]),
        forkedFromId: (0, json_guards_1.asNonEmptyString)(payload["forked_from_id"]),
        cwd: (0, json_guards_1.asNonEmptyString)(payload["cwd"]),
        originator: (0, json_guards_1.asNonEmptyString)(payload["originator"]),
        cliVersion: (0, json_guards_1.asNonEmptyString)(payload["cli_version"]),
        source: describeSource(source),
        agentNickname: (0, json_guards_1.asNonEmptyString)(payload["agent_nickname"]) ?? (0, json_guards_1.asNonEmptyString)(threadSpawn?.["agent_nickname"]),
        agentRole: (0, json_guards_1.asNonEmptyString)(payload["agent_role"]) ?? (0, json_guards_1.asNonEmptyString)(threadSpawn?.["agent_role"]),
        agentPath: (0, json_guards_1.asNonEmptyString)(payload["agent_path"]) ?? (0, json_guards_1.asNonEmptyString)(threadSpawn?.["agent_path"]),
        spawnDepth: (0, json_guards_1.asNumber)(threadSpawn?.["depth"]),
        gitBranch: (0, json_guards_1.asNonEmptyString)((0, json_guards_1.asRecord)(payload["git"])?.["branch"]),
        historyBase: baseRolloutId && baseEnd !== null ? { rolloutId: baseRolloutId, endOrdinalExclusive: baseEnd } : null,
        subagentHistoryStartOrdinal: (0, json_guards_1.asNumber)(payload["subagent_history_start_ordinal"])
      };
    };
    exports.parseSessionMeta = parseSessionMeta;
    var describeSource = (source) => {
      const asText = (0, json_guards_1.asNonEmptyString)(source);
      if (asText) {
        return asText;
      }
      const [variant, value] = Object.entries((0, json_guards_1.asRecord)(source) ?? {})[0] ?? [];
      if (!variant) {
        return null;
      }
      const detail = (0, json_guards_1.asString)(value) ?? Object.keys((0, json_guards_1.asRecord)(value) ?? {})[0];
      return detail ? `${variant}_${detail}` : variant;
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/parse-rollout-line.js
var require_parse_rollout_line = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/parse-rollout-line.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseSessionMetaLine = exports.parseRolloutLine = void 0;
    var json_guards_1 = require_json_guards();
    var parse_session_meta_1 = require_parse_session_meta();
    var parseRolloutLine = (rawLine) => {
      let parsed;
      try {
        parsed = (0, json_guards_1.asRecord)(JSON.parse(rawLine));
      } catch {
        return null;
      }
      const type = (0, json_guards_1.asNonEmptyString)(parsed?.["type"]);
      const payload = (0, json_guards_1.asRecord)(parsed?.["payload"]);
      if (!parsed || !type || !payload) {
        return null;
      }
      const timestamp = (0, json_guards_1.asNonEmptyString)(parsed["timestamp"]);
      return {
        timestamp: timestamp && !Number.isNaN(Date.parse(timestamp)) ? timestamp : null,
        ordinal: (0, json_guards_1.asNumber)(parsed["ordinal"]),
        type,
        payload
      };
    };
    exports.parseRolloutLine = parseRolloutLine;
    var parseSessionMetaLine2 = (rawLine) => {
      const line = rawLine ? (0, exports.parseRolloutLine)(rawLine) : null;
      return line?.type === "session_meta" ? (0, parse_session_meta_1.parseSessionMeta)(line.payload) : null;
    };
    exports.parseSessionMetaLine = parseSessionMetaLine2;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/rollout-file-context.js
var require_rollout_file_context = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/rollout-file-context.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.findRevertCutoffs = exports.toPosition = void 0;
    var parse_rollout_line_1 = require_parse_rollout_line();
    var toPosition = (line, context) => ({
      timestamp: line.timestamp,
      copied: line.ordinal !== null && context.copiedBefore !== null && line.ordinal < context.copiedBefore,
      reverted: line.ordinal !== null && context.revertedFrom !== null && line.ordinal >= context.revertedFrom
    });
    exports.toPosition = toPosition;
    var findRevertCutoffs = (files) => {
      const cutoffs = /* @__PURE__ */ new Map();
      const head = files[files.length - 1];
      if (!head) {
        return cutoffs;
      }
      const byRolloutId = /* @__PURE__ */ new Map();
      for (const file of files) {
        byRolloutId.set(file.rolloutId, file);
      }
      const live = /* @__PURE__ */ new Set([head.rolloutId]);
      let current = head;
      while (true) {
        const base = (0, parse_rollout_line_1.parseSessionMetaLine)(firstLineOf(current.text))?.historyBase;
        if (!base || live.has(base.rolloutId)) {
          break;
        }
        const parent = byRolloutId.get(base.rolloutId);
        if (!parent) {
          break;
        }
        live.add(base.rolloutId);
        cutoffs.set(base.rolloutId, base.endOrdinalExclusive);
        current = parent;
      }
      for (const file of files) {
        if (!live.has(file.rolloutId)) {
          cutoffs.set(file.rolloutId, 0);
        }
      }
      return cutoffs;
    };
    exports.findRevertCutoffs = findRevertCutoffs;
    var firstLineOf = (text) => {
      const newline = text.indexOf("\n");
      return newline >= 0 ? text.slice(0, newline) : text;
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/thread-metadata.js
var require_thread_metadata = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/thread-metadata.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.recordTimestamp = exports.recordSessionMeta = exports.createEmptyMetadata = void 0;
    var createEmptyMetadata = () => ({
      meta: null,
      cliVersion: null,
      cwd: null,
      gitBranches: [],
      collaborationModes: [],
      startedAt: null,
      endedAt: null,
      malformedLineCount: 0
    });
    exports.createEmptyMetadata = createEmptyMetadata;
    var recordSessionMeta = (metadata, meta) => {
      metadata.meta ??= meta;
      metadata.cliVersion = meta.cliVersion ?? metadata.cliVersion;
      metadata.cwd ??= meta.cwd;
      if (meta.gitBranch && !metadata.gitBranches.includes(meta.gitBranch)) {
        metadata.gitBranches.push(meta.gitBranch);
      }
    };
    exports.recordSessionMeta = recordSessionMeta;
    var recordTimestamp = (metadata, timestamp) => {
      if (!timestamp) {
        return;
      }
      if (!metadata.startedAt || timestamp < metadata.startedAt) {
        metadata.startedAt = timestamp;
      }
      if (!metadata.endedAt || timestamp > metadata.endedAt) {
        metadata.endedAt = timestamp;
      }
    };
    exports.recordTimestamp = recordTimestamp;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/parse-thread.js
var require_parse_thread = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/parse-thread.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseThread = void 0;
    var json_guards_1 = require_json_guards();
    var parse_event_msg_1 = require_parse_event_msg();
    var parse_response_item_1 = require_parse_response_item();
    var parse_rollout_line_1 = require_parse_rollout_line();
    var parse_session_meta_1 = require_parse_session_meta();
    var parse_token_usage_1 = require_parse_token_usage();
    var rollout_file_context_1 = require_rollout_file_context();
    var thread_metadata_1 = require_thread_metadata();
    var parseThread = (files) => {
      const revertCutoffs = (0, rollout_file_context_1.findRevertCutoffs)(files);
      const parsed = {
        entries: [],
        metadata: (0, thread_metadata_1.createEmptyMetadata)(),
        events: (0, parse_event_msg_1.createEventMsgState)()
      };
      let syntheticIdCount = 0;
      const syntheticId = () => `codex-item-${++syntheticIdCount}`;
      for (const file of files) {
        const context = {
          revertedFrom: revertCutoffs.get(file.rolloutId) ?? null,
          copiedBefore: null,
          sawSessionMeta: false
        };
        for (const rawLine of file.text.split("\n")) {
          if (!rawLine.trim()) {
            continue;
          }
          const line = (0, parse_rollout_line_1.parseRolloutLine)(rawLine);
          if (!line) {
            parsed.metadata.malformedLineCount++;
            continue;
          }
          const position = (0, rollout_file_context_1.toPosition)(line, context);
          if (!position.copied) {
            (0, thread_metadata_1.recordTimestamp)(parsed.metadata, line.timestamp);
          }
          for (const body of toEntries(line, parsed, context, syntheticId)) {
            (0, parse_event_msg_1.recordSpawnFromOutput)(body, parsed.events);
            parsed.entries.push({ ...body, ...position });
          }
        }
      }
      return parsed;
    };
    exports.parseThread = parseThread;
    var toEntries = (line, parsed, context, syntheticId) => {
      const { payload } = line;
      switch (line.type) {
        case "session_meta":
          if (!context.sawSessionMeta) {
            context.sawSessionMeta = true;
            const meta = (0, parse_session_meta_1.parseSessionMeta)(payload);
            context.copiedBefore = meta.subagentHistoryStartOrdinal;
            (0, thread_metadata_1.recordSessionMeta)(parsed.metadata, meta);
          }
          return [];
        case "turn_context":
          return [parseTurnContext(payload, parsed.metadata)];
        case "response_item":
          return (0, parse_response_item_1.parseResponseItem)(payload, syntheticId);
        case "event_msg":
          return (0, parse_event_msg_1.parseEventMsg)(payload, parsed.events);
        case "token_usage_record": {
          parsed.events.usageRecordPending = true;
          const usage = (0, parse_token_usage_1.parseTokenUsage)(payload["usage"]);
          const responseId = (0, json_guards_1.asNonEmptyString)(payload["response_id"]);
          return usage ? [{ kind: "usage", usage, responseId }] : [];
        }
        case "compacted":
          return [
            { kind: "compaction", summary: (0, json_guards_1.asString)(payload["message"]) ?? "" }
          ];
        case "inter_agent_communication":
          return [
            {
              kind: "user",
              text: (0, json_guards_1.asString)(payload["content"]) ?? "",
              originKind: "inter_agent_communication"
            }
          ];
        default:
          return [];
      }
    };
    var parseTurnContext = (payload, metadata) => {
      const collaborationMode = (0, json_guards_1.asNonEmptyString)((0, json_guards_1.asRecord)(payload["collaboration_mode"])?.["mode"]);
      if (collaborationMode && !metadata.collaborationModes.includes(collaborationMode)) {
        metadata.collaborationModes.push(collaborationMode);
      }
      const cwd = (0, json_guards_1.asNonEmptyString)(payload["cwd"]);
      metadata.cwd ??= cwd;
      return {
        kind: "turn-context",
        model: (0, json_guards_1.asNonEmptyString)(payload["model"]),
        effort: (0, json_guards_1.asNonEmptyString)(payload["effort"])
      };
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/convert-codex-thread.js
var require_convert_codex_thread = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/convert-codex-thread.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.convertCodexThread = void 0;
    var build_leaf_trajectory_1 = require_build_leaf_trajectory();
    var token_totals_1 = require_token_totals();
    var build_codex_steps_1 = require_build_codex_steps();
    var parse_thread_1 = require_parse_thread();
    var CODEX_AGENT_NAME = "codex";
    var convertCodexThread = ({ files, sessionId, trajectoryId, extra }) => {
      const { entries: entries2, metadata, events } = (0, parse_thread_1.parseThread)(files);
      const steps = (0, build_codex_steps_1.buildCodexSteps)(entries2, events);
      const totals = (0, token_totals_1.sumStepTokens)(steps);
      const trajectory = (0, build_leaf_trajectory_1.buildLeafTrajectory)({
        sessionId,
        trajectoryId,
        agentName: CODEX_AGENT_NAME,
        agentVersion: metadata.cliVersion ?? "unknown",
        steps,
        totals,
        extra: {
          ...extra,
          ...metadata.malformedLineCount > 0 ? { malformed_line_count: metadata.malformedLineCount } : {}
        }
      });
      return { trajectory, metadata, totals, spawnCallIds: events.spawnCallIds };
    };
    exports.convertCodexThread = convertCodexThread;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/session-stats.js
var require_session_stats = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/session-stats.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.buildSessionStats = void 0;
    var buildSessionStats = ({ main, all, gitBranch, title, models, stepCount, subagentCount, totals, activity }) => {
      const starts = all.flatMap((m) => m.startedAt ? [m.startedAt] : []);
      const ends = all.flatMap((m) => m.endedAt ? [m.endedAt] : []);
      return {
        cwd: main.cwd,
        gitBranch,
        gitBranches: main.gitBranches.length > 0 ? main.gitBranches : gitBranch ? [gitBranch] : [],
        pullRequests: [],
        agentVersion: main.cliVersion,
        entrypoint: main.meta?.originator ?? null,
        permissionModes: main.collaborationModes,
        title,
        models,
        startedAt: starts.sort()[0] ?? null,
        endedAt: ends.sort().at(-1) ?? null,
        stepCount,
        subagentCount,
        totals,
        reportedCostUsd: null,
        activity
      };
    };
    exports.buildSessionStats = buildSessionStats;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/convert-codex-session.js
var require_convert_codex_session = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/convert-codex-session.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.convertCodexSession = void 0;
    var activity_stats_1 = require_activity_stats();
    var link_subagent_1 = require_link_subagent();
    var title_from_prompt_1 = require_title_from_prompt();
    var token_totals_1 = require_token_totals();
    var convert_codex_thread_1 = require_convert_codex_thread();
    var session_stats_1 = require_session_stats();
    var convertCodexSession2 = (input, converterVersion) => {
      const { sessionId } = input;
      const main = (0, convert_codex_thread_1.convertCodexThread)({
        files: input.root,
        sessionId,
        trajectoryId: null,
        extra: {}
      });
      const subagents = input.subagents.map((subagent) => convertSubagent(sessionId, subagent.threadId, subagent.files));
      const all = [main, ...subagents.map(({ converted }) => converted)];
      const subagentTrajectories = subagents.map(({ converted }) => converted.trajectory);
      const allTrajectories = [main.trajectory, ...subagentTrajectories];
      linkSubagents(all, subagents, allTrajectories, sessionId);
      const totals = all.map((c) => c.totals).reduce(token_totals_1.addTokenTotals);
      const { meta } = main.metadata;
      const title = input.threadName ?? (0, title_from_prompt_1.titleFromPrompt)(firstPrompt(main.trajectory));
      const gitBranch = main.metadata.gitBranches.at(-1) ?? input.readFallbackGitBranch(main.metadata.cwd);
      const root = {
        ...main.trajectory,
        notes: `Converted from Codex rollout files by meticulous-agent-traces ${converterVersion}. final_metrics totals include every embedded subagent trajectory; total_steps counts root steps only.`,
        final_metrics: {
          total_prompt_tokens: totals.promptTokens,
          total_completion_tokens: totals.completionTokens,
          total_cached_tokens: totals.cachedTokens,
          total_steps: main.trajectory.steps.length,
          extra: {
            includes_subagent_trajectories: true,
            total_cache_creation_tokens: totals.cacheCreationTokens,
            total_steps_including_subagents: allTrajectories.reduce((sum, trajectory) => sum + trajectory.steps.length, 0)
          }
        },
        extra: {
          ...main.trajectory.extra,
          cwd: main.metadata.cwd,
          gitBranch,
          title,
          originator: meta?.originator ?? null,
          source: meta?.source ?? null,
          ...meta?.forkedFromId ? { forked_from_id: meta.forkedFromId } : {}
        },
        ...subagentTrajectories.length > 0 ? { subagent_trajectories: subagentTrajectories } : {}
      };
      return {
        trajectory: root,
        stats: (0, session_stats_1.buildSessionStats)({
          main: main.metadata,
          all: all.map((c) => c.metadata),
          gitBranch,
          title,
          models: (0, token_totals_1.countModels)(allTrajectories).map(([model]) => model),
          stepCount: main.trajectory.steps.length,
          subagentCount: subagents.length,
          totals,
          activity: (0, activity_stats_1.computeActivityStats)(root, allTrajectories)
        })
      };
    };
    exports.convertCodexSession = convertCodexSession2;
    var convertSubagent = (sessionId, threadId, files) => {
      const trajectoryId = `agent-${threadId}`;
      const converted = (0, convert_codex_thread_1.convertCodexThread)({
        files,
        sessionId,
        trajectoryId,
        extra: {}
      });
      const meta = converted.metadata.meta;
      converted.trajectory.extra = {
        ...converted.trajectory.extra,
        agent_id: threadId,
        agent_nickname: meta?.agentNickname ?? null,
        agent_role: meta?.agentRole ?? null,
        agent_path: meta?.agentPath ?? null,
        parent_thread_id: meta?.parentThreadId ?? null,
        spawn_depth: meta?.spawnDepth ?? null,
        source: meta?.source ?? null
      };
      return { threadId, trajectoryId, converted };
    };
    var linkSubagents = (all, subagents, allTrajectories, sessionId) => {
      const spawnCallIds = new Map(all.flatMap((c) => [...c.spawnCallIds]));
      for (const { threadId, trajectoryId, converted } of subagents) {
        const callId = spawnCallIds.get(threadId);
        const meta = converted.metadata.meta;
        if (callId) {
          (0, link_subagent_1.linkSubagentToToolCall)(allTrajectories, callId, {
            trajectory_id: trajectoryId,
            session_id: sessionId,
            extra: {
              agent_nickname: meta?.agentNickname ?? null,
              agent_role: meta?.agentRole ?? null
            }
          });
        }
      }
    };
    var firstPrompt = (trajectory) => {
      const step = trajectory.steps.find((candidate) => candidate.source === "user" && !candidate.is_copied_context && candidate.extra?.["origin_kind"] === void 0 && candidate.extra?.["is_compact_summary"] !== true);
      return typeof step?.message === "string" ? step.message : null;
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/rollout-file-name.js
var require_rollout_file_name = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/rollout-file-name.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseRolloutFileName = void 0;
    var UUID = "[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}";
    var ROLLOUT_FILE_NAME_REGEX = new RegExp(`^rollout-(\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2})-(${UUID})(?:_(${UUID}))?\\.jsonl$`);
    var parseRolloutFileName3 = (name) => {
      const match = ROLLOUT_FILE_NAME_REGEX.exec(name);
      const [, timestamp, threadId, rolloutId] = match ?? [];
      if (!timestamp || !threadId) {
        return null;
      }
      return { timestamp, threadId, rolloutId: rolloutId ?? threadId };
    };
    exports.parseRolloutFileName = parseRolloutFileName3;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/build-codex-payload.js
var require_build_codex_payload = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/build-codex-payload.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.buildCodexPayload = void 0;
    var path_1 = __require("path");
    var read_git_branch_1 = require_read_git_branch();
    var convert_codex_session_1 = require_convert_codex_session();
    var rollout_file_name_1 = require_rollout_file_name();
    var buildCodexPayload = ({ sessionId, root, subagents, threadName }, converterVersion) => {
      const { trajectory, stats } = (0, convert_codex_session_1.convertCodexSession)({
        sessionId,
        root: toTexts(root),
        subagents: subagents.map((thread) => ({
          threadId: thread.threadId,
          files: toTexts(thread)
        })),
        threadName,
        readFallbackGitBranch: read_git_branch_1.readGitBranch
      }, converterVersion);
      return {
        envelope: {
          envelopeVersion: 1,
          agent: "codex",
          sessionId,
          projectDirName: null,
          files: [root, ...subagents].flatMap((thread) => thread.files)
        },
        trajectory,
        stats
      };
    };
    exports.buildCodexPayload = buildCodexPayload;
    var toTexts = ({ threadId, files }) => files.map((file) => ({
      rolloutId: (0, rollout_file_name_1.parseRolloutFileName)((0, path_1.basename)(file.relativePath))?.rolloutId ?? threadId,
      text: file.content
    }));
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/codex-home-layout.js
var require_codex_home_layout = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/codex-home-layout.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.CODEX_SESSION_INDEX_FILE = exports.CODEX_ROLLOUT_DIRS = void 0;
    exports.CODEX_ROLLOUT_DIRS = ["sessions", "archived_sessions"];
    exports.CODEX_SESSION_INDEX_FILE = "session_index.jsonl";
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/read-codex-thread-name.js
var require_read_codex_thread_name = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/read-codex-thread-name.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.readCodexThreadName = void 0;
    var promises_1 = __require("fs/promises");
    var path_1 = __require("path");
    var json_guards_1 = require_json_guards();
    var codex_home_layout_1 = require_codex_home_layout();
    var readCodexThreadName = async (codexHome, threadId) => {
      let text;
      try {
        text = await (0, promises_1.readFile)((0, path_1.join)(codexHome, codex_home_layout_1.CODEX_SESSION_INDEX_FILE), "utf8");
      } catch {
        return null;
      }
      let name = null;
      for (const line of text.split("\n")) {
        if (!line.includes(threadId)) {
          continue;
        }
        try {
          const entry = (0, json_guards_1.asRecord)(JSON.parse(line));
          if (entry?.["id"] === threadId) {
            name = (0, json_guards_1.asNonEmptyString)(entry["thread_name"]) ?? name;
          }
        } catch {
        }
      }
      return name;
    };
    exports.readCodexThreadName = readCodexThreadName;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/codex/strip-codex-tool-outputs.js
var require_strip_codex_tool_outputs = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/codex/strip-codex-tool-outputs.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.stripCodexToolOutputs = void 0;
    var rewrite_raw_file_1 = require_rewrite_raw_file();
    var tool_output_filter_1 = require_tool_output_filter();
    var json_guards_1 = require_json_guards();
    var KEPT_EVENT_KEYS = /* @__PURE__ */ new Set([
      "type",
      "id",
      "call_id",
      "turn_id",
      "status",
      "exit_code",
      "duration",
      "success",
      "process_id",
      "new_thread_id",
      "sender_thread_id",
      "receiver_thread_id",
      "internal_chat_message_metadata_passthrough"
    ]);
    var KEPT_ITEM_KEYS = /* @__PURE__ */ new Set([
      "type",
      "id",
      "status",
      "exit_code",
      "duration_ms",
      "command",
      "cwd",
      "process_id",
      "source",
      "tool",
      "server",
      "arguments",
      "sender_thread_id",
      "receiver_thread_ids"
    ]);
    var stripCodexToolOutputs = (files, filter) => {
      const namesByCallId = collectCallNames(files);
      const isExcluded = (callId) => !!callId && filter.isExcluded({ callId, names: [namesByCallId.get(callId)] });
      return files.map((file) => (0, rewrite_raw_file_1.rewriteJsonLinesFile)(file, (line) => {
        let changed = false;
        (0, rewrite_raw_file_1.forEachObject)(line, (object) => {
          changed = stripObject(object, isExcluded) || changed;
        });
        return changed;
      }));
    };
    exports.stripCodexToolOutputs = stripCodexToolOutputs;
    var stripObject = (object, isExcluded) => {
      const type = (0, json_guards_1.asString)(object["type"]) ?? "";
      const item = (0, json_guards_1.asRecord)(object["item"]);
      if (type.startsWith("item_") && item) {
        if (!isExcluded((0, json_guards_1.asNonEmptyString)(item["id"]))) {
          return false;
        }
        (0, rewrite_raw_file_1.keepOnly)(item, KEPT_ITEM_KEYS, { output: tool_output_filter_1.EXCLUDED_TOOL_OUTPUT });
        return true;
      }
      if (type.endsWith("_call") || type.endsWith("_begin") || !isExcluded((0, json_guards_1.asNonEmptyString)(object["call_id"]))) {
        return false;
      }
      (0, rewrite_raw_file_1.keepOnly)(object, KEPT_EVENT_KEYS, { output: tool_output_filter_1.EXCLUDED_TOOL_OUTPUT });
      return true;
    };
    var collectCallNames = (files) => {
      const names = /* @__PURE__ */ new Map();
      for (const file of files) {
        for (const line of file.content.split("\n")) {
          if (!line.includes('"call_id"')) {
            continue;
          }
          try {
            (0, rewrite_raw_file_1.forEachObject)(JSON.parse(line), (object) => {
              const callId = (0, json_guards_1.asNonEmptyString)(object["call_id"]);
              const name = (0, json_guards_1.asNonEmptyString)(object["name"]);
              if (callId && name) {
                names.set(callId, name);
              }
            });
          } catch {
          }
        }
      }
      return names;
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/convert/decode-project-dir-name.js
var require_decode_project_dir_name = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/convert/decode-project-dir-name.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.decodeProjectDirName = void 0;
    var fs_1 = __require("fs");
    var path_1 = __require("path");
    var MAX_DIRECTORIES_READ = 200;
    var decodeProjectDirName = (name) => {
      if (!name) {
        return null;
      }
      const budget = { remaining: MAX_DIRECTORIES_READ };
      const drive = /^([A-Za-z])-(.+)$/.exec(name);
      if (process.platform === "win32" && drive) {
        return findPath(`${drive[1]}:\\`, drive[2] ?? "", budget);
      }
      return findPath("/", name, budget);
    };
    exports.decodeProjectDirName = decodeProjectDirName;
    var findPath = (dir, remaining, budget) => {
      if (remaining.length === 0) {
        return dir;
      }
      if (budget.remaining-- <= 0) {
        return null;
      }
      for (const entry of listDirectories(dir)) {
        const encoded = encodeSegment(entry);
        if (encoded.length === 0) {
          continue;
        }
        const rest = remaining === encoded ? "" : remaining.startsWith(`${encoded}-`) ? remaining.slice(encoded.length + 1) : null;
        const found = rest === null ? null : findPath((0, path_1.join)(dir, entry), rest, budget);
        if (found) {
          return found;
        }
      }
      return null;
    };
    var encodeSegment = (segment) => segment.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    var listDirectories = (dir) => {
      try {
        return (0, fs_1.readdirSync)(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory() || entry.isSymbolicLink()).map((entry) => entry.name).sort();
      } catch {
        return [];
      }
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/convert/collect-cursor-metadata.js
var require_collect_cursor_metadata = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/convert/collect-cursor-metadata.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.collectCursorMetadata = void 0;
    var json_guards_1 = require_json_guards();
    var decode_project_dir_name_1 = require_decode_project_dir_name();
    var collectCursorMetadata = ({ events, transcript, transcriptMtimeMs, projectDirName }) => {
      const metadata = {
        cwd: null,
        agentVersion: null,
        composerModes: [],
        startedAt: null,
        endedAt: null,
        isBackgroundAgent: false
      };
      for (const { event } of events) {
        const payload = event?.payload;
        if (!payload) {
          continue;
        }
        const workspaceRoot = (0, json_guards_1.asNonEmptyString)((0, json_guards_1.asArray)(payload["workspace_roots"])?.[0]);
        metadata.cwd ??= event.projectDir ?? workspaceRoot;
        metadata.agentVersion = (0, json_guards_1.asNonEmptyString)(payload["cursor_version"]) ?? metadata.agentVersion;
        const mode = (0, json_guards_1.asNonEmptyString)(payload["composer_mode"]);
        if (mode && !metadata.composerModes.includes(mode)) {
          metadata.composerModes.push(mode);
        }
        metadata.isBackgroundAgent ||= payload["is_background_agent"] === true;
      }
      metadata.cwd ??= (0, decode_project_dir_name_1.decodeProjectDirName)(projectDirName);
      const activityTimes = [
        ...events.map(({ timestamp }) => timestamp),
        ...(transcript?.entries ?? []).flatMap((entry) => entry.kind === "user" && entry.timestamp ? [entry.timestamp] : [])
      ];
      const endTimes = [
        ...activityTimes,
        ...transcriptMtimeMs !== null ? [new Date(transcriptMtimeMs).toISOString()] : []
      ];
      metadata.startedAt = activityTimes.sort()[0] ?? null;
      metadata.endedAt = endTimes.sort().at(-1) ?? null;
      return metadata;
    };
    exports.collectCursorMetadata = collectCursorMetadata;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/merge/match-weights.js
var require_match_weights = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/merge/match-weights.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.canonicalToolName = exports.toolMatchWeight = exports.promptsMatch = exports.normalizeText = void 0;
    var MIN_CONTAINED_PROMPT_CHARS = 20;
    var TOOL_NAME_ALIASES = {
      strreplace: "write",
      edit: "write",
      multiedit: "write",
      applypatch: "write",
      editnotebook: "write",
      bash: "shell",
      runterminalcommand: "shell",
      runterminalcmd: "shell",
      readfile: "read",
      rg: "grep",
      ripgrep: "grep",
      glob: "list",
      ls: "list",
      deletefile: "delete",
      webfetch: "fetch",
      agent: "task",
      subagent: "task"
    };
    var TOOL_WEIGHT_SAME_NAME = 4;
    var TOOL_WEIGHT_ALIAS = 3;
    var TOOL_WEIGHT_POSITION_ONLY = 1;
    var normalizeText = (text) => text.replace(/\s+/g, " ").trim();
    exports.normalizeText = normalizeText;
    var promptsMatch = (transcriptText, prompt) => {
      const a = (0, exports.normalizeText)(transcriptText);
      const b = (0, exports.normalizeText)(prompt);
      if (a.length === 0 || b.length === 0) {
        return false;
      }
      const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
      return shorter === longer || shorter.length >= MIN_CONTAINED_PROMPT_CHARS && longer.includes(shorter);
    };
    exports.promptsMatch = promptsMatch;
    var toolMatchWeight = (transcriptName, hookName) => {
      if (transcriptName.toLowerCase() === hookName.toLowerCase()) {
        return TOOL_WEIGHT_SAME_NAME;
      }
      return (0, exports.canonicalToolName)(transcriptName) === (0, exports.canonicalToolName)(hookName) ? TOOL_WEIGHT_ALIAS : TOOL_WEIGHT_POSITION_ONLY;
    };
    exports.toolMatchWeight = toolMatchWeight;
    var canonicalToolName = (name) => {
      const lower = name.toLowerCase().replace(/^mcp:/, "").replace(/[^a-z0-9]/g, "");
      return TOOL_NAME_ALIASES[lower] ?? lower;
    };
    exports.canonicalToolName = canonicalToolName;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/merge/align-sequences.js
var require_align_sequences = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/merge/align-sequences.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.alignSequences = void 0;
    var MAX_TABLE_CELLS = 4e6;
    var GREEDY_LOOKAHEAD = 200;
    var alignSequences = (a, b, weight) => {
      if (a.length === 0 || b.length === 0) {
        return [];
      }
      if ((a.length + 1) * (b.length + 1) > MAX_TABLE_CELLS) {
        return alignGreedily(a, b, weight);
      }
      const width = b.length + 1;
      const scores = new Int32Array((a.length + 1) * width);
      const at = (i2, j2) => scores[i2 * width + j2] ?? 0;
      for (let i2 = 1; i2 <= a.length; i2++) {
        for (let j2 = 1; j2 <= b.length; j2++) {
          const pairWeight = weight(a[i2 - 1], b[j2 - 1]);
          const skip = Math.max(at(i2 - 1, j2), at(i2, j2 - 1));
          scores[i2 * width + j2] = pairWeight > 0 ? Math.max(skip, at(i2 - 1, j2 - 1) + pairWeight) : skip;
        }
      }
      const pairs = [];
      let i = a.length;
      let j = b.length;
      while (i > 0 && j > 0) {
        const pairWeight = weight(a[i - 1], b[j - 1]);
        if (pairWeight > 0 && at(i, j) === at(i - 1, j - 1) + pairWeight) {
          pairs.push([i - 1, j - 1]);
          i--;
          j--;
        } else if (at(i, j) === at(i - 1, j)) {
          i--;
        } else {
          j--;
        }
      }
      return pairs.reverse();
    };
    exports.alignSequences = alignSequences;
    var alignGreedily = (a, b, weight) => {
      const pairs = [];
      let next = 0;
      a.forEach((item, i) => {
        const end = Math.min(b.length, next + GREEDY_LOOKAHEAD);
        for (let j = next; j < end; j++) {
          if (weight(item, b[j]) > 0) {
            pairs.push([i, j]);
            next = j + 1;
            return;
          }
        }
      });
      return pairs;
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/merge/align-anchors.js
var require_align_anchors = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/merge/align-anchors.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.alignAnchors = exports.toolUseKey = void 0;
    var align_sequences_1 = require_align_sequences();
    var match_weights_1 = require_match_weights();
    var toolUseKey = (entryIndex, useIndex) => `${entryIndex}:${useIndex}`;
    exports.toolUseKey = toolUseKey;
    var alignAnchors = (entries2, events) => {
      const matches = {
        entryByEvent: /* @__PURE__ */ new Map(),
        promptEventByEntry: /* @__PURE__ */ new Map(),
        toolEventByUse: /* @__PURE__ */ new Map()
      };
      const promptPairs = alignPrompts(entries2, events);
      for (const [entryIndex, eventIndex] of promptPairs) {
        matches.promptEventByEntry.set(entryIndex, eventIndex);
        matches.entryByEvent.set(eventIndex, entryIndex);
      }
      const entryBounds = [
        0,
        ...promptPairs.map(([entry]) => entry),
        entries2.length
      ];
      const eventBounds = [
        0,
        ...promptPairs.map(([, event]) => event),
        events.length
      ];
      for (let segment = 0; segment < entryBounds.length - 1; segment++) {
        alignSegmentTools(entries2, events, [entryBounds[segment] ?? 0, entryBounds[segment + 1] ?? 0], [eventBounds[segment] ?? 0, eventBounds[segment + 1] ?? 0], matches);
      }
      return matches;
    };
    exports.alignAnchors = alignAnchors;
    var alignPrompts = (entries2, events) => {
      const userEntries = indexesWhere(entries2, (entry) => entry.kind === "user");
      const promptEvents = indexesWhere(events, (event) => event.kind === "prompt");
      const pairs = (0, align_sequences_1.alignSequences)(userEntries, promptEvents, (entryIndex, eventIndex) => {
        const entry = entries2[entryIndex];
        const event = events[eventIndex];
        return entry?.kind === "user" && event?.kind === "prompt" && (0, match_weights_1.promptsMatch)(entry.text, event.prompt) ? 1 : 0;
      });
      return pairs.map(([a, b]) => [userEntries[a] ?? 0, promptEvents[b] ?? 0]);
    };
    var alignSegmentTools = (entries2, events, [entryStart, entryEnd], [eventStart, eventEnd], matches) => {
      const uses = [];
      for (let entryIndex = entryStart; entryIndex < entryEnd; entryIndex++) {
        const entry = entries2[entryIndex];
        if (entry?.kind === "assistant") {
          entry.toolUses.forEach((use, useIndex) => uses.push({ entryIndex, useIndex, name: use.name }));
        }
      }
      const toolEvents = [];
      for (let eventIndex = eventStart; eventIndex < eventEnd; eventIndex++) {
        const event = events[eventIndex];
        if (event?.kind === "tool") {
          toolEvents.push({ eventIndex, name: event.toolName });
        }
      }
      for (const [a, b] of (0, align_sequences_1.alignSequences)(uses, toolEvents, (use, event) => (0, match_weights_1.toolMatchWeight)(use.name, event.name))) {
        const use = uses[a];
        const event = toolEvents[b];
        if (use && event) {
          matches.toolEventByUse.set((0, exports.toolUseKey)(use.entryIndex, use.useIndex), event.eventIndex);
          matches.entryByEvent.set(event.eventIndex, use.entryIndex);
        }
      }
    };
    var indexesWhere = (items, predicate) => items.flatMap((item, index) => predicate(item) ? [index] : []);
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/merge/claim-text-events.js
var require_claim_text_events = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/merge/claim-text-events.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.claimTextEvents = void 0;
    var match_weights_1 = require_match_weights();
    var claimTextEvents = (entries2, events, matches) => {
      const claims = {
        thoughtsByEntry: /* @__PURE__ */ new Map(),
        responsesByEntry: /* @__PURE__ */ new Map()
      };
      const upperBounds = nextPairedEntries(events.length, matches, entries2.length - 1);
      let anchor = -1;
      events.forEach((event, eventIndex) => {
        const paired = matches.entryByEvent.get(eventIndex);
        if (paired !== void 0) {
          anchor = Math.max(anchor, paired);
          return;
        }
        if (event.kind !== "thought" && event.kind !== "response") {
          return;
        }
        const upper = upperBounds[eventIndex] ?? entries2.length - 1;
        const window = {
          anchor: anchor >= 0 ? anchor : lastUserEntryAtOrBefore(entries2, upper),
          upper
        };
        const target = event.kind === "thought" ? findThoughtEntry(entries2, event.text, window, claims.thoughtsByEntry) : findResponseEntry(entries2, event.text, window);
        if (target !== null) {
          const byEntry = event.kind === "thought" ? claims.thoughtsByEntry : claims.responsesByEntry;
          byEntry.set(target, [...byEntry.get(target) ?? [], eventIndex]);
          matches.entryByEvent.set(eventIndex, target);
          anchor = Math.max(anchor, target);
        }
      });
      return claims;
    };
    exports.claimTextEvents = claimTextEvents;
    var findThoughtEntry = (entries2, text, { anchor, upper }, thoughtsByEntry) => {
      const needle = (0, match_weights_1.normalizeText)(text);
      if (needle.length === 0) {
        return null;
      }
      const candidates = assistantEntriesIn(entries2, Math.max(anchor, 0), upper);
      const containing = candidates.find(([, entry]) => (0, match_weights_1.normalizeText)(`${entry.text} ${entry.reasoning ?? ""}`).includes(needle));
      if (containing) {
        return containing[0];
      }
      const turnEnd = nextUserEntry(entries2, Math.max(anchor, 0));
      const redacted = candidates.find(([index, entry]) => index > anchor && index < turnEnd && entry.reasoningRedacted && !thoughtsByEntry.has(index));
      return redacted?.[0] ?? null;
    };
    var findResponseEntry = (entries2, text, { anchor, upper }) => {
      const from = Math.max(anchor, 0);
      const turnEnd = nextUserEntry(entries2, Math.max(anchor, 0));
      const candidates = assistantEntriesIn(entries2, from, Math.min(upper, turnEnd - 1));
      const needle = (0, match_weights_1.normalizeText)(text);
      const containing = [...candidates].reverse().find(([, entry]) => needle.length > 0 && (0, match_weights_1.normalizeText)(entry.text).includes(needle));
      if (containing) {
        return containing[0];
      }
      const turnFinished = turnEnd < entries2.length || entries2.slice(from, turnEnd).some((entry) => entry.kind === "turn_ended");
      return turnFinished ? candidates.at(-1)?.[0] ?? null : null;
    };
    var assistantEntriesIn = (entries2, from, to) => {
      const found = [];
      for (let index = from; index <= to && index < entries2.length; index++) {
        const entry = entries2[index];
        if (entry?.kind === "assistant") {
          found.push([index, entry]);
        }
      }
      return found;
    };
    var lastUserEntryAtOrBefore = (entries2, index) => {
      for (let candidate = Math.min(index, entries2.length - 1); candidate >= 0; candidate--) {
        if (entries2[candidate]?.kind === "user") {
          return candidate;
        }
      }
      return -1;
    };
    var nextUserEntry = (entries2, after) => {
      const index = entries2.findIndex((entry, i) => i > after && entry.kind === "user");
      return index === -1 ? entries2.length : index;
    };
    var nextPairedEntries = (eventCount, matches, fallback) => {
      const bounds = new Array(eventCount).fill(fallback);
      let next = fallback;
      for (let index = eventCount - 1; index >= 0; index--) {
        bounds[index] = next;
        const paired = matches.entryByEvent.get(index);
        if (paired !== void 0) {
          next = paired;
        }
      }
      return bounds;
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/merge/build-cursor-timeline.js
var require_build_cursor_timeline = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/merge/build-cursor-timeline.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.buildCursorTimeline = void 0;
    var assert_never_1 = require_assert_never();
    var align_anchors_1 = require_align_anchors();
    var claim_text_events_1 = require_claim_text_events();
    var buildCursorTimeline = (entries2, events) => {
      const matches = (0, align_anchors_1.alignAnchors)(entries2, events);
      const claims = (0, claim_text_events_1.claimTextEvents)(entries2, events, matches);
      const unpairedAfterEntry = placeUnpairedEvents(entries2, events, matches);
      const timeline = [
        ...unpairedAfterEntry.get(-1) ?? []
      ];
      entries2.forEach((entry, index) => {
        timeline.push(toItem(entry, index, events, matches, claims));
        timeline.push(...unpairedAfterEntry.get(index) ?? []);
      });
      return timeline;
    };
    exports.buildCursorTimeline = buildCursorTimeline;
    var placeUnpairedEvents = (entries2, events, matches) => {
      const placed = /* @__PURE__ */ new Map();
      const firstPaired = events.findIndex((_, eventIndex) => matches.entryByEvent.has(eventIndex));
      let anchor = (matches.entryByEvent.get(firstPaired) ?? entries2.length) - 1;
      events.forEach((event, eventIndex) => {
        const paired = matches.entryByEvent.get(eventIndex);
        if (paired !== void 0) {
          anchor = Math.max(anchor, paired);
          return;
        }
        const after = event.kind === "stop" && anchor >= 0 ? endOfTurn(entries2, anchor) : anchor;
        placed.set(after, [...placed.get(after) ?? [], { kind: "event", event }]);
      });
      return placed;
    };
    var endOfTurn = (entries2, from) => {
      for (let index = from + 1; index < entries2.length; index++) {
        const kind = entries2[index]?.kind;
        if (kind === "turn_ended") {
          return index;
        }
        if (kind === "user") {
          return index - 1;
        }
      }
      return entries2.length - 1;
    };
    var toItem = (entry, index, events, matches, claims) => {
      switch (entry.kind) {
        case "user": {
          const [event] = pickEvents(events, [matches.promptEventByEntry.get(index)], "prompt");
          return { kind: "prompt", entry, event: event ?? null };
        }
        case "assistant":
          return {
            kind: "message",
            entry,
            toolEvents: entry.toolUses.map((_, useIndex) => {
              const eventIndex = matches.toolEventByUse.get((0, align_anchors_1.toolUseKey)(index, useIndex));
              return pickEvents(events, [eventIndex], "tool")[0] ?? null;
            }),
            thoughts: pickEvents(events, claims.thoughtsByEntry.get(index) ?? [], "thought"),
            responses: pickEvents(events, claims.responsesByEntry.get(index) ?? [], "response")
          };
        case "turn_ended":
          return { kind: "turn_ended", entry };
        default:
          return (0, assert_never_1.assertNever)(entry);
      }
    };
    var pickEvents = (events, indexes, kind) => indexes.flatMap((eventIndex) => {
      const event = eventIndex === void 0 ? void 0 : events[eventIndex];
      return event?.kind === kind ? [event] : [];
    });
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/steps/cursor-step-context.js
var require_cursor_step_context = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/steps/cursor-step-context.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.newEventAgentStep = exports.nextToolCallId = exports.noteModel = exports.pushAgentStep = exports.finishTurn = exports.createStepContext = void 0;
    var createStepContext = () => ({
      steps: [],
      openStep: null,
      turn: emptyTurn(),
      toolCallCount: 0
    });
    exports.createStepContext = createStepContext;
    var finishTurn = (context) => {
      const { model, agentSteps } = context.turn;
      for (const step of agentSteps) {
        if (model && !step.model_name) {
          step.model_name = model;
        }
      }
      context.turn = emptyTurn();
    };
    exports.finishTurn = finishTurn;
    var pushAgentStep = (context, step) => {
      context.steps.push(step);
      context.turn.agentSteps.push(step);
    };
    exports.pushAgentStep = pushAgentStep;
    var noteModel = (context, model) => {
      if (model) {
        context.turn.model = model;
      }
    };
    exports.noteModel = noteModel;
    var nextToolCallId = (context) => `call_${++context.toolCallCount}`;
    exports.nextToolCallId = nextToolCallId;
    var newEventAgentStep = (event) => ({
      step_id: 0,
      timestamp: event.timestamp,
      source: "agent",
      ...event.model ? { model_name: event.model } : {},
      message: "",
      extra: event.generationId ? { generation_id: event.generationId } : {}
    });
    exports.newEventAgentStep = newEventAgentStep;
    var emptyTurn = () => ({
      agentSteps: [],
      model: null,
      responseUsageSteps: []
    });
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/steps/add-turn-boundary-steps.js
var require_add_turn_boundary_steps = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/steps/add-turn-boundary-steps.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.addTurnEnded = exports.addPromptStep = void 0;
    var cursor_step_context_1 = require_cursor_step_context();
    var addPromptStep = (context, entry, event) => {
      context.openStep = null;
      (0, cursor_step_context_1.finishTurn)(context);
      (0, cursor_step_context_1.noteModel)(context, event?.model ?? null);
      const timestamp = event?.timestamp ?? entry?.timestamp ?? null;
      context.steps.push({
        step_id: 0,
        ...timestamp ? { timestamp } : {},
        source: "user",
        message: event?.prompt ?? entry?.text ?? "",
        extra: {
          ...event?.generationId ? { generation_id: event.generationId } : {},
          ...event?.composerMode ? { composer_mode: event.composerMode } : {},
          ...event && event.attachments.length > 0 ? { attachments: event.attachments } : {}
        }
      });
    };
    exports.addPromptStep = addPromptStep;
    var addTurnEnded = (context, entry) => {
      context.openStep = null;
      const outcome = {
        ...entry.status ? { turn_status: entry.status } : {},
        ...entry.error ? { turn_error: entry.error } : {}
      };
      const last = context.turn.agentSteps.at(-1);
      if (last) {
        last.extra = { ...last.extra, ...outcome };
      } else if (entry.error) {
        context.steps.push({
          step_id: 0,
          source: "system",
          message: `Turn ended with ${entry.status ?? "an error"}: ${entry.error}`,
          extra: outcome
        });
      }
    };
    exports.addTurnEnded = addTurnEnded;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/steps/apply-cursor-usage.js
var require_apply_cursor_usage = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/steps/apply-cursor-usage.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.applyStop = exports.applyResponseUsage = void 0;
    var cursor_step_context_1 = require_cursor_step_context();
    var applyResponseUsage = (context, step, usage) => {
      if (usage) {
        step.metrics = usageToMetrics(usage);
        context.turn.responseUsageSteps.push(step);
      }
    };
    exports.applyResponseUsage = applyResponseUsage;
    var applyStop = (context, event) => {
      context.openStep = null;
      (0, cursor_step_context_1.noteModel)(context, event.model);
      let target = context.turn.agentSteps.at(-1) ?? null;
      if (event.usage) {
        for (const step of context.turn.responseUsageSteps) {
          delete step.metrics;
        }
        context.turn.responseUsageSteps = [];
        if (!target) {
          target = {
            step_id: 0,
            timestamp: event.timestamp,
            source: "agent",
            ...event.model ? { model_name: event.model } : {},
            message: ""
          };
          (0, cursor_step_context_1.pushAgentStep)(context, target);
        }
        target.metrics = addMetrics(target.metrics, usageToMetrics(event.usage));
      }
      if (target) {
        target.extra = {
          ...target.extra,
          ...event.status ? { stop_status: event.status } : {},
          ...event.loopCount ? { loop_count: event.loopCount } : {}
        };
      }
    };
    exports.applyStop = applyStop;
    var usageToMetrics = (usage) => ({
      prompt_tokens: usage.inputTokens,
      completion_tokens: usage.outputTokens,
      cached_tokens: usage.cacheReadTokens,
      extra: {
        cache_creation_input_tokens: usage.cacheWriteTokens,
        usage_scope: "generation"
      }
    });
    var addMetrics = (existing, added) => {
      if (!existing) {
        return added;
      }
      const cacheCreation = (metrics) => {
        const value = metrics.extra?.["cache_creation_input_tokens"];
        return typeof value === "number" ? value : 0;
      };
      return {
        prompt_tokens: (existing.prompt_tokens ?? 0) + (added.prompt_tokens ?? 0),
        completion_tokens: (existing.completion_tokens ?? 0) + (added.completion_tokens ?? 0),
        cached_tokens: (existing.cached_tokens ?? 0) + (added.cached_tokens ?? 0),
        extra: {
          ...added.extra,
          cache_creation_input_tokens: cacheCreation(existing) + cacheCreation(added)
        }
      };
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/steps/tool-call-parts.js
var require_tool_call_parts = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/steps/tool-call-parts.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.toToolResult = exports.toToolCall = void 0;
    var tool_result_duration_1 = require_tool_result_duration();
    var truncate_observation_content_1 = require_truncate_observation_content();
    var toToolCall = (id, functionName, args, hookToolName) => ({
      tool_call_id: id,
      function_name: functionName,
      arguments: args,
      ...hookToolName && hookToolName !== functionName ? { extra: { hook_tool_name: hookToolName } } : {}
    });
    exports.toToolCall = toToolCall;
    var toToolResult = (id, event) => {
      const { content, originalLength } = (0, truncate_observation_content_1.truncateObservationContent)(event.output);
      return {
        source_call_id: id,
        content,
        extra: {
          is_error: event.isError,
          ...event.durationMs !== null ? { [tool_result_duration_1.ATIF_EXTRA_DURATION_MS]: event.durationMs } : {},
          ...event.failureType ? { failure_type: event.failureType } : {},
          ...event.isInterrupt ? { is_interrupt: true } : {},
          ...originalLength !== null ? { truncated: true, original_length_chars: originalLength } : {}
        }
      };
    };
    exports.toToolResult = toToolResult;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/steps/add-event-step.js
var require_add_event_step = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/steps/add-event-step.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.addEventStep = void 0;
    var assert_never_1 = require_assert_never();
    var json_guards_1 = require_json_guards();
    var add_turn_boundary_steps_1 = require_add_turn_boundary_steps();
    var apply_cursor_usage_1 = require_apply_cursor_usage();
    var cursor_step_context_1 = require_cursor_step_context();
    var tool_call_parts_1 = require_tool_call_parts();
    var addEventStep = (context, event) => {
      switch (event.kind) {
        case "prompt":
          (0, add_turn_boundary_steps_1.addPromptStep)(context, null, event);
          return;
        case "thought":
          addThought(context, event);
          return;
        case "tool":
          addTool(context, event);
          return;
        case "response":
          addResponse(context, event);
          return;
        case "stop":
          (0, apply_cursor_usage_1.applyStop)(context, event);
          return;
        case "compaction":
          addCompaction(context, event);
          return;
        case "subagent_start":
        case "subagent_stop":
          return;
        default:
          (0, assert_never_1.assertNever)(event);
      }
    };
    exports.addEventStep = addEventStep;
    var addThought = (context, event) => {
      (0, cursor_step_context_1.noteModel)(context, event.model);
      context.openStep = null;
      if (event.text.length === 0) {
        return;
      }
      const step = (0, cursor_step_context_1.newEventAgentStep)(event);
      step.reasoning_content = event.text;
      if (event.durationMs !== null) {
        step.extra = { ...step.extra, thinking_duration_ms: event.durationMs };
      }
      (0, cursor_step_context_1.pushAgentStep)(context, step);
      context.openStep = step;
    };
    var addTool = (context, event) => {
      (0, cursor_step_context_1.noteModel)(context, event.model);
      const id = event.toolUseId ?? (0, cursor_step_context_1.nextToolCallId)(context);
      let step = context.openStep;
      if (!step) {
        step = (0, cursor_step_context_1.newEventAgentStep)(event);
        (0, cursor_step_context_1.pushAgentStep)(context, step);
      }
      step.tool_calls = [
        ...step.tool_calls ?? [],
        (0, tool_call_parts_1.toToolCall)(id, event.toolName, (0, json_guards_1.asRecord)(event.toolInput) ?? { input: event.toolInput }, null)
      ];
      step.observation = {
        results: [...step.observation?.results ?? [], (0, tool_call_parts_1.toToolResult)(id, event)]
      };
    };
    var addResponse = (context, event) => {
      (0, cursor_step_context_1.noteModel)(context, event.model);
      const open2 = context.openStep;
      context.openStep = null;
      if (event.text.length === 0 && !event.usage) {
        return;
      }
      let step = open2 && !open2.tool_calls ? open2 : null;
      if (step) {
        step.message = event.text;
      } else {
        step = (0, cursor_step_context_1.newEventAgentStep)(event);
        step.message = event.text;
        (0, cursor_step_context_1.pushAgentStep)(context, step);
      }
      (0, apply_cursor_usage_1.applyResponseUsage)(context, step, event.usage);
    };
    var addCompaction = (context, event) => {
      context.openStep = null;
      context.steps.push({
        step_id: 0,
        timestamp: event.timestamp,
        source: "user",
        message: "",
        extra: {
          is_compact_summary: true,
          ...event.trigger ? { compaction_trigger: event.trigger } : {},
          ...event.contextTokens !== null ? { context_tokens: event.contextTokens } : {}
        }
      });
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/steps/add-message-step.js
var require_add_message_step = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/steps/add-message-step.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.addMessageStep = void 0;
    var apply_cursor_usage_1 = require_apply_cursor_usage();
    var cursor_step_context_1 = require_cursor_step_context();
    var tool_call_parts_1 = require_tool_call_parts();
    var addMessageStep = (context, { entry, toolEvents, thoughts, responses }) => {
      context.openStep = null;
      const events = [
        ...thoughts,
        ...toolEvents.flatMap((e) => e ? [e] : []),
        ...responses
      ].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
      events.forEach((event) => (0, cursor_step_context_1.noteModel)(context, event.model));
      const toolCalls = [];
      const results = [];
      entry.toolUses.forEach((use, index) => {
        const event = toolEvents[index] ?? null;
        const id = event?.toolUseId ?? use.id ?? (0, cursor_step_context_1.nextToolCallId)(context);
        toolCalls.push((0, tool_call_parts_1.toToolCall)(id, use.name, use.input, event?.toolName ?? null));
        if (event) {
          results.push((0, tool_call_parts_1.toToolResult)(id, event));
        }
      });
      const { message, reasoning } = separateReasoning(entry, thoughts);
      const first = events[0];
      const model = events.find((event) => event.model)?.model;
      const generationId = events.find((event) => event.generationId)?.generationId;
      const step = {
        step_id: 0,
        ...first ? { timestamp: first.timestamp } : {},
        source: "agent",
        ...model ? { model_name: model } : {},
        message,
        ...reasoning ? { reasoning_content: reasoning } : {},
        ...toolCalls.length > 0 ? { tool_calls: toolCalls } : {},
        ...results.length > 0 ? { observation: { results } } : {},
        llm_call_count: 1,
        extra: {
          ...generationId ? { generation_id: generationId } : {},
          ...entry.reasoningRedacted && !reasoning ? { reasoning_redacted: true } : {},
          ...entry.otherBlockTypes.length > 0 ? { unconverted_block_types: entry.otherBlockTypes } : {}
        }
      };
      (0, cursor_step_context_1.pushAgentStep)(context, step);
      const usage = responses.flatMap((response) => response.usage ? [response.usage] : []).at(-1);
      (0, apply_cursor_usage_1.applyResponseUsage)(context, step, usage ?? null);
    };
    exports.addMessageStep = addMessageStep;
    var separateReasoning = (entry, thoughts) => {
      let message = entry.text;
      const reasoning = entry.reasoning ? [entry.reasoning] : [];
      for (const { text } of thoughts) {
        if (text.length > 0 && message.includes(text)) {
          message = message.replace(text, "").replace(/\n{3,}/g, "\n\n").trim();
        }
        if (!reasoning.some((part) => part.includes(text))) {
          reasoning.push(text);
        }
      }
      const joined = reasoning.filter((part) => part.length > 0).join("\n\n");
      return { message, reasoning: joined.length > 0 ? joined : null };
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/steps/build-cursor-steps.js
var require_build_cursor_steps = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/steps/build-cursor-steps.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.buildCursorSteps = void 0;
    var assert_never_1 = require_assert_never();
    var add_event_step_1 = require_add_event_step();
    var add_message_step_1 = require_add_message_step();
    var add_turn_boundary_steps_1 = require_add_turn_boundary_steps();
    var cursor_step_context_1 = require_cursor_step_context();
    var buildCursorSteps = (timeline) => {
      const context = (0, cursor_step_context_1.createStepContext)();
      for (const item of timeline) {
        switch (item.kind) {
          case "prompt":
            (0, add_turn_boundary_steps_1.addPromptStep)(context, item.entry, item.event);
            break;
          case "message":
            (0, add_message_step_1.addMessageStep)(context, item);
            break;
          case "turn_ended":
            (0, add_turn_boundary_steps_1.addTurnEnded)(context, item.entry);
            break;
          case "event":
            (0, add_event_step_1.addEventStep)(context, item.event);
            break;
          default:
            (0, assert_never_1.assertNever)(item);
        }
      }
      (0, cursor_step_context_1.finishTurn)(context);
      context.steps.forEach((step, index) => {
        step.step_id = index + 1;
      });
      return context.steps;
    };
    exports.buildCursorSteps = buildCursorSteps;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/convert/convert-cursor-trajectory.js
var require_convert_cursor_trajectory = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/convert/convert-cursor-trajectory.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.convertCursorTrajectory = void 0;
    var build_leaf_trajectory_1 = require_build_leaf_trajectory();
    var token_totals_1 = require_token_totals();
    var build_cursor_timeline_1 = require_build_cursor_timeline();
    var build_cursor_steps_1 = require_build_cursor_steps();
    var CURSOR_AGENT_NAME = "cursor";
    var convertCursorTrajectory = ({ sessionId, trajectoryId, transcript, events, agentVersion, extra }) => {
      const steps = (0, build_cursor_steps_1.buildCursorSteps)((0, build_cursor_timeline_1.buildCursorTimeline)(transcript?.entries ?? [], events));
      const totals = (0, token_totals_1.sumStepTokens)(steps);
      const trajectory = (0, build_leaf_trajectory_1.buildLeafTrajectory)({
        sessionId,
        trajectoryId,
        agentName: CURSOR_AGENT_NAME,
        agentVersion: agentVersion ?? "unknown",
        steps,
        totals,
        extra: {
          ...extra,
          ...transcript?.overview ? { overview: transcript.overview } : {},
          ...transcript && transcript.malformedLineCount > 0 ? { malformed_line_count: transcript.malformedLineCount } : {}
        }
      });
      return { trajectory, totals };
    };
    exports.convertCursorTrajectory = convertCursorTrajectory;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/convert/convert-cursor-subagents.js
var require_convert_cursor_subagents = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/convert/convert-cursor-subagents.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.convertCursorSubagents = void 0;
    var path_1 = __require("path");
    var match_weights_1 = require_match_weights();
    var convert_cursor_trajectory_1 = require_convert_cursor_trajectory();
    var convertCursorSubagents = ({ sessionId, rootEvents, subagents, agentVersion }) => {
      const rootOwnEvents = rootEvents.filter((event) => !event.parentToolCallId);
      const delegated = groupByParentToolCall(rootEvents);
      const stops = rootOwnEvents.filter((event) => event.kind === "subagent_stop");
      const convert = (trajectoryId, source, stop, parentToolCallId) => ({
        trajectoryId,
        parentToolCallId,
        task: stop?.task ?? firstPrompt(source.transcript),
        converted: (0, convert_cursor_trajectory_1.convertCursorTrajectory)({
          sessionId,
          trajectoryId,
          transcript: source.transcript,
          events: source.events,
          agentVersion,
          extra: {
            subagent_type: stop?.subagentType ?? null,
            description: stop?.description ?? null,
            subagent_status: stop?.status ?? null,
            ...stop?.durationMs ? { duration_ms: stop.durationMs } : {}
          }
        })
      });
      const converted = subagents.map((subagent) => {
        const stop = stops.find((candidate) => describesChild(candidate, subagent.subagentId, firstPrompt(subagent.transcript))) ?? null;
        const parentToolCallId = stop?.subagentId ?? null;
        const reported = parentToolCallId ? delegated.get(parentToolCallId) ?? [] : [];
        delegated.delete(parentToolCallId ?? "");
        return convert(`subagent-${subagent.subagentId}`, {
          transcript: subagent.transcript,
          events: byTime([...subagent.events, ...reported])
        }, stop, parentToolCallId);
      });
      for (const [parentToolCallId, events] of delegated) {
        const stop = stops.find((candidate) => candidate.subagentId === parentToolCallId) ?? null;
        converted.push(convert(`tool-call-${parentToolCallId.replace(/\s+/g, "_")}`, { transcript: null, events }, stop, parentToolCallId));
      }
      return { rootOwnEvents, converted };
    };
    exports.convertCursorSubagents = convertCursorSubagents;
    var describesChild = (stop, childId, childPrompt) => {
      const transcriptName = stop.agentTranscriptPath ? (0, path_1.basename)(stop.agentTranscriptPath) : null;
      return stop.childConversationId === childId || transcriptName === `${childId}.jsonl` || transcriptName === `${childId}.txt` || stop.task !== null && childPrompt !== null && (0, match_weights_1.normalizeText)(stop.task) === (0, match_weights_1.normalizeText)(childPrompt);
    };
    var groupByParentToolCall = (events) => {
      const groups = /* @__PURE__ */ new Map();
      for (const event of events) {
        if (event.parentToolCallId) {
          groups.set(event.parentToolCallId, [
            ...groups.get(event.parentToolCallId) ?? [],
            event
          ]);
        }
      }
      return groups;
    };
    var byTime = (events) => [...events].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    var firstPrompt = (transcript) => {
      const entry = transcript?.entries.find((candidate) => candidate.kind === "user");
      return entry?.kind === "user" ? entry.text : null;
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/convert/link-cursor-subagents.js
var require_link_cursor_subagents = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/convert/link-cursor-subagents.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.linkCursorSubagents = void 0;
    var link_subagent_1 = require_link_subagent();
    var match_weights_1 = require_match_weights();
    var linkCursorSubagents = (sessionId, root, subagents) => {
      const all = [root, ...subagents.map(({ converted }) => converted.trajectory)];
      const linked = /* @__PURE__ */ new Set();
      for (const { trajectoryId, parentToolCallId, task, converted } of subagents) {
        const trajectory = converted.trajectory;
        const ref = {
          trajectory_id: trajectoryId,
          session_id: sessionId,
          extra: {
            subagent_type: trajectory.extra?.["subagent_type"] ?? null,
            description: trajectory.extra?.["description"] ?? null
          }
        };
        let callId = parentToolCallId && (0, link_subagent_1.linkSubagentToToolCall)(all, parentToolCallId, ref) ? parentToolCallId : null;
        if (!callId) {
          callId = findTaskCall(all, task, linked);
          if (callId) {
            (0, link_subagent_1.linkSubagentToToolCall)(all, callId, ref);
          }
        }
        if (callId) {
          linked.add(callId);
        }
        trajectory.extra = { ...trajectory.extra, parent_tool_use_id: callId };
      }
    };
    exports.linkCursorSubagents = linkCursorSubagents;
    var findTaskCall = (trajectories, task, linked) => {
      const needle = (0, match_weights_1.normalizeText)(task ?? "");
      if (needle.length === 0) {
        return null;
      }
      const call = trajectories.flatMap((trajectory) => trajectory.steps).flatMap((step) => step.tool_calls ?? []).find((candidate) => !linked.has(candidate.tool_call_id) && (0, match_weights_1.canonicalToolName)(candidate.function_name) === "task" && stringArguments(candidate).some((value) => (0, match_weights_1.normalizeText)(value) === needle));
      return call?.tool_call_id ?? null;
    };
    var stringArguments = (call) => Object.values(call.arguments).filter((value) => typeof value === "string");
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/convert/convert-cursor-session.js
var require_convert_cursor_session = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/convert/convert-cursor-session.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.convertCursorSession = void 0;
    var activity_stats_1 = require_activity_stats();
    var title_from_prompt_1 = require_title_from_prompt();
    var token_totals_1 = require_token_totals();
    var convert_cursor_subagents_1 = require_convert_cursor_subagents();
    var convert_cursor_trajectory_1 = require_convert_cursor_trajectory();
    var link_cursor_subagents_1 = require_link_cursor_subagents();
    var convertCursorSession = (input, converterVersion) => {
      const { sessionId, metadata, gitBranch } = input;
      const { rootOwnEvents, converted: subagents } = (0, convert_cursor_subagents_1.convertCursorSubagents)({
        sessionId,
        rootEvents: input.events,
        subagents: input.subagents,
        agentVersion: metadata.agentVersion
      });
      const main = (0, convert_cursor_trajectory_1.convertCursorTrajectory)({
        sessionId,
        trajectoryId: null,
        transcript: input.transcript,
        events: rootOwnEvents,
        agentVersion: metadata.agentVersion,
        extra: {}
      });
      (0, link_cursor_subagents_1.linkCursorSubagents)(sessionId, main.trajectory, subagents);
      const subagentTrajectories = subagents.map(({ converted }) => converted.trajectory);
      const allTrajectories = [main.trajectory, ...subagentTrajectories];
      const totals = [main, ...subagents.map(({ converted }) => converted)].map((converted) => converted.totals).reduce(token_totals_1.addTokenTotals);
      const firstPrompt = main.trajectory.steps.find((step) => step.source === "user" && step.extra?.["is_compact_summary"] !== true);
      const title = (0, title_from_prompt_1.titleFromPrompt)(typeof firstPrompt?.message === "string" ? firstPrompt.message : null);
      const root = {
        ...main.trajectory,
        notes: `Converted from Cursor agent transcripts and hook events by meticulous-agent-traces ${converterVersion}. Transcripts hold messages and tool calls without timestamps, tool results or usage; hook events, where installed, add those (usage per generation, on its last agent step) and are matched to transcript entries by prompt text and tool order. final_metrics totals include every embedded subagent trajectory; total_steps counts root steps only.`,
        final_metrics: {
          total_prompt_tokens: totals.promptTokens,
          total_completion_tokens: totals.completionTokens,
          total_cached_tokens: totals.cachedTokens,
          total_steps: main.trajectory.steps.length,
          extra: {
            includes_subagent_trajectories: true,
            total_cache_creation_tokens: totals.cacheCreationTokens,
            total_steps_including_subagents: allTrajectories.reduce((sum, trajectory) => sum + trajectory.steps.length, 0)
          }
        },
        extra: {
          ...main.trajectory.extra,
          cwd: metadata.cwd,
          gitBranch,
          title,
          composer_modes: metadata.composerModes,
          has_transcript: input.transcript !== null,
          hook_event_count: input.events.length,
          ...metadata.isBackgroundAgent ? { is_background_agent: true } : {},
          ...input.malformedEventCount > 0 ? { malformed_event_count: input.malformedEventCount } : {}
        },
        ...subagentTrajectories.length > 0 ? { subagent_trajectories: subagentTrajectories } : {}
      };
      return {
        trajectory: root,
        stats: {
          cwd: metadata.cwd,
          gitBranch,
          gitBranches: gitBranch ? [gitBranch] : [],
          pullRequests: [],
          agentVersion: metadata.agentVersion,
          entrypoint: metadata.isBackgroundAgent ? "background-agent" : null,
          permissionModes: metadata.composerModes,
          title,
          models: (0, token_totals_1.countModels)(allTrajectories).map(([model]) => model),
          startedAt: metadata.startedAt,
          endedAt: metadata.endedAt,
          stepCount: main.trajectory.steps.length,
          subagentCount: subagents.length,
          totals,
          reportedCostUsd: null,
          activity: (0, activity_stats_1.computeActivityStats)(root, allTrajectories)
        }
      };
    };
    exports.convertCursorSession = convertCursorSession;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/events/parse-cursor-hook-events.js
var require_parse_cursor_hook_events = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/events/parse-cursor-hook-events.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseCursorHookEvents = void 0;
    var json_guards_1 = require_json_guards();
    var parseCursorHookEvents = (timedEvents) => {
      const events = [];
      let malformedEventCount = 0;
      for (const { event, timestamp } of timedEvents) {
        if (!event?.payload) {
          malformedEventCount++;
          continue;
        }
        const name = (0, json_guards_1.asNonEmptyString)(event.payload["hook_event_name"]) ?? event.event;
        const parsed = toEvent(name, event.payload, timestamp);
        if (parsed) {
          events.push(parsed);
        }
      }
      return { events, malformedEventCount };
    };
    exports.parseCursorHookEvents = parseCursorHookEvents;
    var toEvent = (name, payload, timestamp) => {
      const base = {
        timestamp,
        generationId: (0, json_guards_1.asNonEmptyString)(payload["generation_id"]),
        model: (0, json_guards_1.asNonEmptyString)(payload["model"]),
        parentToolCallId: (0, json_guards_1.asNonEmptyString)(payload["parent_tool_call_id"])
      };
      const text = (key) => (0, json_guards_1.asNonEmptyString)(payload[key]);
      switch (name) {
        case "beforeSubmitPrompt": {
          const prompt = (0, json_guards_1.asString)(payload["prompt"]);
          return prompt === null ? null : {
            ...base,
            kind: "prompt",
            prompt,
            attachments: (0, json_guards_1.asArray)(payload["attachments"]) ?? [],
            composerMode: text("composer_mode")
          };
        }
        case "afterAgentThought":
          return {
            ...base,
            kind: "thought",
            text: (0, json_guards_1.asString)(payload["text"]) ?? "",
            durationMs: (0, json_guards_1.asNumber)(payload["duration_ms"])
          };
        case "afterAgentResponse":
          return {
            ...base,
            kind: "response",
            text: (0, json_guards_1.asString)(payload["text"]) ?? "",
            usage: readUsage(payload)
          };
        case "postToolUse":
        case "postToolUseFailure": {
          const isError = name === "postToolUseFailure";
          return {
            ...base,
            kind: "tool",
            toolName: text("tool_name") ?? "unknown",
            toolInput: payload["tool_input"] ?? null,
            toolUseId: text("tool_use_id"),
            output: isError ? (0, json_guards_1.asString)(payload["error_message"]) ?? "" : stringify(payload["tool_output"]),
            isError,
            durationMs: (0, json_guards_1.asNumber)(payload["duration"]),
            failureType: text("failure_type"),
            isInterrupt: payload["is_interrupt"] === true,
            cwd: text("cwd")
          };
        }
        case "stop":
          return {
            ...base,
            kind: "stop",
            status: text("status"),
            loopCount: (0, json_guards_1.asNumber)(payload["loop_count"]),
            usage: readUsage(payload)
          };
        case "subagentStart":
          return {
            ...base,
            kind: "subagent_start",
            subagentId: text("subagent_id"),
            toolCallId: text("tool_call_id")
          };
        case "subagentStop":
          return {
            ...base,
            kind: "subagent_stop",
            subagentId: text("subagent_id"),
            childConversationId: text("child_conversation_id"),
            agentTranscriptPath: text("agent_transcript_path"),
            subagentType: text("subagent_type"),
            status: text("status"),
            task: text("task"),
            description: text("description"),
            summary: text("summary"),
            durationMs: (0, json_guards_1.asNumber)(payload["duration_ms"])
          };
        case "preCompact":
          return {
            ...base,
            kind: "compaction",
            trigger: text("trigger"),
            contextTokens: (0, json_guards_1.asNumber)(payload["context_tokens"])
          };
        default:
          return null;
      }
    };
    var readUsage = (payload) => {
      const counts = [
        "input_tokens",
        "output_tokens",
        "cache_read_tokens",
        "cache_write_tokens"
      ].map((key) => (0, json_guards_1.asNumber)(payload[key]));
      if (counts.every((count) => count === null)) {
        return null;
      }
      const [inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens] = counts.map((count) => count ?? 0);
      return {
        inputTokens: inputTokens ?? 0,
        outputTokens: outputTokens ?? 0,
        cacheReadTokens: cacheReadTokens ?? 0,
        cacheWriteTokens: cacheWriteTokens ?? 0
      };
    };
    var stringify = (value) => {
      if (typeof value === "string") {
        return value;
      }
      return value === null || value === void 0 ? "" : JSON.stringify(value);
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/tool-output-exclusion/strip-hook-event-file.js
var require_strip_hook_event_file = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/tool-output-exclusion/strip-hook-event-file.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.stripHookEventFile = void 0;
    var json_guards_1 = require_json_guards();
    var rewrite_raw_file_1 = require_rewrite_raw_file();
    var tool_output_filter_1 = require_tool_output_filter();
    var OUTPUT_KEYS = [
      "tool_output",
      "tool_response",
      "tool_result",
      "error_message",
      "output",
      "result"
    ];
    var stripHookEventFile = (file, filter, outputKeysOfOtherEvents) => (0, rewrite_raw_file_1.rewriteJsonFile)(file, (event) => {
      const payload = (0, json_guards_1.asRecord)((0, json_guards_1.asRecord)(event)?.["payload"]);
      if (!payload) {
        return false;
      }
      const keys = filter.isExcluded({
        names: [(0, json_guards_1.asNonEmptyString)(payload["tool_name"])],
        callId: (0, json_guards_1.asNonEmptyString)(payload["tool_use_id"])
      }) ? OUTPUT_KEYS : outputKeysOfOtherEvents?.(payload);
      const present = (keys ?? []).filter((key) => key in payload);
      for (const key of present) {
        payload[key] = tool_output_filter_1.EXCLUDED_TOOL_OUTPUT;
      }
      return present.length > 0;
    });
    exports.stripHookEventFile = stripHookEventFile;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/strip-cursor-tool-outputs.js
var require_strip_cursor_tool_outputs = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/strip-cursor-tool-outputs.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.stripCursorToolOutputs = void 0;
    var strip_hook_event_file_1 = require_strip_hook_event_file();
    var json_guards_1 = require_json_guards();
    var SUBAGENT_OUTPUT_KEYS = ["summary"];
    var stripCursorToolOutputs = (files, filter) => files.map((file) => (0, strip_hook_event_file_1.stripHookEventFile)(file, filter, (payload) => filter.isExcluded({ callId: (0, json_guards_1.asNonEmptyString)(payload["subagent_id"]) }) ? SUBAGENT_OUTPUT_KEYS : []));
    exports.stripCursorToolOutputs = stripCursorToolOutputs;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/transcript/clean-message-text.js
var require_clean_message_text = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/transcript/clean-message-text.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.splitRedactedReasoning = exports.cleanUserText = void 0;
    var TIMESTAMP_TAG_REGEX = /<timestamp>([\s\S]*?)<\/timestamp>/;
    var USER_QUERY_REGEX = /<user_query>([\s\S]*?)<\/user_query>/g;
    var PROMPT_TIMESTAMP_REGEX = /^[A-Za-z]+, ([A-Za-z]{3}) (\d{1,2}), (\d{4}), (\d{1,2}):(\d{2}) (AM|PM) \(UTC(?:([+-])(\d{1,2})(?::(\d{2}))?)?\)$/;
    var MONTHS = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec"
    ];
    var REDACTED_REASONING = "[REDACTED]";
    var cleanUserText = (raw) => {
      const timestampTag = TIMESTAMP_TAG_REGEX.exec(raw)?.[1];
      const withoutTimestamp = raw.replace(TIMESTAMP_TAG_REGEX, "");
      const queries = [...withoutTimestamp.matchAll(USER_QUERY_REGEX)].map((match) => (match[1] ?? "").trim());
      return {
        text: queries.length > 0 ? queries.join("\n\n") : withoutTimestamp.trim(),
        timestamp: timestampTag ? parsePromptTimestamp(timestampTag.trim()) : null
      };
    };
    exports.cleanUserText = cleanUserText;
    var splitRedactedReasoning = (text) => {
      if (text === REDACTED_REASONING) {
        return { text: "", reasoningRedacted: true };
      }
      const suffix = `

${REDACTED_REASONING}`;
      return text.endsWith(suffix) ? { text: text.slice(0, -suffix.length), reasoningRedacted: true } : { text, reasoningRedacted: false };
    };
    exports.splitRedactedReasoning = splitRedactedReasoning;
    var parsePromptTimestamp = (text) => {
      const match = PROMPT_TIMESTAMP_REGEX.exec(text);
      if (!match) {
        return null;
      }
      const [, month, day, year, hour, minute, meridiem, sign, offsetHours, offsetMinutes] = match;
      const monthIndex = MONTHS.indexOf(month ?? "");
      if (monthIndex < 0) {
        return null;
      }
      const hour24 = Number(hour) % 12 + (meridiem === "PM" ? 12 : 0);
      const offset = (sign === "-" ? -1 : 1) * (Number(offsetHours ?? 0) * 60 + Number(offsetMinutes ?? 0));
      const ms = Date.UTC(Number(year), monthIndex, Number(day), hour24, Number(minute)) - offset * 6e4;
      return Number.isNaN(ms) ? null : new Date(ms).toISOString();
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/transcript/parse-cursor-jsonl-transcript.js
var require_parse_cursor_jsonl_transcript = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/transcript/parse-cursor-jsonl-transcript.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseCursorJsonlTranscript = void 0;
    var json_guards_1 = require_json_guards();
    var clean_message_text_1 = require_clean_message_text();
    var parseCursorJsonlTranscript = (text) => {
      const parsed = {
        entries: [],
        overview: null,
        malformedLineCount: 0
      };
      for (const line of text.split("\n")) {
        if (line.trim().length === 0) {
          continue;
        }
        const record2 = parseLine(line);
        if (!record2) {
          parsed.malformedLineCount++;
          continue;
        }
        if (record2["type"] === "metadata") {
          parsed.overview ??= (0, json_guards_1.asNonEmptyString)((0, json_guards_1.asRecord)(record2["metadata"])?.["overview"]);
          continue;
        }
        const entry = toEntry(record2);
        if (entry) {
          parsed.entries.push(entry);
        } else {
          parsed.malformedLineCount++;
        }
      }
      return parsed;
    };
    exports.parseCursorJsonlTranscript = parseCursorJsonlTranscript;
    var parseLine = (line) => {
      try {
        return (0, json_guards_1.asRecord)(JSON.parse(line));
      } catch {
        return null;
      }
    };
    var toEntry = (record2) => {
      if (record2["type"] === "turn_ended") {
        return {
          kind: "turn_ended",
          status: (0, json_guards_1.asNonEmptyString)(record2["status"]),
          error: (0, json_guards_1.asNonEmptyString)(record2["error"])
        };
      }
      const blocks = (0, json_guards_1.asArray)((0, json_guards_1.asRecord)(record2["message"])?.["content"]);
      if (!blocks) {
        return null;
      }
      switch (record2["role"]) {
        case "user":
          return { kind: "user", ...(0, clean_message_text_1.cleanUserText)(joinTexts(blocks)) };
        case "assistant":
          return toAssistantEntry(blocks);
        default:
          return null;
      }
    };
    var toAssistantEntry = (blocks) => {
      const toolUses = [];
      const reasoning = [];
      const otherBlockTypes = /* @__PURE__ */ new Set();
      for (const block of blocks.map(json_guards_1.asRecord)) {
        const type = (0, json_guards_1.asString)(block?.["type"]);
        if (type === "tool_use") {
          toolUses.push(toToolUse(block ?? {}));
        } else if (type === "thinking") {
          reasoning.push((0, json_guards_1.asString)(block?.["thinking"]) ?? "");
        } else if (type !== "text") {
          otherBlockTypes.add(type ?? "unknown");
        }
      }
      return {
        kind: "assistant",
        ...(0, clean_message_text_1.splitRedactedReasoning)(joinTexts(blocks)),
        reasoning: reasoning.length > 0 ? reasoning.join("\n\n") : null,
        toolUses,
        otherBlockTypes: [...otherBlockTypes]
      };
    };
    var toToolUse = (block) => {
      const input = block["input"];
      return {
        id: (0, json_guards_1.asNonEmptyString)(block["id"]),
        name: (0, json_guards_1.asNonEmptyString)(block["name"]) ?? "unknown",
        input: (0, json_guards_1.asRecord)(input) ?? (input === void 0 ? {} : { input })
      };
    };
    var joinTexts = (blocks) => blocks.map(json_guards_1.asRecord).filter((block) => block?.["type"] === "text").map((block) => (0, json_guards_1.asString)(block?.["text"]) ?? "").join("\n\n");
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/transcript/parse-cursor-text-transcript.js
var require_parse_cursor_text_transcript = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/transcript/parse-cursor-text-transcript.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseCursorTextTranscript = void 0;
    var clean_message_text_1 = require_clean_message_text();
    var ROLE_MARKER_REGEX = /^(user|assistant|A):$/;
    var TURN_ENDED_REGEX = /^Turn ended: (success|error|aborted)[.:]?\s*(.*)$/;
    var TOOL_CALL_PREFIX = "[Tool call] ";
    var TOOL_RESULT_PREFIX = "[Tool result] ";
    var THINKING_PREFIX = "[Thinking]";
    var TOOL_ARGUMENT_REGEX = /^ {2}([^:]+): (.*)$/;
    var parseCursorTextTranscript = (text) => {
      const entries2 = [];
      let open2 = null;
      const close = () => {
        if (open2) {
          entries2.push(toEntry(open2));
          open2 = null;
        }
      };
      for (const line of text.split(/\r?\n/)) {
        const role = ROLE_MARKER_REGEX.exec(line.trim())?.[1];
        const turnEnded = TURN_ENDED_REGEX.exec(line.trim());
        if (role) {
          close();
          open2 = newMessage(role === "user" ? "user" : "assistant");
        } else if (turnEnded) {
          close();
          entries2.push({
            kind: "turn_ended",
            status: turnEnded[1] ?? null,
            error: turnEnded[2] || null
          });
        } else if (open2) {
          addLine(open2, line);
        }
      }
      close();
      return { entries: entries2, overview: null, malformedLineCount: 0 };
    };
    exports.parseCursorTextTranscript = parseCursorTextTranscript;
    var newMessage = (role) => ({
      role,
      lines: [],
      reasoning: [],
      toolUses: []
    });
    var addLine = (message, line) => {
      const lastToolUse = message.toolUses.at(-1);
      const argument = TOOL_ARGUMENT_REGEX.exec(line);
      if (message.role === "user") {
        message.lines.push(line);
      } else if (line.startsWith(TOOL_CALL_PREFIX)) {
        message.toolUses.push({
          id: null,
          name: line.slice(TOOL_CALL_PREFIX.length).trim() || "unknown",
          input: {}
        });
      } else if (argument && lastToolUse) {
        lastToolUse.input[argument[1] ?? ""] = parseArgumentValue(argument[2] ?? "");
      } else if (line.startsWith(THINKING_PREFIX)) {
        message.reasoning.push(line.slice(THINKING_PREFIX.length).trim());
      } else if (!line.startsWith(TOOL_RESULT_PREFIX)) {
        message.lines.push(line);
      }
    };
    var toEntry = (message) => {
      const text = message.lines.join("\n").trim();
      if (message.role === "user") {
        return { kind: "user", ...(0, clean_message_text_1.cleanUserText)(text) };
      }
      return {
        kind: "assistant",
        text,
        reasoning: message.reasoning.length > 0 ? message.reasoning.join("\n") : null,
        reasoningRedacted: false,
        toolUses: message.toolUses,
        otherBlockTypes: []
      };
    };
    var parseArgumentValue = (value) => {
      if (value.startsWith("{") || value.startsWith("[")) {
        try {
          return JSON.parse(value);
        } catch {
          return value;
        }
      }
      return value;
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/cursor/transcript/parse-cursor-transcript.js
var require_parse_cursor_transcript = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/cursor/transcript/parse-cursor-transcript.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseCursorTranscript = void 0;
    var parse_cursor_jsonl_transcript_1 = require_parse_cursor_jsonl_transcript();
    var parse_cursor_text_transcript_1 = require_parse_cursor_text_transcript();
    var parseCursorTranscript = (file) => file.relativePath.endsWith(".txt") ? (0, parse_cursor_text_transcript_1.parseCursorTextTranscript)(file.content) : (0, parse_cursor_jsonl_transcript_1.parseCursorJsonlTranscript)(file.content);
    exports.parseCursorTranscript = parseCursorTranscript;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/devin/collect-devin-metadata.js
var require_collect_devin_metadata = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/devin/collect-devin-metadata.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.collectDevinMetadata = void 0;
    var title_from_prompt_1 = require_title_from_prompt();
    var json_guards_1 = require_json_guards();
    var collectDevinMetadata = (events) => {
      const metadata = {
        cwd: null,
        title: null,
        startedAt: events[0]?.timestamp ?? null,
        endedAt: events.at(-1)?.timestamp ?? null,
        startSource: null,
        endReason: null,
        malformedEventCount: 0
      };
      for (const { event } of events) {
        if (!event?.payload) {
          metadata.malformedEventCount++;
          continue;
        }
        const { payload } = event;
        metadata.cwd ??= event.projectDir ?? event.cwd;
        switch ((0, json_guards_1.asNonEmptyString)(payload["hook_event_name"]) ?? event.event) {
          case "UserPromptSubmit":
            metadata.title ??= (0, title_from_prompt_1.titleFromPrompt)((0, json_guards_1.asString)(payload["prompt"]));
            break;
          case "SessionStart":
            metadata.startSource ??= (0, json_guards_1.asNonEmptyString)(payload["source"]);
            break;
          case "SessionEnd":
            metadata.endReason = (0, json_guards_1.asNonEmptyString)(payload["reason"]);
            break;
        }
      }
      return metadata;
    };
    exports.collectDevinMetadata = collectDevinMetadata;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/devin/build-devin-steps.js
var require_build_devin_steps = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/devin/build-devin-steps.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.buildDevinSteps = void 0;
    var truncate_observation_content_1 = require_truncate_observation_content();
    var json_guards_1 = require_json_guards();
    var buildDevinSteps = (events) => {
      const steps = [];
      let toolCallCount = 0;
      for (const { event, timestamp } of events) {
        if (!event?.payload) {
          continue;
        }
        const eventName = (0, json_guards_1.asNonEmptyString)(event.payload["hook_event_name"]) ?? event.event;
        const step = toStep(eventName, event.payload, timestamp, () => {
          toolCallCount++;
          return `call_${toolCallCount}`;
        });
        if (step) {
          steps.push(step);
        }
      }
      steps.forEach((step, index) => {
        step.step_id = index + 1;
      });
      return steps;
    };
    exports.buildDevinSteps = buildDevinSteps;
    var toStep = (eventName, payload, timestamp, nextToolCallId) => {
      const promptId = (0, json_guards_1.asNonEmptyString)(payload["prompt_id"]);
      const base = {
        step_id: 0,
        timestamp,
        extra: promptId ? { prompt_id: promptId } : {}
      };
      switch (eventName) {
        case "UserPromptSubmit": {
          const prompt = (0, json_guards_1.asString)(payload["prompt"]);
          return prompt === null ? null : { ...base, source: "user", message: prompt };
        }
        case "PostToolUse":
          return toToolStep(payload, base, nextToolCallId());
        case "Stop": {
          const message = (0, json_guards_1.asNonEmptyString)(payload["last_assistant_message"]);
          return message ? { ...base, source: "agent", message } : null;
        }
        case "PostCompaction":
          return {
            ...base,
            source: "user",
            message: (0, json_guards_1.asString)(payload["summary"]) ?? "",
            extra: { ...base.extra, is_compact_summary: true }
          };
        default:
          return null;
      }
    };
    var toToolStep = (payload, base, toolCallId) => {
      const toolInput = payload["tool_input"];
      const response = (0, json_guards_1.asRecord)(payload["tool_response"]);
      const success = typeof response?.["success"] === "boolean" ? response["success"] : null;
      const { content, originalLength } = (0, truncate_observation_content_1.truncateObservationContent)(response ? describeResponse(response) : stringify(payload["tool_response"]));
      return {
        ...base,
        source: "agent",
        message: "",
        tool_calls: [
          {
            tool_call_id: toolCallId,
            function_name: (0, json_guards_1.asNonEmptyString)(payload["tool_name"]) ?? "unknown",
            arguments: (0, json_guards_1.asRecord)(toolInput) ?? { input: toolInput ?? null }
          }
        ],
        observation: {
          results: [
            {
              source_call_id: toolCallId,
              content,
              extra: {
                is_error: success === false,
                ...originalLength !== null ? { truncated: true, original_length_chars: originalLength } : {}
              }
            }
          ]
        }
      };
    };
    var describeResponse = (response) => {
      const output = stringify(response["output"]);
      const error = stringify(response["error"]);
      return [output, error ? `Error: ${error}` : ""].filter((part) => part.length > 0).join("\n");
    };
    var stringify = (value) => {
      if (typeof value === "string") {
        return value;
      }
      return value === null || value === void 0 ? "" : JSON.stringify(value);
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/devin/convert-devin-session.js
var require_convert_devin_session = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/devin/convert-devin-session.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.convertDevinSession = void 0;
    var atif_types_1 = require_atif_types();
    var activity_stats_1 = require_activity_stats();
    var build_devin_steps_1 = require_build_devin_steps();
    var DEVIN_AGENT_NAME = "devin";
    var convertDevinSession = ({ sessionId, events, metadata, gitBranch }, converterVersion) => {
      const steps = (0, build_devin_steps_1.buildDevinSteps)(events);
      const trajectory = {
        schema_version: atif_types_1.ATIF_SCHEMA_VERSION,
        session_id: sessionId,
        agent: { name: DEVIN_AGENT_NAME, version: "unknown" },
        steps,
        notes: `Rebuilt from Devin lifecycle hook events by meticulous-agent-traces ${converterVersion}. Devin's hooks expose prompts, tool calls and each turn's final message, but not the model, token usage or intermediate assistant messages.`,
        final_metrics: { total_steps: steps.length },
        extra: {
          cwd: metadata.cwd,
          gitBranch,
          title: metadata.title,
          session_start_source: metadata.startSource,
          session_end_reason: metadata.endReason,
          ...metadata.malformedEventCount > 0 ? { malformed_event_count: metadata.malformedEventCount } : {}
        }
      };
      return {
        trajectory,
        stats: {
          cwd: metadata.cwd,
          gitBranch,
          gitBranches: gitBranch ? [gitBranch] : [],
          pullRequests: [],
          agentVersion: null,
          entrypoint: metadata.startSource,
          permissionModes: [],
          title: metadata.title,
          models: [],
          startedAt: metadata.startedAt,
          endedAt: metadata.endedAt,
          stepCount: steps.length,
          subagentCount: 0,
          totals: {
            promptTokens: 0,
            completionTokens: 0,
            cachedTokens: 0,
            cacheCreationTokens: 0
          },
          reportedCostUsd: null,
          activity: (0, activity_stats_1.computeActivityStats)(trajectory, [trajectory])
        }
      };
    };
    exports.convertDevinSession = convertDevinSession;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/devin/redact-devin-event-files.js
var require_redact_devin_event_files = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/devin/redact-devin-event-files.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.redactDevinEventFiles = exports.REDACTED_ENV_VALUE = void 0;
    var json_guards_1 = require_json_guards();
    exports.REDACTED_ENV_VALUE = "[REDACTED]";
    var redactDevinEventFiles = (files) => files.map(redactFile);
    exports.redactDevinEventFiles = redactDevinEventFiles;
    var redactFile = (file) => {
      let parsed;
      try {
        parsed = JSON.parse(file.content);
      } catch {
        return file;
      }
      const env = (0, json_guards_1.asRecord)((0, json_guards_1.asRecord)((0, json_guards_1.asRecord)(parsed)?.["payload"])?.["tool_input"])?.["env"];
      const envRecord = (0, json_guards_1.asRecord)(env);
      if (!envRecord || Object.keys(envRecord).length === 0) {
        return file;
      }
      for (const key of Object.keys(envRecord)) {
        envRecord[key] = exports.REDACTED_ENV_VALUE;
      }
      const content = JSON.stringify(parsed);
      return {
        ...file,
        content,
        sizeBytes: Buffer.byteLength(content, "utf8")
      };
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/devin/strip-devin-tool-outputs.js
var require_strip_devin_tool_outputs = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/devin/strip-devin-tool-outputs.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.stripDevinToolOutputs = void 0;
    var strip_hook_event_file_1 = require_strip_hook_event_file();
    var stripDevinToolOutputs = (files, filter) => files.map((file) => (0, strip_hook_event_file_1.stripHookEventFile)(file, filter));
    exports.stripDevinToolOutputs = stripDevinToolOutputs;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/opencode-tokens.js
var require_opencode_tokens = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/opencode-tokens.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.openCodeTokensToMetrics = exports.tokenSemanticsForVersion = exports.isZeroOpenCodeTokens = exports.addOpenCodeTokens = exports.parseOpenCodeTokens = exports.ZERO_OPENCODE_TOKENS = void 0;
    var json_guards_1 = require_json_guards();
    exports.ZERO_OPENCODE_TOKENS = {
      input: 0,
      output: 0,
      reasoning: 0,
      cacheRead: 0,
      cacheWrite: 0
    };
    var parseOpenCodeTokens = (value) => {
      const tokens = (0, json_guards_1.asRecord)(value);
      if (!tokens) {
        return null;
      }
      const cache = (0, json_guards_1.asRecord)(tokens["cache"]);
      return {
        input: (0, json_guards_1.asNumber)(tokens["input"]) ?? 0,
        output: (0, json_guards_1.asNumber)(tokens["output"]) ?? 0,
        reasoning: (0, json_guards_1.asNumber)(tokens["reasoning"]) ?? 0,
        cacheRead: (0, json_guards_1.asNumber)(cache?.["read"]) ?? 0,
        cacheWrite: (0, json_guards_1.asNumber)(cache?.["write"]) ?? 0
      };
    };
    exports.parseOpenCodeTokens = parseOpenCodeTokens;
    var addOpenCodeTokens = (a, b) => ({
      input: a.input + b.input,
      output: a.output + b.output,
      reasoning: a.reasoning + b.reasoning,
      cacheRead: a.cacheRead + b.cacheRead,
      cacheWrite: a.cacheWrite + b.cacheWrite
    });
    exports.addOpenCodeTokens = addOpenCodeTokens;
    var isZeroOpenCodeTokens = (tokens) => tokens.input === 0 && tokens.output === 0 && tokens.reasoning === 0 && tokens.cacheRead === 0 && tokens.cacheWrite === 0;
    exports.isZeroOpenCodeTokens = isZeroOpenCodeTokens;
    var FIRST_VERSION_EXCLUDING_REASONING = [1, 3, 16];
    var tokenSemanticsForVersion = (version) => {
      const parts = /^(\d+)\.(\d+)\.(\d+)/.exec(version ?? "")?.slice(1).map(Number);
      if (!parts) {
        return { outputIncludesReasoning: false };
      }
      const firstDifference = parts.findIndex((part, index) => part !== FIRST_VERSION_EXCLUDING_REASONING[index]);
      return {
        outputIncludesReasoning: firstDifference !== -1 && (parts[firstDifference] ?? 0) < (FIRST_VERSION_EXCLUDING_REASONING[firstDifference] ?? 0)
      };
    };
    exports.tokenSemanticsForVersion = tokenSemanticsForVersion;
    var openCodeTokensToMetrics = (tokens, costUsd, { outputIncludesReasoning }) => ({
      prompt_tokens: tokens.input + tokens.cacheRead + tokens.cacheWrite,
      completion_tokens: outputIncludesReasoning ? tokens.output : tokens.output + tokens.reasoning,
      cached_tokens: tokens.cacheRead,
      ...costUsd !== null ? { cost_usd: costUsd } : {},
      extra: {
        input_tokens: tokens.input,
        output_tokens: tokens.output,
        reasoning_tokens: tokens.reasoning,
        cache_read_input_tokens: tokens.cacheRead,
        cache_creation_input_tokens: tokens.cacheWrite
      }
    });
    exports.openCodeTokensToMetrics = openCodeTokensToMetrics;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/tool-part-to-call.js
var require_tool_part_to_call = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/tool-part-to-call.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.toolPartToCall = void 0;
    var truncate_observation_content_1 = require_truncate_observation_content();
    var json_guards_1 = require_json_guards();
    var TASK_TOOL_NAME = "task";
    var TASK_OUTPUT_SESSION_ID_REGEX = /<task id="([^"]+)"/;
    var toolPartToCall = (part) => {
      const state = (0, json_guards_1.asRecord)(part["state"]) ?? {};
      const status = (0, json_guards_1.asString)(state["status"]);
      const toolName = (0, json_guards_1.asNonEmptyString)(part["tool"]) ?? "unknown";
      const toolCallId = (0, json_guards_1.asNonEmptyString)(part["callID"]) ?? (0, json_guards_1.asNonEmptyString)(part["id"]) ?? "";
      const title = (0, json_guards_1.asNonEmptyString)(state["title"]);
      const isFinished = status === "completed" || status === "error";
      const call = {
        tool_call_id: toolCallId,
        function_name: toolName,
        arguments: (0, json_guards_1.asRecord)(state["input"]) ?? {},
        ...title || !isFinished ? {
          extra: {
            ...title ? { title } : {},
            ...!isFinished ? { status: status ?? "unknown" } : {}
          }
        } : {}
      };
      return {
        call,
        result: isFinished ? toResult(toolCallId, state, status === "error") : null,
        childSessionId: toolName === TASK_TOOL_NAME ? findChildSessionId(state) : null
      };
    };
    exports.toolPartToCall = toolPartToCall;
    var toResult = (toolCallId, state, isError) => {
      const raw = (0, json_guards_1.asString)(state[isError ? "error" : "output"]) ?? "";
      const { content, originalLength } = (0, truncate_observation_content_1.truncateObservationContent)(raw);
      const time = (0, json_guards_1.asRecord)(state["time"]);
      const attachments = Array.isArray(state["attachments"]) ? state["attachments"].length : 0;
      return {
        source_call_id: toolCallId,
        content,
        extra: {
          is_error: isError,
          ...originalLength !== null ? { truncated: true, original_length_chars: originalLength } : {},
          ...(0, json_guards_1.asNumber)(time?.["compacted"]) !== null ? { pruned_from_context: true } : {},
          ...attachments > 0 ? { attachment_count: attachments } : {}
        }
      };
    };
    var findChildSessionId = (state) => (0, json_guards_1.asNonEmptyString)((0, json_guards_1.asRecord)(state["metadata"])?.["sessionId"]) ?? TASK_OUTPUT_SESSION_ID_REGEX.exec((0, json_guards_1.asString)(state["output"]) ?? "")?.[1] ?? null;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/collect-assistant-parts.js
var require_collect_assistant_parts = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/collect-assistant-parts.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.collectAssistantParts = void 0;
    var json_guards_1 = require_json_guards();
    var opencode_tokens_1 = require_opencode_tokens();
    var tool_part_to_call_1 = require_tool_part_to_call();
    var IGNORED_PART_TYPES = /* @__PURE__ */ new Set(["step-start", "snapshot"]);
    var collectAssistantParts = (parts) => {
      const collected = {
        texts: [],
        reasoning: [],
        toolCalls: [],
        results: [],
        subagentLinks: [],
        patchedFiles: [],
        otherPartTypes: /* @__PURE__ */ new Set(),
        stepTokens: opencode_tokens_1.ZERO_OPENCODE_TOKENS,
        llmCallCount: 0,
        retryCount: 0
      };
      for (const part of parts) {
        addPart(collected, part);
      }
      return collected;
    };
    exports.collectAssistantParts = collectAssistantParts;
    var addPart = (collected, part) => {
      const type = (0, json_guards_1.asString)(part["type"]) ?? "unknown";
      switch (type) {
        case "text":
          collected.texts.push((0, json_guards_1.asString)(part["text"]) ?? "");
          break;
        case "reasoning":
          collected.reasoning.push((0, json_guards_1.asString)(part["text"]) ?? "");
          break;
        case "tool": {
          const { call, result, childSessionId } = (0, tool_part_to_call_1.toolPartToCall)(part);
          collected.toolCalls.push(call);
          if (result) {
            collected.results.push(result);
          }
          if (childSessionId) {
            collected.subagentLinks.push({
              toolCallId: call.tool_call_id,
              childSessionId
            });
          }
          break;
        }
        case "step-finish":
          collected.llmCallCount++;
          collected.stepTokens = (0, opencode_tokens_1.addOpenCodeTokens)(collected.stepTokens, (0, opencode_tokens_1.parseOpenCodeTokens)(part["tokens"]) ?? opencode_tokens_1.ZERO_OPENCODE_TOKENS);
          break;
        case "patch":
          for (const file of Array.isArray(part["files"]) ? part["files"] : []) {
            if (typeof file === "string") {
              collected.patchedFiles.push(file);
            }
          }
          break;
        case "retry":
          collected.retryCount++;
          break;
        default:
          if (!IGNORED_PART_TYPES.has(type)) {
            collected.otherPartTypes.add(type);
          }
      }
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/message-time.js
var require_message_time = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/message-time.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.messageTimeMs = exports.messageTimestamp = void 0;
    var json_guards_1 = require_json_guards();
    var messageTimestamp = (info, field) => {
      const ms = (0, exports.messageTimeMs)(info, field);
      return ms !== null ? new Date(ms).toISOString() : null;
    };
    exports.messageTimestamp = messageTimestamp;
    var messageTimeMs = (info, field) => {
      const ms = (0, json_guards_1.asNumber)((0, json_guards_1.asRecord)(info["time"])?.[field]);
      return ms !== null && ms > 0 && ms < 864e13 ? ms : null;
    };
    exports.messageTimeMs = messageTimeMs;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/assistant-message-to-steps.js
var require_assistant_message_to_steps = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/assistant-message-to-steps.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.assistantMessageToSteps = void 0;
    var json_guards_1 = require_json_guards();
    var collect_assistant_parts_1 = require_collect_assistant_parts();
    var message_time_1 = require_message_time();
    var opencode_tokens_1 = require_opencode_tokens();
    var assistantMessageToSteps = ({ info, parts }, compaction, tokenSemantics) => {
      const collected = (0, collect_assistant_parts_1.collectAssistantParts)(parts);
      const tokens = collected.llmCallCount > 0 ? collected.stepTokens : (0, opencode_tokens_1.parseOpenCodeTokens)(info["tokens"]) ?? opencode_tokens_1.ZERO_OPENCODE_TOKENS;
      const costUsd = (0, json_guards_1.asNumber)(info["cost"]);
      const hasUsage = !(0, opencode_tokens_1.isZeroOpenCodeTokens)(tokens) || (costUsd ?? 0) > 0;
      const modelId = (0, json_guards_1.asNonEmptyString)(info["modelID"]);
      const timestamp = (0, message_time_1.messageTimestamp)(info, "created");
      const message = joinNonEmpty(collected.texts);
      const reasoning = joinNonEmpty(collected.reasoning);
      const agentStep2 = {
        step_id: 0,
        ...timestamp ? { timestamp } : {},
        source: "agent",
        ...modelId ? { model_name: modelId } : {},
        message: compaction ? "" : message,
        ...reasoning ? { reasoning_content: reasoning } : {},
        ...collected.toolCalls.length > 0 ? { tool_calls: collected.toolCalls } : {},
        ...collected.results.length > 0 ? { observation: { results: collected.results } } : {},
        ...hasUsage ? { metrics: (0, opencode_tokens_1.openCodeTokensToMetrics)(tokens, costUsd, tokenSemantics) } : {},
        ...collected.llmCallCount > 0 ? { llm_call_count: collected.llmCallCount } : {},
        extra: {
          ...describeMessage(info),
          ...compaction ? { compaction: true, compaction_auto: compaction.auto } : {},
          ...collected.patchedFiles.length > 0 ? { patched_files: collected.patchedFiles } : {},
          ...collected.retryCount > 0 ? { retry_count: collected.retryCount } : {},
          ...collected.otherPartTypes.size > 0 ? { unconverted_part_types: [...collected.otherPartTypes] } : {}
        }
      };
      if (!compaction) {
        return { steps: [agentStep2], subagentLinks: collected.subagentLinks };
      }
      const completedAt = (0, message_time_1.messageTimestamp)(info, "completed") ?? timestamp;
      const summaryStep = {
        step_id: 0,
        ...completedAt ? { timestamp: completedAt } : {},
        source: "user",
        message,
        extra: { message_id: info["id"], is_compact_summary: true }
      };
      return {
        steps: [agentStep2, summaryStep],
        subagentLinks: collected.subagentLinks
      };
    };
    exports.assistantMessageToSteps = assistantMessageToSteps;
    var describeMessage = (info) => {
      const error = (0, json_guards_1.asRecord)(info["error"]);
      const fields = {
        message_id: info["id"],
        provider_id: (0, json_guards_1.asNonEmptyString)(info["providerID"]),
        agent: (0, json_guards_1.asNonEmptyString)(info["agent"]),
        finish_reason: (0, json_guards_1.asNonEmptyString)(info["finish"]),
        variant: (0, json_guards_1.asNonEmptyString)(info["variant"]),
        error: error ? {
          name: (0, json_guards_1.asNonEmptyString)(error["name"]),
          message: (0, json_guards_1.asNonEmptyString)((0, json_guards_1.asRecord)(error["data"])?.["message"])
        } : null
      };
      return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null));
    };
    var joinNonEmpty = (parts) => parts.filter((part) => part.length > 0).join("\n\n");
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/user-message-to-step.js
var require_user_message_to_step = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/user-message-to-step.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.userMessageToStep = void 0;
    var json_guards_1 = require_json_guards();
    var message_time_1 = require_message_time();
    var userMessageToStep = ({ info, parts }) => {
      const typed = [];
      const synthetic = [];
      const subtaskPrompts = [];
      const attachments = [];
      const mentionedAgents = [];
      for (const part of parts) {
        const text = (0, json_guards_1.asString)(part["text"]);
        switch ((0, json_guards_1.asString)(part["type"])) {
          case "text":
            if (text && part["ignored"] !== true) {
              if (part["synthetic"] === true) {
                synthetic.push(part);
              } else {
                typed.push(text);
              }
            }
            break;
          case "subtask":
            subtaskPrompts.push((0, json_guards_1.asString)(part["prompt"]) ?? "");
            break;
          case "file":
            attachments.push({
              mime: (0, json_guards_1.asNonEmptyString)(part["mime"]),
              filename: (0, json_guards_1.asNonEmptyString)(part["filename"])
            });
            break;
          case "agent":
            mentionedAgents.push((0, json_guards_1.asString)(part["name"]) ?? "");
            break;
        }
      }
      const message = typed.join("\n\n") || synthetic.map((part) => (0, json_guards_1.asString)(part["text"])).join("\n\n") || subtaskPrompts.join("\n\n");
      if (!message && attachments.length === 0) {
        return null;
      }
      const originKind = typed.length > 0 ? null : describeOrigin(synthetic, subtaskPrompts);
      const timestamp = (0, message_time_1.messageTimestamp)(info, "created");
      return {
        step_id: 0,
        ...timestamp ? { timestamp } : {},
        source: "user",
        message,
        extra: {
          message_id: info["id"],
          ...(0, json_guards_1.asNonEmptyString)(info["agent"]) ? { agent: info["agent"] } : {},
          ...originKind ? { origin_kind: originKind } : {},
          ...attachments.length > 0 ? { attachments } : {},
          ...mentionedAgents.length > 0 ? { mentioned_agents: mentionedAgents } : {}
        }
      };
    };
    exports.userMessageToStep = userMessageToStep;
    var describeOrigin = (synthetic, subtaskPrompts) => {
      if (synthetic.some((part) => (0, json_guards_1.asRecord)(part["metadata"])?.["compaction_continue"] === true)) {
        return "compaction-continue";
      }
      if (synthetic.length > 0) {
        return "synthetic";
      }
      return subtaskPrompts.length > 0 ? "subtask" : null;
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/build-opencode-steps.js
var require_build_opencode_steps = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/build-opencode-steps.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.buildOpenCodeSteps = void 0;
    var json_guards_1 = require_json_guards();
    var assistant_message_to_steps_1 = require_assistant_message_to_steps();
    var user_message_to_step_1 = require_user_message_to_step();
    var buildOpenCodeSteps = (messages, tokenSemantics) => {
      const compactionRequests = findCompactionRequests(messages);
      const built = {
        steps: [],
        subagentLinks: [],
        unconvertedMessageCount: 0
      };
      for (const message of messages) {
        switch ((0, json_guards_1.asString)(message.info["role"])) {
          case "user": {
            const step = (0, user_message_to_step_1.userMessageToStep)(message);
            if (step) {
              built.steps.push(step);
            }
            break;
          }
          case "assistant": {
            const parentId = (0, json_guards_1.asNonEmptyString)(message.info["parentID"]);
            const isSummary = message.info["summary"] === true;
            const { steps, subagentLinks } = (0, assistant_message_to_steps_1.assistantMessageToSteps)(message, isSummary ? {
              auto: parentId ? compactionRequests.get(parentId) ?? false : false
            } : null, tokenSemantics);
            built.steps.push(...steps);
            built.subagentLinks.push(...subagentLinks);
            break;
          }
          default:
            built.unconvertedMessageCount++;
        }
      }
      built.steps.forEach((step, index) => {
        step.step_id = index + 1;
      });
      return built;
    };
    exports.buildOpenCodeSteps = buildOpenCodeSteps;
    var findCompactionRequests = (messages) => {
      const requests = /* @__PURE__ */ new Map();
      for (const { info, parts } of messages) {
        const id = (0, json_guards_1.asNonEmptyString)(info["id"]);
        const compaction = parts.find((part) => part["type"] === "compaction");
        if (id && compaction) {
          requests.set(id, compaction["auto"] === true);
        }
      }
      return requests;
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/convert-opencode-transcript.js
var require_convert_opencode_transcript = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/convert-opencode-transcript.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.convertOpenCodeTranscript = void 0;
    var build_leaf_trajectory_1 = require_build_leaf_trajectory();
    var token_totals_1 = require_token_totals();
    var json_guards_1 = require_json_guards();
    var build_opencode_steps_1 = require_build_opencode_steps();
    var message_time_1 = require_message_time();
    var opencode_tokens_1 = require_opencode_tokens();
    var OPENCODE_AGENT_NAME = "opencode";
    var convertOpenCodeTranscript = ({ session, rootSessionId, trajectoryId, extra }) => {
      const version = (0, json_guards_1.asNonEmptyString)(session.info["version"]);
      const { steps, subagentLinks, unconvertedMessageCount } = (0, build_opencode_steps_1.buildOpenCodeSteps)(session.messages, (0, opencode_tokens_1.tokenSemanticsForVersion)(version));
      const totals = (0, token_totals_1.sumStepTokens)(steps);
      const costUsd = steps.reduce((sum, step) => sum + (step.metrics?.cost_usd ?? 0), 0);
      const trajectory = (0, build_leaf_trajectory_1.buildLeafTrajectory)({
        sessionId: rootSessionId,
        trajectoryId,
        agentName: OPENCODE_AGENT_NAME,
        agentVersion: version ?? "unknown",
        steps,
        totals,
        totalCostUsd: costUsd,
        extra: {
          ...extra,
          ...unconvertedMessageCount > 0 ? { unconverted_message_count: unconvertedMessageCount } : {}
        }
      });
      const createdTimes = session.messages.flatMap(({ info }) => (0, message_time_1.messageTimeMs)(info, "created") ?? []);
      const endTimes = session.messages.flatMap(({ info }) => (0, message_time_1.messageTimeMs)(info, "completed") ?? (0, message_time_1.messageTimeMs)(info, "created") ?? []);
      return {
        trajectory,
        totals,
        costUsd,
        subagentLinks,
        startedAtMs: createdTimes.reduce((min, time) => min === null ? time : Math.min(min, time), null),
        endedAtMs: endTimes.reduce((max, time) => max === null ? time : Math.max(max, time), null)
      };
    };
    exports.convertOpenCodeTranscript = convertOpenCodeTranscript;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/resolve-session-title.js
var require_resolve_session_title = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/resolve-session-title.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.resolveSessionTitle = void 0;
    var title_from_prompt_1 = require_title_from_prompt();
    var json_guards_1 = require_json_guards();
    var DEFAULT_TITLE_REGEX = /^(New session|Child session) - \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
    var resolveSessionTitle = (info, trajectory) => {
      const title = (0, json_guards_1.asNonEmptyString)(info["title"]);
      if (title && !DEFAULT_TITLE_REGEX.test(title)) {
        return title;
      }
      const firstPrompt = trajectory.steps.find((step) => step.source === "user" && step.extra?.["origin_kind"] === void 0 && step.extra?.["is_compact_summary"] !== true);
      return typeof firstPrompt?.message === "string" ? (0, title_from_prompt_1.titleFromPrompt)(firstPrompt.message) : null;
    };
    exports.resolveSessionTitle = resolveSessionTitle;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/convert-opencode-session.js
var require_convert_opencode_session = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/opencode/convert/convert-opencode-session.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.convertOpenCodeSession = void 0;
    var activity_stats_1 = require_activity_stats();
    var link_subagent_1 = require_link_subagent();
    var token_totals_1 = require_token_totals();
    var json_guards_1 = require_json_guards();
    var convert_opencode_transcript_1 = require_convert_opencode_transcript();
    var resolve_session_title_1 = require_resolve_session_title();
    var convertOpenCodeSession = (exported, { gitBranch, converterVersion }) => {
      const rootSessionId = (0, json_guards_1.asNonEmptyString)(exported.info["id"]) ?? "unknown";
      const main = (0, convert_opencode_transcript_1.convertOpenCodeTranscript)({
        session: exported,
        rootSessionId,
        trajectoryId: null,
        extra: {}
      });
      const children = exported.childSessions.map((child) => ({
        childSessionId: (0, json_guards_1.asNonEmptyString)(child.info["id"]) ?? "unknown",
        converted: convertChild(rootSessionId, child)
      }));
      linkChildren(rootSessionId, main, children);
      const all = [main, ...children.map(({ converted }) => converted)];
      const allTrajectories = all.map(({ trajectory }) => trajectory);
      const totals = all.map((c) => c.totals).reduce(token_totals_1.addTokenTotals);
      const totalCostUsd = all.reduce((sum, c) => sum + c.costUsd, 0);
      const reportedCostUsd = sumReportedCost([
        exported,
        ...exported.childSessions
      ]);
      const cwd = (0, json_guards_1.asNonEmptyString)(exported.info["directory"]);
      const title = (0, resolve_session_title_1.resolveSessionTitle)(exported.info, main.trajectory);
      const root = {
        ...main.trajectory,
        notes: `Converted from the OpenCode database by meticulous-agent-traces ${converterVersion}. final_metrics totals include every embedded subagent trajectory; total_steps counts root steps only.`,
        final_metrics: {
          total_prompt_tokens: totals.promptTokens,
          total_completion_tokens: totals.completionTokens,
          total_cached_tokens: totals.cachedTokens,
          total_cost_usd: totalCostUsd,
          total_steps: main.trajectory.steps.length,
          extra: {
            includes_subagent_trajectories: true,
            total_cache_creation_tokens: totals.cacheCreationTokens,
            total_steps_including_subagents: allTrajectories.reduce((sum, trajectory) => sum + trajectory.steps.length, 0)
          }
        },
        extra: {
          ...main.trajectory.extra,
          cwd,
          gitBranch,
          title,
          slug: (0, json_guards_1.asNonEmptyString)(exported.info["slug"]),
          opencode_agent: (0, json_guards_1.asNonEmptyString)(exported.info["agent"]),
          opencode_project_id: (0, json_guards_1.asNonEmptyString)(exported.info["projectID"]),
          ...exported.malformedRows.length > 0 ? { malformed_row_count: exported.malformedRows.length } : {}
        },
        ...children.length > 0 ? {
          subagent_trajectories: children.map(({ converted }) => converted.trajectory)
        } : {}
      };
      return {
        trajectory: root,
        stats: {
          cwd,
          gitBranch,
          gitBranches: gitBranch ? [gitBranch] : [],
          pullRequests: [],
          agentVersion: (0, json_guards_1.asNonEmptyString)(exported.info["version"]),
          entrypoint: null,
          permissionModes: [],
          title,
          models: (0, token_totals_1.countModels)(allTrajectories).map(([model]) => model),
          ...getTimeRange(all),
          stepCount: main.trajectory.steps.length,
          subagentCount: children.length,
          totals,
          reportedCostUsd,
          activity: (0, activity_stats_1.computeActivityStats)(root, allTrajectories)
        }
      };
    };
    exports.convertOpenCodeSession = convertOpenCodeSession;
    var convertChild = (rootSessionId, child) => {
      const childSessionId = (0, json_guards_1.asNonEmptyString)(child.info["id"]) ?? "unknown";
      return (0, convert_opencode_transcript_1.convertOpenCodeTranscript)({
        session: child,
        rootSessionId,
        trajectoryId: childSessionId,
        extra: {
          opencode_session_id: childSessionId,
          parent_session_id: (0, json_guards_1.asNonEmptyString)(child.info["parentID"]),
          agent_type: (0, json_guards_1.asNonEmptyString)(child.info["agent"]),
          title: (0, json_guards_1.asNonEmptyString)(child.info["title"])
        }
      });
    };
    var linkChildren = (rootSessionId, main, children) => {
      const childIds = new Set(children.map(({ childSessionId }) => childSessionId));
      const agentTypes = new Map(children.map(({ childSessionId, converted }) => [
        childSessionId,
        converted.trajectory.extra?.["agent_type"] ?? null
      ]));
      for (const parent of [main, ...children.map(({ converted }) => converted)]) {
        for (const { toolCallId, childSessionId } of parent.subagentLinks) {
          if (childIds.has(childSessionId)) {
            (0, link_subagent_1.linkSubagentToToolCall)([parent.trajectory], toolCallId, {
              trajectory_id: childSessionId,
              session_id: rootSessionId,
              extra: { agent_type: agentTypes.get(childSessionId) ?? null }
            });
          }
        }
      }
    };
    var sumReportedCost = (sessions) => {
      const costs = sessions.flatMap(({ info }) => (0, json_guards_1.asNumber)(info["cost"]) ?? []);
      return costs.length > 0 ? costs.reduce((a, b) => a + b, 0) : null;
    };
    var getTimeRange = (transcripts) => {
      const starts = transcripts.flatMap((t) => t.startedAtMs ?? []);
      const ends = transcripts.flatMap((t) => t.endedAtMs ?? []);
      return {
        startedAt: starts.length > 0 ? new Date(Math.min(...starts)).toISOString() : null,
        endedAt: ends.length > 0 ? new Date(Math.max(...ends)).toISOString() : null
      };
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/opencode/format-opencode-export.js
var require_format_opencode_export = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/opencode/format-opencode-export.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.formatOpenCodeExport = void 0;
    var formatOpenCodeExport = (exported) => `${JSON.stringify(exported, null, 2)}
`;
    exports.formatOpenCodeExport = formatOpenCodeExport;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/opencode/strip-opencode-tool-outputs.js
var require_strip_opencode_tool_outputs = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/opencode/strip-opencode-tool-outputs.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.stripOpenCodeToolOutputs = void 0;
    var rewrite_raw_file_1 = require_rewrite_raw_file();
    var tool_output_filter_1 = require_tool_output_filter();
    var json_guards_1 = require_json_guards();
    var format_opencode_export_1 = require_format_opencode_export();
    var OUTPUT_KEYS = ["output", "error"];
    var DROPPED_KEYS = ["attachments"];
    var KEPT_METADATA_KEYS = ["sessionId"];
    var stripOpenCodeToolOutputs = (files, filter) => files.map((file) => (0, rewrite_raw_file_1.rewriteJsonFile)(file, (exported) => {
      const excluded = toolParts(exported).filter((part) => filter.isExcluded({
        names: [(0, json_guards_1.asNonEmptyString)(part["tool"])],
        callId: (0, json_guards_1.asNonEmptyString)(part["callID"]) ?? (0, json_guards_1.asNonEmptyString)(part["id"])
      }));
      excluded.forEach(stripPart);
      return excluded.length > 0;
    }, format_opencode_export_1.formatOpenCodeExport));
    exports.stripOpenCodeToolOutputs = stripOpenCodeToolOutputs;
    var stripPart = (part) => {
      const state = (0, json_guards_1.asRecord)(part["state"]);
      if (!state) {
        return;
      }
      for (const key of OUTPUT_KEYS) {
        if (key in state) {
          state[key] = tool_output_filter_1.EXCLUDED_TOOL_OUTPUT;
        }
      }
      for (const key of DROPPED_KEYS) {
        delete state[key];
      }
      const metadata = (0, json_guards_1.asRecord)(state["metadata"]);
      if (metadata) {
        state["metadata"] = Object.fromEntries(KEPT_METADATA_KEYS.filter((key) => key in metadata).map((key) => [
          key,
          metadata[key]
        ]));
      }
    };
    var toolParts = (exported) => {
      const root = (0, json_guards_1.asRecord)(exported);
      const sessions = [root, ...(0, json_guards_1.asArray)(root?.["childSessions"]) ?? []];
      return sessions.flatMap((session) => records((0, json_guards_1.asRecord)(session)?.["messages"]).flatMap((message) => records(message["parts"]).filter((part) => part["type"] === "tool")));
    };
    var records = (value) => ((0, json_guards_1.asArray)(value) ?? []).flatMap((item) => {
      const record2 = (0, json_guards_1.asRecord)(item);
      return record2 ? [record2] : [];
    });
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/pi/pi-usage.js
var require_pi_usage = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/pi/pi-usage.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.piUsageToMetrics = exports.parsePiUsage = void 0;
    var json_guards_1 = require_json_guards();
    var parsePiUsage = (value) => {
      const usage = (0, json_guards_1.asRecord)(value);
      if (!usage) {
        return null;
      }
      return {
        input: (0, json_guards_1.asNumber)(usage["input"]) ?? 0,
        output: (0, json_guards_1.asNumber)(usage["output"]) ?? 0,
        cacheRead: (0, json_guards_1.asNumber)(usage["cacheRead"]) ?? 0,
        cacheWrite: (0, json_guards_1.asNumber)(usage["cacheWrite"]) ?? 0,
        cacheWrite1h: (0, json_guards_1.asNumber)(usage["cacheWrite1h"]),
        reasoning: (0, json_guards_1.asNumber)(usage["reasoning"]),
        costUsd: (0, json_guards_1.asNumber)((0, json_guards_1.asRecord)(usage["cost"])?.["total"])
      };
    };
    exports.parsePiUsage = parsePiUsage;
    var piUsageToMetrics = (usage) => ({
      prompt_tokens: usage.input + usage.cacheRead + usage.cacheWrite,
      completion_tokens: usage.output,
      cached_tokens: usage.cacheRead,
      ...usage.costUsd !== null ? { cost_usd: usage.costUsd } : {},
      extra: {
        input_tokens: usage.input,
        cache_creation_input_tokens: usage.cacheWrite,
        cache_read_input_tokens: usage.cacheRead,
        ...usage.cacheWrite1h !== null ? { cache_creation_1h_input_tokens: usage.cacheWrite1h } : {},
        ...usage.reasoning !== null ? { reasoning_tokens: usage.reasoning } : {}
      }
    });
    exports.piUsageToMetrics = piUsageToMetrics;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/pi/build-pi-agent-step.js
var require_build_pi_agent_step = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/pi/build-pi-agent-step.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.buildOrphanToolResultStep = exports.buildPiToolResult = exports.buildPiAgentStep = void 0;
    var truncate_observation_content_1 = require_truncate_observation_content();
    var pi_usage_1 = require_pi_usage();
    var buildPiAgentStep = (entry, message) => {
      const step = {
        step_id: 0,
        ...entry.timestamp ? { timestamp: entry.timestamp } : {},
        source: "agent",
        message: joinNonEmpty(message.texts),
        llm_call_count: 1
      };
      const reasoning = joinNonEmpty(message.reasoning);
      if (reasoning) {
        step.reasoning_content = reasoning;
      }
      const model = message.responseModel ?? message.model;
      if (model) {
        step.model_name = model;
      }
      if (message.thinkingLevel) {
        step.reasoning_effort = message.thinkingLevel;
      }
      if (message.toolCalls.length > 0) {
        step.tool_calls = message.toolCalls.map((call) => ({
          tool_call_id: call.id,
          function_name: call.name,
          arguments: call.arguments
        }));
      }
      if (message.usage) {
        step.metrics = (0, pi_usage_1.piUsageToMetrics)(message.usage);
      }
      step.extra = {
        entry_id: entry.id,
        ...message.provider ? { provider: message.provider } : {},
        ...message.api ? { api: message.api } : {},
        ...message.responseModel && message.model !== message.responseModel ? { requested_model: message.model } : {},
        ...message.responseId ? { response_id: message.responseId } : {},
        ...message.stopReason ? { stop_reason: message.stopReason } : {},
        ...message.errorMessage ? { error_message: message.errorMessage } : {},
        ...message.redactedThinkingCount > 0 ? { redacted_thinking_block_count: message.redactedThinkingCount } : {},
        ...message.otherBlockTypes.length > 0 ? { unconverted_block_types: message.otherBlockTypes } : {}
      };
      return step;
    };
    exports.buildPiAgentStep = buildPiAgentStep;
    var buildPiToolResult = (message) => {
      const { content, originalLength } = (0, truncate_observation_content_1.truncateObservationContent)(message.content.texts.join("\n"));
      return {
        content,
        extra: {
          is_error: message.isError,
          ...message.toolName ? { tool_name: message.toolName } : {},
          ...message.content.imageCount > 0 ? { image_count: message.content.imageCount } : {},
          ...message.usage ? { nested_metrics: (0, pi_usage_1.piUsageToMetrics)(message.usage) } : {},
          ...originalLength !== null ? { truncated: true, original_length_chars: originalLength } : {}
        }
      };
    };
    exports.buildPiToolResult = buildPiToolResult;
    var buildOrphanToolResultStep = (entry, message) => {
      const result = (0, exports.buildPiToolResult)(message);
      return {
        step_id: 0,
        ...entry.timestamp ? { timestamp: entry.timestamp } : {},
        source: "system",
        message: "",
        observation: {
          results: [
            {
              content: result.content,
              extra: { ...result.extra, orphan_tool_call_id: message.toolCallId }
            }
          ]
        }
      };
    };
    exports.buildOrphanToolResultStep = buildOrphanToolResultStep;
    var joinNonEmpty = (parts) => parts.filter((part) => part.length > 0).join("\n\n");
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/pi/describe-bash-execution.js
var require_describe_bash_execution = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/pi/describe-bash-execution.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.describeBashExecution = void 0;
    var truncate_observation_content_1 = require_truncate_observation_content();
    var describeBashExecution = (message) => {
      const { content: output } = (0, truncate_observation_content_1.truncateObservationContent)(message.output);
      let text = `Ran \`${message.command}\`
`;
      text += output ? `\`\`\`
${output}
\`\`\`` : "(no output)";
      if (message.cancelled) {
        text += "\n\n(command cancelled)";
      } else if (message.exitCode !== null && message.exitCode !== 0) {
        text += `

Command exited with code ${message.exitCode}`;
      }
      if (message.truncated && message.fullOutputPath) {
        text += `

[Output truncated. Full output: ${message.fullOutputPath}]`;
      }
      return text;
    };
    exports.describeBashExecution = describeBashExecution;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/pi/build-pi-user-step.js
var require_build_pi_user_step = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/pi/build-pi-user-step.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.buildBashExecutionStep = exports.buildCustomMessageStep = exports.buildBranchSummaryStep = exports.buildCompactionSummaryStep = exports.buildPromptStep = void 0;
    var json_guards_1 = require_json_guards();
    var describe_bash_execution_1 = require_describe_bash_execution();
    var pi_usage_1 = require_pi_usage();
    var buildPiUserStep = (entry, message, extra) => ({
      step_id: 0,
      ...entry.timestamp ? { timestamp: entry.timestamp } : {},
      source: "user",
      message,
      extra: { entry_id: entry.id, ...extra }
    });
    var buildPromptStep = (entry, content) => content.texts.length > 0 || content.imageCount > 0 ? buildPiUserStep(entry, content.texts.join("\n\n"), {
      ...content.imageCount > 0 ? { image_count: content.imageCount } : {}
    }) : null;
    exports.buildPromptStep = buildPromptStep;
    var buildCompactionSummaryStep = (entry, summary, tokensBefore) => buildPiUserStep(entry, (0, json_guards_1.asString)(summary) ?? "", {
      is_compact_summary: true,
      tokens_before: (0, json_guards_1.asNumber)(tokensBefore),
      ...summaryUsageExtra(entry)
    });
    exports.buildCompactionSummaryStep = buildCompactionSummaryStep;
    var buildBranchSummaryStep = (entry, summary, fromId) => buildPiUserStep(entry, (0, json_guards_1.asString)(summary) ?? "", {
      origin_kind: "branch_summary",
      from_entry_id: (0, json_guards_1.asNonEmptyString)(fromId),
      ...summaryUsageExtra(entry)
    });
    exports.buildBranchSummaryStep = buildBranchSummaryStep;
    var buildCustomMessageStep = (entry, content, customType, display) => buildPiUserStep(entry, content.texts.join("\n\n"), {
      origin_kind: "custom_message",
      custom_type: customType,
      display
    });
    exports.buildCustomMessageStep = buildCustomMessageStep;
    var buildBashExecutionStep = (entry, message) => buildPiUserStep(entry, (0, describe_bash_execution_1.describeBashExecution)(message), {
      origin_kind: "bash_execution",
      exit_code: message.exitCode,
      ...message.excludeFromContext ? { exclude_from_context: true } : {}
    });
    exports.buildBashExecutionStep = buildBashExecutionStep;
    var summaryUsageExtra = (entry) => {
      const usage = (0, pi_usage_1.parsePiUsage)(entry.raw["usage"]);
      return usage ? { summary_metrics: (0, pi_usage_1.piUsageToMetrics)(usage) } : {};
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/pi/parse-pi-message.js
var require_parse_pi_message = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/pi/parse-pi-message.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseContent = exports.parsePiMessage = void 0;
    var json_guards_1 = require_json_guards();
    var pi_usage_1 = require_pi_usage();
    var parsePiMessage = (value) => {
      const message = (0, json_guards_1.asRecord)(value);
      const role = (0, json_guards_1.asString)(message?.["role"]);
      if (!message || role === null) {
        return null;
      }
      switch (role) {
        case "user":
          return { role, ...(0, exports.parseContent)(message["content"]) };
        case "assistant":
          return parseAssistant(message);
        case "toolResult":
          return {
            role,
            toolCallId: (0, json_guards_1.asNonEmptyString)(message["toolCallId"]),
            toolName: (0, json_guards_1.asNonEmptyString)(message["toolName"]),
            content: (0, exports.parseContent)(message["content"]),
            isError: message["isError"] === true,
            usage: (0, pi_usage_1.parsePiUsage)(message["usage"])
          };
        case "bashExecution":
          return {
            role,
            command: (0, json_guards_1.asString)(message["command"]) ?? "",
            output: (0, json_guards_1.asString)(message["output"]) ?? "",
            exitCode: (0, json_guards_1.asNumber)(message["exitCode"]),
            cancelled: message["cancelled"] === true,
            truncated: message["truncated"] === true,
            fullOutputPath: (0, json_guards_1.asNonEmptyString)(message["fullOutputPath"]),
            excludeFromContext: message["excludeFromContext"] === true
          };
        // Version 2 files call extension messages `hookMessage`.
        case "custom":
        case "hookMessage":
          return {
            role: "custom",
            customType: (0, json_guards_1.asNonEmptyString)(message["customType"]),
            display: message["display"] !== false,
            ...(0, exports.parseContent)(message["content"])
          };
        case "branchSummary":
          return {
            role,
            summary: (0, json_guards_1.asString)(message["summary"]) ?? "",
            fromId: (0, json_guards_1.asNonEmptyString)(message["fromId"])
          };
        case "compactionSummary":
          return {
            role,
            summary: (0, json_guards_1.asString)(message["summary"]) ?? "",
            tokensBefore: (0, json_guards_1.asNumber)(message["tokensBefore"])
          };
        case "system":
          return { role };
        default:
          return { role: "other", originalRole: role };
      }
    };
    exports.parsePiMessage = parsePiMessage;
    var parseContent = (value) => {
      const text = (0, json_guards_1.asString)(value);
      if (text !== null) {
        return { texts: [text], imageCount: 0 };
      }
      const content = { texts: [], imageCount: 0 };
      for (const block of (0, json_guards_1.asArray)(value) ?? []) {
        const record2 = (0, json_guards_1.asRecord)(block);
        if (record2?.["type"] === "text") {
          content.texts.push((0, json_guards_1.asString)(record2["text"]) ?? "");
        } else if (record2?.["type"] === "image") {
          content.imageCount++;
        }
      }
      return content;
    };
    exports.parseContent = parseContent;
    var parseAssistant = (message) => {
      const parsed = {
        role: "assistant",
        texts: [],
        reasoning: [],
        redactedThinkingCount: 0,
        toolCalls: [],
        otherBlockTypes: [],
        provider: (0, json_guards_1.asNonEmptyString)(message["provider"]),
        api: (0, json_guards_1.asNonEmptyString)(message["api"]),
        model: (0, json_guards_1.asNonEmptyString)(message["model"]),
        responseModel: (0, json_guards_1.asNonEmptyString)(message["responseModel"]),
        responseId: (0, json_guards_1.asNonEmptyString)(message["responseId"]),
        thinkingLevel: (0, json_guards_1.asNonEmptyString)(message["thinkingLevel"]),
        stopReason: (0, json_guards_1.asNonEmptyString)(message["stopReason"]),
        errorMessage: (0, json_guards_1.asNonEmptyString)(message["errorMessage"]),
        usage: (0, pi_usage_1.parsePiUsage)(message["usage"])
      };
      for (const block of (0, json_guards_1.asArray)(message["content"]) ?? []) {
        addAssistantBlock(parsed, (0, json_guards_1.asRecord)(block));
      }
      return parsed;
    };
    var addAssistantBlock = (parsed, block) => {
      const type = (0, json_guards_1.asString)(block?.["type"]);
      if (!block || type === null) {
        return;
      }
      const id = (0, json_guards_1.asNonEmptyString)(block["id"]);
      const name = (0, json_guards_1.asNonEmptyString)(block["name"]);
      if (type === "text") {
        parsed.texts.push((0, json_guards_1.asString)(block["text"]) ?? "");
      } else if (type === "thinking") {
        const thinking = (0, json_guards_1.asString)(block["thinking"]) ?? "";
        parsed.reasoning.push(thinking);
        if (block["redacted"] === true && !thinking) {
          parsed.redactedThinkingCount++;
        }
      } else if (type === "toolCall" && id && name) {
        parsed.toolCalls.push({
          id,
          name,
          arguments: (0, json_guards_1.asRecord)(block["arguments"]) ?? {}
        });
      } else if (!parsed.otherBlockTypes.includes(type)) {
        parsed.otherBlockTypes.push(type);
      }
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/pi/build-pi-steps.js
var require_build_pi_steps = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/pi/build-pi-steps.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.buildPiSteps = void 0;
    var assert_never_1 = require_assert_never();
    var json_guards_1 = require_json_guards();
    var build_pi_agent_step_1 = require_build_pi_agent_step();
    var build_pi_user_step_1 = require_build_pi_user_step();
    var parse_pi_message_1 = require_parse_pi_message();
    var NON_CONVERSATION_ENTRY_TYPES = /* @__PURE__ */ new Set([
      "model_change",
      "thinking_level_change",
      "session_info",
      "label",
      "custom",
      "usage",
      "context_edit"
    ]);
    var buildPiSteps = (path) => {
      const context = {
        steps: [],
        stepsByToolCallId: /* @__PURE__ */ new Map(),
        unconvertedTypes: /* @__PURE__ */ new Set()
      };
      for (const entry of path) {
        addEntry(context, entry);
      }
      context.steps.forEach((step, index) => {
        step.step_id = index + 1;
      });
      return {
        steps: context.steps,
        unconvertedTypes: [...context.unconvertedTypes]
      };
    };
    exports.buildPiSteps = buildPiSteps;
    var addEntry = (context, entry) => {
      const { raw } = entry;
      switch (entry.type) {
        case "message": {
          const message = (0, parse_pi_message_1.parsePiMessage)(raw["message"]);
          if (message) {
            addMessage(context, entry, message);
          }
          return;
        }
        case "compaction":
          context.steps.push((0, build_pi_user_step_1.buildCompactionSummaryStep)(entry, raw["summary"], raw["tokensBefore"]));
          return;
        case "branch_summary":
          context.steps.push((0, build_pi_user_step_1.buildBranchSummaryStep)(entry, raw["summary"], raw["fromId"]));
          return;
        case "custom_message":
          context.steps.push((0, build_pi_user_step_1.buildCustomMessageStep)(entry, (0, parse_pi_message_1.parseContent)(raw["content"]), (0, json_guards_1.asNonEmptyString)(raw["customType"]), raw["display"] !== false));
          return;
        default:
          if (!NON_CONVERSATION_ENTRY_TYPES.has(entry.type)) {
            context.unconvertedTypes.add(entry.type);
          }
      }
    };
    var addMessage = (context, entry, message) => {
      const { steps } = context;
      switch (message.role) {
        case "user": {
          const step = (0, build_pi_user_step_1.buildPromptStep)(entry, message);
          if (step) {
            steps.push(step);
          }
          return;
        }
        case "assistant": {
          const step = (0, build_pi_agent_step_1.buildPiAgentStep)(entry, message);
          steps.push(step);
          for (const call of message.toolCalls) {
            context.stepsByToolCallId.set(call.id, step);
          }
          return;
        }
        case "toolResult":
          attachToolResult(context, entry, message);
          return;
        case "bashExecution":
          steps.push((0, build_pi_user_step_1.buildBashExecutionStep)(entry, message));
          return;
        case "custom":
          steps.push((0, build_pi_user_step_1.buildCustomMessageStep)(entry, message, message.customType, message.display));
          return;
        case "compactionSummary":
          steps.push((0, build_pi_user_step_1.buildCompactionSummaryStep)(entry, message.summary, message.tokensBefore));
          return;
        case "branchSummary":
          steps.push((0, build_pi_user_step_1.buildBranchSummaryStep)(entry, message.summary, message.fromId));
          return;
        case "system":
          return;
        case "other":
          context.unconvertedTypes.add(`message:${message.originalRole}`);
          return;
        default:
          (0, assert_never_1.assertNever)(message);
      }
    };
    var attachToolResult = (context, entry, message) => {
      const { toolCallId } = message;
      const step = toolCallId ? context.stepsByToolCallId.get(toolCallId) : void 0;
      if (!step || !toolCallId) {
        context.steps.push((0, build_pi_agent_step_1.buildOrphanToolResultStep)(entry, message));
        return;
      }
      step.observation ??= { results: [] };
      step.observation.results.push({
        source_call_id: toolCallId,
        ...(0, build_pi_agent_step_1.buildPiToolResult)(message)
      });
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/pi/collect-pi-metadata.js
var require_collect_pi_metadata = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/pi/collect-pi-metadata.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.collectPiMetadata = void 0;
    var json_guards_1 = require_json_guards();
    var pi_usage_1 = require_pi_usage();
    var collectPiMetadata = ({ header, entries: entries2 }) => {
      const timestamps = [
        header?.timestamp ?? null,
        ...entries2.map((e) => e.timestamp)
      ].filter((t) => t !== null && !Number.isNaN(Date.parse(t))).sort();
      const latestSessionInfo = entries2.filter((entry) => entry.type === "session_info").at(-1);
      return {
        cwd: header?.cwd ?? null,
        name: (0, json_guards_1.asString)(latestSessionInfo?.raw["name"])?.trim() || null,
        startedAt: timestamps[0] ?? null,
        endedAt: timestamps.at(-1) ?? null,
        reportedCostUsd: sumReportedCost(entries2)
      };
    };
    exports.collectPiMetadata = collectPiMetadata;
    var sumReportedCost = (entries2) => {
      let total = null;
      for (const entry of entries2) {
        const cost = (0, pi_usage_1.parsePiUsage)(findUsage(entry))?.costUsd ?? null;
        if (cost !== null) {
          total = (total ?? 0) + cost;
        }
      }
      return total;
    };
    var findUsage = (entry) => {
      switch (entry.type) {
        case "usage":
        case "compaction":
        case "branch_summary":
          return entry.raw["usage"];
        case "message": {
          const message = (0, json_guards_1.asRecord)(entry.raw["message"]);
          const role = message?.["role"];
          return role === "assistant" || role === "toolResult" ? message?.["usage"] : null;
        }
        default:
          return null;
      }
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/pi/select-active-branch.js
var require_select_active_branch = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/pi/select-active-branch.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.selectActiveBranch = void 0;
    var selectActiveBranch = (entries2) => {
      const byId = new Map(entries2.map((entry) => [entry.id, entry]));
      const path = [];
      const onPath = /* @__PURE__ */ new Set();
      let current = entries2.at(-1);
      while (current && !onPath.has(current.id)) {
        path.push(current);
        onPath.add(current.id);
        current = current.parentId ? byId.get(current.parentId) : void 0;
      }
      path.reverse();
      const parentIds = new Set(entries2.map((entry) => entry.parentId));
      const abandoned = entries2.filter((entry) => !onPath.has(entry.id));
      return {
        path,
        abandonedEntryCount: abandoned.length,
        abandonedBranchCount: abandoned.filter((entry) => !parentIds.has(entry.id)).length
      };
    };
    exports.selectActiveBranch = selectActiveBranch;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/pi/convert-pi-session.js
var require_convert_pi_session = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/pi/convert-pi-session.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.convertPiSession = void 0;
    var atif_types_1 = require_atif_types();
    var activity_stats_1 = require_activity_stats();
    var title_from_prompt_1 = require_title_from_prompt();
    var token_totals_1 = require_token_totals();
    var build_pi_steps_1 = require_build_pi_steps();
    var collect_pi_metadata_1 = require_collect_pi_metadata();
    var select_active_branch_1 = require_select_active_branch();
    var PI_AGENT_NAME = "pi";
    var convertPiSession = ({ sessionId, parsed, gitBranch }, converterVersion) => {
      const metadata = (0, collect_pi_metadata_1.collectPiMetadata)(parsed);
      const branch = (0, select_active_branch_1.selectActiveBranch)(parsed.entries);
      const { steps, unconvertedTypes } = (0, build_pi_steps_1.buildPiSteps)(branch.path);
      const totals = (0, token_totals_1.sumStepTokens)(steps);
      const firstPrompt = steps.find((step) => step.source === "user" && step.extra?.["origin_kind"] === void 0);
      const title = metadata.name ?? (0, title_from_prompt_1.titleFromPrompt)(typeof firstPrompt?.message === "string" ? firstPrompt.message : null);
      const header = parsed.header;
      const trajectory = {
        schema_version: atif_types_1.ATIF_SCHEMA_VERSION,
        session_id: sessionId,
        agent: { name: PI_AGENT_NAME, version: "unknown" },
        steps,
        notes: `Converted from a Pi session file by meticulous-agent-traces ${converterVersion}. Only the active branch is converted; abandoned branches remain in the raw upload. Token totals cover assistant messages on the active branch, while pi_reported_cost_usd mirrors Pi's own session stats (every branch, plus compaction, branch-summary and tool usage). Pi does not record its version.`,
        final_metrics: {
          total_prompt_tokens: totals.promptTokens,
          total_completion_tokens: totals.completionTokens,
          total_cached_tokens: totals.cachedTokens,
          total_steps: steps.length,
          extra: {
            total_cache_creation_tokens: totals.cacheCreationTokens,
            ...metadata.reportedCostUsd !== null ? { pi_reported_cost_usd: metadata.reportedCostUsd } : {}
          }
        },
        extra: {
          cwd: metadata.cwd,
          gitBranch,
          title,
          pi_session_version: header?.version ?? null,
          ...header?.id && header.id !== sessionId ? { header_session_id: header.id } : {},
          ...header?.parentSession ? { parent_session: header.parentSession } : {},
          abandoned_entry_count: branch.abandonedEntryCount,
          abandoned_branch_count: branch.abandonedBranchCount,
          ...unconvertedTypes.length > 0 ? { unconverted_entry_types: unconvertedTypes } : {},
          ...parsed.malformedLineCount > 0 ? { malformed_line_count: parsed.malformedLineCount } : {}
        }
      };
      const models = (0, token_totals_1.countModels)([trajectory]).map(([model]) => model);
      if (models[0]) {
        trajectory.agent.model_name = models[0];
      }
      return {
        trajectory,
        stats: {
          cwd: metadata.cwd,
          gitBranch,
          gitBranches: gitBranch ? [gitBranch] : [],
          pullRequests: [],
          agentVersion: null,
          entrypoint: null,
          permissionModes: [],
          title,
          models,
          startedAt: metadata.startedAt,
          endedAt: metadata.endedAt,
          stepCount: steps.length,
          subagentCount: 0,
          totals,
          reportedCostUsd: metadata.reportedCostUsd,
          activity: (0, activity_stats_1.computeActivityStats)(trajectory, [trajectory])
        }
      };
    };
    exports.convertPiSession = convertPiSession;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/pi/parse-pi-session.js
var require_parse_pi_session = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/pi/parse-pi-session.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parsePiSession = void 0;
    var json_guards_1 = require_json_guards();
    var parsePiSession = (text) => {
      const lines = text.split("\n").filter((line) => line.trim());
      const parsed = {
        header: null,
        entries: [],
        malformedLineCount: 0
      };
      for (const [index, rawLine] of lines.entries()) {
        const line = parseJsonLine(rawLine);
        if (!line) {
          parsed.malformedLineCount++;
          continue;
        }
        if (line["type"] === "session" && !parsed.header) {
          parsed.header = toHeader(line);
          continue;
        }
        parsed.entries.push(toEntry(line, index, parsed.entries.at(-1)));
      }
      return parsed;
    };
    exports.parsePiSession = parsePiSession;
    var toEntry = (line, index, previous) => {
      const id = (0, json_guards_1.asNonEmptyString)(line["id"]);
      return {
        type: (0, json_guards_1.asString)(line["type"]) ?? "",
        id: id ?? `line-${index + 1}`,
        parentId: id ? (0, json_guards_1.asNonEmptyString)(line["parentId"]) : previous?.id ?? null,
        timestamp: (0, json_guards_1.asNonEmptyString)(line["timestamp"]),
        raw: line
      };
    };
    var toHeader = (line) => ({
      id: (0, json_guards_1.asNonEmptyString)(line["id"]),
      version: (0, json_guards_1.asNumber)(line["version"]) ?? 1,
      cwd: (0, json_guards_1.asNonEmptyString)(line["cwd"]),
      timestamp: (0, json_guards_1.asNonEmptyString)(line["timestamp"]),
      parentSession: (0, json_guards_1.asNonEmptyString)(line["parentSession"])
    });
    var parseJsonLine = (rawLine) => {
      try {
        const parsed = (0, json_guards_1.asRecord)(JSON.parse(rawLine));
        return parsed && (0, json_guards_1.asString)(parsed["type"]) !== null ? parsed : null;
      } catch {
        return null;
      }
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/pi/build-pi-payload.js
var require_build_pi_payload = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/pi/build-pi-payload.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.buildPiPayload = void 0;
    var read_git_branch_1 = require_read_git_branch();
    var convert_pi_session_1 = require_convert_pi_session();
    var parse_pi_session_1 = require_parse_pi_session();
    var buildPiPayload = ({ sessionId, projectDirName, file }, converterVersion) => {
      const parsed = (0, parse_pi_session_1.parsePiSession)(file.content);
      const { trajectory, stats } = (0, convert_pi_session_1.convertPiSession)({
        sessionId,
        parsed,
        // Pi doesn't record the branch, so this is the one checked out at upload time.
        gitBranch: (0, read_git_branch_1.readGitBranch)(parsed.header?.cwd ?? null)
      }, converterVersion);
      return {
        envelope: {
          envelopeVersion: 1,
          agent: "pi",
          sessionId,
          projectDirName,
          files: [file]
        },
        trajectory,
        stats
      };
    };
    exports.buildPiPayload = buildPiPayload;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/pi/strip-pi-tool-outputs.js
var require_strip_pi_tool_outputs = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/pi/strip-pi-tool-outputs.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.stripPiToolOutputs = void 0;
    var rewrite_raw_file_1 = require_rewrite_raw_file();
    var tool_output_filter_1 = require_tool_output_filter();
    var json_guards_1 = require_json_guards();
    var KEPT_RESULT_KEYS = /* @__PURE__ */ new Set([
      "role",
      "toolCallId",
      "toolName",
      "isError",
      "timestamp",
      "usage"
    ]);
    var stripPiToolOutputs = (files, filter) => files.map((file) => (0, rewrite_raw_file_1.rewriteJsonLinesFile)(file, (line) => {
      const message = (0, json_guards_1.asRecord)((0, json_guards_1.asRecord)(line)?.["message"]);
      if (message?.["role"] !== "toolResult" || !filter.isExcluded({
        names: [(0, json_guards_1.asNonEmptyString)(message["toolName"])],
        callId: (0, json_guards_1.asNonEmptyString)(message["toolCallId"])
      })) {
        return false;
      }
      (0, rewrite_raw_file_1.keepOnly)(message, KEPT_RESULT_KEYS, {
        content: [{ type: "text", text: tool_output_filter_1.EXCLUDED_TOOL_OUTPUT }]
      });
      return true;
    }));
    exports.stripPiToolOutputs = stripPiToolOutputs;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/hook-events/parse-spooled-event.js
var require_parse_spooled_event = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/hook-events/parse-spooled-event.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.readSpooledEventSessionId = exports.parseSpooledEvent = void 0;
    var constants_1 = require_constants();
    var json_guards_1 = require_json_guards();
    var parseSpooledEvent = (text) => {
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        return null;
      }
      const record2 = (0, json_guards_1.asRecord)(parsed);
      const event = (0, json_guards_1.asNonEmptyString)(record2?.["event"]);
      if (!record2 || !event) {
        return null;
      }
      return {
        event,
        projectDir: (0, json_guards_1.asNonEmptyString)(record2["projectDir"]),
        cwd: (0, json_guards_1.asNonEmptyString)(record2["cwd"]),
        payload: (0, json_guards_1.asRecord)(record2["payload"])
      };
    };
    exports.parseSpooledEvent = parseSpooledEvent;
    var readSpooledEventSessionId = (text, sessionIdField) => {
      const fallbackRegex = new RegExp(`"${sessionIdField}"\\s*:\\s*"([A-Za-z0-9_-]{1,128})"`);
      const sessionId = (0, json_guards_1.asNonEmptyString)((0, exports.parseSpooledEvent)(text)?.payload?.[sessionIdField]) ?? fallbackRegex.exec(text)?.[1] ?? null;
      return sessionId && constants_1.AGENT_TRACE_SESSION_ID_REGEX.test(sessionId) ? sessionId : null;
    };
    exports.readSpooledEventSessionId = readSpooledEventSessionId;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/identity/detect-environment.js
var require_detect_environment = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/identity/detect-environment.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.detectEnvironment = exports.ENVIRONMENT_ID_ENV_VAR = exports.ENVIRONMENT_ENV_VAR = void 0;
    exports.ENVIRONMENT_ENV_VAR = "METICULOUS_AGENT_TRACES_ENVIRONMENT";
    exports.ENVIRONMENT_ID_ENV_VAR = "METICULOUS_AGENT_TRACES_ENVIRONMENT_ID";
    var detectEnvironment = (env) => {
      const override = env[exports.ENVIRONMENT_ENV_VAR]?.trim();
      if (override) {
        return {
          environment: override,
          environmentId: env[exports.ENVIRONMENT_ID_ENV_VAR]?.trim() || null
        };
      }
      if (env["CLAUDE_CODE_REMOTE"] === "true") {
        return detected("claude-code-web", env["CLAUDE_CODE_REMOTE_SESSION_ID"]);
      }
      if (env["CONDUCTOR_WORKSPACE_ID"]) {
        return detected(env["CONDUCTOR_IS_LOCAL"] === "0" ? "conductor-cloud" : "conductor-local", env["CONDUCTOR_WORKSPACE_ID"]);
      }
      if (env["CURSOR_AGENT_SOCKET"]) {
        return detected("cursor-cloud", void 0);
      }
      if (env["GITHUB_ACTIONS"] === "true") {
        return detected("github-actions", env["GITHUB_RUN_ID"]);
      }
      if (env["CI"] && env["CI"] !== "false" && env["CI"] !== "0") {
        return detected("ci", void 0);
      }
      return detected("local", void 0);
    };
    exports.detectEnvironment = detectEnvironment;
    var detected = (environment, environmentId) => ({
      environment,
      environmentId: environmentId || null
    });
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/identity/parse-git-config.js
var require_parse_git_config = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/identity/parse-git-config.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.getLastGitConfigValue = exports.parseGitConfig = void 0;
    var SECTION_REGEX = /^\[\s*([A-Za-z0-9.-]+)(?:\s+"((?:[^"\\]|\\.)*)")?\s*\]/;
    var KEY_REGEX = /^([A-Za-z][A-Za-z0-9-]*)\s*(?:=(.*))?$/;
    var parseGitConfig = (text) => {
      const entries2 = [];
      let section = null;
      let subsection = null;
      for (const line of joinContinuations(text)) {
        let rest = line.trim();
        const sectionMatch = SECTION_REGEX.exec(rest);
        if (sectionMatch) {
          ({ section, subsection } = parseSectionHeader(sectionMatch[1] ?? "", sectionMatch[2]));
          rest = rest.slice(sectionMatch[0].length).trim();
        }
        if (!rest || rest.startsWith("#") || rest.startsWith(";") || !section) {
          continue;
        }
        const keyMatch = KEY_REGEX.exec(rest);
        if (!keyMatch) {
          continue;
        }
        entries2.push({
          section,
          subsection,
          key: (keyMatch[1] ?? "").toLowerCase(),
          value: keyMatch[2] === void 0 ? "true" : parseValue(keyMatch[2])
        });
      }
      return entries2;
    };
    exports.parseGitConfig = parseGitConfig;
    var getLastGitConfigValue = (entries2, section, subsection, key) => {
      for (let i = entries2.length - 1; i >= 0; i--) {
        const entry = entries2[i];
        if (entry && entry.section === section && entry.subsection === subsection && entry.key === key) {
          return entry.value;
        }
      }
      return null;
    };
    exports.getLastGitConfigValue = getLastGitConfigValue;
    var parseSectionHeader = (name, quotedSubsection) => {
      if (quotedSubsection !== void 0) {
        return {
          section: name.toLowerCase(),
          subsection: quotedSubsection.replace(/\\(.)/g, "$1")
        };
      }
      const dot = name.indexOf(".");
      if (dot === -1) {
        return { section: name.toLowerCase(), subsection: null };
      }
      return {
        section: name.slice(0, dot).toLowerCase(),
        subsection: name.slice(dot + 1).toLowerCase()
      };
    };
    var parseValue = (raw) => {
      let result = "";
      let inQuotes = false;
      for (let i = 0; i < raw.length; i++) {
        const char = raw[i];
        if (char === "\\" && i + 1 < raw.length) {
          const next = raw[++i];
          result += next === "n" ? "\n" : next === "t" ? "	" : next ?? "";
        } else if (char === '"') {
          inQuotes = !inQuotes;
        } else if ((char === "#" || char === ";") && !inQuotes) {
          break;
        } else {
          result += char;
        }
      }
      return result.trim();
    };
    var joinContinuations = (text) => {
      const lines = [];
      let pending = "";
      for (const line of text.split(/\r?\n/)) {
        if (/(^|[^\\])(\\\\)*\\$/.test(line)) {
          pending += line.slice(0, -1);
          continue;
        }
        lines.push(pending + line);
        pending = "";
      }
      if (pending) {
        lines.push(pending);
      }
      return lines;
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/identity/read-git-config.js
var require_read_git_config = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/identity/read-git-config.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.readGitConfig = void 0;
    var os_1 = __require("os");
    var path_1 = __require("path");
    var find_git_dirs_1 = require_find_git_dirs();
    var parse_git_config_1 = require_parse_git_config();
    var MAX_INCLUDE_DEPTH = 10;
    var readGitConfig = (path, gitDirs, depth = 0) => {
      const text = (0, find_git_dirs_1.readTextOrNull)(path);
      if (text === null || depth > MAX_INCLUDE_DEPTH) {
        return [];
      }
      return (0, parse_git_config_1.parseGitConfig)(text).flatMap((entry) => {
        const includePath = getIncludePath(entry, gitDirs, (0, path_1.dirname)(path));
        return includePath ? (0, exports.readGitConfig)(includePath, gitDirs, depth + 1) : [entry];
      });
    };
    exports.readGitConfig = readGitConfig;
    var matchesGitDirCondition = (condition, gitDirs, configDir) => {
      const match = /^gitdir(\/i)?:(.+)$/.exec(condition);
      if (!match?.[2]) {
        return false;
      }
      const regex = gitDirPatternToRegex(match[2], configDir, !!match[1]);
      return gitDirs.some((gitDir) => regex.test(`${gitDir}/`));
    };
    var getIncludePath = (entry, gitDirs, configDir) => {
      if (entry.key !== "path") {
        return null;
      }
      const isInclude = entry.section === "include" && entry.subsection === null;
      const isMatchingIncludeIf = entry.section === "includeif" && entry.subsection !== null && matchesGitDirCondition(entry.subsection, gitDirs, configDir);
      if (!isInclude && !isMatchingIncludeIf) {
        return null;
      }
      const expanded = expandHome(entry.value);
      return (0, path_1.isAbsolute)(expanded) ? expanded : (0, path_1.resolve)(configDir, expanded);
    };
    var gitDirPatternToRegex = (rawPattern, configDir, caseInsensitive) => {
      let pattern = expandHome(rawPattern);
      if (pattern.startsWith("./")) {
        pattern = (0, path_1.join)(configDir, pattern.slice(2));
      } else if (!(0, path_1.isAbsolute)(pattern)) {
        pattern = `**/${pattern}`;
      }
      if (pattern.endsWith("/")) {
        pattern += "**";
      }
      const source = pattern.split(/(\*\*\/|\*\*|\*|\?)/).map((part) => {
        switch (part) {
          case "**/":
            return "(?:.*/)?";
          case "**":
            return ".*";
          case "*":
            return "[^/]*";
          case "?":
            return "[^/]";
          default:
            return part.replace(/[.+^${}()|[\]\\]/g, "\\$&");
        }
      }).join("");
      return new RegExp(`^${source}/?$`, caseInsensitive ? "i" : "");
    };
    var expandHome = (path) => path === "~" || path.startsWith("~/") ? (0, path_1.join)((0, os_1.homedir)(), path.slice(1)) : path;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/identity/strip-url-credentials.js
var require_strip_url_credentials = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/identity/strip-url-credentials.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.stripUrlCredentials = void 0;
    var stripUrlCredentials = (remoteUrl) => {
      const trimmed = remoteUrl.trim();
      if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
        return trimmed;
      }
      try {
        const url = new URL(trimmed);
        if (url.protocol === "ssh:" || url.protocol === "git+ssh:") {
          url.password = "";
        } else {
          url.username = "";
          url.password = "";
        }
        return url.toString();
      } catch {
        return trimmed.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]*@/i, "$1");
      }
    };
    exports.stripUrlCredentials = stripUrlCredentials;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/identity/resolve-identity.js
var require_resolve_identity = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/identity/resolve-identity.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.createIdentityResolver = void 0;
    var os_1 = __require("os");
    var path_1 = __require("path");
    var detect_environment_1 = require_detect_environment();
    var find_git_dirs_1 = require_find_git_dirs();
    var normalize_git_remote_url_1 = require_normalize_git_remote_url();
    var parse_git_config_1 = require_parse_git_config();
    var read_git_config_1 = require_read_git_config();
    var strip_url_credentials_1 = require_strip_url_credentials();
    var createIdentityResolver = () => {
      const cache = /* @__PURE__ */ new Map();
      return (cwd) => {
        const key = cwd ?? "";
        const cached = cache.get(key);
        if (cached) {
          return cached;
        }
        const identity2 = resolveIdentity(cwd);
        cache.set(key, identity2);
        return identity2;
      };
    };
    exports.createIdentityResolver = createIdentityResolver;
    var resolveIdentity = (cwd) => {
      const gitDirs = cwd ? (0, find_git_dirs_1.findGitDirs)(cwd) : null;
      const conditionDirs = gitDirs ? [gitDirs.gitDir, gitDirs.commonDir] : [];
      const repoEntries = gitDirs ? [
        ...(0, read_git_config_1.readGitConfig)((0, path_1.join)(gitDirs.commonDir, "config"), conditionDirs),
        ...(0, read_git_config_1.readGitConfig)((0, path_1.join)(gitDirs.gitDir, "config.worktree"), conditionDirs)
      ] : [];
      const remoteUrl = (0, parse_git_config_1.getLastGitConfigValue)(repoEntries, "remote", "origin", "url");
      return {
        userEmail: resolveUserEmail(repoEntries, conditionDirs),
        gitRemoteUrl: remoteUrl ? (0, strip_url_credentials_1.stripUrlCredentials)(remoteUrl) : null,
        gitRepository: remoteUrl ? (0, normalize_git_remote_url_1.normalizeGitRemoteUrl)(remoteUrl) : null,
        osUsername: safely(() => (0, os_1.userInfo)().username),
        hostname: safely(() => (0, os_1.hostname)()),
        platform: process.platform,
        osRelease: safely(() => (0, os_1.release)()),
        timeZone: safely(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
        ...(0, detect_environment_1.detectEnvironment)(process.env)
      };
    };
    var resolveUserEmail = (repoEntries, conditionDirs) => {
      const xdgConfigHome = process.env["XDG_CONFIG_HOME"] || (0, path_1.join)((0, os_1.homedir)(), ".config");
      const candidates = [
        () => repoEntries,
        () => (0, read_git_config_1.readGitConfig)((0, path_1.join)((0, os_1.homedir)(), ".gitconfig"), conditionDirs),
        () => (0, read_git_config_1.readGitConfig)((0, path_1.join)(xdgConfigHome, "git", "config"), conditionDirs)
      ];
      for (const readEntries of candidates) {
        const email = (0, parse_git_config_1.getLastGitConfigValue)(readEntries(), "user", null, "email");
        if (email) {
          return email;
        }
      }
      return null;
    };
    var safely = (read) => {
      try {
        return read() || null;
      } catch {
        return null;
      }
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/redact/secret-patterns.js
var require_secret_patterns = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/redact/secret-patterns.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.SECRET_PATTERNS = void 0;
    var VALUE = String.raw`[A-Za-z0-9_\-./+=]`;
    var marker = (name) => `[REDACTED:${name}]`;
    var token = (name, source) => ({
      name,
      regex: new RegExp(source, "g"),
      replacement: marker(name)
    });
    exports.SECRET_PATTERNS = [
      token("private-key", String.raw`-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----`),
      token("meticulous-ingest-token", String.raw`\batit-[A-Za-z0-9_-]{16,}`),
      token("meticulous-api-token", String.raw`\bprat-[A-Za-z0-9_-]{16,}`),
      token("conductor-token", String.raw`\bcond[a-z]?_[A-Za-z0-9_-]{20,}`),
      // GitHub App installation tokens are `ghs_<appId>_<jwt>` (~520 chars, with
      // `.`, `_`, and `-`). Match the whole token before the jwt rule so the
      // `ghs_<appId>_` prefix is not left behind.
      token("github-token", String.raw`\b(?:gh[pousr]_[A-Za-z0-9._-]{30,}|github_pat_[A-Za-z0-9_]{22,})`),
      token("anthropic-key", String.raw`\bsk-ant-[A-Za-z0-9_-]{20,}`),
      token("openai-key", String.raw`\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}`),
      token("aws-access-key-id", String.raw`\b(?:AKIA|ASIA)[0-9A-Z]{16}\b`),
      token("slack-token", String.raw`\bxox[abprs]-[A-Za-z0-9-]{10,}`),
      token("google-api-key", String.raw`\bAIza[0-9A-Za-z_-]{35}`),
      token("stripe-key", String.raw`\b[rs]k_live_[0-9A-Za-z]{20,}`),
      token("npm-token", String.raw`\bnpm_[A-Za-z0-9]{36}`),
      token("jwt", String.raw`\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}`),
      {
        name: "url-password",
        regex: new RegExp(String.raw`(?<prefix>\b[a-z][a-z0-9+.-]*://[^\s:/@"\\]+:)[^\s@/"\\]{3,}(?=@)`, "g"),
        replacement: `$<prefix>${marker("password")}`
      },
      {
        name: "secret-assignment",
        regex: new RegExp(String.raw`(?<prefix>\b[A-Z][A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|PASSWD|API_KEY|APIKEY|PRIVATE_KEY|ACCESS_KEY|_AUTH)\b(?:\\?")?\s*[=:]\s*(?:\\?")?)${VALUE}{8,}`, "g"),
        replacement: `$<prefix>${marker("secret")}`
      }
    ];
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/redact/redact-secrets.js
var require_redact_secrets = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/redact/redact-secrets.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.redactSecrets = void 0;
    var secret_patterns_1 = require_secret_patterns();
    var redactSecrets = (text) => secret_patterns_1.SECRET_PATTERNS.reduce((redacted, { regex, replacement }) => redacted.replace(regex, (...args) => isAlreadyRedacted(args) ? String(args[0]) : expand(replacement, args)), text);
    exports.redactSecrets = redactSecrets;
    var isAlreadyRedacted = (args) => String(args[0]).includes("[REDACTED:");
    var expand = (replacement, args) => {
      const last = args.at(-1);
      const groups = typeof last === "object" && last !== null ? last : {};
      return replacement.replace(/\$<(\w+)>/g, (_, name) => groups[name] ?? "");
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/tool-output-exclusion/strip-atif-tool-outputs.js
var require_strip_atif_tool_outputs = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/tool-output-exclusion/strip-atif-tool-outputs.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.stripAtifToolOutputs = exports.collectExcludedCallIds = void 0;
    var json_guards_1 = require_json_guards();
    var tool_output_filter_1 = require_tool_output_filter();
    var ORPHAN_CALL_ID_KEYS = ["orphan_tool_use_id", "orphan_tool_call_id"];
    var DROPPED_RESULT_EXTRA_KEYS = /* @__PURE__ */ new Set([
      "truncated",
      "original_length_chars",
      "image_count",
      "attachment_count"
    ]);
    var collectExcludedCallIds = (trajectory, regexes) => {
      const callIds = /* @__PURE__ */ new Set();
      for (const step of allSteps(trajectory)) {
        for (const call of step.tool_calls ?? []) {
          const names = [
            call.function_name,
            (0, json_guards_1.asNonEmptyString)(call.extra?.["hook_tool_name"])
          ];
          if (names.some((name) => !!name && (0, tool_output_filter_1.matchesAny)(regexes, name))) {
            callIds.add(call.tool_call_id);
          }
        }
      }
      return callIds;
    };
    exports.collectExcludedCallIds = collectExcludedCallIds;
    var stripAtifToolOutputs = (trajectory, filter) => ({
      ...trajectory,
      steps: trajectory.steps.map((step) => stripStep(step, filter)),
      ...trajectory.subagent_trajectories ? {
        subagent_trajectories: trajectory.subagent_trajectories.map((subagent) => (0, exports.stripAtifToolOutputs)(subagent, filter))
      } : {}
    });
    exports.stripAtifToolOutputs = stripAtifToolOutputs;
    var stripStep = (step, filter) => step.observation ? {
      ...step,
      observation: {
        ...step.observation,
        results: step.observation.results.map((result) => stripResult(result, filter))
      }
    } : step;
    var stripResult = (result, filter) => {
      const extra = result.extra ?? {};
      const callId = result.source_call_id ?? ORPHAN_CALL_ID_KEYS.map((key) => (0, json_guards_1.asNonEmptyString)(extra[key])).find((id) => id !== null) ?? null;
      if (!filter.isExcluded({
        callId,
        names: [(0, json_guards_1.asNonEmptyString)(extra["tool_name"])]
      })) {
        return result;
      }
      return {
        ...result,
        content: tool_output_filter_1.EXCLUDED_TOOL_OUTPUT,
        extra: {
          ...Object.fromEntries(Object.entries(extra).filter(([key]) => !DROPPED_RESULT_EXTRA_KEYS.has(key))),
          tool_output_excluded: true
        }
      };
    };
    var allSteps = (trajectory) => [
      ...trajectory.steps,
      ...(trajectory.subagent_trajectories ?? []).flatMap(allSteps)
    ];
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/tool-output-exclusion/strip-atif-raw-files.js
var require_strip_atif_raw_files = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/tool-output-exclusion/strip-atif-raw-files.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.stripAtifRawFiles = void 0;
    var validate_atif_trajectory_1 = require_validate_atif_trajectory();
    var rewrite_raw_file_1 = require_rewrite_raw_file();
    var strip_atif_tool_outputs_1 = require_strip_atif_tool_outputs();
    var stripAtifRawFiles = (files, filter) => files.map((file) => (0, rewrite_raw_file_1.rewriteJsonFile)(file, (value) => {
      const { trajectory } = (0, validate_atif_trajectory_1.validateAtifTrajectory)(value);
      if (!trajectory) {
        return false;
      }
      const before = JSON.stringify(trajectory);
      Object.assign(trajectory, (0, strip_atif_tool_outputs_1.stripAtifToolOutputs)(trajectory, filter));
      return JSON.stringify(trajectory) !== before;
    }));
    exports.stripAtifRawFiles = stripAtifRawFiles;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/tool-output-exclusion/tool-output-strippers.js
var require_tool_output_strippers = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/tool-output-exclusion/tool-output-strippers.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.TOOL_OUTPUT_STRIPPERS = void 0;
    var strip_claude_code_tool_outputs_1 = require_strip_claude_code_tool_outputs();
    var strip_codex_tool_outputs_1 = require_strip_codex_tool_outputs();
    var strip_cursor_tool_outputs_1 = require_strip_cursor_tool_outputs();
    var strip_devin_tool_outputs_1 = require_strip_devin_tool_outputs();
    var strip_opencode_tool_outputs_1 = require_strip_opencode_tool_outputs();
    var strip_pi_tool_outputs_1 = require_strip_pi_tool_outputs();
    var strip_atif_raw_files_1 = require_strip_atif_raw_files();
    exports.TOOL_OUTPUT_STRIPPERS = {
      "claude-code": strip_claude_code_tool_outputs_1.stripClaudeCodeToolOutputs,
      devin: strip_devin_tool_outputs_1.stripDevinToolOutputs,
      pi: strip_pi_tool_outputs_1.stripPiToolOutputs,
      opencode: strip_opencode_tool_outputs_1.stripOpenCodeToolOutputs,
      codex: strip_codex_tool_outputs_1.stripCodexToolOutputs,
      cursor: strip_cursor_tool_outputs_1.stripCursorToolOutputs,
      other: strip_atif_raw_files_1.stripAtifRawFiles
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/tool-output-exclusion/exclude-tool-outputs.js
var require_exclude_tool_outputs = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/tool-output-exclusion/exclude-tool-outputs.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.excludeToolOutputs = void 0;
    var strip_atif_tool_outputs_1 = require_strip_atif_tool_outputs();
    var strip_atif_raw_files_1 = require_strip_atif_raw_files();
    var tool_output_filter_1 = require_tool_output_filter();
    var tool_output_strippers_1 = require_tool_output_strippers();
    var excludeToolOutputs = (payload, regexes) => {
      if (regexes.length === 0) {
        return payload;
      }
      const filter = (0, tool_output_filter_1.createToolOutputFilter)(regexes, (0, strip_atif_tool_outputs_1.collectExcludedCallIds)(payload.trajectory, regexes));
      const { envelope } = payload;
      const stripRawFiles = envelope.rawFormat === "atif" ? strip_atif_raw_files_1.stripAtifRawFiles : tool_output_strippers_1.TOOL_OUTPUT_STRIPPERS[envelope.agent];
      return {
        ...payload,
        trajectory: (0, strip_atif_tool_outputs_1.stripAtifToolOutputs)(payload.trajectory, filter),
        envelope: {
          ...envelope,
          files: stripRawFiles(envelope.files, filter)
        }
      };
    };
    exports.excludeToolOutputs = excludeToolOutputs;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/file-trace-agents.js
var require_file_trace_agents = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/file-trace-agents.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.FILE_TRACE_AGENTS = void 0;
    var constants_1 = require_constants();
    exports.FILE_TRACE_AGENTS = constants_1.AGENT_TRACE_AGENTS.filter((agent) => agent !== "devin");
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/collect/stat-trace-file.js
var require_stat_trace_file = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/collect/stat-trace-file.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.toTraceFile = exports.statTraceFile = exports.statOrNull = void 0;
    var promises_1 = __require("fs/promises");
    var statOrNull = async (path) => {
      try {
        return await (0, promises_1.stat)(path);
      } catch {
        return null;
      }
    };
    exports.statOrNull = statOrNull;
    var statTraceFile = async (path) => {
      const stats = await (0, exports.statOrNull)(path);
      return stats?.isFile() ? (0, exports.toTraceFile)(path, stats, false) : null;
    };
    exports.statTraceFile = statTraceFile;
    var toTraceFile = async (path, stats, explicit) => ({
      path,
      realPath: await (0, promises_1.realpath)(path),
      explicit,
      sizeBytes: stats.size,
      mtimeMs: stats.mtimeMs
    });
    exports.toTraceFile = toTraceFile;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/collect/collect-trace-files.js
var require_collect_trace_files = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/collect/collect-trace-files.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.collectTraceFiles = exports.MAX_TRACE_FILE_BYTES = void 0;
    var promises_1 = __require("fs/promises");
    var path_1 = __require("path");
    var stat_trace_file_1 = require_stat_trace_file();
    exports.MAX_TRACE_FILE_BYTES = 256 * 1024 * 1024;
    var TRACE_FILE_EXTENSIONS = /* @__PURE__ */ new Set([".jsonl", ".json", ".txt"]);
    var SKIPPED_DIR_NAMES = /* @__PURE__ */ new Set(["node_modules", ".git"]);
    var collectTraceFiles = async (paths) => {
      const collector = new TraceFileCollector();
      for (const input of paths) {
        const path = (0, path_1.resolve)(input);
        const stats = await (0, stat_trace_file_1.statOrNull)(path);
        if (!stats) {
          collector.skip(path, "not found");
        } else if (stats.isDirectory()) {
          await collector.crawl(path);
        } else if (stats.isFile()) {
          await collector.add(path, stats, true);
        } else {
          collector.skip(path, "not a file or directory");
        }
      }
      return { files: [...collector.files.values()], skipped: collector.skipped };
    };
    exports.collectTraceFiles = collectTraceFiles;
    var TraceFileCollector = class {
      files = /* @__PURE__ */ new Map();
      skipped = [];
      skip(path, reason) {
        this.skipped.push({ path, reason });
      }
      async crawl(dir) {
        let entries2;
        try {
          entries2 = await (0, promises_1.readdir)(dir, { withFileTypes: true });
        } catch (error) {
          this.skip(dir, `unreadable: ${String(error)}`);
          return;
        }
        entries2.sort((a, b) => a.name.localeCompare(b.name));
        for (const entry of entries2) {
          const path = (0, path_1.join)(dir, entry.name);
          if (entry.isDirectory()) {
            if (!SKIPPED_DIR_NAMES.has(entry.name)) {
              await this.crawl(path);
            }
            continue;
          }
          if (!TRACE_FILE_EXTENSIONS.has((0, path_1.extname)(entry.name))) {
            continue;
          }
          const stats = await (0, stat_trace_file_1.statOrNull)(path);
          if (stats?.isFile()) {
            await this.add(path, stats, false);
          }
        }
      }
      async add(path, stats, explicit) {
        if (stats.size > exports.MAX_TRACE_FILE_BYTES) {
          this.skip(path, `larger than ${exports.MAX_TRACE_FILE_BYTES} bytes`);
          return;
        }
        const file = await (0, stat_trace_file_1.toTraceFile)(path, stats, explicit);
        const existing = this.files.get(file.realPath);
        if (existing) {
          existing.explicit ||= explicit;
          return;
        }
        this.files.set(file.realPath, file);
      }
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/collect/read-head-lines.js
var require_read_head_lines = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/collect/read-head-lines.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.readHeadLines = void 0;
    var promises_1 = __require("fs/promises");
    var CHUNK_BYTES = 64 * 1024;
    var readHeadLines = async (path, maxLines, maxBytes) => {
      const handle = await (0, promises_1.open)(path, "r");
      try {
        const chunks = [];
        let total = 0;
        let newlines = 0;
        let reachedEnd = false;
        while (total < maxBytes && newlines < maxLines) {
          const chunk = Buffer.alloc(Math.min(CHUNK_BYTES, maxBytes - total));
          const { bytesRead } = await handle.read(chunk, 0, chunk.length, total);
          if (bytesRead === 0) {
            reachedEnd = true;
            break;
          }
          const data = chunk.subarray(0, bytesRead);
          chunks.push(data);
          total += bytesRead;
          newlines += data.filter((byte) => byte === 10).length;
        }
        const lines = Buffer.concat(chunks).toString("utf8").split("\n");
        if (!reachedEnd) {
          lines.pop();
        }
        return lines.slice(0, maxLines);
      } finally {
        await handle.close();
      }
    };
    exports.readHeadLines = readHeadLines;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/detect/claude-code-file-names.js
var require_claude_code_file_names = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/detect/claude-code-file-names.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.claudeCodeSubagentMetaName = exports.isClaudeCodeSubagentMetaName = exports.CLAUDE_CODE_SUBAGENT_META_REGEX = exports.CLAUDE_CODE_SUBAGENT_JSONL_REGEX = void 0;
    var path_1 = __require("path");
    exports.CLAUDE_CODE_SUBAGENT_JSONL_REGEX = /^agent-([A-Za-z0-9_-]+)\.jsonl$/;
    exports.CLAUDE_CODE_SUBAGENT_META_REGEX = /^agent-([A-Za-z0-9_-]+)\.meta\.json$/;
    var isClaudeCodeSubagentMetaName = (path) => exports.CLAUDE_CODE_SUBAGENT_META_REGEX.test((0, path_1.basename)(path));
    exports.isClaudeCodeSubagentMetaName = isClaudeCodeSubagentMetaName;
    var claudeCodeSubagentMetaName = (agentId) => `agent-${agentId}.meta.json`;
    exports.claudeCodeSubagentMetaName = claudeCodeSubagentMetaName;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/detect/sniff-trace-content.js
var require_sniff_trace_content = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/detect/sniff-trace-content.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.isCursorTextTranscript = exports.sniffJsonFormat = exports.sniffJsonlFormat = void 0;
    var json_guards_1 = require_json_guards();
    var sniffJsonlFormat = (records) => {
      if (isCodexRollout(records)) {
        return "codex";
      }
      if (isPiSession(records)) {
        return "pi";
      }
      if (isCursorJsonlTranscript(records)) {
        return "cursor";
      }
      return isClaudeCodeTranscript(records) ? "claude-code" : null;
    };
    exports.sniffJsonlFormat = sniffJsonlFormat;
    var sniffJsonFormat = (value) => {
      if (isAtifDocument(value)) {
        return "atif";
      }
      return isOpenCodeExport(value) ? "opencode" : null;
    };
    exports.sniffJsonFormat = sniffJsonFormat;
    var isCursorTextTranscript = (text) => /^user:\s*$/m.test(text) && text.includes("<user_query>");
    exports.isCursorTextTranscript = isCursorTextTranscript;
    var isCodexRollout = ([first]) => first?.["type"] === "session_meta" && !!(0, json_guards_1.asNonEmptyString)((0, json_guards_1.asRecord)(first["payload"])?.["id"]);
    var isPiSession = ([first]) => first?.["type"] === "session" && !!(0, json_guards_1.asNonEmptyString)(first["id"]) && !("payload" in first);
    var CURSOR_MARKER_TYPES = /* @__PURE__ */ new Set(["metadata", "turn_ended"]);
    var isCursorJsonlTranscript = (records) => {
      const messages = records.filter((record2) => !CURSOR_MARKER_TYPES.has(record2["type"]));
      return messages.length > 0 && messages.every((record2) => typeof record2["role"] === "string" && !("type" in record2));
    };
    var CLAUDE_CODE_ID_KEYS = ["sessionId", "uuid", "leafUuid"];
    var isClaudeCodeTranscript = (records) => records.every((record2) => !("role" in record2)) && records.some((record2) => typeof record2["type"] === "string" && CLAUDE_CODE_ID_KEYS.some((key) => typeof record2[key] === "string"));
    var isAtifDocument = (value) => {
      const record2 = (0, json_guards_1.asRecord)(value);
      return !!(0, json_guards_1.asNonEmptyString)(record2?.["schema_version"])?.startsWith("ATIF-") && (0, json_guards_1.asRecord)(record2?.["agent"]) !== null && (0, json_guards_1.asArray)(record2?.["steps"]) !== null;
    };
    var isOpenCodeExport = (value) => {
      const record2 = (0, json_guards_1.asRecord)(value);
      return !!(0, json_guards_1.asNonEmptyString)((0, json_guards_1.asRecord)(record2?.["info"])?.["id"])?.startsWith("ses_") && (0, json_guards_1.asArray)(record2?.["messages"]) !== null;
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/detect/detect-json-file.js
var require_detect_json_file = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/detect/detect-json-file.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.detectJsonFile = void 0;
    var assert_never_1 = require_assert_never();
    var json_guards_1 = require_json_guards();
    var claude_code_file_names_1 = require_claude_code_file_names();
    var sniff_trace_content_1 = require_sniff_trace_content();
    var detectJsonFile = (file, value, agentOverride) => {
      const record2 = (0, json_guards_1.asRecord)(value);
      if ((0, claude_code_file_names_1.isClaudeCodeSubagentMetaName)(file.path) && (!agentOverride || agentOverride === "claude-code")) {
        return record2 ? { ...file, format: "claude-code-subagent-meta" } : null;
      }
      const format = agentOverride ? jsonFormatOf(agentOverride) : (0, sniff_trace_content_1.sniffJsonFormat)(value);
      switch (format) {
        case null:
          return null;
        case "atif":
          return {
            ...file,
            format,
            sessionId: (0, json_guards_1.asNonEmptyString)(record2?.["session_id"]),
            agentName: (0, json_guards_1.asNonEmptyString)((0, json_guards_1.asRecord)(record2?.["agent"])?.["name"])
          };
        case "opencode": {
          const info = (0, json_guards_1.asRecord)(record2?.["info"]);
          return {
            ...file,
            format,
            id: (0, json_guards_1.asNonEmptyString)(info?.["id"]),
            parentId: (0, json_guards_1.asNonEmptyString)(info?.["parentID"])
          };
        }
        default:
          return (0, assert_never_1.assertNever)(format);
      }
    };
    exports.detectJsonFile = detectJsonFile;
    var jsonFormatOf = (agent) => {
      switch (agent) {
        case "opencode":
          return "opencode";
        case "other":
          return "atif";
        case "claude-code":
        case "codex":
        case "pi":
        case "cursor":
          return null;
        default:
          return (0, assert_never_1.assertNever)(agent);
      }
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/detect/detect-jsonl-file.js
var require_detect_jsonl_file = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/detect/detect-jsonl-file.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.detectJsonlFile = void 0;
    var parse_rollout_line_1 = require_parse_rollout_line();
    var assert_never_1 = require_assert_never();
    var json_guards_1 = require_json_guards();
    var sniff_trace_content_1 = require_sniff_trace_content();
    var detectJsonlFile = (file, headLines, agentOverride) => {
      const records = headLines.flatMap(parseRecord);
      const format = agentOverride ? jsonlFormatOf(agentOverride) : (0, sniff_trace_content_1.sniffJsonlFormat)(records);
      switch (format) {
        case null:
          return null;
        case "codex":
          return {
            ...file,
            format,
            meta: (0, parse_rollout_line_1.parseSessionMetaLine)(headLines.find((line) => parseRecord(line).length > 0) ?? null)
          };
        case "pi":
          return {
            ...file,
            format,
            headerId: records[0]?.["type"] === "session" ? (0, json_guards_1.asNonEmptyString)(records[0]["id"]) : null
          };
        case "cursor":
          return { ...file, format };
        case "claude-code":
          return {
            ...file,
            format,
            sessionId: firstString(records, "sessionId"),
            agentId: firstString(records, "agentId"),
            isSidechain: records.some((record2) => record2["isSidechain"] === true)
          };
        default:
          return (0, assert_never_1.assertNever)(format);
      }
    };
    exports.detectJsonlFile = detectJsonlFile;
    var jsonlFormatOf = (agent) => {
      switch (agent) {
        case "claude-code":
        case "codex":
        case "pi":
        case "cursor":
          return agent;
        case "opencode":
        case "other":
          return null;
        default:
          return (0, assert_never_1.assertNever)(agent);
      }
    };
    var parseRecord = (line) => {
      if (!line.trim()) {
        return [];
      }
      try {
        const record2 = (0, json_guards_1.asRecord)(JSON.parse(line));
        return record2 ? [record2] : [];
      } catch {
        return [];
      }
    };
    var firstString = (records, key) => records.map((record2) => (0, json_guards_1.asNonEmptyString)(record2[key])).find(Boolean) ?? null;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/detect/detect-trace-file.js
var require_detect_trace_file = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/detect/detect-trace-file.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.detectTraceFile = void 0;
    var promises_1 = __require("fs/promises");
    var path_1 = __require("path");
    var read_head_lines_1 = require_read_head_lines();
    var detect_json_file_1 = require_detect_json_file();
    var detect_jsonl_file_1 = require_detect_jsonl_file();
    var sniff_trace_content_1 = require_sniff_trace_content();
    var HEAD_LINES = 20;
    var HEAD_BYTES2 = 4 * 1024 * 1024;
    var TEXT_HEAD_BYTES = 64 * 1024;
    var detectTraceFile = async (file, agentOverride) => {
      switch ((0, path_1.extname)(file.path)) {
        case ".jsonl":
          return (0, detect_jsonl_file_1.detectJsonlFile)(file, await (0, read_head_lines_1.readHeadLines)(file.path, HEAD_LINES, HEAD_BYTES2), agentOverride);
        case ".json":
          return (0, detect_json_file_1.detectJsonFile)(file, parseJson(await (0, promises_1.readFile)(file.path, "utf8")), agentOverride);
        case ".txt": {
          if (agentOverride && agentOverride !== "cursor") {
            return null;
          }
          const head = await (0, read_head_lines_1.readHeadLines)(file.path, Infinity, TEXT_HEAD_BYTES);
          return agentOverride || (0, sniff_trace_content_1.isCursorTextTranscript)(head.join("\n")) ? { ...file, format: "cursor" } : null;
        }
        default:
          return null;
      }
    };
    exports.detectTraceFile = detectTraceFile;
    var parseJson = (text) => {
      try {
        return JSON.parse(text);
      } catch {
        return void 0;
      }
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/session-id.js
var require_session_id = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/session-id.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.fileStem = exports.isValidSessionId = exports.resolveSessionId = void 0;
    var path_1 = __require("path");
    var constants_1 = require_constants();
    var MAX_SESSION_ID_LENGTH = 128;
    var resolveSessionId = (candidates) => {
      const present = candidates.filter((c) => !!c);
      return present.find((c) => constants_1.AGENT_TRACE_SESSION_ID_REGEX.test(c)) ?? present.map(sanitizeSessionId).find((c) => c !== null) ?? null;
    };
    exports.resolveSessionId = resolveSessionId;
    var isValidSessionId = (value) => !!value && constants_1.AGENT_TRACE_SESSION_ID_REGEX.test(value);
    exports.isValidSessionId = isValidSessionId;
    var fileStem = (path) => (0, path_1.basename)(path, (0, path_1.extname)(path));
    exports.fileStem = fileStem;
    var sanitizeSessionId = (value) => {
      const sanitized = value.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, MAX_SESSION_ID_LENGTH);
      return /[A-Za-z0-9]/.test(sanitized) ? sanitized : null;
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/keep-latest.js
var require_keep_latest = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/keep-latest.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.keepLatestPerKey = void 0;
    var keepLatestPerKey = (items, keyOf, fileOf, skipped) => {
      const latest = /* @__PURE__ */ new Map();
      for (const item of items) {
        const key = keyOf(item);
        const existing = latest.get(key);
        if (!existing) {
          latest.set(key, item);
          continue;
        }
        const [kept, dropped] = fileOf(item).mtimeMs > fileOf(existing).mtimeMs ? [item, existing] : [existing, item];
        latest.set(key, kept);
        skipped.push({
          path: fileOf(dropped).path,
          reason: `session ${key} is also in ${fileOf(kept).path}, which is newer`
        });
      }
      return [...latest.values()];
    };
    exports.keepLatestPerKey = keepLatestPerKey;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/atif/resolve-atif-agent.js
var require_resolve_atif_agent = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/atif/resolve-atif-agent.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.resolveAtifAgent = void 0;
    var constants_1 = require_constants();
    var AGENT_NAME_ALIASES = {
      claude: "claude-code",
      "codex-cli": "codex",
      "cursor-agent": "cursor",
      "open-code": "opencode"
    };
    var resolveAtifAgent = (agentName) => {
      const normalised = (agentName ?? "").trim().toLowerCase().replace(/[\s_]+/g, "-");
      if ((0, constants_1.isAgentTraceAgent)(normalised)) {
        return normalised;
      }
      return AGENT_NAME_ALIASES[normalised] ?? "other";
    };
    exports.resolveAtifAgent = resolveAtifAgent;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/atif/group-atif-sessions.js
var require_group_atif_sessions = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/atif/group-atif-sessions.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.groupAtifSessions = void 0;
    var promises_1 = __require("fs/promises");
    var path_1 = __require("path");
    var stats_from_atif_1 = require_stats_from_atif();
    var validate_atif_trajectory_1 = require_validate_atif_trajectory();
    var session_id_1 = require_session_id();
    var keep_latest_1 = require_keep_latest();
    var resolve_atif_agent_1 = require_resolve_atif_agent();
    var groupAtifSessions = (files, { agentOverride }) => {
      const skipped = [];
      const identified = files.flatMap((file) => {
        const sessionId = (0, session_id_1.resolveSessionId)([file.sessionId, (0, session_id_1.fileStem)(file.path)]);
        if (!sessionId) {
          skipped.push({ path: file.path, reason: "has no usable session id" });
          return [];
        }
        const agent = agentOverride === "other" ? "other" : (0, resolve_atif_agent_1.resolveAtifAgent)(file.agentName);
        return [{ agent, sessionId, file }];
      });
      const sessions = (0, keep_latest_1.keepLatestPerKey)(identified, ({ agent, sessionId }) => `${agent}/${sessionId}`, ({ file }) => file, skipped).map(({ agent, sessionId, file }) => ({
        agent,
        sessionId,
        sourcePaths: [file.path],
        prepare: () => prepareAtifPayload(agent, sessionId, file)
      }));
      return { sessions, skipped };
    };
    exports.groupAtifSessions = groupAtifSessions;
    var prepareAtifPayload = async (agent, sessionId, file) => {
      const content = await (0, promises_1.readFile)(file.path, "utf8");
      const { trajectory, error } = (0, validate_atif_trajectory_1.validateAtifTrajectory)(JSON.parse(content));
      if (!trajectory) {
        throw new Error(`${file.path} isn't a valid ATIF trajectory: ${error}`);
      }
      return {
        envelope: {
          envelopeVersion: 1,
          agent,
          sessionId,
          projectDirName: null,
          rawFormat: "atif",
          files: [
            {
              relativePath: (0, path_1.basename)(file.path),
              mtimeMs: file.mtimeMs,
              sizeBytes: Buffer.byteLength(content),
              content
            }
          ]
        },
        trajectory,
        stats: (0, stats_from_atif_1.statsFromAtif)(trajectory)
      };
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/collect/read-trace-file.js
var require_read_trace_file = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/collect/read-trace-file.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.readTraceFile = void 0;
    var promises_1 = __require("fs/promises");
    var readTraceFile = async (file, relativePath) => {
      const buffer = await (0, promises_1.readFile)(file.path);
      return {
        relativePath,
        mtimeMs: file.mtimeMs,
        sizeBytes: buffer.length,
        content: buffer.toString("utf8")
      };
    };
    exports.readTraceFile = readTraceFile;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/claude-code/classify-claude-code-file.js
var require_classify_claude_code_file = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/claude-code/classify-claude-code-file.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.classifyClaudeCodeFile = void 0;
    var path_1 = __require("path");
    var claude_code_file_names_1 = require_claude_code_file_names();
    var session_id_1 = require_session_id();
    var classifyClaudeCodeFile = (file) => {
      const subagentDir = (0, path_1.dirname)(file.path);
      const pathAgentId = claude_code_file_names_1.CLAUDE_CODE_SUBAGENT_JSONL_REGEX.exec((0, path_1.basename)(file.path))?.[1];
      if (pathAgentId && (0, path_1.basename)(subagentDir) === "subagents") {
        const parentSessionId = (0, path_1.basename)((0, path_1.dirname)(subagentDir));
        return {
          kind: "subagent",
          parentSessionId: (0, session_id_1.isValidSessionId)(parentSessionId) ? parentSessionId : file.sessionId,
          agentId: pathAgentId
        };
      }
      if (file.isSidechain && file.agentId) {
        return {
          kind: "subagent",
          parentSessionId: file.sessionId,
          agentId: file.agentId
        };
      }
      const stem = (0, session_id_1.fileStem)(file.path);
      const sessionId = (0, session_id_1.isValidSessionId)(stem) ? stem : (0, session_id_1.isValidSessionId)(file.sessionId) ? file.sessionId : null;
      return sessionId ? { kind: "main", sessionId } : { kind: "unidentified" };
    };
    exports.classifyClaudeCodeFile = classifyClaudeCodeFile;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/claude-code/find-claude-code-subagents.js
var require_find_claude_code_subagents = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/claude-code/find-claude-code-subagents.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.findSubagentMeta = exports.findClaudeCodeSubagentsOnDisk = void 0;
    var promises_1 = __require("fs/promises");
    var path_1 = __require("path");
    var stat_trace_file_1 = require_stat_trace_file();
    var claude_code_file_names_1 = require_claude_code_file_names();
    var session_id_1 = require_session_id();
    var findClaudeCodeSubagentsOnDisk = async (mainPath) => {
      const dir = (0, path_1.join)((0, path_1.dirname)(mainPath), (0, session_id_1.fileStem)(mainPath), "subagents");
      let names;
      try {
        names = (await (0, promises_1.readdir)(dir)).sort();
      } catch {
        return [];
      }
      const subagents = [];
      for (const name of names) {
        const agentId = claude_code_file_names_1.CLAUDE_CODE_SUBAGENT_JSONL_REGEX.exec(name)?.[1];
        const jsonl = agentId ? await (0, stat_trace_file_1.statTraceFile)((0, path_1.join)(dir, name)) : null;
        if (agentId && jsonl) {
          subagents.push({
            agentId,
            jsonl,
            meta: await (0, exports.findSubagentMeta)(jsonl.path, agentId)
          });
        }
      }
      return subagents;
    };
    exports.findClaudeCodeSubagentsOnDisk = findClaudeCodeSubagentsOnDisk;
    var findSubagentMeta = async (jsonlPath, agentId) => (0, path_1.basename)(jsonlPath) === `agent-${agentId}.jsonl` ? (0, stat_trace_file_1.statTraceFile)((0, path_1.join)((0, path_1.dirname)(jsonlPath), (0, claude_code_file_names_1.claudeCodeSubagentMetaName)(agentId))) : null;
    exports.findSubagentMeta = findSubagentMeta;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/claude-code/group-claude-code-sessions.js
var require_group_claude_code_sessions = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/claude-code/group-claude-code-sessions.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.groupClaudeCodeSessions = void 0;
    var path_1 = __require("path");
    var build_claude_code_payload_1 = require_build_claude_code_payload();
    var assert_never_1 = require_assert_never();
    var claude_code_file_names_1 = require_claude_code_file_names();
    var read_trace_file_1 = require_read_trace_file();
    var keep_latest_1 = require_keep_latest();
    var classify_claude_code_file_1 = require_classify_claude_code_file();
    var find_claude_code_subagents_1 = require_find_claude_code_subagents();
    var groupClaudeCodeSessions = async (files, metaFiles, { converterVersion }) => {
      const skipped = [];
      const { mains, looseSubagents } = classifyFiles(files, skipped);
      const subagentsBySession = /* @__PURE__ */ new Map();
      for (const main of mains) {
        subagentsBySession.set(main.sessionId, await (0, find_claude_code_subagents_1.findClaudeCodeSubagentsOnDisk)(main.file.path));
      }
      for (const loose of looseSubagents) {
        await attachLooseSubagent(loose, subagentsBySession, skipped);
      }
      const usedPaths = new Set([...subagentsBySession.values()].flat().flatMap(({ jsonl, meta }) => meta ? [jsonl, meta] : [jsonl]).map((file) => file.realPath));
      for (const meta of metaFiles) {
        if (meta.explicit && !usedPaths.has(meta.realPath)) {
          skipped.push({
            path: meta.path,
            reason: "describes a subagent whose transcript wasn't found"
          });
        }
      }
      const sessions = mains.map((main) => toSession(main, subagentsBySession.get(main.sessionId) ?? [], converterVersion));
      return { sessions, skipped };
    };
    exports.groupClaudeCodeSessions = groupClaudeCodeSessions;
    var classifyFiles = (files, skipped) => {
      const mains = [];
      const looseSubagents = [];
      for (const file of files) {
        const role = (0, classify_claude_code_file_1.classifyClaudeCodeFile)(file);
        switch (role.kind) {
          case "main":
            mains.push({ sessionId: role.sessionId, file });
            break;
          case "subagent":
            looseSubagents.push({ ...role, file });
            break;
          case "unidentified":
            skipped.push({ path: file.path, reason: "has no session id" });
            break;
          default:
            (0, assert_never_1.assertNever)(role);
        }
      }
      return {
        mains: (0, keep_latest_1.keepLatestPerKey)(mains, ({ sessionId }) => sessionId, ({ file }) => file, skipped),
        looseSubagents
      };
    };
    var attachLooseSubagent = async ({ parentSessionId, agentId, file }, subagentsBySession, skipped) => {
      const siblings = parentSessionId ? subagentsBySession.get(parentSessionId) : void 0;
      if (!siblings) {
        skipped.push({
          path: file.path,
          reason: `subagent of session ${parentSessionId ?? "(unknown)"}, whose main transcript wasn't given`
        });
        return;
      }
      if (siblings.some((subagent) => subagent.agentId === agentId)) {
        return;
      }
      siblings.push({
        agentId,
        jsonl: file,
        meta: await (0, find_claude_code_subagents_1.findSubagentMeta)(file.path, agentId)
      });
    };
    var toSession = ({ sessionId, file }, subagents, converterVersion) => ({
      agent: "claude-code",
      sessionId,
      sourcePaths: [
        file.path,
        ...subagents.flatMap(({ jsonl, meta }) => meta ? [jsonl.path, meta.path] : [jsonl.path])
      ],
      prepare: async () => {
        const subagentDir = (0, path_1.join)(sessionId, "subagents");
        return (0, build_claude_code_payload_1.buildClaudeCodePayload)({
          sessionId,
          projectDirName: (0, path_1.basename)((0, path_1.dirname)(file.path)),
          main: await (0, read_trace_file_1.readTraceFile)(file, (0, path_1.basename)(file.path)),
          subagents: await Promise.all(subagents.map(async ({ agentId, jsonl, meta }) => ({
            agentId,
            jsonl: await (0, read_trace_file_1.readTraceFile)(jsonl, (0, path_1.join)(subagentDir, `agent-${agentId}.jsonl`)),
            meta: meta ? await (0, read_trace_file_1.readTraceFile)(meta, (0, path_1.join)(subagentDir, (0, claude_code_file_names_1.claudeCodeSubagentMetaName)(agentId))) : null
          })))
        }, converterVersion);
      }
    });
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/codex/find-codex-home.js
var require_find_codex_home = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/codex/find-codex-home.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.relativeToCodexHome = exports.findCodexHome = void 0;
    var path_1 = __require("path");
    var codex_home_layout_1 = require_codex_home_layout();
    var stat_trace_file_1 = require_stat_trace_file();
    var findCodexHome = async (rolloutPath) => {
      if (!rolloutPath) {
        return null;
      }
      for (let dir = (0, path_1.dirname)(rolloutPath); ; dir = (0, path_1.dirname)(dir)) {
        for (const rolloutDir of codex_home_layout_1.CODEX_ROLLOUT_DIRS) {
          if ((await (0, stat_trace_file_1.statOrNull)((0, path_1.join)(dir, rolloutDir)))?.isDirectory()) {
            return dir;
          }
        }
        if ((0, path_1.dirname)(dir) === dir) {
          return null;
        }
      }
    };
    exports.findCodexHome = findCodexHome;
    var relativeToCodexHome = (codexHome, path) => codexHome && path.startsWith(`${codexHome}${path_1.sep}`) ? (0, path_1.relative)(codexHome, path) : (0, path_1.basename)(path);
    exports.relativeToCodexHome = relativeToCodexHome;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/codex/group-codex-sessions.js
var require_group_codex_sessions = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/codex/group-codex-sessions.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.groupCodexSessions = void 0;
    var path_1 = __require("path");
    var build_codex_payload_1 = require_build_codex_payload();
    var read_codex_thread_name_1 = require_read_codex_thread_name();
    var rollout_file_name_1 = require_rollout_file_name();
    var read_trace_file_1 = require_read_trace_file();
    var session_id_1 = require_session_id();
    var find_codex_home_1 = require_find_codex_home();
    var groupCodexSessions = async (files, { converterVersion }) => {
      const skipped = [];
      const threads = groupThreads(files, skipped);
      const members = /* @__PURE__ */ new Map();
      for (const thread of threads.values()) {
        const rootId = findRootId(thread.threadId, threads);
        members.set(rootId, [...members.get(rootId) ?? [], thread]);
      }
      const sessions = [];
      for (const [rootId, sessionThreads] of members) {
        const root = threads.get(rootId);
        if (!root || !(0, session_id_1.isValidSessionId)(rootId)) {
          skipped.push(...sessionThreads.flatMap(({ rollouts }) => rollouts.map(({ file }) => ({
            path: file.path,
            reason: `thread id ${rootId} isn't a valid session id`
          }))));
          continue;
        }
        const subagents = sessionThreads.filter((thread) => thread !== root).sort((a, b) => a.threadId.localeCompare(b.threadId));
        sessions.push(await toSession(rootId, root, subagents, converterVersion));
      }
      return { sessions, skipped };
    };
    exports.groupCodexSessions = groupCodexSessions;
    var toSession = async (sessionId, root, subagents, converterVersion) => {
      const codexHome = await (0, find_codex_home_1.findCodexHome)(root.rollouts[0]?.file.path ?? null);
      const readThread = async ({ threadId, rollouts }) => ({
        threadId,
        files: await Promise.all(rollouts.map(({ file }) => (0, read_trace_file_1.readTraceFile)(file, (0, find_codex_home_1.relativeToCodexHome)(codexHome, file.path))))
      });
      return {
        agent: "codex",
        sessionId,
        sourcePaths: [root, ...subagents].flatMap(({ rollouts }) => rollouts.map(({ file }) => file.path)),
        prepare: async () => (0, build_codex_payload_1.buildCodexPayload)({
          sessionId,
          root: await readThread(root),
          subagents: await Promise.all(subagents.map(readThread)),
          threadName: codexHome ? await (0, read_codex_thread_name_1.readCodexThreadName)(codexHome, sessionId) : null
        }, converterVersion)
      };
    };
    var groupThreads = (files, skipped) => {
      const threads = /* @__PURE__ */ new Map();
      const seenRolloutIds = /* @__PURE__ */ new Set();
      for (const file of files) {
        const name = (0, rollout_file_name_1.parseRolloutFileName)((0, path_1.basename)(file.path));
        const threadId = file.meta?.threadId ?? name?.threadId ?? null;
        if (!threadId) {
          skipped.push({ path: file.path, reason: "has no Codex thread id" });
          continue;
        }
        const rolloutId = name?.threadId === threadId ? name.rolloutId : threadId;
        if (seenRolloutIds.has(rolloutId)) {
          skipped.push({
            path: file.path,
            reason: `another file holds rollout ${rolloutId}`
          });
          continue;
        }
        seenRolloutIds.add(rolloutId);
        const thread = threads.get(threadId) ?? {
          threadId,
          rollouts: [],
          parentId: null
        };
        thread.rollouts.push({ file, rolloutId, timestamp: name?.timestamp ?? "" });
        threads.set(threadId, thread);
      }
      for (const thread of threads.values()) {
        thread.rollouts.sort(compareRollouts(thread.threadId));
        thread.parentId = parentIdOf(thread);
      }
      return threads;
    };
    var compareRollouts = (threadId) => (a, b) => a.timestamp.localeCompare(b.timestamp) || Number(a.rolloutId !== threadId) - Number(b.rolloutId !== threadId) || a.rolloutId.localeCompare(b.rolloutId);
    var parentIdOf = ({ threadId, rollouts }) => {
      const meta = rollouts[0]?.file.meta;
      return meta?.sessionId && meta.sessionId !== threadId ? meta.sessionId : meta?.parentThreadId ?? null;
    };
    var findRootId = (threadId, threads) => {
      const seen = /* @__PURE__ */ new Set([threadId]);
      let current = threadId;
      for (; ; ) {
        const parentId = threads.get(current)?.parentId;
        if (!parentId || !threads.has(parentId) || seen.has(parentId)) {
          return current;
        }
        seen.add(parentId);
        current = parentId;
      }
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/cursor/cursor-transcript-layout.js
var require_cursor_transcript_layout = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/cursor/cursor-transcript-layout.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.findCursorSubagentsOnDisk = exports.cursorRelativePath = exports.cursorProjectDirOf = exports.subagentParentIdOf = exports.isNestedTranscript = void 0;
    var promises_1 = __require("fs/promises");
    var path_1 = __require("path");
    var stat_trace_file_1 = require_stat_trace_file();
    var session_id_1 = require_session_id();
    var TRANSCRIPTS_DIR_NAME = "agent-transcripts";
    var TRANSCRIPT_EXTENSIONS = [".jsonl", ".txt"];
    var isNestedTranscript = (path) => (0, path_1.basename)((0, path_1.dirname)(path)) === (0, session_id_1.fileStem)(path);
    exports.isNestedTranscript = isNestedTranscript;
    var subagentParentIdOf = (path) => (0, path_1.basename)((0, path_1.dirname)(path)) === "subagents" ? (0, path_1.basename)((0, path_1.dirname)((0, path_1.dirname)(path))) : null;
    exports.subagentParentIdOf = subagentParentIdOf;
    var cursorProjectDirOf = (rootPath) => {
      const transcriptsDir = (0, exports.isNestedTranscript)(rootPath) ? (0, path_1.dirname)((0, path_1.dirname)(rootPath)) : (0, path_1.dirname)(rootPath);
      return (0, path_1.basename)(transcriptsDir) === TRANSCRIPTS_DIR_NAME ? (0, path_1.dirname)(transcriptsDir) : null;
    };
    exports.cursorProjectDirOf = cursorProjectDirOf;
    var cursorRelativePath = (projectDir, rootPath, path) => {
      const fromBase = (0, path_1.relative)(projectDir ? (0, path_1.dirname)(projectDir) : (0, path_1.dirname)(rootPath), path);
      if (fromBase.startsWith("..")) {
        return (0, path_1.join)("transcript", "subagents", (0, path_1.basename)(path));
      }
      return projectDir ? fromBase : (0, path_1.join)("transcript", fromBase);
    };
    exports.cursorRelativePath = cursorRelativePath;
    var findCursorSubagentsOnDisk = async (rootPath) => {
      if (!(0, exports.isNestedTranscript)(rootPath)) {
        return [];
      }
      const dir = (0, path_1.join)((0, path_1.dirname)(rootPath), "subagents");
      let names;
      try {
        names = (await (0, promises_1.readdir)(dir)).sort();
      } catch {
        return [];
      }
      const found = /* @__PURE__ */ new Map();
      for (const extension of TRANSCRIPT_EXTENSIONS) {
        for (const name of names.filter((n) => n.endsWith(extension))) {
          const subagentId = name.slice(0, -extension.length);
          if (found.has(subagentId) || !(0, session_id_1.isValidSessionId)(subagentId)) {
            continue;
          }
          const file = await (0, stat_trace_file_1.statTraceFile)((0, path_1.join)(dir, name));
          if (file) {
            found.set(subagentId, file);
          }
        }
      }
      return [...found].map(([subagentId, file]) => ({ subagentId, file }));
    };
    exports.findCursorSubagentsOnDisk = findCursorSubagentsOnDisk;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/cursor/group-cursor-sessions.js
var require_group_cursor_sessions = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/cursor/group-cursor-sessions.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.groupCursorSessions = void 0;
    var path_1 = __require("path");
    var collect_cursor_metadata_1 = require_collect_cursor_metadata();
    var convert_cursor_session_1 = require_convert_cursor_session();
    var parse_cursor_transcript_1 = require_parse_cursor_transcript();
    var read_git_branch_1 = require_read_git_branch();
    var read_trace_file_1 = require_read_trace_file();
    var session_id_1 = require_session_id();
    var keep_latest_1 = require_keep_latest();
    var cursor_transcript_layout_1 = require_cursor_transcript_layout();
    var groupCursorSessions = async (files, { converterVersion }) => {
      const skipped = [];
      const roots = [];
      const loose = [];
      for (const file of files) {
        const id = (0, session_id_1.fileStem)(file.path);
        const parentId = (0, cursor_transcript_layout_1.subagentParentIdOf)(file.path);
        if (!(0, session_id_1.isValidSessionId)(id)) {
          skipped.push({ path: file.path, reason: "its name isn't a session id" });
        } else if (parentId) {
          loose.push({ parentId, subagent: { subagentId: id, file } });
        } else {
          roots.push({ sessionId: id, file, subagents: [] });
        }
      }
      const kept = (0, keep_latest_1.keepLatestPerKey)(roots, ({ sessionId }) => sessionId, ({ file }) => file, skipped);
      for (const root of kept) {
        root.subagents = await (0, cursor_transcript_layout_1.findCursorSubagentsOnDisk)(root.file.path);
      }
      for (const { parentId, subagent } of loose) {
        const root = kept.find(({ sessionId }) => sessionId === parentId);
        if (!root) {
          skipped.push({
            path: subagent.file.path,
            reason: `subagent of conversation ${parentId}, whose transcript wasn't given`
          });
        } else if (!root.subagents.some((s) => s.subagentId === subagent.subagentId)) {
          root.subagents.push(subagent);
        }
      }
      const sessions = kept.map((root) => ({
        agent: "cursor",
        sessionId: root.sessionId,
        sourcePaths: [root.file, ...root.subagents.map((s) => s.file)].map((file) => file.path),
        prepare: () => prepareCursorPayload(root, converterVersion)
      }));
      return { sessions, skipped };
    };
    exports.groupCursorSessions = groupCursorSessions;
    var prepareCursorPayload = async ({ sessionId, file, subagents }, converterVersion) => {
      const projectDir = (0, cursor_transcript_layout_1.cursorProjectDirOf)(file.path);
      const projectDirName = projectDir ? (0, path_1.basename)(projectDir) : null;
      const read = (traceFile) => (0, read_trace_file_1.readTraceFile)(traceFile, (0, cursor_transcript_layout_1.cursorRelativePath)(projectDir, file.path, traceFile.path));
      const rootFile = await read(file);
      const subagentFiles = await Promise.all(subagents.map(async (subagent) => ({
        subagentId: subagent.subagentId,
        raw: await read(subagent.file)
      })));
      const transcript = (0, parse_cursor_transcript_1.parseCursorTranscript)(rootFile);
      const metadata = (0, collect_cursor_metadata_1.collectCursorMetadata)({
        events: [],
        transcript,
        transcriptMtimeMs: file.mtimeMs,
        projectDirName
      });
      const { trajectory, stats } = (0, convert_cursor_session_1.convertCursorSession)({
        sessionId,
        transcript,
        events: [],
        subagents: subagentFiles.map(({ subagentId, raw }) => ({
          subagentId,
          transcript: (0, parse_cursor_transcript_1.parseCursorTranscript)(raw),
          events: []
        })),
        metadata,
        gitBranch: (0, read_git_branch_1.readGitBranch)(metadata.cwd),
        malformedEventCount: 0
      }, converterVersion);
      return {
        envelope: {
          envelopeVersion: 1,
          agent: "cursor",
          sessionId,
          projectDirName,
          files: [rootFile, ...subagentFiles.map(({ raw }) => raw)]
        },
        trajectory,
        stats
      };
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/opencode/prepare-opencode-payload.js
var require_prepare_opencode_payload = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/opencode/prepare-opencode-payload.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.prepareOpenCodePayload = void 0;
    var promises_1 = __require("fs/promises");
    var convert_opencode_session_1 = require_convert_opencode_session();
    var format_opencode_export_1 = require_format_opencode_export();
    var read_git_branch_1 = require_read_git_branch();
    var json_guards_1 = require_json_guards();
    var prepareOpenCodePayload = async (sessionId, [root, ...descendants], converterVersion) => {
      if (!root) {
        throw new Error(`OpenCode session ${sessionId} has no export`);
      }
      const [rootExport, ...descendantExports] = await Promise.all([root, ...descendants].map(readExport));
      const childSessions = withoutDuplicates(sessionId, [
        ...rootExport.childSessions,
        ...descendantExports.flatMap(({ info, messages, childSessions: nested }) => [
          { info, messages },
          ...nested
        ])
      ]);
      const merged = {
        info: rootExport.info,
        messages: rootExport.messages,
        childSessions,
        malformedRows: [rootExport, ...descendantExports].flatMap((exported) => exported.malformedRows)
      };
      const content = (0, format_opencode_export_1.formatOpenCodeExport)(merged);
      const { trajectory, stats } = (0, convert_opencode_session_1.convertOpenCodeSession)(merged, {
        gitBranch: (0, read_git_branch_1.readGitBranch)((0, json_guards_1.asNonEmptyString)(merged.info["directory"])),
        converterVersion
      });
      return {
        envelope: {
          envelopeVersion: 1,
          agent: "opencode",
          sessionId,
          projectDirName: null,
          files: [
            {
              relativePath: `export/${sessionId}.json`,
              mtimeMs: Math.max(root.mtimeMs, ...descendants.map((f) => f.mtimeMs)),
              sizeBytes: Buffer.byteLength(content),
              content
            }
          ]
        },
        trajectory,
        stats
      };
    };
    exports.prepareOpenCodePayload = prepareOpenCodePayload;
    var readExport = async (file) => {
      const record2 = (0, json_guards_1.asRecord)(JSON.parse(await (0, promises_1.readFile)(file.path, "utf8")));
      const session = toExportSession(record2);
      if (!session) {
        throw new Error(`${file.path} isn't an \`opencode export\` file`);
      }
      return {
        ...session,
        childSessions: ((0, json_guards_1.asArray)(record2?.["childSessions"]) ?? []).flatMap((child) => {
          const childSession = toExportSession(child);
          return childSession ? [childSession] : [];
        }),
        malformedRows: (0, json_guards_1.asArray)(record2?.["malformedRows"]) ?? []
      };
    };
    var toExportSession = (value) => {
      const record2 = (0, json_guards_1.asRecord)(value);
      const info = (0, json_guards_1.asRecord)(record2?.["info"]);
      const messages = (0, json_guards_1.asArray)(record2?.["messages"]);
      if (!info || !messages) {
        return null;
      }
      return {
        info,
        messages: messages.flatMap((message) => {
          const messageRecord = (0, json_guards_1.asRecord)(message);
          const messageInfo = (0, json_guards_1.asRecord)(messageRecord?.["info"]);
          const parts = ((0, json_guards_1.asArray)(messageRecord?.["parts"]) ?? []).flatMap(toRecords);
          return messageInfo ? [{ info: messageInfo, parts }] : [];
        })
      };
    };
    var withoutDuplicates = (rootId, sessions) => {
      const seen = /* @__PURE__ */ new Set([rootId]);
      return sessions.filter((session) => {
        const id = (0, json_guards_1.asNonEmptyString)(session.info["id"]) ?? "";
        if (seen.has(id)) {
          return false;
        }
        seen.add(id);
        return true;
      });
    };
    var toRecords = (value) => {
      const record2 = (0, json_guards_1.asRecord)(value);
      return record2 ? [record2] : [];
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/opencode/group-opencode-sessions.js
var require_group_opencode_sessions = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/opencode/group-opencode-sessions.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.groupOpenCodeSessions = void 0;
    var session_id_1 = require_session_id();
    var keep_latest_1 = require_keep_latest();
    var prepare_opencode_payload_1 = require_prepare_opencode_payload();
    var groupOpenCodeSessions = (files, { converterVersion }) => {
      const skipped = [];
      const identified = files.filter((file) => {
        if ((0, session_id_1.isValidSessionId)(file.id)) {
          return true;
        }
        skipped.push({ path: file.path, reason: "has no valid session id" });
        return false;
      });
      const byId = new Map((0, keep_latest_1.keepLatestPerKey)(identified, (file) => file.id ?? "", (file) => file, skipped).map((file) => [file.id ?? "", file]));
      const trees = /* @__PURE__ */ new Map();
      for (const file of byId.values()) {
        const rootId = findRootId(file, byId);
        const tree = trees.get(rootId) ?? [];
        if (file.id === rootId) {
          tree.unshift(file);
        } else {
          tree.push(file);
        }
        trees.set(rootId, tree);
      }
      const sessions = [...trees].map(([rootId, tree]) => ({
        agent: "opencode",
        sessionId: rootId,
        sourcePaths: tree.map((file) => file.path),
        prepare: () => (0, prepare_opencode_payload_1.prepareOpenCodePayload)(rootId, [...tree].sort((a, b) => depthOf(a, byId) - depthOf(b, byId)), converterVersion)
      }));
      return { sessions, skipped };
    };
    exports.groupOpenCodeSessions = groupOpenCodeSessions;
    var findRootId = (file, byId) => {
      const seen = /* @__PURE__ */ new Set();
      let current = file;
      for (let parent = parentOf(current, byId); parent && !seen.has(parent.id ?? ""); parent = parentOf(current, byId)) {
        seen.add(current.id ?? "");
        current = parent;
      }
      return current.id ?? "";
    };
    var depthOf = (file, byId) => {
      let depth = 0;
      for (let parent = parentOf(file, byId); parent && depth < byId.size; parent = parentOf(parent, byId)) {
        depth++;
      }
      return depth;
    };
    var parentOf = (file, byId) => file.parentId ? byId.get(file.parentId) : void 0;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/pi/group-pi-sessions.js
var require_group_pi_sessions = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/pi/group-pi-sessions.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.groupPiSessions = void 0;
    var path_1 = __require("path");
    var build_pi_payload_1 = require_build_pi_payload();
    var read_trace_file_1 = require_read_trace_file();
    var session_id_1 = require_session_id();
    var keep_latest_1 = require_keep_latest();
    var SESSION_FILE_REGEX = /^[^_]+_(.+)\.jsonl$/;
    var PROJECT_DIR_REGEX = /^--.*--$/;
    var groupPiSessions = (files, { converterVersion }) => {
      const skipped = [];
      const identified = files.flatMap((file) => {
        const sessionId = (0, session_id_1.resolveSessionId)([
          file.headerId,
          SESSION_FILE_REGEX.exec((0, path_1.basename)(file.path))?.[1] ?? null,
          (0, session_id_1.fileStem)(file.path)
        ]);
        if (!sessionId) {
          skipped.push({ path: file.path, reason: "has no usable session id" });
          return [];
        }
        return [{ sessionId, file }];
      });
      const sessions = (0, keep_latest_1.keepLatestPerKey)(identified, ({ sessionId }) => sessionId, ({ file }) => file, skipped).map(({ sessionId, file }) => {
        const dirName = (0, path_1.basename)((0, path_1.dirname)(file.path));
        return {
          agent: "pi",
          sessionId,
          sourcePaths: [file.path],
          prepare: async () => (0, build_pi_payload_1.buildPiPayload)({
            sessionId,
            projectDirName: PROJECT_DIR_REGEX.test(dirName) ? dirName : null,
            file: await (0, read_trace_file_1.readTraceFile)(file, (0, path_1.basename)(file.path))
          }, converterVersion)
        };
      });
      return { sessions, skipped };
    };
    exports.groupPiSessions = groupPiSessions;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/group-trace-sessions.js
var require_group_trace_sessions = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/group/group-trace-sessions.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.groupTraceSessions = void 0;
    var group_atif_sessions_1 = require_group_atif_sessions();
    var group_claude_code_sessions_1 = require_group_claude_code_sessions();
    var group_codex_sessions_1 = require_group_codex_sessions();
    var group_cursor_sessions_1 = require_group_cursor_sessions();
    var group_opencode_sessions_1 = require_group_opencode_sessions();
    var group_pi_sessions_1 = require_group_pi_sessions();
    var groupTraceSessions = async (files, context) => {
      const byFormat = splitByFormat(files);
      const groups = [
        await (0, group_claude_code_sessions_1.groupClaudeCodeSessions)(byFormat["claude-code"], byFormat["claude-code-subagent-meta"], context),
        await (0, group_codex_sessions_1.groupCodexSessions)(byFormat.codex, context),
        await (0, group_cursor_sessions_1.groupCursorSessions)(byFormat.cursor, context),
        (0, group_opencode_sessions_1.groupOpenCodeSessions)(byFormat.opencode, context),
        (0, group_pi_sessions_1.groupPiSessions)(byFormat.pi, context),
        (0, group_atif_sessions_1.groupAtifSessions)(byFormat.atif, context)
      ];
      const skipped = groups.flatMap((group) => group.skipped);
      return {
        sessions: withoutDuplicateSessions(groups.flatMap((group) => group.sessions), skipped),
        skipped
      };
    };
    exports.groupTraceSessions = groupTraceSessions;
    var splitByFormat = (files) => {
      const byFormat = {
        "claude-code": [],
        "claude-code-subagent-meta": [],
        codex: [],
        pi: [],
        cursor: [],
        opencode: [],
        atif: []
      };
      for (const file of files) {
        byFormat[file.format].push(file);
      }
      return byFormat;
    };
    var withoutDuplicateSessions = (sessions, skipped) => {
      const seen = /* @__PURE__ */ new Map();
      return sessions.filter((session) => {
        const key = `${session.agent}/${session.sessionId}`;
        const existing = seen.get(key);
        if (!existing) {
          seen.set(key, session);
          return true;
        }
        skipped.push(...session.sourcePaths.map((path) => ({
          path,
          reason: `${key} is also read from ${existing.sourcePaths[0] ?? ""}`
        })));
        return false;
      });
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/from-files/find-trace-sessions.js
var require_find_trace_sessions = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/from-files/find-trace-sessions.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.findTraceSessions = void 0;
    var collect_trace_files_1 = require_collect_trace_files();
    var detect_trace_file_1 = require_detect_trace_file();
    var group_trace_sessions_1 = require_group_trace_sessions();
    var findTraceSessions = async (paths, { agentOverride = null, converterVersion, onUnrecognisedFile }) => {
      const { files, skipped } = await (0, collect_trace_files_1.collectTraceFiles)(paths);
      const detected = [];
      let unrecognisedCount = 0;
      for (const file of files) {
        let result;
        try {
          result = await (0, detect_trace_file_1.detectTraceFile)(file, agentOverride);
        } catch (error) {
          skipped.push({ path: file.path, reason: `unreadable: ${String(error)}` });
          continue;
        }
        if (result) {
          detected.push(result);
        } else if (file.explicit) {
          skipped.push({
            path: file.path,
            reason: "not a recognised trace format"
          });
        } else {
          unrecognisedCount++;
          onUnrecognisedFile?.(file.path);
        }
      }
      const grouped = await (0, group_trace_sessions_1.groupTraceSessions)(detected, {
        converterVersion,
        agentOverride
      });
      return {
        sessions: grouped.sessions,
        skipped: [...skipped, ...grouped.skipped],
        unrecognisedCount
      };
    };
    exports.findTraceSessions = findTraceSessions;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/user-config/compile-regex.js
var require_compile_regex = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/user-config/compile-regex.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.compileRegex = void 0;
    var compileRegex = (value) => {
      if (typeof value !== "string") {
        return void 0;
      }
      try {
        return new RegExp(value);
      } catch {
        return void 0;
      }
    };
    exports.compileRegex = compileRegex;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/user-config/traces-user-config.js
var require_traces_user_config = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/user-config/traces-user-config.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.parseTracesUserConfig = exports.loadTracesUserConfig = exports.getTracesUserConfigPath = void 0;
    var fs_1 = __require("fs");
    var os_1 = __require("os");
    var path_1 = __require("path");
    var compile_regex_1 = require_compile_regex();
    var getTracesUserConfigPath = () => (0, path_1.join)((0, os_1.homedir)(), ".meticulous", "traces-config.json");
    exports.getTracesUserConfigPath = getTracesUserConfigPath;
    var parseNullableRegex = (value) => value === null ? null : (0, compile_regex_1.compileRegex)(value);
    var FIELDS = {
      enabled: {
        defaultValue: true,
        parse: (value) => typeof value === "boolean" ? value : void 0
      },
      allowedRepoRegex: {
        defaultValue: null,
        parse: parseNullableRegex
      },
      excludeToolOutputRegex: {
        defaultValue: null,
        parse: parseNullableRegex
      }
    };
    var loadTracesUserConfig = (path = (0, exports.getTracesUserConfigPath)()) => {
      let contents;
      try {
        contents = (0, fs_1.readFileSync)(path, "utf8");
      } catch (error) {
        if (error.code !== "ENOENT") {
          return invalidFile(`unreadable (${String(error)})`);
        }
        contents = null;
      }
      return (0, exports.parseTracesUserConfig)(contents);
    };
    exports.loadTracesUserConfig = loadTracesUserConfig;
    var parseTracesUserConfig = (contents) => {
      if (contents === null) {
        return { config: buildDefaultConfig(), problems: [] };
      }
      const record2 = parseRecord(contents);
      if (!record2) {
        return invalidFile("not a JSON object");
      }
      const problems = [];
      const config = buildConfig((key) => readField(key, record2[key], problems));
      return {
        // Someone who wrote this file most likely did so to restrict uploads, so
        // a setting we can't honour stops them all.
        config: problems.length > 0 ? { ...config, enabled: false } : config,
        problems
      };
    };
    exports.parseTracesUserConfig = parseTracesUserConfig;
    var buildConfig = (resolve) => ({
      enabled: resolve("enabled"),
      allowedRepoRegex: resolve("allowedRepoRegex"),
      excludeToolOutputRegex: resolve("excludeToolOutputRegex")
    });
    var buildDefaultConfig = () => buildConfig((key) => FIELDS[key].defaultValue);
    var invalidFile = (problem) => ({
      config: { ...buildDefaultConfig(), enabled: false },
      problems: [problem]
    });
    var readField = (key, raw, problems) => {
      const spec = FIELDS[key];
      if (raw === void 0) {
        return spec.defaultValue;
      }
      const parsed = spec.parse(raw);
      if (parsed === void 0) {
        problems.push(`"${key}" has an invalid value: ${JSON.stringify(raw)}`);
        return spec.defaultValue;
      }
      return parsed;
    };
    var parseRecord = (contents) => {
      let parsed;
      try {
        parsed = JSON.parse(contents);
      } catch {
        return null;
      }
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return null;
      }
      return parsed;
    };
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/upload/build-summary.js
var require_build_summary = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/upload/build-summary.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.buildSummary = void 0;
    var buildSummary = (stats, identity2, uploaderVersion) => ({
      userEmail: identity2.userEmail,
      osUsername: identity2.osUsername,
      hostname: identity2.hostname,
      cwd: stats.cwd,
      gitBranch: stats.gitBranch,
      gitRemoteUrl: identity2.gitRemoteUrl,
      agentVersion: stats.agentVersion,
      title: stats.title,
      models: stats.models,
      startedAt: stats.startedAt,
      endedAt: stats.endedAt,
      stepCount: stats.stepCount,
      subagentCount: stats.subagentCount,
      totalPromptTokens: stats.totals.promptTokens,
      totalCompletionTokens: stats.totals.completionTokens,
      totalCachedTokens: stats.totals.cachedTokens,
      totalCacheCreationTokens: stats.totals.cacheCreationTokens,
      uploaderVersion,
      platform: identity2.platform,
      osRelease: identity2.osRelease,
      timeZone: identity2.timeZone,
      gitRepository: identity2.gitRepository,
      gitBranches: stats.gitBranches,
      pullRequests: stats.pullRequests,
      entrypoint: stats.entrypoint,
      permissionModes: stats.permissionModes,
      userPromptCount: stats.activity.userPromptCount,
      compactionCount: stats.activity.compactionCount,
      toolCallCount: stats.activity.toolCallCount,
      toolErrorCount: stats.activity.toolErrorCount,
      toolCallCounts: stats.activity.toolCallCounts,
      reportedCostUsd: stats.reportedCostUsd,
      environment: identity2.environment,
      environmentId: identity2.environmentId
    });
    exports.buildSummary = buildSummary;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/upload/compute-content-sha256.js
var require_compute_content_sha256 = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/upload/compute-content-sha256.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.computeContentSha256 = void 0;
    var crypto_1 = __require("crypto");
    var computeContentSha256 = (files) => {
      const hash = (0, crypto_1.createHash)("sha256");
      for (const file of files) {
        hash.update(`${Buffer.byteLength(file.relativePath)}:${file.relativePath}`);
        hash.update(`${file.sizeBytes}:`);
        hash.update(file.content);
      }
      return hash.digest("hex");
    };
    exports.computeContentSha256 = computeContentSha256;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/upload/prepare-session-upload.js
var require_prepare_session_upload = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/upload/prepare-session-upload.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.prepareSessionUpload = void 0;
    var util_1 = __require("util");
    var zlib_1 = __require("zlib");
    var redact_secrets_1 = require_redact_secrets();
    var exclude_tool_outputs_1 = require_exclude_tool_outputs();
    var compute_content_sha256_1 = require_compute_content_sha256();
    var gzip = (0, util_1.promisify)(zlib_1.gzip);
    var prepareSessionUpload = async (converted, excludeToolOutputRegexes) => {
      const payload = (0, exclude_tool_outputs_1.excludeToolOutputs)(converted, excludeToolOutputRegexes);
      const files = payload.envelope.files.map((file) => {
        const content = (0, redact_secrets_1.redactSecrets)(file.content);
        return { ...file, content, sizeBytes: Buffer.byteLength(content) };
      });
      const atifJson = (0, redact_secrets_1.redactSecrets)(JSON.stringify(payload.trajectory));
      const { stats } = payload;
      return {
        atifJson,
        atifGzipped: await gzip(atifJson),
        rawGzipped: await gzip(JSON.stringify({ ...payload.envelope, files })),
        contentSha256: (0, compute_content_sha256_1.computeContentSha256)(files),
        stats: { ...stats, title: stats.title && (0, redact_secrets_1.redactSecrets)(stats.title) }
      };
    };
    exports.prepareSessionUpload = prepareSessionUpload;
  }
});

// node_modules/@alwaysmeticulous/agent-traces/dist/index.js
var require_dist2 = __commonJS({
  "node_modules/@alwaysmeticulous/agent-traces/dist/index.js"(exports) {
    "use strict";
    var __createBinding = exports && exports.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __exportStar = exports && exports.__exportStar || function(m, exports2) {
      for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports2, p)) __createBinding(exports2, m, p);
    };
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.asArray = exports.prepareSessionUpload = exports.computeContentSha256 = exports.buildSummary = exports.parseTracesUserConfig = exports.loadTracesUserConfig = exports.getTracesUserConfigPath = exports.compileRegex = exports.findTraceSessions = exports.FILE_TRACE_AGENTS = exports.TOOL_OUTPUT_STRIPPERS = exports.stripAtifRawFiles = exports.EXCLUDED_TOOL_OUTPUT = exports.createToolOutputFilter = exports.excludeToolOutputs = exports.redactSecrets = exports.createIdentityResolver = exports.readGitBranch = exports.readSpooledEventSessionId = exports.parseSpooledEvent = exports.stripPiToolOutputs = exports.parsePiSession = exports.convertPiSession = exports.buildPiPayload = exports.stripOpenCodeToolOutputs = exports.formatOpenCodeExport = exports.tokenSemanticsForVersion = exports.convertOpenCodeSession = exports.stripDevinToolOutputs = exports.redactDevinEventFiles = exports.convertDevinSession = exports.collectDevinMetadata = exports.parseCursorTranscript = exports.stripCursorToolOutputs = exports.parseCursorHookEvents = exports.convertCursorSession = exports.collectCursorMetadata = exports.stripCodexToolOutputs = exports.parseRolloutFileName = exports.readCodexThreadName = exports.parseSessionMetaLine = exports.convertCodexSession = exports.CODEX_SESSION_INDEX_FILE = exports.CODEX_ROLLOUT_DIRS = exports.buildCodexPayload = exports.stripClaudeCodeToolOutputs = exports.convertClaudeCodeSession = exports.buildClaudeCodePayload = exports.validateAtifTrajectory = exports.statsFromAtif = void 0;
    exports.asString = exports.asRecord = exports.asNumber = exports.asNonEmptyString = void 0;
    __exportStar(require_atif_types(), exports);
    __exportStar(require_constants(), exports);
    __exportStar(require_ingest_api_types(), exports);
    __exportStar(require_raw_envelope_types(), exports);
    __exportStar(require_summary_types(), exports);
    __exportStar(require_step_token_breakdown(), exports);
    __exportStar(require_tool_result_duration(), exports);
    __exportStar(require_walk_trajectories(), exports);
    __exportStar(require_branch_names(), exports);
    __exportStar(require_normalize_git_remote_url(), exports);
    __exportStar(require_pull_request_url(), exports);
    var stats_from_atif_1 = require_stats_from_atif();
    Object.defineProperty(exports, "statsFromAtif", { enumerable: true, get: function() {
      return stats_from_atif_1.statsFromAtif;
    } });
    var validate_atif_trajectory_1 = require_validate_atif_trajectory();
    Object.defineProperty(exports, "validateAtifTrajectory", { enumerable: true, get: function() {
      return validate_atif_trajectory_1.validateAtifTrajectory;
    } });
    var build_claude_code_payload_1 = require_build_claude_code_payload();
    Object.defineProperty(exports, "buildClaudeCodePayload", { enumerable: true, get: function() {
      return build_claude_code_payload_1.buildClaudeCodePayload;
    } });
    var convert_session_1 = require_convert_session();
    Object.defineProperty(exports, "convertClaudeCodeSession", { enumerable: true, get: function() {
      return convert_session_1.convertClaudeCodeSession;
    } });
    var strip_claude_code_tool_outputs_1 = require_strip_claude_code_tool_outputs();
    Object.defineProperty(exports, "stripClaudeCodeToolOutputs", { enumerable: true, get: function() {
      return strip_claude_code_tool_outputs_1.stripClaudeCodeToolOutputs;
    } });
    var build_codex_payload_1 = require_build_codex_payload();
    Object.defineProperty(exports, "buildCodexPayload", { enumerable: true, get: function() {
      return build_codex_payload_1.buildCodexPayload;
    } });
    var codex_home_layout_1 = require_codex_home_layout();
    Object.defineProperty(exports, "CODEX_ROLLOUT_DIRS", { enumerable: true, get: function() {
      return codex_home_layout_1.CODEX_ROLLOUT_DIRS;
    } });
    Object.defineProperty(exports, "CODEX_SESSION_INDEX_FILE", { enumerable: true, get: function() {
      return codex_home_layout_1.CODEX_SESSION_INDEX_FILE;
    } });
    var convert_codex_session_1 = require_convert_codex_session();
    Object.defineProperty(exports, "convertCodexSession", { enumerable: true, get: function() {
      return convert_codex_session_1.convertCodexSession;
    } });
    var parse_rollout_line_1 = require_parse_rollout_line();
    Object.defineProperty(exports, "parseSessionMetaLine", { enumerable: true, get: function() {
      return parse_rollout_line_1.parseSessionMetaLine;
    } });
    var read_codex_thread_name_1 = require_read_codex_thread_name();
    Object.defineProperty(exports, "readCodexThreadName", { enumerable: true, get: function() {
      return read_codex_thread_name_1.readCodexThreadName;
    } });
    var rollout_file_name_1 = require_rollout_file_name();
    Object.defineProperty(exports, "parseRolloutFileName", { enumerable: true, get: function() {
      return rollout_file_name_1.parseRolloutFileName;
    } });
    var strip_codex_tool_outputs_1 = require_strip_codex_tool_outputs();
    Object.defineProperty(exports, "stripCodexToolOutputs", { enumerable: true, get: function() {
      return strip_codex_tool_outputs_1.stripCodexToolOutputs;
    } });
    var collect_cursor_metadata_1 = require_collect_cursor_metadata();
    Object.defineProperty(exports, "collectCursorMetadata", { enumerable: true, get: function() {
      return collect_cursor_metadata_1.collectCursorMetadata;
    } });
    var convert_cursor_session_1 = require_convert_cursor_session();
    Object.defineProperty(exports, "convertCursorSession", { enumerable: true, get: function() {
      return convert_cursor_session_1.convertCursorSession;
    } });
    var parse_cursor_hook_events_1 = require_parse_cursor_hook_events();
    Object.defineProperty(exports, "parseCursorHookEvents", { enumerable: true, get: function() {
      return parse_cursor_hook_events_1.parseCursorHookEvents;
    } });
    var strip_cursor_tool_outputs_1 = require_strip_cursor_tool_outputs();
    Object.defineProperty(exports, "stripCursorToolOutputs", { enumerable: true, get: function() {
      return strip_cursor_tool_outputs_1.stripCursorToolOutputs;
    } });
    var parse_cursor_transcript_1 = require_parse_cursor_transcript();
    Object.defineProperty(exports, "parseCursorTranscript", { enumerable: true, get: function() {
      return parse_cursor_transcript_1.parseCursorTranscript;
    } });
    var collect_devin_metadata_1 = require_collect_devin_metadata();
    Object.defineProperty(exports, "collectDevinMetadata", { enumerable: true, get: function() {
      return collect_devin_metadata_1.collectDevinMetadata;
    } });
    var convert_devin_session_1 = require_convert_devin_session();
    Object.defineProperty(exports, "convertDevinSession", { enumerable: true, get: function() {
      return convert_devin_session_1.convertDevinSession;
    } });
    var redact_devin_event_files_1 = require_redact_devin_event_files();
    Object.defineProperty(exports, "redactDevinEventFiles", { enumerable: true, get: function() {
      return redact_devin_event_files_1.redactDevinEventFiles;
    } });
    var strip_devin_tool_outputs_1 = require_strip_devin_tool_outputs();
    Object.defineProperty(exports, "stripDevinToolOutputs", { enumerable: true, get: function() {
      return strip_devin_tool_outputs_1.stripDevinToolOutputs;
    } });
    var convert_opencode_session_1 = require_convert_opencode_session();
    Object.defineProperty(exports, "convertOpenCodeSession", { enumerable: true, get: function() {
      return convert_opencode_session_1.convertOpenCodeSession;
    } });
    var opencode_tokens_1 = require_opencode_tokens();
    Object.defineProperty(exports, "tokenSemanticsForVersion", { enumerable: true, get: function() {
      return opencode_tokens_1.tokenSemanticsForVersion;
    } });
    var format_opencode_export_1 = require_format_opencode_export();
    Object.defineProperty(exports, "formatOpenCodeExport", { enumerable: true, get: function() {
      return format_opencode_export_1.formatOpenCodeExport;
    } });
    var strip_opencode_tool_outputs_1 = require_strip_opencode_tool_outputs();
    Object.defineProperty(exports, "stripOpenCodeToolOutputs", { enumerable: true, get: function() {
      return strip_opencode_tool_outputs_1.stripOpenCodeToolOutputs;
    } });
    var build_pi_payload_1 = require_build_pi_payload();
    Object.defineProperty(exports, "buildPiPayload", { enumerable: true, get: function() {
      return build_pi_payload_1.buildPiPayload;
    } });
    var convert_pi_session_1 = require_convert_pi_session();
    Object.defineProperty(exports, "convertPiSession", { enumerable: true, get: function() {
      return convert_pi_session_1.convertPiSession;
    } });
    var parse_pi_session_1 = require_parse_pi_session();
    Object.defineProperty(exports, "parsePiSession", { enumerable: true, get: function() {
      return parse_pi_session_1.parsePiSession;
    } });
    var strip_pi_tool_outputs_1 = require_strip_pi_tool_outputs();
    Object.defineProperty(exports, "stripPiToolOutputs", { enumerable: true, get: function() {
      return strip_pi_tool_outputs_1.stripPiToolOutputs;
    } });
    var parse_spooled_event_1 = require_parse_spooled_event();
    Object.defineProperty(exports, "parseSpooledEvent", { enumerable: true, get: function() {
      return parse_spooled_event_1.parseSpooledEvent;
    } });
    Object.defineProperty(exports, "readSpooledEventSessionId", { enumerable: true, get: function() {
      return parse_spooled_event_1.readSpooledEventSessionId;
    } });
    var read_git_branch_1 = require_read_git_branch();
    Object.defineProperty(exports, "readGitBranch", { enumerable: true, get: function() {
      return read_git_branch_1.readGitBranch;
    } });
    var resolve_identity_1 = require_resolve_identity();
    Object.defineProperty(exports, "createIdentityResolver", { enumerable: true, get: function() {
      return resolve_identity_1.createIdentityResolver;
    } });
    var redact_secrets_1 = require_redact_secrets();
    Object.defineProperty(exports, "redactSecrets", { enumerable: true, get: function() {
      return redact_secrets_1.redactSecrets;
    } });
    var exclude_tool_outputs_1 = require_exclude_tool_outputs();
    Object.defineProperty(exports, "excludeToolOutputs", { enumerable: true, get: function() {
      return exclude_tool_outputs_1.excludeToolOutputs;
    } });
    var tool_output_filter_1 = require_tool_output_filter();
    Object.defineProperty(exports, "createToolOutputFilter", { enumerable: true, get: function() {
      return tool_output_filter_1.createToolOutputFilter;
    } });
    Object.defineProperty(exports, "EXCLUDED_TOOL_OUTPUT", { enumerable: true, get: function() {
      return tool_output_filter_1.EXCLUDED_TOOL_OUTPUT;
    } });
    var strip_atif_raw_files_1 = require_strip_atif_raw_files();
    Object.defineProperty(exports, "stripAtifRawFiles", { enumerable: true, get: function() {
      return strip_atif_raw_files_1.stripAtifRawFiles;
    } });
    var tool_output_strippers_1 = require_tool_output_strippers();
    Object.defineProperty(exports, "TOOL_OUTPUT_STRIPPERS", { enumerable: true, get: function() {
      return tool_output_strippers_1.TOOL_OUTPUT_STRIPPERS;
    } });
    var file_trace_agents_1 = require_file_trace_agents();
    Object.defineProperty(exports, "FILE_TRACE_AGENTS", { enumerable: true, get: function() {
      return file_trace_agents_1.FILE_TRACE_AGENTS;
    } });
    var find_trace_sessions_1 = require_find_trace_sessions();
    Object.defineProperty(exports, "findTraceSessions", { enumerable: true, get: function() {
      return find_trace_sessions_1.findTraceSessions;
    } });
    var compile_regex_1 = require_compile_regex();
    Object.defineProperty(exports, "compileRegex", { enumerable: true, get: function() {
      return compile_regex_1.compileRegex;
    } });
    var traces_user_config_1 = require_traces_user_config();
    Object.defineProperty(exports, "getTracesUserConfigPath", { enumerable: true, get: function() {
      return traces_user_config_1.getTracesUserConfigPath;
    } });
    Object.defineProperty(exports, "loadTracesUserConfig", { enumerable: true, get: function() {
      return traces_user_config_1.loadTracesUserConfig;
    } });
    Object.defineProperty(exports, "parseTracesUserConfig", { enumerable: true, get: function() {
      return traces_user_config_1.parseTracesUserConfig;
    } });
    var build_summary_1 = require_build_summary();
    Object.defineProperty(exports, "buildSummary", { enumerable: true, get: function() {
      return build_summary_1.buildSummary;
    } });
    var compute_content_sha256_1 = require_compute_content_sha256();
    Object.defineProperty(exports, "computeContentSha256", { enumerable: true, get: function() {
      return compute_content_sha256_1.computeContentSha256;
    } });
    var prepare_session_upload_1 = require_prepare_session_upload();
    Object.defineProperty(exports, "prepareSessionUpload", { enumerable: true, get: function() {
      return prepare_session_upload_1.prepareSessionUpload;
    } });
    var json_guards_1 = require_json_guards();
    Object.defineProperty(exports, "asArray", { enumerable: true, get: function() {
      return json_guards_1.asArray;
    } });
    Object.defineProperty(exports, "asNonEmptyString", { enumerable: true, get: function() {
      return json_guards_1.asNonEmptyString;
    } });
    Object.defineProperty(exports, "asNumber", { enumerable: true, get: function() {
      return json_guards_1.asNumber;
    } });
    Object.defineProperty(exports, "asRecord", { enumerable: true, get: function() {
      return json_guards_1.asRecord;
    } });
    Object.defineProperty(exports, "asString", { enumerable: true, get: function() {
      return json_guards_1.asString;
    } });
  }
});

// node_modules/@deepagents/trajectory/dist/index.js
import { readFile, readdir } from "node:fs/promises";
import { join as join2 } from "node:path";
import { basename, dirname, join } from "node:path";
var import_yaml = __toESM(require_dist(), 1);
var import_agent_traces = __toESM(require_dist2(), 1);

// node_modules/@zukhruf/sqlite-open/dist/open.js
import { DatabaseSync } from "node:sqlite";

// node_modules/@zukhruf/sqlite-open/dist/write-ahead-log.js
var sizeLimit = 64 * 1024 * 1024;

// node_modules/@zukhruf/sqlite-open/dist/persistent-write-ahead-log.js
var lib = new URL("../lib/", import.meta.url);

// node_modules/@deepagents/trajectory/dist/index.js
var import_agent_traces2 = __toESM(require_dist2(), 1);
var ATIF_SCHEMA_VERSION = "ATIF-v1.8";
var SessionReadError = class extends Error {
  name = "SessionReadError";
  path;
  constructor(path, message, options) {
    super(`${message}: ${path}`, options);
    this.path = path;
  }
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
  async read(session, options = {}) {
    const path = session.transcriptPath;
    let text;
    try {
      text = await readFile(path, "utf8");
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
    for (const { entry, line } of entries(text, path, diagnostics)) {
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
      } else if (entry.type === "attachment" && record(entry.attachment)?.type === "queued_command") {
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
        record(await readJson(subagent.metaPath))?.toolUseId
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
  const origin = record(entry.origin)?.kind;
  const isMeta = entry.isMeta === true;
  const message = textOf(record(entry.message)?.content);
  const claudeCode = {
    ...identity(entry),
    ...typeof origin === "string" ? { origin } : {},
    ...isMeta ? { is_meta: true } : {}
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
  const message = record(entry.message) ?? {};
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
  const usage = record(message.usage);
  if (usage) step.metrics = metricsOf(usage);
  for (const block of Array.isArray(message.content) ? message.content : []) {
    const part = record(block);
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
        arguments: record(part.input) ?? {}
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
  const content = record(entry.message)?.content;
  return Array.isArray(content) ? content.flatMap(
    (block) => isRecord(block) && block.type === "tool_result" ? [block] : []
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
        ...entry.toolUseResult === void 0 ? {} : { tool_use_result: entry.toolUseResult }
      }
    }
  };
}
function textParts(content) {
  if (!Array.isArray(content)) return [];
  return content.flatMap(
    (block) => isRecord(block) && block.type === "text" && typeof block.text === "string" ? [{ type: "text", text: block.text }] : []
  );
}
function numberOr(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
function attachmentStep(entry, stepId) {
  const attachment = record(entry.attachment) ?? {};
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
  const attachment = record(entry.attachment) ?? {};
  const origin = record(attachment.origin)?.kind;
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
function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.flatMap(
    (block) => isRecord(block) && block.type === "text" && typeof block.text === "string" ? [block.text] : []
  ).join("\n");
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function record(value) {
  return isRecord(value) ? value : void 0;
}
function errnoCode(error) {
  return isRecord(error) ? error.code : void 0;
}
function stringOr(value) {
  return typeof value === "string" ? value : void 0;
}
function* entries(text, path, diagnostics) {
  const lines = text.split("\n");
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
    return record(value);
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

export {
  SessionReadError,
  ClaudeCodeSession,
  ClaudeCodeSubagent,
  ClaudeCodeAdapter
};
