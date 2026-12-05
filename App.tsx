import React, { useEffect } from 'react';
import { StatusBar } from 'react-native';
import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { MD3DarkTheme, PaperProvider } from 'react-native-paper';
import { c, Icon } from './src/components/ui';
import type { Routes, Tabs } from './src/navigation';
import { useStudio } from './src/store';
import { Studio, Library } from './src/screens/Studio';
import { Settings } from './src/screens/Settings';
import { Import } from './src/screens/Import';
import { ProjectScreen } from './src/screens/Project';
import { Editor } from './src/screens/Editor';
import { Export } from './src/screens/Export';

const Stack = createNativeStackNavigator<Routes>();
const Tab = createBottomTabNavigator<Tabs>();
const icons = { Home: 'view-dashboard-outline', Library: 'filmstrip-box-multiple', Settings: 'cog-outline' };
const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, primary: c.accent, background: c.bg, card: c.surface, border: c.border, text: c.text } };

function StudioTabs() {
  return <Tab.Navigator screenOptions={({ route }) => ({
    headerShown: false, tabBarActiveTintColor: c.accent, tabBarInactiveTintColor: c.muted,
    tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
    tabBarItemStyle: { paddingVertical: 4 },
    tabBarStyle: { backgroundColor: '#15121d', borderTopColor: c.border },
    tabBarIcon: ({ color, size }) => <Icon name={icons[route.name]} color={color} size={size}/>,
  })}>
    <Tab.Screen name="Home" component={Studio} />
    <Tab.Screen name="Library" component={Library} />
    <Tab.Screen name="Settings" component={Settings} />
  </Tab.Navigator>;
}

export default function App() {
  const load = useStudio(state => state.load);
  useEffect(() => { load(); }, [load]);
  return <SafeAreaProvider>
    <StatusBar barStyle="light-content" backgroundColor={c.bg}/>
    <PaperProvider theme={{ ...MD3DarkTheme, colors: { ...MD3DarkTheme.colors, primary: c.accent, background: c.bg } }}>
      <NavigationContainer theme={theme}>
        <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
          <Stack.Screen name="Studio" component={StudioTabs}/>
          <Stack.Screen name="Import" component={Import}/>
          <Stack.Screen name="Project" component={ProjectScreen}/>
          <Stack.Screen name="Editor" component={Editor}/>
          <Stack.Screen name="Export" component={Export}/>
        </Stack.Navigator>
      </NavigationContainer>
    </PaperProvider>
  </SafeAreaProvider>;
}
