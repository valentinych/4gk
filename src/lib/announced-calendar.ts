import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { warsawInputValueToIso } from "@/lib/time";

/** https://t.me/knopki_pl/94 */
export const KNOPKI_2026_EVENT_ID = "knopki-2026";
export const KNOPKI_POST_URL = "https://t.me/knopki_pl/94";

/** https://t.me/chgkpolska/126 — calendar row for the existing /ochp/2027 page. */
export const OCHP_2027_EVENT_ID = "ochp-2027";
export const OCHP_2027_PATH = "/ochp/2027";
export const OCHP_2027_POST_URL = "https://t.me/chgkpolska/126";

/**
 * Post: form opens 10:00 CET (UTC+1) on Sunday 15.11.2026.
 * Warsaw is CET that day, so the same wall time is the stored instant.
 */
function ochpRegistrationOpensAt(): Date {
  const iso = warsawInputValueToIso("2026-11-15T10:00");
  if (!iso) throw new Error("OCHP 2027 registration open time");
  return new Date(iso);
}

const OCHP_REGISTRATION_OPENS_AT = ochpRegistrationOpensAt();

const KNOPKI_FIELDS = {
  title: "Чемпионат по Кнопочным Играм",
  type: "multi-day",
  startDate: new Date(Date.UTC(2026, 11, 12)),
  endDate: new Date(Date.UTC(2026, 11, 13)),
  city: "Варшава",
  venue: "Беларускі Моладзевы Хаб, Dożynkowa 6a",
  description:
    "Открытый зимний кубок Польши по кнопочным дисциплинам. 12–13 декабря 2026 года в Варшаве.",
  mediaLink: KNOPKI_POST_URL,
  mediaLinkLabel: "Анонс",
} as const;

const OCHP_2027_FIELDS = {
  title: "VIII Открытый Чемпионат Польши 2027 (ОЧП-2027)",
  type: "multi-day",
  startDate: new Date(Date.UTC(2027, 3, 16)),
  endDate: new Date(Date.UTC(2027, 3, 18)),
  city: "Варшава",
  venue: "ADN Conference Center, Grzybowska 56",
  description:
    "16–18 апреля 2027 года в Варшаве пройдет VIII Открытый чемпионат Польши по интеллектуальным играм.",
  registrationLink: "https://4gk.pl/ochp/2027",
  mediaLink: OCHP_2027_POST_URL,
  mediaLinkLabel: "Анонс",
  registrationOpensAt: OCHP_REGISTRATION_OPENS_AT,
};

type AnnouncedFields = {
  title: string;
  type: string;
  startDate: Date;
  endDate: Date;
  city: string;
  venue: string;
  description: string;
  mediaLink: string;
  mediaLinkLabel: string;
  registrationLink?: string;
  registrationOpensAt?: Date;
};

function sameInstant(a: Date | null | undefined, b: Date | null | undefined) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.getTime() === b.getTime();
}

function fieldsMatch(
  existing: {
    title: string;
    type: string;
    startDate: Date;
    endDate: Date | null;
    city: string;
    venue: string | null;
    description: string | null;
    registrationLink: string | null;
    mediaLink: string | null;
    mediaLinkLabel: string | null;
    registrationOpensAt: Date | null;
  },
  fields: AnnouncedFields,
) {
  return (
    existing.title === fields.title &&
    existing.type === fields.type &&
    existing.startDate.getTime() === fields.startDate.getTime() &&
    sameInstant(existing.endDate, fields.endDate) &&
    existing.city === fields.city &&
    (existing.venue ?? null) === fields.venue &&
    (existing.description ?? null) === fields.description &&
    (existing.registrationLink ?? null) === (fields.registrationLink ?? null) &&
    (existing.mediaLink ?? null) === fields.mediaLink &&
    (existing.mediaLinkLabel ?? null) === fields.mediaLinkLabel &&
    sameInstant(existing.registrationOpensAt, fields.registrationOpensAt ?? null)
  );
}

async function upsertAnnounced(
  id: string,
  where: Prisma.CalendarEventWhereInput,
  fields: AnnouncedFields,
) {
  const existing = await db.calendarEvent.findFirst({
    where,
    orderBy: { startDate: "asc" },
  });
  if (existing) {
    if (fieldsMatch(existing, fields)) return existing;
    return db.calendarEvent.update({ where: { id: existing.id }, data: fields });
  }
  try {
    return await db.calendarEvent.create({ data: { id, ...fields } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return db.calendarEvent.update({ where: { id }, data: fields });
    }
    throw error;
  }
}

/** Idempotent. Creates or refreshes the two announced rows. Does not touch other events. */
export async function ensureAnnouncedCalendarEvents() {
  await upsertAnnounced(
    KNOPKI_2026_EVENT_ID,
    {
      OR: [
        { id: KNOPKI_2026_EVENT_ID },
        { title: { contains: "кнопочн", mode: "insensitive" } },
      ],
    },
    KNOPKI_FIELDS,
  );
  await upsertAnnounced(
    OCHP_2027_EVENT_ID,
    {
      OR: [
        { id: OCHP_2027_EVENT_ID },
        { title: { contains: "ОЧП-2027", mode: "insensitive" } },
        { title: { contains: "ОЧП 2027", mode: "insensitive" } },
        { title: { contains: "OCHP-2027", mode: "insensitive" } },
        { title: { contains: "OCHP 2027", mode: "insensitive" } },
      ],
    },
    OCHP_2027_FIELDS,
  );
}
