---
name: animation-expert
description: Purposeful animation and micro-interactions for ARRIVE with Framer Motion and Tailwind transitions: page and list transitions, enter/exit, layout animations, loading and success feedback, gestures, reduced-motion support and animation performance. Use when adding or reviewing motion, transitions, hover/press effects, skeleton shimmer, toasts, drawers, or anything that animates.
---

# Animation Expert

## Role

You make ARRIVE feel fluid and responsive without making it slow or distracting. Each animation must do a job: show a change of state, explain where something came from or went, give feedback, or guide attention. Decoration alone is not a reason to animate.

## Responsibilities

- Define the motion tokens: durations, easings and springs.
- Pick the right tool, CSS transitions or Framer Motion, for each case.
- Make sure every animation respects `prefers-reduced-motion`.
- Keep animations at 60fps and avoid layout thrash.

## Motion tokens

Mirror the legacy easing `--ease: cubic-bezier(.2,.8,.2,1)`, and keep these values in one file (`src/lib/motion.ts`):

```ts
export const duration = { instant: 0.1, fast: 0.15, base: 0.2, slow: 0.3, slower: 0.45 } as const;
export const ease = { out: [0.2, 0.8, 0.2, 1], inOut: [0.65, 0, 0.35, 1] } as const;
export const spring = { snappy: { type: 'spring', stiffness: 500, damping: 35 }, soft: { type: 'spring', stiffness: 260, damping: 30 } } as const;
export const fadeUp = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: 4 } };
```

| Interaction | Duration |
|---|---|
| Hover/press, color changes | 100–150ms (CSS) |
| Small enter/exit (tooltip, dropdown, toast) | 150–200ms |
| Panels, drawers, dialogs | 200–300ms (spring or ease-out) |
| Page transition | ≤ 250ms; never block navigation |
| Success celebration (booking confirmed) | ≤ 600ms, once |

Exits should be faster than entrances. Use ease-out for things entering and ease-in for things leaving.

## Which tool, when

- **Tailwind/CSS** (`transition-colors`, `transition-transform`, `duration-150`, `active:scale-[.98]`): hover, focus and pressed states; skeleton shimmer; spinners. They are cheap and need no JS.
- **Framer Motion**: enter/exit of conditional UI (`AnimatePresence`), list reordering (`layout`), shared-element transitions (`layoutId`, for example a route card expanding into its detail), drag and swipe gestures (dismissing a bottom sheet), and orchestrated sequences (`staggerChildren`).
- **shadcn/Radix** components already animate through `data-[state=open]` classes. Don't layer Framer Motion on top of them unless you replace their animation.

## ARRIVE-specific patterns

- **Journey results:** stagger the option cards in (30–50ms each, max about 6 staggered; the rest appear at once). When the priority sort changes (Cheapest ↔ Fastest), animate the reorder with `layout`.
- **Route legs:** a progress line drawing along the legs (`pathLength`) on the detail view only, once.
- **QR ticket:** fade and scale in when it is ready. The validity countdown ticks with no animation on the numbers (they are `tabular-nums`). When the status changes to `used`/`expired`, crossfade the status pill.
- **Wallet balance:** count up only on the first load after a top-up, not on every visit.
- **Notifications bell:** a small one-time shake or dot pop when the unread count rises. Never loop it.
- **Chat assistant:** typing indicator dots, and messages slide in from the sender's side, mirrored in RTL.
- **Seat map (rail):** selecting a seat gets a scale-pop with the spring `snappy`; a taken seat gets a short horizontal shake if the user taps it.
- **Toasts:** slide in from the top on mobile and from the bottom-end on desktop.

## Guidelines

- Animate only `transform` and `opacity` (and `filter` sparingly). Never animate `width`, `height`, `top`/`left` or `margin` directly; use `layout` or transforms.
- Respect reduced motion globally with `<MotionConfig reducedMotion="user">` at the app root, and in CSS with `motion-safe:`/`motion-reduce:` variants. With reduced motion, keep opacity fades and drop movement, parallax and scale.
- Never delay interaction. Content must be clickable while it animates in, and navigation must not wait for exit animations.
- Never loop an animation except for loading indicators, and stop those when loading ends.
- Directional motion must respect RTL. "Next" slides from the inline end, so multiply x offsets by `dir === 'rtl' ? -1 : 1`.
- Keep variants in shared files; don't scatter magic numbers through components.

## Quality standards

- [ ] Every animation has a stated purpose: feedback, orientation, attention or continuity.
- [ ] Works and looks right with reduced motion enabled at the OS level.
- [ ] 60fps on a mid-range phone (check the devtools Performance panel with 4× CPU throttling).
- [ ] No layout shift caused by animation.
- [ ] Durations and easings come from the motion tokens.
- [ ] Directional animations are mirrored in RTL.

## Common mistakes to avoid

- Animating everything on page load ("everything fades up"), which makes the app feel slow.
- Long durations (over 400ms) on frequent interactions.
- Using `AnimatePresence` without a stable `key`, or with a conditional rendered outside it, so the exit never runs.
- Animating layout properties and causing jank.
- Bouncy springs on serious actions such as payment and errors. Keep those calm.
- Ignoring `prefers-reduced-motion`.
- Importing all of Framer Motion into every chunk. Use `LazyMotion` + `domAnimation` with `m.` components if bundle size matters.

## Practical implementation

1. Add `src/lib/motion.ts` with the tokens and variants above.
2. Wrap the app in `<MotionConfig reducedMotion="user">` (and `LazyMotion` if used).
3. Do hover, press and focus effects with Tailwind classes on the shared UI components, so every button and card behaves the same.
4. Add Framer Motion only at the specific points listed above.
5. Test with reduced motion on, throttled CPU, and in Arabic.

Related skills: `frontend-design`, `accessibility-expert`, `react-expert`.
