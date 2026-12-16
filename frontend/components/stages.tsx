"use client";

import { useState } from "react";
import { stage } from "../app/actions";
import type { Stage } from "../app/api";
import { Editor } from "./editor";

const label = (s: Stage) =>
    s.format === "round_robin"
        ? "Round robin"
        : s.format === "group"
          ? "Groups"
          : s.format === "double_elim"
            ? "Double elimination"
            : "Single elimination";

export function Stages({
    slug,
    stages,
    editable
}: {
    slug: string;
    stages: Stage[];
    editable: boolean;
}) {
    const [open, setOpen] = useState<Stage | "new" | null>(null);
    return (
        <section className="py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="muted max-w-[52ch]">
                    Stages run in order. An elimination stage can close the
                    event, or follow a group stage that promotes teams into it.
                </p>
                {editable && (
                    <button className="primary" onClick={() => setOpen("new")}>
                        ＋ Add stage
                    </button>
                )}
            </div>
            {!stages.length && (
                <p className="mt-4 rounded-xl border border-dashed border-white/15 p-6 text-center text-sm text-slate-300">
                    No stages yet. A group stage plus a single-elimination
                    playoff is the usual setup.
                </p>
            )}
            {stages.map(s => (
                <article
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 py-4"
                >
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                        <h3 className="font-bold">
                            <span className="mr-2 text-lime-300">
                                {s.order}
                            </span>
                            {s.name}
                        </h3>
                        <p className="muted text-sm">
                            {label(s)} · BO{s.best_of}
                            {s.format === "group" &&
                                ` · ${s.group_count} groups`}
                            {!!s.groups.length &&
                                ` · ${s.groups.length} drawn`}
                            {!!s.advancement_rules.length &&
                                ` · ${s.advancement_rules.length} rules`}
                        </p>
                    </div>
                    {editable && (
                        <div className="flex gap-2">
                            <button
                                className="secondary"
                                onClick={() => setOpen(s)}
                            >
                                Edit
                            </button>
                            <form
                                action={stage}
                                onSubmit={ev => {
                                    if (
                                        !confirm(
                                            `Delete ${s.name} with its groups, matches and rules?`
                                        )
                                    )
                                        ev.preventDefault();
                                }}
                            >
                                <input
                                    type="hidden"
                                    name="event"
                                    value={slug}
                                />
                                <input type="hidden" name="op" value="delete" />
                                <input type="hidden" name="id" value={s.id} />
                                <button className="secondary text-rose-300">
                                    Delete
                                </button>
                            </form>
                        </div>
                    )}
                </article>
            ))}
            {open && (
                <Sheet
                    key={open === "new" ? "new" : open.id}
                    slug={slug}
                    stage={open === "new" ? null : open}
                    next={stages.length + 1}
                    close={() => setOpen(null)}
                />
            )}
        </section>
    );
}

function Sheet({
    slug,
    stage: current,
    next,
    close
}: {
    slug: string;
    stage: Stage | null;
    next: number;
    close: () => void;
}) {
    return (
        <Editor
            title={current ? "Edit stage" : "Add stage"}
            label={current ? "Save stage" : "Add stage"}
            close={close}
            action={stage}
        >
            <input type="hidden" name="event" value={slug} />
            <input type="hidden" name="op" value={current ? "update" : "create"} />
            {current && <input type="hidden" name="id" value={current.id} />}
            <label>
                Name
                <input
                    required
                    name="name"
                    maxLength={80}
                    pattern=".*\S.*"
                    defaultValue={current?.name ?? ""}
                    placeholder="Group stage"
                />
            </label>
            <label>
                Format
                <select name="format" defaultValue={current?.format ?? "group"}>
                    <option value="group">Groups</option>
                    <option value="round_robin">Round robin</option>
                    <option value="single_elim">Single elimination</option>
                    <option value="double_elim">Double elimination</option>
                </select>
            </label>
            <div className="grid grid-cols-3 gap-3">
                <label>
                    Order
                    <input
                        type="number"
                        name="order"
                        min={1}
                        max={20}
                        defaultValue={current?.order ?? next}
                    />
                </label>
                <label>
                    Best of
                    <select
                        name="best"
                        defaultValue={String(current?.best_of ?? 3)}
                    >
                        <option value="1">1</option>
                        <option value="3">3</option>
                        <option value="5">5</option>
                        <option value="7">7</option>
                    </select>
                </label>
                <label>
                    Groups
                    <input
                        type="number"
                        name="groups"
                        min={1}
                        max={16}
                        defaultValue={current?.group_count ?? 2}
                    />
                </label>
            </div>
            <p className="muted text-xs">
                Groups only apply to the group format. Best of applies to every
                match the stage creates.
            </p>
        </Editor>
    );
}
