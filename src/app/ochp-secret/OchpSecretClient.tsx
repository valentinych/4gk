"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { isOchp2027Status, type Ochp2027Status } from "@/lib/ochp-2027-status";
import { formatWarsawDateTimeWithSeconds } from "@/lib/time";

type ContactKind = "EMAIL" | "TELEGRAM" | "OTHER";

type PublicTeam = {
  id: string;
  teamChgkId: number | null;
  name: string;
  city: string;
  createdAt: string;
  rating: number | null;
  ratingFallback?: boolean;
  ratingFallbackDate?: string | null;
  polish?: boolean;
  status: Ochp2027Status | null;
  withdrawnAt?: string | null;
};

type AdminContact = {
  id: string;
  contactKind: ContactKind;
  contactValue: string;
};

type TelegramLink = { text: string; href: string };

type SortKey = "n" | "name" | "city" | "rating" | "time" | "quota";
type SortDir = "asc" | "desc";
type SortState = { key: SortKey; dir: SortDir };

type SecretRow = PublicTeam & { n?: number; placeholder?: boolean };

const FIRST_COME_START = 1;
const POLISH_START = 6;
const OVERALL_START = 31;
const WILDCARD_START = 56;
const WILDCARD_SLOTS = 5;
const REST_START = 1;
const MAIN_POOL_STATUSES = new Set<Ochp2027Status>([
  "первые заявившиеся",
  "польская квота",
  "общий рейтинг",
  "вайлд-кард",
]);

const STATUS_BADGE_CLASS: Record<Ochp2027Status, string> = {
  "польская квота": "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200",
  "общий рейтинг": "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200",
  "первые заявившиеся":
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200",
  "вайлд-кард":
    "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200",
  "лист ожидания": "border-border bg-surface text-muted",
};

const COLUMNS: { key: SortKey; label: string; align?: "right"; compact?: boolean; narrow?: boolean }[] = [
  { key: "n", label: "№" },
  { key: "name", label: "Команда" },
  { key: "city", label: "Город" },
  { key: "rating", label: "Р.", align: "right", compact: true },
  { key: "time", label: "Время", align: "right", narrow: true },
  { key: "quota", label: "Квота" },
];

function missingLast(aMissing: boolean, bMissing: boolean, diff: number): number {
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;
  return diff;
}

function compareText(a: string, b: string, sign: number): number {
  return a.localeCompare(b, "ru") * sign;
}

