import RNFS from 'react-native-fs';
import { resolveLook, sceneRequestsFor, targetShortCount, type Caption, type Clip, type Credentials, type Moment, type Project, type Transcript } from '../types';
import { bound, pool } from '../utils/format';
import { cloudKey, openLocalTranscriber, releaseLocalModels, TemporaryError } from './ai/providers';
import { narrateSpeech, transcribeSpeech, usesLocalWhisper } from './ai/speech';
import { episodeContextKey, resolveEpisode } from './episode';
import { checkPaused } from './pause';
import { countWords, narrationWords, rewriteNarration, speakable } from './ai/narration';
import { chooseMoments, chooseRequestedScenes, refineMomentScripts } from './ai/moments';
import { device, ffmpeg, findCuts, makeFrames, probe, remove, temp, work } from './video/device';
import { alignScript, narrationSpeed, renderArgs, speechSpans, subtitleFile, timedWords, tempo } from './video/render';

export const steps = [
  'Extracting audio', 'Transcribing dialogue', 'Analysing key moments', 'Preparing clips',
  'Adding narration', 'Rendering shorts', 'Done',
];
export type Preview = Pick<Moment, 'title' | 'start' | 'end'> & { image?: string };
export type StepStatus = { percent?: number | 'skipped'; waiting?: boolean; preview?: Preview };
export type Update = (stage: number, percent: number, detail: string, status?: StepStatus) => void;
const completion = (finished: number, total: number) =>
  finished >= total ? 100 : Math.min(99, Math.round(100 * finished / total));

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

async function episodeTranscript(project: Project, keys: Credentials, update: Update, signal?: AbortSignal): Promise<Transcript> {
  const result: Transcript = { segments: [], words: [] };
  if (!project.hasAudio) return result;
  const chunkLength = 90;
  const local = usesLocalWhisper(keys);
  const providerPrefix = '/english-transcript-' + keys.provider + '-';
  const cachePrefix = local ? '/english-transcript-' : providerPrefix;
  const chunks = Math.ceil(project.duration / chunkLength);
  const directory = work(project.id);
  const progress = new Array<number>(chunks).fill(0);
  const report = (stage: number, detail: string, waiting?: boolean) => {
    const done = progress.reduce((sum, value) => sum + value, 0);
    update(stage, Math.round(3 + 27 * done / chunks), detail, {percent: completion(done, chunks), waiting});
  };
  let localContext: Awaited<ReturnType<typeof openLocalTranscriber>> | undefined;

  const loadChunk = async (i: number): Promise<Transcript> => {
    checkPaused(signal);
    const cache = directory + cachePrefix + i + '.json';
    const start = i * chunkLength;
    let sample = await jsonRead<Transcript>(cache);
    if (!sample && local && keys.provider !== 'Local') {
      sample = await jsonRead<Transcript>(directory + providerPrefix + i + '.json');
    }
    if (sample) { progress[i] = 1; return sample; }
    const wav = temp(project.id) + '/audio-' + i + '.wav';
    const seconds = Math.min(project.duration - start, chunkLength);
    const part = (i + 1) + ' of ' + chunks;
    try {
      report(0, 'Extracting audio part ' + part);
      await ffmpeg(audioArgs(project, start, seconds, wav), ms => {
        progress[i] = 0.1 * bound(ms / (seconds * 1000), 0, 0.99);
        report(0, 'Extracting audio part ' + part);
      }, undefined, signal);
      progress[i] = 0.1;
      report(1, local ? 'Transcribing audio part ' + part : 'Waiting for ' + keys.provider + ' · audio part ' + part, !local);
      if (local) localContext ??= await openLocalTranscriber();
      sample = await transcribeSpeech(wav, keys, percent => {
        progress[i] = 0.1 + 0.9 * percent / 100;
        report(1, 'Transcribing audio part ' + part);
      }, localContext, signal);
      checkPaused(signal);
      await jsonWrite(cache, sample);
      progress[i] = 1;
      report(1, 'Transcribed audio part ' + part);
      return sample;
    } finally { await remove(wav); }
  };

  try {
    // Hosted transcription is network-bound, so several parts are uploaded at once.
    // Whisper on the phone is CPU-bound and stays sequential.
    const samples = await pool(Array.from({length: chunks}, (_, i) => i), local ? 1 : 3, loadChunk);
    for (const [i, sample] of samples.entries()) {
      const start = i * chunkLength;
      for (const field of ['segments', 'words'] as const) {
        result[field].push(...sample[field].map(line => ({
          ...line, start: line.start + start, end: line.end + start,
          ...(line.speaker ? {speaker: 'Part ' + (i + 1) + ' ' + line.speaker} : {}),
        })));
      }
    }
  } finally {
    await localContext?.release();
  }
  return result;
}

