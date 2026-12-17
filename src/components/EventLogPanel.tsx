import { useState } from 'react';

import type { EventLogEntry } from '../models/event-log';
import type { OutputAction } from '../models/output-action';
import { getGameEvents } from '../config/game-data';
import { useLanguage } from '../i18n';

interface EventLogPanelProps {
    entries: EventLogEntry[];
    isPolling: boolean;
    onClear: () => void;
    onReplayAction: (action: OutputAction) => Promise<void>;
}

function formatClockTime(timestamp: number, language: 'en' | 'fr'): string {
    return new Date(timestamp).toLocaleTimeString(language === 'en' ? 'en-US' : 'fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    });
}

function formatGameTime(seconds: number): string {
    const total = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function EventLogPanel({
    entries,
    isPolling,
    onClear,
    onReplayAction,
}: EventLogPanelProps) {
    const { language, t } = useLanguage();
    const [filter, setFilter] = useState<'all' | 'triggered'>('all');
    const gameEvents = getGameEvents('league-of-legends', language);

    const visibleEntries = filter === 'triggered'
        ? entries.filter((entry) => entry.kind === 'triggered')
        : entries;

    function getEntryTitle(entry: EventLogEntry): string {
        const eventTitle = entry.eventKey ? gameEvents[entry.eventKey]?.title : undefined;
        if (entry.titleKey) {
            const params = entry.titleKey === 'failedEvent' && eventTitle
                ? { event: eventTitle }
                : entry.titleParams;
            return t(entry.titleKey, params);
        }
        return eventTitle ?? entry.title;
    }

    function getEntryDetail(entry: EventLogEntry): string | undefined {
        return entry.detailKey
            ? t(entry.detailKey, entry.detailParams)
            : entry.detail;
    }

    return (
        <section className="event-log-card" aria-label={t('eventLog')}>
            <div className="event-log-heading">
                <div>
                    <span className="eyebrow">{t('liveHistory')}</span>
                    <h2>{t('eventLog')}</h2>
                    <p>{t('eventLogDescription')}</p>
                </div>
                <div className="event-log-actions">
                    <span className={`event-log-live-badge ${isPolling ? 'active' : ''}`}>
                        {isPolling ? t('trackingActive') : t('trackingStopped')}
                    </span>
                    <button
                        type="button"
                        className="secondary-button"
                        onClick={onClear}
                        disabled={entries.length === 0}
                    >
                        {t('clear')}
                    </button>
                </div>
            </div>

            <div className="event-log-filters" role="group" aria-label={t('filterEventLog')}>
                <button
                    type="button"
                    className={`filter-pill ${filter === 'all' ? 'active' : ''}`}
                    onClick={() => setFilter('all')}
                >
                    {t('allEntries', { count: entries.length })}
                </button>
                <button
                    type="button"
                    className={`filter-pill ${filter === 'triggered' ? 'active' : ''}`}
                    onClick={() => setFilter('triggered')}
                >
                    {t('triggeredEntries', {
                        count: entries.filter((entry) => entry.kind === 'triggered').length,
                    })}
                </button>
            </div>

            {visibleEntries.length === 0 ? (
                <div className="event-log-empty">
                    <span aria-hidden="true">✦</span>
                    <p>
                        {entries.length === 0
                            ? t('noEventsRecorded')
                            : t('noTriggeredEvents')}
                    </p>
                </div>
            ) : (
                <ul className="event-log-list">
                    {visibleEntries.map((entry) => (
                        <li key={entry.id} className={`event-log-item kind-${entry.kind}`}>
                            <div className="event-log-time">
                                <span>{formatClockTime(entry.timestamp, language)}</span>
                                {entry.gameTimeSec !== undefined && (
                                    <small title={t('gameTime')}>{formatGameTime(entry.gameTimeSec)}</small>
                                )}
                            </div>
                            <div className="event-log-body">
                                <div className="event-log-title-row">
                                    <strong>{getEntryTitle(entry)}</strong>
                                    {entry.kind === 'triggered' && entry.intensity !== undefined && entry.durationMs !== undefined && (
                                        <span className="event-log-badge is-triggered">
                                            {entry.intensity}% · {entry.durationMs} ms
                                        </span>
                                    )}
                                    {entry.kind === 'ignored' && (
                                        <span className="event-log-badge is-ignored">{t('ignored')}</span>
                                    )}
                                    {entry.kind === 'system' && (
                                        <span className="event-log-badge is-system">{t('system')}</span>
                                    )}
                                    {entry.kind === 'error' && (
                                        <span className="event-log-badge is-error">{t('error')}</span>
                                    )}
                                </div>
                                {getEntryDetail(entry) && (
                                    <p className="event-log-detail">{getEntryDetail(entry)}</p>
                                )}
                            </div>
                            {entry.kind === 'triggered' && entry.intensity !== undefined && entry.durationMs !== undefined && (
                                <button
                                    type="button"
                                    className="rule-test"
                                    title={t('replayVibration')}
                                    onClick={() => {
                                        void onReplayAction({
                                            intensity: entry.intensity!,
                                            durationMs: entry.durationMs!,
                                        }).catch((error: unknown) => {
                                            console.error('Impossible de rejouer l’action :', error);
                                        });
                                    }}
                                >
                                    {t('replay')}
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
