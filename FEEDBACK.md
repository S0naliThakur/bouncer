# Feedback for the sponsors

Things we ran into while building Bouncer on Sepolia. Each one was found in a real transaction or simulation, not from reading alone.

## Bloxchain

**What worked well**

- The permission model fits an AI agent closely: a narrow requester role, a separate signer and broadcaster, and a recipient allowlist checked on-chain. A refused payment is a real revert with a clear reason (`TargetNotWhitelisted`), which makes a "rejected action" easy to show.
- Approving through a signed meta-transaction skips the time-lock, so a person can approve from their wallet without waiting a day.
- The docs are clear that a mined approval isn't a payment: the inner call can fail inside a successful transaction. The app reads the stored record's status after every approval because of this.
- The docs MCP server and the `.md` version of every page made it fast to check details.

**Problems and suggestions**

1. **`BasicAccount` refuses attached payments.** It reverts `executeWithPayment` and refuses payee allowlist entries. We found this only when the first payment reverted. We deployed our own account extending `Account`, linked to the official library deployments. A note on the `BasicAccount` page, or an official variant with payments enabled, would save time.
2. **The SDK has no wrapper for `executeWithPayment`,** although the function is in the shipped ABIs. We call it with viem, using ABIs compiled from our account contract, which extends `@bloxchain/contracts` 2.0.0.
3. **Reading records needs a role.** `getTransaction` and `getFunctionWhitelistTargets` revert unless the caller holds a role, so the app has to read them as the agent's address. Worth stating in the docs, or a public read option for dashboards.
4. **Plain ETH transfers: the docs and the contract disagree.** The Allowlists page says destinations are allowlist-checked; the contract says the native-transfer selector is "open … not whitelist-gated". We followed the contract and granted that permission to no role.
5. **ERC-20 transfers are checked against the token, not the recipient.** A role allowed to call `transfer(address,uint256)` can pay anyone. The docs mention this, but it is the easiest way to undo the whole guarantee, so a louder warning would help.
6. **Feature request: amount caps.** A per-payment or per-recipient limit on attached payments would let "pay automatically up to X" be enforced on-chain. Today it has to be off-chain policy.

## Uniswap

**What worked well**

- `QuoterV2` and `SwapRouter02.exactOutputSingle` on Sepolia were straightforward. Exact-output swaps let the payee receive exactly the amount owed, with the input capped by our contract.
- The official deployments file made the addresses easy to verify.

**Problems and suggestions**

1. **The Trading API doesn't route through pools created on testnet,** so we couldn't use it with our own mock-token pool. We used the v3 contracts directly. A way to test the Trading API against your own testnet pools would help.
2. **Testnet liquidity is thin,** so a demo needs its own pool. A short guide on creating and funding a Sepolia test pool would help builders.

## ENS (ENSv2)

**What worked well**

- A per-name subregistry made a family guest list natural: the app reads the registered and unregistered events, so the list lives on-chain.
- Payment-preference records (ENSIP-31) let each person's currency drive the Uniswap conversion.

**Problems and suggestions**

1. **Permissioned resolver: a setter role applies to a record key on every name, not one name.** Giving one person permission to set their own `payment-preference` let them set someone else's too (we checked by simulation, then revoked the grant). Per-name permissions, or a clear note in the docs, would help; today the safe choice is one resolver per person or guardian-only writes.
2. **The ENS CLI has no command for data records or for granting a setter role.** We encoded both calls ourselves.
