// Running TypeScript files and stripping types from TypeScript source.
// Node 26 strips types itself (`node file.ts`) and has no
// --experimental-transform-types any more, so TypeScript that needs code
// generated (enum, namespace, parameter property, decorator) does not run.
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { run } from './support/child.mjs';
import { outcome as caught } from './support/outcome.mjs';
import { inScratch } from './support/scratch.mjs';

// One file each, in a CommonJS package: what needs no import.
const script = {
  'tsconfig.json': JSON.stringify({ compilerOptions: { module: 'commonjs', target: 'es2022', experimentalDecorators: true } }),
  'plain.ts': [
    'interface Point { x: number; y: number }',
    'const add = (a: Point): number => a.x + a.y;',
    'function first<T>(items: T[]): T | undefined { return items[0]; }',
    "console.log(JSON.stringify([add({ x: 1, y: 2 }), first<string>(['a'])]));",
  ].join('\n'),
  'enum.ts': 'enum Color { Red, Green }\nconsole.log(Color.Green, Color[0]);',
  'namespace.ts': 'namespace Shapes { export const sides = 4; }\nconsole.log(Shapes.sides);',
  'parameter-property.ts': 'class P { constructor(public x: number) {} }\nconsole.log(new P(3).x);',
  'decorator.ts': [
    'function sealed(target: any) { return class extends target { sealed = true; }; }',
    '@sealed class D {}',
    'console.log((new D() as any).sealed);',
  ].join('\n'),
};
// An ES module package whose files import each other.
const modules = {
  'package.json': JSON.stringify({ type: 'module' }),
  'tsconfig.json': JSON.stringify({
    compilerOptions: { module: 'nodenext', target: 'es2022', paths: { '@lib/*': ['./src/*'] } },
  }),
  'src/lib.ts': 'export interface Shape { sides: number }\nexport const two: number = 2;',
  'main.ts': "import type { Shape } from './src/lib.ts';\nimport { two } from './src/lib.ts';\nconst s: Shape = { sides: two };\nconsole.log(s.sides);",
  'type-import.ts': "import { Shape, two } from './src/lib.ts';\nconst s: Shape = { sides: two };\nconsole.log(s.sides);",
  'extensionless.ts': "import { two } from './src/lib';\nconsole.log(two);",
  'js-extension.ts': "import { two } from './src/lib.js';\nconsole.log(two);",
  'alias.ts': "import { two } from '@lib/lib.ts';\nconsole.log(two);",
};

// An app that imports a dependency whose source is TypeScript, as a package of
// the same repo or a published one.
const dependency = (manifest) => ({
  'package.json': JSON.stringify({ type: 'module' }),
  'node_modules/dep/package.json': JSON.stringify({ name: 'dep', version: '1.0.0', type: 'module', exports: './index.ts', ...manifest }),
  'node_modules/dep/index.ts': 'export const two: number = 2;',
  'main.ts': "import { two } from 'dep';\nconst n: number = two;\nconsole.log(n);",
});

// What a run printed, or how it failed (the first line that names an error).
const outcome = async (args, cwd) => {
  const { code, stdout, error } = await run(args, { cwd });
  return code === 0 ? stdout.trim() : `exit ${code}: ${error}`;
};
const natively = (tree, file, flags = []) => inScratch(tree, (dir) => outcome([...flags, file], dir));
// The package runs `file`: `setup` adds its `files` and the Node `args` that
// load it (given the directory), with Node's own stripping off so the package
// does the work.
const loaded = (tree, file, setup) =>
  inScratch({ ...tree, ...setup.files }, (dir) => outcome(['--no-strip-types', ...setup.args(dir), file], dir));

