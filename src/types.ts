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
export type Credentials = { provider: 'Local' | 'Groq' | 'OpenRouter'; Groq: string; OpenRouter: string };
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
