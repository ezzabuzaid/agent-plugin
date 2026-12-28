// Lists what a node-native scan has to judge in one repository, without
// judging it:
//   - each workspace's direct dependencies that a catalog entry, or e18e,
//     covers, with every import site and the members that site uses. From
//     e18e count its `native` replacements and its `removal` verdicts (the
//     package can just be deleted, `removal` carries e18e's reason), each only
//     when Node ships it: the surface has the id, its `nodeFeatureId` loads in
//     this Node, it links Node's docs, or it is ECMAScript (an MDN
//     `Web/JavaScript/` page). Bun, Deno, browser-only and tooling advice
//     (jquery → DOM, lodash wholesale, npm-check) do not count;
//   - calls to APIs the surface marks deprecated (stability 0) or legacy (3),
//     found through the file's own import of the module, or as `new X(` and
//     `X.member(` for a global such as Buffer;
//   - lines that match a catalog idiom's `seed` (a place to look, never proof
//     that the idiom is there or that nothing else is);
//   - the start commands of the workspace's own files (package.json scripts, Nx
//     targets, workflows, Dockerfiles, compose files, shell scripts, shebangs,
//     the hooks and command settings of Claude Code):
//     every start of `node`, and each start of a program that a dependency of
//     the workspace, or of the repository's root, brings as a `bin`. Every
//     start whose program could not be read is listed too, with the reason;
//   - declared dependencies that Node shadows: a bare name such as `buffer` or
//     `punycode` always loads Node's built-in module, never the package.
// It reads the files git tracks or would track, so .gitignore applies, and
// writes nothing there. A path of git that is a folder (a submodule) or a link to
// itself has no text and is passed over. Like the probe, it runs itself on the Node the surface
// was built on (`--surface`), because what "Node ships" means is that Node.
// When the machine's Node is another version, that Node is downloaded once,
// with a checksum, into get-node's cache folder.
//
//   node scripts/dist/inventory.mjs <repo> [--catalog <dir>] [--surface <path>]
//     [--e18e <version|url>] [--node-mirror <url>]
//
// `--e18e` is a module-replacements version (fetched from unpkg), or the URL
// that serves its native.json, micro-utilities.json and preferred.json
// manifests (a mirror). `--node-mirror` is the base URL Node is downloaded
// from (default: get-node's rule, see on-node.mjs).
//
// A catalog entry covers a package that it names under `replaces` or
// `commands`. For such a dependency, each import site splits the names it uses
// (named imports, members read off a default or namespace binding, and
// `default` when that binding is called or constructed) into `mapped`, which a
// mapping row of the entries covers, and `unmapped`, which keep the package
// unless a reader finds otherwise. `gaps` holds, for each used name, the gap
// rows the entries prove for it (`'cloneDeep: class instance'` is a case of
// `cloneDeep`): a mapped name with gaps maps except in those cases.
// `improvements` holds, the same way, the rows where Node does better than the
// package (`improves`): a change the migration brings, not a reason to keep it.
// The `commands` rows split a start site that runs a program the same way, and
// the one name it uses is that program: `mapped: ['nodemon']`, with the gaps of
// the rows `'nodemon: <case>'`. A start that names the package and not a program
// (`npx @scope/name@1`, also `npm exec`, `pnpm dlx`, `pnpx`, `bunx`) uses the
// program that npm runs for it: the only one of the package, else the one with
// the name of the package. Where npm finds none, the name is the word as written,
// which no row maps.
//
// An e18e replacement that the surface marks deprecated or legacy does not
// count: Node itself says not to use it (util.inherits → class extends).
//
// A workspace is a directory with a package.json. `runtime` is 'browser' when
// its package.json has a `browser` field, or when one of its tsconfig*.json
// files has DOM in `lib` and none of them has node in `types`; otherwise
// 'node'. `signals` say what was seen.
//
// Stdout is one JSON document:
//   { repo, e18e, notInstalled,
//     features: [{ entry, name, effect?, cases: [{ case, effect }] }],
//     starts, workspaces: [{ path, runtime, signals,
//       dependencies: [{ package, entries, e18e, removal?, sites: [
//         { file, line, specifier, typeOnly, imports, members, mapped?, unmapped?, gaps?, improvements? }
//         | { file, line, start: true, command, program, mapped?, unmapped?, gaps?, improvements? }
//         | { file, line, start: true, specifier, flag }] }],
//       shadowed: [{ package, sites, pathSites }],
//       starts: [<start>],
//       deprecated: [{ file, line, api, guidance }],
//       seeds: [{ file, line, entry, idiom }] }] }
// A site with `start: true` is a start command: one that runs the dependency's
// `program`, or one that loads its module with a `flag` of Node (`--import
// dotenv/config`; `--require` and `--experimental-loader` too, by any spelling,
// also in NODE_OPTIONS). It is in the workspace that declares the dependency,
// which is the root's when the file's own workspace does not declare it.
//
// `shadowed` has a declared dependency that is named like a built-in module.
// `sites` are its imports that load the built-in. `pathSites` are those that
// do reach the package, by a path (`punycode/`). Both are
// [{ file, line, specifier, typeOnly }].
//
// A <start> is a row of starts.mjs, whose header has every field: of the kind
// `node` or `unread`, or of the kind `program` with `package`, the dependency
// that brings the program. A start is in the deepest workspace that holds its
// file; the `starts` beside `workspaces` has those of files outside them all.
// Beside the fields of starts.mjs, a `node` row has what the catalog knows of
// its flags and variables, each an empty list when that is nothing:
//   spellings  [{ entry, spelling, now, gaps, improvements }]: each older
//              spelling (a `spellings` key of an entry) that the start has, once.
//              It is compared as written, with an underscore read as a dash; a
//              key with a value (`--unhandled-rejections=throw`) is one flag
//              with that value. `now` is what to write in its place, null when
//              nothing takes it. `gaps` and `improvements` are lists of text.
//   uses       the names of the `features` that the start turns on, by any
//              spelling. Of a flag and its `--no-` form, the last one counts.
//
// `features` has each opt-in feature of a start that the catalog knows, once:
// `name` is its flag or variable, and `effect` what it changes. `cases` has the
// effects proven for one case of it; `effect` is absent when there are only
// cases (`--disable-proto`, whose effect depends on its value).
//
// `notInstalled` names, once, each declared dependency that has no installed
// package: what it brings as `bin` is not known, so its starts are missing.
// Exit 0: listed. Exit 2: not a git work tree, e18e unreachable, the
// surface's Node could not be fetched, or a read failed (also: a package.json
// or a surface entry of a shape that has no meaning); reason on stderr.
//
// Built from scripts/src by build.ts: edit the source, then run `npm run build`.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  runOn
} from "./chunks/chunk-DD2MISUP.mjs";
import {
  memberOf,
  parseSpec,
  readCatalog
} from "./chunks/chunk-JBLKECM7.mjs";
import "./chunks/chunk-ZWO4JSWG.mjs";
import "./chunks/chunk-Q3YWH4QY.mjs";
import {
  __commonJS,
  __esm,
  __export,
  __require,
  __toCommonJS,
  __toESM
} from "./chunks/chunk-GSDM2C27.mjs";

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
          rename(from, to2, callback) {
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
          this._exitPromise = new Promise((resolve6) => {
            this._resolveExitPromise = resolve6;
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

// ../../../../node_modules/yaml/dist/nodes/identity.js
var require_identity = __commonJS({
  "../../../../node_modules/yaml/dist/nodes/identity.js"(exports) {
    "use strict";
    var ALIAS = /* @__PURE__ */ Symbol.for("yaml.alias");
    var DOC = /* @__PURE__ */ Symbol.for("yaml.document");
    var MAP = /* @__PURE__ */ Symbol.for("yaml.map");
    var PAIR = /* @__PURE__ */ Symbol.for("yaml.pair");
    var SCALAR = /* @__PURE__ */ Symbol.for("yaml.scalar");
    var SEQ = /* @__PURE__ */ Symbol.for("yaml.seq");
    var NODE_TYPE = /* @__PURE__ */ Symbol.for("yaml.node.type");
    var isAlias2 = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === ALIAS;
    var isDocument = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === DOC;
    var isMap2 = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === MAP;
    var isPair = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === PAIR;
    var isScalar2 = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SCALAR;
    var isSeq2 = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SEQ;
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
    var hasAnchor = (node) => (isScalar2(node) || isCollection(node)) && !!node.anchor;
    exports.ALIAS = ALIAS;
    exports.DOC = DOC;
    exports.MAP = MAP;
    exports.NODE_TYPE = NODE_TYPE;
    exports.PAIR = PAIR;
    exports.SCALAR = SCALAR;
    exports.SEQ = SEQ;
    exports.hasAnchor = hasAnchor;
    exports.isAlias = isAlias2;
    exports.isCollection = isCollection;
    exports.isDocument = isDocument;
    exports.isMap = isMap2;
    exports.isNode = isNode;
    exports.isPair = isPair;
    exports.isScalar = isScalar2;
    exports.isSeq = isSeq2;
  }
});

// ../../../../node_modules/yaml/dist/visit.js
var require_visit = __commonJS({
  "../../../../node_modules/yaml/dist/visit.js"(exports) {
    "use strict";
    var identity = require_identity();
    var BREAK = /* @__PURE__ */ Symbol("break visit");
    var SKIP = /* @__PURE__ */ Symbol("skip children");
    var REMOVE = /* @__PURE__ */ Symbol("remove node");
    function visit(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity.isDocument(node)) {
        const cd2 = visit_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd2 === REMOVE)
          node.contents = null;
      } else
        visit_(null, node, visitor_, Object.freeze([]));
    }
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    function visit_(key, node, visitor, path) {
      const ctrl = callVisitor(key, node, visitor, path);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visit_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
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
        } else if (identity.isPair(node)) {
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
      if (identity.isDocument(node)) {
        const cd2 = await visitAsync_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd2 === REMOVE)
          node.contents = null;
      } else
        await visitAsync_(null, node, visitor_, Object.freeze([]));
    }
    visitAsync.BREAK = BREAK;
    visitAsync.SKIP = SKIP;
    visitAsync.REMOVE = REMOVE;
    async function visitAsync_(key, node, visitor, path) {
      const ctrl = await callVisitor(key, node, visitor, path);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visitAsync_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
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
        } else if (identity.isPair(node)) {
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
      if (identity.isMap(node))
        return visitor.Map?.(key, node, path);
      if (identity.isSeq(node))
        return visitor.Seq?.(key, node, path);
      if (identity.isPair(node))
        return visitor.Pair?.(key, node, path);
      if (identity.isScalar(node))
        return visitor.Scalar?.(key, node, path);
      if (identity.isAlias(node))
        return visitor.Alias?.(key, node, path);
      return void 0;
    }
    function replaceNode(key, path, node) {
      const parent = path[path.length - 1];
      if (identity.isCollection(parent)) {
        parent.items[key] = node;
      } else if (identity.isPair(parent)) {
        if (key === "key")
          parent.key = node;
        else
          parent.value = node;
      } else if (identity.isDocument(parent)) {
        parent.contents = node;
      } else {
        const pt = identity.isAlias(parent) ? "alias" : "scalar";
        throw new Error(`Cannot replace node with ${pt} parent`);
      }
    }
    exports.visit = visit;
    exports.visitAsync = visitAsync;
  }
});

// ../../../../node_modules/yaml/dist/doc/directives.js
var require_directives = __commonJS({
  "../../../../node_modules/yaml/dist/doc/directives.js"(exports) {
    "use strict";
    var identity = require_identity();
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
        if (doc && tagEntries.length > 0 && identity.isNode(doc.contents)) {
          const tags = {};
          visit.visit(doc.contents, (_key, node) => {
            if (identity.isNode(node) && node.tag)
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

// ../../../../node_modules/yaml/dist/doc/anchors.js
var require_anchors = __commonJS({
  "../../../../node_modules/yaml/dist/doc/anchors.js"(exports) {
    "use strict";
    var identity = require_identity();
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
            if (typeof ref === "object" && ref.anchor && (identity.isScalar(ref.node) || identity.isCollection(ref.node))) {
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

// ../../../../node_modules/yaml/dist/doc/applyReviver.js
var require_applyReviver = __commonJS({
  "../../../../node_modules/yaml/dist/doc/applyReviver.js"(exports) {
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

// ../../../../node_modules/yaml/dist/nodes/toJS.js
var require_toJS = __commonJS({
  "../../../../node_modules/yaml/dist/nodes/toJS.js"(exports) {
    "use strict";
    var identity = require_identity();
    function toJS(value, arg, ctx) {
      if (Array.isArray(value))
        return value.map((v, i) => toJS(v, String(i), ctx));
      if (value && typeof value.toJSON === "function") {
        if (!ctx || !identity.hasAnchor(value))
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

// ../../../../node_modules/yaml/dist/nodes/Node.js
var require_Node = __commonJS({
  "../../../../node_modules/yaml/dist/nodes/Node.js"(exports) {
    "use strict";
    var applyReviver = require_applyReviver();
    var identity = require_identity();
    var toJS = require_toJS();
    var NodeBase = class {
      constructor(type) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: type });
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
        if (!identity.isDocument(doc))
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
          for (const { count: count2, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count2);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
    };
    exports.NodeBase = NodeBase;
  }
});

// ../../../../node_modules/yaml/dist/nodes/Alias.js
var require_Alias = __commonJS({
  "../../../../node_modules/yaml/dist/nodes/Alias.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var visit = require_visit();
    var identity = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var Alias = class extends Node.NodeBase {
      constructor(source) {
        super(identity.ALIAS);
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
              if (identity.isAlias(node) || identity.hasAnchor(node))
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
      if (identity.isAlias(node)) {
        const source = node.resolve(doc);
        const anchor = anchors2 && source && anchors2.get(source);
        return anchor ? anchor.count * anchor.aliasCount : 0;
      } else if (identity.isCollection(node)) {
        let count2 = 0;
        for (const item of node.items) {
          const c = getAliasCount(doc, item, anchors2);
          if (c > count2)
            count2 = c;
        }
        return count2;
      } else if (identity.isPair(node)) {
        const kc = getAliasCount(doc, node.key, anchors2);
        const vc = getAliasCount(doc, node.value, anchors2);
        return Math.max(kc, vc);
      }
      return 1;
    }
    exports.Alias = Alias;
  }
});

// ../../../../node_modules/yaml/dist/nodes/Scalar.js
var require_Scalar = __commonJS({
  "../../../../node_modules/yaml/dist/nodes/Scalar.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var isScalarValue2 = (value) => !value || typeof value !== "function" && typeof value !== "object";
    var Scalar2 = class extends Node.NodeBase {
      constructor(value) {
        super(identity.SCALAR);
        this.value = value;
      }
      toJSON(arg, ctx) {
        return ctx?.keep ? this.value : toJS.toJS(this.value, arg, ctx);
      }
      toString() {
        return String(this.value);
      }
    };
    Scalar2.BLOCK_FOLDED = "BLOCK_FOLDED";
    Scalar2.BLOCK_LITERAL = "BLOCK_LITERAL";
    Scalar2.PLAIN = "PLAIN";
    Scalar2.QUOTE_DOUBLE = "QUOTE_DOUBLE";
    Scalar2.QUOTE_SINGLE = "QUOTE_SINGLE";
    exports.Scalar = Scalar2;
    exports.isScalarValue = isScalarValue2;
  }
});

// ../../../../node_modules/yaml/dist/doc/createNode.js
var require_createNode = __commonJS({
  "../../../../node_modules/yaml/dist/doc/createNode.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
    var Scalar2 = require_Scalar();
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
      if (identity.isDocument(value))
        value = value.contents;
      if (identity.isNode(value))
        return value;
      if (identity.isPair(value)) {
        const map = ctx.schema[identity.MAP].createNode?.(ctx.schema, null, ctx);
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
          const node2 = new Scalar2.Scalar(value);
          if (ref)
            ref.node = node2;
          return node2;
        }
        tagObj = value instanceof Map ? schema[identity.MAP] : Symbol.iterator in Object(value) ? schema[identity.SEQ] : schema[identity.MAP];
      }
      if (onTagObj) {
        onTagObj(tagObj);
        delete ctx.onTagObj;
      }
      const node = tagObj?.createNode ? tagObj.createNode(ctx.schema, value, ctx) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx.schema, value, ctx) : new Scalar2.Scalar(value);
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

// ../../../../node_modules/yaml/dist/nodes/Collection.js
var require_Collection = __commonJS({
  "../../../../node_modules/yaml/dist/nodes/Collection.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var identity = require_identity();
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
        copy.items = copy.items.map((it) => identity.isNode(it) || identity.isPair(it) ? it.clone(schema) : it);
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
          if (identity.isCollection(node))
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
        if (identity.isCollection(node))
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
          return !keepScalar && identity.isScalar(node) ? node.value : node;
        else
          return identity.isCollection(node) ? node.getIn(rest, keepScalar) : void 0;
      }
      hasAllNullValues(allowScalar) {
        return this.items.every((node) => {
          if (!identity.isPair(node))
            return false;
          const n = node.value;
          return n == null || allowScalar && identity.isScalar(n) && n.value == null && !n.commentBefore && !n.comment && !n.tag;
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
        return identity.isCollection(node) ? node.hasIn(rest) : false;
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
          if (identity.isCollection(node))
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

// ../../../../node_modules/yaml/dist/stringify/stringifyComment.js
var require_stringifyComment = __commonJS({
  "../../../../node_modules/yaml/dist/stringify/stringifyComment.js"(exports) {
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

// ../../../../node_modules/yaml/dist/stringify/foldFlowLines.js
var require_foldFlowLines = __commonJS({
  "../../../../node_modules/yaml/dist/stringify/foldFlowLines.js"(exports) {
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
            const next2 = text[i + 1];
            if (next2 && next2 !== " " && next2 !== "\n" && next2 !== "	")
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

// ../../../../node_modules/yaml/dist/stringify/stringifyString.js
var require_stringifyString = __commonJS({
  "../../../../node_modules/yaml/dist/stringify/stringifyString.js"(exports) {
    "use strict";
    var Scalar2 = require_Scalar();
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
      const literal = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar2.Scalar.BLOCK_FOLDED ? false : type === Scalar2.Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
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
        if (blockQuote !== "folded" && type !== Scalar2.Scalar.BLOCK_FOLDED) {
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
      if (!implicitKey && !inFlow && type !== Scalar2.Scalar.PLAIN && value.includes("\n")) {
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
      if (type !== Scalar2.Scalar.QUOTE_DOUBLE) {
        if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value))
          type = Scalar2.Scalar.QUOTE_DOUBLE;
      }
      const _stringify = (_type) => {
        switch (_type) {
          case Scalar2.Scalar.BLOCK_FOLDED:
          case Scalar2.Scalar.BLOCK_LITERAL:
            return implicitKey || inFlow ? quotedString(ss.value, ctx) : blockString(ss, ctx, onComment, onChompKeep);
          case Scalar2.Scalar.QUOTE_DOUBLE:
            return doubleQuotedString(ss.value, ctx);
          case Scalar2.Scalar.QUOTE_SINGLE:
            return singleQuotedString(ss.value, ctx);
          case Scalar2.Scalar.PLAIN:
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

// ../../../../node_modules/yaml/dist/stringify/stringify.js
var require_stringify = __commonJS({
  "../../../../node_modules/yaml/dist/stringify/stringify.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var identity = require_identity();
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
      if (identity.isScalar(item)) {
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
      const anchor = (identity.isScalar(node) || identity.isCollection(node)) && node.anchor;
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
      if (identity.isPair(item))
        return item.toString(ctx, onComment, onChompKeep);
      if (identity.isAlias(item)) {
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
      const node = identity.isNode(item) ? item : ctx.doc.createNode(item, { onTagObj: (o) => tagObj = o });
      tagObj ?? (tagObj = getTagObject(ctx.doc.schema.tags, node));
      const props = stringifyProps(node, tagObj, ctx);
      if (props.length > 0)
        ctx.indentAtStart = (ctx.indentAtStart ?? 0) + props.length + 1;
      const str = typeof tagObj.stringify === "function" ? tagObj.stringify(node, ctx, onComment, onChompKeep) : identity.isScalar(node) ? stringifyString.stringifyString(node, ctx, onComment, onChompKeep) : node.toString(ctx, onComment, onChompKeep);
      if (!props)
        return str;
      return identity.isScalar(node) || str[0] === "{" || str[0] === "[" ? `${props} ${str}` : `${props}
${ctx.indent}${str}`;
    }
    exports.createStringifyContext = createStringifyContext;
    exports.stringify = stringify;
  }
});

// ../../../../node_modules/yaml/dist/stringify/stringifyPair.js
var require_stringifyPair = __commonJS({
  "../../../../node_modules/yaml/dist/stringify/stringifyPair.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar2 = require_Scalar();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyPair({ key, value }, ctx, onComment, onChompKeep) {
      const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx;
      let keyComment = identity.isNode(key) && key.comment || null;
      if (simpleKeys) {
        if (keyComment) {
          throw new Error("With simple keys, key nodes cannot have comments");
        }
        if (identity.isCollection(key) || !identity.isNode(key) && typeof key === "object") {
          const msg = "With simple keys, collection cannot be used as a key value";
          throw new Error(msg);
        }
      }
      let explicitKey = !simpleKeys && (!key || keyComment && value == null && !ctx.inFlow || identity.isCollection(key) || (identity.isScalar(key) ? key.type === Scalar2.Scalar.BLOCK_FOLDED || key.type === Scalar2.Scalar.BLOCK_LITERAL : typeof key === "object"));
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
      if (identity.isNode(value)) {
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
      if (!explicitKey && !keyComment && identity.isScalar(value))
        ctx.indentAtStart = str.length + 1;
      chompKeep = false;
      if (!indentSeq && indentStep.length >= 2 && !ctx.inFlow && !explicitKey && identity.isSeq(value) && !value.flow && !value.tag && !value.anchor) {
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
      } else if (!explicitKey && identity.isCollection(value)) {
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

// ../../../../node_modules/yaml/dist/log.js
var require_log = __commonJS({
  "../../../../node_modules/yaml/dist/log.js"(exports) {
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

// ../../../../node_modules/yaml/dist/schema/yaml-1.1/merge.js
var require_merge = __commonJS({
  "../../../../node_modules/yaml/dist/schema/yaml-1.1/merge.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar2 = require_Scalar();
    var MERGE_KEY = "<<";
    var merge2 = {
      identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
      default: "key",
      tag: "tag:yaml.org,2002:merge",
      test: /^<<$/,
      resolve: () => Object.assign(new Scalar2.Scalar(Symbol(MERGE_KEY)), {
        addToJSMap: addMergeToJSMap
      }),
      stringify: () => MERGE_KEY
    };
    var isMergeKey = (ctx, key) => (merge2.identify(key) || identity.isScalar(key) && (!key.type || key.type === Scalar2.Scalar.PLAIN) && merge2.identify(key.value)) && ctx?.doc.schema.tags.some((tag) => tag.tag === merge2.tag && tag.default);
    function addMergeToJSMap(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (identity.isSeq(source))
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
      if (!identity.isMap(source))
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
      return ctx && identity.isAlias(value) ? value.resolve(ctx.doc, ctx) : value;
    }
    exports.addMergeToJSMap = addMergeToJSMap;
    exports.isMergeKey = isMergeKey;
    exports.merge = merge2;
  }
});

// ../../../../node_modules/yaml/dist/nodes/addPairToJSMap.js
var require_addPairToJSMap = __commonJS({
  "../../../../node_modules/yaml/dist/nodes/addPairToJSMap.js"(exports) {
    "use strict";
    var log = require_log();
    var merge2 = require_merge();
    var stringify = require_stringify();
    var identity = require_identity();
    var toJS = require_toJS();
    function addPairToJSMap(ctx, map, { key, value }) {
      if (identity.isNode(key) && key.addToJSMap)
        key.addToJSMap(ctx, map, value);
      else if (merge2.isMergeKey(ctx, key))
        merge2.addMergeToJSMap(ctx, map, value);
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
      if (identity.isNode(key) && ctx?.doc) {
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

// ../../../../node_modules/yaml/dist/nodes/Pair.js
var require_Pair = __commonJS({
  "../../../../node_modules/yaml/dist/nodes/Pair.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyPair = require_stringifyPair();
    var addPairToJSMap = require_addPairToJSMap();
    var identity = require_identity();
    function createPair(key, value, ctx) {
      const k = createNode.createNode(key, void 0, ctx);
      const v = createNode.createNode(value, void 0, ctx);
      return new Pair(k, v);
    }
    var Pair = class _Pair {
      constructor(key, value = null) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.PAIR });
        this.key = key;
        this.value = value;
      }
      clone(schema) {
        let { key, value } = this;
        if (identity.isNode(key))
          key = key.clone(schema);
        if (identity.isNode(value))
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

// ../../../../node_modules/yaml/dist/stringify/stringifyCollection.js
var require_stringifyCollection = __commonJS({
  "../../../../node_modules/yaml/dist/stringify/stringifyCollection.js"(exports) {
    "use strict";
    var identity = require_identity();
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
        if (identity.isNode(item)) {
          if (!chompKeep && item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, chompKeep);
          if (item.comment)
            comment2 = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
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
        if (identity.isNode(item)) {
          if (item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, false);
          if (item.comment)
            comment = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
          if (ik) {
            if (ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, false);
            if (ik.comment)
              reqNewline = true;
          }
          const iv = identity.isNode(item.value) ? item.value : null;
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

// ../../../../node_modules/yaml/dist/nodes/YAMLMap.js
var require_YAMLMap = __commonJS({
  "../../../../node_modules/yaml/dist/nodes/YAMLMap.js"(exports) {
    "use strict";
    var stringifyCollection = require_stringifyCollection();
    var addPairToJSMap = require_addPairToJSMap();
    var Collection = require_Collection();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar2 = require_Scalar();
    function findPair(items, key) {
      const k = identity.isScalar(key) ? key.value : key;
      for (const it of items) {
        if (identity.isPair(it)) {
          if (it.key === key || it.key === k)
            return it;
          if (identity.isScalar(it.key) && it.key.value === k)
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
        super(identity.MAP, schema);
        this.items = [];
      }
      /**
       * A generic collection parsing method that can be extended
       * to other node classes that inherit from YAMLMap
       */
      static from(schema, obj, ctx) {
        const { keepUndefined, replacer } = ctx;
        const map = new this(schema);
        const add2 = (key, value) => {
          if (typeof replacer === "function")
            value = replacer.call(obj, key, value);
          else if (Array.isArray(replacer) && !replacer.includes(key))
            return;
          if (value !== void 0 || keepUndefined)
            map.items.push(Pair.createPair(key, value, ctx));
        };
        if (obj instanceof Map) {
          for (const [key, value] of obj)
            add2(key, value);
        } else if (obj && typeof obj === "object") {
          for (const key of Object.keys(obj))
            add2(key, obj[key]);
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
        if (identity.isPair(pair))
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
          if (identity.isScalar(prev.value) && Scalar2.isScalarValue(_pair.value))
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
        return (!keepScalar && identity.isScalar(node) ? node.value : node) ?? void 0;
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
          if (!identity.isPair(item))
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

// ../../../../node_modules/yaml/dist/schema/common/map.js
var require_map = __commonJS({
  "../../../../node_modules/yaml/dist/schema/common/map.js"(exports) {
    "use strict";
    var identity = require_identity();
    var YAMLMap = require_YAMLMap();
    var map = {
      collection: "map",
      default: true,
      nodeClass: YAMLMap.YAMLMap,
      tag: "tag:yaml.org,2002:map",
      resolve(map2, onError) {
        if (!identity.isMap(map2))
          onError("Expected a mapping for this tag");
        return map2;
      },
      createNode: (schema, obj, ctx) => YAMLMap.YAMLMap.from(schema, obj, ctx)
    };
    exports.map = map;
  }
});

// ../../../../node_modules/yaml/dist/nodes/YAMLSeq.js
var require_YAMLSeq = __commonJS({
  "../../../../node_modules/yaml/dist/nodes/YAMLSeq.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyCollection = require_stringifyCollection();
    var Collection = require_Collection();
    var identity = require_identity();
    var Scalar2 = require_Scalar();
    var toJS = require_toJS();
    var YAMLSeq = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:seq";
      }
      constructor(schema) {
        super(identity.SEQ, schema);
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
        return !keepScalar && identity.isScalar(it) ? it.value : it;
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
        if (identity.isScalar(prev) && Scalar2.isScalarValue(value))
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
      let idx = identity.isScalar(key) ? key.value : key;
      if (idx && typeof idx === "string")
        idx = Number(idx);
      return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
    }
    exports.YAMLSeq = YAMLSeq;
  }
});

// ../../../../node_modules/yaml/dist/schema/common/seq.js
var require_seq = __commonJS({
  "../../../../node_modules/yaml/dist/schema/common/seq.js"(exports) {
    "use strict";
    var identity = require_identity();
    var YAMLSeq = require_YAMLSeq();
    var seq = {
      collection: "seq",
      default: true,
      nodeClass: YAMLSeq.YAMLSeq,
      tag: "tag:yaml.org,2002:seq",
      resolve(seq2, onError) {
        if (!identity.isSeq(seq2))
          onError("Expected a sequence for this tag");
        return seq2;
      },
      createNode: (schema, obj, ctx) => YAMLSeq.YAMLSeq.from(schema, obj, ctx)
    };
    exports.seq = seq;
  }
});

// ../../../../node_modules/yaml/dist/schema/common/string.js
var require_string = __commonJS({
  "../../../../node_modules/yaml/dist/schema/common/string.js"(exports) {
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

// ../../../../node_modules/yaml/dist/schema/common/null.js
var require_null = __commonJS({
  "../../../../node_modules/yaml/dist/schema/common/null.js"(exports) {
    "use strict";
    var Scalar2 = require_Scalar();
    var nullTag = {
      identify: (value) => value == null,
      createNode: () => new Scalar2.Scalar(null),
      default: true,
      tag: "tag:yaml.org,2002:null",
      test: /^(?:~|[Nn]ull|NULL)?$/,
      resolve: () => new Scalar2.Scalar(null),
      stringify: ({ source }, ctx) => typeof source === "string" && nullTag.test.test(source) ? source : ctx.options.nullStr
    };
    exports.nullTag = nullTag;
  }
});

// ../../../../node_modules/yaml/dist/schema/core/bool.js
var require_bool = __commonJS({
  "../../../../node_modules/yaml/dist/schema/core/bool.js"(exports) {
    "use strict";
    var Scalar2 = require_Scalar();
    var boolTag = {
      identify: (value) => typeof value === "boolean",
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
      resolve: (str) => new Scalar2.Scalar(str[0] === "t" || str[0] === "T"),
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

// ../../../../node_modules/yaml/dist/stringify/stringifyNumber.js
var require_stringifyNumber = __commonJS({
  "../../../../node_modules/yaml/dist/stringify/stringifyNumber.js"(exports) {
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

// ../../../../node_modules/yaml/dist/schema/core/float.js
var require_float = __commonJS({
  "../../../../node_modules/yaml/dist/schema/core/float.js"(exports) {
    "use strict";
    var Scalar2 = require_Scalar();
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
        const node = new Scalar2.Scalar(parseFloat(str));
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

// ../../../../node_modules/yaml/dist/schema/core/int.js
var require_int = __commonJS({
  "../../../../node_modules/yaml/dist/schema/core/int.js"(exports) {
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

// ../../../../node_modules/yaml/dist/schema/core/schema.js
var require_schema = __commonJS({
  "../../../../node_modules/yaml/dist/schema/core/schema.js"(exports) {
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

// ../../../../node_modules/yaml/dist/schema/json/schema.js
var require_schema2 = __commonJS({
  "../../../../node_modules/yaml/dist/schema/json/schema.js"(exports) {
    "use strict";
    var Scalar2 = require_Scalar();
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
        createNode: () => new Scalar2.Scalar(null),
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

// ../../../../node_modules/yaml/dist/schema/yaml-1.1/binary.js
var require_binary = __commonJS({
  "../../../../node_modules/yaml/dist/schema/yaml-1.1/binary.js"(exports) {
    "use strict";
    var node_buffer = __require("buffer");
    var Scalar2 = require_Scalar();
    var stringifyString = require_stringifyString();
    var binary2 = {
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
        type ?? (type = Scalar2.Scalar.BLOCK_LITERAL);
        if (type !== Scalar2.Scalar.QUOTE_DOUBLE) {
          const lineWidth = Math.max(ctx.options.lineWidth - ctx.indent.length, ctx.options.minContentWidth);
          const n = Math.ceil(str.length / lineWidth);
          const lines = new Array(n);
          for (let i = 0, o = 0; i < n; ++i, o += lineWidth) {
            lines[i] = str.substr(o, lineWidth);
          }
          str = lines.join(type === Scalar2.Scalar.BLOCK_LITERAL ? "\n" : " ");
        }
        return stringifyString.stringifyString({ comment, type, value: str }, ctx, onComment, onChompKeep);
      }
    };
    exports.binary = binary2;
  }
});

// ../../../../node_modules/yaml/dist/schema/yaml-1.1/pairs.js
var require_pairs = __commonJS({
  "../../../../node_modules/yaml/dist/schema/yaml-1.1/pairs.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar2 = require_Scalar();
    var YAMLSeq = require_YAMLSeq();
    function resolvePairs(seq, onError) {
      if (identity.isSeq(seq)) {
        for (let i = 0; i < seq.items.length; ++i) {
          let item = seq.items[i];
          if (identity.isPair(item))
            continue;
          else if (identity.isMap(item)) {
            if (item.items.length > 1)
              onError("Each pair must have its own sequence indicator");
            const pair = item.items[0] || new Pair.Pair(new Scalar2.Scalar(null));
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
          seq.items[i] = identity.isPair(item) ? item : new Pair.Pair(item);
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

// ../../../../node_modules/yaml/dist/schema/yaml-1.1/omap.js
var require_omap = __commonJS({
  "../../../../node_modules/yaml/dist/schema/yaml-1.1/omap.js"(exports) {
    "use strict";
    var identity = require_identity();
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
          if (identity.isPair(pair)) {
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
          if (identity.isScalar(key)) {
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

// ../../../../node_modules/yaml/dist/schema/yaml-1.1/bool.js
var require_bool2 = __commonJS({
  "../../../../node_modules/yaml/dist/schema/yaml-1.1/bool.js"(exports) {
    "use strict";
    var Scalar2 = require_Scalar();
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
      resolve: () => new Scalar2.Scalar(true),
      stringify: boolStringify
    };
    var falseTag = {
      identify: (value) => value === false,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
      resolve: () => new Scalar2.Scalar(false),
      stringify: boolStringify
    };
    exports.falseTag = falseTag;
    exports.trueTag = trueTag;
  }
});

// ../../../../node_modules/yaml/dist/schema/yaml-1.1/float.js
var require_float2 = __commonJS({
  "../../../../node_modules/yaml/dist/schema/yaml-1.1/float.js"(exports) {
    "use strict";
    var Scalar2 = require_Scalar();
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
        const node = new Scalar2.Scalar(parseFloat(str.replace(/_/g, "")));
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

// ../../../../node_modules/yaml/dist/schema/yaml-1.1/int.js
var require_int2 = __commonJS({
  "../../../../node_modules/yaml/dist/schema/yaml-1.1/int.js"(exports) {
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

// ../../../../node_modules/yaml/dist/schema/yaml-1.1/set.js
var require_set = __commonJS({
  "../../../../node_modules/yaml/dist/schema/yaml-1.1/set.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSet = class _YAMLSet extends YAMLMap.YAMLMap {
      constructor(schema) {
        super(schema);
        this.tag = _YAMLSet.tag;
      }
      add(key) {
        let pair;
        if (identity.isPair(key))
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
        return !keepPair && identity.isPair(pair) ? identity.isScalar(pair.key) ? pair.key.value : pair.key : pair;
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
        if (identity.isMap(map)) {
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

// ../../../../node_modules/yaml/dist/schema/yaml-1.1/timestamp.js
var require_timestamp = __commonJS({
  "../../../../node_modules/yaml/dist/schema/yaml-1.1/timestamp.js"(exports) {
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

// ../../../../node_modules/yaml/dist/schema/yaml-1.1/schema.js
var require_schema3 = __commonJS({
  "../../../../node_modules/yaml/dist/schema/yaml-1.1/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var binary2 = require_binary();
    var bool = require_bool2();
    var float = require_float2();
    var int = require_int2();
    var merge2 = require_merge();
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
      binary2.binary,
      merge2.merge,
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

// ../../../../node_modules/yaml/dist/schema/tags.js
var require_tags = __commonJS({
  "../../../../node_modules/yaml/dist/schema/tags.js"(exports) {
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
    var binary2 = require_binary();
    var merge2 = require_merge();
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
      binary: binary2.binary,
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
      merge: merge2.merge,
      null: _null.nullTag,
      omap: omap.omap,
      pairs: pairs.pairs,
      seq: seq.seq,
      set: set.set,
      timestamp: timestamp.timestamp
    };
    var coreKnownTags = {
      "tag:yaml.org,2002:binary": binary2.binary,
      "tag:yaml.org,2002:merge": merge2.merge,
      "tag:yaml.org,2002:omap": omap.omap,
      "tag:yaml.org,2002:pairs": pairs.pairs,
      "tag:yaml.org,2002:set": set.set,
      "tag:yaml.org,2002:timestamp": timestamp.timestamp
    };
    function getTags(customTags, schemaName, addMergeTag) {
      const schemaTags = schemas.get(schemaName);
      if (schemaTags && !customTags) {
        return addMergeTag && !schemaTags.includes(merge2.merge) ? schemaTags.concat(merge2.merge) : schemaTags.slice();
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
        tags = tags.concat(merge2.merge);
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

// ../../../../node_modules/yaml/dist/schema/Schema.js
var require_Schema = __commonJS({
  "../../../../node_modules/yaml/dist/schema/Schema.js"(exports) {
    "use strict";
    var identity = require_identity();
    var map = require_map();
    var seq = require_seq();
    var string = require_string();
    var tags = require_tags();
    var sortMapEntriesByKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    var Schema = class _Schema {
      constructor({ compat, customTags, merge: merge2, resolveKnownTags, schema, sortMapEntries, toStringDefaults }) {
        this.compat = Array.isArray(compat) ? tags.getTags(compat, "compat") : compat ? tags.getTags(null, compat) : null;
        this.name = typeof schema === "string" && schema || "core";
        this.knownTags = resolveKnownTags ? tags.coreKnownTags : {};
        this.tags = tags.getTags(customTags, this.name, merge2);
        this.toStringOptions = toStringDefaults ?? null;
        Object.defineProperty(this, identity.MAP, { value: map.map });
        Object.defineProperty(this, identity.SCALAR, { value: string.string });
        Object.defineProperty(this, identity.SEQ, { value: seq.seq });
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

// ../../../../node_modules/yaml/dist/stringify/stringifyDocument.js
var require_stringifyDocument = __commonJS({
  "../../../../node_modules/yaml/dist/stringify/stringifyDocument.js"(exports) {
    "use strict";
    var identity = require_identity();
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
        if (identity.isNode(doc.contents)) {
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

// ../../../../node_modules/yaml/dist/doc/Document.js
var require_Document = __commonJS({
  "../../../../node_modules/yaml/dist/doc/Document.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var Collection = require_Collection();
    var identity = require_identity();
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
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.DOC });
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
          [identity.NODE_TYPE]: { value: identity.DOC }
        });
        copy.commentBefore = this.commentBefore;
        copy.comment = this.comment;
        copy.errors = this.errors.slice();
        copy.warnings = this.warnings.slice();
        copy.options = Object.assign({}, this.options);
        if (this.directives)
          copy.directives = this.directives.clone();
        copy.schema = this.schema.clone();
        copy.contents = identity.isNode(this.contents) ? this.contents.clone(copy.schema) : this.contents;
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
        if (flow && identity.isCollection(node))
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
        return identity.isCollection(this.contents) ? this.contents.get(key, keepScalar) : void 0;
      }
      /**
       * Returns item at `path`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        if (Collection.isEmptyPath(path))
          return !keepScalar && identity.isScalar(this.contents) ? this.contents.value : this.contents;
        return identity.isCollection(this.contents) ? this.contents.getIn(path, keepScalar) : void 0;
      }
      /**
       * Checks if the document includes a value with the key `key`.
       */
      has(key) {
        return identity.isCollection(this.contents) ? this.contents.has(key) : false;
      }
      /**
       * Checks if the document includes a value at `path`.
       */
      hasIn(path) {
        if (Collection.isEmptyPath(path))
          return this.contents !== void 0;
        return identity.isCollection(this.contents) ? this.contents.hasIn(path) : false;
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
          for (const { count: count2, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count2);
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
      if (identity.isCollection(contents))
        return true;
      throw new Error("Expected a YAML collection as document contents");
    }
    exports.Document = Document;
  }
});

// ../../../../node_modules/yaml/dist/errors.js
var require_errors = __commonJS({
  "../../../../node_modules/yaml/dist/errors.js"(exports) {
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
        let count2 = 1;
        const end = error.linePos[1];
        if (end?.line === line && end.col > col) {
          count2 = Math.max(1, Math.min(end.col - col, 80 - ci));
        }
        const pointer = " ".repeat(ci) + "^".repeat(count2);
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

// ../../../../node_modules/yaml/dist/compose/resolve-props.js
var require_resolve_props = __commonJS({
  "../../../../node_modules/yaml/dist/compose/resolve-props.js"(exports) {
    "use strict";
    function resolveProps(tokens, { flow, indicator, next: next2, offset, onError, parentIndent, startOnNewline }) {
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
            if (!flow && (indicator !== "doc-start" || next2?.type !== "flow-collection") && token.source.includes("	")) {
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
      if (reqSpace && next2 && next2.type !== "space" && next2.type !== "newline" && next2.type !== "comma" && (next2.type !== "scalar" || next2.source !== "")) {
        onError(next2.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
      }
      if (tab && (atNewline && tab.indent <= parentIndent || next2?.type === "block-map" || next2?.type === "block-seq"))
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

// ../../../../node_modules/yaml/dist/compose/util-contains-newline.js
var require_util_contains_newline = __commonJS({
  "../../../../node_modules/yaml/dist/compose/util-contains-newline.js"(exports) {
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

// ../../../../node_modules/yaml/dist/compose/util-flow-indent-check.js
var require_util_flow_indent_check = __commonJS({
  "../../../../node_modules/yaml/dist/compose/util-flow-indent-check.js"(exports) {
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

// ../../../../node_modules/yaml/dist/compose/util-map-includes.js
var require_util_map_includes = __commonJS({
  "../../../../node_modules/yaml/dist/compose/util-map-includes.js"(exports) {
    "use strict";
    var identity = require_identity();
    function mapIncludes(ctx, items, search) {
      const { uniqueKeys } = ctx.options;
      if (uniqueKeys === false)
        return false;
      const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a, b) => a === b || identity.isScalar(a) && identity.isScalar(b) && a.value === b.value;
      return items.some((pair) => isEqual(pair.key, search));
    }
    exports.mapIncludes = mapIncludes;
  }
});

// ../../../../node_modules/yaml/dist/compose/resolve-block-map.js
var require_resolve_block_map = __commonJS({
  "../../../../node_modules/yaml/dist/compose/resolve-block-map.js"(exports) {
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

// ../../../../node_modules/yaml/dist/compose/resolve-block-seq.js
var require_resolve_block_seq = __commonJS({
  "../../../../node_modules/yaml/dist/compose/resolve-block-seq.js"(exports) {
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

// ../../../../node_modules/yaml/dist/compose/resolve-end.js
var require_resolve_end = __commonJS({
  "../../../../node_modules/yaml/dist/compose/resolve-end.js"(exports) {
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

// ../../../../node_modules/yaml/dist/compose/resolve-flow-collection.js
var require_resolve_flow_collection = __commonJS({
  "../../../../node_modules/yaml/dist/compose/resolve-flow-collection.js"(exports) {
    "use strict";
    var identity = require_identity();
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
      const isMap2 = fc.start.source === "{";
      const fcName = isMap2 ? "flow map" : "flow sequence";
      const NodeClass = tag?.nodeClass ?? (isMap2 ? YAMLMap.YAMLMap : YAMLSeq.YAMLSeq);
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
          if (!isMap2 && ctx.options.strict && utilContainsNewline.containsNewline(key))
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
              if (identity.isPair(prev))
                prev = prev.value ?? prev.key;
              if (prev.comment)
                prev.comment += "\n" + prevItemComment;
              else
                prev.comment = prevItemComment;
              props.comment = props.comment.substring(prevItemComment.length + 1);
            }
          }
        }
        if (!isMap2 && !sep && !props.found) {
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
            if (!isMap2 && !props.found && ctx.options.strict) {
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
          if (isMap2) {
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
      const expectedEnd = isMap2 ? "}" : "]";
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

// ../../../../node_modules/yaml/dist/compose/compose-collection.js
var require_compose_collection = __commonJS({
  "../../../../node_modules/yaml/dist/compose/compose-collection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar2 = require_Scalar();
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
      const node = identity.isNode(res) ? res : new Scalar2.Scalar(res);
      node.range = coll.range;
      node.tag = tagName;
      if (tag?.format)
        node.format = tag.format;
      return node;
    }
    exports.composeCollection = composeCollection;
  }
});

// ../../../../node_modules/yaml/dist/compose/resolve-block-scalar.js
var require_resolve_block_scalar = __commonJS({
  "../../../../node_modules/yaml/dist/compose/resolve-block-scalar.js"(exports) {
    "use strict";
    var Scalar2 = require_Scalar();
    function resolveBlockScalar(ctx, scalar, onError) {
      const start = scalar.offset;
      const header = parseBlockScalarHeader(scalar, ctx.options.strict, onError);
      if (!header)
        return { value: "", type: null, comment: "", range: [start, start, start] };
      const type = header.mode === ">" ? Scalar2.Scalar.BLOCK_FOLDED : Scalar2.Scalar.BLOCK_LITERAL;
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
        if (type === Scalar2.Scalar.BLOCK_LITERAL) {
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
      const first2 = split[0];
      const m = first2.match(/^( *)/);
      const line0 = m?.[1] ? [m[1], first2.slice(m[1].length)] : ["", first2];
      const lines = [line0];
      for (let i = 1; i < split.length; i += 2)
        lines.push([split[i], split[i + 1]]);
      return lines;
    }
    exports.resolveBlockScalar = resolveBlockScalar;
  }
});

// ../../../../node_modules/yaml/dist/compose/resolve-flow-scalar.js
var require_resolve_flow_scalar = __commonJS({
  "../../../../node_modules/yaml/dist/compose/resolve-flow-scalar.js"(exports) {
    "use strict";
    var Scalar2 = require_Scalar();
    var resolveEnd = require_resolve_end();
    function resolveFlowScalar(scalar, strict, onError) {
      const { offset, type, source, end } = scalar;
      let _type;
      let value;
      const _onError = (rel, code, msg) => onError(offset + rel, code, msg);
      switch (type) {
        case "scalar":
          _type = Scalar2.Scalar.PLAIN;
          value = plainValue(source, _onError);
          break;
        case "single-quoted-scalar":
          _type = Scalar2.Scalar.QUOTE_SINGLE;
          value = singleQuotedValue(source, _onError);
          break;
        case "double-quoted-scalar":
          _type = Scalar2.Scalar.QUOTE_DOUBLE;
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
          let next2 = source[++i];
          const cc = escapeCodes[next2];
          if (cc)
            res += cc;
          else if (next2 === "\n") {
            next2 = source[i + 1];
            while (next2 === " " || next2 === "	")
              next2 = source[++i + 1];
          } else if (next2 === "\r" && source[i + 1] === "\n") {
            next2 = source[++i + 1];
            while (next2 === " " || next2 === "	")
              next2 = source[++i + 1];
          } else if (next2 === "x" || next2 === "u" || next2 === "U") {
            const length = next2 === "x" ? 2 : next2 === "u" ? 4 : 8;
            res += parseCharCode(source, i + 1, length, onError);
            i += length;
          } else {
            const raw = source.substr(i - 1, 2);
            onError(i - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
            res += raw;
          }
        } else if (ch === " " || ch === "	") {
          const wsStart = i;
          let next2 = source[i + 1];
          while (next2 === " " || next2 === "	")
            next2 = source[++i + 1];
          if (next2 !== "\n" && !(next2 === "\r" && source[i + 2] === "\n"))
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

// ../../../../node_modules/yaml/dist/compose/compose-scalar.js
var require_compose_scalar = __commonJS({
  "../../../../node_modules/yaml/dist/compose/compose-scalar.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar2 = require_Scalar();
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    function composeScalar(ctx, token, tagToken, onError) {
      const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar.resolveBlockScalar(ctx, token, onError) : resolveFlowScalar.resolveFlowScalar(token, ctx.options.strict, onError);
      const tagName = tagToken ? ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
      let tag;
      if (ctx.options.stringKeys && ctx.atKey) {
        tag = ctx.schema[identity.SCALAR];
      } else if (tagName)
        tag = findScalarTagByName(ctx.schema, value, tagName, tagToken, onError);
      else if (token.type === "scalar")
        tag = findScalarTagByTest(ctx, value, token, onError);
      else
        tag = ctx.schema[identity.SCALAR];
      let scalar;
      try {
        const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx.options);
        scalar = identity.isScalar(res) ? res : new Scalar2.Scalar(res);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
        scalar = new Scalar2.Scalar(value);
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
        return schema[identity.SCALAR];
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
      return schema[identity.SCALAR];
    }
    function findScalarTagByTest({ atKey, directives, schema }, value, token, onError) {
      const tag = schema.tags.find((tag2) => (tag2.default === true || atKey && tag2.default === "key") && tag2.test?.test(value)) || schema[identity.SCALAR];
      if (schema.compat) {
        const compat = schema.compat.find((tag2) => tag2.default && tag2.test?.test(value)) ?? schema[identity.SCALAR];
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

// ../../../../node_modules/yaml/dist/compose/util-empty-scalar-position.js
var require_util_empty_scalar_position = __commonJS({
  "../../../../node_modules/yaml/dist/compose/util-empty-scalar-position.js"(exports) {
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

// ../../../../node_modules/yaml/dist/compose/compose-node.js
var require_compose_node = __commonJS({
  "../../../../node_modules/yaml/dist/compose/compose-node.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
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
      if (atKey && ctx.options.stringKeys && (!identity.isScalar(node) || typeof node.value !== "string" || node.tag && node.tag !== "tag:yaml.org,2002:str")) {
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

// ../../../../node_modules/yaml/dist/compose/compose-doc.js
var require_compose_doc = __commonJS({
  "../../../../node_modules/yaml/dist/compose/compose-doc.js"(exports) {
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

// ../../../../node_modules/yaml/dist/compose/composer.js
var require_composer = __commonJS({
  "../../../../node_modules/yaml/dist/compose/composer.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var directives = require_directives();
    var Document = require_Document();
    var errors = require_errors();
    var identity = require_identity();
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
          } else if (identity.isCollection(dc) && !dc.flow && dc.items.length > 0) {
            let it = dc.items[0];
            if (identity.isPair(it))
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

// ../../../../node_modules/yaml/dist/parse/cst-scalar.js
var require_cst_scalar = __commonJS({
  "../../../../node_modules/yaml/dist/parse/cst-scalar.js"(exports) {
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

// ../../../../node_modules/yaml/dist/parse/cst-stringify.js
var require_cst_stringify = __commonJS({
  "../../../../node_modules/yaml/dist/parse/cst-stringify.js"(exports) {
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

// ../../../../node_modules/yaml/dist/parse/cst-visit.js
var require_cst_visit = __commonJS({
  "../../../../node_modules/yaml/dist/parse/cst-visit.js"(exports) {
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

// ../../../../node_modules/yaml/dist/parse/cst.js
var require_cst = __commonJS({
  "../../../../node_modules/yaml/dist/parse/cst.js"(exports) {
    "use strict";
    var cstScalar = require_cst_scalar();
    var cstStringify = require_cst_stringify();
    var cstVisit = require_cst_visit();
    var BOM = "\uFEFF";
    var DOCUMENT = "";
    var FLOW_END = "";
    var SCALAR = "";
    var isCollection = (token) => !!token && "items" in token;
    var isScalar2 = (token) => !!token && (token.type === "scalar" || token.type === "single-quoted-scalar" || token.type === "double-quoted-scalar" || token.type === "block-scalar");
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
    exports.isScalar = isScalar2;
    exports.prettyToken = prettyToken;
    exports.tokenType = tokenType;
  }
});

// ../../../../node_modules/yaml/dist/parse/lexer.js
var require_lexer = __commonJS({
  "../../../../node_modules/yaml/dist/parse/lexer.js"(exports) {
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
        let next2 = this.next ?? "stream";
        while (next2 && (incomplete || this.hasChars(1)))
          next2 = yield* this.parseNext(next2);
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
            const next2 = this.buffer[indent + offset + 1];
            if (next2 === "\n" || !next2 && !this.atEnd)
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
      *parseNext(next2) {
        switch (next2) {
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
            const next2 = this.charAt(1);
            if (this.flowKey || isEmpty(next2) || next2 === ",") {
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
        const quote3 = this.charAt(0);
        let end = this.buffer.indexOf(quote3, this.pos + 1);
        if (quote3 === "'") {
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
              const next2 = this.buffer[i2 + 1];
              if (!next2 && !this.atEnd)
                return this.setNext("block-scalar");
              if (next2 === "\n")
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
            const next2 = this.buffer[i + 1];
            if (isEmpty(next2) || inFlow && flowIndicatorChars.has(next2))
              break;
            end = i;
          } else if (isEmpty(ch)) {
            let next2 = this.buffer[i + 1];
            if (ch === "\r") {
              if (next2 === "\n") {
                i += 1;
                ch = "\n";
                next2 = this.buffer[i + 1];
              } else
                end = i;
            }
            if (next2 === "#" || inFlow && flowIndicatorChars.has(next2))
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

// ../../../../node_modules/yaml/dist/parse/line-counter.js
var require_line_counter = __commonJS({
  "../../../../node_modules/yaml/dist/parse/line-counter.js"(exports) {
    "use strict";
    var LineCounter2 = class {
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
    exports.LineCounter = LineCounter2;
  }
});

// ../../../../node_modules/yaml/dist/parse/parser.js
var require_parser = __commonJS({
  "../../../../node_modules/yaml/dist/parse/parser.js"(exports) {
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
    function arrayPushArray(target2, source) {
      if (source.length < 1e5)
        Array.prototype.push.apply(target2, source);
      else
        for (let i = 0; i < source.length; ++i)
          target2.push(source[i]);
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
              const fs2 = this.flowScalar(this.type);
              if (atNextItem || it.value) {
                map.items.push({ start, key: fs2, sep: [] });
                this.onKeyLine = true;
              } else if (it.sep) {
                this.stack.push(fs2);
              } else {
                Object.assign(it, { key: fs2, sep: [] });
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
              const fs2 = this.flowScalar(this.type);
              if (!it || it.value)
                fc.items.push({ start: [], key: fs2, sep: [] });
              else if (it.sep)
                this.stack.push(fs2);
              else
                Object.assign(it, { key: fs2, sep: [] });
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

// ../../../../node_modules/yaml/dist/public-api.js
var require_public_api = __commonJS({
  "../../../../node_modules/yaml/dist/public-api.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var errors = require_errors();
    var log = require_log();
    var identity = require_identity();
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
    function parseDocument2(source, options = {}) {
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
    function parse2(src, reviver, options) {
      let _reviver = void 0;
      if (typeof reviver === "function") {
        _reviver = reviver;
      } else if (options === void 0 && reviver && typeof reviver === "object") {
        options = reviver;
      }
      const doc = parseDocument2(src, options);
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
      if (identity.isDocument(value) && !_replacer)
        return value.toString(options);
      return new Document.Document(value, _replacer, options).toString(options);
    }
    exports.parse = parse2;
    exports.parseAllDocuments = parseAllDocuments;
    exports.parseDocument = parseDocument2;
    exports.stringify = stringify;
  }
});

// ../../../../node_modules/yaml/dist/index.js
var require_dist = __commonJS({
  "../../../../node_modules/yaml/dist/index.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var Schema = require_Schema();
    var errors = require_errors();
    var Alias = require_Alias();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar2 = require_Scalar();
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
    exports.isAlias = identity.isAlias;
    exports.isCollection = identity.isCollection;
    exports.isDocument = identity.isDocument;
    exports.isMap = identity.isMap;
    exports.isNode = identity.isNode;
    exports.isPair = identity.isPair;
    exports.isScalar = identity.isScalar;
    exports.isSeq = identity.isSeq;
    exports.Pair = Pair.Pair;
    exports.Scalar = Scalar2.Scalar;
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

// ../../../../node_modules/dockerfile-ast/lib/argument.js
var require_argument = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/argument.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Argument = void 0;
    var Argument = class {
      constructor(value, range) {
        this.value = value;
        this.range = range;
      }
      toString() {
        return this.value;
      }
      getRange() {
        return this.range;
      }
      getValue() {
        return this.value;
      }
      isAfter(position) {
        if (this.range.end.line < position.line) {
          return false;
        }
        return this.range.start.line > position.line ? true : this.range.start.character > position.character;
      }
      isBefore(position) {
        if (this.range.start.line < position.line) {
          return true;
        }
        return this.range.end.line > position.line ? false : this.range.end.character < position.character;
      }
    };
    exports.Argument = Argument;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/jsonArgument.js
var require_jsonArgument = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/jsonArgument.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.JSONArgument = void 0;
    var argument_1 = require_argument();
    var JSONArgument = class extends argument_1.Argument {
      constructor(value, range, jsonRange) {
        super(value, range);
        this.jsonRange = jsonRange;
      }
      getJSONRange() {
        return this.jsonRange;
      }
      getJSONValue() {
        let value = super.getValue();
        value = value.substring(1, value.length - 1);
        return value;
      }
    };
    exports.JSONArgument = JSONArgument;
  }
});

// ../../../../node_modules/vscode-languageserver-types/lib/esm/main.js
var main_exports = {};
__export(main_exports, {
  AnnotatedTextEdit: () => AnnotatedTextEdit,
  ApplyKind: () => ApplyKind,
  ChangeAnnotation: () => ChangeAnnotation,
  ChangeAnnotationIdentifier: () => ChangeAnnotationIdentifier,
  CodeAction: () => CodeAction,
  CodeActionContext: () => CodeActionContext,
  CodeActionKind: () => CodeActionKind,
  CodeActionTag: () => CodeActionTag,
  CodeActionTriggerKind: () => CodeActionTriggerKind,
  CodeDescription: () => CodeDescription,
  CodeLens: () => CodeLens,
  Color: () => Color,
  ColorInformation: () => ColorInformation,
  ColorPresentation: () => ColorPresentation,
  Command: () => Command,
  CompletionItem: () => CompletionItem,
  CompletionItemKind: () => CompletionItemKind,
  CompletionItemLabelDetails: () => CompletionItemLabelDetails,
  CompletionItemTag: () => CompletionItemTag,
  CompletionList: () => CompletionList,
  CreateFile: () => CreateFile,
  DeleteFile: () => DeleteFile,
  Diagnostic: () => Diagnostic,
  DiagnosticRelatedInformation: () => DiagnosticRelatedInformation,
  DiagnosticSeverity: () => DiagnosticSeverity,
  DiagnosticTag: () => DiagnosticTag,
  DocumentHighlight: () => DocumentHighlight,
  DocumentHighlightKind: () => DocumentHighlightKind,
  DocumentLink: () => DocumentLink,
  DocumentSymbol: () => DocumentSymbol,
  DocumentUri: () => DocumentUri,
  EOL: () => EOL,
  FoldingRange: () => FoldingRange,
  FoldingRangeKind: () => FoldingRangeKind,
  FormattingOptions: () => FormattingOptions,
  Hover: () => Hover,
  InlayHint: () => InlayHint,
  InlayHintKind: () => InlayHintKind,
  InlayHintLabelPart: () => InlayHintLabelPart,
  InlineCompletionContext: () => InlineCompletionContext,
  InlineCompletionItem: () => InlineCompletionItem,
  InlineCompletionList: () => InlineCompletionList,
  InlineCompletionTriggerKind: () => InlineCompletionTriggerKind,
  InlineValueContext: () => InlineValueContext,
  InlineValueEvaluatableExpression: () => InlineValueEvaluatableExpression,
  InlineValueText: () => InlineValueText,
  InlineValueVariableLookup: () => InlineValueVariableLookup,
  InsertReplaceEdit: () => InsertReplaceEdit,
  InsertTextFormat: () => InsertTextFormat,
  InsertTextMode: () => InsertTextMode,
  LanguageKind: () => LanguageKind,
  Location: () => Location,
  LocationLink: () => LocationLink,
  MarkedString: () => MarkedString,
  MarkupContent: () => MarkupContent,
  MarkupKind: () => MarkupKind,
  OptionalVersionedTextDocumentIdentifier: () => OptionalVersionedTextDocumentIdentifier,
  ParameterInformation: () => ParameterInformation,
  Position: () => Position,
  Range: () => Range,
  RenameFile: () => RenameFile,
  SelectedCompletionInfo: () => SelectedCompletionInfo,
  SelectionRange: () => SelectionRange,
  SemanticTokenModifiers: () => SemanticTokenModifiers,
  SemanticTokenTypes: () => SemanticTokenTypes,
  SemanticTokens: () => SemanticTokens,
  SignatureInformation: () => SignatureInformation,
  SnippetTextEdit: () => SnippetTextEdit,
  StringValue: () => StringValue,
  SymbolInformation: () => SymbolInformation,
  SymbolKind: () => SymbolKind,
  SymbolTag: () => SymbolTag,
  TextDocument: () => TextDocument,
  TextDocumentEdit: () => TextDocumentEdit,
  TextDocumentIdentifier: () => TextDocumentIdentifier,
  TextDocumentItem: () => TextDocumentItem,
  TextEdit: () => TextEdit,
  URI: () => URI,
  VersionedTextDocumentIdentifier: () => VersionedTextDocumentIdentifier,
  WorkspaceChange: () => WorkspaceChange,
  WorkspaceEdit: () => WorkspaceEdit,
  WorkspaceFolder: () => WorkspaceFolder,
  WorkspaceSymbol: () => WorkspaceSymbol,
  integer: () => integer,
  uinteger: () => uinteger
});
var DocumentUri, URI, integer, uinteger, Position, Range, Location, LocationLink, Color, ColorInformation, ColorPresentation, FoldingRangeKind, FoldingRange, DiagnosticRelatedInformation, DiagnosticSeverity, DiagnosticTag, CodeDescription, Diagnostic, Command, TextEdit, ChangeAnnotation, ChangeAnnotationIdentifier, AnnotatedTextEdit, TextDocumentEdit, CreateFile, RenameFile, DeleteFile, WorkspaceEdit, TextEditChangeImpl, SnippetTextEdit, ChangeAnnotations, WorkspaceChange, TextDocumentIdentifier, VersionedTextDocumentIdentifier, OptionalVersionedTextDocumentIdentifier, LanguageKind, TextDocumentItem, MarkupKind, MarkupContent, CompletionItemKind, InsertTextFormat, CompletionItemTag, InsertReplaceEdit, InsertTextMode, ApplyKind, CompletionItemLabelDetails, CompletionItem, CompletionList, MarkedString, Hover, ParameterInformation, SignatureInformation, DocumentHighlightKind, DocumentHighlight, SymbolKind, SymbolTag, SymbolInformation, WorkspaceSymbol, DocumentSymbol, CodeActionKind, CodeActionTriggerKind, CodeActionContext, CodeActionTag, CodeAction, CodeLens, FormattingOptions, DocumentLink, SelectionRange, SemanticTokenTypes, SemanticTokenModifiers, SemanticTokens, InlineValueText, InlineValueVariableLookup, InlineValueEvaluatableExpression, InlineValueContext, InlayHintKind, InlayHintLabelPart, InlayHint, StringValue, InlineCompletionItem, InlineCompletionList, InlineCompletionTriggerKind, SelectedCompletionInfo, InlineCompletionContext, WorkspaceFolder, EOL, TextDocument, FullTextDocument, Is;
var init_main = __esm({
  "../../../../node_modules/vscode-languageserver-types/lib/esm/main.js"() {
    "use strict";
    (function(DocumentUri2) {
      function is(value) {
        return typeof value === "string";
      }
      DocumentUri2.is = is;
    })(DocumentUri || (DocumentUri = {}));
    (function(URI2) {
      function is(value) {
        return typeof value === "string";
      }
      URI2.is = is;
    })(URI || (URI = {}));
    (function(integer2) {
      integer2.MIN_VALUE = -2147483648;
      integer2.MAX_VALUE = 2147483647;
      function is(value) {
        return typeof value === "number" && integer2.MIN_VALUE <= value && value <= integer2.MAX_VALUE;
      }
      integer2.is = is;
    })(integer || (integer = {}));
    (function(uinteger2) {
      uinteger2.MIN_VALUE = 0;
      uinteger2.MAX_VALUE = 2147483647;
      function is(value) {
        return typeof value === "number" && uinteger2.MIN_VALUE <= value && value <= uinteger2.MAX_VALUE;
      }
      uinteger2.is = is;
    })(uinteger || (uinteger = {}));
    (function(Position2) {
      function create(line, character) {
        if (line === Number.MAX_VALUE) {
          line = uinteger.MAX_VALUE;
        }
        if (character === Number.MAX_VALUE) {
          character = uinteger.MAX_VALUE;
        }
        return { line, character };
      }
      Position2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Is.uinteger(candidate.line) && Is.uinteger(candidate.character);
      }
      Position2.is = is;
    })(Position || (Position = {}));
    (function(Range2) {
      function create(one, two, three, four) {
        if (Is.uinteger(one) && Is.uinteger(two) && Is.uinteger(three) && Is.uinteger(four)) {
          return { start: Position.create(one, two), end: Position.create(three, four) };
        } else if (Position.is(one) && Position.is(two)) {
          return { start: one, end: two };
        } else {
          throw new Error(`Range#create called with invalid arguments[${one}, ${two}, ${three}, ${four}]`);
        }
      }
      Range2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Position.is(candidate.start) && Position.is(candidate.end);
      }
      Range2.is = is;
    })(Range || (Range = {}));
    (function(Location2) {
      function create(uri, range) {
        return { uri, range };
      }
      Location2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Range.is(candidate.range) && (Is.string(candidate.uri) || Is.undefined(candidate.uri));
      }
      Location2.is = is;
    })(Location || (Location = {}));
    (function(LocationLink2) {
      function create(targetUri, targetRange, targetSelectionRange, originSelectionRange) {
        return { targetUri, targetRange, targetSelectionRange, originSelectionRange };
      }
      LocationLink2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Range.is(candidate.targetRange) && Is.string(candidate.targetUri) && Range.is(candidate.targetSelectionRange) && (Range.is(candidate.originSelectionRange) || Is.undefined(candidate.originSelectionRange));
      }
      LocationLink2.is = is;
    })(LocationLink || (LocationLink = {}));
    (function(Color2) {
      function create(red, green, blue, alpha) {
        return {
          red,
          green,
          blue,
          alpha
        };
      }
      Color2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Is.numberRange(candidate.red, 0, 1) && Is.numberRange(candidate.green, 0, 1) && Is.numberRange(candidate.blue, 0, 1) && Is.numberRange(candidate.alpha, 0, 1);
      }
      Color2.is = is;
    })(Color || (Color = {}));
    (function(ColorInformation2) {
      function create(range, color) {
        return {
          range,
          color
        };
      }
      ColorInformation2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Range.is(candidate.range) && Color.is(candidate.color);
      }
      ColorInformation2.is = is;
    })(ColorInformation || (ColorInformation = {}));
    (function(ColorPresentation2) {
      function create(label, textEdit, additionalTextEdits) {
        return {
          label,
          textEdit,
          additionalTextEdits
        };
      }
      ColorPresentation2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Is.string(candidate.label) && (Is.undefined(candidate.textEdit) || TextEdit.is(candidate.textEdit)) && (Is.undefined(candidate.additionalTextEdits) || Is.typedArray(candidate.additionalTextEdits, TextEdit.is));
      }
      ColorPresentation2.is = is;
    })(ColorPresentation || (ColorPresentation = {}));
    (function(FoldingRangeKind2) {
      FoldingRangeKind2.Comment = "comment";
      FoldingRangeKind2.Imports = "imports";
      FoldingRangeKind2.Region = "region";
    })(FoldingRangeKind || (FoldingRangeKind = {}));
    (function(FoldingRange2) {
      function create(startLine, endLine, startCharacter, endCharacter, kind, collapsedText) {
        const result = {
          startLine,
          endLine
        };
        if (Is.defined(startCharacter)) {
          result.startCharacter = startCharacter;
        }
        if (Is.defined(endCharacter)) {
          result.endCharacter = endCharacter;
        }
        if (Is.defined(kind)) {
          result.kind = kind;
        }
        if (Is.defined(collapsedText)) {
          result.collapsedText = collapsedText;
        }
        return result;
      }
      FoldingRange2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Is.uinteger(candidate.startLine) && Is.uinteger(candidate.endLine) && (Is.undefined(candidate.startCharacter) || Is.uinteger(candidate.startCharacter)) && (Is.undefined(candidate.endCharacter) || Is.uinteger(candidate.endCharacter)) && (Is.undefined(candidate.kind) || Is.string(candidate.kind));
      }
      FoldingRange2.is = is;
    })(FoldingRange || (FoldingRange = {}));
    (function(DiagnosticRelatedInformation2) {
      function create(location, message) {
        return {
          location,
          message
        };
      }
      DiagnosticRelatedInformation2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Location.is(candidate.location) && Is.string(candidate.message);
      }
      DiagnosticRelatedInformation2.is = is;
    })(DiagnosticRelatedInformation || (DiagnosticRelatedInformation = {}));
    (function(DiagnosticSeverity2) {
      DiagnosticSeverity2.Error = 1;
      DiagnosticSeverity2.Warning = 2;
      DiagnosticSeverity2.Information = 3;
      DiagnosticSeverity2.Hint = 4;
    })(DiagnosticSeverity || (DiagnosticSeverity = {}));
    (function(DiagnosticTag2) {
      DiagnosticTag2.Unnecessary = 1;
      DiagnosticTag2.Deprecated = 2;
    })(DiagnosticTag || (DiagnosticTag = {}));
    (function(CodeDescription2) {
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Is.string(candidate.href);
      }
      CodeDescription2.is = is;
    })(CodeDescription || (CodeDescription = {}));
    (function(Diagnostic2) {
      function create(range, message, severity, code, source, relatedInformation) {
        const result = { range, message };
        if (Is.defined(severity)) {
          result.severity = severity;
        }
        if (Is.defined(code)) {
          result.code = code;
        }
        if (Is.defined(source)) {
          result.source = source;
        }
        if (Is.defined(relatedInformation)) {
          result.relatedInformation = relatedInformation;
        }
        return result;
      }
      Diagnostic2.create = create;
      function is(value) {
        var _a;
        const candidate = value;
        return Is.objectLiteral(candidate) && Range.is(candidate.range) && (Is.string(candidate.message) || MarkupContent.is(candidate.message)) && (Is.number(candidate.severity) || Is.undefined(candidate.severity)) && (Is.integer(candidate.code) || Is.string(candidate.code) || Is.undefined(candidate.code)) && (Is.undefined(candidate.codeDescription) || Is.string((_a = candidate.codeDescription) === null || _a === void 0 ? void 0 : _a.href)) && (Is.string(candidate.source) || Is.undefined(candidate.source)) && (Is.undefined(candidate.relatedInformation) || Is.typedArray(candidate.relatedInformation, DiagnosticRelatedInformation.is));
      }
      Diagnostic2.is = is;
      function is3_17(value) {
        return Is.string(value.message);
      }
      Diagnostic2.is3_17 = is3_17;
      function getMessageString(diagnostic) {
        if (Is.string(diagnostic.message)) {
          return diagnostic.message;
        } else if (MarkupContent.is(diagnostic.message)) {
          return diagnostic.message.value;
        } else {
          throw new Error(`Unknown message type ${typeof diagnostic.message}`);
        }
      }
      Diagnostic2.getMessageString = getMessageString;
    })(Diagnostic || (Diagnostic = {}));
    (function(Command2) {
      function create(title, command3, ...args) {
        const result = { title, command: command3 };
        if (Is.defined(args) && args.length > 0) {
          result.arguments = args;
        }
        return result;
      }
      Command2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Is.string(candidate.title) && (candidate.tooltip === void 0 || Is.string(candidate.tooltip)) && Is.string(candidate.command);
      }
      Command2.is = is;
    })(Command || (Command = {}));
    (function(TextEdit2) {
      function replace(range, newText) {
        return { range, newText };
      }
      TextEdit2.replace = replace;
      function insert(position, newText) {
        return { range: { start: position, end: position }, newText };
      }
      TextEdit2.insert = insert;
      function del(range) {
        return { range, newText: "" };
      }
      TextEdit2.del = del;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Is.string(candidate.newText) && Range.is(candidate.range);
      }
      TextEdit2.is = is;
    })(TextEdit || (TextEdit = {}));
    (function(ChangeAnnotation2) {
      function create(label, needsConfirmation, description) {
        const result = { label };
        if (needsConfirmation !== void 0) {
          result.needsConfirmation = needsConfirmation;
        }
        if (description !== void 0) {
          result.description = description;
        }
        return result;
      }
      ChangeAnnotation2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Is.string(candidate.label) && (Is.boolean(candidate.needsConfirmation) || candidate.needsConfirmation === void 0) && (Is.string(candidate.description) || candidate.description === void 0);
      }
      ChangeAnnotation2.is = is;
    })(ChangeAnnotation || (ChangeAnnotation = {}));
    (function(ChangeAnnotationIdentifier2) {
      function is(value) {
        const candidate = value;
        return Is.string(candidate);
      }
      ChangeAnnotationIdentifier2.is = is;
    })(ChangeAnnotationIdentifier || (ChangeAnnotationIdentifier = {}));
    (function(AnnotatedTextEdit2) {
      function replace(range, newText, annotation) {
        return { range, newText, annotationId: annotation };
      }
      AnnotatedTextEdit2.replace = replace;
      function insert(position, newText, annotation) {
        return { range: { start: position, end: position }, newText, annotationId: annotation };
      }
      AnnotatedTextEdit2.insert = insert;
      function del(range, annotation) {
        return { range, newText: "", annotationId: annotation };
      }
      AnnotatedTextEdit2.del = del;
      function is(value) {
        const candidate = value;
        return TextEdit.is(candidate) && (ChangeAnnotation.is(candidate.annotationId) || ChangeAnnotationIdentifier.is(candidate.annotationId));
      }
      AnnotatedTextEdit2.is = is;
    })(AnnotatedTextEdit || (AnnotatedTextEdit = {}));
    (function(TextDocumentEdit2) {
      function create(textDocument, edits) {
        return { textDocument, edits };
      }
      TextDocumentEdit2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && OptionalVersionedTextDocumentIdentifier.is(candidate.textDocument) && Array.isArray(candidate.edits);
      }
      TextDocumentEdit2.is = is;
    })(TextDocumentEdit || (TextDocumentEdit = {}));
    (function(CreateFile2) {
      function create(uri, options, annotation) {
        const result = {
          kind: "create",
          uri
        };
        if (options !== void 0 && (options.overwrite !== void 0 || options.ignoreIfExists !== void 0)) {
          result.options = options;
        }
        if (annotation !== void 0) {
          result.annotationId = annotation;
        }
        return result;
      }
      CreateFile2.create = create;
      function is(value) {
        const candidate = value;
        return candidate && candidate.kind === "create" && Is.string(candidate.uri) && (candidate.options === void 0 || (candidate.options.overwrite === void 0 || Is.boolean(candidate.options.overwrite)) && (candidate.options.ignoreIfExists === void 0 || Is.boolean(candidate.options.ignoreIfExists))) && (candidate.annotationId === void 0 || ChangeAnnotationIdentifier.is(candidate.annotationId));
      }
      CreateFile2.is = is;
    })(CreateFile || (CreateFile = {}));
    (function(RenameFile2) {
      function create(oldUri, newUri, options, annotation) {
        const result = {
          kind: "rename",
          oldUri,
          newUri
        };
        if (options !== void 0 && (options.overwrite !== void 0 || options.ignoreIfExists !== void 0)) {
          result.options = options;
        }
        if (annotation !== void 0) {
          result.annotationId = annotation;
        }
        return result;
      }
      RenameFile2.create = create;
      function is(value) {
        const candidate = value;
        return candidate && candidate.kind === "rename" && Is.string(candidate.oldUri) && Is.string(candidate.newUri) && (candidate.options === void 0 || (candidate.options.overwrite === void 0 || Is.boolean(candidate.options.overwrite)) && (candidate.options.ignoreIfExists === void 0 || Is.boolean(candidate.options.ignoreIfExists))) && (candidate.annotationId === void 0 || ChangeAnnotationIdentifier.is(candidate.annotationId));
      }
      RenameFile2.is = is;
    })(RenameFile || (RenameFile = {}));
    (function(DeleteFile2) {
      function create(uri, options, annotation) {
        const result = {
          kind: "delete",
          uri
        };
        if (options !== void 0 && (options.recursive !== void 0 || options.ignoreIfNotExists !== void 0)) {
          result.options = options;
        }
        if (annotation !== void 0) {
          result.annotationId = annotation;
        }
        return result;
      }
      DeleteFile2.create = create;
      function is(value) {
        const candidate = value;
        return candidate && candidate.kind === "delete" && Is.string(candidate.uri) && (candidate.options === void 0 || (candidate.options.recursive === void 0 || Is.boolean(candidate.options.recursive)) && (candidate.options.ignoreIfNotExists === void 0 || Is.boolean(candidate.options.ignoreIfNotExists))) && (candidate.annotationId === void 0 || ChangeAnnotationIdentifier.is(candidate.annotationId));
      }
      DeleteFile2.is = is;
    })(DeleteFile || (DeleteFile = {}));
    (function(WorkspaceEdit2) {
      function is(value) {
        const candidate = value;
        return candidate && (candidate.changes !== void 0 || candidate.documentChanges !== void 0) && (candidate.documentChanges === void 0 || candidate.documentChanges.every((change) => {
          if (Is.string(change.kind)) {
            return CreateFile.is(change) || RenameFile.is(change) || DeleteFile.is(change);
          } else {
            return TextDocumentEdit.is(change);
          }
        }));
      }
      WorkspaceEdit2.is = is;
    })(WorkspaceEdit || (WorkspaceEdit = {}));
    TextEditChangeImpl = class {
      constructor(edits, changeAnnotations) {
        this.edits = edits;
        this.changeAnnotations = changeAnnotations;
      }
      insert(position, newText, annotation) {
        let edit;
        let id;
        if (annotation === void 0) {
          edit = TextEdit.insert(position, newText);
        } else if (ChangeAnnotationIdentifier.is(annotation)) {
          id = annotation;
          edit = AnnotatedTextEdit.insert(position, newText, annotation);
        } else {
          this.assertChangeAnnotations(this.changeAnnotations);
          id = this.changeAnnotations.manage(annotation);
          edit = AnnotatedTextEdit.insert(position, newText, id);
        }
        this.edits.push(edit);
        if (id !== void 0) {
          return id;
        }
      }
      replace(range, newText, annotation) {
        let edit;
        let id;
        if (annotation === void 0) {
          edit = TextEdit.replace(range, newText);
        } else if (ChangeAnnotationIdentifier.is(annotation)) {
          id = annotation;
          edit = AnnotatedTextEdit.replace(range, newText, annotation);
        } else {
          this.assertChangeAnnotations(this.changeAnnotations);
          id = this.changeAnnotations.manage(annotation);
          edit = AnnotatedTextEdit.replace(range, newText, id);
        }
        this.edits.push(edit);
        if (id !== void 0) {
          return id;
        }
      }
      delete(range, annotation) {
        let edit;
        let id;
        if (annotation === void 0) {
          edit = TextEdit.del(range);
        } else if (ChangeAnnotationIdentifier.is(annotation)) {
          id = annotation;
          edit = AnnotatedTextEdit.del(range, annotation);
        } else {
          this.assertChangeAnnotations(this.changeAnnotations);
          id = this.changeAnnotations.manage(annotation);
          edit = AnnotatedTextEdit.del(range, id);
        }
        this.edits.push(edit);
        if (id !== void 0) {
          return id;
        }
      }
      add(edit) {
        this.edits.push(edit);
      }
      all() {
        return this.edits;
      }
      clear() {
        this.edits.splice(0, this.edits.length);
      }
      assertChangeAnnotations(value) {
        if (value === void 0) {
          throw new Error(`Text edit change is not configured to manage change annotations.`);
        }
      }
    };
    (function(SnippetTextEdit2) {
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Range.is(candidate.range) && StringValue.isSnippet(candidate.snippet) && (candidate.annotationId === void 0 || (ChangeAnnotation.is(candidate.annotationId) || ChangeAnnotationIdentifier.is(candidate.annotationId)));
      }
      SnippetTextEdit2.is = is;
    })(SnippetTextEdit || (SnippetTextEdit = {}));
    ChangeAnnotations = class {
      constructor(annotations) {
        this._annotations = annotations === void 0 ? /* @__PURE__ */ Object.create(null) : annotations;
        this._counter = 0;
        this._size = Object.keys(this._annotations).length;
      }
      all() {
        return this._annotations;
      }
      get size() {
        return this._size;
      }
      manage(idOrAnnotation, annotation) {
        let id;
        if (ChangeAnnotationIdentifier.is(idOrAnnotation)) {
          id = idOrAnnotation;
        } else {
          id = this.nextId();
          annotation = idOrAnnotation;
        }
        if (this._annotations[id] !== void 0) {
          throw new Error(`Id ${id} is already in use.`);
        }
        if (annotation === void 0) {
          throw new Error(`No annotation provided for id ${id}`);
        }
        this._annotations[id] = annotation;
        this._size++;
        return id;
      }
      nextId() {
        let id;
        do {
          this._counter++;
          id = this._counter.toString();
        } while (this._annotations[id] !== void 0);
        return id;
      }
    };
    WorkspaceChange = class {
      constructor(workspaceEdit) {
        this._textEditChanges = /* @__PURE__ */ Object.create(null);
        if (workspaceEdit !== void 0) {
          this._workspaceEdit = workspaceEdit;
          if (workspaceEdit.documentChanges) {
            this._changeAnnotations = new ChangeAnnotations(workspaceEdit.changeAnnotations);
            workspaceEdit.changeAnnotations = this._changeAnnotations.all();
            workspaceEdit.documentChanges.forEach((change) => {
              if (TextDocumentEdit.is(change)) {
                const textEditChange = new TextEditChangeImpl(change.edits, this._changeAnnotations);
                this._textEditChanges[change.textDocument.uri] = textEditChange;
              }
            });
          } else if (workspaceEdit.changes) {
            Object.keys(workspaceEdit.changes).forEach((key) => {
              const textEditChange = new TextEditChangeImpl(workspaceEdit.changes[key]);
              this._textEditChanges[key] = textEditChange;
            });
          }
        } else {
          this._workspaceEdit = {};
        }
      }
      /**
       * Returns the underlying {@link WorkspaceEdit} literal
       * use to be returned from a workspace edit operation like rename.
       */
      get edit() {
        this.initDocumentChanges();
        if (this._changeAnnotations !== void 0) {
          if (this._changeAnnotations.size === 0) {
            this._workspaceEdit.changeAnnotations = void 0;
          } else {
            this._workspaceEdit.changeAnnotations = this._changeAnnotations.all();
          }
        }
        return this._workspaceEdit;
      }
      getTextEditChange(key) {
        if (OptionalVersionedTextDocumentIdentifier.is(key)) {
          this.initDocumentChanges();
          if (this._workspaceEdit.documentChanges === void 0) {
            throw new Error("Workspace edit is not configured for document changes.");
          }
          const textDocument = { uri: key.uri, version: key.version };
          let result = this._textEditChanges[textDocument.uri];
          if (!result) {
            const edits = [];
            const textDocumentEdit = {
              textDocument,
              edits
            };
            this._workspaceEdit.documentChanges.push(textDocumentEdit);
            result = new TextEditChangeImpl(edits, this._changeAnnotations);
            this._textEditChanges[textDocument.uri] = result;
          }
          return result;
        } else {
          this.initChanges();
          if (this._workspaceEdit.changes === void 0) {
            throw new Error("Workspace edit is not configured for normal text edit changes.");
          }
          let result = this._textEditChanges[key];
          if (!result) {
            const edits = [];
            this._workspaceEdit.changes[key] = edits;
            result = new TextEditChangeImpl(edits);
            this._textEditChanges[key] = result;
          }
          return result;
        }
      }
      initDocumentChanges() {
        if (this._workspaceEdit.documentChanges === void 0 && this._workspaceEdit.changes === void 0) {
          this._changeAnnotations = new ChangeAnnotations();
          this._workspaceEdit.documentChanges = [];
          this._workspaceEdit.changeAnnotations = this._changeAnnotations.all();
        }
      }
      initChanges() {
        if (this._workspaceEdit.documentChanges === void 0 && this._workspaceEdit.changes === void 0) {
          this._workspaceEdit.changes = /* @__PURE__ */ Object.create(null);
        }
      }
      createFile(uri, optionsOrAnnotation, options) {
        this.initDocumentChanges();
        if (this._workspaceEdit.documentChanges === void 0) {
          throw new Error("Workspace edit is not configured for document changes.");
        }
        let annotation;
        if (ChangeAnnotation.is(optionsOrAnnotation) || ChangeAnnotationIdentifier.is(optionsOrAnnotation)) {
          annotation = optionsOrAnnotation;
        } else {
          options = optionsOrAnnotation;
        }
        let operation;
        let id;
        if (annotation === void 0) {
          operation = CreateFile.create(uri, options);
        } else {
          id = ChangeAnnotationIdentifier.is(annotation) ? annotation : this._changeAnnotations.manage(annotation);
          operation = CreateFile.create(uri, options, id);
        }
        this._workspaceEdit.documentChanges.push(operation);
        if (id !== void 0) {
          return id;
        }
      }
      renameFile(oldUri, newUri, optionsOrAnnotation, options) {
        this.initDocumentChanges();
        if (this._workspaceEdit.documentChanges === void 0) {
          throw new Error("Workspace edit is not configured for document changes.");
        }
        let annotation;
        if (ChangeAnnotation.is(optionsOrAnnotation) || ChangeAnnotationIdentifier.is(optionsOrAnnotation)) {
          annotation = optionsOrAnnotation;
        } else {
          options = optionsOrAnnotation;
        }
        let operation;
        let id;
        if (annotation === void 0) {
          operation = RenameFile.create(oldUri, newUri, options);
        } else {
          id = ChangeAnnotationIdentifier.is(annotation) ? annotation : this._changeAnnotations.manage(annotation);
          operation = RenameFile.create(oldUri, newUri, options, id);
        }
        this._workspaceEdit.documentChanges.push(operation);
        if (id !== void 0) {
          return id;
        }
      }
      deleteFile(uri, optionsOrAnnotation, options) {
        this.initDocumentChanges();
        if (this._workspaceEdit.documentChanges === void 0) {
          throw new Error("Workspace edit is not configured for document changes.");
        }
        let annotation;
        if (ChangeAnnotation.is(optionsOrAnnotation) || ChangeAnnotationIdentifier.is(optionsOrAnnotation)) {
          annotation = optionsOrAnnotation;
        } else {
          options = optionsOrAnnotation;
        }
        let operation;
        let id;
        if (annotation === void 0) {
          operation = DeleteFile.create(uri, options);
        } else {
          id = ChangeAnnotationIdentifier.is(annotation) ? annotation : this._changeAnnotations.manage(annotation);
          operation = DeleteFile.create(uri, options, id);
        }
        this._workspaceEdit.documentChanges.push(operation);
        if (id !== void 0) {
          return id;
        }
      }
    };
    (function(TextDocumentIdentifier2) {
      function create(uri) {
        return { uri };
      }
      TextDocumentIdentifier2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Is.string(candidate.uri);
      }
      TextDocumentIdentifier2.is = is;
    })(TextDocumentIdentifier || (TextDocumentIdentifier = {}));
    (function(VersionedTextDocumentIdentifier2) {
      function create(uri, version) {
        return { uri, version };
      }
      VersionedTextDocumentIdentifier2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Is.string(candidate.uri) && Is.integer(candidate.version);
      }
      VersionedTextDocumentIdentifier2.is = is;
    })(VersionedTextDocumentIdentifier || (VersionedTextDocumentIdentifier = {}));
    (function(OptionalVersionedTextDocumentIdentifier2) {
      function create(uri, version) {
        return { uri, version };
      }
      OptionalVersionedTextDocumentIdentifier2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Is.string(candidate.uri) && (candidate.version === null || Is.integer(candidate.version));
      }
      OptionalVersionedTextDocumentIdentifier2.is = is;
    })(OptionalVersionedTextDocumentIdentifier || (OptionalVersionedTextDocumentIdentifier = {}));
    (function(LanguageKind2) {
      LanguageKind2.ABAP = "abap";
      LanguageKind2.WindowsBat = "bat";
      LanguageKind2.BibTeX = "bibtex";
      LanguageKind2.Clojure = "clojure";
      LanguageKind2.Coffeescript = "coffeescript";
      LanguageKind2.C = "c";
      LanguageKind2.CPP = "cpp";
      LanguageKind2.CSharp = "csharp";
      LanguageKind2.CSS = "css";
      LanguageKind2.D = "d";
      LanguageKind2.Delphi = "pascal";
      LanguageKind2.Diff = "diff";
      LanguageKind2.Dart = "dart";
      LanguageKind2.Dockerfile = "dockerfile";
      LanguageKind2.Elixir = "elixir";
      LanguageKind2.Erlang = "erlang";
      LanguageKind2.FSharp = "fsharp";
      LanguageKind2.GitCommit = "git-commit";
      LanguageKind2.GitRebase = "git-rebase";
      LanguageKind2.Go = "go";
      LanguageKind2.Groovy = "groovy";
      LanguageKind2.Handlebars = "handlebars";
      LanguageKind2.Haskell = "haskell";
      LanguageKind2.HTML = "html";
      LanguageKind2.Ini = "ini";
      LanguageKind2.Java = "java";
      LanguageKind2.JavaScript = "javascript";
      LanguageKind2.JavaScriptReact = "javascriptreact";
      LanguageKind2.JSON = "json";
      LanguageKind2.LaTeX = "latex";
      LanguageKind2.Less = "less";
      LanguageKind2.Lua = "lua";
      LanguageKind2.Makefile = "makefile";
      LanguageKind2.Markdown = "markdown";
      LanguageKind2.ObjectiveC = "objective-c";
      LanguageKind2.ObjectiveCPP = "objective-cpp";
      LanguageKind2.Pascal = "pascal";
      LanguageKind2.Perl = "perl";
      LanguageKind2.Perl6 = "perl6";
      LanguageKind2.PHP = "php";
      LanguageKind2.Plaintext = "plaintext";
      LanguageKind2.Powershell = "powershell";
      LanguageKind2.Pug = "jade";
      LanguageKind2.Python = "python";
      LanguageKind2.R = "r";
      LanguageKind2.Razor = "razor";
      LanguageKind2.Ruby = "ruby";
      LanguageKind2.Rust = "rust";
      LanguageKind2.SCSS = "scss";
      LanguageKind2.SASS = "sass";
      LanguageKind2.Scala = "scala";
      LanguageKind2.ShaderLab = "shaderlab";
      LanguageKind2.ShellScript = "shellscript";
      LanguageKind2.SQL = "sql";
      LanguageKind2.Swift = "swift";
      LanguageKind2.TypeScript = "typescript";
      LanguageKind2.TypeScriptReact = "typescriptreact";
      LanguageKind2.TeX = "tex";
      LanguageKind2.VisualBasic = "vb";
      LanguageKind2.XML = "xml";
      LanguageKind2.XSL = "xsl";
      LanguageKind2.YAML = "yaml";
    })(LanguageKind || (LanguageKind = {}));
    (function(TextDocumentItem2) {
      function create(uri, languageId, version, text) {
        return { uri, languageId, version, text };
      }
      TextDocumentItem2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Is.string(candidate.uri) && Is.string(candidate.languageId) && Is.integer(candidate.version) && Is.string(candidate.text);
      }
      TextDocumentItem2.is = is;
    })(TextDocumentItem || (TextDocumentItem = {}));
    (function(MarkupKind2) {
      MarkupKind2.PlainText = "plaintext";
      MarkupKind2.Markdown = "markdown";
      function is(value) {
        const candidate = value;
        return candidate === MarkupKind2.PlainText || candidate === MarkupKind2.Markdown;
      }
      MarkupKind2.is = is;
    })(MarkupKind || (MarkupKind = {}));
    (function(MarkupContent2) {
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(value) && MarkupKind.is(candidate.kind) && Is.string(candidate.value);
      }
      MarkupContent2.is = is;
    })(MarkupContent || (MarkupContent = {}));
    (function(CompletionItemKind2) {
      CompletionItemKind2.Text = 1;
      CompletionItemKind2.Method = 2;
      CompletionItemKind2.Function = 3;
      CompletionItemKind2.Constructor = 4;
      CompletionItemKind2.Field = 5;
      CompletionItemKind2.Variable = 6;
      CompletionItemKind2.Class = 7;
      CompletionItemKind2.Interface = 8;
      CompletionItemKind2.Module = 9;
      CompletionItemKind2.Property = 10;
      CompletionItemKind2.Unit = 11;
      CompletionItemKind2.Value = 12;
      CompletionItemKind2.Enum = 13;
      CompletionItemKind2.Keyword = 14;
      CompletionItemKind2.Snippet = 15;
      CompletionItemKind2.Color = 16;
      CompletionItemKind2.File = 17;
      CompletionItemKind2.Reference = 18;
      CompletionItemKind2.Folder = 19;
      CompletionItemKind2.EnumMember = 20;
      CompletionItemKind2.Constant = 21;
      CompletionItemKind2.Struct = 22;
      CompletionItemKind2.Event = 23;
      CompletionItemKind2.Operator = 24;
      CompletionItemKind2.TypeParameter = 25;
    })(CompletionItemKind || (CompletionItemKind = {}));
    (function(InsertTextFormat2) {
      InsertTextFormat2.PlainText = 1;
      InsertTextFormat2.Snippet = 2;
    })(InsertTextFormat || (InsertTextFormat = {}));
    (function(CompletionItemTag2) {
      CompletionItemTag2.Deprecated = 1;
    })(CompletionItemTag || (CompletionItemTag = {}));
    (function(InsertReplaceEdit2) {
      function create(newText, insert, replace) {
        return { newText, insert, replace };
      }
      InsertReplaceEdit2.create = create;
      function is(value) {
        const candidate = value;
        return candidate && Is.string(candidate.newText) && Range.is(candidate.insert) && Range.is(candidate.replace);
      }
      InsertReplaceEdit2.is = is;
    })(InsertReplaceEdit || (InsertReplaceEdit = {}));
    (function(InsertTextMode2) {
      InsertTextMode2.asIs = 1;
      InsertTextMode2.adjustIndentation = 2;
    })(InsertTextMode || (InsertTextMode = {}));
    (function(ApplyKind2) {
      ApplyKind2.Replace = 1;
      ApplyKind2.Merge = 2;
    })(ApplyKind || (ApplyKind = {}));
    (function(CompletionItemLabelDetails2) {
      function is(value) {
        const candidate = value;
        return candidate && (Is.string(candidate.detail) || candidate.detail === void 0) && (Is.string(candidate.description) || candidate.description === void 0);
      }
      CompletionItemLabelDetails2.is = is;
    })(CompletionItemLabelDetails || (CompletionItemLabelDetails = {}));
    (function(CompletionItem2) {
      function create(label) {
        return { label };
      }
      CompletionItem2.create = create;
    })(CompletionItem || (CompletionItem = {}));
    (function(CompletionList2) {
      function create(items, isIncomplete) {
        return { items: items ? items : [], isIncomplete: !!isIncomplete };
      }
      CompletionList2.create = create;
    })(CompletionList || (CompletionList = {}));
    (function(MarkedString2) {
      function fromPlainText(plainText) {
        return plainText.replace(/[\\`*_{}[\]()#+\-.!]/g, "\\$&");
      }
      MarkedString2.fromPlainText = fromPlainText;
      function is(value) {
        const candidate = value;
        return Is.string(candidate) || Is.objectLiteral(candidate) && Is.string(candidate.language) && Is.string(candidate.value);
      }
      MarkedString2.is = is;
    })(MarkedString || (MarkedString = {}));
    (function(Hover2) {
      function is(value) {
        const candidate = value;
        return !!candidate && Is.objectLiteral(candidate) && (MarkupContent.is(candidate.contents) || MarkedString.is(candidate.contents) || Is.typedArray(candidate.contents, MarkedString.is)) && (value.range === void 0 || Range.is(value.range));
      }
      Hover2.is = is;
    })(Hover || (Hover = {}));
    (function(ParameterInformation2) {
      function create(label, documentation) {
        return documentation ? { label, documentation } : { label };
      }
      ParameterInformation2.create = create;
    })(ParameterInformation || (ParameterInformation = {}));
    (function(SignatureInformation2) {
      function create(label, documentation, ...parameters) {
        const result = { label };
        if (Is.defined(documentation)) {
          result.documentation = documentation;
        }
        if (Is.defined(parameters)) {
          result.parameters = parameters;
        } else {
          result.parameters = [];
        }
        return result;
      }
      SignatureInformation2.create = create;
    })(SignatureInformation || (SignatureInformation = {}));
    (function(DocumentHighlightKind2) {
      DocumentHighlightKind2.Text = 1;
      DocumentHighlightKind2.Read = 2;
      DocumentHighlightKind2.Write = 3;
    })(DocumentHighlightKind || (DocumentHighlightKind = {}));
    (function(DocumentHighlight2) {
      function create(range, kind) {
        const result = { range };
        if (Is.number(kind)) {
          result.kind = kind;
        }
        return result;
      }
      DocumentHighlight2.create = create;
    })(DocumentHighlight || (DocumentHighlight = {}));
    (function(SymbolKind2) {
      SymbolKind2.File = 1;
      SymbolKind2.Module = 2;
      SymbolKind2.Namespace = 3;
      SymbolKind2.Package = 4;
      SymbolKind2.Class = 5;
      SymbolKind2.Method = 6;
      SymbolKind2.Property = 7;
      SymbolKind2.Field = 8;
      SymbolKind2.Constructor = 9;
      SymbolKind2.Enum = 10;
      SymbolKind2.Interface = 11;
      SymbolKind2.Function = 12;
      SymbolKind2.Variable = 13;
      SymbolKind2.Constant = 14;
      SymbolKind2.String = 15;
      SymbolKind2.Number = 16;
      SymbolKind2.Boolean = 17;
      SymbolKind2.Array = 18;
      SymbolKind2.Object = 19;
      SymbolKind2.Key = 20;
      SymbolKind2.Null = 21;
      SymbolKind2.EnumMember = 22;
      SymbolKind2.Struct = 23;
      SymbolKind2.Event = 24;
      SymbolKind2.Operator = 25;
      SymbolKind2.TypeParameter = 26;
    })(SymbolKind || (SymbolKind = {}));
    (function(SymbolTag2) {
      SymbolTag2.Deprecated = 1;
    })(SymbolTag || (SymbolTag = {}));
    (function(SymbolInformation2) {
      function create(name, kind, range, uri, containerName) {
        const result = {
          name,
          kind,
          location: { uri, range }
        };
        if (containerName) {
          result.containerName = containerName;
        }
        return result;
      }
      SymbolInformation2.create = create;
    })(SymbolInformation || (SymbolInformation = {}));
    (function(WorkspaceSymbol2) {
      function create(name, kind, uri, range) {
        return range !== void 0 ? { name, kind, location: { uri, range } } : { name, kind, location: { uri } };
      }
      WorkspaceSymbol2.create = create;
    })(WorkspaceSymbol || (WorkspaceSymbol = {}));
    (function(DocumentSymbol2) {
      function create(name, detail, kind, range, selectionRange, children) {
        const result = {
          name,
          detail,
          kind,
          range,
          selectionRange
        };
        if (children !== void 0) {
          result.children = children;
        }
        return result;
      }
      DocumentSymbol2.create = create;
      function is(value) {
        const candidate = value;
        return candidate && Is.string(candidate.name) && Is.number(candidate.kind) && Range.is(candidate.range) && Range.is(candidate.selectionRange) && (candidate.detail === void 0 || Is.string(candidate.detail)) && (candidate.deprecated === void 0 || Is.boolean(candidate.deprecated)) && (candidate.children === void 0 || Array.isArray(candidate.children)) && (candidate.tags === void 0 || Array.isArray(candidate.tags));
      }
      DocumentSymbol2.is = is;
    })(DocumentSymbol || (DocumentSymbol = {}));
    (function(CodeActionKind2) {
      CodeActionKind2.Empty = "";
      CodeActionKind2.QuickFix = "quickfix";
      CodeActionKind2.Refactor = "refactor";
      CodeActionKind2.RefactorExtract = "refactor.extract";
      CodeActionKind2.RefactorInline = "refactor.inline";
      CodeActionKind2.RefactorMove = "refactor.move";
      CodeActionKind2.RefactorRewrite = "refactor.rewrite";
      CodeActionKind2.Source = "source";
      CodeActionKind2.SourceOrganizeImports = "source.organizeImports";
      CodeActionKind2.SourceFixAll = "source.fixAll";
      CodeActionKind2.Notebook = "notebook";
    })(CodeActionKind || (CodeActionKind = {}));
    (function(CodeActionTriggerKind2) {
      CodeActionTriggerKind2.Invoked = 1;
      CodeActionTriggerKind2.Automatic = 2;
    })(CodeActionTriggerKind || (CodeActionTriggerKind = {}));
    (function(CodeActionContext2) {
      function create(diagnostics, only, triggerKind) {
        const result = { diagnostics };
        if (only !== void 0 && only !== null) {
          result.only = only;
        }
        if (triggerKind !== void 0 && triggerKind !== null) {
          result.triggerKind = triggerKind;
        }
        return result;
      }
      CodeActionContext2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Is.typedArray(candidate.diagnostics, Diagnostic.is) && (candidate.only === void 0 || Is.typedArray(candidate.only, Is.string)) && (candidate.triggerKind === void 0 || candidate.triggerKind === CodeActionTriggerKind.Invoked || candidate.triggerKind === CodeActionTriggerKind.Automatic);
      }
      CodeActionContext2.is = is;
    })(CodeActionContext || (CodeActionContext = {}));
    (function(CodeActionTag2) {
      CodeActionTag2.LLMGenerated = 1;
      function is(value) {
        return Is.defined(value) && value === CodeActionTag2.LLMGenerated;
      }
      CodeActionTag2.is = is;
    })(CodeActionTag || (CodeActionTag = {}));
    (function(CodeAction2) {
      function create(title, kindOrCommandOrEdit, kind) {
        const result = { title };
        let checkKind = true;
        if (typeof kindOrCommandOrEdit === "string") {
          checkKind = false;
          result.kind = kindOrCommandOrEdit;
        } else if (Command.is(kindOrCommandOrEdit)) {
          result.command = kindOrCommandOrEdit;
        } else {
          result.edit = kindOrCommandOrEdit;
        }
        if (checkKind && kind !== void 0) {
          result.kind = kind;
        }
        return result;
      }
      CodeAction2.create = create;
      function is(value) {
        const candidate = value;
        return candidate && Is.string(candidate.title) && (candidate.diagnostics === void 0 || Is.typedArray(candidate.diagnostics, Diagnostic.is)) && (candidate.kind === void 0 || Is.string(candidate.kind)) && (candidate.edit !== void 0 || candidate.command !== void 0) && (candidate.command === void 0 || Command.is(candidate.command)) && (candidate.isPreferred === void 0 || Is.boolean(candidate.isPreferred)) && (candidate.edit === void 0 || WorkspaceEdit.is(candidate.edit)) && (candidate.tags === void 0 || Is.typedArray(candidate.tags, CodeActionTag.is));
      }
      CodeAction2.is = is;
    })(CodeAction || (CodeAction = {}));
    (function(CodeLens2) {
      function create(range, data) {
        const result = { range };
        if (Is.defined(data)) {
          result.data = data;
        }
        return result;
      }
      CodeLens2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Range.is(candidate.range) && (Is.undefined(candidate.command) || Command.is(candidate.command));
      }
      CodeLens2.is = is;
    })(CodeLens || (CodeLens = {}));
    (function(FormattingOptions2) {
      function create(tabSize, insertSpaces) {
        return { tabSize, insertSpaces };
      }
      FormattingOptions2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Is.uinteger(candidate.tabSize) && Is.boolean(candidate.insertSpaces);
      }
      FormattingOptions2.is = is;
    })(FormattingOptions || (FormattingOptions = {}));
    (function(DocumentLink2) {
      function create(range, target2, data) {
        return { range, target: target2, data };
      }
      DocumentLink2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Range.is(candidate.range) && (Is.undefined(candidate.target) || Is.string(candidate.target));
      }
      DocumentLink2.is = is;
    })(DocumentLink || (DocumentLink = {}));
    (function(SelectionRange2) {
      function create(range, parent) {
        return { range, parent };
      }
      SelectionRange2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Range.is(candidate.range) && (candidate.parent === void 0 || SelectionRange2.is(candidate.parent));
      }
      SelectionRange2.is = is;
    })(SelectionRange || (SelectionRange = {}));
    (function(SemanticTokenTypes2) {
      SemanticTokenTypes2["namespace"] = "namespace";
      SemanticTokenTypes2["type"] = "type";
      SemanticTokenTypes2["class"] = "class";
      SemanticTokenTypes2["enum"] = "enum";
      SemanticTokenTypes2["interface"] = "interface";
      SemanticTokenTypes2["struct"] = "struct";
      SemanticTokenTypes2["typeParameter"] = "typeParameter";
      SemanticTokenTypes2["parameter"] = "parameter";
      SemanticTokenTypes2["variable"] = "variable";
      SemanticTokenTypes2["property"] = "property";
      SemanticTokenTypes2["enumMember"] = "enumMember";
      SemanticTokenTypes2["event"] = "event";
      SemanticTokenTypes2["function"] = "function";
      SemanticTokenTypes2["method"] = "method";
      SemanticTokenTypes2["macro"] = "macro";
      SemanticTokenTypes2["keyword"] = "keyword";
      SemanticTokenTypes2["modifier"] = "modifier";
      SemanticTokenTypes2["comment"] = "comment";
      SemanticTokenTypes2["string"] = "string";
      SemanticTokenTypes2["number"] = "number";
      SemanticTokenTypes2["regexp"] = "regexp";
      SemanticTokenTypes2["operator"] = "operator";
      SemanticTokenTypes2["decorator"] = "decorator";
      SemanticTokenTypes2["label"] = "label";
    })(SemanticTokenTypes || (SemanticTokenTypes = {}));
    (function(SemanticTokenModifiers2) {
      SemanticTokenModifiers2["declaration"] = "declaration";
      SemanticTokenModifiers2["definition"] = "definition";
      SemanticTokenModifiers2["readonly"] = "readonly";
      SemanticTokenModifiers2["static"] = "static";
      SemanticTokenModifiers2["deprecated"] = "deprecated";
      SemanticTokenModifiers2["abstract"] = "abstract";
      SemanticTokenModifiers2["async"] = "async";
      SemanticTokenModifiers2["modification"] = "modification";
      SemanticTokenModifiers2["documentation"] = "documentation";
      SemanticTokenModifiers2["defaultLibrary"] = "defaultLibrary";
    })(SemanticTokenModifiers || (SemanticTokenModifiers = {}));
    (function(SemanticTokens2) {
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && (candidate.resultId === void 0 || typeof candidate.resultId === "string") && Array.isArray(candidate.data) && (candidate.data.length === 0 || typeof candidate.data[0] === "number");
      }
      SemanticTokens2.is = is;
    })(SemanticTokens || (SemanticTokens = {}));
    (function(InlineValueText2) {
      function create(range, text) {
        return { range, text };
      }
      InlineValueText2.create = create;
      function is(value) {
        const candidate = value;
        return candidate !== void 0 && candidate !== null && Range.is(candidate.range) && Is.string(candidate.text);
      }
      InlineValueText2.is = is;
    })(InlineValueText || (InlineValueText = {}));
    (function(InlineValueVariableLookup2) {
      function create(range, variableName, caseSensitiveLookup) {
        return { range, variableName, caseSensitiveLookup };
      }
      InlineValueVariableLookup2.create = create;
      function is(value) {
        const candidate = value;
        return candidate !== void 0 && candidate !== null && Range.is(candidate.range) && Is.boolean(candidate.caseSensitiveLookup) && (Is.string(candidate.variableName) || candidate.variableName === void 0);
      }
      InlineValueVariableLookup2.is = is;
    })(InlineValueVariableLookup || (InlineValueVariableLookup = {}));
    (function(InlineValueEvaluatableExpression2) {
      function create(range, expression) {
        return { range, expression };
      }
      InlineValueEvaluatableExpression2.create = create;
      function is(value) {
        const candidate = value;
        return candidate !== void 0 && candidate !== null && Range.is(candidate.range) && (Is.string(candidate.expression) || candidate.expression === void 0);
      }
      InlineValueEvaluatableExpression2.is = is;
    })(InlineValueEvaluatableExpression || (InlineValueEvaluatableExpression = {}));
    (function(InlineValueContext2) {
      function create(frameId, stoppedLocation) {
        return { frameId, stoppedLocation };
      }
      InlineValueContext2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Range.is(value.stoppedLocation);
      }
      InlineValueContext2.is = is;
    })(InlineValueContext || (InlineValueContext = {}));
    (function(InlayHintKind2) {
      InlayHintKind2.Type = 1;
      InlayHintKind2.Parameter = 2;
      function is(value) {
        return value === 1 || value === 2;
      }
      InlayHintKind2.is = is;
    })(InlayHintKind || (InlayHintKind = {}));
    (function(InlayHintLabelPart2) {
      function create(value) {
        return { value };
      }
      InlayHintLabelPart2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && (candidate.tooltip === void 0 || Is.string(candidate.tooltip) || MarkupContent.is(candidate.tooltip)) && (candidate.location === void 0 || Location.is(candidate.location)) && (candidate.command === void 0 || Command.is(candidate.command));
      }
      InlayHintLabelPart2.is = is;
    })(InlayHintLabelPart || (InlayHintLabelPart = {}));
    (function(InlayHint2) {
      function create(position, label, kind) {
        const result = { position, label };
        if (kind !== void 0) {
          result.kind = kind;
        }
        return result;
      }
      InlayHint2.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Position.is(candidate.position) && (Is.string(candidate.label) || Is.typedArray(candidate.label, InlayHintLabelPart.is)) && (candidate.kind === void 0 || InlayHintKind.is(candidate.kind)) && candidate.textEdits === void 0 || Is.typedArray(candidate.textEdits, TextEdit.is) && (candidate.tooltip === void 0 || Is.string(candidate.tooltip) || MarkupContent.is(candidate.tooltip)) && (candidate.paddingLeft === void 0 || Is.boolean(candidate.paddingLeft)) && (candidate.paddingRight === void 0 || Is.boolean(candidate.paddingRight));
      }
      InlayHint2.is = is;
    })(InlayHint || (InlayHint = {}));
    (function(StringValue2) {
      function createSnippet(value) {
        return { kind: "snippet", value };
      }
      StringValue2.createSnippet = createSnippet;
      function isSnippet(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && candidate.kind === "snippet" && Is.string(candidate.value);
      }
      StringValue2.isSnippet = isSnippet;
    })(StringValue || (StringValue = {}));
    (function(InlineCompletionItem2) {
      function create(insertText, filterText, range, command3) {
        return { insertText, filterText, range, command: command3 };
      }
      InlineCompletionItem2.create = create;
    })(InlineCompletionItem || (InlineCompletionItem = {}));
    (function(InlineCompletionList2) {
      function create(items) {
        return { items };
      }
      InlineCompletionList2.create = create;
    })(InlineCompletionList || (InlineCompletionList = {}));
    (function(InlineCompletionTriggerKind2) {
      InlineCompletionTriggerKind2.Invoked = 1;
      InlineCompletionTriggerKind2.Automatic = 2;
    })(InlineCompletionTriggerKind || (InlineCompletionTriggerKind = {}));
    (function(SelectedCompletionInfo2) {
      function create(range, text) {
        return { range, text };
      }
      SelectedCompletionInfo2.create = create;
    })(SelectedCompletionInfo || (SelectedCompletionInfo = {}));
    (function(InlineCompletionContext2) {
      function create(triggerKind, selectedCompletionInfo) {
        return { triggerKind, selectedCompletionInfo };
      }
      InlineCompletionContext2.create = create;
    })(InlineCompletionContext || (InlineCompletionContext = {}));
    (function(WorkspaceFolder2) {
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && URI.is(candidate.uri) && Is.string(candidate.name);
      }
      WorkspaceFolder2.is = is;
    })(WorkspaceFolder || (WorkspaceFolder = {}));
    EOL = ["\n", "\r\n", "\r"];
    (function(TextDocument3) {
      function create(uri, languageId, version, content) {
        return new FullTextDocument(uri, languageId, version, content);
      }
      TextDocument3.create = create;
      function is(value) {
        const candidate = value;
        return Is.objectLiteral(candidate) && Is.string(candidate.uri) && (Is.undefined(candidate.languageId) || Is.string(candidate.languageId)) && Is.uinteger(candidate.lineCount) && Is.func(candidate.getText) && Is.func(candidate.positionAt) && Is.func(candidate.offsetAt) ? true : false;
      }
      TextDocument3.is = is;
      function applyEdits(document, edits) {
        let text = document.getText();
        const sortedEdits = mergeSort2(edits, (a, b) => {
          const diff = a.range.start.line - b.range.start.line;
          if (diff === 0) {
            return a.range.start.character - b.range.start.character;
          }
          return diff;
        });
        let lastModifiedOffset = text.length;
        for (let i = sortedEdits.length - 1; i >= 0; i--) {
          const e = sortedEdits[i];
          const startOffset = document.offsetAt(e.range.start);
          const endOffset = document.offsetAt(e.range.end);
          if (endOffset <= lastModifiedOffset) {
            text = text.substring(0, startOffset) + e.newText + text.substring(endOffset, text.length);
          } else {
            throw new Error("Overlapping edit");
          }
          lastModifiedOffset = startOffset;
        }
        return text;
      }
      TextDocument3.applyEdits = applyEdits;
      function mergeSort2(data, compare2) {
        if (data.length <= 1) {
          return data;
        }
        const p = data.length / 2 | 0;
        const left = data.slice(0, p);
        const right = data.slice(p);
        mergeSort2(left, compare2);
        mergeSort2(right, compare2);
        let leftIdx = 0;
        let rightIdx = 0;
        let i = 0;
        while (leftIdx < left.length && rightIdx < right.length) {
          const ret = compare2(left[leftIdx], right[rightIdx]);
          if (ret <= 0) {
            data[i++] = left[leftIdx++];
          } else {
            data[i++] = right[rightIdx++];
          }
        }
        while (leftIdx < left.length) {
          data[i++] = left[leftIdx++];
        }
        while (rightIdx < right.length) {
          data[i++] = right[rightIdx++];
        }
        return data;
      }
    })(TextDocument || (TextDocument = {}));
    FullTextDocument = class {
      constructor(uri, languageId, version, content) {
        this._uri = uri;
        this._languageId = languageId;
        this._version = version;
        this._content = content;
        this._lineOffsets = void 0;
      }
      get uri() {
        return this._uri;
      }
      get languageId() {
        return this._languageId;
      }
      get version() {
        return this._version;
      }
      getText(range) {
        if (range) {
          const start = this.offsetAt(range.start);
          const end = this.offsetAt(range.end);
          return this._content.substring(start, end);
        }
        return this._content;
      }
      update(event, version) {
        this._content = event.text;
        this._version = version;
        this._lineOffsets = void 0;
      }
      getLineOffsets() {
        if (this._lineOffsets === void 0) {
          const lineOffsets = [];
          const text = this._content;
          let isLineStart = true;
          for (let i = 0; i < text.length; i++) {
            if (isLineStart) {
              lineOffsets.push(i);
              isLineStart = false;
            }
            const ch = text.charAt(i);
            isLineStart = ch === "\r" || ch === "\n";
            if (ch === "\r" && i + 1 < text.length && text.charAt(i + 1) === "\n") {
              i++;
            }
          }
          if (isLineStart && text.length > 0) {
            lineOffsets.push(text.length);
          }
          this._lineOffsets = lineOffsets;
        }
        return this._lineOffsets;
      }
      positionAt(offset) {
        offset = Math.max(Math.min(offset, this._content.length), 0);
        const lineOffsets = this.getLineOffsets();
        let low = 0, high = lineOffsets.length;
        if (high === 0) {
          return Position.create(0, offset);
        }
        while (low < high) {
          const mid = Math.floor((low + high) / 2);
          if (lineOffsets[mid] > offset) {
            high = mid;
          } else {
            low = mid + 1;
          }
        }
        const line = low - 1;
        return Position.create(line, offset - lineOffsets[line]);
      }
      offsetAt(position) {
        const lineOffsets = this.getLineOffsets();
        if (position.line >= lineOffsets.length) {
          return this._content.length;
        } else if (position.line < 0) {
          return 0;
        }
        const lineOffset = lineOffsets[position.line];
        const nextLineOffset = position.line + 1 < lineOffsets.length ? lineOffsets[position.line + 1] : this._content.length;
        return Math.max(Math.min(lineOffset + position.character, nextLineOffset), lineOffset);
      }
      get lineCount() {
        return this.getLineOffsets().length;
      }
    };
    (function(Is2) {
      const toString = Object.prototype.toString;
      function defined(value) {
        return typeof value !== "undefined";
      }
      Is2.defined = defined;
      function undefined2(value) {
        return typeof value === "undefined";
      }
      Is2.undefined = undefined2;
      function boolean(value) {
        return value === true || value === false;
      }
      Is2.boolean = boolean;
      function string(value) {
        return toString.call(value) === "[object String]";
      }
      Is2.string = string;
      function number(value) {
        return toString.call(value) === "[object Number]";
      }
      Is2.number = number;
      function numberRange(value, min, max) {
        return toString.call(value) === "[object Number]" && min <= value && value <= max;
      }
      Is2.numberRange = numberRange;
      function integer2(value) {
        return toString.call(value) === "[object Number]" && -2147483648 <= value && value <= 2147483647;
      }
      Is2.integer = integer2;
      function uinteger2(value) {
        return toString.call(value) === "[object Number]" && 0 <= value && value <= 2147483647;
      }
      Is2.uinteger = uinteger2;
      function func(value) {
        return toString.call(value) === "[object Function]";
      }
      Is2.func = func;
      function objectLiteral(value) {
        return value !== null && typeof value === "object";
      }
      Is2.objectLiteral = objectLiteral;
      function typedArray(value, check) {
        return Array.isArray(value) && value.every(check);
      }
      Is2.typedArray = typedArray;
    })(Is || (Is = {}));
  }
});

// ../../../../node_modules/dockerfile-ast/lib/line.js
var require_line = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/line.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Line = void 0;
    var Line = class {
      constructor(document, range) {
        this.document = document;
        this.range = range;
      }
      getRange() {
        return this.range;
      }
      getTextContent() {
        return this.document.getText().substring(this.document.offsetAt(this.range.start), this.document.offsetAt(this.range.end));
      }
      isAfter(line) {
        return this.range.start.line > line.range.start.line;
      }
      isBefore(line) {
        return this.range.start.line < line;
      }
    };
    exports.Line = Line;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/util.js
var require_util = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/util.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Util = void 0;
    var Util = class _Util {
      static isUTF8BOM(char) {
        const uintArray = Uint8Array.from(Buffer.from(char, "UTF-8"));
        return uintArray[0] === 239 && uintArray[1] == 187 && uintArray[2] == 191;
      }
      static isWhitespace(char) {
        return char === " " || char === "	" || _Util.isNewline(char);
      }
      static isNewline(char) {
        return char === "\r" || char === "\n";
      }
      static findLeadingNonWhitespace(content, escapeChar) {
        whitespaceCheck: for (let i = 0; i < content.length; i++) {
          switch (content.charAt(i)) {
            case " ":
            case "	":
              continue;
            case escapeChar:
              escapeCheck: for (let j = i + 1; j < content.length; j++) {
                switch (content.charAt(j)) {
                  case " ":
                  case "	":
                    continue;
                  case "\r":
                    i = j + 1;
                    continue whitespaceCheck;
                  case "\n":
                    i = j;
                    continue whitespaceCheck;
                  default:
                    break escapeCheck;
                }
              }
              return -1;
            default:
              return i;
          }
        }
        return -1;
      }
      /**
       * Determines if the given position is contained within the given range.
       *
       * @param position the position to check
       * @param range the range to see if the position is inside of
       */
      static isInsideRange(position, range) {
        if (range.start.line === range.end.line) {
          return range.start.line === position.line && range.start.character <= position.character && position.character <= range.end.character;
        } else if (range.start.line === position.line) {
          return range.start.character <= position.character;
        } else if (range.end.line === position.line) {
          return position.character <= range.end.character;
        }
        return range.start.line < position.line && position.line < range.end.line;
      }
      static parseHeredocName(value) {
        value = value.substring(2);
        if (value.charAt(0) === "-") {
          value = value.substring(1);
        }
        if (value.charAt(0) === '"') {
          if (value.charAt(value.length - 1) !== '"') {
            return null;
          }
          value = value.substring(1, value.length - 1);
        }
        if (value.charAt(0) === "'") {
          if (value.charAt(value.length - 1) !== "'") {
            return null;
          }
          value = value.substring(1, value.length - 1);
        }
        if (value.charAt(0) === "<") {
          return null;
        }
        return value;
      }
    };
    exports.Util = Util;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/comment.js
var require_comment = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/comment.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Comment = void 0;
    var vscode_languageserver_types_1 = (init_main(), __toCommonJS(main_exports));
    var line_1 = require_line();
    var util_1 = require_util();
    var Comment = class extends line_1.Line {
      constructor(document, range) {
        super(document, range);
      }
      toString() {
        const content = this.getContent();
        if (content) {
          return "# " + content;
        }
        return "#";
      }
      /**
       * Returns the content of this comment. This excludes leading and
       * trailing whitespace as well as the # symbol. If the comment only
       * consists of whitespace, the empty string will be returned.
       */
      getContent() {
        let range = this.getContentRange();
        if (range === null) {
          return "";
        }
        return this.document.getText().substring(this.document.offsetAt(range.start), this.document.offsetAt(range.end));
      }
      /**
       * Returns a range that includes the content of the comment
       * excluding any leading and trailing whitespace as well as the #
       * symbol. May return null if the comment only consists of whitespace
       * characters.
       */
      getContentRange() {
        let range = this.getRange();
        const startOffset = this.document.offsetAt(range.start);
        let raw = this.document.getText().substring(startOffset, this.document.offsetAt(range.end));
        let start = -1;
        let end = -1;
        for (let i = 1; i < raw.length; i++) {
          if (!util_1.Util.isWhitespace(raw.charAt(i))) {
            start = i;
            break;
          }
        }
        if (start === -1) {
          return null;
        }
        for (let i = raw.length - 1; i >= 1; i--) {
          if (!util_1.Util.isWhitespace(raw.charAt(i))) {
            end = i + 1;
            break;
          }
        }
        return vscode_languageserver_types_1.Range.create(this.document.positionAt(startOffset + start), this.document.positionAt(startOffset + end));
      }
    };
    exports.Comment = Comment;
  }
});

// ../../../../node_modules/vscode-languageserver-textdocument/lib/esm/main.js
var main_exports2 = {};
__export(main_exports2, {
  TextDocument: () => TextDocument2
});
function mergeSort(data, compare2) {
  if (data.length <= 1) {
    return data;
  }
  const p = data.length / 2 | 0;
  const left = data.slice(0, p);
  const right = data.slice(p);
  mergeSort(left, compare2);
  mergeSort(right, compare2);
  let leftIdx = 0;
  let rightIdx = 0;
  let i = 0;
  while (leftIdx < left.length && rightIdx < right.length) {
    const ret = compare2(left[leftIdx], right[rightIdx]);
    if (ret <= 0) {
      data[i++] = left[leftIdx++];
    } else {
      data[i++] = right[rightIdx++];
    }
  }
  while (leftIdx < left.length) {
    data[i++] = left[leftIdx++];
  }
  while (rightIdx < right.length) {
    data[i++] = right[rightIdx++];
  }
  return data;
}
function computeLineOffsets(text, isAtLineStart, textOffset = 0) {
  const result = isAtLineStart ? [textOffset] : [];
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (isEOL(ch)) {
      if (ch === 13 && i + 1 < text.length && text.charCodeAt(i + 1) === 10) {
        i++;
      }
      result.push(textOffset + i + 1);
    }
  }
  return result;
}
function isEOL(char) {
  return char === 13 || char === 10;
}
function getWellformedRange(range) {
  const start = range.start;
  const end = range.end;
  if (start.line > end.line || start.line === end.line && start.character > end.character) {
    return { start: end, end: start };
  }
  return range;
}
function getWellformedEdit(textEdit) {
  const range = getWellformedRange(textEdit.range);
  if (range !== textEdit.range) {
    return { newText: textEdit.newText, range };
  }
  return textEdit;
}
var FullTextDocument2, TextDocument2;
var init_main2 = __esm({
  "../../../../node_modules/vscode-languageserver-textdocument/lib/esm/main.js"() {
    "use strict";
    FullTextDocument2 = class _FullTextDocument {
      constructor(uri, languageId, version, content) {
        this._uri = uri;
        this._languageId = languageId;
        this._version = version;
        this._content = content;
        this._lineOffsets = void 0;
      }
      get uri() {
        return this._uri;
      }
      get languageId() {
        return this._languageId;
      }
      get version() {
        return this._version;
      }
      getText(range) {
        if (range) {
          const start = this.offsetAt(range.start);
          const end = this.offsetAt(range.end);
          return this._content.substring(start, end);
        }
        return this._content;
      }
      update(changes, version) {
        for (const change of changes) {
          if (_FullTextDocument.isIncremental(change)) {
            const range = getWellformedRange(change.range);
            const startOffset = this.offsetAt(range.start);
            const endOffset = this.offsetAt(range.end);
            this._content = this._content.substring(0, startOffset) + change.text + this._content.substring(endOffset, this._content.length);
            const insertedEndOffset = startOffset + change.text.length;
            const crlfAtStart = this._content.charCodeAt(startOffset - 1) === 13 && this._content.charCodeAt(startOffset) === 10;
            const crlfAtEnd = this._content.charCodeAt(insertedEndOffset - 1) === 13 && this._content.charCodeAt(insertedEndOffset) === 10;
            if (crlfAtStart || crlfAtEnd) {
              this._lineOffsets = void 0;
              continue;
            }
            const startLine = Math.max(range.start.line, 0);
            const endLine = Math.max(range.end.line, 0);
            let lineOffsets = this._lineOffsets;
            const addedLineOffsets = computeLineOffsets(change.text, false, startOffset);
            if (endLine - startLine === addedLineOffsets.length) {
              for (let i = 0, len = addedLineOffsets.length; i < len; i++) {
                lineOffsets[i + startLine + 1] = addedLineOffsets[i];
              }
            } else {
              if (addedLineOffsets.length < 1e4) {
                lineOffsets.splice(startLine + 1, endLine - startLine, ...addedLineOffsets);
              } else {
                this._lineOffsets = lineOffsets = lineOffsets.slice(0, startLine + 1).concat(addedLineOffsets, lineOffsets.slice(endLine + 1));
              }
            }
            const diff = change.text.length - (endOffset - startOffset);
            if (diff !== 0) {
              for (let i = startLine + 1 + addedLineOffsets.length, len = lineOffsets.length; i < len; i++) {
                lineOffsets[i] = lineOffsets[i] + diff;
              }
            }
          } else if (_FullTextDocument.isFull(change)) {
            this._content = change.text;
            this._lineOffsets = void 0;
          } else {
            throw new Error("Unknown change event received");
          }
        }
        this._version = version;
      }
      getLineOffsets() {
        if (this._lineOffsets === void 0) {
          this._lineOffsets = computeLineOffsets(this._content, true);
        }
        return this._lineOffsets;
      }
      positionAt(offset) {
        offset = Math.max(Math.min(offset, this._content.length), 0);
        const lineOffsets = this.getLineOffsets();
        let low = 0, high = lineOffsets.length;
        if (high === 0) {
          return { line: 0, character: offset };
        }
        while (low < high) {
          const mid = Math.floor((low + high) / 2);
          if (lineOffsets[mid] > offset) {
            high = mid;
          } else {
            low = mid + 1;
          }
        }
        const line = low - 1;
        offset = this.ensureBeforeEOL(offset, lineOffsets[line]);
        return { line, character: offset - lineOffsets[line] };
      }
      offsetAt(position) {
        const lineOffsets = this.getLineOffsets();
        if (position.line >= lineOffsets.length) {
          return this._content.length;
        } else if (position.line < 0) {
          return 0;
        }
        const lineOffset = lineOffsets[position.line];
        if (position.character <= 0) {
          return lineOffset;
        }
        const nextLineOffset = position.line + 1 < lineOffsets.length ? lineOffsets[position.line + 1] : this._content.length;
        const offset = Math.min(lineOffset + position.character, nextLineOffset);
        return this.ensureBeforeEOL(offset, lineOffset);
      }
      getLineRange(line) {
        const lineOffsets = this.getLineOffsets();
        if (line >= lineOffsets.length) {
          const lastLine = lineOffsets.length - 1;
          return { start: { line: lastLine, character: 0 }, end: { line: lastLine, character: this._content.length - lineOffsets[lastLine] } };
        } else if (line < 0) {
          return { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } };
        }
        const startOffset = lineOffsets[line];
        const nextLineOffset = line + 1 < lineOffsets.length ? lineOffsets[line + 1] : this._content.length;
        const endOffset = this.ensureBeforeEOL(nextLineOffset, startOffset);
        return { start: { line, character: 0 }, end: { line, character: endOffset - startOffset } };
      }
      getEOLCharacters(line) {
        const lineOffsets = this.getLineOffsets();
        if (line >= lineOffsets.length) {
          return "";
        } else if (line < 0) {
          return "";
        }
        const nextLineOffset = line + 1 < lineOffsets.length ? lineOffsets[line + 1] : this._content.length;
        const eolOffset = this.ensureBeforeEOL(nextLineOffset, lineOffsets[line]);
        return this._content.substring(eolOffset, nextLineOffset);
      }
      ensureBeforeEOL(offset, lineOffset) {
        while (offset > lineOffset && isEOL(this._content.charCodeAt(offset - 1))) {
          offset--;
        }
        return offset;
      }
      get lineCount() {
        return this.getLineOffsets().length;
      }
      static isIncremental(event) {
        const candidate = event;
        return candidate !== void 0 && candidate !== null && typeof candidate.text === "string" && candidate.range !== void 0 && (candidate.rangeLength === void 0 || typeof candidate.rangeLength === "number");
      }
      static isFull(event) {
        const candidate = event;
        return candidate !== void 0 && candidate !== null && typeof candidate.text === "string" && candidate.range === void 0 && candidate.rangeLength === void 0;
      }
    };
    (function(TextDocument3) {
      function create(uri, languageId, version, content) {
        return new FullTextDocument2(uri, languageId, version, content);
      }
      TextDocument3.create = create;
      function update(document, changes, version) {
        if (document instanceof FullTextDocument2) {
          document.update(changes, version);
          return document;
        } else {
          throw new Error("TextDocument.update: document must be created by TextDocument.create");
        }
      }
      TextDocument3.update = update;
      function applyEdits(document, edits) {
        const text = document.getText();
        const sortedEdits = mergeSort(edits.map(getWellformedEdit), (a, b) => {
          const diff = a.range.start.line - b.range.start.line;
          if (diff === 0) {
            return a.range.start.character - b.range.start.character;
          }
          return diff;
        });
        let lastModifiedOffset = 0;
        const spans = [];
        for (const e of sortedEdits) {
          const startOffset = document.offsetAt(e.range.start);
          if (startOffset < lastModifiedOffset) {
            throw new Error("Overlapping edit");
          } else if (startOffset > lastModifiedOffset) {
            spans.push(text.substring(lastModifiedOffset, startOffset));
          }
          if (e.newText.length) {
            spans.push(e.newText);
          }
          lastModifiedOffset = document.offsetAt(e.range.end);
        }
        spans.push(text.substr(lastModifiedOffset));
        return spans.join("");
      }
      TextDocument3.applyEdits = applyEdits;
    })(TextDocument2 || (TextDocument2 = {}));
  }
});

// ../../../../node_modules/dockerfile-ast/lib/parserDirective.js
var require_parserDirective = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/parserDirective.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.ParserDirective = void 0;
    var main_1 = require_main();
    var line_1 = require_line();
    var ParserDirective = class extends line_1.Line {
      constructor(document, range, nameRange, valueRange) {
        super(document, range);
        this.nameRange = nameRange;
        this.valueRange = valueRange;
      }
      toString() {
        return "# " + this.getName() + "=" + this.getValue();
      }
      getNameRange() {
        return this.nameRange;
      }
      getValueRange() {
        return this.valueRange;
      }
      getName() {
        return this.document.getText().substring(this.document.offsetAt(this.nameRange.start), this.document.offsetAt(this.nameRange.end));
      }
      getValue() {
        return this.document.getText().substring(this.document.offsetAt(this.valueRange.start), this.document.offsetAt(this.valueRange.end));
      }
      getDirective() {
        const directive = main_1.Directive[this.getName().toLowerCase()];
        return directive === void 0 ? null : directive;
      }
    };
    exports.ParserDirective = ParserDirective;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/heredoc.js
var require_heredoc = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/heredoc.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Heredoc = void 0;
    var Heredoc = class {
      constructor(startRange, name, nameRange, contentRange, endRange) {
        this.startRange = startRange;
        this.name = name;
        this.nameRange = nameRange;
        this.contentRange = contentRange;
        this.endRange = endRange;
      }
      /**
       * Returns the name of the here-document.
       *
       * This API is experimental and subject to change.
       */
      getName() {
        return this.name;
      }
      /**
       * Returns the range of the start operator and the name. If the
       * here-document is initialized with <<EOT then the start range would
       * encompass all five characters.
       *
       * This API is experimental and subject to change.
       */
      getStartRange() {
        return this.startRange;
      }
      /**
       * Returns the range of this here-document's name that is declared at
       * the beginning of the here-document with the operator. If the
       * here-document is initialized with <<EOT then the name range would
       * encompass the latter three "EOT" characters.
       *
       * This API is experimental and subject to change.
       */
      getNameRange() {
        return this.nameRange;
      }
      /**
       * Returns the range of the content of this here-document. This may
       * be null if the here-document has no content because:
       * - the start range is the only thing that was declared
       * - the end range was declared immediately and there is no content
       *
       * This API is experimental and subject to change.
       */
      getContentRange() {
        return this.contentRange;
      }
      /**
       * Returns the range of the here-document's name on a line that
       * represents the end of the here-document.
       *
       * This API is experimental and subject to change.
       */
      getDelimiterRange() {
        return this.endRange;
      }
    };
    exports.Heredoc = Heredoc;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/variable.js
var require_variable = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/variable.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Variable = void 0;
    var Variable = class {
      constructor(name, nameRange, range, modifier, modifierRange, substitutionParameter, substitutionRange, defined, buildVariable, stringValue) {
        this.name = name;
        this.nameRange = nameRange;
        this.range = range;
        this.modifier = modifier;
        this.modifierRange = modifierRange;
        this.substitutionParameter = substitutionParameter;
        this.substitutionRange = substitutionRange;
        this.defined = defined;
        this.buildVariable = buildVariable;
        this.stringValue = stringValue;
      }
      toString() {
        return this.stringValue;
      }
      getName() {
        return this.name;
      }
      getNameRange() {
        return this.nameRange;
      }
      /**
       * Returns the range of the entire variable. This includes the symbols for
       * the declaration of the variable such as the $, {, and } symbols.
       *
       * @return the range in the document that this variable encompasses in its
       *         entirety
       */
      getRange() {
        return this.range;
      }
      /**
       * Returns the modifier character that has been set for
       * specifying how this variable should be expanded and resolved.
       * If this variable is ${variable:+value} then the modifier
       * character is '+'. Will be the empty string if the variable is
       * declared as ${variable:}. Otherwise, will be null if this
       * variable will not use variable substitution at all (such as
       * ${variable} or $variable).
       *
       * @return this variable's modifier character, or the empty
       *         string if it does not have one, or null if this
       *         variable will not use variable substitution
       */
      getModifier() {
        return this.modifier;
      }
      getModifierRange() {
        return this.modifierRange;
      }
      /**
       * Returns the parameter that will be used for substitution if
       * this variable uses modifiers to define how its value should be
       * resolved. If this variable is ${variable:+value} then the
       * substitution value will be 'value'. Will be the empty string
       * if the variable is declared as ${variable:+} or some other
       * variant where the only thing that follows the modifier
       * character (excluding considerations of escape characters and
       * so on) is the variable's closing bracket. May be null if this
       * variable does not have a modifier character defined (such as
       * ${variable} or $variable).
       *
       * @return this variable's substitution parameter, or the empty
       *         string if it does not have one, or null if there is
       *         not one defined
       */
      getSubstitutionParameter() {
        return this.substitutionParameter;
      }
      getSubstitutionRange() {
        return this.substitutionRange;
      }
      /**
       * Returns whether this variable has been defined or not.
       *
       * @return true if this variable has been defined, false otherwise
       */
      isDefined() {
        return this.defined;
      }
      isBuildVariable() {
        return this.buildVariable === true;
      }
      isEnvironmentVariable() {
        return this.buildVariable === false;
      }
    };
    exports.Variable = Variable;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instruction.js
var require_instruction = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instruction.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Instruction = void 0;
    var vscode_languageserver_types_1 = (init_main(), __toCommonJS(main_exports));
    var util_1 = require_util();
    var line_1 = require_line();
    var argument_1 = require_argument();
    var heredoc_1 = require_heredoc();
    var variable_1 = require_variable();
    var main_1 = require_main();
    var Instruction = class extends line_1.Line {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range);
        this.dockerfile = dockerfile;
        this.escapeChar = escapeChar;
        this.instruction = instruction;
        this.instructionRange = instructionRange;
      }
      toString() {
        let value = this.getKeyword();
        for (let arg of this.getRawArguments()) {
          value += " ";
          value += arg.getValue();
        }
        return value;
      }
      getRangeContent(range) {
        if (range === null) {
          return null;
        }
        return this.document.getText().substring(this.document.offsetAt(range.start), this.document.offsetAt(range.end));
      }
      getInstructionRange() {
        return this.instructionRange;
      }
      getInstruction() {
        return this.instruction;
      }
      getKeyword() {
        return this.getInstruction().toUpperCase();
      }
      getArgumentsRange() {
        let args = this.getArguments();
        if (args.length === 0) {
          return null;
        }
        return vscode_languageserver_types_1.Range.create(args[0].getRange().start, args[args.length - 1].getRange().end);
      }
      getArgumentsRanges() {
        let args = this.getArguments();
        if (args.length === 0) {
          return [];
        }
        if (args[0].getRange().start.line === args[args.length - 1].getRange().end.line) {
          return [vscode_languageserver_types_1.Range.create(args[0].getRange().start, args[args.length - 1].getRange().end)];
        }
        let ranges = [];
        let end = -1;
        let startPosition = args[0].getRange().start;
        let range = this.getInstructionRange();
        let extra = this.document.offsetAt(startPosition) - this.document.offsetAt(range.start);
        let content = this.getTextContent();
        let fullArgs = content.substring(extra, this.document.offsetAt(args[args.length - 1].getRange().end) - this.document.offsetAt(range.start));
        let offset = this.document.offsetAt(range.start) + extra;
        let start = false;
        let comment = false;
        for (let i = 0; i < fullArgs.length; i++) {
          let char = fullArgs.charAt(i);
          if (char === this.escapeChar) {
            let next2 = fullArgs.charAt(i + 1);
            if (next2 === " " || next2 === "	") {
              whitespaceCheck: for (let j = i + 2; j < fullArgs.length; j++) {
                switch (fullArgs.charAt(j)) {
                  case " ":
                  case "	":
                    continue;
                  case "\r":
                    j++;
                  case "\n":
                    if (startPosition !== null) {
                      ranges.push(vscode_languageserver_types_1.Range.create(startPosition, this.document.positionAt(offset + end + 1)));
                    }
                    startPosition = null;
                    start = true;
                    comment = false;
                    i = j;
                    break whitespaceCheck;
                  default:
                    break whitespaceCheck;
                }
              }
            } else if (next2 === "\r") {
              if (startPosition !== null) {
                ranges.push(vscode_languageserver_types_1.Range.create(startPosition, this.document.positionAt(offset + end + 1)));
                startPosition = null;
              }
              start = true;
              comment = false;
              i += 2;
            } else if (next2 === "\n") {
              if (startPosition !== null) {
                ranges.push(vscode_languageserver_types_1.Range.create(startPosition, this.document.positionAt(offset + end + 1)));
              }
              startPosition = null;
              start = true;
              comment = false;
              i++;
            } else {
              i++;
            }
          } else if (util_1.Util.isNewline(char)) {
            if (comment) {
              startPosition = null;
              start = true;
              comment = false;
            }
          } else {
            if (!comment) {
              if (startPosition === null) {
                if (char === "#") {
                  comment = true;
                  continue;
                }
                let position = this.document.positionAt(offset + i);
                if (position.character !== 0) {
                  startPosition = vscode_languageserver_types_1.Position.create(position.line, 0);
                }
              }
              end = i;
            }
          }
        }
        if (startPosition === null) {
          ranges.push(vscode_languageserver_types_1.Range.create(this.document.positionAt(offset + end), this.document.positionAt(offset + end + 1)));
        } else {
          ranges.push(vscode_languageserver_types_1.Range.create(startPosition, this.document.positionAt(offset + end + 1)));
        }
        return ranges;
      }
      getRawArgumentsContent() {
        let args = this.getArguments();
        if (args.length === 0) {
          return null;
        }
        return this.getRangeContent(vscode_languageserver_types_1.Range.create(args[0].getRange().start, args[args.length - 1].getRange().end));
      }
      getArgumentsContent() {
        let args = this.getArguments();
        if (args.length === 0) {
          return null;
        }
        let content = "";
        let ranges = this.getArgumentsRanges();
        let documentText = this.document.getText();
        for (let range of ranges) {
          content += documentText.substring(this.document.offsetAt(range.start), this.document.offsetAt(range.end));
        }
        return content;
      }
      getArguments() {
        return this.getRawArguments();
      }
      getRawArguments() {
        let args = [];
        let range = this.getInstructionRange();
        let extra = this.document.offsetAt(range.end) - this.document.offsetAt(range.start);
        let content = this.getTextContent();
        let fullArgs = content.substring(extra);
        let offset = this.document.offsetAt(range.start) + extra;
        let start = false;
        let comment = false;
        let found = -1;
        let escapedWhitespaceDetected = false;
        let escaping = false;
        let escapeMarker = -1;
        let escapedArg = "";
        for (let i = 0; i < fullArgs.length; i++) {
          let char = fullArgs.charAt(i);
          if (util_1.Util.isWhitespace(char)) {
            if (escaping) {
              escapedWhitespaceDetected = true;
              if (util_1.Util.isNewline(char)) {
                escapedWhitespaceDetected = false;
                if (comment) {
                  comment = false;
                  start = true;
                }
              }
              continue;
            } else if (found !== -1) {
              if (escapeMarker === -1) {
                args.push(new argument_1.Argument(escapedArg, vscode_languageserver_types_1.Range.create(this.document.positionAt(offset + found), this.document.positionAt(offset + i))));
              } else {
                args.push(new argument_1.Argument(escapedArg, vscode_languageserver_types_1.Range.create(this.document.positionAt(offset + found), this.document.positionAt(offset + escapeMarker))));
              }
              escapeMarker = -1;
              escapedArg = "";
              found = -1;
            }
          } else if (char === this.escapeChar) {
            let next2 = fullArgs.charAt(i + 1);
            if (next2 === " " || next2 === "	") {
              whitespaceCheck: for (let j = i + 2; j < fullArgs.length; j++) {
                let newlineCheck = fullArgs.charAt(j);
                switch (newlineCheck) {
                  case " ":
                  case "	":
                    continue;
                  case "\r":
                    j++;
                  case "\n":
                    comment = false;
                    escaping = true;
                    start = true;
                    if (found !== -1) {
                      escapeMarker = i;
                    }
                    i = j;
                    break whitespaceCheck;
                  default:
                    escapeMarker = i;
                    if (found === -1) {
                      i = j - 1;
                    }
                    break whitespaceCheck;
                }
              }
            } else if (next2 === "\r") {
              comment = false;
              escaping = true;
              start = true;
              if (found !== -1 && escapeMarker === -1) {
                escapeMarker = i;
              }
              i += 2;
            } else if (next2 === "\n") {
              comment = false;
              escaping = true;
              start = true;
              if (found !== -1 && escapeMarker === -1) {
                escapeMarker = i;
              }
              i++;
            } else {
              if (escapedWhitespaceDetected && escapeMarker !== -1) {
                args.push(new argument_1.Argument(escapedArg, vscode_languageserver_types_1.Range.create(this.document.positionAt(offset + found), this.document.positionAt(offset + escapeMarker))));
                escapedArg = "";
                found = -1;
              }
              escapeMarker = -1;
              escapedWhitespaceDetected = false;
              escaping = false;
              if (next2 === "$") {
                escapedArg = escapedArg + char + next2;
              } else if (next2 === "") {
                break;
              } else {
                escapedArg = escapedArg + next2;
              }
              if (found === -1) {
                found = i;
              }
              i++;
            }
          } else if (!comment) {
            if (start && char === "#") {
              comment = true;
            } else {
              if (escapedWhitespaceDetected && escapeMarker !== -1) {
                args.push(new argument_1.Argument(escapedArg, vscode_languageserver_types_1.Range.create(this.document.positionAt(offset + found), this.document.positionAt(offset + escapeMarker))));
                escapedArg = "";
                found = -1;
              }
              escapedWhitespaceDetected = false;
              escaping = false;
              escapeMarker = -1;
              escapedArg = escapedArg + char;
              if (found === -1) {
                found = i;
              }
            }
            start = false;
          }
        }
        if (found !== -1) {
          if (escapeMarker === -1) {
            args.push(new argument_1.Argument(escapedArg, vscode_languageserver_types_1.Range.create(this.document.positionAt(offset + found), this.document.positionAt(offset + fullArgs.length))));
          } else {
            args.push(new argument_1.Argument(escapedArg, vscode_languageserver_types_1.Range.create(this.document.positionAt(offset + found), this.document.positionAt(offset + escapeMarker))));
          }
        }
        return args;
      }
      getExpandedArguments() {
        let args = this.getArguments();
        for (let i = 0; i < args.length; i++) {
          const argRange = args[i].getRange();
          let offset = this.document.offsetAt(argRange.start);
          const variables = this.parseVariables(offset, args[i].getValue());
          const swaps = [];
          let requiresExpansion = false;
          for (let variable of variables) {
            const value = this.dockerfile.resolveVariable(variable.getName(), variable.getNameRange().start.line);
            swaps.push(value);
            requiresExpansion = requiresExpansion || value !== void 0;
          }
          if (requiresExpansion) {
            let expanded = "";
            for (let j = 0; j < swaps.length; j++) {
              const variableRange = variables[j].getRange();
              const start = this.document.offsetAt(variableRange.start);
              const end = this.document.offsetAt(variableRange.end);
              if (swaps[j]) {
                expanded += this.document.getText().substring(offset, start);
                expanded += swaps[j];
                offset = end;
              } else {
                expanded += this.document.getText().substring(offset, end);
                offset = end;
              }
            }
            const argEnd = this.document.offsetAt(argRange.end);
            if (argEnd !== offset) {
              expanded += this.document.getText().substring(offset, argEnd);
            }
            args[i] = new argument_1.Argument(expanded, argRange);
          }
        }
        return args;
      }
      getVariables() {
        const variables = [];
        const args = this.getRawArguments();
        for (const arg of args) {
          let range = arg.getRange();
          let rawValue = this.document.getText().substring(this.document.offsetAt(range.start), this.document.offsetAt(range.end));
          const parsedVariables = this.parseVariables(this.document.offsetAt(arg.getRange().start), rawValue);
          for (const parsedVariable of parsedVariables) {
            variables.push(parsedVariable);
          }
        }
        return variables;
      }
      parseVariables(offset, arg) {
        let variables = [];
        variableLoop: for (let i = 0; i < arg.length; i++) {
          switch (arg.charAt(i)) {
            case this.escapeChar:
              if (arg.charAt(i + 1) === "$") {
                i++;
              }
              break;
            case "$":
              if (arg.charAt(i + 1) === "{") {
                let escapedString = "${";
                let escapedName = "";
                let nameEnd = -1;
                let escapedSubstitutionParameter = "";
                let substitutionStart = -1;
                let substitutionEnd = -1;
                let modifierRead = -1;
                nameLoop: for (let j = i + 2; j < arg.length; j++) {
                  let char = arg.charAt(j);
                  switch (char) {
                    case this.escapeChar:
                      for (let k = j + 1; k < arg.length; k++) {
                        switch (arg.charAt(k)) {
                          case " ":
                          case "	":
                          case "\r":
                            continue;
                          case "\n":
                            j = k;
                            continue nameLoop;
                        }
                      }
                      break;
                    case "}":
                      escapedString += "}";
                      let modifier = null;
                      let modifierRange = null;
                      let substitutionParameter = modifierRead !== -1 ? escapedSubstitutionParameter : null;
                      let substitutionRange = null;
                      if (nameEnd === -1) {
                        nameEnd = j;
                      } else if (nameEnd + 1 === j) {
                        modifier = "";
                        modifierRange = vscode_languageserver_types_1.Range.create(this.document.positionAt(offset + nameEnd + 1), this.document.positionAt(offset + nameEnd + 1));
                      } else {
                        if (substitutionStart === -1) {
                          substitutionStart = modifierRead + 1;
                          substitutionEnd = modifierRead + 1;
                        } else {
                          substitutionEnd = substitutionEnd + 1;
                        }
                        modifier = arg.substring(modifierRead, modifierRead + 1);
                        modifierRange = vscode_languageserver_types_1.Range.create(this.document.positionAt(offset + modifierRead), this.document.positionAt(offset + modifierRead + 1));
                        substitutionRange = vscode_languageserver_types_1.Range.create(this.document.positionAt(offset + substitutionStart), this.document.positionAt(offset + substitutionEnd));
                      }
                      let start = this.document.positionAt(offset + i);
                      variables.push(new variable_1.Variable(escapedName, vscode_languageserver_types_1.Range.create(this.document.positionAt(offset + i + 2), this.document.positionAt(offset + nameEnd)), vscode_languageserver_types_1.Range.create(start, this.document.positionAt(offset + j + 1)), modifier, modifierRange, substitutionParameter, substitutionRange, this.dockerfile.resolveVariable(escapedName, start.line) !== void 0, this.isBuildVariable(escapedName, start.line), escapedString));
                      i = j;
                      continue variableLoop;
                    case ":":
                      if (nameEnd === -1) {
                        nameEnd = j;
                      } else if (modifierRead !== -1) {
                        if (substitutionStart === -1) {
                          substitutionStart = j;
                          substitutionEnd = j;
                        } else {
                          substitutionEnd = j;
                        }
                        escapedSubstitutionParameter += ":";
                      } else {
                        modifierRead = j;
                      }
                      escapedString += ":";
                      break;
                    case "\n":
                    case "\r":
                    case " ":
                    case "	":
                      break;
                    default:
                      if (nameEnd === -1) {
                        escapedName += char;
                      } else if (modifierRead !== -1) {
                        if (substitutionStart === -1) {
                          substitutionStart = j;
                          substitutionEnd = j;
                        } else {
                          substitutionEnd = j;
                        }
                        escapedSubstitutionParameter += char;
                      } else {
                        modifierRead = j;
                      }
                      escapedString += char;
                      break;
                  }
                }
                break variableLoop;
              } else if (util_1.Util.isWhitespace(arg.charAt(i + 1)) || i === arg.length - 1) {
                continue;
              } else {
                let escapedName = "";
                nameLoop: for (let j = i + 1; j < arg.length; j++) {
                  let char = arg.charAt(j);
                  switch (char) {
                    case "\r":
                    case "\n":
                    case " ":
                    case "	":
                      continue;
                    case "$":
                    case "'":
                    case '"':
                      let varStart = this.document.positionAt(offset + i);
                      variables.push(new variable_1.Variable(escapedName, vscode_languageserver_types_1.Range.create(this.document.positionAt(offset + i + 1), this.document.positionAt(offset + j)), vscode_languageserver_types_1.Range.create(varStart, this.document.positionAt(offset + j)), null, null, null, null, this.dockerfile.resolveVariable(escapedName, varStart.line) !== void 0, this.isBuildVariable(escapedName, varStart.line), "$" + escapedName));
                      i = j - 1;
                      continue variableLoop;
                    case this.escapeChar:
                      for (let k = j + 1; k < arg.length; k++) {
                        switch (arg.charAt(k)) {
                          case " ":
                          case "	":
                          case "\r":
                            continue;
                          case "\n":
                            j = k;
                            continue nameLoop;
                        }
                      }
                      let start2 = this.document.positionAt(offset + i);
                      variables.push(new variable_1.Variable(escapedName, vscode_languageserver_types_1.Range.create(this.document.positionAt(offset + i + 1), this.document.positionAt(offset + j)), vscode_languageserver_types_1.Range.create(start2, this.document.positionAt(offset + j)), null, null, null, null, this.dockerfile.resolveVariable(escapedName, start2.line) !== void 0, this.isBuildVariable(escapedName, start2.line), "$" + escapedName));
                      break variableLoop;
                  }
                  if (char.match(/^[a-z0-9_]+$/i) === null) {
                    let varStart = this.document.positionAt(offset + i);
                    variables.push(new variable_1.Variable(escapedName, vscode_languageserver_types_1.Range.create(this.document.positionAt(offset + i + 1), this.document.positionAt(offset + j)), vscode_languageserver_types_1.Range.create(varStart, this.document.positionAt(offset + j)), null, null, null, null, this.dockerfile.resolveVariable(escapedName, varStart.line) !== void 0, this.isBuildVariable(escapedName, varStart.line), "$" + escapedName));
                    i = j - 1;
                    continue variableLoop;
                  }
                  escapedName += char;
                }
                let start = this.document.positionAt(offset + i);
                variables.push(new variable_1.Variable(escapedName, vscode_languageserver_types_1.Range.create(this.document.positionAt(offset + i + 1), this.document.positionAt(offset + arg.length)), vscode_languageserver_types_1.Range.create(start, this.document.positionAt(offset + arg.length)), null, null, null, null, this.dockerfile.resolveVariable(escapedName, start.line) !== void 0, this.isBuildVariable(escapedName, start.line), "$" + escapedName));
              }
              break variableLoop;
          }
        }
        return variables;
      }
      isBuildVariable(variable, line) {
        if (this.getKeyword() === main_1.Keyword.FROM) {
          for (const initialArg of this.dockerfile.getInitialARGs()) {
            const arg = initialArg;
            const property = arg.getProperty();
            if (property && variable === property.getName()) {
              return true;
            }
          }
          return void 0;
        }
        let image = this.dockerfile.getContainingImage(vscode_languageserver_types_1.Position.create(line, 0));
        let envs = image.getENVs();
        for (let i = envs.length - 1; i >= 0; i--) {
          if (envs[i].isBefore(line)) {
            for (let property of envs[i].getProperties()) {
              if (property.getName() === variable) {
                return false;
              }
            }
          }
        }
        let args = image.getARGs();
        for (let i = args.length - 1; i >= 0; i--) {
          if (args[i].isBefore(line)) {
            let property = args[i].getProperty();
            if (property && property.getName() === variable) {
              return true;
            }
          }
        }
        return void 0;
      }
      createSingleLineHeredocs(args) {
        const heredocs = [];
        for (const arg of args) {
          const value = arg.getValue();
          if (value.startsWith("<<") && util_1.Util.parseHeredocName(value) !== null) {
            const startRange = arg.getRange();
            const nameRange = this.getNameRange(startRange);
            const name = this.getName(nameRange);
            heredocs.push(new heredoc_1.Heredoc(startRange, name, nameRange, null, null));
          }
        }
        return heredocs;
      }
      getName(nameRange) {
        const content = this.document.getText(nameRange);
        let escaping = false;
        let name = "";
        nameLoop: for (let i = 0; i < content.length; i++) {
          const ch = content.charAt(i);
          switch (ch) {
            case this.escapeChar:
              escaping = true;
              for (let j = i + 1; j < content.length; j++) {
                switch (content.charAt(j)) {
                  case " ":
                  case "	":
                    break;
                  case "\r":
                    i = j + 1;
                    continue nameLoop;
                  case "\n":
                    i = j;
                    continue nameLoop;
                  default:
                    name += content.charAt(j);
                    i = j;
                    continue nameLoop;
                }
              }
              break;
            case "#":
              if (escaping) {
                for (let j = i + 1; j < content.length; j++) {
                  switch (content.charAt(j)) {
                    case "\n":
                      i = j;
                      continue nameLoop;
                  }
                }
              }
            case " ":
            case "	":
            case "\r":
            case "\n":
              if (escaping) {
                break;
              }
            default:
              name += ch;
              break;
          }
        }
        return name;
      }
      getNameRange(startRange) {
        const content = this.document.getText(startRange);
        let endFound = false;
        let searchHyphen = false;
        let start = -1;
        let end = -1;
        let escaping = false;
        let quote3 = null;
        contentLoop: for (let i = 0; i < content.length; i++) {
          const ch = content.charAt(i);
          switch (ch) {
            case '"':
            case "'":
              if (quote3 === ch) {
                break contentLoop;
              }
              quote3 = ch;
              continue;
            case this.escapeChar:
              for (let j = i + 1; j < content.length; j++) {
                switch (content.charAt(j)) {
                  case "\n":
                    escaping = true;
                    j = i;
                    continue contentLoop;
                }
              }
              break;
            case " ":
            case "	":
            case "\r":
            case "\n":
              break;
            case "<":
              if (endFound) {
                searchHyphen = true;
              } else {
                endFound = true;
              }
              break;
            case "-":
              if (searchHyphen) {
                searchHyphen = false;
                break;
              }
            case "#":
              if (escaping) {
                for (let j = i + 1; j < content.length; j++) {
                  switch (content.charAt(j)) {
                    case "\n":
                      i = j;
                      continue contentLoop;
                  }
                }
              }
            default:
              if (start === -1) {
                start = i;
              }
              if (quote3 !== null) {
                end = i + 1;
                break;
              }
              break contentLoop;
          }
        }
        if (start === -1) {
          return vscode_languageserver_types_1.Range.create(startRange.end, startRange.end);
        }
        const nameStart = this.document.positionAt(this.document.offsetAt(startRange.start) + start);
        const nameEnd = quote3 !== null ? this.document.positionAt(this.document.offsetAt(startRange.start) + end) : startRange.end;
        return vscode_languageserver_types_1.Range.create(nameStart, nameEnd);
      }
      getHeredocs() {
        const args = this.getArguments();
        if (args.length === 0) {
          return [];
        }
        const heredocs = [];
        const range = this.getRange();
        if (range.start.line === range.end.line) {
          return this.createSingleLineHeredocs(args);
        }
        const heredocDefinitions = [];
        let heredocsProcessed = false;
        let escaping = false;
        let contentStart = -1;
        let contentEnd = -1;
        let lineStart = -1;
        let currentHeredoc = 0;
        const startOffset = this.document.offsetAt(args[0].getRange().start);
        const content = this.getRangeContent(vscode_languageserver_types_1.Range.create(args[0].getRange().start, this.getRange().end));
        contentLoop: for (let i = 0; i < content.length; i++) {
          switch (content.charAt(i)) {
            case this.escapeChar:
              escaping = true;
              for (let j = i + 1; j < content.length; j++) {
                switch (content.charAt(j)) {
                  case " ":
                  case "	":
                    break;
                  case "\r":
                    j++;
                  case "\n":
                    i = j;
                    continue contentLoop;
                  default:
                    i = j;
                    continue contentLoop;
                }
              }
              break;
            case "\r":
              break;
            case "\n":
              if (escaping) {
                break;
              }
              if (heredocsProcessed) {
                if (contentStart === -1) {
                  contentStart = i;
                }
                contentEnd = i;
                const arg = heredocDefinitions[currentHeredoc];
                const startRange = arg.getRange();
                const nameRange = this.getNameRange(startRange);
                const name = this.getName(nameRange);
                const delimiterRange = this.getDelimiterRange(arg, name, vscode_languageserver_types_1.Range.create(this.document.positionAt(startOffset + lineStart), this.document.positionAt(startOffset + i)));
                if (delimiterRange !== null) {
                  const contentRange = vscode_languageserver_types_1.Range.create(this.document.positionAt(startOffset + contentStart), this.document.positionAt(startOffset + lineStart - 1));
                  heredocs.push(new heredoc_1.Heredoc(startRange, name, nameRange, contentRange, delimiterRange));
                  contentStart = -1;
                  currentHeredoc++;
                }
                lineStart = -1;
              } else {
                const offsetLimit = startOffset + i;
                for (const arg of args) {
                  if (this.document.offsetAt(arg.getRange().start) < offsetLimit) {
                    if (arg.getValue().startsWith("<<")) {
                      heredocDefinitions.push(arg);
                    }
                  } else {
                    break;
                  }
                }
                heredocsProcessed = true;
                lineStart = -1;
                continue contentLoop;
              }
              break;
            case " ":
            case "	":
              if (escaping) {
                break;
              }
            case "#":
              if (escaping) {
                for (let j = i + 1; j < content.length; j++) {
                  switch (content.charAt(j)) {
                    case "\n":
                      i = j;
                      continue contentLoop;
                  }
                }
              }
            default:
              if (escaping) {
                escaping = false;
              }
              if (heredocsProcessed) {
                if (contentStart === -1) {
                  contentStart = i;
                }
                if (lineStart === -1) {
                  lineStart = i;
                }
              }
              break;
          }
        }
        if (heredocsProcessed) {
          const arg = heredocDefinitions[currentHeredoc];
          const startRange = arg.getRange();
          const nameRange = this.getNameRange(startRange);
          const name = this.getName(nameRange);
          let contentRange = null;
          const delimiterRange = this.getDelimiterRange(arg, name, vscode_languageserver_types_1.Range.create(this.document.positionAt(startOffset + lineStart), range.end));
          if (delimiterRange === null) {
            contentRange = vscode_languageserver_types_1.Range.create(this.document.positionAt(startOffset + contentStart), range.end);
          } else if (contentEnd !== -1) {
            contentRange = vscode_languageserver_types_1.Range.create(this.document.positionAt(startOffset + contentStart), this.document.positionAt(startOffset + contentEnd));
          }
          heredocs.push(new heredoc_1.Heredoc(startRange, name, nameRange, contentRange, delimiterRange));
          currentHeredoc++;
          for (let i = currentHeredoc; i < heredocDefinitions.length; i++) {
            const arg2 = heredocDefinitions[currentHeredoc];
            const startRange2 = arg2.getRange();
            const nameRange2 = this.getNameRange(startRange2);
            const name2 = this.getName(nameRange2);
            heredocs.push(new heredoc_1.Heredoc(startRange2, name2, nameRange2, null, null));
            currentHeredoc++;
          }
        } else {
          return this.createSingleLineHeredocs(args);
        }
        return heredocs;
      }
      getDelimiterRange(startArg, name, candidateRange) {
        const text = this.document.getText(candidateRange);
        if (startArg.getValue().startsWith("<<-")) {
          let index = 0;
          while (text.charAt(index) === "	") {
            index++;
          }
          if (text.substring(index) === name) {
            return vscode_languageserver_types_1.Range.create(vscode_languageserver_types_1.Position.create(candidateRange.start.line, index), candidateRange.end);
          }
          return null;
        }
        return text === name ? candidateRange : null;
      }
    };
    exports.Instruction = Instruction;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/flagOption.js
var require_flagOption = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/flagOption.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.FlagOption = void 0;
    var FlagOption = class {
      constructor(range, name, nameRange, value, valueRange) {
        this.range = range;
        this.name = name;
        this.nameRange = nameRange;
        this.value = value;
        this.valueRange = valueRange;
      }
      toString() {
        if (this.valueRange !== null) {
          return this.name + "=" + this.value;
        }
        return this.name;
      }
      getRange() {
        return this.range;
      }
      getName() {
        return this.name;
      }
      getNameRange() {
        return this.nameRange;
      }
      getValue() {
        return this.value;
      }
      getValueRange() {
        return this.valueRange;
      }
    };
    exports.FlagOption = FlagOption;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/flag.js
var require_flag = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/flag.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Flag = void 0;
    var vscode_languageserver_types_1 = (init_main(), __toCommonJS(main_exports));
    var flagOption_1 = require_flagOption();
    var Flag = class {
      constructor(document, range, name, nameRange, value, valueRange) {
        this.options = [];
        this.range = range;
        this.name = name;
        this.nameRange = nameRange;
        this.value = value;
        this.valueRange = valueRange;
        if (this.value !== null) {
          let offset = document.offsetAt(valueRange.start);
          let nameStart = -1;
          let valueStart = -1;
          let hasOptions = false;
          for (let i = 0; i < value.length; i++) {
            switch (value.charAt(i)) {
              case "=":
                hasOptions = true;
                if (valueStart === -1) {
                  valueStart = i + 1;
                  break;
                }
                break;
              case ",":
                this.options.push(this.createFlagOption(document, value, offset, nameStart, valueStart, i));
                nameStart = -1;
                valueStart = -1;
                break;
              default:
                if (nameStart === -1) {
                  nameStart = i;
                }
                break;
            }
          }
          if (hasOptions && nameStart !== -1) {
            this.options.push(this.createFlagOption(document, value, offset, nameStart, valueStart, value.length));
          }
        }
      }
      createFlagOption(document, content, documentOffset, nameStart, valueStart, valueEnd) {
        const optionRange = vscode_languageserver_types_1.Range.create(document.positionAt(documentOffset + nameStart), document.positionAt(documentOffset + valueEnd));
        if (valueStart === -1) {
          return new flagOption_1.FlagOption(optionRange, content.substring(nameStart, valueEnd), optionRange, null, null);
        }
        return new flagOption_1.FlagOption(optionRange, content.substring(nameStart, valueStart - 1), vscode_languageserver_types_1.Range.create(document.positionAt(documentOffset + nameStart), document.positionAt(documentOffset + valueStart - 1)), content.substring(valueStart, valueEnd), vscode_languageserver_types_1.Range.create(document.positionAt(documentOffset + valueStart), document.positionAt(documentOffset + valueEnd)));
      }
      toString() {
        if (this.valueRange) {
          return "--" + this.name + "=" + this.value;
        }
        return "--" + this.name;
      }
      /**
       * Returns the range that encompasses this entire flag. This includes the
       * -- prefix in the beginning to the last character of the flag's value (if
       * it has been defined).
       *
       * @return the entire range of this flag
       */
      getRange() {
        return this.range;
      }
      /**
       * Returns the name of this flag. The name does not include the -- prefix.
       * Thus, for HEALTHCHECK's --interval flag, interval is the flag's name and
       * not --interval.
       *
       * @return this flag's name
       */
      getName() {
        return this.name;
      }
      /**
       * Returns the range that encompasses the flag's name
       *
       * @return the range containing the flag's name
       */
      getNameRange() {
        return this.nameRange;
      }
      /**
       * Returns the value that has been set to this flag. May be null if the
       * flag is invalid and has no value set like a --start-period. If the flag
       * is instead a --start-period= with an equals sign then the flag's value
       * is the empty string.
       *
       * @return this flag's value if it has been defined, null otherwise
       */
      getValue() {
        return this.value;
      }
      /**
       * Returns the range that encompasses this flag's value. If no value has
       * been set then null will be returned.
       *
       * @return the range containing this flag's value, or null if the flag
       *         has no value defined
       */
      getValueRange() {
        return this.valueRange;
      }
      getOption(name) {
        for (const option of this.options) {
          if (option.getName() === name) {
            return option;
          }
        }
        return null;
      }
      getOptions() {
        return this.options;
      }
      hasOptions() {
        return this.options.length > 0;
      }
    };
    exports.Flag = Flag;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/modifiableInstruction.js
var require_modifiableInstruction = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/modifiableInstruction.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.ModifiableInstruction = void 0;
    var vscode_languageserver_types_1 = (init_main(), __toCommonJS(main_exports));
    var flag_1 = require_flag();
    var instruction_1 = require_instruction();
    var ModifiableInstruction = class extends instruction_1.Instruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
      getFlags() {
        if (!this.flags) {
          this.flags = [];
          for (let arg of this.getArguments()) {
            let value = arg.getValue();
            if (this.stopSearchingForFlags(value)) {
              return this.flags;
            } else if (value.indexOf("--") === 0) {
              let range = arg.getRange();
              let rawValue = this.document.getText().substring(this.document.offsetAt(range.start), this.document.offsetAt(range.end));
              let nameIndex = value.indexOf("=");
              let index = rawValue.indexOf("=");
              let firstMatch = false;
              let secondMatch = false;
              let startIndex = -1;
              nameSearchLoop: for (let i = 0; i < rawValue.length; i++) {
                switch (rawValue.charAt(i)) {
                  case "\\":
                  case " ":
                  case "	":
                  case "\r":
                  case "\n":
                    break;
                  case "-":
                    if (secondMatch) {
                      startIndex = i;
                      break nameSearchLoop;
                    } else if (firstMatch) {
                      secondMatch = true;
                    } else {
                      firstMatch = true;
                    }
                    break;
                  default:
                    startIndex = i;
                    break nameSearchLoop;
                }
              }
              let nameStart = this.document.positionAt(this.document.offsetAt(range.start) + startIndex);
              if (index === -1) {
                this.flags.push(new flag_1.Flag(this.document, range, value.substring(2), vscode_languageserver_types_1.Range.create(nameStart, range.end), null, null));
              } else if (index === value.length - 1) {
                let nameEnd = this.document.positionAt(this.document.offsetAt(range.start) + index);
                this.flags.push(new flag_1.Flag(this.document, range, value.substring(2, index), vscode_languageserver_types_1.Range.create(nameStart, nameEnd), "", vscode_languageserver_types_1.Range.create(range.end, range.end)));
              } else {
                let nameEnd = this.document.positionAt(this.document.offsetAt(range.start) + index);
                this.flags.push(new flag_1.Flag(this.document, range, value.substring(2, nameIndex), vscode_languageserver_types_1.Range.create(nameStart, nameEnd), value.substring(nameIndex + 1), vscode_languageserver_types_1.Range.create(this.document.positionAt(this.document.offsetAt(range.start) + index + 1), range.end)));
              }
            }
          }
        }
        return this.flags;
      }
      getArguments() {
        const args = super.getArguments();
        const flags = this.getFlags();
        if (flags.length === 0) {
          return args;
        }
        for (let i = 0; i < flags.length; i++) {
          args.shift();
        }
        return args;
      }
    };
    exports.ModifiableInstruction = ModifiableInstruction;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/jsonInstruction.js
var require_jsonInstruction = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/jsonInstruction.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.JSONInstruction = void 0;
    var vscode_languageserver_types_1 = (init_main(), __toCommonJS(main_exports));
    var argument_1 = require_argument();
    var jsonArgument_1 = require_jsonArgument();
    var modifiableInstruction_1 = require_modifiableInstruction();
    var JSONInstruction = class extends modifiableInstruction_1.ModifiableInstruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
        this.openingBracket = null;
        this.closingBracket = null;
        this.jsonStrings = [];
        const argsContent = this.getRawArgumentsContent();
        if (argsContent === null) {
          return;
        }
        const args = this.getArguments();
        if (args.length === 1 && args[0].getValue() === "[]") {
          let argRange = args[0].getRange();
          this.openingBracket = new argument_1.Argument("[", vscode_languageserver_types_1.Range.create(argRange.start.line, argRange.start.character, argRange.start.line, argRange.start.character + 1));
          this.closingBracket = new argument_1.Argument("]", vscode_languageserver_types_1.Range.create(argRange.start.line, argRange.start.character + 1, argRange.end.line, argRange.end.character));
          return;
        } else if (args.length === 2 && args[0].getValue() === "[" && args[1].getValue() === "]") {
          this.openingBracket = args[0];
          this.closingBracket = args[1];
          return;
        }
        const argsOffset = document.offsetAt(this.getArgumentsRange().start);
        let start = -1;
        let last = "";
        let quoted = false;
        let escapedArg = "";
        argsCheck: for (let i = 0; i < argsContent.length; i++) {
          let char = argsContent.charAt(i);
          switch (char) {
            case "[":
              if (last === "") {
                this.openingBracket = new argument_1.Argument("[", vscode_languageserver_types_1.Range.create(document.positionAt(argsOffset + i), document.positionAt(argsOffset + i + 1)));
                last = "[";
              } else if (quoted) {
                escapedArg = escapedArg + char;
              } else {
                break argsCheck;
              }
              break;
            case '"':
              if (last === "[" || last === ",") {
                start = i;
                quoted = true;
                last = '"';
                escapedArg = escapedArg + char;
                continue;
              } else if (last === '"') {
                if (quoted) {
                  escapedArg = escapedArg + char;
                  quoted = false;
                  this.jsonStrings.push(new jsonArgument_1.JSONArgument(escapedArg, vscode_languageserver_types_1.Range.create(document.positionAt(argsOffset + start), document.positionAt(argsOffset + i + 1)), vscode_languageserver_types_1.Range.create(document.positionAt(argsOffset + start + 1), document.positionAt(argsOffset + i))));
                  escapedArg = "";
                } else {
                  break argsCheck;
                }
              } else {
                break argsCheck;
              }
              break;
            case ",":
              if (quoted) {
                escapedArg = escapedArg + char;
              } else {
                if (last === '"') {
                  last = ",";
                } else {
                  break argsCheck;
                }
              }
              break;
            case "]":
              if (quoted) {
                escapedArg = escapedArg + char;
              } else if (last !== "") {
                this.closingBracket = new argument_1.Argument("]", vscode_languageserver_types_1.Range.create(document.positionAt(argsOffset + i), document.positionAt(argsOffset + i + 1)));
                break argsCheck;
              }
              break;
            case " ":
            case "	":
              break;
            case "\\":
              if (quoted) {
                switch (argsContent.charAt(i + 1)) {
                  case '"':
                  case "\\":
                    escapedArg = escapedArg + argsContent.charAt(i + 1);
                    i++;
                    continue;
                  case " ":
                  case "	":
                    escapeCheck: for (let j = i + 2; j < argsContent.length; j++) {
                      switch (argsContent.charAt(j)) {
                        case "\r":
                          j++;
                        case "\n":
                          i = j;
                          continue argsCheck;
                        case " ":
                        case "	":
                          break;
                        default:
                          break escapeCheck;
                      }
                    }
                    break;
                  case "\r":
                    i++;
                  default:
                    i++;
                    continue;
                }
              } else {
                escapeCheck: for (let j = i + 1; j < argsContent.length; j++) {
                  switch (argsContent.charAt(j)) {
                    case "\r":
                      j++;
                    case "\n":
                      i = j;
                      continue argsCheck;
                    case " ":
                    case "	":
                      break;
                    default:
                      break escapeCheck;
                  }
                }
              }
              break argsCheck;
            default:
              if (!quoted) {
                break argsCheck;
              }
              escapedArg = escapedArg + char;
              break;
          }
        }
      }
      stopSearchingForFlags(_value) {
        return true;
      }
      getOpeningBracket() {
        return this.openingBracket;
      }
      getJSONStrings() {
        return this.jsonStrings;
      }
      getClosingBracket() {
        return this.closingBracket;
      }
    };
    exports.JSONInstruction = JSONInstruction;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/add.js
var require_add = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/add.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Add = void 0;
    var jsonInstruction_1 = require_jsonInstruction();
    var Add = class extends jsonInstruction_1.JSONInstruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
      stopSearchingForFlags(argument2) {
        return argument2.indexOf("--") === -1;
      }
    };
    exports.Add = Add;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/property.js
var require_property = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/property.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Property = void 0;
    var vscode_languageserver_types_1 = (init_main(), __toCommonJS(main_exports));
    var util_1 = require_util();
    var Property = class _Property {
      constructor(document, escapeChar, arg, arg2) {
        this.assignmentOperatorRange = null;
        this.assignmentOperator = null;
        this.valueRange = null;
        this.value = null;
        this.document = document;
        this.escapeChar = escapeChar;
        this.nameRange = _Property.getNameRange(document, arg);
        let value = document.getText().substring(document.offsetAt(this.nameRange.start), document.offsetAt(this.nameRange.end));
        this.name = _Property.getValue(value, escapeChar);
        if (arg2) {
          this.valueRange = arg2.getRange();
          value = document.getText().substring(document.offsetAt(this.valueRange.start), document.offsetAt(this.valueRange.end));
          this.value = _Property.getValue(value, escapeChar);
          this.range = vscode_languageserver_types_1.Range.create(this.nameRange.start, this.valueRange.end);
        } else {
          let argRange = arg.getRange();
          if (this.nameRange.start.line === argRange.start.line && this.nameRange.start.character === argRange.start.character && this.nameRange.end.line === argRange.end.line && this.nameRange.end.character === argRange.end.character) {
          } else {
            this.valueRange = _Property.getValueRange(document, arg);
            value = document.getText().substring(document.offsetAt(this.valueRange.start), document.offsetAt(this.valueRange.end));
            this.value = _Property.getValue(value, escapeChar);
            this.assignmentOperatorRange = vscode_languageserver_types_1.Range.create(this.nameRange.end, this.valueRange.start);
            this.assignmentOperator = "=";
          }
          this.range = argRange;
        }
      }
      getRange() {
        return this.range;
      }
      getName() {
        return this.name;
      }
      getNameRange() {
        return this.nameRange;
      }
      getValue() {
        return this.value;
      }
      getValueRange() {
        return this.valueRange;
      }
      /**
       * Retrieves the operator used for delimiting between the name and
       * value of this property. This will either be the "=" character
       * or null if a character was not used or if this property has no
       * value defined.
       */
      getAssignmentOperator() {
        return this.assignmentOperator;
      }
      getAssignmentOperatorRange() {
        return this.assignmentOperatorRange;
      }
      /**
       * Returns the value of this property including any enclosing
       * single or double quotes and relevant escape characters.
       * Escaped newlines and its associated contiguous whitespace
       * characters however will not be returned as they are deemed to
       * be uninteresting to clients trying to return a Dockerfile.
       *
       * @return the unescaped value of this property or null if this
       *         property has no associated value
       */
      getUnescapedValue() {
        if (this.valueRange === null) {
          return null;
        }
        let escaped = false;
        let rawValue = "";
        let value = this.document.getText().substring(this.document.offsetAt(this.valueRange.start), this.document.offsetAt(this.valueRange.end));
        rawLoop: for (let i = 0; i < value.length; i++) {
          let char = value.charAt(i);
          switch (char) {
            case this.escapeChar:
              for (let j = i + 1; j < value.length; j++) {
                switch (value.charAt(j)) {
                  case "\r":
                    j++;
                  case "\n":
                    escaped = true;
                    i = j;
                    continue rawLoop;
                  case " ":
                  case "	":
                    break;
                  default:
                    rawValue = rawValue + char;
                    continue rawLoop;
                }
              }
              rawValue = rawValue + char;
              break;
            case "\r":
            case "\n":
              break;
            case " ":
            case "	":
              if (!escaped) {
                rawValue = rawValue + char;
              }
              break;
            case "#":
              if (escaped) {
                for (let j = i + 1; j < value.length; j++) {
                  switch (value.charAt(j)) {
                    case "\r":
                      j++;
                    case "\n":
                      i = j;
                      continue rawLoop;
                  }
                }
              } else {
                rawValue = rawValue + char;
              }
              break;
            default:
              rawValue = rawValue + char;
              escaped = false;
              break;
          }
        }
        return rawValue;
      }
      static getNameRange(document, arg) {
        let value = arg.getValue();
        let index = value.indexOf("=");
        if (index !== -1) {
          let initial = value.charAt(0);
          let before = value.charAt(index - 1);
          if (initial === '"' && before === '"' || initial === "'" && before === "'" || initial !== '"' && initial !== "'") {
            return vscode_languageserver_types_1.Range.create(arg.getRange().start, document.positionAt(document.offsetAt(arg.getRange().start) + index));
          }
        }
        return arg.getRange();
      }
      static getValueRange(document, arg) {
        return vscode_languageserver_types_1.Range.create(document.positionAt(document.offsetAt(arg.getRange().start) + arg.getValue().indexOf("=") + 1), document.positionAt(document.offsetAt(arg.getRange().end)));
      }
      /**
       * Returns the actual value of this key-value pair. The value will
       * have its escape characters removed if applicable. If the value
       * spans multiple lines and there are comments nested within the
       * lines, they too will be removed.
       *
       * @return the value that this key-value pair will actually be, may
       *         be null if no value is defined, may be the empty string
       *         if the value only consists of whitespace
       */
      static getValue(value, escapeChar) {
        let escaped = false;
        const skip = util_1.Util.findLeadingNonWhitespace(value, escapeChar);
        if (skip !== 0 && value.charAt(skip) === "#") {
          escaped = true;
        }
        value = value.substring(skip);
        let first2 = value.charAt(0);
        let last = value.charAt(value.length - 1);
        let literal = first2 === "'" || first2 === '"';
        let inSingle = first2 === "'" && last === "'";
        let inDouble = false;
        if (first2 === '"') {
          for (let i = 1; i < value.length; i++) {
            if (value.charAt(i) === escapeChar) {
              i++;
            } else if (value.charAt(i) === '"' && i === value.length - 1) {
              inDouble = true;
            }
          }
        }
        if (inSingle || inDouble) {
          value = value.substring(1, value.length - 1);
        }
        let commentCheck = -1;
        let escapedValue = "";
        let start = 0;
        parseValue: for (let i = 0; i < value.length; i++) {
          let char = value.charAt(i);
          switch (char) {
            case escapeChar:
              if (i + 1 === value.length) {
                escapedValue = escapedValue + escapeChar;
                break parseValue;
              }
              char = value.charAt(i + 1);
              if (char === " " || char === "	") {
                whitespaceCheck: for (let j = i + 2; j < value.length; j++) {
                  let char2 = value.charAt(j);
                  switch (char2) {
                    case " ":
                    case "	":
                      break;
                    case "\r":
                      j++;
                    case "\n":
                      escaped = true;
                      i = j;
                      continue parseValue;
                    default:
                      if (!inDouble && !inSingle && !literal) {
                        if (char2 === escapeChar) {
                          escapedValue = escapedValue + char;
                          i = i + 1;
                        } else {
                          escapedValue = escapedValue + char + char2;
                          i = j;
                        }
                        continue parseValue;
                      }
                      break whitespaceCheck;
                  }
                }
              }
              if (inDouble) {
                if (char === "\r") {
                  escaped = true;
                  i = i + 2;
                } else if (char === "\n") {
                  escaped = true;
                  i++;
                } else if (char !== '"') {
                  if (char === escapeChar) {
                    i++;
                  }
                  escapedValue = escapedValue + escapeChar;
                }
                continue parseValue;
              } else if (inSingle || literal) {
                if (char === "\r") {
                  escaped = true;
                  i = i + 2;
                } else if (char === "\n") {
                  escaped = true;
                  i++;
                } else {
                  escapedValue = escapedValue + escapeChar;
                }
                continue parseValue;
              } else if (char === escapeChar) {
                escapedValue = escapedValue + escapeChar;
                i++;
              } else if (char === "\r") {
                escaped = true;
                i = i + 2;
              } else if (char === "\n") {
                escaped = true;
                i++;
                start = i;
              } else {
                escapedValue = escapedValue + char;
                i++;
              }
              break;
            case " ":
            case "	":
              if (escaped && commentCheck === -1) {
                commentCheck = i;
              }
              escapedValue = escapedValue + char;
              break;
            case "\r":
              i++;
            case "\n":
              if (escaped && commentCheck !== -1) {
                escapedValue = escapedValue.substring(0, escapedValue.length - (i - commentCheck - 1));
                commentCheck = -1;
              }
              break;
            case "#":
              if (escaped) {
                if (commentCheck !== -1) {
                  escapedValue = escapedValue.substring(0, escapedValue.length - (i - commentCheck));
                  commentCheck = -1;
                }
                newlineCheck: for (let j = i + 1; j < value.length; j++) {
                  switch (value.charAt(j)) {
                    case "\r":
                      j++;
                    case "\n":
                      i = j;
                      break newlineCheck;
                  }
                }
                continue parseValue;
              }
            default:
              if (escaped) {
                escaped = false;
                commentCheck = -1;
              }
              escapedValue = escapedValue + char;
              break;
          }
        }
        return escapedValue;
      }
    };
    exports.Property = Property;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/propertyInstruction.js
var require_propertyInstruction = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/propertyInstruction.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.PropertyInstruction = void 0;
    var vscode_languageserver_types_1 = (init_main(), __toCommonJS(main_exports));
    var instruction_1 = require_instruction();
    var property_1 = require_property();
    var argument_1 = require_argument();
    var util_1 = require_util();
    var PropertyInstruction = class extends instruction_1.Instruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
        this.properties = void 0;
      }
      getProperties() {
        if (this.properties === void 0) {
          let args = this.getPropertyArguments();
          if (args.length === 0) {
            this.properties = [];
          } else if (args.length === 1) {
            this.properties = [new property_1.Property(this.document, this.escapeChar, args[0])];
          } else if (args.length === 2) {
            if (args[0].getValue().indexOf("=") === -1) {
              this.properties = [new property_1.Property(this.document, this.escapeChar, args[0], args[1])];
            } else {
              this.properties = [
                new property_1.Property(this.document, this.escapeChar, args[0]),
                new property_1.Property(this.document, this.escapeChar, args[1])
              ];
            }
          } else if (args[0].getValue().indexOf("=") === -1) {
            let text = this.document.getText();
            let start = args[1].getRange().start;
            let end = args[args.length - 1].getRange().end;
            text = text.substring(this.document.offsetAt(start), this.document.offsetAt(end));
            this.properties = [new property_1.Property(this.document, this.escapeChar, args[0], new argument_1.Argument(text, vscode_languageserver_types_1.Range.create(args[1].getRange().start, args[args.length - 1].getRange().end)))];
          } else {
            this.properties = [];
            for (let i = 0; i < args.length; i++) {
              this.properties.push(new property_1.Property(this.document, this.escapeChar, args[i]));
            }
          }
        }
        return this.properties;
      }
      /**
       * Goes from the back of the string and returns the first
       * non-whitespace character that is found. If an escape character
       * is found with newline characters, the escape character will
       * not be considered a non-whitespace character and its index in
       * the string will not be returned.
       *
       * @param content the string to search through
       * @return the index in the string for the first non-whitespace
       *         character when searching from the end of the string
       */
      findTrailingNonWhitespace(content) {
        let index = content.length;
        whitespaceCheck: for (let i = content.length - 1; i >= 0; i--) {
          switch (content.charAt(i)) {
            case " ":
            case "	":
              continue;
            case "\n":
              if (content.charAt(i - 1) === "\r") {
                i = i - 1;
              }
            case "\r":
              newlineCheck: for (let j = i - 1; j >= 0; j--) {
                switch (content.charAt(j)) {
                  case " ":
                  case "	":
                  case "\r":
                  case "\n":
                  case this.escapeChar:
                    continue;
                  default:
                    index = j;
                    break newlineCheck;
                }
              }
              break whitespaceCheck;
            default:
              index = i;
              break whitespaceCheck;
          }
        }
        return index;
      }
      getPropertyArguments() {
        const args = [];
        let range = this.getInstructionRange();
        let instructionNameEndOffset = this.document.offsetAt(range.end);
        let extra = instructionNameEndOffset - this.document.offsetAt(range.start);
        let content = this.getTextContent();
        let fullArgs = content.substring(extra);
        let start = util_1.Util.findLeadingNonWhitespace(fullArgs, this.escapeChar);
        if (start === -1) {
          return [];
        }
        const startPosition = this.document.positionAt(instructionNameEndOffset + start);
        let escaped = range.start.line !== startPosition.line;
        let endingEscape = false;
        let mark = -1;
        let end = this.findTrailingNonWhitespace(fullArgs);
        content = fullArgs.substring(start, end + 1);
        let argStart = escaped ? -1 : 0;
        let spaced = false;
        argumentLoop: for (let i = 0; i < content.length; i++) {
          let char = content.charAt(i);
          switch (char) {
            case this.escapeChar:
              if (i + 1 === content.length) {
                endingEscape = true;
                break argumentLoop;
              }
              if (!escaped) {
                mark = i;
              }
              switch (content.charAt(i + 1)) {
                case " ":
                case "	":
                  if (!util_1.Util.isWhitespace(content.charAt(i + 2))) {
                    i = i + 1;
                    continue argumentLoop;
                  }
                  whitespaceCheck: for (let j = i + 2; j < content.length; j++) {
                    switch (content.charAt(j)) {
                      case "\r":
                        j++;
                      case "\n":
                        escaped = true;
                        i = j;
                        continue argumentLoop;
                      case " ":
                      case "	":
                        break;
                      default:
                        args.push(new argument_1.Argument(content.substring(argStart, i), vscode_languageserver_types_1.Range.create(this.document.positionAt(instructionNameEndOffset + start + argStart), this.document.positionAt(instructionNameEndOffset + start + i + 2))));
                        argStart = j;
                        break whitespaceCheck;
                    }
                  }
                  i = argStart - 1;
                  continue argumentLoop;
                case "\r":
                  i++;
                case "\n":
                  escaped = true;
                  i = i + 1;
                  continue argumentLoop;
                case this.escapeChar:
                  if (argStart === -1) {
                    argStart = i;
                  }
                  i = i + 1;
                  continue argumentLoop;
                default:
                  if (argStart === -1) {
                    argStart = i;
                  }
                  continue argumentLoop;
              }
            case "'":
            case '"':
              if (spaced) {
                this.createSpacedArgument(argStart, args, content, mark, instructionNameEndOffset, start);
                argStart = i;
                spaced = false;
              }
              if (argStart === -1) {
                argStart = i;
              }
              for (let j = i + 1; j < content.length; j++) {
                switch (content.charAt(j)) {
                  case char:
                    if (content.charAt(j + 1) !== " " && content.charAt(j + 1) !== "") {
                      i = j;
                      continue argumentLoop;
                    }
                    args.push(new argument_1.Argument(content.substring(argStart, j + 1), vscode_languageserver_types_1.Range.create(this.document.positionAt(instructionNameEndOffset + start + argStart), this.document.positionAt(instructionNameEndOffset + start + j + 1))));
                    i = j;
                    argStart = -1;
                    continue argumentLoop;
                  case this.escapeChar:
                    j++;
                    break;
                }
              }
              break argumentLoop;
            case " ":
            case "	":
              if (escaped) {
                if (argStart !== -1) {
                  spaced = true;
                }
              } else if (argStart !== -1) {
                args.push(new argument_1.Argument(content.substring(argStart, i), vscode_languageserver_types_1.Range.create(this.document.positionAt(instructionNameEndOffset + start + argStart), this.document.positionAt(instructionNameEndOffset + start + i))));
                argStart = -1;
              }
              break;
            case "\r":
              i++;
            case "\n":
              spaced = false;
              break;
            case "#":
              if (escaped) {
                for (let j = i + 1; j < content.length; j++) {
                  switch (content.charAt(j)) {
                    case "\r":
                      j++;
                    case "\n":
                      i = j;
                      spaced = false;
                      continue argumentLoop;
                  }
                }
                if (argStart !== -1) {
                  let value = content.substring(argStart, mark);
                  args.push(new argument_1.Argument(value, vscode_languageserver_types_1.Range.create(this.document.positionAt(instructionNameEndOffset + start + argStart), this.document.positionAt(instructionNameEndOffset + start + mark))));
                  argStart = -1;
                }
                break argumentLoop;
              } else if (argStart === -1) {
                argStart = i;
              }
              break;
            default:
              if (spaced) {
                this.createSpacedArgument(argStart, args, content, mark, instructionNameEndOffset, start);
                argStart = i;
                spaced = false;
              }
              escaped = false;
              if (argStart === -1) {
                argStart = i;
              }
              if (char === "$" && content.charAt(i + 1) === "{") {
                let singleQuotes = false;
                let doubleQuotes = false;
                let escaped2 = false;
                for (let j = i + 1; j < content.length; j++) {
                  switch (content.charAt(j)) {
                    case this.escapeChar:
                      escaped2 = true;
                      break;
                    case "\r":
                    case "\n":
                      break;
                    case "'":
                      singleQuotes = !singleQuotes;
                      escaped2 = false;
                      break;
                    case '"':
                      doubleQuotes = !doubleQuotes;
                      escaped2 = false;
                      break;
                    case " ":
                    case "	":
                      if (escaped2 || singleQuotes || doubleQuotes) {
                        break;
                      }
                      i = j - 1;
                      continue argumentLoop;
                    case "}":
                      i = j;
                      continue argumentLoop;
                    default:
                      escaped2 = false;
                      break;
                  }
                }
                break argumentLoop;
              }
              break;
          }
        }
        if (argStart !== -1 && argStart !== content.length) {
          let end2 = endingEscape ? content.length - 1 : content.length;
          let value = content.substring(argStart, end2);
          args.push(new argument_1.Argument(value, vscode_languageserver_types_1.Range.create(this.document.positionAt(instructionNameEndOffset + start + argStart), this.document.positionAt(instructionNameEndOffset + start + end2))));
        }
        return args;
      }
      createSpacedArgument(argStart, args, content, mark, instructionNameEndOffset, start) {
        if (argStart !== -1) {
          args.push(new argument_1.Argument(content.substring(argStart, mark), vscode_languageserver_types_1.Range.create(this.document.positionAt(instructionNameEndOffset + start + argStart), this.document.positionAt(instructionNameEndOffset + start + mark))));
        }
      }
    };
    exports.PropertyInstruction = PropertyInstruction;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/arg.js
var require_arg = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/arg.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Arg = void 0;
    var property_1 = require_property();
    var propertyInstruction_1 = require_propertyInstruction();
    var Arg = class extends propertyInstruction_1.PropertyInstruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
        this.property = null;
        const args = this.getPropertyArguments();
        if (args.length === 1) {
          this.property = new property_1.Property(this.document, this.escapeChar, args[0]);
        } else {
          this.property = null;
        }
      }
      /**
       * Returns the variable defined by this ARG. This may be null if
       * this ARG instruction is malformed and has no variable
       * declaration.
       */
      getProperty() {
        return this.property;
      }
    };
    exports.Arg = Arg;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/cmd.js
var require_cmd = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/cmd.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Cmd = void 0;
    var jsonInstruction_1 = require_jsonInstruction();
    var Cmd = class extends jsonInstruction_1.JSONInstruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
    };
    exports.Cmd = Cmd;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/copy.js
var require_copy = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/copy.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Copy = void 0;
    var jsonInstruction_1 = require_jsonInstruction();
    var Copy = class extends jsonInstruction_1.JSONInstruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
      stopSearchingForFlags(argument2) {
        return argument2.indexOf("--") === -1;
      }
      getFromFlag() {
        let flags = super.getFlags();
        return flags.length === 1 && flags[0].getName() === "from" ? flags[0] : null;
      }
      /**
       * Returns there here-documents that are defined in this RUN
       * instruction.
       *
       * This API is experimental and subject to change.
       */
      getHeredocs() {
        return super.getHeredocs();
      }
    };
    exports.Copy = Copy;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/env.js
var require_env = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/env.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Env = void 0;
    var propertyInstruction_1 = require_propertyInstruction();
    var Env = class extends propertyInstruction_1.PropertyInstruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
      getProperties() {
        return super.getProperties();
      }
    };
    exports.Env = Env;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/entrypoint.js
var require_entrypoint = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/entrypoint.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Entrypoint = void 0;
    var jsonInstruction_1 = require_jsonInstruction();
    var Entrypoint = class extends jsonInstruction_1.JSONInstruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
    };
    exports.Entrypoint = Entrypoint;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/from.js
var require_from = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/from.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.From = void 0;
    var vscode_languageserver_types_1 = (init_main(), __toCommonJS(main_exports));
    var modifiableInstruction_1 = require_modifiableInstruction();
    var From = class extends modifiableInstruction_1.ModifiableInstruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
      stopSearchingForFlags(argument2) {
        return argument2.indexOf("--") === -1;
      }
      getImage() {
        const args = this.getArguments();
        return args.length > 0 ? args[0].getValue() : null;
      }
      /**
       * Returns the name of the image that will be used as the base image.
       *
       * @return the base image's name, or null if unspecified
       */
      getImageName() {
        const imageName = this.getRangeContent(this.getImageNameRange());
        if (imageName === null) {
          return null;
        }
        let commented = false;
        let escaped = false;
        let name = "";
        for (let i = 0; i < imageName.length; i++) {
          const ch = imageName.charAt(i);
          switch (ch) {
            case this.escapeChar:
              escaped = true;
              break;
            case "\r":
              continue;
            case "\n":
              commented = false;
              break;
            case " ":
            case "	":
              break;
            case "#":
              if (escaped) {
                commented = true;
              } else {
                name = name + ch;
                escaped = false;
              }
              break;
            default:
              if (!commented) {
                name = name + ch;
                escaped = false;
              }
              break;
          }
        }
        return name;
      }
      /**
       * Returns the range that covers the name of the image used by
       * this instruction.
       *
       * @return the range of the name of this instruction's argument,
       *         or null if no image has been specified
       */
      getImageNameRange() {
        let range = this.getImageRange();
        if (range) {
          let registryRange = this.getRegistryRange();
          if (registryRange) {
            range.start = this.document.positionAt(this.document.offsetAt(registryRange.end) + 1);
          }
          let tagRange = this.getImageTagRange();
          let digestRange = this.getImageDigestRange();
          if (tagRange === null) {
            if (digestRange !== null) {
              range.end = this.document.positionAt(this.document.offsetAt(digestRange.start) - 1);
            }
          } else {
            range.end = this.document.positionAt(this.document.offsetAt(tagRange.start) - 1);
          }
          return range;
        }
        return null;
      }
      /**
       * Returns the range that covers the image argument of this
       * instruction. This includes the tag or digest of the image if
       * it has been specified by the instruction.
       *
       * @return the range of the image argument, or null if no image
       *         has been specified
       */
      getImageRange() {
        let args = this.getArguments();
        return args.length !== 0 ? args[0].getRange() : null;
      }
      getImageTag() {
        return this.getRangeContent(this.getImageTagRange());
      }
      /**
       * Returns the range in the document that the tag of the base
       * image encompasses.
       *
       * @return the base image's tag's range in the document, or null
       *         if no tag has been specified
       */
      getImageTagRange() {
        const range = this.getImageRange();
        if (range) {
          const rangeStartOffset = this.document.offsetAt(range.start);
          const content = this.getRangeContent(range);
          const atIndex = this.indexOf(rangeStartOffset, content, "@");
          const slashIndex = content.indexOf("/");
          if (atIndex === -1) {
            const colonIndex = this.lastIndexOf(rangeStartOffset, content, ":");
            if (colonIndex > slashIndex) {
              return vscode_languageserver_types_1.Range.create(this.document.positionAt(rangeStartOffset + colonIndex + 1), range.end);
            }
          }
          const subcontent = content.substring(0, atIndex);
          const subcolonIndex = subcontent.indexOf(":");
          if (subcolonIndex === -1) {
            return null;
          }
          if (slashIndex === -1) {
            return vscode_languageserver_types_1.Range.create(this.document.positionAt(rangeStartOffset + subcolonIndex + 1), this.document.positionAt(rangeStartOffset + atIndex));
          }
          if (subcolonIndex < slashIndex) {
            return null;
          }
          return vscode_languageserver_types_1.Range.create(this.document.positionAt(rangeStartOffset + subcolonIndex + 1), this.document.positionAt(rangeStartOffset + subcontent.length));
        }
        return null;
      }
      getImageDigest() {
        return this.getRangeContent(this.getImageDigestRange());
      }
      /**
       * Returns the range in the document that the digest of the base
       * image encompasses.
       *
       * @return the base image's digest's range in the document, or null
       *         if no digest has been specified
       */
      getImageDigestRange() {
        let range = this.getImageRange();
        if (range) {
          let content = this.getRangeContent(range);
          let index = this.lastIndexOf(this.document.offsetAt(range.start), content, "@");
          if (index !== -1) {
            return vscode_languageserver_types_1.Range.create(range.start.line, range.start.character + index + 1, range.end.line, range.end.character);
          }
        }
        return null;
      }
      indexOf(documentOffset, content, searchString) {
        let index = content.indexOf(searchString);
        const variables = this.getVariables();
        for (let i = 0; i < variables.length; i++) {
          const position = documentOffset + index;
          const variableRange = variables[i].getRange();
          if (this.document.offsetAt(variableRange.start) < position && position < this.document.offsetAt(variableRange.end)) {
            const offset = this.document.offsetAt(variableRange.end) - documentOffset;
            const substring = content.substring(offset);
            const subIndex = substring.indexOf(searchString);
            if (subIndex === -1) {
              return -1;
            }
            index = subIndex + offset;
            i = -1;
            continue;
          }
        }
        return index;
      }
      lastIndexOf(documentOffset, content, searchString) {
        let index = content.lastIndexOf(searchString);
        const variables = this.getVariables();
        for (let i = 0; i < variables.length; i++) {
          const position = documentOffset + index;
          const variableRange = variables[i].getRange();
          if (this.document.offsetAt(variableRange.start) < position && position < this.document.offsetAt(variableRange.end)) {
            index = content.substring(0, index).lastIndexOf(searchString);
            if (index === -1) {
              return -1;
            }
            i = -1;
            continue;
          }
        }
        return index;
      }
      getRegistry() {
        return this.getRangeContent(this.getRegistryRange());
      }
      getRegistryRange() {
        const range = this.getImageRange();
        if (range) {
          const tagRange = this.getImageTagRange();
          const digestRange = this.getImageDigestRange();
          if (tagRange === null) {
            if (digestRange !== null) {
              range.end = this.document.positionAt(this.document.offsetAt(digestRange.start) - 1);
            }
          } else {
            range.end = this.document.positionAt(this.document.offsetAt(tagRange.start) - 1);
          }
          const content = this.getRangeContent(range);
          const rangeStart = this.document.offsetAt(range.start);
          const startingSlashIndex = this.indexOf(rangeStart, content, "/");
          if (startingSlashIndex === -1) {
            return null;
          }
          const portIndex = this.indexOf(rangeStart, content, ":");
          const dotIndex = this.indexOf(rangeStart, content, ".");
          if (portIndex !== -1 || dotIndex !== -1) {
            return vscode_languageserver_types_1.Range.create(range.start, this.document.positionAt(rangeStart + startingSlashIndex));
          }
          const registry = content.substring(0, startingSlashIndex);
          if (registry === "localhost") {
            return vscode_languageserver_types_1.Range.create(range.start, this.document.positionAt(rangeStart + startingSlashIndex));
          }
        }
        return null;
      }
      getBuildStage() {
        let range = this.getBuildStageRange();
        return range === null ? null : this.getRangeContent(range);
      }
      getBuildStageRange() {
        let args = this.getArguments();
        if (args.length > 2 && args[1].getValue().toUpperCase() === "AS") {
          return args[2].getRange();
        }
        return null;
      }
      getPlatformFlag() {
        let flags = super.getFlags();
        return flags.length === 1 && flags[0].getName() === "platform" ? flags[0] : null;
      }
    };
    exports.From = From;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/healthcheck.js
var require_healthcheck = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/healthcheck.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Healthcheck = void 0;
    var modifiableInstruction_1 = require_modifiableInstruction();
    var Healthcheck = class extends modifiableInstruction_1.ModifiableInstruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
      stopSearchingForFlags(argument2) {
        argument2 = argument2.toUpperCase();
        return argument2 === "CMD" || argument2 === "NONE";
      }
      getSubcommand() {
        let args = this.getArguments();
        return args.length !== 0 ? args[0] : null;
      }
    };
    exports.Healthcheck = Healthcheck;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/label.js
var require_label = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/label.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Label = void 0;
    var propertyInstruction_1 = require_propertyInstruction();
    var util_1 = require_util();
    var Label = class extends propertyInstruction_1.PropertyInstruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
      getVariables() {
        const variables = super.getVariables();
        const properties = this.getProperties();
        for (const property of properties) {
          const value = property.getUnescapedValue();
          if (value !== null && value.length > 2 && value.charAt(0) === "'" && value.charAt(value.length - 1) === "'") {
            const range = property.getValueRange();
            for (let i = 0; i < variables.length; i++) {
              if (util_1.Util.isInsideRange(variables[i].getRange().start, range)) {
                variables.splice(i, 1);
                i--;
              }
            }
          }
        }
        return variables;
      }
      getProperties() {
        return super.getProperties();
      }
    };
    exports.Label = Label;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/onbuild.js
var require_onbuild = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/onbuild.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Onbuild = void 0;
    var vscode_languageserver_types_1 = (init_main(), __toCommonJS(main_exports));
    var parser_1 = require_parser2();
    var instruction_1 = require_instruction();
    var Onbuild = class extends instruction_1.Instruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
      getTrigger() {
        let trigger = this.getTriggerWord();
        return trigger === null ? null : trigger.toUpperCase();
      }
      getTriggerWord() {
        return this.getRangeContent(this.getTriggerRange());
      }
      getTriggerRange() {
        let args = this.getArguments();
        return args.length > 0 ? args[0].getRange() : null;
      }
      getTriggerInstruction() {
        let triggerRange = this.getTriggerRange();
        if (triggerRange === null) {
          return null;
        }
        let args = this.getArguments();
        return parser_1.Parser.createInstruction(this.document, this.dockerfile, this.escapeChar, vscode_languageserver_types_1.Range.create(args[0].getRange().start, this.getRange().end), this.getTriggerWord(), triggerRange);
      }
    };
    exports.Onbuild = Onbuild;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/run.js
var require_run = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/run.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Run = void 0;
    var jsonInstruction_1 = require_jsonInstruction();
    var Run = class extends jsonInstruction_1.JSONInstruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
      stopSearchingForFlags(argument2) {
        return argument2.indexOf("--") === -1;
      }
      /**
       * Returns there here-documents that are defined in this RUN
       * instruction.
       *
       * This API is experimental and subject to change.
       */
      getHeredocs() {
        return super.getHeredocs();
      }
    };
    exports.Run = Run;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/shell.js
var require_shell = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/shell.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Shell = void 0;
    var jsonInstruction_1 = require_jsonInstruction();
    var Shell = class extends jsonInstruction_1.JSONInstruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
    };
    exports.Shell = Shell;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/stopsignal.js
var require_stopsignal = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/stopsignal.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Stopsignal = void 0;
    var instruction_1 = require_instruction();
    var Stopsignal = class extends instruction_1.Instruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
    };
    exports.Stopsignal = Stopsignal;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/workdir.js
var require_workdir = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/workdir.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Workdir = void 0;
    var instruction_1 = require_instruction();
    var Workdir = class extends instruction_1.Instruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
      /**
       * Returns the path that has been defined. Note that this path may
       * be absolute or relative depending on what was written in the
       * instruction.
       *
       * @return the working directory's path, or null if this
       *         instruction has no arguments
       */
      getPath() {
        return this.getArgumentsContent();
      }
      /**
       * Returns the absolute path that this instruction resolves to. The
       * function will inspect prior WORKDIR instructions in the current
       * image or another build stage in the Dockerfile to try to
       * determine this.
       *
       * @return the absolute path of the working directory, or null if
       *         this instruction has no arguments, or undefined if it
       *         cannot be determined because only relative paths could be
       *         found
       */
      getAbsolutePath() {
        const path = this.getPath();
        if (path === null || path.startsWith("/")) {
          return path;
        }
        const startLine = this.getRange().start.line;
        const hierarchy = this.dockerfile.getStageHierarchy(startLine);
        for (let i = hierarchy.length - 1; i >= 0; i--) {
          const workdirs = hierarchy[i].getWORKDIRs();
          for (let j = workdirs.length - 1; j >= 0; j--) {
            if (workdirs[j].getRange().start.line < startLine) {
              const parent = workdirs[j].getAbsolutePath();
              if (parent === void 0 || parent === null) {
                return void 0;
              }
              return parent.endsWith("/") ? parent + path : parent + "/" + path;
            }
          }
        }
        return void 0;
      }
    };
    exports.Workdir = Workdir;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/user.js
var require_user = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/user.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.User = void 0;
    var instruction_1 = require_instruction();
    var User = class extends instruction_1.Instruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
    };
    exports.User = User;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/instructions/volume.js
var require_volume = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/instructions/volume.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Volume = void 0;
    var jsonInstruction_1 = require_jsonInstruction();
    var Volume = class extends jsonInstruction_1.JSONInstruction {
      constructor(document, range, dockerfile, escapeChar, instruction, instructionRange) {
        super(document, range, dockerfile, escapeChar, instruction, instructionRange);
      }
    };
    exports.Volume = Volume;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/imageTemplate.js
var require_imageTemplate = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/imageTemplate.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.ImageTemplate = void 0;
    var vscode_languageserver_types_1 = (init_main(), __toCommonJS(main_exports));
    var arg_1 = require_arg();
    var cmd_1 = require_cmd();
    var copy_1 = require_copy();
    var env_1 = require_env();
    var entrypoint_1 = require_entrypoint();
    var from_1 = require_from();
    var healthcheck_1 = require_healthcheck();
    var onbuild_1 = require_onbuild();
    var util_1 = require_util();
    var workdir_1 = require_workdir();
    var ImageTemplate = class {
      constructor() {
        this.comments = [];
        this.instructions = [];
      }
      addComment(comment) {
        this.comments.push(comment);
      }
      getComments() {
        return this.comments;
      }
      addInstruction(instruction) {
        this.instructions.push(instruction);
      }
      getInstructions() {
        return this.instructions;
      }
      getInstructionAt(line) {
        for (let instruction of this.instructions) {
          if (util_1.Util.isInsideRange(vscode_languageserver_types_1.Position.create(line, 0), instruction.getRange())) {
            return instruction;
          }
        }
        return null;
      }
      /**
       * Gets all the ARG instructions that are defined in this image.
       */
      getARGs() {
        let args = [];
        for (let instruction of this.instructions) {
          if (instruction instanceof arg_1.Arg) {
            args.push(instruction);
          }
        }
        return args;
      }
      /**
       * Gets all the CMD instructions that are defined in this image.
       */
      getCMDs() {
        let cmds = [];
        for (let instruction of this.instructions) {
          if (instruction instanceof cmd_1.Cmd) {
            cmds.push(instruction);
          }
        }
        return cmds;
      }
      /**
       * Gets all the COPY instructions that are defined in this image.
       */
      getCOPYs() {
        let copies = [];
        for (let instruction of this.instructions) {
          if (instruction instanceof copy_1.Copy) {
            copies.push(instruction);
          }
        }
        return copies;
      }
      /**
       * Gets all the ENTRYPOINT instructions that are defined in this image.
       */
      getENTRYPOINTs() {
        let froms = [];
        for (let instruction of this.instructions) {
          if (instruction instanceof entrypoint_1.Entrypoint) {
            froms.push(instruction);
          }
        }
        return froms;
      }
      /**
       * Gets all the ENV instructions that are defined in this image.
       */
      getENVs() {
        let args = [];
        for (let instruction of this.instructions) {
          if (instruction instanceof env_1.Env) {
            args.push(instruction);
          }
        }
        return args;
      }
      getFROM() {
        for (const instruction of this.instructions) {
          if (instruction instanceof from_1.From) {
            return instruction;
          }
        }
        return null;
      }
      /**
       * Gets all the FROM instructions that are defined in this image.
       */
      getFROMs() {
        let froms = [];
        for (let instruction of this.instructions) {
          if (instruction instanceof from_1.From) {
            froms.push(instruction);
          }
        }
        return froms;
      }
      /**
       * Gets all the HEALTHCHECK instructions that are defined in this image.
       */
      getHEALTHCHECKs() {
        let froms = [];
        for (let instruction of this.instructions) {
          if (instruction instanceof healthcheck_1.Healthcheck) {
            froms.push(instruction);
          }
        }
        return froms;
      }
      getWORKDIRs() {
        const workdirs = [];
        for (const instruction of this.instructions) {
          if (instruction instanceof workdir_1.Workdir) {
            workdirs.push(instruction);
          }
        }
        return workdirs;
      }
      getOnbuildTriggers() {
        let triggers = [];
        for (let instruction of this.instructions) {
          if (instruction instanceof onbuild_1.Onbuild) {
            let trigger = instruction.getTriggerInstruction();
            if (trigger) {
              triggers.push(trigger);
            }
          }
        }
        return triggers;
      }
      getAvailableVariables(currentLine) {
        const variables = [];
        for (const arg of this.getARGs()) {
          if (arg.isBefore(currentLine)) {
            const property = arg.getProperty();
            if (property) {
              const variable = property.getName();
              if (variables.indexOf(variable) === -1) {
                variables.push(variable);
              }
            }
          }
        }
        for (const env of this.getENVs()) {
          if (env.isBefore(currentLine)) {
            for (const property of env.getProperties()) {
              const variable = property.getName();
              if (variables.indexOf(variable) === -1) {
                variables.push(variable);
              }
            }
          }
        }
        return variables;
      }
      /**
       * Resolves a variable with the given name at the specified line
       * to its value. If null is returned, then the variable has been
       * defined but no value was given. If undefined is returned, then
       * a variable with the given name has not been defined yet as of
       * the given line.
       *
       * @param variable the name of the variable to resolve
       * @param line the line number that the variable is on, zero-based
       * @return the value of the variable as defined by an ARG or ENV
       *         instruction, or null if no value has been specified, or
       *         undefined if a variable with the given name has not
       *         been defined
       */
      resolveVariable(variable, line) {
        let envs = this.getENVs();
        for (let i = envs.length - 1; i >= 0; i--) {
          if (envs[i].isBefore(line)) {
            for (let property of envs[i].getProperties()) {
              if (property.getName() === variable) {
                return property.getValue();
              }
            }
          }
        }
        let args = this.getARGs();
        for (let i = args.length - 1; i >= 0; i--) {
          if (args[i].isBefore(line)) {
            let property = args[i].getProperty();
            if (property && property.getName() === variable) {
              return property.getValue();
            }
          }
        }
        return void 0;
      }
      getRange() {
        const instructions = this.getInstructions();
        if (instructions.length === 0) {
          return vscode_languageserver_types_1.Range.create(0, 0, 0, 0);
        }
        const instructionStart = instructions[0].getRange().start;
        const instructionEnd = instructions[instructions.length - 1].getRange().end;
        return vscode_languageserver_types_1.Range.create(instructionStart, instructionEnd);
      }
      contains(position) {
        const range = this.getRange();
        if (range === null) {
          return false;
        }
        return util_1.Util.isInsideRange(position, range);
      }
    };
    exports.ImageTemplate = ImageTemplate;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/dockerfile.js
var require_dockerfile = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/dockerfile.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Dockerfile = void 0;
    var vscode_languageserver_types_1 = (init_main(), __toCommonJS(main_exports));
    var ast = require_main();
    var imageTemplate_1 = require_imageTemplate();
    var from_1 = require_from();
    var util_1 = require_util();
    var main_1 = require_main();
    var Dockerfile = class extends imageTemplate_1.ImageTemplate {
      constructor(document) {
        super();
        this.initialInstructions = new imageTemplate_1.ImageTemplate();
        this.buildStages = [];
        this.directives = [];
        this.foundFrom = false;
        this.document = document;
      }
      getEscapeCharacter() {
        for (const directive of this.directives) {
          if (directive.getDirective() === ast.Directive.escape) {
            const value = directive.getValue();
            if (value === "\\" || value === "`") {
              return value;
            }
          }
        }
        return "\\";
      }
      getInitialARGs() {
        return this.initialInstructions.getARGs();
      }
      getContainingImage(position) {
        let range = vscode_languageserver_types_1.Range.create(vscode_languageserver_types_1.Position.create(0, 0), this.document.positionAt(this.document.getText().length));
        if (!util_1.Util.isInsideRange(position, range)) {
          return null;
        }
        if (this.initialInstructions.getComments().length > 0 || this.initialInstructions.getInstructions().length > 0) {
          if (util_1.Util.isInsideRange(position, this.initialInstructions.getRange())) {
            return this.initialInstructions;
          }
        }
        for (const buildStage of this.buildStages) {
          if (util_1.Util.isInsideRange(position, buildStage.getRange())) {
            return buildStage;
          }
        }
        return this;
      }
      addInstruction(instruction) {
        if (instruction.getKeyword() === main_1.Keyword.FROM) {
          this.currentBuildStage = new imageTemplate_1.ImageTemplate();
          this.buildStages.push(this.currentBuildStage);
          this.foundFrom = true;
        } else if (!this.foundFrom) {
          this.initialInstructions.addInstruction(instruction);
        }
        if (this.foundFrom) {
          this.currentBuildStage.addInstruction(instruction);
        }
        super.addInstruction(instruction);
      }
      setDirectives(directives) {
        this.directives = directives;
      }
      getDirective() {
        return this.directives.length === 0 ? null : this.directives[0];
      }
      getDirectives() {
        return this.directives;
      }
      resolveVariable(variable, line) {
        for (let from of this.getFROMs()) {
          let range = from.getRange();
          if (range.start.line <= line && line <= range.end.line) {
            let initialARGs = new imageTemplate_1.ImageTemplate();
            for (let instruction of this.initialInstructions.getARGs()) {
              initialARGs.addInstruction(instruction);
            }
            return initialARGs.resolveVariable(variable, line);
          }
        }
        let image = this.getContainingImage(vscode_languageserver_types_1.Position.create(line, 0));
        if (image === null) {
          return void 0;
        }
        let resolvedVariable = image.resolveVariable(variable, line);
        if (resolvedVariable === null) {
          let initialARGs = new imageTemplate_1.ImageTemplate();
          for (let instruction of this.initialInstructions.getARGs()) {
            initialARGs.addInstruction(instruction);
          }
          return initialARGs.resolveVariable(variable, line);
        }
        return resolvedVariable;
      }
      getAvailableVariables(currentLine) {
        if (this.getInstructionAt(currentLine) instanceof from_1.From) {
          let variables = [];
          for (let arg of this.getInitialARGs()) {
            let property = arg.getProperty();
            if (property) {
              variables.push(property.getName());
            }
          }
          return variables;
        }
        let image = this.getContainingImage(vscode_languageserver_types_1.Position.create(currentLine, 0));
        return image ? image.getAvailableVariables(currentLine) : [];
      }
      getParentStage(image) {
        const templateFrom = image.getFROM();
        const imageName = templateFrom === null ? null : templateFrom.getImageName();
        if (imageName === null) {
          return null;
        }
        for (const from of this.getFROMs()) {
          if (from.getBuildStage() === imageName) {
            const range = from.getRange();
            if (range.start.line === templateFrom.getRange().start.line) {
              return null;
            }
            return this.getContainingImage(range.start);
          }
        }
        return null;
      }
      getStageHierarchy(line) {
        const image = this.getContainingImage(vscode_languageserver_types_1.Position.create(line, 0));
        if (image === null) {
          return [];
        }
        const stages = [image];
        let stage = this.getParentStage(image);
        while (stage !== null) {
          stages.splice(0, 0, stage);
          stage = this.getParentStage(stage);
        }
        return stages;
      }
      getAvailableWorkingDirectories(line) {
        const availableDirectories = /* @__PURE__ */ new Set();
        for (const image of this.getStageHierarchy(line)) {
          for (const workdir of image.getWORKDIRs()) {
            if (workdir.getRange().end.line < line) {
              let directory = workdir.getAbsolutePath();
              if (directory !== void 0 && directory !== null) {
                if (!directory.endsWith("/")) {
                  directory += "/";
                }
                availableDirectories.add(directory);
              }
            }
          }
        }
        return Array.from(availableDirectories);
      }
      /**
       * Internally reorganize the comments in the Dockerfile and allocate
       * them to the relevant build stages that they belong to.
       */
      organizeComments() {
        const comments = this.getComments();
        for (let i = 0; i < comments.length; i++) {
          if (util_1.Util.isInsideRange(comments[i].getRange().end, this.initialInstructions.getRange())) {
            this.initialInstructions.addComment(comments[i]);
          } else {
            for (const buildStage of this.buildStages) {
              if (util_1.Util.isInsideRange(comments[i].getRange().start, buildStage.getRange())) {
                buildStage.addComment(comments[i]);
              }
            }
          }
        }
      }
      getRange() {
        const comments = this.getComments();
        const instructions = this.getInstructions();
        let range = null;
        if (comments.length === 0) {
          if (instructions.length > 0) {
            range = vscode_languageserver_types_1.Range.create(instructions[0].getRange().start, instructions[instructions.length - 1].getRange().end);
          }
        } else if (instructions.length === 0) {
          range = vscode_languageserver_types_1.Range.create(comments[0].getRange().start, comments[comments.length - 1].getRange().end);
        } else {
          const commentStart = comments[0].getRange().start;
          const commentEnd = comments[comments.length - 1].getRange().end;
          const instructionStart = instructions[0].getRange().start;
          const instructionEnd = instructions[instructions.length - 1].getRange().end;
          if (commentStart.line < instructionStart.line) {
            if (commentEnd.line < instructionEnd.line) {
              range = vscode_languageserver_types_1.Range.create(commentStart, instructionEnd);
            }
            range = vscode_languageserver_types_1.Range.create(commentStart, commentEnd);
          } else if (commentEnd.line < instructionEnd.line) {
            range = vscode_languageserver_types_1.Range.create(instructionStart, instructionEnd);
          } else {
            range = vscode_languageserver_types_1.Range.create(instructionStart, commentEnd);
          }
        }
        if (range === null) {
          if (this.directives.length === 0) {
            return null;
          }
          return this.directives[0].getRange();
        } else if (this.directives.length === 0) {
          return range;
        }
        return vscode_languageserver_types_1.Range.create(this.directives[0].getRange().start, range.end);
      }
    };
    exports.Dockerfile = Dockerfile;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/parser.js
var require_parser2 = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/parser.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Parser = void 0;
    var vscode_languageserver_textdocument_1 = (init_main2(), __toCommonJS(main_exports2));
    var vscode_languageserver_types_1 = (init_main(), __toCommonJS(main_exports));
    var comment_1 = require_comment();
    var parserDirective_1 = require_parserDirective();
    var instruction_1 = require_instruction();
    var add_1 = require_add();
    var arg_1 = require_arg();
    var cmd_1 = require_cmd();
    var copy_1 = require_copy();
    var env_1 = require_env();
    var entrypoint_1 = require_entrypoint();
    var from_1 = require_from();
    var healthcheck_1 = require_healthcheck();
    var label_1 = require_label();
    var onbuild_1 = require_onbuild();
    var run_1 = require_run();
    var shell_1 = require_shell();
    var stopsignal_1 = require_stopsignal();
    var workdir_1 = require_workdir();
    var user_1 = require_user();
    var volume_1 = require_volume();
    var dockerfile_1 = require_dockerfile();
    var util_1 = require_util();
    var main_1 = require_main();
    var Parser = class _Parser {
      constructor() {
        this.escapeChar = null;
      }
      static createInstruction(document, dockerfile, escapeChar, lineRange, instruction, instructionRange) {
        switch (instruction.toUpperCase()) {
          case "ADD":
            return new add_1.Add(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
          case "ARG":
            return new arg_1.Arg(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
          case "CMD":
            return new cmd_1.Cmd(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
          case "COPY":
            return new copy_1.Copy(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
          case "ENTRYPOINT":
            return new entrypoint_1.Entrypoint(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
          case "ENV":
            return new env_1.Env(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
          case "FROM":
            return new from_1.From(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
          case "HEALTHCHECK":
            return new healthcheck_1.Healthcheck(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
          case "LABEL":
            return new label_1.Label(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
          case "ONBUILD":
            return new onbuild_1.Onbuild(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
          case "RUN":
            return new run_1.Run(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
          case "SHELL":
            return new shell_1.Shell(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
          case "STOPSIGNAL":
            return new stopsignal_1.Stopsignal(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
          case "WORKDIR":
            return new workdir_1.Workdir(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
          case "USER":
            return new user_1.User(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
          case "VOLUME":
            return new volume_1.Volume(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
        }
        return new instruction_1.Instruction(document, lineRange, dockerfile, escapeChar, instruction, instructionRange);
      }
      getParserDirectives(document, buffer) {
        const directives = [];
        this.escapeChar = "";
        const offset = util_1.Util.isUTF8BOM(buffer.substring(0, 1)) ? 1 : 0;
        directiveCheck: for (let i = offset; i < buffer.length; i++) {
          switch (buffer.charAt(i)) {
            case " ":
            case "	":
              break;
            case "\r":
            case "\n":
              break directiveCheck;
            case "#":
              let directiveStart = -1;
              let directiveEnd = -1;
              for (let j = i + 1; j < buffer.length; j++) {
                let char = buffer.charAt(j);
                switch (char) {
                  case " ":
                  case "	":
                    if (directiveStart !== -1 && directiveEnd === -1) {
                      directiveEnd = j;
                    }
                    break;
                  case "\r":
                  case "\n":
                    break directiveCheck;
                  case "=":
                    let valueStart = -1;
                    let valueEnd = -1;
                    if (directiveEnd === -1) {
                      directiveEnd = j;
                    }
                    let lineEnd = buffer.length;
                    directiveValue: for (let k = j + 1; k < buffer.length; k++) {
                      char = buffer.charAt(k);
                      switch (char) {
                        case "\r":
                        case "\n":
                          if (valueStart !== -1 && valueEnd === -1) {
                            valueEnd = k;
                          }
                          lineEnd = k;
                          break directiveValue;
                        case "	":
                        case " ":
                          if (valueStart !== -1 && valueEnd === -1) {
                            valueEnd = k;
                          }
                          continue;
                        default:
                          if (valueStart === -1) {
                            valueStart = k;
                          }
                          break;
                      }
                    }
                    if (directiveStart === -1) {
                      break directiveCheck;
                    }
                    if (valueStart === -1) {
                      valueStart = j + 1;
                      valueEnd = lineEnd;
                    } else if (valueEnd === -1) {
                      valueEnd = buffer.length;
                    }
                    const lineRange = vscode_languageserver_types_1.Range.create(document.positionAt(i), document.positionAt(lineEnd));
                    const nameRange = vscode_languageserver_types_1.Range.create(document.positionAt(directiveStart), document.positionAt(directiveEnd));
                    const valueRange = vscode_languageserver_types_1.Range.create(document.positionAt(valueStart), document.positionAt(valueEnd));
                    directives.push(new parserDirective_1.ParserDirective(document, lineRange, nameRange, valueRange));
                    directiveStart = -1;
                    if (buffer.charAt(valueEnd) === "\r") {
                      i = valueEnd + 1;
                    } else {
                      i = valueEnd;
                    }
                    continue directiveCheck;
                  default:
                    if (directiveStart === -1) {
                      directiveStart = j;
                    }
                    break;
                }
              }
              break;
            default:
              break directiveCheck;
          }
        }
        return directives;
      }
      parse(buffer) {
        this.document = vscode_languageserver_textdocument_1.TextDocument.create("", "", 0, buffer);
        this.buffer = buffer;
        let dockerfile = new dockerfile_1.Dockerfile(this.document);
        let directives = this.getParserDirectives(this.document, this.buffer);
        let offset = 0;
        this.escapeChar = "\\";
        if (directives.length > 0) {
          dockerfile.setDirectives(directives);
          this.escapeChar = dockerfile.getEscapeCharacter();
          offset = this.document.offsetAt(vscode_languageserver_types_1.Position.create(directives.length, 0));
        } else if (util_1.Util.isUTF8BOM(buffer.substring(0, 1))) {
          offset = 1;
        }
        for (let i = offset; i < this.buffer.length; i++) {
          const char = this.buffer.charAt(i);
          switch (char) {
            case " ":
            case "	":
            case "\r":
            case "\n":
              break;
            case "#":
              i = this.processComment(dockerfile, i);
              break;
            default:
              i = this.processInstruction(dockerfile, char, i);
              break;
          }
        }
        dockerfile.organizeComments();
        return dockerfile;
      }
      processInstruction(dockerfile, char, start) {
        let instruction = char;
        let instructionEnd = -1;
        let escapedInstruction = false;
        instructionCheck: for (let i = start + 1; i < this.buffer.length; i++) {
          char = this.buffer.charAt(i);
          switch (char) {
            case this.escapeChar:
              escapedInstruction = true;
              char = this.buffer.charAt(i + 1);
              if (char === "\r" || char === "\n") {
                if (instructionEnd === -1) {
                  instructionEnd = i;
                }
                i++;
              } else if (char === " " || char === "	") {
                for (let j = i + 2; j < this.buffer.length; j++) {
                  switch (this.buffer.charAt(j)) {
                    case " ":
                    case "	":
                      break;
                    case "\r":
                    case "\n":
                      i = j;
                      continue instructionCheck;
                    default:
                      instructionEnd = i + 1;
                      instruction = instruction + this.escapeChar;
                      i = j - 2;
                      continue instructionCheck;
                  }
                }
                instructionEnd = i + 1;
                instruction = instruction + this.escapeChar;
                break instructionCheck;
              } else {
                instructionEnd = i + 1;
                instruction = instruction + this.escapeChar;
                escapedInstruction = false;
              }
              break;
            case " ":
            case "	":
              if (escapedInstruction) {
                escapeCheck: for (let j = i + 1; j < this.buffer.length; j++) {
                  switch (this.buffer.charAt(j)) {
                    case " ":
                    case "	":
                      break;
                    case "\r":
                    case "\n":
                      i = j;
                      continue instructionCheck;
                    default:
                      break escapeCheck;
                  }
                }
                escapedInstruction = false;
              }
              if (instructionEnd === -1) {
                instructionEnd = i;
              }
              i = this.processArguments(dockerfile, instruction, instructionEnd, start, i);
              dockerfile.addInstruction(this.createInstruction(dockerfile, instruction, start, instructionEnd, i));
              return i;
            case "\r":
            case "\n":
              if (escapedInstruction) {
                continue;
              }
              if (instructionEnd === -1) {
                instructionEnd = i;
              }
              dockerfile.addInstruction(this.createInstruction(dockerfile, instruction, start, i, i));
              return i;
            case "#":
              if (escapedInstruction) {
                continue;
              }
            default:
              instructionEnd = i + 1;
              instruction = instruction + char;
              escapedInstruction = false;
              break;
          }
        }
        if (instructionEnd === -1) {
          instructionEnd = this.buffer.length;
        }
        dockerfile.addInstruction(this.createInstruction(dockerfile, instruction, start, instructionEnd, this.buffer.length));
        return this.buffer.length;
      }
      processHeredocs(instruction, offset) {
        let keyword = instruction.getKeyword();
        if (keyword === main_1.Keyword.ONBUILD) {
          instruction = instruction.getTriggerInstruction();
          if (instruction === null) {
            return offset;
          }
          keyword = instruction.getKeyword();
        }
        if (keyword !== main_1.Keyword.ADD && keyword !== main_1.Keyword.COPY && keyword !== main_1.Keyword.RUN) {
          return offset;
        }
        const heredocs = [];
        let tabbed = false;
        for (const arg of instruction.getArguments()) {
          const value = arg.getValue();
          if (value.startsWith("<<") && value.length > 2) {
            if (value.startsWith("<<-")) {
              tabbed = true;
            }
            const name = util_1.Util.parseHeredocName(value);
            if (name !== null) {
              heredocs.push(name);
            }
          }
        }
        if (heredocs.length > 0) {
          for (const heredoc of heredocs) {
            offset = this.parseHeredoc(heredoc, offset, tabbed);
          }
        }
        return offset;
      }
      processArguments(dockerfile, instruction, instructionEnd, start, offset) {
        let escaped = false;
        argumentsCheck: for (let i = offset + 1; i < this.buffer.length; i++) {
          switch (this.buffer.charAt(i)) {
            case "\r":
            case "\n":
              if (escaped) {
                continue;
              }
              return this.processHeredocs(this.createInstruction(dockerfile, instruction, start, instructionEnd, i), i);
            case this.escapeChar:
              const next2 = this.buffer.charAt(i + 1);
              if (next2 === "\n" || next2 === "\r") {
                escaped = true;
                i++;
              } else if (next2 === " " || next2 === "	") {
                for (let j = i + 2; j < this.buffer.length; j++) {
                  switch (this.buffer.charAt(j)) {
                    case " ":
                    case "	":
                      break;
                    case "\r":
                    case "\n":
                      escaped = true;
                    default:
                      i = j;
                      continue argumentsCheck;
                  }
                }
                return this.buffer.length;
              }
              continue;
            case "#":
              if (escaped) {
                i = this.processComment(dockerfile, i);
                continue argumentsCheck;
              }
              break;
            case " ":
            case "	":
              break;
            default:
              if (escaped) {
                escaped = false;
              }
              break;
          }
        }
        return this.buffer.length;
      }
      processComment(dockerfile, start) {
        let end = this.buffer.length;
        commentLoop: for (let i = start + 1; i < this.buffer.length; i++) {
          switch (this.buffer.charAt(i)) {
            case "\r":
            case "\n":
              end = i;
              break commentLoop;
          }
        }
        const range = vscode_languageserver_types_1.Range.create(this.document.positionAt(start), this.document.positionAt(end));
        dockerfile.addComment(new comment_1.Comment(this.document, range));
        return end;
      }
      parseHeredoc(heredocName, offset, tabbed) {
        let startWord = -1;
        let lineStart = true;
        for (let i = offset; i < this.buffer.length; i++) {
          switch (this.buffer.charAt(i)) {
            case " ":
              lineStart = false;
              break;
            case "	":
              if (!tabbed) {
                lineStart = false;
              }
              break;
            case "\r":
            case "\n":
              if (startWord !== -1 && heredocName === this.buffer.substring(startWord, i)) {
                return i;
              }
              startWord = -1;
              lineStart = true;
              break;
            default:
              if (lineStart) {
                startWord = i;
                lineStart = false;
              }
              break;
          }
        }
        return this.buffer.length;
      }
      createInstruction(dockerfile, instruction, start, instructionEnd, end) {
        const startPosition = this.document.positionAt(start);
        const instructionRange = vscode_languageserver_types_1.Range.create(startPosition, this.document.positionAt(instructionEnd));
        const lineRange = vscode_languageserver_types_1.Range.create(startPosition, this.document.positionAt(end));
        return _Parser.createInstruction(this.document, dockerfile, this.escapeChar, lineRange, instruction, instructionRange);
      }
    };
    exports.Parser = Parser;
  }
});

// ../../../../node_modules/dockerfile-ast/lib/main.js
var require_main = __commonJS({
  "../../../../node_modules/dockerfile-ast/lib/main.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.DockerfileParser = exports.DefaultVariables = exports.Directive = exports.Keyword = exports.Workdir = exports.Volume = exports.User = exports.Stopsignal = exports.Shell = exports.Run = exports.PropertyInstruction = exports.Onbuild = exports.ModifiableInstruction = exports.Label = exports.JSONInstruction = exports.Heredoc = exports.Healthcheck = exports.From = exports.Env = exports.Entrypoint = exports.Copy = exports.Cmd = exports.Arg = exports.Add = exports.Variable = exports.Property = exports.ParserDirective = exports.Line = exports.Instruction = exports.Flag = exports.Comment = exports.JSONArgument = exports.Argument = void 0;
    var argument_1 = require_argument();
    Object.defineProperty(exports, "Argument", { enumerable: true, get: function() {
      return argument_1.Argument;
    } });
    var jsonArgument_1 = require_jsonArgument();
    Object.defineProperty(exports, "JSONArgument", { enumerable: true, get: function() {
      return jsonArgument_1.JSONArgument;
    } });
    var comment_1 = require_comment();
    Object.defineProperty(exports, "Comment", { enumerable: true, get: function() {
      return comment_1.Comment;
    } });
    var parser_1 = require_parser2();
    var flag_1 = require_flag();
    Object.defineProperty(exports, "Flag", { enumerable: true, get: function() {
      return flag_1.Flag;
    } });
    var instruction_1 = require_instruction();
    Object.defineProperty(exports, "Instruction", { enumerable: true, get: function() {
      return instruction_1.Instruction;
    } });
    var line_1 = require_line();
    Object.defineProperty(exports, "Line", { enumerable: true, get: function() {
      return line_1.Line;
    } });
    var parserDirective_1 = require_parserDirective();
    Object.defineProperty(exports, "ParserDirective", { enumerable: true, get: function() {
      return parserDirective_1.ParserDirective;
    } });
    var property_1 = require_property();
    Object.defineProperty(exports, "Property", { enumerable: true, get: function() {
      return property_1.Property;
    } });
    var variable_1 = require_variable();
    Object.defineProperty(exports, "Variable", { enumerable: true, get: function() {
      return variable_1.Variable;
    } });
    var add_1 = require_add();
    Object.defineProperty(exports, "Add", { enumerable: true, get: function() {
      return add_1.Add;
    } });
    var arg_1 = require_arg();
    Object.defineProperty(exports, "Arg", { enumerable: true, get: function() {
      return arg_1.Arg;
    } });
    var cmd_1 = require_cmd();
    Object.defineProperty(exports, "Cmd", { enumerable: true, get: function() {
      return cmd_1.Cmd;
    } });
    var copy_1 = require_copy();
    Object.defineProperty(exports, "Copy", { enumerable: true, get: function() {
      return copy_1.Copy;
    } });
    var entrypoint_1 = require_entrypoint();
    Object.defineProperty(exports, "Entrypoint", { enumerable: true, get: function() {
      return entrypoint_1.Entrypoint;
    } });
    var env_1 = require_env();
    Object.defineProperty(exports, "Env", { enumerable: true, get: function() {
      return env_1.Env;
    } });
    var from_1 = require_from();
    Object.defineProperty(exports, "From", { enumerable: true, get: function() {
      return from_1.From;
    } });
    var healthcheck_1 = require_healthcheck();
    Object.defineProperty(exports, "Healthcheck", { enumerable: true, get: function() {
      return healthcheck_1.Healthcheck;
    } });
    var heredoc_1 = require_heredoc();
    Object.defineProperty(exports, "Heredoc", { enumerable: true, get: function() {
      return heredoc_1.Heredoc;
    } });
    var jsonInstruction_1 = require_jsonInstruction();
    Object.defineProperty(exports, "JSONInstruction", { enumerable: true, get: function() {
      return jsonInstruction_1.JSONInstruction;
    } });
    var label_1 = require_label();
    Object.defineProperty(exports, "Label", { enumerable: true, get: function() {
      return label_1.Label;
    } });
    var modifiableInstruction_1 = require_modifiableInstruction();
    Object.defineProperty(exports, "ModifiableInstruction", { enumerable: true, get: function() {
      return modifiableInstruction_1.ModifiableInstruction;
    } });
    var onbuild_1 = require_onbuild();
    Object.defineProperty(exports, "Onbuild", { enumerable: true, get: function() {
      return onbuild_1.Onbuild;
    } });
    var propertyInstruction_1 = require_propertyInstruction();
    Object.defineProperty(exports, "PropertyInstruction", { enumerable: true, get: function() {
      return propertyInstruction_1.PropertyInstruction;
    } });
    var run_1 = require_run();
    Object.defineProperty(exports, "Run", { enumerable: true, get: function() {
      return run_1.Run;
    } });
    var shell_1 = require_shell();
    Object.defineProperty(exports, "Shell", { enumerable: true, get: function() {
      return shell_1.Shell;
    } });
    var stopsignal_1 = require_stopsignal();
    Object.defineProperty(exports, "Stopsignal", { enumerable: true, get: function() {
      return stopsignal_1.Stopsignal;
    } });
    var user_1 = require_user();
    Object.defineProperty(exports, "User", { enumerable: true, get: function() {
      return user_1.User;
    } });
    var volume_1 = require_volume();
    Object.defineProperty(exports, "Volume", { enumerable: true, get: function() {
      return volume_1.Volume;
    } });
    var workdir_1 = require_workdir();
    Object.defineProperty(exports, "Workdir", { enumerable: true, get: function() {
      return workdir_1.Workdir;
    } });
    var Keyword;
    (function(Keyword2) {
      Keyword2["ADD"] = "ADD";
      Keyword2["ARG"] = "ARG";
      Keyword2["CMD"] = "CMD";
      Keyword2["COPY"] = "COPY";
      Keyword2["ENTRYPOINT"] = "ENTRYPOINT";
      Keyword2["ENV"] = "ENV";
      Keyword2["EXPOSE"] = "EXPOSE";
      Keyword2["FROM"] = "FROM";
      Keyword2["HEALTHCHECK"] = "HEALTHCHECK";
      Keyword2["LABEL"] = "LABEL";
      Keyword2["MAINTAINER"] = "MAINTAINER";
      Keyword2["ONBUILD"] = "ONBUILD";
      Keyword2["RUN"] = "RUN";
      Keyword2["SHELL"] = "SHELL";
      Keyword2["STOPSIGNAL"] = "STOPSIGNAL";
      Keyword2["USER"] = "USER";
      Keyword2["VOLUME"] = "VOLUME";
      Keyword2["WORKDIR"] = "WORKDIR";
    })(Keyword || (exports.Keyword = Keyword = {}));
    var Directive;
    (function(Directive2) {
      Directive2["escape"] = "escape";
      Directive2["syntax"] = "syntax";
    })(Directive || (exports.Directive = Directive = {}));
    exports.DefaultVariables = [
      "ALL_PROXY",
      "all_proxy",
      "FTP_PROXY",
      "ftp_proxy",
      "HTTP_PROXY",
      "http_proxy",
      "HTTPS_PROXY",
      "https_proxy",
      "NO_PROXY",
      "no_proxy"
    ];
    var DockerfileParser2;
    (function(DockerfileParser3) {
      function parse2(content) {
        let parser = new parser_1.Parser();
        return parser.parse(content);
      }
      DockerfileParser3.parse = parse2;
    })(DockerfileParser2 || (exports.DockerfileParser = DockerfileParser2 = {}));
  }
});

// scripts/src/inventory.mjs
import { execFile } from "node:child_process";
import { readFile as readFile4 } from "node:fs/promises";
import { builtinModules } from "node:module";
import { basename as basename5, dirname as dirname4, join as join5, resolve as resolve5 } from "node:path";
import { parseArgs, promisify } from "node:util";

// scripts/src/starts.mjs
import { constants, open } from "node:fs/promises";
import { basename as basename3, dirname as dirname2, join as join3, matchesGlob } from "node:path";

// scripts/src/starts/commands.mjs
import { isAbsolute as isAbsolute3, relative } from "node:path";

// ../../../../node_modules/@zukhruf/shell/dist/nth.js
function nth(list, index) {
  const entry = list[index];
  if (entry === void 0)
    throw new RangeError(`The index ${index} is outside a list of ${list.length} entries.`);
  return entry;
}

// ../../../../node_modules/@zukhruf/shell/dist/npm-exec.js
var NPM_LOAD = { kind: "npm-load" };
var loaded = {};
function loadNpm() {
  loaded.parser ??= load().catch((error) => {
    delete loaded.parser;
    throw error;
  });
  return loaded.parser;
}
async function load() {
  const [{ default: Config }, { default: npmDefinitions }, { default: typeDefs }, { default: nopt }] = await Promise.all([
    import("./chunks/lib-VZMOU5VJ.mjs"),
    import("./chunks/definitions-OWIECPFS.mjs"),
    import("./chunks/type-defs-OWWAPA45.mjs"),
    import("./chunks/nopt-NKNAPQQ2.mjs")
  ]);
  const { definitions, nerfDarts } = npmDefinitions;
  const shorthands = { ...npmDefinitions.shorthands };
  Object.setPrototypeOf(shorthands, null);
  return {
    nopt,
    definitions,
    nerfDarts,
    shorthands,
    types: Config.getTypesFromDefinitions(definitions).types,
    typeDefs,
    npxSwitches: /* @__PURE__ */ new Set([
      ...REMOVED_SWITCHES,
      ...Object.entries(definitions).filter(([, { type }]) => type === Boolean || Array.isArray(type) && type.includes(Boolean)).map(([key]) => key),
      "no-install",
      "quiet",
      "q",
      "version",
      "v",
      "help",
      "h"
    ])
  };
}
var INTERNAL = /* @__PURE__ */ new Set(["npm-version", "global-prefix", "local-prefix"]);
var EXEC = /* @__PURE__ */ new Set(["exec", "exe", "x"]);
var Abbreviation = class extends Error {
};
function parse(npm, args) {
  return npm.nopt.lib.nopt([...args], {
    types: npm.types,
    shorthands: npm.shorthands,
    typeDefs: npm.typeDefs,
    invalidHandler: () => {
    },
    unknownHandler: () => {
    },
    abbrevHandler: (short) => {
      throw new Abbreviation(short);
    }
  });
}
function unknownKey(npm, key) {
  if (Object.hasOwn(npm.definitions, key) || INTERNAL.has(key))
    return false;
  if (!key.includes(":"))
    return true;
  const base = key.slice(key.lastIndexOf(":") + 1);
  return !Object.hasOwn(npm.definitions, base) && !npm.nerfDarts.includes(base);
}
var PROGRAM_KEYS = ["script-shell", "node-options", "editor"];
var UNKNOWN = "\0";
function npmExec(npm, runs2, words) {
  const { args, origins } = runs2 === "npx" ? npxArgv(npm, words) : { args: [...words], origins: words.map((_, i) => i) };
  const unknown = (option) => ({ kind: "unknown-option", option });
  const none = { kind: "none", reads: words.length };
  const short = Object.keys(npm.shorthands).find((key2) => key2.length > 1 && args.includes(`-${key2}`));
  if (short !== void 0)
    return unknown(`-${short}`);
  let parsed;
  try {
    parsed = parse(npm, args);
  } catch (error) {
    if (error instanceof Abbreviation)
      return unknown(`--${error.message}`);
    throw error;
  }
  const key = Object.keys(parsed).find((name) => name !== "argv" && unknownKey(npm, name));
  if (key !== void 0)
    return unknown(`--${key}`);
  const [command3, ...rest] = parsed.argv.remain;
  if (command3 === void 0)
    return none;
  if (!command3.startsWith(UNKNOWN) && !EXEC.has(command3))
    return {
      kind: "none",
      reads: args.findIndex((_, i) => parse(npm, args.slice(0, i + 1)).argv.remain.length > 0) + 1
    };
  const positional = [];
  let left = 0;
  for (let i = 0; i < args.length; i += 1) {
    const read2 = nth(args, i);
    const open2 = parse(npm, [...args.slice(0, i), "-y"]).argv.remain.length === left;
    const remain = parse(npm, args.slice(0, i + 1)).argv.remain;
    if (remain.length > left) {
      const origin = origins[i];
      if (remain.at(-1) !== read2 || origin !== null && origin !== void 0 && words[origin] !== read2)
        return unknown((words[origin ?? -1] ?? read2).replace(/=.*/s, ""));
      positional.push(i);
    }
    left = remain.length;
    const value = read2.startsWith(UNKNOWN) ? read2 : read2.slice(read2.indexOf(`=${UNKNOWN}`) + 1);
    if (value.startsWith(UNKNOWN) && open2 && positional.indexOf(i) !== 1 && parsed["call"] !== value)
      return unknown(read2.replace(UNKNOWN, ""));
  }
  if (["versions", "version", "usage"].some((name) => Boolean(parsed[name])))
    return none;
  const program2 = PROGRAM_KEYS.find((name) => parsed[name] !== void 0);
  if (program2 !== void 0)
    return unknown(`--${program2}`);
  const nodeGyp = parsed["node-gyp"] !== void 0;
  const call2 = parsed["call"];
  if (typeof call2 === "string" && call2 !== "") {
    if (rest.length > 0)
      return call2.startsWith(UNKNOWN) ? unknown("--call") : none;
    return nodeGyp ? unknown("--node-gyp") : { kind: "call", script: call2 };
  }
  if (rest.length === 0)
    return nodeGyp ? unknown("--node-gyp") : { kind: "stdin" };
  return {
    kind: "command",
    words: positional.slice(1).map((i) => {
      const origin = nth(origins, i);
      if (origin === null)
        throw new Error(`npm exec runs the word ${nth(args, i)}, which the line does not hold`);
      return origin;
    }),
    nodeGyp
  };
}
var REMOVED_SWITCHES = /* @__PURE__ */ new Set([
  "always-spawn",
  "ignore-existing",
  "shell-auto-fallback"
]);
var REMOVED_OPTS = /* @__PURE__ */ new Set(["npm", "node-arg", "n"]);
var REMOVED = REMOVED_SWITCHES.union(REMOVED_OPTS);
var NPX_OPTS = /* @__PURE__ */ new Set([
  ...REMOVED_OPTS,
  "package",
  "p",
  "cache",
  "userconfig",
  "call",
  "c",
  "shell",
  "npm",
  "node-arg",
  "n"
]);
function npxArgv(npm, words) {
  const args = ["exec", ...words];
  const origins = [null, ...words.map((_, i) => i)];
  const replace = (at, count2, ...added) => {
    origins.splice(at, count2, ...added.map(() => origins[at] ?? null));
    args.splice(at, count2, ...added);
  };
  for (let i = 1; i < args.length; i += 1) {
    const arg = nth(args, i);
    if (arg === "--")
      break;
    if (!arg.startsWith("-")) {
      args.splice(i, 0, "--");
      origins.splice(i, 0, null);
      break;
    }
    const [key = "", ...v] = arg.replace(/^-+/, "").split("=");
    const shorthand = npm.shorthands[key];
    if (key === "p")
      args[i] = ["--package", ...v].join("=");
    else if (key === "shell")
      args[i] = ["--script-shell", ...v].join("=");
    else if (key === "no-install")
      args[i] = "--yes=false";
    else if (shorthand !== void 0 && !REMOVED.has(key)) {
      replace(i, 1, ...shorthand, ...v.length > 0 ? [v.join("=")] : []);
      i -= 1;
      continue;
    }
    if (REMOVED.has(key)) {
      replace(i, 1);
      i -= 1;
    }
    if (v.length === 0 && !npm.npxSwitches.has(key) && (NPX_OPTS.has(key) || !(args[i + 1]?.startsWith("-") ?? false))) {
      if (REMOVED.has(key))
        replace(i + 1, 1);
      else
        i += 1;
    }
  }
  return { args, origins };
}

// ../../../../node_modules/@zukhruf/shell/dist/walk.js
import { isAbsolute as isAbsolute2, resolve as resolve2 } from "node:path/posix";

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
    const next2 = new Uint8Array(length);
    next2.set(this.bytes);
    this.bytes = next2;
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
    const count2 = this.uint();
    if (count2 > this.bytes.length - this.position) {
      throw new Error("wire count exceeds payload");
    }
    return count2;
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
      const count2 = reader.count();
      const items = [];
      for (let index = 0; index < count2; index++) {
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
  const { memory, wasmAlloc, wasmFree, process: process2, printNode, resultLength } = exports;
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
  const resultPointer = astBytes ? printNode(textPointer, astBytes.byteLength, optionsPointer) : process2(filePathPointer, filePathLength, textPointer, textBytes.byteLength, optionsPointer);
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
  function processor(textOrAst, options) {
    return withRuntime((current) => invoke(current.exports, textOrAst, options));
  }
  processor.createInteractiveParser = (options = {}) => {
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
  processor.splitBraces = (word) => withRuntime((current) => invokeSplitBraces(current.exports, word));
  return processor;
};

// ../../../../node_modules/@zukhruf/shell/dist/getopt.js
var MASK = "\0";
var unquote = (word) => word.replace(/^(['"])(.*)\1$/s, "$2");
var arguments_ = (short, letter) => {
  const at = short.indexOf(letter);
  if (at === -1 || letter === ":" || letter === ";")
    return void 0;
  if (short[at + 1] === ";")
    return "unless-option";
  if (short[at + 1] !== ":")
    return "none";
  return short[at + 2] === ":" ? "optional" : "required";
};
var NO_OPTION = /^(?:\{\}|[^-+$`"'\\*?[{])/;
var mayBeOption = ({ value, written }) => value === null && !NO_OPTION.test(unquote(written));
var mayBeEmpty = (attached) => attached.replaceAll(MASK, "") === "";
function readOptions(grammar, words, from) {
  const options = [];
  const operands2 = [];
  const startsOption = grammar.plus === true ? /^[-+]/ : /^-/;
  let j = from;
  for (; j < words.length; j += 1) {
    const token = nth(words, j);
    const word = unquote(token.written);
    if (word === "--") {
      j += 1;
      break;
    }
    const start = j;
    const value = (cut, next2) => cut < word.length ? token.value?.slice(cut) ?? null : next2 ? words[j += 1]?.value ?? null : null;
    if (word === "-" && arguments_(grammar.short, "-") === "none") {
      options.push({
        name: "-",
        sign: "-",
        value: null,
        at: start,
        cluster: "",
        next: start + 1
      });
      continue;
    }
    if (word.startsWith("--")) {
      const name = word.slice(2).replace(/=.*/s, "");
      const option = grammar.long.find((long) => long.name === name);
      const attached = word.includes("=");
      if (option === void 0 || option.arg === "none" && attached)
        return { kind: "unknown-option", option: `--${name}`, options };
      const given2 = attached ? token.value?.slice(name.length + 3) ?? null : value(word.length, option.arg === "required");
      options.push({
        name: option.alias === void 0 ? `--${name}` : `-${option.alias}`,
        sign: "-",
        value: given2,
        at: start,
        cluster: "",
        next: j + 1
      });
      continue;
    }
    if (!startsOption.test(word) || word.length < 2) {
      if (grammar.permute !== true)
        break;
      operands2.push(j);
      continue;
    }
    for (let k = 1; k < word.length; k += 1) {
      const letter = word.charAt(k);
      const arg = arguments_(grammar.short, letter);
      if (arg === void 0)
        return { kind: "unknown-option", option: `-${letter}`, options };
      const option = {
        name: `-${letter}`,
        sign: word.startsWith("+") ? "+" : "-",
        at: start,
        cluster: word.slice(1, k)
      };
      if (arg === "none") {
        options.push({ ...option, value: null, next: start + 1 });
        continue;
      }
      if (arg !== "optional" && k + 1 < word.length && token.value === null && mayBeEmpty(token.masked.slice(k + 1)))
        return { kind: "unknown-option", option: `-${letter}`, options };
      const given2 = arg === "unless-option" && k + 1 === word.length && startsOption.test(words[j + 1]?.value ?? "-") ? null : value(k + 1, arg !== "optional");
      options.push({ ...option, value: given2, next: j + 1 });
      break;
    }
  }
  return { kind: "options", options, operands: operands2, at: j };
}

// ../../../../node_modules/@zukhruf/shell/dist/words.js
var ASSIGNMENT_SHAPE = /^[a-z_]\w*(?:\[[^\]=]*\])?\+?=/i;
var SUBSCRIPTED = /^[a-z_]\w*\[/i;
function tildes(word, known, role) {
  const { options } = known;
  const { variant } = options;
  if (role === "any")
    return "unknown";
  if (role === "assignment")
    return "colons";
  if (role === "element")
    return variant === "zsh" ? "colons" : "none";
  if (variant === "zsh")
    return "unknown";
  const [first2] = word.parts;
  if (first2?.type !== "Lit")
    return "none";
  const end = word.parts.findIndex((part) => part.type !== "Lit");
  const head = word.parts.slice(0, end === -1 ? void 0 : end).map((part) => part.type === "Lit" ? part.value : "").join("");
  if (!ASSIGNMENT_SHAPE.test(head))
    return SUBSCRIPTED.test(head) ? "unknown" : "none";
  if (!ASSIGNMENT_SHAPE.test(first2.value))
    return "unknown";
  if (options.posix === true)
    return "none";
  return options.posix === false && variant === "bash" ? "equals" : "unknown";
}
function literalValue(raw, i, last, tildes2, known) {
  if (equalsExpands(raw, i, last, tildes2, known.options))
    return null;
  const marks = [];
  for (const { index } of raw.matchAll(/~/g)) {
    if (index === 0) {
      if (i === 0)
        marks.push(index);
      continue;
    }
    const before = raw[index - 1];
    if (before !== ":" && before !== "=")
      continue;
    if (tildes2 === "unknown")
      return null;
    const expands = before === ":" ? tildes2 !== "none" : tildes2 === "equals" && i === 0 && raw.indexOf("=") === index - 1;
    if (!expands)
      continue;
    if (raw[index - 2] === "\\")
      return null;
    marks.push(index);
  }
  if (marks.length === 0)
    return unescape(raw);
  const home2 = homeFolder(known.variables);
  if (home2 === null)
    return null;
  const ends = tildes2 === "colons" || tildes2 === "equals" ? /[/:]/ : /\//;
  let out = "";
  let from = 0;
  for (const mark of marks) {
    const rest = raw.slice(mark + 1);
    const end = rest.search(ends);
    if (end > 0 || end === -1 && (rest !== "" || !last))
      return null;
    out += unescape(raw.slice(from, mark)) + home2;
    from = mark + 1;
  }
  return out + unescape(raw.slice(from));
}
function equalsExpands(raw, i, last, tildes2, options) {
  if (options.variant !== "zsh")
    return false;
  for (const { index } of raw.matchAll(/=/g)) {
    const named3 = index + 1 < raw.length || !last;
    if (!named3)
      continue;
    if (index === 0) {
      if (i === 0)
        return true;
      continue;
    }
    const before = raw[index - 1];
    if (before !== ":" && before !== "=")
      continue;
    if (tildes2 === "unknown" || before === ":" && tildes2 === "colons")
      return true;
  }
  return false;
}
function homeFolder(variables) {
  const { set } = variables.get("HOME");
  return set?.paths === "all" ? set.text : null;
}
var nodeText = (source, node) => source.subarray(node.start, node.end).toString();
var unescape = (text) => text.replaceAll(/\\(.)/gs, (_, ch) => ch === "\n" ? "" : ch);
var unescapeDouble = (text) => text.replaceAll(/\\([$`"\\\n])/g, (_, ch) => ch === "\n" ? "" : ch);
var ANSI_C = {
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
var ANSI_C_ESCAPE = /\\(?:([0-7]{1,3})|x([\dA-Fa-f]{1,2})|u([\dA-Fa-f]{1,4})|U([\dA-Fa-f]{1,8})|c(.)|(.))/gs;
var unescapeAnsiC = (text) => (
  // An argument is a C string: bash cuts it at a decoded NUL, `$'a\0b'` is `a`.
  nth(text.replaceAll(ANSI_C_ESCAPE, (escape, octal, hex, u4, u8, control, other) => {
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
  }).split("\0"), 0)
);
function parameterName(source, part) {
  const name = /^\$(?:([a-z_]\w*|[1-9#@*])|\{[=~]*([a-z_]\w*|\d+|[#@*])\})$/i.exec(nodeText(source, part));
  return name?.[1] ?? name?.[2] ?? null;
}
function joiner(known) {
  const ifs = known.variables.value("IFS");
  if (ifs === void 0)
    return " ";
  if (ifs === null)
    return null;
  const first2 = ifs.codePointAt(0);
  return first2 === void 0 ? "" : String.fromCodePoint(first2);
}
function positionalValue(key, known) {
  const { positional } = known;
  if (positional === null)
    return null;
  if (key === "#")
    return String(positional.length);
  if (key === "@")
    return positional.length === 1 ? nth(positional, 0) : null;
  if (key === "*") {
    const between = joiner(known);
    return between === null || positional.includes(null) ? null : positional.join(between);
  }
  const at = Number(key);
  if (at === 0)
    return null;
  return at > positional.length ? "" : nth(positional, at - 1);
}
function paramValue(source, part, known) {
  const key = parameterName(source, part);
  if (key === null)
    return null;
  if (!/^[a-z_]/i.test(key))
    return positionalValue(key, known);
  return known.variables.value(key) ?? null;
}
var DECIMAL = /^-?(?:0|[1-9]\d*)$/;
function arithmValue(source, x, known) {
  if (x === null)
    return null;
  if (x.type === "ParenArithm")
    return arithmValue(source, x.x, known);
  if (x.type === "Word") {
    const [part, ...others] = x.parts;
    if (part === void 0 || others.length > 0)
      return null;
    const value2 = part.type === "ParamExp" ? paramValue(source, part, known) : part.type === "Lit" && /^[a-z_]\w*$/i.test(part.value) ? known.variables.value(part.value) ?? null : part.type === "Lit" ? part.value : null;
    return value2 !== null && DECIMAL.test(value2) ? BigInt.asIntN(64, BigInt(value2)) : null;
  }
  if (x.type === "UnaryArithm") {
    const value2 = arithmValue(source, x.x, known);
    if (value2 === null || x.post)
      return null;
    if (x.op === UnAritOperator.Plus)
      return value2;
    return x.op === UnAritOperator.Minus ? BigInt.asIntN(64, -value2) : null;
  }
  if (x.type !== "BinaryArithm")
    return null;
  const left = arithmValue(source, x.x, known);
  const right = arithmValue(source, x.y, known);
  if (left === null || right === null)
    return null;
  const divides = x.op === BinAritOperator.Quo || x.op === BinAritOperator.Rem;
  if (divides && right === 0n)
    return null;
  const value = x.op === BinAritOperator.Add ? left + right : x.op === BinAritOperator.Sub ? left - right : x.op === BinAritOperator.Mul ? left * right : x.op === BinAritOperator.Quo ? left / right : x.op === BinAritOperator.Rem ? left % right : null;
  return value === null ? null : BigInt.asIntN(64, value);
}
function partValue(source, part, i, last, known, tildes2) {
  if (part.type === "Lit")
    return tildes2 === "quoted" ? unescapeDouble(part.value) : literalValue(part.value, i, last, tildes2, known);
  if (part.type === "SglQuoted")
    return part.dollar ? unescapeAnsiC(part.value) : part.value;
  if (part.type === "DblQuoted")
    return quotedValue(source, part, known);
  if (part.type === "ParamExp")
    return paramValue(source, part, known);
  if (part.type === "ArithmExp" && !part.unsigned)
    return arithmValue(source, part.x, known)?.toString() ?? null;
  return null;
}
function wordValue(source, word, known, role) {
  return partsValue(source, word, known, tildes(word, known, role));
}
var quotedValue = (source, word, known) => partsValue(source, word, known, "quoted");
function partsValue(source, word, known, tildes2) {
  let out = "";
  for (const [i, part] of word.parts.entries()) {
    const last = i === word.parts.length - 1;
    const value = partValue(source, part, i, last, known, tildes2);
    if (value === null)
      return null;
    out += value;
  }
  return out;
}
var PATTERN = /[*?]|\[.*\]|[@+!]\(/s;
var ZSH_EXPANDS = /[*(|<[?^#]|^[~=]/;
var unquotedLiteral = (value) => value.replaceAll(/\\./gs, "_");
function expandsBraces(text) {
  for (const { index } of text.matchAll(/\{/g)) {
    let depth = 0;
    let separated = false;
    for (const [mark] of text.slice(index + 1).matchAll(/[{},]|\.\./g))
      if (mark === "{")
        depth += 1;
      else if (depth > 0)
        depth -= mark === "}" ? 1 : 0;
      else if (mark !== "}")
        separated = true;
      else if (separated)
        return true;
  }
  return false;
}
var DEFAULT_IFS = " 	\n";
var IFS_WHITESPACE = new Set(DEFAULT_IFS);
function splitOnIfs(value, ifs) {
  const escaped = (chars2) => chars2.map((ch) => RegExp.escape(ch));
  const chars = [...new Set(ifs)];
  const white = escaped(chars.filter((ch) => IFS_WHITESPACE.has(ch))).join("");
  const hard = escaped(chars.filter((ch) => !IFS_WHITESPACE.has(ch))).join("");
  const delimiters = [
    ...hard === "" ? [] : [white === "" ? `[${hard}]` : `[${white}]*[${hard}][${white}]*`],
    ...white === "" ? [] : [`[${white}]+`]
  ];
  if (delimiters.length === 0)
    return [{ piece: value, hard: false }];
  const pieces = [];
  let from = 0;
  let hardBefore = false;
  for (const match of value.matchAll(new RegExp(delimiters.join("|"), "gu"))) {
    pieces.push({ piece: value.slice(from, match.index), hard: hardBefore });
    from = match.index + match[0].length;
    hardBefore = /[^ \t\n]/.test(match[0]);
  }
  pieces.push({ piece: value.slice(from), hard: hardBefore });
  return pieces;
}
function separators(known) {
  const set = known.variables.value("IFS");
  if (set === void 0)
    return DEFAULT_IFS;
  return known.options.variant === "zsh" && set !== DEFAULT_IFS ? null : set;
}
function quotedMany(source, part, { variables }) {
  if (part.type !== "ParamExp")
    return false;
  const text = nodeText(source, part);
  const indirect = /^\$\{!([a-z_]\w*)\}$/i.exec(text)?.[1];
  if (indirect !== void 0) {
    const { set, nameref } = variables.get(indirect);
    const names = set?.paths === "all" && nameref === void 0 ? set.text : null;
    if (names !== null && /^[a-z_]\w*$/i.test(names))
      return variables.target(names) === null;
  }
  return part.flags !== null || part.split === 1 || /@|\$\{!(?!#\}|\w+(?:\*|\[\*\])\})/.test(text) || !part.length && text.matchAll(/[a-z_]\w*/gi).some(([name]) => variables.target(name) === null);
}
var isEachParameter = (source, part) => part.type === "ParamExp" && parameterName(source, part) === "@";
var holdsEachParameter = (source, part) => part.type === "DblQuoted" && part.parts.some((inner) => isEachParameter(source, inner));
var splitsInQuotes = (source, part) => part.type === "ArithmExp" || part.type === "ParamExp" && /^\$(?:[?#$!-]|\{(?:[?#$-]|![:}]))/.test(nodeText(source, part));
var SPLIT = /* @__PURE__ */ new Set([
  "ArithmExp",
  "CmdSubst",
  "ParamExp"
]);
var isSplit = (source, word) => word.parts.some((part) => SPLIT.has(part.type) || holdsEachParameter(source, part));
var READONLY_NUMBERS = /* @__PURE__ */ new Set(["EUID", "PPID", "UID"]);
function isOneWord(source, word, part, { options }, ifs) {
  if (part.type === "ProcSubst")
    return ifs === DEFAULT_IFS || ifs === "" || !isSplit(source, word);
  if (ifs === null)
    return false;
  if (part.type === "ArithmExp")
    return !part.unsigned && !/[-\d]/.test(ifs);
  return part.type === "ParamExp" && !/\d/.test(ifs) && (part.length || /^\$(?:[?$#]|\{[?$#]\})$/.test(nodeText(source, part)) || options.variant === "bash" && READONLY_NUMBERS.has(parameterName(source, part) ?? ""));
}
var zshSetting = (flag, option) => flag === 0 ? option : flag === 1;
function argumentFields(source, word, known, role) {
  const { options, positional } = known;
  const tilde = tildes(word, known, role);
  const ifs = separators(known);
  const fields = [];
  let field = "";
  let open2 = false;
  let unquoted = "";
  let matched = false;
  const add2 = (value, text) => {
    field = field === null || value === null ? null : field + value;
    unquoted += text;
  };
  const end = () => {
    fields.push(field);
    matched ||= PATTERN.test(unquoted);
    field = "";
    unquoted = "";
    open2 = false;
  };
  for (const [i, part] of word.parts.entries()) {
    const last = i === word.parts.length - 1;
    if (part.type === "DblQuoted") {
      if ((ifs === null || /[-\w]/.test(ifs)) && holdsEachParameter(source, part) && part.parts.some((inner) => splitsInQuotes(source, inner)))
        return null;
      if (positional?.length === 0 && holdsEachParameter(source, part)) {
        const others = part.parts.filter((inner) => !isEachParameter(source, inner));
        if (others.length === 0)
          continue;
        if (others.some((inner) => quotedMany(source, inner, known)))
          return null;
        const values4 = others.map((inner) => partValue(source, inner, i, last, known, "quoted"));
        if (values4.every((value) => value === null || value === ""))
          return null;
        for (const value of values4)
          add2(value, "_");
        open2 = true;
        continue;
      }
      open2 = true;
      for (const inner of part.parts) {
        if (isEachParameter(source, inner)) {
          if (positional === null)
            return null;
          for (const [k, value] of positional.entries()) {
            if (k > 0)
              end();
            add2(value, "_");
            open2 = true;
          }
          continue;
        }
        if (quotedMany(source, inner, known))
          return null;
        add2(partValue(source, inner, i, last, known, "quoted"), "_");
      }
      continue;
    }
    if (part.type === "Lit" || part.type === "SglQuoted") {
      const value = partValue(source, part, i, last, known, tilde);
      if (value === null && i === 0 && nodeText(source, part).startsWith("~") && (ifs === null || ifs.includes("~")) && isSplit(source, word))
        return null;
      add2(value, part.type === "Lit" ? unquotedLiteral(part.value).split(PATTERN).join("_") : "_");
      open2 = true;
      continue;
    }
    if (isOneWord(source, word, part, known, ifs) && partValue(source, part, i, last, known, tilde) === null) {
      add2(null, "_");
      open2 = true;
      continue;
    }
    if (part.type !== "ParamExp" && !(part.type === "ArithmExp" && !part.unsigned))
      return null;
    const name = part.type === "ParamExp" ? parameterName(source, part) : null;
    const values3 = name === "@" || name === "*" ? positional : [partValue(source, part, i, last, known, tilde)];
    if (values3 === null)
      return null;
    if (values3.length > 1 && ifs !== DEFAULT_IFS && ifs !== null && ifs !== "" && values3.some((value) => value !== null && (ifs.includes(value.slice(0, 1)) || ifs.includes(value.slice(-1)))))
      return null;
    let splits = true;
    let globs = true;
    if (options.variant === "zsh" && part.type === "ParamExp") {
      splits = zshSetting(part.split, options.shWordSplit);
      globs = zshSetting(part.globSubst, options.globSubst);
    }
    for (const [k, value] of values3.entries()) {
      if (value === null)
        return null;
      if (k > 0 && open2)
        end();
      let pieces = [{ piece: value, hard: false }];
      if (splits !== false) {
        if (ifs === null)
          return null;
        const split = splitOnIfs(value, ifs);
        if (splits === null && split.length > 1)
          return null;
        if (splits === true)
          pieces = split;
      }
      for (const [j, { piece, hard }] of pieces.entries()) {
        if (j > 0 && (open2 || hard))
          end();
        add2(piece, globs === false ? "_" : piece);
        if (options.variant === "zsh" && globs !== false)
          matched ||= ZSH_EXPANDS.test(piece);
        if (piece !== "")
          open2 = true;
      }
    }
  }
  if (open2)
    end();
  return matched ? null : fields;
}
var wordFields = (source, word, known, role) => knownFields(word, argumentFields(source, word, known, role));
function knownFields(word, fields) {
  if (holdsPattern(word))
    return null;
  return fields?.every((value) => value !== null) ? fields : null;
}
function holdsPattern(word) {
  const unquoted = word.parts.map((part) => part.type === "Lit" ? unquotedLiteral(part.value) : "_").join("");
  return expandsBraces(unquoted) || PATTERN.test(unquoted);
}
function positionalFrom(words) {
  const all = [];
  for (const { node, fields } of words) {
    if (holdsPattern(node) || fields === null)
      return null;
    all.push(...fields);
  }
  return all;
}
function maskedText(source, word, known) {
  const masked = (part, quoted) => {
    if (part.type === "Lit")
      return quoted ? unescapeDouble(part.value) : unescape(part.value);
    if (part.type === "SglQuoted")
      return part.dollar ? unescapeAnsiC(part.value) : part.value;
    if (part.type === "DblQuoted")
      return part.parts.map((inner) => masked(inner, true)).join("");
    return isOneWord(source, word, part, known, "") ? "0" : MASK;
  };
  return word.parts.map((part) => masked(part, false)).join("");
}
function scriptText(source, word) {
  return word.parts.map((part) => {
    if (part.type === "Lit")
      return unescape(part.value);
    if (part.type === "SglQuoted")
      return part.dollar ? unescapeAnsiC(part.value) : part.value;
    if (part.type === "DblQuoted")
      return unescapeDouble(nodeText(source, part).slice(1, -1));
    return nodeText(source, part);
  }).join("");
}
var commandWords = (source, node, fields) => (fields ?? [null]).map((value) => valueWord(source, node, value));
var toWord = (source, node, known, role) => valueWord(source, node, wordValue(source, node, known, role));
function valueWord(source, node, value) {
  const text = scriptText(source, node);
  return value === null ? { kind: "unknown", text, node } : { kind: "known", value, text, node };
}
function assignedWord(source, assign, known) {
  if (assign.value)
    return toWord(source, assign.value, known, "assignment");
  return {
    kind: "known",
    value: "",
    text: "",
    node: { type: "Word", start: assign.end, end: assign.end, parts: [] }
  };
}
function heredocBody(source, word) {
  return word.parts.map((part) => part.type === "Lit" ? part.value : nodeText(source, part)).join("");
}
function stdinText(source, stmt) {
  const redirect = stmt.redirs.findLast((redirect2) => (redirect2.n === null || redirect2.n.value === "0") && (STDIN_TEXT.has(redirect2.op) || STDIN_FROM_FILE.has(redirect2.op)));
  if (redirect?.hdoc)
    return heredocBody(source, redirect.hdoc);
  if (redirect?.op === RedirOperator.WordHdoc && redirect.word)
    return scriptText(source, redirect.word);
  return null;
}
var unescapeHeredoc = (text) => text.replaceAll(/\\([$`\\\n])/g, (_, ch) => ch === "\n" ? "" : ch);
var literalHeredoc = (delimiter) => delimiter?.parts.some((part) => part.type !== "Lit" || part.value.includes("\\")) ?? false;
var UNKNOWN2 = { kind: "unknown" };
var STDIN_FROM_FILE = /* @__PURE__ */ new Set([
  RedirOperator.RdrIn,
  RedirOperator.RdrInOut,
  RedirOperator.DplIn
]);
var STDIN_TEXT = /* @__PURE__ */ new Set([
  RedirOperator.Hdoc,
  RedirOperator.DashHdoc,
  RedirOperator.WordHdoc
]);
function stdinFed(source, script, stmt, known) {
  let fed = { kind: "none" };
  for (const redirect of stmt.redirs) {
    if (redirect.n !== null && redirect.n.value !== "0")
      continue;
    if ((redirect.op === RedirOperator.Hdoc || redirect.op === RedirOperator.DashHdoc) && redirect.hdoc) {
      if (literalHeredoc(redirect.word)) {
        fed = {
          kind: "text",
          text: heredocBody(source, redirect.hdoc),
          source: { kind: "heredoc", in: script }
        };
        continue;
      }
      const values3 = redirect.hdoc.parts.map((part) => part.type === "Lit" ? unescapeHeredoc(part.value) : part.type === "ParamExp" ? paramValue(source, part, known) : part.type === "ArithmExp" && !part.unsigned ? arithmValue(source, part.x, known)?.toString() ?? null : null);
      fed = values3.every((value) => value !== null) ? {
        kind: "text",
        text: values3.join(""),
        source: { kind: "heredoc", in: script }
      } : UNKNOWN2;
    } else if (redirect.op === RedirOperator.WordHdoc && redirect.word) {
      const value = wordValue(source, redirect.word, known, "word");
      fed = value === null ? UNKNOWN2 : {
        kind: "text",
        text: `${value}
`,
        source: { kind: "here-string", in: script }
      };
    } else if (redirect.op === RedirOperator.DplIn)
      fed = redirect.word !== null && nodeText(source, redirect.word) === "-" ? { kind: "none" } : UNKNOWN2;
    else if (STDIN_FROM_FILE.has(redirect.op))
      fed = redirect.word !== null && wordValue(source, redirect.word, known, "word") === "/dev/null" ? {
        kind: "text",
        text: "",
        source: { kind: "file", path: "/dev/null" }
      } : UNKNOWN2;
  }
  return fed;
}
var STDOUT_TO_FILE = /* @__PURE__ */ new Set([
  RedirOperator.RdrOut,
  RedirOperator.AppOut,
  RedirOperator.RdrClob,
  RedirOperator.AppClob
]);
var ALL_TO_FILE = /* @__PURE__ */ new Set([
  RedirOperator.RdrAll,
  RedirOperator.RdrAllClob,
  RedirOperator.AppAll,
  RedirOperator.AppAllClob
]);
function stdoutToFile(source, redirect) {
  if (ALL_TO_FILE.has(redirect.op))
    return true;
  const fd = redirect.n?.value ?? "";
  if (fd !== "" && fd !== "1")
    return false;
  if (STDOUT_TO_FILE.has(redirect.op))
    return true;
  return redirect.op === RedirOperator.DplOut && redirect.word !== null && !/^(?:\d+|-)$/.test(nodeText(source, redirect.word));
}

// ../../../../node_modules/@zukhruf/shell/dist/conditional.js
var not = (status) => status === null ? null : !status;
function integers(a, b) {
  if (!DECIMAL.test(a) || !DECIMAL.test(b))
    return null;
  const [x, y] = [BigInt(a), BigInt(b)];
  const fits = (n) => n === BigInt.asIntN(64, n);
  return fits(x) && fits(y) ? [x, y] : null;
}
var INTEGER = /* @__PURE__ */ new Map([
  ["-eq", (x, y) => x === y],
  ["-ne", (x, y) => x !== y],
  ["-lt", (x, y) => x < y],
  ["-le", (x, y) => x <= y],
  ["-gt", (x, y) => x > y],
  ["-ge", (x, y) => x >= y]
]);
var INTEGER_OPERATORS = /* @__PURE__ */ new Map([
  [BinTestOperator.TsEql, "-eq"],
  [BinTestOperator.TsNeq, "-ne"],
  [BinTestOperator.TsLss, "-lt"],
  [BinTestOperator.TsLeq, "-le"],
  [BinTestOperator.TsGtr, "-gt"],
  [BinTestOperator.TsGeq, "-ge"]
]);
function binary(a, op, b, variant) {
  if (op === "=" || op === "==" && variant === "bash")
    return a === b;
  if (op === "!=")
    return a !== b;
  if (op === "-a")
    return a !== "" && b !== "";
  if (op === "-o")
    return a !== "" || b !== "";
  const compare2 = INTEGER.get(op);
  if (compare2 !== void 0) {
    const read2 = integers(a, b);
    return read2 === null ? null : compare2(...read2);
  }
  if (["==", "<", ">", "-ef", "-nt", "-ot"].includes(op))
    return null;
  return void 0;
}
var operatorFirst = (a) => a === "!" || a === "(" || a.startsWith("-") && a.length > 1;
function operands(args, variant) {
  const [a = "", b = "", c = "", d = ""] = args;
  switch (args.length) {
    case 0:
      return false;
    case 1:
      return a !== "";
    case 2:
      if (a === "!")
        return b === "";
      if (a === "-n")
        return b !== "";
      if (a === "-z")
        return b === "";
      return null;
    case 3: {
      if (variant !== "bash" && (b === "-a" || b === "-o") && operatorFirst(a))
        return null;
      const tested2 = binary(a, b, c, variant);
      if (tested2 !== void 0)
        return tested2;
      if (a === "!")
        return not(operands([b, c], variant));
      if (a === "(" && c === ")")
        return b !== "";
      return null;
    }
    case 4:
      if (a === "!")
        return not(operands([b, c, d], variant));
      if (a === "(" && d === ")")
        return operands([b, c], variant);
      return null;
    default:
      return null;
  }
}
var ttyDefault = (options) => options.variant === "zsh";
function testStatus(name, args, options) {
  const given2 = name === "[" ? args.slice(0, -1) : args;
  if (name === "[" && args.at(-1) !== "]")
    return null;
  const known = given2.filter((arg) => arg !== null);
  if (known.length !== given2.length)
    return null;
  if (ttyDefault(options) && known.includes("-t"))
    return null;
  return operands(known, options.variant);
}
var caseless = (options) => options.variant === "bash";
function conditionalStatus(x, options, word) {
  if (x === null)
    return null;
  const status = (y) => conditionalStatus(y, options, word);
  switch (x.type) {
    case "Word": {
      const { value } = word(x);
      return value === null ? null : value !== "";
    }
    case "ParenTest":
      return status(x.x);
    case "UnaryTest": {
      if (x.op === UnTestOperator.TsNot)
        return not(status(x.x));
      if (x.x?.type !== "Word")
        return null;
      const { value } = word(x.x);
      if (value === null)
        return null;
      if (x.op === UnTestOperator.TsEmpStr)
        return value === "";
      if (x.op === UnTestOperator.TsNempStr)
        return value !== "";
      return null;
    }
    case "BinaryTest": {
      if (x.op === BinTestOperator.AndTest) {
        const left = status(x.x);
        if (left === false)
          return false;
        const right = status(x.y);
        if (right === false)
          return false;
        return left === true ? right : null;
      }
      if (x.op === BinTestOperator.OrTest) {
        const left = status(x.x);
        if (left === true)
          return true;
        const right = status(x.y);
        if (right === true)
          return true;
        return left === false ? right : null;
      }
      if (x.x?.type !== "Word" || x.y?.type !== "Word")
        return null;
      const a = word(x.x);
      const b = word(x.y);
      if (a.value === null || b.value === null)
        return null;
      if (x.op === BinTestOperator.TsMatch || x.op === BinTestOperator.TsMatchShort || x.op === BinTestOperator.TsNoMatch) {
        if (!b.literal)
          return null;
        if (a.value !== b.value && caseless(options))
          return null;
        return a.value === b.value === (x.op !== BinTestOperator.TsNoMatch);
      }
      const compare2 = INTEGER.get(INTEGER_OPERATORS.get(x.op) ?? "");
      if (compare2 === void 0)
        return null;
      const read2 = integers(a.value, b.value);
      return read2 === null ? null : compare2(...read2);
    }
  }
}

// ../../../../node_modules/@zukhruf/shell/dist/options.js
function substituted(options) {
  if (options.variant === "zsh" || options.errexit === false)
    return options;
  if (options.posix === true)
    return options;
  return { ...options, errexit: options.posix === false ? false : null };
}
var isBashOptions = (options) => options.variant === "bash" || options.variant === "posix";
var BASH_FIELDS = [
  "allexport",
  "errexit",
  "physical",
  "posix",
  "cdableVars",
  "lastpipe",
  "sourcepath",
  "privileged"
];
var ZSH_FIELDS = [
  "allexport",
  "errexit",
  "chaseLinks",
  "chaseDots",
  "cdableVars",
  "localOptions",
  "shOptionLetters",
  "rcs",
  "shWordSplit",
  "globSubst",
  "privileged"
];
var ALL_FIELDS = [...BASH_FIELDS, ...ZSH_FIELDS];
var isBashField = (field) => BASH_FIELDS.some((each) => each === field);
var isZshField = (field) => ZSH_FIELDS.some((each) => each === field);
function stateOf(options, field) {
  if (options.variant === "zsh")
    return isZshField(field) ? options[field] : void 0;
  return isBashField(field) ? options[field] : void 0;
}
function write(options, field, state) {
  if (options.variant === "zsh")
    return isZshField(field) ? { ...options, [field]: state } : options;
  return isBashField(field) ? { ...options, [field]: state } : options;
}
function zip(a, b, state) {
  let options = a;
  for (const field of ALL_FIELDS) {
    const x = stateOf(a, field);
    const y = stateOf(b, field);
    if (x !== void 0 && y !== void 0)
      options = write(options, field, state(x, y));
  }
  return options;
}
var sameOptions = (a, b) => a.variant === b.variant && ALL_FIELDS.every((field) => stateOf(a, field) === stateOf(b, field));
var joinOptions = (a, b) => zip(a, b, (x, y) => x === y ? x : null);
var forgetOptions = (options) => zip(options, options, () => null);
var ZSH_DEFAULTS = {
  variant: "zsh",
  allexport: false,
  errexit: false,
  chaseLinks: false,
  chaseDots: false,
  cdableVars: false,
  localOptions: false,
  shOptionLetters: false,
  rcs: true,
  shWordSplit: false,
  globSubst: false,
  privileged: false
};
function defaults(variant) {
  if (variant === "zsh")
    return ZSH_DEFAULTS;
  return {
    variant,
    allexport: false,
    errexit: false,
    physical: false,
    posix: variant === "posix",
    cdableVars: false,
    lastpipe: false,
    sourcepath: true,
    privileged: false
  };
}
function startOptions(variant, environment) {
  const options = defaults(variant);
  if (!isBashOptions(options))
    return options;
  const read2 = (name) => {
    const value = environment.variables.get(name);
    if (value?.kind === "unset" || value === void 0 && environment.rest === "unset")
      return () => false;
    if (value?.kind !== "set")
      return () => null;
    const names = value.value.split(":");
    return (option) => names.includes(option);
  };
  const shellopts = read2("SHELLOPTS");
  const bashopts = read2("BASHOPTS");
  const posixly = environment.variables.get("POSIXLY_CORRECT");
  const turns = (on) => {
    if (on === false)
      return false;
    return on === true && variant === "bash" ? true : null;
  };
  const posixSet = turns(shellopts("posix"));
  let posix = false;
  if (variant === "posix" || posixSet === true || posixly?.kind === "set")
    posix = true;
  else if (posixSet === null || given(posixly, environment.rest))
    posix = null;
  return {
    ...options,
    allexport: turns(shellopts("allexport")),
    errexit: turns(shellopts("errexit")),
    physical: turns(shellopts("physical")),
    posix,
    cdableVars: turns(bashopts("cdable_vars")),
    lastpipe: turns(bashopts("lastpipe")),
    privileged: turns(shellopts("privileged"))
  };
}
function flagged(start, flags) {
  const options = flags(start);
  if (options.variant === "zsh")
    return options;
  if (start.variant === "zsh")
    return options;
  const own = flags(defaults(start.variant));
  if (!isBashOptions(own))
    return options;
  const plain = (given2, set) => {
    if (given2 === true)
      return true;
    return given2 === null && set !== true ? null : set;
  };
  const privileged = plain(start.privileged, options.privileged);
  const keep = (field) => {
    const given2 = start[field];
    if (given2 === false || privileged === false)
      return plain(given2, options[field]);
    return own[field] === true ? true : null;
  };
  return {
    ...options,
    privileged,
    allexport: keep("allexport"),
    errexit: keep("errexit"),
    physical: keep("physical"),
    posix: keep("posix"),
    cdableVars: keep("cdableVars"),
    lastpipe: keep("lastpipe"),
    sourcepath: options.sourcepath === start.sourcepath ? start.sourcepath : null
  };
}
var given = (value, rest) => value === void 0 ? rest === "unknown" : value.kind === "unknown" || value.kind === "maybe-unset";
var LETTERS = {
  bash: { a: "allexport", e: "errexit", P: "physical", p: "privileged" },
  posix: { a: "allexport", e: "errexit", P: "physical", p: "privileged" },
  zsh: {
    a: "allexport",
    e: "errexit",
    w: "chaseLinks",
    T: "cdableVars",
    f: "rcs",
    y: "shWordSplit",
    p: "privileged"
  },
  "zsh-sh": { a: "allexport", e: "errexit", p: "privileged" }
};
function named(variant, name, kind) {
  if (variant === "zsh") {
    const plain = name.toLowerCase().replaceAll("_", "");
    const field2 = ZSH_NAMES[plain];
    if (field2 !== void 0)
      return { field: field2, on: true };
    const negated = plain.startsWith("no") ? ZSH_NAMES[plain.slice(2)] : void 0;
    return negated === void 0 ? void 0 : { field: negated, on: false };
  }
  const table = kind === "shopt" ? BASH_SHOPT : BASH_SET;
  const field = table[name];
  return field === void 0 ? void 0 : { field, on: true };
}
var BASH_SET = {
  allexport: "allexport",
  errexit: "errexit",
  physical: "physical",
  posix: "posix",
  privileged: "privileged"
};
var BASH_SHOPT = {
  cdable_vars: "cdableVars",
  lastpipe: "lastpipe",
  sourcepath: "sourcepath"
};
var ZSH_NAMES = {
  allexport: "allexport",
  errexit: "errexit",
  chaselinks: "chaseLinks",
  physical: "chaseLinks",
  shoptionletters: "shOptionLetters",
  chasedots: "chaseDots",
  cdablevars: "cdableVars",
  localoptions: "localOptions",
  rcs: "rcs",
  shwordsplit: "shWordSplit",
  globsubst: "globSubst",
  privileged: "privileged"
};
var setLetter = (options, letter, on) => {
  if (options.variant !== "zsh") {
    const field = LETTERS[options.variant][letter];
    return field === void 0 ? options : write(options, field, on);
  }
  const zsh = LETTERS.zsh[letter];
  const ksh = LETTERS["zsh-sh"][letter];
  const { shOptionLetters } = options;
  if (zsh === ksh || shOptionLetters !== null) {
    const field = shOptionLetters === true ? ksh : zsh;
    return field === void 0 ? options : write(options, field, field === "rcs" ? !on : on);
  }
  let changed = options;
  for (const field of [zsh, ksh])
    if (field !== void 0)
      changed = write(changed, field, null);
  return changed;
};
function setNamed(options, name, on, kind = "set") {
  if (name === null)
    return forgetNamed(options, kind);
  const found = named(options.variant, name, kind);
  if (found === void 0)
    return options;
  const state = found.on === on;
  const dashLacks = options.variant === "posix" && kind !== "set";
  return write(options, found.field, dashLacks && stateOf(options, found.field) !== state ? null : state);
}
function forgetNamed(options, kind) {
  if (!isBashOptions(options))
    return forgetOptions(options);
  return kind === "shopt" ? {
    ...options,
    cdableVars: null,
    lastpipe: null,
    sourcepath: null
  } : {
    ...options,
    allexport: null,
    errexit: null,
    physical: null,
    posix: null,
    privileged: null
  };
}
function restored(saved, now) {
  if (isBashOptions(saved) && isBashOptions(now))
    return {
      ...saved,
      cdableVars: now.cdableVars,
      lastpipe: now.lastpipe,
      sourcepath: now.sourcepath
    };
  return saved;
}
function chases(options) {
  if (options.variant !== "zsh")
    return { links: options.physical, dots: options.physical };
  const { chaseLinks, chaseDots } = options;
  let dots = null;
  if (chaseLinks === true || chaseDots === true)
    dots = true;
  else if (chaseLinks === false && chaseDots === false)
    dots = false;
  return { links: chaseLinks, dots };
}

// ../../../../node_modules/@zukhruf/shell/dist/maintained.js
var UNTRACKED = { start: "unknown" };
function tracked(rows, name) {
  const row = rows.get(name);
  return row?.start === "unknown" ? void 0 : row;
}
var START_RULES = [
  "kept",
  "exported",
  "given"
];
function maintained(starts2, untracked, facts) {
  const rows = /* @__PURE__ */ new Map();
  for (const start of START_RULES)
    for (const name of starts2[start] ?? [])
      rows.set(name, {
        start,
        written: "stored",
        passed: "scope",
        moved: "kept"
      });
  const change = (name, fact) => {
    const row = rows.get(name);
    if (row === void 0)
      throw new Error(`${name} has no StartRule`);
    rows.set(name, { ...row, ...fact });
  };
  for (const name of facts.replaced ?? [])
    change(name, { written: "replaced" });
  for (const passed of ["program", "forked-program", "level"])
    for (const name of facts.passed?.[passed] ?? [])
      change(name, { passed });
  for (const name of facts.moved?.exported ?? [])
    change(name, { moved: "exported" });
  return new Map([
    ...untracked.map((name) => [name, UNTRACKED]),
    ...rows
  ]);
}
var BASH = maintained({
  kept: [
    "BASH_ALIASES",
    "BASH_ARGC",
    "BASH_ARGV",
    "BASH_CMDS",
    "BASH_LINENO",
    "BASH_LOADABLES_PATH",
    "BASH_SOURCE",
    "DIRSTACK",
    "EUID",
    "GROUPS",
    "HOSTNAME",
    "HOSTTYPE",
    "MACHTYPE",
    "OSTYPE",
    "PATH",
    "PS4",
    "SHELL",
    "TERM",
    "UID",
    // bash's `_` is its own path where its environment gives none, and exported only as
    // given: each command it runs gets the program's path (see Passed), `exec` the
    // exported `_` (probed: `env -i _=/g bash -c 'exec env'` prints `_=/g`, `env -i bash
    // -c 'exec env'` none).
    "_"
  ],
  // bash starts with OLDPWD exported, unset where its environment gives none (variables.c
  // initialize_shell_variables binds it with att_exported and att_invisible).
  exported: ["PWD", "SHLVL", "OLDPWD"]
}, [
  "BASH",
  "BASHPID",
  "BASH_ARGV0",
  "BASH_COMMAND",
  "BASH_EXECUTION_STRING",
  "BASH_MONOSECONDS",
  "BASH_SUBSHELL",
  "BASH_VERSINFO",
  "BASH_VERSION",
  "COMP_WORDBREAKS",
  "EPOCHREALTIME",
  "EPOCHSECONDS",
  "HISTCMD",
  "LINENO",
  "OPTERR",
  "OPTIND",
  "PPID",
  "PS1",
  "PS2",
  "RANDOM",
  "SECONDS",
  "SRANDOM"
], {
  replaced: ["EUID", "GROUPS", "UID", "_"],
  passed: { "forked-program": ["_"], level: ["SHLVL"] }
});
var DASH = maintained({
  kept: ["LINENO", "PATH", "PS1", "PS2", "PS4"],
  exported: ["PWD"],
  given: ["OLDPWD"]
}, ["OPTIND", "PPID"], { moved: { exported: ["PWD", "OLDPWD"] } });
var ZSH = maintained({
  kept: [
    "CDPATH",
    "COLUMNS",
    "FIGNORE",
    "FPATH",
    "FUNCNEST",
    "HISTSIZE",
    "HOST",
    "KEYTIMEOUT",
    "LINES",
    "LISTMAX",
    "MAILCHECK",
    "MAILPATH",
    "MANPATH",
    "NULLCMD",
    "OPTARG",
    "PATH",
    "PROMPT",
    "PROMPT2",
    "PROMPT3",
    "PROMPT4",
    "PS1",
    "PS2",
    "PS3",
    "PS4",
    "PSVAR",
    "READNULLCMD",
    "SAVEHIST",
    "SPROMPT",
    "TIMEFMT",
    "TMPPREFIX",
    "WATCH",
    "WORDCHARS",
    "cdpath",
    "fignore",
    "fpath",
    "histchars",
    "mailpath",
    "manpath",
    "module_path",
    "path",
    "pipestatus",
    "prompt",
    "psvar",
    "signals",
    "status",
    "watch",
    "zsh_eval_context"
  ],
  exported: ["PWD", "OLDPWD", "SHLVL", "_", "HOME", "LOGNAME"]
}, [
  "ARGC",
  "CPUTYPE",
  "EGID",
  "EUID",
  "GID",
  "HISTCHARS",
  "HISTCMD",
  "KEYBOARD_HACK",
  "LINENO",
  "MACHTYPE",
  "MODULE_PATH",
  "OPTIND",
  "OSTYPE",
  "PPID",
  "RANDOM",
  "SECONDS",
  "TRY_BLOCK_ERROR",
  "TRY_BLOCK_INTERRUPT",
  "TTY",
  "TTYIDLE",
  "UID",
  "USERNAME",
  "VENDOR",
  "ZSH_ARGZERO",
  "ZSH_EVAL_CONTEXT",
  "ZSH_EXECUTION_STRING",
  "ZSH_NAME",
  "ZSH_PATCHLEVEL",
  "ZSH_SUBSHELL",
  "ZSH_VERSION"
], {
  // `_` is PM_READONLY (Src/params.c special_params).
  replaced: ["_"],
  passed: { program: ["_"], level: ["SHLVL"] },
  moved: { exported: ["PWD", "OLDPWD"] }
});
var MAINTAINED = {
  bash: [BASH],
  posix: [BASH, DASH],
  zsh: [ZSH]
};
var replaced = (variant, name) => MAINTAINED[variant].some((rows) => {
  const row = rows.get(name);
  return row !== void 0 && (row.start === "unknown" || row.written === "replaced");
});
function movedExport(variant, name) {
  const shells = MAINTAINED[variant];
  const exports = shells.filter((rows) => tracked(rows, name)?.moved === "exported").length;
  if (exports === 0)
    return void 0;
  return exports === shells.length ? "all" : "some";
}

// ../../../../node_modules/@zukhruf/shell/dist/variables.js
var UNSET = {
  set: void 0,
  exported: void 0,
  integer: void 0,
  nameref: void 0
};
var UNLISTED_ORDER = ["unset", "set", "exported"];
var weaker = (a, b) => UNLISTED_ORDER.indexOf(a) > UNLISTED_ORDER.indexOf(b) ? a : b;
var sameList = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);
var sameElements = (a, b) => a === void 0 || b === void 0 ? a === b : sameList(a, b);
var sameSetting = (a, b) => a === void 0 || b === void 0 ? a === b : a.paths === b.paths && a.text === b.text && sameElements(a.elements, b.elements);
var sameVariable = (a, b) => sameSetting(a.set, b.set) && a.exported === b.exported && a.integer === b.integer && a.nameref === b.nameref;
var joinExported = (a, b) => a === b ? a : "some";
function joinVariable(a, b) {
  const set = a.set === void 0 && b.set === void 0 ? void 0 : {
    paths: a.set?.paths === "all" && b.set?.paths === "all" ? "all" : "some",
    text: a.set !== void 0 && a.set.text === b.set?.text ? a.set.text : null,
    elements: a.set?.elements !== void 0 && b.set?.elements !== void 0 && sameList(a.set.elements, b.set.elements) ? a.set.elements : void 0
  };
  return {
    set,
    exported: joinExported(a.exported, b.exported),
    integer: a.integer === b.integer ? a.integer : "some",
    nameref: a.nameref === b.nameref ? a.nameref : null
  };
}
var isUnset = (variable) => variable.set === void 0 && variable.exported === void 0 && variable.integer === void 0 && variable.nameref === void 0;
var Variables = class _Variables {
  #listed;
  #unset;
  unlisted;
  constructor(listed, unlisted, unset2 = []) {
    this.#listed = /* @__PURE__ */ new Map();
    this.#unset = /* @__PURE__ */ new Set();
    this.unlisted = unlisted;
    for (const name of unset2)
      this.unset(name);
    for (const [name, variable] of listed)
      this.put(name, variable);
  }
  // What the walk knows of the variable `name`: UNSET when it holds no fact of it.
  get(name) {
    return this.#listed.get(name) ?? UNSET;
  }
  // The text of `name` where a path sets it (null when the walk does not know it), or
  // undefined when no path sets it.
  value(name) {
    return this.#listed.get(name)?.set?.text;
  }
  // The variable that a read of or a write to `name` reaches: the one a nameref names, past a
  // nameref that names another (`declare -n r=x` makes `r=git` write x). Null when the walk
  // does not know it: a nameref of unknown target, or a loop of namerefs.
  target(name) {
    const seen = /* @__PURE__ */ new Set();
    let at = name;
    for (let named3 = this.get(at).nameref; named3 !== void 0; named3 = this.get(at).nameref) {
      if (named3 === null || seen.has(at))
        return null;
      seen.add(at);
      at = named3;
    }
    return at;
  }
  // Whether some path may export `name`: by its name, or through the rest where a name
  // the walk does not know may have been exported.
  mayExport(name) {
    return this.#listed.get(name)?.exported !== void 0 || this.unlisted === "exported";
  }
  // Whether no path sets `name` and nothing the walk did not read may have: unset on every
  // path where `unlisted` is `unset`, or unset by name since.
  surelyUnset(name) {
    return this.#listed.get(name)?.set === void 0 && (this.unlisted === "unset" || this.#unset.has(name));
  }
  // The names unset by name where any other may be set (see #unset).
  unsetNames() {
    return [...this.#unset];
  }
  put(name, variable) {
    this.#unset.delete(name);
    if (isUnset(variable))
      this.#listed.delete(name);
    else
      this.#listed.set(name, variable);
  }
  // Removes the variable `name`, with its export and attributes: it is unset on every path.
  unset(name) {
    this.#listed.delete(name);
    if (this.unlisted !== "unset")
      this.#unset.add(name);
  }
  // A write the walk cannot name may have set any variable, those unset by name too.
  forgetUnset() {
    this.#unset.clear();
  }
  update(name, change) {
    this.put(name, change(this.get(name)));
  }
  // Each name the walk holds a fact of.
  names() {
    return [...this.#listed.keys()];
  }
  // The text of each variable some path sets, as a place gives its shell variables.
  texts() {
    return new Map([...this.#listed].flatMap(([name, { set }]) => set === void 0 ? [] : [[name, set.text]]));
  }
  clone() {
    return new _Variables(this.#listed, this.unlisted, this.#unset);
  }
  same(other) {
    return this.unlisted === other.unlisted && this.#unset.size === other.#unset.size && [...this.#unset].every((name) => other.#unset.has(name)) && this.#listed.size === other.#listed.size && [...this.#listed].every(([name, variable]) => {
      const theirs = other.#listed.get(name);
      return theirs !== void 0 && sameVariable(variable, theirs);
    });
  }
  // The variables where the paths of `this` and `other` meet: each joined (see
  // joinVariable), what every other name is the weaker of the two, and unset by name each
  // that both paths leave surely unset.
  join(other) {
    const surelyAbsent = (variables, name) => !variables.#listed.has(name) && variables.surelyUnset(name);
    return new _Variables([.../* @__PURE__ */ new Set([...this.#listed.keys(), ...other.#listed.keys()])].map((name) => [name, joinVariable(this.get(name), other.get(name))]), weaker(this.unlisted, other.unlisted), [.../* @__PURE__ */ new Set([...this.#unset, ...other.#unset])].filter((name) => surelyAbsent(this, name) && surelyAbsent(other, name)));
  }
};

// ../../../../node_modules/@zukhruf/shell/dist/scope.js
var exportedFunction = (name) => `BASH_FUNC_${name}%%`;
var exportedName = (variable) => /^BASH_FUNC_(.+)%%$/s.exec(variable)?.[1];
var plainVariable = (set, exported) => ({
  set,
  exported,
  integer: void 0,
  nameref: void 0
});
function givenExport(given2) {
  if (given2 === void 0)
    return void 0;
  return given2.kind === "maybe-unset" ? "some" : "all";
}
var givenVariable = (given2) => plainVariable({
  paths: given2.kind === "maybe-unset" ? "some" : "all",
  text: given2.kind === "set" ? given2.value : null,
  elements: void 0
}, givenExport(given2));
function startVariable(rule, given2, own) {
  switch (rule) {
    case void 0:
    case "given":
      return given2 === void 0 ? UNSET : givenVariable(given2);
    case "kept":
      if (given2 === void 0)
        return plainVariable(own, void 0);
      return given2.kind === "maybe-unset" ? plainVariable({ paths: "all", text: null, elements: void 0 }, "some") : givenVariable(given2);
    case "unknown":
      return plainVariable(own, given2 === void 0 ? void 0 : "some");
  }
}
function startExports(variant, values3, exports) {
  const unknown = { kind: "unknown" };
  exports.set("PWD", unknown);
  for (const name of variant === "zsh" ? ["SHLVL", "_"] : ["SHLVL"]) {
    const given2 = exports.get(name);
    const value = variant !== "posix" || given2 !== void 0 && given2.kind !== "maybe-unset" ? unknown : { kind: "maybe-unset" };
    values3.set(name, value);
    exports.set(name, value);
  }
  if (variant !== "zsh")
    return;
  const pwd = values3.get("PWD");
  if (pwd === void 0)
    throw new Error("zsh sets OLDPWD to PWD, which has no value");
  values3.set("OLDPWD", pwd);
  exports.set("OLDPWD", unknown);
  for (const name of ["HOME", "LOGNAME"]) {
    const given2 = exports.get(name);
    if (given2 === void 0 || given2.kind === "maybe-unset") {
      values3.set(name, unknown);
      exports.set(name, unknown);
    }
  }
}
function startScope(cwd, environment, variant, parent) {
  const imports = variant === "bash" || variant === "posix";
  const imported = /* @__PURE__ */ new Map();
  const exports = /* @__PURE__ */ new Map();
  const unset2 = [];
  for (const [variable, value] of environment.variables) {
    if (value.kind === "unset") {
      unset2.push(variable);
      continue;
    }
    const name = imports ? exportedName(variable) : void 0;
    if (name === void 0)
      exports.set(variable, value);
    else
      imported.set(name, value.kind === "maybe-unset" ? "some" : "all");
  }
  const ifs = exports.get("IFS");
  exports.delete("IFS");
  const values3 = new Map(exports);
  values3.set("IFS", { kind: "set", value: DEFAULT_IFS });
  if (ifs !== void 0 && imports)
    exports.set("IFS", ifs);
  const environmentPwd = exports.get("PWD");
  const keeps = environmentPwd === void 0 ? environment.rest === "unset" || unset2.includes("PWD") : environmentPwd.kind === "set" && environmentPwd.value === cwd;
  values3.set("PWD", cwd === null || !keeps ? { kind: "unknown" } : { kind: "set", value: cwd });
  const options = startOptions(variant, environment);
  if (isBashOptions(options) && options.posix !== false && !exports.has("POSIXLY_CORRECT") && (environment.rest === "unset" || unset2.includes("POSIXLY_CORRECT")))
    values3.set("POSIXLY_CORRECT", options.posix === true && variant === "bash" ? { kind: "set", value: "y" } : { kind: "maybe-unset" });
  if (variant === "bash" || variant === "posix")
    for (const mirror of ["SHELLOPTS", "BASHOPTS"])
      values3.set(mirror, variant === "bash" || exports.has(mirror) ? { kind: "unknown" } : { kind: "maybe-unset" });
  if (exports.has("OLDPWD")) {
    values3.set("OLDPWD", { kind: "maybe-unset" });
    exports.set("OLDPWD", { kind: "maybe-unset" });
  }
  startExports(variant, values3, exports);
  const empty = variant === "zsh" && environment.rest === "unset";
  const own = (name) => ({
    paths: "all",
    text: empty && name === "CDPATH" ? "" : null,
    elements: empty && name === "cdpath" ? [] : void 0
  });
  const shells = MAINTAINED[variant];
  const exported = (rows, name) => rows.get(name)?.start === "exported";
  const starts2 = new Set(shells.flatMap((rows) => [...rows.keys()].filter((name) => !shells.some((other) => exported(other, name)))));
  const variables = new Variables([
    ...[...values3].filter(([name]) => !starts2.has(name)).map(([name, value]) => {
      const given2 = exports.get(name);
      return [
        name,
        {
          ...givenVariable(value),
          exported: givenExport(given2)
        }
      ];
    }),
    ...[...starts2].map((name) => [
      name,
      shells.map((rows) => {
        const rule = rows.get(name)?.start;
        return startVariable(rule === "exported" ? void 0 : rule, exports.get(name), own(name));
      }).reduce(joinVariable)
    ])
  ], environment.rest === "unknown" ? "exported" : "unset", unset2);
  if (variant === "bash" || variant === "posix")
    variables.update("OLDPWD", (variable) => ({
      ...variable,
      exported: variant === "bash" || variable.exported === "all" ? "all" : "some"
    }));
  return {
    environment: { parent },
    cwd,
    positional: null,
    variables,
    aliases: /* @__PURE__ */ new Map(),
    functions: new Map([...imported].map(([name, paths]) => [name, { kind: "unknown", paths }])),
    exportedFunctions: imported,
    exit: /* @__PURE__ */ new Set(),
    locals: [],
    shadowed: /* @__PURE__ */ new Set(),
    unaliased: /* @__PURE__ */ new Map(),
    unknownAliases: null,
    options,
    importsAny: imports && environment.rest === "unknown",
    passedIFS: imports ? void 0 : ifs,
    execStdin: false
  };
}
var clone = (scope) => ({
  environment: scope.environment,
  cwd: scope.cwd,
  positional: scope.positional,
  variables: scope.variables.clone(),
  aliases: new Map(scope.aliases),
  functions: new Map(scope.functions),
  exportedFunctions: new Map(scope.exportedFunctions),
  exit: new Set(scope.exit),
  locals: scope.locals.map((frame) => ({
    hidden: new Map(frame.hidden),
    unnamed: frame.unnamed,
    restores: frame.restores,
    positional: frame.positional
  })),
  shadowed: scope.shadowed,
  unaliased: new Map(scope.unaliased),
  unknownAliases: scope.unknownAliases,
  options: scope.options,
  importsAny: scope.importsAny,
  passedIFS: scope.passedIFS,
  execStdin: scope.execStdin
});
var sameEach = (a, b, same2) => a.size === b.size && [...a].every(([name, x]) => {
  const y = b.get(name);
  return y !== void 0 && same2(x, y);
});
var sameReady = (a, b) => sameEach(a, b, (x, y) => x === y);
var sameAlias = (a, b) => a.text === b.text && sameReady(a.ready, b.ready);
var sameTrap = (a, b) => a.action === b.action && a.filtered === b.filtered;
var sameDeclaration = (a, b) => a === b || a.script.variant === b.script.variant && a.source.equals(b.source) && a.body.start === b.body.start && a.body.end === b.body.end && sameEach(a.aliases, b.aliases, sameAlias);
var sameFunction = (a, b) => a.kind === "unknown" || b.kind === "unknown" ? a.kind === "unknown" && b.kind === "unknown" && a.paths === b.paths : a.kind === b.kind && sameDeclaration(a.declaration, b.declaration);
var sameHidden = (a, b) => a === null || b === null ? a === b : sameVariable(a, b);
var sameSet = (a, b) => a.size === b.size && a.isSubsetOf(b);
var joinHidden = (a, b) => a === null || b === null ? null : joinVariable(a, b);
var sameRestores = (a, b) => a === null || b === null ? a === b : a.paths === b.paths && sameOptions(a.saved, b.saved);
var sameFrame = (a, b) => samePositional(a.positional, b.positional) && sameRestores(a.restores, b.restores) && sameEach(a.hidden, b.hidden, sameHidden) && (a.unnamed === null || b.unnamed === null ? a.unnamed === b.unnamed : sameEach(a.unnamed, b.unnamed, sameHidden));
var sameTraps = (a, b) => [...a].every((x) => [...b].some((y) => sameTrap(x, y))) && [...b].every((y) => [...a].some((x) => sameTrap(x, y)));
var samePositional = (a, b) => a === null || b === null ? a === b : a.length === b.length && a.every((value, i) => value === b[i]);
var joinPositional = (a, b) => b === null || a?.length !== b.length ? null : samePositional(a, b) ? a : a.map((value, i) => value === b[i] ? value : null);
var same = (a, b) => a.cwd === b.cwd && samePositional(a.positional, b.positional) && a.variables.same(b.variables) && sameEach(a.aliases, b.aliases, sameAlias) && sameEach(a.functions, b.functions, sameFunction) && sameEach(a.exportedFunctions, b.exportedFunctions, (x, y) => x === y) && sameTraps(a.exit, b.exit) && a.locals.length === b.locals.length && a.locals.every((frame, i) => sameFrame(frame, nth(b.locals, i))) && ("since" in a.shadowed || "since" in b.shadowed ? "since" in a.shadowed && "since" in b.shadowed && sameReady(a.shadowed.since, b.shadowed.since) : sameSet(a.shadowed, b.shadowed)) && sameEach(a.unaliased, b.unaliased, sameReady) && (a.unknownAliases === null || b.unknownAliases === null ? a.unknownAliases === b.unknownAliases : sameReady(a.unknownAliases, b.unknownAliases)) && sameOptions(a.options, b.options) && a.importsAny === b.importsAny && samePassed(a.passedIFS, b.passedIFS) && a.execStdin === b.execStdin;
var samePassed = (a, b) => a === void 0 || b === void 0 ? a === b : a.kind === b.kind && (a.kind !== "set" || b.kind === "set" && a.value === b.value);
function joinEach(a, b, same2, differ) {
  const joined2 = /* @__PURE__ */ new Map();
  for (const name of /* @__PURE__ */ new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(name);
    const y = b.get(name);
    const value = x !== void 0 && y !== void 0 && same2(x, y) ? x : differ(x, y);
    if (value !== void 0)
      joined2.set(name, value);
  }
  return joined2;
}
function joinRestores(a, b) {
  if (a === null || b === null) {
    const saved = a ?? b;
    return saved && { saved: saved.saved, paths: "some" };
  }
  return {
    saved: joinOptions(a.saved, b.saved),
    paths: a.paths === "all" && b.paths === "all" ? "all" : "some"
  };
}
function joinFrame(a, b) {
  const unnamed = a.unnamed === null || b?.unnamed == null ? a.unnamed ?? b?.unnamed ?? null : joinEach(a.unnamed, b.unnamed, sameHidden, (x, y) => joinHidden(x ?? UNSET, y ?? UNSET));
  return {
    hidden: joinEach(a.hidden, b?.hidden ?? /* @__PURE__ */ new Map(), sameHidden, () => null),
    unnamed,
    restores: joinRestores(a.restores, b?.restores ?? null),
    positional: b === void 0 ? a.positional : joinPositional(a.positional, b.positional)
  };
}
function joinReady(a, b) {
  return new Map([...a].flatMap(([script, line]) => {
    const other = b.get(script);
    return other === void 0 ? [] : [[script, Math.min(line, other)]];
  }));
}
function joinRemoved(a, b) {
  return new Map([.../* @__PURE__ */ new Set([...a.keys(), ...b.keys()])].map((script) => [
    script,
    Math.max(a.get(script) ?? -Infinity, b.get(script) ?? -Infinity)
  ]));
}
function joinShadowed(a, b) {
  if ("since" in a && "since" in b)
    return { since: joinReady(a.since, b.since) };
  if ("since" in a)
    return a;
  if ("since" in b)
    return b;
  return a.union(b);
}
var everyPath = (f) => f !== void 0 && (f.kind === "declared" || f.kind === "unknown" && f.paths === "all");
function joinFunction(x, y) {
  const paths = everyPath(x) && everyPath(y) ? "all" : "some";
  if (x?.kind === "unknown" || y?.kind === "unknown")
    return { kind: "unknown", paths };
  const declared = x ?? y;
  if (declared === void 0)
    throw new Error("two paths join a function that neither declares");
  if (x !== void 0 && y !== void 0 && !sameDeclaration(x.declaration, y.declaration))
    return { kind: "unknown", paths };
  return {
    kind: x?.kind === "redefinable" || y?.kind === "redefinable" ? "redefinable" : "maybe",
    declaration: declared.declaration
  };
}
function join(a, b) {
  if (a === void 0)
    return b;
  if (b === void 0)
    return a;
  return {
    // Paths that meet run in one shell.
    environment: a.environment,
    cwd: a.cwd === b.cwd ? a.cwd : null,
    positional: joinPositional(a.positional, b.positional),
    variables: a.variables.join(b.variables),
    aliases: joinEach(a.aliases, b.aliases, sameAlias, (x, y) => x === void 0 || y === void 0 ? x ?? y : {
      text: x.text === y.text ? x.text : null,
      ready: joinReady(x.ready, y.ready),
      definedIn: x.definedIn
    }),
    functions: joinEach(a.functions, b.functions, sameFunction, joinFunction),
    exportedFunctions: joinEach(a.exportedFunctions, b.exportedFunctions, (x, y) => x === y, () => "some"),
    exit: /* @__PURE__ */ new Set([
      ...a.exit,
      ...[...b.exit].filter((y) => ![...a.exit].some((x) => sameTrap(x, y)))
    ]),
    locals: a.locals.map((frame, i) => joinFrame(frame, b.locals[i])),
    shadowed: joinShadowed(a.shadowed, b.shadowed),
    unaliased: joinEach(a.unaliased, b.unaliased, sameReady, (x, y) => x === void 0 || y === void 0 ? void 0 : joinRemoved(x, y)),
    unknownAliases: a.unknownAliases === null || b.unknownAliases === null ? a.unknownAliases ?? b.unknownAliases : joinReady(a.unknownAliases, b.unknownAliases),
    options: joinOptions(a.options, b.options),
    importsAny: a.importsAny || b.importsAny,
    // Both paths start from one environment: they pass on its IFS, or one stopped.
    passedIFS: samePassed(a.passedIFS, b.passedIFS) ? a.passedIFS : { kind: "maybe-unset" },
    execStdin: a.execStdin || b.execStdin
  };
}

// ../../../../node_modules/@zukhruf/shell/dist/environment.js
var UNKNOWN3 = { kind: "unknown" };
var MAYBE_UNSET = { kind: "maybe-unset" };
var UNSET_VALUE = { kind: "unset" };
function joinValues(a, b) {
  if (a === void 0 && b === void 0)
    return void 0;
  if (a?.kind === "set" && b?.kind === "set" && a.value === b.value)
    return a;
  const kinds = [a?.kind ?? "unset", b?.kind ?? "unset"];
  if (kinds.every((kind) => kind === "unset"))
    return UNSET_VALUE;
  return kinds.some((kind) => kind === "unset" || kind === "maybe-unset") ? MAYBE_UNSET : UNKNOWN3;
}
var textValue = (text) => text === null ? UNKNOWN3 : { kind: "set", value: text };
var contexts = (scope, name) => scope.options.variant === "zsh" ? [
  {
    held: scope.variables.get(name),
    maybe: scope.locals.some((frame) => frame.unnamed !== null && !frame.hidden.has(name))
  }
] : [
  { held: scope.variables.get(name), maybe: false },
  ...scope.locals.toReversed().flatMap((frame) => {
    const held = frame.hidden.get(name);
    if (held !== void 0)
      return [{ held, maybe: false }];
    return frame.unnamed === null ? [] : [{ held: frame.unnamed.get(name) ?? UNSET, maybe: true }];
  })
];
function contextValue([context, ...outer], unlisted) {
  if (context === void 0)
    return void 0;
  const below = () => contextValue(outer, unlisted);
  const { held, maybe } = context;
  const own = () => {
    if (held === null)
      return MAYBE_UNSET;
    if (held.exported === void 0) {
      const inherited = below();
      return held.set === void 0 || unlisted !== "exported" || inherited === void 0 ? inherited : joinValues(textValue(held.set.text), inherited);
    }
    if (held.set === void 0) {
      const inherited = below();
      return unlisted === "unset" || unlisted === "exported" && inherited === void 0 ? inherited : joinValues(UNKNOWN3, inherited);
    }
    const value = textValue(held.set.text);
    return held.exported === "all" && held.set.paths === "all" ? value : joinValues(value, below());
  };
  return maybe ? joinValues(below(), own()) : own();
}
function exportedEnvironment(scope) {
  const variables = /* @__PURE__ */ new Map();
  const names = /* @__PURE__ */ new Set([
    ...scope.variables.names(),
    ...scope.locals.flatMap((frame) => [
      ...frame.hidden.keys(),
      ...frame.unnamed?.keys() ?? []
    ])
  ]);
  for (const name of names) {
    const value = contextValue(contexts(scope, name), scope.variables.unlisted);
    if (value !== void 0)
      variables.set(name, value);
  }
  if (scope.variables.unlisted === "exported")
    for (const name of scope.variables.unsetNames()) {
      const value = contextValue(contexts(scope, name), scope.variables.unlisted);
      variables.set(name, value ?? UNSET_VALUE);
    }
  for (const [name, paths] of scope.exportedFunctions)
    variables.set(exportedFunction(name), paths === "all" ? UNKNOWN3 : MAYBE_UNSET);
  if (isBashOptions(scope.options)) {
    for (const mirror of ["SHELLOPTS", "BASHOPTS"])
      if (variables.get(mirror)?.kind === "set")
        variables.set(mirror, UNKNOWN3);
  }
  if (scope.passedIFS !== void 0)
    variables.set("IFS", !scope.variables.mayExport("IFS") ? scope.passedIFS : MAYBE_UNSET);
  return {
    variables,
    rest: scope.variables.unlisted === "exported" ? "unknown" : "unset"
  };
}
function passMaintained(variables, variant, exec) {
  const shells = MAINTAINED[variant];
  const names = new Set(shells.flatMap((rows) => [...rows].flatMap(([name, row]) => row.start === "unknown" || row.passed === "scope" ? [] : [name])));
  for (const name of names) {
    const scoped = variables.get(name);
    const value = shells.map((rows) => {
      const row = tracked(rows, name);
      if (row === void 0)
        return scoped;
      switch (row.passed) {
        case "scope":
          return scoped;
        case "program":
          return UNKNOWN3;
        case "forked-program":
          return exec ? scoped : UNKNOWN3;
        case "level":
          return exec ? UNKNOWN3 : joinValues(UNKNOWN3, scoped);
      }
    }).reduce(joinValues);
    if (value === void 0)
      variables.delete(name);
    else
      variables.set(name, value);
  }
}
function localPlace(cwd, environment, scope) {
  return {
    kind: "local",
    cwd,
    environment,
    variables: scope.variables.texts()
  };
}

// ../../../../node_modules/@zukhruf/shell/dist/variable-writes.js
var target = (scope, name) => scope.variables.target(name);
function setVariable(scope, name, value) {
  storeVariable(scope, name, (variable) => stored(scope, variable, value, () => integerValue(scope, value)));
}
function stored(scope, variable, value, number) {
  const { integer: integer2 } = scope.variables.get(variable);
  if (integer2 === void 0)
    return value;
  const evaluated = number();
  return integer2 === "all" || evaluated === value ? evaluated : null;
}
function storeVariable(scope, name, stored2) {
  const variable = target(scope, name);
  if (variable === null) {
    forgetAll(scope);
    return;
  }
  const written = stored2(variable);
  const text = replaced(scope.options.variant, variable) ? null : written;
  scope.variables.update(variable, (held) => ({
    ...held,
    set: { paths: "all", text, elements: void 0 },
    exported: writtenExport(held.exported, scope.options.allexport, scope.variables.unlisted)
  }));
}
var writtenExport = (exported, allexport, unlisted = "unset") => allexport === true ? "all" : allexport === null && exported === void 0 && unlisted !== "exported" ? "some" : exported;
var anyExport = (exported, unexport) => (unexport ? exported !== void 0 : exported !== "all") ? "some" : exported;
var anyUnexport = (exported) => exported && "some";
function exportWritten(exported, name, allexport) {
  const paths = writtenExport(exported.get(name), allexport);
  if (paths !== void 0)
    exported.set(name, paths);
}
function exportAny(exported, names, unexport) {
  for (const name of names) {
    const paths = anyExport(exported.get(name), unexport);
    if (paths !== void 0)
      exported.set(name, paths);
  }
}
var withText = (variable, text) => ({
  ...variable,
  set: {
    paths: variable.set?.paths ?? "all",
    text,
    elements: variable.set?.elements
  }
});
function forget(scope, name) {
  setVariable(scope, name, null);
}
function forgetNumber(scope, name) {
  storeVariable(scope, name, () => null);
}
function elementName(word) {
  const element = /^([a-z_]\w*)\[(.*)\]$/is.exec(word ?? "");
  return element === null ? null : { name: nth(element, 1), index: nth(element, 2) };
}
var NAME_DEPTH = 16;
function holdsNoWrite(scope, text, depth = 0) {
  const value = text.trim();
  if (value === "" || /^(?:0x[\da-f]+|\d+(?:#[\w@]+)?)$/i.test(value))
    return true;
  if (!/^[a-z_]\w*$/i.test(value) || depth === NAME_DEPTH)
    return false;
  if (scope.variables.surelyUnset(value))
    return true;
  const named3 = scope.variables.value(value) ?? null;
  return named3 !== null && holdsNoWrite(scope, named3, depth + 1);
}
function integerValue(scope, value) {
  const text = value?.trim() ?? null;
  if (text === "")
    return "0";
  if (text !== null && DECIMAL.test(text))
    return BigInt.asIntN(64, BigInt(text)).toString();
  if (text === null || !holdsNoWrite(scope, text))
    forgetAll(scope);
  return null;
}
function forgetAll(scope) {
  const { variables } = scope;
  const exports = scope.options.allexport !== false;
  for (const name of variables.names())
    variables.update(name, (variable) => ({
      ...variable,
      set: variable.set && { ...variable.set, text: null, elements: void 0 }
    }));
  variables.unlisted = exports ? "exported" : weaker(variables.unlisted, "set");
  variables.forgetUnset();
}
function writtenValue(scope, name, text, old, append) {
  const value = !append ? text : old == null || text === null ? null : old + text;
  return stored(scope, name, value, () => {
    const number = integerValue(scope, text);
    if (!append)
      return number;
    const before = integerValue(scope, old ?? null);
    return before === null || number === null ? null : BigInt.asIntN(64, BigInt(before) + BigInt(number)).toString();
  });
}
function appendedTo(variables, name) {
  const held = variables.get(name).set;
  if (held !== void 0)
    return held.elements;
  return variables.surelyUnset(name) ? [] : void 0;
}
function assignElements(scope, name, values3, how) {
  const variable = target(scope, name);
  if (variable === null) {
    forgetAll(scope);
    return;
  }
  markWritten(scope, variable);
  writeElements(scope, variable, values3.map((value) => writtenValue(scope, variable, value, void 0, false)), how);
  forgetReplaced(scope, variable);
}
function writeElements(scope, name, stored2, how) {
  const { variables } = scope;
  const held = how === "replace" ? [] : appendedTo(variables, name);
  const elements = held !== void 0 && stored2.every((value) => value !== null) ? how === "append" ? [...held, ...stored2] : [...stored2, ...held.slice(stored2.length)] : void 0;
  variables.update(name, (variable) => {
    const set = how === "append" && variable.set !== void 0 ? variable.set : { paths: "all", text: null, elements: void 0 };
    return { ...variable, set: { ...set, elements } };
  });
}
function markWritten(scope, name) {
  scope.variables.update(name, (variable) => ({
    ...variable,
    set: variable.set && { ...variable.set, paths: "all" },
    exported: writtenExport(variable.exported, scope.options.allexport, scope.variables.unlisted)
  }));
}
function forgetReplaced(scope, name) {
  if (replaced(scope.options.variant, name))
    scope.variables.update(name, (variable) => ({
      ...variable,
      set: variable.set && { ...variable.set, text: null, elements: void 0 }
    }));
}
function assignVariable(walker, assign, scope) {
  if (assign.name === null)
    return;
  const name = target(scope, assign.name.value);
  if (name === null) {
    forgetAll(scope);
    return;
  }
  markWritten(scope, name);
  writeVariable(walker, assign, scope, name);
  forgetReplaced(scope, name);
}
function writeVariable(walker, assign, scope, name) {
  const { variables } = scope;
  if (assign.array !== null) {
    writeElements(scope, name, assign.array.elems.map((element) => {
      const value2 = writtenValue(scope, name, element.value ? wordValue(walker.source, element.value, scope, "element") : "", void 0, false);
      return element.index === null ? value2 : null;
    }), assign.append ? "append" : "replace");
    return;
  }
  const text = assign.value ? wordValue(walker.source, assign.value, scope, "assignment") : "";
  if (assign.index === null) {
    const value2 = writtenValue(scope, name, text, variables.value(name), assign.append);
    variables.update(name, (variable) => ({
      ...variable,
      set: { paths: "all", text: value2, elements: void 0 }
    }));
    return;
  }
  const written = nodeText(walker.source, assign.index);
  if (scope.options.variant === "zsh" || !/^(?:0|[1-9]\d*)$/.test(written)) {
    writtenValue(scope, name, text, void 0, false);
    variables.update(name, (variable) => ({
      ...variable,
      set: { paths: "all", text: null, elements: void 0 }
    }));
    return;
  }
  const index = Number(written);
  const elements = variables.get(name).set?.elements;
  const value = writtenValue(scope, name, text, elements === void 0 ? index === 0 ? variables.value(name) : void 0 : elements[index], assign.append);
  variables.update(name, (variable) => {
    const set = index === 0 ? withText(variable, value).set : variable.set;
    if (elements === void 0)
      return { ...variable, set };
    const kept = value === null || index > elements.length ? void 0 : index < elements.length ? elements.with(index, value) : [...elements, value];
    return { ...variable, set: set && { ...set, elements: kept } };
  });
}
function exportVariable(scope, name) {
  scope.variables.update(name, (variable) => ({
    ...variable,
    exported: "all"
  }));
}
function keepPrefix(walker, assigns, keeps, scope) {
  const held = /* @__PURE__ */ new Map();
  for (const assign of assigns) {
    const name = assign.name === null ? null : target(scope, assign.name.value);
    if (name === null) {
      forgetAll(scope);
      continue;
    }
    if (!held.has(name))
      held.set(name, scope.variables.get(name));
    assignVariable(walker, assign, scope);
    if (keeps.exported !== false)
      scope.variables.update(name, (variable) => ({
        ...variable,
        exported: keeps.exported === true || variable.exported === "all" ? "all" : "some"
      }));
  }
  const posixly = held.has("POSIXLY_CORRECT");
  if (posixly)
    posixFollows(scope);
  if (keeps.kept === true)
    return (ends) => ends;
  return (ends) => {
    for (const at of ends.values()) {
      for (const [name, was] of held)
        at.variables.put(name, joinVariable(was, at.variables.get(name)));
      if (posixly)
        posixFollows(at);
    }
    return ends;
  };
}
function unexportVariable(scope, name) {
  if (name === "IFS" && scope.passedIFS !== void 0 && scope.variables.mayExport(name))
    scope.passedIFS = MAYBE_UNSET;
  scope.variables.update(name, (variable) => ({
    ...variable,
    exported: void 0
  }));
}
function setShellOptions(scope, options) {
  const was = scope.options;
  scope.options = options;
  if (!isBashOptions(options))
    return;
  const before = isBashOptions(was) ? was.posix : void 0;
  if (before === options.posix)
    return;
  if (options.posix === true)
    setVariable(scope, "POSIXLY_CORRECT", "y");
  else
    scope.variables.update("POSIXLY_CORRECT", (variable) => ({
      ...variable,
      set: options.posix === false ? void 0 : { paths: "some", text: null, elements: void 0 }
    }));
}
function posixFollows(scope) {
  const { options } = scope;
  if (!isBashOptions(options))
    return;
  const { set } = scope.variables.get("POSIXLY_CORRECT");
  let bash = null;
  if (set === void 0) {
    if (scope.variables.surelyUnset("POSIXLY_CORRECT"))
      bash = false;
  } else if (set.paths === "all")
    bash = true;
  scope.options = {
    ...options,
    posix: options.variant === "posix" && bash !== true ? null : bash
  };
}

// ../../../../node_modules/@zukhruf/shell/dist/frames.js
function globally(scope, names, clause) {
  for (const frame of scope.locals)
    for (const name of frame.hidden.keys())
      frame.hidden.set(name, null);
  clause();
  for (const name of names)
    scope.variables.update(name, (variable) => withText(variable, null));
}
function hidden(frame, scope, name) {
  const now = scope.variables.get(name);
  return frame.unnamed === null ? now : joinHidden(now, frame.unnamed.get(name) ?? UNSET);
}
function returned(at, gives) {
  const scope = clone(at);
  const frame = scope.locals.pop();
  if (!gives || frame === void 0)
    return scope;
  scope.positional = frame.positional;
  if (frame.restores !== null) {
    const { saved, paths } = frame.restores;
    const { options } = scope;
    const restores = options.variant === "zsh" ? options.localOptions : true;
    const back = restored(saved, options);
    if (restores === true && paths === "all")
      setShellOptions(scope, back);
    else if (restores !== false)
      setShellOptions(scope, joinOptions(back, options));
  }
  for (const [name, was] of frame.hidden)
    reveal(scope, name, was);
  const { unnamed } = frame;
  if (unnamed === null) {
    if (frame.hidden.has("POSIXLY_CORRECT"))
      posixFollows(scope);
    return scope;
  }
  for (const name of /* @__PURE__ */ new Set([...unnamed.keys(), ...scope.variables.names()]))
    if (!frame.hidden.has(name))
      reveal(scope, name, joinHidden(scope.variables.get(name), unnamed.get(name) ?? UNSET));
  posixFollows(scope);
  return scope;
}
function reveal(scope, name, was) {
  if (was === null) {
    scope.variables.update(name, (variable) => ({
      set: { paths: "some", text: null, elements: void 0 },
      exported: "some",
      integer: variable.integer && "some",
      nameref: variable.nameref === void 0 ? void 0 : null
    }));
    return;
  }
  if (was.exported === void 0)
    unexportVariable(scope, name);
  scope.variables.put(name, was);
}

// ../../../../node_modules/@zukhruf/shell/dist/declarations.js
var POSIX_DECLARATIONS = /* @__PURE__ */ new Set([
  "export",
  "readonly",
  "local"
]);
function posixDeclaration(cmd) {
  const [first2, ...words] = cmd.args;
  const variant = first2?.parts.length === 1 ? first2.parts[0] : void 0;
  if (variant?.type !== "Lit" || !POSIX_DECLARATIONS.has(variant.value))
    return null;
  return {
    type: "DeclClause",
    start: cmd.start,
    end: cmd.end,
    variant,
    args: words.map(declarationArg),
    assigns: cmd.assigns
  };
}
function declarationArg(word) {
  const arg = {
    type: "Assign",
    start: word.start,
    end: word.end,
    append: false,
    index: null,
    array: null
  };
  const [head, ...tail] = word.parts;
  if (head?.type !== "Lit")
    return { ...arg, naked: true, name: null, value: word };
  const assignment = /^([a-z_]\w*)=/i.exec(head.value);
  if (assignment === null) {
    if (tail.length === 0 && /^[a-z_]\w*$/i.test(head.value))
      return { ...arg, naked: true, name: head, value: null };
    return { ...arg, naked: true, name: null, value: word };
  }
  const name = nth(assignment, 1);
  const after = name.length + 1;
  const parts = head.value.length === after ? tail : [litFrom(head, after, head.value.slice(after)), ...tail];
  const [part] = parts;
  return {
    ...arg,
    naked: false,
    name: litFrom(head, 0, name),
    value: part === void 0 ? null : { type: "Word", start: part.start, end: word.end, parts }
  };
}
function litFrom(lit, offset, value) {
  const start = lit.start + offset;
  const end = start + Buffer.byteLength(value);
  const at = (to2) => ({
    offset: to2,
    line: lit.valuePos.line,
    column: lit.valuePos.column + to2 - lit.start
  });
  return {
    type: "Lit",
    start,
    end,
    valuePos: at(start),
    valueEnd: at(end),
    value
  };
}
function declare(walker, cmd, scope) {
  if (cmd.variant?.value === "local" && scope.locals.length === 0 && isBashOptions(scope.options))
    return scope;
  const written = writtenArgs(walker, cmd, scope);
  if (cmd.variant?.value === "local")
    saveOptions(scope, written === null ? null : declFlags(walker, cmd, scope));
  if (declaresFunctions(walker, cmd, scope)) {
    exportFunctions(walker, cmd, scope, written);
    return scope;
  }
  if (declares(walker, cmd, scope, /^-\w*g/) && scope.locals.length > 0)
    globally(scope, declNames(cmd, written), () => declareVariables(walker, cmd, scope, written));
  else
    declareVariables(walker, cmd, scope, written);
  return scope;
}
function saveOptions(scope, flags) {
  const frame = scope.locals.at(-1);
  if (frame === void 0 || !isBashOptions(scope.options) || frame.restores?.paths === "all")
    return;
  if (flags === null)
    frame.restores ??= { saved: scope.options, paths: "some" };
  else if (flags.includes("-"))
    frame.restores = { saved: scope.options, paths: "all" };
}
function declareVariables(walker, cmd, scope, written) {
  if (written === null)
    forgetAll(scope);
  localize(walker, cmd, scope, written);
  setIntegers(walker, cmd, scope, written);
  if (declares(walker, cmd, scope, /^-\w*n/))
    defineNamerefs(walker, cmd, scope, written);
  else {
    for (const assign of cmd.args)
      if (!assign.naked)
        assignVariable(walker, assign, scope);
    for (const word of written ?? [])
      assignWritten(scope, word);
    if (declares(walker, cmd, scope, /^\+\w*n/))
      dropNamerefs(cmd, scope);
  }
  exportVariables(walker, cmd, scope, written);
}
function writtenArgs(walker, cmd, scope) {
  const written = [];
  for (const { name, value } of cmd.args) {
    if (name !== null || value === null)
      continue;
    const fields = wordFields(walker.source, value, scope, "word");
    if (fields === null)
      return null;
    for (const text of fields) {
      if (/^[-+]/.test(text))
        continue;
      const assignment = /^([^=]*?)(\+?)=(.*)$/s.exec(text);
      written.push(assignment === null ? { name: text, value: void 0, append: false } : {
        name: nth(assignment, 1),
        value: nth(assignment, 3),
        append: assignment[2] === "+"
      });
    }
  }
  return written;
}
var declNames = (cmd, written) => [
  ...cmd.args.flatMap(({ name }) => name === null ? [] : [name.value]),
  ...(written ?? []).map(({ name }) => name)
];
function assignWritten(scope, { name, value, append }) {
  if (value === void 0)
    return;
  const element = elementName(name);
  if (element !== null) {
    if (!holdsNoWrite(scope, element.index))
      forgetAll(scope);
    forgetNumber(scope, element.name);
    return;
  }
  if (!/^[a-z_]\w*$/i.test(name))
    return;
  storeVariable(scope, name, (variable) => writtenValue(scope, variable, value, scope.variables.value(variable), append));
}
var declFlags = (walker, cmd, scope) => cmd.args.flatMap(({ name, value }) => name === null && value ? [wordValue(walker.source, value, scope, "word") ?? ""] : []);
function declares(walker, cmd, scope, option) {
  const variant = cmd.variant?.value;
  return (variant === "declare" || variant === "typeset" || variant === "local") && declFlags(walker, cmd, scope).some((flag) => option.test(flag));
}
function setIntegers(walker, cmd, scope, written) {
  const gives = declares(walker, cmd, scope, /^-\w*i/);
  if (!gives && !declares(walker, cmd, scope, /^\+\w*i/))
    return;
  for (const name of declNames(cmd, written)) {
    const variable = target(scope, name);
    if (variable === null)
      continue;
    scope.variables.update(variable, (held) => ({
      ...held,
      integer: gives ? "all" : void 0
    }));
  }
}
function dropNamerefs(cmd, scope) {
  for (const { name } of cmd.args) {
    if (name === null)
      continue;
    const variable = scope.variables.get(name.value);
    if (variable.nameref === void 0)
      continue;
    scope.variables.put(name.value, {
      ...variable,
      set: { paths: "all", text: variable.nameref, elements: void 0 },
      nameref: void 0
    });
  }
}
function defineNamerefs(walker, cmd, scope, written) {
  const refs = [
    ...cmd.args.flatMap(({ name, value, naked }) => name === null ? [] : [
      {
        name: name.value,
        named: naked || value === null ? null : wordValue(walker.source, value, scope, "assignment")
      }
    ]),
    ...(written ?? []).map(({ name, value }) => ({
      name,
      named: value ?? null
    }))
  ];
  for (const { name, named: named3 } of refs)
    scope.variables.update(name, (variable) => ({
      ...variable,
      set: { paths: "all", text: null, elements: void 0 },
      nameref: named3 !== null && /^[a-z_]\w*$/i.test(named3) ? named3 : null
    }));
}
function exportVariables(walker, cmd, scope, written) {
  const flags = declFlags(walker, cmd, scope);
  const variant = cmd.variant?.value;
  const declares2 = variant === "declare" || variant === "typeset" || variant === "local";
  const exports = variant === "export" || declares2 && flags.some((flag) => /^[-+]\w*x/.test(flag));
  if (!exports)
    return;
  const unexport = variant === "export" && flags.some((flag) => /^-\w*n/.test(flag)) || declares2 && flags.some((flag) => /^\+\w*x/.test(flag));
  for (const name of declNames(cmd, written)) {
    const variable = target(scope, name);
    if (variable === null)
      continue;
    if (unexport)
      unexportVariable(scope, variable);
    else
      exportVariable(scope, variable);
  }
  if (written === null) {
    const { variables } = scope;
    if (unexport)
      for (const name of variables.names())
        variables.update(name, (variable) => ({
          ...variable,
          exported: anyUnexport(variable.exported)
        }));
    else
      variables.unlisted = "exported";
  }
}
var declaresFunctions = (walker, cmd, scope) => ["export", "declare", "typeset"].includes(cmd.variant?.value ?? "") && declFlags(walker, cmd, scope).some((flag) => /^[-+]\w*f/.test(flag));
function exportFunctions(walker, cmd, scope, written) {
  const flags = declFlags(walker, cmd, scope);
  const variant = cmd.variant?.value;
  const unexport = variant === "export" ? flags.some((flag) => /^-\w*n/.test(flag)) : flags.some((flag) => /^\+\w*x/.test(flag));
  if (variant !== "export" && !unexport && !flags.some((flag) => /^-\w*x/.test(flag)))
    return;
  for (const name of declNames(cmd, written)) {
    const declared = scope.functions.get(name);
    if (unexport)
      scope.exportedFunctions.delete(name);
    else if (everyPath(declared))
      scope.exportedFunctions.set(name, "all");
    else if (scope.functions.has(name) || "since" in scope.shadowed)
      exportAny(scope.exportedFunctions, [name], false);
  }
  if (written === null)
    exportAny(scope.exportedFunctions, unexport ? scope.exportedFunctions.keys() : scope.functions.keys(), unexport);
}
function localize(walker, cmd, scope, written) {
  const frame = scope.locals.at(-1);
  const variant = cmd.variant?.value;
  const flags = declFlags(walker, cmd, scope);
  const zsh = scope.options.variant === "zsh";
  if (frame === void 0 || variant !== "local" && variant !== "declare" && variant !== "typeset" && !(zsh && variant === "readonly") || flags.some((flag) => /^-\w*[gpF]/.test(flag)))
    return;
  const naked = /* @__PURE__ */ new Set([
    ...cmd.args.flatMap(({ name, naked: naked2 }) => name !== null && naked2 ? [name.value] : []),
    ...(written ?? []).flatMap(({ name, value }) => value === void 0 ? [name] : [])
  ]);
  const bash = scope.options.variant === "bash";
  if (written === null)
    frame.unnamed ??= new Map(scope.variables.names().map((name) => [name, scope.variables.get(name)]));
  for (const name of declNames(cmd, written)) {
    if (written === null) {
      frame.hidden.set(name, null);
      continue;
    }
    if (!frame.hidden.has(name))
      frame.hidden.set(name, hidden(frame, scope, name));
    scope.variables.update(name, (variable) => {
      const local = {
        ...variable,
        exported: zsh ? void 0 : variable.exported,
        integer: void 0,
        nameref: void 0
      };
      if (!naked.has(name))
        return local;
      if (bash)
        return { ...local, set: void 0 };
      return {
        ...local,
        set: {
          paths: variable.set?.paths ?? "all",
          text: null,
          elements: void 0
        }
      };
    });
  }
}

// ../../../../node_modules/@zukhruf/shell/dist/folder.js
import { isAbsolute, resolve } from "node:path/posix";
var STAYS = { kind: "stays" };
function logical({ cwd, variables }) {
  const { set } = variables.get("PWD");
  return cwd !== null && set?.paths === "all" && set.text === cwd ? cwd : null;
}
function oldFolder(shell) {
  const { variant } = shell.options;
  if (variant === "zsh" || variant === "posix")
    return logical(shell);
  const { set } = shell.variables.get("PWD");
  return set?.paths === "all" ? set.text : null;
}
var unknownMove = (shell) => ({
  kind: "moves",
  folder: null,
  pwd: null,
  oldpwd: oldFolder(shell)
});
function mayHold(variables, name) {
  const { set } = variables.get(name);
  if (set === void 0)
    return !variables.surelyUnset(name);
  if (set.elements !== void 0)
    return set.elements.length > 0;
  return set.text !== "";
}
function mayLookElsewhere(shell) {
  if (shell.options.cdableVars !== false)
    return true;
  return mayHold(shell.variables, "CDPATH") || shell.options.variant === "zsh" && mayHold(shell.variables, "cdpath");
}
function cdOptions(shell, words) {
  const letters = shell.options.variant === "zsh" ? /^-[qsLP]+$/ : null;
  const chased = chases(shell.options);
  let physical = chased.links;
  let flag;
  const read2 = () => {
    if (shell.options.variant !== "zsh")
      return { links: physical, dots: physical };
    if (flag === "P")
      return { links: true, dots: true };
    if (flag === "L")
      return { links: false, dots: shell.options.chaseDots };
    return chased;
  };
  for (const [at, word] of words.entries()) {
    if (word === null)
      return "unknown";
    if (word === "--")
      return { ...read2(), operands: words.slice(at + 1) };
    if (!/^-./.test(word))
      return { ...read2(), operands: words.slice(at) };
    if (letters !== null && !letters.test(word))
      return { ...read2(), operands: words.slice(at) };
    for (const letter of word.slice(1)) {
      if (letter === "P") {
        physical = true;
        flag = "P";
      } else if (letter === "L") {
        physical = false;
        flag ??= "L";
      } else if (letters === null && letter !== "e")
        return "fails";
    }
  }
  return { ...read2(), operands: [] };
}
function cd(shell, words) {
  const read2 = cdOptions(shell, words);
  if (read2 === "fails")
    return STAYS;
  if (read2 === "unknown")
    return unknownMove(shell);
  const { operands: operands2 } = read2;
  const { variant } = shell.options;
  if (variant === "bash" && operands2.length > 1)
    return STAYS;
  if (!isBashOptions(shell.options)) {
    if (operands2.length > 2)
      return STAYS;
    if (operands2.length === 2)
      return unknownMove(shell);
  }
  const [operand] = operands2;
  if (operand === void 0)
    return home(shell, read2);
  if (operand === null || operand === "-" || /^[+-]\d+$/.test(operand))
    return unknownMove(shell);
  if (operand === "")
    return variant === "bash" ? STAYS : to(shell, ".", read2);
  return to(shell, operand, read2);
}
function home(shell, resolving) {
  const { set } = shell.variables.get("HOME");
  if (shell.variables.surelyUnset("HOME"))
    return STAYS;
  if (set?.paths !== "all" || set.text === null)
    return unknownMove(shell);
  return to(shell, set.text === "" ? "." : set.text, resolving);
}
function to(shell, operand, { links, dots }) {
  const absolute = isAbsolute(operand);
  const parts = operand.split("/");
  const [first2] = parts;
  if (!absolute && first2 !== "." && first2 !== ".." && mayLookElsewhere(shell))
    return unknownMove(shell);
  const at = parts.indexOf("..");
  const dotDot = at !== -1;
  if (dots !== false && dotDot)
    return unknownMove(shell);
  if (dotDot && parts.slice(at).some((part) => part !== ".." && part !== "." && part !== ""))
    return unknownMove(shell);
  let base = shell.cwd;
  if (absolute)
    base = "/";
  else if (dotDot)
    base = logical(shell);
  if (base === null)
    return unknownMove(shell);
  const folder = resolve(base, operand);
  const named3 = absolute || dotDot || logical(shell) !== null;
  const { variant } = shell.options;
  let text = folder;
  if (/^\/\/(?!\/)/.test(operand) && variant !== "zsh")
    text = `/${folder}`;
  return {
    kind: "moves",
    folder,
    pwd: links !== false || !named3 ? null : text,
    oldpwd: oldFolder(shell)
  };
}

// ../../../../node_modules/@zukhruf/shell/dist/grammars.generated.js
var ENV = {
  short: "a:C:iS:u:v0 	\n\v\f\r-P:",
  long: [
    { name: "argv0", arg: "required", alias: "a" },
    { name: "block-signal", arg: "optional" },
    { name: "chdir", arg: "required", alias: "C" },
    { name: "debug", arg: "none", alias: "v" },
    { name: "default-signal", arg: "optional" },
    { name: "env0-from", arg: "required" },
    { name: "help", arg: "none" },
    { name: "ignore-environment", arg: "none", alias: "i" },
    { name: "ignore-signal", arg: "optional" },
    { name: "list-signal-handling", arg: "none" },
    { name: "null", arg: "none", alias: "0" },
    { name: "quoting-style", arg: "required" },
    { name: "split-string", arg: "required", alias: "S" },
    { name: "unset", arg: "required", alias: "u" },
    { name: "version", arg: "none" }
  ],
  permute: false
};
var NICE = {
  short: "n:",
  long: [
    { name: "adjustment", arg: "required", alias: "n" },
    { name: "help", arg: "none" },
    { name: "version", arg: "none" }
  ],
  permute: false
};
var TIMEOUT = {
  short: "fk:pqs:v",
  long: [
    { name: "foreground", arg: "none", alias: "f" },
    { name: "help", arg: "none" },
    { name: "kill-after", arg: "required", alias: "k" },
    { name: "preserve-status", arg: "none", alias: "p" },
    { name: "quiet", arg: "none", alias: "q" },
    { name: "signal", arg: "required", alias: "s" },
    { name: "verbose", arg: "none", alias: "v" },
    { name: "version", arg: "none" }
  ],
  permute: false
};
var STDBUF = {
  short: "i:o:e:",
  long: [
    { name: "error", arg: "required", alias: "e" },
    { name: "help", arg: "none" },
    { name: "input", arg: "required", alias: "i" },
    { name: "output", arg: "required", alias: "o" },
    { name: "version", arg: "none" }
  ],
  permute: false
};
var CHROOT = {
  short: "G:g:u:",
  long: [
    { name: "groups", arg: "required" },
    { name: "help", arg: "none" },
    { name: "skip-chdir", arg: "none" },
    { name: "userspec", arg: "required" },
    { name: "version", arg: "none" }
  ],
  permute: false
};
var NOHUP = {
  short: "",
  long: [
    { name: "help", arg: "none" },
    { name: "version", arg: "none" }
  ],
  permute: false
};
var SETSID = {
  short: "Vhcfw",
  long: [
    { name: "ctty", arg: "none", alias: "c" },
    { name: "fork", arg: "none", alias: "f" },
    { name: "help", arg: "none", alias: "h" },
    { name: "version", arg: "none", alias: "V" },
    { name: "wait", arg: "none", alias: "w" }
  ],
  permute: false
};
var FLOCK = {
  short: "sexnoFuw:E:hV?",
  long: [
    { name: "close", arg: "none", alias: "o" },
    { name: "conflict-exit-code", arg: "required", alias: "E" },
    { name: "exclusive", arg: "none", alias: "x" },
    { name: "fcntl", arg: "none" },
    { name: "help", arg: "none", alias: "h" },
    { name: "length", arg: "required" },
    { name: "nb", arg: "none", alias: "n" },
    { name: "no-fork", arg: "none", alias: "F" },
    { name: "nonblocking", arg: "none", alias: "n" },
    { name: "shared", arg: "none", alias: "s" },
    { name: "start", arg: "required" },
    { name: "timeout", arg: "required", alias: "w" },
    { name: "unlock", arg: "none", alias: "u" },
    { name: "verbose", arg: "none" },
    { name: "version", arg: "none", alias: "V" },
    { name: "wait", arg: "required", alias: "w" }
  ],
  permute: false
};
var IONICE = {
  short: "n:c:p:P:u:tVh",
  long: [
    { name: "class", arg: "required", alias: "c" },
    { name: "classdata", arg: "required", alias: "n" },
    { name: "help", arg: "none", alias: "h" },
    { name: "ignore", arg: "none", alias: "t" },
    { name: "pgid", arg: "required", alias: "P" },
    { name: "pid", arg: "required", alias: "p" },
    { name: "uid", arg: "required", alias: "u" },
    { name: "version", arg: "none", alias: "V" }
  ],
  permute: false
};
var SCRIPT = {
  short: "aB:c:eE:fI:O:o:qm:T:VhdFkpr",
  long: [
    { name: "append", arg: "none", alias: "a" },
    { name: "command", arg: "required", alias: "c" },
    { name: "echo", arg: "required", alias: "E" },
    { name: "flush", arg: "none", alias: "f" },
    { name: "force", arg: "none" },
    { name: "help", arg: "none", alias: "h" },
    { name: "log-in", arg: "required", alias: "I" },
    { name: "log-io", arg: "required", alias: "B" },
    { name: "log-out", arg: "required", alias: "O" },
    { name: "log-timing", arg: "required", alias: "T" },
    { name: "logging-format", arg: "required", alias: "m" },
    { name: "output-limit", arg: "required", alias: "o" },
    { name: "quiet", arg: "none", alias: "q" },
    { name: "return", arg: "none", alias: "e" },
    { name: "timing", arg: "optional", alias: "t" },
    { name: "version", arg: "none", alias: "V" }
  ],
  permute: "owners-differ"
};
var SU = {
  short: "c:fg:G:lmpPTs:u:hVw:-",
  long: [
    { name: "command", arg: "required", alias: "c" },
    { name: "fast", arg: "none", alias: "f" },
    { name: "group", arg: "required", alias: "g" },
    { name: "help", arg: "none", alias: "h" },
    { name: "login", arg: "none", alias: "l" },
    { name: "no-pty", arg: "none", alias: "T" },
    { name: "preserve-environment", arg: "none", alias: "p" },
    { name: "pty", arg: "none", alias: "P" },
    { name: "session-command", arg: "required", alias: "C" },
    { name: "shell", arg: "required", alias: "s" },
    { name: "supp-group", arg: "required", alias: "G" },
    { name: "user", arg: "required", alias: "u" },
    { name: "version", arg: "none", alias: "V" },
    { name: "whitelist-environment", arg: "required", alias: "w" }
  ],
  permute: "owners-differ"
};
var SUDO = {
  short: "Aa:BbC:c:D:Eeg:Hh::iKklNnPp:R:r:SsT:t:U:u:Vv",
  long: [
    { name: "askpass", arg: "none", alias: "A" },
    { name: "auth-type", arg: "required", alias: "a" },
    { name: "background", arg: "none", alias: "b" },
    { name: "bell", arg: "none", alias: "B" },
    { name: "chdir", arg: "required", alias: "D" },
    { name: "chroot", arg: "required", alias: "R" },
    { name: "close-from", arg: "required", alias: "C" },
    { name: "command-timeout", arg: "required", alias: "T" },
    { name: "edit", arg: "none", alias: "e" },
    { name: "group", arg: "required", alias: "g" },
    { name: "help", arg: "none", alias: "h" },
    { name: "host", arg: "required" },
    { name: "list", arg: "none", alias: "l" },
    { name: "login", arg: "none", alias: "i" },
    { name: "login-class", arg: "required", alias: "c" },
    { name: "no-update", arg: "none", alias: "N" },
    { name: "non-interactive", arg: "none", alias: "n" },
    { name: "other-user", arg: "required", alias: "U" },
    { name: "preserve-env", arg: "optional", alias: "E" },
    { name: "preserve-groups", arg: "none", alias: "P" },
    { name: "prompt", arg: "required", alias: "p" },
    { name: "remove-timestamp", arg: "none", alias: "K" },
    { name: "reset-timestamp", arg: "none", alias: "k" },
    { name: "role", arg: "required", alias: "r" },
    { name: "set-home", arg: "none", alias: "H" },
    { name: "shell", arg: "none", alias: "s" },
    { name: "stdin", arg: "none", alias: "S" },
    { name: "type", arg: "required", alias: "t" },
    { name: "user", arg: "required", alias: "u" },
    { name: "validate", arg: "none", alias: "v" },
    { name: "version", arg: "none", alias: "V" }
  ],
  permute: false
};
var XARGS = {
  short: "0a:E:e::i::I:l::L:n:oprs:txP:d:J:R:S:",
  long: [
    { name: "arg-file", arg: "required", alias: "a" },
    { name: "delimiter", arg: "required", alias: "d" },
    { name: "eof", arg: "optional", alias: "e" },
    { name: "exit", arg: "none", alias: "x" },
    { name: "help", arg: "none", alias: "h" },
    { name: "interactive", arg: "none", alias: "p" },
    { name: "max-args", arg: "required", alias: "n" },
    { name: "max-chars", arg: "required", alias: "s" },
    { name: "max-lines", arg: "optional", alias: "l" },
    { name: "max-procs", arg: "required", alias: "P" },
    { name: "no-run-if-empty", arg: "none", alias: "r" },
    { name: "null", arg: "none", alias: "0" },
    { name: "open-tty", arg: "none", alias: "o" },
    { name: "process-slot-var", arg: "required" },
    { name: "replace", arg: "optional", alias: "I" },
    { name: "show-limits", arg: "none", alias: "S" },
    { name: "verbose", arg: "none", alias: "t" },
    { name: "version", arg: "none", alias: "v" }
  ],
  permute: false
};
var WATCH = {
  short: "bCcefd::ghq:n:prs:twvx",
  long: [
    { name: "beep", arg: "none", alias: "b" },
    { name: "chgexit", arg: "none", alias: "g" },
    { name: "color", arg: "none", alias: "c" },
    { name: "differences", arg: "optional", alias: "d" },
    { name: "equexit", arg: "required", alias: "q" },
    { name: "errexit", arg: "none", alias: "e" },
    { name: "exec", arg: "none", alias: "x" },
    { name: "follow", arg: "none", alias: "f" },
    { name: "help", arg: "none", alias: "h" },
    { name: "interval", arg: "required", alias: "n" },
    { name: "no-color", arg: "none", alias: "C" },
    { name: "no-rerun", arg: "none", alias: "r" },
    { name: "no-title", arg: "none", alias: "t" },
    { name: "no-wrap", arg: "none", alias: "w" },
    { name: "precise", arg: "none", alias: "p" },
    { name: "shotsdir", arg: "required", alias: "s" },
    { name: "version", arg: "none", alias: "v" }
  ],
  permute: false
};
var SSH = {
  short: "1246ACGKMNTVXYZafgknqstvxyB:D:E:F:I:J:L:O:P:Q:R:S:W:b:c:e:i:l:m:o:p:w:",
  long: [],
  permute: false
};
var TIME = {
  short: "af:o:pqvVhl",
  long: [
    { name: "append", arg: "none", alias: "a" },
    { name: "format", arg: "required", alias: "f" },
    { name: "help", arg: "none" },
    { name: "output-file", arg: "required", alias: "o" },
    { name: "portability", arg: "none", alias: "p" },
    { name: "quiet", arg: "none", alias: "q" },
    { name: "verbose", arg: "none", alias: "v" },
    { name: "version", arg: "none", alias: "V" }
  ],
  permute: false
};
var DOAS = {
  short: "a:C:Lnsu:",
  long: [],
  permute: false
};
var CAFFEINATE = {
  short: "mdhisut:w:",
  long: [],
  permute: false
};

// ../../../../node_modules/@zukhruf/shell/dist/wrappers.js
var mayShift = ({ node, value, fields }) => holdsPattern(node) || fields?.length !== 1 || value !== null && fields[0] !== value;
var baseName = (path) => path.slice(path.lastIndexOf("/") + 1);
var NOTHING_PRESERVED = { kind: "none" };
function joinPreserved(a, b) {
  if (a.kind === "none")
    return b;
  if (b.kind === "none")
    return a;
  if (a.kind === "all" || b.kind === "all")
    return { kind: "all" };
  if (a.kind === "unknown" || b.kind === "unknown")
    return { kind: "unknown" };
  return { kind: "names", names: [...a.names, ...b.names] };
}
var NO_EDITS = () => [];
var onPath = (wrapper) => wrapper.kind !== "command" || wrapper.path;
var NONE = { kind: "none" };
var REST = { kind: "rest" };
function command(grammar, meanings, operands2 = NONE, more = {}) {
  return {
    kind: "command",
    grammar,
    meanings,
    operands: operands2,
    path: more.path ?? true,
    ...more.legacy === void 0 ? {} : { legacy: more.legacy },
    edits: more.edits ?? NO_EDITS
  };
}
var GNU = { "--help": "alone", "--version": "alone" };
var UTIL_LINUX = { "-h": "alone", "-V": "alone" };
var DOAS_POLICY = () => [
  { kind: "unknown", keep: [] }
];
var SUDO_SETS = [
  "HOME",
  "LOGNAME",
  "MAIL",
  "PATH",
  "PS1",
  "SHELL",
  "USER",
  "USERNAME",
  "SUDO_COMMAND",
  "SUDO_GID",
  "SUDO_HOME",
  "SUDO_UID",
  "SUDO_USER"
];
var SUDO_DELETES = [
  "BASHOPTS",
  "CDPATH",
  "FPATH",
  "GLOBIGNORE",
  "HOSTALIASES",
  "IFS",
  "JAVA_TOOL_OPTIONS",
  "LOCALDOMAIN",
  "NLSPATH",
  "NULLCMD",
  "PATH_LOCALE",
  "PERL5DB",
  "PERL5LIB",
  "PERL5OPT",
  "PERLIO_DEBUG",
  "PERLLIB",
  "PS4",
  "PYTHONHOME",
  "PYTHONINSPECT",
  "PYTHONPATH",
  "PYTHONUSERBASE",
  "READNULLCMD",
  "RES_OPTIONS",
  "RUBYLIB",
  "RUBYOPT",
  "SHELLOPTS",
  "TERMCAP",
  "TERMINFO",
  "TERMINFO_DIRS",
  "TERMPATH",
  "TMPPREFIX",
  "ZDOTDIR"
];
function sudoPolicy(preserved) {
  if (preserved.kind === "all")
    return [
      { kind: "vary", names: SUDO_SETS },
      { kind: "may-set" },
      { kind: "unset-functions" },
      { kind: "unset", name: "BASH_ENV" },
      { kind: "unset", name: "ENV" },
      { kind: "may-unset", names: SUDO_DELETES }
    ];
  const keep = preserved.kind === "names" ? preserved.names : [];
  return [
    { kind: "unknown", keep },
    { kind: "unset-functions" },
    ...preserved.kind === "unknown" ? [] : ["BASH_ENV", "ENV"].filter((name) => !keep.includes(name)).map((name) => ({ kind: "unset", name }))
  ];
}
var PRELOAD = [
  "LD_PRELOAD",
  "DYLD_INSERT_LIBRARIES",
  "DYLD_FORCE_FLAT_NAMESPACE"
];
var EMPTY = { short: "", long: [], permute: false };
var PRECOMMANDS = [
  [
    "command",
    command({ short: "pvV", long: [], permute: false }, { "-p": "inert", "-v": "alone", "-V": "alone" }, NONE, { path: false })
  ],
  ["builtin", command(EMPTY, {}, NONE, { path: false })],
  ["noglob", command(EMPTY, {}, NONE, { path: false })],
  ["nocorrect", command(EMPTY, {}, NONE, { path: false })]
];
var SHELL_PRECOMMANDS = new Map([
  ...PRECOMMANDS,
  ["time", command(EMPTY, {}, NONE, { path: false })]
]);
var TIME2 = command(TIME, {
  ...GNU,
  "-V": "alone",
  "-a": "inert",
  "-f": "inert",
  "-o": "inert",
  "-p": "inert",
  "-q": "inert",
  "-v": "inert",
  "-h": "inert",
  "-l": "inert"
});
var TIME_KEYWORD = { ...TIME2, operands: REST };
var timeout = command(TIMEOUT, {
  ...GNU,
  "-f": "inert",
  "-k": "inert",
  "-p": "inert",
  "-q": "inert",
  "-s": "inert",
  "-v": "inert"
}, { kind: "duration" });
var PNPM_EXEC = command(
  {
    short: "rcF:y",
    long: [
      { name: "yes", arg: "none", alias: "y" },
      { name: "env-file", arg: "required" },
      { name: "registry", arg: "required" },
      { name: "recursive", arg: "none", alias: "r" },
      { name: "parallel", arg: "none" },
      { name: "no-reporter-hide-prefix", arg: "none" },
      { name: "report-summary", arg: "none" },
      { name: "shell-mode", arg: "none", alias: "c" },
      { name: "resume-from", arg: "required" },
      { name: "filter", arg: "required", alias: "F" }
    ],
    permute: false
  },
  // -r and --filter run the command in the folder of each package they select.
  {
    "-c": "shell",
    "-r": "unknown-folder",
    "-F": "unknown-folder",
    "-y": "inert",
    "--env-file": "read-environment",
    "--registry": "inert",
    "--parallel": "inert",
    "--no-reporter-hide-prefix": "inert",
    "--report-summary": "inert",
    "--resume-from": "inert"
  }
);
var PNPM_DLX = command({
  short: "cs",
  long: [
    { name: "shell-mode", arg: "none", alias: "c" },
    { name: "silent", arg: "none", alias: "s" },
    { name: "package", arg: "required" },
    { name: "allow-build", arg: "required" }
  ],
  permute: false
}, {
  "-c": "shell",
  "-s": "inert",
  "--package": "inert",
  "--allow-build": "inert"
});
var PNPM_BUILTINS = /* @__PURE__ */ new Set([
  "access",
  "add",
  "adduser",
  "approve",
  "approve-builds",
  "audit",
  "bin",
  "bugs",
  "c",
  "cache",
  "cat-file",
  "cat-index",
  "catalog",
  "change",
  "ci",
  "clean",
  "clean-install",
  "completion",
  "completion-server",
  "config",
  "create",
  "dedupe",
  "deploy",
  "deprecate",
  "dislink",
  "dist-tag",
  "dist-tags",
  "docs",
  "doctor",
  "edit",
  "env",
  "fetch",
  "find",
  "find-hash",
  "fund",
  "get",
  "help",
  "home",
  "i",
  "ic",
  "ignored-builds",
  "import",
  "info",
  "init",
  "install",
  "install-clean",
  "install-test",
  "issues",
  "it",
  "la",
  "lane",
  "licences",
  "licenses",
  "link",
  "list",
  "ll",
  "ln",
  "login",
  "logout",
  "ls",
  "m",
  "multi",
  "outdated",
  "owner",
  "owners",
  "pack",
  "pack-app",
  "patch",
  "patch-commit",
  "patch-remove",
  "peers",
  "permissions",
  "ping",
  "pipeline",
  "pkg",
  "prefix",
  "profile",
  "prune",
  "publish",
  "purge",
  "rb",
  "rebuild",
  "recursive",
  "remove",
  "repo",
  "restart",
  "rm",
  "root",
  "rt",
  "run",
  "run-script",
  "runtime",
  "s",
  "sbom",
  "se",
  "search",
  "self-update",
  "set",
  "set-script",
  "setup",
  "shim",
  "show",
  "ss",
  "stage",
  "star",
  "stars",
  "start",
  "stop",
  "store",
  "t",
  "tasks",
  "team",
  "test",
  "token",
  "tst",
  "un",
  "undeprecate",
  "uni",
  "uninstall",
  "unlink",
  "unpublish",
  "unstar",
  "up",
  "update",
  "upgrade",
  "v",
  "version",
  "view",
  "whoami",
  "why",
  "with"
]);
var PNPM = {
  kind: "subcommands",
  grammar: {
    short: "rwC:F:svhy",
    long: [
      { name: "recursive", arg: "none", alias: "r" },
      { name: "workspace-root", arg: "none", alias: "w" },
      { name: "dir", arg: "required", alias: "C" },
      { name: "filter", arg: "required", alias: "F" },
      { name: "filter-prod", arg: "required" },
      { name: "silent", arg: "none", alias: "s" },
      { name: "version", arg: "none", alias: "v" },
      { name: "help", arg: "none", alias: "h" },
      { name: "yes", arg: "none", alias: "y" },
      { name: "env-file", arg: "required" },
      { name: "store-dir", arg: "required" },
      { name: "state-dir", arg: "required" },
      { name: "npmrc-auth-file", arg: "required" },
      { name: "workspace-packages", arg: "required" },
      { name: "registry", arg: "required" },
      { name: "https-proxy", arg: "required" },
      { name: "http-proxy", arg: "required" },
      { name: "no-proxy", arg: "required" },
      { name: "color", arg: "optional" },
      { name: "reporter", arg: "required" },
      { name: "loglevel", arg: "required" },
      { name: "test-pattern", arg: "required" },
      { name: "changed-files-ignore-pattern", arg: "required" },
      { name: "workspace-concurrency", arg: "required" },
      { name: "ignore-workspace", arg: "none" },
      { name: "no-progress", arg: "none" },
      { name: "stream", arg: "none" },
      { name: "aggregate-output", arg: "none" },
      { name: "use-stderr", arg: "none" },
      { name: "fail-if-no-match", arg: "none" },
      { name: "no-fail-if-no-match", arg: "none" },
      { name: "include-workspace-root", arg: "none" },
      { name: "no-include-workspace-root", arg: "none" },
      { name: "sort", arg: "none" },
      { name: "no-sort", arg: "none" },
      { name: "reverse", arg: "none" },
      { name: "parallel", arg: "none" }
    ],
    permute: false
  },
  meanings: {
    "-C": "folder",
    "-r": "unknown-folder",
    "-w": "unknown-folder",
    "-F": "unknown-folder",
    "--filter-prod": "unknown-folder",
    "--env-file": "read-environment",
    "-v": "alone",
    "-h": "alone",
    "-s": "inert",
    "-y": "inert",
    "--store-dir": "inert",
    "--state-dir": "inert",
    "--npmrc-auth-file": "inert",
    "--workspace-packages": "inert",
    "--registry": "inert",
    "--https-proxy": "inert",
    "--http-proxy": "inert",
    "--no-proxy": "inert",
    "--color": "inert",
    "--reporter": "inert",
    "--loglevel": "inert",
    "--test-pattern": "inert",
    "--changed-files-ignore-pattern": "inert",
    "--workspace-concurrency": "inert",
    "--ignore-workspace": "inert",
    "--no-progress": "inert",
    "--stream": "inert",
    "--aggregate-output": "inert",
    "--use-stderr": "inert",
    "--fail-if-no-match": "inert",
    "--no-fail-if-no-match": "inert",
    "--include-workspace-root": "inert",
    "--no-include-workspace-root": "inert",
    "--sort": "inert",
    "--no-sort": "inert",
    "--reverse": "inert",
    "--parallel": "inert"
  },
  subcommands: /* @__PURE__ */ new Map([
    ["exec", PNPM_EXEC],
    ["dlx", PNPM_DLX]
  ]),
  scripts: /* @__PURE__ */ new Map(),
  builtins: PNPM_BUILTINS,
  paths: "program"
};
var YARN = {
  kind: "subcommands",
  grammar: {
    short: "vh",
    long: [
      { name: "cwd", arg: "required" },
      { name: "version", arg: "none", alias: "v" },
      { name: "help", arg: "none", alias: "h" },
      { name: "silent", arg: "none" },
      { name: "offline", arg: "none" },
      { name: "prefer-offline", arg: "none" },
      { name: "json", arg: "none" },
      { name: "verbose", arg: "none" },
      { name: "no-progress", arg: "none" },
      { name: "non-interactive", arg: "none" }
    ],
    permute: false
  },
  meanings: {
    "--cwd": "folder",
    "-v": "alone",
    "-h": "alone",
    "--silent": "inert",
    "--offline": "inert",
    "--prefer-offline": "inert",
    "--json": "inert",
    "--verbose": "inert",
    "--no-progress": "inert",
    "--non-interactive": "inert"
  },
  subcommands: /* @__PURE__ */ new Map(),
  // yarn 4's run: --require preloads a module in the binary's node, code the walk does
  // not read.
  scripts: /* @__PURE__ */ new Map([
    [
      "run",
      command({
        short: "TB",
        long: [
          { name: "inspect", arg: "optional" },
          { name: "inspect-brk", arg: "optional" },
          { name: "top-level", arg: "none", alias: "T" },
          { name: "binaries-only", arg: "none", alias: "B" },
          { name: "require", arg: "required" },
          { name: "silent", arg: "none" }
        ],
        permute: false
      }, {
        "--inspect": "inert",
        "--inspect-brk": "inert",
        "-T": "inert",
        "-B": "inert",
        "--require": "refused",
        "--silent": "inert"
      })
    ]
  ]),
  builtins: /* @__PURE__ */ new Set([
    "access",
    "add",
    "audit",
    "autoclean",
    "bin",
    "cache",
    "check",
    "config",
    "constraints",
    "create",
    "dedupe",
    "dlx",
    "exec",
    "explain",
    "generate-lock-entry",
    "generateLockEntry",
    "global",
    "help",
    "import",
    "info",
    "init",
    "install",
    "licenses",
    "link",
    "list",
    "lockfile",
    "login",
    "logout",
    "node",
    "npm",
    "outdated",
    "owner",
    "pack",
    "patch",
    "patch-commit",
    "plugin",
    "policies",
    "prune",
    "publish",
    "rebuild",
    "remove",
    "search",
    "set",
    "stage",
    "tag",
    "team",
    "unlink",
    "unplug",
    "up",
    "upgrade",
    "upgrade-interactive",
    "upgradeInteractive",
    "version",
    "versions",
    "why",
    "workspace",
    "workspaces"
  ]),
  paths: "folder"
};
var WRAPPERS = new Map([
  ...PRECOMMANDS,
  [
    "exec",
    // bash's exec -c runs the command with an empty environment.
    command({ short: "cla:", long: [], permute: false }, { "-c": "clear-environment", "-l": "inert", "-a": "inert" }, NONE, { path: false })
  ],
  ["time", TIME2],
  ["timeout", timeout],
  ["gtimeout", timeout],
  // GNU nice reads -N and --N before its options (nice.c).
  [
    "nice",
    command(NICE, { ...GNU, "-n": "inert" }, NONE, { legacy: /^--?\d+$/ })
  ],
  [
    "env",
    command(
      ENV,
      {
        ...GNU,
        "-C": "folder",
        "-S": "split",
        "-i": "clear-environment",
        "-": "clear-environment-and-may-end",
        "-u": "unset",
        "--env0-from": "read-environment",
        "-a": "inert",
        "-v": "inert",
        "-0": "inert",
        // Apple's -P searches its value for the program, as PATH does.
        "-P": "inert",
        "--block-signal": "inert",
        "--default-signal": "inert",
        "--ignore-signal": "inert",
        "--list-signal-handling": "inert",
        "--quoting-style": "inert",
        // GNU env takes a blank as an option only to stop with a usage error, as a
        // shebang line with options and no -S gives it.
        "- ": "alone",
        "-	": "alone",
        "-\n": "alone",
        "-\v": "alone",
        "-\f": "alone",
        "-\r": "alone"
      },
      // GNU env takes any word that holds a `=` (env.c main). Apple's env stops with an error
      // at one with an empty name, which setenv refuses, so it starts no program there.
      { kind: "assignments", pattern: /=/ }
    )
  ],
  [
    "caffeinate",
    command(CAFFEINATE, {
      "-h": "alone",
      "-m": "inert",
      "-d": "inert",
      "-i": "inert",
      "-s": "inert",
      "-u": "inert",
      "-t": "inert",
      "-w": "inert"
    })
  ],
  ["nohup", command(NOHUP, GNU)],
  // busybox runs the applet its next word names, by its name or a path to it (applets.c
  // busybox_main, 1.37.0). It reads an option only as that word, and each one prints or
  // installs, and runs no applet; -s is of --install.
  [
    "busybox",
    command({
      short: "s",
      long: [
        { name: "help", arg: "none" },
        { name: "install", arg: "none" },
        { name: "list", arg: "none" },
        { name: "list-full", arg: "none" },
        { name: "show", arg: "none" }
      ],
      permute: false
    }, {
      "--help": "alone",
      "--install": "alone",
      "--list": "alone",
      "--list-full": "alone",
      "--show": "alone",
      "-s": "alone"
    })
  ],
  // sudo(8): -e edits files, -l lists, -v, -V and -K run no command, and -h with no
  // value prints the help. -i starts the command in the target user's home and -R in
  // another root. sudo reads a VAR=value among its options, as parse_args.c's is_envar
  // says: a word with a `=` that starts with neither `/` nor `=`.
  [
    "sudo",
    command(SUDO, {
      "-D": "folder",
      "-i": "unknown-folder",
      "-R": "unknown-folder",
      "-e": "alone",
      "-l": "alone",
      "-K": "alone",
      "-V": "alone",
      "-v": "alone",
      "-h": "alone-without-value",
      "-A": "inert",
      "-a": "inert",
      "-B": "inert",
      "-b": "inert",
      "-C": "inert",
      "-c": "inert",
      "-E": "preserve-environment",
      "-g": "inert",
      "-H": "inert",
      "-k": "inert",
      "-N": "inert",
      "-n": "inert",
      "-P": "inert",
      "-p": "inert",
      "-r": "inert",
      "-S": "inert",
      "-s": "inert",
      "-T": "inert",
      "-t": "inert",
      "-U": "inert",
      "-u": "inert",
      "--host": "inert"
    }, { kind: "assignments-among-options", pattern: /^[^/=][^=]*=/ }, { edits: sudoPolicy })
  ],
  // OpenBSD doas(1): -C checks a config, -L clears a login, -s runs a shell.
  [
    "doas",
    command(DOAS, {
      "-C": "alone",
      "-L": "alone",
      "-s": "alone",
      "-a": "inert",
      "-n": "inert",
      "-u": "inert"
    }, NONE, { edits: DOAS_POLICY })
  ],
  [
    "setsid",
    command(SETSID, {
      ...UTIL_LINUX,
      "-c": "inert",
      "-f": "inert",
      "-w": "inert"
    })
  ],
  // stdbuf puts its library in the preload variable of the system and gives it the modes
  // in _STDBUF_I, _STDBUF_O and _STDBUF_E (stdbuf.c set_LD_PRELOAD).
  [
    "stdbuf",
    command(STDBUF, {
      ...GNU,
      "-i": { sets: ["_STDBUF_I", ...PRELOAD] },
      "-o": { sets: ["_STDBUF_O", ...PRELOAD] },
      "-e": { sets: ["_STDBUF_E", ...PRELOAD] }
    })
  ],
  // flock -? stops with a usage error, as any letter it does not know.
  [
    "flock",
    command(FLOCK, {
      ...UTIL_LINUX,
      "-?": "alone",
      "-s": "inert",
      "-e": "inert",
      "-x": "inert",
      "-n": "inert",
      "-o": "inert",
      "-F": "inert",
      "-u": "inert",
      "-w": "inert",
      "-E": "inert",
      "--fcntl": "inert",
      "--length": "inert",
      "--start": "inert",
      "--verbose": "inert"
    }, { kind: "lock-file" })
  ],
  // util-linux ionice(1): -p, -P and -u act on running processes, not on a command.
  [
    "ionice",
    command(IONICE, {
      ...UTIL_LINUX,
      "-p": "alone",
      "-P": "alone",
      "-u": "alone",
      "-c": "inert",
      "-n": "inert",
      "-t": "inert"
    })
  ],
  // GNU chroot(1): the command starts in the new root, or with --skip-chdir in the
  // caller's folder, which chroot.c allows only when the new root is the old one.
  [
    "chroot",
    command(CHROOT, {
      ...GNU,
      "--skip-chdir": "stay",
      "-G": "inert",
      "-g": "inert",
      "-u": "inert",
      "--groups": "inert",
      "--userspec": "inert"
    }, { kind: "root" })
  ],
  // script(1): util-linux `script [options] [FILE] -c COMMAND` and BSD
  // `script [-aeFkqr] [FILE [COMMAND…]]`, whose -p plays a recorded session back.
  [
    "script",
    command(SCRIPT, {
      ...UTIL_LINUX,
      "-c": "call",
      "-p": "alone",
      "-a": "inert",
      "-B": "inert",
      "-e": "inert",
      "-E": "inert",
      "-f": "inert",
      "-I": "inert",
      "-O": "inert",
      "-o": "inert",
      "-q": "inert",
      "-m": "inert",
      "-T": "inert",
      "-t": "inert",
      "-d": "inert",
      "-F": "inert",
      "-k": "inert",
      "-r": "inert",
      "--force": "inert"
    }, { kind: "optional", again: true })
  ],
  ["npx", { kind: "npm", runs: "npx" }],
  ["npm", { kind: "npm", runs: "npm" }],
  ["pnpx", PNPM_DLX],
  ["pnpm", PNPM],
  ["pn", PNPM],
  ["yarn", YARN],
  // bun.com/docs/pm/bunx.
  [
    "bunx",
    command({
      short: "p:",
      long: [
        { name: "bun", arg: "none" },
        { name: "no-install", arg: "none" },
        { name: "verbose", arg: "none" },
        { name: "silent", arg: "none" },
        { name: "package", arg: "required", alias: "p" }
      ],
      permute: false
    }, {
      "-p": "inert",
      "--bun": "inert",
      "--no-install": "inert",
      "--verbose": "inert",
      "--silent": "inert"
    })
  ]
]);
function unwrap(wrapper, words, from) {
  const read2 = (reading) => wrapper.kind === "subcommands" ? unwrapSubcommand(wrapper, words, from, reading) : {
    subcommand: null,
    script: false,
    next: commandOptions(wrapper, words, from, reading)
  };
  const taken = read2("again");
  return taken.next?.kind === "next" && taken.next.at < words.length ? taken : read2("once");
}
var programOptions = (program2, words) => commandOptions(program2, words, 1, "once");
function npmRunner(npm, { runs: runs2 }, words, from) {
  const given2 = words.slice(from);
  const texts = [];
  for (const { value, written } of given2) {
    const text = unquote(written);
    if (value !== null)
      texts.push(value);
    else if (!text.startsWith("-"))
      texts.push(`${UNKNOWN}${text}`);
    else if (/^-[\w.:@/-]+=/.test(text)) {
      const at = text.indexOf("=") + 1;
      texts.push(`${text.slice(0, at)}${UNKNOWN}${text.slice(at)}`);
    } else
      return { kind: "unknown-option", option: text };
  }
  const exec = npmExec(npm, runs2, texts);
  if (exec.kind === "none")
    return shifting(given2.slice(0, exec.reads), "again");
  if (exec.kind === "unknown-option")
    return exec;
  const run = exec.kind === "command" ? exec.words : [];
  const command3 = new Set(run);
  const own = given2.filter((_, i) => !command3.has(i));
  const shifted2 = shifting(own, "again");
  if (shifted2 !== null)
    return shifted2;
  const [first2] = run;
  if (first2 !== void 0) {
    const word = nth(given2, first2);
    const open2 = !given2.slice(0, first2).some(({ value }) => value === "--");
    if (open2 && mayBeOption(word))
      return { kind: "unknown-option", option: word.written };
  }
  const folders = [null];
  if (exec.kind === "stdin")
    return { kind: "stdin", folders };
  if (exec.kind === "call")
    return {
      kind: "call",
      script: exec.script.includes(UNKNOWN) ? null : exec.script,
      folders
    };
  return {
    kind: "reordered",
    at: from + own.length,
    folders,
    words: [
      ...words.slice(0, from),
      ...own,
      ...exec.words.map((i) => nth(given2, i))
    ],
    // npm exports a key its command line gives as npm_config_* (@npmcli/config
    // set-envs.js).
    edits: exec.nodeGyp ? [{ kind: "vary", names: ["npm_config_node_gyp"] }] : []
  };
}
function ended(words, at) {
  const before = words[at - 1];
  return before !== void 0 && unquote(before.written) === "--";
}
function shifting(read2, reading) {
  const word = read2.find((word2) => mayShift(word2) && (reading === "once" || word2.value === null || word2.fields === null || holdsPattern(word2.node)));
  return word === void 0 ? null : { kind: "unknown-option", option: word.written };
}
function unreadOption(words, read2) {
  const word = words[read2.at];
  const over = ended(words, read2.at) && read2.options.at(-1)?.next !== read2.at;
  return word === void 0 || over || !mayBeOption(word) ? null : { kind: "unknown-option", option: word.written };
}
var unreadAssignment = (word) => word?.value === null ? { kind: "unknown-option", option: word.written } : null;
function preservedBy(option, words) {
  if (option.value !== null)
    return {
      kind: "names",
      names: option.value.split(",").filter((name) => name !== "")
    };
  if (unquote(nth(words, option.at).written).includes("="))
    return { kind: "unknown" };
  return { kind: "all" };
}
function atSplit(wrapper, words, from, options, reading) {
  const split = options.find(({ name }) => wrapper.meanings[name] === "split");
  if (split === void 0)
    return null;
  const { value, at, cluster, next: next2 } = split;
  const shifted2 = shifting(words.slice(from, next2), reading);
  if (shifted2 !== null)
    return shifted2;
  const before = options.slice(0, options.indexOf(split));
  if (value === null || before.some(({ name }) => name === "-"))
    return { kind: "unknown-text" };
  return {
    kind: "split",
    string: value,
    at,
    cluster,
    next: next2,
    edits: before.filter(({ name }) => wrapper.meanings[name] === "unset").map(({ value: name }) => ({ kind: "unset", name }))
  };
}
function meant(wrapper, words, from, reading) {
  let at = from;
  let unread3 = null;
  if (wrapper.kind === "command" && wrapper.legacy !== void 0)
    while (at < words.length && wrapper.legacy.test(unquote(nth(words, at).written)))
      at += 1;
  const options = [];
  const assigned = [];
  for (; ; ) {
    const read2 = readOptions(wrapper.grammar, words, at);
    const split = atSplit(wrapper, words, from, read2.options, reading);
    if (split !== null)
      return split;
    if (read2.kind === "unknown-option")
      return read2;
    options.push(...read2.options);
    at = read2.at;
    if (wrapper.kind !== "command" || wrapper.operands.kind !== "rest")
      unread3 = unreadOption(words, read2);
    if (unread3 !== null)
      break;
    const among = wrapper.kind === "command" && wrapper.operands.kind === "assignments-among-options" ? wrapper.operands.pattern : null;
    if (among === null || at >= words.length || ended(words, at))
      break;
    const word = nth(words, at);
    if (!among.test(word.masked)) {
      if (!word.masked.startsWith("/"))
        unread3 = unreadAssignment(word);
      break;
    }
    assigned.push({ kind: "set", at });
    at += 1;
  }
  const shifted2 = shifting(words.slice(from, at), reading);
  if (shifted2 !== null)
    return shifted2;
  const folders = [];
  const edits = [];
  let preserved = NOTHING_PRESERVED;
  let call2 = null;
  let shell = false;
  let alone = false;
  let stay = false;
  let lost = false;
  for (const option of options) {
    const effect = wrapper.meanings[option.name];
    if (typeof effect === "object") {
      edits.push({ kind: "vary", names: effect.sets });
      continue;
    }
    switch (effect) {
      case "folder":
        folders.push(option.value);
        break;
      case "call":
        call2 = { script: option.value };
        break;
      case "shell":
        shell = true;
        break;
      case "alone":
        alone = true;
        break;
      case "alone-without-value":
        if (option.value === null)
          alone = true;
        break;
      case "clear-environment-and-may-end":
        if (!alone && option.next !== at)
          return { kind: "unknown-option", option: option.name };
        edits.push({ kind: "clear" });
        break;
      case "clear-environment":
        edits.push({ kind: "clear" });
        break;
      case "unset":
        edits.push({ kind: "unset", name: option.value });
        break;
      case "read-environment":
        edits.push({ kind: "unknown", keep: [] });
        break;
      case "preserve-environment":
        preserved = joinPreserved(preserved, preservedBy(option, words));
        break;
      case "unknown-folder":
        lost = true;
        break;
      case "stay":
        stay = true;
        break;
      // atSplit returned at the first one.
      case "split":
      case "inert":
      case "walked":
        break;
      case "refused":
      case void 0:
        return { kind: "unknown-option", option: option.name };
    }
  }
  if (lost)
    folders.push(null);
  if (alone)
    return { kind: "alone" };
  if (unread3 !== null)
    return unread3;
  return {
    kind: "options",
    at,
    options,
    folders,
    edits: [
      ...wrapper.kind === "command" ? wrapper.edits(preserved) : [],
      ...edits,
      ...assigned
    ],
    call: call2,
    shell,
    stay
  };
}
function unwrapSubcommand(wrapper, words, from, reading) {
  const before = meant(wrapper, words, from, reading);
  const ends = (next2) => ({
    subcommand: null,
    script: false,
    next: next2
  });
  if (before.kind === "unknown-option")
    return ends(words.slice(from).some((word2) => {
      const name2 = unquote(word2.written);
      return mayShift(word2) || !name2.startsWith("-") && !wrapper.builtins.has(name2);
    }) ? before : null);
  if (before.kind === "alone")
    return ends(null);
  if (before.kind !== "options")
    return ends(before);
  const word = words[before.at];
  if (word === void 0)
    return ends(null);
  const name = unquote(word.written);
  if (wrapper.builtins.has(name))
    return ends(null);
  const joined2 = (after) => {
    if (after === null || !("folders" in after))
      return after;
    const folders = [...before.folders, ...after.folders];
    if (after.kind === "call")
      return { ...after, folders };
    const edits = [...before.edits, ...after.edits];
    return after.kind === "next" ? {
      ...after,
      folders,
      options: [...before.options, ...after.options],
      edits
    } : { ...after, folders, edits };
  };
  const then = wrapper.subcommands.get(name);
  if (then !== void 0)
    return {
      subcommand: name,
      script: false,
      next: joined2(commandOptions(then, words, before.at + 1, reading))
    };
  const scripts = wrapper.scripts.get(name);
  if (scripts !== void 0) {
    const after = commandOptions(scripts, words, before.at + 1, reading);
    return {
      subcommand: name,
      script: after?.kind === "next",
      next: joined2(after)
    };
  }
  if (wrapper.paths === "folder" && /[\\/]/.test(name) && !/^@[^/]+\/[^/]+$/.test(name)) {
    const shifted2 = shifting([word], reading);
    if (shifted2 !== null)
      return ends(shifted2);
    const again = unwrapSubcommand(wrapper, words, before.at + 1, reading);
    const after = again.next;
    if (after === null || !("folders" in after))
      return again;
    return {
      ...again,
      next: joined2({ ...after, folders: [word.value, ...after.folders] })
    };
  }
  return {
    subcommand: null,
    script: true,
    next: {
      kind: "next",
      at: before.at,
      folders: before.folders,
      options: before.options,
      edits: before.edits
    }
  };
}
var DURATION = /^(?:\s*\+?(?:(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|0x(?:[\da-f]+(?:\.[\da-f]*)?|\.[\da-f]+)(?:p[+-]?\d+)?|inf(?:inity)?)[smhd]?|\$\{?[A-Z_]\w*\}?)$/i;
var optionAfterOperand = (words, at) => {
  for (let i = at; i < words.length; i += 1) {
    const word = unquote(nth(words, i).written);
    if (word === "--")
      return null;
    if (/^-./.test(word))
      return word;
  }
  return null;
};
function commandOptions(wrapper, words, from, reading) {
  const options = meant(wrapper, words, from, reading);
  if (options.kind === "alone")
    return null;
  if (options.kind !== "options")
    return options;
  let j = options.at;
  const written = (i) => unquote(words[i]?.written ?? "");
  const folders = [...options.folders];
  const edits = [...options.edits];
  const operands2 = wrapper.operands;
  const shifted2 = () => shifting(words.slice(options.at, j), reading);
  switch (operands2.kind) {
    case "none":
    case "rest":
      break;
    case "assignments": {
      if (written(j) === "-")
        return { kind: "unknown-option", option: "-" };
      while (j < words.length && operands2.pattern.test(nth(words, j).masked)) {
        edits.push({ kind: "set", at: j });
        j += 1;
      }
      const unread3 = unreadAssignment(words[j]);
      if (unread3 !== null)
        return unread3;
      break;
    }
    case "assignments-among-options":
      break;
    case "duration":
      if (j >= words.length)
        return null;
      if (!DURATION.test(written(j)))
        return { kind: "unknown-option", option: written(j) };
      j += 1;
      break;
    case "root":
      if (j >= words.length)
        return null;
      if (!options.stay)
        folders.push(nth(words, j).value);
      j += 1;
      break;
    case "lock-file": {
      if (j >= words.length)
        return null;
      j += 1;
      const command3 = words[j];
      if (command3 !== void 0 && mayBeOption(command3))
        return { kind: "unknown-option", option: command3.written };
      if (written(j) === "-c" || written(j) === "--command") {
        const script = words[j + 1];
        return shifted2() ?? {
          kind: "call",
          script: script === void 0 || mayShift(script) ? null : script.value,
          folders
        };
      }
      break;
    }
    case "one":
    case "optional": {
      if (operands2.kind === "one" && j >= words.length)
        return null;
      const at = Math.min(j + 1, words.length);
      const over = !operands2.again || at === j || ended(words, j);
      j = at;
      if (over)
        break;
      const after = shifted2() ?? commandOptions({
        ...wrapper,
        operands: operands2.kind === "one" ? REST : NONE,
        edits: NO_EDITS
      }, words, at, reading);
      if (after === null || !("folders" in after))
        return after;
      folders.push(...after.folders);
      if (after.kind === "next" && options.call !== null)
        return { kind: "call", script: options.call.script, folders };
      if (after.kind === "call")
        return { ...after, folders };
      edits.push(...after.edits);
      return after.kind === "next" ? {
        ...after,
        folders,
        options: [...options.options, ...after.options],
        edits
      } : { ...after, folders, edits };
    }
  }
  const refused = shifted2();
  if (refused !== null)
    return refused;
  if (wrapper.grammar.permute === "owners-differ" && !ended(words, j)) {
    const option = optionAfterOperand(words, j);
    if (option !== null)
      return { kind: "unknown-option", option };
  }
  if (options.call !== null)
    return { kind: "call", script: options.call.script, folders };
  return options.shell ? { kind: "shell", at: j, folders, edits } : { kind: "next", at: j, folders, options: options.options, edits };
}
var XARGS2 = command(XARGS, {
  "-h": "alone",
  "-v": "alone",
  "--process-slot-var": "refused",
  "-0": "inert",
  "-a": "inert",
  "-E": "inert",
  "-e": "inert",
  "-i": "inert",
  "-I": "inert",
  "-l": "inert",
  "-L": "inert",
  "-n": "inert",
  "-o": "inert",
  "-p": "inert",
  "-r": "inert",
  "-s": "inert",
  "-t": "inert",
  "-x": "inert",
  "-P": "inert",
  "-d": "inert",
  "-J": "inert",
  "-R": "inert",
  "-S": "inert"
});
var SSH2 = command(SSH, {
  "-V": "alone",
  "-G": "alone",
  "-Q": "alone",
  "-Z": "alone",
  "-o": "walked",
  "-F": "walked",
  "-1": "inert",
  "-2": "inert",
  "-4": "inert",
  "-6": "inert",
  "-A": "inert",
  "-C": "inert",
  "-K": "inert",
  "-M": "inert",
  "-N": "inert",
  "-T": "inert",
  "-X": "inert",
  "-Y": "inert",
  "-a": "inert",
  "-f": "inert",
  "-g": "inert",
  "-k": "inert",
  "-n": "inert",
  "-q": "inert",
  "-s": "inert",
  "-t": "inert",
  "-v": "inert",
  "-x": "inert",
  "-y": "inert",
  "-B": "inert",
  "-D": "inert",
  "-E": "inert",
  "-I": "inert",
  "-J": "inert",
  "-L": "inert",
  "-O": "inert",
  "-P": "inert",
  "-R": "inert",
  "-S": "inert",
  "-W": "inert",
  "-b": "inert",
  "-c": "inert",
  "-e": "inert",
  "-i": "inert",
  "-l": "inert",
  "-m": "inert",
  "-p": "inert",
  "-w": "inert"
}, { kind: "one", again: true });
var SU2 = command(SU, {
  ...UTIL_LINUX,
  "-c": "call",
  "-C": "call",
  "-l": "unknown-folder",
  "-": "unknown-folder",
  "-f": "inert",
  "-g": "inert",
  "-G": "inert",
  "-m": "inert",
  "-p": "inert",
  "-P": "inert",
  "-T": "inert",
  "-s": "inert",
  "-u": "inert",
  "-w": "inert"
}, { kind: "optional", again: true });
var WATCH2 = command(WATCH, {
  "-h": "alone",
  "-v": "alone",
  "-x": "walked",
  "-b": "inert",
  "-C": "inert",
  "-c": "inert",
  "-e": "inert",
  "-f": "inert",
  "-d": "inert",
  "-g": "inert",
  "-q": "inert",
  "-n": "inert",
  "-p": "inert",
  "-r": "inert",
  "-s": "inert",
  "-t": "inert",
  "-w": "inert"
});
var FIND_RUNS = /* @__PURE__ */ new Map([
  ["-exec", "here"],
  ["-ok", "here"],
  ["-execdir", "file"],
  ["-okdir", "file"]
]);
var switches = (...names) => names.map((name) => ({ name, arg: "optional" }));
var values = (...names) => names.map((name) => ({ name, arg: "required" }));
var aliased = (options, aliases) => options.map((option) => {
  const alias = aliases[option.name];
  return alias === void 0 ? option : { ...option, alias };
});
var DOCKER_GLOBAL = command({
  short: "Dc:H:l:hv",
  long: aliased([
    ...switches("debug", "help", "tls", "tlsverify", "version"),
    ...values("config", "context", "host", "log-level", "tlscacert", "tlscert", "tlskey")
  ], {
    debug: "D",
    context: "c",
    host: "H",
    "log-level": "l",
    help: "h",
    version: "v"
  }),
  permute: false
}, {
  "-h": "alone",
  "-v": "alone",
  "-D": "inert",
  "-c": "inert",
  "-H": "inert",
  "-l": "inert",
  "--tls": "inert",
  "--tlsverify": "inert",
  "--config": "inert",
  "--tlscacert": "inert",
  "--tlscert": "inert",
  "--tlskey": "inert"
});
var DOCKER_RUN = {
  short: "ditPqa:c:e:h:l:m:p:u:v:w:",
  long: [
    ...switches("detach", "disable-content-trust", "help", "init", "interactive", "no-healthcheck", "oom-kill-disable", "privileged", "publish-all", "quiet", "read-only", "rm", "sig-proxy", "tty", "use-api-socket"),
    ...values("add-host", "annotation", "attach", "blkio-weight", "blkio-weight-device", "cap-add", "cap-drop", "cgroup-parent", "cgroupns", "cidfile", "cpu-period", "cpu-quota", "cpu-rt-period", "cpu-rt-runtime", "cpu-shares", "cpus", "cpuset-cpus", "cpuset-mems", "detach-keys", "device", "device-cgroup-rule", "device-read-bps", "device-read-iops", "device-write-bps", "device-write-iops", "dns", "dns-option", "dns-search", "domainname", "entrypoint", "env", "env-file", "expose", "gpus", "group-add", "health-cmd", "health-interval", "health-retries", "health-start-interval", "health-start-period", "health-timeout", "hostname", "ip", "ip6", "ipc", "isolation", "label", "label-file", "link", "link-local-ip", "log-driver", "log-opt", "mac-address", "memory", "memory-reservation", "memory-swap", "memory-swappiness", "mount", "name", "network", "network-alias", "oom-score-adj", "pid", "pids-limit", "platform", "publish", "pull", "restart", "runtime", "security-opt", "shm-size", "stop-signal", "stop-timeout", "storage-opt", "sysctl", "tmpfs", "ulimit", "umask", "user", "userns", "uts", "volume", "volume-driver", "volumes-from", "workdir")
  ],
  permute: false
};
var COMPOSE = {
  short: "vf:p:",
  long: [
    ...switches("all-resources", "compatibility", "dry-run", "help", "verbose", "version"),
    ...values("ansi", "env-file", "file", "parallel", "profile", "progress", "project-directory", "project-name")
  ],
  permute: false
};
var COMPOSE_COMMANDS = /* @__PURE__ */ new Map([
  [
    "exec",
    {
      short: "ditTe:u:w:",
      long: [
        ...switches("detach", "dry-run", "help", "interactive", "no-TTY", "no-tty", "privileged", "tty"),
        ...values("env", "index", "user", "workdir")
      ],
      permute: false
    }
  ],
  [
    "run",
    {
      short: "diqtPTe:l:p:u:v:w:",
      long: [
        ...switches("build", "detach", "dry-run", "help", "interactive", "no-TTY", "no-deps", "no-tty", "quiet", "quiet-build", "quiet-pull", "remove-orphans", "rm", "service-ports", "tty", "use-aliases"),
        ...values("cap-add", "cap-drop", "entrypoint", "env", "env-from-file", "label", "name", "publish", "pull", "user", "volume", "workdir")
      ],
      permute: false
    }
  ]
]);
function dockerCommand(words) {
  const compose = baseName(words[0]?.written ?? "") === "docker-compose";
  let i = 1;
  if (!compose) {
    const global = meant(DOCKER_GLOBAL, words, 1, "once");
    if (global.kind === "unknown-option")
      return global;
    if (global.kind !== "options")
      return null;
    i = global.at;
  }
  let grammar = DOCKER_RUN;
  if (compose || words[i]?.written === "compose") {
    const end2 = readOptions(COMPOSE, words, compose ? i : i + 1);
    if (end2.kind === "unknown-option")
      return end2;
    i = end2.at;
    grammar = COMPOSE_COMMANDS.get(words[i]?.written ?? "");
  } else {
    if (words[i]?.written === "container")
      i += 1;
    const verb = words[i]?.written;
    if (verb !== "run" && verb !== "exec")
      grammar = void 0;
  }
  if (grammar === void 0) {
    const subcommand = words[i];
    return subcommand?.value === null ? { kind: "unknown-option", option: subcommand.written } : shifting(words.slice(1, i + 1), "once");
  }
  const end = readOptions(grammar, words, i + 1);
  if (end.kind === "unknown-option")
    return end;
  const unread3 = unreadOption(words, end);
  if (unread3 !== null)
    return unread3;
  const at = end.at + 1;
  const shifted2 = shifting(words.slice(1, at), "once");
  if (shifted2 !== null)
    return shifted2;
  if (words[i]?.written === "exec")
    return at < words.length ? { kind: "exec", at } : null;
  if (end.at >= words.length)
    return null;
  const entrypoint = end.options.findLast(({ name }) => name === "--entrypoint");
  return entrypoint === void 0 ? { kind: "image", at } : { kind: "entrypoint", entrypoint, at };
}

// ../../../../node_modules/@zukhruf/shell/dist/option-commands.js
function read(grammar, words) {
  const tokens = words.map((value) => ({
    written: value ?? "",
    masked: value ?? "",
    value
  }));
  const options = readOptions(grammar, tokens, 1);
  if (options.kind !== "options")
    return options;
  const ended2 = words[options.at - 1] === "--" && options.at - 1 >= 1;
  return words[options.at] === null && !ended2 ? "unknown" : options;
}
var BASH_LETTERS = "abefhkmnprtuvxBCEHPT";
var BASH_SET2 = {
  short: `${BASH_LETTERS}o;`,
  long: [],
  permute: false,
  plus: true
};
var BASH_SET_NAMES = /* @__PURE__ */ new Set([
  "allexport",
  "braceexpand",
  "emacs",
  "errexit",
  "errtrace",
  "functrace",
  "hashall",
  "histexpand",
  "history",
  "ignoreeof",
  "interactive-comments",
  "keyword",
  "monitor",
  "noclobber",
  "noexec",
  "noglob",
  "nolog",
  "notify",
  "nounset",
  "onecmd",
  "physical",
  "pipefail",
  "posix",
  "privileged",
  "verbose",
  "vi",
  "xtrace"
]);
function bashSet(options, words) {
  const checked = read(BASH_SET2, words);
  if (checked === "unknown")
    return forgetNamed(options, "set");
  if (checked.kind === "unknown-option")
    return "refused";
  let changed = options;
  for (let at = 1; at < words.length; at += 1) {
    const word = words[at];
    if (word === null)
      return forgetNamed(changed, "set");
    if (word === void 0 || word === "-" || word === "--")
      break;
    if (!/^[-+]/.test(word))
      break;
    const on = word.startsWith("-");
    for (const letter of word.slice(1)) {
      if (letter !== "o") {
        if (!BASH_LETTERS.includes(letter))
          return changed;
        changed = setLetter(changed, letter, on);
        continue;
      }
      const name = words[at + 1];
      if (name === null)
        return forgetNamed(changed, "set");
      if (name === void 0 || name === "" || /^[-+]/.test(name))
        continue;
      at += 1;
      if (!BASH_SET_NAMES.has(name))
        return changed;
      changed = setNamed(changed, name, on);
    }
  }
  return changed;
}
var DASH_SET = {
  short: "abefimsuvxCEIVo:",
  long: [],
  permute: false,
  plus: true
};
var DASH_SET_NAMES = /* @__PURE__ */ new Set([
  "errexit",
  "noglob",
  "ignoreeof",
  "interactive",
  "monitor",
  "noexec",
  "stdin",
  "xtrace",
  "verbose",
  "vi",
  "emacs",
  "noclobber",
  "allexport",
  "notify",
  "nounset",
  "nolog",
  "pipefail",
  "debug"
]);
function dashSet(options, words) {
  const checked = read(DASH_SET, words);
  if (checked === "unknown")
    return forgetNamed(options, "set");
  if (checked.kind === "unknown-option")
    return "refused";
  let changed = options;
  for (const option of checked.options) {
    const on = option.sign === "-";
    if (option.name !== "-o") {
      if (option.name === "-a" || option.name === "-e")
        changed = setLetter(changed, option.name.slice(1), on);
      continue;
    }
    if (option.value === null) {
      if (words[option.at + 1] === void 0)
        continue;
      return forgetNamed(changed, "set");
    }
    if (!DASH_SET_NAMES.has(option.value))
      return "refused";
    if (option.value === "allexport" || option.value === "errexit")
      changed = setNamed(changed, option.value, on);
  }
  return changed;
}
function setCommand(options, words) {
  if (options.variant === "zsh")
    return zshSet(options, words);
  const bash = bashSet(options, words);
  if (options.variant === "bash")
    return bash === "refused" ? options : bash;
  const dash = dashSet(options, words);
  if (bash === "refused")
    return dash === "refused" ? options : dash;
  return bash;
}
var SHOPT = { short: "psuoq", long: [], permute: false };
function shoptCommand(options, words) {
  if (options.variant === "zsh")
    return options;
  const flags = read(SHOPT, words);
  if (flags === "unknown")
    return forgetOptions(options);
  if (flags.kind === "unknown-option")
    return options;
  const has = (flag) => flags.options.some(({ name }) => name === flag);
  if (has("-s") === has("-u"))
    return options;
  const kind = has("-o") ? "shopt-o" : "shopt";
  let changed = options;
  for (const name of words.slice(flags.at))
    changed = setNamed(changed, name, has("-s"), kind);
  return changed;
}
var ZSH_LETTERS = "0123456789BCDEFGHIJKLMNOPQRSTUVWXYZabdefghiklmnprtuvwxy";
var optionName = (option, words) => option.value ?? (words[option.at + 1] === void 0 ? "lists" : null);
var ZSH_SET = {
  short: `${ZSH_LETTERS.replace("A", "").replace("s", "")}o:A:s`,
  long: [],
  permute: false,
  plus: true
};
function zshSet(options, words) {
  const parsed = read(ZSH_SET, words);
  if (parsed === "unknown" || parsed.kind === "unknown-option")
    return forgetOptions(options);
  let changed = options;
  for (const option of parsed.options) {
    if (option.name === "-A")
      break;
    changed = zshOption(changed, option, option.sign === "-", words);
  }
  return changed;
}
function zshOption(options, option, on, words) {
  if (option.name !== "-o")
    return setLetter(options, option.name.slice(1), on);
  const name = optionName(option, words);
  return name === "lists" ? options : setNamed(options, name, on);
}
var EMULATE_FLAGS = { short: "lLR", long: [], permute: false };
var EMULATE_OPTIONS = {
  short: `${ZSH_LETTERS.replace("c", "")}o:c:`,
  long: [],
  permute: false,
  plus: true
};
var EMULATE_ZSH_LETTERS = "0123456789BCDEFGHIJKLMNOPQRSTUVWXYZabdefghiklmnprstuvwxy";
var EMULATE_KSH_LETTERS = "CTXabefilmnprstuvx";
function laterCommands(options, words) {
  const forgotten = forgetOptions(options);
  const tokens = words.map((value) => ({
    written: value ?? "",
    masked: value ?? "",
    value
  }));
  const texts = /* @__PURE__ */ new Map();
  for (let from = 1; from < words.length; from += 1) {
    const read2 = readOptions(EMULATE_OPTIONS, tokens, from);
    if (read2.kind !== "options")
      continue;
    for (const option of read2.options)
      if (option.name === "-c" && option.next <= words.length)
        texts.set(option.at, option.value);
  }
  const [first2, ...more] = texts.values();
  return first2 === void 0 ? { kind: "sets", options: forgotten } : { kind: "may-run", options: forgotten, texts: [first2, ...more] };
}
function emulateCommand(options, words) {
  const sets = { kind: "sets", options: forgetOptions(options) };
  const flags = read(EMULATE_FLAGS, words);
  if (flags === "unknown")
    return laterCommands(options, words);
  if (flags.kind === "unknown-option")
    return sets;
  const mode = words[flags.at];
  if (mode === void 0 || flags.options.some(({ name }) => name === "-l"))
    return sets;
  if (mode === null)
    return laterCommands(options, words);
  const after = words.slice(flags.at);
  const rest = read(EMULATE_OPTIONS, after);
  if (rest === "unknown")
    return laterCommands(options, words);
  if (rest.kind === "unknown-option" || rest.at < after.length)
    return sets;
  const live = options.shOptionLetters;
  let unknown = false;
  for (const option of rest.options) {
    if (option.name === "-c" || option.name === "-o")
      continue;
    const letter = option.name.slice(1);
    const zsh = EMULATE_ZSH_LETTERS.includes(letter);
    const ksh = EMULATE_KSH_LETTERS.includes(letter);
    const takes = live === null ? zsh === ksh ? zsh : null : live ? ksh : zsh;
    if (takes === false)
      return sets;
    if (takes === null)
      unknown = true;
  }
  const command3 = rest.options.find(({ name }) => name === "-c");
  return command3 === void 0 ? sets : {
    kind: "runs",
    options: sets.options,
    text: unknown ? null : command3.value
  };
}
function starts(variant, shell, bash) {
  switch (variant) {
    case "bash":
      return { variant, ...shell, actsLikeSh: false, ...bash };
    case "posix":
      return {
        variant,
        ...shell,
        actsLikeSh: true,
        noprofile: bash.noprofile
      };
    case "zsh":
      return { variant, ...shell };
  }
}
var BASH_VALUE_OPTIONS = /* @__PURE__ */ new Set([
  "--rcfile",
  "--init-file"
]);
function shellFlags(variant, tokens) {
  const words = tokens.map((token) => mayShift(token) ? null : token.value);
  const changes = [];
  let runsString = false;
  let readsStdin = false;
  let unknown = false;
  let login = false;
  let interactive = false;
  let noprofile = false;
  let norc = false;
  let rcfile;
  let operand;
  let emulation = "zsh";
  let i = 1;
  const named3 = (name, on) => {
    if (name === void 0 || !on || variant !== "zsh")
      return;
    if (name === null) {
      login = null;
      interactive = null;
      return;
    }
    const plain = name.toLowerCase().replaceAll("_", "");
    if (plain === "login")
      login = true;
    if (plain === "interactive")
      interactive = true;
  };
  const anyOption = () => {
    unknown = true;
    login = null;
    interactive = null;
    readsStdin = true;
    emulation = null;
    changes.push(forgetOptions);
  };
  const takeValues = (count2) => {
    if (tokens.slice(i + 1, i + 1 + count2).some(mayShift))
      anyOption();
    i += count2;
  };
  if (variant === "zsh" && words[1] === "--emulate") {
    const mode = words[2];
    emulation = mode ?? null;
    changes.push((options) => options.variant === "zsh" ? emulateCommand(options, ["emulate", mode ?? null]).options : options);
    takeValues(1);
    i += 1;
  }
  for (; i < words.length; i += 1) {
    const word = words[i];
    if (word === null || word === void 0) {
      if (runsString || word === void 0 || // The fields of a value that holds a pattern start past its leading blanks.
      NO_OPTION.test(nth(tokens, i).written.trimStart())) {
        operand = i;
        break;
      }
      anyOption();
      continue;
    }
    if (word === "--" || word === "-") {
      operand = i + 1;
      break;
    }
    if (BASH_VALUE_OPTIONS.has(word)) {
      if (variant === "bash")
        rcfile = words[i + 1] ?? null;
      takeValues(1);
      continue;
    }
    if (/^(?:--|\+-)[a-z]/i.test(word)) {
      if (word === "--posix" && variant !== "zsh")
        changes.push((options) => setNamed(options, "posix", true));
      if (word === "--login" && variant !== "zsh")
        login = true;
      if (word === "--noprofile" && variant !== "zsh")
        noprofile = true;
      if (word === "--norc" && variant !== "zsh")
        norc = true;
      if (variant === "zsh") {
        const name = word.slice(2).replaceAll("-", "_");
        named3(name, word.startsWith("--"));
        changes.push((options) => setNamed(options, name, word.startsWith("--")));
      }
      continue;
    }
    if (!/^[-+]./.test(word)) {
      operand = i;
      break;
    }
    const on = word.startsWith("-");
    let taken = 0;
    for (let k = 0; k < word.length - 1; k += 1) {
      const letter = word.charAt(k + 1);
      if (letter === "c" && on)
        runsString = true;
      else if (letter === "s" && on)
        readsStdin = true;
      else if (letter === "o" && variant === "zsh") {
        const rest = word.slice(k + 2);
        const name = rest === "" ? words[i + 1 + taken] : rest;
        if (rest === "")
          taken += 1;
        named3(name, on);
        if (name !== void 0)
          changes.push((options) => setNamed(options, name, on));
        break;
      } else if (letter === "o" || letter === "O" && variant !== "zsh") {
        const name = words[i + 1 + taken];
        taken += 1;
        if (letter === "o")
          named3(name, on);
        if (name !== void 0)
          changes.push((options) => setNamed(options, name, on, letter === "O" ? "shopt" : "set"));
      } else {
        if (letter === "l" && on)
          login = true;
        if (letter === "i" && on)
          interactive = true;
        changes.push((options) => setLetter(options, letter, on));
      }
    }
    takeValues(taken);
  }
  return {
    runsString,
    readsStdin,
    operand,
    emulation,
    unknown,
    starts: starts(variant, { login, interactive }, {
      noprofile,
      norc,
      rcfile
    }),
    options: (start) => changes.reduce((options, change) => change(options), start)
  };
}
function arraySet(variant, words) {
  if (variant !== "zsh")
    return null;
  let array = null;
  let sorted = false;
  let at = 1;
  for (; at < words.length; at += 1) {
    const word = words[at] ?? null;
    if (array !== null)
      break;
    if (word === null)
      return "unknown";
    if (!/^[-+]./.test(word))
      break;
    for (let i = 1; i < word.length; i += 1) {
      const letter = word.charAt(i);
      if (letter === "s")
        sorted = true;
      else if (letter === "o") {
        if (i + 1 === word.length)
          at += 1;
        break;
      } else if (letter === "A") {
        const rest = word.slice(i + 1);
        const name = rest === "" ? words[at += 1] : rest;
        if (name === void 0)
          return null;
        array = { name, how: word.startsWith("-") ? "replace" : "initial" };
        break;
      }
    }
  }
  if (array === null)
    return null;
  if (array.name === null)
    return "unknown";
  const values3 = words.slice(at);
  return {
    name: array.name,
    how: array.how,
    values: sorted ? values3.map(() => null) : values3
  };
}

// ../../../../node_modules/@zukhruf/shell/dist/shell-syntax-error.js
var ShellSyntaxError = class extends Error {
  /** Tells this error from other errors in a log. */
  name = "ShellSyntaxError";
  /** The text that did not parse: the line, or a nested script. */
  text;
  /** The language the text was parsed in. */
  variant;
  /** From 1. */
  line;
  /** From 1. */
  column;
  /** mvdan/sh's message, without its place: ``reached EOF without closing quote `"` ``. */
  reason;
  /** `reason` is mvdan/sh's message; `cause` is the error of sh-syntax. */
  constructor(where, options) {
    super(`${where.variant} ${where.line}:${where.column}: ${where.reason}`, options);
    this.text = where.text;
    this.variant = where.variant;
    this.line = where.line;
    this.column = where.column;
    this.reason = where.reason;
  }
};

// ../../../../node_modules/@zukhruf/shell/dist/split-string.js
import { isDeepStrictEqual } from "node:util";
var BLANK = /[ \t\n\v\f\r]/;
var ESCAPES = /* @__PURE__ */ new Map([
  ['"', '"'],
  ["#", "#"],
  ["$", "$"],
  ["'", "'"],
  ["\\", "\\"],
  ["f", "\f"],
  ["n", "\n"],
  ["r", "\r"],
  ["t", "	"],
  ["v", "\v"]
]);
function splitAs(owner, text, variable) {
  const words = [];
  let word = null;
  let quote3 = null;
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    const next2 = text.charAt(i + 1);
    let piece = char;
    if (char === quote3) {
      quote3 = null;
      continue;
    } else if (quote3 === "'") {
      if (char === "\\" && (next2 === "\\" || next2 === "'")) {
        piece = next2;
        i += 1;
      }
    } else if (char === '"' || char === "'" && quote3 === null) {
      quote3 = char;
      piece = "";
    } else if (char === "\\") {
      if (next2 === "c" && quote3 === null)
        break;
      const escaped = ESCAPES.get(next2);
      if (escaped !== void 0)
        piece = escaped;
      else if (next2 === "_")
        piece = quote3 === null ? null : " ";
      else if (owner === "apple" && BLANK.test(next2))
        piece = next2;
      else
        return { kind: "refused" };
      i += 1;
    } else if (char === "$") {
      const name = /^\$\{([a-z_]\w*)\}/i.exec(text.slice(i))?.[1];
      if (name === void 0)
        return { kind: "refused" };
      piece = variable(name);
      if (piece === null)
        return { kind: "unknown" };
      i += "${}".length + name.length - 1;
      if (owner === "apple" && piece === "" && word === null)
        continue;
    } else if (quote3 === null && BLANK.test(char))
      piece = null;
    else if (char === "#" && word === null)
      break;
    if (piece !== null)
      word = word === null ? piece : word + piece;
    else if (word !== null) {
      words.push(word);
      word = null;
    }
  }
  if (quote3 !== null)
    return { kind: "refused" };
  if (word !== null)
    words.push(word);
  return { kind: "words", words };
}
function splitString(text, variable) {
  const gnu = splitAs("gnu", text, variable);
  const apple = splitAs("apple", text, variable);
  return isDeepStrictEqual(gnu, apple) ? gnu : { kind: "unknown" };
}

// ../../../../node_modules/@zukhruf/shell/dist/walker.js
var next = (scope) => /* @__PURE__ */ new Map([["next", scope]]);
function add(ends, edge, scope) {
  ends.set(edge, join(ends.get(edge), scope));
  return ends;
}
function merge(ends, more) {
  for (const [edge, scope] of more)
    add(ends, edge, scope);
  return ends;
}
function take(ends, edge) {
  const taken = ends.get(edge);
  ends.delete(edge);
  return taken;
}
var joined = (ends) => [...ends.values()].reduce(join, void 0);
var falling = (ends, scope) => scope === void 0 ? ends : merge(ends, next(scope));
var OUTSIDE = { loops: 0, function: false };
var lineNumber = (source, offset) => source.subarray(0, offset).toString().split("\n").length;
function readyNow(walker) {
  const ready = /* @__PURE__ */ new Map();
  for (let at = walker; at !== null; at = at.outer)
    if (at.top !== null)
      ready.set(at.script, at.oneRead ? Infinity : lineNumber(at.source, at.top.end));
  return ready;
}
function isReady(walker, ready) {
  const line = ready.get(walker.script);
  return line === void 0 || walker.top !== null && lineNumber(walker.source, walker.top.start) > line;
}

// ../../../../node_modules/@zukhruf/shell/dist/unread.js
function unread(walker, scope) {
  return unreadFrom(readyNow(walker), scope);
}
function unreadFrom(now, scope) {
  scope.cwd = null;
  scope.positional = null;
  forgetAll(scope);
  for (const [name, alias] of scope.aliases)
    scope.aliases.set(name, { ...alias, ready: joinReady(alias.ready, now) });
  scope.unaliased.clear();
  scope.options = forgetOptions(scope.options);
  const { variables } = scope;
  for (const name of variables.names())
    variables.update(name, (variable) => ({
      set: variable.set && { ...variable.set, paths: "some" },
      exported: variable.exported && "some",
      integer: variable.integer && "some",
      nameref: variable.nameref === void 0 ? void 0 : null
    }));
  variables.unlisted = "exported";
  for (const [name, declared] of scope.functions)
    scope.functions.set(name, declared.kind === "unknown" ? { kind: "unknown", paths: "some" } : { kind: "redefinable", declaration: declared.declaration });
  for (const name of scope.exportedFunctions.keys())
    scope.exportedFunctions.set(name, "some");
  for (const frame of scope.locals) {
    for (const name of frame.hidden.keys())
      frame.hidden.set(name, null);
    frame.unnamed = new Map([...variables.names(), ...frame.unnamed?.keys() ?? []].map((name) => [
      name,
      null
    ]));
  }
  if (!("since" in scope.shadowed))
    scope.shadowed = { since: now };
  return scope;
}
function unreadEnds(walker, scope, reach) {
  const at = unread(walker, scope);
  const ends = /* @__PURE__ */ new Map([
    ["next", at],
    ["exit", clone(at)]
  ]);
  if (reach.function)
    ends.set("return", clone(at));
  for (let level = 1; level <= reach.loops; level += 1) {
    ends.set(`break ${level}`, clone(at));
    ends.set(`continue ${level}`, clone(at));
  }
  return ends;
}

// ../../../../node_modules/@zukhruf/shell/dist/walk.js
function* atExit(walker, scope) {
  if (scope === void 0)
    return;
  for (const { action, by, filtered, in: set } of scope.exit)
    yield* reread(walker, action, { kind: "trap", in: set }, clone(scope), filtered, by);
}
var NESTED_DEPTH = 4;
var SHELL_LANGUAGES = /* @__PURE__ */ new Map([
  ["bash", "bash"],
  ["sh", "posix"],
  ["dash", "posix"],
  ["ash", "posix"],
  ["zsh", "zsh"],
  ["fish", "bash"]
]);
var UNREAD_SHELLS = /* @__PURE__ */ new Set([
  "brush",
  "csh",
  "elvish",
  "es",
  "hush",
  "ion",
  "ksh",
  "ksh88",
  "ksh93",
  "loksh",
  "mksh",
  "mrsh",
  "murex",
  "nsh",
  "nu",
  "oh",
  "oksh",
  "osh",
  "pwsh",
  "rbash",
  "rc",
  "rksh",
  "rush",
  "rzsh",
  "sush",
  "tcsh",
  "xonsh",
  "yash",
  "ysh"
]);
function* walkLine(parser, file, text, variant, start) {
  yield* walkScript(file, text, startScope(start.cwd, start.environment, variant, null), {
    source: { kind: "line" },
    parser,
    files: start.read === void 0 ? null : { read: start.read, trees: /* @__PURE__ */ new Map() },
    npm: { parser: null },
    // The host runs the line in a shell with no terminal.
    interactive: false,
    depth: 0,
    filtered: false,
    remote: null,
    unseenLayer: false,
    repeated: false,
    rewritten: false,
    rereads: 0,
    outer: null,
    oneRead: false,
    calls: 0,
    silent: false,
    memo: null
  });
}
function* walkScript(file, text, scope, { source: scriptSource, parser, files, npm, interactive, depth, filtered, remote, unseenLayer, repeated, rewritten, rereads, outer, oneRead, calls, silent, memo }) {
  const source = Buffer.from(text);
  const { variant } = scope.options;
  const known = {
    cwd: scope.cwd,
    variables: scope.variables.clone(),
    positional: scope.positional,
    options: scope.options
  };
  const script = {
    kind: "script",
    stmts: file.stmts,
    text,
    variant,
    depth,
    place: remote ?? localPlace(scope.cwd, exportedEnvironment(scope), scope),
    source: scriptSource,
    word: (node) => toWord(source, node, known, "any")
  };
  yield script;
  const walker = {
    parser,
    files,
    npm,
    interactive,
    source,
    depth,
    rereads,
    outer,
    oneRead,
    top: null,
    remote,
    unseenLayer,
    repeated,
    rewritten,
    script,
    timed: /* @__PURE__ */ new Set(),
    piped: /* @__PURE__ */ new Map(),
    path: [],
    substitution: null,
    reach: outer?.reach ?? OUTSIDE,
    calls,
    silent,
    expands: null,
    memo,
    ignoresErrexit: outer?.ignoresErrexit ?? false
  };
  const ends = yield* statements(walker, file.stmts, scope, filtered);
  if (outer !== null)
    return ends;
  walker.top = null;
  yield* atExit(walker, joined(ends));
  return /* @__PURE__ */ new Map();
}
function* framed(walker, frame, steps) {
  walker.path.push(frame);
  const result = yield* steps();
  walker.path.pop();
  return result;
}
function* ignoringErrexit(walker, steps) {
  const around = walker.ignoresErrexit;
  walker.ignoresErrexit = true;
  const result = yield* steps();
  walker.ignoresErrexit = around;
  return result;
}
function addFailed(walker, ends, failed) {
  const errexit = !walker.ignoresErrexit && failed.options.errexit;
  if (errexit !== false)
    add(ends, "exit", clone(failed));
  return errexit === true ? ends : add(ends, "next", failed);
}
function* within(walker, reach, steps) {
  const around = walker.reach;
  walker.reach = reach;
  const result = yield* steps();
  walker.reach = around;
  return result;
}
function* statements(walker, list, scope, filtered) {
  const ends = /* @__PURE__ */ new Map();
  let at = scope;
  for (const [index, stmt] of list.entries()) {
    if (list === walker.script.stmts)
      walker.top = stmt;
    const out = yield* framed(walker, { kind: "list", list, index }, () => statement(walker, stmt, at, filtered));
    const fallen = take(out, "next");
    merge(ends, out);
    if (fallen === void 0)
      return ends;
    at = fallen;
  }
  return merge(ends, next(at));
}
function* statement(walker, stmt, scope, filtered) {
  const ends = yield* statementEnds(walker, stmt, scope, filtered);
  const passed = take(ends, "passed");
  if (passed !== void 0)
    add(ends, "next", passed);
  const failed = take(ends, "failed");
  if (failed === void 0)
    return ends;
  return stmt?.negated === true ? add(ends, "next", failed) : addFailed(walker, ends, failed);
}
var PIPE_BYTES = 512;
function redirectionsHold(source, stmt, variant) {
  const outputs = /* @__PURE__ */ new Set();
  for (const node of stmt.redirs) {
    const input = source[node.opPos.offset] === "<".charCodeAt(0);
    const fd = node.n?.value ?? (input ? "0" : "1");
    if (!/^\d$/.test(fd))
      return false;
    if (!redirectionOpens(source, node, fd, variant, outputs))
      return false;
    if (input)
      outputs.delete(fd);
    else
      outputs.add(fd);
  }
  return true;
}
function isShortText(word) {
  const parts = word.parts.flatMap((part) => part.type === "DblQuoted" && !part.dollar ? part.parts : [part]);
  return parts.every((part) => part.type === "Lit" || part.type === "SglQuoted") && Buffer.byteLength(parts.map(({ value }) => value).join("")) < PIPE_BYTES;
}
function redirectionOpens(source, node, fd, variant, outputs) {
  if (node.word === null)
    return false;
  const target2 = scriptText(source, node.word);
  switch (node.op) {
    // bash feeds a here-document and a here-string alike (redir.c here_document_to_fd): a
    // short text through a pipe, an empty one from /dev/null and a long one from a temporary
    // file. zsh writes each to a temporary file.
    case RedirOperator.Hdoc:
    case RedirOperator.DashHdoc:
      return variant === "bash" && (node.hdoc === null || isShortText(node.hdoc));
    // bash expands a `~` that starts a here-string or stands after a `:` in it (probed).
    case RedirOperator.WordHdoc:
      return variant === "bash" && !target2.includes("~") && isShortText(node.word);
    // A copy fails where the line closed the descriptor it copies, and `<&FILE` is an
    // ambiguous redirect.
    case RedirOperator.DplIn:
      return false;
    // `>&FILE` opens the file on descriptor 1 alone: `2>&FILE` is an ambiguous redirect.
    // POSIX leaves it unspecified (XCU 2.7.6), and dash refuses it.
    case RedirOperator.DplOut:
      return outputs.has(target2) || variant !== "posix" && fd === "1" && target2 === "/dev/null";
    default:
      return target2 === "/dev/null";
  }
}
function forgetDescriptor(redirect, scope) {
  const name = /^\{([a-z_]\w*)/i.exec(redirect.n?.value ?? "")?.[1];
  if (name === void 0)
    return;
  const written = target(scope, name);
  if (written === null) {
    forgetAll(scope);
    return;
  }
  const was = scope.variables.get(written);
  forgetNumber(scope, written);
  scope.variables.update(written, (now) => joinVariable(was, now));
}
function* statementEnds(walker, stmt, scope, filtered) {
  if (stmt === null)
    return next(scope);
  const stdoutRedirected = filtered || stmt.redirs.some((r) => stdoutToFile(walker.source, r));
  for (const redirect of stmt.redirs) {
    yield* substitutions(walker, stmt, redirect, scope);
    forgetDescriptor(redirect, scope);
  }
  const refused = stmt.background || redirectionsHold(walker.source, stmt, scope.options.variant) ? void 0 : refusedScope(walker, stmt.cmd, scope);
  if (!stmt.cmd)
    return refused === void 0 ? next(scope) : next(scope).set("failed", refused);
  if (!stmt.background) {
    const before = optionVariables(scope);
    const ends = stmt.negated ? yield* ignoringErrexit(walker, () => command2(walker, stmt, scope, stdoutRedirected)) : yield* command2(walker, stmt, scope, stdoutRedirected);
    if (refused !== void 0)
      merge(ends, refusedEnds(walker, stmt.cmd, refused, joined(ends), stmt.negated));
    for (const at of ends.values())
      optionsWritten(before, at);
    return ends;
  }
  yield* subshell(walker, scope, (own) => command2(walker, stmt, own, stdoutRedirected));
  return next(scope);
}
var isSimple = (cmd) => cmd?.type === "CallExpr" || cmd?.type === "DeclClause" || cmd?.type === "LetClause";
function refusedScope(walker, cmd, scope) {
  const refused = clone(scope);
  if (isSimple(cmd))
    forgetExpansionWrites(walker, cmd, refused);
  return refused;
}
function surelyNamed(walker, cmd, scope) {
  let words;
  if (cmd.type === "CallExpr")
    words = cmd.args;
  else if (cmd.type === "LetClause")
    words = [letWord(cmd)];
  else
    words = cmd.variant === null ? [] : [litWord(cmd.variant)];
  return aliasCommand(walker, words, scope) === null && lexemes(walker.source, words, scope).some((word) => {
    const fields = positionalFrom([word]);
    return fields !== null && fields.length > 0;
  });
}
function refusedEnds(walker, cmd, before, after, negated) {
  if (!isSimple(cmd))
    return /* @__PURE__ */ new Map([[negated ? "next" : "failed", before]]);
  const failed = surelyNamed(walker, cmd, before) ? before : join(before, after);
  const ends = /* @__PURE__ */ new Map([["failed", failed]]);
  if (cmd.type === "CallExpr" && cmd.args.length === 0)
    return ends;
  if (isBashOptions(before.options) && before.options.posix !== false)
    ends.set("exit", clone(failed));
  return ends;
}
var optionVariables = (scope) => ({
  options: scope.options,
  posixly: scope.variables.get("POSIXLY_CORRECT"),
  zsh: scope.variables.get("options"),
  path: scope.variables.get("path")
});
function lastpipeState(options) {
  if (options.variant === "zsh")
    return true;
  return options.lastpipe;
}
function optionsWritten(before, scope) {
  const { options } = scope;
  if (options.variant === "zsh") {
    if (scope.variables.get("path") !== before.path)
      forget(scope, "PATH");
    if (sameOptions(before.options, options) && scope.variables.get("options") !== before.zsh)
      scope.options = forgetOptions(options);
    return;
  }
  if (scope.variables.get("POSIXLY_CORRECT") !== before.posixly)
    posixFollows(scope);
}
function writeBesideMode(scope, write2) {
  const was = scope.variables.get("POSIXLY_CORRECT");
  write2();
  const now = scope.variables.get("POSIXLY_CORRECT");
  if (now !== was)
    scope.variables.put("POSIXLY_CORRECT", joinVariable(was, now));
}
var ARITHMETIC_ASSIGNS = new Set(Object.entries(BinAritOperator).filter(([name]) => name.endsWith("Assgn")).map(([, op]) => op));
function expansionWrite(walker, node, scope) {
  if (node.type === "ParamExp") {
    const op = node.exp?.op;
    if (op !== ParExpOperator.AssignUnset && op !== ParExpOperator.AssignUnsetOrNull)
      return;
    if (node.excl || node.param === null) {
      forgetAll(scope);
      return;
    }
    const value = scope.variables.value(node.param.value) ?? null;
    const kept = node.index === null && value !== null && (value !== "" || op === ParExpOperator.AssignUnset);
    if (!kept)
      forget(scope, node.param.value);
    return;
  }
  const assigned = node.type === "BinaryArithm" && ARITHMETIC_ASSIGNS.has(node.op) ? node.x : node.type === "UnaryArithm" && (node.op === UnAritOperator.Inc || node.op === UnAritOperator.Dec) ? node.x : void 0;
  if (assigned === void 0)
    return;
  const name = assigned === null ? void 0 : /^[a-z_]\w*(?=\[|$)/i.exec(nodeText(walker.source, assigned))?.[0];
  if (name === void 0)
    forgetAll(scope);
  else
    forgetNumber(scope, name);
}
var isPlainArithm = (expr) => expr.parts.length === 1 && expr.parts[0]?.type === "Lit";
function arithmeticAssignments(walker, exprs, scope) {
  for (const expr of exprs) {
    if (expr?.type !== "BinaryArithm")
      continue;
    if (expr.op === BinAritOperator.Comma) {
      arithmeticAssignments(walker, [expr.x, expr.y], scope);
      continue;
    }
    const [part, ...others] = expr.x?.type === "Word" ? expr.x.parts : [];
    if (expr.op !== BinAritOperator.Assgn || part?.type !== "Lit" || others.length > 0 || !/^[a-z_]\w*$/i.test(part.value))
      continue;
    const value = arithmValue(walker.source, expr.y, scope);
    if (value !== null)
      writeBesideMode(scope, () => {
        setVariable(scope, part.value, value.toString());
      });
  }
}
var ARITHMETIC_TESTS = /* @__PURE__ */ new Set([
  BinTestOperator.TsEql,
  BinTestOperator.TsNeq,
  BinTestOperator.TsLss,
  BinTestOperator.TsLeq,
  BinTestOperator.TsGtr,
  BinTestOperator.TsGeq
]);
function arithmeticOf(node) {
  switch (node.type) {
    case "ArithmExp":
    case "ArithmCmd":
      return [node.x];
    case "LetClause":
      return node.exprs;
    case "CStyleLoop":
      return [node.init, node.cond, node.post];
    case "Assign":
    case "ArrayElem":
      return [node.index];
    case "ParamExp": {
      const index = node.index?.type === "Word" && node.index.parts.length === 1 && node.index.parts[0]?.type === "Lit" && /^[@*]$/.test(node.index.parts[0].value) ? null : node.index;
      return [index, node.slice?.offset ?? null, node.slice?.length ?? null];
    }
    case "BinaryTest":
      return ARITHMETIC_TESTS.has(node.op) ? [node.x, node.y].map((side) => side?.type === "Word" ? side : null) : [];
    default:
      return [];
  }
}
function testedElementHidesWrites(walker, node, scope) {
  if (node.type !== "UnaryTest" || node.op !== UnTestOperator.TsVarSet || node.x?.type !== "Word")
    return false;
  const value = wordValue(walker.source, node.x, scope, "any");
  const element = elementName(value);
  return value === null || element !== null && !holdsNoWrite(scope, element.index);
}
function hidesWrites(walker, exprs, scope) {
  return exprs.some((expr) => {
    if (expr === null)
      return false;
    switch (expr.type) {
      case "Word": {
        const value = wordValue(walker.source, expr, scope, "any");
        return value === null || !holdsNoWrite(scope, value);
      }
      case "ParenArithm":
      case "UnaryArithm":
        return hidesWrites(walker, [expr.x], scope);
      case "BinaryArithm":
        return hidesWrites(walker, expr.op === BinAritOperator.Assgn ? [expr.y] : [expr.x, expr.y], scope);
      default:
        return true;
    }
  });
}
function forgetExpansionWrites(walker, node, scope) {
  const found = [];
  walk(node, (child) => {
    if (child.type !== "CmdSubst" && child.type !== "ProcSubst") {
      if (hidesWrites(walker, arithmeticOf(child), scope) || testedElementHidesWrites(walker, child, scope))
        forgetAll(scope);
      writeBesideMode(scope, () => {
        expansionWrite(walker, child, scope);
      });
      return;
    }
    found.push(child);
    return false;
  });
  return found;
}
function* substitutions(walker, stmt, node, scope) {
  for (const child of forgetExpansionWrites(walker, node, scope)) {
    const { path, substitution } = walker;
    walker.substitution = { stmt, path: [...path], outer: substitution };
    walker.path = [];
    yield* subshell(walker, scope, (own) => {
      own.options = substituted(own.options);
      return statements(walker, child.stmts, own, true);
    });
    walker.path = path;
    walker.substitution = substitution;
  }
}
function* subshell(walker, scope, steps) {
  const own = {
    ...clone(scope),
    environment: { parent: scope.environment }
  };
  own.exit.clear();
  const ends = yield* within(walker, { ...walker.reach, loops: 0 }, () => steps(own));
  yield* atExit(walker, joined(ends));
}
function* leftOfPipe(walker, stmt, scope) {
  const cmd = stmt?.cmd;
  if (stmt === null || cmd?.type !== "BinaryCmd" || cmd.op !== BinCmdOperator.Pipe && cmd.op !== BinCmdOperator.PipeAll) {
    yield* subshell(walker, scope, (own) => statement(walker, stmt, own, true));
    return;
  }
  passStdin(walker, stmt, [cmd.x]);
  if (cmd.y)
    walker.piped.set(cmd.y, pipedText(walker, yield* literalOutput(walker, cmd.x, scope)));
  yield* framed(walker, { kind: "binary", cmd, side: "x" }, () => leftOfPipe(walker, cmd.x, scope));
  yield* framed(walker, { kind: "binary", cmd, side: "y" }, () => subshell(walker, scope, (own) => {
    own.execStdin = false;
    return statement(walker, cmd.y, own, true);
  }));
}
function* command2(walker, stmt, scope, filtered) {
  const cmd = stmt.cmd;
  if (cmd === null)
    return next(scope);
  feedGroup(walker, stmt, compoundLists(cmd), scope);
  switch (cmd.type) {
    case "CallExpr": {
      const clause = scope.options.variant === "posix" ? posixDeclaration(cmd) : null;
      if (clause !== null)
        return yield* declClause(walker, stmt, clause, scope, filtered);
      yield* substitutions(walker, stmt, cmd.assigns, scope);
      yield* substitutions(walker, stmt, cmd.args, scope);
      if (cmd.args.length === 0) {
        for (const assign of cmd.assigns)
          assignVariable(walker, assign, scope);
        return next(scope);
      }
      return yield* call(walker, stmt, cmd.args, cmd.assigns, scope, filtered);
    }
    case "BinaryCmd": {
      const pipe = cmd.op === BinCmdOperator.Pipe || cmd.op === BinCmdOperator.PipeAll;
      passStdin(walker, stmt, pipe ? [cmd.x] : [cmd.x, cmd.y]);
      if (pipe) {
        if (cmd.y)
          walker.piped.set(cmd.y, pipedText(walker, yield* literalOutput(walker, cmd.x, scope)));
        yield* framed(walker, { kind: "binary", cmd, side: "x" }, () => leftOfPipe(walker, cmd.x, scope));
        const lastpipe = lastpipeState(scope.options);
        if (lastpipe !== false) {
          const before = clone(scope);
          const ends = yield* framed(walker, { kind: "binary", cmd, side: "y" }, () => statement(walker, cmd.y, scope, filtered));
          return lastpipe === true ? ends : merge(ends, next(before));
        }
        yield* framed(walker, { kind: "binary", cmd, side: "y" }, () => subshell(walker, scope, (own) => {
          own.execStdin = false;
          return statement(walker, cmd.y, own, filtered);
        }));
        return next(scope);
      }
      const { passed, failedBefore, failedLast, jumped } = yield* andOr(walker, cmd, scope, filtered);
      for (const at of [passed, failedBefore])
        if (at !== void 0)
          add(jumped, "next", at);
      if (failedLast === void 0)
        return jumped;
      return cmd.y?.negated === true ? add(jumped, "next", failedLast) : addFailed(walker, jumped, failedLast);
    }
    case "Subshell":
      yield* subshell(walker, scope, (own) => statements(walker, cmd.stmts, own, filtered));
      return next(scope);
    case "Block":
      return yield* statements(walker, cmd.stmts, scope, filtered);
    case "IfClause":
      return yield* ifClause(walker, cmd, scope, filtered);
    case "WhileClause":
      return yield* loop(walker, scope, function* (head) {
        const status = yield* within(walker, inLoop(walker), () => condition(walker, cmd.cond, head, filtered));
        const checked = rounded(status.jumped);
        const [runs2, ends] = cmd.until ? [status.failed, status.passed] : [status.passed, status.failed];
        const stops = join(ends, checked.again);
        if (runs2 === void 0)
          return { ...checked, stops };
        const body = yield* round(walker, runs2, (at) => statements(walker, cmd.do, at, filtered));
        return {
          again: join(checked.again, body.again),
          out: merge(checked.out, body.out),
          stops
        };
      });
    case "ForClause": {
      if (cmd.loop?.type === "CStyleLoop") {
        const { init, cond, post } = cmd.loop;
        yield* arithmetic(walker, stmt, init, scope);
        return yield* loop(walker, scope, function* (head) {
          yield* arithmetic(walker, stmt, cond, head);
          const stops = clone(head);
          const pass = yield* round(walker, head, (at2) => statements(walker, cmd.do, at2, filtered));
          if (pass.again !== void 0)
            yield* arithmetic(walker, stmt, post, pass.again);
          return { ...pass, stops };
        });
      }
      yield* substitutions(walker, stmt, cmd.loop, scope);
      const over = loopValues(walker, cmd, scope);
      const names = over?.names ?? [];
      const values3 = over?.values ?? null;
      if (values3 === null)
        return yield* mayRepeat(walker, scope, (at2) => {
          for (const name of names)
            forget(at2, name);
          return statements(walker, cmd.do, at2, filtered);
        });
      const ends = /* @__PURE__ */ new Map();
      let at = scope;
      for (const value of values3) {
        if (at === void 0)
          return ends;
        for (const name of names)
          setVariable(at, name, value);
        const pass = yield* round(walker, at, (from) => statements(walker, cmd.do, from, filtered));
        merge(ends, pass.out);
        at = pass.again;
      }
      return falling(ends, at);
    }
    case "RepeatClause":
      yield* substitutions(walker, stmt, cmd.count, scope);
      return yield* mayRepeat(walker, scope, (at) => statements(walker, cmd.do, at, filtered));
    case "CaseClause":
      return yield* caseClause(walker, stmt, cmd, scope, filtered);
    case "TryClause": {
      const tried = cmd.try ? yield* statements(walker, cmd.try.stmts, scope, filtered) : next(scope);
      const all = joined(tried);
      if (!cmd.always || all === void 0)
        return tried;
      const always = yield* statements(walker, cmd.always.stmts, all, filtered);
      const after = take(always, "next");
      if (after !== void 0)
        for (const edge of tried.keys())
          add(always, edge, clone(after));
      return always;
    }
    case "TimeClause":
      if (cmd.stmt)
        walker.timed.add(cmd.stmt);
      return yield* statement(walker, cmd.stmt, scope, filtered);
    case "CoprocClause":
      yield* subshell(walker, scope, (own) => statement(walker, cmd.stmt, own, filtered));
      return next(scope);
    case "FuncDecl": {
      if (cmd.body === null)
        return next(scope);
      const declaration = {
        body: cmd.body,
        script: walker.script,
        source: walker.source,
        oneRead: walker.oneRead,
        top: walker.top,
        path: [...walker.path],
        aliases: new Map([...walker.expands ?? scope.aliases].filter(([name]) => !isRemoved(walker, scope, name)))
      };
      if (isAnonymous(cmd)) {
        yield* substitutions(walker, stmt, cmd.args, scope);
        return yield* functionBody(walker, stmt, declaration, [], scope, filtered, walker.calls, positionalFrom(lexemes(walker.source, cmd.args, scope)));
      }
      const exports = isBashOptions(scope.options);
      for (const name of [cmd.name, ...cmd.names]) {
        if (!name)
          continue;
        scope.functions.set(name.value, { kind: "declared", declaration });
        if (exports)
          exportWritten(scope.exportedFunctions, name.value, scope.options.allexport);
      }
      return next(scope);
    }
    case "DeclClause":
      return yield* declClause(walker, stmt, cmd, scope, filtered);
    case "ArithmCmd": {
      const hidden2 = hidesWrites(walker, [cmd.x], scope);
      yield* substitutions(walker, stmt, cmd, scope);
      if (!hidden2)
        arithmeticAssignments(walker, [cmd.x], scope);
      return next(scope);
    }
    case "LetClause": {
      const called = lookupFunction("let", scope);
      if (called !== void 0) {
        yield* substitutions(walker, stmt, cmd, scope);
        return yield* clauseCall(walker, stmt, [letWord(cmd), ...cmd.exprs.map(arithmWord)], [], called, scope, filtered, next);
      }
      const hidden2 = hidesWrites(walker, cmd.exprs, scope);
      yield* substitutions(walker, stmt, cmd, scope);
      if (cmd.exprs.some((expr) => expr.type === "Word" && !isPlainArithm(expr)))
        forgetAll(scope);
      else if (!hidden2)
        arithmeticAssignments(walker, cmd.exprs, scope);
      return next(scope);
    }
    case "TestClause": {
      yield* substitutions(walker, stmt, cmd, scope);
      const passed = conditionalStatus(cmd.x, scope.options, (word) => {
        const known = toWord(walker.source, word, scope, "word");
        return {
          value: known.kind === "known" ? known.value : null,
          literal: word.parts.every((part) => part.type === "SglQuoted" || part.type === "DblQuoted" || part.type === "Lit" && /^[\w./:@%,+=-]*$/.test(part.value))
        };
      });
      return passed === null ? next(scope) : /* @__PURE__ */ new Map([[passed ? "passed" : "failed", scope]]);
    }
    case "TestDecl":
      yield* substitutions(walker, stmt, cmd, scope);
      return next(scope);
  }
}
var isAnonymous = (cmd) => cmd.name === null && cmd.names.length === 0;
function* andOr(walker, cmd, scope, filtered) {
  const left = yield* framed(walker, { kind: "binary", cmd, side: "x" }, () => ignoringErrexit(walker, () => tested(walker, cmd.x, scope, filtered)));
  const and = cmd.op === BinCmdOperator.AndStmt;
  const through = and ? left.passed : left.failed;
  const failedBefore = and ? left.failed : void 0;
  if (through === void 0)
    return {
      passed: and ? void 0 : left.passed,
      failedBefore,
      failedLast: void 0,
      jumped: left.jumped
    };
  const right = yield* framed(walker, { kind: "binary", cmd, side: "y" }, () => tested(walker, cmd.y, through, filtered));
  return {
    passed: and ? right.passed : join(left.passed, right.passed),
    failedBefore,
    failedLast: right.failed,
    jumped: merge(left.jumped, right.jumped)
  };
}
function* tested(walker, stmt, scope, filtered) {
  if (stmt?.cmd?.type === "BinaryCmd" && (stmt.cmd.op === BinCmdOperator.AndStmt || stmt.cmd.op === BinCmdOperator.OrStmt) && stmt.redirs.length === 0 && !stmt.background) {
    passStdin(walker, stmt, [stmt.cmd.x, stmt.cmd.y]);
    const list = yield* andOr(walker, stmt.cmd, scope, filtered);
    const failed2 = join(list.failedBefore, list.failedLast);
    return stmt.negated ? { passed: failed2, failed: list.passed, jumped: list.jumped } : { passed: list.passed, failed: failed2, jumped: list.jumped };
  }
  const cwd = scope.cwd;
  const folderVariables = ["PWD", "OLDPWD"].map((name) => [name, scope.variables.get(name)]);
  const jumped = yield* statementEnds(walker, stmt, scope, filtered);
  const knownFailed = take(jumped, "failed");
  const knownPassed = take(jumped, "passed");
  const fallen = take(jumped, "next");
  const status = (passed, failed2) => stmt?.negated ? { passed: failed2, failed: passed, jumped } : { passed, failed: failed2, jumped };
  if (fallen === void 0)
    return status(knownPassed, knownFailed);
  if (stmt?.cmd?.type === "FuncDecl" && !isAnonymous(stmt.cmd))
    return status(join(fallen, knownPassed), knownFailed);
  const failed = clone(fallen);
  if (failed.cwd !== cwd)
    failed.cwd = null;
  for (const [name, was] of folderVariables)
    failed.variables.update(name, (now) => joinVariable(was, now));
  return status(join(fallen, knownPassed), join(failed, knownFailed));
}
function* condition(walker, list, scope, filtered) {
  const jumped = /* @__PURE__ */ new Map();
  let at = scope;
  for (const [index, stmt] of list.entries()) {
    const frame = { kind: "list", list, index };
    if (index === list.length - 1) {
      const status = yield* framed(walker, frame, () => ignoringErrexit(walker, () => tested(walker, stmt, at, filtered)));
      return { ...status, jumped: merge(jumped, status.jumped) };
    }
    const out = yield* framed(walker, frame, () => ignoringErrexit(walker, () => statement(walker, stmt, at, filtered)));
    const fallen = take(out, "next");
    merge(jumped, out);
    if (fallen === void 0)
      return { passed: void 0, failed: void 0, jumped };
    at = fallen;
  }
  return { passed: at, failed: clone(at), jumped };
}
function* ifClause(walker, cmd, scope, filtered) {
  const checked = yield* condition(walker, cmd.cond, scope, filtered);
  const ends = checked.jumped;
  if (checked.passed !== void 0)
    merge(ends, yield* statements(walker, cmd.then, checked.passed, filtered));
  if (checked.failed === void 0)
    return ends;
  return merge(ends, cmd.else === null ? next(checked.failed) : cmd.else.cond.length === 0 ? yield* statements(walker, cmd.else.then, checked.failed, filtered) : yield* ifClause(walker, cmd.else, checked.failed, filtered));
}
var matchesAll = (pattern) => pattern.parts.length === 1 && pattern.parts[0]?.type === "Lit" && pattern.parts[0].value === "*";
function* caseClause(walker, stmt, cmd, scope, filtered) {
  yield* substitutions(walker, stmt, cmd.word, scope);
  const ends = /* @__PURE__ */ new Map();
  let trying = scope;
  let fallen;
  for (const item of cmd.items) {
    let entry = fallen;
    fallen = void 0;
    if (trying !== void 0) {
      yield* substitutions(walker, stmt, item.patterns, trying);
      entry = join(entry, clone(trying));
      if (item.patterns.some(matchesAll))
        trying = void 0;
    }
    if (entry === void 0)
      continue;
    const ran = yield* statements(walker, item.stmts, entry, filtered);
    const after = take(ran, "next");
    merge(ends, ran);
    if (after === void 0)
      continue;
    if (item.op === CaseOperator.Fallthrough)
      fallen = after;
    else if (item.op === CaseOperator.Resume || item.op === CaseOperator.ResumeKorn)
      trying = join(trying, after);
    else
      add(ends, "next", after);
  }
  return falling(ends, join(trying, fallen));
}
function* round(walker, scope, steps) {
  return rounded(yield* within(walker, inLoop(walker), () => steps(scope)));
}
var inLoop = (walker) => ({
  ...walker.reach,
  loops: walker.reach.loops + 1
});
function rounded(ends) {
  const out = /* @__PURE__ */ new Map();
  let again;
  for (const [edge, at] of ends)
    if (edge === "next" || edge === "continue 1")
      again = join(again, at);
    else
      add(out, outOfLoop(edge), at);
  return { again, out };
}
function outOfLoop(edge) {
  if (edge.startsWith("break ")) {
    const levels = Number(edge.slice("break ".length));
    return levels === 1 ? "next" : `break ${levels - 1}`;
  }
  if (edge.startsWith("continue "))
    return `continue ${Number(edge.slice("continue ".length)) - 1}`;
  return edge;
}
function* mayRepeat(walker, scope, steps) {
  return yield* loop(walker, scope, function* (head) {
    const stops = clone(head);
    return { ...yield* round(walker, head, steps), stops };
  });
}
function* loop(walker, scope, lap) {
  const around = walker.memo;
  const memo = reached(around);
  walker.memo = memo;
  try {
    const head = yield* fixpoint(walker, memo, scope, function* (at) {
      return (yield* lap(at)).again;
    });
    memo.head = clone(head);
    memo.visits = 0;
    const last = yield* lap(head);
    return falling(last.out, last.stops);
  } finally {
    walker.memo = around;
  }
}
function reached(around) {
  const fresh = () => ({ head: void 0, inner: [], visits: 0 });
  if (around === null)
    return fresh();
  const memo = around.inner[around.visits] ??= fresh();
  around.visits += 1;
  return memo;
}
var LOOP_PASSES = 16;
function* fixpoint(walker, memo, entry, again) {
  const silent = walker.silent;
  walker.silent = true;
  try {
    let head = memo.head === void 0 ? entry : join(clone(memo.head), entry);
    if (memo.head !== void 0 && same(head, memo.head))
      return head;
    for (let pass = 1; ; pass += 1) {
      memo.visits = 0;
      const widened = join(head, yield* drain(again(clone(head))));
      if (same(widened, head))
        return head;
      head = pass < LOOP_PASSES ? widened : unread(walker, widened);
    }
  } finally {
    walker.silent = silent;
  }
}
function* drain(steps) {
  for (let step = steps.next(); ; ) {
    if (step.done)
      return step.value;
    step = step.value.kind === "npm-load" ? steps.next(yield step.value) : steps.next();
  }
}
function* arithmetic(walker, stmt, expr, scope) {
  if (expr === null)
    return;
  if (hidesWrites(walker, [expr], scope))
    forgetAll(scope);
  yield* substitutions(walker, stmt, expr, scope);
}
function loopValues(walker, cmd, scope) {
  const loop2 = cmd.loop;
  if (loop2?.type !== "WordIter" || loop2.name === null)
    return null;
  const names = [loop2.name, ...loop2.names].map(({ value }) => value);
  if (loop2.inPos.line === 0 && !cmd.select && names.length === 1) {
    const { positional } = scope;
    return {
      names,
      values: positional?.every((value) => value !== null) ? positional : null
    };
  }
  const fields = loop2.inPos.line === 0 || cmd.select || scope.options.variant === "zsh" ? null : loop2.items.map((item) => wordFields(walker.source, item, scope, "word"));
  return {
    names,
    values: fields?.every((field) => field !== null) ? fields.flat() : null
  };
}
function compoundLists(cmd) {
  switch (cmd.type) {
    case "Subshell":
    case "Block":
      return cmd.stmts;
    case "IfClause": {
      const lists = [];
      for (let clause = cmd; clause; clause = clause.else)
        lists.push(...clause.cond, ...clause.then);
      return lists;
    }
    case "WhileClause":
      return [...cmd.cond, ...cmd.do];
    case "ForClause":
    case "RepeatClause":
      return cmd.do;
    case "CaseClause":
      return cmd.items.flatMap((item) => item.stmts);
    case "TryClause":
      return [...cmd.try?.stmts ?? [], ...cmd.always?.stmts ?? []];
    case "TimeClause":
      return cmd.stmt === null ? [] : [cmd.stmt];
    default:
      return [];
  }
}
function feedGroup(walker, stmt, inside, known) {
  if (inside.length === 0)
    return;
  const fed = fedStdin(walker, stmt, known);
  if (fed.kind === "none")
    return;
  for (const each of inside)
    walker.piped.set(each, fed.kind === "text" ? fed : null);
}
function passStdin(walker, stmt, sides) {
  if (!walker.piped.has(stmt))
    return;
  const text = walker.piped.get(stmt) ?? null;
  for (const side of sides)
    if (side !== null)
      walker.piped.set(side, text);
}
function operandSetting(value, written) {
  if (value !== null) {
    const eq = value.indexOf("=");
    return { name: value.slice(0, eq), value: value.slice(eq + 1) };
  }
  return { name: /^([^=$`'"\\*?[{~\s]+)=/.exec(written)?.[1] ?? null, value };
}
var mayBeUnset = (value) => value.kind === "unset" ? value : MAYBE_UNSET;
function processEnvironment(base, assigns, passed, changes) {
  const environment = new Map(base.variables);
  let rest = base.rest;
  const assign = ({ name, value }) => {
    if (name === null) {
      for (const known of environment.keys())
        environment.set(known, UNKNOWN3);
      rest = "unknown";
    } else
      environment.set(name, textValue(value));
  };
  for (const word of assigns)
    assign(word);
  passed(environment);
  for (const change of changes)
    switch (change.kind) {
      case "set":
        assign(change.setting);
        break;
      case "unset":
        if (change.name !== null)
          environment.set(change.name, UNSET_VALUE);
        else
          for (const [name, value] of environment)
            environment.set(name, mayBeUnset(value));
        break;
      case "may-unset":
        for (const name of change.names) {
          const value = environment.get(name);
          if (value !== void 0)
            environment.set(name, mayBeUnset(value));
        }
        break;
      case "unset-functions":
        for (const name of environment.keys())
          if (exportedName(name) !== void 0)
            environment.set(name, UNSET_VALUE);
        break;
      case "may-set":
        for (const [name, value] of environment)
          if (value.kind === "unset")
            environment.set(name, MAYBE_UNSET);
        rest = "unknown";
        break;
      case "unknown": {
        const kept = new Map(change.keep.flatMap((name) => {
          const value = environment.get(name) ?? (rest === "unset" ? UNSET_VALUE : null);
          return value === null ? [] : [[name, value]];
        }));
        for (const name of environment.keys())
          environment.set(name, UNKNOWN3);
        for (const [name, value] of kept)
          environment.set(name, value);
        rest = "unknown";
        break;
      }
      case "vary":
        for (const name of change.names)
          environment.set(name, UNKNOWN3);
        break;
      case "clear":
        environment.clear();
        rest = "unset";
        break;
    }
  if (rest === "unset") {
    for (const [name, value] of environment)
      if (value.kind === "unset")
        environment.delete(name);
  }
  return { variables: environment, rest };
}
var lexemes = (source, args, known) => args.map((node) => {
  const value = wordValue(source, node, known, "word");
  return {
    node,
    value,
    written: value ?? nodeText(source, node),
    masked: value ?? maskedText(source, node, known),
    fields: argumentFields(source, node, known, "word")
  };
});
var foundAt = (words, at, wrappers, scope) => ({
  at,
  wrappers,
  runners: [],
  edits: [],
  script: false,
  rewritten: false,
  cwd: scope.cwd,
  runs: null,
  words,
  reads: at + 1
});
function moved(cwd, folders) {
  let at = cwd;
  for (const folder of folders) {
    if (folder === null)
      at = null;
    else if (isAbsolute2(folder))
      at = resolve2(folder);
    else if (at !== null)
      at = resolve2(at, folder);
  }
  return at;
}
function* npmParser(walker) {
  walker.npm.parser ??= yield NPM_LOAD;
  return walker.npm.parser;
}
function* program(walker, given2, scope, table = WRAPPERS, timed = false) {
  let start = foundAt(given2, 0, [], scope);
  if (timed) {
    const options = unwrap(TIME_KEYWORD, given2, 0).next;
    if (options?.kind === "unknown-option")
      return { ...start, runs: { kind: "unknown-option" } };
    if (options?.kind === "next" && options.at < given2.length) {
      const time = { name: "time", from: 0, to: options.at };
      start = foundAt(given2, options.at, [time], scope);
    }
  }
  return yield* pastWrappers(walker, start, table);
}
function* pastWrappers(walker, start, table) {
  let { words, at, cwd, script, rewritten } = start;
  const wrappers = [...start.wrappers];
  const runners = [...start.runners];
  const edits = [...start.edits];
  let npm = runners.includes("npm");
  const found = (runs2) => ({
    at,
    script,
    rewritten,
    wrappers,
    runners,
    edits,
    cwd,
    runs: runs2,
    words,
    reads: npm ? words.length : at + 1
  });
  for (; ; ) {
    const { written } = nth(words, at);
    const name = baseName(written);
    const wrapper = table.get(name);
    if (wrapper === void 0 || name !== written && !onPath(wrapper))
      break;
    let runner2 = null;
    let layered = false;
    let next2;
    if (wrapper.kind === "npm") {
      npm = true;
      runner2 = "npm";
      next2 = npmRunner(yield* npmParser(walker), wrapper, words, at + 1);
    } else {
      const taken = unwrap(wrapper, words, at + 1);
      if ((name === "pnpm" || name === "pn") && (taken.subcommand === "exec" || taken.script))
        runner2 = "pnpm exec";
      layered = taken.script;
      next2 = taken.next;
    }
    if (next2 === null)
      break;
    if ((next2.kind === "next" || next2.kind === "reordered") && next2.at >= words.length)
      break;
    if (runner2 !== null)
      runners.push(runner2);
    if (next2.kind === "unknown-option")
      return found({ kind: "unknown-option" });
    if (next2.kind === "split" || next2.kind === "unknown-text")
      return found(next2);
    cwd = moved(cwd, next2.folders);
    if (next2.kind === "call")
      return found({ kind: "sh", script: next2.script });
    if (next2.kind === "stdin")
      return found({ kind: "stdin" });
    edits.push(...next2.edits);
    if (next2.kind === "shell")
      return found({
        kind: "sh",
        script: next2.at < words.length ? joinedScript(words.slice(next2.at)) : null
      });
    script ||= layered;
    rewritten ||= name === "sudo" && next2.kind === "next" && next2.options.some((option) => option.name === "-s" || option.name === "-i");
    if (next2.kind === "reordered")
      words = next2.words;
    wrappers.push({ name, from: at + 1, to: next2.at });
    at = next2.at;
  }
  return found(null);
}
var startedBy = (walker, found) => found.rewritten ? { ...walker, rewritten: true } : walker;
var madeWord = (node, value) => ({
  node,
  value,
  written: value,
  masked: value,
  fields: [value]
});
function* pastSplits(walker, start, assigns, scope) {
  let found = start;
  for (let splits = 0; ; splits += 1) {
    const { words, runs: runs2 } = found;
    if (runs2?.kind !== "split")
      return { ...found, runs: runs2 };
    if (walker.rewritten || found.rewritten)
      return { ...found, runs: { kind: "unknown-text" } };
    if (splits >= NESTED_DEPTH)
      return { ...found, runs: { kind: "depth" } };
    const { variables } = commandEnvironment(walker, words, { ...found, edits: [...found.edits, ...runs2.edits] }, assigns, scope);
    const split = splitString(runs2.string, (name) => {
      const value = variables.get(name);
      return value?.kind === "set" ? value.value : null;
    });
    if (split.kind === "refused")
      return { ...found, runs: null };
    if (split.kind === "unknown")
      return { ...found, runs: { kind: "unknown-text" } };
    const { node } = nth(words, runs2.next - 1);
    found = yield* pastWrappers(walker, {
      ...found,
      words: [
        ...words.slice(0, runs2.at),
        ...runs2.cluster === "" ? [] : [madeWord(nth(words, runs2.at).node, `-${runs2.cluster}`)],
        ...split.words.map((word) => madeWord(node, word)),
        ...words.slice(runs2.next).flatMap(eachField)
      ]
    }, WRAPPERS);
  }
}
function redirection(walker, node, known) {
  const end = node.word?.start ?? node.end;
  return {
    fd: node.n === null ? null : Number(node.n.value),
    op: walker.source.subarray(node.opPos.offset, end).toString().trim(),
    target: node.word === null ? null : toWord(walker.source, node.word, known, "word"),
    node
  };
}
function simpleCommand(walker, stmt, words, found, assigns, scope, filtered, mayBeShadowed) {
  const word = ({ node, value }) => valueWord(walker.source, node, value);
  const wrappers = found.wrappers.map(({ name, from, to: to2 }) => ({
    name,
    words: words.slice(from, to2).map(word)
  }));
  const assignments = assigns.flatMap((assign) => assign.name === null || assign.array !== null ? [] : [
    {
      name: assign.name.value,
      value: assignedWord(walker.source, assign, scope)
    }
  ]);
  const environment = commandEnvironment(walker, words, found, assigns, scope);
  const shared = {
    script: walker.script,
    stmt,
    depth: walker.depth,
    place: walker.remote ?? localPlace(found.cwd, environment, scope),
    assignments,
    wrappers,
    args: words.slice(found.at + 1).flatMap(({ node, fields: fields2 }) => commandWords(walker.source, node, fields2)),
    redirects: stmt.redirs.map((node) => redirection(walker, node, scope)),
    stdin: stdinText(walker.source, stmt),
    stdout: filtered ? "redirected" : "inherited",
    repeated: walker.repeated,
    path: [...walker.path],
    substitution: walker.substitution,
    executionEnvironment: scope.environment
  };
  const named3 = nth(words, found.at);
  const program2 = word(named3);
  if (program2.kind === "unknown")
    return { ...shared, kind: "unknown-program", program: program2 };
  const fields = knownFields(named3.node, named3.fields);
  return fields?.length === 1 && fields[0] === program2.value ? {
    ...shared,
    kind: "program",
    program: program2,
    name: baseName(program2.value),
    mayBeShadowed: mayBeShadowed || found.script || walker.unseenLayer || walker.remote !== null && found.runners.length > 0
  } : {
    ...shared,
    kind: "unknown-program",
    program: { kind: "unknown", text: program2.text, node: program2.node }
  };
}
function commandEnvironment(walker, words, found, assigns, scope) {
  return processEnvironment(exportedEnvironment(scope), assigns.map((assign) => {
    const name = assign.name?.value ?? null;
    if (assign.append || assign.index !== null || assign.array !== null)
      return { name, value: null };
    return {
      name,
      value: assign.value ? wordValue(walker.source, assign.value, scope, "assignment") : ""
    };
  }), (variables) => passMaintained(variables, scope.options.variant, found.wrappers[0]?.name === "exec"), found.edits.map((edit) => {
    if (edit.kind !== "set")
      return edit;
    const { node, value } = nth(words, edit.at);
    return {
      kind: "set",
      setting: operandSetting(value, scriptText(walker.source, node))
    };
  }));
}
var quote = (text) => `'${text.replaceAll("'", String.raw`'\''`)}'`;
function joinedScript(words) {
  const parts = words.map(({ node, fields }) => knownFields(node, fields)?.join(" ") ?? null);
  return parts.every((part) => part !== null) ? parts.join(" ") : null;
}
function splitCommand(walker, words, found, assigns, refused) {
  const written = (node) => nodeText(walker.source, node);
  const split = words.map(({ node, value, fields: made }, i) => {
    const fields = knownFields(node, made);
    const respelled = value === null ? refused : i < found.reads;
    if (!respelled || fields === null || fields.length === 1 && fields[0] === value)
      return null;
    return fields.map(quote).join(" ");
  });
  if (split.every((text) => text === null))
    return null;
  return [
    ...assigns.map(written),
    ...words.map(({ node }, i) => split[i] ?? written(node))
  ].join(" ");
}
function isFed(walker, stmt, scope) {
  const fed = fedStdin(walker, stmt, scope);
  return !(fed.kind === "none" || fed.kind === "text" && fed.text === "");
}
function* execFeeds(walker, stmt, words, scope) {
  const fed = stdinFed(walker.source, walker.script, stmt, scope);
  const copied = stmt.redirs.some(({ op, n }) => op === RedirOperator.DplOut && n?.value === "0");
  const empty = fed.kind === "none" || fed.kind === "text" && fed.text === "";
  if (empty && !copied)
    return false;
  const fields = words.flatMap(eachField);
  if (fields.length === 0)
    return false;
  const timed = walker.timed.has(stmt);
  const found = yield* program(walker, fields, scope, WRAPPERS, timed);
  return nth(found.words, found.at).value === "exec";
}
function* fedShell(walker, stmt, words, assigns, scope, filtered) {
  if (!isFed(walker, stmt, scope))
    return null;
  const timed = walker.timed.has(stmt);
  const fields = words.flatMap(eachField);
  if (fields.length === 0)
    return null;
  const found = yield* pastSplits(walker, yield* program(walker, fields, scope, WRAPPERS, timed), assigns, scope);
  const command3 = simpleCommand(walker, stmt, found.words, found, assigns, scope, filtered, false);
  if (command3.kind !== "program")
    return null;
  const { name } = command3;
  return found.runs?.kind === "stdin" || name === "ssh" || SHELL_LANGUAGES.has(name) || UNREAD_SHELLS.has(name) ? command3 : null;
}
function* call(walker, stmt, args, assigns, scope, filtered) {
  const words = lexemes(walker.source, args, scope);
  const respelled = arrayCommand(walker, args, scope) ?? aliasCommand(walker, args, scope);
  if (respelled === null)
    return yield* programCall(walker, stmt, words, assigns, scope, filtered, false);
  if (typeof respelled !== "string" && respelled.kind === "unseen") {
    const other = clone(scope);
    const written2 = yield* programCall(walker, stmt, words, assigns, scope, filtered, true);
    return merge(written2, unreadEnds(walker, other, walker.reach));
  }
  const by = simpleCommand(walker, stmt, words, foundAt(words, 0, [], scope), assigns, scope, filtered, false);
  if (typeof respelled === "string")
    return yield* reread(walker, respelled, { kind: "array", in: walker.script }, scope, filtered, by);
  const expanded = clone(scope);
  const written = yield* programCall(walker, stmt, words, assigns, scope, filtered, false);
  const alias = expanded.aliases.get(respelled.name);
  expanded.aliases.delete(respelled.name);
  let read2;
  if (respelled.command !== null)
    read2 = yield* reread(walker, respelled.command, { kind: "alias", in: walker.script, definedIn: respelled.definedIn }, expanded, filtered, by);
  else {
    yield by.kind === "program" ? { kind: "unwalked", reason: "unknown-text", by } : by;
    read2 = unreadEnds(walker, expanded, walker.reach);
  }
  for (const end of read2.values())
    if (alias !== void 0 && !end.aliases.has(respelled.name))
      end.aliases.set(respelled.name, alias);
  return merge(written, read2);
}
var behindUnseenLayer = (walker) => ({
  ...walker,
  unseenLayer: true
});
function* programCall(walker, stmt, given2, assigns, scope, filtered, shadowed) {
  if (yield* execFeeds(walker, stmt, given2, scope))
    scope.execStdin = true;
  const timed = walker.timed.has(stmt);
  const found = yield* program(walker, given2, scope, WRAPPERS, timed);
  const { words } = found;
  const refused = found.runs?.kind === "unknown-option" && stmt.redirs.length === 0 && !isFed(walker, stmt, scope);
  const split = splitCommand(walker, words, found, assigns, refused);
  if (split !== null) {
    const unsplit = simpleCommand(walker, stmt, words, found, assigns, scope, filtered, shadowed);
    const by = yield* fedShell(walker, stmt, words, assigns, scope, filtered);
    const ends2 = yield* reread(walker, split, { kind: "split", in: walker.script }, scope, filtered, unsplit);
    if (by !== null)
      yield { kind: "unwalked", reason: "unknown-text", by };
    return ends2;
  }
  const started2 = yield* pastSplits(walker, found, assigns, scope);
  const lookup = functionAt(words, timed, scope);
  if (lookup === void 0)
    return yield* programRuns(walker, stmt, started2.words, started2, assigns, scope, filtered, shadowed);
  const other = clone(scope);
  const { called } = lookup;
  if (called.kind === "any" || called.kind === "imported") {
    const ran2 = yield* programRuns(walker, stmt, started2.words, started2, assigns, scope, filtered, true);
    return merge(ran2, unreadEnds(walker, other, OUTSIDE));
  }
  const command3 = simpleCommand(walker, stmt, words, lookup.found, assigns, scope, filtered, shadowed || called.kind === "unknown" || called.kind === "redefinable");
  const redefined = called.kind === "redefinable" ? unreadEnds(walker, clone(scope), OUTSIDE) : null;
  yield command3;
  if (command3.kind === "unknown-program")
    return unreadEnds(walker, scope, walker.reach);
  const ran = yield* functionRuns(walker, stmt, called, command3, assigns, scope, filtered, positionalFrom(words.slice(lookup.found.at + 1)));
  if (called.kind === "declared")
    return ran;
  const ends = merge(ran, lookup.found.at === started2.at && started2.runs === null ? yield* builtinCall(walker, stmt, started2.words, started2, command3, assigns, other, filtered) : yield* programRuns(walker, stmt, started2.words, started2, assigns, other, filtered, shadowed || redefined !== null));
  return redefined === null ? ends : merge(ends, redefined);
}
function* programRuns(walker, stmt, words, found, assigns, scope, filtered, mayBeShadowed) {
  const command3 = simpleCommand(walker, stmt, words, found, assigns, scope, filtered, mayBeShadowed);
  yield command3;
  if (command3.kind === "unknown-program")
    return found.wrappers.every(({ name }) => SHELL_PRECOMMANDS.has(name)) ? unreadEnds(walker, scope, walker.reach) : next(scope);
  const environment = configEnvironment(walker, command3, words, found, assigns, scope);
  const runs2 = configuredRuns(found, command3, environment);
  const inside = startedBy(walker, found);
  if (runs2 !== null) {
    yield* npmShimmed(found, environment, runner(inside, stmt, runs2, command3, scope, filtered));
    return runs2.kind === "unknown-option" && SHELL_PRECOMMANDS.has(command3.name) && found.wrappers.every(({ name }) => SHELL_PRECOMMANDS.has(name)) ? unreadEnds(walker, scope, walker.reach) : next(scope);
  }
  return yield* npmShimmed(found, environment, builtinCall(inside, stmt, words, found, command3, assigns, scope, filtered));
}
var FUNCTION_PRECOMMANDS = /* @__PURE__ */ new Set([
  "noglob",
  "nocorrect"
]);
var POSIX_SPECIAL = [
  "break",
  ":",
  ".",
  "continue",
  "eval",
  "exec",
  "exit",
  "export",
  "readonly",
  "return",
  "set",
  "shift",
  "times",
  "trap",
  "unset"
];
var BUILTINS_FIRST = {
  bash: /* @__PURE__ */ new Set([...POSIX_SPECIAL, "source"]),
  posix: new Set(POSIX_SPECIAL),
  zsh: /* @__PURE__ */ new Set(["export", "readonly", "typeset", "local", "declare"])
};
var POSIX_EITHER = /* @__PURE__ */ new Set(["source", "local"]);
function builtinFirst(name, { options }) {
  if (options.variant === "posix" && POSIX_EITHER.has(name))
    return null;
  if (!BUILTINS_FIRST[options.variant].has(name))
    return false;
  if (options.variant === "zsh")
    return true;
  if (options.variant === "posix")
    return options.posix === true ? true : null;
  return options.posix === false ? false : null;
}
function lookupFunction(name, scope) {
  if (name.includes("/"))
    return void 0;
  const first2 = builtinFirst(name, scope);
  if (first2 === true)
    return void 0;
  const declared = scope.functions.get(name);
  if (declared === void 0) {
    if ("since" in scope.shadowed)
      return { kind: "any" };
    return scope.importsAny ? { kind: "imported" } : void 0;
  }
  return declared.kind === "declared" && first2 === null ? { kind: "maybe", declaration: declared.declaration } : declared;
}
function functionAt(words, timed, scope) {
  const wrappers = [];
  let at = 0;
  if (timed) {
    const options = unwrap(TIME_KEYWORD, words, 0).next;
    if (options?.kind === "next" && options.at < words.length) {
      wrappers.push({ name: "time", from: 0, to: options.at });
      at = options.at;
    }
  }
  for (; at < words.length; at += 1) {
    const name = nth(words, at).value;
    if (name === null)
      return void 0;
    const called = lookupFunction(name, scope);
    if (called !== void 0)
      return {
        found: foundAt(words, at, wrappers, scope),
        called
      };
    if (!FUNCTION_PRECOMMANDS.has(name))
      return void 0;
    wrappers.push({ name, from: at + 1, to: at + 1 });
  }
  return void 0;
}
function* functionRuns(walker, stmt, called, by, assigns, scope, filtered, positional) {
  if (called.kind === "unknown")
    return yield* unknownCall(walker, by, scope);
  return yield* functionCall(called.kind === "redefinable" ? behindUnseenLayer(walker) : walker, stmt, called.declaration, by, assigns, scope, filtered, positional);
}
function* declClause(walker, stmt, cmd, scope, filtered) {
  yield* substitutions(walker, stmt, cmd.assigns, scope);
  yield* substitutions(walker, stmt, cmd.args, scope);
  const keeps = keptPrefix(scope.options, cmd.variant?.value ?? "", cmd.assigns.some((assign) => assign.name?.value === "POSIXLY_CORRECT"));
  const after = keeps === false ? (ends) => ends : keepPrefix(walker, cmd.assigns, keeps, scope);
  const called = cmd.variant === null ? void 0 : lookupFunction(cmd.variant.value, scope);
  if (called === void 0 || cmd.variant === null)
    return after(next(declare(walker, cmd, scope)));
  return after(yield* clauseCall(walker, stmt, [litWord(cmd.variant), ...cmd.args.map(assignWord)], cmd.assigns, called, scope, filtered, (other) => next(declare(walker, cmd, other))));
}
function* clauseCall(walker, stmt, args, assigns, called, scope, filtered, clause) {
  const other = clone(scope);
  if (called.kind === "any")
    return merge(clause(scope), unreadEnds(walker, other, OUTSIDE));
  const words = lexemes(walker.source, args, scope);
  const command3 = simpleCommand(walker, stmt, words, foundAt(words, 0, [], scope), assigns, scope, filtered, called.kind === "unknown" || called.kind === "imported" || called.kind === "redefinable");
  const redefined = called.kind === "redefinable" ? unreadEnds(walker, clone(scope), OUTSIDE) : null;
  yield command3;
  if (called.kind === "imported")
    return merge(clause(scope), unreadEnds(walker, other, OUTSIDE));
  const ran = command3.kind === "program" ? yield* functionRuns(walker, stmt, called, command3, assigns, scope, filtered, positionalFrom(words.slice(1))) : unreadEnds(walker, scope, walker.reach);
  if (called.kind === "declared")
    return ran;
  const ends = merge(ran, clause(other));
  return redefined === null ? ends : merge(ends, redefined);
}
var litWord = (lit) => ({
  type: "Word",
  start: lit.start,
  end: lit.end,
  parts: [lit]
});
var letWord = (cmd) => litWord({
  type: "Lit",
  start: cmd.let.offset,
  end: cmd.let.offset + "let".length,
  valuePos: cmd.let,
  valueEnd: { ...cmd.let, offset: cmd.let.offset + "let".length },
  value: "let"
});
var unspelled = (node) => {
  const at = { offset: node.start, line: 0, column: 0 };
  return {
    type: "Word",
    start: node.start,
    end: node.end,
    parts: [
      {
        type: "BraceExp",
        start: node.start,
        end: node.end,
        lbrace: at,
        rbrace: at,
        sequence: false,
        elems: []
      }
    ]
  };
};
function assignWord(assign) {
  if (assign.naked)
    return assign.value ?? (assign.name === null ? unspelled(assign) : litWord(assign.name));
  if (assign.name === null || assign.index !== null || assign.array !== null)
    return unspelled(assign);
  return {
    type: "Word",
    start: assign.start,
    end: assign.end,
    parts: [
      {
        ...assign.name,
        value: `${assign.name.value}${assign.append ? "+=" : "="}`
      },
      ...assign.value?.parts ?? []
    ]
  };
}
var arithmWord = (expr) => expr.type === "Word" ? expr : unspelled(expr);
var CALL_DEPTH = 8;
function* functionCall(walker, stmt, declaration, by, assigns, scope, filtered, positional) {
  if (walker.calls >= CALL_DEPTH) {
    yield { kind: "unwalked", reason: "depth", by };
    return unreadEnds(walker, scope, OUTSIDE);
  }
  return yield* functionBody(walker, stmt, declaration, assigns, scope, filtered, walker.calls + 1, positional);
}
function* functionBody(walker, stmt, declaration, assigns, scope, filtered, calls, positional) {
  const stdin = fedStdin(walker, stmt, scope);
  const body = {
    parser: walker.parser,
    files: walker.files,
    npm: walker.npm,
    interactive: walker.interactive,
    source: declaration.source,
    depth: walker.depth,
    rereads: walker.rereads,
    outer: walker,
    oneRead: declaration.oneRead,
    top: declaration.top,
    remote: walker.remote,
    unseenLayer: walker.unseenLayer,
    repeated: walker.repeated,
    rewritten: walker.rewritten,
    script: declaration.script,
    timed: /* @__PURE__ */ new Set(),
    piped: new Map(stdin.kind === "none" ? [] : [[declaration.body, stdin.kind === "text" ? stdin : null]]),
    path: [...declaration.path],
    substitution: walker.substitution,
    reach: { loops: 0, function: true },
    calls,
    silent: walker.silent,
    expands: declaration.aliases,
    memo: walker.memo,
    ignoresErrexit: walker.ignoresErrexit
  };
  const frame = {
    positional: scope.positional,
    hidden: /* @__PURE__ */ new Map(),
    unnamed: null,
    restores: scope.options.variant === "zsh" ? { saved: scope.options, paths: "all" } : null
  };
  scope.locals.push(frame);
  scope.positional = positional;
  for (const assign of assigns) {
    const name = assign.name === null ? null : target(scope, assign.name.value);
    if (name === null) {
      forgetAll(scope);
      continue;
    }
    if (!frame.hidden.has(name))
      frame.hidden.set(name, scope.variables.get(name));
    assignVariable(walker, assign, scope);
    exportVariable(scope, name);
  }
  if (frame.hidden.has("POSIXLY_CORRECT"))
    posixFollows(scope);
  const ends = yield* statement(body, declaration.body, scope, filtered);
  const out = /* @__PURE__ */ new Map();
  for (const [edge, at] of ends)
    if (edge === "exit")
      add(out, edge, returned(at, false));
    else
      add(out, edge === "return" ? "next" : edge, returned(at, true));
  return out;
}
function* unknownCall(walker, by, scope) {
  yield { kind: "unwalked", reason: "unknown-text", by };
  return unreadEnds(walker, scope, OUTSIDE);
}
function* builtinCall(walker, stmt, words, found, command3, assigns, scope, filtered) {
  const kept = yield* program(walker, words, scope, SHELL_PRECOMMANDS, walker.timed.has(stmt));
  const builtin = words.slice(kept.at);
  const name = builtin[0]?.written ?? "";
  const skipped = isShadowed(scope.shadowed, name) ? next(clone(scope)) : /* @__PURE__ */ new Map();
  const prefix = posixlyPrefix(command3.assignments);
  const keeps = wrappedBy(kept.wrappers, "command", "builtin") ? false : keptPrefix(scope.options, name, prefix !== void 0);
  const runs2 = (prefixed) => builtinRuns(walker, stmt, words, found, builtin, command3, prefixed, scope, filtered, kept.wrappers);
  if (keeps !== false) {
    const after = keepPrefix(walker, assigns, keeps, scope);
    return merge(after(yield* runs2([])), skipped);
  }
  return merge(yield* posixlyPrefixed(prefix, scope, () => runs2(assigns)), skipped);
}
function keptPrefix(options, name, posixly) {
  if (!isBashOptions(options))
    return false;
  const posix = posixly || options.posix;
  if (options.variant === "bash")
    return POSIX_SPECIAL.includes(name) && posix !== false ? { kept: posix, exported: true } : false;
  if (POSIX_SPECIAL.includes(name))
    return { kept: posix === true ? true : null, exported: null };
  return name === "local" ? { kept: null, exported: false } : false;
}
function* posixlyPrefixed(prefix, scope, runs2) {
  if (prefix === void 0 || !isBashOptions(scope.options))
    return yield* runs2();
  const held = scope.variables.get("POSIXLY_CORRECT");
  exportPrefix(prefix, scope);
  const during = scope.variables.get("POSIXLY_CORRECT");
  const ends = yield* runs2();
  for (const end of ends.values()) {
    const now = end.variables.get("POSIXLY_CORRECT");
    end.variables.put("POSIXLY_CORRECT", sameVariable(now, during) ? held : joinVariable(held, now));
    posixFollows(end);
  }
  return ends;
}
function* builtinRuns(walker, stmt, words, found, builtin, command3, assigns, scope, filtered, wrappers) {
  const name = builtin[0]?.written ?? "";
  if (name === "test" || name === "[") {
    const passed = testStatus(name, builtin.slice(1).map(({ value, node }) => {
      const fields = wordFields(walker.source, node, scope, "word");
      return fields?.length === 1 && fields[0] === value ? value : null;
    }), scope.options);
    if (passed !== null)
      return /* @__PURE__ */ new Map([[passed ? "passed" : "failed", scope]]);
  }
  const edges = jumps(walker, builtin);
  if (edges !== null)
    return new Map(edges.map((edge, i) => [edge, i === 0 ? scope : clone(scope)]));
  const folder = name === "chdir" && scope.options.variant === "zsh" ? cd : FOLDER_BUILTINS.get(name);
  if (folder !== void 0) {
    yield* runs(walker, stmt, words.slice(found.at), command3, scope, filtered);
    return changeFolder(builtin, folder, command3, scope);
  }
  if (name === "unset")
    unset(builtin, scope);
  else if (WRITERS.has(name))
    writeBesideMode(scope, () => {
      writeVariables(walker, stmt, builtin, scope);
    });
  else if (name === "alias")
    defineAliases(walker, builtin, scope);
  else if (name === "unalias")
    unalias(walker, builtin, scope);
  else if (name === "set") {
    setShellOptions(scope, setCommand(scope.options, values2(builtin)));
    writeArraySet(scope, arraySet(scope.options.variant, values2(builtin)));
    const given2 = setPositional(builtin, scope);
    if (given2 !== void 0)
      scope.positional = given2;
  } else if (name === "shift")
    scope.positional = shifted(builtin, scope);
  else if (name === "local" && scope.options.variant === "posix") {
    const given2 = builtin.slice(1).map(({ value }) => value);
    saveOptions(scope, given2.every((value) => value !== null) ? given2 : null);
  } else if (name === "shopt")
    setShellOptions(scope, shoptCommand(scope.options, values2(builtin)));
  else if (scope.options.variant === "zsh" && (name === "setopt" || name === "unsetopt"))
    setShellOptions(scope, forgetOptions(scope.options));
  else if (scope.options.variant === "zsh" && name === "emulate") {
    const emulated = emulateCommand(scope.options, values2(builtin));
    if (emulated.kind === "sets")
      scope.options = emulated.options;
    else {
      const runs2 = emulated.kind === "runs";
      const texts = runs2 ? [emulated.text] : emulated.texts;
      const after = runs2 ? scope.options : emulated.options;
      const ends = runs2 ? /* @__PURE__ */ new Map() : next(clone(scope));
      for (const text of texts) {
        const at = clone(scope);
        at.options = emulated.options;
        if (text === null) {
          yield { kind: "unwalked", reason: "unknown-text", by: command3 };
          merge(ends, unreadEnds(walker, at, walker.reach));
        } else
          merge(ends, yield* reread(walker, text, { kind: "emulate", in: walker.script }, at, filtered, command3));
      }
      for (const end of ends.values())
        end.options = after;
      return ends;
    }
  } else if (name === "enable")
    enable(walker, builtin, scope);
  else if (name === "source" || name === ".")
    return yield* sourceFile(walker, builtin, command3, assigns, scope, filtered, wrappers);
  else if (name === "trap") {
    yield* trap(walker, builtin, command3, scope, filtered);
    return next(scope);
  } else if (name === "eval") {
    const given2 = builtin.slice(1).flatMap(eachField);
    const script = joinedScript(given2[0]?.written === "--" ? given2.slice(1) : given2);
    if (script !== null)
      return yield* reread(walker, script, { kind: "eval", in: walker.script }, scope, filtered, command3);
    yield { kind: "unwalked", reason: "unknown-text", by: command3 };
    return unreadEnds(walker, scope, walker.reach);
  }
  yield* runs(walker, stmt, words.slice(found.at), command3, scope, filtered);
  return next(scope);
}
function setPositional(builtin, scope) {
  const zsh = scope.options.variant === "zsh";
  let sorted = false;
  for (let at = 1; at < builtin.length; at += 1) {
    const word = nth(builtin, at).value;
    if (word === null)
      return null;
    const ends = word === "--" || word === "-";
    if (ends || !/^[-+]./.test(word)) {
      const from = ends ? at + 1 : at;
      if (word === "-" && from === builtin.length)
        return void 0;
      if (sorted)
        return null;
      return positionalFrom(builtin.slice(from));
    }
    const letters = word.slice(1);
    if (zsh && letters.includes("A"))
      return void 0;
    if (zsh && letters.includes("s"))
      sorted = true;
    if (letters.endsWith("o"))
      at += 1;
  }
  return void 0;
}
function shifted(builtin, scope) {
  const { positional } = scope;
  const words = builtin.slice(1).map(({ value }) => value);
  const zsh = scope.options.variant === "zsh";
  const fromEnd = zsh && words[0] === "-p";
  const [count2, ...names] = fromEnd ? words.slice(1) : words;
  if (zsh && names.length > 0)
    return positional;
  if (count2 === null || positional === null)
    return null;
  const n = count2 === void 0 ? 1 : DECIMAL.test(count2) ? Number(count2) : -1;
  if (n < 0 || n > positional.length)
    return positional;
  return fromEnd ? positional.slice(0, positional.length - n) : positional.slice(n);
}
function unset(words, scope) {
  let at = 1;
  let only = "";
  for (; at < words.length; at += 1) {
    const flags = nth(words, at).value;
    if (flags === "--") {
      at += 1;
      break;
    }
    if (flags === null || !/^-[fvn]+$/.test(flags))
      break;
    only += flags;
  }
  const functions = only.includes("f");
  for (const { value } of words.slice(at)) {
    if (value === null) {
      if (!functions) {
        forgetAll(scope);
        for (const name of scope.variables.names())
          scope.variables.update(name, (variable2) => ({
            ...variable2,
            set: variable2.set && { ...variable2.set, paths: "some" }
          }));
      }
      if (!only.includes("v"))
        maybeUnset(scope, [...scope.functions.keys()]);
      continue;
    }
    if (functions) {
      scope.functions.delete(value);
      scope.exportedFunctions.delete(value);
      continue;
    }
    const element = elementName(value);
    if (element !== null) {
      if (!holdsNoWrite(scope, element.index))
        forgetAll(scope);
      forgetNumber(scope, element.name);
      continue;
    }
    const variable = target(scope, value);
    if (variable === null) {
      forgetAll(scope);
      continue;
    }
    if ((scope.variables.value(variable) ?? null) === null && !only.includes("v"))
      maybeUnset(scope, [variable]);
    unexportVariable(scope, variable);
    scope.variables.update(variable, (held) => ({
      ...held,
      set: void 0,
      integer: void 0
    }));
    if (scope.variables.get(variable).nameref === void 0)
      scope.variables.unset(variable);
  }
}
function writeArraySet(scope, array) {
  if (array === null)
    return;
  if (array === "unknown")
    forgetAll(scope);
  else
    assignElements(scope, array.name, array.values, array.how);
}
function maybeUnset(scope, names) {
  for (const name of names) {
    const declared = scope.functions.get(name);
    if (declared?.kind === "declared")
      scope.functions.set(name, {
        kind: "maybe",
        declaration: declared.declaration
      });
    else if (declared?.kind === "unknown")
      scope.functions.set(name, { kind: "unknown", paths: "some" });
    if (scope.exportedFunctions.has(name))
      scope.exportedFunctions.set(name, "some");
  }
}
function enable(walker, words, scope) {
  const values3 = words.slice(1).flatMap(({ value }) => value === null ? [] : [value]);
  if (values3.length < words.length - 1)
    unread(walker, scope);
  else
    shadow(scope, values3);
}
var isShadowed = (shadowed, name) => "since" in shadowed || shadowed.has(name);
function shadow(scope, names) {
  if (!("since" in scope.shadowed))
    scope.shadowed = scope.shadowed.union(new Set(names));
}
function shadowEvery(walker, scope) {
  if (!("since" in scope.shadowed))
    scope.shadowed = { since: readyNow(walker) };
}
function jumps(walker, words) {
  const name = words[0]?.written;
  const { loops, function: inFunction } = walker.reach;
  const [operand, ...others] = words.slice(1).map(({ value }) => value);
  const count2 = operand === void 0 ? 1 : others.length === 0 && operand !== null && isIntmax(operand) ? Number(operand) : null;
  switch (name) {
    case "exit":
      return count2 === null ? ["exit", "next"] : ["exit"];
    case "return":
      if (!inFunction)
        return null;
      return count2 === null ? ["return", "exit"] : ["return"];
    case "break":
    case "continue":
      if (loops === 0)
        return null;
      if (count2 === null)
        return [
          "exit",
          "break 1",
          ...Array.from({ length: loops }, (_, i) => `${name} ${i + 1}`)
        ];
      if (count2 < 1)
        return ["break 1"];
      return [`${name} ${Math.min(count2, loops)}`];
    default:
      return null;
  }
}
var isIntmax = (text) => DECIMAL.test(text) && BigInt.asIntN(64, BigInt(text)) === BigInt(text);
function configEnvironment(walker, command3, words, found, assigns, scope) {
  if (command3.place.kind === "local")
    return command3.place.environment;
  const { variables } = commandEnvironment(walker, words, found, assigns, scope);
  return { variables, rest: "unset" };
}
function configMaySet(environment, name) {
  const { variables, rest } = environment;
  if (rest !== "unset")
    return true;
  return [...variables].some(([variable, value]) => name.test(variable) && value.kind !== "unset" && !(value.kind === "set" && value.value === ""));
}
var npmConfigMaySet = (environment, key) => configMaySet(environment, new RegExp(`^npm_config_${key.replaceAll("-", "[-_]")}$`, "i"));
var PNPM_NODE_OPTIONS = /^(?:pnpm_config_node_options|PNPM_CONFIG_NODE_OPTIONS)$/;
var PNPM_NODE_GYP = /^npm_config_node_gyp$/;
var nodeGypMaySet = (found, environment) => found.runners.includes("npm") && npmConfigMaySet(environment, "node-gyp") || found.runners.includes("pnpm exec") && configMaySet(environment, PNPM_NODE_GYP);
function configuredRuns(found, by, environment) {
  if (found.runs?.kind === "unknown-option")
    return found.runs;
  const npm = found.runners.includes("npm") && (PROGRAM_KEYS.some((key) => npmConfigMaySet(environment, key)) || found.runs?.kind === "stdin" && npmConfigMaySet(environment, "call"));
  const pnpm = found.runners.includes("pnpm exec") && configMaySet(environment, PNPM_NODE_OPTIONS);
  const nodeGyp = by.name === "node-gyp" && nodeGypMaySet(found, environment);
  return npm || pnpm || nodeGyp ? { kind: "npm-environment" } : found.runs;
}
function* npmShimmed(found, environment, steps) {
  if (!nodeGypMaySet(found, environment))
    return yield* steps;
  let step = steps.next();
  while (step.done !== true) {
    const item = step.value;
    const answer = yield item;
    if (item.kind === "program" && item.name === "node-gyp" && item.place.kind === "local")
      yield { kind: "unwalked", reason: "npm-environment", by: item };
    step = steps.next(answer);
  }
  return step.value;
}
function* runner(walker, stmt, runs2, by, scope, filtered) {
  if (runs2.kind === "stdin") {
    const script = stdinScript(walker, stmt, scope);
    if (script.kind === "unknown")
      yield { kind: "unwalked", reason: "unknown-text", by };
    else if (script.kind === "text")
      yield* nested(walker, script, "posix", shellStart(walker, by), filtered, by);
    return;
  }
  if (runs2.kind !== "sh") {
    yield { kind: "unwalked", reason: runs2.kind, by };
    return;
  }
  if (runs2.script === null) {
    yield { kind: "unwalked", reason: "unknown-text", by };
    return;
  }
  yield* nested(walker, argument(walker, runs2.script), "posix", shellStart(walker, by), filtered, by);
}
function shellStart(walker, by) {
  return by.place.kind === "local" ? {
    cwd: by.place.cwd,
    environment: by.place.environment,
    remote: null,
    unseenLayer: false,
    repeated: false,
    oneRead: false
  } : {
    ...ELSEWHERE,
    remote: walker.remote,
    unseenLayer: walker.unseenLayer
  };
}
function exportPrefix(prefix, scope) {
  setVariable(scope, "POSIXLY_CORRECT", prefix.kind === "known" ? prefix.value : null);
  exportVariable(scope, "POSIXLY_CORRECT");
  posixFollows(scope);
}
var posixlyPrefix = (assignments) => assignments.findLast(({ name }) => name === "POSIXLY_CORRECT")?.value;
var WRITERS = /* @__PURE__ */ new Map([
  ["read", ["REPLY"]],
  ["mapfile", ["MAPFILE"]],
  ["readarray", ["MAPFILE"]],
  ["getopts", ["OPTARG", "OPTIND"]],
  ["printf", []]
]);
function writeVariables(walker, stmt, words, scope) {
  const first2 = nth(words, 0);
  const rest = words.slice(1);
  const extra = WRITERS.get(first2.written) ?? [];
  const printfTarget = /^-v(.*)$/s.exec(rest[0]?.written ?? "");
  if (first2.written === "printf" && printfTarget === null)
    return;
  const values3 = rest.map(({ value }) => value);
  if (!values3.every((value) => value !== null)) {
    forgetAll(scope);
    return;
  }
  for (const name of [...extra, ...values3]) {
    const element = elementName(name);
    if (element !== null && !holdsNoWrite(scope, element.index))
      forgetAll(scope);
    const plain = /^[a-z_]\w*/i.exec(name);
    if (plain !== null)
      forget(scope, plain[0]);
  }
  if (printfTarget !== null) {
    const attached = nth(printfTarget, 1);
    const [name, ...printed] = attached === "" ? values3.slice(1) : [attached, ...values3.slice(1)];
    const output = printfOutput(printed);
    if (name !== void 0 && output !== null)
      setVariable(scope, name, output);
    return;
  }
  const fed = stdinFed(walker.source, walker.script, stmt, scope);
  const named3 = values3.at(-1);
  if (first2.written === "read" && named3 !== void 0 && fed.kind === "text" && (scope.variables.value("IFS") ?? DEFAULT_IFS) === DEFAULT_IFS && scope.variables.value("IFS") !== null && (values3.length === 1 || values3.length === 2 && values3[0] === "-r") && /^[a-z_]\w*$/i.test(named3)) {
    const line = nth(fed.text.split("\n"), 0).replaceAll(/^[ \t]+|[ \t]+$/g, "");
    if (values3[0] === "-r" || !line.includes("\\"))
      setVariable(scope, named3, line);
  }
}
function printfOutput(values3) {
  const [format, ...rest] = values3;
  if (format === "%s")
    return rest.join("");
  if (format === String.raw`%s\n`)
    return rest.map((value) => `${value}
`).join("");
  return format !== void 0 && rest.length === 0 && !format.includes("%") ? unescapeAnsiC(format) : null;
}
function defineAliases(walker, words, scope) {
  for (const { value } of words.slice(1)) {
    if (value === null) {
      shadowEvery(walker, scope);
      scope.unknownAliases ??= readyNow(walker);
      continue;
    }
    const definition = /^([^=\s/$`'"]+)=(.*)$/s.exec(value);
    if (!definition)
      continue;
    scope.aliases.set(nth(definition, 1), {
      text: nth(definition, 2),
      ready: readyNow(walker),
      definedIn: walker.script
    });
    scope.unaliased.delete(nth(definition, 1));
  }
}
function unalias(walker, words, scope) {
  const values3 = words.slice(1).map(({ value }) => value);
  const names = values3[0] === "-a" ? [...scope.aliases.keys()] : values3.filter((value) => value !== null && value !== "--");
  for (const name of names)
    if (name !== null && scope.aliases.has(name))
      scope.unaliased.set(name, readyNow(walker));
}
function isRemoved(walker, scope, name) {
  const removed = scope.unaliased.get(name);
  return removed !== void 0 && isReady(walker, removed);
}
var values2 = (words) => words.map(({ value }) => value);
function* trap(walker, words, by, scope, filtered) {
  const operands2 = words.slice(words[1]?.written === "--" ? 2 : 1);
  const [action] = operands2;
  if (action === void 0 || /^-./.test(action.written))
    return;
  const resetsAll = operands2.length === 1 || action.value !== null && /^\d+$/.test(action.value);
  const resets = resetsAll || action.value !== null && /^-?$/.test(action.value);
  const signals = (resetsAll ? operands2 : operands2.slice(1)).map(({ value }) => value === null ? null : exitSignal(scope.options.variant, value));
  const namesExit = signals.some((exits) => exits === true);
  if (resets) {
    if (namesExit)
      scope.exit.clear();
    return;
  }
  if (action.value === null) {
    yield { kind: "unwalked", reason: "unknown-text", by };
    unread(walker, scope);
    return;
  }
  if (namesExit)
    scope.exit.clear();
  if (signals.some((exits) => exits !== false))
    scope.exit.add({ action: action.value, by, filtered, in: walker.script });
  if (signals.some((exits) => exits === false))
    yield* reread(walker, action.value, { kind: "trap", in: walker.script }, clone(scope), filtered, by);
}
function exitSignal(variant, signal) {
  if (signal === "EXIT" || signal === "0")
    return true;
  if (!/^(?:SIG)?EXIT$/i.test(signal))
    return false;
  if (variant === "bash")
    return !/^SIG/i.test(signal);
  if (variant === "zsh")
    return signal === "SIGEXIT";
  return null;
}
function aliasCommand(walker, args, scope) {
  const readyAlias = (word) => {
    const [part, ...others] = word?.parts ?? [];
    if (part?.type !== "Lit" || others.length > 0)
      return null;
    const alias = (walker.expands ?? scope.aliases).get(part.value);
    if (alias !== void 0)
      return isReady(walker, alias.ready) && (walker.expands !== null || !isRemoved(walker, scope, part.value)) ? {
        kind: "alias",
        name: part.value,
        text: alias.text,
        definedIn: alias.definedIn
      } : null;
    if (scope.unknownAliases !== null && isReady(walker, scope.unknownAliases))
      return { kind: "unknown", name: part.value };
    return "since" in scope.shadowed && isReady(walker, scope.shadowed.since) ? { kind: "unseen" } : null;
  };
  const first2 = readyAlias(args[0]);
  if (first2 === null || first2.kind === "unseen")
    return first2;
  if (first2.kind === "unknown")
    return { kind: "alias", name: first2.name, command: null };
  let command3 = first2.text;
  let at = 1;
  for (let following = readyAlias(args[at]); command3 !== null && (following?.kind === "alias" || following?.kind === "unknown") && /[ \t]$/.test(command3); following = readyAlias(args[at])) {
    command3 = following.kind === "alias" && following.text !== null ? command3 + following.text : null;
    at += 1;
  }
  if (command3 === null)
    return { kind: "alias", name: first2.name, command: null };
  return {
    kind: "alias",
    name: first2.name,
    command: [
      command3,
      ...args.slice(at).map((word) => nodeText(walker.source, word))
    ].join(" "),
    definedIn: first2.definedIn
  };
}
function arrayCommand(walker, args, scope) {
  const { source } = walker;
  const [first2, ...rest] = args;
  if (first2 === void 0)
    return null;
  const words = rest.map((word) => nodeText(source, word));
  const [part, ...others] = first2.parts;
  const expansion = part?.type === "DblQuoted" && part.parts.length === 1 ? part.parts[0] : part;
  if (others.length > 0 || expansion?.type !== "ParamExp")
    return null;
  const index = expansion.index;
  if (index?.type !== "Word" || nodeText(source, index) !== "@" || expansion.excl || expansion.length || expansion.slice !== null || expansion.repl !== null || expansion.exp !== null)
    return null;
  const elements = scope.variables.get(expansion.param?.value ?? "").set?.elements;
  if (elements === void 0)
    return null;
  return [...elements.map(quote), ...words].join(" ");
}
function* reread(walker, script, source, scope, filtered, by) {
  if (walker.rereads >= NESTED_DEPTH) {
    yield by.kind === "program" ? { kind: "unwalked", reason: "depth", by } : by;
    return unreadEnds(walker, scope, walker.reach);
  }
  return yield* walkScript(parsedFile(walker, source.kind === "file" ? source.path : null, script, scope.options.variant), script, scope, {
    source,
    parser: walker.parser,
    files: walker.files,
    npm: walker.npm,
    interactive: walker.interactive,
    depth: walker.depth,
    filtered,
    remote: walker.remote,
    unseenLayer: walker.unseenLayer,
    repeated: walker.repeated,
    rewritten: walker.rewritten,
    rereads: walker.rereads + 1,
    outer: walker,
    oneRead: false,
    calls: walker.calls,
    silent: walker.silent,
    memo: walker.memo
  });
}
var wrappedBy = (wrappers, ...names) => wrappers.some((wrapper) => names.includes(wrapper.name));
function parsedFile(walker, path, text, variant) {
  const trees = walker.files?.trees;
  const kept = path === null ? void 0 : trees?.get(path);
  if (kept?.text === text && kept.variant === variant)
    return kept.file;
  const { file } = walker.parser.parse(text, variant);
  if (path !== null)
    trees?.set(path, { text, variant, file });
  return file;
}
function fromFolder(cwd, name) {
  let full = name;
  if (!name.startsWith("/")) {
    if (cwd === null)
      return null;
    full = `${cwd}/${name}`;
  }
  const parts = full.split("/").filter((part) => part !== "" && part !== ".");
  return `/${parts.join("/")}`;
}
function variableText(scope, name) {
  const { set } = scope.variables.get(name);
  if (scope.variables.surelyUnset(name))
    return void 0;
  return set?.paths === "all" ? set.text : null;
}
function sourceOperand(words, options) {
  let at = 1;
  if (options.variant === "bash" && words[at] === "-p")
    at += 2;
  if (words[at] === "--")
    at += 1;
  return at;
}
function sourceTries(builtin, scope) {
  const { options } = scope;
  const words = builtin.map(({ value }) => value);
  const unknown = [{ path: null, searched: false }];
  const list = options.variant === "bash" && words[1] === "-p" ? words[2] ?? null : void 0;
  const name = words[sourceOperand(words, options)];
  if (name === void 0 || name === null || name === "" || name.startsWith("-"))
    return unknown;
  const here = fromFolder(scope.cwd, name);
  if (name.includes("/")) {
    const plain = /^\.{0,2}\//.test(name);
    if (options.variant === "zsh" && !plain)
      return unknown;
    return [{ path: here, searched: false }];
  }
  const tilde = (entry) => {
    if (!entry.startsWith("~") || !isBashOptions(options))
      return entry;
    if (options.variant === "posix" || options.posix === true)
      return entry;
    return options.posix === false ? tildeHome(scope, entry) : null;
  };
  const searched = (entries) => typeof entries === "string" && entries !== "" ? entries.split(":").map((entry) => {
    const folder = entry === "" ? "." : tilde(entry);
    return {
      path: folder === null ? null : fromFolder(scope.cwd, `${folder}/${name}`),
      searched: true
    };
  }) : [{ path: null, searched: true }];
  const path = searched(variableText(scope, "PATH"));
  if (options.variant === "zsh")
    return builtin[0]?.written === "source" ? [{ path: here, searched: true }, ...path] : path;
  if (list !== void 0)
    return searched(list);
  if (options.posix === true)
    return path;
  if (options.posix === null)
    return unknown;
  if (options.sourcepath === true)
    return [...path, { path: here, searched: false }];
  return options.sourcepath === false ? [{ path: here, searched: false }] : unknown;
}
var UNREADABLE = ["EACCES", "EISDIR", "ELOOP", "ENOTDIR"];
function readFile(files, path) {
  try {
    return { kind: "text", text: files.read(path) };
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : void 0;
    if (code === "ENOENT")
      return { kind: "missing" };
    const unreadable = UNREADABLE.find((each) => each === code);
    if (unreadable === void 0)
      throw error;
    return { kind: "unreadable", code: unreadable };
  }
}
function fileTree(walker, path, text, variant) {
  try {
    return parsedFile(walker, path, text, variant);
  } catch (error) {
    if (error instanceof ShellSyntaxError)
      return null;
    throw error;
  }
}
function* sourceFile(walker, builtin, command3, assigns, scope, filtered, wrappers) {
  const name = builtin[0]?.written ?? "";
  const after = sourcePrefix(walker, assigns, scope);
  const { options } = scope;
  const reach = options.variant === "zsh" ? { loops: 0, function: true } : { ...walker.reach, function: true };
  const unwalked = function* () {
    yield { kind: "unwalked", reason: "unknown-text", by: command3 };
    return after(unreadEnds(walker, scope, { ...reach, function: false }));
  };
  if (walker.remote !== null)
    return yield* unwalked();
  let folder = false;
  for (const { path, searched } of sourceTries(builtin, scope)) {
    if (path === null || walker.files === null)
      return yield* unwalked();
    const read2 = readFile(walker.files, path);
    if (read2.kind === "missing")
      continue;
    if (read2.kind === "unreadable") {
      if (!searched) {
        folder = read2.code === "EISDIR";
        break;
      }
      if (options.variant === "bash" || read2.code !== "EACCES")
        continue;
      return yield* unwalked();
    }
    if (fileTree(walker, path, read2.text, options.variant) === null)
      return yield* unwalked();
    const back = sourcePositional(builtin, scope);
    const ends = yield* within(walker, reach, () => reread(walker, read2.text, { kind: "file", path }, scope, filtered, command3));
    const out = /* @__PURE__ */ new Map();
    for (const [edge, at] of ends) {
      at.positional = back(at.positional);
      add(out, edge === "return" ? "next" : edge, at);
    }
    return after(out);
  }
  if (folder)
    return after(options.variant === "bash" ? /* @__PURE__ */ new Map([["failed", scope]]) : next(scope));
  return after(sourceFailed(walker, name, scope, wrappers));
}
function sourcePositional(builtin, scope) {
  const given2 = builtin.slice(sourceOperand(values2(builtin), scope.options) + 1);
  if (given2.length === 0)
    return (left) => left;
  scope.positional = null;
  return () => null;
}
function sourceFailed(walker, name, scope, wrappers) {
  const { options } = scope;
  const byCommand = wrappedBy(wrappers, "command");
  const { interactive } = walker;
  let ends = "next";
  if (options.variant === "bash") {
    if (options.posix === null)
      ends = byCommand ? "next" : "both";
    else if (options.posix && !byCommand && interactive !== true)
      ends = interactive === false ? "exit" : "both";
  } else if (options.variant === "posix") {
    if (byCommand)
      ends = "next";
    else if (name === "source" || interactive !== false)
      ends = "both";
    else
      ends = "exit";
  } else
    ends = "both";
  if (ends === "next")
    return /* @__PURE__ */ new Map([["failed", scope]]);
  const out = /* @__PURE__ */ new Map([["exit", scope]]);
  if (ends === "both")
    out.set("failed", clone(scope));
  return out;
}
function sourcePrefix(walker, assigns, scope) {
  const held = /* @__PURE__ */ new Map();
  for (const assign of assigns) {
    if (assign.name?.value === "POSIXLY_CORRECT")
      continue;
    const written = assign.name === null ? null : target(scope, assign.name.value);
    if (written === null) {
      forgetAll(scope);
      continue;
    }
    if (!held.has(written))
      held.set(written, scope.variables.get(written));
    assignVariable(walker, assign, scope);
    exportVariable(scope, written);
  }
  if (held.size === 0)
    return (ends) => ends;
  return (ends) => {
    for (const at of ends.values())
      for (const [written, was] of held)
        at.variables.put(written, joinVariable(was, at.variables.get(written)));
    return ends;
  };
}
var ELSEWHERE = {
  cwd: null,
  environment: {
    variables: /* @__PURE__ */ new Map(),
    rest: "unknown"
  },
  repeated: false,
  oneRead: false
};
var NO_FILES = { kind: "files", files: [] };
var UNKNOWN_FILES = { kind: "unknown" };
var first = (...paths) => ({
  kind: "first",
  paths
});
var homeFile = (...names) => (at) => {
  const home2 = variableText(at, "HOME");
  if (home2 === void 0)
    return PASSWD_HOME;
  return first(...names.map((name) => typeof home2 === "string" ? fromFolder(at.cwd, `${home2}/${name}`) : null));
};
function tildeHome(scope, text) {
  if (!text.startsWith("~"))
    return text;
  if (text !== "~" && !text.startsWith("~/"))
    return null;
  const home2 = variableText(scope, "HOME");
  return typeof home2 === "string" ? `${home2}${text.slice(1)}` : null;
}
var variableFile = (name, tilde) => (at) => {
  const value = variableText(at, name);
  if (value === void 0 || value === "")
    return first();
  if (value === null || /[$`\\]/.test(value))
    return first(null);
  let expanded = value;
  if (tilde === "home")
    expanded = tildeHome(at, value);
  else if (value.startsWith("~"))
    expanded = null;
  return first(expanded === null ? null : fromFolder(at.cwd, expanded));
};
var zdotFile = (passwd) => (at) => {
  const rcs = at.options.variant === "zsh" ? at.options.rcs : null;
  if (rcs === false)
    return first();
  const zdotdir = variableText(at, "ZDOTDIR");
  const folder = zdotdir === void 0 ? variableText(at, "HOME") : zdotdir;
  if (zdotdir === void 0 && passwd && rcs !== null && folder === null)
    return PASSWD_HOME;
  return first(rcs === null || typeof folder !== "string" ? null : fromFolder(at.cwd, `${folder}/.zshenv`));
};
var PASSWD_HOME = { kind: "not-followed" };
function givesNoHome({ variables, rest }) {
  const home2 = variables.get("HOME");
  return home2 === void 0 ? rest === "unset" : home2.kind === "unset";
}
var namedUnknown = (file) => (at) => {
  const tries = file(at);
  return tries.kind === "first" && tries.paths.length === 0 ? tries : first(null);
};
var fixedFile = (tries) => () => tries;
var NO_FLAGS = (start) => start;
function* nested(walker, script, variant, start, filtered, by, startup = {
  positional: [],
  files: NO_FILES,
  options: NO_FLAGS,
  afterFiles: NO_FLAGS,
  interactive: false
}) {
  if (walker.silent)
    return;
  if (walker.depth >= NESTED_DEPTH) {
    yield { kind: "unwalked", reason: "depth", by };
    return;
  }
  const scope = startScope(start.cwd, start.environment, variant, by.executionEnvironment);
  scope.positional = startup.positional;
  const pwd = start.environment.variables.get("PWD");
  if (pwd === void 0 || pwd.kind === "unset")
    setVariable(scope, "PWD", null);
  setShellOptions(scope, flagged(scope.options, startup.options));
  const started2 = yield* startupFiles(walker, startup, scope, start, filtered, by);
  setShellOptions(started2, startup.afterFiles(started2.options));
  if (scope.options.allexport !== false)
    started2.variables.unlisted = "exported";
  yield* walkScript(walker.parser.parse(script.text, variant).file, script.text, started2, {
    source: script.source,
    parser: walker.parser,
    files: walker.files,
    npm: walker.npm,
    interactive: startup.interactive,
    depth: walker.depth + 1,
    filtered,
    remote: start.remote,
    unseenLayer: start.unseenLayer,
    repeated: walker.repeated || start.repeated,
    rewritten: walker.rewritten,
    rereads: 0,
    outer: null,
    oneRead: start.oneRead,
    calls: 0,
    silent: false,
    memo: null
  });
}
function* startupFiles(walker, startup, scope, start, filtered, by) {
  const { files } = startup;
  if (start.remote !== null && (files.kind === "unknown" || files.files.length > 0))
    return unreadFrom(/* @__PURE__ */ new Map(), scope);
  if (files.kind === "unknown") {
    yield { kind: "unwalked", reason: "unknown-text", by };
    return unreadFrom(/* @__PURE__ */ new Map(), scope);
  }
  const unnamed = files.files.map((file) => {
    const tries = file(scope);
    return tries.kind !== "not-followed" && tries.paths.some((path) => path === null);
  });
  let at = scope;
  let hidden2 = false;
  for (const [i, file] of files.files.entries()) {
    const ran = yield* startupTries(walker, file(at), at, startup, start, filtered);
    if (ran === null) {
      if (!hidden2 || unnamed.slice(i).includes(true))
        yield { kind: "unwalked", reason: "unknown-text", by };
      return unreadFrom(/* @__PURE__ */ new Map(), at);
    }
    at = ran.scope;
    hidden2 ||= ran.hidden;
  }
  return at;
}
function* startupTries(walker, tries, at, startup, start, filtered) {
  const layer = () => ({ scope: unreadFrom(/* @__PURE__ */ new Map(), at), hidden: true });
  if (tries.kind === "not-followed")
    return layer();
  const none = { scope: at, hidden: false };
  if (tries.paths.length === 0)
    return none;
  const { files } = walker;
  if (files === null)
    return null;
  const walked = (path, text) => startupFile(walker, path, text, at, startup, start, filtered);
  if (tries.kind === "first") {
    for (const path of tries.paths) {
      if (path === null)
        return null;
      const read2 = readFile(files, path);
      if (read2.kind === "missing")
        continue;
      if (read2.kind === "unreadable")
        return none;
      return yield* walked(path, read2.text);
    }
    return none;
  }
  const there = tries.paths.flatMap((path) => {
    const read2 = readFile(files, path);
    return read2.kind === "missing" ? [] : [{ path, read: read2 }];
  });
  const texts = there.flatMap(({ path, read: read2 }) => read2.kind === "text" ? [{ path, text: read2.text }] : []);
  const [file] = texts;
  if (file === void 0)
    return none;
  if (tries.kind === "build" && there.length === 1)
    return yield* walked(file.path, file.text);
  return layer();
}
function* unseen(steps) {
  let hidden2 = false;
  let step = steps.next();
  while (step.done !== true)
    if (step.value.kind === "unwalked") {
      hidden2 = true;
      step = steps.next();
    } else
      step = steps.next(yield step.value);
  return { value: step.value, hidden: hidden2 };
}
function* startupFile(walker, path, text, scope, startup, start, filtered) {
  const tree = fileTree(walker, path, text, scope.options.variant);
  if (tree === null)
    return { scope: unreadFrom(/* @__PURE__ */ new Map(), scope), hidden: true };
  const { value: ends, hidden: hidden2 } = yield* within(walker, { loops: 0, function: true }, () => unseen(walkScript(tree, text, scope, {
    source: { kind: "startup-file", path },
    parser: walker.parser,
    files: walker.files,
    npm: walker.npm,
    interactive: startup.interactive,
    depth: walker.depth + 1,
    filtered,
    remote: start.remote,
    unseenLayer: start.unseenLayer,
    repeated: walker.repeated || start.repeated,
    rewritten: walker.rewritten,
    rereads: 0,
    outer: walker,
    oneRead: false,
    calls: 0,
    silent: false,
    memo: null
  })));
  return { scope: joined(ends) ?? scope, hidden: hidden2 };
}
function* runs(walker, stmt, given2, by, scope, filtered) {
  const words = given2.flatMap(eachField);
  const name = by.name;
  const cwd = by.place.kind === "local" ? by.place.cwd : null;
  const shell = SHELL_LANGUAGES.get(name);
  if (shell !== void 0) {
    yield* nestedShell(walker, stmt, words, shell, shellStart(walker, by), scope, filtered, by);
    return;
  }
  if (UNREAD_SHELLS.has(name)) {
    if (words.length > 1 || stdinScript(walker, stmt, scope).kind !== "none")
      yield { kind: "unwalked", reason: "unread-shell", by };
  } else if (name === "find") {
    for (let i = 1; i < words.length; i += 1) {
      const where = FIND_RUNS.get(nth(words, i).written);
      if (where === void 0)
        continue;
      const end = words.findIndex(({ written }, j) => j > i && (written === ";" || written === "+" && mayBePaths(nth(words, j - 1))));
      const last = words[end]?.written === "+" ? end - 1 : null;
      const command3 = words.slice(i + 1, end === -1 ? words.length : end).map((word, j) => withPaths(word, i + 1 + j === last));
      yield* started(walker, stmt, command3, where === "here" ? cwd : null, scope, filtered);
      if (end === -1)
        return;
      i = end;
    }
  } else if (name === "xargs") {
    const after = programOptions(XARGS2, words);
    if (after?.kind === "unknown-option")
      yield { kind: "unwalked", reason: "unknown-option", by };
    else if (after?.kind === "next")
      yield* started({ ...walker, rewritten: true }, stmt, words.slice(after.at), cwd, scope, filtered);
  } else if (name === "ssh") {
    const after = programOptions(SSH2, words);
    if (after?.kind === "unknown-option") {
      yield { kind: "unwalked", reason: "unknown-option", by };
      return;
    }
    if (after?.kind !== "next")
      return;
    for (const { name: option, value } of after.options)
      if (option === "-F" && value !== "none" || option === "-o" && (value === null || /^(?:ProxyCommand|LocalCommand|KnownHostsCommand|RemoteCommand)\s*[=\s]/i.test(value)))
        yield { kind: "unwalked", reason: "unknown-text", by };
    const remote = {
      ...ELSEWHERE,
      remote: { kind: "remote", via: "ssh" },
      unseenLayer: walker.unseenLayer
    };
    const command3 = words.slice(after.at);
    let script;
    if (command3.length === 0)
      script = stdinScript(walker, stmt, scope);
    else {
      const joined2 = joinedScript(command3);
      script = joined2 === null ? { kind: "unknown" } : argument(walker, joined2);
    }
    if (script.kind === "unknown")
      yield { kind: "unwalked", reason: "unknown-text", by };
    else if (script.kind === "text")
      yield* nested(walker, script, "bash", remote, filtered, by);
  } else if (name === "watch") {
    const after = programOptions(WATCH2, words);
    if (after?.kind === "unknown-option") {
      yield { kind: "unwalked", reason: "unknown-option", by };
      return;
    }
    if (after?.kind !== "next" || after.at >= words.length)
      return;
    if (after.options.some((option) => option.name === "-x")) {
      yield* started({ ...walker, repeated: true }, stmt, words.slice(after.at), cwd, scope, filtered);
      return;
    }
    const script = joinedScript(words.slice(after.at));
    if (script === null)
      yield { kind: "unwalked", reason: "unknown-text", by };
    else
      yield* nested(walker, argument(walker, script), "posix", { ...shellStart(walker, by), repeated: true }, filtered, by);
  } else if (name === "su") {
    const after = programOptions(SU2, words);
    if (after?.kind === "unknown-option") {
      yield { kind: "unwalked", reason: "unknown-option", by };
      return;
    }
    if (after?.kind !== "call" && after?.kind !== "next")
      return;
    const start = shellStart(walker, by);
    const user = {
      ...start,
      cwd: moved(start.cwd, after.folders),
      environment: {
        variables: new Map([...start.environment.variables.keys()].map((key) => [key, UNKNOWN3])),
        rest: "unknown"
      }
    };
    if (after.kind === "call" && after.script === null)
      yield { kind: "unwalked", reason: "unknown-text", by };
    else if (after.kind === "call" && after.script !== null) {
      yield* nested(walker, argument(walker, after.script), "posix", user, filtered, by, {
        positional: [],
        files: UNKNOWN_FILES,
        options: NO_FLAGS,
        afterFiles: NO_FLAGS,
        interactive: false
      });
    } else if (after.kind === "next")
      yield* nestedShell(walker, stmt, [nth(words, 0), ...words.slice(after.at)], "posix", user, scope, filtered, by, "login");
  } else if (name === "docker" || name === "docker-compose") {
    const start = dockerCommand(words);
    if (start === null)
      return;
    if (start.kind === "unknown-option") {
      yield { kind: "unwalked", reason: "unknown-option", by };
      return;
    }
    const inside = dockerArgv(words, start);
    if (inside === null) {
      yield { kind: "unwalked", reason: "unknown-text", by };
      return;
    }
    if (inside.length === 0)
      return;
    const found = yield* program(walker, inside, scope);
    const command3 = found.words.slice(found.at);
    const variant = SHELL_LANGUAGES.get(baseName(command3[0]?.written ?? ""));
    const container = {
      ...ELSEWHERE,
      remote: { kind: "remote", via: "docker" },
      unseenLayer: walker.unseenLayer || start.kind === "image"
    };
    if (variant !== void 0)
      yield* nestedShell(startedBy(walker, found), stmt, command3, variant, container, scope, filtered, by);
    else
      yield* startedFrom({
        ...walker,
        remote: container.remote,
        unseenLayer: container.unseenLayer
      }, stmt, found, { ...clone(scope), cwd: null }, filtered);
  }
}
function dockerArgv(words, start) {
  const command3 = words.slice(start.at);
  if (start.kind !== "entrypoint")
    return command3;
  const { entrypoint } = start;
  const { value } = entrypoint;
  if (value === "")
    return command3;
  if (value === null || /[\s'"\\]/.test(value) || entrypoint.next !== entrypoint.at + 2)
    return null;
  return [nth(words, entrypoint.at + 1), ...command3];
}
function eachField(word) {
  const { node, written, masked, fields } = word;
  if (fields === null)
    return [word];
  const first2 = fields.length === 1 ? masked : masked.slice(0, masked.indexOf(MASK) + 1);
  return fields.map((value, i) => ({
    node,
    value,
    written: value ?? (i === 0 ? written : "$@"),
    masked: value ?? (i === 0 ? first2 : MASK),
    fields: [value]
  }));
}
var mayBePaths = ({ node, fields }) => {
  const known = knownFields(node, fields);
  return known === null || known.at(-1) === "{}";
};
function withPaths(word, last) {
  if (last)
    return { ...word, value: null, fields: null };
  return word.value?.includes("{}") ? { ...word, value: null, fields: word.fields === null ? null : [null] } : word;
}
function* started(walker, stmt, given2, cwd, scope, filtered) {
  if (given2.length === 0)
    return;
  const child = { ...clone(scope), cwd };
  const found = yield* program(walker, given2, child);
  yield* startedFrom(walker, stmt, found, child, filtered);
}
function* startedFrom(walker, stmt, start, child, filtered) {
  const found = yield* pastSplits(walker, start, [], startScope(ELSEWHERE.cwd, ELSEWHERE.environment, child.options.variant, null));
  const { words } = found;
  const command3 = simpleCommand(walker, stmt, words, found, [], child, filtered, false);
  yield command3;
  if (command3.kind === "unknown-program")
    return;
  const environment = configEnvironment(walker, command3, words, found, [], child);
  const configured = configuredRuns(found, command3, environment);
  const inside = startedBy(walker, found);
  yield* npmShimmed(found, environment, configured === null ? runs(inside, stmt, words.slice(found.at), command3, child, filtered) : runner(inside, stmt, configured, command3, child, filtered));
}
var FOLDER_BUILTINS = /* @__PURE__ */ new Map([
  ["cd", cd],
  ["pushd", unknownMove],
  ["popd", unknownMove]
]);
function changeFolder(builtin, change, command3, scope) {
  const variables = scope.variables.clone();
  for (const { name, value } of command3.assignments)
    variables.put(name, {
      ...variables.get(name),
      set: {
        paths: "all",
        text: value.kind === "known" ? value.value : null,
        elements: void 0
      }
    });
  const changed = change({ cwd: scope.cwd, variables, options: scope.options }, builtin.slice(1).map(({ value }) => value));
  if (changed.kind === "stays")
    return next(scope);
  const moved2 = clone(scope);
  for (const [name, text] of [
    ["OLDPWD", changed.oldpwd],
    ["PWD", changed.pwd]
  ]) {
    setVariable(moved2, name, text);
    const exported = movedExport(moved2.options.variant, name);
    if (exported !== void 0)
      moved2.variables.update(name, (variable) => ({
        ...variable,
        exported: exported === "all" || variable.exported === "all" ? "all" : "some"
      }));
  }
  for (const { name } of command3.assignments)
    if (name === "PWD" || name === "OLDPWD")
      setVariable(moved2, name, null);
  moved2.cwd = changed.folder;
  return /* @__PURE__ */ new Map([
    ["failed", scope],
    ["passed", moved2]
  ]);
}
function* literalOutput(walker, stmt, scope) {
  if (stmt?.cmd?.type !== "CallExpr" || stmt.cmd.args.length === 0)
    return null;
  const words = lexemes(walker.source, stmt.cmd.args, scope);
  const found = yield* program(walker, words, scope);
  if (found.runs !== null || splitCommand(walker, found.words, found, [], false) !== null)
    return null;
  const [name, ...operands2] = found.words.slice(found.at);
  if (name?.written === "cat") {
    const fed = stdinFed(walker.source, walker.script, stmt, scope);
    return operands2.length === 0 && fed.kind === "text" ? fed.text : null;
  }
  const values3 = positionalFrom(operands2);
  if (!values3?.every((value) => value !== null))
    return null;
  if (name?.written === "echo")
    return values3.some((value) => value.startsWith("-")) ? null : `${values3.join(" ")}
`;
  return name?.written === "printf" ? printfOutput(values3) : null;
}
var argument = (walker, text) => ({
  kind: "text",
  text,
  source: { kind: "argument", in: walker.script }
});
var pipedText = (walker, text) => text === null ? null : { kind: "text", text, source: { kind: "pipe", in: walker.script } };
function stdinScript(walker, stmt, scope) {
  return scope.execStdin && stdinFed(walker.source, walker.script, stmt, scope).kind === "none" ? { kind: "unknown" } : fedStdin(walker, stmt, scope);
}
function fedStdin(walker, stmt, known) {
  const fed = stdinFed(walker.source, walker.script, stmt, known);
  if (fed.kind !== "none" || !walker.piped.has(stmt))
    return fed;
  return walker.piped.get(stmt) ?? { kind: "unknown" };
}
function* nestedShell(walker, stmt, words, variant, start, scope, filtered, by, shell = "named") {
  const flags = argv0(shellFlags(variant, words), by);
  const { runsString, readsStdin } = flags;
  if (flags.unknown)
    yield { kind: "unwalked", reason: "unknown-option", by };
  const at = flags.operand ?? words.length;
  const operand = words[at];
  const given2 = positionalFrom(words.slice(at));
  if (runsString) {
    if (operand === void 0)
      return;
    const fields = knownFields(operand.node, operand.fields);
    if (fields === null) {
      yield { kind: "unwalked", reason: "unknown-text", by };
      return;
    }
    const [script2] = fields;
    if (script2 === void 0)
      return;
    yield* nested(walker, argument(walker, script2), variant, { ...start, oneRead: variant === "zsh" }, filtered, by, {
      positional: given2?.slice(2) ?? null,
      files: readsAtStart(start, flags, shell),
      options: flags.options,
      afterFiles: afterFiles(flags.starts),
      interactive: flags.starts.interactive
    });
    return;
  }
  if (operand !== void 0 && !readsStdin)
    return;
  const script = stdinScript(walker, stmt, scope);
  if (script.kind === "unknown")
    yield { kind: "unwalked", reason: "unknown-text", by };
  else if (script.kind === "text") {
    yield* nested(walker, script, variant, start, filtered, by, {
      positional: given2,
      files: readsAtStart(start, flags, shell),
      options: flags.options,
      afterFiles: afterFiles(flags.starts),
      interactive: flags.starts.interactive
    });
  }
}
function givenName(by) {
  const wrapper = by.wrappers.at(-1);
  if (wrapper?.name !== "exec" && wrapper?.name !== "env")
    return void 0;
  const read2 = readOptions(wrapper.name === "exec" ? { short: "cla:", long: [], permute: false } : ENV, wrapper.words.map((word) => {
    const value = word.kind === "known" ? word.value : null;
    const text = value ?? word.text;
    return { written: text, masked: text, value };
  }), 0);
  if (read2.kind === "unknown-option")
    return null;
  let name;
  let login = false;
  for (const option of read2.options)
    if (option.name === "-a")
      name = option.value;
    else if (option.name === "-l" && wrapper.name === "exec")
      login = true;
  if (!login)
    return name;
  const named3 = name === void 0 ? by.name : name;
  return named3 === null ? null : `-${named3}`;
}
function zshEmulation(name) {
  const plain = baseName(name).replace(/^-/, "");
  const letter = plain.startsWith("r") ? plain[1] : plain[0];
  if (letter === "c")
    return "csh";
  if (letter === "k")
    return "ksh";
  return letter === "s" || letter === "b" ? "sh" : "zsh";
}
function argv0(flags, by) {
  const name = givenName(by);
  if (name === void 0)
    return flags;
  let { login } = flags.starts;
  if (login !== true)
    login = name === null ? null : name.startsWith("-") || login;
  const base = name === null ? null : baseName(name);
  const shell = base !== null && name?.startsWith("-") === true && base.startsWith("-") ? base.slice(1) : base;
  const actsLikeSh = shell === null ? null : shell === "sh";
  const { starts: starts2 } = flags;
  switch (starts2.variant) {
    case "bash":
    case "posix":
      return { ...flags, starts: { ...starts2, login, actsLikeSh } };
    case "zsh":
      return {
        ...flags,
        starts: { ...starts2, login },
        emulation: name !== null && zshEmulation(name) === "zsh" ? flags.emulation : null
      };
  }
}
function afterFiles(starts2) {
  if (starts2.variant !== "bash" || starts2.actsLikeSh === false)
    return NO_FLAGS;
  const { actsLikeSh } = starts2;
  return (options) => isBashOptions(options) ? {
    ...options,
    posix: actsLikeSh === true || options.posix === true ? true : null
  } : options;
}
var ZSHENV_PATHS = [
  "/etc/zshenv",
  "/etc/zsh/zshenv",
  "/opt/homebrew/etc/zshenv",
  "/usr/local/etc/zshenv"
];
function readsAtStart(start, flags, shell) {
  const { starts: starts2 } = flags;
  const { login, interactive } = starts2;
  if (shell === "login" || login === null || interactive === null)
    return UNKNOWN_FILES;
  const options = flagged(startOptions(starts2.variant, start.environment), flags.options);
  const notFollowed = fixedFile({ kind: "not-followed" });
  const files = (...each) => ({
    kind: "files",
    files: each
  });
  const profiles = (noprofile, ...names) => login && !noprofile ? [fixedFile(first("/etc/profile")), homeFile(...names)] : [];
  const unprivileged = (file) => {
    if (options.privileged === false)
      return [file];
    if (options.privileged)
      return [];
    return [namedUnknown(file)];
  };
  switch (starts2.variant) {
    case "zsh": {
      if (flags.emulation === null)
        return UNKNOWN_FILES;
      if (flags.emulation === "sh" || flags.emulation === "ksh")
        return login || interactive ? files(notFollowed) : NO_FILES;
      const zshenv = fixedFile({ kind: "build", paths: ZSHENV_PATHS });
      return files(zshenv, ...unprivileged(zdotFile(givesNoHome(start.environment))), ...login || interactive ? [notFollowed] : []);
    }
    case "posix":
      if (starts2.actsLikeSh !== true)
        return UNKNOWN_FILES;
      return files(...profiles(starts2.noprofile, ".profile"), ...interactive ? unprivileged(variableFile("ENV", "unknown")) : []);
    case "bash":
      break;
  }
  const posix = isBashOptions(options) ? options.posix : null;
  if (starts2.actsLikeSh === null)
    return UNKNOWN_FILES;
  if (starts2.actsLikeSh) {
    if (posix === null && login)
      return UNKNOWN_FILES;
    return files(...posix === false ? profiles(starts2.noprofile, ".profile") : [], ...interactive ? unprivileged(variableFile("ENV", "home")) : []);
  }
  if (posix === null) {
    if (login || interactive)
      return UNKNOWN_FILES;
    return files(...unprivileged(namedUnknown(variableFile("BASH_ENV", "home"))));
  }
  if (posix)
    return interactive ? files(...unprivileged(variableFile("ENV", "home"))) : NO_FILES;
  const { rcfile } = starts2;
  let rc = homeFile(".bashrc");
  if (rcfile === null)
    rc = fixedFile(first(null));
  else if (rcfile !== void 0)
    rc = (at) => {
      const path = tildeHome(at, rcfile);
      return first(path === null ? null : fromFolder(at.cwd, path));
    };
  return files(...profiles(starts2.noprofile, ".bash_profile", ".bash_login", ".profile"), ...interactive && !login && !starts2.norc ? [
    fixedFile({
      kind: "maybe-build",
      paths: ["/etc/bash.bashrc", "/etc/bashrc"]
    }),
    rc
  ] : [], ...interactive ? [] : unprivileged(variableFile("BASH_ENV", "home")));
}

// ../../../../node_modules/@zukhruf/shell/dist/shell-line.js
var bridge = {
  line: () => {
    throw new Error("shell: the ShellLine class has not loaded");
  }
};
function parsedLine(parser, text, variant, file) {
  return bridge.line(parser, text, variant, file);
}
var ShellLine = class _ShellLine {
  /** The line as the host gave it. */
  text;
  /** The language the line was parsed in. */
  variant;
  /**
   * mvdan/sh's tree of the line, through sh-syntax, as bash reads it: mvdan/sh reads
   * `f() { :; } && next` as a declaration whose body is `{ :; } && next`, and the tree
   * holds the `&&` list with the declaration as its first statement.
   */
  file;
  // Parses each script that the walk reads.
  #parser;
  static {
    bridge.line = (parser, text, variant, file) => new _ShellLine(parser, text, variant, file);
  }
  constructor(parser, text, variant, file) {
    this.#parser = parser;
    this.text = text;
    this.variant = variant;
    this.file = file;
  }
  /**
   * Yields each script and each simple command in the order the shell runs
   * them, and each script it runs that the walk does not read. A nested script
   * is parsed by the parser of the line; one not in its variant throws
   * `ShellSyntaxError` at the item where the walk meets it. `break` stops the
   * walk: no later script is parsed. The walk is asynchronous only to load npm's
   * option parser on the first npm or npx it reads (ADR 0013).
   */
  async *walk(start) {
    using steps = walkLine(this.#parser, this.file, this.text, this.variant, start);
    for (let step = steps.next(); !step.done; ) {
      if (step.value.kind === "npm-load")
        step = steps.next(await loadNpm());
      else {
        yield step.value;
        step = steps.next();
      }
    }
  }
};

// ../../../../node_modules/@zukhruf/shell/dist/shell-parser.js
import { readFile as readFile2 } from "node:fs/promises";
import { fileURLToPath } from "node:url";
var LANGUAGES = {
  bash: LangVariant.LangBash,
  posix: LangVariant.LangPOSIX,
  zsh: LangVariant.LangZsh
};
var PLACE = /^(\d+):(\d+): (.*)$/s;
function syntaxError(text, variant, error) {
  if (error instanceof ParseError && error.pos)
    return new ShellSyntaxError({
      text,
      variant,
      line: error.pos.line,
      column: error.pos.column + 1,
      reason: error.text
    }, { cause: error });
  const place = PLACE.exec(error.message);
  if (place === null || !(error instanceof ParseError) && error.code !== ErrorCode.Language)
    return null;
  return new ShellSyntaxError({
    text,
    variant,
    line: Number(place[1]),
    column: Number(place[2]),
    reason: nth(place, 3)
  }, { cause: error });
}
function swallows(stmt) {
  return stmt?.cmd?.type === "FuncDecl" && stmt.cmd.body?.cmd?.type === "BinaryCmd";
}
var piped = (cmd) => cmd.op === BinCmdOperator.Pipe || cmd.op === BinCmdOperator.PipeAll;
function holdsSwallow(stmt) {
  return swallows(stmt) || stmt?.cmd?.type === "BinaryCmd" && (holdsSwallow(stmt.cmd.x) || holdsSwallow(stmt.cmd.y));
}
function declaredFirst(stmt, declaration) {
  const { cmd } = stmt;
  if (cmd?.type === "BinaryCmd" && cmd.x !== null)
    return { ...stmt, cmd: { ...cmd, x: declaredFirst(cmd.x, declaration) } };
  return {
    ...stmt,
    cmd: { ...declaration, body: stmt },
    redirs: [],
    negated: false,
    background: false,
    coprocess: false,
    disown: false
  };
}
function pipeline(stmt) {
  const { cmd } = stmt;
  if (cmd?.type === "BinaryCmd" && piped(cmd) && cmd.y !== null) {
    const right = pipeline(cmd.y);
    return {
      stmt: { ...stmt, cmd: { ...cmd, y: right.stmt } },
      rest: right.rest
    };
  }
  if (!swallows(stmt))
    return { stmt, rest: [] };
  const [first2, ...rest] = andOr2(stmt.cmd.body);
  return {
    stmt: { ...declaredFirst(first2, stmt.cmd), negated: stmt.negated },
    rest
  };
}
function andOr2(stmt) {
  const { cmd } = stmt;
  if (cmd?.type === "BinaryCmd" && !piped(cmd) && cmd.x !== null && cmd.y !== null) {
    const right = pipeline(cmd.y);
    return [...andOr2(cmd.x), { by: cmd, stmt: right.stmt }, ...right.rest];
  }
  const first2 = pipeline(stmt);
  return [first2.stmt, ...first2.rest];
}
function declarationsFirst(file) {
  walk(file, (node) => {
    if (node.type !== "Stmt" || !holdsSwallow(node))
      return;
    const [first2, ...links] = andOr2({
      ...node,
      redirs: [],
      background: false,
      coprocess: false,
      disown: false
    });
    const list = links.reduce((x, { by, stmt: y }) => ({
      ...x,
      cmd: { ...by, x, y, start: x.start, end: y.end },
      start: x.start,
      end: y.end,
      redirs: [],
      negated: false
    }), first2);
    node.cmd = list.cmd;
    node.negated = list.negated;
  });
}
var ShellParser = class _ShellParser {
  #module;
  // The runtime of the next parse: the one the last parse ran on, or a new one.
  #next;
  /**
   * Starts a Go runtime from `module`, sh-syntax's `main.wasm` compiled, as
   * `WebAssembly.compile(bytes)` gives it. A module that is not that program
   * throws here.
   */
  constructor(module) {
    this.#module = module;
    const first2 = getProcessor(module);
    this.#next = () => first2;
  }
  /**
   * A parser from the `main.wasm` of the sh-syntax installed beside this package, read
   * from the disk and compiled, as esbuild-wasm's `initialize()` and web-tree-sitter's
   * `Parser.init()` find their wasm by default. A bundle that ships no
   * `node_modules/sh-syntax` gives its own module to the constructor (ADR 0007).
   */
  static async load() {
    return new _ShellParser(await WebAssembly.compile(await readFile2(fileURLToPath(import.meta.resolve("sh-syntax/main.wasm")))));
  }
  /**
   * Parses `text` in `variant` with mvdan/sh. A text not in the variant throws
   * `ShellSyntaxError`; any other failure of the parser propagates unchanged
   * (ADR 0005), and the next parse starts a new Go runtime from the same
   * module.
   */
  parse(text, variant) {
    const processor = this.#next();
    this.#next = () => processor;
    let file;
    try {
      file = processor(text, { variant: LANGUAGES[variant] });
    } catch (error) {
      if (!(error instanceof ParseError || error instanceof ShSyntaxError)) {
        this.#next = () => getProcessor(this.#module);
        throw error;
      }
      throw syntaxError(text, variant, error) ?? error;
    }
    declarationsFirst(file);
    return parsedLine(this, text, variant, file);
  }
};

// scripts/src/starts/node-command.mjs
var INSPECT = "inspect";
var PROF_PROCESS = "--prof-process";
var MODES_OVER_INSPECT = [
  ["info", ["--version", "--v8-options", "--completion-bash", PROF_PROCESS]],
  ["sea", ["--build-sea", "--experimental-sea-config"]],
  ["run", ["--run"]]
];
var MODES = [
  ["info", ["--help"]],
  ["test", ["--test"]],
  ["print", ["--print"]],
  ["eval", ["--eval"]]
];
var isOption = (text) => text.length > 1 && text.startsWith("-");
var NEGATION = "--no-";
var isNegation = (flag) => flag.startsWith(NEGATION);
function findOpposite(flag, flags) {
  if (!isNegation(flag)) return flags.get(`${NEGATION}${flag.slice(2)}`);
  const positive = `--${flag.slice(NEGATION.length)}`;
  return isNegation(positive) ? void 0 : flags.get(positive);
}
function resolveFlag(spelling, flags) {
  if (!spelling.startsWith("--")) return flags.get(spelling);
  const flag = `--${spelling.slice(2).replaceAll("_", "-")}`;
  const direct = flags.get(flag);
  const opposite = direct ? void 0 : findOpposite(flag, flags);
  const known = direct ?? (opposite?.value === true ? void 0 : opposite);
  if (!known) return void 0;
  return {
    id: known.id,
    value: direct?.value,
    negated: isNegation(flag) !== isNegation(known.id.slice("cli:".length))
  };
}
var PRINT_EVAL = "-pe";
function readOptions2(words, flags, from) {
  const found = [];
  let unsure;
  let at = 0;
  while (at < words.length && isOption(words[at].text)) {
    const { text } = words[at++];
    if (text === "--") break;
    if (text === PROF_PROCESS) {
      found.push({
        flag: text,
        id: resolveFlag(text, flags)?.id ?? null,
        from
      });
      break;
    }
    const equals = text.startsWith("--") ? text.indexOf("=") : -1;
    const flag = equals === -1 ? text : text.slice(0, equals);
    const isPair = flag === PRINT_EVAL;
    if (isPair)
      found.push({ flag, id: resolveFlag("--print", flags)?.id ?? null, from });
    const known = resolveFlag(isPair ? "--eval" : flag, flags);
    const option = {
      flag,
      id: known?.id ?? null,
      ...known?.negated && { negated: true }
    };
    const next2 = words[at];
    if (equals !== -1) option.value = text.slice(equals + 1);
    else if (known?.value === "unknown" && next2 && !isOption(next2.text))
      unsure = next2.text;
    else if (known?.value === true) {
      option.value = next2 && !isOption(next2.text) ? next2.text : null;
      if (option.value !== null) at++;
    }
    found.push({ ...option, from });
  }
  return { options: found, rest: words.slice(at), unsure };
}
function readInspected(words, flags) {
  const own = /^--port=\d+$/.test(words[0]?.text ?? "") ? words.slice(1) : words;
  const { options, rest, unsure } = readOptions2(own, flags, "command");
  const [entry, ...after] = rest.map(({ text }) => text);
  const hasEntrylessFlag = options.some(
    ({ flag }) => ["-p", "-h", "--help", "--probe"].includes(flag)
  );
  if (entry === void 0 || hasEntrylessFlag || /^[^:]+:\d+$/.test(words[0].text))
    return {
      options: [],
      target: { mode: INSPECT },
      arguments: words.map(({ text }) => text)
    };
  return {
    options,
    unsure,
    target: { mode: INSPECT, entry },
    arguments: after
  };
}
function readNodeCommand(words, flags, fed) {
  const { options, rest, unsure } = readOptions2(words, flags, "command");
  const read2 = { options, unsure };
  const ids = new Set(
    options.filter(({ negated }) => !negated).map(({ flag, id }) => id ?? `cli:${flag}`)
  );
  const has = (spelling) => ids.has(`cli:${spelling}`);
  const findMode = (modes) => modes.find(([, spellings]) => spellings.some(has))?.[0];
  const texts = rest.map(({ text }) => text);
  const strongest = findMode(MODES_OVER_INSPECT);
  if (!strongest && texts[0] === INSPECT) {
    const inspected = readInspected(rest.slice(1), flags);
    return { ...inspected, options: [...options, ...inspected.options] };
  }
  const mode = strongest ?? findMode(MODES);
  if (mode) return { ...read2, target: { mode }, arguments: texts };
  const [entry, ...after] = texts;
  const idle = has("--interactive") ? "repl" : null;
  if (entry === void 0)
    return {
      ...read2,
      target: { mode: idle ?? (fed ? "stdin" : "repl") },
      arguments: []
    };
  if (entry === "-")
    return { ...read2, target: { mode: idle ?? "stdin" }, arguments: after };
  return { ...read2, target: { entry }, arguments: after };
}
function splitNodeOptions(pieces) {
  const words = [];
  let quoted = false;
  let open2 = false;
  const add2 = (text, unknown) => {
    if (!open2) words.push({ text: "", unknown: false });
    open2 = true;
    const word = words.at(-1);
    word.text += text;
    word.unknown ||= unknown;
  };
  const symbols = pieces.flatMap(
    ({ text, unknown }) => unknown ? [{ text, unknown }] : Array.from(text, (char) => ({ text: char }))
  );
  for (let at = 0; at < symbols.length; at++) {
    const { text, unknown = false } = symbols[at];
    if (unknown) add2(text, true);
    else if (text === "\\" && quoted) {
      if (++at === symbols.length)
        return { error: "NODE_OPTIONS ends in an escape" };
      add2(symbols[at].text, symbols[at].unknown ?? false);
    } else if (text === " " && !quoted) open2 = false;
    else if (text === '"') quoted = !quoted;
    else add2(text, false);
  }
  if (quoted) return { error: "NODE_OPTIONS has a quote that does not end" };
  return { words };
}
function readNodeOptions(pieces, flags) {
  const { words, error } = splitNodeOptions(pieces);
  if (!words) return { options: [], unknown: [], error };
  const options = [];
  const unknown = [];
  let rest = words;
  let isBehind = false;
  while (rest.length > 0) {
    const [first2] = rest;
    if (first2.unknown || isBehind && !isOption(first2.text)) {
      unknown.push(first2.text);
      rest = rest.slice(1);
      isBehind = true;
      continue;
    }
    const next2 = rest.findIndex((word) => word.unknown);
    const known = next2 === -1 ? rest : rest.slice(0, next2);
    const read2 = readOptions2(known, flags, "NODE_OPTIONS");
    options.push(...read2.options);
    if (read2.rest.length > 0)
      return {
        options,
        unknown,
        error: `NODE_OPTIONS holds ${read2.rest[0].text}, which is no option`
      };
    rest = next2 === -1 ? [] : rest.slice(next2);
  }
  return { options, unknown };
}

// bundle:sh-wasm.mjs
import { readFileSync } from "node:fs";

// ../../../../node_modules/sh-syntax/main.wasm
var main_default = "./main.wasm";

// bundle:sh-wasm.mjs
var wasm = () => readFileSync(new URL(main_default, import.meta.url));

// scripts/src/starts/tree.mjs
var import_yaml = __toESM(require_dist(), 1);
var UnreadableText = class extends Error {
  constructor(message, line, options) {
    super(message, options);
    this.line = line;
  }
};
var isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var refuser = ({ unread: unread3 }, { file, form: form3, tree }) => (path, reason, name) => unread3({
  file,
  form: form3,
  ...name !== void 0 && { name },
  line: tree.line(path),
  ...path.length > 0 && { command: tree.source(path) },
  reason
});
var Tree = class _Tree {
  #document;
  #lines = new import_yaml.LineCounter();
  #text;
  constructor(text) {
    this.#text = text;
    this.#document = (0, import_yaml.parseDocument)(text, {
      lineCounter: this.#lines,
      merge: true,
      uniqueKeys: false
    });
  }
  static json(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      throw new UnreadableText(`not JSON: ${error.message}`, 1, {
        cause: error
      });
    }
    return { data, tree: new _Tree(text) };
  }
  static yaml(text) {
    try {
      const tree = new _Tree(text);
      const [error] = tree.#document.errors;
      if (error) throw error;
      return { data: tree.#document.toJS(), tree };
    } catch (cause) {
      throw new UnreadableText(
        `not YAML: ${cause.message.split("\n")[0]}`,
        cause.linePos?.[0].line ?? 1,
        { cause }
      );
    }
  }
  #resolve(node) {
    return (0, import_yaml.isAlias)(node) ? node.resolve(this.#document) : node;
  }
  // The pair of a key in a map: its own, or the one that a merge key (`<<: *base`) brings in.
  #pair(map, key) {
    const keyed = map.items.filter((item) => (0, import_yaml.isScalar)(item.key));
    const own = keyed.findLast(
      (item) => String(item.key.value) === String(key)
    );
    if (own) return own;
    return keyed.filter((item) => item.key.source === "<<").map((item) => this.#resolve(item.value)).flatMap((merged) => (0, import_yaml.isSeq)(merged) ? merged.items : [merged]).map((item) => this.#resolve(item)).filter((item) => (0, import_yaml.isMap)(item)).map((item) => this.#pair(item, key)).find((pair) => pair !== void 0);
  }
  // The node at a path of keys and indexes, and the line it starts on: the line of its key in a
  // map.
  #find(path) {
    let node = this.#document.contents;
    let line = 1;
    for (const key of path) {
      const parent = this.#resolve(node);
      if ((0, import_yaml.isMap)(parent)) {
        const pair = this.#pair(parent, key);
        if (!pair) return { node: null, line };
        line = this.#startLine(pair.key) ?? line;
        node = pair.value;
      } else if ((0, import_yaml.isSeq)(parent)) {
        node = parent.items[key];
        line = this.#startLine(node) ?? line;
      } else return { node: null, line };
    }
    return { node, line };
  }
  #startLine(node) {
    const start = node?.range?.[0];
    return start === void 0 ? void 0 : this.#lines.linePos(start).line;
  }
  line(path) {
    return this.#find(path).line;
  }
  // The line of each line of a string: a literal block (`|`) keeps the lines of the file, below
  // its header. Any other string is on the line it starts on.
  mapLines(path) {
    const { node, line } = this.#find(path);
    if ((0, import_yaml.isScalar)(node) && node.type === import_yaml.Scalar.BLOCK_LITERAL) {
      const header = this.#startLine(node) ?? line;
      return (index) => header + 1 + index;
    }
    return () => line;
  }
  // The value as the file writes it.
  source(path) {
    const { node } = this.#find(path);
    const range = node?.range;
    return range ? this.#text.slice(range[0], range[1]).trimEnd() : "";
  }
};

// scripts/src/starts/commands.mjs
var START = {
  variables: /* @__PURE__ */ new Map([
    ["BASH_ENV", { kind: "unset" }],
    ["ENV", { kind: "unset" }]
  ]),
  rest: "unknown"
};
var SHELL_OWN = /^(?:PWD|OLDPWD|SHLVL|_|BASH_FUNC_.*)$/;
var EXPRESSION = /\$\{\{(?:'[^']*'|[^'])*?\}\}/g;
var hasExpression = (text) => text.search(EXPRESSION) !== -1;
var { WebAssembly: WebAssembly2 } = (
  /** @type {{ WebAssembly: { compile(bytes: Uint8Array): Promise<ConstructorParameters<typeof ShellParser>[0]> } }} */
  /** @type {unknown} */
  globalThis
);
var quote2 = (word) => `'${word.replaceAll("'", String.raw`'\''`)}'`;
var isPipe = (cmd) => cmd.op === BinCmdOperator.Pipe || cmd.op === BinCmdOperator.PipeAll;
var count = (text, char) => text.split(char).length - 1;
var NEWLINE = "\n".charCodeAt(0);
function listLineStarts(bytes) {
  const starts2 = [0];
  let at = bytes.indexOf(NEWLINE);
  while (at !== -1) {
    starts2.push(at + 1);
    at = bytes.indexOf(NEWLINE, at + 1);
  }
  return starts2;
}
function nthUnderscore(text, nth2) {
  let at = text.indexOf("_");
  for (let seen = 0; seen < nth2; seen++) at = text.indexOf("_", at + 1);
  return at;
}
var ShellText = class {
  #bytes;
  #written;
  #starts;
  #lineOf;
  #expressions;
  #isGiven;
  // `written` is the file's text and `text` the same text with only blanks changed (a
  // Dockerfile's comment lines). `isGiven` says whether the file's text gives a word's value.
  constructor({
    written,
    text = written,
    variant,
    lineOf,
    expressions = false,
    isGiven = () => true
  }) {
    this.variant = variant;
    this.#written = Buffer.from(written);
    this.#starts = listLineStarts(this.#written);
    this.#lineOf = lineOf;
    this.#isGiven = isGiven;
    this.#expressions = expressions ? [...text.matchAll(EXPRESSION)].map((match) => ({
      start: Buffer.byteLength(text.slice(0, match.index)),
      length: Buffer.byteLength(match[0]),
      source: match[0]
    })) : [];
    this.text = expressions ? text.replace(
      EXPRESSION,
      (source) => "_".repeat(Buffer.byteLength(source))
    ) : text;
    this.#bytes = Buffer.from(this.text);
  }
  // The place in this text of a nested script's text, from the command that runs it on; null
  // when quotes or expansions make the script differ from its spelling here.
  locate(script, base, from) {
    for (const start of [Math.max(base, from), base]) {
      const at = this.#bytes.indexOf(script.text, start);
      if (at !== -1) return at;
    }
    return null;
  }
  line(offset) {
    let [first2, last] = [0, this.#starts.length - 1];
    while (first2 < last) {
      const middle = Math.ceil((first2 + last) / 2);
      if (this.#starts[middle] <= offset) first2 = middle;
      else last = middle - 1;
    }
    return this.#lineOf(first2);
  }
  command(script, base, stmt) {
    const [bytes, at] = base === null ? [Buffer.from(script.text), 0] : [this.#written, base];
    return bytes.subarray(at + stmt.start, at + stmt.end).toString().replace(/\s*;$/, "");
  }
  // The line that does not parse: the file's own, or that of the command whose script it is.
  broken(error, last) {
    if (error.text !== this.text)
      return { line: this.line(last), command: error.text };
    const at = error.line - 1;
    return {
      line: this.#lineOf(at),
      command: (this.#written.toString().split("\n")[at] ?? "").trim()
    };
  }
  holdsExpression(value) {
    return this.#expressions.some(
      ({ length }) => value.includes("_".repeat(length))
    );
  }
  // Whether the file's text gives a value that the walk knows.
  gives(value) {
    return !this.holdsExpression(value) && this.#isGiven(value);
  }
  word(word, base) {
    const value = word.kind === "known" ? word.value : word.text;
    if (!this.holdsExpression(value))
      return {
        text: value,
        unknown: word.kind === "unknown" || !this.#isGiven(value)
      };
    if (base === null) return { text: word.text, unknown: true };
    const start = base + word.node.start;
    const end = base + word.node.end;
    let { text } = word;
    for (const expression of this.#expressions.toReversed()) {
      if (expression.start < start || expression.start >= end) continue;
      const before = this.#bytes.subarray(start, expression.start).toString();
      const at = nthUnderscore(text, count(before, "_"));
      text = text.slice(0, at) + expression.source + text.slice(at + expression.length);
    }
    return { text, unknown: true };
  }
};
var ArgvText = class {
  variant = "posix";
  #written;
  #line;
  #isGiven;
  constructor({ words, written, line, isGiven }) {
    this.#written = written;
    this.#line = line;
    this.#isGiven = isGiven;
    this.text = words.map(quote2).join(" ");
  }
  locate() {
    return null;
  }
  line() {
    return this.#line;
  }
  command(script, base, stmt) {
    return base === 0 ? this.#written : Buffer.from(script.text).subarray(stmt.start, stmt.end).toString();
  }
  broken(error) {
    return { line: this.#line, command: error.text };
  }
  holdsExpression() {
    return false;
  }
  gives(value) {
    return this.#isGiven(value);
  }
  word(word) {
    return word.kind === "known" ? { text: word.value, unknown: !this.gives(word.value) } : { text: word.text, unknown: true };
  }
};
var shellText = (options) => new ShellText(options);
var argvText = (options) => new ArgvText(options);
var UNWALKED = {
  depth: "is nested deeper than the walk reads",
  "unknown-text": "is not in the text",
  "unknown-option": "comes after an option or a word that the walk does not read",
  "npm-environment": "is an option of npm that the walk does not read",
  "unread-shell": "is in a shell language that no parser here reads"
};
var CommandReader = class _CommandReader {
  #parser;
  #repo;
  #flags;
  #variables;
  constructor(parser, { repo, flags, variables }) {
    this.#parser = parser;
    this.#repo = repo;
    this.#flags = flags;
    this.#variables = variables;
  }
  static async load(options) {
    return new _CommandReader(
      new ShellParser(await WebAssembly2.compile(wasm())),
      options
    );
  }
  // The parser and the walk call themselves for each level of a text and each command of a chain
  // (zukhruf #11783), so one that is long enough ends their stack.
  async *#walk(text, variant, cwd) {
    try {
      yield* this.#parser.parse(text, variant).walk({ cwd, environment: START });
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      throw new UnreadableText(
        `too long or too deep for the walk of the shell text: ${error.message}`,
        1,
        { cause: error }
      );
    }
  }
  // The base name of the first program of a shell text, such as the `shell:` of a workflow step
  // or the interpreter of a shebang; null when the text names none.
  async readProgram(text) {
    try {
      for await (const item of this.#walk(text, "posix", null))
        if (item.kind === "program") return item.name;
    } catch (error) {
      if (!(error instanceof ShellSyntaxError)) throw error;
    }
    return null;
  }
  // The words of a string that no shell runs, split as a shell splits them (Compose reads its
  // strings with go-shellwords); null when the string is more than words.
  async splitWords(text) {
    for await (const item of this.#walk(text, "posix", null)) {
      if (item.kind !== "script") continue;
      const [stmt, ...more] = item.stmts;
      if (!stmt) return [];
      return more.length === 0 && stmt.cmd?.type === "CallExpr" && stmt.cmd.assigns.length === 0 && stmt.redirs.length === 0 && !stmt.background && !stmt.negated ? stmt.cmd.args.map((node) => item.word(node).text) : null;
    }
    return [];
  }
  /**
   * The rows of one start. `common` is what every row of it has (`file`, `form`, `name`), `env`
   * and `envFiles` what its file sets around the command, `cwd` the absolute folder it starts in
   * (null when not known), and `script` the file that the kernel passes to a shebang's program.
   */
  async rows(source, { common, env = [], envFiles = [], cwd = null, script }) {
    const rows = [];
    const seen = /* @__PURE__ */ new Set();
    const bases = /* @__PURE__ */ new Map();
    const scripts = /* @__PURE__ */ new Map();
    const numbers = /* @__PURE__ */ new Map();
    let last = 0;
    const add2 = (statement2, words, row) => {
      const key = JSON.stringify([statement2, words]);
      if (seen.has(key)) return;
      seen.add(key);
      rows.push(row);
    };
    const unread3 = (statement2, { command: command3, line, reason }) => add2(statement2, reason, {
      ...common,
      line,
      command: command3,
      kind: "unread",
      reason
    });
    try {
      for await (const item of this.#walk(source.text, source.variant, cwd)) {
        if (item.kind === "script") {
          const holder = "in" in item.source ? item.source.in : null;
          const parent = holder ? bases.get(holder) ?? null : 0;
          const runner2 = holder && scripts.get(holder);
          const key = JSON.stringify([
            item.source.kind,
            item.text,
            runner2?.number,
            runner2?.last
          ]);
          if (!numbers.has(key)) numbers.set(key, numbers.size);
          scripts.set(item, { number: numbers.get(key), last: null });
          bases.set(
            item,
            item.source.kind === "line" || parent === null ? parent : source.locate(item, parent, last)
          );
          continue;
        }
        const command3 = item.kind === "unwalked" ? item.by : item;
        const held = scripts.get(command3.script);
        held.last = command3.stmt.start;
        const statement2 = [held.number, command3.stmt.start];
        const base = bases.get(command3.script) ?? null;
        if (base !== null) last = base + command3.stmt.start;
        const line = source.line(
          base === null ? last : base + command3.program.node.start
        );
        const spelled = source.command(command3.script, base, command3.stmt);
        if (item.kind === "unwalked") {
          if (item.reason === "npm-environment" && command3.wrappers.length > 0)
            continue;
          unread3(statement2, {
            command: spelled,
            line,
            reason: `what ${command3.name} runs ${UNWALKED[item.reason]} (${item.reason})`
          });
          continue;
        }
        const program2 = source.word(command3.program, base);
        if (program2.unknown) {
          unread3(statement2, {
            command: spelled,
            line,
            reason: "the program is a word whose value the text does not give"
          });
          continue;
        }
        const words = command3.args.map((word) => source.word(word, base));
        if (script !== void 0) words.push({ text: script, unknown: false });
        const wrappers = command3.wrappers.map((wrapper) => ({
          name: wrapper.name,
          words: wrapper.words.map((word) => source.word(word, base))
        }));
        const spoken = [program2, wrappers, words];
        const start = {
          ...common,
          line,
          command: spelled,
          cwd: this.#folder(command3.place),
          wrappers: wrappers.map((wrapper) => ({
            name: wrapper.name,
            words: wrapper.words.map(({ text }) => text)
          })),
          env: this.#environment(command3, env, source),
          envFiles: command3.place.kind === "local" ? envFiles : [],
          unknown: [
            ...new Set(
              [...wrappers.flatMap((wrapper) => wrapper.words), ...words].filter(({ unknown }) => unknown).map(({ text }) => text)
            )
          ]
        };
        if (command3.name !== "node") {
          add2(statement2, spoken, {
            ...start,
            kind: "program",
            program: program2.text,
            arguments: words.map(({ text }) => text)
          });
          continue;
        }
        const node = readNodeCommand(words, this.#flags, isFed2(command3));
        const inherited = this.#nodeOptions(start.env, command3, source);
        add2(statement2, spoken, {
          ...start,
          kind: "node",
          flags: [...inherited.options, ...node.options],
          ...node.target,
          arguments: node.arguments,
          unknown: [
            .../* @__PURE__ */ new Set([
              ...start.unknown,
              ...node.unsure === void 0 ? [] : [node.unsure],
              ...inherited.unknown
            ])
          ]
        });
        if (inherited.error)
          unread3(statement2, {
            command: spelled,
            line,
            reason: inherited.error
          });
      }
    } catch (error) {
      if (error instanceof ShellSyntaxError)
        rows.push({
          ...common,
          ...source.broken(error, last),
          kind: "unread",
          reason: `not in the language of the shell: ${error.reason} (${error.variant})`
        });
      else if (error instanceof UnreadableText)
        rows.push({
          ...common,
          line: source.line(last),
          kind: "unread",
          reason: error.message
        });
      else throw error;
    }
    return rows;
  }
  // The folder relative to the repository, or absolute outside it.
  #folder(place) {
    if (place.kind !== "local" || place.cwd === null) return null;
    const path = relative(this.#repo, place.cwd);
    if (path === "") return ".";
    return path.startsWith("..") || isAbsolute3(path) ? place.cwd : path;
  }
  // The environment that the file sets around the command, under the one the command sets.
  #environment(command3, outer, source) {
    const entries = /* @__PURE__ */ new Map();
    const { place } = command3;
    if (place.kind === "remote")
      for (const { name, value } of command3.assignments)
        entries.set(name, {
          value: value.kind === "known" && source.gives(value.value) ? value.value : null,
          from: "command"
        });
    else {
      if (place.environment.rest === "unknown")
        for (const { name, value, from } of outer)
          entries.set(name, { value, from });
      for (const [name, held] of place.environment.variables) {
        if (SHELL_OWN.test(name) || held === START.variables.get(name))
          continue;
        entries.delete(name);
        if (held.kind !== "unset")
          entries.set(name, {
            value: held.kind === "set" && source.gives(held.value) ? held.value : null,
            from: "command"
          });
      }
    }
    return [...entries].map(([name, { value, from }]) => ({
      name,
      value,
      from,
      node: this.#variables.has(name)
    }));
  }
  // The flags of NODE_OPTIONS. A value that the text gives in part is read from its word; where the
  // command has no such word (`export`, the env of a step), the variable itself is unknown.
  #nodeOptions(env, command3, source) {
    const variable = env.find(({ name }) => name === "NODE_OPTIONS");
    if (!variable) return { options: [], unknown: [] };
    let pieces = null;
    if (variable.value !== null)
      pieces = [{ text: variable.value, unknown: false }];
    else if (variable.from === "command")
      pieces = splitAssigned(command3, source);
    return pieces ? readNodeOptions(pieces, this.#flags) : { options: [], unknown: ["NODE_OPTIONS"] };
  }
};
var ASSIGNS_NODE_OPTIONS = "NODE_OPTIONS=";
var NODE_OPTIONS_SYNTAX = /([ "\\])/;
function splitAssigned(command3, source) {
  const wrapped = command3.wrappers.flatMap((wrapper) => wrapper.words).findLast(({ text }) => text.startsWith(ASSIGNS_NODE_OPTIONS));
  const word = wrapped ?? command3.assignments.findLast(({ name }) => name === "NODE_OPTIONS")?.value;
  if (!word || source.holdsExpression(word.text)) return null;
  const bytes = Buffer.from(command3.script.text);
  const pieces = word.node.parts.flatMap(
    (part) => part.type === "DblQuoted" ? part.parts.map((inner) => ({
      shell: { ...part, parts: [inner] },
      spelled: inner
    })) : [{ shell: part, spelled: part }]
  ).flatMap(({ shell, spelled }) => {
    const read2 = command3.script.word({ ...word.node, parts: [shell] });
    return read2.kind === "known" ? read2.value.split(NODE_OPTIONS_SYNTAX).map((text) => ({ text, unknown: !source.gives(text) })) : [
      {
        text: bytes.subarray(spelled.start, spelled.end).toString(),
        unknown: true
      }
    ];
  });
  if (!wrapped) return pieces;
  const [first2, ...rest] = pieces;
  return [
    { ...first2, text: first2.text.slice(ASSIGNS_NODE_OPTIONS.length) },
    ...rest
  ];
}
var isFed2 = (command3) => command3.stdin !== null || command3.redirects.some(({ op }) => op === "<") || command3.path.some(
  (frame) => frame.kind === "binary" && frame.side === "y" && isPipe(frame.cmd)
);

// scripts/src/starts/claude.mjs
var HOOK = "claude-hook";
var SETTING = "claude-setting";
var PROGRAMLESS = /* @__PURE__ */ new Set(["prompt", "agent", "http", "mcp_tool"]);
var COMMAND_OBJECTS = ["statusLine", "fileSuggestion"];
var COMMAND_TEXTS = [
  "apiKeyHelper",
  "awsAuthRefresh",
  "awsCredentialExport",
  "gcpAuthRefresh",
  "otelHeadersHelper"
];
var FILLED_IN_SETTINGS = ["${CLAUDE_PROJECT_DIR}"];
var FILLED_IN_PLUGIN = [...FILLED_IN_SETTINGS, "${CLAUDE_PLUGIN_ROOT}"];
var keyPath = (object, at, key) => object[key] === void 0 ? at : [...at, key];
var shellRows = (context, { file, form: form3, tree }, { command: command3, at, name }) => context.reader.rows(
  shellText({
    written: command3,
    variant: "posix",
    lineOf: tree.mapLines(at)
  }),
  { common: { file, form: form3, name } }
);
async function hookRows(context, place, { hook, at, name }) {
  const { file, form: form3, tree, filled } = place;
  const refuse = (path2, reason) => [
    refuser(context, place)(path2, reason, name)
  ];
  if (!isRecord(hook)) return refuse(at, "the hook is not an object");
  if (PROGRAMLESS.has(hook.type)) return [];
  if (hook.type !== "command")
    return refuse(at, "the `type` of the hook is not known here");
  const { command: command3, args, shell } = hook;
  const path = keyPath(hook, at, "command");
  if (typeof command3 !== "string")
    return refuse(path, "the command is not a string");
  if (args === void 0) {
    if (shell !== void 0 && typeof shell !== "string")
      return refuse([...at, "shell"], "`shell` is not a string");
    if (shell !== void 0 && shell !== "bash")
      return refuse(path, `the shell is ${shell}, not bash`);
    return shellRows(context, place, { command: command3, at: path, name });
  }
  const argsPath = [...at, "args"];
  if (!Array.isArray(args) || !args.every((word) => typeof word === "string"))
    return refuse(argsPath, "`args` is not a list of strings");
  return context.reader.rows(
    argvText({
      words: [command3, ...args],
      written: `${command3}
${tree.source(argsPath)}`,
      line: tree.line(path),
      isGiven: (text) => !filled.some((variable) => text.includes(variable))
    }),
    { common: { file, form: form3, name } }
  );
}
async function eventRows(context, place, hooks, at) {
  const rows = [];
  const refusal = refuser(context, place);
  const refuse = (path, reason, name) => rows.push(refusal(path, reason, name));
  if (!isRecord(hooks)) {
    refuse(at, "`hooks` is not an object");
    return rows;
  }
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) {
      refuse([...at, event], "the value of the event is not a list", event);
      continue;
    }
    for (const [index, group] of groups.entries()) {
      const path = [...at, event, index];
      if (!isRecord(group)) {
        refuse(path, "the item of the event is not an object", event);
        continue;
      }
      const { matcher } = group;
      const hasMatcher = typeof matcher === "string" && matcher !== "";
      const name = hasMatcher ? `${event}:${matcher}` : event;
      if (matcher !== void 0 && typeof matcher !== "string")
        refuse([...path, "matcher"], "`matcher` is not a string", name);
      if (!Array.isArray(group.hooks)) {
        refuse(keyPath(group, path, "hooks"), "`hooks` is not a list", name);
        continue;
      }
      for (const [order, hook] of group.hooks.entries())
        rows.push(
          ...await hookRows(context, place, {
            hook,
            at: [...path, "hooks", order],
            name
          })
        );
    }
  }
  return rows;
}
var fileReader = ({ form: form3, filled }, read2) => async (context, file, text) => {
  const { data, tree } = Tree.json(text);
  const place = { file, form: form3, tree, filled };
  return isRecord(data) ? read2(context, place, data) : [refuser(context, place)([], "the file is not an object")];
};
var settingsRows = fileReader(
  { form: SETTING, filled: FILLED_IN_SETTINGS },
  async (context, place, data) => {
    const rows = [];
    const refusal = refuser(context, place);
    for (const name of [...COMMAND_OBJECTS, ...COMMAND_TEXTS]) {
      const setting = data[name];
      if (setting === void 0) continue;
      const isObject = COMMAND_OBJECTS.includes(name);
      if (isObject && !isRecord(setting)) {
        rows.push(refusal([name], `\`${name}\` is not an object`, name));
        continue;
      }
      const command3 = isObject ? setting.command : setting;
      const at = isObject ? keyPath(setting, [name], "command") : [name];
      if (typeof command3 === "string")
        rows.push(...await shellRows(context, place, { command: command3, at, name }));
      else rows.push(refusal(at, "the command is not a string", name));
    }
    if (data.hooks !== void 0)
      rows.push(
        ...await eventRows(context, { ...place, form: HOOK }, data.hooks, [
          "hooks"
        ])
      );
    return rows;
  }
);
var hooksFileRows = fileReader(
  { form: HOOK, filled: FILLED_IN_PLUGIN },
  async (context, place, { hooks }) => hooks === void 0 ? [] : eventRows(context, place, hooks, ["hooks"])
);
var pluginRows = fileReader(
  { form: HOOK, filled: FILLED_IN_PLUGIN },
  async (context, place, { hooks }) => {
    if (hooks === void 0) return [];
    const items = Array.isArray(hooks) ? hooks.map((item, index) => ({ item, at: ["hooks", index] })) : [{ item: hooks, at: ["hooks"] }];
    const rows = [];
    for (const { item, at } of items)
      if (typeof item !== "string")
        rows.push(...await eventRows(context, place, item, at));
    return rows;
  }
);

// scripts/src/starts/compose.mjs
var form = "compose";
var VARIABLE = /\$(?:\{\w*|[a-z_]\w*)/gi;
var INTERPOLATION = new RegExp(`\\$\\$|${VARIABLE.source}`, "gi");
function interpolate(text) {
  const filled = [];
  const value = text.replace(INTERPOLATION, (match) => {
    if (match === "$$") return "$";
    filled.push(match);
    return match;
  });
  return { text: value, filled };
}
var isScalarValue = (value) => ["string", "number", "boolean"].includes(typeof value);
async function composeRows(context, file, text) {
  const { reader } = context;
  const { data, tree } = Tree.yaml(text);
  const rows = [];
  const refusal = refuser(context, { file, form, tree });
  const refuse = (path, reason, name) => rows.push(refusal(path, reason, name));
  if (!isRecord(data)) {
    refuse([], "the file is not a map");
    return rows;
  }
  const { services } = data;
  if (services === void 0 || services === null) return rows;
  if (!isRecord(services)) {
    refuse(["services"], "`services` is not a map");
    return rows;
  }
  for (const [name, service] of Object.entries(services)) {
    const at = ["services", name];
    if (service === null) continue;
    if (!isRecord(service)) {
      refuse(at, "the service is not a map", name);
      continue;
    }
    const parts = [];
    let readable = true;
    for (const key of ["entrypoint", "command"]) {
      const value = service[key];
      const path = [...at, key];
      if (value === void 0 || value === null) continue;
      let words2 = null;
      let reason = `\`${key}\` is not a string or a list of strings`;
      if (typeof value === "string") {
        reason = `\`${key}\` is more than words, and Compose runs no shell`;
        try {
          words2 = await reader.splitWords(value);
        } catch (error) {
          if (error instanceof UnreadableText) reason = error.message;
          else if (!(error instanceof ShellSyntaxError)) throw error;
        }
      } else if (Array.isArray(value) && value.every(isScalarValue))
        words2 = value.map(String);
      if (words2 === null) {
        refuse(path, reason, name);
        readable = false;
      } else if (words2.length > 0)
        parts.push({
          words: words2.map(interpolate),
          line: tree.line(path),
          written: typeof value === "string" ? value.trim() : tree.source(path)
        });
    }
    if (!readable || parts.length === 0) continue;
    const words = parts.flatMap((part) => part.words);
    const filled = new Set(words.flatMap((word) => word.filled));
    const source = argvText({
      words: words.map((word) => word.text),
      line: parts[0].line,
      written: parts.map(({ written }) => written).join("\n"),
      // An escaped `$$NAME` beside a `$NAME` of the same command counts as filled in too.
      isGiven: (text2) => !(text2.match(VARIABLE) ?? []).some((name2) => filled.has(name2))
    });
    rows.push(
      ...await reader.rows(source, {
        common: { file, form, name },
        env: readEnvironment(
          service.environment,
          (path, reason) => refuse([...at, "environment", ...path], reason, name)
        ),
        envFiles: readEnvFiles(
          service.env_file,
          () => refuse([...at, "env_file"], "`env_file` names no file", name)
        )
      })
    );
  }
  return rows;
}
function readEnvironment(environment, refuse) {
  if (environment === void 0 || environment === null) return [];
  const entry = (name, value) => {
    if (value === null || value === void 0)
      return [{ name, value: null, from: "service" }];
    const { text, filled } = interpolate(String(value));
    return [{ name, value: filled.length > 0 ? null : text, from: "service" }];
  };
  if (Array.isArray(environment))
    return environment.flatMap((item, index) => {
      if (typeof item !== "string") {
        refuse([index], "the variable is not a string");
        return [];
      }
      const equals = item.indexOf("=");
      return equals === -1 ? entry(item, null) : entry(item.slice(0, equals), item.slice(equals + 1));
    });
  if (!isRecord(environment)) {
    refuse([], "`environment` is not a map or a list");
    return [];
  }
  return Object.entries(environment).flatMap(([name, value]) => {
    if (value === null || isScalarValue(value)) return entry(name, value);
    refuse([name], "the value of the variable is not a string");
    return [];
  });
}
function readEnvFiles(envFile, refuse) {
  if (envFile === void 0 || envFile === null) return [];
  return [envFile].flat().flatMap((item) => {
    const path = isRecord(item) ? item.path : item;
    if (typeof path === "string") return [path];
    refuse();
    return [];
  });
}

// scripts/src/starts/dockerfile.mjs
var import_dockerfile_ast = __toESM(require_main(), 1);
import { basename as basename2 } from "node:path";

// scripts/src/starts/shell-files.mjs
import { basename } from "node:path";
var VARIANTS = /* @__PURE__ */ new Map([
  ["sh", "posix"],
  ["dash", "posix"],
  ["ash", "posix"],
  ["bash", "bash"],
  ["zsh", "zsh"]
]);
var findVariant = (shell) => VARIANTS.get(shell);
var refuseShell = (shell) => shell === null ? "the shebang names no program" : `the shell is ${shell}, which no parser here reads`;
var isShebang = (start) => start.startsWith("#!") && !start.startsWith("#![");
async function scriptFileRows(context, file, text) {
  const { reader, unread: unread3 } = context;
  const rows = [];
  let shell = "bash";
  if (isShebang(text)) {
    const [first2] = text.split(/\r?\n/, 1);
    shell = await reader.readProgram(first2.slice(2));
    const starts2 = await reader.rows(
      shellText({
        written: first2.slice(2).trim(),
        variant: "posix",
        lineOf: () => 1
      }),
      { common: { file, form: "shebang" }, script: file }
    );
    rows.push(...starts2.map((row) => ({ ...row, command: first2 })));
  }
  const isShellScript = file.endsWith(".sh") || isShebang(text) && (shell === "sh" || shell === "bash");
  if (!isShellScript) return rows;
  const common = { file, form: "shell-script", name: basename(file) };
  const variant = findVariant(shell);
  if (variant)
    rows.push(
      ...await reader.rows(
        shellText({ written: text, variant, lineOf: (index) => index + 1 }),
        { common }
      )
    );
  else
    rows.push(
      unread3({
        ...common,
        line: 1,
        reason: refuseShell(shell)
      })
    );
  return rows;
}

// scripts/src/starts/dockerfile.mjs
var Positions = class {
  #text;
  #starts = [0];
  constructor(text) {
    this.#text = text;
    for (const { index } of text.matchAll(/\n/g)) this.#starts.push(index + 1);
  }
  slice({ start, end }) {
    return this.#text.slice(this.#offset(start), this.#offset(end));
  }
  #offset({ line, character }) {
    return this.#starts[line] + character;
  }
};
var compare = (a, b) => a.line - b.line || a.character - b.character;
var isWithin = (inner, outer) => compare(inner.start, outer.start) >= 0 && compare(inner.end, outer.end) <= 0;
function continued(text, escape, commentLines) {
  const joined2 = text.replace(
    new RegExp(`${RegExp.escape(escape)}([ \\t]*)(\\r?)\\n`, "g"),
    (_match, blanks, carriage) => `${blanks}${carriage && " "}\\
`
  );
  return joined2.split("\n").map(
    (line, index, lines) => index > 0 && index < lines.length - 1 && (line.trim() === "" || commentLines.has(index)) ? `${" ".repeat(Buffer.byteLength(line))} ` : line + (index < lines.length - 1 ? "\n" : "")
  ).join("");
}
var startStage = (name, base) => ({
  name,
  env: new Map(base?.env),
  shell: base?.shell ?? ["/bin/sh", "-c"],
  /** @type {Startup | null} */
  entrypoint: base?.entrypoint ?? null,
  /** @type {Startup | null} */
  command: base?.command ?? null,
  // The CMD that the stage has from the one it is made from.
  /** @type {Startup | null} */
  inherited: base?.command ?? null,
  // The CMD of the HEALTHCHECK.
  /** @type {import('dockerfile-ast').Instruction | null} */
  healthcheck: null,
  // The instructions behind ONBUILD, which run in the build of an image that is made from this one.
  /** @type {import('dockerfile-ast').Instruction[]} */
  triggers: []
});
async function dockerfileRows(context, file, text) {
  const { reader, unread: unread3 } = context;
  const dockerfile = import_dockerfile_ast.DockerfileParser.parse(text);
  const positions = new Positions(text);
  const escape = dockerfile.getEscapeCharacter();
  const comments = dockerfile.getComments().map((comment) => comment.getRange());
  const rows = [];
  function shellInput(range) {
    const commentLines = new Set(
      comments.filter((comment) => isWithin(comment, range)).map((comment) => comment.start.line - range.start.line)
    );
    return continued(positions.slice(range), escape, commentLines);
  }
  function execWords(instruction) {
    const range = instruction.getArgumentsRange();
    if (!range) return null;
    let words;
    try {
      words = JSON.parse(shellInput(range).replaceAll("\\\n", ""));
    } catch (error) {
      if (error instanceof SyntaxError) return null;
      throw error;
    }
    return Array.isArray(words) && words.every((word) => typeof word === "string") ? words : null;
  }
  const firstLine = (instruction) => instruction.getRange().start.line + 1;
  const execRows = (words, instructions, common, env) => reader.rows(
    argvText({
      words,
      written: instructions.map((instruction) => positions.slice(instruction.getRange())).join("\n"),
      line: firstLine(instructions[0]),
      // Docker fills nothing in here: `$X` reaches the program as it is.
      isGiven: () => true
    }),
    { common, env }
  );
  async function shellRows2(instruction, common, { env, shell: shellWords }) {
    const range = instruction.getArgumentsRange();
    if (!range) return [];
    let written = positions.slice(range);
    let first2 = range.start.line;
    let shell = basename2(shellWords[0]);
    const [heredoc] = instruction.getHeredocs?.() ?? [];
    let input = written;
    if (!heredoc) input = shellInput(range);
    else if (written.split("\n")[0].trim() === positions.slice(heredoc.getStartRange())) {
      const content = heredoc.getContentRange();
      if (!content) return [];
      written = positions.slice(content);
      input = written;
      first2 = content.start.line;
      if (written.startsWith("#!"))
        shell = await reader.readProgram(written.slice(2).split("\n")[0]);
    }
    const variant = findVariant(shell);
    if (!variant)
      return [
        unread3({
          ...common,
          line: firstLine(instruction),
          command: positions.slice(instruction.getRange()),
          reason: refuseShell(shell)
        })
      ];
    return reader.rows(
      shellText({
        written,
        text: input,
        variant,
        lineOf: (index) => first2 + index + 1
      }),
      { common, env: [...env.values()] }
    );
  }
  function readCheck(instruction) {
    const { start } = instruction.getSubcommand().getRange();
    const { end } = instruction.getRange();
    const [command3] = import_dockerfile_ast.DockerfileParser.parse(
      `# escape=${escape}${"\n".repeat(start.line)}${" ".repeat(start.character)}${positions.slice({ start, end })}`
    ).getInstructions();
    return command3;
  }
  async function endStage(stage2) {
    if (stage2.healthcheck)
      rows.push(
        ...await commandRows(stage2.healthcheck, stage2, {
          file,
          form: "dockerfile-healthcheck",
          name: stage2.name
        })
      );
    await joinedRows(stage2);
    if (stage2.triggers.length === 0) return;
    const child = startStage(stage2.name, stage2);
    for (const trigger of stage2.triggers) await apply(child, trigger);
    if (child.entrypoint === stage2.entrypoint && child.command === stage2.command) {
      child.entrypoint = null;
      child.command = null;
    }
    await endStage(child);
  }
  async function commandRows(instruction, stage2, common) {
    const words = execWords(instruction);
    if (words === null) return shellRows2(instruction, common, stage2);
    return words.length === 0 ? [] : execRows(words, [instruction], common, [...stage2.env.values()]);
  }
  async function joinedRows(stage2) {
    const { entrypoint, command: command3 } = stage2;
    const common = { file, form: "dockerfile", name: stage2.name };
    if (!entrypoint && !command3) return;
    const env = [...stage2.env.values()];
    const startupShellRows = ({ instruction, shell }) => shellRows2(instruction, common, { env: stage2.env, shell });
    const program2 = entrypoint && execWords(entrypoint.instruction);
    if (entrypoint && !program2) {
      rows.push(...await startupShellRows(entrypoint));
      return;
    }
    const words = command3 && execWords(command3.instruction);
    if (command3 && !words && !program2?.length) {
      rows.push(...await startupShellRows(command3));
      return;
    }
    const instructions = [entrypoint, command3].filter((startup) => startup !== null).map(({ instruction }) => instruction);
    const all = [
      ...program2 ?? [],
      ...words ?? (command3 ? [...command3.shell, command3.instruction.getArgumentsContent()] : [])
    ].filter((word) => word !== null);
    if (all.length > 0)
      rows.push(...await execRows(all, instructions, common, env));
  }
  async function apply(stage2, instruction) {
    const keyword = instruction.getKeyword();
    if (keyword === "ENV") {
      const env = (
        /** @type {import('dockerfile-ast').Env} */
        instruction
      );
      const variables = env.getVariables().map((variable) => variable.getRange());
      for (const property of env.getProperties())
        stage2.env.set(property.getName(), {
          name: property.getName(),
          value: variables.some((range) => isWithin(range, property.getRange())) ? null : property.getValue(),
          from: "dockerfile"
        });
    } else if (keyword === "SHELL") {
      const words = execWords(instruction);
      if (words?.length) stage2.shell = words;
    } else if (keyword === "ENTRYPOINT") {
      stage2.entrypoint = { instruction, shell: stage2.shell };
      if (stage2.command === stage2.inherited) stage2.command = null;
    } else if (keyword === "CMD")
      stage2.command = { instruction, shell: stage2.shell };
    else if (keyword === "RUN")
      rows.push(
        ...await commandRows(instruction, stage2, {
          file,
          form: "dockerfile-run",
          name: stage2.name
        })
      );
    else if (keyword === "HEALTHCHECK") {
      const kind = instruction.getSubcommand()?.getValue().toUpperCase();
      stage2.healthcheck = kind === "CMD" ? readCheck(instruction) : null;
      if (kind !== "CMD" && kind !== "NONE")
        rows.push(
          unread3({
            file,
            form: "dockerfile-healthcheck",
            name: stage2.name,
            line: firstLine(instruction),
            command: positions.slice(instruction.getRange()),
            reason: "the HEALTHCHECK has no CMD"
          })
        );
    } else if (keyword === "ONBUILD") {
      const trigger = (
        /** @type {import('dockerfile-ast').Onbuild} */
        instruction.getTriggerInstruction()
      );
      if (trigger) stage2.triggers.push(trigger);
    }
  }
  let stage = null;
  let stages = 0;
  const named3 = /* @__PURE__ */ new Map();
  for (const instruction of dockerfile.getInstructions()) {
    if (instruction.getKeyword() === "FROM") {
      if (stage) await endStage(stage);
      const from = (
        /** @type {import('dockerfile-ast').From} */
        instruction
      );
      const name = from.getBuildStage();
      stage = startStage(
        name ?? String(stages),
        named3.get(from.getImage()?.toLowerCase() ?? "")
      );
      if (name) named3.set(name.toLowerCase(), stage);
      stages++;
    } else if (stage) await apply(stage, instruction);
  }
  if (stage) await endStage(stage);
  else
    rows.push(
      unread3({
        file,
        form: "dockerfile",
        line: 1,
        reason: "the file has no FROM instruction"
      })
    );
  return rows;
}

// scripts/src/starts/manifests.mjs
import { dirname, join as join2, resolve as resolve3 } from "node:path";
var PROJECT_ROOT = "{projectRoot}";
var WORKSPACE_ROOT = "{workspaceRoot}";
var TOKEN = /\{(?:args(?:\.[^{}\s]+)?|projectName|projectRoot|workspaceRoot)\}/;
var SETTINGS = [
  "command",
  "commands",
  "args",
  "forwardAllArgs",
  "env",
  "envFile",
  "cwd"
];
async function scriptRows(context, file, data, tree) {
  const { reader, repo } = context;
  const form3 = "package-script";
  const refusal = refuser(context, { file, form: form3, tree });
  if (data.scripts === void 0) return [];
  if (!isRecord(data.scripts))
    return [refusal(["scripts"], "`scripts` is not an object")];
  const rows = [];
  for (const [name, script] of Object.entries(data.scripts)) {
    const path = ["scripts", name];
    if (typeof script !== "string") {
      rows.push(refusal(path, "the script is not a string", name));
      continue;
    }
    rows.push(
      ...await reader.rows(
        shellText({
          written: script,
          variant: "posix",
          lineOf: tree.mapLines(path)
        }),
        { common: { file, form: form3, name }, cwd: join2(repo, dirname(file)) }
      )
    );
  }
  return rows;
}
function resolveFolder(cwd, { repo, projectRoot }) {
  if (cwd === void 0) return repo;
  const path = cwd.replaceAll(WORKSPACE_ROOT, ".").replaceAll(PROJECT_ROOT, projectRoot ?? PROJECT_ROOT);
  return path.includes("{") ? null : resolve3(repo, path);
}
var placeSettings = (options, at) => Object.fromEntries(
  SETTINGS.filter((key) => options[key] !== void 0).map((key) => [
    key,
    { value: options[key], at: [...at, key] }
  ])
);
function addArgs(command3, args, forward) {
  if (args === void 0 || command3.includes("{args.")) return command3;
  if (command3.includes("{args}"))
    return command3.replaceAll("{args}", () => args);
  return forward ? `${command3} ${args}` : command3;
}
var NxStart = class {
  #context;
  #place;
  #settings;
  #rows = [];
  constructor(context, place, settings) {
    this.#context = context;
    this.#place = place;
    this.#settings = settings;
  }
  async rows() {
    const args = this.#args();
    const commands = this.#commands();
    if (commands.length === 0) {
      if (args !== void 0 && !this.#place.executor)
        this.#refuse(
          this.#settings.args.at,
          "the command that gets the `args` is not in this file"
        );
      return this.#rows;
    }
    const env = this.#env();
    const envFiles = this.#envFiles();
    const cwd = this.#cwd();
    const { file, form: form3, name, tree } = this.#place;
    for (const { text, at, forward } of commands)
      this.#rows.push(
        ...await this.#context.reader.rows(
          shellText({
            written: addArgs(text, args, forward),
            variant: "posix",
            lineOf: tree.mapLines(at),
            isGiven: (word) => !TOKEN.test(word)
          }),
          { common: { file, form: form3, name }, env, envFiles, cwd }
        )
      );
    return this.#rows;
  }
  #refuse(at, reason) {
    const refusal = refuser(this.#context, this.#place);
    this.#rows.push(refusal(at, reason, this.#place.name));
  }
  // nx:run-commands reads `commands` only where there is no `command`.
  #commands() {
    const { command: command3, commands, forwardAllArgs } = this.#settings;
    const forward = forwardAllArgs?.value ?? true;
    const read2 = (text, at, own = forward) => {
      if (typeof text === "string") return [{ text, at, forward: own }];
      this.#refuse(at, "the command is not a string");
      return [];
    };
    if (command3) return read2(command3.value, command3.at);
    if (!commands) return [];
    if (!Array.isArray(commands.value)) {
      this.#refuse(commands.at, "`commands` is not an array");
      return [];
    }
    return commands.value.flatMap((item, index) => {
      const at = [...commands.at, index];
      return isRecord(item) && item.command !== void 0 ? read2(item.command, [...at, "command"], item.forwardAllArgs) : read2(item, at);
    });
  }
  #args() {
    const { args } = this.#settings;
    if (!args) return void 0;
    const words = [args.value].flat();
    if (words.every((word) => typeof word === "string")) return words.join(" ");
    this.#refuse(args.at, "`args` is not a string or a list of strings");
    return void 0;
  }
  #env() {
    const { env } = this.#settings;
    if (!env) return [];
    if (!isRecord(env.value)) {
      this.#refuse(env.at, "`env` is not an object");
      return [];
    }
    return Object.entries(env.value).flatMap(([variable, value]) => {
      if (["string", "number", "boolean"].includes(typeof value))
        return [
          {
            name: variable,
            value: TOKEN.test(String(value)) ? null : String(value),
            from: "target"
          }
        ];
      this.#refuse(
        [...env.at, variable],
        "the value of the variable is not a string"
      );
      return [];
    });
  }
  #envFiles() {
    const { envFile } = this.#settings;
    if (!envFile) return [];
    if (typeof envFile.value === "string") return [envFile.value];
    this.#refuse(envFile.at, "`envFile` is not a string");
    return [];
  }
  #cwd() {
    const { cwd } = this.#settings;
    if (!cwd || typeof cwd.value === "string")
      return resolveFolder(cwd?.value, {
        repo: this.#context.repo,
        projectRoot: this.#place.projectRoot
      });
    this.#refuse(cwd.at, "`cwd` is not a string");
    return null;
  }
};
async function targetRows(context, { file, form: form3, tree, targets, at, projectRoot }) {
  const refusal = refuser(context, { file, form: form3, tree });
  if (targets === void 0) return [];
  if (!isRecord(targets))
    return [refusal(at, `\`${at.join(".")}\` is not an object`)];
  const rows = [];
  const found = Object.entries(targets).flatMap(
    ([name, target2]) => Array.isArray(target2) ? target2.map((item, index) => ({
      name,
      target: item,
      path: [...at, name, index]
    })) : [{ name, target: target2, path: [...at, name] }]
  );
  for (const { name, target: target2, path } of found) {
    if (!isRecord(target2)) {
      rows.push(refusal(path, "the target is not an object", name));
      continue;
    }
    const { options = {}, configurations = {}, executor } = target2;
    if (!isRecord(options)) {
      rows.push(
        refusal([...path, "options"], "`options` is not an object", name)
      );
      continue;
    }
    const place = { file, form: form3, name, tree, projectRoot, executor };
    const settings = {
      ...placeSettings(options, [...path, "options"]),
      ...target2.command !== void 0 && {
        command: { value: target2.command, at: [...path, "command"] }
      }
    };
    rows.push(...await new NxStart(context, place, settings).rows());
    if (!isRecord(configurations)) {
      rows.push(
        refusal(
          [...path, "configurations"],
          "`configurations` is not an object",
          name
        )
      );
      continue;
    }
    for (const [key, configured] of Object.entries(configurations)) {
      const where = [...path, "configurations", key];
      const full = `${name}:${key}`;
      if (!isRecord(configured)) {
        rows.push(refusal(where, "the configuration is not an object", full));
        continue;
      }
      const own = placeSettings(configured, where);
      if (Object.keys(own).length === 0) continue;
      rows.push(
        ...await new NxStart(
          context,
          { ...place, name: full },
          { ...settings, ...own }
        ).rows()
      );
    }
  }
  return rows;
}
var parseObject = (text) => {
  const { data, tree } = Tree.json(text);
  return { data: isRecord(data) ? data : null, tree };
};
var notAnObject = (context, file, form3) => [
  context.unread({ file, form: form3, line: 1, reason: "the file is not an object" })
];
async function packageRows(context, file, text) {
  const { data, tree } = parseObject(text);
  if (!data) return notAnObject(context, file, "package-script");
  const rows = await scriptRows(context, file, data, tree);
  const form3 = "package-nx-target";
  if (data.nx === void 0) return rows;
  if (!isRecord(data.nx)) {
    const refusal = refuser(context, { file, form: form3, tree });
    return [...rows, refusal(["nx"], "`nx` is not an object")];
  }
  return [
    ...rows,
    ...await targetRows(context, {
      file,
      form: form3,
      tree,
      targets: data.nx.targets,
      at: ["nx", "targets"],
      projectRoot: dirname(file)
    })
  ];
}
async function projectRows(context, file, text) {
  const form3 = "nx-target";
  const { data, tree } = parseObject(text);
  if (!data) return notAnObject(context, file, form3);
  return targetRows(context, {
    file,
    form: form3,
    tree,
    targets: data.targets,
    at: ["targets"],
    projectRoot: dirname(file)
  });
}
async function workspaceRows(context, file, text) {
  const form3 = "nx-target";
  const { data, tree } = parseObject(text);
  if (!data) return notAnObject(context, file, form3);
  return targetRows(context, {
    file,
    form: form3,
    tree,
    targets: data.targetDefaults,
    at: ["targetDefaults"],
    projectRoot: null
  });
}

// scripts/src/starts/workflow.mjs
import { resolve as resolve4 } from "node:path";
var form2 = "workflow-step";
var VARIANTS2 = /* @__PURE__ */ new Map([
  ["bash", "bash"],
  ["sh", "posix"]
]);
function envAt(env, from, refuse, path, name) {
  if (env === void 0 || env === null) return [];
  if (!isRecord(env)) {
    refuse(path, `the \`env\` of the ${from} is not a map`, name);
    return [];
  }
  return Object.entries(env).flatMap(([variable, value]) => {
    if (typeof value === "object" && value !== null) {
      refuse(
        [...path, variable],
        "the value of the variable is not a string",
        name
      );
      return [];
    }
    const text = String(value ?? "");
    return [{ name: variable, value: hasExpression(text) ? null : text, from }];
  });
}
function readText(value, refuse) {
  if (value === void 0 || value === null) return void 0;
  if (typeof value !== "object") return String(value);
  refuse();
  return void 0;
}
function readFolder(value, refuse) {
  const isRefused = typeof value === "object" && value !== null;
  const text = readText(value, refuse);
  return isRefused || text && hasExpression(text) ? null : text;
}
var mergeEnv = (...levels) => [
  ...new Map(levels.flat().map((entry) => [entry.name, entry])).values()
];
var listLabels = (runsOn) => [isRecord(runsOn) ? runsOn.labels : runsOn].flat().map(String);
var defaultShell = (runsOn) => listLabels(runsOn).some((label) => label.toLowerCase().startsWith("windows")) ? "pwsh" : "bash";
async function stepRows(context, { file, tree, steps, at, owner, env, shell, folder }) {
  const { reader, repo } = context;
  const rows = [];
  const refusal = refuser(context, { file, form: form2, tree });
  const refuse = (path, reason, name) => rows.push(refusal(path, reason, name));
  if (steps === void 0) return rows;
  if (!Array.isArray(steps)) {
    refuse(at, "`steps` is not a list", owner);
    return rows;
  }
  for (const [index, step] of steps.entries()) {
    const path = [...at, index];
    const unnamed = `${owner}[${index}]`;
    if (!isRecord(step)) {
      refuse(path, "the step is not a map", unnamed);
      continue;
    }
    if (step.run === void 0) continue;
    const id = readText(
      step.id,
      () => refuse([...path, "id"], "`id` is not a string", unnamed)
    );
    const name = readText(
      step.name,
      () => refuse([...path, "name"], "`name` is not a string", id ?? unnamed)
    ) ?? id ?? unnamed;
    const run = [...path, "run"];
    if (typeof step.run !== "string") {
      refuse(run, "`run` is not a string", name);
      continue;
    }
    const ownShell = readText(
      step.shell,
      () => refuse([...path, "shell"], "`shell` is not a string", name)
    );
    if (ownShell === void 0 && step.shell != null) continue;
    const chosen = ownShell ?? shell;
    const program2 = await reader.readProgram(chosen);
    const variant = VARIANTS2.get(program2);
    if (!variant) {
      refuse(run, `the shell is ${program2 ?? chosen}, not bash or sh`, name);
      continue;
    }
    const own = readFolder(
      step["working-directory"],
      () => refuse(
        [...path, "working-directory"],
        "`working-directory` is not a string",
        name
      )
    );
    const where = own === void 0 ? folder : own;
    rows.push(
      ...await reader.rows(
        shellText({
          written: step.run,
          variant,
          lineOf: tree.mapLines(run),
          expressions: true
        }),
        {
          common: { file, form: form2, name },
          env: mergeEnv(
            env,
            envAt(step.env, "step", refuse, [...path, "env"], name)
          ),
          cwd: where === null ? null : resolve4(repo, where)
        }
      )
    );
  }
  return rows;
}
function readDefaults(defaults2, level, refuse, path, name) {
  const refuseMap = (at, key) => refuse(at, `the \`${key}\` of the ${level} is not a map`, name);
  const isAbsent = (value) => value === void 0 || value === null;
  if (isAbsent(defaults2)) return {};
  if (!isRecord(defaults2)) {
    refuseMap(path, "defaults");
    return {};
  }
  const { run } = defaults2;
  if (isAbsent(run)) return {};
  if (!isRecord(run)) {
    refuseMap([...path, "run"], "defaults.run");
    return {};
  }
  return {
    shell: readText(
      run.shell,
      () => refuse([...path, "run", "shell"], "`shell` is not a string", name)
    ),
    folder: readFolder(
      run["working-directory"],
      () => refuse(
        [...path, "run", "working-directory"],
        "`working-directory` is not a string",
        name
      )
    )
  };
}
async function workflowRows(context, file, text) {
  const { data, tree } = Tree.yaml(text);
  const rows = [];
  const refusal = refuser(context, { file, form: form2, tree });
  const refuse = (path, reason, name) => rows.push(refusal(path, reason, name));
  if (!isRecord(data)) {
    refuse([], "the file is not a map");
    return rows;
  }
  const { jobs = {} } = data;
  if (!isRecord(jobs)) {
    refuse(["jobs"], "`jobs` is not a map");
    return rows;
  }
  const workflowEnv = envAt(data.env, "workflow", refuse, ["env"]);
  const workflowRun = readDefaults(data.defaults, "workflow", refuse, [
    "defaults"
  ]);
  for (const [id, job] of Object.entries(jobs)) {
    if (!isRecord(job)) {
      refuse(["jobs", id], "the job is not a map", id);
      continue;
    }
    const jobRun = readDefaults(
      job.defaults,
      "job",
      refuse,
      ["jobs", id, "defaults"],
      id
    );
    rows.push(
      ...await stepRows(context, {
        file,
        tree,
        steps: job.steps,
        at: ["jobs", id, "steps"],
        owner: id,
        env: mergeEnv(
          workflowEnv,
          envAt(job.env, "job", refuse, ["jobs", id, "env"], id)
        ),
        shell: jobRun.shell ?? workflowRun.shell ?? defaultShell(job["runs-on"]),
        folder: [jobRun.folder, workflowRun.folder, "."].find(
          (folder) => folder !== void 0
        )
      })
    );
  }
  return rows;
}
async function actionRows(context, file, text) {
  const { data, tree } = Tree.yaml(text);
  if (!isRecord(data) || !isRecord(data.runs))
    return [
      context.unread({
        file,
        form: form2,
        line: 1,
        reason: "the action has no `runs` map"
      })
    ];
  return stepRows(context, {
    file,
    tree,
    steps: data.runs.steps,
    at: ["runs", "steps"],
    owner: "runs",
    env: [],
    shell: "not given",
    folder: null
  });
}

// scripts/src/starts.mjs
var SOURCE = /\.(?:[cm]?[jt]sx?|json|md|dockerignore)$/i;
var named2 = (...globs) => (file) => globs.some((glob) => matchesGlob(basename3(file).toLowerCase(), glob));
var placed = (glob) => (file) => matchesGlob(join3(basename3(dirname2(file)), basename3(file)), glob);
var READERS = [
  { form: "package-script", is: named2("package.json"), read: packageRows },
  { form: "nx-target", is: named2("project.json"), read: projectRows },
  { form: "nx-target", is: (file) => file === "nx.json", read: workspaceRows },
  {
    form: "workflow-step",
    is: (file) => matchesGlob(file, ".github/workflows/*.{yml,yaml}"),
    read: workflowRows
  },
  {
    form: "workflow-step",
    is: (file) => named2("action.{yml,yaml}")(file) && !matchesGlob(file, ".github/workflows/*"),
    read: actionRows
  },
  {
    form: "dockerfile",
    is: (file) => !SOURCE.test(file) && named2(
      "dockerfile",
      "dockerfile.*",
      "*.dockerfile",
      "containerfile",
      "containerfile.*"
    )(file),
    read: dockerfileRows
  },
  {
    form: "compose",
    is: named2(
      "compose*.{yml,yaml}",
      "docker-compose*.{yml,yaml}",
      "*.compose.{yml,yaml}"
    ),
    read: composeRows
  },
  {
    form: "claude-setting",
    is: placed(".claude/settings{,.local}.json"),
    read: settingsRows
  },
  {
    form: "claude-hook",
    is: placed("hooks/hooks.json"),
    read: hooksFileRows
  },
  {
    form: "claude-hook",
    is: placed(".claude-plugin/plugin.json"),
    read: pluginRows
  }
];
var unread2 = ({ reason, ...place }) => ({ ...place, kind: "unread", reason });
async function readText2(path, isStart) {
  await using handle = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW
  );
  const { buffer, bytesRead } = await handle.read({
    buffer: Buffer.alloc(3),
    position: 0
  });
  if (!isStart(buffer.toString("utf8", 0, bytesRead))) return null;
  return new TextDecoder().decode(await handle.readFile());
}
async function fileRows(context, file) {
  const reader = READERS.find(({ is }) => is(file));
  const isScript = file.endsWith(".sh");
  const form3 = reader?.form ?? (isScript ? "shell-script" : "shebang");
  let text;
  try {
    text = await readText2(
      join3(context.repo, file),
      (start) => reader !== void 0 || isScript || isShebang(start)
    );
  } catch (error) {
    if (typeof error.code !== "string") throw error;
    if (error.code === "ELOOP" || error.code === "EISDIR") return [];
    return [
      unread2({
        file,
        form: form3,
        line: 1,
        reason: `the file cannot be read: ${error.code}`
      })
    ];
  }
  if (text === null) return [];
  try {
    return await (reader?.read ?? scriptFileRows)(context, file, text);
  } catch (error) {
    if (!(error instanceof UnreadableText)) throw error;
    return [unread2({ file, form: form3, line: error.line, reason: error.message })];
  }
}
async function readStarts({ repo, files, flags, variables }) {
  const context = {
    repo,
    unread: unread2,
    reader: await CommandReader.load({ repo, flags, variables })
  };
  const rows = [];
  for (const file of [...new Set(files)].sort()) {
    const found = await fileRows(context, file);
    rows.push(...found.sort((a, b) => a.line - b.line));
  }
  return rows;
}

// scripts/src/starts/bins.mjs
import { readFile as readFile3 } from "node:fs/promises";
import { findPackageJSON } from "node:module";
import { basename as basename4, dirname as dirname3, join as join4 } from "node:path";
import { pathToFileURL } from "node:url";
function readBin(manifest2, path) {
  const bin = isRecord(manifest2) ? manifest2.bin : null;
  if (bin === void 0) return {};
  if (typeof bin === "string" && typeof manifest2.name === "string")
    return { [basename4(manifest2.name)]: bin };
  if (isRecord(bin) && Object.values(bin).every((file) => typeof file === "string"))
    return bin;
  throw new TypeError(
    `${path}: \`bin\` is not a path, with a \`name\` beside it, or a map of names to paths`
  );
}
async function readBins(name, directory) {
  let path;
  let text;
  try {
    path = findPackageJSON(
      name,
      pathToFileURL(join4(directory, "package.json"))
    );
    if (path === void 0) return null;
    text = await readFile3(path, "utf8");
  } catch (error) {
    if (["ERR_MODULE_NOT_FOUND", "ENOENT"].includes(error.code)) return null;
    throw error;
  }
  let manifest2;
  try {
    manifest2 = JSON.parse(text);
  } catch (error) {
    throw new Error(`${path} is not valid JSON: ${error.message}`, {
      cause: error
    });
  }
  return readBin(manifest2, path);
}
var isPackageRunner = ({ name, words: [first2] }) => ["npx", "pnpx", "bunx"].includes(name) || name === "npm" && ["exec", "x"].includes(first2) || name === "pnpm" && first2 === "dlx";
function findOwnBin(name, bin) {
  if (new Set(Object.values(bin)).size === 1) return Object.keys(bin)[0];
  return Object.keys(bin).find((key) => key === basename4(name));
}
var WorkspaceBins = class _WorkspaceBins {
  #packages = /* @__PURE__ */ new Map();
  #installed = /* @__PURE__ */ new Map();
  /** The packages that are not installed, so their bins are not known. */
  missing = [];
  static async read(directory, names) {
    const bins = new _WorkspaceBins();
    for (const name of names) {
      const found = await readBins(name, directory);
      if (found === null) {
        bins.missing.push(name);
        continue;
      }
      bins.#installed.set(name, found);
      for (const bin of Object.keys(found))
        if (!bins.#packages.has(bin)) bins.#packages.set(bin, name);
    }
    return bins;
  }
  // The package that brings the program of a start, and the name of the program in its `bin`. A
  // command names the program bare or by its path in a node_modules/.bin, and behind a runner such as
  // npx also by its package, with or without a version (`@scope/name@1`); the program is as written
  // where the package has no bin that npm would run. undefined for any other program.
  find({ program: program2, wrappers }) {
    const isLinked = /(?:^|\/)node_modules\/\.bin$/.test(dirname3(program2));
    const bin = isLinked ? basename4(program2) : program2;
    const name = this.#packages.get(bin);
    if (name !== void 0) return { name, bin };
    const runner2 = wrappers.at(-1);
    if (!runner2 || !isPackageRunner(runner2)) return void 0;
    const version = program2.indexOf("@", 1);
    const spec = version === -1 ? program2 : program2.slice(0, version);
    const installed = this.#installed.get(spec);
    return installed && { name: spec, bin: findOwnBin(spec, installed) ?? program2 };
  }
};

// scripts/src/starts/node-names.mjs
var PREFIX = "cli:";
var VALUES = [void 0, true, "optional", "unknown"];
function readNodeNames({ apis }) {
  const flags = /* @__PURE__ */ new Map();
  const variables = /* @__PURE__ */ new Set();
  for (const [id, entry] of Object.entries(apis)) {
    if (!id.startsWith(PREFIX)) continue;
    const name = id.slice(PREFIX.length);
    const refuse = (what) => new TypeError(`the surface entry ${id} ${what}`);
    if (!isRecord(entry)) throw refuse("is not an object");
    const { kind, value, aliases = [] } = entry;
    if (kind === "env") {
      variables.add(name);
      continue;
    }
    if (kind !== "flag")
      throw refuse(`has the kind ${JSON.stringify(kind)}, not flag or env`);
    if (!VALUES.includes(value))
      throw refuse(
        `has the value ${JSON.stringify(value)}, not true, "optional" or "unknown"`
      );
    if (!Array.isArray(aliases) || !aliases.every((alias) => typeof alias === "string"))
      throw refuse("has aliases that are not a list of strings");
    for (const spelling of [name, ...aliases])
      flags.set(spelling, { id, ...value !== void 0 && { value } });
  }
  return { flags, variables };
}

// scripts/src/inventory.mjs
var skill = join5(import.meta.dirname, "..", "..");
var E18E = "3.4.0";
var SOURCE2 = /\.[cm]?[jt]sx?$/;
var DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies"
];
var BUILTINS = new Set(
  builtinModules.map((name) => name.replace(/^node:/, ""))
);
var BARE_BUILTINS = new Set(
  builtinModules.filter((name) => !name.startsWith("node:"))
);
var LOADING_FLAGS = /* @__PURE__ */ new Set([
  "cli:--require",
  "cli:--import",
  "cli:--experimental-loader"
]);
var CLAUSE_IMPORTS = [
  /\bimport\s([\w$*{}\s,]+)\sfrom\s*['"]([^'"]+)['"]/g,
  /\bexport\s([\w$*{}\s,]+)\sfrom\s*['"]([^'"]+)['"]/g
];
var TYPE_MODIFIER = /^\s*type\s(?=[\s\S])/;
var BARE_IMPORT = /\bimport\s*['"]([^'"]+)['"]/g;
var DYNAMIC_IMPORT = /(?:\b(?:const|let|var)\s+([\w$]+|\{[^}]*\})\s*=\s*)?(?:await\s+)?\b(?:require|import)\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
var toPackageName = (specifier) => {
  if (specifier.startsWith("node:")) return null;
  if (BUILTINS.has(specifier)) return specifier;
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
};
var readLoadedPackage = (value) => /^[./#]/.test(value) || URL.canParse(value) || BARE_BUILTINS.has(value) ? null : toPackageName(value);
var lineAt = (text, index) => text.slice(0, index).split("\n").length;
function readBindings(clause) {
  const imports = [];
  const locals = [];
  const aliases = {};
  const named3 = clause.match(/\{([^}]*)\}/)?.[1];
  for (const part of (named3 ?? "").split(",").map((item) => item.trim()).filter(Boolean)) {
    const [imported, local = imported] = part.replace(/^type\s+/, "").split(/\s+as\s+|\s*:\s*/);
    if (imported === "default") locals.push(local);
    else {
      imports.push(imported);
      aliases[imported] = local;
    }
  }
  const rest = clause.replace(/\{[^}]*\}/, "").replace(/,/g, " ").trim();
  const namespace = rest.match(/\*\s+as\s+([\w$]+)/);
  if (namespace) locals.push(namespace[1]);
  else if (/^[\w$]+$/.test(rest)) locals.push(rest);
  if (locals.length > 0) imports.unshift("default");
  return { imports, locals, aliases };
}
function importsIn(text) {
  const found = [];
  const add2 = (index, specifier, bindings, typeOnly) => found.push({
    specifier,
    line: lineAt(text, index),
    typeOnly,
    ...bindings
  });
  for (const pattern of CLAUSE_IMPORTS) {
    for (const { index, 1: clause, 2: specifier } of text.matchAll(pattern))
      add2(
        index,
        specifier,
        readBindings(clause.replace(TYPE_MODIFIER, "")),
        TYPE_MODIFIER.test(clause)
      );
  }
  for (const { index, 1: specifier } of text.matchAll(BARE_IMPORT))
    add2(index, specifier, readBindings(""), false);
  for (const { index, 1: clause = "", 2: specifier } of text.matchAll(
    DYNAMIC_IMPORT
  ))
    add2(
      index,
      specifier,
      /^[\w$]+$/.test(clause) ? { imports: ["default"], locals: [clause], aliases: {} } : readBindings(clause),
      false
    );
  return found;
}
function membersUsed(text, locals) {
  const members = /* @__PURE__ */ new Set();
  for (const local of locals) {
    const chain = new RegExp(
      `(?<![\\w$.])${RegExp.escape(local)}((?:\\s*\\??\\.\\s*[\\w$]+)+)`,
      "g"
    );
    for (const match of text.matchAll(chain)) {
      for (const name of match[1].split(".").map((part) => part.replace(/[\s?]/g, "")).filter(Boolean))
        members.add(name);
    }
  }
  return [...members].sort();
}
var calledDirectly = (text, locals) => locals.some(
  (local) => new RegExp(
    `(?:(?<![\\w$.])${RegExp.escape(local)}\\s*\\(|\\bnew\\s+${RegExp.escape(local)}\\b)`
  ).test(text)
);
function linesMatching(text, pattern, skip) {
  return [...text.matchAll(pattern)].map((match) => lineAt(text, match.index)).filter((line) => line !== skip);
}
function deprecatedTargets(surface) {
  const targets = [];
  for (const [api, entry] of Object.entries(surface.apis)) {
    if (entry.stability !== 0 && entry.stability !== 3) continue;
    const name = api.slice(api.indexOf(":") + 1);
    const guidance = entry.guidance ?? [];
    const ctor = /^new\s+([\w$]+)$/.exec(name)?.[1];
    if (ctor && typeof globalThis[ctor] === "function") {
      targets.push({
        api,
        guidance,
        global: new RegExp(`\\bnew\\s+${RegExp.escape(ctor)}\\s*\\(`, "g")
      });
      continue;
    }
    const dot = name.lastIndexOf(".");
    if (dot < 0) continue;
    const [owner, member] = [name.slice(0, dot), name.slice(dot + 1)];
    if (BUILTINS.has(owner))
      targets.push({ api, guidance, module: owner, member });
    else if (/^[A-Z]/.test(owner) && typeof globalThis[owner] === "function") {
      targets.push({
        api,
        guidance,
        global: new RegExp(
          `(?<![\\w$.])${RegExp.escape(owner)}\\.${RegExp.escape(member)}\\b`,
          "g"
        )
      });
    }
  }
  return targets;
}
function deprecatedIn(file, text, imports, targets) {
  const hits = [];
  for (const target2 of targets) {
    if (target2.global) {
      for (const line of linesMatching(text, target2.global))
        hits.push({ file, line, api: target2.api, guidance: target2.guidance });
      continue;
    }
    for (const site of imports.filter(
      (item) => item.specifier.replace(/^node:/, "") === target2.module && !item.typeOnly
    )) {
      const local = site.aliases[target2.member];
      const patterns = [
        ...local ? [new RegExp(`(?<![\\w$.])${RegExp.escape(local)}\\s*\\(`, "g")] : [],
        ...site.locals.map(
          (local2) => new RegExp(
            `(?<![\\w$.])${RegExp.escape(local2)}\\s*\\.\\s*${RegExp.escape(target2.member)}\\b`,
            "g"
          )
        )
      ];
      for (const pattern of patterns) {
        for (const line of linesMatching(text, pattern, site.line))
          hits.push({ file, line, api: target2.api, guidance: target2.guidance });
      }
    }
  }
  return hits;
}
async function readJson(path) {
  const text = await readFile4(path, "utf8");
  try {
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError)
      throw new Error(`${path} is not valid JSON: ${error.message}`, {
        cause: error
      });
    throw error;
  }
}
async function readIfPresent(path) {
  try {
    return await readFile4(path, "utf8");
  } catch (error) {
    if (["ENOENT", "EISDIR", "ELOOP"].includes(error.code)) return null;
    throw error;
  }
}
async function describeWorkspace(directory, files) {
  const path = join5(directory, "package.json");
  const manifest2 = await readJson(path);
  if (!isRecord(manifest2)) throw new Error(`${path} is not an object`);
  for (const field of DEPENDENCY_FIELDS)
    if (manifest2[field] !== void 0 && !isRecord(manifest2[field]))
      throw new Error(`${path}: \`${field}\` is not an object`);
  const signals = manifest2.browser ? ["package.json has a browser field"] : [];
  let dom = false;
  let node = false;
  for (const file of files) {
    const tsconfig = await readIfPresent(join5(directory, file));
    if (tsconfig === null) continue;
    const lib = tsconfig.match(/"lib"\s*:\s*\[([^\]]*)\]/)?.[1] ?? "";
    const types = tsconfig.match(/"types"\s*:\s*\[([^\]]*)\]/)?.[1] ?? "";
    if (/"dom"/i.test(lib)) {
      dom = true;
      signals.push(`${file} lib has DOM`);
    }
    if (/"node"/.test(types)) {
      node = true;
      signals.push(`${file} types have node`);
    }
  }
  return {
    runtime: manifest2.browser || dom && !node ? "browser" : "node",
    signals,
    manifest: manifest2
  };
}
function shipsInNode(replacement, stabilities) {
  const known = stabilities.get(replacement.id);
  if (known) return !known.has(0) && !known.has(3);
  const feature = replacement.nodeFeatureId;
  if (feature) {
    const module = process.getBuiltinModule(
      feature.moduleName.replace(/^(?!node:)/, "node:")
    );
    return module !== void 0 && (feature.exportName === void 0 || feature.exportName in module);
  }
  if (replacement.url?.type === "node") return true;
  return replacement.url?.type === "mdn" && replacement.url.id.startsWith("Web/JavaScript/");
}
async function manifest(source, name) {
  const base = /^\d+\.\d+\.\d+$/.test(source) ? `https://unpkg.com/module-replacements@${source}/manifests` : source;
  const url = `${base.replace(/\/$/, "")}/${name}.json`;
  const response = await fetch(url).catch((error) => {
    throw new Error(
      `${url} could not be fetched: ${error.cause?.code ?? error.message}`
    );
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return (
    /** @type {Manifest} */
    await response.json()
  );
}
async function e18eNative(source, surface) {
  const stabilities = /* @__PURE__ */ new Map();
  for (const [id, entry] of Object.entries(surface.apis)) {
    const name = id.slice(id.indexOf(":") + 1);
    if (!stabilities.has(name)) stabilities.set(name, /* @__PURE__ */ new Set());
    if (entry.stability !== void 0)
      stabilities.get(name).add(entry.stability);
  }
  const byPackage = /* @__PURE__ */ new Map();
  for (const name of ["native", "micro-utilities", "preferred"]) {
    const { mappings, replacements } = await manifest(source, name);
    for (const [moduleName, mapping] of Object.entries(mappings)) {
      const shipped = mapping.replacements.flatMap((id) => {
        const item = replacements[id];
        return item && shipsInNode(item, stabilities) ? [item] : [];
      });
      const native = shipped.filter((item) => item.type === "native").map((item) => item.id);
      const removal = shipped.find(
        (item) => item.type === "removal"
      )?.description;
      if (native.length === 0 && !removal) continue;
      const known = byPackage.get(moduleName) ?? { native: [] };
      byPackage.set(moduleName, {
        native: [.../* @__PURE__ */ new Set([...known.native, ...native])].sort(),
        ...(known.removal ?? removal) && {
          removal: known.removal ?? removal
        }
      });
    }
  }
  return byPackage;
}
var listClaims = (rows) => ({
  gaps: rows.flatMap(({ gap }) => gap ?? []),
  improvements: rows.flatMap(({ improves }) => improves ?? [])
});
var PackageRows = class {
  #packages;
  constructor(catalog, group) {
    this.#packages = Map.groupBy(
      catalog.flatMap(
        ({ id, entry }) => Object.entries(entry[group] ?? {}).flatMap(([spec, rows]) => {
          const parsed = parseSpec(spec);
          if (!parsed)
            throw new Error(
              `catalog entry ${id}: ${spec} is not <package>@<version>[/<subpath>]`
            );
          return Object.entries(rows).map(([key, { gap, improves }]) => ({
            entry: id,
            package: parsed.name,
            member: memberOf(key),
            gap,
            improves
          }));
        })
      ),
      (row) => row.package
    );
  }
  #find(name) {
    return this.#packages.get(name) ?? [];
  }
  /** The ids of the entries that cover a package; none for another package. */
  listEntries(name) {
    return [...new Set(this.#find(name).map(({ entry }) => entry))];
  }
  /** What the rows say about the names of a package that a site uses. */
  judge(name, used) {
    const rows = this.#find(name);
    const mapped = new Set(
      rows.filter(({ gap }) => !gap).map(({ member }) => member)
    );
    const claims = used.map((member) => [
      member,
      listClaims(rows.filter((row) => row.member === member))
    ]);
    const pick = (kind) => Object.fromEntries(
      claims.filter(([, claim]) => claim[kind].length > 0).map(([member, claim]) => [member, claim[kind]])
    );
    return {
      mapped: used.filter((member) => mapped.has(member)),
      unmapped: used.filter((member) => !mapped.has(member)),
      gaps: pick("gaps"),
      improvements: pick("improvements")
    };
  }
};
var rowsByName = (rows = {}) => [
  ...Map.groupBy(Object.entries(rows), ([key]) => memberOf(key))
];
var readSpellings = (catalog) => catalog.flatMap(
  ({ id, entry }) => rowsByName(entry.spellings).map(([spelling, rows]) => {
    const [name, ...value] = spelling.split("=");
    const claims = rows.map(([, row]) => row);
    return {
      name,
      value: value.length > 0 ? value.join("=") : void 0,
      hit: {
        entry: id,
        spelling,
        now: claims[0].now,
        ...listClaims(claims)
      }
    };
  })
);
var readFeatures = (catalog) => catalog.flatMap(
  ({ id, entry }) => rowsByName(entry.features).map(([name, rows]) => {
    const { [name]: whole, ...cases } = Object.fromEntries(rows);
    return {
      entry: id,
      name,
      ...whole && { effect: whole.effect },
      cases: Object.entries(cases).map(([key, { effect }]) => ({
        case: key.slice(`${name}: `.length),
        effect
      }))
    };
  })
);
function matchStart({ flags, env }, { spellings, features }) {
  const given2 = [
    ...flags.map(({ flag, value }) => ({
      name: flag.startsWith("--") ? flag.replaceAll("_", "-") : flag,
      value
    })),
    ...env
  ];
  const isOn = ({ name }) => {
    const last = flags.findLast(({ id }) => id === `cli:${name}`);
    return last ? !last.negated : env.some((variable) => variable.name === name);
  };
  return {
    spellings: spellings.filter(
      ({ name, value }) => given2.some(
        (item) => item.name === name && (value === void 0 || item.value === value)
      )
    ).map(({ hit }) => hit),
    uses: features.filter(isOn).map(({ name }) => name)
  };
}
async function addStarts(rows, { repo, workspaces, declaredIn, findWorkspace, commands, known }) {
  const bins = /* @__PURE__ */ new Map();
  for (const [root, names] of declaredIn)
    bins.set(root, await WorkspaceBins.read(join5(repo, root), names));
  const outside = [];
  const findDependency = (owner, name) => workspaces.get(owner).dependencies.find((dependency) => dependency.package === name);
  for (const row of rows) {
    const root = findWorkspace(row.file);
    const owners = root === void 0 ? [] : [.../* @__PURE__ */ new Set([root, "."])];
    const { starts: starts2 } = workspaces.get(root) ?? { starts: outside };
    const { file, line } = row;
    if (row.kind === "program") {
      const owner = owners.find((at) => bins.get(at)?.find(row));
      if (owner === void 0) continue;
      const { name, bin } = bins.get(owner).find(row);
      const { command: command3, program: program2 } = row;
      starts2.push({ ...row, package: name });
      const dependency = findDependency(owner, name);
      dependency?.sites.push({
        file,
        line,
        start: true,
        command: command3,
        program: program2,
        ...dependency.entries.length > 0 && commands.judge(name, [bin])
      });
      continue;
    }
    if (row.kind === "unread") {
      starts2.push(row);
      continue;
    }
    starts2.push({ ...row, ...matchStart(row, known) });
    for (const { flag, id, value } of row.flags) {
      if (!LOADING_FLAGS.has(id) || !value) continue;
      const name = readLoadedPackage(value);
      const owner = owners.find((at) => declaredIn.get(at)?.includes(name));
      if (owner !== void 0)
        findDependency(owner, name)?.sites.push({
          file,
          line,
          start: true,
          specifier: value,
          flag
        });
    }
  }
  return {
    starts: outside,
    notInstalled: [
      ...new Set(bins.values().flatMap(({ missing }) => missing))
    ].sort()
  };
}
async function listFiles(repo) {
  const { stdout } = await promisify(execFile)(
    "git",
    [
      "-C",
      repo,
      "ls-files",
      "-z",
      "--cached",
      "--others",
      "--exclude-standard"
    ],
    { maxBuffer: 512 * 1024 * 1024 }
  ).catch((error) => {
    throw new Error(
      `${repo} is not a git work tree: ${error.stderr?.trim() || error.message}`
    );
  });
  return [...new Set(stdout.split("\0").filter(Boolean))].sort();
}
async function main() {
  const { values: values3, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      catalog: { type: "string", default: join5(skill, "catalog") },
      surface: { type: "string", default: join5(skill, "surface.json") },
      e18e: { type: "string", default: E18E },
      "node-mirror": { type: "string" }
    }
  });
  const [target2, ...extra] = positionals;
  if (target2 === void 0 || extra.length > 0)
    throw new Error("usage: inventory.mjs <repo>");
  const repo = resolve5(target2);
  const surface = await readJson(values3.surface);
  await runOn(surface.node, { mirror: values3["node-mirror"] });
  const nodeNames = readNodeNames(surface);
  const files = await listFiles(repo);
  const [catalog, e18e] = await Promise.all([
    readCatalog(values3.catalog),
    e18eNative(values3.e18e, surface)
  ]);
  const replaces = new PackageRows(catalog, "replaces");
  const commands = new PackageRows(catalog, "commands");
  const features = readFeatures(catalog);
  const seeds = catalog.flatMap(
    ({ id, entry }) => Object.entries(entry.idioms ?? {}).filter(([, row]) => row.seed).map(([idiom, row]) => ({
      entry: id,
      idiom,
      pattern: new RegExp(row.seed, "g")
    }))
  );
  const targets = deprecatedTargets(surface);
  const manifests = files.filter((file) => file === "package.json" || file.endsWith("/package.json")).map((file) => dirname4(file));
  const workspaces = /* @__PURE__ */ new Map();
  const declaredIn = /* @__PURE__ */ new Map();
  for (const root of manifests) {
    const tsconfigs = files.filter(
      (file) => dirname4(file) === root && /^tsconfig[\w.-]*\.json$/.test(basename5(file))
    ).map((file) => basename5(file));
    let described;
    try {
      described = await describeWorkspace(join5(repo, root), tsconfigs);
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    const { runtime, signals, manifest: manifest2 } = described;
    const declared = [
      ...new Set(
        DEPENDENCY_FIELDS.flatMap(
          (field) => Object.keys(manifest2[field] ?? {})
        )
      )
    ].sort();
    declaredIn.set(root, declared);
    const covered = declared.map((name) => ({
      name,
      entries: [
        .../* @__PURE__ */ new Set([
          ...replaces.listEntries(name),
          ...commands.listEntries(name)
        ])
      ]
    })).filter(({ name, entries }) => entries.length > 0 || e18e.has(name));
    workspaces.set(root, {
      path: root,
      runtime,
      signals,
      dependencies: covered.map(({ name, entries }) => {
        const { native = [], removal } = e18e.get(name) ?? {};
        return {
          package: name,
          entries,
          e18e: native,
          ...removal && { removal },
          sites: []
        };
      }),
      shadowed: declared.filter((name) => BARE_BUILTINS.has(name)).map((name) => ({ package: name, sites: [], pathSites: [] })),
      starts: [],
      deprecated: [],
      seeds: []
    });
  }
  const roots = [...workspaces.keys()];
  const findWorkspace = (file) => roots.filter((root) => root === "." || file.startsWith(`${root}/`)).sort((a, b) => b.length - a.length)[0];
  for (const file of files.filter(
    (name) => SOURCE2.test(name) && !name.endsWith(".d.ts")
  )) {
    const root = findWorkspace(file);
    if (root === void 0) continue;
    const text = await readIfPresent(join5(repo, file));
    if (text === null) continue;
    const workspace = workspaces.get(root);
    const imports = importsIn(text);
    for (const dependency of workspace.dependencies) {
      for (const site of imports.filter(
        (item) => toPackageName(item.specifier) === dependency.package
      )) {
        const members = membersUsed(text, site.locals);
        const used = [
          .../* @__PURE__ */ new Set([
            ...site.imports.filter((name) => name !== "default"),
            ...members,
            ...calledDirectly(text, site.locals) ? ["default"] : []
          ])
        ].sort();
        dependency.sites.push({
          file,
          line: site.line,
          specifier: site.specifier,
          typeOnly: site.typeOnly,
          imports: site.imports,
          members,
          ...dependency.entries.length > 0 && replaces.judge(dependency.package, used)
        });
      }
    }
    for (const { package: name, sites, pathSites } of workspace.shadowed)
      for (const { line, specifier, typeOnly } of imports) {
        const site = { file, line, specifier, typeOnly };
        if (specifier === name) sites.push(site);
        else if (specifier.startsWith(`${name}/`))
          (BARE_BUILTINS.has(specifier) ? sites : pathSites).push(site);
      }
    workspace.deprecated.push(...deprecatedIn(file, text, imports, targets));
    for (const seed of seeds) {
      for (const line of linesMatching(text, seed.pattern))
        workspace.seeds.push({
          file,
          line,
          entry: seed.entry,
          idiom: seed.idiom
        });
    }
  }
  const { starts: starts2, notInstalled } = await addStarts(
    await readStarts({ repo, files, ...nodeNames }),
    {
      repo,
      workspaces,
      declaredIn,
      findWorkspace,
      commands,
      known: { spellings: readSpellings(catalog), features }
    }
  );
  process.stdout.write(
    `${JSON.stringify({ repo, e18e: values3.e18e, notInstalled, features, starts: starts2, workspaces: [...workspaces.values()] }, null, 2)}
`
  );
  return 0;
}
try {
  process.exitCode = await main();
} catch (error) {
  process.stderr.write(`inventory: ${error.message}
`);
  process.exitCode = 2;
}
/*! Bundled license information:

sh-syntax/lib/sync/processor.js:
  (* istanbul ignore if -- @preserve *)
*/
