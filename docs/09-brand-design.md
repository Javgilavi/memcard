# 09 – Brand and design

The idea is inspired by Letterboxd. The identity must not be. This document defines a name, a visual language and a vocabulary that are ours.

## What we avoid

| Theirs | So we do not |
|--------|--------------|
| Letterboxd: dark slate background, three overlapping orange-green-blue dots, a name ending in "-boxd", wall of posters, five green stars | Use a dark blue-grey default, a dots logo, a "-ggd / -boxd / -logd" name, or green stars |
| Backloggd: dark theme, pink-purple accent, a name echoing Letterboxd | Use that palette or that naming pattern |
| "Gamer" aesthetics in general: neon, RGB glow, angular sci-fi type, black everything | Look like a gaming-hardware advert |

## Concept

**The memory card.** A small object that held everything you had done in every game you cared about. Personal, physical, slightly nostalgic, and recognisable to anyone who has played for more than a few years, without belonging to one console maker.

Everything follows from it:

- Your profile is your card.
- Each playthrough is a **save**.
- Your four favourite games sit in **slots**.
- Ratings are **blocks**, the unit old memory cards measured space in.

**Tagline:** *Save what you played.*

**Personality:** warm, literate, a little dry. A well-kept notebook, not an arcade. We write in plain sentences and never use "gamer" as a noun.

## Name

**Working name: Memcard.**

Status on 2026-09-30, from DNS lookups only — this is not a registrar or trademark check:

| Domain | Result |
|--------|--------|
| memcard.gg | No DNS records found; may be available |
| memcard.app | In use |
| memcard.com | Not checked; assume taken |

Alternatives if Memcard is unavailable or has a trademark conflict:

| Name | Idea | Note |
|------|------|------|
| Savefile | Your save file | savefile.app showed no DNS records; savefile.gg is in use |
| Questary | Quest + diary | questary.gg showed no DNS records; questary.com is parked for sale |
| Ludary | *Ludus* (play) + diary | ludary.app showed no DNS records; ludary.com is parked |
| Saveslot | A slot for every save | .gg and .app both in use |

Before committing: search EUIPO and USPTO trademark databases for software and online-service classes, check the registrar, and check the handle on the main social networks and both app stores. Task V3 in [06](06-tasks.md).

## Logo

The artwork lives in code: `apps/web/src/components/layout/logo.tsx` (the mark and the wordmark), `apps/web/src/app/icon.svg` (the favicon, rendered to the app icons by `apps/web/scripts/render-app-icons.mjs`), and the share cards (`apps/web/src/lib/share-card.tsx`). The first concept, a card holding five rating blocks, is kept in [`design/logo-concept.svg`](../design/logo-concept.svg).

- **Mark:** a memory-card silhouette, a rounded rectangle with the top-right corner cut at 45°, with one label slot near the bottom. The cut corner is the signature. Nothing else goes on it, so it reads the same at 16 px as in the header.
- **Wordmark:** `memcard`, lowercase, in Outfit SemiBold (600) with −0.03em tracking, outlined as an SVG path so the site downloads no extra font for it. To change it, run `design/wordmark.py <font.woff2>` (needs `fonttools` and `brotli`) and paste the path and viewBox into `logo.tsx`.
- **One colour.** The mark is flat `signal` with the slot cut out in `paper`; the wordmark is `ink`. No gradients, no glow.

## Colour

Light by default. Every competitor defaults to dark; a warm paper-like page with strong ink is immediately different and makes cover art look like prints on a wall. A dark theme is offered, not imposed.

