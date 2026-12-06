import React, { useState } from 'react';
import { Linking, Text, TextInput, View } from 'react-native';
import type { EpisodeContext } from '../types';
import { resolveEpisode, searchDramas, type DramaResult } from '../services/episode';
import { getCredentials } from '../services/project';
import { Button, c, s } from './ui';

export function EpisodeDetails({ initial, disabled, onSave, onCancel }: {
  initial?: EpisodeContext; disabled?: boolean;
  onSave: (details: EpisodeContext | undefined) => void | Promise<void>; onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [season, setSeason] = useState(String(initial?.season ?? 1));
  const [episode, setEpisode] = useState(initial ? String(initial.number) : '');
  const [summary, setSummary] = useState(initial?.summary ?? '');
  const [manualSummary, setManualSummary] = useState(initial?.summaryOrigin === 'manual' ||
    Boolean(initial?.summary && !initial.summaryOrigin && !initial.sources?.length));
  const [details, setDetails] = useState(initial);
  const [showId, setShowId] = useState(initial?.showId);
  const [matches, setMatches] = useState<DramaResult[]>([]);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const validNumber = (text: string) => /^\d{1,4}$/.test(text) && Number(text) > 0;
  const valid = title.trim() && validNumber(season) && validNumber(episode);
  const currentDetails = details?.title === title.trim() && details.season === Number(season) &&
    details.number === Number(episode) && details.showId === showId ? details : undefined;
  const draft = (): EpisodeContext => ({
    ...currentDetails, title: title.trim(), season: Number(season), number: Number(episode), showId,
    summary: summary.trim() || undefined, summaryOrigin: summary.trim() ? (manualSummary ? 'manual' : 'lookup') : undefined,
  });

  async function perform(action: string, task: () => Promise<void>) {
    setBusy(action);
    setMessage('');
    try { await task(); }
    catch { setMessage(action === 'save' ? 'Could not save the episode details.' : 'Lookup failed. You can still enter the episode details manually.'); }
    finally { setBusy(''); }
  }

  function changeIdentity() {
    setDetails(undefined);
    if (!manualSummary) setSummary('');
    setMessage('');
  }

  return <View style={s.panel}>
    <Text style={s.title}>Drama &amp; episode</Text>
    <TextInput accessibilityLabel="Drama title" placeholder="Drama title" placeholderTextColor={c.muted} style={s.input}
      maxLength={150} editable={!busy && !disabled} value={title} onChangeText={value => {
        setTitle(value); setShowId(undefined); setMatches([]); changeIdentity();
      }}/>
    <Button label="Search dramas" variant="outline" icon="magnify" busy={busy === 'search'}
      disabled={!title.trim() || Boolean(busy) || disabled} onPress={() => perform('search', async () => {
        const results = await searchDramas(title);
        setMatches(results);
        if (!results.length) setMessage('No drama found. You can use the title you entered.');
      })}/>
    {matches.map(show => <Button key={show.id} variant="outline"
      label={[show.title, show.year, show.country].filter(Boolean).join(' · ')} disabled={Boolean(busy) || disabled}
      onPress={() => { setTitle(show.title); setShowId(show.id); setMatches([]); changeIdentity(); }}/>)}
    <View style={s.row}>
      <TextInput accessibilityLabel="Season number" placeholder="Season" placeholderTextColor={c.muted}
        keyboardType="number-pad" maxLength={4} style={[s.input, {flex: 1}]} editable={!busy && !disabled} value={season}
        onChangeText={value => {setSeason(value); changeIdentity();}}/>
      <TextInput accessibilityLabel="Episode number" placeholder="Episode" placeholderTextColor={c.muted}
        keyboardType="number-pad" maxLength={4} style={[s.input, {flex: 1}]} editable={!busy && !disabled} value={episode}
        onChangeText={value => {setEpisode(value); changeIdentity();}}/>
    </View>
    <Text style={s.small}>Looks up the title and episode on TVmaze. Gemini can search the web when an episode summary is missing.</Text>
    <Button label="Find summary & cast" variant="outline" busy={busy === 'lookup'} disabled={!valid || Boolean(busy) || disabled}
      onPress={() => perform('lookup', async () => {
        const found = await resolveEpisode(draft(), await getCredentials());
        setShowId(found.showId);
        setDetails(found);
        setSummary(found.summary ?? '');
        setManualSummary(found.summaryOrigin === 'manual');
        setMessage(found.summary ? 'Episode summary found.' : 'No episode summary found. You can add your own summary below.');
      })}/>
    <TextInput accessibilityLabel="Episode summary" placeholder="Episode summary or character notes (optional)"
      placeholderTextColor={c.muted} multiline style={[s.input, {minHeight: 82, textAlignVertical: 'top'}]}
      editable={!busy && !disabled} value={summary} onChangeText={value => { setSummary(value); setManualSummary(true); }}/>
    {!!currentDetails?.characters?.length && <Text style={s.small}>{currentDetails.characters.join(' · ')}</Text>}
    {currentDetails?.sources?.map(source => <View key={source.url}>
      <Text style={[s.small, {color: c.accent}]} accessibilityRole="link"
        onPress={() => Linking.openURL(source.url).catch(() => setMessage('Could not open the source link.'))}>{source.label}</Text>
    </View>)}
    {!!message && <Text accessibilityLiveRegion="polite" style={s.small}>{message}</Text>}
    <Button label="Save episode details" busy={busy === 'save'} disabled={!valid || Boolean(busy) || disabled}
      onPress={() => perform('save', async () => { await onSave(draft()); })}/>
    {initial && <Button variant="outline" label="Clear episode details" disabled={Boolean(busy) || disabled}
      onPress={() => perform('save', async () => { await onSave(undefined); })}/>}
    <Button variant="outline" label="Cancel" disabled={Boolean(busy)} onPress={onCancel}/>
  </View>;
}
