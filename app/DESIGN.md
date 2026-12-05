# Bouncer design system

**Intent.** A finance operations console that people trust with money: exact and fast to read, and memorable at a glance. It borrows proven rules from Mercury, Linear, Stripe and Vercel (via getdesign.md analyses) and adds one product-specific idea: **the checkpoint trace**.

## The signature: the checkpoint trace
Every payment is shown as three checkpoints, as a ruled checklist:
1. **AI read**: what the model believed the invoice said.
2. **ENS + guest list**: who that name really is, and whether they're on the list.
3. **Chain**: what the treasury contract did.

Each checkpoint has a state dot: passed, held or refused. The page answers "where did this stop, and why?" at a glance. It's the same component on the verdict card (checkpoints 2–3, beside the AI's belief), on a payment's detail view (all three), and on Activity rows (three compact dots). No generic cards-with-icons.

## The look: "the door"
Dark, like a club door at night. One accent (lime) means *let through*; red means *refused*. Three recurring pieces carry the idea:
- **The stamp** (`ui/stamp`): the verdict, tilted and stamped on. It lands with one short motion. On paper it is *inked* (multiply blend), so the text beneath shows through.
- **The verdict card** (`payment/verdict-card`): one payment in reading order: 1 the invoice as sent, 2 what the AI believed (cream, serif italic quote), 3 what the chain did (dark, mono verdict word, one line on why), with the stamp across the seam. Shown as an empty frame before anything is sent, so the layout itself explains the flow. The payment page uses the same three steps.
- **The receipt** (`ui/receipt` + `payment/payment-receipt`): one payment as a printed receipt on paper: AI read, ENS check, treasury, total paid.

## Type
All sizes are tokens in `globals.css`; components never use raw sizes. Display sizes are fluid (`clamp`), so they scale from phone to desktop without breakpoints.

| Token | Font | Use |
|---|---|---|
| hero | Archivo Black, uppercase | the home headline |
| display | Archivo Black, uppercase | page titles (`PageHeader`) |
| figure | Archivo Black | the one headline number (`FeatureMetric`) |
| verdict | Geist Mono bold, uppercase | "REFUSED." on the verdict card |
| quote | Instrument Serif italic | what the AI believed |
| stamp | Archivo Black, uppercase | the stamp |
| title / lead / body / label / caption | Geist Sans | 20 / 16 / 14 / 13 / 12 px |
| micro | Geist Mono, +0.12em, uppercase | eyebrows (`eyebrow` utility) |

- Geist Mono for addresses, hashes and amounts; every number uses tabular figures.
- Letter-spacing comes from Tailwind's scale (`tracking-widest`), not hand-set values.

## Colour (dark; colour only for meaning)

| Token | Hex | Use |
|---|---|---|
| canvas / surface / raised | `#0b0b0c` / `#121214` / `#1a1a1d` | page, panels, hover and active |
| hairline / hairline-strong | `#26262a` / `#3a3a3e` | dividers / control borders |
| ink / ink-2 / ink-3 | `#f2f0ea` / `#a8a49a` / `#8a867d` | text, secondary, captions (all ≥4.5:1) |
| accent (= pass, link) | `#c8f542` | let through, primary action, links |
| hold | `#f5b83d` | held for the owner |
| refuse | `#ff5a4e` | refused |

**Scoped themes.** `theme-paper` (the receipt) and `theme-cream` (the AI's belief) re-point the same colour tokens to light values. Anything placed inside them (definition lists, links, badges, dots) restyles itself, so no component needs a light variant.

- Status colours always appear with an icon and a word. The stamp is decorative (`aria-hidden`); its outcome is always stated in text nearby.
- No gradients, glass, purple or emoji.

## Shape and depth
- 4px spacing base: 4, 8, 12, 16, 24, 32, 48, 64.
- Radius: 4px controls, 6px panels, full for pills and chips.
- Flat: hairlines only. The one shadow is `shadow-paper`, under the receipt.

## Behaviour (not a headache to use)
- **One primary action per screen**, in the accent. Everything else is a quiet secondary button.
- **Presets fill, Send sends**: picking a ready-made message puts it in the box to read or edit; only the Send button sends it, and the result streams into the card.
- **Plain-language first, proof second.** Each checkpoint has one sentence ("bob.team.getbouncer.eth is on the guest list"), then mono details and an Etherscan link.
- **Never show a raw error.** Decoded reasons only: "The treasury refused: this address isn't on the payee list".
- **Live, not stale:** "checked 12s ago" stamps on anything read from chain or ENS.
- **Motion:** state changes (150ms on dot fills) and the stamp landing (280ms). Nothing else moves. `prefers-reduced-motion` turns both off.
- **Accessibility:** visible 2px accent focus rings, 4.5:1 contrast, and every control usable by keyboard.
