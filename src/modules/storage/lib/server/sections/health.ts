import { sql } from "drizzle-orm";
import type { Db } from "../database";

export type HealthSection = {
  /** `true` si la base répond à une requête triviale. */
  readonly isAvailable: () => boolean;
};

export function healthSection(db: Db): HealthSection {
  return {
    isAvailable: () => {
      try {
        db.get(sql`select 1`);
        return true;
      } catch {
        return false;
      }
    },
  };
}
