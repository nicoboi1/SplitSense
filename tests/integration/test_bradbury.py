"""SplitSense Bradbury integration tests — real consensus, real escrow.

Run order matters (a full lifecycle is expensive on the serial queue):
  1. full happy-path lifecycle with one real multi-LLM adjudication
  2. double-claim protection on the settled room
  3. guard checks on a second cheap room (no adjudication)

Evidence URLs point at small, stable public pages so every validator's
re-fetch stays fast (large bodies wedge the per-contract serial queue).
"""

import time

import pytest

from .conftest import wait_write

pytestmark = pytest.mark.integration

WINDOW_SECS = 900  # min window is 600
ESCROW_WEI = 2 * 10**16  # 0.02 GEN

CHARTER = (
    "Weigh shipped code and working demos 60%, documentation and project "
    "write-ups 40%. Credit only work that is visible in the evidence. A "
    "participant with no verifiable evidence receives 0."
)

EVIDENCE_ALICE = ["https://raw.githubusercontent.com/genlayerlabs/genlayer-py/main/README.md"]
EVIDENCE_BOB = ["https://example.com/"]


def _room(gl, addr, room_id):
    return gl.read_contract(addr, "get_room", args=[room_id])


class TestLifecycle:
    room_id: int | None = None

    def test_01_create_and_fund(self, gl, contract_address, deployer, participants):
        alice, bob = participants["alice"], participants["bob"]
        before = gl.read_contract(contract_address, "get_stats", args=[])
        tx = gl.write_contract(
            contract_address,
            "create_room",
            args=[
                "Farcaster mini-app sprint — prize split",
                CHARTER,
                [alice.address, bob.address],
                ["Alice", "Bob"],
                WINDOW_SECS,
            ],
        )
        wait_write(gl, tx)
        stats = gl.read_contract(contract_address, "get_stats", args=[])
        assert stats["total_rooms"] == before["total_rooms"] + 1
        TestLifecycle.room_id = stats["total_rooms"]

        room = _room(gl, contract_address, TestLifecycle.room_id)
        assert room["status"] == "draft"
        assert len(room["participants"]) == 2

        tx = gl.write_contract(
            contract_address,
            "fund",
            args=[TestLifecycle.room_id],
            value=ESCROW_WEI,
        )
        wait_write(gl, tx)
        room = _room(gl, contract_address, TestLifecycle.room_id)
        assert room["status"] == "evidence_open"
        assert room["escrow_wei"] == ESCROW_WEI
        assert room["evidence_deadline"] > room["funded_at"]

    def test_02_submit_evidence_and_ready(self, gl, contract_address, participants):
        rid = TestLifecycle.room_id
        assert rid, "lifecycle ordering broken"
        alice, bob = participants["alice"], participants["bob"]

        tx = gl.write_contract(
            contract_address,
            "submit_evidence",
            account=alice,
            args=[rid, EVIDENCE_ALICE, "Built the contract bindings and the SDK examples."],
        )
        wait_write(gl, tx)
        tx = gl.write_contract(
            contract_address,
            "submit_evidence",
            account=bob,
            args=[rid, EVIDENCE_BOB, "Wrote the launch notes and coordinated the demo."],
        )
        wait_write(gl, tx)

        room = _room(gl, contract_address, rid)
        packs = [p for p in room["participants"] if p["submitted_at"] > 0]
        assert len(packs) == 2

        for acct in (alice, bob):
            tx = gl.write_contract(
                contract_address, "mark_ready", account=acct, args=[rid]
            )
            wait_write(gl, tx)

        room = _room(gl, contract_address, rid)
        assert room["status"] == "ready"

    def test_03_adjudicate_real_consensus(self, gl, contract_address):
        """The core product moment: multi-LLM validators fetch the evidence,
        judge it against the charter, and agree on a bps vector."""
        rid = TestLifecycle.room_id
        assert rid
        tx = gl.write_contract(contract_address, "adjudicate", args=[rid])
        # consensus + validator re-fetches: allow up to ~12 minutes
        wait_write(gl, tx, retries=180, interval=4000)

        room = _room(gl, contract_address, rid)
        assert room["status"] == "adjudicated", (
            f"adjudication did not settle: {room['status']}"
        )
        bps = [p["bps"] for p in room["participants"]]
        assert sum(bps) == 10000
        payouts = [p["payout_wei"] for p in room["participants"]]
        assert sum(payouts) == ESCROW_WEI
        assert room["summary"], "receipt must carry a jury summary"
        assert room["evidence_checked"], "receipt must list verified evidence"

    def test_04_claims_and_distribution(self, gl, contract_address, participants):
        rid = TestLifecycle.room_id
        assert rid
        room = _room(gl, contract_address, rid)
        for name in ("alice", "bob"):
            acct = participants[name]
            me = next(
                p
                for p in room["participants"]
                if p["address"].lower() == acct.address.lower()
            )
            if me["payout_wei"] == 0:
                continue
            tx = gl.write_contract(contract_address, "claim", account=acct, args=[rid])
            wait_write(gl, tx)

        room = _room(gl, contract_address, rid)
        claimed = [p for p in room["participants"] if p["paid"]]
        payable = [p for p in room["participants"] if p["payout_wei"] > 0]
        assert len(claimed) == len(payable)
        assert room["status"] == "distributed"
        assert room["paid_count"] == len(payable)

    def test_05_double_claim_rejected(self, gl, contract_address, participants):
        """A second claim must revert and change nothing."""
        rid = TestLifecycle.room_id
        assert rid
        room_before = _room(gl, contract_address, rid)
        alice = participants["alice"]
        me = next(
            p
            for p in room_before["participants"]
            if p["address"].lower() == alice.address.lower()
        )
        if me["payout_wei"] == 0:
            pytest.skip("alice drew 0 bps in this run — nothing to double-claim")
        tx = gl.write_contract(contract_address, "claim", account=alice, args=[rid])
        try:
            wait_write(gl, tx, retries=30)
        except Exception:
            pass  # a revert may surface as a failed receipt — state check decides
        time.sleep(2)
        room_after = _room(gl, contract_address, rid)
        assert room_after["paid_count"] == room_before["paid_count"]
        assert room_after["status"] == "distributed"


