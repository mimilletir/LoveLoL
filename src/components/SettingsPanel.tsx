import { useLanguage } from '../i18n';

export type AppearanceTheme = 'infernal' | 'roseraie' | 'nocturne';

interface SettingsPanelProps {
    appearanceTheme: AppearanceTheme;
    appearanceThemeError: string | null;
    onAppearanceThemeChange: (theme: AppearanceTheme) => void;
    shortcutLabel: string;
    isCapturingShortcut: boolean;
    error: string | null;
    onStartCapture: () => void;
    onCancelCapture: () => void;
    onResetShortcut: () => void;
}

export function SettingsPanel({
    appearanceTheme,
    appearanceThemeError,
    onAppearanceThemeChange,
    shortcutLabel,
    isCapturingShortcut,
    error,
    onStartCapture,
    onCancelCapture,
    onResetShortcut,
}: SettingsPanelProps) {
    const { language, setLanguage, error: languageError, t } = useLanguage();
    const themes: {
        id: AppearanceTheme;
        name: string;
        description: string;
        icon: string;
    }[] = [
        {
            id: 'infernal',
            name: t('themeInfernal'),
            description: t('themeInfernalDescription'),
            icon: '♥',
        },
        {
            id: 'roseraie',
            name: t('themeRoseGarden'),
            description: t('themeRoseGardenDescription'),
            icon: '✿',
        },
        {
            id: 'nocturne',
            name: t('themeClassic'),
            description: t('themeClassicDescription'),
            icon: '☾',
        },
    ];

    return (
        <section className="settings-card" aria-label={t('tabSettings')}>
            <span className="eyebrow">{t('preferences')}</span>
            <div className="settings-group">
                <h2>{t('appearanceTitle')}</h2>
                <p>{t('appearanceDescription')}</p>

                <div className="theme-options" role="radiogroup" aria-label={t('appearanceAria')}>
                    {themes.map((theme) => (
                        <button
                            key={theme.id}
                            type="button"
                            role="radio"
                            aria-checked={appearanceTheme === theme.id}
                            className={`theme-option theme-${theme.id} ${appearanceTheme === theme.id ? 'selected' : ''}`}
                            onClick={() => onAppearanceThemeChange(theme.id)}
                        >
                            <span className="theme-preview" aria-hidden="true">
                                <span />
                                <span />
                                <span />
                            </span>
                            <span className="theme-option-copy">
                                <strong><span aria-hidden="true">{theme.icon}</span> {theme.name}</strong>
                                <small>{theme.description}</small>
                            </span>
                            <span className="theme-check" aria-hidden="true">
                                {appearanceTheme === theme.id ? '✓' : ''}
                            </span>
                        </button>
                    ))}
                </div>
                {appearanceThemeError && (
                    <p className="settings-error" role="alert">{appearanceThemeError}</p>
                )}
            </div>

            <div className="settings-group">
                <h2>{t('languageTitle')}</h2>
                <p>{t('languageDescription')}</p>
                <div className="language-options" role="radiogroup" aria-label={t('languageAria')}>
                    {([
                        { value: 'en', label: t('english') },
                        { value: 'fr', label: t('french') },
                    ] as const).map((option) => (
                        <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={language === option.value}
                            className={`language-choice ${language === option.value ? 'selected' : ''}`}
                            onClick={() => setLanguage(option.value)}
                        >
                            {option.label}
                        </button>
                    ))}
                </div>
                {languageError && <p className="settings-error" role="alert">{languageError}</p>}
            </div>

            <div className="settings-group">
                <h2>{t('stopShortcutTitle')}</h2>
                <p>{t('stopShortcutDescription')}</p>

                <div className="settings-shortcut-row">
                    <kbd className="settings-shortcut-key">{shortcutLabel}</kbd>
                    {isCapturingShortcut ? (
                        <button
                            type="button"
                            className="secondary-button"
                            onClick={onCancelCapture}
                        >
                            {t('cancel')}
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="secondary-button"
                            onClick={onStartCapture}
                            aria-label={t('configureStopShortcut')}
                        >
                            {t('modify')}
                        </button>
                    )}
                    <button
                        type="button"
                        className="text-button"
                        onClick={onResetShortcut}
                        hidden={isCapturingShortcut}
                    >
                        {t('resetDefault')}
                    </button>
                </div>

                <p className="settings-hint" role="status">
                    {isCapturingShortcut
                        ? t('captureShortcutHint')
                        : t('shortcutSaved')}
                </p>
                {error && <p className="settings-error" role="alert">{error}</p>}
            </div>
        </section>
    );
}
