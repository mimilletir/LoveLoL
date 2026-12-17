import { useEffect, useRef, useState } from 'react';

import type { Profile } from '../models/profile';
import type { Rule } from '../models/rule';
import { getGameById, type GameEventDefinition } from '../config/game-data';
import { useLanguage } from '../i18n';

import { RuleList } from './RuleList';

interface ProfileEditorProps {
    profile: Profile;
    events: Record<string, GameEventDefinition>;
    onSave: (profile: Profile) => void | Promise<void>;
    onTestRule: (action: { intensity: number; durationMs: number }) => Promise<void>;
}

const LEGACY_EVENT_MIGRATION: Record<string, string[]> = {
    game_end: ['game_victory', 'game_defeat'],
    ace: ['ace_ally', 'ace_enemy'],
    dragon_kill: ['dragon_kill_ally', 'dragon_kill_enemy'],
    herald_kill: ['herald_kill_ally', 'herald_kill_enemy'],
    baron_kill: ['baron_kill_ally', 'baron_kill_enemy'],
    turret_killed: ['turret_killed_ally', 'turret_killed_enemy'],
    inhibitor_killed: ['inhibitor_killed_ally', 'inhibitor_killed_enemy'],
};

function completeProfileRules(
    profile: Profile,
    events: Record<string, GameEventDefinition>,
): { completed: Profile; needsSave: boolean } {
    const rulesByEvent = new Map<string, Rule>();
    let migrated = false;

    for (const rule of profile.rules) {
        if (!rulesByEvent.has(rule.event)) {
            rulesByEvent.set(rule.event, rule);
        }
    }

    for (const [legacyEvent, targets] of Object.entries(LEGACY_EVENT_MIGRATION)) {
        const legacyRule = rulesByEvent.get(legacyEvent);
        if (!legacyRule) continue;

        migrated = true;
        for (const targetEvent of targets) {
            if (events[targetEvent] && !rulesByEvent.has(targetEvent)) {
                rulesByEvent.set(targetEvent, {
                    id: crypto.randomUUID(),
                    enabled: legacyRule.enabled,
                    event: targetEvent,
                    intensity: legacyRule.intensity ?? 50,
                    duration: legacyRule.duration ?? 1000,
                });
            }
        }
    }

    const configuredRules = Object.keys(events).map((event) => {
        const existing = rulesByEvent.get(event);
        if (existing) return existing;
        migrated = true;
        const defaultRule = getGameById(profile.gameId)?.defaultRules[event];
        return {
            id: crypto.randomUUID(),
            enabled: defaultRule?.enabled ?? false,
            event,
            intensity: defaultRule?.intensity ?? 50,
            duration: defaultRule?.duration ?? 1000,
        };
    });

    const needsSave = migrated || configuredRules.length !== profile.rules.length;

    return {
        completed: { ...profile, rules: configuredRules },
        needsSave,
    };
}

