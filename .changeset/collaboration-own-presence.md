---
"@editora/collaboration": patch
---

The provider the plugin creates passes on only its user's own presence, not every cursor move it hears from the server. In a busy room this cuts presence traffic by the number of people in it.
