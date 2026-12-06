import RNFS from 'react-native-fs';
import { initLlama } from 'llama.rn';
import { initWhisper } from 'whisper.rn';
import { providerModels, type Credentials, type Transcript } from '../../types';
import { models } from '../models';
import { checkPaused } from '../pause';
import { jsonText } from '../../utils/format';

export const cloudEndpoints = {
  Groq: 'https://api.groq.com/openai/v1/',
  OpenRouter: 'https://openrouter.ai/api/v1/',
  OpenAI: 'https://api.openai.com/v1/',
  Gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/',
};

export function cloudKey(keys: Credentials, provider: keyof typeof cloudEndpoints) {
  const key = keys[provider]?.trim();
  if (!key) throw new Error('Save your ' + provider + ' API key in Settings.');
  return key;
}

export class TemporaryError extends Error {}
export async function request(url: string, init: RequestInit, attempts = 3, timeoutMs = 180_000): Promise<Response> {
  const pauseSignal = init.signal;
  let failure = new TemporaryError('Connection interrupted. Reconnect and resume the project.');
  for (let attempt = 0; attempt < attempts; attempt++) {
    checkPaused(pauseSignal ?? undefined);
    const controller = new AbortController();
    const abort = () => controller.abort();
    pauseSignal?.addEventListener('abort', abort);
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      checkPaused(pauseSignal ?? undefined);
      if (response.ok) return response;
      if (response.status !== 429 && response.status < 500) {
        const details = await response.json().catch(() => null);
        const message = details?.error?.message || details?.detail?.message;
        throw new Error(message || 'Provider rejected the request (HTTP ' + response.status + ').');
      }
      failure = new TemporaryError('The provider is busy or rate limited. Resume when it is available (HTTP ' + response.status + ').');
    } catch (error) {
      checkPaused(pauseSignal ?? undefined);
      if (error instanceof Error && error.name === 'AbortError') {
        failure = new TemporaryError('The provider did not respond in time. Resume processing to try again.');
      } else if (!(error instanceof TypeError)) throw error;
    } finally {
      clearTimeout(timeout);
      pauseSignal?.removeEventListener('abort', abort);
    }
    if (attempt + 1 < attempts) await new Promise<void>(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
  }
  throw failure;
}


export async function openLocalTranscriber() {
  if (!await RNFS.exists(models.Whisper.file)) throw new Error('Download multilingual Whisper in Settings.');
  return initWhisper({filePath: models.Whisper.file, useGpu: false});
}

export async function transcribe(path: string, progress?: (value: number) => void,
  context?: Awaited<ReturnType<typeof openLocalTranscriber>>, signal?: AbortSignal): Promise<Transcript> {
  const ctx = context ?? await openLocalTranscriber();
  try {
    checkPaused(signal);
    const job = ctx.transcribe(path, {translate: true, language: 'auto', maxThreads: 3, onProgress: progress});
    const stop = () => { void job.stop().catch(() => {}); };
    signal?.addEventListener('abort', stop);
    const result = await job.promise.finally(() => signal?.removeEventListener('abort', stop));
    checkPaused(signal);
    const segments = result.segments.map(s => ({start: s.t0 / 100, end: s.t1 / 100, text: s.text.trim()}))
      .filter(s => s.end > s.start && s.text);
    return {segments, words: []};
  } finally {
    if (!context) await ctx.release();
  }
}

