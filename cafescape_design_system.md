---
name: "CafeScape Design System"
description: "Editorial, warm specialty-coffee UI design system for CafeScape, an AI-powered café discovery and business management platform in Jaipur, India."
---

## Overview

CafeScape is an AI-powered café discovery and business management platform built exclusively for Jaipur's thriving specialty coffee culture. The visual language balances **quiet editorial luxury** with **high-clarity SaaS utility**—pairing warm, tactile coffee-house surfaces (Deep Espresso Brown, Warm Cream, Ivory, and Beige) with crisp Charcoal typography and Muted Sage Green accents.

Designed for both **café explorers** (discovering roasteries, heritage courtyard cafés, and pour-over bars across C-Scheme, Bani Park, Malviya Nagar, and Johari Bazaar) and **café founders/managers** (tracking footfall, table turnover, and AI sentiment), the system uses generous breathing room, editorial serif headlines, large café photography, soft rounded cards, and subtle ambient shadows.

## Colors

The palette is anchored in **Deep Espresso Brown** (`#3B2314`) as the primary brand color, **Warm Cream** (`#F5EDE2`) as the secondary surface, and **Muted Sage Green** (`#6E8268`) as the accent—supported by **Ivory** (`#FAF6F0`), **Beige** (`#EAE0D2`), and **Charcoal** (`#26221F`) neutrals.

- **Primary (Deep Espresso Brown):** Used for primary CTAs, active navigation states, and high-emphasis brand anchors.
- **Secondary (Warm Cream):** Used for secondary surfaces, subtle card backgrounds, and warm editorial containers.
- **Accent (Muted Sage Green):** Used for AI-match highlights, open-now indicators, growth trends, and botanical accents.
- **Neutrals (Ivory, Beige, Charcoal):** Ivory forms the primary canvas background; Beige frames subtle dividers and secondary panels; Charcoal carries primary body text and data.

```yaml
colors:
  deep-espresso: "#3B2314"
  warm-cream: "#F5EDE2"
  muted-sage: "#6E8268"
  sage-tint: "#E4EDE1"
  sage-deep: "#394C35"
  beige: "#EAE0D2"
  ivory: "#FAF6F0"
  charcoal: "#26221F"
  success: "#2E6B3E"
  on-success: "#FFFFFF"
  warning: "#9A5B06"
  on-warning: "#FFFFFF"
  error: "#BA1A1A"
  on-error: "#FFFFFF"
  light:
    primary: "#3B2314"
    on-primary: "#FAF6F0"
    primary-container: "#5D402F"
    on-primary-container: "#FFEDE5"
    secondary: "#755940"
    on-secondary: "#FFFFFF"
    secondary-container: "#F5EDE2"
    on-secondary-container: "#3B2314"
    tertiary: "#394C35"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#E4EDE1"
    on-tertiary-container: "#20361D"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#FAF6F0"
    on-background: "#26221F"
    surface: "#FAF6F0"
    surface-dim: "#EAE0D2"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F5EDE2"
    surface-container: "#EAE0D2"
    surface-container-high: "#E2D6C7"
    surface-container-highest: "#D9CBB9"
    on-surface: "#26221F"
    surface-variant: "#F0DFD7"
    on-surface-variant: "#50443F"
    outline: "#82746E"
    outline-variant: "#D4C3BB"
    inverse-surface: "#26221F"
    inverse-on-surface: "#FAF6F0"
    inverse-primary: "#E7BEA8"
  dark:
    primary: "#E7BEA8"
    on-primary: "#3B2314"
    primary-container: "#5D402F"
    on-primary-container: "#FFEDE5"
    secondary: "#E5BFA1"
    on-secondary: "#432B16"
    secondary-container: "#5C412A"
    on-secondary-container: "#F5EDE2"
    tertiary: "#B3CEAC"
    on-tertiary: "#20361D"
    tertiary-container: "#364C32"
    on-tertiary-container: "#E4EDE1"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#18120D"
    on-background: "#EDE0D8"
    surface: "#18120D"
    surface-dim: "#120D09"
    surface-bright: "#3F3832"
    surface-container-lowest: "#120D09"
    surface-container-low: "#201A15"
    surface-container: "#241E19"
    surface-container-high: "#2F2923"
    surface-container-highest: "#3A332E"
    on-surface: "#EDE0D8"
    surface-variant: "#50443F"
    on-surface-variant: "#D4C3BB"
    outline: "#9C8E87"
    outline-variant: "#50443F"
    inverse-surface: "#EDE0D8"
    inverse-on-surface: "#26221F"
    inverse-primary: "#3B2314"
```

## Typography

CafeScape pairs **Bodoni Moda** (high-contrast editorial Didone serif) for display and headline moments with **Raleway** (clean geometric sans-serif) for UI controls, body copy, and navigation, and **JetBrains Mono** for tabular analytics, pricing in `₹`, and time slots.

