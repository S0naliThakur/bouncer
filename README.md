# Bouncer

**Send money by asking. Scammers can't get in.**

Bouncer is a money assistant for families and small teams. Ask it in plain words to send Alice 45 dollars for their birthday, or to pay the designer's invoice, and it's done: in the currency Alice prefers, with no bank trip and no wallet to understand. Underneath, it is a pattern for every AI agent that moves money: **the agent can be fooled, so the agent is not what protects the money.**

- **Live demo:** https://bouncer-gilt.vercel.app (Sepolia testnet, test tokens only)
- **See it on a demo account:** the Demo page is a sample family account anyone can message. Send an honest request or a scam, and watch the account let one through for the guardian and refuse the other on-chain.
- **Set up your own account:** sign in with a wallet on the Your account page. You get your own governed account, owned by your wallet, and a request link to share: anyone can ask its assistant for money, and every request waits for you.

## The problem

AI assistants are starting to hold the keys to real money: paying bills, sending allowances, settling invoices. Every one of them can be talked into things. A scammer texts "it's me, new number, please send it here", or hides an instruction inside an invoice, and a helpful model may well comply. Making the model smarter narrows this; it never closes it.

The people most targeted by these messages, older parents and busy families, are exactly the people an assistant should make money simpler for.

## The idea: the door checks the list, not the AI

In Bouncer the assistant only ever *asks* to pay. The family's money sits in a **Bloxchain governed account** that pays only the people on its guest list, and that rule is enforced on-chain. A fooled assistant can ask all it likes; a stranger is refused by the contract, with the refusal recorded on the explorer for anyone to check.

Each person on the list has a readable **ENS name** whose records say how they want to be paid and how much can go to them without asking. When they want another currency, the payment is converted through **Uniswap** in the same approved transaction, and they receive exactly the amount owed.

## Who it's for

- **Families.** A guardian sets up the account for parents, kids or anyone they look after, decides who is on the list and how much each person can receive without asking, and approves anything else from their wallet.
- **Small teams.** Contractors, suppliers and expenses paid by asking. A fake invoice with new bank details pays no one, because a new payee needs the guardian's signature.
- **Any AI agent that moves money.** The same door works for an accounts-payable agent paying suppliers, a treasury bot paying contractors, or agents paying other agents: let the model read and decide, and let the chain decide who can be paid.

## What's guaranteed

These hold even if the assistant is fooled and our server is compromised:

- **Only people on the guest list can be paid.** Bloxchain checks the recipient against the account's on-chain allowlist, at request time and at execution time.
- **Nobody acts alone.** The assistant can only request; a separate key can only approve; another can only submit. No role can move tokens directly.
- **Only the guardian changes the rules.** The allowlist, the roles and the guest records change only with the guardian's wallet signature.
- **An invoice can't be paid twice, and a conversion can't overspend.** The pool, fee and worst-case rate are fixed by the owner, and output always returns to the account.

What is policy rather than chain: whether an allowed payment is paid automatically or waits for the guardian. [SECURITY.md](SECURITY.md) spells out exactly which is which, and which keys the server holds.

## See it on Sepolia

