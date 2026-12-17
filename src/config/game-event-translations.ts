import type { Language } from '../i18n';
import type { GameEventDefinition, GameEventId } from './game-data';

export const frenchGameEventTranslations: Record<GameEventId, GameEventDefinition> = {
    game_start: {
        title: 'Début de partie',
        description: 'La partie vient de commencer.',
    },
    game_victory: {
        title: 'Victoire',
        description: 'La partie vient de se terminer par une victoire.',
    },
    game_defeat: {
        title: 'Défaite',
        description: 'La partie vient de se terminer par une défaite.',
    },
    kill: {
        title: 'Élimination',
        description: 'Le joueur a éliminé un champion ennemi.',
    },
    death: {
        title: 'Mort',
        description: 'Le joueur a été éliminé par un ennemi.',
    },
    assist: {
        title: 'Assistance',
        description: 'Le joueur a participé à l’élimination d’un champion ennemi.',
    },
    double_kill: {
        title: 'Doublé',
        description: 'Le joueur a réalisé un doublé.',
    },
    triple_kill: {
        title: 'Triplé',
        description: 'Le joueur a réalisé un triplé.',
    },
    quadra_kill: {
        title: 'Quadruplé',
        description: 'Le joueur a réalisé un quadruplé.',
    },
    penta_kill: {
        title: 'Pentakill',
        description: 'Le joueur a réalisé un pentakill.',
    },
    ace_ally: {
        title: 'Ace allié',
        description: 'Votre équipe a éliminé toute l’équipe ennemie.',
    },
    ace_enemy: {
        title: 'Ace ennemi',
        description: 'L’équipe ennemie a éliminé toute votre équipe.',
    },
    dragon_kill_ally: {
        title: 'Dragon allié',
        description: 'Votre équipe a éliminé un dragon.',
    },
    dragon_kill_enemy: {
        title: 'Dragon ennemi',
        description: 'L’équipe ennemie a éliminé un dragon.',
    },
    herald_kill_ally: {
        title: 'Héraut allié',
        description: 'Votre équipe a éliminé le Héraut de la Faille.',
    },
    herald_kill_enemy: {
        title: 'Héraut ennemi',
        description: 'L’équipe ennemie a éliminé le Héraut de la Faille.',
    },
    baron_kill_ally: {
        title: 'Baron allié',
        description: 'Votre équipe a éliminé le Baron Nashor.',
    },
    baron_kill_enemy: {
        title: 'Baron ennemi',
        description: 'L’équipe ennemie a éliminé le Baron Nashor.',
    },
    turret_killed_ally: {
        title: 'Tourelle prise (Alliés)',
        description: 'Votre équipe a détruit une tourelle ennemie.',
    },
    turret_killed_enemy: {
        title: 'Tourelle perdue (Ennemis)',
        description: 'L’équipe ennemie a détruit l’une de vos tourelles.',
    },
    inhibitor_killed_ally: {
        title: 'Inhibiteur pris (Alliés)',
        description: 'Votre équipe a détruit un inhibiteur ennemi.',
    },
    inhibitor_killed_enemy: {
        title: 'Inhibiteur perdu (Ennemis)',
        description: 'L’équipe ennemie a détruit l’un de vos inhibiteurs.',
    },
};

type EventDetailTranslationKey = 'eventBy' | 'aceByPlayer';

const eventDetailTranslations: Record<
    Language,
    Record<EventDetailTranslationKey, string>
> = {
    en: {
        eventBy: 'by {player}',
        aceByPlayer: 'Ace by {player}',
    },
    fr: {
        eventBy: 'par {player}',
        aceByPlayer: 'Ace : {player}',
    },
};

export function translateEventDetail(
    language: Language,
    key: EventDetailTranslationKey,
    params: Record<string, string>,
): string {
    return eventDetailTranslations[language][key].replace(
        /\{(\w+)\}/g,
        (placeholder, name: string) => params[name] ?? placeholder,
    );
}
