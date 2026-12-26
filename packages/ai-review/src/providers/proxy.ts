import { readText } from './streams.js';
import { brokenOff, errorFromResponse, resolveFetch, AIProviderError, type AIProvider, type CompletionRequest, type FetchLike } from './types.js';

export interface ProxyProviderOptions {
  /** Your endpoint built with `createAIReviewHandler` from `@editora/ai-review/server`. */
  url: string;
  /** Which provider the server should use, when it offers several. */
  provider?: string;
  model?: string;
  /** A key the user typed in, forwarded for this request only. The server must opt in with `allowClientKeys`. */
  apiKey?: string;
  headers?: Record<string, string>;
  credentials?: RequestCredentials;
  fetch?: FetchLike;
}

export const CLIENT_KEY_HEADER = 'x-ai-review-key';
/** Set by a server that ends a complete answer with `END_MARK`: without the mark, the connection was lost. */
export const END_HEADER = 'x-ai-review-end';
export const END_MARK = '\u0004';

/** Streams completions through your own server, which holds the provider keys. */
export function createProxyProvider(options: ProxyProviderOptions): AIProvider {
  const doFetch = resolveFetch(options.fetch);

  return {
    id: options.provider ? `proxy:${options.provider}` : 'proxy',
    model: options.model,
    async *stream(request: CompletionRequest) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json', ...options.headers };
      if (options.apiKey) headers[CLIENT_KEY_HEADER] = options.apiKey;

      let response: Response;
      try {
        response = await doFetch(options.url, {
          method: 'POST',
          headers,
          credentials: options.credentials,
          signal: request.signal,
          body: JSON.stringify({
            provider: options.provider,
            model: request.model ?? options.model,
            system: request.system,
            prompt: request.prompt,
            temperature: request.temperature,
            maxTokens: request.maxTokens,
            endMark: true,
          }),
        });
      } catch (error) {
        if (request.signal?.aborted) throw error;
        throw new AIProviderError('proxy', `Could not reach ${options.url}.`);
      }

      // The handler's messages are written for users ("An Ollama API key is required...").
      if (!response.ok || !response.body) throw await errorFromResponse('proxy', response, true);
      let ended = false;
      for await (const text of readText(response.body, request.signal)) {
        ended = text.endsWith(END_MARK);
        const words = ended ? text.slice(0, -1) : text;
        if (words) yield words;
      }
      if (ended) request.onComplete?.();
      // An older server sends no mark, and then nobody can tell.
      if (!ended && !request.signal?.aborted && response.headers?.get(END_HEADER)) throw brokenOff('proxy');
    },
  };
}
