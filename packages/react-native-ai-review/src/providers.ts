import { createOllamaProvider as ollama } from '../../ai-review/src/providers/ollama';
import { createOpenAICompatibleProvider as openAI } from '../../ai-review/src/providers/openai';
import { createProxyProvider as proxy } from '../../ai-review/src/providers/proxy';
import type { FetchLike } from '../../ai-review/src/providers/types';
import { streamingFetch } from './fetch';
import type { AIProvider } from './types';

/** `fetch`, or one like it that streams, such as the one from `expo/fetch`. */
export type FetchFunction = (url: string, init?: any) => Promise<any>;

export interface ServerProviderOptions {
  /** The address of your endpoint, made with `createAIReviewHandler` from `@editora/ai-review/server`. */
  url: string;
  /** Which provider the server should use, when it offers several. */
  provider?: string;
  model?: string;
  /** Sent with every request, for example who is signed in. */
  headers?: Record<string, string>;
  /** A key the user typed in. The server must allow it with `allowClientKeys`. */
  apiKey?: string;
  fetch?: FetchFunction;
}

export interface OpenAIProviderOptions {
  /** The address before `/chat/completions`. Default: OpenAI's own. */
  baseUrl?: string;
  model: string;
  /** Only a key the user typed in: a key built into an app can be read by anyone who has the app. */
  apiKey?: string;
  headers?: Record<string, string>;
  /** Added to the request, for example `{ reasoning_effort: 'low' }`. */
  extraBody?: Record<string, unknown>;
  fetch?: FetchFunction;
}

export interface OllamaProviderOptions {
  /** The computer Ollama runs on, as the phone sees it, for example `http://192.168.1.20:11434`. */
  baseUrl: string;
  model: string;
  apiKey?: string;
  headers?: Record<string, string>;
  fetch?: FetchFunction;
}

const withFetch = (custom?: FetchFunction) => ({ fetch: (custom ?? streamingFetch) as unknown as FetchLike });

/** Through your own server, which holds the keys. The one to use in an app that you publish. */
export function createServerProvider(options: ServerProviderOptions): AIProvider {
  return proxy({ ...options, ...withFetch(options.fetch) });
}

/** Any service that speaks the OpenAI chat API, with the user's own key. */
export function createOpenAIProvider(options: OpenAIProviderOptions): AIProvider {
  return openAI({ ...options, ...withFetch(options.fetch) });
}

/** Ollama on a computer in the same network, for trying things out. */
export function createOllamaProvider(options: OllamaProviderOptions): AIProvider {
  return ollama({ ...options, ...withFetch(options.fetch) });
}
