import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path("./src"), "server-only": path("./test/empty.ts") } },
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.tsx"],
    include: ["src/**/*.test.{ts,tsx}"],
    env: { TZ: "America/New_York" }, // every date on screen is UTC, whatever the machine says
    coverage: {
      provider: "v8",
      // Every area listed here is fully tested. Add an area when you work on it; never remove one.
      include: [
        "src/lib/{api,credit-text,decision,form-state,format,keep-fields,loans,payment-code,payment-errors,redirects,session,staff,staff-text}.ts",
        "src/app/dashboard/{loans,management,portfolio}/**",
        "src/app/dashboard/{layout,statement/page}.tsx",
        "src/app/dashboard/admin/applications/*/page.tsx",
        "src/app/developers/page.tsx",
        "src/app/dashboard/_components/{client-list,loan-fields,nav,notice,staff-forms,staff-ui}.tsx",
        "src/app/(auth)/login/{actions.ts,expired-notice.tsx}",
        "src/app/auth/logout/route.ts",
      ],
      thresholds: { lines: 100, functions: 100, statements: 100, branches: 100 },
    },
  },
});
