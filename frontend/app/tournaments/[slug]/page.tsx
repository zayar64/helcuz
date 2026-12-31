import type { Metadata } from "next";
import Link from "next/link";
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
import { PlayerCard } from "../../../components/player-card";
import { Refresh } from "../../../components/refresh";

const labels: Record<string, string> = {
    draft: "Draft",
    live: "Live",
    completed: "Finished",
    cancelled: "Cancelled"
};

//const SECTIONS = ["standings", "bracket", "matches", "teams"] as const;
const SECTIONS = ["teams", "matches", "standings", "bracket"] as const;

type Section = (typeof SECTIONS)[number];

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

/** Kickoff dates ("YYYY-MM-DD") are plain days, so never render a time for them. */
const dateOnly = (iso: string | null) => {
    if (!iso) return "TBD";
    const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    const date = plain
        ? new Date(Number(plain[1]), Number(plain[2]) - 1, Number(plain[3]))
        : new Date(iso);
    if (Number.isNaN(date.getTime())) return "TBD";
    return date.toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric"
    });
};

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
    params: Promise<{ slug: string }>;
}): Promise<Metadata> {
    const { slug } = await params;
    try {
        const event = await publicApi<EventDetail>(
            "public/tournaments/" + encodeURIComponent(slug) + "/"
        );
        return {
            title: event.name + " · Helcuz",
            description:
                "Bracket, standings and schedule for " + event.name + "."
        };
    } catch {
        return { title: "Tournament · Helcuz" };
    }
}

export default async function PublicTournament({
    params,
    searchParams
}: {
    params: Promise<{ slug: string }>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const { slug } = await params;
    const query = await searchParams;
    let event: EventDetail, matches: Match[];
    try {
        event = await publicApi<EventDetail>(
            "public/tournaments/" + encodeURIComponent(slug) + "/"
        );
        matches = await publicApi<Match[]>(
            "public/tournaments/" + encodeURIComponent(slug) + "/matches/"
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
        .slice(-12)
        .reverse();
    const bracket = matches.filter(m => !m.group && m.bracket);
    const stageName = new Map(event.stages.map(s => [s.id, s.name]));
    const groupName = new Map(
        event.stages.flatMap(s => s.groups.map(g => [g.id, g.name] as const))
    );

    const drawn = event.stages.some(s => s.groups.length > 0);
    const sections: Section[] = drawn
        ? [...SECTIONS]
        : SECTIONS.filter(s => s !== "standings");
    const raw = typeof query.tab === "string" ? query.tab : undefined;
    const tab: Section = sections.includes(raw as Section)
        ? (raw as Section)
        : sections[0];
    const link = (next: Section) => `/tournaments/${event.slug}?tab=${next}`;

    return (
        <>
            <header className="border-b border-line bg-surface">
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
                                : "Starts " + dateOnly(event.scheduled_start)}
                            {champion && (
                                <>
                                    {" · Champion "}
                                    <b className="text-primary">
                                        {champion.name}
                                    </b>
                                </>
                            )}
                        </p>
                    </div>
                </section>

                <nav
                    aria-label="Tournament sections"
                    className="mt-6 flex overflow-x-auto border-b border-line"
                >
                    {sections.map(item => (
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
                </nav>

                {tab === "standings" && drawn && (
                    <section className="mt-6">
                        <Groups
                            stages={event.stages}
                            entries={event.teams}
                            started
                        />
                    </section>
                )}

                {tab === "bracket" && (
                    <section className="mt-6">
                        <div className="panel overflow-hidden">
                            <Bracket
                                matches={bracket}
                                slug={event.slug}
                                tab="bracket"
                                readOnly
                            />
                        </div>
                    </section>
                )}

                {tab === "matches" && (
                    <section className="mt-6 grid gap-5 lg:grid-cols-2">
                        <div>
                            <h2 className="display text-2xl sm:text-3xl">
                                upcoming
                            </h2>
                            {upcoming.length ? (
                                <ol className="mt-4 grid gap-3">
                                    {upcoming.map(m => (
                                        <li key={m.id} className="panel p-4">
                                            <p className="kicker">
                                                {stageName.get(m.stage) ??
                                                    "Stage"}
                                                {m.group
                                                    ? " · " +
                                                      (groupName.get(m.group) ??
                                                          "")
                                                    : ""}{" "}
                                                · BO{m.best_of}
                                            </p>
                                            <p className="mt-1 font-bold [overflow-wrap:anywhere]">
                                                {m.team_a?.name ?? "TBD"} vs{" "}
                                                {m.team_b?.name ?? "TBD"}
                                            </p>
                                            <p className="muted text-xs">
                                                {dateOnly(m.scheduled_at)}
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
                                                {stageName.get(m.stage) ??
                                                    "Stage"}
                                                {m.group
                                                    ? " · " +
                                                      (groupName.get(m.group) ??
                                                          "")
                                                    : ""}{" "}
                                                · #{m.match_number}
                                            </p>
                                            <p className="mt-1 flex flex-wrap items-baseline gap-2 font-bold [overflow-wrap:anywhere]">
                                                <span className="min-w-0">
                                                    {m.team_a?.name ?? "TBD"}
                                                </span>
                                                <span className="text-primary">
                                                    {m.score_a}
                                                </span>
                                                <span className="muted">–</span>
                                                <span className="text-primary">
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
                )}

                {tab === "teams" && (
                    <section className="mt-6">
                        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                            {event.teams.map(entry => (
                                <article key={entry.id} className="panel p-5">
                                    <div className="flex items-center gap-3">
                                        <Crest
                                            name={entry.name}
                                            logo={entry.logo}
                                        />

                                        <div className="min-w-0 flex flex-col">
                                            <span className="truncate font-bold">
                                                {entry.name}
                                            </span>

                                            <small className="text-muted">
                                                {entry.tag}
                                            </small>
                                        </div>
                                    </div>
                                    <div className="mt-3 grid grid-cols-2 gap-2">
                                        {entry.roster.map(player => (
                                            <PlayerCard
                                                key={player.id}
                                                player={player}
                                            />
                                        ))}
                                        {!entry.roster.length && (
                                            <span className="muted text-xs">
                                                No lineup yet.
                                            </span>
                                        )}
                                    </div>
                                </article>
                            ))}
                        </div>
                    </section>
                )}
            </main>
        </>
    );
}
