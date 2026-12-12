// Component tests for the Bishopric Roster page. Mocks the data hooks
// + `usePrincipal` so the test exercises just the rendering shape:
//   - empty state copy when no seats are returned
//   - seat cards rendered for the active ward
//   - utilization bar reflects the count and the ward's seat_cap
//   - ward dropdown appears iff the principal has 2+ wards
//
// We don't go through TanStack Router here — the page accepts an
// `initialWard` prop that the route file forwards from the URL. That
// keeps the unit test boundary aligned with the component's contract.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AccessRequest, Seat, Ward } from '@kindoo/shared';
import { makeRequest, makeSeat, makeWard } from '../../../test/fixtures';

const usePrincipalMock = vi.fn();
const useBishopricRosterMock = vi.fn();
const useFirestoreOnceMock = vi.fn();
const usePendingRequestsForScopeMock = vi.fn();
const usePendingRemoveRequestsMock = vi.fn();
const useStakeWardsMock = vi.fn();
const useStakeBuildingsMock = vi.fn();
const useKindooSitesMock = vi.fn();
const submitMutateAsyncMock = vi.fn();
// Real navigate returns a Promise; the page calls `.catch(...)` on it.
const navigateMock = vi.fn().mockResolvedValue(undefined);

vi.mock('../../lib/principal', () => ({
  usePrincipal: () => usePrincipalMock(),
}));

// The page reads the stake's timezone to name today's calendar day for
// the expired-temp check (spec §7). Stub it — the real hook opens a
// Firestore doc subscription these tests deliberately don't have.
vi.mock('../../lib/useStakeTimezone', () => ({
  useStakeTimezone: () => 'America/Denver',
}));

// RemovalAffordance subscribes via the requests hooks; mock so we
// don't need a real QueryClient / Firestore listener.
// EditSeatDialog (mounted on Edit click) subscribes to stake-wide ward
// + building catalogues; stub them so the dialog can render without a
// real Firestore listener. We don't assert on those reads in this
// file — the dialog has its own focused test.
const stakeListResult = {
  data: [],
  error: null,
  status: 'success' as const,
  isPending: false,
  isLoading: false,
  isSuccess: true,
  isError: false,
  isFetching: false,
  fetchStatus: 'idle' as const,
};

vi.mock('./hooks', () => ({
  useBishopricRoster: (ward: string | null) => useBishopricRosterMock(ward),
  useStakeWards: () => useStakeWardsMock(),
  useStakeBuildings: () => useStakeBuildingsMock(),
  useKindooSites: () => useKindooSitesMock(),
}));

vi.mock('../../lib/data', () => ({
  useFirestoreOnce: (ref: unknown) => useFirestoreOnceMock(ref),
}));

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigateMock,
}));

// The New Request header button is now a modal trigger. Stub the
// affordance with a button that surfaces the forwarded scope as
// `data-scope` and, on click, reveals a marker so tests can assert the
// modal opens (instead of the old route navigation). The dialog itself
// is covered by NewRequestDialog.test.tsx.
vi.mock('../requests/components/NewRequestAffordance', async () => {
  const { useState } = await import('react');
  return {
    NewRequestAffordance: ({ scope, testId }: { scope: string; testId: string }) => {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button data-testid={testId} data-scope={scope} onClick={() => setOpen(true)}>
            New Request
          </button>
          {open ? <div data-testid="new-request-dialog-open" /> : null}
        </>
      );
    },
  };
});

vi.mock('../requests/hooks', () => ({
  usePendingRemoveRequests: (canonical: string | null, scope: string | null) =>
    usePendingRemoveRequestsMock(canonical, scope),
  usePendingRequestsForScope: (scope: string | null) => usePendingRequestsForScopeMock(scope),
  useSubmitRequest: () => ({ mutateAsync: submitMutateAsyncMock, isPending: false }),
  useStakeWards: () => stakeListResult,
  useStakeBuildings: () => stakeListResult,
}));

// The EditSeatDialog the roster opens subscribes to the organizations
// catalogue. Bishopric scope never shows the org selector (it's stake-
// only), but the hook still runs — return an empty live result.
vi.mock('../organizations/hooks', async () => {
  const actual = await vi.importActual<object>('../organizations/hooks');
  return {
    ...actual,
    useOrganizations: () => ({
      data: [],
      error: null,
      status: 'success',
      isPending: false,
      isLoading: false,
      isSuccess: true,
      isError: false,
      isFetching: false,
      fetchStatus: 'idle',
    }),
  };
});

function mockNoPendingRemoves() {
  usePendingRemoveRequestsMock.mockReturnValue({
    data: [],
    error: null,
    status: 'success',
    isPending: false,
    isLoading: false,
    isSuccess: true,
    isError: false,
    isFetching: false,
    fetchStatus: 'idle',
  });
}

function mockPendingRemoveFor(canonical: string) {
  usePendingRemoveRequestsMock.mockImplementation((c: string | null) => ({
    data: c === canonical ? [makeRequest({ type: 'remove', member_canonical: canonical })] : [],
    error: null,
    status: 'success',
    isPending: false,
    isLoading: false,
    isSuccess: true,
    isError: false,
    isFetching: false,
    fetchStatus: 'idle',
  }));
}

import { BishopricRosterPage } from './RosterPage';

function principal(wards: string[], opts: { limited?: boolean; manager?: boolean } = {}) {
  return {
    isAuthenticated: true,
    firebaseAuthSignedIn: true,
    email: 'bishop@example.com',
    canonical: 'bishop@example.com',
    isPlatformSuperadmin: false,
    managerStakes: opts.manager ? ['csnorth'] : [],
    stakeMemberStakes: [],
    bishopricWards: { csnorth: wards },
    limitedStakes: opts.limited ? ['csnorth'] : [],
    bootstrapStakes: [],
    hasAnyRole: () => true,
    wardsInStake: () => wards,
  };
}

