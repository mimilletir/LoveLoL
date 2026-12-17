import { useEffect, useRef, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { register, unregisterAll } from '@tauri-apps/plugin-global-shortcut';

import { ProfileList } from './components/ProfileList';
import { ProfileEditor } from './components/ProfileEditor';
import { ButtplugPanel } from './components/ButtplugPanel';
import { EventLogPanel } from './components/EventLogPanel';
import { SettingsPanel } from './components/SettingsPanel';
import type { AppearanceTheme } from './components/SettingsPanel';
import { useLanguage } from './i18n';
import { useLolPolling } from './hooks/useLolPolling';
import { useButtplug } from './hooks/useButtplug';
import { useProfiles } from './hooks/useProfiles';
import { gameData, getGameById, getGameEvents } from './config/game-data';
import type { Profile } from './models/profile';

import './App.css';

interface StopShortcut {
    ctrl: boolean;
    alt: boolean;
    shift: boolean;
    meta: boolean;
    key: string;
    code?: string;
}

const STOP_SHORTCUT_STORAGE_KEY = 'lovelol.stopShortcut';
const APPEARANCE_THEME_STORAGE_KEY = 'lovelol.appearanceTheme';
const DEFAULT_APPEARANCE_THEME: AppearanceTheme = 'infernal';
const DEFAULT_STOP_SHORTCUT: StopShortcut = {
    ctrl: true,
    alt: false,
    shift: true,
    meta: false,
    key: 'x',
};
const MODIFIER_KEYS = ['Control', 'Alt', 'Shift', 'Meta'];
const WINDOWS_KEYS = ['Meta', 'OS', 'Win', 'Windows'];

function isStopShortcut(value: unknown): value is StopShortcut {
    if (typeof value !== 'object' || value === null) return false;
    const shortcut = value as Record<string, unknown>;
    return typeof shortcut.ctrl === 'boolean'
        && typeof shortcut.alt === 'boolean'
        && typeof shortcut.shift === 'boolean'
        && typeof shortcut.meta === 'boolean'
        && typeof shortcut.key === 'string'
        && shortcut.key.length > 0
        && (shortcut.code === undefined || typeof shortcut.code === 'string')
        && !MODIFIER_KEYS.includes(shortcut.key)
        && !WINDOWS_KEYS.includes(shortcut.key)
        && !shortcut.meta;
}

function getShortcutAccelerator(shortcut: StopShortcut): string {
    const modifiers = [
        shortcut.ctrl ? 'Ctrl' : null,
        shortcut.alt ? 'Alt' : null,
        shortcut.shift ? 'Shift' : null,
    ].filter((modifier): modifier is string => modifier !== null);
    const key = shortcut.code && shortcut.code !== 'Unidentified'
        ? shortcut.code
        : shortcut.key === ' '
            ? 'Space'
            : shortcut.key.length === 1
                ? shortcut.key.toLocaleUpperCase()
                : shortcut.key;
    return [...modifiers, key].join('+');
}

function isAppearanceTheme(value: unknown): value is AppearanceTheme {
    return value === 'infernal' || value === 'roseraie' || value === 'nocturne';
}

function getShortcutLabel(shortcut: StopShortcut, language: 'en' | 'fr'): string {
    const modifiers = [
        shortcut.ctrl ? 'Ctrl' : null,
        shortcut.alt ? 'Alt' : null,
        shortcut.shift ? (language === 'en' ? 'Shift' : 'Maj') : null,
        shortcut.meta ? 'Windows' : null,
    ].filter((modifier): modifier is string => modifier !== null);
    const key = shortcut.key === ' '
        ? language === 'en' ? 'Space' : 'Espace'
        : shortcut.key.length === 1
            ? shortcut.key.toLocaleUpperCase()
            : shortcut.key;
    return [...modifiers, key].join('+');
}

function getErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function App() {
    const { language, t } = useLanguage();
    const {
        profiles,
        activeProfileId,
        activeProfile,
        loading,
        error,
        handleCreate,
        handleSelect,
        handleUpdate,
        handleDelete,
    } = useProfiles();

    const [activeTab, setActiveTab] = useState<'profiles' | 'devices' | 'logs' | 'settings'>('profiles');
    const [selectedGameId, setSelectedGameId] = useState(gameData[0]?.id ?? '');
    const [profilePendingDelete, setProfilePendingDelete] = useState<Profile | null>(null);
    const [stopShortcut, setStopShortcut] = useState(DEFAULT_STOP_SHORTCUT);
    const [isCapturingStopShortcut, setIsCapturingStopShortcut] = useState(false);
    const [stopShortcutError, setStopShortcutError] = useState<string | null>(null);
    const [globalShortcutError, setGlobalShortcutError] = useState<string | null>(null);
    const [appearanceTheme, setAppearanceTheme] = useState(DEFAULT_APPEARANCE_THEME);
    const [appearanceThemeError, setAppearanceThemeError] = useState<string | null>(null);
    const shortcutRegistrationQueue = useRef(Promise.resolve());

    const buttplug = useButtplug(activeProfile, handleUpdate, activeTab);
    const {
        isPolling,
        isStarting,
        trackingStatus,
        eventLogs,
        clearEventLogs,
        start: handleStartPolling,
        stop: handleStopPolling,
    } = useLolPolling(activeProfile, buttplug.queueAction);
    const [preparingTracking, setPreparingTracking] = useState(false);
    const globalStopHandler = useRef<() => void>(() => undefined);
    globalStopHandler.current = () => {
        handleStopPolling();
        void buttplug.stopAllOutputs().catch((stopError: unknown) => {
            setGlobalShortcutError(
                t('globalShortcutActionError', { error: getErrorMessage(stopError) }),
            );
        });
    };

    function replaceGlobalShortcut(shortcut: string | null): Promise<void> {
        const registration = shortcutRegistrationQueue.current
            .catch(() => undefined)
            .then(async () => {
                await unregisterAll();
                if (shortcut !== null) {
                    await register(shortcut, (event) => {
                        if (event.state === 'Pressed') {
                            globalStopHandler.current();
                        }
                    });
                }
            });
        shortcutRegistrationQueue.current = registration;
        return registration;
    }

    const trackingLabels = {
        stopped: t('trackingStopped'),
        waiting: t('waitingForGame'),
        detected: t('gameDetected'),
        reconnecting: t('reconnectingToGame'),
    };

    useEffect(() => {
        if (activeProfile) setSelectedGameId(activeProfile.gameId);
    }, [activeProfile?.id]);

    useEffect(() => {
        try {
            const storedShortcut = window.localStorage.getItem(STOP_SHORTCUT_STORAGE_KEY);
            if (storedShortcut === null) return;

            const parsedShortcut: unknown = JSON.parse(storedShortcut);
            if (!isStopShortcut(parsedShortcut)) {
                throw new Error(t('invalidShortcut'));
            }
            setStopShortcut(parsedShortcut);
        } catch (storageError) {
            setStopShortcutError(
                t('loadShortcutError', { error: getErrorMessage(storageError) }),
            );
        }
    }, []);

    useEffect(() => {
        try {
            const storedTheme = window.localStorage.getItem(APPEARANCE_THEME_STORAGE_KEY);
            if (storedTheme === null) return;
            if (!isAppearanceTheme(storedTheme)) {
                throw new Error(t('invalidTheme'));
            }
            setAppearanceTheme(storedTheme);
        } catch (storageError) {
            setAppearanceThemeError(
                t('loadThemeError', { error: getErrorMessage(storageError) }),
            );
        }
    }, []);

    const connectedDevices = buttplug.status.devices
        .filter((device) => device.connected)
        .map((device) => device.name);

    const trackingSummary = isPolling && activeProfile
        ? [
            trackingLabels[trackingStatus],
            getGameById(activeProfile.gameId)?.name ?? activeProfile.gameId,
            activeProfile.name,
            connectedDevices.length > 0
                ? connectedDevices.join(', ')
                : t('noDeviceConnected'),
        ].join(' · ')
        : null;

    async function handleStartTracking() {
        if (!activeProfile) return;

        setPreparingTracking(true);
        try {
            await buttplug.prepareForTracking();
            handleStartPolling();
        } catch (preparationError) {
            console.warn(t('buttplugPreparationError'), preparationError);
        } finally {
            setPreparingTracking(false);
        }
    }

    useEffect(() => {
        if (!profilePendingDelete) return;

        function closeOnEscape(event: KeyboardEvent) {
            if (event.key === 'Escape') {
                setProfilePendingDelete(null);
            }
        }

        window.addEventListener('keydown', closeOnEscape);
        return () => window.removeEventListener('keydown', closeOnEscape);
    }, [profilePendingDelete]);

    function saveStopShortcut(shortcut: StopShortcut) {
        setStopShortcut(shortcut);
        setIsCapturingStopShortcut(false);
        try {
            window.localStorage.setItem(STOP_SHORTCUT_STORAGE_KEY, JSON.stringify(shortcut));
            setStopShortcutError(null);
        } catch (storageError) {
            setStopShortcutError(
                t('saveShortcutError', { error: getErrorMessage(storageError) }),
            );
        }
    }

    useEffect(() => {
        if (!isTauri() || isCapturingStopShortcut) return;

        let active = true;
        const accelerator = getShortcutAccelerator(stopShortcut);
        void replaceGlobalShortcut(accelerator)
            .then(() => {
                if (active) setGlobalShortcutError(null);
            })
            .catch((registrationError: unknown) => {
                if (active) {
                    setGlobalShortcutError(
                        t('globalShortcutRegistrationError', {
                            error: getErrorMessage(registrationError),
                        }),
                    );
                }
            });

        return () => {
            active = false;
            void replaceGlobalShortcut(null).catch((unregistrationError: unknown) => {
                const message = t('globalShortcutRemovalError', {
                    error: getErrorMessage(unregistrationError),
                });
                console.error(message, unregistrationError);
                setGlobalShortcutError(
                    message,
                );
            });
        };
    }, [stopShortcut, isCapturingStopShortcut, language]);

    function handleAppearanceThemeChange(theme: AppearanceTheme) {
        setAppearanceTheme(theme);
        try {
            window.localStorage.setItem(APPEARANCE_THEME_STORAGE_KEY, theme);
            setAppearanceThemeError(null);
        } catch (storageError) {
            setAppearanceThemeError(
                t('saveThemeError', { error: getErrorMessage(storageError) }),
            );
        }
    }

    useEffect(() => {
        function handleStopShortcut(event: KeyboardEvent) {
            if (isCapturingStopShortcut) {
                if (event.metaKey || WINDOWS_KEYS.includes(event.key)) {
                    event.preventDefault();
                    setStopShortcutError(t('windowsKeyForbidden'));
                    return;
                }
                if (MODIFIER_KEYS.includes(event.key)) return;

                event.preventDefault();
                saveStopShortcut({
                    ctrl: event.ctrlKey,
                    alt: event.altKey,
                    shift: event.shiftKey,
                    meta: event.metaKey,
                    key: event.key,
                    code: event.code,
                });
                return;
            }

            if (
                event.key === 'Enter'
                && event.target instanceof HTMLInputElement
                && ['text', 'number'].includes(event.target.type)
            ) {
                event.preventDefault();
                if (event.target.form) {
                    event.target.form.requestSubmit();
                } else {
                    event.target.blur();
                }
            }

        }

        window.addEventListener('keydown', handleStopShortcut);
        return () => window.removeEventListener('keydown', handleStopShortcut);
    }, [isCapturingStopShortcut, saveStopShortcut]);

    const visibleError = error ?? buttplug.error;

    if (loading) {
        return (
            <main className="loading-screen">
                <span className="brand-mark" aria-hidden="true">L</span>
                <p>{t('loading')}</p>
            </main>
        );
    }

    return (
        <div className="app-shell" data-theme={appearanceTheme}>
            <header className="topbar">
                <div className="brand">
                    <span className="brand-mark" aria-hidden="true">L</span>
                    <span className="brand-copy">
                        <strong>LoveLoL</strong>
                        <small>{t('brandTagline')}</small>
                    </span>
                </div>
                <div className="tracking-controls">
                    <button
                        className={`primary-button tracking-button ${isPolling ? 'stop-button' : ''}`}
                        onClick={isPolling ? handleStopPolling : () => void handleStartTracking()}
                        disabled={isStarting || preparingTracking || (!isPolling && !activeProfile)}
                    >
                        {preparingTracking ? (
                            <><span className="button-spinner" /> {t('preparing')}</>
                        ) : isStarting ? (
                            <><span className="button-spinner" /> {t('connecting')}</>
                        ) : isPolling ? (
                            <><span aria-hidden="true">■</span> {t('stopTracking')}</>
                        ) : (
                            <><span aria-hidden="true">▶</span> {t('startTracking')}</>
                        )}
                    </button>
                    {trackingSummary && (
                        <span className="tracking-summary" title={trackingSummary} role="status">
                            {trackingSummary}
                        </span>
                    )}
                </div>
            </header>

            {visibleError && (
                <div className="app-alert" role="alert">
                    <span>{visibleError}</span>
                </div>
            )}

            <div className="workspace">
                <nav className="workspace-tabs" role="tablist" aria-label={t('sectionsAria')}>
                    <button
                        id="profiles-tab"
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'profiles'}
                        aria-controls="profiles-panel"
                        className={activeTab === 'profiles' ? 'active' : ''}
                        onClick={() => setActiveTab('profiles')}
                    >
                        {t('tabProfiles')}
                    </button>
                    <button
                        id="devices-tab"
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'devices'}
                        aria-controls="devices-panel"
                        className={activeTab === 'devices' ? 'active' : ''}
                        onClick={() => setActiveTab('devices')}
                    >
                        {t('tabDevices')}
                        {buttplug.status.devices.length > 0 && (
                            <span className="tab-count">{buttplug.status.devices.length}</span>
                        )}
                    </button>
                    <button
                        id="logs-tab"
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'logs'}
                        aria-controls="logs-panel"
                        className={activeTab === 'logs' ? 'active' : ''}
                        onClick={() => setActiveTab('logs')}
                    >
                        {t('tabJournal')}
                        {eventLogs.length > 0 && (
                            <span className="tab-count">{eventLogs.length}</span>
                        )}
                    </button>
                    <button
                        id="settings-tab"
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'settings'}
                        aria-controls="settings-panel"
                        className={activeTab === 'settings' ? 'active' : ''}
                        onClick={() => setActiveTab('settings')}
                    >
                        {t('tabSettings')}
                    </button>
                </nav>

                <div className="workspace-content">
                    {activeTab === 'profiles' ? (
                        <div className="profiles-layout" id="profiles-panel" role="tabpanel" aria-labelledby="profiles-tab">
                            <ProfileList
                                profiles={profiles}
                                activeProfileId={activeProfileId}
                                selectedGameId={selectedGameId}
                                onGameChange={setSelectedGameId}
                                onSelect={handleSelect}
                                onCreate={() => handleCreate(selectedGameId)}
                                onDelete={(profileId) => {
                                    const profile = profiles.find((item) => item.id === profileId) ?? null;
                                    setProfilePendingDelete(profile);
                                }}
                            />

                            <main className="main-panel">
                                {!activeProfile || activeProfile.gameId !== selectedGameId ? (
                                    <section className="empty-workspace">
                                        <h2>{profiles.some((profile) => profile.gameId === selectedGameId)
                                            ? t('chooseProfile')
                                            : t('noProfilesForGame')}</h2>
                                        <p>{t('profileSummary')}</p>
                                        <button className="primary-button" onClick={() => handleCreate(selectedGameId)}>
                                            {t('newProfile')}
                                        </button>
                                    </section>
                                ) : (
                                    <ProfileEditor
                                        profile={activeProfile}
                                        events={getGameEvents(activeProfile.gameId, language)}
                                        onSave={handleUpdate}
                                        onTestRule={buttplug.queueAction}
                                    />
                                )}
                            </main>
                        </div>
                    ) : activeTab === 'devices' ? (
                        <main className="main-panel devices-main-panel" id="devices-panel" role="tabpanel" aria-labelledby="devices-tab">
                            <ButtplugPanel
                                status={buttplug.status}
                                intensitySamples={buttplug.intensitySamples}
                                busy={buttplug.busy}
                                tracking={isPolling}
                                onToggleScanning={() => void buttplug.toggleScanning()}
                                onToggleDeviceEvents={(index, enabled) =>
                                    void buttplug.setDeviceEventsEnabled(index, enabled)}
                                onSetDeviceIntensity={(index, intensity) =>
                                    void buttplug.setDeviceIntensity(index, intensity)}
                                onCreateVirtualDevice={(name) => void buttplug.createVirtualDevice(name)}
                                onRemoveVirtualDevice={(id) => void buttplug.removeVirtualDevice(id)}
                            />
                        </main>
                    ) : activeTab === 'logs' ? (
                        <main className="main-panel" id="logs-panel" role="tabpanel" aria-labelledby="logs-tab">
                            <EventLogPanel
                                entries={eventLogs}
                                isPolling={isPolling}
                                onClear={clearEventLogs}
                                onReplayAction={buttplug.queueAction}
                            />
                        </main>
                    ) : (
                        <main className="main-panel settings-main-panel" id="settings-panel" role="tabpanel" aria-labelledby="settings-tab">
                            <SettingsPanel
                                appearanceTheme={appearanceTheme}
                                appearanceThemeError={appearanceThemeError}
                                onAppearanceThemeChange={handleAppearanceThemeChange}
                                shortcutLabel={getShortcutLabel(stopShortcut, language)}
                                isCapturingShortcut={isCapturingStopShortcut}
                                error={globalShortcutError ?? stopShortcutError}
                                onStartCapture={() => {
                                    setStopShortcutError(null);
                                    setIsCapturingStopShortcut(true);
                                }}
                                onCancelCapture={() => setIsCapturingStopShortcut(false)}
                                onResetShortcut={() => saveStopShortcut(DEFAULT_STOP_SHORTCUT)}
                            />
                        </main>
                    )}
                </div>
            </div>

            {profilePendingDelete && (
                <div
                    className="modal-backdrop"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            setProfilePendingDelete(null);
                        }
                    }}
                >
                    <div
                        className="create-dialog"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="delete-profile-title"
                    >
                        <button
                            type="button"
                            className="dialog-close"
                            aria-label={t('close')}
                            onClick={() => setProfilePendingDelete(null)}
                        >
                            ×
                        </button>
                        <span className="eyebrow">{t('deleteEyebrow')}</span>
                        <h2 id="delete-profile-title">{t('deleteProfileTitle')}</h2>
                        <p>
                            {t('deleteProfileDescription', { name: profilePendingDelete.name })}
                        </p>
                        <div className="dialog-actions">
                            <button
                                type="button"
                                className="secondary-button"
                                onClick={() => setProfilePendingDelete(null)}
                            >
                                {t('cancel')}
                            </button>
                            <button
                                type="button"
                                className="primary-button stop-button"
                                onClick={() => {
                                    const targetId = profilePendingDelete.id;
                                    setProfilePendingDelete(null);
                                    void handleDelete(targetId);
                                }}
                            >
                                {t('delete')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default App;
