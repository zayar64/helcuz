"use client";

import { useState } from "react";
import { entry } from "../app/actions";
import type { Entry } from "../app/api";
import { Editor } from "./editor";
import { PlayerCard } from "./player-card";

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
};

const MIN_PLAYERS = 5;
const MAX_PLAYERS = 7;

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
                </div>
                {!editable ? (
                    <span className="muted">Rosters are locked</span>
                ) : full ? (
                    <span className="muted">Field is full</span>
                ) : (
                    <button className="primary" onClick={() => setOpen(true)}>
                        ＋ Register
                    </button>
                )}
            </div>
            <p className="muted my-4">
                Each team needs at least {MIN_PLAYERS} players before the event
                can start. Up to {MAX_PLAYERS} players per team.
            </p>
            {!entries.length && (
                <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">
                    No registrations yet.
                </p>
            )}
            {entries.map(e => {
                const count = e.roster.length;
                return (
                    <article key={e.id} className="border-t border-line py-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0 [overflow-wrap:anywhere]">
                                <h4 className="font-bold flex flex-row items-center">
                                    <small className="mr-2 text-primary">
                                        #{e.seed ?? "–"}
                                    </small>

                                    <Crest name={e.name} />

                                    <div className="flex flex-col">
                                        <span>{e.name}</span>

                                        {e.tag && (
                                            <small className="text-muted">
                                                {e.tag}
                                            </small>
                                        )}
                                    </div>
                                </h4>

                                <p
                                    className={
                                        count >= MIN_PLAYERS
                                            ? "muted"
                                            : "text-sm text-warning"
                                    }
                                >
                                    {count} player{count === 1 ? "" : "s"}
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
                                    <button className="secondary text-error">
                                        Remove
                                    </button>
                                </form>
                            )}
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                            {e.roster.map(p => (
                                <PlayerCard key={p.id} player={p} />
                            ))}
                            {!count && (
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
    const ready =
        picks.length >= MIN_PLAYERS && picks.every(p => p.ign && p.user_id);

    const add = () => {
        if (!ign.trim() || !user.trim() || !zone.trim()) return;
        setPicks([
            ...picks,
            {
                ign: ign.trim(),
                user_id: user.trim(),
                zone_id: zone.trim()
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
            ign: p.ign
        }))
    );

    return (
        <Editor
            title="Register Team"
            label="Register Team"
            close={close}
            action={entry}
            warning={
                picks.length
                    ? `Register ${picks.length} players and lock this lineup?`
                    : undefined
            }
            actionDisabled={picks.length < MIN_PLAYERS}
        >
            <input type="hidden" name="event" value={slug} />
            <input type="hidden" name="op" value="create" />
            <input type="hidden" name="players" value={payload} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label>
                    Name
                    <input
                        required
                        name="name"
                        maxLength={80}
                        pattern=".*\S.*"
                        placeholder="Team Immortality"
                    />
                </label>

                <div className="grid grid-cols-2 gap-3">
                    <label>
                        Tag (optional)
                        <input name="tag" maxLength={6} placeholder="TI" />
                    </label>

                    <label>
                        Squad ID
                        <input
                            required
                            name="sq_id"
                            maxLength={20}
                            inputMode="numeric"
                            pattern="[0-9]+"
                            placeholder="12345678"
                        />
                    </label>
                </div>
            </div>

            <div className="grid gap-2 border-t border-line pt-3">
                <p className="kicker" aria-live="polite">
                    Players {picks.length}/{MAX_PLAYERS} · need {MIN_PLAYERS} to
                    register
                </p>
                {picks.map((p, i) => (
                    <div
                        key={p.user_id + ":" + p.zone_id}
                        className="flex items-center gap-2 border-t border-line py-1"
                    >
                        <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
                            {p.ign}
                            <small className="block text-muted">
                                {p.user_id} / {p.zone_id}
                            </small>
                        </span>
                        <button
                            type="button"
                            className="size-11 text-xl text-error"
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
                        Add at least {MIN_PLAYERS} players, up to {MAX_PLAYERS}.
                    </p>
                )}
            </div>
            <div className="grid grid-cols-1 gap-3 border-t border-line pt-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <label>
                    In-Game Name
                    <input
                        value={ign}
                        onChange={e => setIgn(e.target.value)}
                        maxLength={40}
                        placeholder="ZY-GOD"
                    />
                </label>

                <div className="grid grid-cols-2 gap-3">
                    <label>
                        User ID
                        <input
                            value={user}
                            onChange={e => setUser(e.target.value)}
                            maxLength={20}
                            inputMode="numeric"
                            placeholder="51917946"
                        />
                    </label>

                    <label>
                        Zone ID
                        <input
                            value={zone}
                            onChange={e => setZone(e.target.value)}
                            maxLength={10}
                            inputMode="numeric"
                            placeholder="2008"
                        />
                    </label>
                </div>

                <div className="flex items-end">
                    <button
                        type="button"
                        className="secondary w-full"
                        disabled={
                            picks.length >= MAX_PLAYERS ||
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
                    ? `Lineups need ${MIN_PLAYERS} to ${MAX_PLAYERS} players.`
                    : "Players are hidden from other teams automatically."}
            </p>
        </Editor>
    );
}
