/** Build-time helpers for the static open-data files under public/. */
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { formatBytes } from './format';

/** Human-readable size of a file served from public/, or undefined if absent. */
export function fileSize(href: string): string | undefined {
  const p = resolve(process.cwd(), 'public', href.replace(/^\//, ''));
  return existsSync(p) ? formatBytes(statSync(p).size) : undefined;
}

export function fileExists(href: string): boolean {
  return existsSync(resolve(process.cwd(), 'public', href.replace(/^\//, '')));
}
