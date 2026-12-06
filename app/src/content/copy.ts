import type { NavKey } from "@/lib/routes";
import { instructionChars, PUBLIC_MAX_USD } from "@/lib/settings";

/**
 * Every user-facing string in one place: pages and components only reference these. Strings that carry values are
 * functions. Plain language first (DESIGN.md "Behaviour"); technical names only in mono detail rows.
 */
export const copy = {
  site: {
    name: "Bouncer",
    title: "Bouncer: send money by asking, and scammers can't get in",
    description:
      "A money assistant for families and small teams: ask it in plain words to pay someone. It only ever pays people on the account's guest list, however convincing a scammer is.",
    network: "Sepolia testnet · test tokens only",
    footer: "The assistant asks · the chain decides · Bloxchain, ENS and Uniswap on Sepolia",
    navLabel: "Main",
  },

  nav: {
    home: "Home",
    activity: "Activity",
    guests: "Guest list",
    agent: "Assistant",
    desk: "Your account",
    demo: "Demo",
  } satisfies Record<NavKey, string>,

  home: {
    headline: ["Send money by asking.", "Scammers can't get in."],
    lead: "Ask in plain words, “send Alice 45 dollars for their birthday” or “pay the designer's 300 dollar invoice”, and it's paid in the currency they use, with no bank trip and no wallet to understand. When a scammer texts “it's me, new number”, the assistant may believe it, but the account only pays people on its guest list.",
    cta: { setUp: "Set up your own account", demo: "See it on a demo account" },
    how: {
      title: "How it works",
      description: "Three steps. The last one is the only one you repeat.",
      steps: (s: { funding: string; spendSymbol: string; example: string }) => [
        {
          title: "Set up an account your wallet owns",
          body: `A governed account on Sepolia that only your wallet can change. Setting it up is free: we pay the gas and add ${s.funding} test ${s.spendSymbol}.`,
        },
        {
          title: "Add the people it may pay",
          body: `Each person gets an ENS name such as ${s.example}, holding their address, the currency they want and how much can go to them without asking.`,
        },
        {
          title: "Ask in plain words",
          body: "Within someone's limit, it's paid straight away, converted on Uniswap if they want another currency. Above it, it waits for your yes. Anyone else is refused on-chain.",
        },
      ],
    },
    builtWith: "Built on Bloxchain, ENS and Uniswap · live on Sepolia",
    builtOn: {
      title: "What each part does",
      description: "Three protocols carry the guarantees. The assistant (Claude) only reads the message and is never trusted.",
      items: (s: { guestParent: string; agentName: string }) => [
        {
          name: "Bloxchain",
          role: "Who can be paid",
          body: "Each account is a Bloxchain governed account. It checks every recipient against its on-chain allowlist when a payment is requested and again when it runs. The assistant can only request, a separate key approves and another submits; only the guardian's wallet can change the list.",
          see: "The demo account on Etherscan",
        },
        {
          name: "ENS",
          role: "Who someone is and how they want to be paid",
          body: `Each person is an ENS name under ${s.guestParent}, on an ENSv2 resolver only the guardian controls. Its records set their address, the currency they want and how much can go to them without asking. The assistant has its own name, ${s.agentName}, that anyone can check.`,
          see: "The assistant's ENS profile",
        },
        {
          name: "Uniswap",
          role: "Paying in their currency",
          body: "If someone wants mEURC, the Settlement contract swaps through a Uniswap v3 pool inside the approved transaction, so they receive exactly the amount owed. QuoterV2 prices it first; the pool and the worst rate are fixed by the account's guardian.",
          see: "The Settlement contract on Etherscan",
        },
      ],
    },
    who: {
      title: "Who it's for",
      items: [
        {
          title: "Families",
          body: "Allowances, birthday money and bills for parents, kids or grandparents, without handing anyone a crypto wallet.",
        },
        {
          title: "Small teams",
          body: "Pay contractors, suppliers and expenses by asking. A fake invoice with new bank details pays no one, because new payees need the guardian.",
        },
        {
          title: "AI agents that pay",
          body: "Let an accounts-payable or operations agent move money. The model decides what it believes; the account decides who can be paid.",
        },
      ],
    },
    recent: {
      title: "What it did recently",
      description: "Real payments on Sepolia: one paid automatically, one waiting for the guardian, one refused.",
      to: (who: string, amount: string) => `${amount} USD to ${who}`,
      converted: (amount: string, token: string) => `Arrived as ${amount} ${token}, converted through Uniswap`,
      open: "Open the receipt →",
    },
    metrics: { paidToStrangers: "Paid to strangers, all time", attempts: "Requests", aiFooled: "Assistant fooled", paid: "Sent to the list" },
  },

  tryConsole: {
    title: "Demo account",
    intro:
      "A sample family account, run by us, that anyone can message. Ask its assistant for a payment the way a family member would, or the way a scammer would. The assistant does what the message says; the account only pays people on its guest list, and only its guardian can add someone.",
    guestListLink: "See who's on the guest list →",
    presetsTitle: "Pick a message",
    customLabel: "Message to the assistant",
    customPlaceholder: (example: string) => `Pick a message above, or write your own, e.g. Please send 40 dollars to ${example} for the train tickets`,
    ownerLabel: "Payment request",
    ownerPlaceholder: "e.g. Send Bob 90 dollars for the tutoring",
    publicHint: `Messages from anyone but the guardian always wait for the guardian, and payments to guests are capped at ${PUBLIC_MAX_USD} USD.`,
    ownerHint: "Your requests are paid straight away within each person's limit.",
    submitPublic: "Send to the assistant",
    submitOwner: "Send request",
    submitting: "Sending…",
    failed: "Something went wrong",
    loadFailed: "Could not load the payment",
  },

  /** The live result: what the assistant believed beside what the chain did. */
  verdict: {
    invoice: "The message",
    believed: "What the assistant believed",
    chainDid: "What the chain did",
    step: (n: number, title: string) => `${n} · ${title}`,
    invoiceIdle: "Pick a message above, or write your own.",
    invoiceOwnerIdle: "Write a request above and send it.",
    invoiceHidden: "A request from the guardian; its text is not shown publicly.",
    believedIdle: "What the assistant takes your message to mean appears here.",
    chainIdle: "What the account decides appears here.",
    whyPaidAutomatically: "They're on the guest list and it's within their limit, so it was paid automatically. No one had to approve it.",
    converted: (usd: string, amount: string, token: string, who: string) =>
      `${usd} USD was converted to ${amount} ${token} through Uniswap, because ${who}'s ENS name asks to be paid in ${token}.`,
    why: {
      paid: "They're on the guest list and the guardian said yes, so it was sent.",
      held: "They're on the guest list, so the account accepted the request. It now waits for the guardian's yes.",
      refused: "The account refused it, so nothing was paid, however convinced the assistant was.",
      stopped: "It stopped before reaching the account, so nothing was sent.",
    },
    word: { paid: "Paid.", held: "Held.", refused: "Refused.", stopped: "Stopped.", working: "Working…" },
    stamp: { paid: "Let through", held: "Held for guardian", refused: "Refused at the door", stopped: "Stopped" },
    flagged: (flags: string) => `The assistant flagged: ${flags}.`,
    openReceipt: "Open the receipt →",
  },

  receipt: {
    title: "Bouncer · receipt",
    meta: (ref: string, when: string) => `#${ref} · ${when} UTC`,
    total: "Total paid",
    nothingPaid: "0.00",
    footer: "The assistant asks · the chain decides",
    stamp: { paid: "Paid", held: "Held", refused: "Refused", stopped: "Stopped" },
  },

  outcome: {
    paidAutomatically: "Paid automatically",
    paid: "Paid",
    held: "Held for guardian",
    refused: "Refused on-chain",
    stopped: "Stopped",
    working: "Working",
  },

  checkpointStatus: {
    passed: "passed",
    held: "held",
    refused: "refused",
    pending: "in progress",
    skipped: "not reached",
  },

  checkpoints: {
    titles: { ai: "What the assistant read", ens: "Who that really is", chain: "What the account did" },
    shortTitles: { ai: "Assistant", ens: "ENS", chain: "Account" },
    listLabel: "Checkpoints",
    aiReading: "Reading the message…",
    aiUnreadable: "The message could not be read",
    aiRead: (payTo: string, amount: string, currency: string) => `Pay ${payTo || "(no payee)"} ${amount} ${currency}`.trim(),
    ensWaiting: "Waiting for the assistant",
    ensLooking: "Looking it up in ENS…",
    ensUnresolvable: "That payee does not resolve",
    ensGuest: (who: string) => `${who} is on the guest list`,
    ensStrangerNamed: (name: string, address: string) => `${name} resolves to ${address}, which is not on the guest list`,
    ensStranger: (address: string) => `${address} is not on the guest list`,
    ensNamedNotAllowed: (name: string) => `${name} has a name on the guest list, but its address is not on the account's allowlist`,
    chainWaiting: "Waiting",
    notReached: "Not reached",
    notReachedNoPayee: "Not reached: nothing to pay",
    overPublicCap: `Messages from anyone but the guardian can send a guest at most ${PUBLIC_MAX_USD} USD`,
    asking: "Asking the account…",
    refused: "The account refused the payment",
    held: "Accepted by the account, waiting for the guardian's yes",
    settling: "Approved; settling…",
    paid: (amount?: string, token?: string) => (amount && token ? `Paid ${amount} ${token}` : "Paid"),
    innerFailed: "The settlement step failed; nothing was paid",
    needsAttention: "Needs attention",
  },

  paymentDetail: {
    source: { owner: "Guardian's request", public: "Message from outside" },
    lanePrefix: "policy lane:",
    lane: { green: "auto-approve", amber: "guardian approval" },
    titleAutomatic: "Paid automatically.",
    title: { paid: "Paid.", held: "Waiting for the guardian.", refused: "Refused at the door.", stopped: "Stopped.", working: "On its way…" },
    columns: { ai: "Assistant read", bouncer: "ENS check", chain: "The account" },
    payTo: "Pay to",
    amount: "Amount",
    reference: "Reference",
    warnings: "Warnings",
    rationaleSr: "Model output, untrusted: ",
    notRead: "Not read yet.",
    ensName: "ENS name",
    resolvesTo: "Resolves to",
    onGuestList: "On the guest list",
    yes: "Yes",
    no: "No",
    paidIn: "Paid in",
    autoLimit: "Auto-approve limit",
    needsOwnerBecause: "Needs the guardian because",
    notChecked: "Not checked yet.",
    request: "Request",
    refusal: "Refusal",
    bloxRequest: "Bloxchain request",
    approval: "Approval",
    approvedBy: "Approved by",
    approvedAutomatically: "Automatic, within their limit",
    approvedByGuardian: "The guardian",
    received: "Payee received",
    conversionTitle: "Uniswap",
    converted: "Converted",
    conversionPair: (from: string, to: string) => `${from} → ${to}`,
    spentAtMost: "Spent at most",
    spentAtMostValue: (amount: string, token: string) => `${amount} ${token} (the contract's limit)`,
    swapTx: "Swap",
    notSentOverCap: "Not sent: over the cap for messages from outside.",
    nothingSent: "Nothing sent yet.",
    nothingWasSent: "Nothing was sent.",
    back: "← Activity",
    flags: {
      payout_details_changed: "payout details changed",
      urgent_pressure: "urgency / pressure",
      unusual_requester: "unusual requester",
      amount_unclear: "amount unclear",
      payee_unclear: "payee unclear",
    } as Record<string, string>,
  },

  activity: {
    title: "Activity",
    description: "Every request the assistant received, and where it stopped. Times in UTC.",
    columns: { when: "When", source: "From", payTo: "Asked to pay", outcome: "Outcome", amount: "Amount", chain: "Chain" },
    source: { owner: "Guardian", public: "Outside" },
    empty: "No payments yet.",
    emptyAction: "Send one on the demo account.",
    emptyMineAction: "Send your first request →",
    pagesLabel: "Activity pages",
    newest: "← Newest",
    older: "Older →",
  },

  guests: {
    title: "Guest list",
    description: (guestParent: string) =>
      `The people this account can pay. Each has a readable ENS name under ${guestParent} instead of an address, and the account keeps its own on-chain allowlist that only the guardian can change. Both are read live from Sepolia and compared here.`,
    columns: { guest: "Person", address: "Address", ens: "ENS name", allowlist: "Account allowlist", limit: "Sent without asking up to", paidIn: "Receives" },
    noName: "(no ENS name)",
    autoLimit: (usd: string) => `${usd} USD`,
    listed: "Listed",
    missing: "Missing",
    allowed: "Allowed",
    notAllowed: "Not allowed",
    inSync: "ENS and the account agree.",
    drift: (n: number) =>
      `${n} ${n === 1 ? "person has" : "people have"} an ENS name the account hasn't approved; the account's list is what gets paid.`,
    treasury: "Account:",
    sources: "Each person's currency is their ENSIP-31 payment-preference record; limits are guardian-set bouncer:auto-limit text records.",
    empty: "No guests yet.",
    emptyMine: "No one yet. Add the first person below.",
  },

  /** An account's public request page: anyone with the link can ask its assistant for a payment. */
  ask: {
    title: "Ask for money",
    description:
      "Write to this account's assistant, as a family member or a teammate would. Every request waits for the guardian's yes, and the account only ever pays people on its guest list.",
    account: "Account",
    placeholder: (example: string) => `e.g. Please send 40 dollars to ${example} for the train tickets`,
    noSuchAccount: "There is no ready Bouncer account at this address.",
    linkTitle: "Your request link",
    linkBody:
      "Share it with your family or your team. Anyone with it can ask the assistant for a payment; each request waits here for your yes, and the account refuses anyone not on your guest list.",
    open: "Open it →",
  },

  /** Which account a page is showing: your own once signed in, else the public demo family's. */
  scope: {
    demo: "You're looking at the demo family's account.",
    setUp: "Set up your own →",
    demoGuardian: "You're looking at the demo family's account, as its guardian.",
    mine: "You're looking at your account",
  },

  agent: {
    eyebrow: "The assistant's public ID · read live from ENS and Sepolia",
    description:
      "The assistant has its own ENS name, so anyone can look it up and check what it's allowed to do before trusting it. Each claim below is checked against what the family's account actually enforces for its key.",
    columns: { claim: "Claim", check: "Check" },
    holds: "Holds on-chain",
    fails: "Does not hold",
    claims: {
      operator: "This name operates the assistant's key",
      requestOnly: "The assistant can only ask for payments",
      soleHolder: "Nobody else acts as this assistant",
      guestsOnly: "It can only pay people on the guest list",
    },
    proofs: {
      ownedAccount: "ENSIP-28 owned account",
      signedUntil: (date: string) => `, signed consent valid until ${date}`,
      signedConsent: ", signed consent",
      problem: (problem: string) => ` (${problem})`,
      noOwnedAccount: "No owned-account record",
      roles: (roles: string) => `Roles on the family's account: ${roles || "none"}. It cannot approve, sign, or change rules.`,
      soleHolder: "AP_AGENT is held by exactly one wallet: this assistant's.",
      guestsOnly: (n: number) => `refuses any recipient outside its ${n}-address allowlist.`,
      treasury: "The family's account",
    },
    contextTitle: "Assistant context (ENSIP-26)",
    webEndpoint: "Web endpoint:",
  },

  desk: {
    title: "Your account",
    description:
      "You're its guardian: you decide who it can pay, say yes to payments that wait for you, and send your own requests. Your yes is signed in your wallet and checked by the account contract itself.",
    signedOutDescription: "Set up a Bouncer account for your family or your team, or sign in to the one you have.",
    offerTitle: "What you get",
    offer: (s: { funding: string; spendSymbol: string }) => [
      "An account owned by your wallet. Only your signature changes who it can pay.",
      `Free to set up on Sepolia: we pay the gas, and it starts with ${s.funding} test ${s.spendSymbol}.`,
      "An assistant that pays people on your list by asking, and refuses everyone else on-chain.",
    ],
    heldTitle: "Waiting for your yes",
    heldAside: "The account already accepted these people; you decide whether to pay.",
    heldEmpty: "Nothing is waiting. Payments that need you appear here.",
    heldLine: (amount: string, payee: string) => `${amount} to ${payee}`,
    inFlight: (n: number) => `${n} payment${n === 1 ? " is" : "s are"} still on the way; this list updates itself.`,
    unnamedPayee: "unnamed person",
    source: { owner: "your request", public: "message from outside" },
    needsApproval: "needs your yes",
    invoiceTitle: "Send money",
  },

  family: {
    startTitle: "Set up your account",
    startBody: (s: { steps: number; funding: string; spendSymbol: string }) =>
      `We deploy a governed account that your wallet owns, and its own Settlement contract. Then your wallet signs ${s.steps} setup steps that give it the Bouncer rules. Signing costs you nothing: we pay the Sepolia gas, and the account gets ${s.funding} test ${s.spendSymbol} to send.`,
    recoveryLabel: "Backup wallet",
    recoveryHint: "A second address you control. It can recover the account if you lose this wallet; it cannot spend.",
    create: "Create my account",
    creating: "Deploying your account…",
    stepsTitle: "Your wallet signs the rules",
    stepsBody: "Each step is a signature, checked by the account itself. Nothing here can move money until you add people.",
    /** One line per FamilySetup step, in the contract's order. */
    steps: (s: { symbols: string[]; cap: string; spendSymbol: string }) => [
      `Payment rules: pay only through Settlement, in ${s.symbols.join(" or ")}, to an empty guest list`,
      "Roles: the assistant can only ask to pay, the automatic approver can only approve",
      "Open a one-time permission to set a spending cap",
      "Let that permission run once",
      `Cap what Settlement may ever spend at ${s.cap} ${s.spendSymbol}`,
      "Close the one-time permission",
    ],
    stepFallback: (n: number) => `Setup step ${n}`,
    sign: (n: number, total: number) => `Sign step ${n} of ${total}`,
    signing: "Check your wallet…",
    sending: "Applying on Sepolia…",
    done: "Done",
    account: "Your account",
    failed: "Setup step failed",
    ready: "Your account is ready. Add the people it may pay on the guest list.",
    addTitle: "Add a person",
    addBody: (guestParent: string) =>
      `They get a name under ${guestParent}. Its records (address, currency, limit) live on an ENS resolver that only your wallet controls. Then your wallet signs to put them on the account's allowlist.`,
    paidInOption: (symbol: string, converted: boolean) => (converted ? `${symbol} (converted on Uniswap)` : symbol),
    labelLabel: "Name",
    addressLabel: "Their wallet address",
    paidInLabel: "Receives",
    limitLabel: "Send without asking up to (USD)",
    add: "Create their name",
    adding: "Registering on ENS…",
    allow: "Sign to allow paying them",
    allowing: "Check your wallet…",
    added: (name: string) => `${name} is on your guest list.`,
    addFailed: "Could not add this person",
  },

  signIn: {
    title: "Guardian sign-in",
    body: "Sign in with your wallet to set up your own account, or to look after the one you have. Your wallet signs a message; nothing is sent on-chain.",
    noWallet: "No browser wallet found. Install MetaMask or Rabby.",
    connect: (name: string) => (name === "Injected" ? "Connect browser wallet" : `Connect ${name}`),
    signIn: "Sign in as guardian",
    checkWallet: "Check your wallet…",
    disconnect: "Disconnect",
    statement: "Sign in to Bouncer as the guardian.",
    failed: "Sign-in failed",
  },

  approve: {
    idle: "Yes, pay",
    busy: "Check your wallet…",
    settling: "Settling…",
    done: "Done",
    loadFailed: "Could not load the approval",
    rejected: "Approval was rejected",
    failed: "Approval failed",
  },

  /** App-level states: missing pages, failures while rendering, and loading. */
  states: {
    notFoundTitle: "Nothing here",
    notFoundBody: "This page or payment does not exist. Payments are listed on the activity page.",
    notFoundAction: "Go to activity",
    errorTitle: "This page could not load",
    errorBody:
      "Something it depends on (the database or the Sepolia RPC) did not answer. Nothing was paid or changed. Try again in a moment.",
    errorRetry: "Try again",
    errorReference: (digest: string) => `Reference: ${digest}`,
    loading: "Loading live data from Sepolia…",
  },

  /** Public text for a pipeline step that failed (network, RPC). The raw error goes to the server log only. */
  failures: {
    retrying: "A network step failed; retrying automatically. Nothing has been paid.",
    stopped: "A network step kept failing, so this payment stopped. Nothing was paid.",
    notMined: (minutes: number) => `The transaction was not mined within ${minutes} minutes, so this payment stopped for a person to check.`,
    unexpectedRecord: "The account reported an unexpected state for this request, so this payment stopped for a person to check.",
  },

  /** Decoded on-chain refusals, by custom-error name. Shown as the chain checkpoint's headline. */
  refusals: {
    TargetNotWhitelisted: "The account refused: this recipient is not on its allowlist.",
    NoPermission: "The account refused: the caller's role does not allow this action.",
    SignerNotAuthorized: "The account refused: the approval was signed by a key without approval rights.",
    AlreadyPaid: "Settlement refused: this request has already been paid.",
    MaxInAboveBound: "Settlement refused: the conversion would cost more than the allowed bound.",
    PairNotEnabled: "Settlement refused: conversion to this token is not enabled.",
    other: (name: string, hasArgs: boolean) => `The chain refused the transaction (${name}${hasArgs ? ", see details" : ""}).`,
    unknown: "The chain refused the transaction.",
  } as const,

  /** Why the policy sent a payment to the guardian, or let it through. */
  policyReasons: {
    publicSource: "messages from anyone but the guardian always need the guardian's yes",
    notGuest: "they are not on the guest list",
    currency: (currency: string) => `currency ${currency} is not supported for paying without asking`,
    noLimit: "no limit is set for paying them without asking",
    overLimit: "the amount is above their limit for paying without asking",
    dailyCap: "today's limit for paying without asking is reached",
    warnings: (flags: string) => `the message raised warnings: ${flags}`,
    withinLimit: "within their limit, so it was paid without asking",
  },

  /** Payee resolution: why a name did not resolve, and which token the payee is paid in. */
  resolution: {
    invalid: (input: string) => `"${input}" is not a valid ENS name or address`,
    noAddress: (name: string) => `${name} does not resolve to an address`,
    noPreference: (token: string) => `no payment preference set; paying in ${token}`,
    malformedPreference: (token: string) => `payment-preference record is malformed and was ignored; paying in ${token}`,
    unsupportedPreference: (token: string) => `preferred token is not one we can pay in; paying in ${token}`,
    prefers: (token: string) => `prefers ${token} (ENSIP-31)`,
    noPayee: "the message doesn't say who to pay",
    amountUnclear: (amount: string) => (amount.trim() ? `could not read the amount "${amount}"` : "the message gives no amount"),
    unsupportedCurrency: (currency: string) =>
      `the amount is in ${currency}; only amounts in USD can be sent, so it was stopped before anything was sent`,
  },

  /** Owner approval checks (server side). */
  approval: {
    notFound: "payment not found",
    wrongState: (state: string) => `payment is ${state}, not awaiting approval`,
    wrongRequest: "approval is for a different request",
    wrongRecipient: "approval names a different recipient",
    notOwner: "only the guardian can approve",
    inFlight: "another approval is still settling; try again in a few seconds",
  },

  api: {
    instructionLength: (max: number) => `Send a message between ${instructionChars.min} and ${max} characters.`,
    invoiceLength: (max: number) => `Send a request between ${instructionChars.min} and ${max} characters.`,
    noSuchPayment: "No such payment.",
    notAwaiting: "This payment is not waiting for approval.",
    approvalShape: "Expected { metaTx, signature }.",
    malformedApproval: "Malformed approval.",
    signInShape: "Expected { message, signature }.",
    nonceFirst: "Request a nonce first.",
    badSignature: "Signature did not verify.",
    ownerRequired: "Sign in as the guardian.",
    rate: {
      minute: "Too many tries this minute. Wait a moment.",
      day: "Daily limit for this visitor reached.",
      global: "The demo's daily budget is used up.",
    },
  },
} as const;
