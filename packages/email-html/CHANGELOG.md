# @editora/email-html

## 0.1.1

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.

## 0.1.0

### Minor Changes

- 3303641: New package: turn rich-text editor HTML into email-safe HTML (inline styles, table layout, Outlook fixes, bulletproof buttons, sized images) plus a plain-text version, with warnings for content email clients will not show. Includes an `email-html` CLI.