/** Finds where the narrator is speaking, after the same tempo change the render applies. */
async function narrationCaptions(voice: string, voiceSeconds: number, script: string, speed: number, duration: number, signal?: AbortSignal): Promise<Caption[]> {
  let log = '';
  await ffmpeg(['-hide_banner', '-nostats', '-i', voice, '-af', tempo(speed) + ',silencedetect=n=-35dB:d=0.15', '-f', 'null', '-'],
    undefined, message => { log += message; }, signal);
  const length = Math.min(duration, voiceSeconds / speed);
  return alignScript(speakable(script), speechSpans(log, length), length);
}

export type Edit = Pick<Clip, 'voice' | 'subtitleStyle' | 'subtitlePosition' | 'muteOriginalAudio' | 'framing' | 'editStyle'>;
export async function renderClip(project: Project, moment: Moment, keys: Credentials, transcript: Transcript, update: Update, edit?: Edit, index = 0, total = 1, reuseVoice?: boolean, signal?: AbortSignal, rewrite = false): Promise<Clip> {
  checkPaused(signal);
  const duration = moment.end - moment.start;
  const recap = edit ? Boolean((moment as Clip).recap) : Boolean(project.settings.recap);
  const options = { ...project.settings, ...edit, muteOriginalAudio: edit?.muteOriginalAudio ?? project.settings.muteOriginalAudio };
  const subtitlePosition = edit?.subtitlePosition ?? 'Lower';
  const framing = (edit ? edit.framing : project.settings.framing) ?? 'Center crop';
  const look = edit?.editStyle ?? resolveLook(project.settings.editStyle, moment.types);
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
  const engine = keys.narrationEngine && keys.narrationEngine !== 'Automatic' ? keys.narrationEngine : keys.provider;
  const voiceFile = directory + '/voice-v3-' + engine + '-' + moment.id + '.wav';
  const voiceDraft = scratch + '/voice.wav';
  const expandedVoice = scratch + '/expanded-voice.wav';
  const captionFile = scratch + '/captions.ass';
  const base = Math.round(55 + 43 * index / total);
  const share = 43 / total;
  const detail = 'Clip ' + (index + 1) + ' of ' + total;
  let newVoice = false;
  let frames: { at: number; path: string }[] = [];
  try {
    const preview = {title: moment.title, start: moment.start, end: moment.end};
    update(3, base, 'Preparing ' + detail, {percent: completion(index, total), preview});
    let faceCenter: number | null = null;
    const wide = project.width > project.height * 1.4;
    try {
      frames = await makeFrames(project.source, moment.start, moment.end, scratch, wide ? 3 : 1, signal);
      // Used to slide the center crop (or the blurred-fit subject) toward a consistent single face.
      if (wide) faceCenter = await device.faceCenter(frames.map(frame => frame.path));
    } catch (error) {
      checkPaused(signal);
      console.warn('Could not sample the clip preview:', error);
    }
    update(3, base, 'Prepared ' + detail, {
      percent: completion(index + 1, total), preview: {...preview, image: frames[Math.floor(frames.length / 2)]?.path},
    });
    let voice: string | undefined;
    let voiceSpeed = 1;
    let script = moment.script;
    let captions: Caption[] = [];
    const lines = relative(transcript.segments, moment.start, moment.end);
    if (options.narration) {
      update(4, base + Math.round(share * 0.08), 'Generating English narration · ' + detail, {
        percent: completion(index, total), waiting: keys.provider !== 'Local',
      });
      if (rewrite) {
        update(4, base + Math.round(share * 0.08), 'Rewriting narration for the full clip · ' + detail, {
          percent: completion(index, total), waiting: keys.provider !== 'Local',
        });
        script = await rewriteNarration(keys, moment, lines, narrationWords(duration), signal, project.episode, project.settings.tone);
      }
      if (reuseVoice && !rewrite && await RNFS.exists(voiceFile)) voice = voiceFile;
      else {
        await narrateSpeech(script, voiceDraft, options.voice, keys, signal);
        checkPaused(signal);
        voice = voiceDraft;
        newVoice = true;
      }
      let voiceInfo = await probe(voice);
      if (!Number.isFinite(voiceInfo.duration) || voiceInfo.duration <= 0) throw new Error('Narration audio could not be read.');
      if ((!edit || rewrite) && voiceInfo.duration < (duration - 0.4) * 0.78 && lines.length) {
        update(4, base + Math.round(share * 0.1), 'Fitting narration to the scene · ' + detail, {
          percent: completion(index + 0.25, total), waiting: keys.provider !== 'Local',
        });
        try {
          const words = countWords(script);
          const target = bound(Math.round(words / voiceInfo.duration * duration * 0.96), narrationWords(duration), Math.round(duration * 3));
          const expanded = await rewriteNarration(keys, {...moment, script}, lines, target, signal, project.episode, project.settings.tone);
          if (countWords(expanded) > words) {
            await narrateSpeech(expanded, expandedVoice, options.voice, keys, signal);
            checkPaused(signal);
            const expandedInfo = await probe(expandedVoice);
            if (Number.isFinite(expandedInfo.duration) && expandedInfo.duration > voiceInfo.duration &&
                expandedInfo.duration <= duration * 1.25) {
              script = expanded;
              voice = expandedVoice;
              voiceInfo = expandedInfo;
              newVoice = true;
            }
          }
        } catch (error) {
          checkPaused(signal);
          console.warn('Could not lengthen this narration:', error);
        }
      }
      voiceSpeed = narrationSpeed(voiceInfo.duration, duration);
      if (options.subtitles) {
        update(4, base + Math.round(share * 0.12), 'Timing narration captions · ' + detail, {percent: completion(index + 0.5, total)});
        captions = await narrationCaptions(voice, voiceInfo.duration, script, voiceSpeed, duration, signal);
        if (!captions.length) captions = timedWords([{start: 0.1, end: Math.min(duration, voiceInfo.duration / voiceSpeed), text: speakable(script)}]);
      }
    } else if (options.subtitles && lines.length) {
      captions = timedWords(lines);
    }
    const hook = (options.hookOverlay ?? recap) ? moment.hook : undefined;
    const hasOverlay = Boolean(captions.length || hook?.trim());
    if (hasOverlay) await RNFS.writeFile(captionFile, subtitleFile(captions, options.subtitleStyle, subtitlePosition, duration, 'Roboto', hook, look));
    update(4, base + Math.round(share * 0.2), 'Narration prepared · ' + detail, {
      percent: options.narration ? completion(index + 1, total) : 'skipped',
    });
    update(5, base + Math.round(share * 0.2), 'Rendering ' + detail, {percent: completion(index, total)});
    // Android's Noto fonts include fallbacks for names and Hindi captions.
    await ffmpeg(renderArgs({
      source: project.source, target: draft, from: moment.start, duration, hasAudio: project.hasAudio, audioTrack: project.audioTrack, muteOriginalAudio: options.muteOriginalAudio,
      faceCenter: faceCenter ?? undefined, framing, voice, voiceSpeed, captions: hasOverlay ? captionFile : undefined,
      fonts: hasOverlay ? await device.fonts() : undefined, quality: options.quality, look,
    }), ms => {
      const fraction = bound(ms / (duration * 1000), 0, 0.99);
      update(5, base + Math.round(share * (0.2 + 0.75 * fraction)), 'Rendering ' + detail, {percent: completion(index + fraction, total)});
    }, undefined, signal);
    const cover = moment.evidence ? bound(moment.evidence.at - moment.start, 1, duration - 1) : duration / 2;
    await ffmpeg(['-y', '-ss', String(cover), '-i', draft, '-frames:v', '1', '-q:v', '3', '-threads', '1', thumbnail], undefined, undefined, signal);
    await RNFS.moveFile(draft, file);
    if (newVoice && voice) await RNFS.moveFile(voice, voiceFile);
    update(5, base + Math.round(share), 'Saved ' + detail, {
      percent: completion(index + 1, total), preview: {...preview, image: thumbnail},
    });
    return { ...moment, script, file, thumbnail, voice: options.voice, subtitleStyle: options.subtitleStyle, subtitlePosition, muteOriginalAudio: options.muteOriginalAudio, recap, framing, editStyle: look,
      snippet: captions.slice(0, 22).map(line => line.text).join(' ') || lines.slice(0, 2).map(line => line.text).join(' ') };
  } catch (error) {
    await remove(publishDir);
    throw error;
  } finally {
    await Promise.all([draft, voiceDraft, expandedVoice, captionFile, ...frames.map(frame => frame.path)].map(remove));
  }
}

