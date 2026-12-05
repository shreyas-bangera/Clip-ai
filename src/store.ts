import { Alert, PermissionsAndroid, Platform } from 'react-native';
import { create } from 'zustand';
import type { Clip, Moment, Options, Project } from './types';
import { deleteProject, getCredentials, listProjects, saveProject } from './services/project';
import { device, remove, temp } from './services/video/device';
import { loadTranscript, renderClip, runProject, type Edit } from './services/pipeline';

type Progress = { stage: number; percent: number; detail: string; since: number };
type Store = {
  projects: Project[]; active?: string; progress?: Progress; error?: string; loaded: boolean;
  load: () => Promise<void>; put: (project: Project) => Promise<void>;
  start: (project: Project, settings: Options) => Promise<void>;
  regenerate: (project: Project, old: Clip, moment: Moment, edit: Edit, voiceOnly: boolean) => Promise<void>;
  destroy: (project: Project) => Promise<void>; clearTemp: () => Promise<void>;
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
  start: async (project, settings) => {
    if (get().active) { Alert.alert('ClipAI is busy', 'Wait for the current project to finish.'); return; }
    const since = Date.now();
    set({ active: project.id, progress: { stage: 0, percent: 0, detail: 'Preparing the episode', since } });
    let notified = -1;
    let lastUpdate = 0;
    try {
      const keys = await getCredentials();
      if (!keys.openai.trim()) throw new Error('Add your OpenAI API key in Settings, then resume this project.');
      await notificationPermission();
      await device.progress('Preparing the episode', 0);
      await get().put({ ...project, settings, status: 'processing', error: undefined });
      await runProject({ ...project, settings, status: 'processing', error: undefined }, keys, (stage, percent, detail) => {
        const now = Date.now();
        const previous = get().progress;
        if (previous && percent <= previous.percent && stage === previous.stage && detail === previous.detail) return;
        if (now - lastUpdate < 200 && previous?.stage === stage && percent !== 100) return;
        lastUpdate = now;
        const visible = Math.max(percent, previous?.percent ?? 0);
        set({ progress: { stage, percent: visible, detail, since } });
        if (visible !== notified) {
          notified = visible;
          device.progress(detail, visible).catch(() => {});
        }
      }, get().put);
    } catch (error) {
      const latest = get().projects.find(p => p.id === project.id) ?? project;
      const message = error instanceof Error ? error.message : String(error);
      await get().put({ ...latest, settings, status: 'paused', error: message }).catch(() => Alert.alert('Project paused', message));
    } finally {
      set({ active: undefined, progress: undefined });
      await device.stopProgress().catch(() => {});
    }
  },
  regenerate: async (project, old, moment, edit, voiceOnly) => {
    if (get().active) throw new Error('Wait for the current project to finish processing.');
    const since = Date.now();
    set({ active: project.id, progress: { stage: 3, percent: 0, detail: 'Preparing clip', since } });
    try {
      const keys = await getCredentials();
      if (!keys.openai) throw new Error('Add your OpenAI key in Settings.');
      await notificationPermission();
      await device.progress('Updating clip', 0);
      const reuseVoice = !voiceOnly && old.script === moment.script && old.voice === edit.voice;
      const updated = await renderClip(project, moment, keys, await loadTranscript(project), (stage, percent, detail) => {
        set({ progress: { stage, percent, detail, since } });
      }, edit, 0, 1, reuseVoice);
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
  clearTemp: async () => {
    if (get().active) throw new Error('Wait for processing to finish before clearing the cache.');
    for (const project of get().projects) await remove(temp(project.id));
  },
}));
