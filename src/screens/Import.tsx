import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import DocumentPicker from 'react-native-document-picker';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Routes } from '../navigation';
import { defaults, targetShortCount, type Project } from '../types';
import { importVideo, pickVideo, preferences, videoLink, type VideoSource } from '../services/project';
import { remove, work } from '../services/video/device';
import { bytes, time } from '../utils/format';
import { useStudio } from '../store';
import { EpisodeDetails } from '../components/EpisodeDetails';
import { OptionsForm } from '../components/Options';
import { Button, c, Choices, Header, Icon, Page, s } from '../components/ui';

export function Import({ navigation }: NativeStackScreenProps<Routes, 'Import'>) {
  const [options, setOptions] = useState(defaults);
  const [project, setProject] = useState<Project>();
  const [episodeForm, setEpisodeForm] = useState(false);
  const [link, setLink] = useState('');
  const [showLink, setShowLink] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const studio = useStudio();
  useEffect(() => {
    preferences().then(setOptions).catch(problem => setError(String(problem))).finally(() => setLoading(false));
  }, []);

  async function choose(source: () => VideoSource | Promise<VideoSource>) {
    setStatus('Opening import…'); setBusy(true);
    setError('');
    try {
      const value = await source();
      const imported = await importVideo(value, options, setStatus);
      try { await studio.put(imported); } catch (problem) { await remove(work(imported.id)); throw problem; }
      setProject(imported);
    } catch (problem) {
      if (!DocumentPicker.isCancel(problem)) setError(problem instanceof Error ? problem.message : String(problem));
    } finally { setBusy(false); }
  }

  return <Page>
    <Header title="Import episode" back={navigation.goBack}/>
    {project ? <>
      <View style={s.panel}>
        <View style={s.row}><View style={s.thumb}><Icon name="movie-open-outline"/>
          <Image style={StyleSheet.absoluteFill} source={{ uri: 'file://' + work(project.id) + '/cover.jpg' }}/></View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={s.title} numberOfLines={2}>{project.name}</Text>
            <Text style={s.small}>{time(project.duration)}  ·  {project.width} × {project.height}  ·  {bytes(project.size)}</Text>
          </View>
        </View>
      </View>
      {project.audioTracks && project.audioTracks.length > 1 && <View style={s.panel}>
        <Text style={s.title}>Source audio track</Text>
        <Choices values={project.audioTracks.map(track => track.index)} selected={project.audioTrack ?? 0}
          label={index => project.audioTracks![index].label} onSelect={audioTrack => setProject({ ...project, audioTrack })}/>
      </View>}
      {project.episode && <Text style={s.small}>{project.episode.title} · S{project.episode.season} E{project.episode.number}</Text>}
      {episodeForm ? <EpisodeDetails initial={project.episode} onCancel={() => setEpisodeForm(false)}
        onSave={async episode => {
          const updated = {...project, episode};
          await studio.put(updated);
          setProject(updated);
          setEpisodeForm(false);
        }}/> : <Button label="Drama & episode" variant="outline" icon="magnify" onPress={() => setEpisodeForm(true)}/>}
      <OptionsForm value={options} change={setOptions} showSceneRequests/>
      <Button label={'Create ' + targetShortCount(options) + (targetShortCount(options) === 1 ? ' short' : ' shorts')} icon="creation" disabled={Boolean(studio.active) || episodeForm} onPress={() => {
        navigation.replace('Project', { id: project.id });
        studio.start(project, options);
      }}/>
    </> : <>
      <View style={{ gap: 6 }}><Text style={s.h1}>Choose a video</Text>
        <Text style={s.body}>Pick a K-drama episode to find its strongest scenes.</Text>
      </View>
      <Pressable disabled={busy || loading} accessibilityRole="button" accessibilityLabel="Browse video files"
        onPress={() => choose(pickVideo)} style={styles.drop}>
        {busy ? <ActivityIndicator color={c.accent} size="large"/> : <Icon name="file-video-outline" size={36}/>}
        <Text style={s.title}>{busy ? status : 'Browse video files'}</Text>
        <Text style={s.small}>MP4, MOV, MKV, WebM · Up to 4 GB or 3 hours</Text>
      </Pressable>
      <Button label={showLink ? 'Hide link input' : 'Use a video link'} icon="link-variant" variant="outline" onPress={() => setShowLink(!showLink)}/>
      {showLink && <View style={s.panel}>
        <Text style={s.body}>Paste a public direct download or Google Drive file link.</Text>
        <TextInput accessibilityLabel="Video download link" value={link} onChangeText={setLink} placeholder="https://…" placeholderTextColor={c.muted} autoCapitalize="none" keyboardType="url" style={s.input}/>
        <Button label="Download video" icon="download-outline" busy={busy} disabled={!link.trim() || loading} onPress={() => choose(() => videoLink(link))}/>
      </View>}
    </>}
    {!!error && <Text accessibilityLiveRegion="polite" style={[s.body, { color: c.warn }]}>{error}</Text>}
  </Page>;
}

const styles = StyleSheet.create({
  drop: { minHeight: 170, paddingVertical: 26, paddingHorizontal: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: '#8d6db2',
    borderRadius: 18, backgroundColor: '#211831', justifyContent: 'center', alignItems: 'center', gap: 12 },
});