const runs = (tree, file) => ({ tree, file });
const plain = runs(script, 'plain.ts');
const main = runs(modules, 'main.ts');
const needsCode = {
  enum: runs(script, 'enum.ts'),
  namespace: runs(script, 'namespace.ts'),
  'parameter property': runs(script, 'parameter-property.ts'),
  decorator: runs(script, 'decorator.ts'),
};
const resolution = {
  'type import without type': runs(modules, 'type-import.ts'),
  'extensionless import': runs(modules, 'extensionless.ts'),
  '.js import of a .ts file': runs(modules, 'js-extension.ts'),
  'path alias': runs(modules, 'alias.ts'),
};
const gaps = {
  enum: 'type stripping cannot run an enum: it needs generated code',
  namespace: 'type stripping cannot run a namespace that holds values',
  'parameter property': 'type stripping cannot run a constructor parameter property',
  decorator: 'type stripping cannot run a decorator',
  'type import without type': 'an import of a type needs `import type`; a plain import of it fails, since nothing exports it at run time',
  'extensionless import': 'an import needs its file extension: ./lib does not find ./lib.ts',
  '.js import of a .ts file': 'an import of ./lib.js does not find ./lib.ts',
  'path alias': 'tsconfig `paths` are not read: an alias does not resolve',
};

// Rows for one loader: `plain` maps; each case in `cases` is a gap.
function loader(member, setup, { mapped, cases }) {
  const rows = Object.fromEntries(
    mapped.map(({ tree, file }) => [
      tree === script ? member : `${member}: imports`,
      { native: () => natively(tree, file), package: (module, context) => loaded(tree, file, setup(module, context)) },
    ]),
  );
  for (const name of cases) {
    const { tree, file } = { ...needsCode, ...resolution }[name];
    rows[`${member}: ${name}`] = {
      gap: gaps[name],
      native: () => natively(tree, file),
      package: (module, context) => loaded(tree, file, setup(module, context)),
    };
  }
  return rows;
}

// Rows for a loader that also compiles TypeScript inside node_modules.
function dependencies(member, setup) {
  const row = (tree) => ({
    native: () => natively(tree, 'main.ts', ['--experimental-strip-private-modules']),
    package: (module, context) => loaded(tree, 'main.ts', setup(module, context)),
  });
  return {
    [`${member}: private package in node_modules`]: row(dependency({ private: true })),
    [`${member}: published package in node_modules`]: {
      gap: 'Node strips types in node_modules only for a package marked "private": true, and only with --experimental-strip-private-modules',
      ...row(dependency({})),
    },
  };
}

const codeCases = Object.keys(needsCode);
const allCases = [...codeCases, ...Object.keys(resolution)];
const preload = (flag, name, content) => ({ files: { [name]: content }, args: (dir) => [flag, join(dir, name)] });

// Source in, the value its last expression has once run.
const evaluate = (code) => vm.runInNewContext(code);
const codeOrName = (error) => error.code ?? error.name;
const sources = {
  typed: 'const add = (a: number, b: number): number => a + b;\ninterface P { x: number }\nadd(1, 2) as number;',
  generic: "function id<T>(value: T): T { return value; }\nid<string>('a');",
  enum: 'enum E { A, B }\nE.B;',
  namespace: 'namespace N { export const v = 4; }\nN.v;',
  'parameter property': 'class P { constructor(public x: number) {} }\nnew P(3).x;',
};
const stripped = (source) => caught(() => evaluate(stripTypeScriptTypes(source)), codeOrName);
// Rows for one transpiler `transform(module, source) -> js`.
function transpiler(member, transform) {
  const row = (source) => (module) => caught(() => evaluate(transform(module, source)), codeOrName);
  return {
    [member]: { native: () => stripped(sources.typed), package: row(sources.typed) },
    [`${member}: generic call`]: { native: () => stripped(sources.generic), package: row(sources.generic) },
    ...Object.fromEntries(
      ['enum', 'namespace', 'parameter property'].map((name) => [
        `${member}: ${name}`,
        { gap: `${gaps[name]}; stripTypeScriptTypes throws ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`, native: () => stripped(sources[name]), package: row(sources[name]) },
      ]),
    ),
    [`${member}: output text`]: {
      gap: 'keeps every position: the types become spaces, so no source map is needed but the text is not tidy',
      native: () => stripTypeScriptTypes(sources.typed),
      package: (module) => transform(module, sources.typed),
    },
  };
}

