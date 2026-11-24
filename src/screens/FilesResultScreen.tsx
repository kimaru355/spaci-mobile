import React from 'react';
import { FileList } from '../components/FileList';
import { Header, Screen } from '../components/ui';
import { FileQuery } from '../native/SpaciStorage';
import { useNav } from '../nav';

export function FilesResultScreen({
  title,
  subtitle,
  query,
}: {
  title: string;
  subtitle?: string;
  query: FileQuery;
}) {
  const nav = useNav();
  return (
    <Screen>
      <Header title={title} subtitle={subtitle} onBack={nav.pop} />
      <FileList query={query} />
    </Screen>
  );
}
