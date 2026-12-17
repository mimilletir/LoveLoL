import type { Rule } from '../models/rule';
import type { Language } from '../i18n';
import { frenchGameEventTranslations } from './game-event-translations';

export interface GameEventDefinition {
    title: string;
    description: string;
}

export interface GameData {
    id: string;
    name: string;
    events: Record<string, GameEventDefinition>;
    defaultRules: Record<string, Omit<Rule, 'id' | 'event'>>;
}

const leagueOfLegendsEvents = {
    game_start: {
        title: 'Game started',
        description: 'The game has started.',
    },
    game_victory: {
        title: 'Victory',
        description: 'The game ended in victory.',
    },
    game_defeat: {
        title: 'Defeat',
        description: 'The game ended in defeat.',
    },
    kill: {
        title: 'Kill',
        description: 'You killed an enemy champion.',
    },
    death: {
        title: 'Death',
        description: 'You were killed by an enemy.',
    },
    assist: {
        title: 'Assist',
        description: 'You helped kill an enemy champion.',
    },
    double_kill: {
        title: 'Double kill',
        description: 'You scored a double kill.',
    },
    triple_kill: {
        title: 'Triple kill',
        description: 'You scored a triple kill.',
    },
    quadra_kill: {
        title: 'Quadra kill',
        description: 'You scored a quadra kill.',
    },
    penta_kill: {
        title: 'Pentakill',
        description: 'You scored a pentakill.',
    },
    ace_ally: {
        title: 'Ally ace',
        description: 'Your team eliminated the entire enemy team.',
    },
    ace_enemy: {
        title: 'Enemy ace',
        description: 'The enemy team eliminated your entire team.',
    },
    dragon_kill_ally: {
        title: 'Ally dragon',
        description: 'Your team killed a dragon.',
    },
    dragon_kill_enemy: {
        title: 'Enemy dragon',
        description: 'The enemy team killed a dragon.',
    },
    herald_kill_ally: {
        title: 'Ally Rift Herald',
        description: 'Your team killed the Rift Herald.',
    },
    herald_kill_enemy: {
        title: 'Enemy Rift Herald',
        description: 'The enemy team killed the Rift Herald.',
    },
    baron_kill_ally: {
        title: 'Ally Baron',
        description: 'Your team killed Baron Nashor.',
    },
    baron_kill_enemy: {
        title: 'Enemy Baron',
        description: 'The enemy team killed Baron Nashor.',
    },
    turret_killed_ally: {
        title: 'Ally turret destroyed',
        description: 'Your team destroyed an enemy turret.',
    },
    turret_killed_enemy: {
        title: 'Enemy turret destroyed',
        description: 'The enemy team destroyed one of your turrets.',
    },
    inhibitor_killed_ally: {
        title: 'Ally inhibitor destroyed',
        description: 'Your team destroyed an enemy inhibitor.',
    },
    inhibitor_killed_enemy: {
        title: 'Enemy inhibitor destroyed',
        description: 'The enemy team destroyed one of your inhibitors.',
    },
} satisfies Record<string, GameEventDefinition>;

export type GameEventId = keyof typeof leagueOfLegendsEvents;

const leagueOfLegendsDefaultRules = {
    game_start: { enabled: true, intensity: 25, duration: 3000 },
    game_victory: { enabled: true, intensity: 100, duration: 5000 },
    game_defeat: { enabled: true, intensity: 40, duration: 2000 },
    kill: { enabled: true, intensity: 60, duration: 1200 },
    death: { enabled: true, intensity: 30, duration: 2000 },
    assist: { enabled: true, intensity: 50, duration: 1000 },
    double_kill: { enabled: true, intensity: 70, duration: 1600 },
    triple_kill: { enabled: true, intensity: 80, duration: 2000 },
    quadra_kill: { enabled: true, intensity: 90, duration: 2500 },
    penta_kill: { enabled: true, intensity: 100, duration: 3000 },
    ace_ally: { enabled: true, intensity: 75, duration: 1000 },
    ace_enemy: { enabled: true, intensity: 50, duration: 1000 },
    dragon_kill_ally: { enabled: true, intensity: 60, duration: 1000 },
    dragon_kill_enemy: { enabled: true, intensity: 60, duration: 1000 },
    herald_kill_ally: { enabled: true, intensity: 50, duration: 800 },
    herald_kill_enemy: { enabled: true, intensity: 50, duration: 800 },
    baron_kill_ally: { enabled: true, intensity: 80, duration: 1500 },
    baron_kill_enemy: { enabled: true, intensity: 80, duration: 1500 },
    turret_killed_ally: { enabled: true, intensity: 35, duration: 500 },
    turret_killed_enemy: { enabled: true, intensity: 35, duration: 500 },
    inhibitor_killed_ally: { enabled: true, intensity: 70, duration: 1200 },
    inhibitor_killed_enemy: { enabled: true, intensity: 70, duration: 1200 },
} satisfies Record<keyof typeof leagueOfLegendsEvents, Omit<Rule, 'id' | 'event'>>;

export const gameData: GameData[] = [
    {
        id: 'league-of-legends',
        name: 'League of Legends',
        events: leagueOfLegendsEvents,
        defaultRules: leagueOfLegendsDefaultRules,
    },
];

export function getGameById(gameId: string): GameData | undefined {
    return gameData.find((game) => game.id === gameId);
}

export function getGameEvents(
    gameId: string,
    language: Language = 'en',
): Record<string, GameEventDefinition> {
    const events = getGameById(gameId)?.events ?? {};
    if (language === 'en') return events;
    return Object.fromEntries(
        Object.entries(events).map(([eventId, event]) => [
            eventId,
            frenchGameEventTranslations[eventId as GameEventId] ?? event,
        ]),
    );
}