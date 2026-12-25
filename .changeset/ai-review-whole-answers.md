---
'@editora/ai-review': minor
---

An answer that is not complete is now an error instead of a suggestion to delete the rest. The OpenAI-compatible and Ollama providers notice when the connection ends before the service says that it is done, and when the length limit cuts the answer. `createAIReviewHandler` tells clients that ask for it where an answer ends, and `createProxyProvider` asks. Older servers and clients keep working together with new ones. Providers of your own can call `request.onComplete()`.
