import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Vite의 .env 파일 탐색과 워커가 상속하는 앱 설정은 별도로 차단한다.
  envDir: false,
  resolve: {
    alias: {
      // Test-only: Next.js resolves this marker at build time; plain Node would throw on import.
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
      SUPABASE_SECRET_KEY: "",
      BOOKING_APP_ORIGIN: "",
      BOOKING_TRUSTED_IP_HEADER: "",
      VAPID_PUBLIC_KEY: "",
      VAPID_PRIVATE_KEY: "",
      VAPID_SUBJECT: "",
      NOTIFICATION_WORKER_KEY: "",
    },
    include: ["tests/unit/**/*.test.ts"],
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
  },
});
