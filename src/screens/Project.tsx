import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Routes } from '../navigation';
import { useStudio } from '../store';
import { hasSavedTranscript, steps } from '../services/pipeline';
import { work } from '../services/video/device';
import { targetShortCount, type Options, type Project } from '../types';
import { EpisodeDetails } from '../components/EpisodeDetails';
import { MomentSearchOptions } from '../components/Options';
import { bytes, time } from '../utils/format';
import { Button, c, Empty, Header, Icon, Page, s } from '../components/ui';

function ProcessingTime({ startedAt, deadline, previousMs }: { startedAt?: number; deadline?: number; previousMs: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (startedAt === undefined) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt]);
  if (startedAt === undefined) return null;
  const current = Math.max(now, Date.now());
  const elapsed = time((previousMs + Math.max(0, current - startedAt)) / 1000);
  const remaining = deadline ? Math.ceil((deadline - current) / 1000) : 0;
  const total = deadline && remaining > 0 ? time((previousMs + deadline - startedAt) / 1000) : undefined;
  return <Text style={s.small}>Elapsed {elapsed}{total ? ' · About ' + time(remaining) + ' left · Est. total ' + total : ''}</Text>;
}

export function ProjectScreen({ navigation, route }: NativeStackScreenProps<Routes, 'Project'>) {
  const studio = useStudio();
  const project = studio.projects.find(p => p.id === route.params.id);
  const progress = studio.active === route.params.id ? studio.progress : undefined;

  const [canSearch, setCanSearch] = useState(false);
  const [search, setSearch] = useState<Options>();
  const [episodeForm, setEpisodeForm] = useState(false);
  const running = Boolean(progress);
  const projectId = project?.id;
  const source = project?.source;

  useEffect(() => {
    let current = true;
    setCanSearch(false);
    if (projectId && source && !running) {
      hasSavedTranscript({id: projectId, source}).then(saved => {
        if (current) setCanSearch(saved);
      }).catch(() => {});
    }
    return () => { current = false; };
  }, [projectId, source, running]);

  useEffect(() => { setSearch(undefined); setEpisodeForm(false); }, [projectId]);

  if (!project) return <Page><Header title="Project" back={navigation.goBack}/><Empty title="Project unavailable" detail="Open another project from your library."/></Page>;

  const firstClipId = project.momentSearch?.firstClipId;
  const latestClips = firstClipId === undefined ? project.clips : project.clips.filter(clip => clip.id >= firstClipId);
  const earlierClips = firstClipId === undefined ? [] : project.clips.filter(clip => clip.id < firstClipId);
  const clipGroups = [
    { title: firstClipId === undefined ? '' : 'Latest search', clips: latestClips },
    { title: 'Earlier shorts', clips: earlierClips },
  ];

  const confirmClipDelete = (clip: Project['clips'][number]) => Alert.alert('Delete this short?', '"' + clip.title +
    '" will be removed from ClipAI. Copies already saved to your Gallery are kept.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete short', style: 'destructive', onPress: () =>
      studio.removeClip(project.id, clip.id).catch(error => Alert.alert('Could not delete', String(error))) },
  ]);

  const confirmDelete = () => Alert.alert('Delete this project?', 'The imported episode and clips in ClipAI will be deleted from this device.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete project', style: 'destructive', onPress: () =>
      studio.destroy(project).then(navigation.goBack).catch(error => Alert.alert('Could not delete', String(error))) },
  ]);

  return <Page>
    <Header title={progress ? 'Creating shorts' : 'Project'} back={navigation.goBack}
      action={<Pressable accessibilityRole="button" accessibilityLabel="Delete project" disabled={Boolean(progress)} style={[s.square, progress && { opacity: 0.4 }]} onPress={confirmDelete}>
        <Icon name="trash-can-outline" size={20}/></Pressable>}/>
    <View style={s.panel}><View style={s.row}>
      <View style={s.thumb}><Icon name="movie-open-outline"/><Image source={{ uri: 'file://' + work(project.id) + '/cover.jpg' }} style={StyleSheet.absoluteFill}/></View>
      <View style={{ flex: 1, gap: 4 }}><Text style={s.title} numberOfLines={2}>{project.name}</Text>
        <Text style={s.small}>{time(project.duration)} · {bytes(project.size)} · {project.settings.style}</Text></View>
    </View></View>
    {project.episode && <Text style={s.small}>{project.episode.title} · S{project.episode.season} E{project.episode.number}</Text>}
    {!progress && (episodeForm ? <EpisodeDetails initial={project.episode} disabled={Boolean(studio.active)}
      onCancel={() => setEpisodeForm(false)} onSave={async episode => {
        await studio.put({...project, episode});
        setEpisodeForm(false);
      }}/> : <Button label="Drama & episode" variant="outline" icon="magnify" disabled={Boolean(studio.active)}
      onPress={() => setEpisodeForm(true)}/>)}
    {progress && <View style={s.panel}>
      <View style={s.between}><Text style={[s.title, { flex: 1 }]}>{steps[progress.stage]}</Text><Text style={styles.percent}>{progress.percent}%</Text></View>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: progress.percent }} style={styles.track}>
        <View style={[styles.bar, { width: `${Math.max(2, progress.percent)}%` as const }]}/>
      </View>
      <View style={s.row}>
        {progress.waiting && <ActivityIndicator size="small" color={c.accent}/>}
        <Text style={[s.body, {flex: 1}]} accessibilityLiveRegion="polite">{progress.detail}</Text>
      </View>
      <ProcessingTime startedAt={progress.startedAt} deadline={progress.deadline} previousMs={progress.previousMs ?? 0}/>
      {progress.startedAt !== undefined && <Button label={studio.pausing ? 'Pausing…' : 'Pause processing'}
        icon="pause" variant="outline" busy={studio.pausing} disabled={progress.percent >= 100}
        onPress={() => studio.pause(project.id)}/>}

      {steps.slice(0, -1).map((step, index) => {
        const value = progress.steps?.[index];
        const active = index === progress.stage;
        const done = value === 100;
        return <View key={step} style={s.between}>
          <View style={[s.row, {flex: 1}]}>
            <Icon size={18} name={done ? 'check-circle' : active ? 'progress-clock' : 'circle-outline'}
              color={done ? c.green : active ? c.accent : c.muted}/>
            <Text style={[s.small, active && {color: c.text}]}>{step}</Text>
          </View>
          <Text style={s.small}>{value === 'skipped' ? 'Skipped' : String(value ?? 0) + '%'}</Text>
        </View>;
      })}
      {progress.preview && <View style={{gap: 6}}>
        <Text style={s.title}>Scene preview</Text>
        {progress.preview.image && <Image source={{uri: 'file://' + progress.preview.image}}
          resizeMode="contain" style={{width: '100%', aspectRatio: 16 / 9, borderRadius: 10}}/>}
        <Text style={s.body}>{progress.preview.title}</Text>
        <Text style={s.small}>{time(progress.preview.start)} – {time(progress.preview.end)} in episode</Text>
      </View>}
    </View>}
    {!progress && !search && !episodeForm && project.status === 'paused' && <View style={s.panel}>
      <Text style={s.title}>{project.error ? 'Processing paused' : 'Ready to create shorts'}</Text>
      {!!project.error && <Text selectable style={[s.body, { color: c.warn }]}>{project.error}</Text>}
      <Button label={project.error ? 'Resume processing' : 'Create shorts'} icon="play" disabled={Boolean(studio.active)}
        onPress={() => studio.start(project, project.settings)}/>
      {project.error && /timestamp|Whisper/i.test(project.error) &&
        <Button label="Transcription settings" variant="outline" onPress={() => navigation.navigate('Studio', {screen: 'Settings'})}/>}

    </View>}
    {!episodeForm && (canSearch || Boolean(progress && progress.stage >= 2)) && (search ? <View style={s.panel}>
      <Text style={s.title}>Find new moments</Text>
      <Text style={s.small}>Reuse this episode and its saved transcript. Your earlier shorts stay in this project.</Text>
      <MomentSearchOptions value={search} change={setSearch}/>
      {running && <Text style={s.small}>Pause this run or wait for it to finish before starting the new search.</Text>}
      <Button label={'Create up to ' + targetShortCount(search) + ' new ' + (targetShortCount(search) === 1 ? 'short' : 'shorts')} icon="play"
        disabled={Boolean(studio.active)} onPress={() => {
          setSearch(undefined);
          void studio.start(project, search, true);
        }}/>
      <Button label="Cancel" variant="outline" onPress={() => setSearch(undefined)}/>
    </View> : <Button label="Find new moments" icon="magnify" variant="outline" disabled={Boolean(studio.active && !running)}
      onPress={() => setSearch(project.settings)}/>)}
    {!progress && project.status === 'ready' && project.processingMs !== undefined &&
      <Text style={s.small}>Total processing time {time(project.processingMs / 1000)}</Text>}
    {!progress && project.status === 'ready' && project.error && <Text style={s.body}>{project.error}</Text>}
    {!!project.clips.length && <>
      <View style={s.between}><View style={{flex: 1}}><Text style={s.headerText}>{project.clips.length} {project.clips.length === 1 ? 'short' : 'shorts'}</Text>
        <Text style={s.small}>Tap to edit · trash icon or long press to delete</Text></View>
        <Pressable style={s.square} accessibilityLabel="Export all shorts" accessibilityRole="button" onPress={() => navigation.navigate('Export', { id: project.id })}>
          <Icon name="tray-arrow-down"/>
        </Pressable>
      </View>
      {clipGroups.filter(group => group.clips.length).map(group => <View key={group.title || 'shorts'} style={{gap: 10}}>
        {!!group.title && <Text style={s.title}>{group.title}</Text>}
        <View style={styles.grid}>
        {group.clips.map(clip => <Pressable key={clip.id} accessibilityRole="button" style={styles.card}
          accessibilityHint="Opens the editor. Long press to delete this short."
          onLongPress={running ? undefined : () => confirmClipDelete(clip)} onPress={() =>
          navigation.navigate('Editor', { id: project.id, clip: clip.id })}>
          <View style={styles.cover}>
            <Image style={StyleSheet.absoluteFill} resizeMode="cover" source={{ uri: 'file://' + clip.thumbnail }}/>
            <View style={styles.score}><Icon name="lightning-bolt" size={15}/><Text style={styles.scoreText}>{clip.score}</Text></View>
            <View style={styles.play}><Icon name="play" color={c.text}/></View>
            <Text style={styles.length}>{time(clip.end - clip.start)}</Text>
            {!running && <Pressable accessibilityRole="button" accessibilityLabel={'Delete ' + clip.title} hitSlop={8}
              style={styles.remove} onPress={() => confirmClipDelete(clip)}>
              <Icon name="trash-can-outline" size={17} color={c.text}/></Pressable>}
          </View>
          <View style={{ padding: 10, gap: 5 }}>
            <Text numberOfLines={2} style={s.title}>{clip.title}</Text>
            {clip.sceneRequestId !== undefined && <Text style={s.small}>Requested scene {clip.sceneRequestId}</Text>}
            <Text numberOfLines={2} style={s.small}>{clip.hook}</Text>
            {!!clip.snippet && <Text numberOfLines={2} style={[s.small, { fontSize: 11 }]}>{clip.snippet}</Text>}
          </View>
        </Pressable>)}
        </View>
      </View>)}
    </>}
  </Page>;
}

