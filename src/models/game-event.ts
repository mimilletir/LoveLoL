export interface GameEvent {
    EventID: number;
    EventName: string;
    EventTime?: number;

    KillerName?: string;
    VictimName?: string;
    Assisters?: string[];

    KillStreak?: number;

    DragonType?: string;
    TurretKilled?: string;
    InhibKilled?: string;
    Acer?: string;
    AcingTeam?: string;
    Result?: string;
}
