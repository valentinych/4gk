import type { CalendarEvent } from "@/data/calendar";
import { ensureAnnouncedCalendarEvents } from "@/lib/announced-calendar";
import { db } from "@/lib/db";
import { ensureDsFridaySyncEvents } from "@/lib/ds-friday-syncs";
import { ensureOchbEvent } from "@/lib/ochb";
import { ensureOchchEvent } from "@/lib/ochch";
import { ensurePrazmaEvent } from "@/lib/prazma";

export async function ensurePublicCalendarEvents() {
  await ensureDsFridaySyncEvents();
  await ensureOchchEvent();
  await ensureOchbEvent();
  await ensurePrazmaEvent();
  await ensureAnnouncedCalendarEvents();
}

export async function loadPublicCalendarEvents(): Promise<CalendarEvent[]> {
  await ensurePublicCalendarEvents();
  const events = await db.calendarEvent.findMany({
    orderBy: { startDate: "asc" },
  });
  return events.map((event) => ({
    id: event.id,
    title: event.title,
    type: event.type,
    startDate: event.startDate.toISOString(),
    endDate: event.endDate?.toISOString() ?? null,
    startTime: event.startTime,
    endTime: event.endTime,
    city: event.city,
    venue: event.venue,
    venueMapUrl: event.venueMapUrl,
    description: event.description,
    registrationLink: event.registrationLink,
    ratingUrl: event.ratingUrl,
    mediaLink: event.mediaLink,
    mediaLinkLabel: event.mediaLinkLabel,
    registrationOpensAt: event.registrationOpensAt?.toISOString() ?? null,
    registrationClosesAt: event.registrationClosesAt?.toISOString() ?? null,
    participantLimit: event.participantLimit,
    closeOnLimit: event.closeOnLimit,
  }));
}
