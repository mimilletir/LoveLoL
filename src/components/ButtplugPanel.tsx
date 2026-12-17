import { useEffect, useState } from 'react';

import type { ButtplugStatus } from '../services/buttplug-service';
import type { DeviceIntensitySample } from '../hooks/useButtplug';
import { useLanguage } from '../i18n';

interface ButtplugPanelProps {
    status: ButtplugStatus;
    intensitySamples: Record<number, DeviceIntensitySample[]>;
    busy: boolean;
    tracking: boolean;
    onToggleScanning: () => void;
    onToggleDeviceEvents: (index: number, enabled: boolean) => void;
    onSetDeviceIntensity: (index: number, intensity: number) => void;
    onCreateVirtualDevice: (name: string) => void;
    onRemoveVirtualDevice: (id: string) => void;
}

function IntensityChart({ samples }: { samples: DeviceIntensitySample[] }) {
    const { t } = useLanguage();
    const [now, setNow] = useState(Date.now());

    useEffect(() => {
        const interval = window.setInterval(() => setNow(Date.now()), 250);
        return () => window.clearInterval(interval);
    }, []);

    const windowStart = now - 10000;
    const intensityAt = (timestamp: number) => {
        const manualSample = [...samples]
            .reverse()
            .find((sample) => sample.hold && sample.timestamp <= timestamp);
        const activeEventIntensities = samples
            .filter((sample) =>
                !sample.hold
                && sample.intensity > 0
                && sample.durationMs > 0
                && sample.timestamp <= timestamp
                && timestamp < sample.timestamp + sample.durationMs,
            );
        return activeEventIntensities.length > 0
            ? activeEventIntensities.reduce(
                (highest, sample) => Math.max(highest, sample.intensity),
                0,
            )
            : manualSample?.intensity ?? 0;
    };
    const points = Array.from({ length: 41 }, (_, step) => {
        const timestamp = windowStart + step * 250;
        const intensity = intensityAt(timestamp);
        return `${30 + step * 7.5},${66 - intensity * 0.56}`;
    }).join(' ');
    const currentIntensity = intensityAt(now);

    return (
        <div className="device-chart">
            <div className="device-chart-heading">
                <span>{t('signalLastSeconds')}</span>
                <strong>{Math.round(currentIntensity)}%</strong>
            </div>
            <svg
                className="intensity-chart"
                viewBox="0 0 360 70"
                role="img"
                aria-label={t('vibrationSignalAria', { intensity: Math.round(currentIntensity) })}
            >
                {[10, 24, 38, 52, 66].map((y) => (
                    <line key={y} x1="30" x2="330" y1={y} y2={y} className="chart-grid-line" />
                ))}
                <polyline points={points} className="chart-signal" />
            </svg>
            <div className="chart-time-scale" aria-hidden="true">
                <span>-10 s</span>
                <span>-5 s</span>
                <span>{t('now')}</span>
            </div>
            <p className="chart-footnote">
                {t('chartFootnote')}
            </p>
        </div>
    );
}

