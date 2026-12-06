import DocumentPicker from 'react-native-document-picker';
import RNFS from 'react-native-fs';
import Storage from 'react-native-encrypted-storage';
import SQLite from 'react-native-sqlite-storage';
import type { Credentials, Options, Project } from '../types';
import { defaults } from '../types';
import { ffmpeg, probe, remove, root, temp, work } from './video/device';

SQLite.enablePromise(true);
let connection: ReturnType<typeof open> | undefined;
const open = async () => {
  const db = await SQLite.openDatabase({ name: 'clipai.db', location: 'default' });
  await db.executeSql('CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, created INTEGER NOT NULL, data TEXT NOT NULL)');
  return db;
};
const database = () => connection ??= open().catch(error => { connection = undefined; throw error; });

type ProjectNotes = {summary?: string; sceneRequests?: string[]};
type StoredProject = Project & {notesFile?: string};
const notesSnapshots = new Map<string, {serialized: string; file: string}>();

async function restoreNotes(stored: StoredProject): Promise<Project> {
  const {notesFile, ...project} = stored;
  if (!notesFile) return project;
  try {
    const serialized = await RNFS.readFile(notesFile);
    const notes = JSON.parse(serialized) as ProjectNotes;
    notesSnapshots.set(project.id, {serialized, file: notesFile});
    return {...project, episode: project.episode ? {...project.episode, summary: notes.summary} : undefined,
      settings: {...project.settings, sceneRequests: notes.sceneRequests}};
  } catch {
    return {...project, status: 'paused', error: 'Saved episode notes could not be read. Reopen Drama & episode or Find new moments to enter them again.'};
  }
}

export async function listProjects(): Promise<Project[]> {
  const [result] = await (await database()).executeSql('SELECT data FROM projects ORDER BY created DESC');
  const projects: Project[] = [];
  for (let i = 0; i < result.rows.length; i++) {
    const project = await restoreNotes(JSON.parse(result.rows.item(i).data));
    if (project.status === 'processing') {
      project.status = 'paused';
      project.error = 'Processing was interrupted. Resume to continue from the last checkpoint.';
    }
    projects.push(project);
  }
  return projects;
}
export async function saveProject(project: Project) {
  const previous = notesSnapshots.get(project.id);
  const notes = JSON.stringify({summary: project.episode?.summary, sceneRequests: project.settings.sceneRequests});
  let saved: StoredProject = project;
  let created: string | undefined;
  if (notes.length > 64_000) {
    const file = previous?.serialized === notes ? previous.file :
      work(project.id) + '/notes-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.json';
    if (file !== previous?.file) {
      await RNFS.writeFile(file, notes);
      created = file;
    }
    saved = {...project, notesFile: file, episode: project.episode ? {...project.episode, summary: undefined} : undefined,
      settings: {...project.settings, sceneRequests: undefined}};
  }
  try {
    await (await database()).executeSql('INSERT OR REPLACE INTO projects (id, created, data) VALUES (?, ?, ?)',
      [project.id, project.created, JSON.stringify(saved)]);
  } catch (error) {
    if (created) await remove(created).catch(() => {});
    throw error;
  }
  if (saved.notesFile) notesSnapshots.set(project.id, {serialized: notes, file: saved.notesFile});
  else notesSnapshots.delete(project.id);
  if (previous && previous.file !== saved.notesFile) await remove(previous.file).catch(() => {});
}
export async function deleteProject(project: Project) {
  await (await database()).executeSql('DELETE FROM projects WHERE id = ?', [project.id]);
  notesSnapshots.delete(project.id);
  await remove(work(project.id));
}
export async function preferences() {
  const raw = await Storage.getItem('options');
  return { ...defaults, ...(raw ? JSON.parse(raw) : {}), language: 'English' } as Options;
}
export const savePreferences = (value: Options) => Storage.setItem('options', JSON.stringify(value));
export async function getCredentials(): Promise<Credentials> {
  const raw = await Storage.getItem('credentials');
  return { provider: 'Local', Groq: '', OpenRouter: '', ...(raw ? JSON.parse(raw) : {}) };
}
export const saveCredentials = (value: Credentials) => Storage.setItem('credentials', JSON.stringify(value));
export const modelFile = root + '/whisper-model.bin';
export async function importModel() {
  const file = await DocumentPicker.pickSingle({ type: [DocumentPicker.types.allFiles] });
  if (!file.name?.toLowerCase().endsWith('.bin')) throw new Error('Choose a multilingual Whisper GGML .bin model.');
  await RNFS.mkdir(root);
  const staging = modelFile + '.new';
  await remove(staging);
  try {
    await RNFS.copyFile(file.uri, staging);
    await RNFS.moveFile(staging, modelFile);
  } finally { await remove(staging); }
}

