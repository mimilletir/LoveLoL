import type { TranslationKey } from '../i18n';

export type EventLogKind = 'triggered' | 'ignored' | 'system' | 'error';

export interface EventLogEntry {
    id: string;
    timestamp: number;
    gameTimeSec?: number;
    kind: EventLogKind;
    eventKey?: string;
    title: string;
    detail?: string;
    intensity?: number;
    durationMs?: number;
    titleKey?: TranslationKey;
    titleParams?: Record<string, string | number>;
    detailKey?: TranslationKey;
    detailParams?: Record<string, string | number>;
}
