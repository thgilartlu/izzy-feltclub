# Izzy Felt Club Fabric Planner

A client-side felt toy materials planner made with plain HTML, CSS and JavaScript. It needs no build step and can be hosted on GitHub Pages.

## Using the planner

The default shape lengths are Circle 43 cm, Heart 50 cm and Star 57 cm. Edit any of them to match your pattern. Add each colour and its stock length on the Stock tab, then assign up to three ruffle colours and a collar colour to each toy. Use the plus button to add more ruffle slots.

Each selected colour placement uses the full shape length for every toy in the quantity. Repeated colours are counted once per slot. The stock list shows total committed cm, average cm for each toy using that colour, and what remains. A negative remainder means the plan needs more stock.

The Y2K theme stylesheet and fonts are loaded from Astryx's published theme package. Local colour fallbacks keep the app usable if that stylesheet is unavailable. The app stores its data in this browser's local storage. Use Backup to copy or import a portable JSON string.

The yards converter opens as a side drawer on desktop and a bottom sheet on narrow screens. It converts using 1 yard = 91.44 cm.

## GitHub Pages

The included workflow deploys the static site from the main branch. In the repository, choose **Settings → Pages → Build and deployment → Source → GitHub Actions**. The first successful workflow run publishes the app.

## Privacy

There is no server or account. Data stays in local storage on the device and browser that created it. Keep an exported backup if you want to move your plan or protect it from browser data being cleared.
