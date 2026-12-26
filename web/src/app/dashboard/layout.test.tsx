import { screen } from "@testing-library/react";
import { cookies } from "next/headers";
import { expect, test, vi } from "vitest";
import { renderPage } from "../../../test/render";
import DashboardLayout from "./layout";

vi.mock("./_components/card-authorization", () => ({ CardAuthorizationPrompt: () => null }));

const open = async (user?: object) => {
  if (user) (await cookies()).set("kinko_user", JSON.stringify(user));
  await renderPage(DashboardLayout({ children: <p>The page</p> } as never));
  expect(screen.getByText("The page")).toBeTruthy();
};

test("shows who is signed in, their role and their menu", async () => {
  await open({ id: 1, email: "ana@kinko.test", fullName: "Ana Maria Whitman", role: "account_manager" });
  expect(screen.getByText("AW")).toBeTruthy();
  expect(screen.getByText("ana@kinko.test")).toBeTruthy();
  expect(screen.getAllByText("Account manager").length).toBeGreaterThan(0);
  expect(screen.getAllByRole("link", { name: "My portfolio" }).length).toBeGreaterThan(0);
  expect(screen.queryByRole("link", { name: "Bank overview" })).toBeNull();
});

test("a store sees its own area", async () => {
  await open({ id: 2, email: "shop@kinko.test", fullName: "Shop", userType: "business", role: "customer" });
  expect(screen.getByText("S")).toBeTruthy();
  expect(screen.getByText("business account")).toBeTruthy();
  expect(screen.getAllByRole("link", { name: "Charges" }).length).toBeGreaterThan(0);
});

test("a session without a readable user still opens as a customer", async () => {
  await open();
  expect(screen.getByText("K")).toBeTruthy();
  expect(screen.getByText("individual account")).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Charges" })).toBeNull();
});
