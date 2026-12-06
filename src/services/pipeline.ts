import RNFS from 'react-native-fs';
import type { Caption, Clip, Credentials, Moment, Project, Transcript } from '../types';
import { bound } from '../utils/format';
import { openLocalTranscriber, TemporaryError } from './ai/providers';
import { narrateSpeech, transcribeSpeech } from './ai/speech';
import { chooseMoments } from './ai/moments';
import { device, ffmpeg, findCuts, makeFrames, probe, remove, temp, work } from './video/device';
import { renderArgs, subtitleFile, timedWords, tempo } from './video/render';

export const steps = [
  'Extracting audio', 'Transcribing dialogue', 'Analysing key moments', 'Creating vertical clips',
  'Adding narration', 'Burning subtitles', 'Done',
];
export type Update = (stage: number, percent: number, detail: string) => void;

const jsonRead = async <T,>(path: string): Promise<T | undefined> => {
  if (!(await RNFS.exists(path))) return;
  try { return JSON.parse(await RNFS.readFile(path)); } catch { return; }
};
const jsonWrite = async (path: string, data: unknown) => {
  const staging = path + '.new';
  await RNFS.writeFile(staging, JSON.stringify(data));
  await RNFS.moveFile(staging, path);
};
const audioArgs = (project: Project, from: number, seconds: number, wav: string) => [
  '-y', '-ss', String(from), '-i', project.source, '-map', '0:a:' + (project.audioTrack ?? 0), '-t', String(seconds),
  '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav,
];
const excerpt = (transcript: Caption[], start: number, end: number) =>
  transcript.filter(item => item.end > start && item.start < end);
const relative = (lines: Caption[], start: number, end: number): Caption[] =>
  excerpt(lines, start, end).map(item => ({ ...item, start: Math.max(0, item.start - start), end: Math.min(end, item.end) - start }));

async function episodeTranscript(project: Project, keys: Credentials, update: Update): Promise<Transcript> {
  const result: Transcript = { segments: [], words: [] };
  if (!project.hasAudio) return result;
  const chunkLength = 90;
  const cachePrefix = keys.provider === 'Local' ? '/english-transcript-' : '/english-transcript-' + keys.provider + '-';
  const chunks = Math.ceil(project.duration / chunkLength);
  let localContext: Awaited<ReturnType<typeof openLocalTranscriber>> | undefined;

  try {
    for (let i = 0; i < chunks; i++) {
      const cache = work(project.id) + cachePrefix + i + '.json';
      const start = i * chunkLength;
      let sample = await jsonRead<Transcript>(cache);
      if (!sample) {
        const wav = temp(project.id) + '/audio.wav';
        const progressAt = (fraction: number) => Math.round(3 + 27 * (i + fraction) / chunks);
        update(0, progressAt(0), 'Audio part ' + (i + 1) + ' of ' + chunks);
        try {
          await ffmpeg(audioArgs(project, start, Math.min(project.duration - start, chunkLength), wav));
          update(1, progressAt(0.1), 'Speech part ' + (i + 1) + ' of ' + chunks);
          if (keys.provider === 'Local') localContext ??= await openLocalTranscriber();
          sample = await transcribeSpeech(wav, keys, percent => update(1, progressAt(0.1 + 0.9 * percent / 100),
            'Translating speech · part ' + (i + 1) + '/' + chunks + ' · ' + percent + '%'), localContext);
          await jsonWrite(cache, sample);
        } finally { await remove(wav); }
      }
      for (const field of ['segments', 'words'] as const) {
        result[field].push(...sample[field].map(line => ({ ...line, start: line.start + start, end: line.end + start })));
      }
    }
  } finally {
    await localContext?.release();
  }
  return result;
}

