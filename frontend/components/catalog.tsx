"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { manage } from "../app/manage";

export type Team = {
    id: number;
    name: string;
    logo_url: string;
    locked: boolean;
    used: boolean;
};
export type Player = Team & { ign: string; game_id: string; server_id: string };
type Props = { teams: Team[]; players: Player[]; kind: "teams" | "players" };

function Controls({ label, close }: { label: string; close: () => void }) {
    const { pending } = useFormStatus();
    return (
        <div className="sticky bottom-0 flex items-center justify-between gap-2 border-t border-white/10 bg-[#111729] py-3">
            <button
                type="button"
                className="secondary"
                disabled={pending}
                onClick={close}
            >
                Cancel
            </button>
            <button className="primary" disabled={pending}>
                {pending ? "Saving…" : label}
            </button>
        </div>
    );
}

export function Editor({
    title,
    label,
    close,
    children,
    warning
}: {
    title: string;
    label: string;
    close: () => void;
    children: ReactNode;
    warning?: string;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        ref.current?.showModal();
    }, []);
    return (
        <dialog
            ref={ref}
            aria-label={title}
            onClose={close}
            className="panel m-auto max-h-[92dvh] w-[min(94vw,540px)] overscroll-contain px-4 pt-5 sm:px-6"
        >
            <form
                className="grid grid-cols-1 gap-4"
                action={async data => {
                    await manage(data);
                    close();
                }}
                onSubmit={e => {
                    if (warning && !confirm(warning)) e.preventDefault();
                }}
            >
                <h2 className="text-xl font-bold">{title}</h2>
                {children}
                <Controls label={label} close={close} />
            </form>
        </dialog>
    );
}

export function Catalog(props: Props) {
    return <Directory key={props.kind} {...props} />;
}

