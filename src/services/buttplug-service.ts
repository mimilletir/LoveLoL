import { invoke } from '@tauri-apps/api/core';

import type { OutputAction } from '../models/output-action';

export interface ButtplugDevice {
    index: number;
    name: string;
    hasVibration: boolean;
    detected: boolean;
    connected: boolean;
    receivesEvents: boolean;
}

export interface ButtplugVirtualDevice {
    id: string;
    name: string;
    detected: boolean;
    connected: boolean;
}

export interface ButtplugStatus {
    connected: boolean;
    serverName: string | null;
    scanning: boolean;
    devices: ButtplugDevice[];
    virtualDevices: ButtplugVirtualDevice[];
    queuedActions: number;
    lastError: string | null;
}

export function connectButtplug(): Promise<void> {
    return invoke('connect_buttplug');
}

export function disconnectButtplug(): Promise<void> {
    return invoke('disconnect_buttplug');
}

export function startButtplugScanning(): Promise<void> {
    return invoke('start_buttplug_scanning');
}

export function stopButtplugScanning(): Promise<void> {
    return invoke('stop_buttplug_scanning');
}

export function createButtplugVirtualDevice(name: string): Promise<void> {
    return invoke('create_buttplug_virtual_device', { name });
}

export function removeButtplugVirtualDevice(id: string): Promise<void> {
    return invoke('remove_buttplug_virtual_device', { id });
}

export function setButtplugDeviceEventsEnabled(
    index: number,
    enabled: boolean,
): Promise<void> {
    return invoke('set_buttplug_device_events_enabled', { index, enabled });
}

export function setButtplugDeviceIntensity(index: number, intensity: number): Promise<void> {
    return invoke('set_buttplug_device_intensity', { index, intensity });
}

export function stopAllButtplugOutputs(): Promise<void> {
    return invoke('stop_all_buttplug_outputs');
}

export function enqueueOutputAction(action: OutputAction): Promise<void> {
    return invoke('enqueue_buttplug_action', {
        intensity: action.intensity,
        durationMs: action.durationMs,
    });
}

export function getButtplugStatus(): Promise<ButtplugStatus> {
    return invoke('get_buttplug_status');
}
