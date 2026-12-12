# Roster sort: auto and manual seats together

**Shipped:** 2026-12-11

## What shipped

The bishopric Roster, stake Roster, Ward Rosters, and All Seats now sort auto and manual seats in one band by calling order, with temp seats after them. Previously every auto seat preceded every manual seat, so a Bishop whose church authorization had been replaced by a manual grant sorted below the ward's auto callings.

Operator decision, 2026-12-11: this supersedes the 2026-05-30 operator-locked "auto, then manual, then temp" order in `extension/docs/sync-design.md` Stage 1(a).

## Spec / doc edits

- `docs/spec.md` §8 "Roster sort order" — auto + manual share one calling-order band; temp follows.
- `docs/firebase-schema.md` §4.6 "Sort order" — same.
- `extension/docs/sync-design.md` Stage 1(a) — old type-band order marked superseded.
- `docs/user-guide/creating-requests.html` §4 — roster is ordered by calling, temps last (was "grouped by seat type").
