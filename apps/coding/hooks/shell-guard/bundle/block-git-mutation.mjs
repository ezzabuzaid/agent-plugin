#!/usr/bin/env node
// Built from block-git-mutation.ts by npm run build (bundle/): edit the source, then rebuild.
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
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
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// ../../../../node_modules/shlex/shlex.js
function quote(s) {
  if (s === "") {
    return "''";
  }
  const unsafeRe = /[^\w@%\-+=:,./]/;
  if (!unsafeRe.test(s)) {
    return s;
  }
  return ("'" + s.replace(/('+)/g, `'"$1"'`) + "'").replace(/^''|''$/g, "");
}
var init_shlex = __esm({
  "../../../../node_modules/shlex/shlex.js"() {
    "use strict";
  }
});

// ../../../../node_modules/sh-syntax/lib/shim.js
import { randomFillSync } from "node:crypto";
import _fs from "node:fs";
import { performance as performance2 } from "node:perf_hooks";
var init_shim = __esm({
  "../../../../node_modules/sh-syntax/lib/shim.js"() {
    globalThis.fs ??= _fs;
    globalThis.crypto ??= {
      // @ts-expect-error -- incompatible types
      getRandomValues: randomFillSync
    };
    globalThis.performance ??= performance2;
  }
});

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
          this._exitPromise = new Promise((resolve4) => {
            this._resolveExitPromise = resolve4;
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
var isIncomplete;
var init_ast = __esm({
  "../../../../node_modules/sh-syntax/lib/ast.js"() {
    isIncomplete = (error) => Boolean(error?.incomplete);
  }
});

// ../../../../node_modules/sh-syntax/lib/source.js
var MAX_CODE_POINT_BYTES, ONE_BYTE_LEAD_MAX, TWO_BYTE_LEAD_MAX, THREE_BYTE_LEAD_MAX, createSourceIndex;
var init_source = __esm({
  "../../../../node_modules/sh-syntax/lib/source.js"() {
    MAX_CODE_POINT_BYTES = 4;
    ONE_BYTE_LEAD_MAX = 127;
    TWO_BYTE_LEAD_MAX = 223;
    THREE_BYTE_LEAD_MAX = 239;
    createSourceIndex = (text2) => {
      const end = text2.length;
      const bytes = new TextEncoder().encode(text2);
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
  }
});

// ../../../../node_modules/sh-syntax/lib/operators.js
var BinAritOperator, BinCmdOperator, BinTestOperator, CaseOperator, GlobOperator, ParExpOperator, ParNamesOperator, ProcOperator, RedirOperator, UnAritOperator, UnTestOperator;
var init_operators = __esm({
  "../../../../node_modules/sh-syntax/lib/operators.js"() {
    BinAritOperator = {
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
    BinCmdOperator = {
      AndStmt: 11,
      OrStmt: 12,
      Pipe: 13,
      PipeAll: 14
    };
    BinTestOperator = {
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
    CaseOperator = {
      Break: 35,
      Fallthrough: 36,
      Resume: 37,
      ResumeKorn: 38
    };
    GlobOperator = {
      GlobExcept: 143,
      GlobOne: 142,
      GlobOneOrMore: 141,
      GlobZeroOrMore: 140,
      GlobZeroOrOne: 139
    };
    ParExpOperator = {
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
    ParNamesOperator = {
      NamesPrefix: 43,
      NamesPrefixWords: 100,
      None: 0
    };
    ProcOperator = {
      CmdIn: 78,
      CmdInTemp: 79,
      CmdOut: 80
    };
    RedirOperator = {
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
    UnAritOperator = {
      BitNegation: 40,
      Dec: 42,
      Inc: 41,
      Minus: 83,
      Not: 39,
      Plus: 81
    };
    UnTestOperator = {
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
  }
});

// ../../../../node_modules/sh-syntax/lib/types.js
var LangVariant;
var init_types = __esm({
  "../../../../node_modules/sh-syntax/lib/types.js"() {
    init_operators();
    LangVariant = {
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
  }
});

// ../../../../node_modules/sh-syntax/lib/common.js
var ErrorCode, ShSyntaxError, ParseError, InputError;
var init_common = __esm({
  "../../../../node_modules/sh-syntax/lib/common.js"() {
    init_ast();
    init_source();
    init_types();
    ErrorCode = {
      Parse: "SH_SYNTAX_PARSE",
      Language: "SH_SYNTAX_LANGUAGE",
      Input: "SH_SYNTAX_INPUT",
      Print: "SH_SYNTAX_PRINT",
      SplitBraces: "SH_SYNTAX_SPLIT_BRACES"
    };
    ShSyntaxError = class extends SyntaxError {
      constructor(code, message) {
        super(message);
        this.name = "ShSyntaxError";
        this.code = code;
      }
    };
    ParseError = class extends ShSyntaxError {
      constructor({ filename, incomplete, text: text2, pos }) {
        super(ErrorCode.Parse, text2);
        this.name = "ParseError";
        this.filename = filename;
        this.incomplete = incomplete;
        this.text = text2;
        this.pos = pos;
      }
    };
    InputError = class extends TypeError {
      constructor() {
        super(...arguments);
        this.code = ErrorCode.Input;
        this.name = "InputError";
      }
    };
  }
});

// ../../../../node_modules/sh-syntax/lib/wire-schema.js
var WIRE_TYPES, WIRE_SCHEMA;
var init_wire_schema = __esm({
  "../../../../node_modules/sh-syntax/lib/wire-schema.js"() {
    WIRE_TYPES = {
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
    WIRE_SCHEMA = {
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
  }
});

// ../../../../node_modules/sh-syntax/lib/wire.js
var VARINT_BASE, VARINT_MASK, MAX_VARINT_BYTES, encoder, decoder, NODE_TYPES, Writer, Reader, writeNode, writeTyped, writeField, readNode, readTyped, readField, encodeAST, decodeAST;
var init_wire = __esm({
  "../../../../node_modules/sh-syntax/lib/wire.js"() {
    init_common();
    init_wire_schema();
    VARINT_BASE = 128;
    VARINT_MASK = 127;
    MAX_VARINT_BYTES = 8;
    encoder = new TextEncoder();
    decoder = new TextDecoder("utf-8", { ignoreBOM: true });
    NODE_TYPES = new Map(Object.entries(WIRE_TYPES).map(([name, id]) => [id, name]));
    Writer = class {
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
    Reader = class {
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
    writeNode = (writer, node, typeName) => {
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
    writeTyped = (writer, value, typeName) => {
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
    writeField = (writer, value, field) => {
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
    readNode = (reader, typeName) => {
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
    readTyped = (reader, typeName) => {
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
    readField = (reader, field) => {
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
    encodeAST = (ast) => {
      if (ast == null || !WIRE_SCHEMA[ast.type]?.node) {
        throw new InputError("print(node) requires a syntax node");
      }
      const writer = new Writer();
      writer.uint(WIRE_TYPES[ast.type]);
      writeNode(writer, ast, ast.type);
      return writer.finish();
    };
    decodeAST = (bytes) => {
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
  }
});

// ../../../../node_modules/sh-syntax/lib/internal.js
var MAX_STOP_AT_BYTES, STOP_AT_OPTION_OFFSET, RESULT_HEADER_BYTES, supportedVariants, encoder2, decoder2, normalizeExports, startGoRuntime, readResult, writeOptions, invoke, invokeSplitBraces, invokeInteractive;
var init_internal = __esm({
  "../../../../node_modules/sh-syntax/lib/internal.js"() {
    init_common();
    init_types();
    init_wire();
    MAX_STOP_AT_BYTES = 4;
    STOP_AT_OPTION_OFFSET = 16;
    RESULT_HEADER_BYTES = 4;
    supportedVariants = /* @__PURE__ */ new Set([
      LangVariant.LangBash,
      LangVariant.LangPOSIX,
      LangVariant.LangMirBSDKorn,
      LangVariant.LangBats,
      LangVariant.LangZsh
    ]);
    normalizeExports = (exports) => {
      const memory = exports.memory ?? exports.mem;
      return { ...exports, memory };
    };
    startGoRuntime = (go, instance) => {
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
    readResult = (memory, resultPointer, resultLength) => {
      const result = new Uint8Array(memory.buffer).subarray(resultPointer, resultPointer + resultLength);
      decoder2 ??= new TextDecoder();
      const metadataLength = new DataView(result.buffer, result.byteOffset, RESULT_HEADER_BYTES).getUint32(0, true);
      const metadata = JSON.parse(decoder2.decode(result.subarray(RESULT_HEADER_BYTES, RESULT_HEADER_BYTES + metadataLength)));
      if (metadata.parseError) {
        throw new ParseError(metadata.parseError);
      }
      if (metadata.message) {
        const errorCode2 = metadata.errorKind === "print" ? ErrorCode.Print : metadata.errorKind === "splitBraces" ? ErrorCode.SplitBraces : ErrorCode.Language;
        throw new ShSyntaxError(errorCode2, metadata.message);
      }
      return {
        metadata,
        ast: result.subarray(RESULT_HEADER_BYTES + metadataLength)
      };
    };
    writeOptions = ({ memory, wasmAlloc }, { keepComments = true, variant = LangVariant.LangBash, stopAt = "", recoverErrors = 0, useTabs = false, tabWidth = 2, simplify = false, indent = useTabs ? 0 : tabWidth, binaryNextLine = true, switchCaseIndent = true, spaceRedirects = true, keepPadding = false, minify = false, singleLine = false, functionNextLine = false }, printOutput) => {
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
    invoke = (exports, textOrAst, options = {}) => {
      const { memory, wasmAlloc, wasmFree, process: process2, printNode, resultLength } = exports;
      const { filepath = "", print = false, originalText } = options;
      encoder2 ??= new TextEncoder();
      decoder2 ??= new TextDecoder();
      if (textOrAst == null || typeof textOrAst !== "string" && (typeof textOrAst !== "object" || Array.isArray(textOrAst))) {
        throw new InputError("expected shell source text or a syntax tree");
      }
      let text2;
      let printOutput;
      let astBytes;
      if (typeof textOrAst === "string") {
        text2 = textOrAst;
        printOutput = print;
      } else if (originalText == null) {
        astBytes = encodeAST(textOrAst);
        text2 = "";
        printOutput = true;
      } else {
        text2 = originalText;
        printOutput = true;
      }
      const textBytes = encoder2.encode(text2);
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
      const resultPointer = astBytes ? printNode(textPointer, astBytes.byteLength, optionsPointer) : process2(filePathPointer, filePathLength, textPointer, textBytes.byteLength, optionsPointer);
      if (!astBytes) {
        wasmFree(filePathPointer);
      }
      wasmFree(textPointer);
      wasmFree(optionsPointer);
      const { metadata, ast } = readResult(memory, resultPointer, resultLength());
      return printOutput ? metadata.text : decodeAST(ast);
    };
    invokeSplitBraces = ({ memory, wasmAlloc, wasmFree, splitBraces, resultLength }, word) => {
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
    invokeInteractive = (exports, text2, options) => {
      const { memory, wasmAlloc, wasmFree, interactive, resultLength } = exports;
      const { filepath = "" } = options;
      encoder2 ??= new TextEncoder();
      decoder2 ??= new TextDecoder();
      const textBytes = encoder2.encode(text2);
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
  }
});

// ../../../../node_modules/sh-syntax/lib/sync/processor.js
var getProcessor;
var init_processor = __esm({
  "../../../../node_modules/sh-syntax/lib/sync/processor.js"() {
    init_common();
    init_internal();
    getProcessor = (getWasm) => {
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
  }
});

// bundle:sh-wasm.ts
import { readFileSync } from "node:fs";
var wasm;
var init_sh_wasm = __esm({
  "bundle:sh-wasm.ts"() {
    wasm = () => readFileSync(new URL("./main.wasm", import.meta.url));
  }
});

// bundle:sh-syntax/sync
var sync_exports = {};
__export(sync_exports, {
  BinAritOperator: () => BinAritOperator,
  BinCmdOperator: () => BinCmdOperator,
  BinTestOperator: () => BinTestOperator,
  CaseOperator: () => CaseOperator,
  ErrorCode: () => ErrorCode,
  GlobOperator: () => GlobOperator,
  InputError: () => InputError,
  LangVariant: () => LangVariant,
  ParExpOperator: () => ParExpOperator,
  ParNamesOperator: () => ParNamesOperator,
  ParseError: () => ParseError,
  ProcOperator: () => ProcOperator,
  RedirOperator: () => RedirOperator,
  ShSyntaxError: () => ShSyntaxError,
  UnAritOperator: () => UnAritOperator,
  UnTestOperator: () => UnTestOperator,
  createSourceIndex: () => createSourceIndex,
  getProcessor: () => getProcessor,
  isIncomplete: () => isIncomplete,
  processor: () => processor,
  walk: () => walk
});
var import_wasm_exec, processor;
var init_sync = __esm({
  "bundle:sh-syntax/sync"() {
    init_shim();
    import_wasm_exec = __toESM(require_wasm_exec());
    init_processor();
    init_sh_wasm();
    init_common();
    init_processor();
    processor = getProcessor(wasm());
  }
});

// shell-lex.ts
var shell_lex_exports = {};
__export(shell_lex_exports, {
  parseCommand: () => parseCommand,
  processEnvironment: () => processEnvironment,
  scriptText: () => scriptText,
  stdinScript: () => stdinScript,
  walkCommands: () => walkCommands,
  wordValue: () => wordValue
});
import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";
function unwrap(wrapper, words, from, source) {
  const folders = [];
  let shellMode = { kind: "off" };
  let j = from;
  for (; j < words.length; j += 1) {
    const word = unquote(words[j].text);
    if (word === "--") {
      j += 1;
      break;
    }
    const start = j;
    const valueOf = (cut) => cut < word.length ? words[start].value?.slice(cut) ?? null : words[j += 1]?.value ?? null;
    let option;
    let value;
    let before = "";
    if (wrapper.long.includes(word.split("=")[0]) || wrapper.obsolete.test(word)) {
      if (wrapper.shell.includes(word)) shellMode = { kind: "words" };
      continue;
    }
    if (word.startsWith("--")) {
      option = word.split("=")[0];
      if (wrapper.none.includes(option)) return null;
      if (!wrapper.longValues.includes(option)) return { kind: "unknown" };
      value = valueOf(word.includes("=") ? option.length + 1 : word.length);
    } else {
      if (!/^-./.test(word)) break;
      const k = word.split("").findIndex((letter, i) => i > 0 && !wrapper.flags.includes(letter));
      if (word.slice(1, k === -1 ? word.length : k + 1).split("").some((letter) => wrapper.none.includes(`-${letter}`)))
        return null;
      if (word.slice(1, k === -1 ? word.length : k).split("").some((letter) => wrapper.shell.includes(`-${letter}`)))
        shellMode = { kind: "words" };
      if (k === -1 || wrapper.optional.includes(word[k])) continue;
      if (!wrapper.values.includes(word[k])) return { kind: "unknown" };
      option = `-${word[k]}`;
      before = word.slice(1, k);
      value = valueOf(k + 1);
    }
    if (wrapper.split.includes(option))
      return {
        kind: "split",
        options: [
          ...Array.from({ length: start - from }, (_, i) => source(from + i)),
          ...before ? [`-${before}`] : []
        ],
        string: value,
        at: j + 1
      };
    if (wrapper.folder.includes(option)) folders.push(value);
    if (wrapper.call.includes(option))
      shellMode = { kind: "call", script: value };
  }
  const at = wrapper.operands(words, j);
  return at === null ? null : { kind: "next", at, folders, shellMode };
}
function afterWrapper(words, i, wrappers, source) {
  const text2 = words[i].text;
  const name = text2.split("/").at(-1);
  const wrapper = wrappers.get(name);
  if (wrapper === void 0 || name !== text2 && !wrapper.path) return null;
  return unwrap(wrapper, words, i + 1, source);
}
function dockerCommand(words, source) {
  let i = 1;
  while (i < words.length && words[i].text.startsWith("-"))
    i += words[i].text.includes("=") || DOCKER_GLOBAL_FLAGS.has(words[i].text) ? 1 : 2;
  if (words[i]?.text === "container") i += 1;
  if (words[i]?.text !== "run" && words[i]?.text !== "exec") return null;
  return unwrap(DOCKER_RUN, words, i + 1, source);
}
function unreadableCommand(command3, variant, error) {
  const unread = { kind: "unreadable", command: command3, variant };
  if (error instanceof ParseError)
    return {
      ...unread,
      cause: "syntax",
      message: error.pos ? `line ${error.pos.line}:${error.pos.column + 1}: ${error.text}` : error.text
    };
  if (error instanceof ShSyntaxError && error.code === ErrorCode.Language)
    return {
      ...unread,
      cause: "syntax",
      message: /^\d+:\d+: /.test(error.message) ? `line ${error.message}` : error.message
    };
  return {
    ...unread,
    cause: "failure",
    message: Error.isError(error) ? `${error.name}: ${error.message}` : String(error)
  };
}
function parseCommand(text2, variant) {
  try {
    return {
      kind: "parsed",
      file: parser.parse(text2, variant),
      source: Buffer.from(text2),
      variant
    };
  } catch (error) {
    return unreadableCommand(text2, variant, error);
  }
}
function paramValue(source, part, scope) {
  const name = /^\$(?:([A-Za-z_]\w*)|\{([A-Za-z_]\w*)\})$/.exec(
    sourceOf(source, part)
  );
  const key = name?.[1] ?? name?.[2];
  if (key === void 0) return null;
  if (scope.vars.has(key)) return scope.vars.get(key) ?? null;
  if (key === "HOME") return homedir();
  if (key === "PWD") return scope.cwd;
  return null;
}
function integer(text2) {
  const trimmed = text2.trim();
  if (/^(?:0[xX][\dA-Fa-f]+|[1-9]\d*)$/.test(trimmed)) return BigInt(trimmed);
  if (/^0[0-7]*$/.test(trimmed)) return BigInt(`0o${trimmed.slice(1) || "0"}`);
  return null;
}
function power(base, exponent) {
  if (exponent < 0n) return null;
  let result = 1n;
  let square = base;
  for (let rest = exponent; rest > 0n; rest >>= 1n) {
    if (rest & 1n) result = BigInt.asIntN(64, result * square);
    square = BigInt.asIntN(64, square * square);
  }
  return result;
}
function arithmValue(source, expr, scope) {
  if (expr === null) return null;
  switch (expr.type) {
    case "Word": {
      const [part, ...others] = expr.parts;
      const name = part?.type === "Lit" && others.length === 0 ? /^[A-Za-z_]\w*$/.exec(part.value)?.[0] : void 0;
      const text2 = name === void 0 ? wordValue(source, expr, scope) : scope.vars.get(name) ?? null;
      return text2 === null ? null : integer(text2);
    }
    case "ParenArithm":
      return arithmValue(source, expr.x, scope);
    case "UnaryArithm": {
      const x = arithmValue(source, expr.x, scope);
      if (x === null) return null;
      if (expr.op === UnAritOperator.Plus) return x;
      if (expr.op === UnAritOperator.Minus) return BigInt.asIntN(64, -x);
      return null;
    }
    case "BinaryArithm": {
      const operate = ARITHMETIC.get(expr.op);
      const x = arithmValue(source, expr.x, scope);
      const y = arithmValue(source, expr.y, scope);
      if (operate === void 0 || x === null || y === null) return null;
      const value = operate(x, y);
      return value === null ? null : BigInt.asIntN(64, value);
    }
    default:
      return null;
  }
}
function arithmExpansion(source, part, scope) {
  if (part.type !== "ArithmExp" || part.unsigned) return null;
  const value = arithmValue(source, part.x, scope);
  return value === null ? null : String(value);
}
function wordValue(source, word, scope, quoted = false) {
  let out = "";
  for (const [i, part] of word.parts.entries()) {
    let value = null;
    if (part.type === "Lit") {
      value = quoted ? unescapeDouble(part.value) : unescape(part.value);
      if (!quoted && i === 0 && (value === "~" || value.startsWith("~/")))
        value = homedir() + value.slice(1);
      else if (!quoted && i === 0 && value.startsWith("~")) return null;
    } else if (part.type === "SglQuoted")
      value = part.dollar ? unescapeAnsiC(part.value) : part.value;
    else if (part.type === "DblQuoted")
      value = wordValue(source, part, scope, true);
    else if (part.type === "ParamExp") value = paramValue(source, part, scope);
    else if (part.type === "ArithmExp")
      value = arithmExpansion(source, part, scope);
    if (value === null) return null;
    out += value;
  }
  return out;
}
function scriptText(source, word) {
  return word.parts.map((part) => {
    if (part.type === "Lit") return unescape(part.value);
    if (part.type === "SglQuoted")
      return part.dollar ? unescapeAnsiC(part.value) : part.value;
    if (part.type === "DblQuoted")
      return unescapeDouble(sourceOf(source, part).slice(1, -1));
    return sourceOf(source, part);
  }).join("");
}
function joinedScript(source, words, scope) {
  const values2 = words.map(({ node }) => wordValue(source, node, scope));
  return values2.every((value) => value !== null) ? values2.join(" ") : unknownText(words.map(({ node }) => sourceOf(source, node)).join(" "));
}
function heredocBody(source, word) {
  return word.parts.map((part) => part.type === "Lit" ? part.value : sourceOf(source, part)).join("");
}
function walkCommands(command3, variant, cwd2, visit, onScript = () => {
}) {
  try {
    return walkScript(command3, variant, startScope(cwd2, /* @__PURE__ */ new Map()), {
      visit,
      onScript,
      depth: 0,
      filtered: false,
      machine: "local",
      repeated: false,
      rereads: 0,
      loops: { walks: 0 }
    });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return unreadableCommand(command3, variant, error);
  }
}
function walkScript(command3, variant, scope, {
  visit,
  onScript,
  depth,
  filtered,
  machine,
  repeated,
  rereads,
  loops
}) {
  const parsed = parseCommand(command3, variant);
  if (parsed.kind === "unreadable") return parsed;
  onScript({
    stmts: parsed.file.stmts,
    source: parsed.source,
    variant,
    depth,
    cwd: scope.cwd
  });
  const walker = {
    source: parsed.source,
    variant,
    depth,
    visit,
    onScript,
    stop: void 0,
    machine,
    repeated,
    rereads,
    loops,
    timed: /* @__PURE__ */ new Set(),
    piped: /* @__PURE__ */ new Map(),
    path: [],
    substitution: null
  };
  const stmts = parsed.file.stmts;
  for (const [index, stmt] of stmts.entries()) {
    const previous = stmts[index - 1];
    if (previous !== void 0 && parsed.source.subarray(previous.end, stmt.start).includes("\n"))
      adoptAliases(scope);
    framed(
      walker,
      { kind: "list", list: stmts, index },
      () => statement(walker, stmt, scope, filtered)
    );
  }
  return walker.stop ?? { kind: "finished" };
}
function adoptAliases(scope) {
  for (const [name, value] of scope.lineAliases) scope.aliases.set(name, value);
  scope.lineAliases.clear();
}
function stdoutToFile(source, redirect) {
  if (ALL_TO_FILE.has(redirect.op)) return true;
  const fd = redirect.n?.value ?? "";
  if (fd !== "" && fd !== "1") return false;
  if (STDOUT_TO_FILE.has(redirect.op)) return true;
  return redirect.op === RedirOperator.DplOut && redirect.word !== null && !/^(?:\d+|-)$/.test(sourceOf(source, redirect.word));
}
function statements(walker, list, scope, filtered) {
  for (const [index, stmt] of list.entries())
    framed(
      walker,
      { kind: "list", list, index },
      () => statement(walker, stmt, scope, filtered)
    );
}
function framed(walker, frame, walk3) {
  walker.path.push(frame);
  walk3();
  walker.path.pop();
}
function statement(walker, stmt, scope, filtered) {
  if (walker.stop || stmt === null) return;
  const stdoutFiltered = filtered || stmt.redirs.some((r) => stdoutToFile(walker.source, r));
  for (const redirect of stmt.redirs)
    substitutions(walker, stmt, redirect, scope);
  if (stmt.cmd) command(walker, stmt, scope, stdoutFiltered);
}
function substitutions(walker, stmt, node, scope) {
  walk(node, (child) => {
    if (walker.stop) return false;
    if (child.type !== "CmdSubst" && child.type !== "ProcSubst") return;
    const { path, substitution } = walker;
    walker.substitution = { stmt, path: [...path], outer: substitution };
    walker.path = [];
    statements(walker, child.stmts, inner(scope), true);
    walker.path = path;
    walker.substitution = substitution;
    return false;
  });
}
function command(walker, stmt, scope, filtered) {
  const cmd = stmt.cmd;
  if (cmd === null) return;
  switch (cmd.type) {
    case "CallExpr": {
      substitutions(walker, stmt, cmd.assigns, scope);
      substitutions(walker, stmt, cmd.args, scope);
      if (walker.stop) return;
      if (cmd.args.length === 0) {
        for (const assign of cmd.assigns) assignVariable(walker, assign, scope);
        return;
      }
      call(walker, stmt, cmd.args, scope, filtered);
      return;
    }
    case "BinaryCmd": {
      if (cmd.op === BinCmdOperator.Pipe || cmd.op === BinCmdOperator.PipeAll) {
        if (cmd.x && cmd.y)
          walker.piped.set(
            cmd.y,
            literalOutput(walker, cmd.x, scope) ?? unknownText(sourceOf(walker.source, cmd.x))
          );
        framed(
          walker,
          { kind: "binary", cmd, side: "x" },
          () => statement(walker, cmd.x, inner(scope), true)
        );
        framed(
          walker,
          { kind: "binary", cmd, side: "y" },
          () => statement(walker, cmd.y, inner(scope), filtered)
        );
      } else if (cmd.op === BinCmdOperator.AndStmt) {
        let first;
        andList(walker, cmd, scope, filtered, () => {
          first ??= new Set(scope.exported);
        });
        for (const name of scope.exported)
          if (first && !first.has(name)) scope.exported.delete(name);
      } else {
        framed(
          walker,
          { kind: "binary", cmd, side: "x" },
          () => statement(walker, cmd.x, scope, filtered)
        );
        mayRun(
          scope,
          () => framed(
            walker,
            { kind: "binary", cmd, side: "y" },
            () => statement(walker, cmd.y, scope, filtered)
          )
        );
      }
      return;
    }
    case "Subshell":
      statements(walker, cmd.stmts, inner(scope), filtered);
      return;
    case "Block":
      statements(walker, cmd.stmts, scope, filtered);
      return;
    case "IfClause": {
      statements(walker, cmd.cond, scope, filtered);
      mayRun(scope, () => statements(walker, cmd.then, scope, filtered));
      let next = cmd.else;
      while (next) {
        const clause = next;
        mayRun(scope, () => {
          statements(walker, clause.cond, scope, filtered);
          statements(walker, clause.then, scope, filtered);
        });
        next = next.else;
      }
      return;
    }
    case "WhileClause":
      statements(walker, cmd.cond, scope, filtered);
      mayRun(scope, () => statements(walker, cmd.do, scope, filtered));
      return;
    case "ForClause":
      substitutions(walker, stmt, cmd.loop, scope);
      forLoop(walker, cmd, scope, filtered);
      return;
    case "RepeatClause":
      substitutions(walker, stmt, cmd.count, scope);
      mayRun(scope, () => statements(walker, cmd.do, scope, filtered));
      return;
    case "CaseClause":
      substitutions(walker, stmt, cmd.word, scope);
      for (const item of cmd.items) {
        substitutions(walker, stmt, item.patterns, scope);
        mayRun(scope, () => statements(walker, item.stmts, scope, filtered));
      }
      return;
    case "TryClause":
      if (cmd.try) statements(walker, cmd.try.stmts, scope, filtered);
      if (cmd.always) statements(walker, cmd.always.stmts, scope, filtered);
      return;
    case "TimeClause":
      if (cmd.stmt) walker.timed.add(cmd.stmt);
      statement(walker, cmd.stmt, scope, filtered);
      return;
    case "CoprocClause":
      statement(walker, cmd.stmt, scope, filtered);
      return;
    case "FuncDecl":
      if (changesFolder(walker, cmd.body, scope)) {
        for (const name of [cmd.name, ...cmd.names])
          if (name) scope.movers.add(name.value);
      }
      statement(walker, cmd.body, inner(scope), filtered);
      return;
    case "DeclClause":
      substitutions(walker, stmt, cmd.args, scope);
      for (const assign of cmd.args)
        if (!assign.naked) assignVariable(walker, assign, scope);
      exportVariables(walker, cmd, scope);
      return;
    case "TestClause":
    case "ArithmCmd":
    case "LetClause":
    case "TestDecl":
      substitutions(walker, stmt, cmd, scope);
      return;
  }
}
function forLoop(walker, cmd, scope, filtered) {
  const loop = cmd.loop;
  const names = loop?.type === "WordIter" ? [loop.name, ...loop.names].flatMap((name) => name ? [name.value] : []) : [];
  const setAll = (value) => {
    for (const name of names) {
      scope.vars.set(name, value);
      scope.arrays.delete(name);
    }
  };
  const values2 = loop?.type === "WordIter" && !cmd.select && names.length === 1 && loop.items.length > 0 && loop.items.every(literalItem) ? loop.items.map((item) => wordValue(walker.source, item, scope)) : [null];
  const unrolled = values2.every((value) => value !== null) && walker.loops.walks + values2.length <= LOOP_WALKS;
  if (unrolled) walker.loops.walks += values2.length;
  for (const value of unrolled ? values2 : [null]) {
    if (walker.stop) break;
    setAll(value);
    mayRun(scope, () => statements(walker, cmd.do, scope, filtered));
  }
  setAll(null);
}
function andList(walker, cmd, scope, filtered, afterFirst) {
  const left = cmd.x;
  framed(walker, { kind: "binary", cmd, side: "x" }, () => {
    if (left !== null && left.cmd?.type === "BinaryCmd" && left.cmd.op === BinCmdOperator.AndStmt && left.redirs.length === 0 && !left.negated)
      andList(walker, left.cmd, scope, filtered, afterFirst);
    else {
      statement(walker, left, scope, filtered);
      afterFirst();
    }
  });
  framed(
    walker,
    { kind: "binary", cmd, side: "y" },
    () => statement(walker, cmd.y, scope, filtered)
  );
}
function mayRun(scope, walk3) {
  const before = new Set(scope.exported);
  walk3();
  for (const name of scope.exported)
    if (!before.has(name)) scope.exported.delete(name);
}
function assignVariable(walker, assign, scope) {
  if (assign.name === null) return;
  const name = assign.name.value;
  scope.arrays.delete(name);
  if (assign.array === null) {
    scope.vars.set(
      name,
      assign.value ? wordValue(walker.source, assign.value, scope) : ""
    );
    return;
  }
  scope.vars.set(name, null);
  const elements = assign.array.elems.map(
    (element) => element.index === null && element.value ? wordValue(walker.source, element.value, scope) : null
  );
  if (elements.every((element) => element !== null))
    scope.arrays.set(name, elements);
}
function exportVariables(walker, cmd, scope) {
  const flags = cmd.args.flatMap(
    ({ name, value }) => name === null && value ? [wordValue(walker.source, value, scope) ?? ""] : []
  );
  const variant = cmd.variant?.value;
  const declares = variant === "declare" || variant === "typeset";
  const exports = variant === "export" || declares && flags.some((flag) => /^[-+]\w*x/.test(flag));
  if (!exports) return;
  const unexport = variant === "export" && flags.some((flag) => /^-\w*n/.test(flag)) || declares && flags.some((flag) => /^\+\w*x/.test(flag));
  for (const { name } of cmd.args)
    if (name)
      if (unexport) scope.exported.delete(name.value);
      else scope.exported.add(name.value);
}
function exportedEnvironment(scope) {
  return new Map([...scope.vars].filter(([name]) => scope.exported.has(name)));
}
function processEnvironment(base, words) {
  const environment = new Map(base);
  const assign = ({ text: text2, value }) => {
    const name = /^([A-Za-z_]\w*)=/.exec(text2)?.[1];
    if (name === void 0) return false;
    environment.set(name, value === null ? null : value.slice(name.length + 1));
    return true;
  };
  for (let i = 0; i < words.length; i += 1) {
    if (assign(words[i])) continue;
    if (words[i].text.split("/").at(-1) !== "env") continue;
    for (i += 1; i < words.length; i += 1) {
      const text2 = words[i].text;
      if (text2 === "--") break;
      if (text2 === "-" || text2 === "--ignore-environment") environment.clear();
      else if (text2 === "--unset")
        environment.delete(words[i += 1]?.text ?? "");
      else if (text2.startsWith("--unset="))
        environment.delete(text2.slice("--unset=".length));
      else if (/^-[^-]/.test(text2)) {
        for (let k = 1; k < text2.length; k += 1) {
          const flag = text2[k];
          if (flag === "i") environment.clear();
          else if (flag === "u" || ENV_VALUE_FLAGS.includes(flag)) {
            const value = k === text2.length - 1 ? words[i += 1]?.text ?? "" : text2.slice(k + 1);
            if (flag === "u") environment.delete(value);
            break;
          }
        }
      } else if (!assign(words[i])) {
        i -= 1;
        break;
      }
    }
  }
  return environment;
}
function program(source, args, scope, wrappers = WRAPPERS, timed = false) {
  const words = args.map((node) => {
    const value = wordValue(source, node, scope);
    return { node, value, text: value ?? sourceOf(source, node) };
  });
  const written = (i) => sourceOf(source, args[i]);
  let cwd2 = scope.cwd;
  let next = timed ? unwrap(TIME, words, 0, written) : null;
  let at = 0;
  for (; ; ) {
    if (next?.kind === "unknown")
      return unknownOption(args.map((_, i) => written(i)).join(" "));
    if (next?.kind === "split") {
      const { options, string, at: after } = next;
      if (string === null)
        return {
          kind: "unwalked",
          reason: "unknown-text",
          script: args.map((_, i) => written(i)).join(" ")
        };
      return {
        kind: "split",
        script: [
          "env",
          ...options,
          string,
          ...args.slice(after).map((_, i) => written(after + i))
        ].join(" ")
      };
    }
    if (next) {
      cwd2 = moved(cwd2, next.folders);
      at = next.at;
    }
    next = at < words.length ? afterWrapper(words, at, wrappers, written) : null;
    if (next === null) break;
  }
  return {
    kind: "words",
    words: words.slice(at).map(({ node, text: text2 }) => ({ node, text: text2 })),
    cwd: cwd2
  };
}
function moved(cwd2, folders) {
  let at = cwd2;
  for (const folder of folders) {
    if (folder === null) at = null;
    else if (isAbsolute(folder)) at = resolve(folder);
    else if (at !== null) at = resolve(at, folder);
  }
  return at;
}
function call(walker, stmt, args, scope, filtered) {
  const array = arrayCommand(walker.source, args, scope);
  if (array !== null) {
    reread(walker, array, scope, filtered);
    return;
  }
  const alias = aliasCommand(walker.source, args, scope);
  if (alias === null) {
    programCall(walker, stmt, args, scope, filtered);
    return;
  }
  if (alias.kind === "unwalked") {
    walker.stop = alias;
    return;
  }
  const before = scope.cwd;
  programCall(walker, stmt, args, scope, filtered);
  if (walker.stop) return;
  const written = scope.cwd;
  scope.cwd = before;
  for (const name of alias.expanded.keys()) scope.aliases.delete(name);
  reread(walker, alias.command, scope, filtered);
  for (const [name, value] of alias.expanded) scope.aliases.set(name, value);
  if (scope.cwd !== written) scope.cwd = null;
}
function programCall(walker, stmt, args, scope, filtered) {
  const timed = walker.timed.has(stmt);
  const found = program(walker.source, args, scope, WRAPPERS, timed);
  if (found.kind === "unwalked") {
    walker.stop = found;
    return;
  }
  if (found.kind === "split") {
    reread(walker, found.script, inner(scope), filtered);
    return;
  }
  const cmd = stmt.cmd;
  const expanded = expandedProgram(
    walker,
    [
      ...timed ? ["time"] : [],
      ...(cmd?.type === "CallExpr" ? cmd.assigns : []).map(
        (assign) => sourceOf(walker.source, assign)
      ),
      ...args.slice(0, args.length - found.words.length).map((word) => sourceOf(walker.source, word))
    ],
    found.words,
    scope
  );
  if (typeof expanded === "string") {
    reread(walker, expanded, scope, filtered);
    return;
  }
  if (expanded !== null) {
    walker.stop = expanded;
    return;
  }
  if (!visited(walker, stmt, found.words, found.cwd, scope, filtered)) return;
  const builtin = programWords(
    program(walker.source, args, scope, SHELL_PRECOMMANDS, timed)
  );
  const name = builtin[0]?.text ?? "";
  if (name === "cd") changeFolder(walker, builtin, scope);
  else if (name === "unset" && !builtin.some(({ text: text2 }) => /^-\w*f/.test(text2)))
    for (const { text: text2 } of builtin.slice(1)) scope.exported.delete(text2);
  else if (FOLDER_STACK.has(name) || scope.movers.has(name)) scope.cwd = null;
  else if (name === "alias") defineAliases(walker, builtin, scope);
  else if (name === "trap") {
    trapAction(walker, builtin, scope, filtered);
    return;
  } else if (name === "eval") {
    const script = joinedScript(
      walker.source,
      builtin.slice(builtin[1]?.text === "--" ? 2 : 1),
      scope
    );
    if (typeof script === "string") {
      adoptAliases(scope);
      reread(walker, script, scope, filtered);
    } else walker.stop = script;
    return;
  }
  runs(walker, stmt, found.words, found.cwd, scope, filtered, true);
}
function trapAction(walker, words, scope, filtered) {
  const operands = words.slice(words[1]?.text === "--" ? 2 : 1);
  const [action] = operands;
  if (action === void 0 || operands.length < 2) return;
  if (/^-[lpP]$/.test(action.text)) return;
  const script = joinedScript(walker.source, [action], scope);
  if (typeof script !== "string") walker.stop = script;
  else if (script !== "" && script !== "-" && !/^\d+$/.test(script))
    reread(walker, script, inner(scope), filtered);
}
function visited(walker, stmt, words, cwd2, scope, filtered) {
  const value = walker.visit({
    words,
    cwd: cwd2,
    vars: scope.vars,
    environment: exportedEnvironment(scope),
    filtered,
    variant: walker.variant,
    depth: walker.depth,
    machine: walker.machine,
    repeated: walker.repeated,
    stmt,
    path: [...walker.path],
    substitution: walker.substitution,
    source: walker.source
  });
  if (value === void 0) return true;
  walker.stop = { kind: "stopped", value };
  return false;
}
function defineAliases(walker, words, scope) {
  for (const { node } of words.slice(1)) {
    const definition = /^([^=\s/$`'"]+)=(.*)$/s.exec(
      wordValue(walker.source, node, scope) ?? ""
    );
    if (definition) scope.lineAliases.set(definition[1], definition[2]);
  }
}
function aliasCommand(source, args, scope) {
  const name = (word) => {
    const [part, ...others] = word?.parts ?? [];
    return part?.type === "Lit" && others.length === 0 ? part.value : void 0;
  };
  const expanded = /* @__PURE__ */ new Map();
  let at = 0;
  for (; ; ) {
    const word = name(args[at]);
    const value = word === void 0 ? void 0 : scope.aliases.get(word);
    if (word === void 0 || value === void 0) break;
    if (expanded.has(word))
      return unknownText(args.map((arg) => sourceOf(source, arg)).join(" "));
    expanded.set(word, value);
    at += 1;
    if (!/[ \t]$/.test(value)) break;
  }
  if (expanded.size === 0) return null;
  return {
    kind: "alias",
    expanded,
    command: [
      ...expanded.values(),
      ...args.slice(at).map((word) => sourceOf(source, word))
    ].join(" ")
  };
}
function arrayCommand(source, args, scope) {
  const [first, ...rest] = args;
  if (first === void 0) return null;
  const words = rest.map((word) => sourceOf(source, word));
  const [part, ...others] = first.parts;
  const expansion = part?.type === "DblQuoted" && part.parts.length === 1 ? part.parts[0] : part;
  if (others.length > 0 || expansion?.type !== "ParamExp") return null;
  const index = expansion.index;
  if (index?.type !== "Word" || sourceOf(source, index) !== "@" || expansion.excl || expansion.length || expansion.slice !== null || expansion.repl !== null || expansion.exp !== null)
    return null;
  const elements = scope.arrays.get(expansion.param?.value ?? "");
  if (elements === void 0) return null;
  return [...elements.map(quote), ...words].join(" ");
}
function programFields(source, word, scope, variant) {
  const fields = [];
  let field = "";
  let open = false;
  let split = false;
  for (const [i, part] of word.parts.entries()) {
    if (part.type === "Lit") {
      const bare = part.value.replaceAll(/\\./gs, "");
      if (GLOB.test(bare) || variant !== "sh" && BRACE_EXPANSION.test(bare))
        return "pattern";
      const value = i === 0 ? wordValue(source, { parts: [part] }, scope) : unescape(part.value);
      if (value === null) return null;
      field += value;
      open = true;
    } else if (part.type === "ExtGlob") return "pattern";
    else if (part.type === "SglQuoted" || part.type === "DblQuoted") {
      const value = wordValue(source, { parts: [part] }, scope);
      if (value === null) return null;
      field += value;
      open = true;
    } else if (variant !== "zsh" && (part.type === "ParamExp" || part.type === "ArithmExp")) {
      const value = wordValue(source, { parts: [part] }, scope);
      if (value === null) return null;
      if (scope.vars.has("IFS") || GLOB.test(value)) return "pattern";
      const [first = "", ...rest] = value.split(BLANKS);
      split ||= rest.length > 0 || value === "";
      field += first;
      open ||= first !== "";
      for (const piece of rest) {
        if (open) fields.push(field);
        field = piece;
        open = piece !== "";
      }
    } else return null;
  }
  if (open) fields.push(field);
  return split ? fields : null;
}
function expandedProgram(walker, before, words, scope) {
  const [program2, ...rest] = words;
  if (program2 === void 0) return null;
  const fields = programFields(
    walker.source,
    program2.node,
    scope,
    walker.variant
  );
  if (fields === null) return null;
  const operands = rest.map(({ node }) => sourceOf(walker.source, node));
  return fields === "pattern" ? unknownProgram(
    [...before, sourceOf(walker.source, program2.node), ...operands].join(
      " "
    )
  ) : [...before, ...fields.map(quote), ...operands].join(" ");
}
function reread(walker, script, scope, filtered) {
  if (walker.rereads >= NESTED_DEPTH) {
    walker.stop = { kind: "unwalked", reason: "depth", script };
    return;
  }
  const result = walkScript(script, walker.variant, scope, {
    visit: walker.visit,
    onScript: walker.onScript,
    depth: walker.depth,
    filtered,
    machine: walker.machine,
    repeated: walker.repeated,
    rereads: walker.rereads + 1,
    loops: walker.loops
  });
  if (result.kind !== "finished") walker.stop = result;
}
function nested(walker, script, variant, place2, filtered) {
  if (typeof script !== "string") {
    walker.stop = script;
    return;
  }
  if (walker.depth >= NESTED_DEPTH) {
    walker.stop = { kind: "unwalked", reason: "depth", script };
    return;
  }
  const result = walkScript(
    script,
    variant,
    startScope(place2.cwd, place2.environment),
    {
      visit: walker.visit,
      onScript: walker.onScript,
      depth: walker.depth + 1,
      filtered,
      machine: place2.machine,
      repeated: walker.repeated || place2.repeated,
      rereads: 0,
      loops: walker.loops
    }
  );
  if (result.kind !== "finished") walker.stop = result;
}
function runs(walker, stmt, words, cwd2, scope, filtered, stdin2) {
  const name = words[0]?.text.split("/").at(-1) ?? "";
  const shell = SHELL_LANGUAGES.get(name);
  if (shell !== void 0) {
    const environment = processEnvironment(
      exportedEnvironment(scope),
      prefixWords(walker.source, stmt, words[0]?.node, scope)
    );
    nestedShell(
      walker,
      stmt,
      words,
      shell,
      { cwd: cwd2, environment, machine: walker.machine, repeated: false },
      scope,
      filtered,
      stdin2
    );
    return;
  }
  const texts = words.map(({ node, text: text2 }) => ({
    text: text2,
    value: wordValue(walker.source, node, scope)
  }));
  const written = (i) => sourceOf(walker.source, words[i].node);
  if (name === "find") {
    for (let i = 1; i < words.length; i += 1) {
      const where = FIND_RUNS.get(words[i].text);
      if (where === void 0) continue;
      const end = words.findIndex(
        ({ text: text2 }, j) => j > i && (text2 === ";" || text2 === "+")
      );
      const command3 = words.slice(i + 1, end === -1 ? words.length : end);
      started(
        walker,
        stmt,
        command3,
        where === "here" ? cwd2 : null,
        scope,
        filtered,
        stdin2
      );
      if (walker.stop || end === -1) return;
      i = end;
    }
  } else if (name === "xargs") {
    const after = unwrap(XARGS, texts, 1, written);
    if (after?.kind === "unknown")
      walker.stop = unknownOption(words.map((_, i) => written(i)).join(" "));
    else if (after?.kind === "next")
      started(walker, stmt, words.slice(after.at), cwd2, scope, filtered, false);
  } else if (name === "ssh") {
    const after = unwrap(SSH, texts, 1, written);
    if (after?.kind === "unknown")
      walker.stop = unknownOption(words.map((_, i) => written(i)).join(" "));
    if (after?.kind !== "next") return;
    const command3 = words.slice(after.at);
    const script = command3.length > 0 ? joinedScript(walker.source, command3, scope) : stdin2 ? shellStdin(walker.source, stmt, scope) ?? walker.piped.get(stmt) ?? null : null;
    if (script !== null) nested(walker, script, "bash", elsewhere, filtered);
  } else if (name === "watch") {
    const after = unwrap(WATCH, texts, 1, written);
    if (after?.kind === "unknown")
      walker.stop = unknownOption(words.map((_, i) => written(i)).join(" "));
    if (after?.kind !== "next" || after.at >= words.length) return;
    nested(
      walker,
      joinedScript(walker.source, words.slice(after.at), scope),
      "sh",
      {
        cwd: cwd2,
        environment: exportedEnvironment(scope),
        machine: walker.machine,
        repeated: true
      },
      filtered
    );
  } else if (RUNNERS.has(name)) {
    if (!words.slice(1).some(({ text: text2 }) => SHELL_MODE_WORD.test(text2))) return;
    const script = runnerScript(
      walker,
      words,
      texts,
      RUNNERS.get(name),
      cwd2,
      scope
    );
    if (script.kind === "unwalked") walker.stop = script;
    else if (script.kind === "script")
      nested(
        walker,
        script.script,
        "sh",
        {
          cwd: script.cwd,
          environment: exportedEnvironment(scope),
          machine: walker.machine,
          repeated: false
        },
        filtered
      );
  } else if (name === "docker") {
    const after = dockerCommand(texts, written);
    if (after?.kind === "unknown") {
      walker.stop = unknownOption(words.map((_, i) => written(i)).join(" "));
      return;
    }
    if (after?.kind !== "next" || after.at >= words.length) return;
    const command3 = words.slice(after.at);
    const found = program(
      walker.source,
      command3.map(({ node }) => node),
      scope
    );
    if (found.kind === "unwalked") {
      walker.stop = found;
      return;
    }
    const shell2 = found.kind === "words" ? SHELL_LANGUAGES.get(found.words[0]?.text.split("/").at(-1) ?? "") : void 0;
    if (found.kind === "words" && shell2 !== void 0)
      nestedShell(
        walker,
        stmt,
        found.words,
        shell2,
        elsewhere,
        scope,
        filtered,
        stdin2
      );
    else contained(walker, stmt, command3, scope, filtered, stdin2);
  }
}
function runnerScript(walker, words, texts, [options, subcommand, exec], cwd2, scope) {
  const written = (i) => sourceOf(walker.source, words[i].node);
  const command3 = () => words.map((_, i) => written(i)).join(" ");
  let after = unwrap(options, texts, 1, written);
  if (after?.kind === "unknown") return unknownOption(command3());
  if (after?.kind !== "next") return { kind: "none" };
  let folders = after.folders;
  if (subcommand !== void 0 && exec !== void 0) {
    if (texts[after.at]?.text !== subcommand) return { kind: "none" };
    after = unwrap(exec, texts, after.at + 1, written);
    if (after?.kind === "unknown") return unknownOption(command3());
    if (after?.kind !== "next") return { kind: "none" };
    folders = [...folders, ...after.folders];
  }
  const { shellMode, at } = after;
  const start = moved(cwd2, folders);
  if (shellMode.kind === "call")
    return {
      kind: "script",
      script: shellMode.script ?? unknownText(command3()),
      cwd: start
    };
  if (shellMode.kind === "off" || at >= words.length) return { kind: "none" };
  return {
    kind: "script",
    script: joinedScript(walker.source, words.slice(at), scope),
    cwd: start
  };
}
function contained(walker, stmt, words, scope, filtered, stdin2) {
  const { depth, machine } = walker;
  walker.depth = depth + 1;
  walker.machine = "other";
  started(
    walker,
    stmt,
    words,
    null,
    { ...inner(scope), exported: /* @__PURE__ */ new Set() },
    filtered,
    stdin2
  );
  walker.depth = depth;
  walker.machine = machine;
}
function started(walker, stmt, words, cwd2, scope, filtered, stdin2) {
  const child = { ...inner(scope), cwd: cwd2 };
  const found = program(
    walker.source,
    words.map(({ node }) => node),
    child
  );
  if (found.kind === "unwalked") {
    walker.stop = found;
    return;
  }
  if (found.kind === "split") {
    reread(walker, found.script, child, filtered);
    return;
  }
  if (found.words.length === 0) return;
  const expanded = expandedProgram(
    walker,
    words.slice(0, words.length - found.words.length).map(({ node }) => sourceOf(walker.source, node)),
    found.words,
    child
  );
  if (typeof expanded === "string") {
    reread(walker, expanded, child, filtered);
    return;
  }
  if (expanded !== null) {
    walker.stop = expanded;
    return;
  }
  if (!visited(walker, stmt, found.words, found.cwd, child, filtered)) return;
  runs(walker, stmt, found.words, found.cwd, child, filtered, stdin2);
}
function changesFolder(walker, body, scope) {
  let changes = false;
  walk(body, (child) => {
    if (changes) return false;
    if (child.type !== "CallExpr") return;
    const name = programWords(
      program(walker.source, child.args, { cwd: null, vars: /* @__PURE__ */ new Map() })
    )[0]?.text ?? "";
    changes = name === "cd" || FOLDER_STACK.has(name) || scope.movers.has(name);
    return;
  });
  return changes;
}
function changeFolder(walker, words, scope) {
  const target = words.slice(1).find((word) => word.text !== "--" && !/^-[qsLP]+$/.test(word.text));
  const folder = target ? wordValue(walker.source, target.node, scope) : homedir();
  if (folder === null || folder === "-") scope.cwd = null;
  else if (isAbsolute(folder)) scope.cwd = resolve(folder);
  else scope.cwd = scope.cwd === null ? null : resolve(scope.cwd, folder);
}
function literalOutput(walker, stmt, scope) {
  if (stmt?.cmd?.type !== "CallExpr") return null;
  const [name, ...operands] = programWords(
    program(walker.source, stmt.cmd.args, scope)
  );
  if (name?.text === "cat")
    return operands.length === 0 ? shellStdin(walker.source, stmt, scope) : null;
  const values2 = operands.map(
    (word) => wordValue(walker.source, word.node, scope)
  );
  if (!values2.every((value) => value !== null)) return null;
  if (name?.text === "echo")
    return values2.some((value) => value.startsWith("-")) ? null : `${values2.join(" ")}
`;
  if (name?.text !== "printf") return null;
  const [format, ...rest] = values2;
  if (format === "%s") return rest.join("");
  if (format === String.raw`%s\n`)
    return rest.map((value) => `${value}
`).join("");
  return format !== void 0 && rest.length === 0 && !format.includes("%") ? unescapeAnsiC(format) : null;
}
function stdinScript(source, stmt) {
  const redirect = stdinRedirect(stmt);
  if ((redirect?.op === RedirOperator.Hdoc || redirect?.op === RedirOperator.DashHdoc) && redirect.hdoc)
    return heredocBody(source, redirect.hdoc);
  if (redirect?.op === RedirOperator.WordHdoc && redirect.word)
    return scriptText(source, redirect.word);
  return null;
}
function shellStdin(source, stmt, scope) {
  const redirect = stdinRedirect(stmt);
  if (redirect === void 0) return null;
  if ((redirect.op === RedirOperator.Hdoc || redirect.op === RedirOperator.DashHdoc) && redirect.hdoc) {
    const body = heredocBody(source, redirect.hdoc);
    const quoted = redirect.word?.parts.some(
      (part) => part.type !== "Lit" || part.value.includes("\\")
    );
    return quoted ? body : heredocValue(source, redirect.hdoc, scope) ?? unknownText(body.trimEnd());
  }
  if (redirect.op === RedirOperator.WordHdoc && redirect.word)
    return wordValue(source, redirect.word, scope) ?? unknownText(sourceOf(source, redirect.word));
  return unknownText(sourceOf(source, redirect));
}
function heredocValue(source, word, scope) {
  let out = "";
  for (const part of word.parts) {
    const value = part.type === "Lit" ? part.value.replaceAll(
      /\\([$`\\\n])/g,
      (_, ch) => ch === "\n" ? "" : ch
    ) : part.type === "ParamExp" ? paramValue(source, part, scope) : arithmExpansion(source, part, scope);
    if (value === null) return null;
    out += value;
  }
  return out;
}
function prefixWords(source, stmt, program2, scope) {
  const cmd = stmt.cmd;
  if (cmd?.type !== "CallExpr") return [];
  const at = program2 === void 0 ? cmd.args.length : cmd.args.indexOf(program2);
  return [
    ...cmd.assigns.map((assign) => {
      const text2 = sourceOf(source, assign);
      if (assign.name === null || assign.array !== null)
        return { text: text2, value: null };
      const value = assign.value ? wordValue(source, assign.value, scope) : "";
      return {
        text: text2,
        value: value === null ? null : `${assign.name.value}=${value}`
      };
    }),
    ...cmd.args.slice(0, at).map((word) => ({
      text: wordValue(source, word, scope) ?? scriptText(source, word),
      value: wordValue(source, word, scope)
    }))
  ];
}
function nestedShell(walker, stmt, words, variant, place2, scope, filtered, stdin2) {
  let runsString = false;
  let readsStdin = false;
  let pipefail = false;
  let operand;
  for (let i = 1; i < words.length; i += 1) {
    const text2 = words[i].text;
    if (text2 === "--" || text2 === "-") {
      operand = words[i + 1];
      break;
    }
    if (SHELL_VALUE_OPTIONS.has(text2)) {
      i += 1;
      continue;
    }
    if (LONG_OPTION.test(text2)) continue;
    if (/^[-+][A-Za-z]+$/.test(text2)) {
      if (text2.startsWith("-") && text2.includes("c")) runsString = true;
      if (text2.startsWith("-") && text2.includes("s")) readsStdin = true;
      const names = words.slice(i + 1, i + 1 + (text2.match(/[oO]/g)?.length ?? 0)).map((word) => word.text);
      if (text2.startsWith("-") && names.includes("pipefail")) pipefail = true;
      i += names.length;
      continue;
    }
    operand = words[i];
    break;
  }
  if (runsString) {
    if (operand === void 0) return;
    const script2 = wordValue(walker.source, operand.node, scope);
    nested(
      walker,
      script2 === null ? unknownText(sourceOf(walker.source, operand.node)) : pipefail ? `set -o pipefail
${script2}` : script2,
      variant,
      place2,
      filtered
    );
    return;
  }
  if (operand !== void 0 && !readsStdin || !stdin2) return;
  const script = shellStdin(walker.source, stmt, scope) ?? walker.piped.get(stmt) ?? null;
  if (script !== null) nested(walker, script, variant, place2, filtered);
}
var unquote, noOperands, assignments, DURATION, duration, plain, PRECOMMANDS, SHELL_PRECOMMANDS, HELP, TIME, timeout, WRAPPERS, XARGS, SSH, WATCH, NPM_CONFIG, NPM_OPTIONS, NPM_EXEC, PNPM_EXEC, RUNNERS, SHELL_MODE_WORD, FIND_RUNS, DOCKER_RUN, DOCKER_GLOBAL_FLAGS, LANGUAGES, startRuntime, ShellParser, parser, sourceOf, startScope, inner, unescape, unescapeDouble, ANSI_C, ANSI_C_ESCAPE, unescapeAnsiC, ARITHMETIC, unknownText, unknownOption, unknownProgram, NESTED_DEPTH, SHELL_LANGUAGES, STDOUT_TO_FILE, ALL_TO_FILE, LOOP_WALKS, literalItem, ENV_VALUE_FLAGS, programWords, GLOB, BRACE_EXPANSION, BLANKS, elsewhere, FOLDER_STACK, STDIN_REDIRECTS, stdinRedirect, SHELL_VALUE_OPTIONS, LONG_OPTION;
var init_shell_lex = __esm({
  "shell-lex.ts"() {
    "use strict";
    init_sync();
    init_shlex();
    init_sh_wasm();
    unquote = (word) => word.replace(/^(['"])(.*)\1$/s, "$2");
    noOperands = (_words, i) => i;
    assignments = (pattern) => (words, i) => {
      let j = i;
      while (j < words.length && pattern.test(unquote(words[j].text))) j += 1;
      return j;
    };
    DURATION = /^(?:\d+(?:\.\d+)?[smhd]?|\$\{?[A-Za-z_]\w*\}?)$/;
    duration = (words, i) => i < words.length && DURATION.test(unquote(words[i].text)) ? i + 1 : null;
    plain = (path) => ({
      flags: "",
      values: "",
      optional: "",
      long: [],
      longValues: [],
      obsolete: /(?!)/,
      operands: noOperands,
      path,
      folder: [],
      split: [],
      none: [],
      call: [],
      shell: []
    });
    PRECOMMANDS = [
      ["command", { ...plain(false), flags: "p", none: ["-v", "-V"] }],
      ["builtin", plain(false)],
      ["noglob", plain(false)],
      ["nocorrect", plain(false)]
    ];
    SHELL_PRECOMMANDS = new Map([
      ...PRECOMMANDS,
      ["time", plain(false)]
    ]);
    HELP = ["--help", "--version"];
    TIME = {
      ...plain(true),
      flags: "ahlpqv",
      values: "fo",
      long: ["--append", "--portability", "--quiet", "--verbose"],
      longValues: ["--format", "--output"],
      none: ["-V", ...HELP]
    };
    timeout = {
      ...plain(true),
      flags: "fpv",
      values: "ks",
      long: ["--foreground", "--preserve-status", "--verbose"],
      longValues: ["--kill-after", "--signal"],
      operands: duration,
      none: HELP
    };
    WRAPPERS = new Map([
      ...PRECOMMANDS,
      ["exec", { ...plain(false), flags: "cl", values: "a" }],
      ["time", TIME],
      ["timeout", timeout],
      ["gtimeout", timeout],
      // GNU and BSD nice: -n N, --adjustment=N and the old -N; GNU's nice.c also reads --N
      // and -+N, a sign and then digits.
      [
        "nice",
        {
          ...plain(true),
          values: "n",
          obsolete: /^-[-+]?\d+$/,
          longValues: ["--adjustment"],
          none: HELP
        }
      ],
      [
        "env",
        {
          ...plain(true),
          flags: "iv0",
          values: "uCPS",
          // GNU env's signal options take a value only after `=`.
          long: [
            "-",
            "--ignore-environment",
            "--null",
            "--debug",
            "--block-signal",
            "--default-signal",
            "--ignore-signal",
            "--list-signal-handling"
          ],
          longValues: ["--unset", "--chdir", "--split-string"],
          operands: assignments(/^[^=]+=/),
          folder: ["-C", "--chdir"],
          split: ["-S", "--split-string"],
          none: HELP
        }
      ],
      ["caffeinate", { ...plain(true), flags: "dimsu", values: "tw" }],
      ["nohup", plain(true)],
      [
        "sudo",
        {
          ...plain(true),
          flags: "AbBEHiknNPSs",
          values: "CDghpRrTtUu",
          long: [
            "--askpass",
            "--background",
            "--bell",
            "--login",
            "--no-update",
            "--non-interactive",
            "--preserve-env",
            "--preserve-groups",
            "--reset-timestamp",
            "--set-home",
            "--shell",
            "--stdin"
          ],
          longValues: [
            "--chdir",
            "--chroot",
            "--close-from",
            "--command-timeout",
            "--group",
            "--host",
            "--other-user",
            "--prompt",
            "--role",
            "--type",
            "--user"
          ],
          operands: assignments(/^[A-Za-z_]\w*=/),
          folder: ["-D", "--chdir"],
          // sudoedit's files, a list or a check of what may run, and a timestamp's removal.
          none: [
            "-e",
            "-K",
            "-l",
            "-V",
            "-v",
            "--edit",
            "--list",
            "--remove-timestamp",
            "--validate",
            ...HELP
          ]
        }
      ]
    ]);
    XARGS = {
      ...plain(true),
      flags: "0oprtx",
      values: "EIJLnPRSsad",
      optional: "eil",
      long: [
        "--null",
        "--no-run-if-empty",
        "--verbose",
        "--interactive",
        "--exit",
        "--open-tty",
        "--show-limits",
        "--eof",
        "--replace",
        "--max-lines"
      ],
      longValues: [
        "--arg-file",
        "--delimiter",
        "--max-args",
        "--max-procs",
        "--max-chars",
        "--process-slot-var"
      ],
      none: HELP
    };
    SSH = {
      ...plain(true),
      flags: "46AaCfGgKkMNnqsTtVvXxYy",
      values: "BbcDEeFIiJLlmOoPpQRSWw",
      operands: (words, i) => i < words.length ? i + 1 : null
    };
    WATCH = {
      ...plain(true),
      flags: "bcdeghprtwxC",
      values: "nq",
      long: [
        "--beep",
        "--color",
        "--no-color",
        "--differences",
        "--errexit",
        "--chgexit",
        "--no-title",
        "--exec",
        "--precise",
        "--no-wrap",
        "--no-rerun"
      ],
      longValues: ["--interval", "--equexit"],
      none: HELP
    };
    NPM_CONFIG = {
      flags: "sqd",
      long: [
        "--silent",
        "--quiet",
        "--prefer-offline",
        "--prefer-online",
        "--offline"
      ],
      longValues: ["--loglevel", "--registry", "--cache", "--userconfig"]
    };
    NPM_OPTIONS = {
      flags: `y${NPM_CONFIG.flags}`,
      long: [
        "--yes",
        "--no",
        "--workspaces",
        "--include-workspace-root",
        ...NPM_CONFIG.long
      ]
    };
    NPM_EXEC = {
      ...plain(true),
      ...NPM_OPTIONS,
      values: "pwc",
      longValues: ["--package", "--workspace", "--call", ...NPM_CONFIG.longValues],
      call: ["-c", "--call"]
    };
    PNPM_EXEC = {
      ...plain(true),
      flags: "rc",
      values: "F",
      long: [
        "--recursive",
        "--parallel",
        "--no-reporter-hide-prefix",
        "--report-summary",
        "--shell-mode"
      ],
      longValues: ["--resume-from", "--filter"],
      shell: ["-c", "--shell-mode"]
    };
    RUNNERS = /* @__PURE__ */ new Map([
      ["npx", [NPM_EXEC]],
      [
        "npm",
        [
          {
            ...plain(true),
            ...NPM_OPTIONS,
            values: "w",
            longValues: ["--workspace", ...NPM_CONFIG.longValues]
          },
          "exec",
          NPM_EXEC
        ]
      ],
      // pnpx is pnpm dlx (pnpm.io/cli/dlx).
      [
        "pnpx",
        [
          {
            ...plain(true),
            flags: "cs",
            long: ["--shell-mode", "--silent"],
            longValues: ["--package", "--allow-build"],
            shell: ["-c", "--shell-mode"]
          }
        ]
      ],
      [
        "pnpm",
        [
          {
            ...plain(true),
            flags: "rw",
            values: "CF",
            long: ["--recursive", "--workspace-root"],
            longValues: ["--dir", "--filter"],
            folder: ["-C", "--dir"]
          },
          "exec",
          PNPM_EXEC
        ]
      ]
    ]);
    SHELL_MODE_WORD = /^-[A-Za-z]*c|^--(?:call|shell-mode)(?:=|$)/;
    FIND_RUNS = /* @__PURE__ */ new Map([
      ["-exec", "here"],
      ["-ok", "here"],
      ["-execdir", "file"],
      ["-okdir", "file"]
    ]);
    DOCKER_RUN = {
      ...plain(true),
      flags: "dPiqt",
      values: "acehlmpuvw",
      long: [
        "--detach",
        "--disable-content-trust",
        "--init",
        "--interactive",
        "--no-healthcheck",
        "--oom-kill-disable",
        "--privileged",
        "--publish-all",
        "--quiet",
        "--read-only",
        "--rm",
        "--sig-proxy",
        "--tty",
        "--use-api-socket"
      ],
      longValues: [
        "--add-host",
        "--annotation",
        "--attach",
        "--blkio-weight",
        "--blkio-weight-device",
        "--cap-add",
        "--cap-drop",
        "--cgroup-parent",
        "--cgroupns",
        "--cidfile",
        "--cpu-count",
        "--cpu-percent",
        "--cpu-period",
        "--cpu-quota",
        "--cpu-rt-period",
        "--cpu-rt-runtime",
        "--cpu-shares",
        "--cpus",
        "--cpuset-cpus",
        "--cpuset-mems",
        "--detach-keys",
        "--device",
        "--device-cgroup-rule",
        "--device-read-bps",
        "--device-read-iops",
        "--device-write-bps",
        "--device-write-iops",
        "--dns",
        "--dns-option",
        "--dns-search",
        "--domainname",
        "--entrypoint",
        "--env",
        "--env-file",
        "--expose",
        "--gpus",
        "--group-add",
        "--health-cmd",
        "--health-interval",
        "--health-retries",
        "--health-start-interval",
        "--health-start-period",
        "--health-timeout",
        "--hostname",
        "--io-maxbandwidth",
        "--io-maxiops",
        "--ip",
        "--ip6",
        "--ipc",
        "--isolation",
        "--kernel-memory",
        "--label",
        "--label-file",
        "--link",
        "--link-local-ip",
        "--log-driver",
        "--log-opt",
        "--mac-address",
        "--memory",
        "--memory-reservation",
        "--memory-swap",
        "--memory-swappiness",
        "--mount",
        "--name",
        "--net",
        "--net-alias",
        "--network",
        "--network-alias",
        "--oom-score-adj",
        "--pid",
        "--pids-limit",
        "--platform",
        "--publish",
        "--pull",
        "--restart",
        "--runtime",
        "--security-opt",
        "--shm-size",
        "--stop-signal",
        "--stop-timeout",
        "--storage-opt",
        "--sysctl",
        "--tmpfs",
        "--ulimit",
        "--user",
        "--userns",
        "--uts",
        "--volume",
        "--volume-driver",
        "--volumes-from",
        "--workdir"
      ],
      operands: (words, i) => i < words.length ? i + 1 : null,
      none: ["--help"]
    };
    DOCKER_GLOBAL_FLAGS = /* @__PURE__ */ new Set(["-D", "--debug", "--tls", "--tlsverify"]);
    LANGUAGES = {
      bash: LangVariant.LangBash,
      sh: LangVariant.LangPOSIX,
      zsh: LangVariant.LangZsh,
      ksh: LangVariant.LangMirBSDKorn
    };
    startRuntime = () => getProcessor(wasm());
    ShellParser = class {
      // The runtime of the next parse: the one the last parse ran on, or a new one.
      #next = () => processor;
      parse(text2, variant) {
        const processor2 = this.#next();
        this.#next = () => processor2;
        try {
          return processor2(text2, { variant: LANGUAGES[variant] });
        } catch (error) {
          if (!(error instanceof ParseError || error instanceof ShSyntaxError))
            this.#next = startRuntime;
          throw error;
        }
      }
    };
    parser = new ShellParser();
    sourceOf = (source, node) => source.subarray(node.start, node.end).toString();
    startScope = (cwd2, environment) => ({
      cwd: cwd2,
      vars: new Map(environment),
      exported: new Set(environment.keys()),
      aliases: /* @__PURE__ */ new Map(),
      lineAliases: /* @__PURE__ */ new Map(),
      arrays: /* @__PURE__ */ new Map(),
      movers: /* @__PURE__ */ new Set()
    });
    inner = (scope) => ({
      cwd: scope.cwd,
      vars: new Map(scope.vars),
      exported: new Set(scope.exported),
      aliases: new Map(scope.aliases),
      lineAliases: new Map(scope.lineAliases),
      arrays: new Map(scope.arrays),
      movers: new Set(scope.movers)
    });
    unescape = (text2) => text2.replaceAll(/\\(.)/gs, (_, ch) => ch === "\n" ? "" : ch);
    unescapeDouble = (text2) => text2.replaceAll(/\\([$`"\\\n])/g, (_, ch) => ch === "\n" ? "" : ch);
    ANSI_C = {
      a: "\x07",
      b: "\b",
      e: "\x1B",
      E: "\x1B",
      f: "\f",
      n: "\n",
      r: "\r",
      t: "	",
      v: "\v",
      "\\": "\\",
      "'": "'",
      '"': '"',
      "?": "?"
    };
    ANSI_C_ESCAPE = /\\(?:([0-7]{1,3})|x([\dA-Fa-f]{1,2})|u([\dA-Fa-f]{1,4})|U([\dA-Fa-f]{1,8})|c(.)|(.))/gs;
    unescapeAnsiC = (text2) => text2.replaceAll(
      ANSI_C_ESCAPE,
      (escape, octal, hex, u4, u8, control, other) => {
        if (octal !== void 0)
          return String.fromCharCode(Number.parseInt(octal, 8) & 255);
        if (hex !== void 0)
          return String.fromCharCode(Number.parseInt(hex, 16));
        const point = u4 ?? u8;
        if (point !== void 0) {
          const code = Number.parseInt(point, 16);
          return code <= 1114111 ? String.fromCodePoint(code) : escape;
        }
        if (control !== void 0)
          return control === "?" ? "\x7F" : String.fromCharCode(control.charCodeAt(0) & 31);
        return ANSI_C[other ?? ""] ?? escape;
      }
    ).split("\0")[0];
    ARITHMETIC = /* @__PURE__ */ new Map([
      [BinAritOperator.Add, (x, y) => x + y],
      [BinAritOperator.Sub, (x, y) => x - y],
      [BinAritOperator.Mul, (x, y) => x * y],
      [BinAritOperator.Quo, (x, y) => y === 0n ? null : x / y],
      [BinAritOperator.Rem, (x, y) => y === 0n ? null : x % y],
      [BinAritOperator.Pow, power]
    ]);
    unknownText = (script) => ({
      kind: "unwalked",
      reason: "unknown-text",
      script
    });
    unknownOption = (script) => ({
      kind: "unwalked",
      reason: "unknown-option",
      script
    });
    unknownProgram = (script) => ({
      kind: "unwalked",
      reason: "unknown-program",
      script
    });
    NESTED_DEPTH = 4;
    SHELL_LANGUAGES = /* @__PURE__ */ new Map([
      ["bash", "bash"],
      ["sh", "sh"],
      ["dash", "sh"],
      ["ash", "sh"],
      ["zsh", "zsh"],
      ["ksh", "ksh"],
      ["mksh", "ksh"],
      ["fish", "bash"]
    ]);
    STDOUT_TO_FILE = /* @__PURE__ */ new Set([
      RedirOperator.RdrOut,
      RedirOperator.AppOut,
      RedirOperator.RdrClob,
      RedirOperator.AppClob
    ]);
    ALL_TO_FILE = /* @__PURE__ */ new Set([
      RedirOperator.RdrAll,
      RedirOperator.RdrAllClob,
      RedirOperator.AppAll,
      RedirOperator.AppAllClob
    ]);
    LOOP_WALKS = 64;
    literalItem = (word) => word.parts.every(
      (part) => part.type === "SglQuoted" || part.type === "DblQuoted" || part.type === "Lit" && !/[*?[{]/.test(part.value)
    );
    ENV_VALUE_FLAGS = "CPS";
    programWords = (found) => found.kind === "words" ? found.words : [];
    GLOB = /[*?]|\[.*\]/;
    BRACE_EXPANSION = /\{[^{}]*(?:,|\.\.)[^{}]*\}/;
    BLANKS = /[ \t\n]+/;
    elsewhere = {
      cwd: null,
      environment: /* @__PURE__ */ new Map(),
      machine: "other",
      repeated: false
    };
    FOLDER_STACK = /* @__PURE__ */ new Set(["pushd", "popd"]);
    STDIN_REDIRECTS = /* @__PURE__ */ new Set([
      RedirOperator.RdrIn,
      RedirOperator.RdrInOut,
      RedirOperator.DplIn,
      RedirOperator.Hdoc,
      RedirOperator.DashHdoc,
      RedirOperator.WordHdoc
    ]);
    stdinRedirect = (stmt) => stmt.redirs.findLast(
      (redirect) => STDIN_REDIRECTS.has(redirect.op) && (redirect.n === null || redirect.n.value === "0")
    );
    SHELL_VALUE_OPTIONS = /* @__PURE__ */ new Set(["--rcfile", "--init-file", "--emulate"]);
    LONG_OPTION = /^(?:--|\+-)[A-Za-z][\w-]*$/;
  }
});

// shell-traps.ts
var shell_traps_exports = {};
__export(shell_traps_exports, {
  shellTrap: () => shellTrap
});
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir as homedir2, tmpdir } from "node:os";
import { dirname, join as join2, resolve as resolve2 } from "node:path";
import { parseArgs } from "node:util";
function firstOf(stmts, find) {
  let found;
  walk(stmts, (node, parent, prop) => {
    if (found !== void 0) return false;
    found = find(node, parent, prop);
    return found === void 0;
  });
  return found;
}
function modifiedVariable({ stmts }) {
  const found = firstOf(stmts, (node) => {
    if (node.type !== "Word" && node.type !== "DblQuoted") return void 0;
    for (const [i, part] of node.parts.entries()) {
      const next = node.parts[i + 1];
      const name2 = part.type === "ParamExp" && part.short && part.param?.value;
      if (!name2 || !/^(?:[A-Za-z_]\w*|\d)$/.test(name2) || next?.type !== "Lit")
        continue;
      const word = next.value.match(/^:([A-Za-z]\S*)/)?.[1];
      const modifier2 = word?.match(ZSH_MODIFIER)?.[0];
      if (word && modifier2)
        return {
          name: name2,
          suffix: word.match(/^[A-Za-z][\w.-]*/)?.[0] ?? word,
          modifier: modifier2
        };
    }
    return void 0;
  });
  if (!found) return null;
  const { name, suffix, modifier } = found;
  return `Blocked: zsh reads \`$${name}:${suffix}\` as \`$${name}\` with the \`:${modifier}\` modifier, so the value changes before the command runs. Write \`\${${name}}:${suffix}\`.`;
}
function assignedNames(node, source) {
  if (node.type === "Assign") return [node.name?.value ?? null];
  if (node.type === "WordIter")
    return [node.name, ...node.names].map((name) => name?.value ?? null);
  if (node.type !== "CallExpr") return [];
  const [program2, ...rest] = node.args.map((word) => literal(source, word));
  if (ZSH_DECLARATIONS.has(program2 ?? ""))
    return rest.map(
      (word) => word?.match(/^([A-Za-z_]\w*)(?:=|$)/)?.[1] ?? null
    );
  if (program2 !== "read") return [];
  const names = [];
  for (let i = 0; i < rest.length; i += 1) {
    const word = rest[i];
    if (word === "-d" || word === "-u") i += 1;
    else if (!word?.startsWith("-")) names.push(word?.split("?")[0] ?? null);
  }
  return names;
}
function reservedAssignment({ stmts, source }) {
  const name = firstOf(
    stmts,
    (node) => assignedNames(node, source).find((name2) => ZSH_RESERVED.has(name2 ?? ""))
  );
  if (!name) return null;
  return name === "status" ? "Blocked: zsh keeps `status` for the last exit code and makes it read-only, so this assignment fails. Use another name, such as `run_state`." : "Blocked: zsh ties `path` to PATH, so this assignment replaces PATH and the commands after it are not found. Use another name, such as `file_path`.";
}
function holder(node, prop) {
  if (node.type === "DblQuoted") return "double";
  if (node.type === "CmdSubst" || node.type === "ProcSubst") return "script";
  return prop === "hdoc" ? "heredoc" : void 0;
}
function backtick({ stmts }) {
  const holders = [];
  let quoted = false;
  let heredoc = false;
  walk(stmts, {
    enter(node, _parent, prop) {
      if (node.type === "CmdSubst" && node.backquotes) {
        if (holders.includes("heredoc")) heredoc = true;
        else if (holders.findLast(Boolean) === "double") quoted = true;
      }
      holders.push(holder(node, prop));
      return !heredoc;
    },
    exit() {
      holders.pop();
      return !heredoc;
    }
  });
  if (heredoc) return BACKTICK_IN_HEREDOC;
  return quoted ? BACKTICK_IN_QUOTES : null;
}
function pipestatus({ stmts, variant }) {
  if (variant !== "bash" && variant !== "zsh") return null;
  const { name, reason } = OTHER_PIPESTATUS[variant];
  return firstOf(
    stmts,
    (node) => node.type === "ParamExp" && node.param?.value === name ? reason : void 0
  ) ?? null;
}
function optionSetBefore({ stmts, source }, at, option) {
  return firstOf(stmts, (node) => {
    if (node.type !== "CallExpr" || node.start >= at) return void 0;
    const [name, ...words] = node.args.map(
      (word) => literal(source, word)?.toLowerCase().replaceAll("_", "") ?? ""
    );
    if (!OPTION_COMMANDS.has(name ?? "")) return void 0;
    return name === "emulate" || words.includes(name === "setopt" ? option : `no${option}`) ? true : void 0;
  }) ?? false;
}
function bareQualifier(script) {
  const remedy = "the word matches nothing, and a loop runs once on the literal pattern. Use find <dir> -maxdepth 1, or ls -A <dir> | while read -r n.";
  return firstOf(script.stmts, (node, parent, prop) => {
    if (node.type !== "Word" || parent?.type === "Assign" && prop === "value")
      return void 0;
    const last = node.parts.at(-1);
    const before = node.parts.at(-2);
    if (last?.type !== "Lit" || before?.type !== "Lit") return void 0;
    const qualifier = last.value.match(/^\(([^)]*)\)$/)?.[1];
    const globbed = node.parts.some(
      (part) => part !== last && part.type === "Lit" && /[*?\]]/.test(part.value.replaceAll(/\\./gs, ""))
    );
    if (qualifier === void 0 || !globbed) return void 0;
    const prefix = script.source.subarray(node.start, last.start).toString();
    if (qualifier.startsWith("#q"))
      return optionSetBefore(script, last.start, "extendedglob") ? void 0 : `Blocked: \`${prefix}(${qualifier})\` needs extendedglob, which is off here, so ${remedy}`;
    if (!QUALIFIER.test(qualifier) || optionSetBefore(script, last.start, "bareglobqual"))
      return void 0;
    return `Blocked: the Bash tool's zsh runs with NO_BARE_GLOB_QUAL, so \`(${qualifier})\` in \`${prefix}(${qualifier})\` is not a glob qualifier: ${remedy}`;
  }) ?? null;
}
function trap(script) {
  const zsh = script.variant === "zsh";
  const checks = [
    ...zsh ? [modifiedVariable, reservedAssignment] : [],
    backtick,
    pipestatus,
    ...zsh && script.depth === 0 ? [bareQualifier] : []
  ];
  for (const check of checks) {
    const reason = check(script);
    if (reason) return reason;
  }
  return null;
}
function sedAt(words) {
  if (words[0]?.text.split("/").at(-1) === "fd") return words.findIndex(isSed);
  return words[0] !== void 0 && isSed(words[0]) ? 0 : -1;
}
function sedInPlace(call2) {
  if (call2.machine === "other") return void 0;
  const at = sedAt(call2.words);
  if (at === -1) return void 0;
  for (let k = at + 1; k < call2.words.length; k += 1) {
    const word = call2.words[k].text;
    if (word === "-e" || word === "-f") {
      k += 1;
      continue;
    }
    if (word.startsWith("--in-place")) return SED_IN_PLACE;
    if (!word.startsWith("-")) return void 0;
    if (/^-[A-Za-dg-z]*i$/.test(word)) return SED_IN_PLACE;
  }
  return void 0;
}
function runs2(call2, node, test) {
  let found = false;
  walk(node, (child) => {
    if (found) return false;
    found = child.type === "CallExpr" && test(programWords2(argTexts(call2, child.args)));
    return !found;
  });
  return found;
}
function loopsAround(call2) {
  const loops = [];
  const paths = [call2.path];
  for (let around = call2.substitution; around; around = around.outer)
    paths.push(around.path);
  for (const path of paths)
    for (const [i, frame] of path.entries()) {
      if (i === 0 || frame.kind !== "list") continue;
      let holder2 = frameStmt(path[i - 1])?.cmd;
      if (holder2?.type === "TimeClause" || holder2?.type === "CoprocClause")
        holder2 = holder2.stmt?.cmd;
      else if (holder2?.type === "FuncDecl") holder2 = holder2.body?.cmd;
      if (holder2?.type === "WhileClause" && (holder2.cond === frame.list || holder2.do === frame.list))
        loops.push(holder2);
      else if (holder2?.type === "ForClause" && holder2.do === frame.list)
        loops.push(holder2);
    }
  return loops;
}
function piped(call2, side) {
  const top = pipeTop(call2);
  if (top === null) return [];
  return call2.path.slice(top).flatMap((frame) => {
    if (frame.kind !== "binary" || !isPipe(frame.cmd)) return [];
    if (side === "after")
      return frame.side === "x" && frame.cmd.y ? [frame.cmd.y] : [];
    return frame.side === "y" && frame.cmd.x ? [frame.cmd.x] : [];
  });
}
function pgrepCall(call2) {
  const words = call2.words.slice(1);
  let flags = "";
  for (let i = 0; i < words.length; i += 1) {
    const { text: text2 } = words[i];
    if (!text2.startsWith("-") || text2.length === 1)
      return { flags, pattern: words[i] };
    flags += text2.slice(1);
    if (PGREP_VALUE_FLAGS.has(text2)) i += 1;
  }
  return { flags, pattern: void 0 };
}
function pgrepWatcher(call2) {
  if (call2.words[0]?.text !== "pgrep") return void 0;
  const { flags, pattern } = pgrepCall(call2);
  if (!flags.includes("f") || pattern === void 0) return void 0;
  if (!loopsAround(call2).some(({ type }) => type === "WhileClause"))
    return void 0;
  const source = knownValue(call2, pattern.node);
  if (source === null) return void 0;
  let matcher;
  try {
    matcher = new RegExp(source);
  } catch {
    return void 0;
  }
  return matcher.test(call2.source.toString()) ? "Blocked: this loop waits on a `pgrep -f` pattern that matches its own text, so a second such shell keeps it alive for ever. Wait on the PID (`while kill -0 <pid> 2>/dev/null; do sleep 5; done`), or with no PID bracket one letter: `pgrep -f '[n]x run a:test'`." : void 0;
}
function killTimeoutIn(words) {
  const at = words.findIndex(
    (word) => /^g?timeout$/.test(word.split("/").at(-1) ?? "")
  );
  if (at < 0) return false;
  for (let i = at + 1; i < words.length && words[i].startsWith("-"); i += 1) {
    const word = words[i];
    if (word === "-s" || word === "--signal") {
      if (KILL_SIGNAL.test(words[i + 1] ?? "")) return true;
      i += 1;
    } else if (word.startsWith("--signal="))
      return KILL_SIGNAL.test(word.slice("--signal=".length));
    else if (word.startsWith("-s") && KILL_SIGNAL.test(word.slice(2)))
      return true;
    else if (word === "-k" || word === "--kill-after") i += 1;
  }
  return false;
}
function killTimeoutAroundRunner(call2) {
  const [program2, ...args] = call2.words.map(({ text: text2 }) => text2);
  const nx = program2 === "nx" || NX_LAUNCHERS.includes(program2 ?? "") && args.find((word) => !word.startsWith("-")) === "nx";
  const cmd = call2.stmt.cmd;
  if (!nx || cmd?.type !== "CallExpr") return void 0;
  const at = cmd.args.indexOf(call2.words[0].node);
  return killTimeoutIn(argTexts(call2, cmd.args.slice(0, at))) ? KILL_TIMEOUT : void 0;
}
function killProbe(words) {
  const [first, second] = words.slice(1);
  return first === "-0" || first === "-s" && second === "0";
}
function selectsByPattern(call2) {
  const [name, ...args] = call2.words.map(({ text: text2 }) => text2);
  if (name === "pgrep")
    return !(args.at(-1) ?? "").endsWith("$") && (args.some((arg) => /^-[a-zA-Z]*f/.test(arg)) || !args.some((arg) => /^-[a-zA-Z]*[Px]/.test(arg)));
  return name === "ps" && !args.some((arg) => /^-p\b/.test(arg)) && piped(call2, "after").some(
    (stmt) => runs2(call2, stmt, ([program2]) => program2 === "grep")
  );
}
function selectionKilled(call2, chosen) {
  for (let around = call2.substitution; around; around = around.outer) {
    const cmd = around.stmt.cmd;
    if (cmd?.type === "CallExpr" && cmd.args.length > 0) {
      if (kills(statementWords(call2, around.stmt))) return true;
    } else if (cmd?.type === "CallExpr" || cmd?.type === "DeclClause") {
      for (const assign of cmd.type === "CallExpr" ? cmd.assigns : cmd.args)
        if (assign.name && holdsSubstitution(assign.value))
          chosen.add(assign.name.value);
    } else if (cmd?.type === "ForClause" && cmd.loop?.type === "WordIter") {
      if (cmd.loop.name) chosen.add(cmd.loop.name.value);
    }
  }
  let killed = false;
  walk(piped(call2, "after"), (node) => {
    if (killed) return false;
    if (node.type === "CallExpr") {
      const words = programWords2(argTexts(call2, node.args));
      const at = words[0] === "xargs" ? words.indexOf("kill") : -1;
      killed = at !== -1 && kills(words.slice(at));
    } else if (node.type === "WhileClause") {
      const read = node.cond[0]?.cmd;
      const [name, ...operands] = read?.type === "CallExpr" ? argTexts(call2, read.args) : [];
      const variable = operands.find((word) => !word.startsWith("-"));
      if (name === "read" && variable) chosen.add(variable);
    }
    return !killed;
  });
  return killed;
}
function holdsSubstitution(word) {
  let found = false;
  walk(word, (node) => {
    found ||= node.type === "CmdSubst";
    return !found;
  });
  return found;
}
function readsVariable(word, names) {
  let found = false;
  walk(word, (node) => {
    found ||= node.type === "ParamExp" && names.has(node.param?.value ?? "");
    return !found;
  });
  return found;
}
function killByPattern(call2, chosen) {
  const names = chosen.get(call2.source) ?? /* @__PURE__ */ new Set();
  chosen.set(call2.source, names);
  if (selectsByPattern(call2) && selectionKilled(call2, names))
    return KILL_BY_PATTERN;
  if (!kills(call2.words.map(({ text: text2 }) => text2))) return void 0;
  return call2.words.slice(1).some(({ node }) => readsVariable(node, names)) ? KILL_BY_PATTERN : void 0;
}
function readsZukhrufRelease(words) {
  const [subcommand, ...rest] = words.slice(1).filter((word) => !word.startsWith("-"));
  return REGISTRY_READS.has(subcommand ?? "") && rest.some((word) => word.startsWith("@zukhruf/"));
}
function zukhrufReleaseWait(call2) {
  const words = call2.words.map(({ text: text2 }) => text2);
  if (words[0] !== "npm" || !readsZukhrufRelease(words)) return void 0;
  if (call2.repeated) return RELEASE_WAIT;
  return loopsAround(call2).some(
    (loop) => loop.type === "WhileClause" || runs2(call2, loop.do, ([program2]) => program2 === "sleep")
  ) ? RELEASE_WAIT : void 0;
}
function programWords2(words) {
  let i = 0;
  for (; i < words.length; i += 1) {
    const word = words[i];
    if (/^[A-Za-z_]\w*=/.test(word) || COMMAND_WRAPPERS.has(word) || word.startsWith("-"))
      continue;
    if (/^\d+[smh]?$/.test(word) && words.slice(0, i).some((earlier2) => /timeout$/.test(earlier2)))
      continue;
    if (word === "KILL" || word === "TERM") continue;
    break;
  }
  return words.slice(i).map((word) => word.split("/").pop());
}
function testOrBuild(words) {
  const [first, second] = words;
  if (first === "nx") {
    if ([
      "run",
      "run-many",
      "affected",
      "test",
      "build",
      "lint",
      "typecheck",
      "e2e"
    ].includes(second))
      return "nx";
    return second && /^[@\w./-]+:[\w:-]+$/.test(second) ? "nx" : null;
  }
  if (first === "node" && words.includes("--test")) return "node --test";
  if (first === "cargo" && ["test", "build", "check", "clippy", "nextest", "run"].includes(second))
    return "cargo";
  if (first === "gh" && second === "run" && words[2] === "watch" && words.includes("--exit-status"))
    return "gh run watch";
  return null;
}
function verification(words) {
  if (testOrBuild(words)) return true;
  const [first, second] = words;
  if (first === "tsc" || first === "eslint") return true;
  if (first === "prettier") return words.includes("--check");
  return first === "npm" && (second === "test" || second === "run" && /^(test|build|lint|typecheck)/.test(words[2] ?? ""));
}
function gitSubcommand(words) {
  if (words[0] !== "git") return null;
  let i = 1;
  while (i < words.length && (words[i].startsWith("-") || words[i - 1] === "-C" || words[i - 1] === "-c"))
    i += 1;
  return words[i] ?? null;
}
function mutation(words) {
  const [first, second, third] = words;
  if (first === "git") {
    const subcommand = gitSubcommand(words);
    return subcommand && ["push", "commit", "pull", "merge", "rebase"].includes(subcommand) ? `git ${subcommand}` : null;
  }
  if (first === "gh" && (second === "pr" && ["merge", "create", "close", "edit"].includes(third) || second === "release" && third === "create" || second === "workflow" && third === "run"))
    return `gh ${second} ${third}`;
  if (first === "npm" && second === "publish") return "npm publish";
  if (first === "pulumi" && ["up", "destroy", "refresh"].includes(second))
    return `pulumi ${second}`;
  if (first === "gcloud" && words.some(
    (word) => ["deploy", "create", "delete", "update"].includes(word)
  ))
    return "gcloud";
  if (first === "docker" && ["push", "build", "compose"].includes(second))
    return `docker ${second}`;
  if (first === "kubectl" && ["apply", "delete"].includes(second))
    return `kubectl ${second}`;
  if (first === "terraform" && ["apply", "destroy"].includes(second))
    return `terraform ${second}`;
  return null;
}
function argTexts(call2, args) {
  const scope = { cwd: call2.cwd, vars: new Map(call2.vars) };
  return args.map(
    (word) => wordValue(call2.source, word, scope) ?? call2.source.subarray(word.start, word.end).toString()
  );
}
function firstCommand(stmt) {
  let at = stmt;
  for (; ; ) {
    const cmd = at?.cmd;
    if (cmd?.type === "BinaryCmd") at = cmd.x;
    else if ((cmd?.type === "Subshell" || cmd?.type === "Block") && cmd.stmts.length > 0)
      at = cmd.stmts[0];
    else return at;
  }
}
function lastCommand(stmt) {
  let at = stmt;
  for (let cmd = binaryOf(at); cmd && isPipe(cmd); cmd = binaryOf(at))
    at = cmd.y;
  return at;
}
function pipeTop(call2) {
  const { path } = call2;
  let at = path.length - 1;
  while (at >= 0 && path[at].kind === "list") at -= 1;
  if (!pipeFrame(path[at])) return null;
  while (pipeFrame(path[at - 1])) at -= 1;
  return at;
}
function headedPipe(call2) {
  const top = pipeTop(call2);
  const frame = top === null ? void 0 : call2.path[top];
  return frame?.kind === "binary" && firstCommand(frame.cmd.x) === call2.stmt ? top : null;
}
function statementAt(call2, at) {
  const { path } = call2;
  if (at === path.length) return call2.stmt;
  const frame = path[at];
  const parent = path[at - 1];
  let stmt = parent?.kind === "list" ? parent.list[parent.index] : parent?.side === "x" ? parent.cmd.x : parent?.cmd.y ?? null;
  const holder2 = stmt?.cmd;
  if (holder2?.type === "FuncDecl") stmt = holder2.body;
  else if (holder2?.type === "TimeClause" || holder2?.type === "CoprocClause")
    stmt = holder2.stmt;
  const cmd = stmt?.cmd;
  if (frame.kind === "binary") return cmd === frame.cmd ? stmt : null;
  return (cmd?.type === "Subshell" || cmd?.type === "Block") && cmd.stmts === frame.list ? stmt : null;
}
function andOrSteps(stmt) {
  if (stmt === null) return [];
  const body = stmt.cmd?.type === "FuncDecl" ? stmt.cmd.body : null;
  const chained = binaryOf(body);
  if (chained && isAndOr(chained)) {
    const [definition, ...rest] = andOrSteps(body);
    return [{ stmt, op: definition.op }, ...rest];
  }
  const cmd = binaryOf(stmt);
  if (!cmd || !isAndOr(cmd)) return [{ stmt, op: null }];
  const left = andOrSteps(cmd.x);
  const last = left.at(-1);
  if (last) last.op = cmd.op === BinCmdOperator.AndStmt ? "&&" : "||";
  return [...left, ...andOrSteps(cmd.y)];
}
function place(call2, at) {
  const unit = statementAt(call2, at);
  let root = at;
  while (andOrFrame(call2.path[root - 1])) root -= 1;
  const steps = andOrSteps(root === at ? unit : statementAt(call2, root));
  const index = steps.findIndex(({ stmt }) => stmt === unit);
  return unit === null || index === -1 ? null : { steps, index, outer: root - 1 };
}
function following(call2, at) {
  const where = place(call2, at);
  if (where === null) return null;
  const { steps, index, outer } = where;
  const step = steps[index];
  if (step.op) return { op: step.op, next: steps[index + 1].stmt };
  const frame = call2.path[outer];
  if (frame?.kind !== "list") return { op: "end" };
  if (frame.list[frame.index].background) return { op: "&" };
  const next = frame.list[frame.index + 1];
  if (next) return { op: ";", next };
  return statementAt(call2, outer) ? following(call2, outer) : { op: "end" };
}
function preceding(call2, at) {
  const where = place(call2, at);
  if (where === null || where.index !== 0) return null;
  const frame = call2.path[where.outer];
  if (frame?.kind !== "list") return null;
  if (frame.index > 0) return frame;
  return statementAt(call2, where.outer) ? preceding(call2, where.outer) : null;
}
function lastPipeline(stmt) {
  let at = stmt;
  for (; ; ) {
    const cmd = at.cmd;
    if (cmd?.type === "BinaryCmd" && isAndOr(cmd) && cmd.y) at = cmd.y;
    else if ((cmd?.type === "Subshell" || cmd?.type === "Block") && cmd.stmts.length > 0)
      at = cmd.stmts.at(-1);
    else if (cmd?.type === "CallExpr" && cmd.args.length === 0 && cmd.assigns.length === 1) {
      const part = cmd.assigns[0].value?.parts[0];
      if (part?.type !== "CmdSubst" || part.stmts.length === 0) return at;
      at = part.stmts.at(-1);
    } else return at;
  }
}
function firstStep(stmt) {
  const first = firstCommand(stmt);
  const cmd = first?.cmd;
  if (cmd?.type === "IfClause" || cmd?.type === "WhileClause")
    return firstStep(cmd.cond[0] ?? null);
  if (cmd?.type === "ForClause") return cmd.loop;
  if (cmd?.type === "CaseClause") return cmd.word;
  return first;
}
function later(call2, at) {
  const out = [];
  for (let i = at - 1; i >= 0; i -= 1) {
    const frame = call2.path[i];
    if (frame.kind === "list") out.push(...frame.list.slice(frame.index + 1));
    else if (frame.side === "x" && frame.cmd.y) out.push(frame.cmd.y);
  }
  return out;
}
function earlier(call2) {
  return call2.path.flatMap((frame) => {
    if (frame.kind === "list") return frame.list.slice(0, frame.index);
    return frame.side === "y" && frame.cmd.x ? [frame.cmd.x] : [];
  });
}
function readsPipestatusIn(stmts) {
  let found = false;
  walk(stmts, (node) => {
    if (found) return false;
    found = node.type === "ParamExp" && /^pipestatus$/i.test(node.param?.value ?? "");
    return !found;
  });
  return found;
}
function readsStatus(node) {
  let found = false;
  walk(node, (node2) => {
    if (found || node2.type === "CmdSubst") return false;
    found = node2.type === "ParamExp" && node2.param?.value === "?";
    return !found;
  });
  return found;
}
function setsPipefail(words) {
  if (words[0] === "setopt")
    return words.slice(1).some((word) => optionName(word) === "pipefail");
  return words[0] === "set" && words.some(
    (word, i) => i > 1 && optionName(word) === "pipefail" && /^-\w*o$/.test(words[i - 1])
  );
}
function hiddenFailure(call2, pipefail) {
  const words = programWords2(call2.words.map(({ text: text2 }) => text2));
  if (setsPipefail(words)) {
    pipefail.add(call2.source);
    return void 0;
  }
  const head = headedPipe(call2);
  const piped2 = head !== null && !pipefail.has(call2.source) ? head : null;
  const unread = piped2 !== null && !readsPipestatusIn(later(call2, piped2)) ? piped2 : null;
  if (unread !== null) {
    const gated = gatedOnPipedRun(call2, words, unread) ?? gatedOnPipedMutation(call2, words, unread);
    if (gated !== void 0) return gated;
  }
  return commitAfterVerification(call2, words) ?? mutationThenSemicolon(call2, words) ?? (piped2 === null ? void 0 : exitAfterPipe(call2, words, piped2)) ?? privateIndexGate(call2, words) ?? (unread === null ? void 0 : pipedWatch(call2, words, unread));
}
function statusPlace(call2, head) {
  const holder2 = call2.substitution;
  const cmd = holder2?.stmt.cmd;
  const part = cmd?.type === "CallExpr" && cmd.args.length === 0 ? cmd.assigns.flatMap((assign) => assign.value?.parts ?? []).flatMap((p) => p.type === "DblQuoted" ? p.parts : [p]).findLast((p) => p.type === "CmdSubst") : void 0;
  const scope = call2.path[0];
  const last = part?.type === "CmdSubst" && scope?.kind === "list" && part.stmts === scope.list ? part.stmts.at(-1) : void 0;
  if (!holder2 || !last || following(call2, head)?.op !== "end" || lastPipeline(last) !== statementAt(call2, head))
    return { call: call2, at: head };
  const { stmt, path, outer } = holder2;
  return {
    call: { ...call2, stmt, path, substitution: outer },
    at: path.length
  };
}
function gatedOnPipedRun(call2, words, head) {
  if (!testOrBuild(words) || words.includes("--help")) return void 0;
  const pipe = call2.path[head];
  const status = statusPlace(call2, head);
  if (pipe?.kind !== "binary" || following(status.call, status.at)?.op !== "&&")
    return void 0;
  const filter = rawWords(call2, lastCommand(pipe.cmd.y));
  if (/^(grep|rg|egrep)$/.test(filter[0] ?? "")) {
    if (filter.some((word) => /^-[a-zA-Z]*q/.test(word) || word === "--quiet"))
      return void 0;
    const pattern = filter.slice(1).filter((word) => !word.startsWith("-")).join(" ");
    if (pattern && !/err|fail|✖|warn/i.test(pattern)) return void 0;
  }
  return "Blocked: a pipe after a test or build hides its exit status, so the `&&` step runs after a failure. Write `cmd > <scratch>/x.log 2>&1 && next`, or put `set -o pipefail;` first and drop any `| head`, which then fails with 141.";
}
function laterMutation(words) {
  const [first, second, third] = words;
  if (first === "git")
    return ["commit", "push", "merge", "rebase", "cherry-pick"].includes(
      gitSubcommand(words) ?? ""
    );
  if (first === "echo" || first === "printf" || first === "print")
    return /\b(pushed|committed|merged|deployed|released|published|done|ok|success\w*|landed)\b/i.test(
      words.slice(1).join(" ")
    );
  return first === "agent-backlog" && second === "items" && third === "complete" || first === "npm" && second === "publish" || first === "gh" && (second === "pr" && ["merge", "create"].includes(third) || second === "release" && third === "create") || first === "pulumi" && ["up", "destroy"].includes(second) || first === "nx" && second === "release";
}
function gatedOnPipedMutation(call2, words, head) {
  const changed = mutation(words);
  if (!changed || changed === "git commit") return void 0;
  if (words.includes("--dry-run") || words.includes("-n") && changed.startsWith("git "))
    return void 0;
  const status = statusPlace(call2, head);
  const at = place(status.call, status.at);
  if (!at) return void 0;
  for (let i = at.index; at.steps[i].op === "&&"; i += 1) {
    const step = statementWords(call2, firstCommand(at.steps[i + 1].stmt));
    if (laterMutation(step))
      return `Blocked: the pipe hides the exit status of \`${changed}\`, so the next step runs after a failure. Drop the pipe, or put \`set -o pipefail;\` first.`;
  }
  return void 0;
}
function nextMutation(words) {
  const [first, second, third] = words;
  if (first === "git")
    return ["commit", "push", "merge"].includes(gitSubcommand(words) ?? "");
  return first === "agent-backlog" && second === "items" && third === "complete" || first === "npm" && second === "publish" || first === "gh" && (second === "pr" && third === "merge" || second === "release" && third === "create");
}
function mutationThenSemicolon(call2, words) {
  if (!["commit", "push", "merge", "pull"].includes(gitSubcommand(words) ?? ""))
    return void 0;
  if (words.includes("--dry-run") || words.includes("--help")) return void 0;
  const next = following(call2, pipeTop(call2) ?? call2.path.length);
  return next?.op === ";" && nextMutation(statementWords(call2, firstCommand(next.next))) ? "Blocked: a commit can be refused, and `;` runs the next step anyway. Chain with `&&`, or use one Bash call per commit and read each result." : void 0;
}
function commitAfterVerification(call2, words) {
  if (gitSubcommand(words) !== "commit" || words.includes("--dry-run"))
    return void 0;
  const top = pipeTop(call2);
  if (top !== null && headedPipe(call2) === null) return void 0;
  const before = preceding(call2, top ?? call2.path.length);
  if (before === null) return void 0;
  for (let i = before.index - 1; i >= 0; i -= 1) {
    const stmt = before.list[i];
    if (stmt.background) return void 0;
    const last = lastPipeline(stmt);
    const echo = ECHO_STEPS.has(rawWords(call2, lastCommand(last))[0] ?? "");
    if (echo && last === stmt && binaryOf(stmt) === null) continue;
    if (echo || !verification(statementWords(call2, firstCommand(last))))
      return void 0;
    return "Blocked: a verification followed by `;` does not stop the commit. Write `verify && git commit \u2026`.";
  }
  return void 0;
}
function exitAfterPipe(call2, words, head) {
  if (!testOrBuild(words) && !mutation(words) && !verification(words))
    return void 0;
  const next = following(call2, head);
  if (next?.op !== ";" || !readsStatus(firstStep(next.next))) return void 0;
  const firstStatus = FIRST_STATUS[call2.variant];
  const advice = firstStatus === null ? "Redirect the run to a file." : `Write \`${firstStatus}\`, or redirect to a file.`;
  return `Blocked: \`$?\` here is the status of the last filter, not of the run. ${advice}`;
}
function pipedWatch(call2, words, head) {
  if (testOrBuild(words) !== "gh run watch" || words.includes("--help"))
    return void 0;
  const viewed = later(call2, head).some(
    (stmt) => runs2(
      call2,
      stmt,
      ([gh, run, view]) => gh === "gh" && run === "run" && view === "view"
    )
  );
  return viewed ? void 0 : "Blocked: `--exit-status` exists only for its exit code, and a pipe replaces it. Drop the pipe, or use `gh run view <id> --json status,conclusion`.";
}
function fastWatch(call2) {
  const words = programWords2(call2.words.map(({ text: text2 }) => text2));
  const [gh, run, watch, ...args] = words;
  if (gh !== "gh" || run !== "run" || watch !== "watch") return void 0;
  const { values: values2 } = parseArgs({
    args,
    options: {
      interval: { type: "string", short: "i" },
      help: { type: "boolean" }
    },
    strict: false,
    allowPositionals: true
  });
  if (values2.help === true || Number(values2.interval) >= 60) return void 0;
  return "Blocked: `gh run watch` polls every 3 s unless told otherwise, and those polls spend the account's shared 5,000/hour GitHub REST quota (#7598). Add `--interval 60` or more.";
}
function indexExported(call2) {
  let exported = false;
  for (const stmt of earlier(call2))
    walk(stmt, (node) => {
      if (node.type === "DeclClause") {
        if (node.variant?.value === "export" && node.args.some(
          (arg) => arg.name?.value === "GIT_INDEX_FILE" && !arg.naked
        ))
          exported = true;
      } else if (node.type === "CallExpr") {
        const [name, ...operands] = argTexts(call2, node.args);
        if (name === "unset" && operands.includes("GIT_INDEX_FILE"))
          exported = false;
      }
      return void 0;
    });
  return exported;
}
function privateIndexGate(call2, words) {
  if (words[0] !== "nx" || !["affected", "run-many"].includes(words[1]))
    return void 0;
  const targets = words.flatMap(
    (word, i) => word === "-t" || word === "--target" || word === "--targets" ? [words[i + 1] ?? ""] : word.startsWith("--target") ? [word.split("=")[1] ?? ""] : []
  );
  if (!targets.some((target) => target.split(",").includes("test")))
    return void 0;
  const cmd = call2.stmt.cmd;
  const prefixed = cmd?.type === "CallExpr" && (cmd.assigns.some((assign) => assign.name?.value === "GIT_INDEX_FILE") || rawWords(call2, call2.stmt).some(
    (word) => word.startsWith("GIT_INDEX_FILE=")
  ));
  return prefixed || indexExported(call2) ? "Blocked: GIT_INDEX_FILE reaches a whole-suite test run, and every git process the tests start inherits it, their temp repos too, so tests fail falsely (4 false failures on 2026-11-28, #6392). Run the gate on the normal index; set GIT_INDEX_FILE only on the one test that must read the private index: nx run <project>:test -- <file>." : void 0;
}
function values(call2) {
  const scope = { cwd: call2.cwd, vars: new Map(call2.vars) };
  return call2.words.map(({ node }) => wordValue(call2.source, node, scope));
}
function linkDestination(words) {
  let symbolic = false;
  let folder;
  const operands = [];
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i] ?? null;
    if (word === null) operands.push(word);
    else if (word === "--") {
      operands.push(...words.slice(i + 1));
      break;
    } else if (word.startsWith("--")) {
      if (word === "--symbolic") symbolic = true;
      else if (word.startsWith("--target-directory="))
        folder = word.slice("--target-directory=".length);
      else if (word === "--target-directory") folder = words[i += 1];
      else if (word === "--suffix") i += 1;
    } else if (word.startsWith("-") && word.length > 1) {
      for (let k = 1; k < word.length; k += 1) {
        if (word[k] === "s") symbolic = true;
        if (word[k] !== "t" && word[k] !== "S") continue;
        const value = word.slice(k + 1) || words[i += 1];
        if (word[k] === "t") folder = value;
        break;
      }
    } else operands.push(word);
  }
  if (!symbolic) return null;
  if (folder !== void 0)
    return operands.length > 0 ? { word: folder, folder: true } : null;
  return operands.length > 1 ? { word: operands.at(-1), folder: operands.length > 2 } : null;
}
function nodeModulesSymlink(call2) {
  if (call2.words[0]?.text !== "ln" || call2.cwd === null) return void 0;
  const destination = linkDestination(values(call2).slice(1));
  if (!destination || destination.word === null) return void 0;
  const resolved = resolve2(call2.cwd, destination.word);
  const holder2 = destination.folder || destination.word.endsWith("/") ? resolved : dirname(resolved);
  const segments = holder2.split("/");
  const nodeModules = segments.indexOf("node_modules");
  if (nodeModules === -1 || inScratch(segments.slice(0, nodeModules).join("/") || "/"))
    return void 0;
  return `Blocked: this \`ln -s\` makes a link by hand in ${holder2}; npm never records it and the next \`npm install\` deletes it. Run \`npm install\` at the repo root for this repo's own workspaces, and \`npm rebuild <pkg>\` for a \`.bin\` link. For another checkout's package, ${RELEASE_ROUTE}. Links in a scratch folder are allowed.`;
}
function trackedFile(file) {
  if (inScratch(dirname(file))) return false;
  return spawnSync("git", ["ls-files", "--error-unmatch", "--", file], {
    cwd: dirname(file),
    stdio: "ignore"
  }).status === 0;
}
function backupOfTrackedFile(call2) {
  const name = call2.words[0]?.text;
  if (name !== "cp" && name !== "mv" || call2.cwd === null) return void 0;
  const operands = values(call2).slice(1).filter((word) => !word?.startsWith("-"));
  const backup = operands.at(-1);
  if (operands.length < 2 || !backup || !BACKUP_NAME.test(backup))
    return void 0;
  for (const source of operands.slice(0, -1)) {
    if (source === null) continue;
    const file = resolve2(call2.cwd, source);
    if (!trackedFile(file)) continue;
    return `Blocked: this saves a backup of ${file}, a file git tracks, to rewrite it in place. In a shared checkout every peer's build, test and commit sees the rewritten file, and an interrupted restore leaves it there. Git already holds the original (\`git show HEAD:<path>\`). To break code for a test, use write-test's mutate.mjs, which breaks it in memory; to trace, use a test or a debugger, not a write into the shared file. A backup in a scratch folder is allowed.`;
  }
  return void 0;
}
function npmCall(words) {
  const operands = [];
  let prefix;
  let global = false;
  for (let i = 1; i < words.length; i += 1) {
    const word = words[i] ?? null;
    if (word === null) operands.push(word);
    else if (NPM_VALUE_OPTIONS.has(word)) {
      const value = words[i += 1];
      if (word === "-C" || word === "--prefix") prefix = value;
      if ((word === "-L" || word === "--location") && value === "global")
        global = true;
    } else if (word.startsWith("--prefix="))
      prefix = word.slice("--prefix=".length);
    else if (word === "-g" || word === "--global" || word === "--location=global")
      global = true;
    else if (!word.startsWith("-")) operands.push(word);
  }
  const [subcommand, ...rest] = operands;
  return { subcommand, operands: rest, prefix, global };
}
function checkoutRoot(folder) {
  for (let dir = folder; ; dir = dirname(dir)) {
    if (existsSync(join2(dir, ".git"))) return dir;
    if (dirname(dir) === dir) return null;
  }
}
function installPath(operand, pwd) {
  const file = operand.match(/^file:(?:\/\/(?=\/))?(.*)$/s);
  const spec = file ? file[1] : operand;
  if (!file && !/^(?:[./]|~\/)/.test(spec)) return null;
  return resolve2(
    pwd,
    spec.startsWith("~/") ? join2(homedir2(), spec.slice(2)) : spec
  );
}
function unreleasedPackage(call2) {
  if (call2.words[0]?.text !== "npm") return void 0;
  const npm = npmCall(values(call2));
  const { subcommand } = npm;
  if (subcommand === void 0 || subcommand === null) return void 0;
  if (NPM_LINK.has(subcommand) && npm.operands.length > 0) return UNRELEASED;
  if (!NPM_INSTALL.has(subcommand) || npm.global || call2.cwd === null)
    return void 0;
  const prefix = npm.prefix === void 0 ? call2.cwd : npm.prefix;
  if (prefix === null) return void 0;
  const root = checkoutRoot(resolve2(call2.cwd, prefix));
  if (root === null) return void 0;
  for (const operand of npm.operands) {
    const path = operand === null ? null : installPath(operand, call2.cwd);
    if (path !== null && path !== root && !path.startsWith(`${root}/`))
      return UNRELEASED;
  }
  return void 0;
}
function scriptOf(words) {
  const [name, option, code] = words;
  if (name?.text.split("/").at(-1) === "perl" && option?.text === "-e" && /\bexec\s+@ARGV\b/.test(code?.text ?? ""))
    return scriptOf(words.slice(3));
  if (name === void 0) return null;
  if (name.text.split("/").at(-1) !== "node") return name.text;
  for (let i = 1; i < words.length; i += 1) {
    const word = words[i].text;
    if (NODE_NO_SCRIPT.has(word)) return null;
    if (NODE_VALUE_OPTIONS.has(word)) i += 1;
    else if (!word.startsWith("-")) return word;
  }
  return null;
}
function closeCheckFiltered(call2) {
  if (!call2.filtered) return void 0;
  const script = scriptOf(call2.words);
  if (script === null || !/(?:^|\/)close-check\.mjs$/.test(script))
    return void 0;
  const named = CLOSE_CHECK.test(script) || call2.cwd !== null && CLOSE_CHECK.test(resolve2(call2.cwd, script));
  return named ? CLOSE_CHECK_FILTERED : void 0;
}
function unreadable(walked2, dialect) {
  const start = "Blocked: the shell guard cannot read this command";
  if (dialect === "bash" && walked2.cause === "syntax" && walked2.variant === "bash" && parseCommand(walked2.command, "zsh").kind === "parsed")
    return `${start}: it is zsh syntax, but bash runs it.`;
  return `${start} (${walked2.message}); split it or quote it.`;
}
function unwalked(walked2) {
  switch (walked2.reason) {
    case "depth":
      return `Blocked: the shell guard cannot read a script this command runs (it is nested more than 4 shells deep): ${walked2.script}; write the command out.`;
    case "unknown-text":
      return `Blocked: the shell guard cannot read a script this command runs (its text depends on a value the guard cannot know): ${walked2.script}; write the command out.`;
    case "unknown-option":
      return `Blocked: the shell guard cannot tell which command this runs (a wrapper option it does not know): ${walked2.script}; drop the option or write the command out.`;
    case "unknown-program":
      return `Blocked: the shell guard cannot tell which program this runs (brace expansion, a glob or a split by an IFS the command sets could change its name): ${walked2.script}; write the program name out.`;
  }
}
function shellTrap({
  command: command3,
  tool,
  cwd: cwd2,
  dialect
}) {
  const pipefail = /* @__PURE__ */ new Set();
  const chosen = /* @__PURE__ */ new Map();
  const scripts = [];
  const walked2 = walkCommands(
    command3,
    dialect,
    cwd2,
    (call2) => sedInPlace(call2) ?? closeCheckFiltered(call2) ?? nodeModulesSymlink(call2) ?? unreleasedPackage(call2) ?? backupOfTrackedFile(call2) ?? // Before the watcher, so a pgrep that feeds kill gets the kill's refusal.
    killByPattern(call2, chosen) ?? pgrepWatcher(call2) ?? (tool === "Bash" ? zukhrufReleaseWait(call2) ?? hiddenFailure(call2, pipefail) : void 0) ?? fastWatch(call2) ?? // Last, so a more specific refusal of the same call speaks first.
    killTimeoutAroundRunner(call2),
    (script) => scripts.push(script)
  );
  if (walked2.kind === "unreadable") return unreadable(walked2, dialect);
  if (walked2.kind === "stopped") return walked2.value;
  for (const script of scripts) {
    const reason = trap(script);
    if (reason) return reason;
  }
  return walked2.kind === "unwalked" ? unwalked(walked2) : null;
}
var literal, ZSH_MODIFIER, ZSH_RESERVED, ZSH_DECLARATIONS, BACKTICK_IN_HEREDOC, BACKTICK_IN_QUOTES, OTHER_PIPESTATUS, QUALIFIER, OPTION_COMMANDS, SED_IN_PLACE, isSed, knownValue, frameStmt, PGREP_VALUE_FLAGS, KILL_BY_PATTERN, KILL_TIMEOUT, NX_LAUNCHERS, KILL_SIGNAL, kills, REGISTRY_READS, RELEASE_WAIT, COMMAND_WRAPPERS, isPipe, isAndOr, binaryOf, pipeFrame, andOrFrame, rawWords, statementWords, optionName, ECHO_STEPS, FIRST_STATUS, RELEASE_ROUTE, SCRATCH_ROOTS, inScratch, BACKUP_NAME, UNRELEASED, NPM_LINK, NPM_INSTALL, NPM_VALUE_OPTIONS, CLOSE_CHECK, CLOSE_CHECK_FILTERED, NODE_VALUE_OPTIONS, NODE_NO_SCRIPT;
var init_shell_traps = __esm({
  "shell-traps.ts"() {
    "use strict";
    init_sync();
    init_shell_lex();
    literal = (source, word) => word ? wordValue(source, word, { cwd: null, vars: /* @__PURE__ */ new Map() }) : null;
    ZSH_MODIFIER = /^(?:[fgw]?[aAcehlPqQrstu]|F[^A-Za-z0-9\s])/;
    ZSH_RESERVED = /* @__PURE__ */ new Set(["status", "path"]);
    ZSH_DECLARATIONS = /* @__PURE__ */ new Set(["integer", "float"]);
    BACKTICK_IN_HEREDOC = "Blocked: in an unquoted heredoc (<<EOF) zsh runs each `...` as a command before cat or the program reads the text. Quote the delimiter: <<'EOF'. If you do need a value in the text, use $( ) and escape every backtick as \\`.";
    BACKTICK_IN_QUOTES = "Blocked: inside double quotes zsh runs each `...` as a command, and the text then holds its output. For text with code spans, use single quotes, or D=$(cat <<'EOF' on one line, the text, then EOF and ) on their own lines. If you meant to run it, use \"$( )\".";
    OTHER_PIPESTATUS = {
      zsh: {
        name: "PIPESTATUS",
        reason: "Blocked: PIPESTATUS is bash; in zsh it is always empty, so the check reads as success. Write $pipestatus[1] (1-based), or set -o pipefail. In a bash script, use a quoted heredoc so that zsh does not expand it first."
      },
      bash: {
        name: "pipestatus",
        reason: "Blocked: pipestatus is zsh; in bash it is always empty, so the check reads as success. Write ${PIPESTATUS[0]} (0-based), or set -o pipefail. In a zsh script, use a quoted heredoc so that bash does not expand it first."
      }
    };
    QUALIFIER = /^[-./@=p%*rwxAIERWXsStfugUGoOnLlmacdNDFMTY^:[\],+0-9]+$/;
    OPTION_COMMANDS = /* @__PURE__ */ new Set(["setopt", "unsetopt", "emulate"]);
    SED_IN_PLACE = "Blocked: sed -i differs between GNU sed (Linux) and BSD sed (macOS). Write `sed -i.bak 's/a/b/' file && rm file.bak`, which both read the same way, or edit the file with the Edit tool.";
    isSed = (word) => /^(?:\/usr\/bin\/)?sed$/.test(word.text);
    knownValue = (call2, word) => wordValue(call2.source, word, { cwd: call2.cwd, vars: new Map(call2.vars) });
    frameStmt = (frame) => frame.kind === "list" ? frame.list[frame.index] : frame.side === "x" ? frame.cmd.x : frame.cmd.y;
    PGREP_VALUE_FLAGS = /* @__PURE__ */ new Set([
      "-d",
      "-F",
      "-G",
      "-g",
      "-J",
      "-M",
      "-N",
      "-P",
      "-t",
      "-U",
      "-u",
      "-L"
    ]);
    KILL_BY_PATTERN = "Blocked: this kill picks targets by a pattern, so it can hit other sessions' runs and any shell holding that text. List them with `pgrep -fl <pattern>`, then run `kill <pids you started>` in its own call (for children of your own PID use `pgrep -P <pid>`).";
    KILL_TIMEOUT = "Blocked: `timeout -s KILL` around nx leaves its test running: nx starts the test runner in a process group of its own, which the KILL never reaches, so it runs on as an orphan. Use the default signal (`gtimeout 900 npx nx run \u2026`): nx stops its tasks on TERM. Add `-k 30` to kill what is left 30 s after the TERM.";
    NX_LAUNCHERS = ["npx", "pnpm", "pnpx", "yarn", "bunx"];
    KILL_SIGNAL = /^(?:SIG)?KILL$|^9$/;
    kills = (words) => words[0] === "kill" && !killProbe(words);
    REGISTRY_READS = /* @__PURE__ */ new Set(["view", "info", "show", "v"]);
    RELEASE_WAIT = 'Blocked: this Bash loop polls npm for a zukhruf release. Watch the release with the Monitor tool instead: its watch is time-capped (`timeout_ms`, 30 minutes at most) and tells the session when npm has the version. To pick the work up later, file the consumer\'s pin as an agent-backlog item with `--published "@zukhruf/<pkg>@>=<next>"`, which marks the item ready when npm has it but notifies no session. See memory no-waiting-on-releases.';
    COMMAND_WRAPPERS = /* @__PURE__ */ new Set([
      "command",
      "exec",
      "env",
      "time",
      "nice",
      "nohup",
      "builtin",
      "do",
      "then",
      "else",
      "elif",
      "if",
      "while",
      "until",
      "{",
      "(",
      "!",
      "caffeinate",
      "timeout",
      "gtimeout",
      "npx",
      "pnpm",
      "yarn",
      "bunx"
    ]);
    isPipe = (cmd) => cmd.op === BinCmdOperator.Pipe || cmd.op === BinCmdOperator.PipeAll;
    isAndOr = (cmd) => cmd.op === BinCmdOperator.AndStmt || cmd.op === BinCmdOperator.OrStmt;
    binaryOf = (stmt) => stmt?.cmd?.type === "BinaryCmd" ? stmt.cmd : null;
    pipeFrame = (frame) => frame?.kind === "binary" && isPipe(frame.cmd);
    andOrFrame = (frame) => frame?.kind === "binary" && isAndOr(frame.cmd);
    rawWords = (call2, stmt) => stmt?.cmd?.type === "CallExpr" ? argTexts(call2, stmt.cmd.args) : [];
    statementWords = (call2, stmt) => programWords2(rawWords(call2, stmt));
    optionName = (word) => word.toLowerCase().replaceAll("_", "");
    ECHO_STEPS = /* @__PURE__ */ new Set(["echo", "printf", ":", "true"]);
    FIRST_STATUS = {
      zsh: "${pipestatus[1]}",
      bash: "${PIPESTATUS[0]}",
      ksh: "${PIPESTATUS[0]}",
      sh: null
    };
    RELEASE_ROUTE = "push the package (a push to its main releases it), then `npm install` the published version (`npm view <pkg> version` shows when npm has it)";
    SCRATCH_ROOTS = [
      tmpdir(),
      "/tmp",
      "/private/tmp",
      "/var/folders",
      "/private/var/folders",
      join2(homedir2(), ".claude/scratch")
    ].filter((root) => Boolean(root)).map((root) => resolve2(root));
    inScratch = (folder) => `${folder}/`.includes("/scratchpad/") || SCRATCH_ROOTS.some(
      (root) => folder === root || folder.startsWith(`${root}/`)
    );
    BACKUP_NAME = /\.(?:bak|orig|keep)$/;
    UNRELEASED = `Blocked: this consumes an unreleased package from another checkout (\`npm link <pkg>\`, or \`npm install\` of a path outside this repo). Instead, ${RELEASE_ROUTE}.`;
    NPM_LINK = /* @__PURE__ */ new Set(["link", "ln"]);
    NPM_INSTALL = /* @__PURE__ */ new Set([
      "install",
      "i",
      "add",
      "in",
      "ins",
      "inst",
      "insta",
      "instal",
      "isnt",
      "isnta",
      "isntal",
      "isntall",
      "install-test",
      "it"
    ]);
    NPM_VALUE_OPTIONS = /* @__PURE__ */ new Set([
      "-w",
      "--workspace",
      "-C",
      "--prefix",
      "-L",
      "--location",
      "--tag",
      "--registry",
      "--omit",
      "--include",
      "--install-strategy",
      "--loglevel",
      "--cache",
      "--userconfig",
      "--globalconfig",
      "--save-prefix",
      "--before",
      "--min-release-age",
      "--allow-scripts",
      "--cpu",
      "--os",
      "--libc",
      "--lockfile-version",
      "--script-shell",
      "--otp"
    ]);
    CLOSE_CHECK = /(?:^|\/)housekeeping\/scripts\/close-check\.mjs$/;
    CLOSE_CHECK_FILTERED = "Blocked: close-check prints every duty: read it whole. Run it without a pipe, redirect or capture; the default prints the open lines and a count per section, and --all lists every line.";
    NODE_VALUE_OPTIONS = /* @__PURE__ */ new Set([
      "-r",
      "--require",
      "--import",
      "--loader",
      "--experimental-loader",
      "-C",
      "--conditions",
      "--env-file",
      "--env-file-if-exists",
      "--input-type",
      "--title"
    ]);
    NODE_NO_SCRIPT = /* @__PURE__ */ new Set([
      "-e",
      "--eval",
      "-p",
      "--print",
      "-c",
      "--check"
    ]);
  }
});

// block-git-mutation.ts
import { spawnSync as spawnSync2 } from "node:child_process";
import {
  appendFileSync,
  existsSync as existsSync2,
  readFileSync as readFileSync2,
  realpathSync
} from "node:fs";
import { homedir as homedir3 } from "node:os";
import { dirname as dirname2, isAbsolute as isAbsolute2, join as join3, relative, resolve as resolve3 } from "node:path";
import { stdin } from "node:process";
import { text } from "node:stream/consumers";

// node_modules/@deepagents/trajectory/dist/chunk-OK5SWKZH.js
import { join } from "node:path";
function claudeCodeRoot(env) {
  return env.CLAUDE_CONFIG_DIR || join(env.HOME, ".claude");
}

// block-git-mutation.ts
init_shlex();
var CLAUDE = claudeCodeRoot({ ...process.env, HOME: homedir3() });
var LOG_PATH = join3(CLAUDE, "hooks", "block-git-mutation.log");
var [
  { processEnvironment: processEnvironment2, scriptText: scriptText2, stdinScript: stdinScript2, walkCommands: walkCommands2, wordValue: wordValue2 },
  { BinCmdOperator: BinCmdOperator2, walk: walk2 }
] = await Promise.all([
  Promise.resolve().then(() => (init_shell_lex(), shell_lex_exports)),
  Promise.resolve().then(() => (init_sync(), sync_exports))
]).catch((err) => {
  logError("shell-lex", err);
  process.stderr.write(
    "Blocked: the git guard hook could not load shell-lex.ts, so it cannot check this command.\n"
  );
  process.exit(2);
});
var READ_ONLY_COMMANDS = /* @__PURE__ */ new Set([
  "add",
  "apply",
  "blame",
  "cat-file",
  "check-ignore",
  "commit",
  "count-objects",
  "describe",
  "diff",
  "diff-index",
  "diff-tree",
  "clone",
  "fetch",
  "for-each-ref",
  "format-rev",
  // Checks the object store; --lost-found writes only under .git/lost-found.
  "fsck",
  "grep",
  "hash-object",
  "help",
  "init",
  "last-modified",
  "log",
  "ls-files",
  "ls-remote",
  "ls-tree",
  "merge-base",
  "merge-tree",
  "mv",
  "name-rev",
  "patch-id",
  "pull",
  "push",
  "remote",
  "repo",
  "rev-list",
  "rev-parse",
  "rm",
  "shortlog",
  "show",
  "status",
  "stripspace",
  "update-index",
  "url-parse",
  "version",
  "whatchanged",
  // Writes a tree object of the index and moves no ref, as hash-object writes a blob.
  "write-tree"
]);
var READ_ONLY_BRANCH_FLAGS = /* @__PURE__ */ new Set([
  "-a",
  "-r",
  "-v",
  "-vv",
  "--all",
  "--contains",
  "--list",
  "--merged",
  "--no-contains",
  "--no-merged",
  "--points-at",
  "--remotes",
  "--show-current",
  "--verbose"
]);
var VALUE_TAKING_BRANCH_FLAGS = /* @__PURE__ */ new Set([
  "--contains",
  "--no-contains",
  "--merged",
  "--no-merged",
  "--points-at",
  "--format",
  "--sort"
]);
var READ_ONLY_SUBCOMMANDS = /* @__PURE__ */ new Map(
  [
    ["stash", /* @__PURE__ */ new Set(["list", "show"])],
    ["refs", /* @__PURE__ */ new Set(["list", "exists"])],
    ["hook", /* @__PURE__ */ new Set(["list"])],
    ["worktree", /* @__PURE__ */ new Set(["list"])]
  ]
);
var READ_ONLY_REFLOG_SUBCOMMANDS = /* @__PURE__ */ new Set(["show", "exists"]);
var READ_ONLY_CONFIG_FLAGS = /* @__PURE__ */ new Set([
  "--get",
  "--get-all",
  "--get-regexp",
  "--get-urlmatch",
  "--get-color",
  "--get-colorbool",
  "--list",
  "-l"
]);
var WRITE_CONFIG_FLAGS = /* @__PURE__ */ new Set([
  "--add",
  "--unset",
  "--unset-all",
  "--replace-all",
  "--rename-section",
  "--remove-section",
  "--edit",
  "-e"
]);
function logError(stage, err) {
  const message = Error.isError(err) ? err.message : String(err);
  try {
    appendFileSync(
      LOG_PATH,
      `${(/* @__PURE__ */ new Date()).toISOString()} stage=${stage} error=${message}
`
    );
  } catch (logFailure) {
    process.stderr.write(
      `block-git-mutation: cannot write ${LOG_PATH} (${Error.isError(logFailure) ? logFailure.message : String(logFailure)}); stage=${stage} error=${message}
`
    );
  }
}
function pipeHidesFailure(call2) {
  const pipe = (op) => op === BinCmdOperator2.Pipe || op === BinCmdOperator2.PipeAll;
  let at = call2.path.length - 1;
  let piped2 = false;
  for (; at >= 0; at -= 1) {
    const frame = call2.path[at];
    if (frame.kind !== "binary" || !pipe(frame.cmd.op)) break;
    piped2 ||= frame.side === "x";
  }
  if (!piped2) return false;
  for (; at >= 0; at -= 1) {
    const frame = call2.path[at];
    if (frame.kind !== "binary" || pipe(frame.cmd.op)) return false;
    if (frame.side === "x") return frame.cmd.op === BinCmdOperator2.AndStmt;
  }
  return false;
}
var setsPipefail2 = (words) => (words[0] === "set" || words[0] === "setopt") && words.some((word) => /pipe_?fail/i.test(word));
function beforeDashes(args) {
  const at = args.indexOf("--");
  return at === -1 ? args : args.slice(0, at);
}
function skipGitGlobalOptions(tokens, index) {
  let i = index;
  while (i < tokens.length) {
    const token = tokens[i];
    if (token === "-C" || token === "-c") {
      i += 2;
      continue;
    }
    if (token === "--config-env" || token === "--git-dir" || token === "--work-tree" || token === "--namespace" || token === "--exec-path" || token === "--super-prefix") {
      i += 2;
      continue;
    }
    if (token.startsWith("--git-dir=") || token.startsWith("--work-tree=") || token.startsWith("--namespace=") || token.startsWith("--exec-path=") || token.startsWith("--super-prefix=") || token.startsWith("-c")) {
      i += 1;
      continue;
    }
    if (token.startsWith("-")) {
      i += 1;
      continue;
    }
    return i;
  }
  return i;
}
function readOnlyBranch(tokens) {
  if (tokens.length === 0) return true;
  const listing = tokens.some((token) => ["--list", "-l"].includes(token));
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (READ_ONLY_BRANCH_FLAGS.has(token)) {
      if (VALUE_TAKING_BRANCH_FLAGS.has(token)) i += 1;
      continue;
    }
    if (token.startsWith("--format=")) continue;
    if (token.startsWith("--sort=")) continue;
    if (token.startsWith("--contains=")) continue;
    if (token.startsWith("--no-contains=")) continue;
    if (token.startsWith("--merged=")) continue;
    if (token.startsWith("--no-merged=")) continue;
    if (token.startsWith("--points-at=")) continue;
    if (listing && (token === "-l" || !token.startsWith("-"))) continue;
    return false;
  }
  return true;
}
function upstreamBranch(tokens) {
  const [first, ...rest] = tokens;
  if (first === void 0) return false;
  const upstream = first === "-u" || first === "--set-upstream-to" || first === "--unset-upstream" || first.startsWith("--set-upstream-to=");
  return upstream && rest.every((token) => !token.startsWith("-"));
}
function helpRequest(tokens) {
  const first = tokens[0];
  return first !== void 0 && ["--help", "-h"].includes(first);
}
function readOnlyCommit(tokens) {
  for (const token of tokens) {
    if (token === "--") return true;
    if (token.length >= 4 && "--amend".startsWith(token)) return false;
  }
  return true;
}
function skipsHooks(subcommand, args) {
  const options = beforeDashes(args);
  if (subcommand === "commit" && isDryRun(args)) return false;
  for (const token of options) {
    if (token.length >= "--no-v".length && "--no-verify".startsWith(token))
      return true;
    if (subcommand !== "commit" || !/^-[A-Za-z]+$/.test(token)) continue;
    for (const letter of token.slice(1)) {
      if ("mFcCt".includes(letter)) break;
      if (letter === "n") return true;
    }
  }
  return false;
}
var HOOK_SWITCH = /^hook\..+\.enabled$/i;
var HOOK_DEFINITION = /^hook\.(.+)\.(?:command|event)$/i;
var COMMAND_HOOKS = {
  commit: ["pre-commit", "commit-msg"],
  push: ["pre-push"]
};
function changesHooks(environment, subcommand, options, cwd2, folder) {
  if (environment.entries().some(
    ([name, value]) => /^GIT_CONFIG_(?:KEY_\d+|PARAMETERS)$/.test(name) && (value === null || /core\.hookspath|\bhook\./i.test(value))
  ))
    return true;
  let configured;
  for (let i = 0; i < options.length; i += 1) {
    const option = options[i];
    const fromEnvironment = option.startsWith("--config-env");
    let setting;
    if (option === "-c" || option === "--config-env") {
      i += 1;
      setting = options[i];
    } else if (option.startsWith("--config-env=")) {
      setting = option.slice("--config-env=".length);
    } else if (option.startsWith("-c")) {
      setting = option.slice(2);
    }
    if (setting === void 0) continue;
    const [key = "", ...value] = setting.split("=");
    if (HOOK_SWITCH.test(key)) return true;
    const definition = HOOK_DEFINITION.exec(key);
    if (definition) {
      configured ??= configuredHooks(options, cwd2);
      if (configured === void 0 || configured.has(definition[1]))
        return true;
      continue;
    }
    if (key.toLowerCase() !== "core.hookspath") continue;
    if (fromEnvironment || !repoHookFolder(
      COMMAND_HOOKS[subcommand] ?? [],
      options,
      folder,
      value.join("=")
    ))
      return true;
  }
  return false;
}
function gitLocation(globalOptions) {
  const location = [];
  for (let i = 0; i < globalOptions.length; i += 1) {
    const option = globalOptions[i];
    if (option === "-c" || option === "--config-env") i += 1;
    else if (option.startsWith("-c") || option.startsWith("--config-env="))
      continue;
    else if (globalOptions[i - 1] === "-C")
      location.push(option.replace(/^~(?=\/|$)/, homedir3()));
    else location.push(option);
  }
  return location;
}
function configuredHooks(globalOptions, cwd2) {
  const { status, stdout } = spawnSync2(
    "git",
    [
      ...gitLocation(globalOptions),
      "config",
      "--name-only",
      "--get-regexp",
      "^hook\\."
    ],
    { cwd: cwd2, encoding: "utf8" }
  );
  if (status !== 0 && status !== 1) return void 0;
  return new Set(
    stdout.split("\n").flatMap((name) => /^hook\.(.+)\.[^.]+$/.exec(name)?.[1] ?? [])
  );
}
function repoHookFolder(hooks, globalOptions, folder, hooksPath) {
  if (folder === null) return false;
  if (!hooksPath || isAbsolute2(hooksPath) || /^~|[$`]/.test(hooksPath))
    return false;
  const top = spawnSync2(
    "git",
    [...gitLocation(globalOptions), "rev-parse", "--show-toplevel"],
    { cwd: folder, encoding: "utf8" }
  );
  if (top.status !== 0) return false;
  try {
    const root = realpathSync(top.stdout.trim());
    const hookFolder = realpathSync(resolve3(root, hooksPath));
    const inside = relative(root, hookFolder);
    if (inside.startsWith("..") || isAbsolute2(inside)) return false;
    return hooks.some((hook) => existsSync2(join3(hookFolder, hook)));
  } catch (error) {
    if (UNREADABLE_FILE.has(errorCode(error))) return false;
    throw error;
  }
}
var TRAILER = /\b(?:co-authored-by|claude-session)\s*:/i;
var UNREADABLE_FILE = /* @__PURE__ */ new Set([
  "ENOENT",
  "ENOTDIR",
  "EISDIR",
  "EACCES",
  "EPERM"
]);
function errorCode(error) {
  return Error.isError(error) && "code" in error ? error.code : void 0;
}
function carriesTrailer(command3, args, cwd2) {
  if (TRAILER.test(command3)) return true;
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    const file = token === "-F" || token === "--file" ? args[i + 1] : token.startsWith("--file=") ? token.slice("--file=".length) : token.startsWith("-F") && token.length > 2 ? token.slice(2) : void 0;
    if (!file || file === "-") continue;
    try {
      if (TRAILER.test(readFileSync2(resolve3(cwd2, file), "utf8"))) return true;
    } catch (error) {
      if (!UNREADABLE_FILE.has(errorCode(error))) throw error;
    }
  }
  return false;
}
function isPrivateIndex(index) {
  if (index === null) return true;
  const path = index?.replace(/\/+$/, "");
  return !!path && !path.endsWith(".git/index");
}
function privateIndexReadTree(isPrivate, args) {
  return isPrivate && !args.some((token) => /^-[A-Za-z]*u[A-Za-z]*$/.test(token));
}
function namedPaths(args, valueOptions) {
  const paths = [];
  let afterDashes = false;
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (afterDashes) {
      paths.push(token);
      continue;
    }
    if (token === "--") {
      afterDashes = true;
      continue;
    }
    if (valueOptions.has(token)) {
      i += 1;
      continue;
    }
    if (/^-[A-Za-z]+$/.test(token)) {
      const letters = token.slice(1);
      const valueAt = letters.split("").findIndex((letter) => valueOptions.has(`-${letter}`));
      if (valueAt === letters.length - 1) i += 1;
      continue;
    }
    if (token.startsWith("-")) continue;
    paths.push(token);
  }
  return paths;
}
var COMMIT_VALUE_OPTIONS = /* @__PURE__ */ new Set([
  "-m",
  "-F",
  "-c",
  "-C",
  "-t",
  "--message",
  "--file",
  "--reuse-message",
  "--reedit-message",
  "--template",
  "--author",
  "--date",
  "--cleanup",
  "--fixup",
  "--squash",
  "--trailer"
]);
function commitScope(args) {
  const options = beforeDashes(args);
  const pathspecFile = options.some(
    (token) => token.startsWith("--pathspec-from-file")
  );
  const all = options.some(
    (token) => token === "--all" || /^-[A-Za-z]+$/.test(token) && /^-[^mFcCt]*a/.test(token)
  );
  const include = options.some(
    (token) => token.length >= "--inc".length && "--include".startsWith(token) || /^-[A-Za-z]+$/.test(token) && /^-[^mFcCt]*i/.test(token)
  );
  const paths = namedPaths(
    args.filter((token) => !token.startsWith("--pathspec-from-file")),
    COMMIT_VALUE_OPTIONS
  );
  return {
    wholeIndex: all || include || paths.length === 0 && !pathspecFile,
    paths
  };
}
function isDryRun(args) {
  const options = beforeDashes(args);
  return options.some(
    (token) => token.length >= "--dr".length && "--dry-run".startsWith(token)
  );
}
function outputFile(args) {
  const options = beforeDashes(args);
  const at = options.indexOf("--output");
  if (at >= 0) return options[at + 1] ?? "";
  return options.find((arg) => arg.startsWith("--output="))?.slice("--output=".length);
}
function insideGitFolder(path, cwd2) {
  return resolve3(cwd2, path.replace(/^~(?=\/|$)/, homedir3())).split("/").includes(".git");
}
function covers(commitPaths, path) {
  return commitPaths.some(
    (commitPath) => commitPath === path || commitPath === "." || path.startsWith(`${commitPath.replace(/\/+$/, "")}/`)
  );
}
function resyncDiff(subcommand, args) {
  const options = beforeDashes(args);
  return subcommand === "diff" && options.some((arg) => arg === "--cached" || arg === "--staged") && options.includes("-R");
}
function pipeInto(call2, side) {
  const frame = call2.path.at(-1);
  return frame?.kind === "binary" && frame.side === side && (frame.cmd.op === BinCmdOperator2.Pipe || frame.cmd.op === BinCmdOperator2.PipeAll) ? frame.cmd : void 0;
}
var CLONE_VALUE_OPTIONS = /* @__PURE__ */ new Set([
  "-b",
  "--branch",
  "-o",
  "--origin",
  "-c",
  "--config",
  "--depth",
  "--reference",
  "--reference-if-able",
  "--separate-git-dir",
  "-u",
  "--upload-pack",
  "-j",
  "--jobs",
  "--filter",
  "--template",
  "--shallow-since",
  "--shallow-exclude",
  "--server-option",
  "--bundle-uri"
]);
function clonesCheckout(args, cwd2) {
  const [source] = namedPaths(args, CLONE_VALUE_OPTIONS);
  const repository = source && repositoryOf(source);
  if (repository && remoteRepositories(cwd2).has(repository)) return true;
  const folders = args.flatMap((token, at) => {
    const reference = /^--reference(?:-if-able)?(?:=(.*))?$/.exec(token);
    const folder = reference && (reference[1] ?? args[at + 1]);
    return folder ? [folder] : [];
  });
  if (source && !repository) folders.push(source.replace(/^file:\/\//, ""));
  return folders.some(
    (folder) => existsSync2(
      join3(resolve3(cwd2, folder.replace(/^~(?=\/|$)/, homedir3())), ".git")
    )
  );
}
var TREE_COPIERS = /* @__PURE__ */ new Set(["cp", "rsync", "ditto", "tar"]);
function isCheckout(folder) {
  return existsSync2(join3(folder.replace(/\/+$/, ""), ".git"));
}
function archivesIntoCheckout(args, cwd2) {
  const at = args.findIndex((arg) => arg === "-o" || arg === "--output");
  const output = at >= 0 ? args[at + 1] : args.find((arg) => arg.startsWith("--output="))?.slice("--output=".length);
  if (output === void 0) return false;
  let folder = dirname2(resolve3(cwd2, output.replace(/^~(?=\/|$)/, homedir3())));
  for (; ; ) {
    if (isCheckout(folder)) return true;
    const parent = dirname2(folder);
    if (parent === folder) return false;
    folder = parent;
  }
}
function copiesCheckout(tokens, cwd2) {
  const name = tokens[0]?.split("/").at(-1);
  if (name === void 0 || !TREE_COPIERS.has(name)) return void 0;
  const args = tokens.slice(1);
  const at = (path, base) => resolve3(base, path.replace(/^~(?=\/|$)/, homedir3()));
  if (name === "tar") {
    const bundles = args.filter(
      (arg) => /^-?[A-Za-z]+$/.test(arg) && !arg.startsWith("--")
    );
    const creates = args.includes("--create") || bundles.some(
      (arg, i) => (i === 0 || arg.startsWith("-")) && arg.includes("c")
    );
    if (!creates) return void 0;
    let base = cwd2;
    const sources = [];
    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i] ?? "";
      if (arg === "-C" || arg === "--directory")
        base = at(args[i += 1] ?? "", cwd2);
      else if (/^-?[A-Za-z]*f[A-Za-z]*$/.test(arg) && !arg.startsWith("--"))
        i += 1;
      else if (!arg.startsWith("-")) sources.push(at(arg, base));
    }
    return sources.some(isCheckout) ? name : void 0;
  }
  if (name === "rsync" && args.some((arg) => arg.startsWith("--files-from")))
    return void 0;
  if (name === "cp" && !args.some((arg) => /^-[A-Za-z]*[rRa]/.test(arg)))
    return void 0;
  const operands = args.filter((arg) => !arg.startsWith("-"));
  return operands.slice(0, -1).some((source) => isCheckout(at(source, cwd2))) ? name : void 0;
}
function repositoryOf(source) {
  let host;
  let path;
  if (source.includes("://")) {
    if (!URL.canParse(source)) return void 0;
    const url = new URL(source);
    if (url.protocol === "file:") return void 0;
    [host, path] = [url.hostname, url.pathname];
  } else {
    [, host, path] = /^(?:[^@/:]*@)?([^/:]+):(.*)$/.exec(source) ?? [];
  }
  const repository = path?.replace(/\/+$/, "").replace(/\.git$/i, "").replace(/^\/+/, "");
  return host && repository ? `${host}/${repository}`.toLowerCase() : void 0;
}
function remoteRepositories(cwd2) {
  const { stdout } = spawnSync2("git", ["-C", cwd2, "remote", "-v"], {
    encoding: "utf8"
  });
  return new Set(
    (stdout ?? "").split("\n").flatMap((line) => repositoryOf(line.split(/\s+/)[1] ?? "") ?? [])
  );
}
function inThrowawayFolder(path) {
  try {
    const real = realpathSync(path);
    const inside = (root, rest) => {
      const rel = relative(realpathSync(root), real);
      return !rel.startsWith("..") && !isAbsolute2(rel) && rest.test(rel);
    };
    return inside(
      join3("/tmp", `claude-${process.getuid?.()}`),
      /^[^/]+\/[^/]+\/scratchpad(?:\/|$)/
    ) || inside(join3(CLAUDE, "scratch"), /^[^/]/);
  } catch {
    return false;
  }
}
function isBareRepository(path) {
  const { stdout } = spawnSync2(
    "git",
    ["-C", path, "rev-parse", "--is-bare-repository"],
    { encoding: "utf8" }
  );
  return stdout?.trim() === "true";
}
function throwawayRepository(globalOptions, start) {
  if (start === null) return false;
  let folder = start;
  for (let i = 0; i < globalOptions.length; i += 1) {
    const option = globalOptions[i] ?? "";
    if (/^--(?:git-dir|work-tree)(?:=|$)/.test(option)) return false;
    if (option !== "-C") continue;
    const target = globalOptions[i + 1] ?? "";
    if (/[$`]/.test(target)) return false;
    folder = resolve3(folder, target.replace(/^~(?=\/|$)/, homedir3()));
    i += 1;
  }
  const toplevel = spawnSync2(
    "git",
    ["-C", folder, "rev-parse", "--show-toplevel"],
    { encoding: "utf8" }
  );
  if (toplevel.status !== 0 || !inThrowawayFolder(toplevel.stdout.trim()))
    return false;
  const { stdout, status } = spawnSync2("git", ["-C", folder, "remote", "-v"], {
    encoding: "utf8"
  });
  if (status !== 0) return false;
  return stdout.split("\n").filter(Boolean).every((line) => {
    const url = line.split(/\s+/)[1] ?? "";
    if (repositoryOf(url)) return false;
    const remote = resolve3(folder, url.replace(/^file:\/\//, ""));
    return inThrowawayFolder(remote) && isBareRepository(remote);
  });
}
function readOnlySymbolicRef(args) {
  const rest = args.filter(
    (arg) => !["-q", "--quiet", "--short", "--no-recurse", "--recurse"].includes(arg)
  );
  return rest.length === 1 && !rest[0].startsWith("-");
}
var TAG_LIST_OPTIONS = /* @__PURE__ */ new Set([
  "-l",
  "--list",
  "--contains",
  "--no-contains",
  "--points-at",
  "--merged",
  "--no-merged"
]);
var TAG_LIST_MODIFIERS = /* @__PURE__ */ new Set([
  "--sort",
  "--format",
  "-i",
  "--ignore-case",
  "--column",
  "--no-column",
  "--color",
  "--no-color"
]);
function readOnlyTag(args) {
  const option = (arg) => arg.split("=")[0];
  const lists = (arg) => TAG_LIST_OPTIONS.has(option(arg)) || /^-n\d*$/.test(arg);
  const modifies = (arg) => TAG_LIST_MODIFIERS.has(option(arg));
  if (!args.every((arg) => !arg.startsWith("-") || lists(arg) || modifies(arg)))
    return false;
  return args.some(lists) || args.every((arg) => arg.startsWith("-"));
}
function readOnlyReflog(tokens) {
  const first = tokens[0];
  if (first === void 0) return true;
  if (first.startsWith("-")) return true;
  return READ_ONLY_REFLOG_SUBCOMMANDS.has(first);
}
function readOnlyInterpretTrailers(args) {
  return args.includes("--parse") && !args.includes("--in-place");
}
function readOnlyConfig(args) {
  for (const tok of args) {
    if (WRITE_CONFIG_FLAGS.has(tok)) return false;
  }
  for (const tok of args) {
    if (READ_ONLY_CONFIG_FLAGS.has(tok) || tok.startsWith("--get")) return true;
  }
  const positional = args.filter((tok) => !tok.startsWith("-"));
  return positional.length <= 1;
}
var CONFIG_SCOPES = /* @__PURE__ */ new Set([
  "--local",
  "--global",
  "--system",
  "--worktree"
]);
function hooksPathConfig(tokens, globalOptions, folder) {
  const fileOption = (token) => token === "--file" || token === "-f";
  const args = tokens.filter(
    (token, i) => !CONFIG_SCOPES.has(token) && !token.startsWith("--file=") && !fileOption(token) && !fileOption(tokens[i - 1])
  );
  const unset = args[0] === "--unset";
  const [key, ...values2] = unset ? args.slice(1) : args;
  if (key?.toLowerCase() !== "core.hookspath") return false;
  if (values2.some((token) => token.startsWith("-"))) return false;
  if (unset) return values2.length === 0;
  const beyondRepo = tokens.some(
    (token) => token === "--global" || token === "--system" || token.startsWith("--file=") || fileOption(token)
  );
  return !beyondRepo && values2.length === 1 && repoHookFolder(
    Object.values(COMMAND_HOOKS).flat(),
    globalOptions,
    folder,
    values2[0]
  );
}
var SCRIPT_FLAGS = /* @__PURE__ */ new Map([
  ["node", /* @__PURE__ */ new Set(["-e", "--eval", "-p", "--print"])],
  ["bun", /* @__PURE__ */ new Set(["-e", "--eval", "-p", "--print"])],
  ["deno", /* @__PURE__ */ new Set(["eval"])],
  ["python", /* @__PURE__ */ new Set(["-c"])],
  ["python3", /* @__PURE__ */ new Set(["-c"])]
]);
function inlineScripts(words) {
  const scripts = [];
  for (let i = 0; i < words.length; i += 1) {
    const flags = SCRIPT_FLAGS.get(words[i].split("/").pop() ?? "");
    if (!flags) continue;
    for (let j = i + 1; j < words.length - 1; j += 1) {
      const flag = words[j];
      if (flags.has(flag)) {
        scripts.push(words[j + 1]);
        break;
      }
      if (!flag.startsWith("-")) break;
    }
  }
  return scripts;
}
var STDIN_INTERPRETERS = /* @__PURE__ */ new Set([
  "node",
  "bun",
  "deno",
  "tsx",
  "python",
  "python3"
]);
var UNREAD = "<expr>";
function listItems(text2) {
  const item = /\s*(?:([A-Za-z]{0,2})(['"`])((?:\\.|(?!\2)[^\\])*)\2|(?:[^,(]|\([^)]*\))+)\s*(?:,|$)/g;
  return [...text2.matchAll(item)].filter((match) => match[0].trim() !== "").map((match) => match[2] && !/f/i.test(match[1]) ? match[3] : UNREAD);
}
function stringMask(script) {
  const inside = new Array(script.length).fill(false);
  let i = 0;
  while (i < script.length) {
    const quote2 = script[i];
    if (quote2 !== "'" && quote2 !== '"' && quote2 !== "`") {
      i += 1;
      continue;
    }
    const close = quote2 !== "`" && script.startsWith(quote2.repeat(3), i) ? quote2.repeat(3) : quote2;
    const multiline = close.length === 3 || quote2 === "`";
    let j = i + close.length;
    while (j < script.length && !script.startsWith(close, j)) {
      if (!multiline && script[j] === "\n") break;
      j += script[j] === "\\" ? 2 : 1;
    }
    const end = Math.min(
      j + (script.startsWith(close, j) ? close.length : 0),
      script.length
    );
    inside.fill(true, i, end);
    i = Math.max(end, i + 1);
  }
  return inside;
}
function shellText(quote2, body) {
  const text2 = quote2 === "`" ? body.replaceAll(/\$\{[^}]*\}/g, "$expr") : body;
  return text2.replaceAll(/\\(.)/gs, (_, ch) => {
    if (ch === "n") return "\n";
    if (ch === "t") return "	";
    return ch;
  });
}
function scriptGitCommands(script) {
  const commands = [];
  const inside = stringMask(script);
  const call2 = /\b(?:execSync|exec|execFileSync|execFile|spawnSync|spawn|system|run|call|check_call|check_output|getoutput|Popen)\s*\(\s*/g;
  for (const match of script.matchAll(call2)) {
    if (inside[match.index]) continue;
    const rest = script.slice(match.index + match[0].length);
    const string = rest.match(/^(['"`])((?:\\.|(?!\1)[^\\])*)\1/);
    if (string) {
      if (string[2] === "git") {
        const list2 = rest.slice(string[0].length).match(/^\s*,\s*\[([^\]]*)\]/);
        commands.push({
          kind: "words",
          words: ["git", ...listItems(list2?.[1] ?? "")]
        });
      } else if (/^git\s/.test(string[2])) {
        commands.push({
          kind: "shell",
          text: shellText(string[1], string[2])
        });
      }
      continue;
    }
    const list = rest.match(/^\[([^\]]*)\]/);
    if (list) {
      const items = listItems(list[1]);
      if (items[0] === "git") commands.push({ kind: "words", words: items });
    }
  }
  return commands;
}
function gitCall(tokens, from = 0) {
  const gitIndex = from;
  const program2 = tokens[gitIndex];
  if (program2 !== "git" && !program2?.endsWith("/git")) return null;
  const subcommandIndex = skipGitGlobalOptions(tokens, gitIndex + 1);
  const subcommand = tokens[subcommandIndex];
  if (subcommand === void 0 || subcommand === UNREAD) return null;
  return {
    prefix: tokens.slice(0, gitIndex),
    globalOptions: tokens.slice(gitIndex + 1, subcommandIndex),
    subcommand,
    args: tokens.slice(subcommandIndex + 1)
  };
}
var STAGING_COMMANDS = /* @__PURE__ */ new Set(["add", "rm", "mv"]);
function stagesNothing(args) {
  const options = beforeDashes(args);
  return options.some(
    (token) => token === "--dry-run" || /^-[A-Za-z]*n[A-Za-z]*$/.test(token)
  );
}
function callWords(call2) {
  const cmd = call2.stmt.cmd;
  if (cmd?.type !== "CallExpr") return { items: [], from: 0 };
  const item = (word) => {
    const value = wordValue2(call2.source, word, call2);
    return { text: value ?? scriptText2(call2.source, word), value };
  };
  const program2 = call2.words[0]?.node;
  const at = program2 === void 0 ? -1 : cmd.args.indexOf(program2);
  const prefix = [
    ...cmd.assigns.map(({ name, value }) => {
      const word = value ? item(value) : { text: "", value: "" };
      return {
        text: `${name?.value ?? ""}=${word.text}`,
        value: word.value === null ? null : `${name?.value ?? ""}=${word.value}`
      };
    }),
    ...cmd.args.slice(0, at < 0 ? cmd.args.length : at).map(item)
  ];
  return {
    items: [...prefix, ...call2.words.map(({ node }) => item(node))],
    from: prefix.length
  };
}
function interpreterBlocks(call2, words, cwd2, depth) {
  const blocked = [];
  const run = (command3, script) => {
    const folder = /\bcwd\b/.test(script) ? null : call2.cwd;
    if (command3.kind === "shell") {
      blocked.push(
        ...blockedGitCommands(command3.text, "bash", cwd2, folder, depth + 1)
      );
      return;
    }
    const git = gitCall(command3.words);
    if (git)
      blocked.push(
        ...judge(
          [
            {
              ...git,
              isPrivate: false,
              piped: false,
              environment: /* @__PURE__ */ new Map(),
              resync: false,
              script: command3.words.join(" "),
              folder
            }
          ],
          cwd2
        )
      );
  };
  for (const script of inlineScripts(words))
    for (const command3 of scriptGitCommands(script)) run(command3, script);
  const stdin2 = stdinScript2(call2.source, call2.stmt);
  if (stdin2 !== null && words.some((word) => STDIN_INTERPRETERS.has(word.split("/").at(-1) ?? "")))
    for (const command3 of scriptGitCommands(stdin2)) run(command3, stdin2);
  return blocked;
}
function blockedGitCommands(command3, variant, cwd2, start, depth) {
  const walked2 = walkGit(command3, variant, cwd2, start, depth);
  if (walked2.kind === "unreadable") return [];
  if (walked2.kind === "unwalked")
    return [{ subcommand: walked2.script, reason: `unwalked-${walked2.reason}` }];
  return walked2.blocked;
}
function walkGit(command3, variant, cwd2, start, depth) {
  const found = [];
  const pipefail = /* @__PURE__ */ new Set();
  const resyncs = /* @__PURE__ */ new Set();
  const functions = [];
  const walked2 = walkCommands2(
    command3,
    variant,
    start,
    (call2) => {
      const { items, from } = callWords(call2);
      const words = items.map(({ text: text2 }) => text2);
      const program2 = words.slice(from);
      if (setsPipefail2(program2)) pipefail.add(call2.source);
      if (depth < 2) {
        found.push(interpreterBlocks(call2, words, cwd2, depth));
        const called = calledFunction(functions, call2, program2[0]);
        if (called)
          found.push(
            blockedGitCommands(
              withArguments(called, program2.slice(1)),
              call2.variant,
              cwd2,
              call2.cwd,
              depth + 1
            )
          );
      }
      const git = gitCall(words, from);
      if (git === null) {
        const copier = copiesCheckout(program2, cwd2);
        if (copier)
          found.push([{ subcommand: copier, reason: "checkout-copy" }]);
        return void 0;
      }
      if (functions.some((fn) => fn.readsArguments && fn.holds(call2)))
        return void 0;
      const environment = processEnvironment2(
        call2.environment,
        items.slice(0, from)
      );
      if (resyncDiff(git.subcommand, git.args)) {
        const pipe = pipeInto(call2, "x");
        if (pipe) resyncs.add(pipe);
      }
      const into = pipeInto(call2, "y");
      found.push({
        ...git,
        isPrivate: isPrivateIndex(environment.get("GIT_INDEX_FILE")),
        piped: !pipefail.has(call2.source) && pipeHidesFailure(call2),
        environment,
        resync: into !== void 0 && resyncs.has(into),
        script: call2.source.toString(),
        folder: environment.has("GIT_DIR") || environment.has("GIT_WORK_TREE") ? null : call2.cwd
      });
      return void 0;
    },
    (script) => functions.push(...shellFunctions(script))
  );
  if (walked2.kind === "unreadable" || walked2.kind === "unwalked") return walked2;
  return { kind: "read", blocked: judge(found, cwd2) };
}
function shellFunctions(script) {
  const functions = [];
  walk2(script.stmts, (node) => {
    if (node.type !== "FuncDecl" || node.body === null) return;
    const { start, end } = node.body;
    const quotes = [];
    const found = [];
    let moves = false;
    walk2(node.body, (part) => {
      if (part.type === "CallExpr") {
        const [first, second] = part.args.map(
          (word) => script.source.subarray(word.start, word.end).toString()
        );
        moves ||= first === "shift" || first === "set" && second === "--";
      }
      if (part.type === "DblQuoted") quotes.push(part);
      else if (part.type === "ParamExp" && /^[1-9@*]$/.test(part.param?.value ?? "") && !part.excl && !part.length && !part.width && part.index === null && part.slice === null && part.repl === null && part.exp === null && part.modifiers.length === 0)
        found.push({
          start: part.start - start,
          end: part.end - start,
          name: part.param.value
        });
    });
    functions.push({
      names: [node.name, ...node.names].flatMap(
        (name) => name ? [name.value] : []
      ),
      body: script.source.subarray(start, end),
      readsArguments: found.length > 0,
      positionals: (moves ? [] : found).map((positional) => ({
        ...positional,
        quoted: quotes.some(
          (quote2) => quote2.start - start < positional.start && positional.end <= quote2.end - start
        )
      })),
      end,
      source: script.source,
      holds: (call2) => call2.source === script.source && call2.stmt.start >= start && call2.stmt.end <= end
    });
  });
  return functions;
}
function calledFunction(functions, call2, name) {
  if (name === void 0) return void 0;
  return functions.findLast(
    (fn) => fn.names.includes(name) && fn.source === call2.source && fn.end <= call2.stmt.start && !fn.holds(call2)
  );
}
function withArguments(fn, args) {
  const escape = (arg) => arg.replaceAll(/[\\"$`]/g, "\\$&");
  let out = "";
  let at = 0;
  for (const { start, end, name, quoted } of fn.positionals) {
    const values2 = name === "@" || name === "*" ? args : [args[Number(name) - 1] ?? ""];
    const value = quoted ? values2.map(escape).join(name === "@" ? '" "' : " ") : values2.map(quote).join(" ");
    out += fn.body.subarray(at, start).toString() + value;
    at = end;
  }
  return out + fn.body.subarray(at).toString();
}
function judge(found, cwd2) {
  const blocked = [];
  const guard = (subcommand) => blocked.push({ subcommand, reason: "guard" });
  for (const [at, call2] of found.entries()) {
    if (Array.isArray(call2)) {
      blocked.push(...call2);
      continue;
    }
    const later2 = found.slice(at + 1).filter((item) => !Array.isArray(item));
    const { subcommand, args, isPrivate, globalOptions, script } = call2;
    if (helpRequest(args)) continue;
    const output = outputFile(args);
    if (output !== void 0 && (subcommand === "diff-tree" || subcommand === "diff-index" || insideGitFolder(output, cwd2))) {
      guard(subcommand);
      continue;
    }
    if (subcommand === "branch") {
      if (!readOnlyBranch(args) && !upstreamBranch(args)) guard(subcommand);
      continue;
    }
    if (subcommand === "commit" || subcommand === "push") {
      if (skipsHooks(subcommand, args) || changesHooks(
        call2.environment,
        subcommand,
        globalOptions,
        cwd2,
        call2.folder
      ) || subcommand === "commit" && (!readOnlyCommit(args) || carriesTrailer(script, args, cwd2)))
        guard(subcommand);
      else if (subcommand === "commit" && !isPrivate && !isDryRun(args) && commitScope(args).wholeIndex)
        blocked.push({ subcommand, reason: "whole-index" });
      else if (subcommand === "commit" && !isDryRun(args) && call2.piped)
        blocked.push({ subcommand, reason: "piped-commit" });
      continue;
    }
    if (STAGING_COMMANDS.has(subcommand)) {
      if (isPrivate || stagesNothing(args)) continue;
      const staged = namedPaths(
        args.filter((token) => !token.startsWith("--pathspec-from-file")),
        /* @__PURE__ */ new Set()
      );
      const committed = later2.filter(
        (run) => run.subcommand === "commit" && !run.isPrivate && !isDryRun(run.args)
      ).flatMap((run) => commitScope(run.args).paths);
      if (staged.length === 0 || !staged.every((path) => covers(committed, path)))
        blocked.push({ subcommand, reason: "shared-index" });
      continue;
    }
    if (subcommand === "apply") {
      const toIndex = args.some(
        (token) => ["--cached", "--index", "--3way", "-3"].includes(token)
      );
      const resync = call2.resync && namedPaths(args, /* @__PURE__ */ new Set()).length === 0;
      if (toIndex && !isPrivate && !args.includes("--check") && !resync)
        blocked.push({ subcommand, reason: "shared-index" });
      continue;
    }
    if (subcommand === "update-index") {
      const refreshOnly = args.every(
        (token) => [
          "-q",
          "--refresh",
          "--really-refresh",
          "--ignore-missing",
          "--unmerged"
        ].includes(token)
      );
      if (!isPrivate && !refreshOnly)
        blocked.push({ subcommand, reason: "shared-index" });
      continue;
    }
    if (subcommand === "archive") {
      if (archivesIntoCheckout(args, cwd2))
        blocked.push({ subcommand: "git archive", reason: "checkout-copy" });
      continue;
    }
    if (subcommand === "clone") {
      if (clonesCheckout(args, cwd2))
        blocked.push({ subcommand, reason: "checkout-clone" });
      continue;
    }
    if (subcommand === "tag") {
      if (!readOnlyTag(args) && !throwawayRepository(globalOptions, call2.folder))
        guard(subcommand);
      continue;
    }
    if (subcommand === "symbolic-ref") {
      if (!readOnlySymbolicRef(args)) guard(subcommand);
      continue;
    }
    const readingForms = READ_ONLY_SUBCOMMANDS.get(subcommand);
    if (readingForms) {
      if (!readingForms.has(args[0] ?? "")) guard(subcommand);
      continue;
    }
    if (subcommand === "read-tree") {
      if (!privateIndexReadTree(isPrivate, args)) guard(subcommand);
      continue;
    }
    if (subcommand === "reflog") {
      if (!readOnlyReflog(args)) guard(subcommand);
      continue;
    }
    if (subcommand === "config") {
      if (!readOnlyConfig(args) && !hooksPathConfig(args, globalOptions, call2.folder))
        guard(subcommand);
      continue;
    }
    if (subcommand === "interpret-trailers") {
      if (!readOnlyInterpretTrailers(args)) guard(subcommand);
      continue;
    }
    if (!READ_ONLY_COMMANDS.has(subcommand)) guard(subcommand);
  }
  return blocked;
}
function deny(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason
      }
    })
  );
}
var REASONS = {
  guard: "User guardrail: agents may inspect git state and may init, commit, fetch, pull, push, and set up remotes and upstream branches, and point core.hooksPath at the repo's hook folder, but must not reset, checkout, switch, restore, merge, rebase, tag (allowed only in a throwaway repo under a session scratchpad or ~/.claude/scratch whose every remote is a bare repo there; name that repo with `git -C <repo> tag`, not with cd), or otherwise rewrite history, refs, or the working tree unless the user changes this hook. Also blocked on a commit or push: --no-verify, -c core.hooksPath set to anything but a folder of the repo that holds the command's hook (name the repo with -C, not cd), a hook.*.enabled key, a hook.<name>.command or .event key for a hook that config already defines, and these keys set through --config-env, GIT_CONFIG_PARAMETERS or GIT_CONFIG_KEY_<n> (fix what the repo hook reports, or ask the user) and an attribution trailer in a commit message (Co-Authored-By:, Claude-Session:). The same rules apply to git that a node or python script runs.",
  "shared-index": "Every session in a checkout shares .git/index, and a commit without paths takes everything staged there. Stage only in the Bash command that commits those paths: `git add -- <paths> && git commit --only -m <msg> -- <paths>` (delete or move a file with plain rm or mv, then name the old and new paths).",
  "whole-index": "A commit without paths, or with -a or -i, takes everything staged in the shared .git/index, including files another session staged. Name the paths: `git commit -m <msg> -- <paths>`.",
  "piped-commit": "A pipe after git commit hides its exit status: the pipeline returns the last filter's status, so a later `&&` step runs even when the pre-commit hook refuses the commit. Drop the pipe (read the full commit output), or put `set -o pipefail;` first.",
  "checkout-clone": "Every session shares one checkout, and AGENTS.md forbids a clone, worktree or other copy of it, by its folder or its URL: a copy proves the copy, not what ships. Build and test in the checkout; the pre-push Build proves an exact commit in a snapshot. Read an old file with `git show <rev>:<path>`.",
  "checkout-copy": "Every session shares one checkout, and CLAUDE.md forbids a clone, worktree or other copy of it, made with git or with cp, rsync, ditto or tar: a copy proves the copy, not what ships. Build and test in the checkout; copy a single file or a subfolder if you need one. Read an old file with `git show <rev>:<path>`.",
  "unwalked-depth": "A function this command calls runs a script nested more than 4 shells deep, which the guard does not read, so it may run any git command. Write the command out.",
  "unwalked-unknown-text": "A function this command calls runs a script (an eval or trap action, a shell's -c string, heredoc or piped stdin, or the command of ssh, watch or a runner's -c) whose text depends on a value the guard cannot know, so it may run any git command. Write the command out.",
  "unwalked-unknown-option": "A function this command calls runs a wrapper (env, nice, sudo, timeout\u2026) with an option the guard does not know, so the guard cannot tell which command it runs: it may be git. Drop the option or write the command out.",
  "unwalked-unknown-program": "A function this command calls runs a program whose name brace expansion, a glob or a split by an IFS the command sets could change, so the guard cannot tell which program it is: it may be git. Write the program name out."
};
function block(command3, blocked) {
  const gitText = [
    ...new Set(
      blocked.map(({ subcommand, reason: reason2 }) => {
        if (reason2 === "checkout-copy") return subcommand;
        if (reason2.startsWith("unwalked-"))
          return `a script the guard cannot read (${subcommand})`;
        return `git ${subcommand}`;
      })
    )
  ].join(", ");
  const reasons = [...new Set(blocked.map(({ reason: reason2 }) => reason2))].map(
    (reason2) => REASONS[reason2]
  );
  const reason = `Blocked ${gitText}. ${reasons.join(" ")} Routes that stay open: discard your own edit to a file with \`git show HEAD:<path> > <path>\`; list tags with \`git for-each-ref refs/tags\`; work on the current branch and fix forward (no new branch, no revert); commit only your hunks of a shared file through a private index (\`GIT_INDEX_FILE=<scratch>/index git read-tree HEAD\`, stage and commit with the same variable, then \`git diff --cached -R --binary -- <paths> | git apply --cached\`). For anything else, give the user the exact command to run with \`!\`, and never reach it another way. Command: ${command3}`;
  deny(reason);
}
async function readInput() {
  try {
    return JSON.parse(await text(stdin));
  } catch (err) {
    logError("parse-stdin", err);
    process.stderr.write(
      "Blocked: the git guard hook could not read its input, so it cannot check this command.\n"
    );
    process.exit(2);
  }
}
var input = await readInput();
var toolName = input.tool_name ?? "";
if (toolName !== "Bash" && toolName !== "Monitor") process.exit(0);
var command2 = input.tool_input?.command ?? input.tool_input?.cmd ?? "";
var cwd = input.cwd ?? process.cwd();
try {
  const { shellTrap: shellTrap2 } = await Promise.resolve().then(() => (init_shell_traps(), shell_traps_exports));
  const trap2 = shellTrap2({
    command: command2,
    tool: toolName,
    cwd,
    dialect: "bash"
  });
  if (trap2) {
    deny(`${trap2} Command: ${command2}`);
    process.exit(0);
  }
} catch (err) {
  logError("shell-traps", err);
}
if (!/git|\b(?:cp|rsync|ditto|tar)\b/.test(command2)) process.exit(0);
var walked = walkGit(command2, "bash", cwd, cwd, 0);
if (walked.kind === "unreadable") {
  logError("walk", walked.message);
  process.stderr.write(
    `Blocked: the git guard hook could not read this command (${walked.message}), so it cannot check it.
`
  );
  process.exit(2);
}
if (walked.kind === "unwalked") {
  const UNWALKED_WHY = {
    depth: "nested more than 4 shells deep",
    "unknown-text": "its text depends on a value the guard cannot know",
    "unknown-option": "a wrapper option the guard does not know",
    "unknown-program": "brace expansion, a glob or an IFS split could change its program name"
  };
  logError("walk", `unwalked script (${walked.reason}): ${walked.script}`);
  process.stderr.write(
    `Blocked: the git guard hook could not read a script this command runs (${UNWALKED_WHY[walked.reason]}): ${walked.script}; write the command out.
`
  );
  process.exit(2);
}
if (walked.blocked.length > 0) block(command2, walked.blocked);
/*! Bundled license information:

sh-syntax/lib/sync/processor.js:
  (* istanbul ignore if -- @preserve *)
*/
