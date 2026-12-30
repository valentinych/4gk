const BASE = "https://api.rating.chgk.info";

export interface ChgkPlayer {
  id: number;
  name: string;
  patronymic: string;
  surname: string;
  gotQuestionsTag: number | null;
}

export interface ChgkTeam {
  id: number;
  name: string;
  town?: { id: number; name: string; country?: { id: number; name: string } };
}

export interface ChgkSeasonEntry {
  idplayer: number;
  idseason: number;
  idteam: number;
  dateAdded: string;
  dateRemoved?: string | null;
}

export interface ChgkTournamentEntry {
  idplayer: number;
  idteam: number;
  idtournament: number;
}

export async function fetchPlayer(id: number): Promise<ChgkPlayer | null> {
  try {
    const res = await fetch(`${BASE}/players/${id}.json`, { cache: "no-store" });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function fetchTeam(id: number): Promise<ChgkTeam | null> {
  try {
    const res = await fetch(`${BASE}/teams/${id}.json`, { cache: "no-store" });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

function isPolishCountry(name: string | null | undefined): boolean {
  const value = name?.trim().toLowerCase();
  return value === "польша" || value === "poland";
}

/** Town name and whether that town's country is Poland. Cached so a page view does not refetch every team. */
export async function fetchTeamTown(id: number): Promise<{ city: string | null; polish: boolean }> {
  try {
    const res = await fetch(`${BASE}/teams/${id}.json`, { next: { revalidate: 3600 } });
    if (!res.ok) return { city: null, polish: false };
    const data = (await res.json()) as ChgkTeam;
    const city = data.town?.name?.trim() || null;
    return { city, polish: isPolishCountry(data.town?.country?.name) };
  } catch {
    return { city: null, polish: false };
  }
}

function ratingReleaseDateLabel(iso: unknown): string | null {
  if (typeof iso !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : null;
}

export type ChgkTeamLatestRating = {
  rating: number;
  /** Release date as DD.MM.YYYY, e.g. "19.11.2026". */
  dateLabel: string | null;
};

/**
 * Current team rating on rating.chgk.info: `rating` of the newest release
 * (the same number the team's rating history lists first). Not on the team payload.
 * A miss is null and does not throw. Cached like the city lookup.
 */
export async function fetchTeamLatestRating(id: number): Promise<ChgkTeamLatestRating | null> {
  try {
    const res = await fetch(`${BASE}/teams/${id}/releases.json?itemsPerPage=1`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const rows = (Array.isArray(data) ? data : (data.items ?? [])) as Array<{
      rating?: unknown;
      release?: { date?: unknown };
    }>;
    const rating = rows[0]?.rating;
    if (typeof rating !== "number" || !Number.isFinite(rating)) return null;
    return { rating, dateLabel: ratingReleaseDateLabel(rows[0]?.release?.date) };
  } catch {
    return null;
  }
}

export async function fetchTeamRating(id: number): Promise<number | null> {
  const latest = await fetchTeamLatestRating(id);
  return latest?.rating ?? null;
}

export async function fetchPlayerSeasons(
  playerId: number,
  seasonId?: number,
): Promise<ChgkSeasonEntry[]> {
  try {
    const qs = seasonId ? `?idseason=${seasonId}` : "?limit=500";
    const res = await fetch(`${BASE}/players/${playerId}/seasons.json${qs}`, { cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : (data.items ?? []);
  } catch {
    return [];
  }
}

export async function fetchPlayerTournaments(playerId: number): Promise<ChgkTournamentEntry[]> {
  try {
    const res = await fetch(`${BASE}/players/${playerId}/tournaments.json`, { cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : (data.items ?? []);
  } catch {
    return [];
  }
}

export interface TeamRosterInfo {
  basePlayers: ChgkPlayer[];
  recentPlayers: ChgkPlayer[];
  /** True when the current rating season has a non-empty base roster (no previous-season fallback). */
  currentSeasonFilled: boolean;
}

/**
 * Fetches team season entries. The rating.chgk.info endpoint paginates at ~30
 * rows regardless of the `limit` parameter, so without a season filter newer
 * seasons may be missing entirely. Pass `seasonId` to request exactly that
 * season and bypass the pagination issue.
 */
export async function fetchTeamSeasons(
  teamId: number,
  seasonId?: number,
): Promise<ChgkSeasonEntry[]> {
  try {
    const qs = seasonId ? `?idseason=${seasonId}` : `?limit=500`;
    const res = await fetch(`${BASE}/teams/${teamId}/seasons.json${qs}`, { cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : (data.items ?? []);
  } catch {
    return [];
  }
}

let currentSeasonIdCache: { id: number; fetchedAt: number } | null = null;

/** Returns the id of the season whose date range contains "now". */
export async function fetchCurrentSeasonId(): Promise<number | null> {
  const now = Date.now();
  if (currentSeasonIdCache && now - currentSeasonIdCache.fetchedAt < 60 * 60 * 1000) {
    return currentSeasonIdCache.id;
  }
  try {
    const res = await fetch(`${BASE}/seasons.json?limit=500`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    const seasons = (Array.isArray(data) ? data : (data.items ?? [])) as {
      id: number;
      dateStart: string;
      dateEnd: string;
    }[];
    const today = new Date();
    const active = seasons.find(
      (s) => new Date(s.dateStart) <= today && today <= new Date(s.dateEnd),
    );
    const id = active?.id ?? Math.max(...seasons.map((s) => s.id));
    if (Number.isFinite(id)) {
      currentSeasonIdCache = { id, fetchedAt: now };
      return id;
    }
    return null;
  } catch {
    return null;
  }
}

async function playerIdsFromSeason(
  teamId: number,
  seasonId?: number,
): Promise<Set<number>> {
  const entries = await fetchTeamSeasons(teamId, seasonId);
  const ids = new Set<number>();
  for (const e of entries) {
    if (!seasonId || e.idseason === seasonId) ids.add(e.idplayer);
  }
  return ids;
}

/**
 * Returns IDs of players in a team's current-season base roster.
 * If the current season has no entries yet (common early in a season),
 * falls back to the previous season — unless a specific `seasonId` is passed.
 */
export async function fetchTeamBasePlayerIds(
  teamId: number,
  seasonId?: number,
): Promise<Set<number>> {
  const resolvedSeason = seasonId ?? (await fetchCurrentSeasonId()) ?? undefined;
  const ids = await playerIdsFromSeason(teamId, resolvedSeason);
  if (ids.size === 0 && seasonId === undefined && resolvedSeason) {
    return playerIdsFromSeason(teamId, resolvedSeason - 1);
  }
  return ids;
}

/** Current rating season base IDs only — no previous-season fallback. */
export async function fetchCurrentSeasonBasePlayerIds(teamId: number): Promise<Set<number>> {
  const seasonId = await fetchCurrentSeasonId();
  if (!seasonId) return new Set();
  return fetchTeamBasePlayerIds(teamId, seasonId);
}

/**
 * Returns base roster players (current season, or previous if current is empty).
 * `recentPlayers` is kept in the return shape for API compatibility but is always empty.
 * `currentSeasonFilled` is true only when the current season itself has entries.
 */
export async function fetchTeamRosterInfo(
  teamId: number,
  seasonId?: number,
): Promise<TeamRosterInfo> {
  const resolvedSeason = seasonId ?? (await fetchCurrentSeasonId()) ?? undefined;
  const currentIds = await playerIdsFromSeason(teamId, resolvedSeason);
  const currentSeasonFilled = currentIds.size > 0;
  const basePlayerIds =
    currentSeasonFilled || seasonId !== undefined || !resolvedSeason
      ? currentIds
      : await playerIdsFromSeason(teamId, resolvedSeason - 1);
  if (!basePlayerIds.size) return { basePlayers: [], recentPlayers: [], currentSeasonFilled };

  const baseIds = [...basePlayerIds].slice(0, 25);
  const playerResults = await Promise.all(baseIds.map((id) => fetchPlayer(id)));
  const playerMap = new Map<number, ChgkPlayer>();
  for (const p of playerResults) {
    if (p) playerMap.set(p.id, p);
  }

  return {
    basePlayers: baseIds.map((id) => playerMap.get(id)).filter((p): p is ChgkPlayer => !!p),
    recentPlayers: [],
    currentSeasonFilled,
  };
}

/** Finds the player's most recent base team from their season history. */
export async function fetchPlayerCurrentTeam(
  playerId: number,
): Promise<{ teamId: number; teamName: string; city?: string | null; currentSeasonId: number } | null> {
  const seasons = await fetchPlayerSeasons(playerId);
  if (!seasons.length) return null;
  const sorted = [...seasons].sort((a, b) => b.idseason - a.idseason);
  const team = await fetchTeam(sorted[0].idteam);
  if (!team) return null;
  return {
    teamId: team.id,
    teamName: team.name,
    city: team.town?.name,
    currentSeasonId: sorted[0].idseason,
  };
}

/**
 * Team the player is on in the rating season that contains today.
 * Past seasons are ignored. A row with `dateRemoved` is not a current team.
 * If several teams are still active, the latest `dateAdded` wins.
 */
export async function fetchPlayerCurrentSeasonTeam(
  playerId: number,
): Promise<{ teamId: number; teamName: string; currentSeasonId: number } | null> {
  const seasonId = await fetchCurrentSeasonId();
  if (!seasonId) return null;
  const entries = await fetchPlayerSeasons(playerId, seasonId);
  const active = entries.filter(
    (e) => e.idseason === seasonId && e.dateRemoved == null && typeof e.idteam === "number",
  );
  if (!active.length) return null;
  active.sort((a, b) => (b.dateAdded ?? "").localeCompare(a.dateAdded ?? ""));
  const team = await fetchTeam(active[0].idteam);
  if (!team) return null;
  return { teamId: team.id, teamName: team.name, currentSeasonId: seasonId };
}
