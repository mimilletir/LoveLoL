import { useCallback, useEffect, useRef, useState } from 'react';

import type { Profile } from '../models/profile';
import type { ProfilesData } from '../models/profiles-data';

import {
    getProfiles,
    createProfile as saveNewProfile,
    updateProfile,
    deleteProfile,
    setActiveProfile,
} from '../services/profile-service';

import { gameData, getGameEvents } from '../config/game-data';
import { useLanguage } from '../i18n';

export function useProfiles() {
    const { t } = useLanguage();
    const [data, setData] = useState<ProfilesData>({
        version: 1,
        activeProfileId: null,
        profiles: [],
    });

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const creatingProfileRef = useRef(false);

    useEffect(() => {
        void loadData();
    }, []);

    async function loadData() {
        try {
            setLoading(true);
            setError(null);

            const profilesData = await getProfiles();
            setData(profilesData);
        } catch (err) {
            console.error(err);
            setError(String(err));
        } finally {
            setLoading(false);
        }
    }

    async function handleCreate(gameId = gameData[0]?.id ?? '') {
        if (creatingProfileRef.current) return;

        const selectedGame = gameData.find(
            (game) => game.id === gameId,
        );

        if (!selectedGame) {
            setError(t('profileCreatedForGameError', { game: gameId }));
            return;
        }

        const gameEvents = getGameEvents(selectedGame.id);
        const rules = Object.keys(gameEvents).map((event) => {
            const defaultRule = selectedGame.defaultRules[event];
            return {
                id: crypto.randomUUID(),
                enabled: defaultRule.enabled,
                event,
                intensity: defaultRule.intensity,
                duration: defaultRule.duration,
            };
        });

        const profile: Profile = {
            id: crypto.randomUUID(),
            name: '',
            gameId: selectedGame.id,
            rules,
            buttplugDeviceName: null,
            buttplugDeviceNames: [],
        };

        creatingProfileRef.current = true;
        try {
            setError(null);

            const createdProfile = await saveNewProfile(profile);

            setData((current) => ({
                ...current,
                profiles: [
                    ...current.profiles,
                    createdProfile,
                ],
                activeProfileId: createdProfile.id,
            }));
        } catch (err) {
            console.error(err);
            setError(String(err));
        } finally {
            creatingProfileRef.current = false;
        }
    }

    async function handleSelect(profileId: string) {
        try {
            setError(null);

            await setActiveProfile(profileId);

            setData((current) => ({
                ...current,
                activeProfileId: profileId,
            }));
        } catch (err) {
            console.error(err);
            setError(String(err));
        }
    }

    const handleUpdate = useCallback(async (profile: Profile) => {
        try {
            setError(null);

            const updatedProfile = await updateProfile(profile);

            setData((current) => ({
                ...current,
                profiles: current.profiles.map((item) =>
                    item.id === updatedProfile.id
                        ? updatedProfile
                        : item,
                ),
            }));
        } catch (err) {
            console.error(err);
            setError(String(err));
            throw err;
        }
    }, []);

    async function handleDelete(profileId: string) {
        try {
            setError(null);

            await deleteProfile(profileId);

            const updatedData = await getProfiles();
            setData(updatedData);
        } catch (err) {
            console.error(err);
            setError(String(err));
        }
    }

    const activeProfile =
        data.profiles.find(
            (profile) => profile.id === data.activeProfileId,
        ) ?? null;

    return {
        profiles: data.profiles,
        activeProfileId: data.activeProfileId,
        activeProfile,

        loading,
        error,

        handleCreate,
        handleSelect,
        handleUpdate,
        handleDelete,
    };
}