function StatusBadge({ status }: { status: string | null | undefined }) {
  if (!isOchp2027Status(status)) return null;
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-1.5 py-0.5 text-xs font-medium leading-none ${STATUS_BADGE_CLASS[status]}`}
    >
      {status}
    </span>
  );
}

function PolishFlag() {
  return (
    <span
      className="ml-1.5 inline-block h-4 w-4 shrink-0 overflow-hidden rounded-full border border-border align-middle"
      title="Польша"
      role="img"
      aria-label="Польша"
    >
      <span className="block h-1/2 w-full bg-[#ffffff]" />
      <span className="block h-1/2 w-full bg-red-500" />
    </span>
  );
}

function byCreatedAt(a: PublicTeam, b: PublicTeam): number {
  const av = a.createdAt ? Date.parse(a.createdAt) : Number.NaN;
  const bv = b.createdAt ? Date.parse(b.createdAt) : Number.NaN;
  return missingLast(Number.isNaN(av), Number.isNaN(bv), av - bv) || compareText(a.name, b.name, 1);
}

function byRatingDesc(a: PublicTeam, b: PublicTeam): number {
  return missingLast(a.rating == null, b.rating == null, (b.rating ?? 0) - (a.rating ?? 0)) || byCreatedAt(a, b);
}

function numbered(team: PublicTeam, n: number): SecretRow {
  return { ...team, n };
}

function wildcardPlaceholder(n: number): SecretRow {
  return {
    id: `wildcard-${n}`,
    teamChgkId: null,
    name: "",
    city: "",
    createdAt: "",
    rating: null,
    polish: false,
    status: "вайлд-кард",
    withdrawnAt: null,
    n,
    placeholder: true,
  };
}

/** Withdrawn application filed 15.11.26, 10:00:40 (Warsaw). Hide from the cancelled table only. */
function isHiddenCancelledApplication(team: PublicTeam): boolean {
  return Boolean(team.withdrawnAt) && (team.createdAt || "").startsWith("2026-11-15T09:00:40");
}

function defaultRows(teams: PublicTeam[]): { listed: SecretRow[]; cancelled: SecretRow[] } {
  const first: PublicTeam[] = [];
  const polish: PublicTeam[] = [];
  const overall: PublicTeam[] = [];
  const wild: PublicTeam[] = [];
  const restActive: PublicTeam[] = [];
  const withdrawn: PublicTeam[] = [];
  for (const team of teams) {
    if (team.withdrawnAt) {
      if (!isHiddenCancelledApplication(team)) withdrawn.push(team);
    } else if (team.status === "первые заявившиеся") first.push(team);
    else if (team.status === "польская квота") polish.push(team);
    else if (team.status === "общий рейтинг") overall.push(team);
    else if (team.status === "вайлд-кард") wild.push(team);
    else restActive.push(team);
  }
  first.sort(byCreatedAt);
  polish.sort(byRatingDesc);
  overall.sort(byRatingDesc);
  wild.sort(byRatingDesc);
  restActive.sort(byRatingDesc);
  withdrawn.sort(byRatingDesc);

  const listed: SecretRow[] = [
    ...first.map((team, i) => numbered(team, FIRST_COME_START + i)),
    ...polish.map((team, i) => numbered(team, POLISH_START + i)),
    ...overall.map((team, i) => numbered(team, OVERALL_START + i)),
    ...wild.map((team, i) => numbered(team, WILDCARD_START + i)),
  ];
  for (let n = WILDCARD_START + wild.length; n < WILDCARD_START + WILDCARD_SLOTS; n++) {
    listed.push(wildcardPlaceholder(n));
  }
  let restN = REST_START;
  for (const team of restActive) listed.push(numbered(team, restN++));
  return {
    listed,
    cancelled: withdrawn.map((team) => ({ ...team })),
  };
}

function sortedRows(rows: SecretRow[], sort: SortState | null): SecretRow[] {
  if (!sort) return rows;
  return [...rows].sort((a, b) => compareTeams(a, b, sort));
}

function compareTeams(a: SecretRow, b: SecretRow, sort: SortState): number {
  const sign = sort.dir === "asc" ? 1 : -1;
  switch (sort.key) {
    case "n":
      return ((a.n ?? 0) - (b.n ?? 0)) * sign;
    case "name":
      return compareText(a.name, b.name, sign);
    case "city":
      return compareText(a.city?.trim() || "", b.city?.trim() || "", sign);
    case "rating":
      return missingLast(a.rating == null, b.rating == null, ((a.rating ?? 0) - (b.rating ?? 0)) * sign);
    case "time": {
      const av = a.createdAt ? Date.parse(a.createdAt) : Number.NaN;
      const bv = b.createdAt ? Date.parse(b.createdAt) : Number.NaN;
      return missingLast(Number.isNaN(av), Number.isNaN(bv), (av - bv) * sign);
    }
    case "quota":
      return compareText(a.status ?? "", b.status ?? "", sign);
  }
}

function hasQuotaBadge(team: SecretRow): boolean {
  return isOchp2027Status(team.status);
}

function formatSecretDateTime(iso: string): string {
  return formatWarsawDateTimeWithSeconds(iso).replace(/^(\d{2}\.\d{2}\.)\d{2}(\d{2})/, "$1$2");
}

function telegramHref(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const urlMatch = value.match(/^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me)\/([^\s?#]+)/i);
  if (urlMatch) {
    const path = urlMatch[1].replace(/\/+$/, "");
    if (!path) return null;
    if (/^https?:\/\//i.test(value)) return value.replace(/^http:\/\//i, "https://");
    const host = /telegram\.me/i.test(value) ? "telegram.me" : "t.me";
    return `https://${host}/${path}`;
  }
  const username = value.replace(/^@/, "").split(/[/?#\s]/)[0];
  if (!username) return null;
  return `https://t.me/${username}`;
}

function mainPoolContacts(
  listed: SecretRow[],
  contacts: AdminContact[],
): { emails: string[]; telegrams: TelegramLink[] } {
  const byId = new Map(contacts.map((row) => [row.id, row]));
  const pool = listed
    .filter(
      (team) =>
        !team.placeholder &&
        !team.withdrawnAt &&
        team.status != null &&
        MAIN_POOL_STATUSES.has(team.status),
    )
    .sort((a, b) => (a.n ?? 0) - (b.n ?? 0));
  const emails: string[] = [];
  const telegrams: TelegramLink[] = [];
  for (const team of pool) {
    const contact = byId.get(team.id);
    const value = contact?.contactValue.trim() ?? "";
    if (!contact || !value) continue;
    if (contact.contactKind === "EMAIL") emails.push(value);
    else if (contact.contactKind === "TELEGRAM") {
      const href = telegramHref(value);
      if (href) telegrams.push({ text: value, href });
    }
  }
  return { emails, telegrams };
}

function AdminContactBlock({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <details className="rounded-xl border border-border bg-surface">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold tracking-tight">{title}</summary>
      <div className="border-t border-border px-4 py-3 text-sm leading-relaxed break-words">{children}</div>
    </details>
  );
}

function RatingValue({ team }: { team: PublicTeam }) {
  if (team.rating == null) return "—";
  if (!team.ratingFallback) return team.rating;
  const date = team.ratingFallbackDate?.trim();
  const title = date ? `Релиз ${date}` : "Не релиз 31.12.2026";
  return (
    <span className="text-red-600 dark:text-red-400" title={title}>
      {team.rating}
    </span>
  );
}

function TeamName({ team, struck }: { team: SecretRow; struck: string }) {
  if (!team.name) return null;
  const nameClass = `font-medium break-words sm:whitespace-nowrap ${struck}`;
  const name =
    team.teamChgkId != null ? (
      <a
        href={`https://rating.chgk.info/teams/${team.teamChgkId}`}
        target="_blank"
        rel="noopener noreferrer"
        className={`${nameClass} hover:text-accent hover:underline`}
      >
        {team.name}
      </a>
    ) : (
      <span className={nameClass}>{team.name}</span>
    );
  return (
    <span className="inline leading-snug sm:inline-flex sm:items-center sm:whitespace-nowrap">
      {name}
      {team.polish ? <PolishFlag /> : null}
    </span>
  );
}

function TeamRow({ team, showNumber = true }: { team: SecretRow; showNumber?: boolean }) {
  const struck = team.withdrawnAt ? "line-through" : "";
  return (
    <tr>
      {showNumber ? <td className="px-4 py-3 tabular-nums text-muted">{team.n}</td> : null}
      <td className="max-w-[11rem] px-3 py-3 sm:max-w-none sm:px-4">
        {team.withdrawnAt && <span className="sr-only">Убрана из списка. </span>}
        <TeamName team={team} struck={struck} />
      </td>
      <td className={`px-4 py-3 text-muted ${struck}`}>{team.placeholder ? "" : team.city?.trim() || "—"}</td>
      <td className={`w-12 px-1.5 py-3 text-right tabular-nums text-muted whitespace-nowrap ${struck}`}>
        {team.placeholder ? "" : <RatingValue team={team} />}
      </td>
      <td className={`px-2 py-3 text-right whitespace-nowrap ${struck}`}>
        {team.createdAt ? (
          <time dateTime={team.createdAt} className="text-xs text-muted tabular-nums">
            {formatSecretDateTime(team.createdAt)}
          </time>
        ) : team.placeholder ? null : (
          <span className="text-xs text-muted">—</span>
        )}
      </td>
      <td className="px-4 py-3">
        <StatusBadge status={team.status} />
        {!isOchp2027Status(team.status) && <span className="text-muted">—</span>}
      </td>
    </tr>
  );
}

function SecretTable({
  rows,
  sort,
  onSort,
  splitLabel,
  showNumber = true,
}: {
  rows: SecretRow[];
  sort: SortState | null;
  onSort: (key: SortKey) => void;
  splitLabel?: string;
  showNumber?: boolean;
}) {
  const columns = showNumber ? COLUMNS : COLUMNS.filter((column) => column.key !== "n");
  const withBadge = splitLabel ? rows.filter(hasQuotaBadge) : rows;
  const withoutBadge = splitLabel ? rows.filter((team) => !hasQuotaBadge(team)) : [];
  const showSplit = Boolean(splitLabel) && withBadge.length > 0 && withoutBadge.length > 0;
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-surface">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-border text-xs font-semibold uppercase tracking-wide text-muted">
            {columns.map((column) => (
              <SortableTh
                key={column.key}
                label={column.label}
                column={column.key}
                sort={sort}
                align={column.align}
                compact={column.compact}
                narrow={column.narrow}
                onSort={onSort}
              />
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {withBadge.map((team) => (
            <TeamRow key={team.id} team={team} showNumber={showNumber} />
          ))}
          {showSplit && (
            <tr>
              <td
                colSpan={columns.length}
                className="border-y-2 border-foreground/30 bg-background px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted"
              >
                {splitLabel}
              </td>
            </tr>
          )}
          {withoutBadge.map((team) => (
            <TeamRow key={team.id} team={team} showNumber={showNumber} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SortableTh({
  label,
  column,
  sort,
  align,
  compact,
  narrow,
  onSort,
}: {
  label: string;
  column: SortKey;
  sort: SortState | null;
  align?: "right";
  compact?: boolean;
  narrow?: boolean;
  onSort: (key: SortKey) => void;
}) {
  const active = sort?.key === column ? sort : null;
  const pad = compact ? "w-12 px-1.5" : narrow ? "px-2" : column === "name" ? "max-w-[11rem] px-3 sm:max-w-none sm:px-4" : "px-4";
  return (
    <th
      scope="col"
      aria-sort={active ? (active.dir === "asc" ? "ascending" : "descending") : "none"}
      className={`${pad} py-2 font-semibold ${align === "right" ? "text-right" : "text-left"}`}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        className="inline-flex cursor-pointer items-center gap-1 rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        {label}
        <span aria-hidden="true" className="text-[10px] normal-case leading-none">
          {active ? (active.dir === "asc" ? "▲" : "▼") : "↕"}
        </span>
      </button>
    </th>
  );
}

export function OchpSecretClient() {
  const [teams, setTeams] = useState<PublicTeam[] | null>(null);
  const [ratingReleaseDate, setRatingReleaseDate] = useState<string | null>(null);
  const [adminContacts, setAdminContacts] = useState<AdminContact[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sort, setSort] = useState<SortState | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/ochp/2027", { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json()) as {
          teams?: PublicTeam[];
          ratingReleaseDate?: string;
          isAdmin?: boolean;
          contacts?: AdminContact[];
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || "Не удалось загрузить заявки");
        if (!cancelled) {
          setTeams(Array.isArray(data.teams) ? data.teams : []);
          setRatingReleaseDate(data.ratingReleaseDate ?? null);
          setAdminContacts(
            data.isAdmin === true && Array.isArray(data.contacts) ? data.contacts : null,
          );
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : "Не удалось загрузить заявки");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const orderedDefault = useMemo(() => (teams ? defaultRows(teams) : { listed: [], cancelled: [] }), [teams]);
  const listedRows = useMemo(() => sortedRows(orderedDefault.listed, sort), [orderedDefault, sort]);
  const cancelledRows = useMemo(() => sortedRows(orderedDefault.cancelled, sort), [orderedDefault, sort]);
  const poolContacts = useMemo(
    () => (adminContacts ? mainPoolContacts(orderedDefault.listed, adminContacts) : null),
    [adminContacts, orderedDefault.listed],
  );

  function onSort(key: SortKey) {
    setSort((prev) => {
      if (prev?.key !== key) {
        const descFirst = key === "rating" || key === "time" || key === "n";
        return { key, dir: descFirst ? "desc" : "asc" };
      }
      return { key, dir: prev.dir === "desc" ? "asc" : "desc" };
    });
  }

  return (
    <div id="page-ochp-secret" className="space-y-4">
      {loadError && (
        <p role="alert" className="rounded-xl border border-border bg-surface px-4 py-3 text-sm">
          {loadError}
        </p>
      )}
      {!teams && !loadError && <p className="text-sm text-muted">Загрузка…</p>}
      {teams && (
        <>
          {ratingReleaseDate && (
            <p className="text-xs text-muted">Рейтинг команд — релиз {ratingReleaseDate}.</p>
          )}
          {listedRows.length === 0 && cancelledRows.length === 0 ? (
            <p className="text-sm text-muted">Пока никто не заявился.</p>
          ) : (
            <>
              {listedRows.length > 0 && (
                <SecretTable rows={listedRows} sort={sort} onSort={onSort} splitLabel="Лист ожидания" />
              )}
              {cancelledRows.length > 0 && (
                <section className="space-y-2">
                  <h2 className="text-lg font-semibold tracking-tight">Аннулированные заявки</h2>
                  <SecretTable rows={cancelledRows} sort={sort} onSort={onSort} showNumber={false} />
                </section>
              )}
            </>
          )}
          {poolContacts && (
            <div className="space-y-2">
              <AdminContactBlock title="Емейлы основного пула">
                {poolContacts.emails.length > 0 ? poolContacts.emails.join(", ") : "—"}
              </AdminContactBlock>
              <AdminContactBlock title="Телеграм основного пула">
                {poolContacts.telegrams.length > 0
                  ? poolContacts.telegrams.map((item, i) => (
                      <span key={`${item.href}-${i}`}>
                        {i > 0 ? ", " : null}
                        <a
                          href={item.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-accent hover:underline"
                        >
                          {item.text}
                        </a>
                      </span>
                    ))
                  : "—"}
              </AdminContactBlock>
            </div>
          )}
        </>
      )}
    </div>
  );
}
