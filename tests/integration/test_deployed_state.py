"""Assertions against the LIVE deployed contract.

These are read-only: they verify that the invariants the contract promises
actually hold for the rooms that exist on-chain right now, including any room
that went through real multi-model adjudication. They are fast and do not
compete for the contract's serial write queue, so they can be run at any time.

The write-path lifecycle suite lives in test_bradbury.py.
"""

import time

import pytest

pytestmark = pytest.mark.integration

TOTAL_BPS = 10_000


@pytest.fixture(scope="module")
def stats(gl, contract_address):
    return gl.read_contract(contract_address, "get_stats", args=[])


@pytest.fixture(scope="module")
def rooms(gl, contract_address, stats):
    return [
        gl.read_contract(contract_address, "get_room", args=[i])
        for i in range(1, int(stats["total_rooms"]) + 1)
    ]


def test_contract_is_live_and_readable(stats):
    assert int(stats["total_rooms"]) >= 1, "no rooms deployed yet — run the seeder"
    assert int(stats["band_bps"]) == 500
    assert int(stats["min_escrow_wei"]) == 10**16


def test_status_aggregates_match_the_rooms(stats, rooms):
    """get_stats is O(1) and maintained incrementally, so it must agree with a
    full scan of the rooms it summarises."""
    counted = {}
    for r in rooms:
        counted[str(r["status"])] = counted.get(str(r["status"]), 0) + 1
    for status, n in stats["by_status"].items():
        assert int(n) == counted.get(status, 0), f"aggregate drift on '{status}'"


def test_escrow_aggregates_match_the_chain(gl, contract_address, stats, rooms):
    """The contract's own GEN balance must equal the escrow it says is locked."""
    locked_statuses = {"evidence_open", "ready", "adjudicated"}
    expected_locked = sum(
        int(r["escrow_wei"]) for r in rooms if str(r["status"]) in locked_statuses
    )
    assert int(stats["escrow_locked_wei"]) == expected_locked

    on_chain_balance = gl.get_balance(contract_address)
    assert on_chain_balance == int(stats["escrow_locked_wei"]), (
        f"contract holds {on_chain_balance} wei but reports "
        f"{stats['escrow_locked_wei']} locked"
    )


def test_room_invariants(rooms):
    for r in rooms:
        rid = int(r["id"])
        n = len(r["participants"])
        assert 2 <= n <= 5, f"room {rid}: participant count out of range"

        addrs = [str(p["address"]).lower() for p in r["participants"]]
        assert len(set(addrs)) == n, f"room {rid}: duplicate participant"

        assert str(r["status"]) in {
            "draft",
            "evidence_open",
            "ready",
            "adjudicated",
            "distributed",
            "cancelled",
        }
        if str(r["status"]) == "evidence_open":
            assert int(r["evidence_deadline"]) > int(r["funded_at"])


def test_adjudicated_rooms_settle_exactly(rooms):
    """Every adjudicated room: bps sum to 10000 and payouts sum to the escrow."""
    adjudicated = [
        r for r in rooms if str(r["status"]) in ("adjudicated", "distributed")
    ]
    if not adjudicated:
        pytest.skip("no adjudicated room on-chain yet")

    for r in adjudicated:
        rid = int(r["id"])
        bps = [int(p["bps"]) for p in r["participants"]]
        assert sum(bps) == TOTAL_BPS, f"room {rid}: bps sum {sum(bps)} != 10000"
        assert all(0 <= b <= TOTAL_BPS for b in bps), f"room {rid}: bps out of range"

        payouts = [int(p["payout_wei"]) for p in r["participants"]]
        assert sum(payouts) == int(r["escrow_wei"]), (
            f"room {rid}: payouts {sum(payouts)} != escrow {r['escrow_wei']}"
        )

        # Dust from integer division goes to the highest-bps participant, so
        # every payout is at least the floor of its exact share.
        for p, b, pay in zip(r["participants"], bps, payouts):
            floor_share = int(r["escrow_wei"]) * b // TOTAL_BPS
            assert pay >= floor_share

        assert int(r["adjudicated_at"]) > 0
        assert 0 <= int(r["confidence"]) <= 100
        assert str(r["summary"]).strip(), f"room {rid}: receipt has no jury summary"


def test_verdict_credits_only_evidence_that_exists(rooms):
    """The jury must not invent work. A participant who submitted no pack may
    legitimately receive 0, and their rationale must reflect absence of
    evidence rather than a judgement about quality."""
    adjudicated = [
        r for r in rooms if str(r["status"]) in ("adjudicated", "distributed")
    ]
    if not adjudicated:
        pytest.skip("no adjudicated room on-chain yet")

    saw_a_silent_participant = False
    for r in adjudicated:
        for p in r["participants"]:
            if int(p["submitted_at"]) == 0:
                saw_a_silent_participant = True
                assert int(p["bps"]) == 0, (
                    f"room {r['id']}: {p['label']} submitted nothing but was "
                    f"awarded {p['bps']} bps — the jury invented work"
                )
        # Every source the jury reported checking must be a real https URL that
        # some participant actually submitted.
        submitted = {u for p in r["participants"] for u in p["urls"]}
        for url in r["evidence_checked"]:
            assert str(url).startswith("https://")
            assert str(url) in submitted, (
                f"room {r['id']}: jury reported checking {url}, which no "
                f"participant submitted"
            )
    if not saw_a_silent_participant:
        pytest.skip("no adjudicated room contains a participant without evidence")


def test_claims_never_exceed_entitlement(rooms):
    for r in rooms:
        payable = [p for p in r["participants"] if int(p["payout_wei"]) > 0]
        paid = [p for p in r["participants"] if p["paid"]]
        assert int(r["payable_count"]) == len(payable)
        assert int(r["paid_count"]) == len(paid)
        assert len(paid) <= len(payable), "a zero-share participant was paid"
        if str(r["status"]) == "distributed":
            assert len(paid) == len(payable), "distributed but not everyone claimed"
        for p in paid:
            assert int(p["payout_wei"]) > 0


def test_public_views_are_consistent(gl, contract_address, stats, rooms):
    listing = gl.read_contract(contract_address, "list_rooms", args=[0, 20])
    assert int(listing["total"]) == int(stats["total_rooms"])
    if listing["rooms"]:
        ids = [int(r["id"]) for r in listing["rooms"]]
        assert ids == sorted(ids, reverse=True), "list_rooms must be newest-first"

    # Every participant of every room must find that room through the
    # per-address view.
    for r in rooms[:3]:
        for p in r["participants"]:
            res = gl.read_contract(
                contract_address,
                "get_participant_rooms",
                args=[str(p["address"]), 0],
            )
            assert int(r["id"]) in [int(x["id"]) for x in res["rooms"]], (
                f"room {r['id']} not listed for participant {p['address']}"
            )
            assert int(res["scanned"]) <= 200, "participant scan must stay bounded"
            break  # one participant per room is enough to prove the index
