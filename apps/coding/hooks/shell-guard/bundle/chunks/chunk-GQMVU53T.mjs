// Built from block-git-mutation.ts by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  __commonJS,
  __toESM
} from "./chunk-JFBSJDY3.mjs";

// ../../../../node_modules/sh-syntax/vendors/wasm_exec.cjs
var require_wasm_exec = __commonJS({
  "../../../../node_modules/sh-syntax/vendors/wasm_exec.cjs"() {
    "use strict";
    (() => {
      const enosys = () => {
        const err = new Error("not implemented");
        err.code = "ENOSYS";
        return err;
      };
      if (!globalThis.fs) {
        let outputBuf = "";
        globalThis.fs = {
          constants: { O_WRONLY: -1, O_RDWR: -1, O_CREAT: -1, O_TRUNC: -1, O_APPEND: -1, O_EXCL: -1, O_DIRECTORY: -1 },
          // unused
          writeSync(fd, buf) {
            outputBuf += decoder3.decode(buf);
            const nl = outputBuf.lastIndexOf("\n");
            if (nl != -1) {
              console.log(outputBuf.substring(0, nl));
              outputBuf = outputBuf.substring(nl + 1);
            }
            return buf.length;
          },
          write(fd, buf, offset, length, position, callback) {
            if (offset !== 0 || length !== buf.length || position !== null) {
              callback(enosys());
              return;
            }
            const n = this.writeSync(fd, buf);
            callback(null, n);
          },
          chmod(path, mode, callback) {
            callback(enosys());
          },
          chown(path, uid, gid, callback) {
            callback(enosys());
          },
          close(fd, callback) {
            callback(enosys());
          },
          fchmod(fd, mode, callback) {
            callback(enosys());
          },
          fchown(fd, uid, gid, callback) {
            callback(enosys());
          },
          fstat(fd, callback) {
            callback(enosys());
          },
          fsync(fd, callback) {
            callback(null);
          },
          ftruncate(fd, length, callback) {
            callback(enosys());
          },
          lchown(path, uid, gid, callback) {
            callback(enosys());
          },
          link(path, link, callback) {
            callback(enosys());
          },
          lstat(path, callback) {
            callback(enosys());
          },
          mkdir(path, perm, callback) {
            callback(enosys());
          },
          open(path, flags, mode, callback) {
            callback(enosys());
          },
          read(fd, buffer, offset, length, position, callback) {
            callback(enosys());
          },
          readdir(path, callback) {
            callback(enosys());
          },
          readlink(path, callback) {
            callback(enosys());
          },
          rename(from, to, callback) {
            callback(enosys());
          },
          rmdir(path, callback) {
            callback(enosys());
          },
          stat(path, callback) {
            callback(enosys());
          },
          symlink(path, link, callback) {
            callback(enosys());
          },
          truncate(path, length, callback) {
            callback(enosys());
          },
          unlink(path, callback) {
            callback(enosys());
          },
          utimes(path, atime, mtime, callback) {
            callback(enosys());
          }
        };
      }
      if (!globalThis.process) {
        globalThis.process = {
          getuid() {
            return -1;
          },
          getgid() {
            return -1;
          },
          geteuid() {
            return -1;
          },
          getegid() {
            return -1;
          },
          getgroups() {
            throw enosys();
          },
          pid: -1,
          ppid: -1,
          umask() {
            throw enosys();
          },
          cwd() {
            throw enosys();
          },
          chdir() {
            throw enosys();
          }
        };
      }
      if (!globalThis.path) {
        globalThis.path = {
          resolve(...pathSegments) {
            return pathSegments.join("/");
          }
        };
      }
      if (!globalThis.crypto) {
        throw new Error("globalThis.crypto is not available, polyfill required (crypto.getRandomValues only)");
      }
      if (!globalThis.performance) {
        throw new Error("globalThis.performance is not available, polyfill required (performance.now only)");
      }
      if (!globalThis.TextEncoder) {
        throw new Error("globalThis.TextEncoder is not available, polyfill required");
      }
      if (!globalThis.TextDecoder) {
        throw new Error("globalThis.TextDecoder is not available, polyfill required");
      }
      const encoder3 = new TextEncoder("utf-8");
      const decoder3 = new TextDecoder("utf-8");
      globalThis.Go = class {
        constructor() {
          this.argv = ["js"];
          this.env = {};
          this.exit = (code) => {
            if (code !== 0) {
              console.warn("exit code:", code);
            }
          };
          this._exitPromise = new Promise((resolve) => {
            this._resolveExitPromise = resolve;
          });
          this._pendingEvent = null;
          this._scheduledTimeouts = /* @__PURE__ */ new Map();
          this._nextCallbackTimeoutID = 1;
          const setInt64 = (addr, v) => {
            this.mem.setUint32(addr + 0, v, true);
            this.mem.setUint32(addr + 4, Math.floor(v / 4294967296), true);
          };
          const setInt32 = (addr, v) => {
            this.mem.setUint32(addr + 0, v, true);
          };
          const getInt64 = (addr) => {
            const low = this.mem.getUint32(addr + 0, true);
            const high = this.mem.getInt32(addr + 4, true);
            return low + high * 4294967296;
          };
          const loadValue = (addr) => {
            const f = this.mem.getFloat64(addr, true);
            if (f === 0) {
              return void 0;
            }
            if (!isNaN(f)) {
              return f;
            }
            const id = this.mem.getUint32(addr, true);
            return this._values[id];
          };
          const storeValue = (addr, v) => {
            const nanHead = 2146959360;
            if (typeof v === "number" && v !== 0) {
              if (isNaN(v)) {
                this.mem.setUint32(addr + 4, nanHead, true);
                this.mem.setUint32(addr, 0, true);
                return;
              }
              this.mem.setFloat64(addr, v, true);
              return;
            }
            if (v === void 0) {
              this.mem.setFloat64(addr, 0, true);
              return;
            }
            let id = this._ids.get(v);
            if (id === void 0) {
              id = this._idPool.pop();
              if (id === void 0) {
                id = this._values.length;
              }
              this._values[id] = v;
              this._goRefCounts[id] = 0;
              this._ids.set(v, id);
            }
            this._goRefCounts[id]++;
            let typeFlag = 0;
            switch (typeof v) {
              case "object":
                if (v !== null) {
                  typeFlag = 1;
                }
                break;
              case "string":
                typeFlag = 2;
                break;
              case "symbol":
                typeFlag = 3;
                break;
              case "function":
                typeFlag = 4;
                break;
            }
            this.mem.setUint32(addr + 4, nanHead | typeFlag, true);
            this.mem.setUint32(addr, id, true);
          };
          const loadSlice = (addr) => {
            const array = getInt64(addr + 0);
            const len = getInt64(addr + 8);
            return new Uint8Array(this._inst.exports.mem.buffer, array, len);
          };
          const loadSliceOfValues = (addr) => {
            const array = getInt64(addr + 0);
            const len = getInt64(addr + 8);
            const a = new Array(len);
            for (let i = 0; i < len; i++) {
              a[i] = loadValue(array + i * 8);
            }
            return a;
          };
          const loadString = (addr) => {
            const saddr = getInt64(addr + 0);
            const len = getInt64(addr + 8);
            return decoder3.decode(new DataView(this._inst.exports.mem.buffer, saddr, len));
          };
          const testCallExport = (a, b) => {
            this._inst.exports.testExport0();
            return this._inst.exports.testExport(a, b);
          };
          const timeOrigin = Date.now() - performance.now();
          this.importObject = {
            _gotest: {
              add: (a, b) => a + b,
              callExport: testCallExport
            },
            gojs: {
              // Go's SP does not change as long as no Go code is running. Some operations (e.g. calls, getters and setters)
              // may synchronously trigger a Go event handler. This makes Go code get executed in the middle of the imported
              // function. A goroutine can switch to a new stack if the current stack is too small (see morestack function).
              // This changes the SP, thus we have to update the SP used by the imported function.
              // func wasmExit(code int32)
              "runtime.wasmExit": (sp) => {
                sp >>>= 0;
                const code = this.mem.getInt32(sp + 8, true);
                this.exited = true;
                delete this._inst;
                delete this._values;
                delete this._goRefCounts;
                delete this._ids;
                delete this._idPool;
                this.exit(code);
              },
              // func wasmWrite(fd uintptr, p unsafe.Pointer, n int32)
              "runtime.wasmWrite": (sp) => {
                sp >>>= 0;
                const fd = getInt64(sp + 8);
                const p = getInt64(sp + 16);
                const n = this.mem.getInt32(sp + 24, true);
                fs.writeSync(fd, new Uint8Array(this._inst.exports.mem.buffer, p, n));
              },
              // func resetMemoryDataView()
              "runtime.resetMemoryDataView": (sp) => {
                sp >>>= 0;
                this.mem = new DataView(this._inst.exports.mem.buffer);
              },
              // func nanotime1() int64
              "runtime.nanotime1": (sp) => {
                sp >>>= 0;
                setInt64(sp + 8, (timeOrigin + performance.now()) * 1e6);
              },
              // func walltime() (sec int64, nsec int32)
              "runtime.walltime": (sp) => {
                sp >>>= 0;
                const msec = (/* @__PURE__ */ new Date()).getTime();
                setInt64(sp + 8, msec / 1e3);
                this.mem.setInt32(sp + 16, msec % 1e3 * 1e6, true);
              },
              // func scheduleTimeoutEvent(delay int64) int32
              "runtime.scheduleTimeoutEvent": (sp) => {
                sp >>>= 0;
                const id = this._nextCallbackTimeoutID;
                this._nextCallbackTimeoutID++;
                this._scheduledTimeouts.set(id, setTimeout(
                  () => {
                    this._resume();
                    while (this._scheduledTimeouts.has(id)) {
                      console.warn("scheduleTimeoutEvent: missed timeout event");
                      this._resume();
                    }
                  },
                  getInt64(sp + 8)
                ));
                this.mem.setInt32(sp + 16, id, true);
              },
              // func clearTimeoutEvent(id int32)
              "runtime.clearTimeoutEvent": (sp) => {
                sp >>>= 0;
                const id = this.mem.getInt32(sp + 8, true);
                clearTimeout(this._scheduledTimeouts.get(id));
                this._scheduledTimeouts.delete(id);
              },
              // func getRandomData(r []byte)
              "runtime.getRandomData": (sp) => {
                sp >>>= 0;
                crypto.getRandomValues(loadSlice(sp + 8));
              },
              // func finalizeRef(v ref)
              "syscall/js.finalizeRef": (sp) => {
                sp >>>= 0;
                const id = this.mem.getUint32(sp + 8, true);
                this._goRefCounts[id]--;
                if (this._goRefCounts[id] === 0) {
                  const v = this._values[id];
                  this._values[id] = null;
                  this._ids.delete(v);
                  this._idPool.push(id);
                }
              },
              // func stringVal(value string) ref
              "syscall/js.stringVal": (sp) => {
                sp >>>= 0;
                storeValue(sp + 24, loadString(sp + 8));
              },
              // func valueGet(v ref, p string) ref
              "syscall/js.valueGet": (sp) => {
                sp >>>= 0;
                const result = Reflect.get(loadValue(sp + 8), loadString(sp + 16));
                sp = this._inst.exports.getsp() >>> 0;
                storeValue(sp + 32, result);
              },
              // func valueSet(v ref, p string, x ref)
              "syscall/js.valueSet": (sp) => {
                sp >>>= 0;
                Reflect.set(loadValue(sp + 8), loadString(sp + 16), loadValue(sp + 32));
              },
              // func valueDelete(v ref, p string)
              "syscall/js.valueDelete": (sp) => {
                sp >>>= 0;
                Reflect.deleteProperty(loadValue(sp + 8), loadString(sp + 16));
              },
              // func valueIndex(v ref, i int) ref
              "syscall/js.valueIndex": (sp) => {
                sp >>>= 0;
                storeValue(sp + 24, Reflect.get(loadValue(sp + 8), getInt64(sp + 16)));
              },
              // valueSetIndex(v ref, i int, x ref)
              "syscall/js.valueSetIndex": (sp) => {
                sp >>>= 0;
                Reflect.set(loadValue(sp + 8), getInt64(sp + 16), loadValue(sp + 24));
              },
              // func valueCall(v ref, m string, args []ref) (ref, bool)
              "syscall/js.valueCall": (sp) => {
                sp >>>= 0;
                try {
                  const v = loadValue(sp + 8);
                  const m = Reflect.get(v, loadString(sp + 16));
                  const args = loadSliceOfValues(sp + 32);
                  const result = Reflect.apply(m, v, args);
                  sp = this._inst.exports.getsp() >>> 0;
                  storeValue(sp + 56, result);
                  this.mem.setUint8(sp + 64, 1);
                } catch (err) {
                  sp = this._inst.exports.getsp() >>> 0;
                  storeValue(sp + 56, err);
                  this.mem.setUint8(sp + 64, 0);
                }
              },
              // func valueInvoke(v ref, args []ref) (ref, bool)
              "syscall/js.valueInvoke": (sp) => {
                sp >>>= 0;
                try {
                  const v = loadValue(sp + 8);
                  const args = loadSliceOfValues(sp + 16);
                  const result = Reflect.apply(v, void 0, args);
                  sp = this._inst.exports.getsp() >>> 0;
                  storeValue(sp + 40, result);
                  this.mem.setUint8(sp + 48, 1);
                } catch (err) {
                  sp = this._inst.exports.getsp() >>> 0;
                  storeValue(sp + 40, err);
                  this.mem.setUint8(sp + 48, 0);
                }
              },
              // func valueNew(v ref, args []ref) (ref, bool)
              "syscall/js.valueNew": (sp) => {
                sp >>>= 0;
                try {
                  const v = loadValue(sp + 8);
                  const args = loadSliceOfValues(sp + 16);
                  const result = Reflect.construct(v, args);
                  sp = this._inst.exports.getsp() >>> 0;
                  storeValue(sp + 40, result);
                  this.mem.setUint8(sp + 48, 1);
                } catch (err) {
                  sp = this._inst.exports.getsp() >>> 0;
                  storeValue(sp + 40, err);
                  this.mem.setUint8(sp + 48, 0);
                }
              },
              // func valueLength(v ref) int
              "syscall/js.valueLength": (sp) => {
                sp >>>= 0;
                setInt64(sp + 16, parseInt(loadValue(sp + 8).length));
              },
              // valuePrepareString(v ref) (ref, int)
              "syscall/js.valuePrepareString": (sp) => {
                sp >>>= 0;
                const str = encoder3.encode(String(loadValue(sp + 8)));
                storeValue(sp + 16, str);
                setInt64(sp + 24, str.length);
              },
              // valueLoadString(v ref, b []byte)
              "syscall/js.valueLoadString": (sp) => {
                sp >>>= 0;
                const str = loadValue(sp + 8);
                loadSlice(sp + 16).set(str);
              },
              // func valueInstanceOf(v ref, t ref) bool
              "syscall/js.valueInstanceOf": (sp) => {
                sp >>>= 0;
                this.mem.setUint8(sp + 24, loadValue(sp + 8) instanceof loadValue(sp + 16) ? 1 : 0);
              },
              // func copyBytesToGo(dst []byte, src ref) (int, bool)
              "syscall/js.copyBytesToGo": (sp) => {
                sp >>>= 0;
                const dst = loadSlice(sp + 8);
                const src = loadValue(sp + 32);
                if (!(src instanceof Uint8Array || src instanceof Uint8ClampedArray)) {
                  this.mem.setUint8(sp + 48, 0);
                  return;
                }
                const toCopy = src.subarray(0, dst.length);
                dst.set(toCopy);
                setInt64(sp + 40, toCopy.length);
                this.mem.setUint8(sp + 48, 1);
              },
              // func copyBytesToJS(dst ref, src []byte) (int, bool)
              "syscall/js.copyBytesToJS": (sp) => {
                sp >>>= 0;
                const dst = loadValue(sp + 8);
                const src = loadSlice(sp + 16);
                if (!(dst instanceof Uint8Array || dst instanceof Uint8ClampedArray)) {
                  this.mem.setUint8(sp + 48, 0);
                  return;
                }
                const toCopy = src.subarray(0, dst.length);
                dst.set(toCopy);
                setInt64(sp + 40, toCopy.length);
                this.mem.setUint8(sp + 48, 1);
              },
              "debug": (value) => {
                console.log(value);
              }
            }
          };
        }
        async run(instance) {
          if (!(instance instanceof WebAssembly.Instance)) {
            throw new Error("Go.run: WebAssembly.Instance expected");
          }
          this._inst = instance;
          this.mem = new DataView(this._inst.exports.mem.buffer);
          this._values = [
            // JS values that Go currently has references to, indexed by reference id
            NaN,
            0,
            null,
            true,
            false,
            globalThis,
            this
          ];
          this._goRefCounts = new Array(this._values.length).fill(Infinity);
          this._ids = /* @__PURE__ */ new Map([
            // mapping from JS values to reference ids
            [0, 1],
            [null, 2],
            [true, 3],
            [false, 4],
            [globalThis, 5],
            [this, 6]
          ]);
          this._idPool = [];
          this.exited = false;
          let offset = 4096;
          const strPtr = (str) => {
            const ptr = offset;
            const bytes = encoder3.encode(str + "\0");
            new Uint8Array(this.mem.buffer, offset, bytes.length).set(bytes);
            offset += bytes.length;
            if (offset % 8 !== 0) {
              offset += 8 - offset % 8;
            }
            return ptr;
          };
          const argc = this.argv.length;
          const argvPtrs = [];
          this.argv.forEach((arg) => {
            argvPtrs.push(strPtr(arg));
          });
          argvPtrs.push(0);
          const keys = Object.keys(this.env).sort();
          keys.forEach((key) => {
            argvPtrs.push(strPtr(`${key}=${this.env[key]}`));
          });
          argvPtrs.push(0);
          const argv = offset;
          argvPtrs.forEach((ptr) => {
            this.mem.setUint32(offset, ptr, true);
            this.mem.setUint32(offset + 4, 0, true);
            offset += 8;
          });
          const wasmMinDataAddr = 4096 + 8192;
          if (offset >= wasmMinDataAddr) {
            throw new Error("total length of command line and environment variables exceeds limit");
          }
          this._inst.exports.run(argc, argv);
          if (this.exited) {
            this._resolveExitPromise();
          }
          await this._exitPromise;
        }
        _resume() {
          if (this.exited) {
            throw new Error("Go program has already exited");
          }
          this._inst.exports.resume();
          if (this.exited) {
            this._resolveExitPromise();
          }
        }
        _makeFuncWrapper(id) {
          const go = this;
          return function() {
            const event = { id, this: this, args: arguments };
            go._pendingEvent = event;
            go._resume();
            return event.result;
          };
        }
      };
    })();
  }
});

