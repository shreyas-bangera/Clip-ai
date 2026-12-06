import { Alert, PermissionsAndroid, Platform } from 'react-native';
import { create } from 'zustand';
import type { Clip, Moment, Options, Project } from './types';
import { resolveEpisode } from './services/episode';
import { checkPaused, ProcessingPaused } from './services/pause';
import { progressDeadline } from './utils/format';
import { deleteProject, getCredentials, listProjects, saveProject } from './services/project';
import RNFS from 'react-native-fs';
import { device, remove, temp, work } from './services/video/device';
import { hasSavedTranscript, loadTranscript, renderClip, runProject, type Edit, type Preview, type StepStatus } from './services/pipeline';

type Progress = {
  stage: number; percent: number; detail: string; deadline?: number; startedAt?: number; previousMs?: number;
  steps?: Record<number, number | 'skipped'>; waiting?: boolean; preview?: Preview;
};

function stepProgress(previous: Progress | undefined, stage: number, status?: StepStatus) {
  const last = previous?.steps?.[stage];
  const value = typeof status?.percent === 'number' && typeof last === 'number'
    ? Math.max(last, status.percent) : status?.percent;
  return {
    steps: value === undefined ? previous?.steps : { ...previous?.steps, [stage]: value },
    waiting: status?.waiting,
    preview: status?.preview ?? previous?.preview,
  };
}
type Store = {
  projects: Project[]; active?: string; progress?: Progress; error?: string; loaded: boolean;
  load: () => Promise<void>; put: (project: Project) => Promise<void>;
  start: (project: Project, settings: Options, findAgain?: boolean) => Promise<void>;
  pause: (projectId: string) => void;
  pausing?: boolean;
  regenerate: (project: Project, old: Clip, moment: Moment, edit: Edit, voiceOnly: boolean, rewrite?: boolean) => Promise<void>;
  destroy: (project: Project) => Promise<void>; clearTemp: () => Promise<void>;
  removeClip: (projectId: string, clipId: number) => Promise<void>;
};

async function notificationPermission() {
  const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
  if (Number(Platform.Version) >= 33 && !(await PermissionsAndroid.check(permission))) {
    await PermissionsAndroid.request(permission, {
      title: 'Show clip progress', message: 'Allow notifications to see processing progress when ClipAI is in the background.',
      buttonPositive: 'Continue', buttonNegative: 'Skip',
    });
  }
}

let runningProject: AbortController | undefined;

