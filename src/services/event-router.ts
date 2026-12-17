import type { Profile } from '../models/profile';
import type { Rule } from '../models/rule';
import type { ProcessedEvent } from './event-processor';

export interface RoutedEvent {
    event: ProcessedEvent;
    rules: Rule[];
}

export function routeEvent(
    event: ProcessedEvent,
    profile: Profile | null,
): Rule[] {
    if (!profile) {
        return [];
    }

    return profile.rules.filter(
        (rule) => rule.enabled && rule.event === event.name,
    );
}

export function routeEvents(
    processedEvents: ProcessedEvent[],
    profile: Profile | null,
): RoutedEvent[] {
    if (!profile) {
        return [];
    }

    return processedEvents.flatMap((event) => {
        const matchingRules = routeEvent(event, profile);

        return matchingRules.length > 0
            ? [{ event, rules: matchingRules }]
            : [];
    });
}