import snapshot from "./ochp-2027-rating.json";

/** Official rating.chgk.info release frozen for ОЧП 2027 quotas. */
export const OCHP_2027_RATING_RELEASE_LABEL = snapshot.dateLabel;

export type Ochp2027FrozenTeam = {
  id: number;
  name: string;
  city: string;
  rating: number | null;
  place: number | null;
  polish: boolean;
};

const byId = new Map<number, Ochp2027FrozenTeam>(
  snapshot.teams.map((team) => [team.id, team]),
);

export function ochp2027FrozenTeam(id: number): Ochp2027FrozenTeam | undefined {
  return byId.get(id);
}

/** Manually entered technical ratings, keyed by exact OCHP 2027 list name. Display only. */
export const OCHP_2027_MANUAL_RATINGS: Readonly<Record<string, number>> = {
  "На всякий случай": 13511,
  "Паюсная икра висконсинского осетра": 12601,
  "Рыцари, говорящие нони": 12423,
  "Идите к черту": 10513,
  "Византийский консенСУС": 10619,
  "Ну, хотя бы начните": 6489,
  "Летучий Голландец": 13389,
  "Щодеколишні": 7757,
};

type RatedTeam = {
  name: string;
  rating: number | null;
  ratingFallback: boolean;
  ratingFallbackDate: string | null;
};

function nameCounts(teams: readonly { name: string }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const team of teams) {
    counts.set(team.name, (counts.get(team.name) ?? 0) + 1);
  }
  return counts;
}

/** Replace displayed rating with a unique-name manual technical rating. Leaves duplicates unchanged. */
export function applyOchp2027ManualRating<T extends RatedTeam>(team: T, counts: Map<string, number>): T {
  const rating = OCHP_2027_MANUAL_RATINGS[team.name];
  if (rating == null) return team;
  if ((counts.get(team.name) ?? 0) !== 1) return team;
  return {
    ...team,
    rating,
    ratingFallback: true,
    ratingFallbackDate: null,
  };
}

export function applyOchp2027ManualRatings<T extends RatedTeam>(teams: T[]): T[] {
  const counts = nameCounts(teams);
  return teams.map((team) => applyOchp2027ManualRating(team, counts));
}