export const useStudio = create<Store>((set, get) => ({
  projects: [], loaded: false,
  load: async () => {
    try { set({ projects: await listProjects(), loaded: true, error: undefined }); }
    catch (error) { set({ loaded: true, error: String(error) }); }
  },
  put: async project => {
    await saveProject(project);
    set(state => ({ projects: [project, ...state.projects.filter(p => p.id !== project.id)].sort((a, b) => b.created - a.created) }));
  },
  start: async (project, settings, findAgain = false) => {
    if (get().active) { Alert.alert('ClipAI is busy', 'Wait for the current project to finish.'); return; }
    const controller = new AbortController();
    runningProject = controller;
    const since = Date.now();
    let job = project;
    const processingMs = () => (project.processingMs ?? 0) + Math.max(0, Date.now() - since);
    set({ active: project.id, progress: { stage: 0, percent: 0, detail: 'Preparing the episode', startedAt: since, previousMs: project.processingMs ?? 0 } });
    let notified = -1;
    let lastUpdate = 0;
    try {
      if (findAgain) {
        if (!await hasSavedTranscript(project)) {
          Alert.alert('Saved transcript unavailable', 'Finish transcribing this episode before finding new moments.');
          return;
        }
        const firstClipId = Math.max(0, ...project.clips.map(clip => clip.id), ...(project.removedClipIds ?? [])) + 1;
        job = { ...project, settings, momentSearch: {id: String(since) + '-' + firstClipId, firstClipId},
          status: 'paused', error: undefined };
        await get().put(job);
      }
      const keys = await getCredentials();
      await notificationPermission();
      checkPaused(controller.signal);
      await device.progress('Preparing the episode', 0);
      await get().put({ ...job, settings, status: 'processing', error: undefined });
      await runProject({ ...job, settings, status: 'processing', error: undefined }, keys, (stage, percent, detail, status) => {
        if (controller.signal.aborted) return;
        const now = Date.now();
        const previous = get().progress;
        const sameActivity = previous?.stage === stage && previous.detail === detail &&
          previous.waiting === status?.waiting && !status?.preview;
        if (sameActivity && percent <= previous.percent && previous.steps?.[stage] === status?.percent) return;
        if (sameActivity && now - lastUpdate < 200 && percent !== 100 && status?.percent !== 100) return;
        lastUpdate = now;
        const visible = Math.max(percent, previous?.percent ?? 0);
        const deadline = progressDeadline(since, now, visible, previous?.percent ?? 0, previous?.deadline);
        set({ progress: { stage, percent: visible, detail, deadline, startedAt: since, previousMs: project.processingMs ?? 0, ...stepProgress(previous, stage, status) } });
        if (visible !== notified) {
          notified = visible;
          device.progress(detail, visible).catch(() => {});
        }
      }, value => get().put({ ...value, processingMs: processingMs() }), controller.signal);
    } catch (error) {
      const latest = get().projects.find(p => p.id === project.id) ?? job;
      const message = controller.signal.aborted ? new ProcessingPaused().message : error instanceof Error ? error.message : String(error);
      await get().put({ ...latest, settings, processingMs: processingMs(), status: 'paused', error: message }).catch(() => Alert.alert('Project paused', message));
    } finally {
      runningProject = undefined;
      await device.stopProgress().catch(() => {});
      set({ active: undefined, progress: undefined, pausing: false });
    }
  },
  pause: projectId => {
    const state = get();
    if (state.active !== projectId || !runningProject || state.pausing || !state.progress || state.progress.percent >= 100) return;
    set({ pausing: true, progress: { ...state.progress, detail: 'Pausing processing…', waiting: true, deadline: undefined } });
    runningProject.abort();
  },
  regenerate: async (project, old, moment, edit, voiceOnly, rewrite) => {
    if (get().active) throw new Error('Wait for the current project to finish processing.');
    set({ active: project.id, progress: { stage: 3, percent: 0, detail: 'Preparing clip' } });
    try {
      const keys = await getCredentials();
      await notificationPermission();
      await device.progress('Updating clip', 0);
      if (rewrite && project.episode && !project.episode.summary && !project.episode.lookupAttempted) {
        set({ progress: { stage: 3, percent: 0, detail: 'Looking up episode context', waiting: true } });
        project = {...project, episode: await resolveEpisode(project.episode, keys)};
        await get().put(project);
      }
      const reuseVoice = !voiceOnly && old.script === moment.script && old.voice === edit.voice;
      const updated = await renderClip(project, moment, keys, await loadTranscript(project), (stage, percent, detail, status) => {
        set({ progress: { stage, percent, detail, ...stepProgress(get().progress, stage, status) } });
      }, edit, 0, 1, reuseVoice, undefined, rewrite);
      await get().put({ ...project, clips: project.clips.map(clip => clip.id === updated.id ? updated : clip) });
      await remove(old.file.slice(0, old.file.lastIndexOf('/'))).catch(() => {});
    } finally {
      set({ active: undefined, progress: undefined });
      await device.stopProgress().catch(() => {});
    }
  },
  destroy: async project => {
    if (get().active === project.id) throw new Error('Wait for this project to finish processing.');
    await deleteProject(project);
    set(state => ({ projects: state.projects.filter(p => p.id !== project.id) }));
  },
  removeClip: async (projectId, clipId) => {
    if (get().active === projectId) throw new Error('Wait for this project to finish processing.');
    const project = get().projects.find(p => p.id === projectId);
    const clip = project?.clips.find(item => item.id === clipId);
    if (!project || !clip) return;
    await get().put({ ...project, clips: project.clips.filter(item => item.id !== clipId),
      removedClipIds: [...new Set([...(project.removedClipIds ?? []), clipId])] });
    // Remove the rendered short, its thumbnail and any cached narration for it.
    await remove(clip.file.slice(0, clip.file.lastIndexOf('/'))).catch(() => {});
    const files = await RNFS.readDir(work(projectId)).catch(() => []);
    await Promise.all(files.filter(file => file.isFile() && new RegExp('^voice-.*-' + clipId + '\\.wav$').test(file.name))
      .map(file => remove(file.path).catch(() => {})));
  },
  clearTemp: async () => {
    if (get().active) throw new Error('Wait for processing to finish before clearing the cache.');
    for (const project of get().projects) await remove(temp(project.id));
  },
}));
