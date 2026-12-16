import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
    ApiError,
    publicApi,
    readable,
    type EventDetail,
    type Match
} from "../../api";
import { Bracket } from "../../../components/bracket";
import { Brand } from "../../../components/brand";
import { Groups } from "../../../components/groups";
import { Refresh } from "../../../components/refresh";

// The backend keys public tournaments by slug; this folder keeps its old name.

const labels: Record<string, string> = {
    draft: "Draft",
    live: "Live",
    completed: "Finished",
    cancelled: "Cancelled"
};

const clock = (iso: string | null) =>
    iso
        ? new Date(iso).toLocaleString(undefined, {
              weekday: "short",
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit"
          })
        : "TBD";

function Crest({ name, logo }: { name: string; logo?: string | null }) {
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

export async function generateMetadata({
    params
}: {
    params: Promise<{ id: string }>;
}): Promise<Metadata> {
    const { id } = await params;
    try {
        const event = await publicApi<EventDetail>(
            "public/tournaments/" + encodeURIComponent(id) + "/"
        );
        return {
            title: event.name + " · Nexus",
            description:
                "Bracket, standings and schedule for " + event.name + "."
        };
    } catch {
        return { title: "Tournament · Nexus" };
    }
}

export default async function PublicTournament({
    params
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    let event: EventDetail, matches: Match[];
    try {
        event = await publicApi<EventDetail>(
            "public/tournaments/" + encodeURIComponent(id) + "/"
        );
        matches = await publicApi<Match[]>(
            "public/tournaments/" + encodeURIComponent(id) + "/matches/"
        );
    } catch (error) {
        if (error instanceof ApiError && error.status === 404) notFound();
        return (
            <main className="wrap py-16">
                <a href="/">
                    <Brand />
                </a>
                <p className="muted mb-4 mt-6">
                    This tournament page is unavailable right now.
                </p>
                <p role="alert" className="error">
                    {readable(error)}
                </p>
            </main>
        );
    }

    const final = matches.find(
        m => m.bracket === "grand_final" && m.status === "completed"
    );
    const champion = final?.winner
        ? [final.team_a, final.team_b].find(t => t?.id === final.winner)
        : null;
    const upcoming = matches
        .filter(m => m.scheduled_at && m.status !== "completed")
        .sort((a, b) =>
            String(a.scheduled_at).localeCompare(String(b.scheduled_at))
        )
        .slice(0, 12);
    const results = matches
        .filter(m => m.status === "completed")
        .reverse()
        .slice(0, 12);
    const bracket = matches.filter(m => !m.group && m.bracket);
    const stageName = new Map(event.stages.map(s => [s.id, s.name]));
    const groupName = new Map(
        event.stages.flatMap(s => s.groups.map(g => [g.id, g.name] as const))
    );

    return (
        <>
            <header className="border-b border-white/10 bg-[#0c1020]">
                <div className="wrap flex items-center justify-between gap-3 py-5">
                    <a href="/" aria-label="Home">
                        <Brand />
                    </a>
                    <a className="secondary" href="/">
                        All tournaments
                    </a>
                </div>
            </header>
            <main className="wrap py-7">
                <Refresh seconds={45} />
                <section className="hero panel relative overflow-hidden p-6 sm:p-8">
                    {event.banner && (
                        <img
                            src={event.banner}
                            alt=""
                            aria-hidden
                            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
                        />
                    )}
                    <div className="relative">
                        <p className="kicker">
                            {labels[event.status] ?? event.status} ·{" "}
                            {event.team_count}{" "}
                            {event.team_count === 1 ? "team" : "teams"} ·{" "}
                            {event.stages.length}{" "}
                            {event.stages.length === 1 ? "stage" : "stages"}
                        </p>
                        <h1 className="display mt-3 [overflow-wrap:anywhere] text-4xl sm:text-6xl">
                            {event.name}
                        </h1>
                        <p className="muted mt-3 max-w-[70ch] whitespace-pre-line [overflow-wrap:anywhere]">
                            {event.description || "No description provided."}
                        </p>
                        <p className="muted mt-4 text-sm">
                            {event.started_at
                                ? "Started " + clock(event.started_at)
                                : "Starts " + clock(event.scheduled_start)}
                            {champion && (
                                <>
                                    {" · Champion "}
                                    <b className="text-lime-300">
                                        {champion.name}
                                    </b>
                                </>
                            )}
                        </p>
                    </div>
                </section>

                {event.stages.some(s => s.groups.length > 0) && (
                    <section className="mt-8">
                        <h2 className="display text-2xl sm:text-3xl">
                            standings
                        </h2>
                        <Groups
                            stages={event.stages}
                            entries={event.teams}
                            started
                        />
                    </section>
                )}

                <section className="mt-8">
                    <h2 className="display text-2xl sm:text-3xl">bracket</h2>
                    <div className="panel mt-4 overflow-hidden">
                        <Bracket
                            matches={bracket}
                            slug={event.slug}
                            tab="bracket"
                            readOnly
                        />
                    </div>
                </section>

                <section className="mt-8 grid gap-5 lg:grid-cols-2">
                    <div>
                        <h2 className="display text-2xl sm:text-3xl">
                            upcoming
                        </h2>
                        {upcoming.length ? (
                            <ol className="mt-4 grid gap-3">
                                {upcoming.map(m => (
                                    <li key={m.id} className="panel p-4">
                                        <p className="kicker">
                                            {stageName.get(m.stage) ?? "Stage"}
                                            {m.group
                                                ? " · " +
                                                  (groupName.get(m.group) ?? "")
                                                : ""}{" "}
                                            · BO{m.best_of}
                                        </p>
                                        <p className="mt-1 font-bold [overflow-wrap:anywhere]">
                                            {m.team_a?.name ?? "TBD"} vs{" "}
                                            {m.team_b?.name ?? "TBD"}
                                        </p>
                                        <p className="muted text-xs">
                                            {clock(m.scheduled_at)}
                                        </p>
                                    </li>
                                ))}
                            </ol>
                        ) : (
                            <p className="panel muted mt-4 p-6 text-center text-sm">
                                No matches scheduled.
                            </p>
                        )}
                    </div>
                    <div>
                        <h2 className="display text-2xl sm:text-3xl">
                            results
                        </h2>
                        {results.length ? (
                            <ol className="mt-4 grid gap-3">
                                {results.map(m => (
                                    <li key={m.id} className="panel p-4">
                                        <p className="kicker">
                                            {stageName.get(m.stage) ?? "Stage"}
                                            {m.group
                                                ? " · " +
                                                  (groupName.get(m.group) ?? "")
                                                : ""}{" "}
                                            · #{m.match_number}
                                        </p>
                                        <p className="mt-1 flex flex-wrap items-baseline gap-2 font-bold [overflow-wrap:anywhere]">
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
                                    </li>
                                ))}
                            </ol>
                        ) : (
                            <p className="panel muted mt-4 p-6 text-center text-sm">
                                No results yet.
                            </p>
                        )}
                    </div>
                </section>

                <section className="mt-8">
                    <h2 className="display text-2xl sm:text-3xl">teams</h2>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        {event.teams.map(entry => (
                            <article key={entry.id} className="panel p-5">
                                <div className="flex items-center gap-3">
                                    <Crest
                                        name={entry.name}
                                        logo={entry.logo}
                                    />
                                    <div className="min-w-0">
                                        <p className="truncate font-bold">
                                            {entry.name}
                                        </p>
                                        <p className="muted text-xs">
                                            {entry.tag}
                                            {entry.seed
                                                ? " · seed " + entry.seed
                                                : ""}
                                        </p>
                                    </div>
                                </div>
                                <ul className="mt-3 flex flex-wrap gap-2">
                                    {entry.roster.map(player => (
                                        <li
                                            key={player.id}
                                            className="badge"
                                            title={player.real_name}
                                        >
                                            {player.ign}
                                            {player.is_captain ? " (C)" : ""}
                                            {player.is_substitute
                                                ? " · sub"
                                                : ""}
                                        </li>
                                    ))}
                                </ul>
                            </article>
                        ))}
                    </div>
                </section>
            </main>
        </>
    );
}