export type Edit = Pick<Clip, 'voice' | 'subtitleStyle' | 'subtitlePosition'>;
export async function renderClip(project: Project, moment: Moment, keys: Credentials, transcript: Transcript, update: Update, edit?: Edit, index = 0, total = 1, reuseVoice?: boolean): Promise<Clip> {
  const duration = moment.end - moment.start;
  const options = { ...project.settings, ...edit };
  const subtitlePosition = edit?.subtitlePosition ?? 'Lower';
  const shortName = project.name.replace(/[^\p{L}\p{N}_-]/gu, '_').slice(0, 70) || 'Episode';
  const fileName = 'ClipAI_' + shortName + '_Clip' + String(moment.id).padStart(2, '0') + '_' + Math.round(duration) + 's.mp4';
  const directory = work(project.id);
  const scratch = temp(project.id);
  const publishDir = directory + '/clip-' + moment.id + '-' + Date.now();
  await RNFS.mkdir(scratch);
  await RNFS.mkdir(publishDir);
  const draft = scratch + '/render.mp4';
  const file = publishDir + '/' + fileName;
  const thumbnail = publishDir + '/thumbnail.jpg';
  const voiceFile = directory + '/voice-' + moment.id + '.wav';
  const voiceDraft = scratch + '/voice.wav';
  const captionFile = scratch + '/captions.ass';
  const aligned = scratch + '/speech.wav';
  const base = Math.round(55 + 43 * index / total);
  const share = 43 / total;
  const detail = 'Clip ' + (index + 1) + ' of ' + total;
  let newVoice = false;
  let frames: { at: number; path: string }[] = [];
  try {
    update(3, base, detail);
    let faceCenter: number | null = null;
    if (project.width > project.height * 1.4) {
      try {
        frames = await makeFrames(project.source, moment.start, moment.end, scratch, 3);
        faceCenter = await device.faceCenter(frames.map(frame => frame.path));
      } catch (error) {
        console.warn('Using the full frame for this clip:', error);
      }
    }
    let voice: string | undefined;
    let voiceSpeed = 1;
    let captions: Caption[] = [];
    const lines = relative(transcript.segments, moment.start, moment.end);
    if (options.narration) {
      update(4, base + Math.round(share * 0.08), detail);
      if (reuseVoice && await RNFS.exists(voiceFile)) voice = voiceFile;
      else {
        await narrateSpeech(moment.script, voiceDraft, options.voice, keys);
        voice = voiceDraft;
        newVoice = true;
      }
      const voiceInfo = await probe(voice);
      if (!Number.isFinite(voiceInfo.duration) || voiceInfo.duration <= 0) throw new Error('Narration audio could not be read.');
      voiceSpeed = Math.max(1, voiceInfo.duration / (duration - 0.4));
      if (options.subtitles) {
        await ffmpeg(['-y', '-i', voice, '-af', tempo(voiceSpeed), '-t', String(duration), '-ar', '16000', '-ac', '1', aligned]);
        const spoken = await transcribeSpeech(aligned, keys);
        captions = relative(spoken.words.length ? spoken.words : timedWords(spoken.segments), 0, duration);
        if (!captions.length) throw new Error('Could not align the narration to subtitles. Retry this clip.');
      }
    } else if (options.subtitles && lines.length) {
      captions = timedWords(lines);
    }
    if (captions.length) await RNFS.writeFile(captionFile, subtitleFile(captions, options.subtitleStyle, subtitlePosition, duration, 'Roboto'));
    update(5, base + Math.round(share * 0.2), detail);
    // Android's Noto fonts include fallbacks for names and Hindi captions.
    await ffmpeg(renderArgs({
      source: project.source, target: draft, from: moment.start, duration, hasAudio: project.hasAudio, audioTrack: project.audioTrack,
      faceCenter: faceCenter ?? undefined, voice, voiceSpeed, captions: captions.length ? captionFile : undefined,
      fonts: captions.length ? await device.fonts() : undefined, quality: options.quality,
    }), ms => update(5, base + Math.round(share * (0.2 + 0.75 * bound(ms / (duration * 1000), 0, 1))), detail));
    await ffmpeg(['-y', '-ss', String(duration / 2), '-i', draft, '-frames:v', '1', '-threads', '1', thumbnail]);
    await RNFS.moveFile(draft, file);
    if (newVoice) await RNFS.moveFile(voiceDraft, voiceFile);
    return { ...moment, file, thumbnail, voice: options.voice, subtitleStyle: options.subtitleStyle, subtitlePosition,
      snippet: captions.slice(0, 22).map(line => line.text).join(' ') || lines.slice(0, 2).map(line => line.text).join(' ') };
  } catch (error) {
    await remove(publishDir);
    throw error;
  } finally {
    await Promise.all([draft, voiceDraft, captionFile, aligned, ...frames.map(frame => frame.path)].map(remove));
  }
}

export async function loadTranscript(project: Project): Promise<Transcript> {
  const path = work(project.id) + '/english-full-transcript.json';
  return (await jsonRead<Transcript>(path)) ?? { segments: [], words: [] };
}

export async function runProject(project: Project, keys: Credentials, update: Update, checkpoint: (value: Project) => Promise<void>) {
  const directory = work(project.id);
  const scratch = temp(project.id);
  await RNFS.mkdir(scratch);
  const remaining = Math.max(1, project.settings.count - project.clips.length);
  const space = await RNFS.getFSInfo();
  if (space.freeSpace < Math.max(300 * 1024 ** 2, remaining * project.settings.length * 1.25 * 1024 ** 2)) {
    throw new Error('Free up storage before creating shorts.');
  }
  let moments = await jsonRead<Moment[]>(directory + '/english-moments.json');
  let transcript = await jsonRead<Transcript>(directory + '/english-full-transcript.json');
  if (!transcript) {
    transcript = await episodeTranscript(project, keys, update);
    await jsonWrite(directory + '/english-full-transcript.json', transcript);
  }
  if (!moments) {
    update(2, 30, 'Finding visual scene changes');
    let cuts = await jsonRead<number[]>(directory + '/cuts.json');
    if (!cuts) {
      cuts = await findCuts(project.source, progress => update(2, 30 + Math.round(10 * progress), 'Finding visual scene changes'), project.duration);
      await jsonWrite(directory + '/cuts.json', cuts);
    }
    update(2, 42, 'Ranking scenes by hook, emotion and payoff');
    moments = await chooseMoments(transcript.segments, cuts, project.duration, project.settings, keys,
      progress => update(2, 42 + Math.round(progress * 13), 'Ranking scenes'));
    if (!moments.length) throw new Error('No usable scenes were identified. Try a source with clear dialogue.');
    await jsonWrite(directory + '/english-moments.json', moments);
  }
  const failures: string[] = [];
  for (const [index, moment] of moments.entries()) {
    if (project.clips.some(clip => clip.id === moment.id)) continue;
    try {
      const clip = await renderClip(project, moment, keys, transcript, update, undefined, index, moments.length);
      project = { ...project, clips: [...project.clips, clip].sort((a, b) => a.id - b.id) };
      await checkpoint(project);
    } catch (error) {
      if (error instanceof TemporaryError) throw error;
      const detail = error instanceof Error ? error.message : String(error);
      failures.push('Clip ' + moment.id + ': ' + detail.slice(0, 240));
    }
  }
  await remove(scratch);
  if (failures.length) throw new Error(failures.join('\n'));
  update(6, 100, 'Shorts are ready');
  await checkpoint({ ...project, status: 'ready', error: moments.length < project.settings.count
    ? 'Found ' + moments.length + ' distinct moments for this source and clip length.' : undefined });
}