// ../../../../node_modules/sh-syntax/lib/shim.js
import { randomFillSync } from "node:crypto";
import _fs from "node:fs";
import { performance as performance2 } from "node:perf_hooks";
globalThis.fs ??= _fs;
globalThis.crypto ??= {
  // @ts-expect-error -- incompatible types
  getRandomValues: randomFillSync
};
globalThis.performance ??= performance2;

// bundle:sh-syntax/sync
var import_wasm_exec = __toESM(require_wasm_exec());

// ../../../../node_modules/sh-syntax/lib/ast.js
function walk(value, enterOrVisitors) {
  const isEnter = typeof enterOrVisitors === "function";
  const enter = isEnter ? enterOrVisitors : enterOrVisitors.enter;
  const exit = isEnter ? null : enterOrVisitors.exit;
  const visitEntries = (container, parent) => {
    for (const [key, entry] of Object.entries(container)) {
      if (visit(entry, parent, key, null)) {
        return true;
      }
    }
    return false;
  };
  const visit = (child, parent, prop, index) => {
    if (Array.isArray(child)) {
      let i = 0;
      for (const item of child) {
        if (visit(item, parent, prop, i)) {
          return true;
        }
        i += 1;
      }
      return false;
    }
    if (child == null || typeof child !== "object") {
      return false;
    }
    if (typeof child.type !== "string") {
      return visitEntries(child, parent);
    }
    const node = child;
    if (enter?.(node, parent, prop, index) !== false && visitEntries(node, node)) {
      return true;
    }
    return exit?.(node, parent, prop, index) === false;
  };
  visit(value, null, null, null);
}
var isIncomplete = (error) => Boolean(error?.incomplete);

