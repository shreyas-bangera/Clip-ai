import React from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { momentTypes, type MomentType, type Options } from '../types';
import { Button, c, Choices, s, Section } from './ui';

export const voices = ['Warm', 'Energetic', 'Deep', 'Bright'] as const;
export const styles = ['Karaoke', 'White', 'Yellow'] as const;

type Props = { value: Options; change: (options: Options) => void };

export function MomentSearchOptions({value, change}: Props) {
  const selectedTypes = value.momentTypes ?? [];
  return <View style={{gap: 18}}>
    <Section title="Number of shorts">
      <Choices values={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]} selected={value.count} onSelect={count => change({ ...value, count })}/>
    </Section>
    <Section title="Clip length">
      <Choices values={[30, 45, 60]} selected={value.length} label={length => length + ' sec'} onSelect={length => change({ ...value, length })}/>
      <View style={s.between}>
        <Button label="−1 sec" variant="outline" disabled={value.length <= 30} onPress={() => change({ ...value, length: value.length - 1 })}/>
        <Text style={s.title} accessibilityLiveRegion="polite">{value.length} seconds</Text>
        <Button label="+1 sec" variant="outline" disabled={value.length >= 60} onPress={() => change({ ...value, length: value.length + 1 })}/>
      </View>
    </Section>
    <Section title="Moment types">
      <Text style={s.small}>Choose any combination. With none selected, ClipAI looks for all types.</Text>
      <View style={s.choices}>{(Object.keys(momentTypes) as MomentType[]).map(type => {
        const checked = selectedTypes.includes(type);
        return <Pressable key={type} accessibilityRole="checkbox" accessibilityState={{checked}}
          onPress={() => change({ ...value, momentTypes: checked ? selectedTypes.filter(item => item !== type) : [...selectedTypes, type] })}
          style={[s.choice, checked && s.chosen]}>
          <Text style={[s.choiceText, checked && {color: c.accent}]}>{type}</Text>
        </Pressable>;
      })}</View>
    </Section>
  </View>;
}

export function OptionsForm({ value, change }: Props) {
  return <View style={{ gap: 18 }}>
    <MomentSearchOptions value={value} change={change}/>
    <Section title="Source style">
      <Choices values={['Drama', 'Podcast', 'Vlog', 'Interview', 'Motivational']} selected={value.style} onSelect={style => change({ ...value, style })}/>
    </Section>
    <View style={s.panel}>
      <View style={s.between}>
        <View style={{flex: 1}}><Text style={s.title}>Review scene frames with Gemini</Text>
          <Text style={s.small}>Send still frames from shortlisted scenes to Gemini to check visual reactions and narration.</Text></View>
        <Switch accessibilityLabel="Review scene frames with Gemini" value={value.reviewFrames ?? false}
          onValueChange={reviewFrames => change({ ...value, reviewFrames })}/>
      </View>
    </View>
    <View style={s.panel}>
      <View style={s.between}><View style={{ flex: 1 }}><Text style={s.title}>AI narration</Text><Text style={s.small}>An original voice-over for each scene</Text></View>
        <Switch accessibilityLabel="AI narration" value={value.narration} onValueChange={narration => change({ ...value, narration })} trackColor={{ true: '#76559d' }} thumbColor={value.narration ? c.accent : c.muted} />
      </View>
      {value.narration && <Choices values={voices} selected={value.voice} onSelect={voice => change({ ...value, voice })}/>}
      <Text style={s.small}>Korean and Hindi speech is translated into English.</Text>
    </View>
    <View style={s.panel}>
      <View style={s.between}>
        <View style={{flex: 1}}><Text style={s.title}>Mute original audio</Text>
          <Text style={s.small}>{value.narration ? 'The final short will use only the narration audio.' : 'The final short will be silent.'}</Text></View>
        <Switch accessibilityLabel="Mute original audio" value={value.muteOriginalAudio ?? false}
          onValueChange={muteOriginalAudio => change({ ...value, muteOriginalAudio })}/>
      </View>
    </View>
    <View style={s.panel}>
      <View style={s.between}><View style={{ flex: 1 }}><Text style={s.title}>Burned-in subtitles</Text><Text style={s.small}>Captions appear directly on the video</Text></View>
        <Switch accessibilityLabel="Burned-in subtitles" value={value.subtitles} onValueChange={subtitles => change({ ...value, subtitles })} trackColor={{ true: '#76559d' }} thumbColor={value.subtitles ? c.accent : c.muted} />
      </View>
      {value.subtitles && <Choices values={styles} selected={value.subtitleStyle} onSelect={subtitleStyle => change({ ...value, subtitleStyle })}/>}
    </View>
  </View>;
}
