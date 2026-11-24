import type { CategoryId } from './native/SpaciStorage';

export type CategoryMeta = {
  id: CategoryId;
  label: string;
  emoji: string;
  color: string;
};

export const CATEGORIES: CategoryMeta[] = [
  { id: 'images', label: 'Images', emoji: '🖼️', color: '#2f80ed' },
  { id: 'video', label: 'Videos', emoji: '🎬', color: '#eb5757' },
  { id: 'audio', label: 'Music & audio', emoji: '🎵', color: '#9b51e0' },
  { id: 'pdf', label: 'PDFs', emoji: '📕', color: '#f2994a' },
  { id: 'documents', label: 'Documents', emoji: '📄', color: '#27ae60' },
  { id: 'apks', label: 'APK files', emoji: '🤖', color: '#2d9cdb' },
  { id: 'archives', label: 'Archives', emoji: '🗜️', color: '#bb6bd9' },
  { id: 'other', label: 'Other files', emoji: '📁', color: '#828282' },
];

export const CATEGORY_BY_ID: Record<CategoryId, CategoryMeta> = CATEGORIES.reduce(
  (acc, c) => ({ ...acc, [c.id]: c }),
  {} as Record<CategoryId, CategoryMeta>,
);
