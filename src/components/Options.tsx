import React from 'react';
import { Switch, Text, View } from 'react-native';
import type { Options } from '../types';
import { c, Choices, s, Section } from './ui';

export const voices = ['Warm', 'Energetic', 'Deep', 'Bright'] as const;
export const styles = ['Karaoke', 'White', 'Yellow'] as const;

export function OptionsForm({ value, change }: { value: Options; change: (options: Options) => void }) {
  return <View style={{ gap: 18 }}>
    <Section title="Number of shorts">
      <Choices values={[3, 5, 8, 10]} selected={value.count} onSelect={count => change({ ...value, count })}/>
    </Section>
    <Section title="Clip length">
      <Choices values={[30, 45, 60]} selected={value.length} label={length => length + ' sec'} onSelect={length => change({ ...value, length })}/>
    </Section>
    <Section title="Source style">
      <Choices values={['Drama', 'Podcast', 'Vlog', 'Interview', 'Motivational']} selected={value.style} onSelect={style => change({ ...value, style })}/>
    </Section>
    <View style={s.panel}>
      <View style={s.between}><View style={{ flex: 1 }}><Text style={s.title}>AI narration</Text><Text style={s.small}>An original voice-over for each scene</Text></View>
        <Switch accessibilityLabel="AI narration" value={value.narration} onValueChange={narration => change({ ...value, narration })} trackColor={{ true: '#76559d' }} thumbColor={value.narration ? c.accent : c.muted} />
      </View>
      {value.narration && <Choices values={voices} selected={value.voice} onSelect={voice => change({ ...value, voice })}/>}
      {(value.narration || value.subtitles) && <Choices values={['English', 'Hindi'] as const} selected={value.language} onSelect={language => change({ ...value, language })}/>}
    </View>
    <View style={s.panel}>
      <View style={s.between}><View style={{ flex: 1 }}><Text style={s.title}>Burned-in subtitles</Text><Text style={s.small}>Captions appear directly on the video</Text></View>
        <Switch accessibilityLabel="Burned-in subtitles" value={value.subtitles} onValueChange={subtitles => change({ ...value, subtitles })} trackColor={{ true: '#76559d' }} thumbColor={value.subtitles ? c.accent : c.muted} />
      </View>
      {value.subtitles && <Choices values={styles} selected={value.subtitleStyle} onSelect={subtitleStyle => change({ ...value, subtitleStyle })}/>}
    </View>
  </View>;
}
