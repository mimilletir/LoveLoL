import { invoke } from '@tauri-apps/api/core';

import type { GameEvent } from '../models/game-event';
import type { ActivePlayerIdentity, PlayerInfo } from '../models/active-player';
import type { GamePlayerContext } from './event-processor';

export async function getGameEvents(): Promise<GameEvent[]> {
    return invoke<GameEvent[]>('get_lol_events');
}

export async function getActivePlayerIdentity(): Promise<ActivePlayerIdentity> {
    return invoke<ActivePlayerIdentity>('get_active_player_identity');
}

export async function getLolPlayers(): Promise<PlayerInfo[]> {
    return invoke<PlayerInfo[]>('get_lol_players');
}

export type GameTrackingStatus = 'stopped' | 'waiting' | 'detected' | 'reconnecting';

let playerGameName: string | null = null;
let riotId: string | null = null;
let summonerName: string | null = null;
let playerTeam: string | null = null;
let playerTeams = new Map<string, string>();

let seenEventIds = new Set<number>();

let polling = false;
let timeoutId: ReturnType<typeof setTimeout> | null = null;
let resetGeneration = 0;

export function getPlayerGameName(): string | null {
    return playerGameName;
}

export function getRiotId(): string | null {
    return riotId;
}

export function getPlayerContext(): GamePlayerContext {
    return {
        playerGameName,
        riotId,
        summonerName,
        playerTeam,
        playerTeams,
    };
}

export function isEventPolling(): boolean {
    return polling;
}

function buildPlayerTeamsMap(players: PlayerInfo[]): Map<string, string> {
    const map = new Map<string, string>();
    for (const player of players) {
        const team = player.team?.trim();
        if (!team) continue;

        const keys = [
            player.riotIdGameName,
            player.riotId,
            player.summonerName,
        ];
        for (const key of keys) {
            const normalized = key?.trim().toLocaleLowerCase();
            if (normalized) {
                map.set(normalized, team);
            }
        }
    }
    return map;
}

function resolveActivePlayerTeam(
    teamsMap: Map<string, string>,
    gameName: string | null,
    fullRiotId: string | null,
    summoner: string | null,
): string | null {
    for (const key of [fullRiotId, gameName, summoner]) {
        const normalized = key?.trim().toLocaleLowerCase();
        if (normalized && teamsMap.has(normalized)) {
            return teamsMap.get(normalized) ?? null;
        }
    }
    return null;
}

function clearPlayerSessionState() {
    playerGameName = null;
    riotId = null;
    summonerName = null;
    playerTeam = null;
    playerTeams = new Map<string, string>();
    seenEventIds.clear();
}

export function startEventPolling(
    onNewEvents: (events: GameEvent[]) => void,
    onError: (error: unknown) => void,
    onStatusChange: (status: GameTrackingStatus) => void,
): () => void {
    let stopped = false;
    let pollingRequest = false;
    let gameAvailable = false;
    let hasDetectedGame = false;
    let reconnectAttempts = 0;
    let outageReported = false;
    let nextIdentityRetryAt = 0;
    let nextPlayersRetryAt = 0;

    const generation = ++resetGeneration;

    polling = true;
    onStatusChange('waiting');

    if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
    }

    clearPlayerSessionState();

    async function refreshPlayersIfNeeded() {
        if (playerTeams.size > 0 && playerTeam) {
            return;
        }
        if (Date.now() < nextPlayersRetryAt) {
            return;
        }

        try {
            const players = await getLolPlayers();
            if (stopped || generation !== resetGeneration) return;

            playerTeams = buildPlayerTeamsMap(players);
            playerTeam = resolveActivePlayerTeam(
                playerTeams,
                playerGameName,
                riotId,
                summonerName,
            );
            if (!playerTeam) {
                nextPlayersRetryAt = Date.now() + 1000;
            }
        } catch {
            nextPlayersRetryAt = Date.now() + 1000;
        }
    }

    async function refreshIdentityIfNeeded() {
        if (playerGameName || Date.now() < nextIdentityRetryAt) {
            return;
        }

        try {
            const identity = await getActivePlayerIdentity();
            if (stopped || generation !== resetGeneration) return;

            const nextGameName = identity.riotIdGameName.trim();
            const nextSummonerName = identity.summonerName?.trim() || null;
            if (!nextGameName && !nextSummonerName) {
                throw new Error('L’identifiant du joueur actif est manquant.');
            }

            playerGameName = nextGameName || nextSummonerName;
            riotId = identity.riotId?.trim() || null;
            summonerName = nextSummonerName;
            playerTeam = resolveActivePlayerTeam(
                playerTeams,
                playerGameName,
                riotId,
                summonerName,
            );
            outageReported = false;
        } catch (identityError) {
            nextIdentityRetryAt = Date.now() + 1000;
            if (!outageReported) {
                onError(identityError);
                outageReported = true;
            }
        }
    }

    async function poll(): Promise<void> {
        if (
            stopped ||
            pollingRequest ||
            generation !== resetGeneration
        ) {
            return;
        }

        pollingRequest = true;

        try {
            if (!gameAvailable) {
                const initialEvents = await getGameEvents();
                if (stopped || generation !== resetGeneration) return;

                seenEventIds = new Set(initialEvents.map((event) => event.EventID));
                gameAvailable = true;
                hasDetectedGame = true;
                reconnectAttempts = 0;
                outageReported = false;

                await refreshIdentityIfNeeded();
                await refreshPlayersIfNeeded();
                if (stopped || generation !== resetGeneration) return;

                onStatusChange('detected');
            } else {
                const events = await getGameEvents();
                if (stopped || generation !== resetGeneration) return;

                await refreshIdentityIfNeeded();
                await refreshPlayersIfNeeded();
                if (stopped || generation !== resetGeneration) return;

                const newEvents = events.filter((event) => {
                    if (seenEventIds.has(event.EventID)) {
                        return false;
                    }

                    seenEventIds.add(event.EventID);
                    return true;
                });

                if (newEvents.length > 0) {
                    onNewEvents(newEvents);
                }
            }
        } catch (error) {
            if (!stopped && generation === resetGeneration) {
                if (!outageReported) {
                    onError(error);
                    outageReported = true;
                }
                if (hasDetectedGame) {
                    reconnectAttempts++;
                    if (reconnectAttempts <= 3) {
                        onStatusChange('reconnecting');
                    } else {
                        hasDetectedGame = false;
                        onStatusChange('waiting');
                    }
                } else {
                    onStatusChange('waiting');
                }
                gameAvailable = false;
                clearPlayerSessionState();
            }
        } finally {
            pollingRequest = false;
            if (!stopped && generation === resetGeneration) {
                timeoutId = window.setTimeout(
                    () => void poll(),
                    gameAvailable ? 100 : 1000,
                );
            }
        }
    }

    void poll();

    return () => {
        stopped = true;

        if (generation === resetGeneration) {
            resetGeneration++;
            polling = false;

            if (timeoutId !== null) {
                clearTimeout(timeoutId);
                timeoutId = null;
            }
        }
    };
}
