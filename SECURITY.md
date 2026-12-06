# Security model

Bouncer runs on the Sepolia testnet with mock tokens. Nothing here holds real money.

The idea in one line: **the AI can be fooled, so the AI is not what protects the money.** The assistant reads a message and asks the family's account to pay. The account, a Bloxchain governed account, decides on-chain whether that payment is allowed at all.

## What the chain enforces

These hold even if the assistant is fooled and the hosted server is fully compromised.

- **Only people on the allowlist can be paid.** The assistant pays only through Bloxchain's attached-payment path, and Bloxchain checks the recipient against the account's on-chain recipient allowlist, both when the request is made and when it runs. Anyone else is refused with `TargetNotWhitelisted`.
- **No other way to move funds.** No role has permission for `transfer(address,uint256)` or for plain ETH transfers. Both would bypass the recipient check, so neither is granted (`contracts/script/lib/BouncerPolicy.sol`).
- **Nobody can request and approve a payment alone.** The agent can only request. The automatic approver can only sign approvals. The broadcaster can only submit what others signed. The `settle` operation does not support the combined request-and-approve action, so no later grant can enable it. This is tested in `contracts/test/fork/BouncerAccount.fork.t.sol`.
- **An invoice can't be paid twice.** `Settlement` records each invoice id and refuses a repeat.
- **Currency conversion is bounded.** The caller can't choose the Uniswap pool or fee tier; the owner set them. The input spent per unit of output is capped by an owner-set rate, and the swap output always returns to the account (`contracts/src/Settlement.sol`).
- **The spending allowance is fixed.** During setup the account approves `Settlement` for 10,000 mUSDC, then the `approve` permission is removed, so no role can approve another spender. A top-up is a deliberate owner action.
- **Minting is owner-only.** The mock tokens have no public faucet, so "can't get money out" means something.

## What is off-chain policy

Whether an allowed payment is paid automatically or waits for the guardian is decided by the app, not the chain (`app/src/lib/policy.ts`). A payment is automatic only when all of these hold:

- the request came from the signed-in guardian, never from a public message;
- the payee is on the allowlist and has an auto-approve limit in their ENS records, set by the guardian;
- the amount is within that limit, and within a daily automatic total of 1,000 USD;
- the amount is in USD, and the assistant raised no warning flags.

Bloxchain has no per-payment amount cap today, so these limits can't be enforced on-chain. If the server were compromised, an attacker holding its keys could approve payments that should have waited for the guardian. The money could still only go to people on the allowlist.

## Keys

The hosted app holds three keys, none of which can change the account's rules:

| Key | Can do | Can't do |
|---|---|---|
| Agent | Request a payment through `Settlement` | Approve, pay anyone off the allowlist, or change roles |
| Automatic approver | Sign approvals for `settle` | Request or submit transactions |
| Broadcaster | Submit signed approvals | Sign anything |

The owner and recovery keys are never given to the hosted app. The server reads only the owner's public address (`app/src/server/env.ts`). Changing the allowlist, the roles or the ENS records needs the owner's signature. Under Bloxchain's rules, ownership can only be transferred to the recovery address, and only the recovery key can start that transfer.

## The app

- **Guardian sign-in** uses Sign-In with Ethereum, for the owner's address only, in a sealed httpOnly cookie.
- **Public messages are limited** to 5 a minute and 30 a day per visitor, and 1,500 a day overall. Visitors are identified by a salted hash of their IP address; the IP itself is not stored.
- **Guardian messages are not shown publicly.** Only what the assistant understood, and what the chain did, are shown.
- **Security headers** include a strict Content Security Policy (`app/next.config.ts`).
- Environment variables are checked at startup, and secrets live only in `.env` and the host's settings, never in the repository.

## Known limits

- Automatic versus guardian approval is off-chain policy (see above).
- If saving a step fails right after a request is sent, the retry sends a second request. It can't pay twice, because both carry the same invoice id.
- Family members can't edit their own ENS records yet. On the deployed ENSv2 permissioned resolver, a permission to set a record key applies to that key on every name the resolver holds, so giving one person that permission would let them edit everyone's. Only the guardian writes these records.

## Reporting a problem

Please open an issue on this repository. This is a testnet hackathon project, so there are no real funds at risk.
