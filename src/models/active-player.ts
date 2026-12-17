export interface ActivePlayerIdentity {
    riotIdGameName: string;
    riotId?: string | null;
    summonerName?: string | null;
    championName?: string | null;
}

export interface PlayerInfo {
    summonerName: string;
    riotId?: string | null;
    riotIdGameName?: string | null;
    championName?: string | null;
    team: string;
}
