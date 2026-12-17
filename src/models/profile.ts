import type { Rule } from './rule';

export interface Profile {
    id: string;
    name: string;
    gameId: string;
    rules: Rule[];
    buttplugDeviceName?: string | null;
    buttplugDeviceNames?: string[];
}
