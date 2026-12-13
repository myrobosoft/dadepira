import { activeProjectKey } from './persistence';
/** One backup record per open project (falls back to a shared one before a project is loaded). */
export const backupProject = (): string => activeProjectKey() ?? 'default';
