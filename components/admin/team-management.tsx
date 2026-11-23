"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createManager, toggleUserActive } from "@/actions/admin/users";

type TeamMember = { id: string; name: string; email: string; role: string; isActive: boolean; createdAt: Date };

export function TeamManagement({ users }: { users: TeamMember[] }) {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function addManager(event: React.FormEvent) {
    event.preventDefault();
    setBusy("create");
    setMessage(null);
    try {
      await createManager(form);
      setForm({ name: "", email: "", password: "" });
      setMessage("Менеджер создан.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось создать менеджера");
    } finally { setBusy(null); }
  }

  async function toggle(id: string) {
    setBusy(id);
    setMessage(null);
    try { await toggleUserActive(id); router.refresh(); } catch (error) { setMessage(error instanceof Error ? error.message : "Не удалось изменить статус"); } finally { setBusy(null); }
  }

  return <div className="space-y-6">
    <form onSubmit={addManager} className="grid gap-3 rounded-xl border border-neutral-800 bg-neutral-900/50 p-4 md:grid-cols-4">
      <Input required placeholder="Имя" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="border-neutral-700 bg-neutral-950 text-white" />
      <Input required type="email" placeholder="Email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className="border-neutral-700 bg-neutral-950 text-white" />
      <Input required minLength={12} type="password" placeholder="Пароль (12+ символов)" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} className="border-neutral-700 bg-neutral-950 text-white" />
      <Button type="submit" disabled={busy === "create"}>{busy === "create" ? "Создаём…" : "Добавить менеджера"}</Button>
    </form>
    {message && <p role="status" className="text-sm text-neutral-300">{message}</p>}
    <div className="overflow-x-auto rounded-xl border border-neutral-800"><div className="grid min-w-[620px] grid-cols-[1.3fr_1.5fr_1fr_1fr_auto] gap-3 border-b border-neutral-800 p-4 text-xs uppercase tracking-wide text-neutral-500"><div>Имя</div><div>Email</div><div>Роль</div><div>Статус</div><div /></div>{users.map((user) => <div key={user.id} className="grid min-w-[620px] grid-cols-[1.3fr_1.5fr_1fr_1fr_auto] items-center gap-3 border-b border-neutral-800 p-4 text-sm text-neutral-200 last:border-0"><div>{user.name}</div><div>{user.email}</div><div>{user.role}</div><div className={user.isActive ? "text-emerald-300" : "text-red-300"}>{user.isActive ? "Активен" : "Заблокирован"}</div><Button size="sm" variant="outline" disabled={busy === user.id} onClick={() => toggle(user.id)}>{user.isActive ? "Заблокировать" : "Активировать"}</Button></div>)}</div>
  </div>;
}
