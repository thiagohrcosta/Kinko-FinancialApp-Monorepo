import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { usePathname } from "next/navigation";
import { expect, test, vi } from "vitest";
import { DashboardNav, DashboardNavCompact, NavFallback } from "./nav";
import { NoticeProvider, useNotice } from "./notice";
import { ActionForm } from "./staff-forms";
import { Panel } from "./staff-ui";

const links = () => screen.getAllByRole("link").map((l) => l.textContent);

test("each role sees its own section", () => {
  vi.mocked(usePathname).mockReturnValue("/dashboard/portfolio");
  const { rerender } = render(<DashboardNav role="account_manager" />);
  expect(links().slice(0, 3)).toEqual(["My portfolio", "My clients", "Collections"]);
  expect(screen.getByRole("link", { current: "page" }).textContent).toBe("My portfolio");
  rerender(<DashboardNav role="general_manager" isBusiness />);
  expect(links()).toEqual(expect.arrayContaining(["Bank overview", "Credit requests", "API & webhooks"]));
  rerender(<DashboardNav role="admin" />);
  expect(links()[0]).toBe("Credit requests");
  rerender(<DashboardNav />);
  expect(links()[0]).toBe("Dashboard");
});

test("the small screen has the same links", () => {
  vi.mocked(usePathname).mockReturnValue("/dashboard/loans/l1");
  const { rerender } = render(<DashboardNavCompact />);
  expect(screen.getByRole("link", { current: "page" }).textContent).toBe("Loans");
  rerender(<DashboardNavCompact role="admin" isBusiness />);
  expect(links()).toEqual(expect.arrayContaining(["Credit requests", "Charges"]));
  rerender(<NavFallback compact />);
  expect(screen.queryByRole("link", { current: "page" })).toBeNull();
  rerender(<NavFallback />);
  expect(links()).toContain("Loans");
});

function Say() {
  const notice = useNotice();
  return <button onClick={() => notice("Paid.")}>Pay</button>;
}

test("a notice belongs to the page where it happened", async () => {
  vi.mocked(usePathname).mockReturnValue("/dashboard/loans");
  const { rerender } = render(<NoticeProvider><Say /></NoticeProvider>);
  await userEvent.click(screen.getByText("Pay"));
  expect(screen.getByRole("status").textContent).toContain("Paid.");
  rerender(<NoticeProvider><p>The form is gone</p></NoticeProvider>);
  expect(screen.getByRole("status").textContent).toContain("Paid.");
  vi.mocked(usePathname).mockReturnValue("/dashboard");
  rerender(<NoticeProvider><p>Another page</p></NoticeProvider>);
  expect(screen.getByRole("status").textContent).toBe("");
  vi.mocked(usePathname).mockReturnValue("/dashboard/loans");
  rerender(<NoticeProvider><p>Back again</p></NoticeProvider>);
  expect(screen.getByRole("status").textContent).toBe("");
});

test("outside the dashboard a notice is ignored, and a double click sends once", async () => {
  let finish = () => {};
  const action = vi.fn(() => new Promise<{ status: "done"; message: string }>((done) => (finish = () => done({ status: "done", message: "ok" }))));
  render(<Panel><ActionForm action={action} button="Save" /></Panel>);
  await userEvent.dblClick(screen.getByRole("button", { name: "Save" }));
  expect(screen.getByRole("button", { name: "Saving…" })).toHaveProperty("disabled", true);
  finish();
  expect(await screen.findByRole("button", { name: "Save" })).toBeTruthy();
  expect(action).toHaveBeenCalledTimes(1);
});
