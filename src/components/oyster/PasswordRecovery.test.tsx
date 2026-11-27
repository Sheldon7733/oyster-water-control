import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PasswordRecovery } from "./PasswordRecovery";

const mock = vi.hoisted(() => ({
  subscribe: vi.fn(), request: vi.fn(), getSession: vi.fn(), update: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {
  onAuthStateChange: mock.subscribe, resetPasswordForEmail: mock.request,
  getSession: mock.getSession, updateUser: mock.update,
} } }));
afterEach(cleanup);

it("requests a link for the entered email and keeps the password form locked", async () => {
  mock.request.mockResolvedValue({ error: null });
  render(<PasswordRecovery initialEmail="operator@example.test" />);
  fireEvent.click(screen.getByText("Email me a password reset link"));
  await waitFor(() => expect(mock.request).toHaveBeenCalledWith("operator@example.test", {
    redirectTo: window.location.origin + "/auth?mode=recovery",
  }));
  expect(screen.queryByLabelText("New password")).toBeNull();
  expect(mock.update).not.toHaveBeenCalled();
});

it("accepts a recovery link and updates only the matching session", async () => {
  const emit = mock.subscribe.mock.calls[0]?.[0];
  const session = { user: { id: "owner", email: "owner@example.test" }, access_token: "session-a" };
  mock.getSession.mockResolvedValue({ data: { session } });
  mock.update.mockResolvedValue({ error: null });
  render(<PasswordRecovery />);
  act(() => emit("SIGNED_IN", session));
  expect(screen.queryByLabelText("New password")).toBeNull();
  act(() => emit("PASSWORD_RECOVERY", session));
  fireEvent.change(screen.getByLabelText("New password"), { target: { value: "test-only-password" } });
  fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "test-only-password" } });
  fireEvent.click(screen.getByText("Save new password"));
  await screen.findByText("Password updated for owner@example.test.");
  expect(mock.update).toHaveBeenCalledTimes(1);
});
