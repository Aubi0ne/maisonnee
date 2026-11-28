import { expect, test } from "bun:test";
import { isIos } from "../index";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPAD_DESKTOP_MODE =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const MAC_SAFARI = IPAD_DESKTOP_MODE;
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";

test("un iPhone est reconnu comme iOS", () => {
  expect(isIos({ userAgent: IPHONE_SAFARI, maxTouchPoints: 5 })).toBe(true);
});

test("un iPad en mode « site de bureau » (user-agent Mac tactile) est reconnu comme iOS", () => {
  expect(isIos({ userAgent: IPAD_DESKTOP_MODE, maxTouchPoints: 5 })).toBe(true);
});

test("un Mac sans écran tactile et un Android ne sont pas iOS", () => {
  expect(isIos({ userAgent: MAC_SAFARI, maxTouchPoints: 0 })).toBe(false);
  expect(isIos({ userAgent: ANDROID_CHROME, maxTouchPoints: 5 })).toBe(false);
});
