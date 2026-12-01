import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/oyster/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listSharedEmails, changeSharedAccess } from "@/lib/device/cloud";

export function ShareDevice({ deviceId }: { deviceId: string }) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const client = useQueryClient();
  const key = ["oyster-shared-accounts", deviceId];
  const accounts = useQuery({ queryKey: key, queryFn: () => listSharedEmails(deviceId) });
  const change = useMutation({
    mutationFn: ({ address, action }: { address: string; action: "grant" | "revoke" }) =>
      changeSharedAccess(deviceId, address, action),
    onMutate: async () => { setMessage(""); await client.cancelQueries({ queryKey: key }); },
    onSuccess: async (_, { address, action }) => {
      client.setQueryData<string[]>(key, previous => {
        if (!previous) return previous;
        return action === "grant" ? [...new Set([...previous, address])].sort() : previous.filter(e => e !== address);
      });
      if (action === "grant") setEmail("");
      setMessage(action === "grant" ? "Automatic control access granted." : "Access revoked.");
      await client.invalidateQueries({ queryKey: key });
    },
    onError: error => setMessage(error.message),
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    change.mutate({ address: email.trim().toLowerCase(), action: "grant" });
  }

  return <Card className="mt-4">
    <h2 className="font-bold text-primary">Share device access</h2>
    <p className="mt-1 text-sm text-muted-foreground">Shared accounts can start, stop and clean this unit. Only the owner can manage access or use Service Mode.</p>
    <form className="mt-3 space-y-2" onSubmit={submit}>
      <Input type="email" aria-label="Email to share with" required value={email} onChange={e => setEmail(e.target.value)} placeholder="Email address" />
      <Button type="submit" className="w-full" disabled={change.isPending}>Grant access</Button>
    </form>
    <h3 className="mt-4 text-sm font-semibold">Shared accounts</h3>
    {accounts.isPending && <p className="text-sm">Loading accounts…</p>}
    {accounts.isError && <p role="alert" className="text-sm">Could not refresh shared accounts. <button onClick={() => void accounts.refetch()}>Retry</button></p>}
    {accounts.isSuccess && accounts.data.length === 0 && <p className="text-sm text-muted-foreground">No accounts have access yet.</p>}
    {accounts.data?.map(address => <div className="flex items-center justify-between gap-2 border-t py-2" key={address}><span className="break-all text-sm">{address}</span><Button variant="outline" size="sm" disabled={change.isPending} onClick={() => change.mutate({ action: "revoke", address })}>Revoke</Button></div>)}
    {message && <p role="status" className="mt-2 text-sm text-muted-foreground">{message}</p>}
  </Card>;
}
