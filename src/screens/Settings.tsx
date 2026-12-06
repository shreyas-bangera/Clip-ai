import React, { useEffect, useState } from 'react';
import { Alert, Linking, Text, TextInput, View } from 'react-native';
import DocumentPicker from 'react-native-document-picker';
import RNFS from 'react-native-fs';
import { OptionsForm } from '../components/Options';
import { Button, c, Choices, Header, Page, s, Section } from '../components/ui';
import { downloadModel, models } from '../services/models';
import { getCredentials, preferences, saveCredentials, savePreferences, usedSpace } from '../services/project';
import { useStudio } from '../store';
import { aiProviders, defaults, providerModels, type Credentials } from '../types';
import { bytes } from '../utils/format';

export function Settings() {
  const [keys, setKeys] = useState<Credentials>({ provider: 'Local', Groq: '', OpenRouter: '' });
  const [options, setOptions] = useState(defaults);
  const [storage, setStorage] = useState(0);
  const [installed, setInstalled] = useState({ Whisper: false, Qwen: false });
  const [busy, setBusy] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [feedback, setFeedback] = useState('');
  const clearTemp = useStudio(state => state.clearTemp);
  const refresh = () => Promise.all([usedSpace().then(setStorage), Promise.all([RNFS.exists(models.Whisper.file), RNFS.exists(models.Qwen.file)]).then(([Whisper, Qwen]) => setInstalled({Whisper, Qwen}))]);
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

  const modelConfig = keys.provider === 'Local' || keys.provider === 'OpenRouter' ? undefined : providerModels[keys.provider];
  const modelLabels: Record<string, string> | undefined = modelConfig?.labels;

  return <Page>
    <Header title="Settings"/>
    <Section title="AI connections">
      <View style={s.panel}>
        <Text style={s.title}>Scene selection and English scripts</Text>
        <Choices values={aiProviders} selected={keys.provider} onSelect={provider => setKeys({ ...keys, provider })}/>
        {keys.provider !== 'Local' && <TextInput accessibilityLabel={keys.provider + ' API key'} secureTextEntry autoCapitalize="none" autoCorrect={false}
          value={keys[keys.provider] ?? ''} onChangeText={text => setKeys({ ...keys, [keys.provider]: text })}
          placeholder={keys.provider + ' API key'} placeholderTextColor={c.muted} style={s.input}/>}
        {modelConfig && modelLabels && <>
          <Text style={s.title}>{keys.provider} model</Text>
          <Choices values={Object.keys(modelLabels)} selected={keys[modelConfig.field] ?? modelConfig.defaultModel}
            label={model => modelLabels[model]} onSelect={model => setKeys({ ...keys, [modelConfig.field]: model })}/>
        </>}
        <Text style={s.small}>{keys.provider === 'Local' ? 'Qwen selects moments on this phone.' : 'The selected service receives audio for transcription, scene data for analysis, and scripts for narration. Pricing and limits depend on the provider.'}</Text>
        <Button label="Save connection" disabled={!loaded || Boolean(busy)} onPress={() => perform('keys', () => saveCredentials(keys), 'Connection saved.')}/>
      </View>
    </Section>
    <Section title="Offline models">
      <Text style={s.body}>In Local mode, Whisper translates episode dialogue into English and Qwen selects scenes.</Text>
      {(['Whisper', 'Qwen'] as const).map(name => <Button key={name} label={installed[name] ? name + ' installed' : 'Download ' + name + ' · ' + bytes(models[name].size)}
        disabled={installed[name] || Boolean(busy) || !loaded} onPress={() => perform(name, async () => { await downloadModel(name, setFeedback); await refresh(); }, name + ' installed.')}/>)}
      {!!feedback && <Text accessibilityLiveRegion="polite" style={s.body}>{feedback}</Text>}
    </Section>
    <Section title="English narration">
      <Text style={s.body}>For local narration, install RHVoice and download an English voice. Hosted providers use their own speech models.</Text>
      <Button label="Get RHVoice" onPress={() => perform('voice', () => Linking.openURL('https://f-droid.org/packages/com.github.olga_yakovleva.rhvoice.android/'), '')}/>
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
