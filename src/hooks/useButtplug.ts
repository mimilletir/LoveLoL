import { useCallback, useEffect, useRef, useState } from 'react';

import type { OutputAction } from '../models/output-action';
import type { Profile } from '../models/profile';
import {
    connectButtplug,
    createButtplugVirtualDevice,
    disconnectButtplug,
    enqueueOutputAction,
    getButtplugStatus,
    removeButtplugVirtualDevice,
    setButtplugDeviceEventsEnabled,
    setButtplugDeviceIntensity,
    startButtplugScanning,
    stopAllButtplugOutputs,
    stopButtplugScanning,
    type ButtplugStatus,
} from '../services/buttplug-service';

export interface DeviceIntensitySample {
    timestamp: number;
    intensity: number;
    durationMs: number;
    hold: boolean;
}

const initialStatus: ButtplugStatus = {
    connected: false,
    serverName: null,
    scanning: false,
    devices: [],
    virtualDevices: [],
    queuedActions: 0,
    lastError: null,
};

function getErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function getRememberedDeviceNames(profile: Profile | null): string[] {
    if (!profile) return [];
    const names = new Set<string>(profile.buttplugDeviceNames ?? []);
    if (profile.buttplugDeviceName?.trim()) {
        names.add(profile.buttplugDeviceName.trim());
    }
    return [...names];
}