| What happened | Transactions |
|---|---|
| A scam ("new number") followed by the assistant, **refused on-chain** with `TargetNotWhitelisted` | [request](https://sepolia.etherscan.io/tx/0x17da333f3e366dfc82be9635c14fac109730da289458eb97bf83c7f480be6df5) |
| A guardian's request to Bob, **paid automatically** and converted from mUSDC to mEURC through Uniswap | [request](https://sepolia.etherscan.io/tx/0xfe081f5fdc6a4e2e40d6c27d85a4dc1dd5622ad63d288dbdace7027949944b31), [approval and swap](https://sepolia.etherscan.io/tx/0x569296d985be4e6f2004f1c3ec4ad8e79ffe21a7f05e77c483bfaaf440e382b8) |
| A public request to Alice, **held, then approved by the guardian's signature** | [request](https://sepolia.etherscan.io/tx/0x01563934d1ac0d95a90b3eaf6ad1383cfd8e72dd35e1ca5101c2bcb91c5430e1), [approval](https://sepolia.etherscan.io/tx/0x5c0e9d65d40fd2ff5c621067394613118d8fe4ede54585f7d50536016c152abe) |
| A **self-serve family**: account created and configured from a guardian's wallet, a person added, then paid automatically in mEURC | [their account](https://sepolia.etherscan.io/address/0x5b693c6c8df3f756dbbe80bfa90d3d07f8da1f3d), [request](https://sepolia.etherscan.io/tx/0x656d0a19eb60bc383bae9756113cc09d2d58c97f2a653f33970a46d9be1420ea), [approval and swap](https://sepolia.etherscan.io/tx/0x9294b5e97d7a53f8db2aa8340cce3e321041798820c6e5c385156e4c4d6794c1) |
| The same family's assistant asked to pay a "new wallet", **refused on-chain** | [request](https://sepolia.etherscan.io/tx/0x9e466f86500ae2166acedb105143a7db3268ea53ed1bd817e33ade7f69cdf4d8) |

Every payment in the app's Activity page links to its own transactions.

### Set up your own family or team (Sepolia, about two minutes)

1. Open **Your account** on the [live demo](https://bouncer-gilt.vercel.app), connect a wallet and sign in (Sign-In with Ethereum).
2. **Create the account.** The app deploys a Bloxchain governed account owned by your wallet, pays the gas and funds it with test mUSDC.
3. **Sign the setup steps** in your wallet. Each one is an EIP-712 signature the account checks itself.
4. **Add a person** on the Guest list: a name, their address, the currency they want and an automatic-pay limit. They get an ENS name under `team.getbouncer.eth` with those records, and the account adds their address to its on-chain allowlist.
5. **Ask for a payment.** Within the limit it is paid straight away; anything else waits for your signed yes. Share your **request link** so others can ask too: their requests always wait for you.

New accounts are rate-limited per visitor and per day, as they cost us testnet gas.

## How it works

```
 message ──▶ AI assistant ──▶ ENS lookup ──▶ governed account ──▶ payee
            (Claude reads     (who is this    (Bloxchain: is the     (paid in their
             the request)      name, which     recipient on the       preferred token,
                               currency,       allowlist? who must    converted on
                               what limit?)    approve?)              Uniswap)
```

Every payment passes three checkpoints, and the app shows each one on its receipt:

1. **What the assistant believed.** Claude turns the message into a payment: who, how much, which currency, and any warning signs.
2. **Who that really is.** The payee's ENS name is resolved live on Sepolia. Its records give their address, preferred token and automatic limit.
3. **What the account did.** The account refuses anyone off its allowlist, on-chain. Allowed payments are paid automatically or held for the guardian.

**Paid automatically** only when the signed-in guardian asked, to someone on their list, within that person's limit and the family's daily total. Messages from anyone else always wait for the guardian. Rules: [`app/src/lib/policy.ts`](app/src/lib/policy.ts#L40-L51).

**Starting a family** takes a wallet and a few signatures, and no gas:

1. The server deploys a `BouncerAccount` owned by the guardian's wallet, and its own `Settlement` ([`deployFamilyContracts`](app/src/server/family-chain.ts#L61-L89)).
2. The guardian's wallet signs each setup step: payment rules, roles, a bounded spending allowance. The steps come from an on-chain helper, so they are identical to the demo family's ([`FamilySetup.sol`](contracts/src/FamilySetup.sol)). The server checks each signature is the expected step before submitting it ([`checkSigned`](app/src/server/families.ts#L154-L174)).
3. Adding a person creates their ENS name and records on a resolver the guardian controls, then the guardian signs to put them on the allowlist ([`addMember`](app/src/server/families.ts#L219-L224)).

## Sponsor technology

### Bloxchain: the governed account

- **Roles, so nobody acts alone:** the permission matrix is in [`BouncerPolicy.sol`](contracts/script/lib/BouncerPolicy.sol#L15-L22).
- **Recipient allowlist:** payments use Bloxchain's attached-payment path (`executeWithPayment`), so Bloxchain itself checks the recipient: [`requestCall`](app/src/server/treasury.ts#L85-L108).
- **Approvals and setup by signature:** the guardian approves held payments and configures a new account with EIP-712 meta-transactions signed in their wallet: [`approval-typed-data.ts`](app/src/lib/approval-typed-data.ts#L124). Setup progress is read from the account's own transaction history: [`appliedSetupSteps`](app/src/server/family-chain.ts#L273-L282).
- **Tests:** [`BouncerAccount.fork.t.sol`](contracts/test/fork/BouncerAccount.fork.t.sol) runs the deploy script on a Sepolia fork and checks every refusal and forbidden role combination; [`FamilySetup.fork.t.sol`](contracts/test/fork/FamilySetup.fork.t.sol) builds a family purely from guardian-signed steps and checks it pays only the people the guardian added.

### ENS: who people are and how they want to be paid

- **The guest list is ENS.** People are names under `team.getbouncer.eth` in an ENSv2 subregistry; each family's list is the names registered to its guardian, read from the registry's events: [`listGuests`](app/src/server/directory.ts#L180-L216).
- **Records drive the payment:** an address, a `payment-preference` record (ENSIP-31, ERC-7930 encoded) for the token they want, and a `bouncer:auto-limit` text record, read through the Universal Resolver: [`resolvePayee`](app/src/server/directory.ts#L49).
- **Each person's records belong to their guardian.** Every new person gets their own ENSv2 resolver (deployed through ENS's VerifiableFactory) whose only admin is the guardian, with the first records written in the same transaction: [`deployMemberResolver`](app/src/server/family-chain.ts#L204-L243). The server can register new names but never edit records.
- **The assistant has a name too:** `ap.getbouncer.eth` lists the key it operates, with a signed proof (ENSIP-28): [`agent-profile.ts`](app/src/server/agent-profile.ts).
- **Look-alikes don't work:** `alice-team.eth` resolves, but it isn't on the list, and its records can't set the terms of a payment.

### Uniswap: paying people in the currency they want

- **Quote:** `QuoterV2` gives the mUSDC needed for the exact amount owed, plus 0.5% slippage: [`pricing.ts`](app/src/server/pricing.ts#L24-L45).
- **Swap:** `Settlement` calls `SwapRouter02.exactOutputSingle` inside the approved transaction, so the payee receives exactly the amount owed, with the pool, fee and worst-case rate fixed by the owner: [`Settlement.sol`](contracts/src/Settlement.sol#L119-L148).
- **Pool:** created and funded with full-range liquidity by [`DeployBouncer.s.sol`](contracts/script/DeployBouncer.s.sol#L135-L168).

### Claude: reading the message

Claude turns free text into a fixed schema (payee, amount, currency, warning flags): [`extractor.ts`](app/src/server/extractor.ts). It is deliberately not trusted: the demo shows it being fooled, and the chain catching it.

## Deployed contracts (Sepolia)

| Contract | Address |
|---|---|
| Demo family account (`BouncerAccount`, a Bloxchain governed account) | [`0xB309…deB3`](https://sepolia.etherscan.io/address/0xB309d1126144A29De4e61ac3E1D250073bC3deB3) |
| Demo family `Settlement` (records invoices, converts through Uniswap) | [`0xB539…31ee`](https://sepolia.etherscan.io/address/0xB5397dd9861A6A64f9dE0029687ABd51cF8b31ee) |
| `FamilySetup` (setup steps for self-serve families; read-only) | [`0x7A7a…98B7`](https://sepolia.etherscan.io/address/0x7A7a820F6F2D5Fd2eF7E8f14FA9DEfAFe91198B7) |
| mUSDC (test token) | [`0x80Ec…EAaf`](https://sepolia.etherscan.io/address/0x80Ec369Cae8D7f26ef1A9b2A3903E179bE0EAaaf) |
| mEURC (test token) | [`0x1d46…A698`](https://sepolia.etherscan.io/address/0x1d46dEff7c136626b006E4A35CA6f0cF7E11A698) |
| Uniswap v3 pool mUSDC/mEURC, 0.05% | [`0xe69d…b58A`](https://sepolia.etherscan.io/address/0xe69d51DA920C03C411CC2C9E78b5215F2798b58A) |
| ENS permissioned resolver (demo family) | [`0xe049…53f8`](https://sepolia.etherscan.io/address/0xe0492676539Ed7b8253B2BF995A6AE08f6B753f8) |
| ENS subregistry for `team.getbouncer.eth` | [`0x3E83…c45d`](https://sepolia.etherscan.io/address/0x3E8363b7448C961F9161eDF4AfC5Dd142d23c45d) |

Every address the app uses comes from [`deployments/`](deployments).

## Run it yourself

Requirements: Node 24, pnpm 10, [Foundry](https://getfoundry.sh), a Postgres database, a Sepolia RPC URL and a Claude API key.

```sh
pnpm install
git submodule update --init
cp .env.example .env        # fill it in; Sepolia keys only

# contracts
cd contracts && forge build
../scripts/with-env.sh forge test                       # fork tests against Sepolia
../scripts/with-env.sh bash -c 'forge script script/DeployBouncer.s.sol --rpc-url $SEPOLIA_RPC_URL --broadcast --slow'

# app (from app/)
cd ../app
../scripts/with-env.sh pnpm db:migrate
pnpm typecheck && pnpm lint && pnpm test               # unit tests
RUN_DB_TESTS=1 ../scripts/with-env.sh pnpm test        # plus the database and read-only Sepolia tests
../scripts/with-env.sh pnpm dev
```

Tests that spend testnet gas or Claude credits are opt-in: `RUN_E2E=1` (`src/server/pipeline.e2e.test.ts`), `RUN_CLAUDE_TESTS=1` (`src/server/extractor.live.test.ts`), `RUN_OWNER_APPROVAL=1` (`src/server/owner-approval.e2e.test.ts`) and `RUN_FAMILY_E2E=1` (`src/server/family-chain.sepolia.test.ts`, creates a whole family).

## Project layout

```
contracts/   Foundry: BouncerAccount, Settlement, FamilySetup, mock tokens, deploy script, fork tests
app/         Next.js app: the assistant pipeline, family setup, API routes and pages
deployments/ addresses written by the deploy scripts, read by the app
scripts/     helpers that load .env and send setup transactions
```

## Where it goes next

- **People manage their own records.** Each person already has their own resolver; the guardian granting them roles on it lets them change their own currency without touching anyone else's.
- **Amount limits on-chain**, once Bloxchain supports caps on attached payments, so automatic payments no longer depend on app policy.
- **More ways to ask:** a chat app or SMS, not just the web page.
- **Agents paying agents.** The same door lets one organisation's agent pay another's: the name says how to be paid, the account says who may be.

## How AI tools were used

- **In the product:** Claude (Anthropic API) reads each payment message and turns it into a fixed schema ([`extractor.ts`](app/src/server/extractor.ts)). It is untrusted by design; the account decides who can be paid.
- **In building it:** Claude Code was used as a coding assistant throughout: writing and refactoring code in `app/` and `contracts/`, tests, documentation, and recording and editing the demo video's screen capture. The idea, the choice of sponsors and architecture, review of every change, testing on Sepolia, and the video's narration are the author's.

## More

- [SECURITY.md](SECURITY.md): what the chain enforces, what is app policy, which keys the server holds.
- [FEEDBACK.md](FEEDBACK.md): our feedback for Bloxchain, Uniswap and ENS.
- [app/DESIGN.md](app/DESIGN.md): the app's design system.

All testnet. Never use real funds or mainnet keys with this code.