// ../../../../node_modules/sh-syntax/lib/source.js
var MAX_CODE_POINT_BYTES = 4;
var ONE_BYTE_LEAD_MAX = 127;
var TWO_BYTE_LEAD_MAX = 223;
var THREE_BYTE_LEAD_MAX = 239;
var createSourceIndex = (text) => {
  const end = text.length;
  const bytes = new TextEncoder().encode(text);
  if (bytes.length === end) {
    return (byteOffset) => Math.min(Math.max(byteOffset, 0), end);
  }
  const map = new Uint32Array(bytes.length + 1);
  let codeUnit = 0;
  for (let i = 0; i < bytes.length; ) {
    const lead = bytes[i];
    if (lead <= ONE_BYTE_LEAD_MAX) {
      map[i] = codeUnit;
      codeUnit += 1;
      i += 1;
      continue;
    }
    let byteLength = MAX_CODE_POINT_BYTES;
    if (lead <= TWO_BYTE_LEAD_MAX) {
      byteLength = 2;
    } else if (lead <= THREE_BYTE_LEAD_MAX) {
      byteLength = 3;
    }
    map.fill(codeUnit, i, i + byteLength);
    codeUnit += byteLength >> 1;
    i += byteLength;
  }
  map[bytes.length] = codeUnit;
  return (byteOffset) => {
    if (byteOffset <= 0) {
      return 0;
    }
    return map[byteOffset] ?? end;
  };
};

