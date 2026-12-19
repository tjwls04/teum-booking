import { expect, it, vi } from "vitest";
import { workerTestDb } from "../../scripts/local-test-db.mjs";

const runId = "01234567";
const target = {
  runId,
  project: `teum-find-${"a".repeat(24)}`,
  id: "b".repeat(64),
  port: 54332,
  api: "http://127.0.0.1:55321",
  mail: "http://127.0.0.1:55324",
};
it.each([
  null,
  { ...target, runId: "00000000" },
  { ...target, id: "x" },
  { ...target, port: 80 },
  { ...target, project: "foreign" },
  { ...target, api: "https://example.invalid" },
])("워커 격리 정보 불일치 시 Docker 접근 전 거절 #%#", (value) => {
  vi.stubEnv("E2E_DB_TARGET", JSON.stringify(value));
  vi.stubEnv("E2E_API_URL", target.api);
  vi.stubEnv("E2E_MAIL_URL", target.mail);
  expect(() => workerTestDb(runId)).toThrow();
});
