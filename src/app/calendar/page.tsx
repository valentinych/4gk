import type { CalendarEvent } from "@/data/calendar";
import { loadPublicCalendarEvents } from "@/lib/public-calendar";
import CalendarPageClient from "./CalendarPageClient";

export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  let initialEvents: CalendarEvent[] = [];
  try {
    initialEvents = await loadPublicCalendarEvents();
  } catch (error) {
    console.error("calendar page", error);
  }

  return (
    <>
      {/* Titles for every month, including ones outside the visible grid. */}
      <ul hidden>
        {initialEvents.map((event) => (
          <li key={event.id}>{event.title}</li>
        ))}
      </ul>
      <CalendarPageClient initialEvents={initialEvents} />
    </>
  );
}
