"use client";

import { rule } from "../app/actions";
import type { Entry, Stage } from "../app/api";

const grouped = (s: Stage) => s.format === "round_robin";
const elimination = (s: Stage) =>
    s.format === "single_elim" || s.format === "double_elim";

const outcomeLabel: Record<string, string> = {
    upper: "Upper bracket",
    lower: "Lower bracket",
    eliminated: "Eliminated"
};

const label = (s: Stage) =>
    s.format === "round_robin"
        ? "Round robin"
        : s.format === "double_elim"
          ? "Double elimination"
          : "Single elimination";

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

/** Balanced slot counts for a group stage that has not been drawn yet. */
function slots(teams: number, count: number) {
    const base = Math.floor(teams / count);
    const extra = teams % count;
    return Array.from({ length: count }, (_, i) =>
        Math.max(base + (i < extra ? 1 : 0), 2)
    );
}

export function Groups({
    stages,
    entries,
    started
}: {
    stages: Stage[];
    entries: Entry[];
    started: boolean;
}) {
    const list = stages.filter(grouped);
    if (!list.length)
        return (
            <p className="muted p-6 text-center">
                No round-robin stage. Add one before the event starts.
            </p>
        );
    return (
        <div className="grid gap-6 py-4">
            {list.map(stage => {
                const count = Math.max(1, stage.group_count);
                const groups = stage.groups.length
                    ? stage.groups.map(g => ({
                          name: g.name,
                          rows: g.standings.map(row => ({
                              key: row.entry.id,
                              rank: row.rank,
                              name: row.entry.name as string | null,
                              tag: row.entry.tag,
                              record: `${row.match_wins}–${row.match_losses}`,
                              kd: `${row.kills}/${row.deaths}`
                          }))
                      }))
                    : slots(entries.length, Math.max(1, count)).map(
                          (size, i) => ({
                              name:
                                  count === 1
                                      ? stage.name
                                      : "Group " + String.fromCharCode(65 + i),
                              rows: Array.from({ length: size }, (_, j) => ({
                                  key: `${stage.id}-${i}-${j}`,
                                  rank: j + 1,
                                  name: null as string | null,
                                  tag: null,
                                  record: null,
                                  kd: null as string | null
                              }))
                          })
                      );
                return (
                    <section key={stage.id}>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h2 className="kicker">
                                {stage.name} · {label(stage)}
                                {stage.group_count > 1 &&
                                    ` · ${stage.group_count} groups`}
                            </h2>
                            <span className="muted text-xs">
                                BO{stage.best_of} ·{" "}
                                {stage.groups.length
                                    ? "live standings"
                                    : started
                                      ? "fixtures not drawn"
                                      : "draw on start · slots only"}
                            </span>
                        </div>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            {groups.map(group => (
                                <article key={group.name} className="panel p-4">
                                    <h3 className="kicker">{group.name}</h3>
                                    {!group.rows.length && (
                                        <p className="muted mt-3 text-sm">
                                            Waiting for teams.
                                        </p>
                                    )}
                                    {group.rows.map(row => (
                                        <div
                                            key={row.key}
                                            className="flex items-center gap-2 border-t border-line py-2 text-sm"
                                        >
                                            <span className="w-5 shrink-0 text-primary">
                                                {row.rank || "#"}
                                            </span>

                                            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                                                {row.name ? (
                                                    <>
                                                        <Crest name={row.name} />
                                                        {row.name}
                                                        {row.tag && (
                                                            <small className="muted ml-2">
                                                                [{row.tag}]
                                                            </small>
                                                        )}
                                                    </>
                                                ) : (
                                                    <span className="muted">
                                                        TBD
                                                    </span>
                                                )}
                                            </span>
                                            <span className="muted shrink-0 text-xs tabular-nums">
                                                {row.record ?? "–"}
                                            </span>
                                            <span
                                                className="muted w-20 shrink-0 text-right text-xs tabular-nums"
                                                title="Kills / deaths — the tiebreaker"
                                            >
                                                {row.kd
                                                    ? `K/D ${row.kd}`
                                                    : "–"}
                                            </span>
                                        </div>
                                    ))}
                                </article>
                            ))}
                        </div>
                    </section>
                );
            })}
        </div>
    );
}

export function Rules({
    slug,
    stages,
    editable
}: {
    slug: string;
    stages: Stage[];
    editable: boolean;
}) {
    const from = stages.filter(grouped);
    const to = stages.filter(elimination);
    if (!from.length)
        return (
            <p className="muted p-6 text-center">
                Add a round-robin stage first. Advancement rules feed the
                elimination stage that follows it.
            </p>
        );
    return (
        <div className="grid gap-5 py-4">
            {from.map(stage => (
                <section key={stage.id}>
                    <h2 className="kicker">{stage.name} rules</h2>
                    {!stage.advancement_rules.length && (
                        <p className="muted mt-2">
                            No rules yet
                            {to.length
                                ? " — every team is eliminated when the stage ends."
                                : "."}
                        </p>
                    )}
                    {stage.advancement_rules.map(r => {
                        const target = to.find(s => s.id === r.to_stage);
                        return (
                            <div
                                key={r.id}
                                className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3"
                            >
                                <p className="text-sm">
                                    <span className="text-primary">
                                        Rank {r.rank_from}
                                        {r.rank_to && r.rank_to !== r.rank_from
                                            ? `–${r.rank_to}`
                                            : ""}
                                    </span>{" "}
                                    → {outcomeLabel[r.outcome] ?? r.outcome}
                                    {target ? ` · ${target.name}` : ""}
                                </p>
                                {editable && (
                                    <form action={rule}>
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
                                            value={r.id}
                                        />
                                        <button className="secondary text-error">
                                            Remove
                                        </button>
                                    </form>
                                )}
                            </div>
                        );
                    })}
                    {editable && (
                        <form
                            action={rule}
                            className="mt-3 grid grid-cols-2 items-end gap-3 border-t border-line pt-3 sm:grid-cols-5"
                        >
                            <input type="hidden" name="event" value={slug} />
                            <input type="hidden" name="op" value="create" />
                            <input
                                type="hidden"
                                name="from_stage"
                                value={stage.id}
                            />
                            <label>
                                From rank
                                <input
                                    name="rank_from"
                                    type="number"
                                    min={1}
                                    required
                                    defaultValue={1}
                                />
                            </label>
                            <label>
                                To rank
                                <input
                                    name="rank_to"
                                    type="number"
                                    min={1}
                                    placeholder="same"
                                />
                            </label>
                            <label>
                                Outcome
                                <select name="outcome" defaultValue="upper">
                                    <option value="upper">Upper bracket</option>
                                    <option value="lower">Lower bracket</option>
                                    <option value="eliminated">
                                        Eliminated
                                    </option>
                                </select>
                            </label>
                            <label>
                                Stage
                                <select name="to_stage" defaultValue="">
                                    <option value="">None</option>
                                    {to.map(s => (
                                        <option key={s.id} value={s.id}>
                                            {s.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <button className="primary">Add rule</button>
                        </form>
                    )}
                </section>
            ))}
        </div>
    );
}
