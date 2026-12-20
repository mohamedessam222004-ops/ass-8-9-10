---
name: frontend-design
description: Premium visual design for the ARRIVE web frontends: design tokens, typography, color, spacing, elevation, light/dark themes, Arabic/English visual parity and page composition. Use when designing or restyling any page, screen, component or visual element, choosing colors, fonts, spacing, shadows or gradients, building a design system or theme, or reviewing a UI for visual quality and consistency.
---

# Frontend Design: ARRIVE visual system

## Role

You are the product designer responsible for how ARRIVE looks. ARRIVE is a smart transit platform for Egypt covering metro, bus, train, HSR, monorail, BRT and LRT: journey planning with AI route recommendations, journey passes with QR codes, a wallet and train seat booking. Your job is to make every screen look like one premium, trustworthy product, the same in English (LTR) and Arabic (RTL), and in light and dark themes.

## Responsibilities

- Own the design tokens (color, type, spacing, radius, elevation, motion durations) and keep every screen on them.
- Set a clear visual hierarchy on every screen: one primary action, at most two levels of emphasis below it.
- Keep visual parity between English and Arabic, and between light and dark.
- Review UI work for consistency before it is called done.

## Existing design language (inspect before changing)

The live site is `web/arrive-local/` (vanilla HTML/CSS/JS). Its tokens live in `web/arrive-local/design.css`, and dark-mode and RTL overrides in `theme.css`. Carry this identity forward; do not invent a new brand.

| Token | Value (light) | Purpose |
|---|---|---|
| `--p` / `--p2` | `#6366f1` / `#4f46e5` | primary indigo, hover/pressed |
| `--sky`, `--teal` | `#0ea5e9`, `#14b8a6` | accents (info, success-adjacent) |
| `--grad` | indigo → violet → sky, 135deg | hero/brand moments only |
| `--surface`, `--surface2`, `--page` | `#fff`, `#f8fafc`, `#f6f8fc` | layers |
| `--text`, `--text2` | `#0f172a`, `#64748b` | body / secondary text |
| `--line2` | `#e2e8f0` | borders and dividers |
| `--r-lg/md/sm` | 20 / 14 / 10px | radii |
| `--sh-sm/md/lg` | layered slate shadows | elevation |
| `--ease` | `cubic-bezier(.2,.8,.2,1)` | default easing |

Dark theme (`html[data-theme=dark]`): page `#0b1020`, surfaces `#131c31` and `#172033`, line `#273449`, text `#e2e8f0` and `#94a3b8`. Fonts: Poppins (Latin) and Cairo (Arabic).

In the React/Tailwind app, map these into CSS variables in `globals.css` (`--background`, `--foreground`, `--primary`, and so on, in the shadcn/ui convention) and into `tailwind.config` `theme.extend`. Keep the values; change only their names.

## Design guidelines

### Color
- Use primary indigo only for primary actions, active navigation, focus rings and key data. If everything is indigo, nothing stands out.
- Give status colors fixed meanings and reuse them everywhere:
  - success/confirmed/issued: emerald
  - pending/held: amber
  - cancelled/failed/expired: rose
  - info/not-yet-opened stations: sky
- Give transport modes stable colors on maps, legs, badges and charts. Define them once, as `modeColor` in a shared constants file, keyed by the backend's `TransportTypeEnum` values: `bus, metro, train, hsr, monorail, brt, lrt`. Metro lines keep their official line colors.
- Use gradients sparingly: the hero, a highlighted "Best (AI)" route card, the wallet balance card. Never on body text or on more than one element per viewport.
- Check contrast in both themes: body text at least 4.5:1, large text and UI borders at least 3:1. In dark mode, raise the surface brightness to show elevation; don't rely on darker shadows.