const tsx = (module, { url }) => preload('--import', 'setup.mjs', `import { register } from ${JSON.stringify(url)};\nregister();\n`);
// run.mjs imports the file named after it through jiti.
const jiti = (module, { url }) => ({
  files: { 'run.mjs': `import { createJiti } from ${JSON.stringify(url)};\nawait createJiti(import.meta.url).import('./' + process.argv[2]);\n` },
  args: (dir) => [join(dir, 'run.mjs')],
});

// The rule reads the `#!` line, so each row starts the file with one runner.
const shebang = (dependency, command) => ({
  eslint: '10.16.0',
  plugin: '@zukhruf/eslint@0.8.858/modern-node',
  rule: 'modern-node/type-stripping',
  dependency,
  on: 'modern-node/recommended',
  note: 'reads only the interpreter line of a file, not a package.json, a script or an import',
  code: `#!/usr/bin/env -S ${command}\nconsole.log('started');`,
});

// The rule reads a package.json, so each row installs one runner there.
const installed = (dependency, version) => ({
  eslint: '10.16.0',
  plugin: '@zukhruf/eslint@0.8.858/nx',
  export: 'manifest',
  rule: 'manifest/no-typescript-runner',
  dependency,
  on: 'manifest/recommended',
  note: 'reads only the dependency sections of a package.json, not its scripts or an import',
  file: 'package.json',
  parser: 'jsonc-eslint-parser@3.3.2',
  code: JSON.stringify({ devDependencies: { [dependency]: version } }),
});

export default {
  apis: ['cli:--no-strip-types', 'cli:--experimental-strip-private-modules', 'module:module.stripTypeScriptTypes'],
  reviewedAt: 'v26.15.1',
  replaces: {
    'tsx@4.23.15/esm/api': {
      ...loader('register', tsx, { mapped: [plain, main], cases: allCases }),
      ...dependencies('register', tsx),
    },
    'jiti@2.7.0': {
      ...loader('createJiti', jiti, {
        mapped: [plain, main],
        cases: [...codeCases, 'type import without type', 'extensionless import', '.js import of a .ts file'],
      }),
      ...dependencies('createJiti', jiti),
    },
    '@swc-node/register@1.12.1': loader(
      'register',
      // `node -r @swc-node/register`: the package root registers itself.
      (module, { url }) => ({ files: {}, args: () => ['--require', fileURLToPath(url)] }),
      { mapped: [plain], cases: codeCases },
    ),
    'ts-node@10.9.2': loader(
      'register',
      (module, { url }) => preload('--require', 'setup.cjs', `require(${JSON.stringify(fileURLToPath(url))}).register({ transpileOnly: true });\n`),
      { mapped: [plain], cases: codeCases },
    ),
    'esbuild-register@3.6.0/dist/node': loader(
      'register',
      (module, { url }) => preload('--require', 'setup.cjs', `require(${JSON.stringify(fileURLToPath(url))}).register();\n`),
      { mapped: [plain], cases: codeCases },
    ),
    'typescript@6.0.2': transpiler(
      'transpileModule',
      ({ default: ts }, source) =>
        ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.Preserve } }).outputText,
    ),
    'esbuild@0.28.2': transpiler('transformSync', ({ transformSync }, source) => transformSync(source, { loader: 'ts' }).code),
    '@swc/core@1.16.22': transpiler(
      'transformSync',
      ({ default: swc }, source) => swc.transformSync(source, { jsc: { parser: { syntax: 'typescript' }, target: 'esnext' } }).code,
    ),
  },
  lint: {
    tsxShebang: shebang('tsx', 'tsx'),
    swcNodeRegisterShebang: shebang('@swc-node/register', 'node --import @swc-node/register/esm-register'),
    tsNodeShebang: shebang('ts-node', 'ts-node'),
    esbuildRegisterShebang: shebang('esbuild-register', 'node -r esbuild-register'),
    tsxInstalled: installed('tsx', '4.23.15'),
    swcNodeRegisterInstalled: installed('@swc-node/register', '1.12.1'),
    tsNodeInstalled: installed('ts-node', '10.9.2'),
    esbuildRegisterInstalled: installed('esbuild-register', '3.6.0'),
  },
};