export function useButtplug(
    activeProfile: Profile | null,
    onUpdateProfile: (profile: Profile) => Promise<void>,
    activeTab: string,
) {
    const [status, setStatus] = useState(initialStatus);
    const [intensitySamples, setIntensitySamples] = useState<Record<number, DeviceIntensitySample[]>>({});
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const statusRef = useRef(status);
    const activeProfileRef = useRef(activeProfile);
    const manualRequestIds = useRef<Record<number, number>>({});
    const manuallyDisabledRef = useRef(new Set<string>());
    const autoEnablingRef = useRef(new Set<number>());

    useEffect(() => {
        statusRef.current = status;
    }, [status]);

    useEffect(() => {
        activeProfileRef.current = activeProfile;
        manuallyDisabledRef.current.clear();
    }, [activeProfile?.id]);

    const applyStatus = useCallback((nextStatus: ButtplugStatus) => {
        setStatus(nextStatus);
        if (!nextStatus.connected) {
            manuallyDisabledRef.current.clear();
        }
    }, []);

    const refreshStatus = useCallback(async () => {
        try {
            applyStatus(await getButtplugStatus());
        } catch (statusError) {
            setError(getErrorMessage(statusError));
        }
    }, [applyStatus]);

    useEffect(() => {
        void refreshStatus();
        const intervalMs = status.connected || status.scanning || activeTab === 'devices'
            ? 1000
            : 3000;
        const interval = window.setInterval(() => {
            void refreshStatus();
        }, intervalMs);
        return () => window.clearInterval(interval);
    }, [refreshStatus, status.connected, status.scanning, activeTab]);

    // Réactive automatiquement les appareils mémorisés dans le profil actif dès qu'ils sont détectés
    useEffect(() => {
        if (!status.connected || !activeProfile) return;
        const remembered = getRememberedDeviceNames(activeProfile);
        if (remembered.length === 0) return;

        const candidates = status.devices.filter((device) =>
            device.connected
            && device.hasVibration
            && !device.receivesEvents
            && remembered.some((name) => name.toLocaleLowerCase() === device.name.toLocaleLowerCase())
            && !manuallyDisabledRef.current.has(device.name.toLocaleLowerCase())
            && !autoEnablingRef.current.has(device.index),
        );

        if (candidates.length === 0) return;

        for (const device of candidates) {
            autoEnablingRef.current.add(device.index);
            void setButtplugDeviceEventsEnabled(device.index, true)
                .then(() => refreshStatus())
                .catch((autoError) => {
                    console.warn('Réactivation automatique impossible :', autoError);
                })
                .finally(() => {
                    autoEnablingRef.current.delete(device.index);
                });
        }
    }, [status.connected, status.devices, activeProfile, refreshStatus]);

    async function runOperation(operation: () => Promise<void>) {
        setBusy(true);
        setError(null);
        try {
            await operation();
            await refreshStatus();
        } catch (operationError) {
            setError(getErrorMessage(operationError));
            await refreshStatus();
        } finally {
            setBusy(false);
        }
    }

    async function prepareForTracking() {
        setBusy(true);
        setError(null);
        try {
            let currentStatus = await getButtplugStatus();
            applyStatus(currentStatus);
            if (!currentStatus.connected) {
                await connectButtplug();
                currentStatus = await getButtplugStatus();
                applyStatus(currentStatus);
            }

            if (!currentStatus.scanning) {
                await startButtplugScanning();
            }
            await refreshStatus();
        } catch (operationError) {
            setError(getErrorMessage(operationError));
            await refreshStatus();
            throw operationError;
        } finally {
            setBusy(false);
        }
    }

    const addIntensitySample = useCallback((
        index: number,
        intensity: number,
        durationMs: number,
        hold = false,
    ) => {
        const timestamp = Date.now();
        setIntensitySamples((current) => {
            const previous = current[index] ?? [];
            const latestHoldTimestamp = previous
                .filter((sample) => sample.hold)
                .reduce((latest, sample) => Math.max(latest, sample.timestamp), -Infinity);

            return {
                ...current,
                [index]: [
                    ...previous.filter(
                        (sample) =>
                            sample.timestamp + sample.durationMs >= timestamp - 10000 ||
                            (sample.hold && sample.timestamp === latestHoldTimestamp),
                    ),
                    { timestamp, intensity, durationMs, hold },
                ],
            };
        });
    }, []);

    const queueAction = useCallback(async (action: OutputAction) => {
        try {
            await enqueueOutputAction(action);
            for (const device of statusRef.current.devices) {
                if (device.receivesEvents) {
                    addIntensitySample(device.index, action.intensity, action.durationMs);
                }
            }
            setError(null);
        } catch (queueError) {
            setError(getErrorMessage(queueError));
            throw queueError;
        }
    }, [addIntensitySample]);

    async function sendManualIntensity(index: number, intensity: number) {
        const requestId = (manualRequestIds.current[index] ?? 0) + 1;
        manualRequestIds.current[index] = requestId;

        try {
            await setButtplugDeviceIntensity(index, intensity);
            if (manualRequestIds.current[index] !== requestId) return;
            addIntensitySample(index, intensity, 10000, true);
            setError(null);
        } catch (intensityError) {
            if (manualRequestIds.current[index] !== requestId) return;
            setError(getErrorMessage(intensityError));
        }
    }

    const stopAllOutputs = useCallback(async () => {
        try {
            await stopAllButtplugOutputs();
            for (const device of statusRef.current.devices) {
                addIntensitySample(device.index, 0, 10000, true);
            }
            setError(null);
        } catch (stopError) {
            setError(getErrorMessage(stopError));
        }
    }, [addIntensitySample]);

    async function toggleDeviceEvents(index: number, enabled: boolean) {
        await runOperation(async () => {
            await setButtplugDeviceEventsEnabled(index, enabled);
            const device = statusRef.current.devices.find((item) => item.index === index);
            const profile = activeProfileRef.current;

            if (device) {
                const normalizedName = device.name.toLocaleLowerCase();
                if (enabled) {
                    manuallyDisabledRef.current.delete(normalizedName);
                } else {
                    manuallyDisabledRef.current.add(normalizedName);
                }

                if (profile) {
                    const nextNames = new Set(getRememberedDeviceNames(profile));
                    if (enabled) {
                        nextNames.add(device.name);
                    } else {
                        for (const existing of nextNames) {
                            if (existing.toLocaleLowerCase() === normalizedName) {
                                nextNames.delete(existing);
                            }
                        }
                    }
                    const nextList = [...nextNames];
                    await onUpdateProfile({
                        ...profile,
                        buttplugDeviceName: nextList[0] ?? null,
                        buttplugDeviceNames: nextList,
                    });
                }
            }
        });
    }

    return {
        status,
        intensitySamples,
        busy,
        error: error ?? status.lastError,
        queueAction,
        stopAllOutputs,
        prepareForTracking,
        connect: () => runOperation(connectButtplug),
        disconnect: () => runOperation(disconnectButtplug),
        createVirtualDevice: (name: string) =>
            runOperation(() => createButtplugVirtualDevice(name)),
        removeVirtualDevice: (id: string) =>
            runOperation(() => removeButtplugVirtualDevice(id)),
        toggleScanning: () => runOperation(async () => {
            let currentStatus = await getButtplugStatus();
            if (!currentStatus.connected) {
                await connectButtplug();
                currentStatus = await getButtplugStatus();
                applyStatus(currentStatus);
            }
            if (currentStatus.scanning) {
                await stopButtplugScanning();
            } else {
                await startButtplugScanning();
            }
        }),
        setDeviceEventsEnabled: toggleDeviceEvents,
        setDeviceIntensity: sendManualIntensity,
    };
}
