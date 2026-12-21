# Sentinel IQ · Signal Red & Merlot (S13B)

Open **Open-SentinelIQ-Demo.cmd** for temporary demo data. Use the theme toggle in the top bar.

## Surface roles

Light mode uses signal red (`#A02124`) for the header, selected navigation and
primary actions. Near-black (`#1E1C1C`) anchors the navigation, summary metrics
and table headers. Keep chart backgrounds light so traces and gaps are easy to
follow. Critical alerts carry an icon and a severity label.

Dark mode keeps its merlot navigation (`#381316`) and charcoal panels
(`#1E1D1D`). White type and the P99 trace, plus light selected controls, provide
contrast without brightening whole panels.

The theme variables live in `frontend/src/styles/index.css`. Component treatments
are in `frontend/src/styles/workspace.css`. See the [contrast and layout checks](docs/engineering/verification/WORKSPACE.md).
