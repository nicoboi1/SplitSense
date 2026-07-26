"""Bradbury integration fixtures.

Requires: deployment.json at the repo root (created by web/scripts/deploy.mjs)
and ACCOUNT_PRIVATE_KEY in .env. Everything auto-skips when absent.

Participant burners are generated once and persisted (git-ignored) so reruns
reuse their gas. The deployer tops them up when they run low.
"""

import json
import os
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
DEPLOYMENT = ROOT / "deployment.json"
ACCOUNTS_FILE = ROOT / ".gen-test-accounts.json"

MIN_PARTICIPANT_WEI = 15 * 10**16  # 0.15 GEN keeps a participant running
TOPUP_WEI = 3 * 10**17  # 0.3 GEN per top-up


def _load_env_key() -> str | None:
    key = os.environ.get("ACCOUNT_PRIVATE_KEY")
    if key:
        return key
    env_file = ROOT / ".env"
    if not env_file.exists():
        return None
    for line in env_file.read_text().splitlines():
        if line.strip().startswith("ACCOUNT_PRIVATE_KEY="):
            val = line.split("=", 1)[1].strip()
            return val or None
    return None


@pytest.fixture(scope="session")
def deployment() -> dict:
    if not DEPLOYMENT.exists():
        pytest.skip("deployment.json not found — deploy to Bradbury first")
    return json.loads(DEPLOYMENT.read_text())


@pytest.fixture(scope="session")
def contract_address(deployment) -> str:
    addr = deployment.get("contractAddress")
    if not addr:
        pytest.skip("deployment.json has no contractAddress")
    return addr


@pytest.fixture(scope="session")
def deployer_key() -> str:
    key = _load_env_key()
    if not key or not key.startswith("0x") or len(key) != 66:
        pytest.skip("ACCOUNT_PRIVATE_KEY not configured in .env")
    return key


def _patch_gen_call_response_shape() -> None:
    """Compatibility shim for a node/SDK version skew.

    Current GenLayer nodes answer `gen_call` with `{"result": {"data": "<hex>"}}`,
    but genlayer-py 0.18 expects `{"result": "<hex>"}` and crashes with
    `can only concatenate str (not "dict") to str`. genlayer-js already handles
    the newer shape. Unwrap it before the SDK sees it; a plain string result is
    passed through untouched, so this is a no-op once the SDK catches up.
    """
    from genlayer_py.contracts import actions

    if getattr(actions, "_splitsense_shape_patch", False):
        return

    original = actions.read_contract

    def read_contract(self, *args, **kwargs):
        provider = self.provider
        raw_make_request = provider.make_request

        def make_request(method, params):
            response = raw_make_request(method, params)
            if method == "gen_call" and isinstance(response.get("result"), dict):
                response = {**response, "result": response["result"]["data"]}
            return response

        provider.make_request = make_request
        try:
            return original(self, *args, **kwargs)
        finally:
            provider.make_request = raw_make_request

    actions.read_contract = read_contract
    actions._splitsense_shape_patch = True


@pytest.fixture(scope="session")
def gl(deployer_key, deployment):
    """Client bound to whichever testnet deployment.json records.

    Both public GenLayer testnets report chain id 4221 but keep separate GenVM
    state, so the client must follow the network the contract actually lives on.
    """
    from genlayer_py import (
        create_account,
        create_client,
        testnet_asimov,
        testnet_bradbury,
    )

    _patch_gen_call_response_shape()
    key = str(deployment.get("networkKey", "bradbury")).lower()
    chain = testnet_asimov if key == "asimov" else testnet_bradbury
    account = create_account(deployer_key)
    client = create_client(chain=chain, account=account)
    # Bind the patched module-level function onto this client instance.
    from genlayer_py.contracts import actions

    client.read_contract = actions.read_contract.__get__(client, type(client))
    return client


@pytest.fixture(scope="session")
def deployer(gl):
    return gl.account


@pytest.fixture(scope="session")
def participants(gl):
    """Two persistent participant burners, topped up from the deployer."""
    from genlayer_py import create_account, generate_private_key

    def _gen() -> str:
        k = generate_private_key()
        if isinstance(k, bytes):
            return "0x" + k.hex()
        k = str(k)
        return k if k.startswith("0x") else "0x" + k

    if ACCOUNTS_FILE.exists():
        stored = json.loads(ACCOUNTS_FILE.read_text())
    else:
        stored = {"alice": _gen(), "bob": _gen()}
        ACCOUNTS_FILE.write_text(json.dumps(stored, indent=2))

    accounts = {name: create_account(pk) for name, pk in stored.items()}

    # top up gas from the deployer when needed
    for name, acct in accounts.items():
        bal = gl.get_balance(acct.address)
        if bal < MIN_PARTICIPANT_WEI:
            tx = gl.send_transaction(
                {
                    "from": gl.account.address,
                    "to": acct.address,
                    "value": TOPUP_WEI,
                }
            )
            gl.wait_for_transaction_receipt(tx)
    return accounts


def wait_write(gl, tx_hash, retries=60, interval=4000):
    """Wait for a write to reach ACCEPTED (reads settle there)."""
    from genlayer_py.types import TransactionStatus

    return gl.wait_for_transaction_receipt(
        tx_hash,
        status=TransactionStatus.ACCEPTED,
        interval=interval,
        retries=retries,
    )