const transcriptPath = (project: Pick<Project, 'id'>) => work(project.id) + '/english-full-transcript.json';

async function readSavedTranscript(project: Pick<Project, 'id'>) {
  const saved = await jsonRead<Transcript>(transcriptPath(project));
  return Array.isArray(saved?.segments) && Array.isArray(saved?.words) ? saved : undefined;
}

export const hasSavedTranscript = async (project: Pick<Project, 'id' | 'source'>) =>
  await RNFS.exists(project.source) && Boolean(await readSavedTranscript(project));

export async function loadTranscript(project: Project): Promise<Transcript> {
  return (await readSavedTranscript(project)) ?? { segments: [], words: [] };
}

export async function runProject(project: Project, keys: Credentials, update: Update, checkpoint: (value: Project) => Promise<void>, signal?: AbortSignal) {
  try {
    await processProject(project, keys, update, checkpoint, signal);
  } finally {
    await releaseLocalModels();
  }
}

async function processProject(project: Project, keys: Credentials, update: Update, checkpoint: (value: Project) => Promise<void>, signal?: AbortSignal) {
  checkPaused(signal);
  const removed = new Set(project.removedClipIds ?? []);
  const finished = (id: number) => removed.has(id) || project.clips.some(clip => clip.id === id);
  const directory = work(project.id);
  const scratch = temp(project.id);
  await RNFS.mkdir(scratch);
  const firstClipId = project.momentSearch?.firstClipId ?? 1;
  const completedInSearch = project.clips.filter(clip => clip.id >= firstClipId).length + [...removed].filter(id => id >= firstClipId).length;
  const requests = sceneRequestsFor(project.settings);
  const target = targetShortCount(project.settings);
  const remaining = Math.max(1, target - completedInSearch);
  const space = await RNFS.getFSInfo();
  if (space.freeSpace < Math.max(300 * 1024 ** 2, remaining * project.settings.length * 1.25 * 1024 ** 2)) {
    throw new Error('Free up storage before creating shorts.');
  }
  const momentsPath = directory + '/english-moments' + (project.momentSearch ? '-' + project.momentSearch.id : '') + '.json';
  const cached = await jsonRead<Moment[] | {moments: Moment[]; context: string}>(momentsPath);
  let moments = Array.isArray(cached) ? cached : cached?.moments;
  if (requests.length && !moments) cloudKey(keys, 'Gemini');
  let transcript = await readSavedTranscript(project);
  if (!transcript) {
    if (project.momentSearch) throw new Error('The saved transcript is unavailable. Import the episode again to create a transcript.');
    transcript = await episodeTranscript(project, keys, update, signal);
    await jsonWrite(transcriptPath(project), transcript);
  }
  checkPaused(signal);
  update(0, 30, 'Audio extraction complete', {percent: project.hasAudio ? 100 : 'skipped'});
  update(1, 30, 'Transcript ready', {percent: project.hasAudio ? 100 : 'skipped'});
  if (project.episode && !project.episode.summary && !project.episode.lookupAttempted) {
    update(2, 30, 'Looking up episode context', {percent: 0, waiting: true});
    const episode = await resolveEpisode(project.episode, requests.length && keys.Gemini ? {...keys, provider: 'Gemini'} : keys, signal);
    project = {...project, episode};
    await checkpoint(project);
  }
  const context = episodeContextKey(project.episode);
  const reviewFrames = keys.provider === 'Gemini' && Boolean(project.settings.reviewFrames);
  const refine = reviewFrames || Boolean(project.settings.narration && (requests.length || project.settings.momentTypes?.length || project.episode));
  const newSelection = !moments;
  if (!moments) {
    let cuts = await jsonRead<number[]>(directory + '/cuts.json');
    const needsScan = !requests.length && !cuts && (keys.provider !== 'Gemini' || transcript.segments.length < Math.max(12, project.settings.count * 3));
    if (needsScan) {
      update(2, 30, 'Scanning the video for scene changes', {percent: 0});
      cuts = await findCuts(project.source, fraction => update(2, 30 + Math.round(12 * fraction),
        'Scanning the video for scene changes', {percent: Math.round(50 * fraction)}), project.duration, signal);
      await jsonWrite(directory + '/cuts.json', cuts);
    }
    const stepBase = needsScan ? 50 : 0;
    const rankingEnd = refine ? 78 : 100;
    const report = (fraction: number, detail: string, waiting?: boolean) => update(2, 42 + Math.round((refine ? 9 : 13) * fraction), detail, {
      percent: stepBase + Math.round((rankingEnd - stepBase) * fraction), waiting,
    });
    moments = requests.length
      ? await chooseRequestedScenes(transcript.segments, project.duration, project.settings, requests, keys, report, signal, project.episode)
      : await chooseMoments(transcript.segments, cuts ?? [], project.duration, project.settings, keys, report, signal, project.episode);
    if (!moments.length) throw new Error(requests.length ? 'Gemini could not match the described scenes. Try adding dialogue, a character name, or a rough timestamp.'
      : project.settings.momentTypes?.length ? 'No scenes matched the selected moment types. Try different types or leave them unselected.'
      : 'No usable scenes were identified. Try a source with clear dialogue.');
    moments = moments.map((moment, index) => ({ ...moment, id: firstClipId + index }));
  }
  if (!moments) throw new Error('Could not load selected moments.');
  const contextChanged = Boolean(context && (Array.isArray(cached) ? '' : cached?.context) !== context);
  if (newSelection || contextChanged) {
    const pending = moments.filter(moment => !finished(moment.id));
    if (refine && pending.length) {
      if (reviewFrames) update(2, 52, 'Sampling frames from shortlisted scenes', {percent: 80});
      const loadFrames = async (moment: Moment) => {
        let frames: {at: number; path: string}[] = [];
        try {
          frames = await makeFrames(project.source, moment.start, moment.end, scratch, 2, signal);
          return await Promise.all(frames.map(async frame => ({ at: frame.at, data: await RNFS.readFile(frame.path, 'base64') })));
        } catch (error) {
          checkPaused(signal);
          console.warn('Could not sample frames for Gemini:', error);
          return [];
        } finally {
          await Promise.all(frames.map(frame => remove(frame.path)));
        }
      };
      const updated = await refineMomentScripts(keys, pending, transcript.segments, project.settings.narration, withFrames =>
        update(2, 53, withFrames ? 'Checking scene frames and transcript with Gemini' : 'Refining scripts from the scene transcripts',
          {percent: 90, waiting: keys.provider !== 'Local'}), reviewFrames ? loadFrames : undefined, signal, project.episode, project.settings.tone);
      const byId = new Map(updated.map(moment => [moment.id, moment]));
      moments = moments.map(moment => byId.get(moment.id) ?? moment);
    }
    await jsonWrite(momentsPath, {moments, context});
  }
  update(2, 55, 'Key moments selected', {percent: 100});
  const failures: string[] = [];
  for (const [index, moment] of moments.entries()) {
    checkPaused(signal);
    if (finished(moment.id)) {
      const overall = Math.round(55 + 43 * (index + 1) / moments.length);
      const percent = completion(index + 1, moments.length);
      update(3, overall, 'Clip already prepared', {percent});
      update(4, overall, 'Clip already prepared', {percent: project.settings.narration ? percent : 'skipped'});
      update(5, overall, 'Clip already saved', {percent});
      continue;
    }
    try {
      const clip = await renderClip(project, moment, keys, transcript, update, undefined, index, moments.length, undefined, signal);
      project = { ...project, clips: [...project.clips, clip].sort((a, b) => a.id - b.id) };
      await checkpoint(project);
    } catch (error) {
      checkPaused(signal);
      if (error instanceof TemporaryError) throw error;
      const detail = error instanceof Error ? error.message : String(error);
      failures.push('Clip ' + moment.id + ': ' + detail.slice(0, 240));
    }
  }
  checkPaused(signal);
  await remove(scratch);
  if (failures.length) throw new Error(failures.join('\n'));
  update(6, 100, 'Shorts are ready');
  const matched = new Set(moments.map(moment => moment.sceneRequestId));
  const missing = requests.length
    ? requests.flatMap((_, index) => matched.has(index + 1) ? [] : [index + 1])
    : [];
  await checkpoint({ ...project, status: 'ready', error: missing.length
    ? 'No reliable match for scene ' + missing.join(', ') + '.'
    : moments.length < target
      ? 'Found ' + moments.length + (project.settings.momentTypes?.length
        ? ' moments matching the selected types.' : ' distinct moments for this source and clip length.')
      : undefined });
}
