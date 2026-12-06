import type { NavigatorScreenParams } from '@react-navigation/native';

export type Routes = {
  Studio: NavigatorScreenParams<Tabs> | undefined;
  Import: undefined;
  Project: { id: string };
  Editor: { id: string; clip: number };
  Export: { id: string; clip?: number };
};
export type Tabs = { Home: undefined; Library: undefined; Settings: undefined };
