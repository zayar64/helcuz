import { cookies } from "next/headers";
import {
    api,
    ApiError,
    readable,
    session,
    type EventDetail,
    type Match,
    type OrganizerTournament
} from "../api";
import { login, tournament } from "../actions";
import { Brand } from "../../components/brand";
import {
    Fields,
    Workspace,
    type Tab
} from "../../components/workspace";

const TABS: Tab[] = [
    "settings",
    "stages",
    "rules",
    "teams",
    "groups",
    "matches",
    "bracket"
];

const one = (value: string | string[] | undefined) =>
    typeof value === "string" ? value : undefined;

function SignIn({ error }: { error?: string }) {
    return (
        <main className="grid min-h-dvh place-items-center p-5">
            <section className="panel grid w-full max-w-4xl overflow-hidden md:grid-cols-2">
                <div className="hero flex min-h-52 flex-col justify-between p-7 md:min-h-[490px] md:p-10">
                    <Brand />
                    <div>
                        <p className="kicker">Tournament management</p>
                        <h1 className="display mt-3 text-4xl md:text-5xl">
                            Organizer
                            <br />
                            workspace
                        </h1>
                    </div>
                </div>
                <form
                    action={login}
                    className="grid content-center gap-5 p-7 md:p-10"
                >
                    <h2 className="text-2xl font-bold">Sign in</h2>
                    <p className="muted">Use your Django organizer account.</p>
                    {error && (
                        <p role="alert" className="error">
                            {error}
                        </p>
                    )}
                    <label>
                        Username
                        <input
                            required
                            name="username"
                            autoComplete="username"
                        />
                    </label>
                    <label>
                        Password
                        <input
                            required
                            type="password"
                            name="password"
                            autoComplete="current-password"
                        />
                    </label>
                    <button className="primary">Sign in →</button>
                </form>
            </section>
        </main>
    );
}

function Shell({ children }: { children: React.ReactNode }) {
    return (
        <>
            <header className="border-b border-white/10 bg-[#0c1020]">
                <div className="wrap flex items-center justify-between gap-3 py-5">
                    <a href="/admin" aria-label="Dashboard">
                        <Brand />
                    </a>
                    <a className="secondary" href="/">
                        Public site
                    </a>
                </div>
            </header>
            <main className="wrap py-7">{children}</main>
        </>
    );
}

export default async function Page({
    searchParams
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const params = await searchParams;
    const error = one(params.error);
    const saved = one(params.saved) === "1";
    if (!(await cookies()).has(session)) return <SignIn error={error} />;

    let events: OrganizerTournament[] = [];
    try {
        events = await api<OrganizerTournament[]>("organizer/tournaments/");
    } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
            return <SignIn error="Your session expired. Sign in again." />;
        }
        return (
            <Shell>
                <p role="alert" className="error mt-6">
                    {readable(e)}
                </p>
            </Shell>
        );
    }

    if (!events.length)
        return (
            <Shell>
                <section className="hero panel mt-6 p-6 sm:p-8">
                    <p className="kicker">Organizer console</p>
                    <h1 className="display mt-3 text-3xl sm:text-5xl">
                        Create your first event
                    </h1>
                    <p className="muted mt-3 max-w-[70ch]">
                        An event holds its stages, advancement rules, registered
                        squads and fixtures. It stays private until you start it.
                    </p>
                </section>
                <form
                    action={tournament}
                    className="panel mt-4 grid gap-4 p-5 sm:max-w-[560px]"
                    encType="multipart/form-data"
                >
                    <input type="hidden" name="op" value="create" />
                    <Fields />
                    <button className="primary">Create event</button>
                    {error && <p className="error">{error}</p>}
                </form>
            </Shell>
        );

    const requested = one(params.event);
    const active =
        events.find(item => item.slug === requested) ?? events[0];
    const raw = one(params.tab);
    const tab: Tab = TABS.includes(raw as Tab) ? (raw as Tab) : "settings";

    let detail: EventDetail | null = null;
    let matches: Match[] = [];
    try {
        detail = await api<EventDetail>(
            "organizer/tournaments/" + active.slug + "/"
        );
        if (tab === "matches" || tab === "bracket")
            matches = await api<Match[]>(
                "organizer/tournaments/" + active.slug + "/matches/"
            );
    } catch (e) {
        return (
            <Shell>
                <p role="alert" className="error mt-6">
                    {readable(e)}
                </p>
            </Shell>
        );
    }

    return (
        <Shell>
            <Workspace
                events={events}
                event={active}
                detail={detail}
                matches={matches}
                tab={tab}
                creating={one(params.new) === "1"}
                error={error}
                saved={saved}
            />
        </Shell>
    );
}
