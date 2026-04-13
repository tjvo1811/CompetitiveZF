# Zero forcing rules (this app)

This document describes how **zero forcing** and the **competitive variants** behave in this codebase. The main implementation lives in `services/graphService.ts`; analysis mode labels appear in `components/GraphInput.tsx`.

---

## Standard zero forcing

**Setup.** Some vertices start **filled** (black); the rest are **unfilled** (white).

**One time step.** Consider every filled vertex **simultaneously**. If a filled vertex has **exactly one** unfilled neighbor, that neighbor becomes filled. All such forces in that step are applied together, then the step repeats.

**Outcome.** If every vertex eventually becomes filled, the initial filled set is a **zero forcing set**. The **propagation time** is the number of steps after the initial coloring until the graph is fully filled (or propagation stops).

**Analysis modes (standard).**

| Mode | Meaning |
|------|--------|
| **Minimum set** | All starting sets of **smallest** size that still force the entire graph. That smallest size is the **zero forcing number** \(Z(G)\). |
| **Efficient set** | Among minimum-size zero forcing sets, those with the **shortest** propagation time. |
| **Minimum propagation time** | Sets that achieve full propagation in as few steps as possible (search is bounded using minimum-set results). |

**Disconnected graphs.** If no smaller set works, the implementation may fall back to requiring all vertices as starters when the graph cannot be forced from a proper subset.

---

## Propagating reversal (internal)

For labeling **mutual reversals** between two starting sets, the code builds a **canonical** forcing parent–child relation: when several filled vertices could force the **same** target in one step, the **alphabetically first** forcer (after sorting by target, then forcer) is recorded. Walking these links from each starter yields a **reversal set** used to detect whether two sets are mutual reversals of each other.

---

## Competitive propagation (sequential, two colors)

Two colors (**blue** and **red**) spread on the same graph. Only vertices that already have a color can act as forcors for that color.

### When may a colored vertex force?

Look at all neighbors of a vertex of the **current player’s** color. There must be **exactly one** neighbor that is either **uncolored** or **the opponent’s color**. Every other neighbor must be the **same color as the mover** (allies).

### Does the force succeed?

- **Uncolored target:** The force **always** succeeds (first come, first served; the opponent may contest later).
- **Opponent-colored target:** The force succeeds only if, among the target’s **colored** neighbors, the mover’s color has a **strict majority** over the opponent’s count (`>` not `>=`).

If no successful move exists, the player **passes** (state unchanged).

### Turn order and end of game

- **Red** moves first, then **blue**, alternating.
- The simulation stops when **every** vertex has a color, or when **two consecutive** turns are passes (**stalemate**).
- **Fair play:** If the game ends after **red** took the last real turn, the history appends an extra **blue pass** so both sides have a balanced number of turns in the log.

### Automatic starter selection

- **Competitive propagation:** Pairs of **disjoint** minimum zero forcing sets (from all enumerated minimum sets), in both orders (A vs B and B vs A).
- **Balanced competitive propagation:** Let \(Z\) be the minimum zero forcing number. If \(Z\) is **odd**, the total number of starters is \(Z + 1\) (rounded up to even) and is split **equally** between red and blue. Only unions of that total size that form a **valid standard zero forcing set** are considered; each valid union is split into two halves for the two colors.

---

## Simultaneous competitive propagation

Each **round**, both colors compute all legal forcing moves (same “exactly one non-ally neighbor” condition as in the sequential game, with **ally** = same color). All resolutions for that round are applied **together**.

**Blank vertex targeted by both colors:** Compare **support** on that vertex: count blue and red neighbors. If red support is greater, the vertex becomes red; if blue is greater, blue; if **equal**, the vertex becomes **purple** (contested).

**Purple neighbors in support counts:** A **purple** neighbor is counted as supporting **both** blue and red when tallying support for conflict resolution.

**Flipping an opponent-colored vertex:** Still requires **strict majority** of the attacker’s color over the defender’s on that vertex (same idea as sequential mode, applied in the simultaneous resolver).

---

## Manual competitive modes

Constraints enforced before running the competitive simulation:

| Mode | Requirements |
|------|----------------|
| **Manual disjoint** | Blue and red are **nonempty**, **disjoint**, use only vertices in the graph, and **each** color’s set must be a **standard** zero forcing set on its own. |
| **Manual balanced** | Same as disjoint for membership and overlap, but the **union** of blue and red must be a **standard** zero forcing set (so the combined starters could force the whole graph under the standard rule). |

---

## Implementation reference

| Topic | Location |
|-------|----------|
| Standard propagation history | `getPropagationHistory` in `services/graphService.ts` |
| Canonical reversal / mutual reversals | `computePropagatingReversal`, `areMutualReversals` |
| Sequential competitive moves | `getAllPossibleMoves`, `runCompetitiveSimulation` |
| Simultaneous rounds | `runSimultaneousCompetitiveSimulation`, `collectSimultaneousCandidates`, `countSimultaneousSupport` |
| Balanced enumeration | `analyzeBalancedCompetitivePropagation` |
| Manual validation | `analyzeManualCompetitivePropagation`, `analyzeManualBalancedCompetitivePropagation` |

---

## Note on mathematical literature

Classical **zero forcing** is exactly the **standard** section above: repeated parallel application of “a black vertex with exactly one white neighbor forces that neighbor.” The **red/blue**, **majority**, **simultaneous**, and **balanced** rules are **extensions** defined for this analyzer’s competitive experiments, not part of the minimal graph-theory definition.
