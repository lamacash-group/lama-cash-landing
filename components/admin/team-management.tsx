"use client";

import {useState} from "react";
import {useRouter} from "next/navigation";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {createManager, toggleUserActive} from "@/actions/admin/users";

type TeamMember = {
    id: string;
    name: string;
    email: string;
    role: string;
    isActive: boolean;
    createdAt: Date;
};

export function TeamManagement({
                                   users,
                                   currentUserId,
                               }: {
    users: TeamMember[];
    currentUserId?: string;
}) {
    const router = useRouter();
    const [form, setForm] = useState({name: "", email: "", password: ""});
    const [message, setMessage] = useState<string | null>(null);
    const [isError, setIsError] = useState(false);
    const [busy, setBusy] = useState<string | null>(null);

    async function addManager(event: React.FormEvent) {
        event.preventDefault();
        setBusy("create");
        setMessage(null);
        setIsError(false);

        try {
            const result = await createManager(form);
            if (!result.ok) {
                if (result.error === "UNAUTHORIZED" || result.error === "FORBIDDEN") {
                    setMessage("Сессия завершена. Перенаправляем на вход...");
                    setIsError(true);
                    window.location.assign("/admin/login?reason=session_expired");
                    return;
                }
                setMessage(result.error);
                setIsError(true);
                return;
            }

            setForm({name: "", email: "", password: ""});
            setMessage("Менеджер успешно создан.");
            setIsError(false);
            router.refresh();
        } catch {
            setMessage("Не удалось связаться с сервером. Попробуйте позже.");
            setIsError(true);
        } finally {
            setBusy(null);
        }
    }

    async function toggle(id: string) {
        setBusy(id);
        setMessage(null);
        setIsError(false);

        try {
            const result = await toggleUserActive(id);
            if (!result.ok) {
                if (result.error === "UNAUTHORIZED" || result.error === "FORBIDDEN") {
                    setMessage("Сессия завершена. Перенаправляем на вход...");
                    setIsError(true);
                    window.location.assign("/admin/login?reason=session_expired");
                    return;
                }
                setMessage(result.error);
                setIsError(true);
                return;
            }

            setMessage(result.isActive ? "Сотрудник активирован." : "Сотрудник заблокирован.");
            setIsError(false);
            router.refresh();
        } catch {
            setMessage("Не удалось связаться с сервером. Попробуйте позже.");
            setIsError(true);
        } finally {
            setBusy(null);
        }
    }

    return (
        <div className="space-y-6">
            <form
                onSubmit={addManager}
                className="grid gap-3 rounded-xl border border-neutral-800 bg-neutral-900/50 p-4 md:grid-cols-4"
            >
                <Input
                    required
                    placeholder="Имя"
                    value={form.name}
                    onChange={(event) => setForm({...form, name: event.target.value})}
                    className="border-neutral-700 bg-neutral-950 text-white"
                />
                <Input
                    required
                    type="email"
                    placeholder="Email"
                    value={form.email}
                    onChange={(event) => setForm({...form, email: event.target.value})}
                    className="border-neutral-700 bg-neutral-950 text-white"
                />
                <Input
                    required
                    minLength={12}
                    type="password"
                    placeholder="Пароль (12+ символов)"
                    value={form.password}
                    onChange={(event) => setForm({...form, password: event.target.value})}
                    className="border-neutral-700 bg-neutral-950 text-white"
                />
                <Button type="submit" disabled={busy === "create"}>
                    {busy === "create" ? "Создаём…" : "Добавить менеджера"}
                </Button>
            </form>

            {message && (
                <p
                    role="status"
                    className={`text-sm ${isError ? "text-red-400 font-medium" : "text-emerald-400"}`}
                >
                    {message}
                </p>
            )}

            <div className="overflow-x-auto rounded-xl border border-neutral-800">
                <div
                    className="grid min-w-[620px] grid-cols-[1.3fr_1.5fr_1fr_1fr_auto] gap-3 border-b border-neutral-800 p-4 text-xs uppercase tracking-wide text-neutral-500">
                    <div>Имя</div>
                    <div>Email</div>
                    <div>Роль</div>
                    <div>Статус</div>
                    <div/>
                </div>
                {users.map((user) => {
                    const isCurrentUser = user.id === currentUserId;

                    return (
                        <div
                            key={user.id}
                            className="grid min-w-[620px] grid-cols-[1.3fr_1.5fr_1fr_1fr_auto] items-center gap-3 border-b border-neutral-800 p-4 text-sm text-neutral-200 last:border-0"
                        >
                            <div className="flex items-center gap-2">
                                <span>{user.name}</span>
                                {isCurrentUser && (
                                    <span
                                        className="rounded-full bg-neutral-800 px-2 py-0.5 text-[10px] text-neutral-400 border border-neutral-700">
                    Вы
                  </span>
                                )}
                            </div>
                            <div>{user.email}</div>
                            <div>{user.role}</div>
                            <div className={user.isActive ? "text-emerald-300" : "text-red-300"}>
                                {user.isActive ? "Активен" : "Заблокирован"}
                            </div>
                            <div>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={isCurrentUser || busy === user.id}
                                    onClick={() => toggle(user.id)}
                                    title={isCurrentUser ? "Нельзя заблокировать себя" : undefined}
                                >
                                    {user.isActive ? "Заблокировать" : "Активировать"}
                                </Button>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
