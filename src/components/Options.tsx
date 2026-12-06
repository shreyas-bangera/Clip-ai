import React from 'react';
import { Pressable, Switch, Text, TextInput, View } from 'react-native';
import { momentTypes, sceneRequestsFor, type EditStyle, type MomentType, type NarrationTone, type Options } from '../types';
import { Button, c, Choices, s, Section } from './ui';

export const voices = ['Cute', 'Warm', 'Energetic', 'Deep', 'Bright'] as const;
export const styles = ['Karaoke', 'White', 'Yellow'] as const;
export const editStyles: readonly EditStyle[] = ['Auto', 'Romantic', 'Funny', 'Dramatic', 'Clean'];
export const editStyleHelp: Record<EditStyle, string> = {
  Auto: 'Matches each short: romance gets the romantic look, comedy the funny look, conflict the dramatic look.',
  Romantic: 'Warm pink grade, soft dreamy glow and pink captions.',
  Funny: 'Bright, punchy colours with bold yellow pop-in captions.',
  Dramatic: 'High contrast, cinematic tones, vignette and red highlights.',
  Clean: 'Original colours with classic karaoke captions.',
};
const tones: readonly NarrationTone[] = ['Cute', 'Bestie', 'Dramatic', 'Calm', 'Auto'];
const toneHelp: Record<NarrationTone, string> = {
  Cute: 'A sweet, excited fan gushing about the scene.',
  Bestie: 'A funny, gossipy best friend reacting with you.',
  Dramatic: 'A gripping movie-trailer narrator.',
  Calm: 'A clear, gentle storyteller.',
  Auto: 'Cute for romance, Bestie for comedy, Dramatic for conflict.',
};

type Props = { value: Options; change: (options: Options) => void; showSceneRequests?: boolean };

export function MomentSearchOptions({value, change, showSceneRequests = true}: Props) {
  const selectedTypes = value.momentTypes ?? [];
  const requests = value.sceneRequests ?? [];
  const requested = showSceneRequests ? sceneRequestsFor(value).length : 0;
  const minLength = value.recap ? 90 : 30;
  const maxLength = value.recap ? 179 : 60;
  return <View style={{gap: 18}}>
    {!requested && <Section title="Number of shorts">
      <Choices values={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]} selected={value.count} onSelect={count => change({ ...value, count })}/>
    </Section>}
    <Section title="Format">
      <Choices values={['Highlight', 'Story recap'] as const} selected={value.recap ? 'Story recap' : 'Highlight'}
        onSelect={format => {
          const recap = format === 'Story recap';
          if (recap !== Boolean(value.recap)) change({...value, recap, length: recap ? 120 : 45});
        }}/>
    </Section>
    <Section title="9:16 framing">
      <Choices values={['Center crop', 'Fit with blur'] as const} selected={value.framing ?? 'Center crop'}
        onSelect={framing => change({...value, framing})}/>
      <Text style={s.small}>{(value.framing ?? 'Center crop') === 'Center crop'
        ? 'Fills the vertical frame and follows a single visible face when one is detected.'
        : 'Keeps the whole wide shot over a blurred background.'}</Text>
    </Section>
    <Section title="Edit style">
      <Choices values={editStyles} selected={value.editStyle ?? 'Auto'} onSelect={editStyle => change({...value, editStyle})}/>
      <Text style={s.small}>{editStyleHelp[value.editStyle ?? 'Auto']}</Text>
    </Section>
    <Section title="Clip length">
      <Choices values={value.recap ? [90, 120, 150, 179] : [30, 45, 60]} selected={value.length} label={length => length + ' sec'} onSelect={length => change({ ...value, length })}/>
      <View style={s.between}>
        <Button label="−1 sec" variant="outline" disabled={value.length <= minLength} onPress={() => change({ ...value, length: value.length - 1 })}/>
        <Text style={s.title} accessibilityLiveRegion="polite">{value.length} seconds</Text>
        <Button label="+1 sec" variant="outline" disabled={value.length >= maxLength} onPress={() => change({ ...value, length: value.length + 1 })}/>
      </View>
    </Section>
    {!requested && <Section title="Moment types">
      <Text style={s.small}>Choose any combination. With none selected, ClipAI looks for all types.</Text>
      <View style={s.choices}>{(Object.keys(momentTypes) as MomentType[]).map(type => {
        const checked = selectedTypes.includes(type);
        return <Pressable key={type} accessibilityRole="checkbox" accessibilityState={{checked}}
          onPress={() => change({ ...value, momentTypes: checked ? selectedTypes.filter(item => item !== type) : [...selectedTypes, type] })}
          style={[s.choice, checked && s.chosen]}>
          <Text style={[s.choiceText, checked && {color: c.accent}]}>{type}</Text>
        </Pressable>;
      })}</View>
    </Section>}
    {showSceneRequests && <Section title="Find specific scenes">
      <Text style={s.small}>Add one description per scene. Gemini will look for these scenes and create one short per match.</Text>
      {requests.map((description, index) => <View key={index} style={{gap: 6}}>
        <TextInput accessibilityLabel={'Scene ' + (index + 1) + ' description'}
          placeholder={'Scene ' + (index + 1) + ' · characters, dialogue or what happens'} placeholderTextColor={c.muted}
          value={description} multiline style={[s.input, {minHeight: 80, textAlignVertical: 'top'}]}
          onChangeText={text => change({...value, sceneRequests: requests.map((item, at) => at === index ? text : item)})}/>
        <Button label={'Remove scene ' + (index + 1)} variant="outline"
          onPress={() => change({...value, sceneRequests: requests.filter((_, at) => at !== index)})}/>
      </View>)}
      <Button label="Add scene" icon="plus" variant="outline"
        onPress={() => change({...value, sceneRequests: [...requests, '']})}/>
    </Section>}
  </View>;
}

export function OptionsForm({ value, change, showSceneRequests = false }: Props) {
  return <View style={{ gap: 18 }}>
    <MomentSearchOptions value={value} change={change} showSceneRequests={showSceneRequests}/>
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
      {value.narration && <>
        <Text style={s.title}>Voice</Text>
        <Choices values={voices} selected={value.voice} onSelect={voice => change({ ...value, voice })}/>
        <Text style={s.title}>Script tone</Text>
        <Choices values={tones} selected={value.tone ?? 'Cute'} onSelect={tone => change({ ...value, tone })}/>
        <Text style={s.small}>{toneHelp[value.tone ?? 'Cute']}</Text>
      </>}
      <Text style={s.small}>Korean and Hindi speech is translated into English.</Text>
    </View>
    <View style={s.panel}>
      <View style={s.between}>
        <View style={{flex: 1}}><Text style={s.title}>Opening hook text</Text>
          <Text style={s.small}>Shows a short hook on screen for the first three seconds.</Text></View>
        <Switch accessibilityLabel="Opening hook text" value={value.hookOverlay ?? Boolean(value.recap)}
          onValueChange={hookOverlay => change({ ...value, hookOverlay })}/>
      </View>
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
