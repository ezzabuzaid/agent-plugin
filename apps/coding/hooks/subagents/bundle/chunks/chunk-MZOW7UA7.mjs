// Built from src/ by npm run build (bundle/): edit the source, then rebuild.
import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// src/git.ts
import { execFile } from "node:child_process";
function git(args, cwd) {
  return new Promise((done, fail) => {
    execFile("git", args, { cwd }, (error, stdout) => {
      if (error === null) done(stdout);
      else fail(error);
    });
  });
}

export {
  git
};
