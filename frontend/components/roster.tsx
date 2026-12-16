"use client";

import { useState } from "react";
import { entry } from "../app/actions";
import type { Entry } from "../app/api";
import { Editor } from "./editor";

type Props = {
    slug: string;
    entries: Entry[];
    maxTeams: number;
    editable: boolean;
};

type Pick = {
    user_id: string;
    zone_id: string;
    ign: string;
    sub: boolean;
    captain: boolean;
};

const STARTERS = 5;
const SUBS = 2;

function Crest({ name }: { name: string }) {
    return (
        <span aria-hidden className="crest badge">
            {name
                .split(" ")
                .map(part => part[0])
                .join("")
                .slice(0, 2)}
        </span>
    );
}

export function Roster({ slug, entries, maxTeams, editable }: Props) {
    const [open, setOpen] = useState(false);
    const full = entries.length >= maxTeams;
    return (
        <section className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="kicker">
                        Registrations · {entries.length} / {maxTeams}
                    </h2>
                    <p className="muted mt-2">
                        Squads come from the MLBB squad ID; lineups lock when
                        the event starts.
                    </p>
                </div>
                {!editable ? (
                    <span className="muted">Rosters are locked</span>
                ) : full ? (
                    <span className="muted">Field is full</span>
                ) : (
                    <button className="primary" onClick={() => setOpen(true)}>
                        ＋ Register team
                    </button>
                )}
            </div>
            <p className="muted my-4">
                Each team needs {STARTERS} starters before the event can start.
                Add up to {SUBS} substitutes.
            </p>
            {!entries.length && (
                <p className="rounded-xl border border-dashed border-white/15 p-6 text-center text-sm text-slate-300">
                    No registrations yet. Register a squad to get started.
                </p>
            )}
            {entries.map(e => {
                const starters = e.roster.filter(p => !p.is_substitute).length;
                const subs = e.roster.length - starters;
                return (
                    <article
                        key={e.id}
                        className="border-t border-white/10 py-4"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0 [overflow-wrap:anywhere]">
                                <h3 className="font-bold">
                                    <span className="mr-2 text-lime-300">
                                        #{e.seed ?? "–"}
                                    </span>
                                    <Crest name={e.name} />
                                    {e.name}
                                    {e.tag && (
                                        <span className="muted ml-2 text-xs">
                                            [{e.tag}]
                                        </span>
                                    )}
                                </h3>
                                <p
                                    className={
                                        starters === STARTERS
                                            ? "muted"
                                            : "text-sm text-amber-200"
                                    }
                                >
                                    {starters}/{STARTERS} starters · {subs}/
                                    {SUBS} subs · squad {e.sq_id}
                                </p>
                            </div>
                            {editable && (
                                <form
                                    action={entry}
                                    onSubmit={ev => {
                                        if (
                                            !confirm(
                                                `Remove ${e.name} and its lineup from this draft? The squad stays in the database.`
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
                                    <input
                                        type="hidden"
                                        name="op"
                                        value="delete"
                                    />
                                    <input
                                        type="hidden"
                                        name="id"
                                        value={e.id}
                                    />
                                    <button className="secondary text-rose-300">
                                        Remove
                                    </button>
                                </form>
                            )}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                            {e.roster.map(p => (
                                <span
                                    key={p.id}
                                    className="rounded-lg bg-white/5 px-3 py-2 text-sm [overflow-wrap:anywhere]"
                                >
                                    {p.is_captain && (
                                        <small className="mr-1 text-lime-300">
                                            C
                                        </small>
                                    )}
                                    {p.ign}
                                    {p.is_substitute && (
                                        <small className="ml-2 text-violet-300">
                                            SUB
                                        </small>
                                    )}
                                </span>
                            ))}
                            {!e.roster.length && (
                                <span className="muted text-xs">
                                    No lineup yet.
                                </span>
                            )}
                        </div>
                    </article>
                );
            })}
            {open && (
                <Lineup
                    key={entries.length}
                    slug={slug}
                    close={() => setOpen(false)}
                />
            )}
        </section>
    );
}

function Lineup({ slug, close }: { slug: string; close: () => void }) {
    const [picks, setPicks] = useState<Pick[]>([]);
    const [ign, setIgn] = useState("");
    const [user, setUser] = useState("");
    const [zone, setZone] = useState("");
    const starters = picks.filter(p => !p.sub).length;
    const subs = picks.length - starters;
    const ready = picks.length > 0 && picks.every(p => p.ign && p.user_id);

    const add = () => {
        if (!ign.trim() || !user.trim() || !zone.trim()) return;
        setPicks([
            ...picks,
            {
                ign: ign.trim(),
                user_id: user.trim(),
                zone_id: zone.trim(),
                sub: starters >= STARTERS,
                captain: picks.length === 0
            }
        ]);
        setIgn("");
        setUser("");
        setZone("");
    };

    const payload = JSON.stringify(
        picks.map(p => ({
            user_id: p.user_id,
            zone_id: p.zone_id,
            ign: p.ign,
            is_substitute: p.sub,
            is_captain: p.captain
        }))
    );

    return (
        <Editor
            title="Register team"
            label="Register team"
            close={close}
            action={entry}
            warning={
                picks.length
                    ? `Register ${picks.length} players and lock this lineup?`
                    : undefined
            }
        >
            <input type="hidden" name="event" value={slug} />
            <input type="hidden" name="op" value="create" />
            <input type="hidden" name="players" value={payload} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label>
                    Squad ID
                    <input
                        required
                        name="sq_id"
                        maxLength={20}
                        inputMode="numeric"
                        pattern="[0-9]+"
                        placeholder="MLBB squad ID"
                    />
                </label>
                <label>
                    Tag (optional)
                    <input name="tag" maxLength={6} placeholder="e.g. ONIC" />
                </label>
            </div>
            <label>
                Team name
                <input required name="name" maxLength={80} pattern=".*\S.*" />
            </label>
            <div className="grid gap-2 border-t border-white/10 pt-3">
                <p className="kicker" aria-live="polite">
                    Starters {starters}/{STARTERS} · Subs {subs}/{SUBS}
                </p>
                {picks.map((p, i) => (
                    <div
                        key={p.user_id + ":" + p.zone_id}
                        className="flex items-center gap-2 border-t border-white/5 py-1"
                    >
                        <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
                            {p.ign}
                            <small className="block text-slate-400">
                                {p.user_id} / {p.zone_id}
                            </small>
                        </span>
                        <select
                            aria-label={"Role for " + p.ign}
                            value={p.sub ? "sub" : "starter"}
                            onChange={e =>
                                setPicks(
                                    picks.map((x, j) =>
                                        j === i
                                            ? {
                                                  ...x,
                                                  sub: e.target.value === "sub"
                                              }
                                            : x
                                    )
                                )
                            }
                        >
                            <option
                                value="starter"
                                disabled={p.sub && starters >= STARTERS}
                            >
                                Starter
                            </option>
                            <option
                                value="sub"
                                disabled={!p.sub && subs >= SUBS}
                            >
                                Sub
                            </option>
                        </select>
                        <button
                            type="button"
                            className="size-11 text-xs font-bold text-lime-300"
                            aria-label={"Make captain " + p.ign}
                            aria-pressed={p.captain}
                            onClick={() =>
                                setPicks(
                                    picks.map((x, j) => ({
                                        ...x,
                                        captain: j === i
                                    }))
                                )
                            }
                        >
                            {p.captain ? "C" : "–"}
                        </button>
                        <button
                            type="button"
                            className="size-11 text-xl text-rose-300"
                            aria-label={"Remove " + p.ign}
                            onClick={() =>
                                setPicks(picks.filter((_, j) => j !== i))
                            }
                        >
                            ×
                        </button>
                    </div>
                ))}
                {!picks.length && (
                    <p className="muted text-sm">
                        Add the five starters first, then up to two subs.
                    </p>
                )}
            </div>
            <div className="grid grid-cols-1 gap-3 border-t border-white/10 pt-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <label>
                    IGN
                    <input
                        value={ign}
                        onChange={e => setIgn(e.target.value)}
                        maxLength={40}
                        placeholder="In-game name"
                    />
                </label>
                <label>
                    User ID
                    <input
                        value={user}
                        onChange={e => setUser(e.target.value)}
                        maxLength={20}
                        inputMode="numeric"
                        placeholder="MLBB user ID"
                    />
                </label>
                <label>
                    Zone ID
                    <input
                        value={zone}
                        onChange={e => setZone(e.target.value)}
                        maxLength={10}
                        inputMode="numeric"
                        placeholder="Zone"
                    />
                </label>
                <div className="flex items-end">
                    <button
                        type="button"
                        className="secondary w-full"
                        disabled={
                            picks.length >= STARTERS + SUBS ||
                            !ign.trim() ||
                            !user.trim() ||
                            !zone.trim()
                        }
                        onClick={add}
                    >
                        ＋ Add player
                    </button>
                </div>
            </div>
            <p className="muted text-xs">
                {ready
                    ? "Lineups need exactly 5 starters and at most 2 subs."
                    : "Players are hidden from other teams automatically."}
            </p>
        </Editor>
    );
}
