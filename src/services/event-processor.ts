import type { GameEvent } from '../models/game-event';
import type { Language } from '../i18n';
import { translateEventDetail } from '../config/game-event-translations';

export interface ProcessedEvent {
    name: string;
    detail?: string;
    source: GameEvent;
}

export interface GamePlayerContext {
    playerGameName: string | null;
    riotId?: string | null;
    summonerName?: string | null;
    playerTeam: string | null;
    playerTeams: Map<string, string>;
}

function normalizeIdentifier(value: string | undefined | null): string {
    return value?.trim().toLocaleLowerCase() ?? '';
}

function samePlayer(
    candidate: string | undefined,
    context: GamePlayerContext,
): boolean {
    const normalizedCandidate = normalizeIdentifier(candidate);
    if (!normalizedCandidate) {
        return false;
    }

    const targets = [
        normalizeIdentifier(context.playerGameName),
        normalizeIdentifier(context.riotId),
        normalizeIdentifier(context.summonerName),
    ].filter(Boolean);

    return targets.includes(normalizedCandidate);
}

function getMultikillName(killStreak: number | undefined): string | null {
    switch (killStreak) {
        case 2:
            return 'double_kill';
        case 3:
            return 'triple_kill';
        case 4:
            return 'quadra_kill';
        case 5:
            return 'penta_kill';
        default:
            return null;
    }
}

function findPlayerTeam(
    name: string | undefined,
    playerTeams: Map<string, string>,
): string | null {
    const normalized = normalizeIdentifier(name);
    if (!normalized) return null;
    return playerTeams.get(normalized) ?? null;
}

function resolveActingTeamFromStructure(structureName: string | undefined): string | null {
    if (!structureName) return null;
    // Riot Live Client Data uses _T1_ for ORDER (Blue) and _T2_ for CHAOS (Red).
    // Destroying either structure benefits the opposing team.
    if (structureName.includes('_T1_')) return 'CHAOS';
    if (structureName.includes('_T2_')) return 'ORDER';
    return null;
}

function resolveObjectiveSide(
    event: GameEvent,
    context: GamePlayerContext,
): 'ally' | 'enemy' | null {
    const playerTeam = context.playerTeam;
    if (!playerTeam) {
        return null;
    }

    let actingTeam: string | null = null;

    if (event.EventName === 'Ace') {
        actingTeam = event.AcingTeam?.trim() || findPlayerTeam(event.Acer, context.playerTeams);
    } else if (event.EventName === 'TurretKilled') {
        actingTeam = resolveActingTeamFromStructure(event.TurretKilled)
            ?? findPlayerTeam(event.KillerName, context.playerTeams);
    } else if (event.EventName === 'InhibKilled') {
        actingTeam = resolveActingTeamFromStructure(event.InhibKilled)
            ?? findPlayerTeam(event.KillerName, context.playerTeams);
    } else {
        actingTeam = findPlayerTeam(event.KillerName, context.playerTeams);
    }

    if (!actingTeam && event.Assisters?.length) {
        for (const assister of event.Assisters) {
            actingTeam = findPlayerTeam(assister, context.playerTeams);
            if (actingTeam) break;
        }
    }

    if (!actingTeam) {
        return null;
    }

    return actingTeam.toUpperCase() === playerTeam.toUpperCase() ? 'ally' : 'enemy';
}

function formatDragonDetail(event: GameEvent, language: Language): string | undefined {
    const parts: string[] = [];
    if (event.DragonType) parts.push(`Dragon ${event.DragonType}`);
    if (event.KillerName) {
        parts.push(translateEventDetail(language, 'eventBy', { player: event.KillerName }));
    }
    return parts.length > 0 ? parts.join(' · ') : undefined;
}

export function processEvent(
    event: GameEvent,
    context: GamePlayerContext,
    language: Language = 'en',
): ProcessedEvent[] {
    switch (event.EventName) {
        case 'GameStart':
            return [{ name: 'game_start', source: event }];

        case 'GameEnd': {
            const result = event.Result?.trim().toLocaleLowerCase();
            if (result === 'win') {
                return [{ name: 'game_victory', source: event }];
            }
            if (result === 'lose' || result === 'loss') {
                return [{ name: 'game_defeat', source: event }];
            }
            return [];
        }

        case 'ChampionKill': {
            const processed: ProcessedEvent[] = [];
            const detail = event.KillerName && event.VictimName
                ? `${event.KillerName} → ${event.VictimName}`
                : undefined;

            if (samePlayer(event.KillerName, context)) {
                processed.push({ name: 'kill', detail, source: event });
            }

            if (samePlayer(event.VictimName, context)) {
                processed.push({ name: 'death', detail, source: event });
            }

            if (event.Assisters?.some((name) => samePlayer(name, context))) {
                processed.push({ name: 'assist', detail, source: event });
            }

            return processed;
        }

        case 'Multikill': {
            if (!samePlayer(event.KillerName, context)) {
                return [];
            }

            const name = getMultikillName(event.KillStreak);
            return name
                ? [{ name, detail: event.KillerName ?? undefined, source: event }]
                : [];
        }

        case 'DragonKill': {
            const side = resolveObjectiveSide(event, context);
            if (!side) return [];
            return [{
                name: side === 'ally' ? 'dragon_kill_ally' : 'dragon_kill_enemy',
                detail: formatDragonDetail(event, language),
                source: event,
            }];
        }

        case 'HeraldKill': {
            const side = resolveObjectiveSide(event, context);
            if (!side) return [];
            return [{
                name: side === 'ally' ? 'herald_kill_ally' : 'herald_kill_enemy',
                detail: event.KillerName
                    ? translateEventDetail(language, 'eventBy', { player: event.KillerName })
                    : undefined,
                source: event,
            }];
        }

        case 'BaronKill': {
            const side = resolveObjectiveSide(event, context);
            if (!side) return [];
            return [{
                name: side === 'ally' ? 'baron_kill_ally' : 'baron_kill_enemy',
                detail: event.KillerName
                    ? translateEventDetail(language, 'eventBy', { player: event.KillerName })
                    : undefined,
                source: event,
            }];
        }

        case 'TurretKilled': {
            const side = resolveObjectiveSide(event, context);
            if (!side) return [];
            return [{
                name: side === 'ally' ? 'turret_killed_ally' : 'turret_killed_enemy',
                detail: event.KillerName
                    ? translateEventDetail(language, 'eventBy', { player: event.KillerName })
                    : event.TurretKilled,
                source: event,
            }];
        }

        case 'InhibKilled': {
            const side = resolveObjectiveSide(event, context);
            if (!side) return [];
            return [{
                name: side === 'ally' ? 'inhibitor_killed_ally' : 'inhibitor_killed_enemy',
                detail: event.KillerName
                    ? translateEventDetail(language, 'eventBy', { player: event.KillerName })
                    : event.InhibKilled,
                source: event,
            }];
        }

        case 'Ace': {
            const side = resolveObjectiveSide(event, context);
            if (!side) return [];
            return [{
                name: side === 'ally' ? 'ace_ally' : 'ace_enemy',
                detail: event.Acer
                    ? translateEventDetail(language, 'aceByPlayer', { player: event.Acer })
                    : undefined,
                source: event,
            }];
        }

        default:
            return [];
    }
}

export function processEvents(
    gameEvents: GameEvent[],
    context: GamePlayerContext,
    language: Language = 'en',
): ProcessedEvent[] {
    return gameEvents.flatMap((event) => processEvent(event, context, language));
}
