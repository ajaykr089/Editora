---
"@editora/core": minor
"@editora/react": minor
"@editora/plugins": patch
"@editora/light-code-editor": patch
---

The editor now works on pages with a strict Content-Security-Policy, and inside shadow roots.

- **CSP nonce.** On a page whose policy has no `'unsafe-inline'` for styles, every `<style>` the editor and its plugins added was blocked, so dialogs and panels showed unstyled. They now carry the policy's nonce. Pass it in any of these ways:
  - `<editora-editor nonce="...">`;
  - the React `nonce` prop;
  - `setStyleNonce()` from `@editora/core`;
  - a `<meta property="csp-nonce" nonce="...">` tag, which Vite also reads.

  Styles added before the nonce was known are added again with it.
- **Inline style attributes.** Such a policy also blocks `style="..."` attributes, which the editor's own dialogs use (an element meant to be hidden showed, for example). While a nonce is in use, or once the browser reports a blocked attribute, the editor applies the declarations of its own interface through the CSSOM, which the policy allows. Style attributes in the text being edited are left to the page's policy.
- **Shadow roots.** Styles added to the page's `<head>` did not reach an editor inside a web component, so panels such as comments showed unstyled there. An editor in a shadow root now gets a copy of them, including ones plugins add later. `shareStylesWithRootOf()` from `@editora/core` does the same for your own elements.
- The character, math and emoji dialogs in core no longer put a `<style>` inside their markup.
