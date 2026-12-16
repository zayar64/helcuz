"use client";

import React, { useRef, useState, useMemo } from "react";
import { useFormStatus } from "react-dom";
import { change } from "../app/actions";
import type { Entry, EventInfo, Match, Row } from "../app/api";
import type { Player, Team } from "./catalog";
import { Roster } from "./roster";
import { GroupBuilder } from "./groups";
import { Bracket } from "./bracket";
import { Refresh } from "./refresh";

const status = {
    draft: "Draft",
    groups: "Group stage",
    review: "Review",
    live: "Playoffs",
    complete: "Complete"
};

const stages: Record<string, string> = {
    group: "Group",
    upper: "Upper",
    lower: "Lower",
    final: "Grand final",
    reset: "Reset"
};
const today = (iso: string) => {
    const d = new Date(iso);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
};
const clock = (iso: string) =>
    new Date(iso).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
    });
function Submit({ children }: { children: React.ReactNode }) {
    const { pending } = useFormStatus();
    return (
        <button disabled={pending} className="primary">
            {pending ? "Saving…" : children}
        </button>
    );
}
function Create() {
    const dialog = useRef<HTMLDialogElement>(null);
    return (
        <>
            <button
                type="button"
                className="rounded-full border w-8 h-8"
                onClick={() => dialog.current?.showModal()}
            >
                +
            </button>
            <dialog
                ref={dialog}
                className="panel m-auto w-[min(92vw,420px)] p-6"
            >
                <form action={change} className="grid gap-5">
                    <h2 className="text-xl font-bold">New tournament</h2>
                    <input type="hidden" name="op" value="create" />
                    <label>
                        Name
                        <input required name="name" maxLength={120} />
                    </label>
                    <label>
                        Groups
                        <input
                            name="groups"
                            required
                            type="number"
                            min={1}
                            max={32}
                            defaultValue={2}
                        />
                    </label>
                    <div className="grid grid-cols-2 gap-4">
                        {["best", "final"].map((name, i) => (
                            <label key={name}>
                                {i ? "Grand final" : "Series"}
                                <select name={name} defaultValue={i ? 5 : 3}>
                                    {[1, 3, 5, 7].map(n => (
                                        <option key={n} value={n}>
                                            BO{n}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        ))}
                    </div>
                    <p className="muted">
                        Add teams and players from the catalogs, then register
                        lineups on the Teams tab.
                    </p>
                    <div className="flex justify-between">
                        <button
                            type="button"
                            onClick={() => dialog.current?.close()}
                        >
                            Cancel
                        </button>
                        <Submit>Create draft</Submit>
                    </div>
                </form>
            </dialog>
        </>
    );
}
function Badge({ name }: { name: string }) {
    return (
        <span aria-hidden className="crest badge">
            {name
                .split(" ")
                .map(s => s[0])
                .join("")
                .slice(0, 2)}
        </span>
    );
}

type Props = {
    events: EventInfo[];
    event?: EventInfo;
    entries: Entry[];
    matches: Match[];
    rows: Row[];
    tab: string;
    teams: Team[];
    players: Player[];
};
export function Dashboard({
    events,
    event,
    entries,
    matches,
    rows,
    tab,
    teams,
    players
}: Props) {
    const [active, setActive] = useState(
        [
            "teams",
            "groups",
            "standings",
            "matches",
            "bracket",
            "settings"
        ].includes(tab)
            ? tab
            : event?.status === "draft"
              ? "teams"
              : event?.status === "review"
                ? "standings"
                : "matches"
    );
    const [group, setGroup] = useState("");
    const [filter, setFilter] = useState(
        matches.some(m => m.ready) ? "ready" : "all"
    );
    const [limit, setLimit] = useState(24);
    const names = new Map(entries.map(e => [e.id, e.name]));
    const done = matches.filter(m => m.winner).length;
    const visible = matches.filter(
        m =>
            (!group || m.group === Number(group)) &&
            (filter === "all" ||
                (filter === "ready"
                    ? m.ready
                    : filter === "finished"
                      ? m.winner
                      : !m.ready && !m.winner))
    );
    const draft = event?.status === "draft";
    return (
        <div className="grid items-start gap-6 lg:grid-cols-[245px_minmax(0,1fr)]">
            <aside className="grid gap-4">
                <div className="flex flex-row justify-between items-center space-x-4">
                    <div className="flex flex-row items-center space-x-2">
                        <Create />

                        <h2 className="kicker">
                            Tournaments · {events.length}
                        </h2>
                    </div>

                    <div className="flex flex-row gap-4">
                        <a
                            href="/admin?view=teams"
                            className="text-blue-700 text-sm"
                        >
                            Teams ↗
                        </a>
                        <a
                            href="/admin?view=players"
                            className="text-blue-700 text-sm"
                        >
                            Players ↗
                        </a>
                    </div>
                </div>

                <nav className="flex gap-2 overflow-x-auto lg:grid lg:grid-cols-1">
                    {events.map(
                        e =>
                            e.id !== event.id && (
                                <a
                                    key={e.id}
                                    href={"/admin?event=" + e.id}
                                    aria-current={
                                        e.id === event?.id ? "page" : undefined
                                    }
                                    className="event min-w-44 break-words rounded-xl p-4"
                                >
                                    <strong>{e.name}</strong>
                                    <div className="mt-2 text-xs">
                                        <span className="dot" />
                                        {status[e.status]}
                                    </div>
                                </a>
                            )
                    )}
                </nav>

                {/*<div className="grid gap-2 border-t border-white/10 pt-4 text-sm">
                    <p className="kicker">Catalogs</p>
                    <a
                        href="/admin?view=teams"
                        className="muted hover:text-white"
                    >
                        Teams ↗
                    </a>
                    <a
                        href="/admin?view=players"
                        className="muted hover:text-white"
                    >
                        Players ↗
                    </a>
                </div>*/}
            </aside>
            {!event ? (
                <div className="panel p-10">
                    <h1 className="display text-3xl">No tournaments yet</h1>
                    <p className="muted mt-3">
                        Create a draft to get started, or sign in with the
                        account that owns your demo data.
                    </p>
                </div>
            ) : (
                <section className="min-w-0 space-y-5">
                    <Refresh seconds={45} />
                    <div className="hero panel relative overflow-hidden p-6 md:p-9">
                        {event.banner_url && (
                            <img
                                src={event.banner_url}
                                alt=""
                                aria-hidden
                                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30"
                            />
                        )}
                        <div className="relative">
                            <p className="kicker">
                                {status[event.status]} · BO{event.best_of} /
                                Final BO{event.final_best_of}
                            </p>
                            <h1 className="display my-4 max-w-[78%] break-words text-4xl sm:text-5xl">
                                {event.name}
                            </h1>
                            <div className="flex flex-wrap items-center gap-3">
                                {event.champion ? (
                                    <strong className="text-lime-300">
                                        Champion · {names.get(event.champion)}
                                    </strong>
                                ) : draft || event.status === "review" ? (
                                    <form
                                        action={change}
                                        onSubmit={e => {
                                            if (
                                                !confirm(
                                                    draft
                                                        ? "Start groups and lock rosters?"
                                                        : "Confirm standings and generate playoffs?"
                                                )
                                            )
                                                e.preventDefault();
                                        }}
                                    >
                                        <input
                                            type="hidden"
                                            name="event"
                                            value={event.id}
                                        />
                                        <input
                                            type="hidden"
                                            name="op"
                                            value={
                                                draft
                                                    ? "start"
                                                    : "start-playoffs"
                                            }
                                        />
                                        <Submit>
                                            {draft
                                                ? "Start group stage"
                                                : "Start playoffs"}{" "}
                                            →
                                        </Submit>
                                    </form>
                                ) : (
                                    <p className="text-sm text-slate-300">
                                        {matches.filter(m => m.ready).length}{" "}
                                        matches ready for scores
                                    </p>
                                )}
                                <a
                                    className="secondary"
                                    href={"/tournaments/" + event.id}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    Public page ↗
                                </a>
                            </div>
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                        {[
                            ["Teams", entries.length],
                            ["Groups", event.group_count],
                            [
                                "Players",
                                entries.reduce(
                                    (n, e) => n + e.players.length,
                                    0
                                )
                            ],
                            ["Scored", done + " / " + matches.length]
                        ].map(([label, value]) => (
                            <div key={label} className="panel p-4">
                                <p className="kicker">{label}</p>
                                <strong className="mt-1 block text-2xl tabular-nums">
                                    {value}
                                </strong>
                            </div>
                        ))}
                    </div>
                    <div className="panel overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4">
                            <div className="flex gap-4 overflow-x-auto">
                                {(draft
                                    ? ["settings", "teams", "groups"]
                                    : ["matches", "standings", "bracket"]
                                ).map(t => (
                                    <button
                                        key={t}
                                        type="button"
                                        aria-pressed={active === t}
                                        className="tab"
                                        onClick={() => {
                                            setActive(t);
                                            setGroup("");
                                            setLimit(24);
                                        }}
                                    >
                                        {t}
                                    </button>
                                ))}
                            </div>
                            {!draft &&
                                active !== "settings" &&
                                active !== "groups" && (
                                    <div className="flex gap-2 pb-2 sm:py-2">
                                        <select
                                            aria-label="Group"
                                            value={group}
                                            onChange={e => {
                                                setGroup(e.target.value);
                                                setLimit(24);
                                            }}
                                        >
                                            <option value="">All groups</option>
                                            {Array.from(
                                                { length: event.group_count },
                                                (_, i) => (
                                                    <option
                                                        key={i}
                                                        value={i + 1}
                                                    >
                                                        Group {i + 1}
                                                    </option>
                                                )
                                            )}
                                        </select>
                                        {active === "matches" && (
                                            <select
                                                aria-label="Match status"
                                                value={filter}
                                                onChange={e => {
                                                    setFilter(e.target.value);
                                                    setLimit(24);
                                                }}
                                            >
                                                {[
                                                    "ready",
                                                    "finished",
                                                    "waiting",
                                                    "all"
                                                ].map(s => (
                                                    <option key={s} value={s}>
                                                        {s}
                                                    </option>
                                                ))}
                                            </select>
                                        )}
                                    </div>
                                )}
                        </div>
                        {active === "teams" ? (
                            draft ? (
                                <Roster
                                    teams={teams}
                                    players={players}
                                    entries={entries}
                                    event={event.id}
                                />
                            ) : (
                                <div className="p-4">
                                    {entries
                                        .filter(
                                            e =>
                                                !group ||
                                                e.group === Number(group)
                                        )
                                        .map(e => (
                                            <details
                                                key={e.id}
                                                className="border-t border-white/5 py-3"
                                            >
                                                <summary className="cursor-pointer">
                                                    <Badge name={e.name} />
                                                    {e.name}{" "}
                                                    <span className="muted">
                                                        · Seed {e.seed} ·{" "}
                                                        {e.players.length}{" "}
                                                        players
                                                    </span>
                                                </summary>
                                                <div className="mt-3 flex flex-wrap gap-2">
                                                    {e.players.map((p, i) => (
                                                        <span
                                                            key={i}
                                                            className="rounded bg-white/5 px-3 py-2 text-sm"
                                                        >
                                                            {p.ign}
                                                            {p.substitute
                                                                ? " · SUB"
                                                                : ""}
                                                        </span>
                                                    ))}
                                                </div>
                                            </details>
                                        ))}
                                </div>
                            )
                        ) : active === "groups" ? (
                            <GroupBuilder
                                key={
                                    event.id +
                                    "-" +
                                    entries
                                        .map(e => e.id + ":" + e.group)
                                        .join(",")
                                }
                                event={event.id}
                                entries={entries}
                                groupCount={event.group_count}
                                elimination={event.elimination_per_group}
                                editable={draft}
                            />
                        ) : draft && active === "matches" ? (
                            <p className="muted p-6 text-center">TBD</p>
                        ) : active === "standings" ? (
                            <StandingsTable
                                rows={rows.filter(
                                    r => !group || r.group === Number(group)
                                )}
                            />
                        ) : active === "bracket" ? (
                            <Bracket
                                matches={matches}
                                names={names}
                                event={event.id}
                            />
                        ) : active === "settings" ? (
                            <Settings
                                event={event}
                                entries={entries}
                                matches={matches}
                            />
                        ) : (
                            <>
                                {visible.slice(0, limit).map(m => (
                                    <Fixture
                                        key={m.id}
                                        m={m}
                                        event={event.id}
                                        names={names}
                                        schedulable={
                                            event.status === "groups" ||
                                            event.status === "live"
                                        }
                                    />
                                ))}
                                {!visible.length && (
                                    <p className="muted p-5">
                                        No fixtures match these filters.
                                    </p>
                                )}
                                {visible.length > limit && (
                                    <button
                                        className="secondary m-4"
                                        onClick={() => setLimit(limit + 24)}
                                    >
                                        Show more · {visible.length - limit}{" "}
                                        remaining
                                    </button>
                                )}
                            </>
                        )}
                    </div>
                </section>
            )}
        </div>
    );
}

const DraftGroup = ({
    entries,
    groupCount
}: {
    entries: Entry[];
    groupCount: number;
}) => {
    // Draft preview: mirror the saved draw, then even out the unplaced teams.
    const [group_names, group] = useMemo(() => {
        const res: Record<number, Entry[]> = {};
        for (let g = 1; g <= groupCount; g++) res[g] = [];
        const ordered = [...entries].sort((a, b) => a.seed - b.seed);
        const unplaced: Entry[] = [];
        for (const entry of ordered) {
            if (entry.group && res[entry.group]) res[entry.group].push(entry);
            else unplaced.push(entry);
        }
        for (const entry of unplaced) {
            const target = Object.keys(res)
                .map(Number)
                .reduce(
                    (best, g) => (res[g].length < res[best].length ? g : best),
                    1
                );
            res[target].push(entry);
        }
        const keys = Object.keys(res).map(Number);
        return [keys, keys.map(g => res[g])] as const;
    }, [entries, groupCount]);

    const maxRows = Math.max(0, ...group.map(teams => teams.length));

    return (
        <div className="overflow-x-auto">
            {!entries.length && (
                <p className="muted p-5">No registered teams yet.</p>
            )}

            <table className="w-full min-w-[520px] text-left text-sm">
                <thead>
                    <tr>
                        {group_names.map((group, idx) => (
                            <th
                                key={`${group}-${idx}`}
                                style={{
                                    textAlign: "center"
                                }}
                                className="border-x-[0.5px]"
                            >
                                Group {group}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {Array.from({ length: maxRows }).map((_, rowIdx) => (
                        <tr key={rowIdx}>
                            {group.map((teams, colIdx) => {
                                const team = teams[rowIdx];
                                return (
                                    <td
                                        key={colIdx}
                                        className="text-center border-x-[0.5px]"
                                    >
                                        {teams[rowIdx] ? (
                                            <div className="flex justify-between items-center gap-2">
                                                <Badge name={team.name} />
                                                <span>{team.name}</span>
                                            </div>
                                        ) : (
                                            "- - -"
                                        )}
                                    </td>
                                );
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

function StandingsTable({ rows }: { rows: Row[] }) {
    return (
        <div className="overflow-x-auto">
            {!rows.length && (
                <p className="muted p-6 text-center">No standings available.</p>
            )}
            {[...new Set(rows.map(r => r.group))].map(g => (
                <table
                    key={g}
                    className="w-full min-w-[520px] text-left text-sm"
                >
                    <thead>
                        <tr>
                            <th>#</th>
                            <th>Group {g}</th>
                            <th>W</th>
                            <th>L</th>
                            <th>Diff</th>
                            <th>Bracket</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows
                            .filter(r => r.group === g)
                            .map(r => (
                                <tr key={r.team_id}>
                                    <td>{r.rank}</td>
                                    <td>
                                        <Badge name={r.name} />
                                        {r.name}
                                    </td>
                                    <td>{r.wins}</td>
                                    <td>{r.losses}</td>
                                    <td>
                                        {r.difference > 0 ? "+" : ""}
                                        {r.difference}
                                    </td>
                                    <td
                                        className={
                                            r.placement === "upper"
                                                ? "text-lime-300"
                                                : r.placement === "eliminated"
                                                  ? "text-rose-300"
                                                  : "text-orange-300"
                                        }
                                    >
                                        {r.placement}
                                    </td>
                                </tr>
                            ))}
                    </tbody>
                </table>
            ))}
        </div>
    );
}

function Fixture({
    m,
    event,
    names,
    schedulable
}: {
    m: Match;
    event: number;
    names: Map<number, string>;
    schedulable: boolean;
}) {
    const team = (id: number | null, source: number | null, loser: boolean) =>
        id
            ? names.get(id) || "Team " + id
            : (loser ? "Loser" : "Winner") + " of #" + source;
    const a = team(m.team_a, m.source_a, m.loser_a),
        b = team(m.team_b, m.source_b, m.loser_b);
    const target = Math.ceil(m.best_of / 2);
    const options = Array.from({ length: target }, (_, i) => [
        target + ":" + i,
        i + ":" + target
    ]).flat();
    return (
        <article className="flex flex-wrap items-center justify-between gap-4 border-b border-white/5 p-5">
            <div>
                <p className="kicker mb-3">
                    #{m.id} · {stages[m.stage]} {m.group} · R{m.round} · BO
                    {m.best_of}
                    {m.scheduled_at && (
                        <span suppressHydrationWarning>
                            {" · " + clock(m.scheduled_at)}
                        </span>
                    )}
                </p>
                {[a, b].map((name, i) => (
                    <div key={i} className="mt-2 flex items-center gap-2">
                        <Badge name={name} />
                        <span
                            className={
                                m.winner &&
                                m.winner === (i ? m.team_b : m.team_a)
                                    ? "text-lime-300"
                                    : ""
                            }
                        >
                            {name}
                        </span>
                        <strong className="ml-auto pl-4">
                            {i ? m.score_b : m.score_a}
                        </strong>
                    </div>
                ))}
            </div>
            {schedulable && !m.winner && (
                <details className="w-full text-xs">
                    <summary className="cursor-pointer text-slate-400">
                        Schedule kickoff
                    </summary>
                    <form
                        action={change}
                        className="mt-2 flex flex-wrap items-center gap-2"
                    >
                        <input type="hidden" name="event" value={event} />
                        <input type="hidden" name="match" value={m.id} />
                        <input type="hidden" name="op" value="schedule" />
                        <input type="hidden" name="tab" value="matches" />
                        <input
                            type="datetime-local"
                            name="scheduled_at"
                            suppressHydrationWarning
                            aria-label={"Kickoff for match " + m.id}
                            defaultValue={
                                m.scheduled_at ? today(m.scheduled_at) : ""
                            }
                        />
                        <button className="secondary">Set time</button>
                        <span className="muted">Empty clears the slot.</span>
                    </form>
                </details>
            )}
            {m.ready ? (
                <form
                    action={change}
                    className="flex items-center gap-2"
                    onSubmit={e => {
                        const score = new FormData(e.currentTarget).get(
                            "result"
                        );
                        if (
                            !confirm(
                                a +
                                    " " +
                                    score +
                                    " " +
                                    b +
                                    " — save this final score? It cannot be edited."
                            )
                        )
                            e.preventDefault();
                    }}
                >
                    <input type="hidden" name="event" value={event} />
                    <input type="hidden" name="op" value="score" />
                    <input type="hidden" name="match" value={m.id} />
                    <select
                        required
                        name="result"
                        defaultValue=""
                        aria-label={"Match " + m.id + " score"}
                    >
                        <option value="" disabled>
                            Score
                        </option>
                        {options.map(o => (
                            <option key={o}>{o}</option>
                        ))}
                    </select>
                    <Submit>Save</Submit>
                </form>
            ) : (
                <span className="muted">
                    {m.winner ? "Finished" : "Waiting"}
                </span>
            )}
        </article>
    );
}

function Settings({
    event,
    entries,
    matches
}: {
    event: EventInfo;
    entries: Entry[];
    matches: Match[];
}) {
    const draft = event.status === "draft";
    return (
        <div className="grid gap-6 p-5 lg:grid-cols-2">
            <form action={change} className="grid content-start gap-4">
                <div>
                    <p className="kicker">Configuration</p>
                    <h3 className="mt-1 text-xl font-bold">Event settings</h3>
                </div>
                <input type="hidden" name="event" value={event.id} />
                <input type="hidden" name="op" value="update" />
                <label>
                    Name
                    <input
                        required
                        name="name"
                        maxLength={120}
                        defaultValue={event.name}
                        disabled={!draft}
                    />
                </label>
                <div className="grid grid-cols-2 gap-4">
                    <label>
                        Groups
                        <input
                            type="number"
                            name="groups"
                            min={1}
                            max={32}
                            defaultValue={event.group_count}
                            disabled={!draft}
                        />
                    </label>

                    <label>
                        Elimination Per Group
                        <input
                            name="elimination_per_group"
                            required
                            type="number"
                            min={0}
                            max={16}
                            defaultValue={event.elimination_per_group}
                            disabled={!draft}
                        />
                    </label>
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <label>
                        Series
                        <select
                            name="best"
                            defaultValue={event.best_of}
                            disabled={!draft}
                        >
                            {[1, 3, 5, 7].map(n => (
                                <option key={n} value={n}>
                                    BO{n}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label>
                        Grand final
                        <select
                            name="final"
                            defaultValue={event.final_best_of}
                            disabled={!draft}
                        >
                            {[1, 3, 5, 7].map(n => (
                                <option key={n} value={n}>
                                    BO{n}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>

                <label>
                    Starts at
                    <input
                        type="datetime-local"
                        name="starts_at"
                        suppressHydrationWarning
                        defaultValue={
                            event.starts_at ? today(event.starts_at) : ""
                        }
                        disabled={!draft}
                    />
                </label>
                <label>
                    Banner image URL
                    <input
                        type="url"
                        name="banner"
                        defaultValue={event.banner_url}
                        placeholder="https://…"
                        disabled={!draft}
                    />
                </label>
                {draft ? (
                    <div className="flex flex-wrap items-center gap-3">
                        <Submit>Save settings</Submit>
                        <span className="muted">
                            {entries.length} teams · {matches.length} fixtures
                        </span>
                    </div>
                ) : (
                    <p className="muted">
                        Settings lock once the group stage starts. Rosters lock
                        on the Teams tab too.
                    </p>
                )}
            </form>
            <div className="grid content-start gap-4 border-t border-white/10 pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                <div>
                    <p className="kicker">Sharing</p>
                    <h3 className="mt-1 text-xl font-bold">Public page</h3>
                </div>
                <p className="muted">
                    Share a read-only page with standings, the bracket, rosters
                    and kickoff times. Drafts stay private.
                </p>
                <a
                    className="primary w-fit"
                    href={"/tournaments/" + event.id}
                    target="_blank"
                    rel="noreferrer"
                >
                    Open public page ↗
                </a>
                <p className="muted break-all text-xs">
                    /tournaments/{event.id}
                </p>
                {draft && (
                    <form
                        action={change}
                        className="mt-2 grid gap-3 border-t border-white/10 pt-5"
                        onSubmit={e => {
                            if (
                                !confirm(
                                    "Delete this draft and all of its registrations?"
                                )
                            )
                                e.preventDefault();
                        }}
                    >
                        <p className="kicker text-rose-300">Danger zone</p>
                        <input type="hidden" name="event" value={event.id} />
                        <input type="hidden" name="op" value="delete" />
                        <button className="danger w-fit">Delete draft</button>
                    </form>
                )}
            </div>
        </div>
    );
}
