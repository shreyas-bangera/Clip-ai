import React, { useEffect, useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import DocumentPicker from 'react-native-document-picker';
import RNFS from 'react-native-fs';
import { OptionsForm } from '../components/Options';
import { Button, c, Choices, Header, Page, s, Section } from '../components/ui';
import { testKey } from '../services/ai/providers';
import { getCredentials, importModel, modelFile, preferences, saveCredentials, savePreferences, usedSpace } from '../services/project';
import { useStudio } from '../store';
import { defaults, type Credentials } from '../types';
import { bytes } from '../utils/format';

const fields = [
  ['openai', 'OpenAI', 'Required for scene selection and translation'],
  ['eleven', 'ElevenLabs', 'Preferred narration provider'],
  ['google', 'Google Cloud TTS', 'Optional backup narration provider'],
] as const;

export function Settings() {
  const [keys, setKeys] = useState<Credentials>({ openai: '', eleven: '', google: '' });
  const [options, setOptions] = useState(defaults);
  const [storage, setStorage] = useState(0);
  const [model, setModel] = useState(false);
  const [busy, setBusy] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [feedback, setFeedback] = useState('');
  const clearTemp = useStudio(state => state.clearTemp);
  const refresh = () => Promise.all([usedSpace().then(setStorage), RNFS.exists(modelFile).then(setModel)]);
  useEffect(() => {
    Promise.all([getCredentials().then(setKeys), preferences().then(setOptions), refresh()])
      .then(() => setLoaded(true)).catch(error => setFeedback(String(error)));
  }, []);

  async function perform(key: string, task: () => Promise<unknown>, success: string) {
    setBusy(key); setFeedback('');
    try { await task(); setFeedback(success); }
    catch (error) { if (!DocumentPicker.isCancel(error)) setFeedback(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(''); }
  }

  return <Page>
    <Header title="Settings"/>
    <Section title="AI connections">
      <View style={s.panel}>
        {fields.map(([key, label, detail]) => <View key={key} style={{ gap: 6 }}>
          <Text style={s.title}>{label}</Text><Text style={s.small}>{detail}</Text>
          <View style={s.row}>
            <TextInput accessibilityLabel={label + ' API key'} secureTextEntry autoCapitalize="none" autoCorrect={false}
              value={keys[key]} onChangeText={text => setKeys({ ...keys, [key]: text })}
              placeholder="API key" placeholderTextColor={c.muted} style={[s.input, { flex: 1 }]}/>
            {key !== 'google' && <Button label="Test" variant="outline" busy={busy === key} disabled={Boolean(busy)} onPress={() =>
              perform(key, () => testKey(key, keys[key].trim()), label + ' connection verified.')}/>}
          </View>
        </View>)}
        <Button label="Save API keys" icon="lock-outline" busy={busy === 'keys'} disabled={!loaded || Boolean(busy)} onPress={() =>
          perform('keys', () => saveCredentials({ openai: keys.openai.trim(), eleven: keys.eleven.trim(), google: keys.google.trim() }), 'API keys saved securely.')}/>
      </View>
      {!!feedback && <Text accessibilityLiveRegion="polite" style={[s.body, { color: c.accent }]}>{feedback}</Text>}
      <Text style={s.small}>Episodes and video editing stay on your phone. Audio chunks from the episode, sampled frames, transcripts and scripts go to the configured AI providers. OpenAI provides narration when the other voice providers are unavailable.</Text>
    </Section>
    <Section title="Offline transcription">
      <View style={s.panel}>
        <Text style={s.body}>{model ? 'A local Whisper model is installed.' : 'Import a multilingual Whisper GGML model to transcribe when the cloud service is unavailable. Scene selection and narration still need a connection.'}</Text>
        <Button label={model ? 'Replace Whisper model' : 'Import Whisper model'} icon="folder-download-outline" variant="outline" busy={busy === 'model'} disabled={Boolean(busy)} onPress={() =>
          perform('model', async () => { await importModel(); await refresh(); }, 'Whisper model installed.')}/>
      </View>
    </Section>
    <Section title="Default clip settings">
      <OptionsForm value={options} change={setOptions}/>
    </Section>
    <Section title="Export quality">
      <Choices values={['High', 'Medium', 'Fast'] as const} selected={options.quality} onSelect={quality => setOptions({ ...options, quality })}/>
      <Text style={s.small}>{options.quality === 'High' ? '1080 × 1920 · up to 8 Mbps' : '1080 × 1920 · smaller files'}</Text>
      <Button label="Save defaults" variant="outline" busy={busy === 'defaults'} disabled={!loaded || Boolean(busy)} onPress={() =>
        perform('defaults', () => savePreferences(options), 'Defaults saved.')}/>
    </Section>
    <Section title="Storage">
      <View style={s.panel}>
        <Text style={s.body}>{bytes(storage)} used by ClipAI. Delete individual projects from their results screen.</Text>
        <Button label="Clear temporary files" variant="outline" icon="broom" disabled={Boolean(busy)} busy={busy === 'cache'} onPress={() =>
          perform('cache', async () => { await clearTemp(); await refresh(); Alert.alert('Cache cleared'); }, 'Temporary files cleared.')}/>
      </View>
    </Section>
  </Page>;
}
