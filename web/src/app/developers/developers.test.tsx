import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { renderPage } from "../../../test/render";

test("documents the errors an integration can get, a blocked login included", async () => {
  vi.stubEnv("KINKO_PUBLIC_API_URL", undefined);
  const { default: DevelopersPage } = await import("./page");
  await renderPage(<DevelopersPage />);
  expect(screen.getByText("access_blocked").closest("tr")?.textContent).toMatch(/403.*blocked the login/);
  vi.unstubAllEnvs();
});

test("the examples use the public address of the API", async () => {
  vi.resetModules();
  vi.stubEnv("KINKO_PUBLIC_API_URL", "https://api.kinko.test/");
  const { default: DevelopersPage } = await import("./page");
  const { container } = await renderPage(<DevelopersPage />);
  expect(container.textContent).toContain("https://api.kinko.test/api/v1");
  expect(container.textContent).not.toContain("http://localhost:3000");
  vi.unstubAllEnvs();
});
