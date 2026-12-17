export interface Rule {
    id: string;
    enabled: boolean;
    event: string;
    intensity?: number;
    duration?: number;
}