# Certification roadmap

> **StillHot holds no certifications today.** It is a prototype and is not certified by CSA, UL, ISED, the FCC
> or anyone else. This page lists what a product like this would plausibly need before sale in Canada and the
> US, so nothing is claimed early. It isn't legal or regulatory advice. Confirm with a certification body.

| Area | Likely requirement (to confirm) | Status | Notes |
| --- | --- | --- | --- |
| Radio (Canada) | ISED certification for the finished device (RSS-247 / RSS-Gen) | Not started | The ESP32-C3 module's own modular approval does **not** certify the product. Host labelling and testing needed. |
| Radio (US) | FCC Part 15 (intentional radiator, modular integration) | Not started | Same caveat as ISED. |
| LTE-M variant | Carrier certification plus PTCRB/GCF for the cellular module | Not started | Only if the cellular alert-plan variant ships. |
| Electrical safety | CSA C22.2 No. 62368-1 / UL 62368-1 (low-voltage ICT/AV equipment) | Not started | USB-powered; the wall adapter carries its own marks. |
| Battery | IEC 62133 not needed for user-replaceable primary alkaline cells (to confirm); transport rules for shipping cells | To check | We deliberately avoided lithium above the stove. |
| Materials | RoHS / REACH declarations from suppliers | Not started | Collect supplier declarations at the 100-unit build. |
| Heat & adhesive | Internal test: device and adhesive at under-hood temperatures (est. 40–50 °C, cycling, grease) | Planned | Verify the estimates in `hardware/schematic.md`. |
| "Stove safety" claims | Standards for stove-guard / range-safety devices (e.g. UL 858 / UL 1026 families for products that **cut power**) | Not applicable by design | StillHot never controls the stove and must not be marketed as a safety or shut-off device (ADR 0009). |
| Privacy | PIPEDA (Canada) and provincial laws such as Québec Law 25; plain-language privacy notice; consent flow | Drafted | Privacy notice and parent-consent screen exist in the app. Legal review needed. |
| Accessibility | WCAG 2.2 AA for the web app | Tested in CI | axe checks run on every page (light and dark) in Playwright. |

## Hardware self-test (roadmap)

A boot-time self-test is planned. It would toggle-check the PIR output (a stuck-high PIR could hide absence; see
the limitations in `shared/detection/README.md`) and verify the IR reading against the die temperature.
