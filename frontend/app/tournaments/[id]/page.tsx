import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
    ApiError,
    publicApi,
    readable,
    type Entry,
    type EventInfo,
    type Match,
    type Row
} from "../../api";
import { Bracket } from "../../../components/bracket";
import { Brand } from "../../../components/brand";
import { Refresh } from "../../../components/refresh";

// Public rosters omit player database ids.
type PublicEntry = Omit<Entry, "players"> & {
    players: { ign: string; substitute: boolean; player_id?: number }[];
};

const labels: Record<string, string> = {
    draft: "Draft",
    groups: "Group stage",
    review: "Playoffs seeded",
    live: "Playoffs",
    complete: "Complete"
};
const stageNames: Record<string, string> = {
    group: "Group",
    upper: "Upper bracket",
    lower: "Lower bracket",
    final: "Grand final",
    reset: "Bracket reset"
};

function Crest({ name, logo }: { name: string; logo?: string }) {
    const hue = ([...name].reduce((n, c) => n + c.charCodeAt(0), 0) * 37) % 360;
    return (
        <span
            aria-hidden
            className="crest"
            style={{
                color: "hsl(" + hue + " 90% 76%)",
                background: "hsl(" + hue + " 45% 23%)"
            }}
        >
            {logo ? (
                <img src={logo} alt="" />
            ) : (
                name
                    .split(" ")
                    .map(s => s[0])
                    .join("")
                    .slice(0, 2)
            )}
        </span>
    );
}

const clock = (iso: string) =>
    new Date(iso).toLocaleString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit"
    });

export async function generateMetadata({
    params
}: {
    params: Promise<{ id: string }>;
}): Promise<Metadata> {
    const { id } = await params;
    if (!/^[1-9]\d*$/.test(id)) return { title: "Tournament · Nexus" };
    try {
        const event = await publicApi<EventInfo>("tournaments/" + id + "/");
        return {
            title: event.name + " · Nexus",
            description:
                "Bracket, standings and schedule for " + event.name + "."
        };
    } catch {
        return { title: "Tournament · Nexus" };
    }
}

