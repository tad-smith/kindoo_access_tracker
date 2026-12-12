# Roster sort: auto and manual seats together

**Shipped:** 2026-12-11

## What shipped

The bishopric Roster, stake Roster, Ward Rosters, and All Seats now sort auto and manual seats in one band by calling order, with temp seats after them. Previously every auto seat preceded every manual seat, so a Bishop whose church authorization had been replaced by a manual grant sorted below the ward's auto callings.

## Spec / doc edits

- `docs/spec.md` §8 "Roster sort order" — auto + manual share one calling-order band; temp follows.
