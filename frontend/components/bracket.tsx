"use client";

import { useState } from "react";
import type { Bracket as Lane, Match } from "../app/api";
import { Score } from "./game";
import styles from "./bracket.module.css";

const CARD = 214;
const HEIGHT = 92;
const PITCH = 262;
const ROW = HEIGHT + 28;
const TOP = 46;
const LANES: Lane[] = ["upper", "lower", "grand_final"];

const laneName: Record<Lane, string> = {
    upper: "Upper",
    lower: "Lower",
    grand_final: "Grand final"
};

const roundName = (total: number, round: number) => {
    const left = total - round;
    if (left === 0) return "Final";
    if (left === 1) return "Semifinal";
    if (left === 2) return "Quarterfinal";
    return `Round ${round}`;
};

type Node = { m: Match; x: number; y: number; col: number };

type Feeder = { from: Match; slot: "a" | "b"; loser: boolean };

/** Places each lane under the one above, spacing rounds by halving the rows. */
function layout(matches: Match[]) {
    const nodes = new Map<string, Node>();
    const headings: { key: string; lane: Lane; x: number; y: number; text: string }[] =
        [];
    let offset = TOP;
    let maxCol = 0;
    let bottom = 0;

    for (const lane of LANES) {
        const rows = matches.filter(m => m.bracket === lane);
        if (!rows.length) continue;
        const rounds = [...new Set(rows.map(m => m.round_number))].sort(
            (a, b) => a - b
        );
        const base: Record<number, number> = {};
        rounds.forEach((round, index) => {
            base[round] =
                lane === "grand_final"
                    ? Math.max(offset, TOP)
                    : offset + index * 0;
        });

        if (lane === "grand_final") base[rounds[0]] = offset;

        rounds.forEach((round, index) => {
            const first = lane === "upper" ? index * 2 : index;
            roundCol[lane.toLowerCase() as string] = first;
            const col = lane === "grand_final" ? -1 : first;
            const list = rows
                .filter(m => m.round_number === round)
                .sort((a, b) => a.match_number - b.match_number);
            const span = lane === "grand_final" ? 1 : 1 << index;
            list.forEach((m, i) => {
                const y =
                    lane === "grand_final"
                        ? base[round]
                        : base[round] + i * span * ROW + ((span - 1) * ROW) / 2;
                const x = col * PITCH;
                nodes.set(m.id, { m, x, y, col });
                bottom = Math.max(bottom, y + HEIGHT);
                maxCol = Math.max(maxCol, col);
            });
            const label =
                lane === "grand_final"
                    ? laneName.grand_final
                    : `${laneName[lane]} · ${roundName(rounds.length, round)}`;
            headings.push({
                key: `${lane}-${round}`,
                lane,
                x: col * PITCH,
                y: (nodes.get(list[0].id)?.y ?? offset) - 30,
                text: label
            });
        });

        offset = bottom + 96;
    }

    // Grand final sits to the right of the last bracket column.
    const gf = matches.find(m => m.bracket === "grand_final");
    if (gf) {
        const lane = maxCol + 1;
        const node = nodes.get(gf.id);
        if (node) {
            node.x = lane * PITCH;
            node.col = lane;
            maxCol = lane;
            bottom = Math.max(bottom, node.y + HEIGHT);
        }
        headings
            .filter(h => h.lane === "grand_final")
            .forEach(h => (h.x = lane * PITCH));
    }

    return {
        nodes,
        headings,
        width: (maxCol + 1) * PITCH + CARD,
        height: bottom + 40
    };
}

const roundCol: Record<string, number> = {};

