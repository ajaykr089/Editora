---
title: "Tutorial: build pages from blocks and keep them up to date"
description: "Copy Editora blocks (sign-up, pricing, FAQ) into a React app, change them, see what changed upstream with editora diff, check copies in CI, and share your own components through a registry."
sidebar_label: "Pages from blocks"
sidebar_position: 1
keywords: [blocks, shadcn, copy components, editora cli, diff, registry, tutorial]
---

# Build pages from blocks, and keep them up to date

Blocks are whole page sections: a sign-up card, a pricing table, an FAQ. They are not installed as a package. The CLI copies their source into your app, so you can change anything. This tutorial copies three blocks, changes them, and then uses `editora diff` to see what changed and keep the copies current.

You need a React project (Vite, Next.js or similar) with TypeScript.

## 1. Copy the blocks

```bash
npx @editora/cli add block-signup block-pricing block-faq
```

```text
Copied block-signup, block-pricing, block-faq into src/components/editora

  + src/components/editora/blocks/block-faq.tsx
  + src/components/editora/blocks/block-pricing.tsx
  + src/components/editora/blocks/block-signup.tsx

3 create

They need @editora/ui-react:
  npm install @editora/ui-react
```

Each block is one file, and it uses only `react` and `@editora/ui-react`. The CLI installs `@editora/ui-react` for you (or prints the command with `--no-install`). It also writes `editora.json`, which remembers the folder and a hash of every file it wrote. `npx @editora/cli list block` shows all 13 blocks.

## 2. Use them

```tsx
import { SignupBlock } from './components/editora/blocks/block-signup';
import { PricingBlock } from './components/editora/blocks/block-pricing';
import { FaqBlock } from './components/editora/blocks/block-faq';

export function LandingPage() {
  return (
    <main>
      <PricingBlock currency="EUR" onChoose={(plan, billing) => startCheckout(plan.id, billing)} />
      <FaqBlock contactHref="/contact" />
      <SignupBlock onSubmit={async (values) => { await api.signUp(values); }} />
    </main>
  );
}
```

Blocks take props for what changes most often (`plans`, `items`, `onSubmit`, `currency`). Everything else is yours to edit in the file.

## 3. Change a block

Open `src/components/editora/blocks/block-pricing.tsx` and change what you like: the plans, the wording, the layout. For example, change the highlighted plan's badge:

```tsx
{plan.highlighted ? <Badge tone="brand">Most popular</Badge> : null}
```

becomes

```tsx
{plan.highlighted ? <Badge tone="success">Best value</Badge> : null}
```

The file is now yours. Running `add` again later never overwrites a file you changed.

## 4. See what changed: `editora diff`

```bash
npx @editora/cli diff
```

```text
Copied components: block-faq, block-pricing, block-signup

  = src/components/editora/blocks/block-faq.tsx
  * src/components/editora/blocks/block-pricing.tsx  (you changed it)
  = src/components/editora/blocks/block-signup.tsx

--- src/components/editora/blocks/block-pricing.tsx (yours)
+++ src/components/editora/blocks/block-pricing.tsx (upstream)
@@ -42,7 +42,7 @@
             <Card.Header>
               <Flex style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                 <Heading level={3} size="lg">{plan.name}</Heading>
-                {plan.highlighted ? <Badge tone="success">Best value</Badge> : null}
+                {plan.highlighted ? <Badge tone="brand">Most popular</Badge> : null}
               </Flex>
               <Text variant="muted">{plan.description}</Text>
             </Card.Header>

2 up-to-date, 1 local
```

`diff` compares three versions of each file: what was copied, what the file is now, and what copying again would write. So it can tell your edits apart from changes upstream:

| Mark | Meaning | What to do |
| --- | --- | --- |
| `=` | Up to date | Nothing |
| `~` | Upstream changed it, you did not | `npx @editora/cli add <name>` updates it |
| `*` | You changed it | Nothing: it is yours |
| `!` | Both changed it | Merge by hand from the diff, or `--overwrite` to take upstream |
| `-` | You deleted it | Copy again if you want it back |
| `+` | Upstream needs a new file | `npx @editora/cli add <name>` adds it |

After upgrading the CLI (which brings newer sources), run `diff`, then `add` for the blocks you want to update. Files you changed are kept.

## 5. Check copies in CI

```yaml
# .github/workflows/ci.yml
- run: npx @editora/cli diff --check
```

`--check` exits with 1 when any file differs from its source, so a pull request cannot quietly change a copied file. If editing copies is fine for your team, use it on a schedule to hear about upstream updates instead.

## 6. Share your own components: a registry

Your team can publish its own components the same way. Put them in a folder (`Badge.tsx`, `block-hero.tsx`, a file that defines `<acme-rating>` …) and build an index:

```bash
npx @editora/cli registry build ./registry --name acme
```

Serve the folder, with the `registry.json` it wrote, from any static host. In another project:

```bash
npx @editora/cli add Badge block-hero --copy --registry https://acme.example.com/registry/registry.json
```

Imports are followed, files are checked against their hashes, and `diff` works on these copies too. See the [CLI reference](../reference/cli.md) for every option, and [Blocks](../ui-react/blocks.md) for the list of blocks.