// ../../../../node_modules/sh-syntax/lib/operators.js
var BinAritOperator = {
  Add: 81,
  AddAssgn: 49,
  And: 10,
  AndArit: 11,
  AndAssgn: 54,
  AndBoolAssgn: 59,
  Assgn: 87,
  Comma: 98,
  Eql: 45,
  Geq: 48,
  Gtr: 63,
  Leq: 47,
  Lss: 65,
  Mul: 43,
  MulAssgn: 51,
  Neq: 46,
  Or: 13,
  OrArit: 12,
  OrAssgn: 55,
  OrBoolAssgn: 60,
  Pow: 44,
  PowAssgn: 62,
  Quo: 101,
  QuoAssgn: 52,
  Rem: 89,
  RemAssgn: 53,
  Shl: 71,
  ShlAssgn: 57,
  Shr: 64,
  ShrAssgn: 58,
  Sub: 83,
  SubAssgn: 50,
  TernColon: 104,
  TernQuest: 85,
  Xor: 96,
  XorAssgn: 56,
  XorBool: 97,
  XorBoolAssgn: 61
};
var BinCmdOperator = {
  AndStmt: 11,
  OrStmt: 12,
  Pipe: 13,
  PipeAll: 14
};
var BinTestOperator = {
  AndTest: 11,
  OrTest: 12,
  TsAfter: 63,
  TsBefore: 65,
  TsDevIno: 132,
  TsEql: 133,
  TsGeq: 136,
  TsGtr: 138,
  TsLeq: 135,
  TsLss: 137,
  TsMatch: 45,
  TsMatchShort: 87,
  TsNeq: 134,
  TsNewer: 130,
  TsNoMatch: 46,
  TsOlder: 131,
  TsReMatch: 129
};
var CaseOperator = {
  Break: 35,
  Fallthrough: 36,
  Resume: 37,
  ResumeKorn: 38
};
var GlobOperator = {
  GlobExcept: 143,
  GlobOne: 142,
  GlobOneOrMore: 141,
  GlobZeroOrMore: 140,
  GlobZeroOrOne: 139
};
var ParExpOperator = {
  AlternateUnset: 81,
  AlternateUnsetOrNull: 82,
  ArrayExclude: 94,
  ArrayIntersect: 95,
  AssignUnset: 87,
  AssignUnsetOrNull: 88,
  DefaultUnset: 83,
  DefaultUnsetOrNull: 84,
  ErrorUnset: 85,
  ErrorUnsetOrNull: 86,
  LowerAll: 99,
  LowerFirst: 98,
  MatchEmpty: 93,
  OtherParamOps: 100,
  RemLargePrefix: 92,
  RemLargeSuffix: 90,
  RemSmallPrefix: 91,
  RemSmallSuffix: 89,
  UpperAll: 97,
  UpperFirst: 96
};
var ParNamesOperator = {
  NamesPrefix: 43,
  NamesPrefixWords: 100,
  None: 0
};
var ProcOperator = {
  CmdIn: 78,
  CmdInTemp: 79,
  CmdOut: 80
};
var RedirOperator = {
  AppAll: 76,
  AppAllClob: 77,
  AppClob: 70,
  AppOut: 64,
  ClbOut: 69,
  DashHdoc: 72,
  DplIn: 67,
  DplOut: 68,
  Hdoc: 71,
  RdrAll: 74,
  RdrAllClob: 75,
  RdrClob: 69,
  RdrIn: 65,
  RdrInOut: 66,
  RdrOut: 63,
  WordHdoc: 73
};
var UnAritOperator = {
  BitNegation: 40,
  Dec: 42,
  Inc: 41,
  Minus: 83,
  Not: 39,
  Plus: 81
};
var UnTestOperator = {
  TsBlckSp: 109,
  TsCharSp: 108,
  TsDirect: 107,
  TsEmpStr: 124,
  TsExec: 121,
  TsExists: 105,
  TsFdTerm: 123,
  TsGIDSet: 114,
  TsGrpOwn: 116,
  TsModif: 118,
  TsNempStr: 125,
  TsNmPipe: 110,
  TsNoEmpty: 122,
  TsNot: 39,
  TsOptSet: 126,
  TsParen: 27,
  TsRead: 119,
  TsRefVar: 128,
  TsRegFile: 106,
  TsSmbLink: 112,
  TsSocket: 111,
  TsSticky: 113,
  TsUIDSet: 115,
  TsUsrOwn: 117,
  TsVarSet: 127,
  TsWrite: 120
};

// ../../../../node_modules/sh-syntax/lib/types.js
var LangVariant = {
  /**
   * LangBash corresponds to the GNU Bash language, as described in its manual at
   * https://www.gnu.org/software/bash/manual/bash.html.
   *
   * We currently follow Bash version 5.2.
   *
   * Its string representation is "bash".
   *
   * Note: as of mvdan/sh v3.13, {@link LangVariant} values are bit flags (`1 << iota`) rather than
   * a sequential enum, so every value changed from the previous release.
   */
  LangBash: 1,
  /**
   * LangPOSIX corresponds to the POSIX Shell language, as described at
   * https://pubs.opengroup.org/onlinepubs/9699919799/utilities/V3_chap02.html.
   *
   * Its string representation is "posix" or "sh".
   */
  LangPOSIX: 1 << 1,
  /**
   * LangMirBSDKorn corresponds to the MirBSD Korn Shell, also known as mksh, as described at
   * https://www.mirbsd.org/htman/i386/man1/mksh.htm. Note that it shares some features with Bash,
   * due to the shared ancestry that is ksh.
   *
   * We currently follow mksh version 59.
   *
   * Its string representation is "mksh".
   */
  LangMirBSDKorn: 1 << 2,
  /**
   * LangBats corresponds to the Bash Automated Testing System language, as described at
   * https://github.com/bats-core/bats-core. Note that it's just a small extension of the Bash
   * language.
   *
   * Its string representation is "bats".
   */
  LangBats: 1 << 3,
  /**
   * LangZsh corresponds to the Z shell, as described at https://www.zsh.org/.
   *
   * Note that its support in mvdan/sh is experimental and incomplete for now; see
   * https://github.com/mvdan/sh/issues/120. We currently follow Zsh version 5.9. Added in mvdan/sh
   * v3.13.0.
   *
   * Its string representation is "zsh".
   */
  LangZsh: 1 << 4,
  /**
   * LangAuto corresponds to automatic language detection, commonly used by end-user applications
   * like shfmt, which can guess a file's language variant given its filename or shebang.
   *
   * At this time, [Variant] does not support LangAuto.
   */
  LangAuto: 1 << 5
};

// ../../../../node_modules/sh-syntax/lib/common.js
var ErrorCode = {
  Parse: "SH_SYNTAX_PARSE",
  Language: "SH_SYNTAX_LANGUAGE",
  Input: "SH_SYNTAX_INPUT",
  Print: "SH_SYNTAX_PRINT",
  SplitBraces: "SH_SYNTAX_SPLIT_BRACES"
};
var ShSyntaxError = class extends SyntaxError {
  constructor(code, message) {
    super(message);
    this.name = "ShSyntaxError";
    this.code = code;
  }
};
var ParseError = class extends ShSyntaxError {
  constructor({ filename, incomplete, text, pos }) {
    super(ErrorCode.Parse, text);
    this.name = "ParseError";
    this.filename = filename;
    this.incomplete = incomplete;
    this.text = text;
    this.pos = pos;
  }
};
var InputError = class extends TypeError {
  constructor() {
    super(...arguments);
    this.code = ErrorCode.Input;
    this.name = "InputError";
  }
};

