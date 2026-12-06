import RNFS from 'react-native-fs';
import { initLlama } from 'llama.rn';
import { initWhisper } from 'whisper.rn';
import { providerModels, type Credentials, type Transcript } from '../../types';
import { models } from '../models';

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
export async function request(url: string, init: RequestInit, attempts = 3): Promise<Response> {
  let failure = new TemporaryError('Connection interrupted. Reconnect and resume the project.');
  for (let attempt = 0; attempt < attempts; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 180_000);
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      if (response.ok) return response;
      if (response.status !== 429 && response.status < 500) {
        const details = await response.json().catch(() => null);
        const message = details?.error?.message || details?.detail?.message;
        throw new Error(message || 'Provider rejected the request (HTTP ' + response.status + ').');
      }
      failure = new TemporaryError('The provider is busy or rate limited. Resume when it is available (HTTP ' + response.status + ').');
    } catch (error) {
      if (!(error instanceof TypeError) && !(error instanceof Error && error.name === 'AbortError')) throw error;
    } finally {
      clearTimeout(timeout);
    }
    if (attempt + 1 < attempts) await new Promise<void>(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
  }
  throw failure;
}


export async function transcribe(path: string, progress?: (value: number) => void): Promise<Transcript> {
  if (!await RNFS.exists(models.Whisper.file)) throw new Error('Download multilingual Whisper in Settings.');
  const ctx = await initWhisper({filePath: models.Whisper.file, useGpu: false});
  try {
    const result = await ctx.transcribe(path, {translate: true, language: 'auto', maxThreads: 3, onProgress: progress}).promise;
    const segments = result.segments.map(s => ({start: s.t0 / 100, end: s.t1 / 100, text: s.text.trim()}))
      .filter(s => s.end > s.start && s.text);
    return {segments, words: []};
  } finally { await ctx.release(); }
}

export async function chat(keys: Credentials, instruction: string, input: string): Promise<string> {
  const messages = [{role: 'system', content: instruction}, {role: 'user', content: input}];
  if (keys.provider === 'Local') {
    if (!await RNFS.exists(models.Qwen.file)) throw new Error('Download Qwen in Settings or select a hosted provider.');
    const ctx = await initLlama({model: models.Qwen.file, n_ctx: 6144, n_threads: 3});
    try {
      const result = await ctx.completion({messages, n_predict: 2600, temperature: 0.15, stop: ['<|im_end|>', '<|endoftext|>']});
      return result.text.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
    } finally { await ctx.release(); }
  }
  const key = cloudKey(keys, keys.provider);
  const endpoint = cloudEndpoints[keys.provider];
  const modelConfig = keys.provider === 'OpenRouter' ? undefined : providerModels[keys.provider];
  const model = modelConfig ? (keys[modelConfig.field] ?? modelConfig.defaultModel) : 'nvidia/nemotron-3-ultra-550b-a55b:free';
  const response = await request(endpoint + 'chat/completions', {
    method: 'POST', headers: {Authorization: 'Bearer ' + key, 'Content-Type': 'application/json'},
    body: JSON.stringify({messages, model, temperature: 0.2}),
  });
  const result = await response.json();
  if (!result.choices?.[0]?.message?.content) throw new Error(keys.provider + ' returned an empty response.');
  return result.choices[0].message.content.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
}
