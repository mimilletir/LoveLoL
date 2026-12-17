import { invoke } from '@tauri-apps/api/core';

import type { Profile } from '../models/profile';
import type { ProfilesData } from '../models/profiles-data';

export async function getProfiles(): Promise<ProfilesData> {
    return await invoke<ProfilesData>('get_profiles');
}

export async function createProfile(
    profile: Profile
): Promise<Profile> {
    return await invoke<Profile>('create_profile', {
        profile,
    });
}

export async function updateProfile(
    profile: Profile
): Promise<Profile> {
    return await invoke<Profile>('update_profile', {
        profile,
    });
}

export async function deleteProfile(
    profileId: string
): Promise<void> {
    await invoke('delete_profile', {
        profileId,
    });
}

export async function setActiveProfile(
    profileId: string
): Promise<void> {
    await invoke('set_active_profile', {
        profileId,
    });
}