const styles = StyleSheet.create({
  percent: { color: c.accent, fontSize: 26, fontWeight: '900' },
  track: { height: 8, backgroundColor: c.border, borderRadius: 10, overflow: 'hidden' },
  bar: { height: '100%', backgroundColor: c.accent },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  card: { width: '48.5%', backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 14, overflow: 'hidden' },
  cover: { width: '100%', aspectRatio: 0.72, backgroundColor: c.raised, alignItems: 'center', justifyContent: 'center' },
  score: { position: 'absolute', top: 9, left: 9, flexDirection: 'row', padding: 5, borderRadius: 8, alignItems: 'center', backgroundColor: '#221633ee' },
  scoreText: { color: c.accent, fontWeight: '900' },
  play: { height: 41, width: 41, borderRadius: 21, backgroundColor: '#0e0d14b0', alignItems: 'center', justifyContent: 'center' },
  remove: { position: 'absolute', top: 9, right: 9, height: 32, width: 32, borderRadius: 16, backgroundColor: '#0e0d14cc',
    alignItems: 'center', justifyContent: 'center' },
  length: { position: 'absolute', bottom: 9, right: 9, backgroundColor: '#0e0d14dd', color: c.text, borderRadius: 5, padding: 5, fontSize: 11, fontWeight: '800' },
});