function mockSeats(seats: Seat[] | undefined, isLoading = false) {
  useBishopricRosterMock.mockReturnValue({
    data: seats,
    error: null,
    status: isLoading ? 'pending' : 'success',
    isPending: isLoading,
    isLoading,
    isSuccess: !isLoading,
    isError: false,
    isFetching: false,
    fetchStatus: 'idle',
  });
}

function mockWardDoc(ward: Ward | undefined) {
  useFirestoreOnceMock.mockReturnValue({
    data: ward,
    error: null,
    status: 'success',
    isPending: false,
    isLoading: false,
    isSuccess: true,
    isError: false,
    isFetching: false,
    fetchStatus: 'idle',
  });
}

function mockPendingRequests(requests: AccessRequest[]) {
  usePendingRequestsForScopeMock.mockReturnValue({
    data: requests,
    error: null,
    status: 'success',
    isPending: false,
    isLoading: false,
    isSuccess: true,
    isError: false,
    isFetching: false,
    fetchStatus: 'idle',
  });
}

// The expired-temp-grant marker (spec §7) compares each temp grant's
// `end_date` against the stake's calendar day, so an unpinned clock
// would silently change what every temp fixture below means the moment
// the real date crossed it. Pin it: the existing fixtures all end after
// this day and stay live; the expiry tests pass explicitly-past dates.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-05-20T12:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  navigateMock.mockResolvedValue(undefined);
  // Default: no pending requests. Tests that exercise the new
  // pending-roster surfaces override via mockPendingRequests.
  mockPendingRequests([]);
  // Default: no pending remove requests for any seat (the per-row
  // RemovalAffordance subscription).
  mockNoPendingRemoves();
  // Default: empty wards / buildings / Kindoo Sites catalogues. The
  // Kindoo-site badge tests override via mockStakeWards /
  // mockStakeBuildings / mockKindooSites.
  useStakeWardsMock.mockReturnValue(stakeListResult);
  useStakeBuildingsMock.mockReturnValue(stakeListResult);
  useKindooSitesMock.mockReturnValue(stakeListResult);
  submitMutateAsyncMock.mockResolvedValue({ id: 'req-new' });
});

