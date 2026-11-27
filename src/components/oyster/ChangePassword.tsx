import { PasswordRecovery } from "./PasswordRecovery";

export function ChangePassword({ email }: { email: string }) {
  return <details className="mt-4">
    <summary className="cursor-pointer text-sm font-semibold text-primary">Change password</summary>
    <div className="mt-3"><PasswordRecovery key={email} accountEmail={email} /></div>
  </details>;
}
