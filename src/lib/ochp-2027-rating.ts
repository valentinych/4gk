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