export function ProfileEditor({ profile, events, onSave, onTestRule }: ProfileEditorProps) {
    const { t } = useLanguage();
    const [draftProfile, setDraftProfile] = useState(
        () => completeProfileRules(profile, events).completed,
    );
    const draftRef = useRef(draftProfile);
    const pendingSaveRef = useRef(new Map<string, Profile>());
    const savingRef = useRef(false);
    const saveTimerRef = useRef<number | null>(null);
    const [saveStatus, setSaveStatus] = useState<'pending' | 'saving' | 'error' | 'invalid' | null>(null);
    const [editingName, setEditingName] = useState(!profile.name.trim());

    async function flushPendingSave() {
        if (saveTimerRef.current !== null) {
            window.clearTimeout(saveTimerRef.current);
            saveTimerRef.current = null;
        }
        if (savingRef.current || pendingSaveRef.current.size === 0) return;

        const nextSave = pendingSaveRef.current.entries().next().value;
        if (!nextSave) return;
        const [profileId, snapshot] = nextSave;
        pendingSaveRef.current.delete(profileId);
        savingRef.current = true;
        if (draftRef.current.id === snapshot.id) {
            setSaveStatus('saving');
        }

        try {
            await onSave(snapshot);
            if (draftRef.current.id === snapshot.id) {
                setSaveStatus(
                    pendingSaveRef.current.has(snapshot.id)
                        ? 'pending'
                        : draftRef.current.name.trim() ? null : 'invalid',
                );
            }
        } catch {
            if (draftRef.current.id === snapshot.id) {
                setSaveStatus('error');
            }
        } finally {
            savingRef.current = false;
            if (pendingSaveRef.current.size > 0) {
                void flushPendingSave();
            }
        }
    }

    useEffect(() => {
        if (pendingSaveRef.current.size > 0) {
            void flushPendingSave();
        }
        const { completed, needsSave } = completeProfileRules(profile, events);
        draftRef.current = completed;
        setDraftProfile(completed);
        setSaveStatus(null);
        setEditingName(!completed.name.trim());

        if (needsSave) {
            pendingSaveRef.current.set(completed.id, completed);
            setSaveStatus('saving');
            void flushPendingSave();
        }
    }, [profile.id]);

    // Synchronise les préférences d'appareils modifiées depuis l'onglet Appareils sans écraser les règles en cours d'édition
    useEffect(() => {
        if (draftRef.current.id !== profile.id) return;
        const nextDeviceName = profile.buttplugDeviceName ?? null;
        const nextDeviceNames = profile.buttplugDeviceNames ?? [];
        const currentNames = draftRef.current.buttplugDeviceNames ?? [];

        const sameDeviceName = (draftRef.current.buttplugDeviceName ?? null) === nextDeviceName;
        const sameDeviceList =
            currentNames.length === nextDeviceNames.length
            && currentNames.every((name, idx) => name === nextDeviceNames[idx]);

        if (sameDeviceName && sameDeviceList) return;

        const merged: Profile = {
            ...draftRef.current,
            buttplugDeviceName: nextDeviceName,
            buttplugDeviceNames: nextDeviceNames,
        };
        draftRef.current = merged;
        setDraftProfile(merged);
        if (pendingSaveRef.current.has(merged.id)) {
            const queued = pendingSaveRef.current.get(merged.id)!;
            pendingSaveRef.current.set(merged.id, {
                ...queued,
                buttplugDeviceName: nextDeviceName,
                buttplugDeviceNames: nextDeviceNames,
            });
        }
    }, [profile.id, profile.buttplugDeviceName, profile.buttplugDeviceNames]);

    useEffect(() => {
        return () => {
            if (pendingSaveRef.current.size > 0) {
                void flushPendingSave();
            }
        };
    }, []);

    function updateDraft(
        update: (current: Profile) => Profile,
        shouldPersist = true,
        debounced = false,
    ) {
        const nextProfile = update(draftRef.current);
        draftRef.current = nextProfile;
        setDraftProfile(nextProfile);
        if (!shouldPersist) {
            setSaveStatus('invalid');
            return;
        }
        pendingSaveRef.current.set(nextProfile.id, nextProfile);
        setSaveStatus(savingRef.current || debounced ? 'pending' : 'saving');

        if (debounced) {
            if (saveTimerRef.current !== null) {
                window.clearTimeout(saveTimerRef.current);
            }
            saveTimerRef.current = window.setTimeout(() => {
                saveTimerRef.current = null;
                void flushPendingSave();
            }, 250);
        } else {
            void flushPendingSave();
        }
    }

    const gameName = getGameById(draftProfile.gameId)?.name ?? draftProfile.gameId;

    function updateRule(updatedRule: Rule) {
        const previousRule = draftRef.current.rules.find((rule) => rule.id === updatedRule.id);
        const onlyNumericChanged =
            previousRule
            && previousRule.enabled === updatedRule.enabled
            && previousRule.event === updatedRule.event;

        updateDraft(
            (current) => ({
                ...current,
                rules: current.rules.map((rule) => (rule.id === updatedRule.id ? updatedRule : rule)),
            }),
            true,
            Boolean(onlyNumericChanged),
        );
    }

    return (
        <section className="profile-editor">
            <div className="profile-heading">
                <div className="profile-identity">
                    <span className="eyebrow">{gameName}</span>
                    <div className="profile-name-row">
                        {editingName ? (
                            <input
                                autoFocus
                                id="profile-name"
                                className="form-control profile-name-input"
                                aria-label={t('profileName')}
                                maxLength={40}
                                placeholder={t('profileName')}
                                value={draftProfile.name}
                                onChange={(event) => {
                                    const nextName = event.target.value;
                                    updateDraft((current) => ({
                                        ...current,
                                        name: nextName,
                                    }), Boolean(nextName.trim()), true);
                                }}
                                onBlur={() => {
                                    if (!draftRef.current.name.trim()) {
                                        if (profile.name.trim()) {
                                            updateDraft((current) => ({
                                                ...current,
                                                name: pendingSaveRef.current.get(profile.id)?.name || profile.name,
                                            }));
                                            setEditingName(false);
                                        }
                                        return;
                                    }
                                    if (pendingSaveRef.current.has(draftRef.current.id)) {
                                        void flushPendingSave();
                                    }
                                    setEditingName(false);
                                }}
                            />
                        ) : (
                            <h2>{draftProfile.name}</h2>
                        )}
                        <button
                            type="button"
                            className="edit-name-button"
                            aria-label={t(editingName ? 'finishEditingName' : 'editProfileName')}
                            title={t('editProfileName')}
                            onClick={() => setEditingName(!editingName)}
                        >
                            <span aria-hidden="true">✎</span>
                        </button>
                    </div>
                    {(saveStatus === 'error' || saveStatus === 'invalid') && (
                        <span className={`save-status save-status-${saveStatus}`} role="status" aria-live="polite">
                            {saveStatus === 'error' ? t('saveFailed') : t('profileNameRequired')}
                        </span>
                    )}
                </div>
            </div>

            <div className="rules-workspace">
                <RuleList
                    rules={draftProfile.rules}
                    events={events}
                    onChange={updateRule}
                    onTest={(rule) => onTestRule({
                        intensity: rule.intensity ?? 50,
                        durationMs: rule.duration ?? 1000,
                    })}
                />
            </div>
        </section>
    );
}