export const maxSize = 4 * 1024 ** 3;
export const maxDuration = 10800;
export type VideoSource = { uri: string; name: string; size: number | null; remote?: boolean };

export const pickVideo = async (): Promise<VideoSource> => {
  const file = await DocumentPicker.pickSingle({ type: [DocumentPicker.types.video, 'application/x-matroska', 'application/octet-stream'] });
  return { uri: file.uri, name: file.name || 'Episode', size: file.size };
};
export function videoLink(value: string): VideoSource {
  const link = value.trim();
  if (!/^https:\/\/[^/\s]+(?:\/[^\s]*)?$/i.test(link)) throw new Error('Enter a public HTTPS video download link.');
  if (/^https:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(link)) {
    throw new Error('Import the video as a local file or use a direct download link.');
  }
  const drive = link.match(/^https:\/\/drive\.google\.com\/file\/d\/([\w-]+)/);
  const rawName = link.split(/[?#]/)[0].split('/').pop();
  return { uri: drive ? 'https://drive.usercontent.google.com/download?id=' + drive[1] + '&export=download&confirm=t' : link,
    name: rawName && /\.(mp4|mov|mkv|webm)$/i.test(rawName) ? rawName : 'Episode', size: null, remote: true };
}

async function download(source: VideoSource, output: string, status: (text: string) => void) {
  let tooBig = false;
  const task = RNFS.downloadFile({
    fromUrl: source.uri, toFile: output, progressInterval: 250,
    progress: info => {
      status(info.contentLength > 0 ? 'Downloading · ' + Math.min(100, Math.floor(100 * info.bytesWritten / info.contentLength)) + '%' : 'Downloading · ' + Math.floor(info.bytesWritten / 1048576) + ' MB');
      if (info.bytesWritten > maxSize) {
        tooBig = true;
        RNFS.stopDownload(task.jobId);
      }
    },
  });
  const result = await task.promise.catch(error => { if (tooBig) throw new Error('Video exceeds the 4 GB limit.'); throw error; });
  if (tooBig) throw new Error('Video exceeds the 4 GB limit.');
  if (result.statusCode !== 200) throw new Error('The link returned HTTP ' + result.statusCode + '. Use a public video download URL.');
}

export async function importVideo(source: VideoSource, settings: Options, status: (text: string) => void): Promise<Project> {
  if (source.size && source.size > maxSize) throw new Error('Video exceeds the 4 GB limit.');
  const fs = await RNFS.getFSInfo();
  if (fs.freeSpace < (source.size || 0) + 300 * 1024 ** 2) throw new Error('Free up storage to import and process this episode.');
  const created = Date.now();
  const id = String(created) + '-' + Math.random().toString(36).slice(2, 8);
  await RNFS.mkdir(temp(id));
  const path = work(id) + '/original';
  try {
    if (source.remote) await download(source, path, status);
    else {
      let copying = true;
      status(source.size ? 'Copying · 0%' : 'Copying video…');
      const poll = setInterval(() => {
        RNFS.stat(path).then(stat => {
          if (copying && source.size) status('Copying · ' + Math.min(100, Math.floor(Number(stat.size) * 100 / source.size)) + '%');
        }).catch(() => {});
      }, 300);
      try { await RNFS.copyFile(source.uri, path); }
      finally { copying = false; clearInterval(poll); }
    }
    status('Reading video details…');
    const size = Number((await RNFS.stat(path)).size);
    if (size > maxSize) throw new Error('Video exceeds the 4 GB limit.');
    const media = await probe(path);
    if (!media.width || !media.height || !Number.isFinite(media.duration)) throw new Error('This file does not contain a readable video stream.');
    if (media.duration < 30 || media.duration > maxDuration) throw new Error('Select a video between 30 seconds and 3 hours long.');
    await ffmpeg(['-y', '-ss', String(Math.min(media.duration / 3, 60)), '-i', path, '-map', '0:V:0',
      '-frames:v', '1', '-vf', 'scale=400:-2', '-threads', '1', work(id) + '/cover.jpg']).catch(() => {});
    return { id, name: source.name.replace(/\.[^.]+$/, ''), source: path, ...media, size, created, settings, status: 'paused', clips: [] };
  } catch (error) { await remove(work(id)); throw error; }
}

export async function usedSpace(path = root): Promise<number> {
  if (!(await RNFS.exists(path))) return 0;
  const content = await RNFS.readDir(path);
  const sizes = await Promise.all(content.map(item => item.isDirectory() ? usedSpace(item.path) : Number(item.size)));
  return sizes.reduce((sum, size) => sum + size, 0);
}
