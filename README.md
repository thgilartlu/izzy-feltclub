# Izzy Felt Club Fabric Planner

A client-side felt toy materials planner made with plain HTML, CSS and JavaScript. It needs no build step and can be hosted on GitHub Pages.

## Using the planner

Add stock under Ruffles, Felt or Tape. Ruffles and Tape are tracked in linear centimetres. Felt is tracked as a strip width and length, such as 20 × 60 cm. A felt colour's cut layout shows the planned base and hat patterns, tries 90° rotations, and estimates how many fit.

Each toy has a name, quantity, one shape, one optional base felt, one optional hat felt, any number of ruffle placements, one optional ruffle collar, and any number of tape extras. Base bounds are Circle 12 × 12 cm and Heart/Star 13.5 × 14 cm; the universal hat is a 5 × 7 cm triangle. The editable ruffle and tape lengths default to Circle 43 cm, Heart 50 cm and Star 57 cm. A collar uses 10 cm for every toy, regardless of shape.

Ruffle and Tape stock rows show committed length, average length per toy using that colour, and remaining stock. Felt rows show required pattern cuts, how many fit, and unused strip length. The layout packs rectangular pattern bounds; actual curved shapes can sometimes nest more tightly when cut by hand. Backups export version 2 and still import version 1 plans, migrating their existing colours to Ruffles.

The Y2K theme stylesheet and fonts are loaded from Astryx's published theme package. Local colour fallbacks keep the app usable if that stylesheet is unavailable. The app stores its data in this browser's local storage. Use Backup to copy or import a portable JSON string.

The yards converter opens as a side drawer on desktop and a bottom sheet on narrow screens. It converts using 1 yard = 91.44 cm.

## GitHub Pages

The included workflow deploys the static site from the main branch. In the repository, choose **Settings → Pages → Build and deployment → Source → GitHub Actions**. The first successful workflow run publishes the app.

## Privacy

There is no server or account. Data stays in local storage on the device and browser that created it. Keep an exported backup if you want to move your plan or protect it from browser data being cleared.
