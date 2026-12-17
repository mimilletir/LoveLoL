import { useEffect, useState } from 'react';

import type { Rule } from '../models/rule';
import type { GameEventDefinition } from '../config/game-data';
import { useLanguage } from '../i18n';

interface RuleListProps {
    rules: Rule[];
    events: Record<string, GameEventDefinition>;
    onChange: (rule: Rule) => void;
    onTest: (rule: Rule) => Promise<void>;
}

function RuleIntensityControl({
    rule,
    eventTitle,
    onChange,
}: {
    rule: Rule;
    eventTitle: string;
    onChange: (rule: Rule) => void;
}) {
    const { t } = useLanguage();
    const intensity = Math.min(100, Math.max(0, rule.intensity ?? 50));
    const [inputValue, setInputValue] = useState(String(intensity));

    useEffect(() => {
        setInputValue(String(intensity));
    }, [rule.id, intensity]);

    return (
        <div className="rule-intensity">
            <input
                className="intensity-slider"
                type="range"
                min="0"
                max="100"
                value={intensity}
                aria-label={t('eventIntensity', { event: eventTitle })}
                onChange={(event) => {
                    const nextIntensity = Number(event.target.value);
                    setInputValue(String(nextIntensity));
                    onChange({ ...rule, intensity: nextIntensity });
                }}
            />
            <input
                className="form-control rule-intensity-value"
                type="number"
                min="0"
                max="100"
                step="1"
                value={inputValue}
                aria-label={t('eventIntensityPercent', { event: eventTitle })}
                onChange={(event) => {
                    const nextValue = event.target.value;
                    setInputValue(nextValue);
                    const nextIntensity = Number(nextValue);
                    if (
                        nextValue !== ''
                        && Number.isInteger(nextIntensity)
                        && nextIntensity >= 0
                        && nextIntensity <= 100
                    ) {
                        onChange({ ...rule, intensity: nextIntensity });
                    }
                }}
                onBlur={() => {
                    const nextIntensity = Number(inputValue);
                    if (
                        inputValue === ''
                        || !Number.isInteger(nextIntensity)
                        || nextIntensity < 0
                        || nextIntensity > 100
                    ) {
                        setInputValue(String(intensity));
                    }
                }}
            />
            <span className="rule-intensity-suffix" aria-hidden="true">%</span>
        </div>
    );
}

function RuleDurationControl({
    rule,
    eventTitle,
    onChange,
}: {
    rule: Rule;
    eventTitle: string;
    onChange: (rule: Rule) => void;
}) {
    const { t } = useLanguage();
    const duration = Math.max(0, Math.round(rule.duration ?? 1000));
    const [inputValue, setInputValue] = useState(String(duration));

    useEffect(() => {
        setInputValue(String(duration));
    }, [rule.id, duration]);

    return (
        <input
            className="form-control rule-duration"
            type="number"
            min="0"
            step="100"
            value={inputValue}
            aria-label={t('eventDuration', { event: eventTitle })}
            onChange={(event) => {
                const nextValue = event.target.value;
                setInputValue(nextValue);
                const nextDuration = Number(nextValue);
                if (
                    nextValue !== ''
                    && Number.isInteger(nextDuration)
                    && nextDuration >= 0
                ) {
                    onChange({ ...rule, duration: nextDuration });
                }
            }}
            onBlur={() => {
                const nextDuration = Number(inputValue);
                if (
                    inputValue === ''
                    || !Number.isInteger(nextDuration)
                    || nextDuration < 0
                ) {
                    setInputValue(String(duration));
                }
            }}
        />
    );
}

export function RuleList({
    rules,
    events,
    onChange,
    onTest,
}: RuleListProps) {
    const { t } = useLanguage();

    return (
        <section className="rule-list">
            <div className="rules-grid-header" aria-hidden="true">
                <span />
                <span>{t('eventColumn')}</span>
                <span>{t('intensityColumn')}</span>
                <span>{t('durationColumn')}</span>
                <span />
            </div>
            <div className="rules">
                {rules.map((rule) => {
                    const definition = events[rule.event];
                    const eventTitle = definition?.title ?? rule.event;
                    return (
                        <div className={`rule-item ${rule.enabled ? '' : 'disabled'}`} key={rule.id}>
                            <button
                                className={`rule-row-toggle ${rule.enabled ? 'enabled' : ''}`}
                                type="button"
                                role="switch"
                                aria-checked={rule.enabled}
                                aria-label={t(rule.enabled ? 'disableRule' : 'enableRule', { event: eventTitle })}
                                title={t(rule.enabled ? 'disableRule' : 'enableRule', { event: eventTitle })}
                                onClick={() => onChange({ ...rule, enabled: !rule.enabled })}
                            >
                                <span />
                            </button>
                            <strong className="rule-name" title={definition?.description ?? eventTitle}>
                                {eventTitle}
                            </strong>
                            <RuleIntensityControl
                                rule={rule}
                                eventTitle={eventTitle}
                                onChange={onChange}
                            />
                            <RuleDurationControl
                                rule={rule}
                                eventTitle={eventTitle}
                                onChange={onChange}
                            />
                            <button
                                className="rule-test"
                                type="button"
                                aria-label={t('testRule', { event: eventTitle })}
                                title={t('testEvent', { event: eventTitle })}
                                onClick={() => {
                                    void onTest(rule).catch((error: unknown) => {
                                        console.error('Impossible de tester la règle :', error);
                                    });
                                }}
                            >
                                {t('test')}
                            </button>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}
