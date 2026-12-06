import React, { useEffect, useState } from 'react';
import { Alert, Linking, Text, TextInput, View } from 'react-native';
import DocumentPicker from 'react-native-document-picker';
import RNFS from 'react-native-fs';
import { OptionsForm } from '../components/Options';
import { Button, c, Choices, Header, Page, s, Section } from '../components/ui';
import { testHostedConnection } from '../services/ai/providers';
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
  const [connectionResult, setConnectionResult] = useState<{ draft: Credentials; message: string }>();
  const clearTemp = useStudio(state => state.clearTemp);
  const refresh = () => Promise.all([usedSpace().then(setStorage), Promise.all([RNFS.exists(models.Whisper.file), RNFS.exists(models.Qwen.file)]).then(([Whisper, Qwen]) => setInstalled({Whisper, Qwen}))]);
  useEffect(() => {
    Promise.all([getCredentials().then(setKeys), preferences().then(setOptions), refresh()])
      .then(() => setLoaded(true)).catch(error => setFeedback(String(error)));
  }, []);

  async function perform(key: string, task: () => Promise<unknown>, success: string, report: (message: string) => void = setFeedback) {
    setBusy(key); report('');
    try { await task(); report(success); }
    catch (error) { if (!DocumentPicker.isCancel(error)) report(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(''); }
  }

  const modelConfig = keys.provider === 'Local' || keys.provider === 'OpenRouter' ? undefined : providerModels[keys.provider];
  const modelLabels: Record<string, string> | undefined = modelConfig?.labels;

  const reportConnection = (message: string) => setConnectionResult({ draft: keys, message });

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
        {keys.provider !== 'Local' && <>
          <Text style={s.title}>Transcription</Text>
          <Choices values={['Provider', 'Whisper'] as const} selected={keys.transcription ?? 'Provider'}
            label={mode => mode === 'Whisper' ? 'Local Whisper' : keys.provider}
            onSelect={transcription => setKeys({ ...keys, transcription })}/>
          <Text style={s.small}>{keys.transcription === 'Whisper'
            ? 'New audio is transcribed and translated on this phone. Download Whisper below.'
            : keys.provider + ' transcribes and translates the audio.'}</Text>
        </>}
        <Text style={s.small}>{keys.provider === 'Local' ? 'Qwen selects moments on this phone.' : 'The selected service handles scene analysis and narration. Pricing and limits depend on the provider.'}</Text>
        {keys.provider !== 'Local' && <Button label="Test connection" variant="outline"
          busy={busy === 'test-connection'} disabled={!loaded || Boolean(busy) || !keys[keys.provider]?.trim()}
          onPress={() => perform('test-connection', () => testHostedConnection(keys),
            keys.provider + ' responded to the test prompt.', reportConnection)}/>}
        <Button label="Save connection" disabled={!loaded || Boolean(busy)}
          onPress={() => perform('keys', () => saveCredentials(keys), 'Connection saved.', reportConnection)}/>
        {connectionResult?.draft === keys && !!connectionResult.message &&
          <Text accessibilityLiveRegion="polite" style={s.body}>{connectionResult.message}</Text>}
      </View>
    </Section>
    <Section title="Offline models">
      <Text style={s.body}>Whisper translates dialogue on this phone in Local mode or with Local Whisper selected. Qwen handles scene selection in Local mode.</Text>
      {(['Whisper', 'Qwen'] as const).map(name => <Button key={name} label={installed[name] ? name + ' installed' : 'Download ' + name + ' · ' + bytes(models[name].size)}
        disabled={installed[name] || Boolean(busy) || !loaded} onPress={() => perform(name, async () => { await downloadModel(name, setFeedback); await refresh(); }, name + ' installed.')}/>)}
      {!!feedback && <Text accessibilityLiveRegion="polite" style={s.body}>{feedback}</Text>}
    </Section>
    <Section title="English narration">
      <Choices values={['Automatic', 'Gemini', 'Groq', 'Marmalade', 'RHVoice'] as const} selected={keys.narrationEngine ?? 'Automatic'}
        label={engine => engine === 'Marmalade' ? 'Marmalade / Kokoro' : engine === 'Gemini' ? 'Gemini voice' : engine === 'Groq' ? 'Groq voice' : engine}
        onSelect={narrationEngine => setKeys({...keys, narrationEngine})}/>
      <Text style={s.small}>{keys.narrationEngine === 'Marmalade'
        ? 'Free and offline. Install Marmalade, download Kokoro, and select an English voice inside Marmalade. ClipAI uses that voice for narration.'
        : keys.narrationEngine === 'RHVoice' ? 'Free and offline. Install RHVoice and download an English voice.'
        : keys.narrationEngine === 'Gemini' ? 'Natural, expressive voices from Gemini. A free Google AI Studio key works within its daily free limits. Works with any provider above.'
        : keys.narrationEngine === 'Groq' ? 'Natural Orpheus voices from Groq. A free Groq key works within its rate limits. Works with any provider above.'
        : 'Uses the selected API for narration, or RHVoice in Local mode.'}</Text>
      {(keys.narrationEngine === 'Gemini' || keys.narrationEngine === 'Groq') && keys.narrationEngine !== keys.provider &&
        <TextInput accessibilityLabel={keys.narrationEngine + ' API key for narration'} secureTextEntry autoCapitalize="none" autoCorrect={false}
          value={keys[keys.narrationEngine] ?? ''} onChangeText={text => setKeys({ ...keys, [keys.narrationEngine!]: text })}
          placeholder={keys.narrationEngine + ' API key'} placeholderTextColor={c.muted} style={s.input}/>}
      {keys.narrationEngine === 'Gemini' && <Button label="Get a free Gemini key" variant="outline"
        onPress={() => perform('voice', () => Linking.openURL('https://aistudio.google.com/apikey'), '')}/>}
      {keys.narrationEngine === 'Groq' && <Button label="Get a free Groq key" variant="outline"
        onPress={() => perform('voice', () => Linking.openURL('https://console.groq.com/keys'), '')}/>}
      <Button label="Get Marmalade" variant="outline" onPress={() => perform('voice', () => Linking.openURL('https://f-droid.org/en/packages/app.marmalade.tts/'), '')}/>
      <Button label="Get RHVoice" variant="outline" onPress={() => perform('voice', () => Linking.openURL('https://f-droid.org/packages/com.github.olga_yakovleva.rhvoice.android/'), '')}/>
      <Button label="Save narration engine" disabled={!loaded || Boolean(busy)}
        onPress={() => perform('keys', () => saveCredentials(keys), 'Narration engine saved.', reportConnection)}/>
      {connectionResult?.draft === keys && !!connectionResult.message &&
        <Text accessibilityLiveRegion="polite" style={s.small}>{connectionResult.message}</Text>}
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