// Loading the 1 GB Qwen model takes several seconds, so one context is shared across calls
// and released after a short idle period (or explicitly when a run ends) to free memory for FFmpeg.
type LlamaContext = Awaited<ReturnType<typeof initLlama>>;
let llama: Promise<LlamaContext> | undefined;
let llamaQueue: Promise<unknown> = Promise.resolve();
let llamaIdle: ReturnType<typeof setTimeout> | undefined;
export async function releaseLocalModels() {
  if (llamaIdle) clearTimeout(llamaIdle);
  llamaIdle = undefined;
  const pending = llama;
  llama = undefined;
  await llamaQueue.catch(() => {});
  await (await pending?.catch(() => undefined))?.release().catch(() => {});
}
async function localChat(messages: {role: string; content: string}[], signal?: AbortSignal) {
  if (!await RNFS.exists(models.Qwen.file)) throw new Error('Download Qwen in Settings or select a hosted provider.');
  const run = llamaQueue.catch(() => {}).then(async () => {
    if (llamaIdle) clearTimeout(llamaIdle);
    llama ??= initLlama({model: models.Qwen.file, n_ctx: 6144, n_threads: 4}).catch(error => { llama = undefined; throw error; });
    const ctx = await llama;
    try {
      checkPaused(signal);
      const stop = () => { void ctx.stopCompletion().catch(() => {}); };
      signal?.addEventListener('abort', stop);
      const result = await ctx.completion({messages, n_predict: 2600, temperature: 0.2, stop: ['<|im_end|>', '<|endoftext|>']})
        .finally(() => signal?.removeEventListener('abort', stop));
      checkPaused(signal);
      return jsonText(result.text);
    } finally {
      llamaIdle = setTimeout(() => { void releaseLocalModels(); }, 45_000);
    }
  });
  llamaQueue = run;
  return run;
}

export async function chat(keys: Credentials, instruction: string, input: string, fastGemini = false, signal?: AbortSignal): Promise<string> {
  const messages = [{role: 'system', content: instruction}, {role: 'user', content: input}];
  if (keys.provider === 'Local') return localChat(messages, signal);
  return hostedChat(keys, keys.provider, messages, false, fastGemini, signal);
}

export async function testHostedConnection(keys: Credentials) {
  const provider = keys.provider;
  if (provider === 'Local') throw new Error('Select a hosted provider to test a connection.');
  await hostedChat(keys, provider, [{role: 'user', content: 'Reply with the word OK.'}], true);
}

type ImagePart = {type: 'image_url'; image_url: {url: string}};
type TextPart = {type: 'text'; text: string};
type ChatMessage = {role: string; content: string | (TextPart | ImagePart)[]};

export async function reviewGeminiScenes(keys: Credentials, instruction: string,
  scenes: ({frames: {at: number; data: string}[]} & Record<string, unknown>)[], signal?: AbortSignal) {
  const content: (TextPart | ImagePart)[] = [];
  for (const {frames, ...scene} of scenes) {
    content.push({type: 'text', text: JSON.stringify(scene)});
    for (const frame of frames) {
      content.push({type: 'text', text: 'Scene ' + scene.id + ', still at ' + frame.at.toFixed(1) + ' seconds'});
      content.push({type: 'image_url', image_url: {url: 'data:image/jpeg;base64,' + frame.data}});
    }
  }
  return hostedChat(keys, 'Gemini', [{role: 'system', content: instruction}, {role: 'user', content}], false, true, signal);
}

async function hostedChat(keys: Credentials, provider: keyof typeof cloudEndpoints,
  messages: ChatMessage[], test = false, fastGemini = false, signal?: AbortSignal): Promise<string> {
  const key = cloudKey(keys, provider);
  const endpoint = cloudEndpoints[provider];
  const modelConfig = provider === 'OpenRouter' ? undefined : providerModels[provider];
  const model = modelConfig ? (keys[modelConfig.field] ?? modelConfig.defaultModel) : 'nvidia/nemotron-3-ultra-550b-a55b:free';
  try {
    const response = await request(endpoint + 'chat/completions', {
      method: 'POST', signal, headers: {Authorization: 'Bearer ' + key, 'Content-Type': 'application/json'},
      body: JSON.stringify({messages, model, temperature: 0.35, ...(test ? {max_tokens: 512} : {}), ...(fastGemini ? {reasoning_effort: 'low'} : {}),
        // JSON mode removes most malformed replies and the repair requests they used to need.
        ...(!test && provider !== 'OpenRouter' ? {response_format: {type: 'json_object'}} : {})}),
    }, test || fastGemini ? 1 : 3, test ? 20_000 : fastGemini ? 75_000 : undefined);
    const result = await response.json();
    const text = result.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text.trim()) throw new Error(provider + ' returned an empty response.');
    return test ? text.trim() : jsonText(text);
  } catch (error) {
    if (!test || !(error instanceof Error)) throw error;
    const safeMessage = error.message.split(key).join('[redacted]');
    throw new Error(safeMessage.replace(/ Reconnect and resume the project\.| Resume when it is available| Resume processing to try again\./g, ''));
  }
}
