import assert from 'node:assert/strict';
import test from 'node:test';
import { googleCalendarEvent, googleEventId } from '../lib/calendar-event.ts';

const lead = {
  id: 'e5fdbe89-06de-4738-a081-c458a0729bb9',
  first_name: 'Leo',
  city: 'Los Angeles',
  appt_at: '2026-12-23T10:00:00',
  timezone: 'PST',
};

test('calendar event uses the appointment zone and the selected 30-minute duration', () => {
  const event = googleCalendarEvent(lead, 'https://portal.example');
  assert.equal(event.start.dateTime, '2026-12-23T10:00:00');
  assert.equal(event.start.timeZone, 'America/Los_Angeles');
  assert.equal(event.end.dateTime, '2026-12-23T10:30:00');
});

test('calendar event contains only the client-visible lead details', () => {
  const event = googleCalendarEvent(lead, 'https://portal.example');
  assert.equal(event.summary, 'ThinkerCall: Leo - Los Angeles');
  assert.match(event.description, /\/client\/leads\/e5fdbe89-06de-4738-a081-c458a0729bb9$/);
  assert.equal('location' in event, false);
});

test('calendar event IDs are stable and invalid IDs or time zones are rejected', () => {
  assert.equal(googleEventId(lead.id), 'tce5fdbe8906de4738a081c458a0729bb9');
  assert.throws(() => googleEventId('not-a-uuid'), /lead ID is invalid/);
  assert.throws(() => googleCalendarEvent({ ...lead, timezone: null }, 'https://portal.example'), /no supported time zone/);
});
