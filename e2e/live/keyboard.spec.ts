import { keyboardJourney } from "../keyboard-journey";
import { test } from "./fixtures";

// E7-1 (#53) against the REAL backend. The AI one needs about six requests to the provider, which may allow few a day.
for (const untilInterview of [true, false]) {
  test(`${untilInterview ? "without AI: up to starting the interview" : "AI: up to reading the report"}, with the keyboard only`, async ({
    page,
    shot,
  }) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    await keyboardJourney(page, { email: `e2e+${id}@example.com`, password: `Pw-${id}-Aa1`, shot, untilInterview });
  });
}
