#!/usr/bin/env node
// .husky/pre-commit is a link to this file. Each step reads the staged commit
// and stages only what it wrote: Sync stages the files that nx sync updates,
// each Codegen rebuilds a committed bundle when the commit affects its project
// and stages it, so a commit, and the @zukhruf bump that runs this hook, holds
// bundles that match their sources and packages (#8005), and Format refuses a
// staged file that is not formatted. The other steps refuse a Node or npm
// version written as a number, an .npmrc without the install policy, a
// package-lock.json that does not record each staged package.json, a lockfile
// that installs react, react-dom or zod twice, a package linked from another
// checkout (npm link), a package with an install script that allowScripts does
// not decide, a Dockerfile that installs without the lockfile, a package.json
// that breaks the lint, and a workflow or action under .github that breaks the
// lint.
import {
  Codegen,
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
  preCommit,
} from '@zukhruf/git-hooks';

await preCommit([
  new Sync({ stage: ['**/tsconfig*.json', '**/styles.css'] }),
  new Codegen({
    when: ['write-test-skill'],
    run: ['write-test-skill:build'],
    stage: ['apps/coding/skills/write-test/scripts/mutate.mjs'],
  }),
  new Codegen({
    when: ['automations'],
    run: ['automations:build'],
    stage: ['apps/personal/skills/automations/scripts/dist/automations.mjs'],
  }),
  new Codegen({
    when: ['housekeeping'],
    run: ['housekeeping:build'],
    stage: [
      'apps/personal/skills/housekeeping/scripts/close-check.mjs',
      'apps/personal/skills/housekeeping/scripts/records-check.mjs',
    ],
  }),
  new Codegen({
    when: ['memory-curator'],
    run: ['memory-curator:build'],
    stage: ['apps/personal/skills/memory-curator/dist/**'],
  }),
  new Codegen({
    when: ['models'],
    run: ['models:build'],
    stage: ['apps/personal/cli/models/dist/**'],
  }),
  new Codegen({
    when: ['explore-agents-md'],
    run: ['explore-agents-md:build'],
    stage: ['apps/personal/cli/explore-agents-md/dist/**'],
  }),
  new Codegen({
    when: ['google-tasks'],
    run: ['google-tasks:build'],
    stage: ['apps/personal/cli/google-tasks/dist/**'],
  }),
  new Codegen({
    when: ['optimize'],
    run: ['optimize:build'],
    stage: ['apps/coding/skills/optimize/scripts/dist/**'],
  }),
  new Codegen({
    when: ['compile-guard'],
    run: ['compile-guard:build'],
    stage: ['apps/coding/hooks/compile-guard/bundle/**'],
  }),
  new Codegen({
    when: ['shell-guard'],
    run: ['shell-guard:build'],
    stage: ['apps/coding/hooks/shell-guard/bundle/**'],
  }),
  new Codegen({
    when: ['coding-subagents'],
    run: ['coding-subagents:build'],
    stage: ['apps/coding/hooks/subagents/bundle/**'],
  }),
  new Codegen({
    when: ['node-native-skill'],
    run: ['node-native-skill:build'],
    stage: ['apps/coding/skills/node-native/scripts/dist/**'],
  }),
  new Codegen({
    when: ['web-crawl'],
    run: ['web-crawl:build'],
    stage: ['apps/coding/skills/web-crawl/scripts/web-crawl.mjs'],
  }),
  new Codegen({
    when: ['update-docs'],
    run: ['update-docs:build'],
    stage: ['apps/coding/skills/update-docs/scripts/dist/**'],
  }),
  new Codegen({
    when: ['ezzs-way-of-coding'],
    run: ['ezzs-way-of-coding:build'],
    stage: ['apps/personal/hooks/ezzs-way-of-coding/bundle/**'],
  }),
  new Format(),
  new NoNumericPins(),
  new NpmrcPolicy(),
  new LockfileSync(),
  new OneRuntimeCopy(),
  new NoOutsideLinks(),
  new InstallScriptsReviewed(),
  new DockerfileInstallsFromLockfile(),
  new DependencyChecks(),
]);
