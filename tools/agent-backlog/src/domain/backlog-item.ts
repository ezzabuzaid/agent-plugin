export const BACKLOG_KINDS = ['feature', 'defect', 'risk', 'debt'] as const;
export const WORK_TYPES = [
  'business',
  'internal',
  'change',
  'unplanned',
] as const;
export const BACKLOG_STATUSES = ['open', 'done'] as const;
export const STATS_WINDOW_DAYS = 30;

export type BacklogKind = (typeof BACKLOG_KINDS)[number];
export type WorkType = (typeof WORK_TYPES)[number];
export type BacklogStatus = (typeof BACKLOG_STATUSES)[number];

export interface BacklogItem {
  id: number;
  repositoryId: number;
  repositoryName: string;
  gitCommonDirectory: string;
  title: string;
  description: string;
  kind: BacklogKind;
  workType: WorkType;
  status: BacklogStatus;
  source: string | null;
  createdAtMs: number;
  updatedAtMs: number;
  completedAtMs: number | null;
}

export interface GitRepository {
  name: string;
  gitCommonDirectory: string;
}

export interface RepositorySummary extends GitRepository {
  id: number;
  createdAtMs: number;
  lastSeenAtMs: number;
  totalCount: number;
  openCount: number;
  doneCount: number;
  openDefectCount: number;
  lastItemUpdateMs: number | null;
}

export interface CreateBacklogItem {
  title: string;
  description?: string;
  kind: BacklogKind;
  workType: WorkType;
  source?: string;
}

export interface UpdateBacklogItem {
  title?: string;
  description?: string;
  kind?: BacklogKind;
  workType?: WorkType;
  source?: string;
}

export interface BacklogFilters {
  kind?: BacklogKind;
  workType?: WorkType;
  repositoryId?: number;
  status?: BacklogStatus;
}

export interface BacklogStats {
  openByKind: Record<BacklogKind, number>;
  openByWorkType: Record<WorkType, number>;
  doneSinceByKind: Record<BacklogKind, number>;
  doneSinceByWorkType: Record<WorkType, number>;
  openTotal: number;
  doneSinceTotal: number;
  sinceMs: number;
}

export function isBacklogKind(value: unknown): value is BacklogKind {
  return (
    value === 'feature' ||
    value === 'defect' ||
    value === 'risk' ||
    value === 'debt'
  );
}

export function isWorkType(value: unknown): value is WorkType {
  return (
    value === 'business' ||
    value === 'internal' ||
    value === 'change' ||
    value === 'unplanned'
  );
}

export function isBacklogStatus(value: unknown): value is BacklogStatus {
  return value === 'open' || value === 'done';
}