describe('<BishopricRosterPage />', () => {
  it('renders the empty-state copy when the ward has no seats', () => {
    usePrincipalMock.mockReturnValue(principal(['CO']));
    mockSeats([]);
    mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
    render(<BishopricRosterPage />);
    expect(screen.getByText(/no seats assigned to this ward/i)).toBeInTheDocument();
  });

  it('renders a seat card per row in the order returned', () => {
    usePrincipalMock.mockReturnValue(principal(['CO']));
    mockSeats([
      makeSeat({ member_canonical: 'a@x.com', member_email: 'a@x.com', member_name: 'Alpha' }),
      makeSeat({ member_canonical: 'b@x.com', member_email: 'b@x.com', member_name: 'Bravo' }),
    ]);
    mockWardDoc(makeWard({ seat_cap: 20 }));
    render(<BishopricRosterPage />);
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('Bravo')).toBeInTheDocument();
  });

  it('shows the ward picker only when the principal holds 2+ bishopric wards', () => {
    usePrincipalMock.mockReturnValue(principal(['CO']));
    mockSeats([]);
    mockWardDoc(makeWard({ seat_cap: 20 }));
    const { rerender } = render(<BishopricRosterPage />);
    expect(screen.queryByLabelText(/^Ward:/)).toBeNull();

    usePrincipalMock.mockReturnValue(principal(['CO', 'GE']));
    mockSeats([]);
    mockWardDoc(makeWard({ seat_cap: 20 }));
    rerender(<BishopricRosterPage />);
    expect(screen.getByLabelText(/^Ward:/)).toBeInTheDocument();
  });

  it('switches the active ward when the picker changes (multi-ward bishopric)', async () => {
    const user = userEvent.setup();
    usePrincipalMock.mockReturnValue(principal(['CO', 'GE']));
    mockSeats([]);
    mockWardDoc(makeWard({ seat_cap: 20 }));
    render(<BishopricRosterPage initialWard="CO" />);
    const select = screen.getByLabelText(/^Ward:/);
    await user.selectOptions(select, 'GE');
    // The hook is called with the new ward at least once.
    expect(useBishopricRosterMock).toHaveBeenCalledWith('GE');
    expect(navigateMock).toHaveBeenCalled();
  });

  it('renders the ward name (not the code) in the subtitle and the picker options', () => {
    usePrincipalMock.mockReturnValue(principal(['CO', 'GE']));
    mockSeats([]);
    mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
    useStakeWardsMock.mockReturnValue({
      ...stakeListResult,
      data: [
        makeWard({ ward_code: 'CO', ward_name: 'Cottonwood' }),
        makeWard({ ward_code: 'GE', ward_name: 'Glen Eagle' }),
      ],
    });
    const { container } = render(<BishopricRosterPage initialWard="CO" />);
    // Subtitle resolves to the name, with no parenthesised code.
    expect(container.querySelector('.kd-page-subtitle')).toHaveTextContent('Cottonwood');
    expect(container.querySelector('.kd-page-subtitle')?.textContent).not.toMatch(/\(CO\)/);
    // Picker options carry the ward name as their visible label; the
    // option value stays the code.
    const coOption = screen.getByRole('option', { name: 'Cottonwood' });
    expect(coOption).toHaveValue('CO');
    expect(screen.getByRole('option', { name: 'Glen Eagle' })).toHaveValue('GE');
  });

  it('renders a utilization bar with seat_cap from the ward doc', () => {
    usePrincipalMock.mockReturnValue(principal(['CO']));
    mockSeats([makeSeat(), makeSeat({ member_canonical: 'b@x.com', member_email: 'b@x.com' })]);
    mockWardDoc(makeWard({ seat_cap: 10 }));
    render(<BishopricRosterPage />);
    expect(screen.getByText(/2 \/ 10 seats used/)).toBeInTheDocument();
  });

  it('sorts known callings (auto + manual) before unknown, temp last', () => {
    usePrincipalMock.mockReturnValue(principal(['CO']));
    mockSeats([
      makeSeat({
        member_canonical: 't@x.com',
        member_email: 't@x.com',
        member_name: 'Temp Person',
        type: 'temp',
        callings: [],
        end_date: '2026-12-31',
      }),
      makeSeat({
        member_canonical: 'm@x.com',
        member_email: 'm@x.com',
        member_name: 'Manual Person',
        type: 'manual',
        callings: [],
      }),
      makeSeat({
        member_canonical: 'a@x.com',
        member_email: 'a@x.com',
        member_name: 'Auto Person',
        type: 'auto',
        sort_order: 5,
      }),
    ]);
    mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
    render(<BishopricRosterPage />);
    const cards = Array.from(document.querySelectorAll('.roster-card'));
    expect(cards.map((c) => c.className)).toEqual([
      'roster-card roster-card--two-line type-auto',
      'roster-card roster-card--two-line type-manual',
      'roster-card roster-card--two-line type-temp',
    ]);
  });

  it('renders a "no bishopric wards" message when the principal holds none', () => {
    usePrincipalMock.mockReturnValue(principal([]));
    mockSeats([]);
    mockWardDoc(undefined);
    render(<BishopricRosterPage />);
    expect(screen.getByText(/no bishopric wards/i)).toBeInTheDocument();
  });

  describe('New Request header action', () => {
    it('renders a "New Request" button in the page header', () => {
      // Bishopric Roster is the post-login default for bishopric
      // principals (per `routing.defaultLandingFor`). The header
      // carries the New Request affordance — the sole entry point for
      // creating a request — which opens the modal on click. The
      // `bishopric-roster-new-request` testid lets the E2E suite target
      // this specific button.
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage />);
      const btn = screen.getByTestId('bishopric-roster-new-request');
      expect(btn).toBeInTheDocument();
      expect(btn).toHaveTextContent('New Request');
    });

    it('pre-selects the active ward as the request scope', () => {
      // The button forwards `scope=<activeWard>` so the New Request
      // modal lands on the ward the bishop was just looking at.
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage />);
      expect(screen.getByTestId('bishopric-roster-new-request')).toHaveAttribute(
        'data-scope',
        'CO',
      );
    });

    it('opens the New Request modal when the button is clicked (no route change)', async () => {
      const user = userEvent.setup();
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage />);
      expect(screen.queryByTestId('new-request-dialog-open')).toBeNull();
      await user.click(screen.getByTestId('bishopric-roster-new-request'));
      expect(screen.getByTestId('new-request-dialog-open')).toBeInTheDocument();
    });

    it('does not render the New Request action when the principal has no bishopric wards', () => {
      // The zero-ward early return path has no header to attach an
      // action to, and the bishopric-with-no-wards copy is the
      // operator-facing message — no New Request button there.
      usePrincipalMock.mockReturnValue(principal([]));
      mockSeats([]);
      mockWardDoc(undefined);
      render(<BishopricRosterPage />);
      expect(screen.queryByTestId('bishopric-roster-new-request')).toBeNull();
    });
  });

  describe('pending requests surfaced inline', () => {
    it('hides the Outstanding Requests section when there are no pending adds', () => {
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([
        makeSeat({ member_canonical: 'a@x.com', member_email: 'a@x.com', member_name: 'Alice' }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      mockPendingRequests([]);
      render(<BishopricRosterPage />);
      expect(screen.queryByTestId('roster-pending-adds-section')).toBeNull();
      // No card carries the pending-removal class.
      expect(document.querySelector('.has-removal-pending')).toBeNull();
    });

    it('shows an Outstanding Requests card with a Pending badge when an add is pending for the scope', () => {
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      mockPendingRequests([
        makeRequest({
          request_id: 'r1',
          type: 'add_manual',
          scope: 'CO',
          member_canonical: 'newhire@x.com',
          member_email: 'newhire@x.com',
          member_name: 'New Hire',
        }),
      ]);
      render(<BishopricRosterPage />);
      expect(screen.getByTestId('roster-pending-adds-section')).toBeInTheDocument();
      expect(screen.getByText('New Hire')).toBeInTheDocument();
      expect(screen.getAllByTestId('pending-add-badge')).toHaveLength(1);
    });

    it('marks the matching roster card with a Pending Removal badge + has-removal-pending class', () => {
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([
        makeSeat({
          member_canonical: 'leaving@x.com',
          member_email: 'leaving@x.com',
          member_name: 'Leaving Soon',
          type: 'manual',
          callings: [],
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      mockPendingRequests([
        makeRequest({
          request_id: 'r1',
          type: 'remove',
          scope: 'CO',
          member_canonical: 'leaving@x.com',
          member_email: 'leaving@x.com',
        }),
      ]);
      render(<BishopricRosterPage />);
      expect(screen.getByTestId('pending-removal-badge-leaving@x.com')).toBeInTheDocument();
      const card = document.querySelector('[data-seat-id="leaving@x.com"]');
      expect(card?.className).toContain('has-removal-pending');
      // No new section because there are no pending adds, only a remove.
      expect(screen.queryByTestId('roster-pending-adds-section')).toBeNull();
    });

    it('applies both effects when a roster has a pending add AND a pending remove', () => {
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([
        makeSeat({
          member_canonical: 'leaving@x.com',
          member_email: 'leaving@x.com',
          member_name: 'Leaving Soon',
          type: 'manual',
          callings: [],
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      mockPendingRequests([
        makeRequest({
          request_id: 'r-add',
          type: 'add_manual',
          scope: 'CO',
          member_canonical: 'arriving@x.com',
          member_email: 'arriving@x.com',
          member_name: 'Arriving Soon',
        }),
        makeRequest({
          request_id: 'r-remove',
          type: 'remove',
          scope: 'CO',
          member_canonical: 'leaving@x.com',
          member_email: 'leaving@x.com',
        }),
      ]);
      render(<BishopricRosterPage />);
      expect(screen.getByTestId('roster-pending-adds-section')).toBeInTheDocument();
      expect(screen.getByText('Arriving Soon')).toBeInTheDocument();
      expect(screen.getByTestId('pending-removal-badge-leaving@x.com')).toBeInTheDocument();
    });
  });

  describe('per-row Remove affordance', () => {
    it('renders a Remove button next to every manual / temp seat', () => {
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([
        makeSeat({
          member_canonical: 'manual@x.com',
          member_email: 'manual@x.com',
          member_name: 'Manual Person',
          type: 'manual',
          callings: [],
        }),
        makeSeat({
          member_canonical: 'temp@x.com',
          member_email: 'temp@x.com',
          member_name: 'Temp Person',
          type: 'temp',
          callings: [],
          end_date: '2026-12-31',
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage />);
      expect(screen.getByTestId('remove-btn-manual@x.com')).toBeInTheDocument();
      expect(screen.getByTestId('remove-btn-temp@x.com')).toBeInTheDocument();
    });

    it('does not render a Remove button on auto seats', () => {
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([
        makeSeat({
          member_canonical: 'auto@x.com',
          member_email: 'auto@x.com',
          member_name: 'Auto Person',
          type: 'auto',
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage />);
      expect(screen.queryByTestId('remove-btn-auto@x.com')).toBeNull();
    });

    it('opens the removal confirmation dialog when Remove is clicked', async () => {
      const user = userEvent.setup();
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([
        makeSeat({
          member_canonical: 'leaving@x.com',
          member_email: 'leaving@x.com',
          member_name: 'Leaving Soon',
          type: 'manual',
          callings: [],
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage />);
      await user.click(screen.getByTestId('remove-btn-leaving@x.com'));
      expect(screen.getByTestId('removal-dialog-form')).toBeInTheDocument();
      expect(screen.getByTestId('removal-confirm')).toBeInTheDocument();
    });

    it('submits a remove request with the seat scope + member identity when confirmed', async () => {
      const user = userEvent.setup();
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([
        makeSeat({
          member_canonical: 'leaving@x.com',
          member_email: 'leaving@x.com',
          member_name: 'Leaving Soon',
          scope: 'CO',
          type: 'manual',
          callings: [],
          reason: 'sub teacher',
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage />);
      await user.click(screen.getByTestId('remove-btn-leaving@x.com'));
      await user.type(screen.getByTestId('removal-reason'), 'No longer needed');
      await user.click(screen.getByTestId('removal-confirm'));
      expect(submitMutateAsyncMock).toHaveBeenCalledTimes(1);
      expect(submitMutateAsyncMock).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'remove',
          scope: 'CO',
          member_email: 'leaving@x.com',
          member_name: 'Leaving Soon',
          reason: 'No longer needed',
        }),
      );
    });

    it('mixes auto + manual + temp seats and renders the button only on the non-auto rows (regression for staging report 2026-05-03)', () => {
      // Operator-reported "Remove button missing on manual + temp"
      // bug. Single render mixing all three seat types so a regression
      // that flips the gate (e.g. accidentally negating the
      // `seat.type === 'auto'` predicate, or gating on the wrong
      // field) trips this test the moment it lands.
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([
        makeSeat({
          member_canonical: 'auto@x.com',
          member_email: 'auto@x.com',
          member_name: 'Auto Person',
          type: 'auto',
          callings: ['Bishop'],
        }),
        makeSeat({
          member_canonical: 'manual@x.com',
          member_email: 'manual@x.com',
          member_name: 'Manual Person',
          type: 'manual',
          callings: [],
          reason: 'sub teacher',
        }),
        makeSeat({
          member_canonical: 'temp@x.com',
          member_email: 'temp@x.com',
          member_name: 'Temp Person',
          type: 'temp',
          callings: [],
          start_date: '2026-05-01',
          end_date: '2026-12-31',
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage />);
      // Auto row: no button.
      expect(screen.queryByTestId('remove-btn-auto@x.com')).toBeNull();
      // Manual + temp rows: button present.
      expect(screen.getByTestId('remove-btn-manual@x.com')).toBeInTheDocument();
      expect(screen.getByTestId('remove-btn-temp@x.com')).toBeInTheDocument();
      // And every rendered Remove button is visible (not display:none /
      // hidden via aria-hidden) — catches a regression where the
      // button renders but is suppressed.
      for (const btn of [
        screen.getByTestId('remove-btn-manual@x.com'),
        screen.getByTestId('remove-btn-temp@x.com'),
      ]) {
        expect(btn).toBeVisible();
      }
    });

    it('replaces the Remove button with a Removal pending badge once a remove is in flight', () => {
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([
        makeSeat({
          member_canonical: 'leaving@x.com',
          member_email: 'leaving@x.com',
          member_name: 'Leaving Soon',
          type: 'manual',
          callings: [],
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      mockPendingRemoveFor('leaving@x.com');
      render(<BishopricRosterPage />);
      expect(screen.queryByTestId('remove-btn-leaving@x.com')).toBeNull();
      expect(screen.getByTestId('removal-pending-leaving@x.com')).toBeInTheDocument();
    });

    it('hides the Remove button on rows whose scope the principal lacks authority for (multi-ward bishopric viewing the wrong ward)', () => {
      // Bishopric of CO is on the CO roster. We seed a seat with
      // `scope='GE'` (an unrelated ward — should never show up via
      // the live query, but the partition test guards the gate even
      // if a stale doc slips through). The button should be absent.
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([
        makeSeat({
          scope: 'GE',
          member_canonical: 'wrongward@x.com',
          member_email: 'wrongward@x.com',
          member_name: 'Wrong Ward Person',
          type: 'manual',
          callings: [],
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage />);
      expect(screen.queryByTestId('remove-btn-wrongward@x.com')).toBeNull();
    });
  });

  describe('per-row Edit affordance', () => {
    it('renders an Edit button on every ward-scope seat (auto / manual / temp) for the ward bishopric', () => {
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([
        makeSeat({
          member_canonical: 'auto@x.com',
          member_email: 'auto@x.com',
          member_name: 'Auto Person',
          type: 'auto',
          callings: ['Bishop'],
          scope: 'CO',
        }),
        makeSeat({
          member_canonical: 'manual@x.com',
          member_email: 'manual@x.com',
          member_name: 'Manual Person',
          type: 'manual',
          callings: [],
          scope: 'CO',
        }),
        makeSeat({
          member_canonical: 'temp@x.com',
          member_email: 'temp@x.com',
          member_name: 'Temp Person',
          type: 'temp',
          callings: [],
          scope: 'CO',
          start_date: '2026-05-01',
          end_date: '2026-12-31',
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage />);
      expect(screen.getByTestId('edit-btn-auto@x.com')).toBeInTheDocument();
      expect(screen.getByTestId('edit-btn-manual@x.com')).toBeInTheDocument();
      expect(screen.getByTestId('edit-btn-temp@x.com')).toBeInTheDocument();
    });

    it('hides the Edit button on rows whose scope the principal lacks authority for', () => {
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([
        makeSeat({
          scope: 'GE',
          member_canonical: 'wrongward@x.com',
          member_email: 'wrongward@x.com',
          member_name: 'Wrong Ward Person',
          type: 'manual',
          callings: [],
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage />);
      expect(screen.queryByTestId('edit-btn-wrongward@x.com')).toBeNull();
    });

    it('opens the edit dialog when Edit is clicked', async () => {
      const user = userEvent.setup();
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([
        makeSeat({
          member_canonical: 'manual@x.com',
          member_email: 'manual@x.com',
          member_name: 'Manual Person',
          type: 'manual',
          callings: [],
          scope: 'CO',
          reason: 'sub teacher',
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage />);
      await user.click(screen.getByTestId('edit-btn-manual@x.com'));
      expect(screen.getByTestId('edit-seat-dialog-form')).toBeInTheDocument();
    });
  });

  // T-43 Phase B AC #3 — broadened inclusion on Bishopric Roster.
  describe('Phase B broadened inclusion (T-43 AC #3)', () => {
    it("AC #3: a seat with primary scope='stake' and a CO duplicate appears on CO's bishopric roster (single row, columns reflect the duplicate)", () => {
      usePrincipalMock.mockReturnValue(principal(['CO']));
      const NOW = { seconds: 0, nanoseconds: 0, toDate: () => new Date(), toMillis: () => 0 };
      mockSeats([
        makeSeat({
          scope: 'stake',
          type: 'auto',
          member_canonical: 'cross@x.com',
          member_email: 'cross@x.com',
          member_name: 'Cross Person',
          callings: ['Stake Clerk'],
          duplicate_grants: [
            {
              scope: 'CO',
              type: 'auto',
              callings: ['Bishop'],
              building_names: ['CO Building'],
              detected_at: NOW,
            },
          ],
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage />);
      // Single row.
      const cards = document.querySelectorAll('[data-seat-id="cross@x.com"]');
      expect(cards).toHaveLength(1);
      // Calling text reflects the CO duplicate (Bishop), not the
      // stake primary (Stake Clerk).
      expect(screen.getByText(/Bishop/)).toBeInTheDocument();
      expect(screen.queryByText(/Stake Clerk/)).toBeNull();
    });

    // T-43 reviewer fix: a person can hold multiple grants at the
    // same scope (e.g. a home-site CO duplicate AND a foreign-site
    // CO duplicate alongside a stake primary). The per-scope picker
    // is deterministic: home-site beats foreign-site so Maple's
    // roster renders the local grant.
    // Operator-reported same-scope collapse on the ward roster: a
    // primary at scope CO with a same-scope DuplicateGrant naming
    // additional buildings renders ONE row whose `building_names` is
    // the union. An auto-primary that absorbed same-scope duplicates
    // renders the "edited" badge variant on every surface (per-type
    // rule: auto → edited, manual/temp → duplicate), with the single
    // unified manual-grant tooltip.
    it('collapses a same-scope DuplicateGrant into the row, unions buildings, and shows the Edited badge (auto primary)', () => {
      usePrincipalMock.mockReturnValue(principal(['MH']));
      const NOW = { seconds: 0, nanoseconds: 0, toDate: () => new Date(), toMillis: () => 0 };
      mockSeats([
        makeSeat({
          scope: 'MH',
          type: 'auto',
          callings: ['Bishop'],
          member_canonical: 'user2@example.com',
          member_email: 'user2@example.com',
          member_name: 'Test User Two',
          kindoo_site_id: null,
          building_names: ['Jamboree'],
          duplicate_grants: [
            {
              scope: 'MH',
              type: 'manual',
              kindoo_site_id: null,
              reason: 'Activities Committee Chair',
              building_names: ['Lexington', 'Jamboree', 'Monument'],
              detected_at: NOW,
            },
          ],
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'MH', seat_cap: 20 }));
      render(<BishopricRosterPage initialWard="MH" />);
      const cards = document.querySelectorAll('[data-seat-id="user2@example.com"]');
      expect(cards).toHaveLength(1);
      const row = cards[0] as HTMLElement;
      // Union of buildings, primary-first order.
      expect(row.textContent).toContain('Jamboree');
      expect(row.textContent).toContain('Lexington');
      expect(row.textContent).toContain('Monument');
      // Edited badge (auto-primary variant) + unified tooltip copy.
      const badge = screen.getByTestId('grant-duplicate-badge-user2@example.com');
      expect(badge).toBeInTheDocument();
      expect(badge.textContent).toBe('edited');
      expect(badge.getAttribute('title')).toBe(
        'This user was manually granted access to additional buildings.',
      );
    });

    // Regression guard: a manual primary with a same-scope DuplicateGrant
    // keeps the old "duplicate" label + tooltip on the Bishopric Roster.
    // The "Edited" variant is auto-primary only — manual primaries don't
    // carry an LCR-derived "calling" baseline to be edited against.
    it('keeps the Duplicate badge (not Edited) when a manual primary has same-scope duplicates', () => {
      usePrincipalMock.mockReturnValue(principal(['CO']));
      const NOW = { seconds: 0, nanoseconds: 0, toDate: () => new Date(), toMillis: () => 0 };
      mockSeats([
        makeSeat({
          scope: 'CO',
          type: 'manual',
          callings: [],
          member_canonical: 'manprim@x.com',
          member_email: 'manprim@x.com',
          member_name: 'Manual Primary',
          kindoo_site_id: null,
          reason: 'Activities chair',
          building_names: ['Primary Bldg'],
          duplicate_grants: [
            {
              scope: 'CO',
              type: 'manual',
              kindoo_site_id: null,
              reason: 'Extra access',
              building_names: ['Extra Bldg'],
              detected_at: NOW,
            },
          ],
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage initialWard="CO" />);
      const badge = screen.getByTestId('grant-duplicate-badge-manprim@x.com');
      expect(badge).toBeInTheDocument();
      expect(badge.textContent).toBe('duplicate');
      expect(badge.getAttribute('title')).toBe(
        'This user was manually granted access to additional buildings.',
      );
    });

    // Regression guard: a row without same-scope duplicates does NOT
    // render the Duplicate badge (the badge is gated on
    // `hasSameScopeDuplicates`).
    it('does not render the Duplicate badge on rows without same-scope duplicates', () => {
      usePrincipalMock.mockReturnValue(principal(['CO']));
      mockSeats([
        makeSeat({
          scope: 'CO',
          member_canonical: 'plain@x.com',
          member_email: 'plain@x.com',
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage initialWard="CO" />);
      expect(screen.queryByTestId('grant-duplicate-badge-plain@x.com')).toBeNull();
    });

    it('renders the home-site duplicate (not the foreign-site one) when both share the same scope', () => {
      usePrincipalMock.mockReturnValue(principal(['CO']));
      const NOW = { seconds: 0, nanoseconds: 0, toDate: () => new Date(), toMillis: () => 0 };
      mockSeats([
        makeSeat({
          scope: 'stake',
          type: 'auto',
          kindoo_site_id: null,
          member_canonical: 'multi@x.com',
          member_email: 'multi@x.com',
          member_name: 'Multi Grant',
          callings: ['Stake Clerk'],
          duplicate_grants: [
            {
              scope: 'CO',
              type: 'auto',
              kindoo_site_id: 'east-stake',
              callings: ['Foreign Calling'],
              building_names: ['East Building'],
              detected_at: NOW,
            },
            {
              scope: 'CO',
              type: 'auto',
              kindoo_site_id: null,
              callings: ['Home Calling'],
              building_names: ['CO Building'],
              detected_at: NOW,
            },
          ],
        }),
      ]);
      mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
      render(<BishopricRosterPage initialWard="CO" />);
      const cards = document.querySelectorAll('[data-seat-id="multi@x.com"]');
      expect(cards).toHaveLength(1);
      // The home-site CO duplicate wins → Home Calling is shown,
      // Foreign Calling and Stake Clerk are not.
      expect(screen.getByText(/Home Calling/)).toBeInTheDocument();
      expect(screen.queryByText(/Foreign Calling/)).toBeNull();
      expect(screen.queryByText(/Stake Clerk/)).toBeNull();
    });
  });
});

describe('<BishopricRosterPage /> — Kindoo Sites label (spec §15)', () => {
  // Ward seats render a small foreign-site badge near the seat-type
  // badge when the ward's `kindoo_site_id` points at a non-home site.
  // Home / stake / unknown-ward → no badge.

  function mockStakeWards(wardDocs: Ward[]) {
    useStakeWardsMock.mockReturnValue({
      data: wardDocs,
      error: null,
      status: 'success',
      isPending: false,
      isLoading: false,
      isSuccess: true,
      isError: false,
      isFetching: false,
      fetchStatus: 'idle',
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function mockStakeBuildings(buildings: any[]) {
    useStakeBuildingsMock.mockReturnValue({
      data: buildings,
      error: null,
      status: 'success',
      isPending: false,
      isLoading: false,
      isSuccess: true,
      isError: false,
      isFetching: false,
      fetchStatus: 'idle',
    });
  }

  function mockKindooSites(sites: Array<{ id: string; display_name: string }>) {
    useKindooSitesMock.mockReturnValue({
      data: sites.map((s) => ({
        id: s.id,
        display_name: s.display_name,
        kindoo_expected_site_name: '',
        created_at: { seconds: 0, nanoseconds: 0, toDate: () => new Date(), toMillis: () => 0 },
        last_modified_at: {
          seconds: 0,
          nanoseconds: 0,
          toDate: () => new Date(),
          toMillis: () => 0,
        },
        lastActor: { email: 'a@b.c', canonical: 'a@b.c' },
      })),
      error: null,
      status: 'success',
      isPending: false,
      isLoading: false,
      isSuccess: true,
      isError: false,
      isFetching: false,
      fetchStatus: 'idle',
    });
  }

  it('renders the foreign-site badge on a ward seat whose ward building is on a foreign site', () => {
    usePrincipalMock.mockReturnValue(principal(['FN']));
    mockSeats([
      makeSeat({
        member_canonical: 'a@x.com',
        member_email: 'a@x.com',
        member_name: 'Alpha',
        scope: 'FN',
      }),
    ]);
    mockWardDoc(makeWard({ ward_code: 'FN', ward_name: 'Pine', seat_cap: 20 }));
    mockStakeWards([
      makeWard({ ward_code: 'FN', ward_name: 'Pine', building_name: 'Pine Building' }),
    ]);
    mockStakeBuildings([
      { building_id: 'pine', building_name: 'Pine Building', kindoo_site_id: 'foreign-1' },
    ]);
    mockKindooSites([{ id: 'foreign-1', display_name: 'East Stake (Pine)' }]);
    render(<BishopricRosterPage initialWard="FN" />);
    expect(screen.getByTestId('kindoo-site-badge-a@x.com')).toHaveTextContent('East Stake (Pine)');
  });

  it('omits the foreign-site badge when the ward building is on the home site', () => {
    usePrincipalMock.mockReturnValue(principal(['CO']));
    mockSeats([
      makeSeat({
        member_canonical: 'a@x.com',
        member_email: 'a@x.com',
        member_name: 'Alpha',
        scope: 'CO',
      }),
    ]);
    mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
    mockStakeWards([makeWard({ ward_code: 'CO', building_name: 'Maple Building' })]);
    mockStakeBuildings([
      { building_id: 'maple', building_name: 'Maple Building', kindoo_site_id: null },
    ]);
    mockKindooSites([{ id: 'foreign-1', display_name: 'East Stake (Pine)' }]);
    render(<BishopricRosterPage initialWard="CO" />);
    expect(screen.queryByTestId('kindoo-site-badge-a@x.com')).toBeNull();
  });
});

describe('<BishopricRosterPage /> — limited app access (D25)', () => {
  // A limited bishopric member's authority stops at temp seats. The
  // roster must not offer Edit or Remove on the durable rows at all —
  // the rules would reject those submits.

  function threeSeatTypes() {
    return [
      makeSeat({
        member_canonical: 'auto@x.com',
        member_email: 'auto@x.com',
        member_name: 'Auto Person',
        type: 'auto',
        callings: ['Bishop'],
        scope: 'CO',
      }),
      makeSeat({
        member_canonical: 'manual@x.com',
        member_email: 'manual@x.com',
        member_name: 'Manual Person',
        type: 'manual',
        callings: [],
        scope: 'CO',
      }),
      makeSeat({
        member_canonical: 'temp@x.com',
        member_email: 'temp@x.com',
        member_name: 'Temp Person',
        type: 'temp',
        callings: [],
        scope: 'CO',
        start_date: '2026-05-01',
        end_date: '2026-06-01',
      }),
    ];
  }

  it('shows neither Edit nor Remove on auto and manual rows, but both on the temp row', () => {
    usePrincipalMock.mockReturnValue(principal(['CO'], { limited: true }));
    mockSeats(threeSeatTypes());
    mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
    render(<BishopricRosterPage />);

    expect(screen.queryByTestId('edit-btn-auto@x.com')).toBeNull();
    expect(screen.queryByTestId('remove-btn-auto@x.com')).toBeNull();

    expect(screen.queryByTestId('edit-btn-manual@x.com')).toBeNull();
    expect(screen.queryByTestId('remove-btn-manual@x.com')).toBeNull();

    expect(screen.getByTestId('edit-btn-temp@x.com')).toBeInTheDocument();
    expect(screen.getByTestId('remove-btn-temp@x.com')).toBeInTheDocument();
  });

  it('regression — a NON-limited bishopric keeps Edit on all three and Remove on the non-auto rows', () => {
    usePrincipalMock.mockReturnValue(principal(['CO']));
    mockSeats(threeSeatTypes());
    mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
    render(<BishopricRosterPage />);

    expect(screen.getByTestId('edit-btn-auto@x.com')).toBeInTheDocument();
    expect(screen.getByTestId('edit-btn-manual@x.com')).toBeInTheDocument();
    expect(screen.getByTestId('edit-btn-temp@x.com')).toBeInTheDocument();

    // Auto rows have never carried Remove — LCR owns them.
    expect(screen.queryByTestId('remove-btn-auto@x.com')).toBeNull();
    expect(screen.getByTestId('remove-btn-manual@x.com')).toBeInTheDocument();
    expect(screen.getByTestId('remove-btn-temp@x.com')).toBeInTheDocument();
  });
});

// ---- Expired temp grants (spec §7) ----------------------------------
//
// Kindoo ends a temp user's access on the end date; the SBA seat only
// goes away when a manager's next Sync clears it. Wards were reading
// that gap as a seat needing cleanup and filing remove requests for it.
// The row stays, marked and explained; the Remove button doesn't.
//
// Clock is pinned to 2026-05-20 by the file-level `beforeEach`.

describe('<BishopricRosterPage /> — expired temp seats (spec §7)', () => {
  const expiredTemp = () =>
    makeSeat({
      member_canonical: 'expired@x.com',
      member_email: 'expired@x.com',
      member_name: 'Expired Person',
      type: 'temp',
      callings: [],
      scope: 'CO',
      start_date: '2026-05-01',
      end_date: '2026-05-14',
    });

  const liveTemp = () =>
    makeSeat({
      member_canonical: 'live@x.com',
      member_email: 'live@x.com',
      member_name: 'Live Person',
      type: 'temp',
      callings: [],
      scope: 'CO',
      start_date: '2026-05-01',
      end_date: '2026-06-30',
    });

  it('withholds Remove on a temp seat whose end date has passed, and says why', () => {
    usePrincipalMock.mockReturnValue(principal(['CO']));
    mockSeats([expiredTemp()]);
    mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
    render(<BishopricRosterPage />);

    expect(screen.queryByTestId('remove-btn-expired@x.com')).toBeNull();
    expect(screen.getByTestId('expired-badge-expired@x.com')).toBeInTheDocument();
    expect(screen.getByText(/no request needed/i)).toBeInTheDocument();
  });

  it('keeps Remove when the seat has another grant — Sync will never reap this one', () => {
    // `sba-only` fires only when the member has no Kindoo user at all
    // (detector.ts). A second grant keeps them present, so the expired
    // grant would sit in SBA forever with no remedy if Remove were
    // withheld — and the note would promise a Sync that never comes.
    usePrincipalMock.mockReturnValue(principal(['CO']));
    mockSeats([
      makeSeat({
        member_canonical: 'multi@x.com',
        member_email: 'multi@x.com',
        member_name: 'Multi Grant',
        type: 'temp',
        callings: [],
        scope: 'CO',
        start_date: '2026-05-01',
        end_date: '2026-05-14',
        duplicate_grants: [
          {
            scope: 'GE',
            type: 'manual',
            building_names: ['Cedar Building'],
            detected_at: { seconds: 0, nanoseconds: 0 },
          } as never,
        ],
      }),
    ]);
    mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
    render(<BishopricRosterPage />);

    // Still badged — it IS expired, and that is worth saying.
    expect(screen.getByTestId('expired-badge-multi@x.com')).toBeInTheDocument();
    // ...but Remove survives, and the note does not fire beside it.
    expect(screen.getByTestId('remove-btn-multi@x.com')).toBeInTheDocument();
    expect(screen.queryByText(/no request needed/i)).toBeNull();
  });

  it('withholds Edit as well — there is no editing a Kindoo record that is gone', () => {
    usePrincipalMock.mockReturnValue(principal(['CO']));
    mockSeats([expiredTemp()]);
    mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
    render(<BishopricRosterPage />);

    expect(screen.queryByTestId('edit-btn-expired@x.com')).toBeNull();
  });

  it('still renders the row — a seat that vanished would be its own confusion', () => {
    usePrincipalMock.mockReturnValue(principal(['CO']));
    mockSeats([expiredTemp()]);
    mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
    render(<BishopricRosterPage />);

    expect(screen.getByText('Expired Person')).toBeInTheDocument();
    // ...and it still counts against the ward's cap until Sync clears it.
    expect(screen.getByText(/1 \/ 20 seats used/)).toBeInTheDocument();
  });

  it('leaves a temp seat still inside its window alone', () => {
    usePrincipalMock.mockReturnValue(principal(['CO']));
    mockSeats([liveTemp()]);
    mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
    render(<BishopricRosterPage />);

    expect(screen.getByTestId('remove-btn-live@x.com')).toBeInTheDocument();
    expect(screen.getByTestId('edit-btn-live@x.com')).toBeInTheDocument();
    expect(screen.queryByTestId('expired-badge-live@x.com')).toBeNull();
  });

  it('holds the seat THROUGH its end date — expiry starts the day after', () => {
    usePrincipalMock.mockReturnValue(principal(['CO']));
    mockSeats([
      makeSeat({
        member_canonical: 'endstoday@x.com',
        member_email: 'endstoday@x.com',
        member_name: 'Ends Today',
        type: 'temp',
        callings: [],
        scope: 'CO',
        start_date: '2026-05-01',
        end_date: '2026-05-20',
      }),
    ]);
    mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
    render(<BishopricRosterPage />);

    expect(screen.getByTestId('remove-btn-endstoday@x.com')).toBeInTheDocument();
    expect(screen.queryByTestId('expired-badge-endstoday@x.com')).toBeNull();
  });

  it('withholds the note when a remove is already in flight — the badge would contradict it', () => {
    usePrincipalMock.mockReturnValue(principal(['CO']));
    mockSeats([expiredTemp()]);
    mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
    mockPendingRequests([
      makeRequest({
        request_id: 'r-remove-expired',
        type: 'remove',
        scope: 'CO',
        member_canonical: 'expired@x.com',
        member_email: 'expired@x.com',
      }),
    ]);
    render(<BishopricRosterPage />);

    // Both states are true and both are marked...
    expect(screen.getByTestId('expired-badge-expired@x.com')).toBeInTheDocument();
    expect(screen.getByTestId('pending-removal-badge-expired@x.com')).toBeInTheDocument();
    // ...but "no request needed" beside a pending request the ward just
    // filed reads as a rebuke. The badge carries it instead.
    expect(screen.queryByText(/no request needed/i)).toBeNull();
  });

  it('keeps Remove for a Kindoo Manager — they are the one who can act on it', () => {
    usePrincipalMock.mockReturnValue(principal(['CO'], { manager: true }));
    mockSeats([expiredTemp()]);
    mockWardDoc(makeWard({ ward_code: 'CO', seat_cap: 20 }));
    render(<BishopricRosterPage />);

    expect(screen.getByTestId('remove-btn-expired@x.com')).toBeInTheDocument();
    // Edit is withheld from THEM too, and unlike Remove it is not
    // narrowed to the single-grant shape: Kindoo drops the temp
    // AccessSchedule at expiry, so an `edit_temp` would re-add it rather
    // than change anything. Re-granting is a new `add_temp`.
    expect(screen.queryByTestId('edit-btn-expired@x.com')).toBeNull();
    // Marked for them too, but without the note that contradicts the
    // button sitting next to it.
    expect(screen.getByTestId('expired-badge-expired@x.com')).toBeInTheDocument();
    expect(screen.queryByText(/no request needed/i)).toBeNull();
  });
});
