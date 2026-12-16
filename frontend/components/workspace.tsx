"use client";

import Link from "next/link";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { logout, match as schedule, tournament } from "../app/actions";
import type { EventDetail, Match, OrganizerTournament } from "../app/api";
import { Bracket } from "./bracket";
import { Editor } from "./editor";
import { Score } from "./game";
import { Groups, Rules } from "./groups";
import { Roster } from "./roster";
import { Stages } from "./stages";

const TABS = [
    "settings",
    "stages",
    "rules",
    "teams",
    "groups",
    "matches",
    "bracket"
] as const;

export type Tab = (typeof TABS)[number];

const statusTone: Record<string, string> = {
    draft: "text-amber-200",
    live: "text-lime-300",
    completed: "text-sky-300",
    cancelled: "text-rose-300"
};

/** ISO → the local wall clock a datetime-local input expects. */
const local = (iso: string | null) => {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
};

const day = (iso: string | null) =>
    iso
        ? new Date(iso).toLocaleString(undefined, {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit"
          })
        : "not scheduled";

function Pending({ label }: { label: string }) {
    const { pending } = useFormStatus();
    return (
        <button className="primary" disabled={pending}>
            {pending ? "Working…" : label}
        </button>
    );
}

export function Fields({ event }: { event?: OrganizerTournament }) {
    return (
        <>
            {event && <input type="hidden" name="event" value={event.slug} />}
            <label>
                Name
                <input
                    required
                    name="name"
                    maxLength={120}
                    pattern=".*\S.*"
                    defaultValue={event?.name ?? ""}
                />
            </label>
            <label>
                Description
                <textarea
                    name="description"
                    rows={3}
                    maxLength={2000}
                    defaultValue={event?.description ?? ""}
                    placeholder="Format, prizes, stream link…"
                />
            </label>
            <div className="grid grid-cols-2 gap-3">
                <label>
                    Default best of
                    <select
                        name="best"
                        defaultValue={String(event?.default_best_of ?? 3)}
                    >
                        <option value="1">1</option>
                        <option value="3">3</option>
                        <option value="5">5</option>
                        <option value="7">7</option>
                    </select>
                </label>
                <label>
                    Max teams
                    <input
                        type="number"
                        name="max"
                        min={2}
                        max={128}
                        defaultValue={event?.max_teams ?? 8}
                    />
                </label>
            </div>
            <label>
                Starts
                <input
                    type="datetime-local"
                    name="starts"
                    suppressHydrationWarning
                    defaultValue={local(event?.scheduled_start ?? null)}
                />
            </label>
            <label>
                Banner {event?.banner ? "(replace)" : ""}
                <input type="file" name="banner" accept="image/*" />
            </label>
            {event?.banner && (
                <img
                    src={event.banner}
                    alt=""
                    className="h-28 w-full rounded-lg object-cover"
                />
            )}
        </>
    );
}

