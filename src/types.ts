export type SubtitleStyle = 'Karaoke' | 'White' | 'Yellow';
export type Voice = 'Warm' | 'Energetic' | 'Deep' | 'Bright';
export const momentTypes = {
  Romance: 'A confession, romantic tension, attraction, or an affectionate turning point.',
  Jealousy: 'A shift in behavior when a rival gets attention, including silence, awkward deflection, or a guarded reaction.',
  Funny: 'A joke, awkward misunderstanding, comic reaction, or reversal with a clear payoff.',
  Emotional: 'Vulnerability, grief, regret, heartbreak, or a meaningful relief.',
  Heartwarming: 'A small act of care, reconciliation, support, or a reunion.',
  Conflict: 'A confrontation, betrayal, rivalry, or escalating argument.',
  'Plot twist': 'A reveal that changes what the audience understands.',
  Suspense: 'An imminent discovery, risky decision, or tense wait with real stakes.',
} as const;
export type MomentType = keyof typeof momentTypes;
export type Framing = 'Center crop' | 'Fit with blur';
export type NarrationEngine = 'Automatic' | 'Marmalade' | 'RHVoice';
export type Options = {
  count: number; length: number; style: string; voice: Voice; narration: boolean;
  language: 'English' | 'Hindi'; subtitles: boolean; subtitleStyle: SubtitleStyle;
  quality: 'High' | 'Medium' | 'Fast';
  momentTypes?: MomentType[]; muteOriginalAudio?: boolean; reviewFrames?: boolean; sceneRequests?: string[]; recap?: boolean; framing?: Framing;
};
export const defaults: Options = {
  count: 5, length: 45, style: 'Drama', voice: 'Warm', narration: true,
  language: 'English', subtitles: true, subtitleStyle: 'Karaoke', quality: 'Medium',
  momentTypes: [], muteOriginalAudio: false, reviewFrames: false,
};
export const sceneRequestsFor = (options: Options) => (options.sceneRequests ?? []).map(value => value.trim()).filter(Boolean);
export const targetShortCount = (options: Options) => sceneRequestsFor(options).length || options.count;

export const groqModelLabels = {
  'openai/gpt-oss-20b': 'GPT-OSS 20B',
  'openai/gpt-oss-120b': 'GPT-OSS 120B',
  'llama-3.1-8b-instant': 'Llama 3.1 8B',
  'llama-3.3-70b-versatile': 'Llama 3.3 70B',
} as const;
export const providerModels = {
  Groq: { field: 'groqModel', defaultModel: 'openai/gpt-oss-20b', labels: groqModelLabels },
  OpenAI: { field: 'openAIModel', defaultModel: 'gpt-4.1-mini', labels: {
    'gpt-4.1-mini': 'GPT-4.1 mini',
    'gpt-4.1-nano': 'GPT-4.1 nano',
  } },
  Gemini: { field: 'geminiModel', defaultModel: 'gemini-3.1-flash-lite', labels: {
    'gemini-3.1-flash-lite': 'Gemini 3.1 Flash-Lite',
    'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite',
    'gemini-3.6-flash': 'Gemini 3.6 Flash',
    'gemini-3.8-flash': 'Gemini 3.8 Flash',
    'gemini-4-hydrogen': 'Gemini 4 Hydrogen',
    'gemini-4-neon': 'Gemini 4 Neon',
    'gemini-4-carbon': 'Gemini 4 Carbon',
  } },
} as const;
export const aiProviders = ['Local', 'Groq', 'OpenRouter', 'OpenAI', 'Gemini'] as const;
export type Credentials = {
  provider: typeof aiProviders[number];
  Groq: string;
  OpenRouter: string;
  OpenAI?: string;
  Gemini?: string;
  transcription?: 'Provider' | 'Whisper';
  narrationEngine?: NarrationEngine;
  groqModel?: string;
  openAIModel?: string;
  geminiModel?: string;
};
export type Caption = { start: number; end: number; text: string; speaker?: string };
export type Transcript = { segments: Caption[]; words: Caption[] };
export type Moment = {
  id: number; title: string; start: number; end: number; score: number;
  hook: string; reason: string; script: string; keywords: string[];
  types?: MomentType[]; sceneRequestId?: number; evidence?: { at: number; detail: string };
};
export type Clip = Moment & {
  file: string; thumbnail: string; voice: Voice; subtitleStyle: SubtitleStyle;
  subtitlePosition: 'Lower' | 'Middle'; snippet: string; muteOriginalAudio?: boolean; recap?: boolean; framing?: Framing;
};
export type EpisodeContext = {
  title: string; season: number; number: number; showId?: number;
  summary?: string; summaryOrigin?: 'manual' | 'lookup'; characters?: string[]; sources?: {label: string; url: string}[];
  lookupAttempted?: boolean;
};

export type Project = {
  id: string; name: string; source: string; duration: number; size: number;
  width: number; height: number; hasAudio: boolean; created: number;
  audioTrack?: number; audioTracks?: {index: number; label: string}[];
  settings: Options; status: 'processing' | 'paused' | 'ready'; clips: Clip[];
  error?: string;
  processingMs?: number;
  episode?: EpisodeContext;
  momentSearch?: {id: string; firstClipId: number};
};
