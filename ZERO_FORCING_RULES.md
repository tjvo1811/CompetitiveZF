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

1. Using the coloring at the start of the round, inspect every red and blue vertex.
2. For a red vertex, count every neighbor that is **not red**; for a blue vertex, count every neighbor that is **not blue**. This includes uncolored, opponent-colored, and purple neighbors.
3. The vertex has a legal force when there is exactly one such neighbor. The target may be uncolored, opponent-colored, or purple. Equivalently, every other neighbor must already have the forcer's own color.
4. If two opponent-colored vertices force each other across the same edge, those reciprocal forces cancel; neither force contributes to recoloring the other vertex.
5. Count the remaining legal red and blue forces received by each target.
6. Apply all results together:
   - more red forces: the target becomes red;
   - more blue forces: the target becomes blue;
   - an equal positive number of red and blue forces: the target becomes purple;
   - no forces: the target retains its current color, including uncolored.

Newly colored or recolored vertices cannot force until the next round. A legal force may recolor an opponent-colored or purple target. The process stops as soon as every vertex is colored. If white vertices remain, it stops when no legal force changes the coloring or when a coloring repeats.

### Purple vertices

A purple vertex is neither red nor blue, so it counts as a nonmatching neighbor for a forcer of either color. If it is the forcer's sole nonmatching neighbor, it may be targeted and recolored. Purple never performs a force and contributes no red or blue vote to a target.

### End states

- **Complete:** every vertex is red, blue, or purple.
- **Incomplete:** uncolored vertices remain, but no legal force is available.

### Automatic starter selection

- The app pairs **disjoint minimum standard zero-forcing sets** and evaluates both assignments of each pair to blue and red.

---

## Manual competitive modes

Manual starter selection enforces only the initial conditions of the competitive rule:

| Mode | Requirements |
|------|----------------|
| **Manual disjoint** | Blue and red are **nonempty**, **disjoint**, and use only vertices in the graph. The selected pair is run exactly as assigned. |

---

## Implementation reference

| Topic | Location |
|-------|----------|
| Standard propagation history | `getPropagationHistory` in `services/graphService.ts` |
| Simultaneous competitive rounds | `runCompetitiveSimulation`, `collectCompetitiveForceCounts` |
| Manual validation | `analyzeManualCompetitivePropagation` |

---

## Note on mathematical literature

Classical **zero forcing** is exactly the **standard** section above: repeated parallel application of “a black vertex with exactly one white neighbor forces that neighbor.” The **red/blue**, **majority**, and **simultaneous** rules are **extensions** defined for this analyzer’s competitive experiments, not part of the minimal graph-theory definition.