export function Bracket({
    matches,
    slug,
    tab = "bracket"
}: {
    matches: Match[];
    slug: string;
    tab?: "matches" | "bracket";
}) {
    const [zoom, setZoom] = useState(1);
    const [open, setOpen] = useState<Match | null>(null);
    const rows = matches.filter(m => !m.group && m.bracket);
    const playable = (m: Match) =>
        !!m.team_a && !!m.team_b && m.status !== "completed";

    /** Incoming pointers: who feeds which slot of a match. */
    const feeders = new Map<string, Feeder[]>();
    for (const m of rows) {
        const push = (target: string | null, slot: string, loser: boolean) => {
            if (!target) return;
            const list = feeders.get(target) ?? [];
            list.push({
                from: m,
                slot: slot === "b" ? "b" : "a",
                loser
            });
            feeders.set(target, list);
        };
        push(m.next_match_winner, m.next_slot_winner, false);
        push(m.next_match_loser, m.next_slot_loser, true);
    }

    const origin = (m: Match, slot: "a" | "b") => {
        const list = (feeders.get(m.id) ?? []).filter(f => f.slot === slot);
        const feeder = list[0];
        if (!feeder) return "TBD";
        return `${feeder.loser ? "L" : "W"} #${feeder.from.match_number}`;
    };

    if (!rows.length)
        return (
            <p className="muted p-6 text-center">
                The bracket appears once the event starts.
            </p>
        );

    const { nodes, headings, width, height } = layout(rows);
    const edges: { key: string; d: string; drop: boolean }[] = [];
    for (const node of nodes.values()) {
        for (const feeder of feeders.get(node.m.id) ?? []) {
            const from = nodes.get(feeder.from.id);
            if (!from) continue;
            const sx = from.x + CARD;
            const sy =
                from.y + HEIGHT / 2 + (feeder.loser ? HEIGHT / 4 : -HEIGHT / 4);
            const tx = node.x;
            const ty =
                node.y +
                HEIGHT / 2 +
                (feeder.slot === "a" ? -HEIGHT / 4 : HEIGHT / 4);
            const bend = Math.max(30, Math.abs(tx - sx) / 2);
            edges.push({
                key: feeder.from.id + node.m.id,
                d: `M ${sx} ${sy} C ${sx + bend} ${sy}, ${tx - bend} ${ty}, ${tx} ${ty}`,
                drop: feeder.loser
            });
        }
    }

    return (
        <div>
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2">
                <p className="kicker">{rows.length} bracket matches</p>
                <div className="flex items-center gap-2">
                    <button
                        className={styles.control}
                        aria-label="Zoom out"
                        disabled={zoom <= 0.5}
                        onClick={() => setZoom(z => Math.max(0.5, z - 0.15))}
                    >
                        −
                    </button>
                    <button
                        className={styles.control}
                        onClick={() => setZoom(1)}
                    >
                        {Math.round(zoom * 100)}%
                    </button>
                    <button
                        className={styles.control}
                        aria-label="Zoom in"
                        disabled={zoom >= 1.75}
                        onClick={() => setZoom(z => Math.min(1.75, z + 0.15))}
                    >
                        ＋
                    </button>
                </div>
            </div>
            <div className={styles.viewport}>
                <div
                    style={{
                        width: width * zoom,
                        height: height * zoom
                    }}
                >
                    <div
                        style={{
                            position: "relative",
                            width,
                            height,
                            transform: `scale(${zoom})`,
                            transformOrigin: "0 0"
                        }}
                    >
                        <svg
                            width={width}
                            height={height}
                            aria-hidden
                            style={{ position: "absolute", inset: 0 }}
                        >
                            {edges.map(edge => (
                                <path
                                    key={edge.key}
                                    d={edge.d}
                                    fill="none"
                                    stroke={
                                        edge.drop ? "#ffb88266" : "#adff5766"
                                    }
                                    strokeWidth={2}
                                    strokeLinecap="round"
                                    strokeDasharray={
                                        edge.drop ? "5 5" : undefined
                                    }
                                />
                            ))}
                        </svg>
                        {headings.map(h => (
                            <span
                                key={h.key}
                                className={styles.heading}
                                data-stage={
                                    h.lane === "grand_final"
                                        ? "final"
                                        : h.lane
                                }
                                style={{ left: h.x, top: h.y, width: CARD }}
                            >
                                {h.text}
                            </span>
                        ))}
                        {[...nodes.values()].map(({ m, x, y }) => {
                            const live = playable(m);
                            const done = m.status === "completed";
                            const sides = [
                                { entry: m.team_a, score: m.score_a, slot: "a" as const },
                                { entry: m.team_b, score: m.score_b, slot: "b" as const }
                            ];
                            const body = (
                                <>
                                    <span className={styles.meta}>
                                        <span>
                                            #{m.match_number} · BO{m.best_of}
                                        </span>
                                        <span>
                                            {done
                                                ? "Final"
                                                : m.status === "live"
                                                  ? "Live"
                                                  : m.scheduled_at
                                                    ? new Date(
                                                          m.scheduled_at
                                                      ).toLocaleString(
                                                          undefined,
                                                          {
                                                              month: "short",
                                                              day: "numeric",
                                                              hour: "2-digit",
                                                              minute: "2-digit"
                                                          }
                                                      )
                                                    : live
                                                      ? "Report"
                                                      : "Waiting"}
                                        </span>
                                    </span>
                                    {sides.map(side => (
                                        <span
                                            key={side.slot}
                                            className={styles.team}
                                            data-empty={!side.entry}
                                            data-won={
                                                !!m.winner &&
                                                m.winner === side.entry?.id
                                            }
                                        >
                                            <span className="min-w-0 truncate">
                                                {side.entry?.name ??
                                                    origin(m, side.slot)}
                                            </span>
                                            {side.entry && (
                                                <b>{side.score}</b>
                                            )}
                                        </span>
                                    ))}
                                </>
                            );
                            return live ? (
                                <button
                                    key={m.id}
                                    className={styles.card}
                                    style={{ left: x, top: y, width: CARD }}
                                    onClick={() => setOpen(m)}
                                    aria-label={`Report result for match ${m.match_number}`}
                                >
                                    {body}
                                </button>
                            ) : (
                                <span
                                    key={m.id}
                                    className={styles.card}
                                    style={{ left: x, top: y, width: CARD }}
                                >
                                    {body}
                                </span>
                            );
                        })}
                    </div>
                </div>
            </div>
            {open && (
                <Score
                    key={open.id + ":" + open.games.length}
                    m={open}
                    slug={slug}
                    tab={tab}
                    close={() => setOpen(null)}
                />
            )}
        </div>
    );
}
