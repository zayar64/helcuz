"use client";

import { useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { change } from "../app/actions";
import type { Entry } from "../app/api";

function Submit({ children }: { children: ReactNode }) {
    const { pending } = useFormStatus();
    return (
        <button disabled={pending} className="primary">
            {pending ? "Saving…" : children}
        </button>
    );
}

const initials = (name: string) =>
    name
        .split(" ")
        .map(part => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();

export function GroupBuilder({
    event,
    entries,
    groupCount,
    elimination,
    editable
}: {
    event: number;
    entries: Entry[];
    groupCount: number;
    elimination: number;
    editable: boolean;
}) {
    const groups = Array.from(
        { length: Math.max(1, groupCount) },
        (_, i) => i + 1
    );
    const [slots, setSlots] = useState<Record<number, number[]>>(() => {
        const initial: Record<number, number[]> = {};
        for (const g of groups) initial[g] = [];
        for (const entry of entries)
            if (entry.group && initial[entry.group])
                initial[entry.group].push(entry.id);
        return initial;
    });
    const placed = new Set<number>(Object.values(slots).flat());
    const name = new Map(entries.map(entry => [entry.id, entry.name]));
    const unassigned = entries.filter(entry => !placed.has(entry.id));

    const assign = (id: number, group: number) =>
        setSlots(current => {
            const next: Record<number, number[]> = {};
            for (const g of groups)
                next[g] = (current[g] ?? []).filter(value => value !== id);
            next[group] = [...next[group], id];
            return next;
        });

    const remove = (id: number) =>
        setSlots(current => {
            const next: Record<number, number[]> = {};
            for (const g of groups)
                next[g] = (current[g] ?? []).filter(value => value !== id);
            return next;
        });

    const clear = () =>
        setSlots(() => {
            const next: Record<number, number[]> = {};
            for (const g of groups) next[g] = [];
            return next;
        });

    // Round-robin the leftovers so groups start out even.
    const fill = () =>
        setSlots(current => {
            const next: Record<number, number[]> = {};
            for (const g of groups) next[g] = [...(current[g] ?? [])];

            const shuffled = [...unassigned].sort(() => Math.random() - 0.5);

            for (const entry of shuffled) {
                const target = groups.reduce<number>(
                    (best, g) =>
                        next[g].length < next[best].length ? g : best,
                    groups[0]
                );
                next[target] = [...next[target], entry.id];
            }
            return next;
        });

    return (
        <form action={change} className="grid gap-5 p-5">
            <input type="hidden" name="event" value={event} />
            <input type="hidden" name="op" value="groups" />
            <input
                type="hidden"
                name="assignments"
                value={JSON.stringify(
                    Object.fromEntries(groups.map(g => [g, slots[g] ?? []]))
                )}
            />
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="max-w-xl">
                    <p className="kicker">Draw</p>
                    <h3 className="mt-1 text-xl font-bold">
                        Assign teams to groups
                    </h3>
                    <p className="muted mt-1 text-sm">
                        Place each registered team in a group. Unplaced teams
                        are distributed into the smallest group when you start
                        the group stage. {elimination} team
                        {elimination === 1 ? "" : "s"} per group are knocked
                        out.
                    </p>
                </div>
                {editable && (
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            className="secondary"
                            onClick={fill}
                            disabled={!unassigned.length}
                        >
                            Distribute unplaced
                        </button>
                        <button type="button" onClick={clear}>
                            Clear all
                        </button>
                    </div>
                )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {groups.map(g => {
                    const teams = slots[g] ?? [];
                    return (
                        <section
                            key={g}
                            className="rounded-xl border border-white/10 p-3"
                        >
                            <div className="flex items-center justify-between">
                                <p className="kicker">Group {g}</p>
                                <span className="muted text-xs">
                                    {teams.length} teams
                                </span>
                            </div>
                            <ul className="mt-2 grid gap-1">
                                {teams.map(id => (
                                    <li
                                        key={id}
                                        className="flex items-center gap-2 rounded bg-white/5 px-2 py-1 text-sm"
                                    >
                                        <span className="crest badge">
                                            {initials(name.get(id) || "")}
                                        </span>
                                        <span className="min-w-0 flex-1 break-words">
                                            {name.get(id)}
                                        </span>
                                        {editable && (
                                            <button
                                                type="button"
                                                className="muted"
                                                aria-label={
                                                    "Remove " +
                                                    name.get(id) +
                                                    " from group " +
                                                    g
                                                }
                                                onClick={() => remove(id)}
                                            >
                                                ✕
                                            </button>
                                        )}
                                    </li>
                                ))}
                                {!teams.length && (
                                    <li className="muted text-sm">Empty</li>
                                )}
                            </ul>
                        </section>
                    );
                })}
            </div>
            {!!entries.length && (
                <section className="rounded-xl border border-white/10 p-3">
                    <div className="flex items-center justify-between">
                        <p className="kicker">Unplaced</p>
                        <span className="muted text-xs">
                            {unassigned.length} teams
                        </span>
                    </div>
                    <ul className="mt-2 grid gap-2">
                        {unassigned.map(entry => (
                            <li
                                key={entry.id}
                                className="flex flex-wrap items-center gap-2 text-sm"
                            >
                                <span className="inline-flex h-6 w-6 place-items-center rounded bg-white/10 text-[10px]">
                                    {initials(entry.name)}
                                </span>
                                <span className="min-w-44 flex-1 break-words">
                                    {entry.name}
                                </span>
                                {editable &&
                                    groups.map(g => (
                                        <button
                                            key={g}
                                            type="button"
                                            className="secondary"
                                            aria-label={
                                                "Put " +
                                                entry.name +
                                                " in group " +
                                                g
                                            }
                                            onClick={() => assign(entry.id, g)}
                                        >
                                            → G{g}
                                        </button>
                                    ))}
                            </li>
                        ))}
                        {!unassigned.length && (
                            <li className="muted text-sm">
                                Every registered team is placed.
                            </li>
                        )}
                    </ul>
                </section>
            )}
            {!entries.length && (
                <p className="muted">
                    Register teams on the Teams tab before drawing groups.
                </p>
            )}
            {editable ? (
                <div className="flex flex-wrap items-center gap-3">
                    <Submit>Save group draw</Submit>
                    <span className="muted text-sm">
                        {placed.size} of {entries.length} teams placed
                    </span>
                </div>
            ) : (
                <p className="muted">
                    The draw locks once the group stage starts.
                </p>
            )}
        </form>
    );
}
