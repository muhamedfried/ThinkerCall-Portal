const TIME_ZONES: Record<string, string> = {
  EST: 'America/New_York',
  CST: 'America/Chicago',
  MST: 'America/Denver',
  PST: 'America/Los_Angeles',
};

export type CalendarAppointment = {
  id: string;
  first_name: string;
  city: string;
  appt_at: string;
  timezone: string | null;
};

function localDateTime(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(value);
  if (!match) throw new Error('The appointment date or time is invalid.');
  const [, year, month, day, hour, minute, second = '00'] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second)));
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day) ||
      date.getUTCHours() !== Number(hour) || date.getUTCMinutes() !== Number(minute) || date.getUTCSeconds() !== Number(second)) {
    throw new Error('The appointment date or time is invalid.');
  }
  return date;
}

const dateTime = (date: Date) => date.toISOString().slice(0, 19);

export function googleEventId(id: string) {
  const compact = id.replace(/-/g, '').toLowerCase();
  if (!/^[a-f0-9]{32}$/.test(compact)) throw new Error('The lead ID is invalid.');
  return `tc${compact}`;
}

export function googleCalendarEvent(lead: CalendarAppointment, baseUrl: string, durationMinutes = 30) {
  const timeZone = lead.timezone ? TIME_ZONES[lead.timezone] : undefined;
  if (!timeZone) throw new Error('This appointment has no supported time zone.');
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 480) throw new Error('The appointment duration is invalid.');

  const start = localDateTime(lead.appt_at);
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  return {
    id: googleEventId(lead.id),
    summary: `ThinkerCall: ${lead.first_name} - ${lead.city}`,
    description: `View this lead in the ThinkerCall portal: ${baseUrl}/client/leads/${lead.id}`,
    start: { dateTime: dateTime(start), timeZone },
    end: { dateTime: dateTime(end), timeZone },
  };
}
