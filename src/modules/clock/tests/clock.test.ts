import { expect, test } from "bun:test";
import { fixedClock } from "../index";

test("fixedClock : renvoie toujours le même instant à chaque appel", () => {
  const instant = Temporal.Instant.from("2026-11-24T17:30:00Z");
  const clock = fixedClock(instant);

  const first = clock();
  const second = clock();

  expect(Temporal.Instant.compare(first, instant)).toBe(0);
  expect(Temporal.Instant.compare(second, instant)).toBe(0);
  expect(first.toString()).toBe("2026-11-24T17:30:00Z");
  expect(second.toString()).toBe("2026-11-24T17:30:00Z");
});
