import { useCallback, useEffect, useRef, useState } from 'react';

import type { Profile } from '../models/profile';
import type { GameEvent } from '../models/game-event';
import type { OutputAction } from '../models/output-action';
import type { EventLogEntry } from '../models/event-log';

import { getGameEvents } from '../config/game-data';
import { useLanguage } from '../i18n';
import {
    getPlayerContext,
    isEventPolling,
    startEventPolling,
    type GameTrackingStatus,
} from '../services/lol-service';
import { processEvents } from '../services/event-processor';
import { routeEvent } from '../services/event-router';

const MAX_EVENT_LOGS = 200;

export function useLolPolling(
    profile: Profile | null,
    sendOutputAction: (action: OutputAction) => Promise<void>,
) {
    const { language, t } = useLanguage();
    const [isPolling, setIsPolling] = useState(false);
    const [isStarting, setIsStarting] = useState(false);
    const [trackingStatus, setTrackingStatus] =
        useState<GameTrackingStatus>('stopped');
    const [eventLogs, setEventLogs] = useState<EventLogEntry[]>([]);

    const stopPollingRef = useRef<(() => void) | null>(null);
    const startingRef = useRef(false);
    const profileRef = useRef(profile);
    const eventProcessingRef = useRef(Promise.resolve());
    const lastStatusRef = useRef<GameTrackingStatus>('stopped');
    const languageRef = useRef(language);
    const translateRef = useRef(t);
    languageRef.current = language;
    translateRef.current = t;

    useEffect(() => {
        profileRef.current = profile;
    }, [profile]);

    const appendLog = useCallback((entry: Omit<EventLogEntry, 'id' | 'timestamp'>) => {
        setEventLogs((current) => [
            {
                ...entry,
                id: crypto.randomUUID(),
                timestamp: Date.now(),
            },
            ...current,
        ].slice(0, MAX_EVENT_LOGS));
    }, []);

    const clearEventLogs = useCallback(() => {
        setEventLogs([]);
    }, []);

    const handleStatusUpdate = useCallback((nextStatus: GameTrackingStatus) => {
        const previousStatus = lastStatusRef.current;
        lastStatusRef.current = nextStatus;
        setTrackingStatus(nextStatus);

        if (nextStatus === previousStatus) return;

        if (nextStatus === 'detected') {
            const context = getPlayerContext();
            const teamLabel = context.playerTeam === 'ORDER'
                ? translateRef.current('teamBlue')
                : context.playerTeam === 'CHAOS'
                    ? translateRef.current('teamRed')
                    : translateRef.current('unknownTeam');
            const playerLabel = context.riotId ?? context.playerGameName ?? translateRef.current('unknownPlayer');
            appendLog({
                kind: 'system',
                title: translateRef.current('detectedLeagueGame'),
                titleKey: 'detectedLeagueGame',
                detail: translateRef.current('teamPlayerSummary', { player: playerLabel, team: teamLabel }),
                detailKey: 'teamPlayerSummary',
                detailParams: { player: playerLabel, team: teamLabel },
            });
        } else if (nextStatus === 'reconnecting') {
            appendLog({
                kind: 'system',
                title: translateRef.current('lostLolConnection'),
                titleKey: 'lostLolConnection',
                detail: translateRef.current('reconnecting'),
                detailKey: 'reconnecting',
            });
        } else if (nextStatus === 'waiting' && previousStatus === 'stopped') {
            appendLog({
                kind: 'system',
                title: translateRef.current('trackingStarted'),
                titleKey: 'trackingStarted',
                detail: translateRef.current('waitingForGameDetail'),
                detailKey: 'waitingForGameDetail',
            });
        } else if (nextStatus === 'stopped' && previousStatus !== 'stopped') {
            appendLog({
                kind: 'system',
                title: translateRef.current('trackingStoppedLog'),
                titleKey: 'trackingStoppedLog',
            });
        }
    }, [appendLog]);

    async function handleNewEvents(events: GameEvent[]) {
        const currentProfile = profileRef.current;
        if (!currentProfile) {
            appendLog({
                kind: 'error',
                title: translateRef.current('ignoredEvents'),
                titleKey: 'ignoredEvents',
                detail: translateRef.current('noActiveProfile'),
                detailKey: 'noActiveProfile',
            });
            return;
        }

        const playerContext = getPlayerContext();
        const gameEvents = getGameEvents(currentProfile.gameId, languageRef.current);
        const processed = processEvents(events, playerContext, languageRef.current);

        for (const processedEvent of processed) {
            const matchingRules = routeEvent(processedEvent, currentProfile);
            const definition = gameEvents[processedEvent.name];
            const eventTitle = definition?.title ?? processedEvent.name;
            const gameTimeSec = processedEvent.source.EventTime;

            if (matchingRules.length === 0) {
                appendLog({
                    kind: 'ignored',
                    eventKey: processedEvent.name,
                    gameTimeSec,
                    title: eventTitle,
                    detail: processedEvent.detail
                        ? translateRef.current('ignoredEventDetail', { detail: processedEvent.detail })
                        : translateRef.current('ruleDisabled'),
                    detailKey: processedEvent.detail ? 'ignoredEventDetail' : 'ruleDisabled',
                    detailParams: processedEvent.detail ? { detail: processedEvent.detail } : undefined,
                });
                continue;
            }

            for (const rule of matchingRules) {
                const intensity = rule.intensity ?? 50;
                const durationMs = rule.duration ?? 1000;

                try {
                    await sendOutputAction({ intensity, durationMs });
                    appendLog({
                        kind: 'triggered',
                        eventKey: processedEvent.name,
                        gameTimeSec,
                        title: eventTitle,
                        detail: processedEvent.detail,
                        intensity,
                        durationMs,
                    });
                } catch (error) {
                    const message = error instanceof Error ? error.message : String(error);
                    appendLog({
                        kind: 'error',
                        eventKey: processedEvent.name,
                        gameTimeSec,
                        title: translateRef.current('failedEvent', { event: eventTitle }),
                        titleKey: 'failedEvent',
                        titleParams: { event: eventTitle },
                        detail: message,
                        intensity,
                        durationMs,
                    });
                }
            }
        }
    }

    function enqueueNewEvents(events: GameEvent[]) {
        eventProcessingRef.current = eventProcessingRef.current
            .then(() => handleNewEvents(events))
            .catch((error: unknown) => {
                appendLog({
                    kind: 'error',
                    title: translateRef.current('eventProcessingError'),
                    titleKey: 'eventProcessingError',
                    detail: error instanceof Error ? error.message : String(error),
                });
            });
    }

    function start() {
        if (startingRef.current || stopPollingRef.current !== null) {
            return;
        }

        startingRef.current = true;
        setIsStarting(true);

        stopPollingRef.current = startEventPolling(
            (events) => {
                enqueueNewEvents(events);
            },
            (error) => {
                console.warn(
                    translateRef.current('pollingReadError'),
                    error,
                );
            },
            handleStatusUpdate,
        );

        startingRef.current = false;
        setIsStarting(false);
        setIsPolling(isEventPolling());
    }

    function stop() {
        stopPollingRef.current?.();
        stopPollingRef.current = null;

        startingRef.current = false;
        setIsStarting(false);
        setIsPolling(false);
        handleStatusUpdate('stopped');
    }

    useEffect(() => {
        return () => {
            stopPollingRef.current?.();
            stopPollingRef.current = null;
        };
    }, []);

    return {
        isPolling,
        isStarting,
        trackingStatus,
        eventLogs,
        clearEventLogs,
        start,
        stop,
    };
}
