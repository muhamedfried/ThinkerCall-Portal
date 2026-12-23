export const TIMEZONES = ['EST', 'PST', 'CST', 'MST'] as const;
export type Timezone = (typeof TIMEZONES)[number];
