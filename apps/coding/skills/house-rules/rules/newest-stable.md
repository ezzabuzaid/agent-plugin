# Newest stable release

When you add or bump a dependency, take its newest stable release, not the smallest safe lane, and fix what it breaks. When a package misbehaves, move it to latest first, then debug.

## Incorrect

```jsonc
// package.json
{
  "dependencies": {
    "zod": "^3.22.4", // added today; v4 is the current stable
    "drizzle-orm": "~0.29.0", // pinned "to avoid breaking changes"
  },
}
```

```ts
// Workaround for a bug fixed in the next major.
const parsed = schema.safeParse(input);
if (!parsed.success && parsed.error.issues.length === 0) return input as Order;
```

## Correct

```jsonc
// package.json, after `npm install zod@latest drizzle-orm@latest`
{
  "dependencies": {
    "zod": "^4.1.0",
    "drizzle-orm": "^0.44.0",
  },
}
```

```ts
// The call sites the new major changed, fixed in the same change.
const Order = z.object({ id: z.string(), email: z.email() }); // was z.string().email()
```

Check the version with `npm view <package> version` at the time of the change; the numbers above only show the shape.

## Looks like a break but is not

```jsonc
{
  "dependencies": {
    // npm's `latest` tag is 5.2.0; 6.0.0-rc.1 is on the `next` tag.
    "undici": "^5.2.0",
  },
}
```

A release candidate is newer, but it is not a stable release, so `^5.2.0` follows the rule. When the new stable release breaks a peer, the bump moves that peer too and fixes what breaks; staying behind is not the answer.
