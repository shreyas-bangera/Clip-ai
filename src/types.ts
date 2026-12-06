export type SubtitleStyle = 'Karaoke' | 'White' | 'Yellow';
export type Voice = 'Cute' | 'Warm' | 'Energetic' | 'Deep' | 'Bright';
export const momentTypes = {
  Romance: 'A confession, romantic tension, attraction, or an affectionate turning point.',
  Flirting: 'Teasing, playful banter, lingering eye contact, or someone getting flustered by the other person.',
  'Kiss / Skinship': 'A kiss, near-kiss, back hug, hand-holding, or a sudden close moment that changes the mood.',
  Jealousy: 'A shift in behavior when a rival gets attention, including silence, awkward deflection, or a guarded reaction.',
  'Love triangle': 'A second lead, rival, or ex complicating the relationship, or someone choosing between two people.',
  Protective: 'Someone stepping in, rescuing, defending, or quietly taking care of the person they like.',
  Funny: 'A joke, awkward misunderstanding, comic reaction, or reversal with a clear payoff.',
  'Awkward / Cringe': 'Embarrassment, a secret almost exposed, a wrong assumption, or a reaction the character cannot hide.',
  Emotional: 'Vulnerability, grief, regret, heartbreak, or a meaningful relief.',
  Heartwarming: 'A small act of care, reconciliation, support, or a reunion.',
  'Friendship / Family': 'Loyalty between friends, siblings, or parents, including teasing, sacrifice, or support.',
  Badass: 'A character standing up for themselves, a comeback line, a power move, or a satisfying win.',
  Conflict: 'A confrontation, betrayal, rivalry, or escalating argument.',
  'Plot twist': 'A reveal that changes what the audience understands.',
  Suspense: 'An imminent discovery, risky decision, or tense wait with real stakes.',
  Cliffhanger: 'An unresolved ending beat, a shocking last line, or a moment that makes viewers need the next scene.',
} as const;
export type MomentType = keyof typeof momentTypes;
export type Framing = 'Center crop' | 'Fit with blur';
export type NarrationEngine = 'Automatic' | 'Gemini' | 'Groq' | 'Marmalade' | 'RHVoice';
/** The visual and caption treatment of a short. Auto picks one from the moment types. */
export type EditStyle = 'Auto' | 'Romantic' | 'Funny' | 'Dramatic' | 'Clean';
export type Look = Exclude<EditStyle, 'Auto'>;
/** The personality of the narration script. */
export type NarrationTone = 'Auto' | 'Cute' | 'Bestie' | 'Dramatic' | 'Calm';
const romanticTypes: readonly MomentType[] = ['Romance', 'Flirting', 'Kiss / Skinship', 'Heartwarming', 'Protective'];
const funnyTypes: readonly MomentType[] = ['Funny', 'Awkward / Cringe', 'Jealousy'];
const dramaticTypes: readonly MomentType[] = ['Conflict', 'Plot twist', 'Suspense', 'Cliffhanger', 'Badass', 'Love triangle', 'Emotional'];
export function resolveLook(style: EditStyle | undefined, types: readonly MomentType[] = []): Look {
  if (style && style !== 'Auto') return style;
  // The first listed type is the model's primary label, so it decides ties.
  for (const type of types) {
    if (romanticTypes.includes(type)) return 'Romantic';
    if (funnyTypes.includes(type)) return 'Funny';
    if (dramaticTypes.includes(type)) return 'Dramatic';
  }
  return 'Clean';
}
export type Options = {
  count: number; length: number; style: string; voice: Voice; narration: boolean;
  language: 'English' | 'Hindi'; subtitles: boolean; subtitleStyle: SubtitleStyle;
  quality: 'High' | 'Medium' | 'Fast';
  momentTypes?: MomentType[]; muteOriginalAudio?: boolean; reviewFrames?: boolean; sceneRequests?: string[]; recap?: boolean; framing?: Framing;
  editStyle?: EditStyle; tone?: NarrationTone; hookOverlay?: boolean;
};
export const defaults: Options = {
  count: 5, length: 45, style: 'Drama', voice: 'Cute', narration: true,
  language: 'English', subtitles: true, subtitleStyle: 'Karaoke', quality: 'Medium',
  momentTypes: [], muteOriginalAudio: false, reviewFrames: false,
  framing: 'Center crop', editStyle: 'Auto', tone: 'Cute', hookOverlay: true,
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
  editStyle?: Look;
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
  /** IDs of shorts the user deleted, so resuming never renders them again and new IDs never reuse them. */
  removedClipIds?: number[];
};