export function ButtplugPanel({
    status,
    intensitySamples,
    busy,
    tracking,
    onToggleScanning,
    onToggleDeviceEvents,
    onSetDeviceIntensity,
    onCreateVirtualDevice,
    onRemoveVirtualDevice,
}: ButtplugPanelProps) {
    const { t } = useLanguage();
    const [virtualDeviceName, setVirtualDeviceName] = useState('');
    const [manualIntensities, setManualIntensities] = useState<
        Record<number, { intensity: number; timestamp: number }>
    >({});

    return (
        <section className="buttplug-card" aria-label={t('devicesManagement')}>
            <div className="buttplug-heading">
                <div>
                    <span className="eyebrow">{t('hapticOutput')}</span>
                    <h2>{t('tabDevices')}</h2>
                    <p>{t('hapticDevicesDescription')}</p>
                </div>
            </div>

            <div className="buttplug-controls">
                <button
                    className="secondary-button"
                    onClick={onToggleScanning}
                    disabled={busy}
                >
                    {status.scanning ? t('stopDetection') : t('detectDevices')}
                </button>
                <span className="buttplug-queue-status" role="status">
                    {status.scanning
                        ? t('scanning')
                        : t(status.devices.length === 1 ? 'deviceCountOne' : 'deviceCountMany', {
                            count: status.devices.length,
                        })}
                </span>
            </div>

            <div className="buttplug-device-section">
                <h3>{t('devicesDetected')}</h3>
                {status.devices.length === 0 ? (
                    <p className="buttplug-empty">
                        {t('deviceReadyPrompt')}
                    </p>
                ) : (
                    <div className="buttplug-device-list">
                        {status.devices.map((device) => {
                            const latestManualSample = (intensitySamples[device.index] ?? [])
                                .filter((sample) => sample.hold)
                                .slice(-1)[0];
                            const manualOverride = manualIntensities[device.index];
                            const manualIntensity = manualOverride
                                && manualOverride.timestamp > (latestManualSample?.timestamp ?? -Infinity)
                                ? manualOverride.intensity
                                : latestManualSample?.intensity ?? 0;
                            return (
                                <article className="buttplug-device-card" key={device.index}>
                                    <div className="buttplug-device-header">
                                        <div className="buttplug-device-copy">
                                            <strong>{device.name}</strong>
                                        </div>
                                    </div>

                                    <div className="device-event-control">
                                        <strong>{t('eventControls')}</strong>
                                        <span className={`device-event-state ${device.receivesEvents ? 'enabled' : ''}`}>
                                            {device.receivesEvents ? t('active') : t('inactive')}
                                        </span>
                                        <button
                                            type="button"
                                            className={`device-event-toggle ${device.receivesEvents ? 'enabled' : ''}`}
                                            role="switch"
                                            aria-checked={device.receivesEvents}
                                            aria-label={t('deviceEventReception', { name: device.name })}
                                            onClick={() => onToggleDeviceEvents(device.index, !device.receivesEvents)}
                                            disabled={busy || !device.connected || !device.hasVibration}
                                        >
                                            <span />
                                        </button>
                                    </div>

                                    <IntensityChart samples={intensitySamples[device.index] ?? []} />

                                    <div className="device-manual-control">
                                        <label htmlFor={`device-intensity-${device.index}`}>
                                            {t('manualIntensity')} <strong>{manualIntensity}%</strong>
                                        </label>
                                        <input
                                            id={`device-intensity-${device.index}`}
                                            type="range"
                                            min="0"
                                            max="100"
                                            value={manualIntensity}
                                            onChange={(event) => {
                                                const intensity = Number(event.target.value);
                                                setManualIntensities((current) => ({
                                                    ...current,
                                                    [device.index]: { intensity, timestamp: Date.now() },
                                                }));
                                                onSetDeviceIntensity(device.index, intensity);
                                            }}
                                            disabled={!device.connected || !device.hasVibration}
                                        />
                                    </div>

                                </article>
                            );
                        })}
                    </div>
                )}
            </div>

            <div className="buttplug-device-section">
                <div className="buttplug-section-heading">
                    <div>
                        <h3>{t('virtualDevices')}</h3>
                        <p>{t('virtualDevicesDescription')}</p>
                    </div>
                </div>
                <form
                    className="buttplug-virtual-form"
                    onSubmit={(event) => {
                        event.preventDefault();
                        const name = virtualDeviceName.trim();
                        if (!name) return;
                        onCreateVirtualDevice(name);
                        setVirtualDeviceName('');
                    }}
                >
                    <input
                        className="form-control"
                        type="text"
                        value={virtualDeviceName}
                        onChange={(event) => setVirtualDeviceName(event.target.value)}
                        maxLength={48}
                        placeholder={t('virtualDeviceName')}
                        aria-label={t('virtualDeviceName')}
                        disabled={busy || tracking}
                    />
                    <button
                        type="submit"
                        className="secondary-button"
                        disabled={busy || tracking || !virtualDeviceName.trim()}
                    >
                        {t('create')}
                    </button>
                </form>
                {status.virtualDevices.length > 0 ? (
                    <div className="buttplug-device-list">
                        {status.virtualDevices.map((device) => (
                            <article className="buttplug-device-row" key={device.id}>
                                <div className="buttplug-device-copy">
                                    <strong>{device.name}</strong>
                                    <span>{t('virtualVibration')}</span>
                                </div>
                                <div className="buttplug-device-states">
                                    <span className={`device-state ${device.detected ? 'is-ready' : ''}`}>
                                        {device.detected ? t('detected') : t('waiting')}
                                    </span>
                                    <span className={`device-state ${device.connected ? 'is-ready' : ''}`}>
                                        {device.connected ? t('connected') : t('disconnected')}
                                    </span>
                                </div>
                                <button
                                    className="text-button"
                                    onClick={() => onRemoveVirtualDevice(device.id)}
                                    disabled={busy || tracking}
                                >
                                    {t('remove')}
                                </button>
                            </article>
                        ))}
                    </div>
                ) : (
                    <p className="buttplug-empty">{t('noVirtualDevices')}</p>
                )}
                <p className="buttplug-footnote">
                    {tracking
                        ? t('stopTrackingBeforeVirtualDevices')
                        : t('virtualDevicesRestart')}
                </p>
            </div>
        </section>
    );
}
