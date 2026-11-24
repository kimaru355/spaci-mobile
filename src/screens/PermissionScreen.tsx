import React from 'react';
import { Text, View } from 'react-native';
import { Button, Screen } from '../components/ui';
import { useStorage } from '../state/StorageContext';
import { useTheme } from '../theme';

export function PermissionScreen() {
  const t = useTheme();
  const { requestAccess, access } = useStorage();
  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center', padding: 28 }}>
        <Text style={{ fontSize: 56, textAlign: 'center' }}>🧹</Text>
        <Text
          style={{ color: t.text, fontSize: 26, fontWeight: '800', textAlign: 'center', marginTop: 12 }}>
          Find out why your storage is full
        </Text>
        <Text
          style={{ color: t.muted, fontSize: 15, lineHeight: 22, textAlign: 'center', marginVertical: 16 }}>
          Spaci needs permission to see the files on your phone so it can measure every folder.
          Everything stays on your device. Spaci never uploads anything.
        </Text>
        <Button
          label={access === null ? 'Checking…' : 'Allow access to files'}
          disabled={access === null}
          onPress={requestAccess}
        />
        <Text style={{ color: t.muted, fontSize: 12, textAlign: 'center', marginTop: 12 }}>
          On the next screen, switch on "Allow access to manage all files", then come back.
        </Text>
      </View>
    </Screen>
  );
}
