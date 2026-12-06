export type SubtitleStyle = 'Karaoke' | 'White' | 'Yellow';
export type Voice = 'Warm' | 'Energetic' | 'Deep' | 'Bright';
export type Options = {
  count: number; length: number; style: string; voice: Voice; narration: boolean;
  language: 'English' | 'Hindi'; subtitles: boolean; subtitleStyle: SubtitleStyle;
  quality: 'High' | 'Medium' | 'Fast';
};
export const defaults: Options = {
  count: 5, length: 45, style: 'Drama', voice: 'Warm', narration: true,
  language: 'English', subtitles: true, subtitleStyle: 'Karaoke', quality: 'Medium',
};
export const groqModelLabels = {
  'openai/gpt-oss-20b': 'GPT-OSS 20B',
  'openai/gpt-oss-120b': 'GPT-OSS 120B',
  'llama-3.1-8b-instant': 'Llama 3.1 8B',
  'llama-3.3-70b-versatile': 'Llama 3.3 70B',
} as const;
export type GroqModel = keyof typeof groqModelLabels;
export const defaultGroqModel: GroqModel = 'openai/gpt-oss-20b';
export type Credentials = {
  provider: 'Local' | 'Groq' | 'OpenRouter';
  Groq: string;
  OpenRouter: string;
  groqModel?: GroqModel;
};
export type Caption = { start: number; end: number; text: string };
export type Transcript = { segments: Caption[]; words: Caption[] };
export type Moment = {
  id: number; title: string; start: number; end: number; score: number;
  hook: string; reason: string; script: string; keywords: string[];
};
export type Clip = Moment & {
  file: string; thumbnail: string; voice: Voice; subtitleStyle: SubtitleStyle;
  subtitlePosition: 'Lower' | 'Middle'; snippet: string;
};
export type Project = {
  id: string; name: string; source: string; duration: number; size: number;
  width: number; height: number; hasAudio: boolean; created: number;
  audioTrack?: number; audioTracks?: {index: number; label: string}[];
  settings: Options; status: 'processing' | 'paused' | 'ready'; clips: Clip[];
  error?: string;
};