Every display and headline level above `32px` defines a `-mobile` counterpart so editorial impact scales cleanly down to `390px` viewports.

```yaml
typography:
  display-lg:
    fontFamily: "Bodoni Moda"
    fontSize: 52px
    fontWeight: 600
    lineHeight: 58px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Bodoni Moda"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 38px
    letterSpacing: -0.25px
  display-md:
    fontFamily: "Bodoni Moda"
    fontSize: 40px
    fontWeight: 600
    lineHeight: 46px
    letterSpacing: -0.25px
  display-md-mobile:
    fontFamily: "Bodoni Moda"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.2px
  headline-lg:
    fontFamily: "Bodoni Moda"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 38px
    letterSpacing: -0.15px
  headline-md:
    fontFamily: "Bodoni Moda"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Raleway"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  title-md:
    fontFamily: "Raleway"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0.1px
  body-lg:
    fontFamily: "Raleway"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0.1px
  body-md:
    fontFamily: "Raleway"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0.15px
  body-sm:
    fontFamily: "Raleway"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0.2px
  label-lg:
    fontFamily: "Raleway"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.25px
  label-md:
    fontFamily: "Raleway"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.4px
  label-sm:
    fontFamily: "Raleway"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.5px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

CafeScape uses a **12-column responsive grid** on desktop (`max-width: 1280px`, `24px` gutters, `32px` page margins), an **8-column grid** on tablet (`768px–1023px`, `20px` gutters, `24px` margins), and a **4-column fluid grid** on mobile (`<768px`, `16px` gutters, `16px` margins).

All spacing is built on a strict `4px` base unit (`8px` primary rhythm). Dashboard views support a comfortable default density with `24px` card padding and `16px` data-row heights.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
  3xl: 48px
  4xl: 64px
```

## Elevation & Depth

Hierarchy relies on **tonal surface layering** paired with **warm, extra-diffused ambient shadows**. Cards sit on `surface-container-lowest` (`#FFFFFF`) over an `ivory` (`#FAF6F0`) canvas, framed by a hairline `1px` `outline-variant` (`#D4C3BB`) border and a soft espresso-tinted shadow (`0 8px 24px -4px rgba(59, 35, 20, 0.06)`). Modals and floating search popovers step up to `0 20px 40px -8px rgba(59, 35, 20, 0.14)`.

## Shapes

The shape language is **softly architectural**—generous rounded corners echo ceramic vessels and Jaipur arches without feeling overly bubbly. Interactive pills and badges use `full` (`9999px`), buttons and inputs use `md` (`12px`), café and stat cards use `lg` (`16px`), and modals or hero banners use `xl` (`24px`).

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Motion is **calm, tactile, and unhurried**, inspired by the steady pour of specialty coffee. Button presses and hover lifts respond within `150ms` using `transform` and `opacity` only; modals, filter drawers, and toast notifications enter over `240ms` with a decelerating curve and exit in `160ms`. All animations respect `prefers-reduced-motion`.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  surface-exit:
    duration: 160ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Warm, knowledgeable, and grounded in Jaipur's hospitality—concise without being sterile. Never use generic hype ("world-class", "revolutionary").
- **Capitalisation:** Sentence case for all UI headings, buttons, navigation items, and form labels; Title Case only for proper nouns (e.g., *C-Scheme*, *Johari Bazaar*, *Half Light Coffee Roasters*).
- **Terminology:** Use *Café* (with acute accent), *Roastery*, *Neighborhood*, *Curated Match*, and *Table*.
- **Numbers & currency:** Format Indian Rupees as `₹450` (no decimal `.00` for whole amounts) and use `tabular-nums` (`font-mono`) for all metrics, ratings, and timestamps.
- **Empty & error states:** Always pair a calm explanation with a single clear next step (e.g., *"No cafés match these filters in Bani Park. Clear filters to explore nearby neighborhoods."*).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chart** → `@components/chart.html` — `chart-default`
- **Filter Panel** → `@components/filter-panel.html` — `filter-panel-default`
- **Footer** → `@components/footer.html` — `footer-default`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Loading** → `@components/loading.html` — `loading-linear`, `loading-linear-2`, `loading-circular`, `loading-circular-2`, `loading-meter`
- **Modal** → `@components/modal.html` — `modal-standard`, `modal-alert`, `modal-drawer`
- **Navigation** → `@components/navigation.html` — `navigation-default`
- **Searchbar** → `@components/searchbar.html` — `searchbar-standard`, `searchbar-with-suggestions`
- **Sidebar** → `@components/sidebar.html` — `sidebar-default`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Toast** → `@components/toast.html` — `toast-success`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
