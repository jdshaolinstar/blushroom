// Saved finished rooms ("back issues"), stored as JSON in the app's documents folder.
import * as FS from 'expo-file-system/legacy';
import type { Product } from './api/context';

export type Issue = {
  id: string;
  at: number;
  roomUrl: string;
  renderUrl: string;
  videoUrl?: string;
  vibe: string;
  notes?: string;
  items: Product[];
  total: number;
};

const PATH = (FS.documentDirectory || '') + 'blushroom-archive.json';

export async function loadIssues(): Promise<Issue[]> {
  try {
    const info = await FS.getInfoAsync(PATH);
    if (!info.exists) return [];
    return JSON.parse(await FS.readAsStringAsync(PATH)) as Issue[];
  } catch {
    return [];
  }
}

/** Insert or update an issue (by id), newest first, max 12. */
export async function saveIssue(issue: Issue): Promise<Issue[]> {
  const list = (await loadIssues()).filter((i) => i.id !== issue.id);
  const next = [issue, ...list].slice(0, 12);
  try {
    await FS.writeAsStringAsync(PATH, JSON.stringify(next));
  } catch {}
  return next;
}

export async function deleteIssue(id: string): Promise<Issue[]> {
  const next = (await loadIssues()).filter((i) => i.id !== id);
  try {
    await FS.writeAsStringAsync(PATH, JSON.stringify(next));
  } catch {}
  return next;
}
