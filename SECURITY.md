# Security model

Bouncer runs on the Sepolia testnet with mock tokens. Nothing here holds real money.

The idea in one line: **the AI can be fooled, so the AI is not what protects the money.** The assistant reads a message and asks the family's account to pay. The account, a Bloxchain governed account, decides on-chain whether that payment is allowed at all.

Every family or team has its own account. The public demo family's account is run by the project; any guardian can create their own from the Your account page, and that account is owned by the guardian's wallet, not by us.

## What the chain enforces

These hold even if the assistant is fooled and the hosted server is fully compromised.

- **Only people on the allowlist can be paid.** The assistant pays only through Bloxchain's attached-payment path, and Bloxchain checks the recipient against the account's on-chain recipient allowlist, both when the request is made and when it runs. Anyone else is refused with `TargetNotWhitelisted`.
- **No other way to move funds.** No role has permission for `transfer(address,uint256)` or for plain ETH transfers. Both would bypass the recipient check, so neither is granted (`contracts/script/lib/BouncerPolicy.sol`).
- **Nobody can request and approve a payment alone.** The agent can only request. The automatic approver can only sign approvals. The broadcaster can only submit what others signed. The `settle` operation does not support the combined request-and-approve action, so no later grant can enable it. This is tested in `contracts/test/fork/BouncerAccount.fork.t.sol`.
- **An invoice can't be paid twice.** `Settlement` records each invoice id and refuses a repeat.
- **Currency conversion is bounded.** The caller can't choose the Uniswap pool or fee tier; the owner set them. The input spent per unit of output is capped by an owner-set rate, and the swap output always returns to the account (`contracts/src/Settlement.sol`).
- **The spending allowance is fixed.** During setup the account approves its own `Settlement` for 10,000 mUSDC, then the `approve` permission is removed, so no role can approve another spender. A top-up is a deliberate owner action.
- **Minting is owner-only.** The mock tokens have no public faucet, so "can't get money out" means something.

## Self-serve families

A guardian's account is set up by the server, but every rule in it is signed by the guardian's wallet.

- **The guardian owns the account.** The server deploys `BouncerAccount` with the guardian as owner and a backup address of their choice as recovery, plus a `Settlement` that only that account can call. The broadcaster key is the account's broadcaster, nothing more.
- **Each setup step is the guardian's signature.** The steps (payment rules, roles, the bounded allowance) come from `FamilySetup`, a stateless contract that returns exactly what `BouncerPolicy` builds for the demo family. The guardian's wallet signs each one; the server checks the signed step is the expected one before paying gas to submit it, and the account verifies the signature again. A new account pays nobody until the guardian adds someone.
- **Adding a person is the guardian's signature too.** The account's allowlist only changes through a guardian-signed step (`app/src/server/families.ts`).
- **Each family's records stay with the guardian.** A new person gets a name `<name>.team.getbouncer.eth` owned by the guardian, pointing at a new ENS resolver whose only admin is the guardian. The server deploys the resolver and writes the first records in the same transaction, and keeps no permission on it afterwards. The server's only ENS permission is to register new names under `team.getbouncer.eth`, and ENSv2 refuses to register a name that is already taken, so it can't take over anyone's name or change anyone's records.
- **Families are isolated in the app.** A family's payments use its own account; its guest list is only the names its guardian owns, so another guardian can't set the limit or currency for this family's payees; its daily automatic budget is its own; and its held payments can only be approved by its own guardian's signature (`app/src/server/pipeline.db.test.ts`).

## What is off-chain policy

Whether an allowed payment is paid automatically or waits for the guardian is decided by the app, not the chain (`app/src/lib/policy.ts`). A payment is automatic only when all of these hold:

- the request came from the signed-in guardian, never from a public message;
- the payee is on the allowlist and has an auto-approve limit in their ENS records, set by the guardian;
- the amount is within that limit, and within that family's daily automatic total of 1,000 USD;
- the amount is in USD, and the assistant raised no warning flags.

Bloxchain has no per-payment amount cap today, so these limits can't be enforced on-chain. If the server were compromised, an attacker holding its keys could approve payments that should have waited for the guardian. The money could still only go to people on the allowlist.

## Keys

The hosted app holds three keys, none of which can change any account's rules:

| Key | Can do | Can't do |
|---|---|---|
| Agent | Request a payment through a family's `Settlement` | Approve, pay anyone off the allowlist, or change roles |
| Automatic approver | Sign approvals for `settle` | Request or submit transactions |
| Broadcaster | Submit what guardians and the approver signed; deploy new families' contracts and ENS resolvers; register new names under `team.getbouncer.eth`; send new families their test mUSDC | Sign approvals or setup steps, change a family's rules, or edit any ENS records |

The demo family's owner and recovery keys are never given to the hosted app, and a self-serve family's keys are the guardian's own wallets. The server reads only the owner's public address (`app/src/server/env.ts`). Changing the allowlist, the roles or the ENS records needs the owner's signature. Under Bloxchain's rules, ownership can only be transferred to the recovery address, and only the recovery key can start that transfer.

## The app

- **Guardian sign-in** uses Sign-In with Ethereum, in a sealed httpOnly cookie. Any wallet can sign in, and can then act only for its own family; the demo family's owner address acts for the demo family.
- **Each account has a public request page** (`/ask/<account>`), the same as the home page's demo box: anyone can ask its assistant for a payment. These requests are never paid automatically: they wait for that account's guardian, are capped at 50 USD, and share the public message limits above. Only a set-up account accepts them.
- **New families and new people cost gas**, so they are limited: 2 new families a day per visitor and 10 a day overall, and 10 new people a day per family.
- **Public messages are limited** to 5 a minute and 30 a day per visitor, and 1,500 a day overall. Visitors are identified by a salted hash of their IP address; the IP itself is not stored.
- **Guardian messages are not shown publicly.** Only what the assistant understood, and what the chain did, are shown.
- **Security headers** include a strict Content Security Policy (`app/next.config.ts`).
- Environment variables are checked at startup, and secrets live only in `.env` and the host's settings, never in the repository.

## Known limits

- Automatic versus guardian approval is off-chain policy (see above).
- If saving a step fails right after a request is sent, the retry sends a second request. It can't pay twice, because both carry the same invoice id.
- The demo family's records are on a shared ENSv2 permissioned resolver, where a permission to set a record key applies to that key on every name the resolver holds, so only its owner writes them. Self-serve families avoid this with one resolver per person; letting each person edit their own records is a matter of the guardian granting them roles on that resolver, which the app doesn't offer yet.
- A family's guest list is the names registered to its guardian. If a guardian transfers a name to someone else, the app still lists it under that family until it is unregistered.
- Names under `team.getbouncer.eth` are first come, first served across all families.

## Reporting a problem

Please open an issue on this repository. This is a testnet hackathon project, so there are no real funds at risk.
