import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, StatusBar, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Empty } from './src/components/ui';
import { Nav, NavContext, Route, TabId } from './src/nav';
import { AppsScreen } from './src/screens/AppsScreen';
import { CategoryScreen } from './src/screens/CategoryScreen';
import { FilesResultScreen } from './src/screens/FilesResultScreen';
import { FilesScreen } from './src/screens/FilesScreen';
import { FolderScreen } from './src/screens/FolderScreen';
import { PermissionScreen } from './src/screens/PermissionScreen';
import { StorageScreen } from './src/screens/StorageScreen';
import { DeleteProvider } from './src/state/DeleteContext';
import { StorageProvider, useStorage } from './src/state/StorageContext';
import { UpdateProvider } from './src/state/UpdateContext';
import { useTheme } from './src/theme';

const TABS: { id: TabId; label: string; emoji: string }[] = [
  { id: 'storage', label: 'Storage', emoji: '📊' },
  { id: 'files', label: 'Files', emoji: '🗂️' },
  { id: 'apps', label: 'Apps', emoji: '🧩' },
];

function Shell() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { access } = useStorage();
  const [tab, setTab] = useState<TabId>('storage');
  const [stack, setStack] = useState<Route[]>([]);

  const pop = useCallback(() => setStack(s => s.slice(0, -1)), []);

  const nav = useMemo<Nav>(
    () => ({
      push: r => setStack(s => [...s, r]),
      pop,
      goTab: id => {
        setStack([]);
        setTab(id);
      },
    }),
    [pop],
  );

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length > 0) {
        pop();
        return true;
      }
      if (tab !== 'storage') {
        setTab('storage');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, tab, pop]);

  if (access === null) {
    return <Empty text="Starting…" busy />;
  }
  if (!access) {
    return <PermissionScreen />;
  }

  const top = stack[stack.length - 1];
  let body: React.ReactNode;
  if (top) {
    switch (top.name) {
      case 'folder':
        body = <FolderScreen key={top.path} path={top.path} />;
        break;
      case 'category':
        body = <CategoryScreen key={top.category} category={top.category} />;
        break;
      default:
        body = (
          <FilesResultScreen
            key={stack.length}
            title={top.title}
            subtitle={top.subtitle}
            query={top.query}
          />
        );
    }
  } else {
    body = tab === 'storage' ? <StorageScreen /> : tab === 'files' ? <FilesScreen /> : <AppsScreen />;
  }

  return (
    <NavContext.Provider value={nav}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={{ flex: 1 }}>{body}</View>
        {top ? null : (
          <View
            style={{
              flexDirection: 'row',
              backgroundColor: t.card,
              borderTopColor: t.border,
              borderTopWidth: 1,
              paddingBottom: insets.bottom,
            }}>
            {TABS.map(x => (
              <Pressable
                key={x.id}
                onPress={() => setTab(x.id)}
                style={{ flex: 1, alignItems: 'center', paddingVertical: 8 }}>
                <Text style={{ fontSize: 20, opacity: tab === x.id ? 1 : 0.5 }}>{x.emoji}</Text>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '600',
                    color: tab === x.id ? t.primary : t.muted,
                  }}>
                  {x.label}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </NavContext.Provider>
  );
}

export default function App() {
  const t = useTheme();
  return (
    <SafeAreaProvider>
      <StatusBar barStyle={t.dark ? 'light-content' : 'dark-content'} />
      <StorageProvider>
        <DeleteProvider>
          <UpdateProvider>
            <Shell />
          </UpdateProvider>
        </DeleteProvider>
      </StorageProvider>
    </SafeAreaProvider>
  );
}
