# Zero forcing rules (this app)

This document describes how **standard** and **competitive zero forcing** behave in this codebase. The main implementation lives in `services/graphService.ts`; analysis mode labels appear in `components/GraphInput.tsx`.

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

## Competitive zero forcing

At the start, the vertices are partitioned into disjoint **blue**, **red**, and **uncolored** sets. Purple is initially empty.

### One simultaneous round

1. Use only the coloring at the start of the round to determine every legal force.
2. A red vertex `u` may force the unique vertex `w` in either `N(u) \ R` (ordinary force) or `N(u) \ (R ∪ P)` (purple-assisted force). A blue vertex uses the analogous sets `N(u) \ B` and `N(u) \ (B ∪ P)`.
3. If `u → w` and `w → u` are both legal, those reciprocal forces cancel. Determine every cancellation from the same start-of-round coloring.
4. For each target `w`, record only whether at least one uncancelled red force reaches it and whether at least one uncancelled blue force reaches it. These are existence indicators, not incoming-force totals.
5. Resolve the target from those two indicators:
   - red only: the target becomes red;
   - blue only: the target becomes blue;
   - both colors: compare the number of red and blue neighbors of the target at the start of the round. The larger neighbor count wins, and equal counts make the target purple;
   - neither color: the target retains its current color, including uncolored.
6. Apply every resulting color change simultaneously.

Newly colored or recolored vertices cannot force until the next round. A legal force may recolor an opponent-colored or purple target. The process stops as soon as every vertex is colored. If white vertices remain, it stops when no legal force changes the coloring or when a coloring repeats.

### Purple vertices

Under the ordinary rule, a purple vertex is outside both the red and blue sets, so it may be the unique target and may be recolored. Under the purple-assisted rule, purple neighbors join the forcer's own color when checking uniqueness; they can therefore help a red or blue vertex force the one remaining non-own, non-purple neighbor. Purple vertices never perform forces and do not count as red or blue neighbors when a contested target is resolved.

### End states

- **Complete:** every vertex is red, blue, or purple.
- **Incomplete:** uncolored vertices remain when the coloring stabilizes or repeats.

### Automatic starter selection

- The app pairs **disjoint minimum standard zero-forcing sets** and evaluates both assignments of each pair to blue and red.

---

## Manual competitive modes

Manual starter selection enforces only the initial conditions of the competitive rule:

| Mode | Requirements |
|------|----------------|
| **Manual disjoint** | Blue and red are **disjoint** and use only vertices in the graph. Either set may be empty. The selected pair is run exactly as assigned. |

---

## Implementation reference

| Topic | Location |
|-------|----------|
| Standard propagation history | `getPropagationHistory` in `services/graphService.ts` |
| Simultaneous competitive rounds | `runCompetitiveSimulation`, `collectCompetitiveForceIndicators` |
| Manual validation | `analyzeManualCompetitivePropagation` |

---

## Note on mathematical literature

Classical **zero forcing** is exactly the **standard** section above: repeated parallel application of “a black vertex with exactly one white neighbor forces that neighbor.” The **red/blue**, **majority**, and **simultaneous** rules are **extensions** defined for this analyzer’s competitive experiments, not part of the minimal graph-theory definition.
