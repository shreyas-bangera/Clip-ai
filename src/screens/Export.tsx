import React, { useState } from 'react';
import { PermissionsAndroid, Platform, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Routes } from '../navigation';
import { useStudio } from '../store';
import { device } from '../services/video/device';
import { Button, c, Empty, Header, Icon, Page, s } from '../components/ui';
import { time } from '../utils/format';

export function Export({ navigation, route }: NativeStackScreenProps<Routes, 'Export'>) {
  const project = useStudio(state => state.projects.find(p => p.id === route.params.id));
  const clips = project?.clips.filter(clip => !route.params.clip || clip.id === route.params.clip) || [];
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const uris = clips.flatMap(clip => saved[clip.file] ? [saved[clip.file]] : []);
  const all = clips.length === uris.length;

  async function publish() {
    setBusy(true); setError('');
    try {
      if (Number(Platform.Version) < 29) {
        const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE, {
          title: 'Save videos to your Gallery', message: 'Older Android versions need storage permission to write exported clips.',
          buttonPositive: 'Continue', buttonNegative: 'Cancel',
        });
        if (result !== PermissionsAndroid.RESULTS.GRANTED) throw new Error('Storage permission is needed to save videos on this version of Android.');
      }
      for (const clip of clips) {
        if (saved[clip.file]) continue;
        const uri = await device.publish(clip.file, clip.file.split('/').pop()!);
        setSaved(previous => ({ ...previous, [clip.file]: uri }));
      }
    } catch (problem) { setError(problem instanceof Error ? problem.message : String(problem)); }
    finally { setBusy(false); }
  }

  return <Page>
    <Header title="Export" back={navigation.goBack}/>
    {!clips.length ? <Empty title="No shorts to export" detail="Generate a clip first."/> : <>
      <Text style={s.h1}>{all ? 'Saved to Gallery' : clips.length === 1 ? 'Export your short' : 'Export your shorts'}</Text>
      <Text style={s.body}>MP4 · 1080 × 1920 · 30 fps · Movies/ClipAI</Text>
      <View style={s.panel}>
        {clips.map(clip => <View key={clip.file} style={s.row}>
          <Icon name={saved[clip.file] ? 'check-circle-outline' : 'file-video-outline'} color={saved[clip.file] ? c.green : c.accent}/>
          <Text style={[s.title, { flex: 1 }]}>{clip.title}</Text>
          <Text style={s.small}>{time(clip.end - clip.start)}</Text>
        </View>)}
      </View>
      {!!error && <Text style={[s.body, { color: c.warn }]}>{error}</Text>}
      {!all && <Button label={busy ? 'Saving ' + uris.length + ' / ' + clips.length : 'Save to Gallery'} icon="download-outline" busy={busy} onPress={publish}/>}
      {!!uris.length && !busy && <>
        <Button label={uris.length === 1 ? 'Share video' : 'Share videos'} icon="share-variant-outline" onPress={() =>
          device.share(uris).catch(problem => setError(String(problem)))}/>
        <Text style={s.small}>Choose YouTube, Instagram or TikTok from Android’s share sheet when installed.</Text>
      </>}
    </>}
  </Page>;
}
