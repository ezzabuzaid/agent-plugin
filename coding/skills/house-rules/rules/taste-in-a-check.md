# Enforceable taste belongs in a check

A rule a machine can check goes into a type, a lint rule, a hook or a CI step. A rule true for every repo goes into the shared lint config (zukhruf's eslint package) as a named rule; a ban that names one repo's own packages or paths goes into that repo's `eslint.config.mjs`. Prose keeps only the why that the code cannot express.

## Incorrect

The change adds the rule as prose only.

```md
<!-- AGENTS.md -->

## Imports

- IMPORTANT: never import from `@acme/db/internal`. Use `@acme/db`.
```

## Correct

```js
// eslint.config.mjs
export default [
  {
    files: ['apps/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@acme/db/internal', '@acme/db/internal/*'],
              message:
                'Import from @acme/db; internal modules change without notice.',
            },
          ],
        },
      ],
    },
  },
];
```

A type can do the same job: make the internal module unexported in `package.json` `exports`, and the import fails to resolve.

## Looks like a break but is not

```md
<!-- docs/adr/0004-one-writer.md -->

Only the sync worker writes to `orders`, because two writers reorder change-tracking versions.
```

The lint rule can ban the import; it cannot carry the reason. A short note that explains the why behind a check is the intended use of prose. So is a rule no machine can judge, such as how to name a domain concept.
