import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ShareDevice } from "./ShareDevice";
import { listSharedEmails, changeSharedAccess } from "@/lib/device/cloud";
vi.mock("@/lib/device/cloud", () => ({ listSharedEmails: vi.fn(), changeSharedAccess: vi.fn() }));
vi.mock("@/components/oyster/AppShell", () => ({ Card: ({ children }: { children: React.ReactNode }) => <section>{children}</section> }));
afterEach(cleanup);
it("shows persisted accounts on entry and reads granted accounts again on reopening Settings", async () => {
  const saved = new Set(["existing@example.test"]);
  vi.mocked(listSharedEmails).mockImplementation(async () => [...saved]);
  vi.mocked(changeSharedAccess).mockImplementation(async (_id, email, action) => {
    if (action === "grant") saved.add(email);
    else saved.delete(email);
  });
  const open = () => render(<QueryClientProvider client={new QueryClient()}><ShareDevice deviceId="unit" /></QueryClientProvider>);
  const view = open();
  await screen.findByText("existing@example.test");
  fireEvent.change(screen.getByLabelText("Email to share with"), {target: {value: "Operator@example.test"}});
  fireEvent.click(screen.getByRole("button", {name: "Grant access"}));
  await screen.findByText("operator@example.test");
  view.unmount();
  open();
  await screen.findByText("operator@example.test");
  expect(listSharedEmails).toHaveBeenCalledWith("unit");
});
