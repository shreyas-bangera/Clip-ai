import { NativeModules } from 'react-native';
import RNFS from 'react-native-fs';
import { FFmpegKit, FFprobeKit, ReturnCode } from '@nikhil-cephei/ffmpeg-kit-react-native';

export const root = RNFS.DocumentDirectoryPath + '/clipai';
export const work = (id: string) => root + '/' + id;
export const temp = (id: string) => work(id) + '/temp';
export const device = NativeModules.ClipDevice as {
  narrate: (script: string, file: string, voice: string) => Promise<void>;
  publish: (file: string, name: string) => Promise<string>;
  share: (uris: string[]) => Promise<void>;
  progress: (label: string, percent: number) => Promise<void>;
  stopProgress: () => Promise<void>;
  fonts: () => Promise<string>;
  faceCenter: (paths: string[]) => Promise<number | null>;
};
export const remove = async (path: string) => {
  if (await RNFS.exists(path)) await RNFS.unlink(path);
};
export async function ffmpeg(args: string[], tick?: (milliseconds: number) => void, log?: (message: string) => void) {
  return new Promise<void>((resolve, reject) => {
    FFmpegKit.executeWithArgumentsAsync(args, async session => {
      try {
        const result = await session.getReturnCode();
        if (ReturnCode.isSuccess(result)) resolve();
        else {
          const output = (await session.getAllLogsAsString()).slice(-3500);
          console.warn('FFmpeg failed', JSON.stringify(args), output);
          reject(new Error('Video processing failed. ' + output.trim().split('\n').slice(-2).join(' ')));
        }
      } catch (error) { reject(error); }
    }, log ? line => log(String(line.getMessage())) : undefined, tick ? stats => tick(stats.getTime()) : undefined).catch(reject);
  });
}

export async function probe(path: string) {
  const session = await FFprobeKit.getMediaInformation(path);
  const media = session.getMediaInformation();
  if (!media) throw new Error('Could not read this video. Choose a playable MP4, MOV, MKV or WebM file.');
  const streams = media.getStreams() || [];
  const video = streams.find(s => s.getType() === 'video' && s.getAllProperties()?.disposition?.attached_pic !== 1);
  const languages: Record<string, string> = { kor: 'Korean', ko: 'Korean', hin: 'Hindi', hi: 'Hindi', eng: 'English', en: 'English', jpn: 'Japanese', tam: 'Tamil', tel: 'Telugu' };
  const audio = streams.filter(stream => stream.getType() === 'audio');
  const audioTracks = audio.map((stream, index) => {
    const tags = stream.getTags() || {};
    const language = String(tags.language || 'und').toLowerCase();
    const label = [languages[language] || (language !== 'und' ? language : ''), tags.title].filter(Boolean).join(' · ');
    return { index, label: 'Track ' + (index + 1) + (label ? ' · ' + label : '') };
  });
  return {
    audioTracks, audioTrack: Math.max(0, audio.findIndex(stream => Number(stream.getAllProperties()?.disposition?.default) === 1)),
    duration: Number(media.getDuration()), width: Number(video?.getWidth() || 0), height: Number(video?.getHeight() || 0),
    hasAudio: streams.some(s => s.getType() === 'audio'),
  };
}

export async function makeFrames(source: string, from: number, end: number, directory: string, count = 4) {
  const result: { at: number; path: string }[] = [];
  for (let i = 0; i < count; i++) {
    const at = from + (end - from) * (i + 0.5) / count;
    const path = directory + '/frame-' + Math.round(from) + '-' + i + '.jpg';
    await ffmpeg(['-y', '-ss', String(at), '-i', source, '-map', '0:V:0', '-frames:v', '1', '-vf', 'scale=360:-2:force_original_aspect_ratio=decrease', '-threads', '1', path]);
    if (await RNFS.exists(path)) result.push({ at, path });
  }
  return result;
}

export async function findCuts(source: string, update: (fraction: number) => void, duration: number) {
  const cuts: number[] = [];
  await ffmpeg([
    '-hide_banner', '-threads', '2', '-i', source, '-map', '0:V:0', '-an', '-vf',
    "scale=240:-2,fps=1,select='gt(scene,0.32)',showinfo", '-f', 'null', '-',
  ], ms => update(Math.min(1, ms / 1000 / duration)), message => {
    for (const match of message.matchAll(/pts_time:([\d.]+)/g)) cuts.push(Number(match[1]));
  });
  return cuts;
}