function Directory({ teams, players, kind }: Props) {
    const [query, setQuery] = useState("");
    const [page, setPage] = useState(1);
    const [editing, setEditing] = useState<number | "new" | null>(null);
    const people = kind === "players";
    const noun = people ? "player" : "team";
    const records: (Team | Player)[] = people ? players : teams;
    const term = query.trim().toLowerCase();
    const results = records.filter(r =>
        ("ign" in r
            ? [r.ign, r.name, r.game_id, r.server_id].join(" ")
            : r.name
        )
            .toLowerCase()
            .includes(term)
    );
    const pages = Math.max(1, Math.ceil(results.length / 12));
    const current = Math.min(page, pages);
    const item = records.find(r => r.id === editing);
    const team = teams.find(t => t.id === editing);
    const player = players.find(p => p.id === editing);

    return (
        <section className="panel min-w-0 overflow-hidden">
            <header className="flex flex-wrap items-center justify-between gap-3 p-5">
                <div>
                    <p className="kicker">
                        Organizer catalog · {records.length}
                    </p>
                    <h1 className="display mt-2 text-3xl">{kind}</h1>
                </div>
                <button
                    className="primary"
                    onClick={() => {
                        setEditing(prev => (prev === "new" ? null : "new"));
                    }}
                >
                    ＋ Add {noun}
                </button>
            </header>
            <div className="flex flex-wrap items-center justify-between gap-x-5 border-y border-white/10 px-5">
                <nav className="flex gap-5">
                    {(["teams", "players"] as const).map(k => (
                        <a
                            key={k}
                            className="tab aria-[current=page]:text-lime-300 aria-[current=page]:border-lime-300"
                            aria-current={kind === k ? "page" : undefined}
                            href={"/admin?view=" + k}
                        >
                            {k}
                        </a>
                    ))}
                </nav>
                <input
                    className="my-2 w-full sm:w-80"
                    type="search"
                    aria-label={"Search " + kind}
                    placeholder={
                        people ? "Search IGN, name or ID" : "Search team name"
                    }
                    value={query}
                    onChange={e => {
                        setQuery(e.target.value);
                        setPage(1);
                    }}
                />
            </div>
            <div className="divide-y divide-white/5">
                {results.slice((current - 1) * 12, current * 12).map(r => {
                    const title = "ign" in r ? r.ign : r.name;
                    return (
                        <article
                            key={r.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                        >
                            <div className="min-w-0 flex-1 basis-52 [overflow-wrap:anywhere]">
                                <strong>{title}</strong>
                                {"ign" in r && (
                                    <p className="muted">
                                        {r.name && r.name + " · "}Game{" "}
                                        {r.game_id} / Server {r.server_id}
                                    </p>
                                )}
                                {(r.locked || r.used) && (
                                    <p className="mt-1 text-xs text-amber-200">
                                        {r.locked
                                            ? "Locked · linked to a non-draft tournament"
                                            : "In use · remove from drafts before deleting"}
                                    </p>
                                )}
                            </div>
                            {!r.locked && (
                                <div className="flex gap-2">
                                    <button
                                        className="secondary"
                                        onClick={() => setEditing(r.id)}
                                    >
                                        Edit
                                    </button>
                                    {!r.used && (
                                        <form
                                            action={manage}
                                            onSubmit={e => {
                                                if (
                                                    !confirm(
                                                        `Permanently delete ${noun} “${title}”?`
                                                    )
                                                )
                                                    e.preventDefault();
                                            }}
                                        >
                                            <input
                                                type="hidden"
                                                name="kind"
                                                value={kind}
                                            />
                                            <input
                                                type="hidden"
                                                name="op"
                                                value="delete"
                                            />
                                            <input
                                                type="hidden"
                                                name="id"
                                                value={r.id}
                                            />
                                            <button className="secondary text-rose-300">
                                                Delete
                                            </button>
                                        </form>
                                    )}
                                </div>
                            )}
                        </article>
                    );
                })}
                {!results.length && (
                    <p className="muted p-6 text-center">
                        {term
                            ? "No matches. Try another search."
                            : `Add your first ${noun} to start building rosters.`}
                    </p>
                )}
            </div>
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 p-4">
                <p className="muted" aria-live="polite">
                    {results.length} results · Page {current} of {pages}
                </p>
                {pages > 1 && (
                    <div className="flex gap-2">
                        <button
                            className="secondary"
                            disabled={current === 1}
                            onClick={() => setPage(current - 1)}
                        >
                            Previous
                        </button>
                        <button
                            className="secondary"
                            disabled={current === pages}
                            onClick={() => setPage(current + 1)}
                        >
                            Next
                        </button>
                    </div>
                )}
            </footer>
            {(editing === "new" || (item && !item.locked)) && (
                <Editor
                    title={(item ? "Edit " : "Add ") + noun}
                    label={item ? "Save changes" : "Add " + noun}
                    close={() => setEditing(null)}
                    warning={
                        item?.used
                            ? "Update this record in all linked drafts?"
                            : undefined
                    }
                >
                    <input type="hidden" name="kind" value={kind} />
                    <input
                        type="hidden"
                        name="op"
                        value={item ? "update" : "create"}
                    />
                    {item && <input type="hidden" name="id" value={item.id} />}
                    <label>
                        {people ? "Name (optional)" : "Team name"}
                        <input
                            name="name"
                            defaultValue={item?.name}
                            maxLength={people ? 255 : 80}
                            required={!people}
                            pattern={people ? undefined : ".*\\S.*"}
                        />
                    </label>
                    {!people && (
                        <label>
                            Logo URL (optional)
                            <input
                                type="url"
                                name="logo_url"
                                defaultValue={team?.logo_url}
                                placeholder="https://…"
                                maxLength={300}
                            />
                        </label>
                    )}
                    {people && (
                        <>
                            <label>
                                In-game name (IGN)
                                <input
                                    required
                                    name="ign"
                                    defaultValue={player?.ign}
                                    maxLength={40}
                                    pattern=".*\S.*"
                                />
                            </label>
                            <div className="grid grid-cols-2 gap-3">
                                <label>
                                    Game ID
                                    <input
                                        name="game_id"
                                        required
                                        inputMode="numeric"
                                        pattern="[1-9][0-9]*"
                                        maxLength={20}
                                        defaultValue={player?.game_id}
                                    />
                                </label>
                                <label>
                                    Server ID
                                    <input
                                        name="server_id"
                                        required
                                        inputMode="numeric"
                                        pattern="[1-9][0-9]*"
                                        maxLength={10}
                                        defaultValue={player?.server_id}
                                    />
                                </label>
                            </div>
                            <p className="muted">
                                Use digits only, without leading zeros.
                            </p>
                        </>
                    )}
                </Editor>
            )}
        </section>
    );
}
