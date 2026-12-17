import { useEffect, useState } from 'react';

import type { Profile } from '../models/profile';
import { gameData } from '../config/game-data';
import { useLanguage } from '../i18n';

interface ProfileListProps {
    profiles: Profile[];
    activeProfileId: string | null;
    selectedGameId: string;
    onGameChange: (gameId: string) => void;
    onSelect: (profileId: string) => void;
    onCreate: () => void;
    onDelete: (profileId: string) => void;
}

export function ProfileList({
    profiles,
    activeProfileId,
    selectedGameId,
    onGameChange,
    onSelect,
    onCreate,
    onDelete,
}: ProfileListProps) {
    const { t } = useLanguage();
    const [gameId, setGameId] = useState(selectedGameId);
    const gameProfiles = profiles.filter((profile) => profile.gameId === gameId);

    useEffect(() => {
        setGameId(selectedGameId);
    }, [selectedGameId]);

    return (
        <aside className="sidebar">
            <label className="visually-hidden" htmlFor="profile-game-filter">{t('gameFilter')}</label>
            <select
                id="profile-game-filter"
                className="form-control game-filter"
                value={gameId}
                onChange={(event) => {
                    setGameId(event.target.value);
                    onGameChange(event.target.value);
                }}
            >
                {gameData.map((game) => (
                    <option key={game.id} value={game.id}>{game.name}</option>
                ))}
            </select>

            <div className="sidebar-heading">
                <h2>{t('newProfile')}</h2>
                <button className="icon-button add-profile-button" onClick={onCreate} aria-label={t('createProfile')}>
                    +
                </button>
            </div>

            {gameProfiles.length === 0 ? (
                <div className="sidebar-empty">
                    <span aria-hidden="true">✦</span>
                    <p>{t('noProfileForGame')}</p>
                </div>
            ) : (
                <nav className="profiles" aria-label={t('profileNav')}>
                    {gameProfiles.map((profile) => {
                        const active = profile.id === activeProfileId;
                        return (
                            <div
                                key={profile.id}
                                className={`profile-item ${active ? 'active' : ''}`}
                            >
                                <button
                                    className="profile-select"
                                    onClick={() => onSelect(profile.id)}
                                    aria-current={active ? 'page' : undefined}
                                >
                                    <span className="profile-avatar" aria-hidden="true">
                                        {profile.name.trim().charAt(0).toUpperCase() || 'L'}
                                    </span>
                                    <span className="profile-meta">
                                        <strong>{profile.name}</strong>
                                    </span>
                                    {active && <span className="active-marker" aria-label={t('profileActive')} />}
                                </button>
                                <button
                                    className="profile-delete"
                                    onClick={() => onDelete(profile.id)}
                                    aria-label={t('deleteProfile', { name: profile.name })}
                                    title={t('delete')}
                                >
                                    ×
                                </button>
                            </div>
                        );
                    })}
                </nav>
            )}

        </aside>
    );
}
