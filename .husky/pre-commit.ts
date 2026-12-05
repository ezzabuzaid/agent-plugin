#!/usr/bin/env node
// .husky/pre-commit is a link to this file. Each step reads the staged commit
// and stages only what it wrote: Sync stages the files that nx sync updates,
// and Format refuses a staged file that is not formatted. The other steps
// refuse a Node or npm version written as a number, an .npmrc without the
// install policy, a package-lock.json that does not record each staged
// package.json, a lockfile that installs react, react-dom or zod twice, a
// package linked from another checkout (npm link), a package with an install
// script that allowScripts does not decide, a Dockerfile that installs
// without the lockfile, a package.json that breaks the lint, and a workflow
// or action under .github that breaks the lint. NxSeesEachProject, this repo's
// own step, refuses a package.json or project.json that .nxignore hides from Nx;
// PortableSkills refuses a local path in a skill that must work in a clean room.
import {
  DependencyChecks,
  DockerfileInstallsFromLockfile,
  Format,
  InstallScriptsReviewed,
  LockfileSync,
  NoNumericPins,
  NoOutsideLinks,
  NpmrcPolicy,
  OneRuntimeCopy,
  Sync,
  WorkflowChecks,
  preCommit,
} from '@zukhruf/git-hooks';

import { NxSeesEachProject } from './nx-sees-each-project.ts';
import { PortableSkills } from './portable-skills.ts';

await preCommit([
  new Sync({ stage: ['**/tsconfig*.json', '**/styles.css'] }),
  new Format(),
  new NoNumericPins(),
  new NpmrcPolicy(),
  new LockfileSync(),
  new OneRuntimeCopy(),
  new NoOutsideLinks(),
  new InstallScriptsReviewed(),
  new DockerfileInstallsFromLockfile(),
  new DependencyChecks(),
  new WorkflowChecks(),
  new NxSeesEachProject(),
  new PortableSkills(),
]);