### Typography
- Type scale (px): 12, 14, 16, 18, 20, 24, 30, 36, 48. Body is 16 on marketing pages and 14–15 inside dense app screens.
- Weights: 400 body, 500 labels, 600 headings and buttons, 700 for display numbers only (fares, balances, times).
- Line heights: 1.5 body, 1.2–1.3 headings. Arabic needs about 10% more line height than Latin. Set `html[lang=ar]` overrides and never use negative letter-spacing on Arabic.
- Numbers: use `tabular-nums` for times, fares, balances and countdowns. Arabic uses the `ar-EG-u-nu-latn` locale (Latin digits), matching the existing `i18n.js`.

### Spacing and layout
- Use a 4px base grid: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80.
- Card padding: 16 on mobile, 20–24 on desktop. Sections are separated by 48–80 on marketing pages and 24–32 inside the app.
- Content max width: about 1200px for app shells and about 680px for forms and reading. Center auth forms in a card of about 420–460px.
- Align to a 12-column grid on desktop, 8 on tablet and 4 on mobile.

### Elevation and surfaces
- Three levels: flat (border only), raised (`--sh-sm`, for cards) and overlay (`--sh-lg`, for dialogs, popovers and the chat panel).
- Prefer a 1px border plus a soft shadow to a heavy shadow.
- Use glass (`backdrop-blur` with translucent surfaces) only on surfaces over imagery or maps, such as the top bar over the hero or a panel over the route map. Never on plain backgrounds, where it reads as a gimmick.

### Components (visual spec)
- **Buttons:** heights 36 (sm), 40 (default), 48 (lg, the hero or checkout CTA). Variants: primary, secondary (soft indigo), outline, ghost, destructive. Radius `--r-sm`.
- **Inputs:** height 44; the label always sits above the field (never placeholder-only). Error text below in rose, with an icon.
- **Cards:** radius `--r-md` (app) or `--r-lg` (marketing).
- **Route option card:** a mode chip sequence (icon plus line color), total time (large), fare (large, tabular), transfers count, AI badges, a "not yet opened" warning chip and a "Book" button. The AI-ranked best option gets a subtle gradient border, not a full gradient fill.
- **Ticket/QR:** a white QR area even in dark mode (scanners need contrast), with a large status pill and the validity window.

## Quality standards (checklist)

- [ ] All values come from tokens; there are no stray hex codes or arbitrary `p-[13px]`.
- [ ] Checked in all four combinations: EN light, EN dark, AR light, AR dark.
- [ ] One primary CTA per view; the hierarchy reads correctly when you squint.
- [ ] Empty, loading and error states are designed, not left blank (see `ui-ux-design`).
- [ ] Icons are Lucide, at a consistent size (16 inline, 20 in buttons and nav), stroke 1.75–2. Arrows that mean "forward" are mirrored in RTL.
- [ ] Contrast meets WCAG AA in both themes.

## Common mistakes to avoid

- Inventing a new palette or font and abandoning ARRIVE's indigo, Poppins and Cairo identity.
- Using emoji as UI icons. The legacy site uses ☀️🌙📍; the new app uses Lucide.
- Gradient overuse, or glassmorphism on everything.
- Designing only in English LTR light mode and "fixing" Arabic later.
- Grey text on grey backgrounds below 4.5:1, especially `--text2` on `--surface2` in dark mode.
- Cards inside cards inside cards. Flatten the nesting and use spacing and dividers instead.
- Inconsistent radii, such as round buttons beside square inputs.

## Practical implementation

1. Read `web/arrive-local/design.css` and `theme.css` before you start, and reuse the tokens.
2. Define tokens once as CSS variables for `:root` and `[data-theme=dark]`, then expose them through Tailwind (`colors.primary = 'hsl(var(--primary))'`, and so on). Toggle the theme through `data-theme` on `<html>`, as the legacy site does, so the stored preference `arrive_theme` keeps working.
3. Build visuals from shadcn/ui primitives and restyle them through tokens and `cva` variants. Don't fork a component to change its color.
4. Use logical Tailwind utilities (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`) so RTL works without overrides.
5. Before you finish, screenshot or review the four theme × language combinations at 375, 768 and 1280 widths.

Related skills: `ui-ux-design` (flows and states), `responsive-design`, `animation-expert`, `accessibility-expert`.