| Token | Light | Dark | Use |
|-------|-------|------|-----|
| `paper` | `#F4EFE6` | `#151412` | Page background |
| `surface` | `#FFFBF4` | `#1F1D1A` | Cards, sheets |
| `ink` | `#1B1A17` | `#F1ECE2` | Text |
| `ink-muted` | `#6B665D` | `#A39D92` | Secondary text |
| `line` | `#DDD5C7` | `#34312C` | Borders, dividers |
| `signal` | `#CF3C22` | `#FF6A4D` | Primary accent: actions, filled rating blocks, the logo (light value deepened from #E5482D so button text passes WCAG AA, 4.7:1) |
| `signal-text` | `#B8361F` | `#FF8A70` | Accent when used as small text or links |
| `teal` | `#1F7A74` | `#4FB8B0` | Secondary accent: "playing" status, links in long text |
| `amber` | `#E0A100` | `#F2BE3A` | Highlights, badges |

Status colours: Playing = teal, Finished = signal, Queued = ink-muted, Dropped = line with strikethrough, Paused = amber.

**Accessibility:** `signal` on `paper` is below 4.5:1, so use it for fills, icons and large type only; small accent text uses `signal-text`. Check every pair with a contrast tool when building the tokens. Never signal status by colour alone — pair it with an icon or label. Windows' high contrast replaces every background by the reader's own colour: a fill that says something (a rating's blocks, a bar, the chosen option) gets one of the system's at the end of `globals.css`.

## Typography

All open-licensed (SIL Open Font License), self-hosted.

| Role | Typeface | Why |
|------|----------|-----|
| Display: headings and big numbers | **Bricolage Grotesque** | Characterful, slightly irregular, reads as editorial rather than tech |
| Wordmark only | **Outfit** SemiBold, outlined | Calm, round and geometric; drawn as a path, not loaded as a font |
| Text: reviews, interface | **Inter** | Neutral, highly legible at small sizes, broad language support |
| Data: dates, hours, stats, metadata | **JetBrains Mono** | The memory-card-screen feel, in small doses |

Reviews are set like an article: 17–18 px, about 65 characters per line, generous line height. The writing is the content.

## Shape and motif

- **The notch.** Primary cards, cover art and the avatar frame have one 45° cut corner, top right. It is the single most recognisable element; use it consistently and not on everything.
- **Blocks, not stars.** Ratings are five squares, each fillable in halves. Square, filled with `signal`.
- **Radius:** small (4–6 px) on other corners. Nothing pill-shaped except tags.
- **Borders over shadows.** Flat surfaces separated by 1 px lines, like printed material.
- **Game cards are memory cards.** Each cover sits inside a thick frame coloured by the game's **main genre** (RPG purple, Adventure green, Shooter gunmetal, Platformer blue, Strategy navy, Action crimson, Simulation ochre, Puzzle teal…; every frame/text pair passes WCAG AA). The art inside is cut with the same diagonal corner and has a thin black border. The label strip carries the title in **Pixelify Sans** — a pixel face that echoes the memory-card save screen and the invader — and a mono line with genre and year, so genre is never colour alone. Genre chips on Browse carry the same colour dot and act as the legend.
- **Game of the Year winners** (The Game Awards) get a holographic foil frame that slowly shifts colour with a light sheen, a "★ GOTY" line, a foil frame in search suggestions too, and a "★ Game of the Year" badge on their page. It's one label for every winner; the release year is already on the card. The motion stops under reduced-motion.
- **Avatars** are notched squares too. **Everyone starts as the invader**; they can pick another sprite from the built-in set or upload a picture.
- **Backdrop:** the page is not flat. Two soft glows in the accent colours that slowly breathe, a faint dot grid like a game manual's printed grid, a light paper grain, and a few pixels in the brand colours drifting upward like dust in a CRT (three layers at different speeds, each one element whose pixels are box-shadows). Subtle enough that content always wins; the glows are pseudo-elements so contrast checks measure text against the page, not a tint.
- **No art yet** (many console games): a pixel scene of the game's main genre instead of a blank (a castle for RPGs, a road for racing, an arcade for arcade games…), at one of three hours of the day chosen from the title, so a game always looks the same. The title and the year sit under it on a solid dark band (`sceneFor` in `core/genres.ts`; drawn by `pnpm covers:labels` from `apps/web/scripts/labels/scenes.mjs`). Small cards show the scene alone, with the title beside it. The best known of these games get a label of their own (`labels.mjs`).
- **Phone tabs:** Home, Browse, a raised **+ Log** circle in the middle (a play session in two taps), Daily (a "?" block, not a calendar) and You. The community has its own button in the header on phones; the diary is a tab on the profile.

## Motion

Short, functional, and never required to understand anything. All of it turns off under `prefers-reduced-motion`.

| Moment | Motion |
|--------|--------|
| Opening a game | The card grows into the game page's framed cover as one piece, frame and art together (view transition). Only one picture moves: the framed cover takes over from the card as it starts, so there is never a double image. |
| Changing page | The old page fades out quickly; the new one fades in while rising 10 px. The header stays still. |
| Header and phone tabs | An elastic red underline: on click, its edge facing the new tab leaps ahead (220 ms) and the other edge catches up (420 ms), so it stretches over and settles. A soft grey pill follows the pointer across header tabs; the chosen phone icon gives one small pop. The header and phone bar never fade or move during page changes. |
| Scrolling | The header gains a soft shadow over the first 96 px of scroll, so it reads as floating above the page (only where scroll-driven animation exists). |
| Slow pages | Only if a page takes over 300 ms: a short segment drifts along the header's bottom edge until it arrives. Fast pages show nothing. |
| Rows that don't fit | ‹ › buttons appear on the side with more to see, and that edge fades out. Phones swipe; the arrows shrink a little when pressed. |
| Switching tabs or filters | The indicator slides; cards that stay put don't move, new ones fade in. No card ever flies across the grid. |
| Hovering a card | The whole card (frame, art and label) lifts 4 px with a slight tilt and a soft shadow; nothing inside it moves on its own. Only with a mouse: on touch screens a tap would leave it raised. Pressing it settles it back down for a moment, like pushing a cartridge in. |
| Buttons | Primary buttons sit on a solid ledge (a darker edge under them, like a console button); outlined ones stay flat. Where there's a pointer, hover raises them 1 px; pressing pushes them down (60 ms). |
| Choosing a status | The chosen status fills with its colour and gives one springy pop (only when picked, not on every visit). |
| Lists appearing | The first 12 items fade and grow into place in sequence, 35 ms apart; the rest (below the fold) just appear, so long lists stay smooth. No vertical travel, since the page itself rises. |
| Focus | On buttons and links, the keyboard focus ring snaps in from slightly further out (text fields just show it). |
| Rating | Each block "writes" with a small springy pop as it fills. |
| Dialogs | Bottom sheet slides up on phones; pops in with a slight spring on larger screens. |
| Confirmations | A toast springs up from the bottom, stays three seconds, then drops away (220 ms) instead of vanishing. |
| Empty states | The illustration floats gently up and down. |
| Saving a session | A memory card pops up, ten pixels fly off it and "SAVED!" blinks once, with the usual toast. |
| Daily banner | Its "?" block bobs like one waiting to be hit. |

Timing tokens live on `:root` in `globals.css`: `--dur-quick` 120 ms, `--dur` 220 ms, `--dur-slow` 360 ms, with `--ease-out`, `--ease-in` and `--ease-spring` (a small overshoot, for things that "click" into place). A staggered list finishes within about 750 ms; everything else within 420 ms, except the idle float.

## Layout

- **Phone first.** Primary actions in thumb reach; "log a save" is a bottom sheet.
- **The diary is a timeline**, not a grid: dates down the left in mono, saves and sessions on the right.
- **The profile opens with the four slots**, large, like a card's contents screen.
- **Motion:** short and functional. One signature moment: a block "writes" with a brief fill when you save a rating.

## Voice

| Instead of | We say |
|------------|--------|
| "Add to backlog" | "Add to queue" |
| "Log" | "Save" |
| "Favourites" | "Slots" |
| "Lists" | "Shelves" |
| "Oops! Something went wrong 😢" | "That didn't save. Try again." |

## Next design steps

1. Confirm the name.
2. Turn the concept into a proper logo: either ourselves in Figma, or a freelance designer for a few hundred euros once the name is final. This is worth paying for.
3. Build the tokens above as CSS variables and a Tailwind theme (task F10).
4. Design three screens for the landing page: game page, log a save, diary (task V4).
