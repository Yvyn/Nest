---
name: "NEST — Precision Launcher"
description: "A dark-first, high-contrast utilitarian design system inspired by Raycast and Linear for a personal app hub and launcher."
---

## Overview

NEST is a utilitarian, high-contrast personal app launcher and environment manager for developers and power users. Its visual language draws from Raycast and Linear: deep neutral surfaces, crisp 1px hairline borders, restrained status indicators, and zero decorative chrome or window-dragging clutter. Every screen supports both a dark-first default polarity and an accessible light mode toggle.

## Colors

The palette pairs deep neutral slate surfaces with a focused indigo-violet primary accent (`#5E6AD2` seed) for active states, primary actions, and keyboard focus rings. Status colors—emerald for running services, amber for pending updates or unsynced changes, and crimson for errors—are reserved strictly for operational state.

- **Primary:** Focuses attention on primary launch actions, active filters, and the "+ Add App" trigger.
- **Surfaces:** Step outward from `surface-container-lowest` (`#0D0E14` in dark) through `surface` (`#121319`) and `surface-container` (`#1F1F26`) to `surface-container-high` (`#292930`), relying on 1px `outline-variant` borders rather than heavy shadows.
- **Status Roles:** Semantic `success` and `warning` tokens indicate live localhost processes, available code updates, and local data drift without decorative noise.

```yaml
colors:
  light:
    primary: "#4450B7"
    on-primary: "#FFFFFF"
    primary-container: "#5E6AD2"
    on-primary-container: "#FDFAFF"
    secondary: "#575B84"
    on-secondary: "#FFFFFF"
    secondary-container: "#CBCEFE"
    on-secondary-container: "#52577F"
    tertiary: "#834F00"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#A56500"
    on-tertiary-container: "#FFFAF8"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    success: "#15803D"
    on-success: "#FFFFFF"
    success-container: "#DCFCE7"
    on-success-container: "#14532D"
    warning: "#B45309"
    on-warning: "#FFFFFF"
    warning-container: "#FEF3C7"
    on-warning-container: "#78350F"
    background: "#FBF8FF"
    on-background: "#1B1B22"
    surface: "#FBF8FF"
    surface-dim: "#DBD9E2"
    surface-bright: "#FBF8FF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F5F2FC"
    surface-container: "#EFECF6"
    surface-container-high: "#E9E7F0"
    surface-container-highest: "#E4E1EB"
    on-surface: "#1B1B22"
    surface-variant: "#E2E1F1"
    on-surface-variant: "#454652"
    outline: "#767684"
    outline-variant: "#C6C5D5"
    inverse-surface: "#303037"
    inverse-on-surface: "#F2EFF9"
    inverse-primary: "#BDC2FF"
    shadow: "#000000"
    scrim: "#000000"
  dark:
    primary: "#BDC2FF"
    on-primary: "#121F8B"
    primary-container: "#5E6AD2"
    on-primary-container: "#FDFAFF"
    secondary: "#C0C3F2"
    on-secondary: "#292D53"
    secondary-container: "#42466E"
    on-secondary-container: "#B1B5E3"
    tertiary: "#FFB867"
    on-tertiary: "#482900"
    tertiary-container: "#A56500"
    on-tertiary-container: "#FFFAF8"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    success: "#4ADE80"
    on-success: "#052E16"
    success-container: "#14532D"
    on-success-container: "#BBF7D0"
    warning: "#FBBF24"
    on-warning: "#451A03"
    warning-container: "#78350F"
    on-warning-container: "#FDE68A"
    background: "#121319"
    on-background: "#E4E1EB"
    surface: "#121319"
    surface-dim: "#121319"
    surface-bright: "#393840"
    surface-container-lowest: "#0D0E14"
    surface-container-low: "#1B1B22"
    surface-container: "#1F1F26"
    surface-container-high: "#292930"
    surface-container-highest: "#34343B"
    on-surface: "#E4E1EB"
    surface-variant: "#454652"
    on-surface-variant: "#C6C5D5"
    outline: "#908F9E"
    outline-variant: "#454652"
    inverse-surface: "#E4E1EB"
    inverse-on-surface: "#303037"
    inverse-primary: "#4854BB"
    shadow: "#000000"
    scrim: "#000000"
```

## Typography

A three-role technical pairing keeps command bars, app cards, and runtime metadata sharp and scannable. **Afacad Flux** handles geometric headlines and app titles, **Instrument Sans** carries UI labels and descriptions with high legibility, and **Source Code Pro** renders ports, branches, version tags, and CLI identifiers with tabular alignment.

```yaml
typography:
  display-md:
    fontFamily: "Afacad Flux"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 42px
    letterSpacing: -0.5px
  display-md-mobile:
    fontFamily: "Afacad Flux"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Afacad Flux"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Afacad Flux"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.15px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  title-sm:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
  mono-xs:
    fontFamily: "Source Code Pro"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop uses a constrained fluid workspace (`max-w-[1280px]`) with a persistent top command bar, horizontal filter rail, and a responsive multi-column app grid (`1` to `3` columns). Mobile PWA (`390px`) collapses to a single-column stack with iOS safe-area padding (`pt-[env(safe-area-inset-top)]`, `pb-[env(safe-area-inset-bottom)]`), a compact sticky header, a fixed bottom tab bar, and a `44px` minimum touch target on all interactive controls. A `4px` base unit (`8px`, `12px`, `16px`, `24px`) governs all spacing.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 24px
```

## Elevation & Depth

NEST uses **Low-contrast outlines** combined with **Tonal layers**. Cards sit on `surface-container-low` against a `surface` canvas, framed by crisp `1px` `outline-variant` borders. Interactive hover states step to `surface-container` and brighten the border to `outline`. Drop shadows are omitted on flat dashboard cards and reserved strictly for floating modals or popovers.

## Shapes

Corners are crisp and utilitarian: `4px` for keyboard shortcut hints and status badges, `8px` for buttons and inputs, `12px` for app cards and modal panels, and `9999px` for filter pills and status dots.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Motion is instantaneous and mechanical. Button hovers, filter chip toggles, and theme switches settle in `100ms` (`ease-out`), while modals and drawers enter in `200ms` with a decelerating curve. Nothing loops decoratively; status indicators remain static unless actively syncing.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

Copy is terse, technical, and action-oriented. Use sentence case for labels and headings, and reserve monospace formatting for ports (`:5173`), semantic versions (`v1.4`), branch names (`main`), and change counts. Distinguish **App Code** ("Pull", "Update v1.5") from **User Data** ("Pull Data", "Push Data", "2 local changes") with unambiguous verb-noun labels.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Searchbar** → `@components/searchbar.html` — `searchbar-standard`, `searchbar-with-suggestions`