export function Workspace({
    events,
    event,
    detail,
    matches,
    tab,
    creating,
    error,
    saved
}: {
    events: OrganizerTournament[];
    event: OrganizerTournament;
    detail: EventDetail | null;
    matches: Match[];
    tab: Tab;
    creating: boolean;
    error?: string;
    saved?: boolean;
}) {
    const [open, setOpen] = useState(creating);
    const [editing, setEditing] = useState(false);
    const [reporting, setReporting] = useState<Match | null>(null);
    const draft = event.status === "draft";
    const stages = detail?.stages ?? [];
    const entries = detail?.teams ?? [];
    const groups = new Map(
        stages.flatMap(stage =>
            stage.groups.map(group => [group.id, group.name] as const)
        )
    );
    const stageName = new Map(stages.map(stage => [stage.id, stage.name]));
    const link = (next: Tab) => `/admin?event=${event.slug}&tab=${next}`;

    return (
        <>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <nav
                    aria-label="Your events"
                    className="flex flex-wrap gap-2"
                >
                    {events.map(item => (
                        <Link
                            key={item.slug}
                            className="event rounded-lg px-4 py-2 text-sm"
                            aria-current={
                                item.slug === event.slug ? true : undefined
                            }
                            href={`/admin?event=${item.slug}&tab=${tab}`}
                        >
                            <span className="dot" />
                            {item.name}
                        </Link>
                    ))}
                    <button
                        className="secondary"
                        onClick={() => setOpen(true)}
                    >
                        ＋ New event
                    </button>
                </nav>
                <form action={logout}>
                    <button className="secondary">Sign out</button>
                </form>
            </div>

            <header className="hero panel mt-4 p-5 sm:p-7">
                <p className="kicker">
                    Organizer console ·{" "}
                    <span className={statusTone[event.status] ?? ""}>
                        {event.status}
                    </span>
                </p>
                <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
                    <h1 className="display text-3xl sm:text-5xl">
                        {event.name}
                    </h1>
                    <div className="flex flex-wrap gap-2">
                        {draft && (
                            <button
                                className="secondary"
                                onClick={() => setEditing(true)}
                            >
                                Edit details
                            </button>
                        )}
                        {event.status === "live" && (
                            <Link
                                className="secondary"
                                href={`/tournaments/${event.slug}`}
                            >
                                Public page
                            </Link>
                        )}
                        {draft && (
                            <form
                                action={tournament}
                                onSubmit={ev => {
                                    if (
                                        !confirm(
                                            "Start the event now? Fixtures are drawn, lineups lock, and stages can no longer be edited."
                                        )
                                    )
                                        ev.preventDefault();
                                }}
                            >
                                <input
                                    type="hidden"
                                    name="event"
                                    value={event.slug}
                                />
                                <input type="hidden" name="op" value="start" />
                                <Pending label="Start event" />
                            </form>
                        )}
                        {event.status === "live" && (
                            <form
                                action={tournament}
                                onSubmit={ev => {
                                    if (
                                        !confirm(
                                            "Complete the event? Every match must already be finished."
                                        )
                                    )
                                        ev.preventDefault();
                                }}
                            >
                                <input
                                    type="hidden"
                                    name="event"
                                    value={event.slug}
                                />
                                <input
                                    type="hidden"
                                    name="op"
                                    value="complete"
                                />
                                <Pending label="Complete event" />
                            </form>
                        )}
                    </div>
                </div>
                <p className="muted mt-3 max-w-[70ch] [overflow-wrap:anywhere]">
                    {event.description || "No description yet."}
                </p>
                <dl className="muted mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
                    <div>
                        <dt className="kicker">Starts</dt>
                        <dd>{day(event.scheduled_start)}</dd>
                    </div>
                    <div>
                        <dt className="kicker">Teams</dt>
                        <dd>
                            {entries.length} / {event.max_teams}
                        </dd>
                    </div>
                    <div>
                        <dt className="kicker">Stages</dt>
                        <dd>{stages.length}</dd>
                    </div>
                    <div>
                        <dt className="kicker">Default BO</dt>
                        <dd>{event.default_best_of}</dd>
                    </div>
                </dl>
            </header>

            {error && <p className="error mt-4">{error}</p>}
            {saved && (
                <p className="mt-4 rounded-xl bg-lime-500/15 p-3 text-sm text-lime-200">
                    Changes saved.
                </p>
            )}

            <div className="mt-4 flex overflow-x-auto border-b border-white/10">
                {TABS.map(item => (
                    <Link
                        key={item}
                        href={link(item)}
                        className="tab mr-6 last:mr-0"
                        aria-pressed={tab === item}
                        scroll={false}
                    >
                        {item}
                    </Link>
                ))}
            </div>

            {tab === "settings" && (
                <section className="py-4">
                    <form
                        action={tournament}
                        className="panel grid gap-4 p-5 sm:max-w-[560px]"
                        encType="multipart/form-data"
                    >
                        <input type="hidden" name="op" value="update" />
                        <Fields event={detail ?? event} />
                        {draft ? (
                            <button className="primary">Save changes</button>
                        ) : (
                            <p className="muted">
                                Details are locked once the event starts.
                            </p>
                        )}
                    </form>
                    {draft && (
                        <div className="panel mt-4 grid gap-3 border-rose-500/30 p-5 sm:max-w-[560px]">
                            <h2 className="kicker">Danger zone</h2>
                            <p className="muted">
                                Deleting removes the event with its stages,
                                fixtures, results and registrations. Squads stay
                                in the database.
                            </p>
                            <form
                                action={tournament}
                                onSubmit={ev => {
                                    if (
                                        !confirm(
                                            `Delete ${event.name} permanently?`
                                        )
                                    )
                                        ev.preventDefault();
                                }}
                            >
                                <input
                                    type="hidden"
                                    name="event"
                                    value={event.slug}
                                />
                                <input
                                    type="hidden"
                                    name="op"
                                    value="delete"
                                />
                                <button className="danger">Delete event</button>
                            </form>
                        </div>
                    )}
                </section>
            )}

            {tab === "stages" && (
                <Stages slug={event.slug} stages={stages} editable={draft} />
            )}

            {tab === "rules" && (
                <Rules slug={event.slug} stages={stages} editable={draft} />
            )}

            {tab === "teams" && (
                <Roster
                    slug={event.slug}
                    entries={entries}
                    maxTeams={event.max_teams}
                    editable={draft}
                />
            )}

            {tab === "groups" && (
                <Groups
                    stages={stages}
                    entries={entries}
                    started={event.status !== "draft"}
                />
            )}

            {tab === "matches" && (
                <section className="grid gap-3 py-4">
                    {!matches.length && (
                        <p className="muted rounded-xl border border-dashed border-white/15 p-6 text-center text-sm text-slate-300">
                            {draft
                                ? "Fixtures are drawn when you start the event."
                                : "No matches yet."}
                        </p>
                    )}
                    {matches.map(m => {
                        const ready =
                            !!m.team_a && !!m.team_b && m.status !== "completed";
                        return (
                            <article key={m.id} className="panel p-4">
                                <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <p className="kicker">
                                        {stageName.get(m.stage) ?? "Stage"}
                                        {m.group ? ` · ${groups.get(m.group)}` : ""}
                                        {m.bracket
                                            ? ` · ${m.bracket.replace("_", " ")} R${m.round_number}`
                                            : ` · R${m.round_number}`}{" "}
                                        · #{m.match_number} · BO{m.best_of}
                                    </p>
                                    <span
                                        className={
                                            m.status === "completed"
                                                ? "muted text-xs text-sky-300"
                                                : m.status === "live"
                                                  ? "muted text-xs text-lime-300"
                                                  : "muted text-xs"
                                        }
                                    >
                                        {m.status}
                                    </span>
                                </div>
                                <p className="mt-2 flex flex-wrap items-baseline gap-2 font-bold [overflow-wrap:anywhere]">
                                    <span className="min-w-0">
                                        {m.team_a?.name ?? "TBD"}
                                    </span>
                                    <span className="text-lime-300">
                                        {m.score_a}
                                    </span>
                                    <span className="muted">–</span>
                                    <span className="text-lime-300">
                                        {m.score_b}
                                    </span>
                                    <span className="min-w-0">
                                        {m.team_b?.name ?? "TBD"}
                                    </span>
                                </p>
                                <p className="muted text-xs">
                                    Kickoff {day(m.scheduled_at)} ·{" "}
                                    {m.games.length} game
                                    {m.games.length === 1 ? "" : "s"} played
                                </p>
                                {ready && (
                                    <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-t border-white/10 pt-3">
                                        <form
                                            action={schedule}
                                            className="flex flex-wrap items-end gap-2"
                                        >
                                            <input
                                                type="hidden"
                                                name="event"
                                                value={event.slug}
                                            />
                                            <input
                                                type="hidden"
                                                name="match"
                                                value={m.id}
                                            />
                                            <input
                                                type="hidden"
                                                name="op"
                                                value="schedule"
                                            />
                                            <input
                                                type="hidden"
                                                name="tab"
                                                value="matches"
                                            />
                                            <label>
                                                Kickoff
                                                <input
                                                    type="datetime-local"
                                                    name="scheduled_at"
                                                    suppressHydrationWarning
                                                    defaultValue={local(
                                                        m.scheduled_at
                                                    )}
                                                />
                                            </label>
                                            <button className="secondary">
                                                Save time
                                            </button>
                                        </form>
                                        <button
                                            className="primary"
                                            onClick={() => setReporting(m)}
                                        >
                                            Report game {m.games.length + 1}
                                        </button>
                                    </div>
                                )}
                            </article>
                        );
                    })}
                </section>
            )}

            {tab === "bracket" && (
                <section className="py-4">
                    <Bracket
                        matches={matches}
                        slug={event.slug}
                        tab="bracket"
                    />
                </section>
            )}

            {open && (
                <Editor
                    title="New event"
                    label="Create event"
                    close={() => setOpen(false)}
                    action={tournament}
                >
                    <input type="hidden" name="op" value="create" />
                    <Fields />
                    <p className="muted text-xs">
                        You can add stages, rules and teams right after
                        creating the draft.
                    </p>
                </Editor>
            )}

            {editing && (
                <Editor
                    title="Edit event"
                    label="Save changes"
                    close={() => setEditing(false)}
                    action={tournament}
                >
                    <input type="hidden" name="op" value="update" />
                    <Fields event={event} />
                </Editor>
            )}

            {reporting && (
                <Score
                    key={reporting.id + ":" + reporting.games.length}
                    m={reporting}
                    slug={event.slug}
                    tab="matches"
                    close={() => setReporting(null)}
                />
            )}
        </>
    );
}