export default async function PublicEvent({
    params
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    if (!/^[1-9]\d*$/.test(id)) notFound();
    let event: EventInfo, entries: PublicEntry[], matches: Match[], rows: Row[];
    try {
        event = await publicApi<EventInfo>("tournaments/" + id + "/");
        [entries, matches, rows] = await Promise.all([
            publicApi<PublicEntry[]>("tournaments/" + id + "/teams/"),
            publicApi<Match[]>("tournaments/" + id + "/matches/"),
            publicApi<Row[]>("tournaments/" + id + "/standings/")
        ]);
    } catch (error) {
        if (error instanceof ApiError && error.status === 404) notFound();
        return (
            <main className="wrap py-16">
                <a href="/">
                    <Brand />
                </a>

                {/*<p role="alert" className="error my-6">
                    {readable(error)}
                </p>*/}

                <p className="muted mb-4">
                    This tournament page is unavailable right now.
                </p>
            </main>
        );
    }
    const names = new Map(entries.map(e => [e.id, e.name]));
    const logos = new Map(entries.map(e => [e.id, e.logo]));
    const groups = [...new Set(rows.map(r => r.group))].sort((a, b) => a - b);
    const playoffs = matches.filter(m => m.stage !== "group");
    const upcoming = matches
        .filter(m => m.scheduled_at && !m.winner)
        .sort((a, b) =>
            String(a.scheduled_at).localeCompare(String(b.scheduled_at))
        )
        .slice(0, 10);
    const played = matches.filter(m => m.winner).length;
    const champion = event.champion ? names.get(event.champion) : undefined;
    return (
        <>
            <main className="wrap space-y-6 py-7">
                <Refresh seconds={60} />
                <section className="hero panel relative overflow-hidden p-6 md:p-9">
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
                            {labels[event.status] ?? event.status} · BO
                            {event.best_of} series / Final BO
                            {event.final_best_of}
                        </p>
                        <h1 className="display my-4 max-w-[80%] break-words text-4xl sm:text-5xl">
                            {event.name}
                        </h1>
                        <p className="text-sm text-slate-200">
                            {entries.length} teams · {event.group_count} groups
                            · {played}/{matches.length} matches played
                        </p>
                        {champion ? (
                            <strong className="mt-4 block text-lime-300">
                                🏆 Champion · {champion}
                            </strong>
                        ) : event.starts_at ? (
                            <p className="mt-4 text-sm text-slate-300">
                                Starts {clock(event.starts_at)}
                            </p>
                        ) : null}
                    </div>
                </section>

                {upcoming.length > 0 && (
                    <section className="panel overflow-hidden">
                        <h2 className="display border-b border-white/10 px-5 py-4 text-xl">
                            Upcoming matches
                        </h2>
                        <ul className="divide-y divide-white/5">
                            {upcoming.map(m => (
                                <li
                                    key={m.id}
                                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                                >
                                    <span className="min-w-0">
                                        <span className="kicker block">
                                            {m.stage === "group"
                                                ? "Group " + m.group
                                                : stageNames[m.stage] +
                                                  " · Round " +
                                                  m.round}{" "}
                                            · BO{m.best_of}
                                        </span>
                                        <span className="block break-words">
                                            {m.team_a
                                                ? names.get(m.team_a)
                                                : "TBD"}{" "}
                                            <span className="muted">vs</span>{" "}
                                            {m.team_b
                                                ? names.get(m.team_b)
                                                : "TBD"}
                                        </span>
                                    </span>
                                    <time
                                        className="text-sm text-lime-300"
                                        dateTime={m.scheduled_at ?? undefined}
                                    >
                                        {m.scheduled_at
                                            ? clock(m.scheduled_at)
                                            : ""}
                                    </time>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                <section
                    className="panel overflow-hidden"
                    aria-labelledby="standings"
                >
                    <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/10 px-5 py-4">
                        <h2 id="standings" className="display text-xl">
                            Standings
                        </h2>
                        <p className="muted text-xs">
                            Series wins rank first, then game difference.
                        </p>
                    </header>
                    {groups.length ? (
                        groups.map(group => (
                            <div
                                key={group}
                                className="overflow-x-auto border-b border-white/5 last:border-0"
                            >
                                <table className="w-full min-w-[560px] text-left text-sm">
                                    <caption className="kicker px-5 pt-4 text-left">
                                        Group {group}
                                    </caption>
                                    <thead>
                                        <tr>
                                            <th scope="col">#</th>
                                            <th scope="col">Team</th>
                                            <th scope="col">W</th>
                                            <th scope="col">L</th>
                                            <th scope="col">Diff</th>
                                            <th scope="col">Playoffs</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {rows
                                            .filter(r => r.group === group)
                                            .map(r => (
                                                <tr key={r.team_id}>
                                                    <td>{r.rank}</td>
                                                    <td>
                                                        <Crest
                                                            name={r.name}
                                                            logo={logos.get(
                                                                r.team_id
                                                            )}
                                                        />
                                                        {r.name}
                                                    </td>
                                                    <td>{r.wins}</td>
                                                    <td>{r.losses}</td>
                                                    <td>
                                                        {r.difference > 0
                                                            ? "+"
                                                            : ""}
                                                        {r.difference}
                                                    </td>
                                                    <td
                                                        className={
                                                            r.placement ===
                                                            "upper"
                                                                ? "text-lime-300"
                                                                : r.placement ===
                                                                    "eliminated"
                                                                  ? "text-rose-300"
                                                                  : "text-orange-300"
                                                        }
                                                    >
                                                        {r.placement === "upper"
                                                            ? "Upper"
                                                            : r.placement ===
                                                                "eliminated"
                                                              ? "Out"
                                                              : "Lower"}
                                                    </td>
                                                </tr>
                                            ))}
                                    </tbody>
                                </table>
                            </div>
                        ))
                    ) : (
                        <p className="muted p-5">
                            Standings appear once the group stage starts.
                        </p>
                    )}
                </section>

                <section
                    className="panel overflow-hidden"
                    aria-labelledby="bracket"
                >
                    <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/10 px-5 py-4">
                        <h2 id="bracket" className="display text-xl">
                            Double elimination bracket
                        </h2>
                        <p className="muted text-xs">
                            Lower-bracket teams are eliminated on their first
                            playoff loss.
                        </p>
                    </header>
                    {playoffs.length ? (
                        <Bracket
                            matches={playoffs}
                            names={names}
                            event={event.id}
                            readOnly
                        />
                    ) : (
                        <p className="muted p-5">
                            The bracket is published when the organizer confirms
                            the group standings.
                        </p>
                    )}
                </section>

                <section
                    className="panel overflow-hidden"
                    aria-labelledby="teams"
                >
                    <h2
                        id="teams"
                        className="display border-b border-white/10 px-5 py-4 text-xl"
                    >
                        Teams · {entries.length}
                    </h2>
                    <div className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-3">
                        {entries.map(e => (
                            <article
                                key={e.id}
                                className="rounded-xl border border-white/10 p-4"
                            >
                                <h3 className="flex items-center break-words font-bold">
                                    <Crest name={e.name} logo={e.logo} />
                                    {e.name}
                                </h3>
                                <p className="muted mt-1 text-xs">
                                    Seed {e.seed}
                                    {e.group
                                        ? " · Group " + e.group
                                        : ""} · {e.players.length} players
                                </p>
                                <ul className="mt-3 flex flex-wrap gap-2">
                                    {e.players.map(p => (
                                        <li
                                            key={p.player_id ?? p.ign}
                                            className="rounded-lg bg-white/5 px-3 py-2 text-sm"
                                        >
                                            {p.ign}
                                            {p.substitute && (
                                                <small className="ml-2 text-violet-300">
                                                    SUB
                                                </small>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </article>
                        ))}
                    </div>
                </section>
                <footer className="flex flex-wrap items-center justify-between gap-3 pb-6 text-xs text-slate-400">
                    <span>Powered by ZYTECH</span>
                    <span>Updates automatically every minute.</span>
                </footer>
            </main>
        </>
    );
}
