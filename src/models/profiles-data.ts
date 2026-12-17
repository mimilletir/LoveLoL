import type { Profile } from './profile';

export interface ProfilesData {
    version: number;
    activeProfileId: string | null;
    profiles: Profile[];
}