// ../../../../node_modules/sh-syntax/lib/wire-schema.js
var WIRE_TYPES = {
  ArithmCmd: 1,
  ArithmExp: 2,
  ArrayElem: 3,
  ArrayExpr: 4,
  Assign: 5,
  BinaryArithm: 6,
  BinaryCmd: 7,
  BinaryTest: 8,
  Block: 9,
  BraceExp: 10,
  CStyleLoop: 11,
  CallArithm: 12,
  CallExpr: 13,
  CaseClause: 14,
  CaseItem: 15,
  CmdSubst: 16,
  Comment: 17,
  CoprocClause: 18,
  DblQuoted: 19,
  DeclClause: 20,
  ExtGlob: 21,
  File: 22,
  FlagsArithm: 23,
  ForClause: 24,
  FuncDecl: 25,
  IfClause: 26,
  LetClause: 27,
  Lit: 28,
  ParamExp: 29,
  ParenArithm: 30,
  ParenTest: 31,
  ProcSubst: 32,
  Redirect: 33,
  RepeatClause: 34,
  SglQuoted: 35,
  Stmt: 36,
  Subshell: 37,
  TestClause: 38,
  TestDecl: 39,
  TimeClause: 40,
  TryClause: 41,
  UnaryArithm: 42,
  UnaryTest: 43,
  WhileClause: 44,
  Word: 45,
  WordIter: 46
};
var WIRE_SCHEMA = {
  File: {
    node: true,
    fields: [
      ["name", { k: "string" }],
      ["stmts", { k: "slice", e: { k: "ref", t: "Stmt", n: true } }],
      ["lastComments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }]
    ]
  },
  Comment: {
    node: true,
    fields: [
      ["hash", { k: "pos" }],
      ["text", { k: "string" }]
    ]
  },
  Stmt: {
    node: true,
    fields: [
      ["comments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }],
      ["cmd", { k: "iface", t: "Command" }],
      ["position", { k: "pos" }],
      ["semicolon", { k: "pos" }],
      ["negated", { k: "bool" }],
      ["background", { k: "bool" }],
      ["coprocess", { k: "bool" }],
      ["disown", { k: "bool" }],
      ["redirs", { k: "slice", e: { k: "ref", t: "Redirect", n: true } }]
    ]
  },
  Assign: {
    node: true,
    fields: [
      ["append", { k: "bool" }],
      ["naked", { k: "bool" }],
      ["name", { k: "ref", t: "Lit", n: true }],
      ["index", { k: "iface", t: "ArithmExpr" }],
      ["value", { k: "ref", t: "Word", n: true }],
      ["array", { k: "ref", t: "ArrayExpr", n: true }]
    ]
  },
  Redirect: {
    node: true,
    fields: [
      ["opPos", { k: "pos" }],
      ["closePos", { k: "pos" }],
      ["op", { k: "uint" }],
      ["n", { k: "ref", t: "Lit", n: true }],
      ["word", { k: "ref", t: "Word", n: true }],
      ["hdoc", { k: "ref", t: "Word", n: true }]
    ]
  },
  CallExpr: {
    node: true,
    fields: [
      ["assigns", { k: "slice", e: { k: "ref", t: "Assign", n: true } }],
      ["args", { k: "slice", e: { k: "ref", t: "Word", n: true } }]
    ]
  },
  Subshell: {
    node: true,
    fields: [
      ["lparen", { k: "pos" }],
      ["rparen", { k: "pos" }],
      ["stmts", { k: "slice", e: { k: "ref", t: "Stmt", n: true } }],
      ["lastComments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }]
    ]
  },
  Block: {
    node: true,
    fields: [
      ["lbrace", { k: "pos" }],
      ["rbrace", { k: "pos" }],
      ["stmts", { k: "slice", e: { k: "ref", t: "Stmt", n: true } }],
      ["lastComments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }]
    ]
  },
  TryClause: {
    node: true,
    fields: [
      ["try", { k: "ref", t: "Block", n: true }],
      ["alwaysPos", { k: "pos" }],
      ["always", { k: "ref", t: "Block", n: true }]
    ]
  },
  IfClause: {
    node: true,
    fields: [
      ["position", { k: "pos" }],
      ["thenPos", { k: "pos" }],
      ["fiPos", { k: "pos" }],
      ["cond", { k: "slice", e: { k: "ref", t: "Stmt", n: true } }],
      ["condComments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }],
      ["then", { k: "slice", e: { k: "ref", t: "Stmt", n: true } }],
      ["thenComments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }],
      ["else", { k: "ref", t: "IfClause", n: true }],
      ["lastComments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }]
    ]
  },
  WhileClause: {
    node: true,
    fields: [
      ["whilePos", { k: "pos" }],
      ["doPos", { k: "pos" }],
      ["donePos", { k: "pos" }],
      ["until", { k: "bool" }],
      ["cond", { k: "slice", e: { k: "ref", t: "Stmt", n: true } }],
      ["condComments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }],
      ["do", { k: "slice", e: { k: "ref", t: "Stmt", n: true } }],
      ["doComments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }]
    ]
  },
  ForClause: {
    node: true,
    fields: [
      ["forPos", { k: "pos" }],
      ["doPos", { k: "pos" }],
      ["donePos", { k: "pos" }],
      ["select", { k: "bool" }],
      ["braces", { k: "bool" }],
      ["loop", { k: "iface", t: "Loop" }],
      ["do", { k: "slice", e: { k: "ref", t: "Stmt", n: true } }],
      ["doComments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }]
    ]
  },
  RepeatClause: {
    node: true,
    fields: [
      ["repeatPos", { k: "pos" }],
      ["doPos", { k: "pos" }],
      ["donePos", { k: "pos" }],
      ["braces", { k: "bool" }],
      ["count", { k: "ref", t: "Word", n: true }],
      ["do", { k: "slice", e: { k: "ref", t: "Stmt", n: true } }],
      ["doComments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }]
    ]
  },
  WordIter: {
    node: true,
    fields: [
      ["name", { k: "ref", t: "Lit", n: true }],
      ["names", { k: "slice", e: { k: "ref", t: "Lit", n: true } }],
      ["inPos", { k: "pos" }],
      ["items", { k: "slice", e: { k: "ref", t: "Word", n: true } }]
    ]
  },
  CStyleLoop: {
    node: true,
    fields: [
      ["lparen", { k: "pos" }],
      ["rparen", { k: "pos" }],
      ["init", { k: "iface", t: "ArithmExpr" }],
      ["cond", { k: "iface", t: "ArithmExpr" }],
      ["post", { k: "iface", t: "ArithmExpr" }]
    ]
  },
  BinaryCmd: {
    node: true,
    fields: [
      ["opPos", { k: "pos" }],
      ["op", { k: "uint" }],
      ["x", { k: "ref", t: "Stmt", n: true }],
      ["y", { k: "ref", t: "Stmt", n: true }]
    ]
  },
  FuncDecl: {
    node: true,
    fields: [
      ["position", { k: "pos" }],
      ["rsrvWord", { k: "bool" }],
      ["parens", { k: "bool" }],
      ["name", { k: "ref", t: "Lit", n: true }],
      ["names", { k: "slice", e: { k: "ref", t: "Lit", n: true } }],
      ["body", { k: "ref", t: "Stmt", n: true }],
      ["args", { k: "slice", e: { k: "ref", t: "Word", n: true } }]
    ]
  },
  Word: { node: true, fields: [["parts", { k: "slice", e: { k: "iface", t: "WordPart" } }]] },
  Lit: {
    node: true,
    fields: [
      ["valuePos", { k: "pos" }],
      ["valueEnd", { k: "pos" }],
      ["value", { k: "string" }]
    ]
  },
  SglQuoted: {
    node: true,
    fields: [
      ["left", { k: "pos" }],
      ["right", { k: "pos" }],
      ["dollar", { k: "bool" }],
      ["value", { k: "string" }]
    ]
  },
  DblQuoted: {
    node: true,
    fields: [
      ["left", { k: "pos" }],
      ["right", { k: "pos" }],
      ["dollar", { k: "bool" }],
      ["parts", { k: "slice", e: { k: "iface", t: "WordPart" } }]
    ]
  },
  CmdSubst: {
    node: true,
    fields: [
      ["left", { k: "pos" }],
      ["right", { k: "pos" }],
      ["stmts", { k: "slice", e: { k: "ref", t: "Stmt", n: true } }],
      ["lastComments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }],
      ["backquotes", { k: "bool" }],
      ["tempFile", { k: "bool" }],
      ["replyVar", { k: "bool" }]
    ]
  },
  ParamExp: {
    node: true,
    fields: [
      ["dollar", { k: "pos" }],
      ["rbrace", { k: "pos" }],
      ["short", { k: "bool" }],
      ["flags", { k: "ref", t: "Lit", n: true }],
      ["excl", { k: "bool" }],
      ["length", { k: "bool" }],
      ["width", { k: "bool" }],
      ["isSet", { k: "bool" }],
      ["split", { k: "uint" }],
      ["globSubst", { k: "uint" }],
      ["rcExpand", { k: "uint" }],
      ["param", { k: "ref", t: "Lit", n: true }],
      ["nestedParam", { k: "iface", t: "WordPart" }],
      ["index", { k: "iface", t: "ArithmExpr" }],
      ["subscripts", { k: "slice", e: { k: "iface", t: "ArithmExpr" } }],
      ["modifiers", { k: "slice", e: { k: "ref", t: "Lit", n: true } }],
      ["slice", { k: "ref", t: "Slice", n: true }],
      ["repl", { k: "ref", t: "Replace", n: true }],
      ["names", { k: "uint" }],
      ["exp", { k: "ref", t: "Expansion", n: true }]
    ]
  },
  Slice: {
    node: false,
    fields: [
      ["offset", { k: "iface", t: "ArithmExpr" }],
      ["length", { k: "iface", t: "ArithmExpr" }]
    ]
  },
  Replace: {
    node: false,
    fields: [
      ["all", { k: "bool" }],
      ["orig", { k: "ref", t: "Word", n: true }],
      ["with", { k: "ref", t: "Word", n: true }]
    ]
  },
  Expansion: {
    node: false,
    fields: [
      ["op", { k: "uint" }],
      ["word", { k: "ref", t: "Word", n: true }]
    ]
  },
  ArithmExp: {
    node: true,
    fields: [
      ["left", { k: "pos" }],
      ["right", { k: "pos" }],
      ["bracket", { k: "bool" }],
      ["unsigned", { k: "bool" }],
      ["x", { k: "iface", t: "ArithmExpr" }]
    ]
  },
  ArithmCmd: {
    node: true,
    fields: [
      ["left", { k: "pos" }],
      ["right", { k: "pos" }],
      ["unsigned", { k: "bool" }],
      ["x", { k: "iface", t: "ArithmExpr" }]
    ]
  },
  BinaryArithm: {
    node: true,
    fields: [
      ["opPos", { k: "pos" }],
      ["op", { k: "uint" }],
      ["x", { k: "iface", t: "ArithmExpr" }],
      ["y", { k: "iface", t: "ArithmExpr" }]
    ]
  },
  UnaryArithm: {
    node: true,
    fields: [
      ["opPos", { k: "pos" }],
      ["op", { k: "uint" }],
      ["post", { k: "bool" }],
      ["x", { k: "iface", t: "ArithmExpr" }]
    ]
  },
  ParenArithm: {
    node: true,
    fields: [
      ["lparen", { k: "pos" }],
      ["rparen", { k: "pos" }],
      ["x", { k: "iface", t: "ArithmExpr" }]
    ]
  },
  FlagsArithm: {
    node: true,
    fields: [
      ["flags", { k: "ref", t: "Lit", n: true }],
      ["x", { k: "iface", t: "ArithmExpr" }]
    ]
  },
  CallArithm: {
    node: true,
    fields: [
      ["name", { k: "ref", t: "Lit", n: true }],
      ["lparen", { k: "pos" }],
      ["rparen", { k: "pos" }],
      ["args", { k: "slice", e: { k: "iface", t: "ArithmExpr" } }]
    ]
  },
  CaseClause: {
    node: true,
    fields: [
      ["case", { k: "pos" }],
      ["in", { k: "pos" }],
      ["esac", { k: "pos" }],
      ["braces", { k: "bool" }],
      ["word", { k: "ref", t: "Word", n: true }],
      ["items", { k: "slice", e: { k: "ref", t: "CaseItem", n: true } }],
      ["lastComments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }]
    ]
  },
  CaseItem: {
    node: true,
    fields: [
      ["op", { k: "uint" }],
      ["opPos", { k: "pos" }],
      ["comments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }],
      ["patterns", { k: "slice", e: { k: "ref", t: "Word", n: true } }],
      ["stmts", { k: "slice", e: { k: "ref", t: "Stmt", n: true } }],
      ["lastComments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }]
    ]
  },
  TestClause: {
    node: true,
    fields: [
      ["left", { k: "pos" }],
      ["right", { k: "pos" }],
      ["x", { k: "iface", t: "TestExpr" }]
    ]
  },
  BinaryTest: {
    node: true,
    fields: [
      ["opPos", { k: "pos" }],
      ["op", { k: "uint" }],
      ["x", { k: "iface", t: "TestExpr" }],
      ["y", { k: "iface", t: "TestExpr" }]
    ]
  },
  UnaryTest: {
    node: true,
    fields: [
      ["opPos", { k: "pos" }],
      ["op", { k: "uint" }],
      ["x", { k: "iface", t: "TestExpr" }]
    ]
  },
  ParenTest: {
    node: true,
    fields: [
      ["lparen", { k: "pos" }],
      ["rparen", { k: "pos" }],
      ["x", { k: "iface", t: "TestExpr" }]
    ]
  },
  DeclClause: {
    node: true,
    fields: [
      ["variant", { k: "ref", t: "Lit", n: true }],
      ["args", { k: "slice", e: { k: "ref", t: "Assign", n: true } }],
      ["assigns", { k: "slice", e: { k: "ref", t: "Assign", n: true } }]
    ]
  },
  ArrayExpr: {
    node: true,
    fields: [
      ["lparen", { k: "pos" }],
      ["rparen", { k: "pos" }],
      ["elems", { k: "slice", e: { k: "ref", t: "ArrayElem", n: true } }],
      ["lastComments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }]
    ]
  },
  ArrayElem: {
    node: true,
    fields: [
      ["index", { k: "iface", t: "ArithmExpr" }],
      ["value", { k: "ref", t: "Word", n: true }],
      ["comments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }]
    ]
  },
  ExtGlob: {
    node: true,
    fields: [
      ["opPos", { k: "pos" }],
      ["op", { k: "uint" }],
      ["pattern", { k: "ref", t: "Lit", n: true }]
    ]
  },
  ProcSubst: {
    node: true,
    fields: [
      ["opPos", { k: "pos" }],
      ["rparen", { k: "pos" }],
      ["op", { k: "uint" }],
      ["stmts", { k: "slice", e: { k: "ref", t: "Stmt", n: true } }],
      ["lastComments", { k: "slice", e: { k: "ref", t: "Comment", n: false } }]
    ]
  },
  TimeClause: {
    node: true,
    fields: [
      ["time", { k: "pos" }],
      ["posixFormat", { k: "bool" }],
      ["stmt", { k: "ref", t: "Stmt", n: true }]
    ]
  },
  CoprocClause: {
    node: true,
    fields: [
      ["coproc", { k: "pos" }],
      ["name", { k: "ref", t: "Word", n: true }],
      ["stmt", { k: "ref", t: "Stmt", n: true }]
    ]
  },
  LetClause: {
    node: true,
    fields: [
      ["let", { k: "pos" }],
      ["exprs", { k: "slice", e: { k: "iface", t: "ArithmExpr" } }]
    ]
  },
  BraceExp: {
    node: true,
    fields: [
      ["lbrace", { k: "pos" }],
      ["rbrace", { k: "pos" }],
      ["sequence", { k: "bool" }],
      ["elems", { k: "slice", e: { k: "ref", t: "Word", n: true } }]
    ]
  },
  TestDecl: {
    node: true,
    fields: [
      ["position", { k: "pos" }],
      ["description", { k: "ref", t: "Word", n: true }],
      ["body", { k: "ref", t: "Stmt", n: true }]
    ]
  }
};

// ../../../../node_modules/sh-syntax/lib/wire.js
var VARINT_BASE = 128;
var VARINT_MASK = 127;
var MAX_VARINT_BYTES = 8;
var encoder = new TextEncoder();
var decoder = new TextDecoder("utf-8", { ignoreBOM: true });
var NODE_TYPES = new Map(Object.entries(WIRE_TYPES).map(([name, id]) => [id, name]));
var Writer = class {
  constructor() {
    this.bytes = new Uint8Array(1024);
    this.offset = 0;
  }
  ensure(size) {
    if (this.offset + size <= this.bytes.length) {
      return;
    }
    let length = this.bytes.length;
    while (length < this.offset + size) {
      length *= 2;
    }
    const next = new Uint8Array(length);
    next.set(this.bytes);
    this.bytes = next;
  }
  byte(value) {
    this.ensure(1);
    this.bytes[this.offset++] = value;
  }
  uint(value) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new InputError("wire integers must be non-negative safe integers");
    }
    while (value >= VARINT_BASE) {
      this.byte(value & VARINT_MASK | VARINT_BASE);
      value = Math.floor(value / VARINT_BASE);
    }
    this.byte(value);
  }
  string(value) {
    const bytes = encoder.encode(value);
    this.uint(bytes.byteLength);
    this.ensure(bytes.byteLength);
    this.bytes.set(bytes, this.offset);
    this.offset += bytes.byteLength;
  }
  finish() {
    return this.bytes.slice(0, this.offset);
  }
};
var Reader = class {
  constructor(bytes) {
    this.position = 0;
    this.bytes = bytes;
  }
  get offset() {
    return this.position;
  }
  get length() {
    return this.bytes.length;
  }
  byte() {
    if (this.position >= this.bytes.length) {
      throw new Error("truncated wire payload");
    }
    return this.bytes[this.position++];
  }
  uint() {
    let value = 0;
    let shift = 1;
    for (let index = 0; index < MAX_VARINT_BYTES; index++) {
      const byte = this.byte();
      value += (byte & VARINT_MASK) * shift;
      if (!Number.isSafeInteger(value)) {
        throw new TypeError("wire integer overflow");
      }
      if (byte < VARINT_BASE) {
        return value;
      }
      shift *= VARINT_BASE;
    }
    throw new Error("invalid wire integer");
  }
  string() {
    const length = this.uint();
    if (length > this.bytes.length - this.position) {
      throw new Error("truncated wire string");
    }
    const value = decoder.decode(this.bytes.subarray(this.position, this.position + length));
    this.position += length;
    return value;
  }
  count() {
    const count = this.uint();
    if (count > this.bytes.length - this.position) {
      throw new Error("wire count exceeds payload");
    }
    return count;
  }
};
var writeNode = (writer, node, typeName) => {
  const schema = WIRE_SCHEMA[typeName];
  if (node == null || typeof node !== "object" || !schema?.node) {
    throw new InputError(`wire expects a ${typeName} node`);
  }
  const value = node;
  if (value.type !== typeName) {
    throw new InputError(`wire expected ${typeName}, got ${String(value.type)}`);
  }
  writer.uint(Number(value.start ?? 0));
  writer.uint(Number(value.end ?? 0));
  for (const [name, field] of schema.fields) {
    writeField(writer, value[name], field);
  }
};
var writeTyped = (writer, value, typeName) => {
  if (WIRE_SCHEMA[typeName]?.node) {
    writeNode(writer, value, typeName);
  } else {
    if (value == null || typeof value !== "object") {
      throw new InputError(`wire expects a ${typeName} record`);
    }
    const record = value;
    const fields = WIRE_SCHEMA[typeName].fields;
    for (const [name, field] of fields) {
      writeField(writer, record[name], field);
    }
  }
};
var writeField = (writer, value, field) => {
  switch (field.k) {
    case "string": {
      writer.string(typeof value === "string" ? value : "");
      break;
    }
    case "bool": {
      writer.byte(value ? 1 : 0);
      break;
    }
    case "uint": {
      writer.uint(Number(value ?? 0));
      break;
    }
    case "pos": {
      const position = value ?? {};
      writer.uint(Number(position.offset ?? 0));
      writer.uint(Number(position.line ?? 0));
      writer.uint(Number(position.column ?? 0));
      writer.byte(position.recovered ? 1 : 0);
      break;
    }
    case "ref": {
      if (field.n) {
        if (value == null) {
          writer.byte(0);
          return;
        }
        writer.byte(1);
      }
      writeTyped(writer, value, field.t);
      break;
    }
    case "iface": {
      if (value == null) {
        writer.uint(0);
        return;
      }
      const node = value;
      const id = WIRE_TYPES[node.type];
      if (!id) {
        throw new InputError(`unknown wire node type: ${String(node.type)}`);
      }
      writer.uint(id);
      writeNode(writer, value, node.type);
      break;
    }
    case "slice": {
      const items = Array.isArray(value) ? value : [];
      writer.uint(items.length);
      for (const item of items) {
        writeField(writer, item, field.e);
      }
      break;
    }
  }
};
var readNode = (reader, typeName) => {
  const schema = WIRE_SCHEMA[typeName];
  const node = {
    type: typeName,
    start: reader.uint(),
    end: reader.uint()
  };
  for (const [name, field] of schema.fields) {
    node[name] = readField(reader, field);
  }
  return node;
};
var readTyped = (reader, typeName) => {
  if (WIRE_SCHEMA[typeName]?.node) {
    return readNode(reader, typeName);
  }
  const record = {};
  const fields = WIRE_SCHEMA[typeName].fields;
  for (const [name, field] of fields) {
    record[name] = readField(reader, field);
  }
  return record;
};
var readField = (reader, field) => {
  switch (field.k) {
    case "string":
      return reader.string();
    case "bool":
      return reader.byte() !== 0;
    case "uint":
      return reader.uint();
    case "pos": {
      const offset = reader.uint();
      const line = reader.uint();
      const column = reader.uint();
      const recovered = reader.byte() !== 0;
      return recovered ? { offset, line, column, recovered: true } : { offset, line, column };
    }
    case "ref": {
      if (field.n && reader.byte() === 0) {
        return null;
      }
      return readTyped(reader, field.t);
    }
    case "iface": {
      const id = reader.uint();
      if (id === 0) {
        return null;
      }
      const typeName = NODE_TYPES.get(id);
      if (!typeName) {
        throw new Error(`unknown wire node id: ${id}`);
      }
      return readNode(reader, typeName);
    }
    case "slice": {
      const count = reader.count();
      const items = [];
      for (let index = 0; index < count; index++) {
        items.push(readField(reader, field.e));
      }
      return items;
    }
  }
};
var encodeAST = (ast) => {
  if (ast == null || !WIRE_SCHEMA[ast.type]?.node) {
    throw new InputError("print(node) requires a syntax node");
  }
  const writer = new Writer();
  writer.uint(WIRE_TYPES[ast.type]);
  writeNode(writer, ast, ast.type);
  return writer.finish();
};
var decodeAST = (bytes) => {
  const reader = new Reader(bytes);
  const id = reader.uint();
  const typeName = NODE_TYPES.get(id);
  if (!typeName) {
    throw new Error(`unknown wire node id: ${id}`);
  }
  const node = readNode(reader, typeName);
  if (reader.offset !== reader.length) {
    throw new Error("unexpected trailing wire data");
  }
  return node;
};

// ../../../../node_modules/sh-syntax/lib/internal.js
var MAX_STOP_AT_BYTES = 4;
var STOP_AT_OPTION_OFFSET = 16;
var RESULT_HEADER_BYTES = 4;
var supportedVariants = /* @__PURE__ */ new Set([
  LangVariant.LangBash,
  LangVariant.LangPOSIX,
  LangVariant.LangMirBSDKorn,
  LangVariant.LangBats,
  LangVariant.LangZsh
]);
var encoder2;
var decoder2;
var normalizeExports = (exports) => {
  const memory = exports.memory ?? exports.mem;
  return { ...exports, memory };
};
var startGoRuntime = (go, instance) => {
  const exports = normalizeExports(instance.exports);
  if (!(exports.mem instanceof WebAssembly.Memory) || typeof exports.run !== "function") {
    throw new TypeError("getProcessor requires a Go WASM instance");
  }
  const run = go.run(instance);
  if (go.exited) {
    void run.catch(() => void 0);
    throw new Error("Go runtime exited during startup");
  }
  return { go, exports, run };
};
var readResult = (memory, resultPointer, resultLength) => {
  const result = new Uint8Array(memory.buffer).subarray(resultPointer, resultPointer + resultLength);
  decoder2 ??= new TextDecoder();
  const metadataLength = new DataView(result.buffer, result.byteOffset, RESULT_HEADER_BYTES).getUint32(0, true);
  const metadata = JSON.parse(decoder2.decode(result.subarray(RESULT_HEADER_BYTES, RESULT_HEADER_BYTES + metadataLength)));
  if (metadata.parseError) {
    throw new ParseError(metadata.parseError);
  }
  if (metadata.message) {
    const errorCode = metadata.errorKind === "print" ? ErrorCode.Print : metadata.errorKind === "splitBraces" ? ErrorCode.SplitBraces : ErrorCode.Language;
    throw new ShSyntaxError(errorCode, metadata.message);
  }
  return {
    metadata,
    ast: result.subarray(RESULT_HEADER_BYTES + metadataLength)
  };
};
var writeOptions = ({ memory, wasmAlloc }, { keepComments = true, variant = LangVariant.LangBash, stopAt = "", recoverErrors = 0, useTabs = false, tabWidth = 2, simplify = false, indent = useTabs ? 0 : tabWidth, binaryNextLine = true, switchCaseIndent = true, spaceRedirects = true, keepPadding = false, minify = false, singleLine = false, functionNextLine = false }, printOutput) => {
  encoder2 ??= new TextEncoder();
  if (!supportedVariants.has(variant)) {
    throw new InputError(`Unsupported shell variant: ${variant}`);
  }
  const stopAtBytes = encoder2.encode(stopAt);
  if (stopAtBytes.byteLength > MAX_STOP_AT_BYTES) {
    throw new InputError("stopAt must be at most 4 bytes");
  }
  const optionValues = [
    printOutput,
    keepComments,
    variant,
    recoverErrors,
    0,
    stopAtBytes.byteLength,
    simplify,
    indent,
    binaryNextLine,
    switchCaseIndent,
    spaceRedirects,
    keepPadding,
    minify,
    singleLine,
    functionNextLine
  ];
  const optionsPointer = wasmAlloc(optionValues.length * Uint32Array.BYTES_PER_ELEMENT);
  const options = new DataView(memory.buffer, optionsPointer, optionValues.length * Uint32Array.BYTES_PER_ELEMENT);
  let optionOffset = 0;
  for (const value of optionValues) {
    options.setUint32(optionOffset, Number(value), true);
    optionOffset += Uint32Array.BYTES_PER_ELEMENT;
  }
  new Uint8Array(memory.buffer, optionsPointer + STOP_AT_OPTION_OFFSET, MAX_STOP_AT_BYTES).set(stopAtBytes);
  return optionsPointer;
};
var invoke = (exports, textOrAst, options = {}) => {
  const { memory, wasmAlloc, wasmFree, process, printNode, resultLength } = exports;
  const { filepath = "", print = false, originalText } = options;
  encoder2 ??= new TextEncoder();
  decoder2 ??= new TextDecoder();
  if (textOrAst == null || typeof textOrAst !== "string" && (typeof textOrAst !== "object" || Array.isArray(textOrAst))) {
    throw new InputError("expected shell source text or a syntax tree");
  }
  let text;
  let printOutput;
  let astBytes;
  if (typeof textOrAst === "string") {
    text = textOrAst;
    printOutput = print;
  } else if (originalText == null) {
    astBytes = encodeAST(textOrAst);
    text = "";
    printOutput = true;
  } else {
    text = originalText;
    printOutput = true;
  }
  const textBytes = encoder2.encode(text);
  const optionsPointer = writeOptions(exports, options, printOutput);
  let filePathPointer = 0;
  let filePathLength = 0;
  if (!astBytes) {
    const filePath = encoder2.encode(filepath);
    filePathLength = filePath.byteLength;
    filePathPointer = wasmAlloc(filePathLength);
    new Uint8Array(memory.buffer).set(filePath, filePathPointer);
  }
  const inputBytes = astBytes ?? textBytes;
  const textPointer = wasmAlloc(inputBytes.byteLength);
  new Uint8Array(memory.buffer).set(inputBytes, textPointer);
  const resultPointer = astBytes ? printNode(textPointer, astBytes.byteLength, optionsPointer) : process(filePathPointer, filePathLength, textPointer, textBytes.byteLength, optionsPointer);
  if (!astBytes) {
    wasmFree(filePathPointer);
  }
  wasmFree(textPointer);
  wasmFree(optionsPointer);
  const { metadata, ast } = readResult(memory, resultPointer, resultLength());
  return printOutput ? metadata.text : decodeAST(ast);
};
var invokeSplitBraces = ({ memory, wasmAlloc, wasmFree, splitBraces, resultLength }, word) => {
  const bytes = encodeAST(word);
  const start = word.start;
  const end = word.end;
  const nodePointer = wasmAlloc(bytes.byteLength);
  new Uint8Array(memory.buffer).set(bytes, nodePointer);
  const resultPointer = splitBraces(nodePointer, bytes.byteLength);
  wasmFree(nodePointer);
  const { metadata, ast } = readResult(memory, resultPointer, resultLength());
  const result = decodeAST(ast);
  result.start = start;
  result.end = end;
  return { word: result, changed: metadata.changed === true };
};
var invokeInteractive = (exports, text, options) => {
  const { memory, wasmAlloc, wasmFree, interactive, resultLength } = exports;
  const { filepath = "" } = options;
  encoder2 ??= new TextEncoder();
  decoder2 ??= new TextDecoder();
  const textBytes = encoder2.encode(text);
  const filePathBytes = encoder2.encode(filepath);
  const optionsPointer = writeOptions(exports, options, false);
  const filePathPointer = wasmAlloc(filePathBytes.byteLength);
  new Uint8Array(memory.buffer).set(filePathBytes, filePathPointer);
  const textPointer = wasmAlloc(textBytes.byteLength);
  new Uint8Array(memory.buffer).set(textBytes, textPointer);
  const resultPointer = interactive(filePathPointer, filePathBytes.byteLength, textPointer, textBytes.byteLength, optionsPointer);
  wasmFree(filePathPointer);
  wasmFree(textPointer);
  wasmFree(optionsPointer);
  const { metadata, ast } = readResult(memory, resultPointer, resultLength());
  const interactiveResult = metadata.interactive;
  return {
    ast: decodeAST(ast),
    incomplete: interactiveResult.incomplete,
    remaining: interactiveResult.remaining
  };
};

// ../../../../node_modules/sh-syntax/lib/sync/processor.js
var getProcessor = (getWasm) => {
  const source = typeof getWasm === "function" ? getWasm() : getWasm;
  const module = source instanceof WebAssembly.Module ? source : new WebAssembly.Module(source);
  const createRuntime = () => {
    const go = new Go();
    const instance = new WebAssembly.Instance(module, go.importObject);
    const runtime2 = startGoRuntime(go, instance);
    void runtime2.run.catch((error) => {
      runtime2.failure = { error };
    });
    return runtime2;
  };
  let runtime = createRuntime();
  const withRuntime = (run) => {
    if (runtime.failure) {
      throw runtime.failure.error;
    }
    if (runtime.go.exited) {
      runtime = createRuntime();
    }
    return run(runtime);
  };
  function processor2(textOrAst, options) {
    return withRuntime((current) => invoke(current.exports, textOrAst, options));
  }
  processor2.createInteractiveParser = (options = {}) => {
    let pending = "";
    let incomplete = false;
    return {
      get incomplete() {
        return incomplete;
      },
      write(chunk) {
        if (typeof chunk !== "string") {
          throw new InputError("interactive chunks must be strings");
        }
        return withRuntime((current) => {
          const result = invokeInteractive(current.exports, pending + chunk, options);
          pending = result.remaining;
          incomplete = result.incomplete;
          return { ast: result.ast, incomplete, remaining: result.remaining };
        });
      },
      reset() {
        pending = "";
        incomplete = false;
      }
    };
  };
  processor2.splitBraces = (word) => withRuntime((current) => invokeSplitBraces(current.exports, word));
  return processor2;
};

// bundle:sh-wasm.ts
import { readFileSync } from "node:fs";

// ../../../../node_modules/sh-syntax/main.wasm
var main_default = "../main.wasm";

// bundle:sh-wasm.ts
var wasm = () => readFileSync(new URL(main_default, import.meta.url));

// bundle:sh-syntax/sync
var processor = getProcessor(wasm());

export {
  walk,
  isIncomplete,
  createSourceIndex,
  BinAritOperator,
  BinCmdOperator,
  BinTestOperator,
  CaseOperator,
  GlobOperator,
  ParExpOperator,
  ParNamesOperator,
  ProcOperator,
  RedirOperator,
  UnAritOperator,
  UnTestOperator,
  LangVariant,
  ErrorCode,
  ShSyntaxError,
  ParseError,
  InputError,
  getProcessor,
  wasm,
  processor
};
/*! Bundled license information:

sh-syntax/lib/sync/processor.js:
  (* istanbul ignore if -- @preserve *)
*/
