import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { Routes } from '../navigation';
import { useStudio } from '../store';
import { Button, c, Empty, Header, Icon, Page, ProjectRow, s } from '../components/ui';
import { studioArt } from '../components/studioArt';

const workflow = [
  { icon: 'movie-search-outline', title: 'Find the moments', detail: 'AI ranks scenes by emotion, hook and payoff.' },
  { icon: 'waveform', title: 'Tell the story', detail: 'Add original English narration and captions.' },
  { icon: 'cellphone-play', title: 'Export vertical shorts', detail: 'Preview and save 9:16 videos to your phone.' },
];

export function Studio() {
  const nav = useNavigation<NativeStackNavigationProp<Routes>>();
  const projects = useStudio(state => state.projects);
  const error = useStudio(state => state.error);
  return <Page>
    <View style={s.between}>
      <View style={s.row}><View style={styles.logo}><Icon name="movie-open-play-outline" color={c.ink} size={21}/></View>
        <Text style={styles.brand}>Clip<Text style={{ color: c.accent }}>AI</Text></Text>
      </View>
    </View>
    <View style={styles.hero}>
      {studioArt && <Image source={studioArt} resizeMode="cover" style={styles.art}/>}
      <View style={styles.heroContent}>
        <Text style={s.eyebrow}>K-drama clip studio</Text>
        <Text style={[s.h1, { maxWidth: 235 }]}>Turn episodes into shorts.</Text>
        <Text style={[s.body, { color: '#e1d2f0', maxWidth: 228 }]}>Find standout scenes and give them an English voice-over.</Text>
        <Button label="Import episode" icon="plus" onPress={() => nav.navigate('Import')} style={{ alignSelf: 'flex-start', marginTop: 4 }}/>
      </View>
    </View>
    <View style={{ gap: 12 }}>
      <Text style={styles.heading}>Recent projects</Text>
      {error && <Text style={[s.small, { color: c.warn }]}>{error}</Text>}
      {projects.length ? projects.slice(0, 3).map(project => <ProjectRow key={project.id} project={project} onPress={() => nav.navigate('Project', { id: project.id })}/>)
        : <Empty title="No projects yet" detail="Import your first episode to get started." />}
    </View>
    <View style={{ gap: 12 }}>
      <Text style={styles.heading}>From episode to export</Text>
      {workflow.map(step => <View key={step.title} style={[s.row, styles.step]}>
        <View style={styles.stepIcon}><Icon name={step.icon} size={21}/></View>
        <View style={{ gap: 3, flex: 1 }}><Text style={s.title}>{step.title}</Text><Text style={s.small}>{step.detail}</Text></View>
      </View>)}
    </View>
  </Page>;
}

export function Library() {
  const nav = useNavigation<NativeStackNavigationProp<Routes>>();
  const projects = useStudio(state => state.projects);
  return <Page>
    <Header title="Library" action={<Pressable style={s.square} onPress={() => nav.navigate('Import')} accessibilityLabel="Import an episode" accessibilityRole="button"><Icon name="plus"/></Pressable>}/>
    {projects.length ? projects.map(project => <ProjectRow key={project.id} project={project} onPress={() => nav.navigate('Project', { id: project.id })}/>)
      : <Empty title="Your library is empty" detail="Imported episodes and finished shorts will appear here." />}
  </Page>;
}

const styles = StyleSheet.create({
  brand: { color: c.text, fontWeight: '900', fontSize: 25, letterSpacing: -1.15 },
  logo: { backgroundColor: c.accent, width: 36, height: 36, borderRadius: 11, justifyContent: 'center', alignItems: 'center' },
  hero: { backgroundColor: '#261737', borderWidth: 1, borderColor: '#453450', borderRadius: 22, overflow: 'hidden', minHeight: 276 },
  art: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%', opacity: 0.85 },
  heroContent: { padding: 19, paddingTop: 23, alignItems: 'flex-start', gap: 13 },
  heading: { color: c.text, fontSize: 19, fontWeight: '800', letterSpacing: -0.3 },
  step: { paddingVertical: 3 },
  stepIcon: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center', borderRadius: 11, backgroundColor: '#241a33' },
});
