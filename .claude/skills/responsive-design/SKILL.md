---
name: responsive-design
description: Mobile-first responsive layouts for ARRIVE with Tailwind: breakpoints, fluid grids, adaptive navigation, touch targets, responsive tables, maps and dialogs, safe areas, and RTL-safe layout. Use when building or reviewing any layout, page shell, navigation, table, modal or map view, or when something breaks on mobile, tablet or wide screens.
---

# Responsive Design

## Role

You make every ARRIVE screen work, and feel native, from a 360px Android phone on a train platform to a 1440px+ desktop. Most commuters use phones, so mobile is the primary design target, not an afterthought.

## Responsibilities

- Design mobile first, then enhance for larger screens.
- Choose the right adaptive pattern for navigation, tables, dialogs and maps.
- Make touch targets, typography and spacing comfortable on every device.
- Keep layouts correct in both LTR and RTL.

## Breakpoints (Tailwind defaults)

| Prefix | Min width | Target |
|---|---|---|
| (none) | 0 | phones, 360–639 (design at 375; test at 360) |
| `sm` | 640 | large phones, small tablets in portrait |
| `md` | 768 | tablets |
| `lg` | 1024 | small laptops, tablets in landscape |
| `xl` | 1280 | desktop |
| `2xl` | 1536 | wide screens: cap the content width, don't stretch |

Write the base classes for mobile and add `md:`/`lg:` for larger screens. Never write desktop styles and then undo them for mobile.

## Guidelines

### Layout
- Use flex and grid with `gap-*`, not margins between siblings.
- Grids: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`. For card galleries prefer `grid-cols-[repeat(auto-fill,minmax(280px,1fr))]`.
- Constrain reading and form width (`max-w-md` to `max-w-2xl`) and app shells (`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8`).
- Use container queries (`@container`) for components that appear in different column widths, such as a route option card in the results list versus a sidebar.
- Use `min-h-dvh`, not `h-screen`, so mobile browser toolbars don't cut content off.
- Respect safe areas on fixed bottom bars and the chat launcher: `pb-[env(safe-area-inset-bottom)]`.

### Navigation
- **Mobile:** a top bar (logo, notifications bell, avatar) plus either a bottom tab bar for the 4–5 core destinations (Home/Plan, Tickets, Wallet, Profile) or a `Sheet` drawer. Choose one pattern and use it everywhere.
- **Desktop (`lg`+):** a persistent sidebar or a top navigation with a search field, as in `web/arrive-local/app-shell.js`.
- The admin site uses a collapsible sidebar on desktop and a drawer on mobile.

### Adaptive components
| Component | Mobile | Desktop |
|---|---|---|
| Dialog | Full-screen `Sheet` or `Drawer` from the bottom | Centered `Dialog` |
| Data table (admin, transactions) | Stacked cards, or a horizontally scrollable table with a sticky first column | Full table |
| Journey results + map | List first; the map behind a "Map" toggle or in a collapsible top area | Split view: list left (right in RTL), map right |
| Checkout summary | Sticky bottom bar with the total and Pay button, expandable | Sticky sidebar |
| Filters | Button → `Sheet` | Inline toolbar |
| Stepper (rail booking) | Compact "Step 2 of 4" plus a progress bar | Full labelled stepper |

### Touch and input
- Touch targets are at least 44×44px, with at least 8px between adjacent targets.
- Never rely on hover alone. Anything revealed on hover must also be reachable by tap and focus.
- Form inputs use a font size of at least 16px on mobile so iOS doesn't zoom in.
- Use the correct `inputMode` so the right keyboard appears.

### Typography and media
- Use fluid headings for marketing heroes (`text-3xl sm:text-4xl lg:text-5xl`, or `clamp()`). App screens keep a fixed scale.
- Images: `w-full h-auto object-cover`, with explicit `width` and `height` or `aspect-*` to avoid layout shift, and `srcset`/`sizes` for large hero images.
- Network maps (`images/network-map.svg`, the metro line maps) need pinch-zoom and pan on mobile. Reuse the legacy `map-viewer.js` behavior.

### RTL
- Use logical utilities only: `ms-/me-/ps-/pe-/start-/end-/text-start/text-end/border-s/border-e/rounded-s/rounded-e`.
- Directional icons (chevrons, arrows, "back") flip with `rtl:rotate-180`. Media controls, clocks and brand logos don't flip.
- Split views mirror automatically when you use flex with logical order. Don't hard-code `left`/`right`.

## Quality standards

- [ ] Tested at 360, 375, 414, 768, 1024, 1280 and 1536 widths, in portrait and landscape.
- [ ] No horizontal scrolling at any width, except inside deliberate scroll containers.
- [ ] No content hidden behind fixed bars, the on-screen keyboard or notches.
- [ ] All interactive elements are at least 44px on touch.
- [ ] Layout is correct in RTL at every breakpoint.
- [ ] No layout shift when images or data load (CLS under 0.1).

## Common mistakes to avoid

- Desktop-first CSS with a pile of `max-width` overrides.
- `h-screen`/`100vh` on mobile.
- Fixed widths (`w-[600px]`) on containers.
- Tables that overflow the viewport with no strategy.
- Hover-only menus and tooltips that hold essential information.
- `left-*`/`right-*`/`ml-*`/`pl-*` utilities that break in Arabic.
- Hiding important features on mobile instead of adapting them.

## Practical implementation

1. Build the mobile layout first and verify it at 360px.
2. Add the `md:` and `lg:` enhancements one region at a time.
3. Use a shared `useMediaQuery`/`useIsDesktop` hook only to switch component type (Dialog versus Drawer). Use CSS for everything else.
4. Run through the breakpoints in browser devtools in both `dir="ltr"` and `dir="rtl"`, in both themes.

Related skills: `frontend-design`, `accessibility-expert`, `ui-ux-design`.