class TestGuards:
    """Cheap deterministic guards on a throwaway room — no adjudication."""

    room_id: int | None = None

    def test_01_setup_room(self, gl, contract_address, participants):
        alice, bob = participants["alice"], participants["bob"]
        tx = gl.write_contract(
            contract_address,
            "create_room",
            args=[
                "Zine collab — revenue split",
                CHARTER,
                [alice.address, bob.address],
                ["Illustrator", "Writer"],
                WINDOW_SECS,
            ],
        )
        wait_write(gl, tx)
        stats = gl.read_contract(contract_address, "get_stats", args=[])
        TestGuards.room_id = stats["total_rooms"]

    def test_02_outsider_cannot_submit(self, gl, contract_address, deployer):
        """The deployer is not a participant in this room; funding first, then
        an outsider submit must leave the room untouched."""
        rid = TestGuards.room_id
        tx = gl.write_contract(
            contract_address, "fund", args=[rid], value=10**16
        )
        wait_write(gl, tx)

        tx = gl.write_contract(
            contract_address,
            "submit_evidence",
            args=[rid, ["https://example.com/"], "outsider pack"],
        )
        try:
            wait_write(gl, tx, retries=30)
        except Exception:
            pass
        room = _room(gl, contract_address, rid)
        assert all(p["submitted_at"] == 0 for p in room["participants"])

    def test_03_premature_adjudication_rejected(self, gl, contract_address):
        rid = TestGuards.room_id
        tx = gl.write_contract(contract_address, "adjudicate", args=[rid])
        try:
            wait_write(gl, tx, retries=30)
        except Exception:
            pass
        room = _room(gl, contract_address, rid)
        assert room["status"] == "evidence_open"  # nothing moved

    def test_04_cancel_refunds_initiator(self, gl, contract_address, deployer):
        rid = TestGuards.room_id
        tx = gl.write_contract(contract_address, "cancel", args=[rid])
        wait_write(gl, tx)
        room = _room(gl, contract_address, rid)
        assert room["status"] == "cancelled"
