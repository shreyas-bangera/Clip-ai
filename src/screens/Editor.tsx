import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Switch, Text, TextInput, View } from 'react-native';
import Video from 'react-native-video';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import type { Routes } from '../navigation';
import { resolveLook, type Clip, type Project } from '../types';
import { useStudio } from '../store';
import { bound, time } from '../utils/format';
import { Button, c, Choices, Empty, Header, Icon, Page, s, Section } from '../components/ui';
import { editStyleHelp, styles, voices } from '../components/Options';

function EditorContent({ project, clip, navigation }: { project: Project; clip: Clip; navigation: NativeStackScreenProps<Routes, 'Editor'>['navigation'] }) {
  const studio = useStudio();
  const original = useRef({ start: clip.start, end: clip.end });
  const focused = useIsFocused();
  const [draft, setDraft] = useState(clip);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [playerError, setPlayerError] = useState('');
  useEffect(() => { setDraft(clip); setPlayerError(''); }, [clip]);

  function trim(edge: 'start' | 'end', delta: number) {
    const base = original.current[edge];
    const value = bound(draft[edge] + delta, Math.max(0, base - 5), Math.min(project.duration, base + 5));
    setDraft({ ...draft, [edge]: value });
  }

  const look = draft.editStyle ?? resolveLook(project.settings.editStyle, draft.types);

  const confirmDelete = () => Alert.alert('Delete this short?', 'The video, thumbnail and narration for "' + clip.title +
    '" will be removed from ClipAI. Copies already saved to your Gallery are kept.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete short', style: 'destructive', onPress: () => {
      navigation.goBack();
      studio.removeClip(project.id, clip.id).catch(problem => Alert.alert('Could not delete', String(problem)));
    } },
  ]);

  async function save(voiceOnly: boolean, rewrite = false) {
    setError('');
    const next = voiceOnly ? { ...clip, script: draft.script, voice: draft.voice } : draft;
    if (!next.title.trim() || !next.hook.trim()) { setError('Enter a title and hook.'); return; }
    if (project.settings.narration && !rewrite && !next.script.trim()) { setError('Enter a narration script.'); return; }
    const maxLength = clip.recap ? 179 : 60;
    if (next.end - next.start < 29.99 || next.end - next.start > maxLength + 0.01) {
      setError('The finished clip must be between 30 and ' + maxLength + ' seconds.'); return;
    }
    setBusy(rewrite ? 'rewrite' : voiceOnly ? 'voice' : 'clip');
    try { await studio.regenerate(project, clip, next, {
      voice: next.voice, subtitleStyle: next.subtitleStyle, subtitlePosition: next.subtitlePosition,
      muteOriginalAudio: next.muteOriginalAudio ?? project.settings.muteOriginalAudio ?? false,
      framing: next.framing ?? 'Center crop', editStyle: next.editStyle ?? resolveLook(project.settings.editStyle, next.types),
    }, voiceOnly, rewrite); }
    catch (problem) { setError(problem instanceof Error ? problem.message : String(problem)); }
    finally { setBusy(''); }
  }

  return <Page>
    <Header title="Edit short" back={navigation.goBack}
      action={<Pressable accessibilityRole="button" accessibilityLabel="Delete short" disabled={Boolean(studio.active)}
        style={[s.square, studio.active ? { opacity: 0.4 } : null]} onPress={confirmDelete}>
        <Icon name="trash-can-outline" size={20}/></Pressable>}/>
    <View style={{ alignSelf: 'center', width: '65%', maxWidth: 240, aspectRatio: 9 / 16, borderRadius: 15, overflow: 'hidden', backgroundColor: c.surface }}>
      {focused && <Video key={clip.file} source={{ uri: 'file://' + clip.file }} paused controls resizeMode="contain"
        onError={() => setPlayerError('Android could not play this clip. Try regenerating it.')}
        style={{ width: '100%', height: '100%' }}/>}
    </View>
    {!!playerError && <Text style={[s.body, { color: c.warn }]}>{playerError}</Text>}
    <View style={s.panel}>
      <Text style={s.title}>{clip.score}/100 · AI engagement estimate</Text>
      {!!clip.types?.length && <Text style={s.small}>{clip.types.join(' · ')}</Text>}
      <Text style={s.body}>{clip.reason}</Text>
      {clip.evidence && <Text style={s.small}>{time(clip.evidence.at)} · {clip.evidence.detail}</Text>}
    </View>
    {project.hasAudio && <View style={[s.panel, s.between]}>
      <Text style={s.title}>Mute original audio</Text>
      <Switch accessibilityLabel="Mute original audio" value={draft.muteOriginalAudio ?? project.settings.muteOriginalAudio ?? false}
        onValueChange={muteOriginalAudio => setDraft({ ...draft, muteOriginalAudio })}/>
    </View>}
    <Section title="Title"><TextInput accessibilityLabel="Clip title" value={draft.title} onChangeText={title => setDraft({ ...draft, title })} maxLength={60} style={s.input}/></Section>
    <Section title="Hook"><TextInput accessibilityLabel="Clip hook" value={draft.hook} onChangeText={hook => setDraft({ ...draft, hook })} multiline style={s.input}/></Section>
    {project.settings.narration && <>
      <Section title="Narration script"><TextInput accessibilityLabel="Narration script" value={draft.script} onChangeText={script => setDraft({ ...draft, script })}
        multiline maxLength={3000} style={[s.input, { minHeight: 115, textAlignVertical: 'top' }]}/></Section>
      <Section title="Narration voice"><Choices values={voices} selected={draft.voice} onSelect={voice => setDraft({ ...draft, voice })}/></Section>
    </>}
    <Section title="9:16 framing"><Choices values={['Center crop', 'Fit with blur'] as const}
      selected={draft.framing ?? 'Center crop'}
      onSelect={framing => setDraft({...draft, framing})}/></Section>
    <Section title="Edit style"><Choices values={['Romantic', 'Funny', 'Dramatic', 'Clean'] as const} selected={look}
      onSelect={editStyle => setDraft({...draft, editStyle})}/>
      <Text style={s.small}>{editStyleHelp[look]}</Text></Section>
    <Section title={'Trim · ' + time(draft.end - draft.start)}>
      {(['start', 'end'] as const).map(edge => <View key={edge} style={s.between}>
        <Text style={s.body}>{edge === 'start' ? 'Start' : 'End'} · {time(draft[edge])}</Text>
        <View style={s.row}>
          <Button label="−1 sec" variant="outline" onPress={() => trim(edge, -1)}/>
          <Button label="+1 sec" variant="outline" onPress={() => trim(edge, 1)}/>
        </View>
      </View>)}
    </Section>
    {project.settings.subtitles && <>
      <Section title="Subtitle style"><Choices values={styles} selected={draft.subtitleStyle} onSelect={subtitleStyle => setDraft({ ...draft, subtitleStyle })}/></Section>
      <Section title="Subtitle position"><Choices values={['Lower', 'Middle'] as const} selected={draft.subtitlePosition} onSelect={subtitlePosition => setDraft({ ...draft, subtitlePosition })}/></Section>
    </>}
    {!!error && <Text accessibilityLiveRegion="polite" style={[s.body, { color: c.warn }]}>{error}</Text>}
    {studio.progress && busy && <Text style={s.body}>{studio.progress.detail} · {studio.progress.percent}%</Text>}
    <Button label="Regenerate clip" icon="refresh" busy={busy === 'clip'} disabled={Boolean(studio.active)} onPress={() => save(false)}/>
    {project.settings.narration && <Button label="Regenerate voice only" icon="waveform" variant="outline" busy={busy === 'voice'} disabled={Boolean(studio.active)} onPress={() => save(true)}/>}
    {project.settings.narration && <Button label="Rewrite and regenerate narration" icon="refresh" variant="outline"
      busy={busy === 'rewrite'} disabled={Boolean(studio.active)} onPress={() => save(true, true)}/>}
    <Button label="Export short" icon="download-outline" variant="outline" disabled={Boolean(busy)} onPress={() => navigation.navigate('Export', { id: project.id, clip: clip.id })}/>
    <Button label="Delete short" icon="trash-can-outline" variant="outline" disabled={Boolean(busy || studio.active)} onPress={confirmDelete}/>
  </Page>;
}

export function Editor(props: NativeStackScreenProps<Routes, 'Editor'>) {
  const project = useStudio(state => state.projects.find(p => p.id === props.route.params.id));
  const clip = project?.clips.find(c => c.id === props.route.params.clip);
  if (!project || !clip) return <Page><Header title="Edit short" back={props.navigation.goBack}/><Empty title="Short unavailable" detail="Return to the project to choose another clip."/></Page>;
  return <EditorContent key={clip.id} project={project} clip={clip} navigation={props.navigation}/>;
}
