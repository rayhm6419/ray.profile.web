# Ray Lei — Data Analyst Portfolio

**Live site: https://rayhm6419.github.io/ray.profile.web/**

An interactive portfolio for Ray (Haoming) Lei, a data analyst in Bellevue, WA, working in
last-mile logistics: demand forecasting, KPI dashboards, and AI agents built with Claude Code.

## What's on the page

- **Hello** – an animated avatar that follows your cursor.
- **Experience** – a scroll-driven scene: Ray types on a laptop while you read his work history,
  then puts it down, stands up and walks over to point at the projects.
- **Projects** – case studies with small interactive charts (late deliveries, inventory planning,
  ERP supply-chain KPIs, a Power BI rework).
- **Contact** – email, LinkedIn, GitHub and a downloadable résumé.

## How it's built

Plain HTML, CSS and JavaScript with no framework or build step.

- The scroll animation is a sequence of 240 WebP frames drawn to a `<canvas>`, scrubbed by
  scroll position, with a real-time typing loop while you rest on the Experience section.
- Charts are hand-made SVG (`js/charts.js`), configured from `data-*` attributes in the HTML.
- Fonts: [Outfit](https://fonts.google.com/specimen/Outfit) and
  [Space Mono](https://fonts.google.com/specimen/Space+Mono) from Google Fonts (SIL Open Font License).

## Credits

Design inspired by [David Heckhoff](https://david-hckh.com). The layout ideas (pill navigation,
tilted labels) were used as a visual reference only. No code or assets from his site are used here.
All code, images and video in this repository are Ray's own.

## Contact

Ray Lei · [LinkedIn](https://www.linkedin.com/in/raymond0320/) · [GitHub](https://github.com/rayhm6419)
