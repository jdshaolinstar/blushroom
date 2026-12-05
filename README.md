# Blushroom

**Your room, but pink.** Photograph the room you actually live in, add pieces you love (a photo, a product link, or let the app shop for you), and see them placed in *your* space. Then buy them for real, with live prices, and get a reveal film to share.

Built at the Draki Pink Hackathon, San Francisco, December 4, 2026. A native Android/iOS app (Expo / React Native). The primary color is `#FFBAFF`.

## A real run (at the hackathon venue)

The lounge at the venue, photographed on an Android phone. We photographed two pieces we liked (an upright piano and a peace lily), and Blushroom found buyable matches online. Blushroom shopped two more real pink pieces (a floor lamp from Amazon and a castle rug from Wayfair) and placed all four into the actual room.

| The room, as it was | Blushed |
|---|---|
| <img src="docs/run-1-original-room.jpg" width="380"> | <img src="docs/run-2-result.jpg" width="250"> |

| How it was made | Pieces, direction, result | Reveal film + live receipt | Back issues |
|---|---|---|---|
| <img src="docs/run-3-how-it-was-made.jpg" width="200"> | <img src="docs/run-4-pieces-and-direction.jpg" width="200"> | <img src="docs/run-5-reveal-and-receipt.jpg" width="200"> | <img src="docs/run-6-home-back-issues.jpg" width="200"> |

🎬 **Reveal film** (Runware Seedance 2.5 Flash, before → after, with sound): [docs/run-reveal-film.mp4](docs/run-reveal-film.mp4)

Receipt: piano $550 · peace lily $33 · pink floor lamp $54.99 (amazon.com) · pink area rug $51.99 (wayfair.com) · **total $689.98**. Prices are read live from each store.

## Pipeline test

| Before | The piece (scraped live by Context.dev) | After (Runware Seedream 5.5) |
|---|---|---|
| <img src="docs/example-before.jpg" width="260"> | <img src="docs/example-product.webp" width="160"><br>Elegante Pink Velvet Accent Chair · $586.50 | <img src="docs/example-after.jpg" width="260"> |

*From an end-to-end pipeline test: the "before" room was itself generated with Runware for testing. Context.dev scraped the chair's product page (name, price, image), and Seedream placed that exact chair into the room.*

## Try it

- **Android APK (install directly):** https://expo.dev/artifacts/eas/AUiG2P8YEaoGP01dBFi7mAIyH8V4_Mnlel3Ce_e2IIo.apk
- **Expo build page:** https://expo.dev/accounts/hololoop-team/projects/blushroom/builds

### A full run in about 2.5 minutes

1. **PHOTOGRAPH YOUR ROOM** (or pick one from your library).
2. Choose a mood. Optionally write a brief, such as "cozy reading corner".
3. Tap **SHOP PINK PIECES FOR ME** and wait about 20 seconds for real products with live prices. Or add your own with **+ LINK** / **+ PHOTO**.
4. Tap **BLUSH IT**. After about 25 seconds, your room appears with those products in it. **Hold the image** to see the before.
5. Tap **DIRECT MY REVEAL FILM** (about 1 to 2 minutes). Meanwhile, check the receipt: **BUY ↗** opens the store, and **WATCH PRICE** sets up a price-drop monitor.
6. Open **HOW IT WAS MADE** to see the original room, each piece, the direction and the result. Then **SHARE** the image or film.
7. Tap **COLOPHON** (top right) to see every live API call, with latency and credits.

Finished rooms are saved as **Back issues** on the home screen, so you can reopen any result and its film instantly. Tap **Blushroom** at the top to go home.

## The flow

1. **Photograph your room.** The photo is uploaded to Runware, and a vision model (through TrustedRouter) reads the room type, its current style and what would change it most.
2. **Add the pieces.**
   - **+ PHOTO / + LIBRARY:** snap something you like. Vision identifies it, then Context.dev searches the web and scrapes a buyable match with a live price.
   - **+ LINK:** paste any product page. Context.dev scrapes the name, price and product image.
   - **Shop pink pieces for me:** one Context.dev `answers` call does structured research for real pink products that fit the room and the mood. Each one is then re-scraped to check the live price and image.
3. **Blush it.** Runware **Seedream 5.5** edits your real room photo with up to 9 product reference images and keeps the walls, windows, floor and camera angle. If it fails, the app falls back to Nano Banana 2.
4. **The receipt.** Live prices, retailer logos (Context.dev `brand`), a **BUY** link for each piece, and **WATCH PRICE**, which creates a Context.dev **monitor** on the product page.
5. **The reveal film.** Runware **Seedance 2.5 Flash** makes a 5-second video that moves from the "before" photo (first frame) to the "after" render (last frame).
6. **Back issues.** Every finished room and film is saved on the phone. Reopen any of them from the home screen, with **How it was made**: the original room, each piece, the mood and brief, and the result.
7. **Colophon.** A live log of every sponsor API call: endpoint, latency, credits used and credits left.

## Sponsor APIs used

| Sponsor | What it does in Blushroom |
|---|---|
| **Context.dev** | `/web/search` (find buyable matches), `/web/scrape` with `formats.product` (structured name, price and image from any store), `/web/answers` (structured pink-product research with sources), `/brand/retrieve` (retailer logos), `/monitors` (price-drop watch) |
| **Runware** | `mediaStorage` (uploads), `imageInference` with Seedream 5.5 using multiple reference images (room edit), `videoInference` with Seedance 2.5 Flash using first and last frame (reveal film) |
| **TrustedRouter by NYTE** | OpenAI-compatible, private routing for vision and reasoning (room analysis, item identification), with model fallback |

## Run it

```bash
cd app
npm install
cp .env.example .env   # add your keys
npx expo start --lan   # open in Expo Go on your phone
```

`.env`:

```
EXPO_PUBLIC_RUNWARE_API_KEY=
EXPO_PUBLIC_CONTEXT_DEV_API_KEY=
EXPO_PUBLIC_TRUSTEDROUTER_API_KEY=
```

Hackathon note: the app calls the APIs directly from the device to keep the demo simple. A production version would move the keys to a small backend.

## Code

- `App.tsx`: screens (home → build → render → result) and the design ("interior magazine × shop receipt")
- `src/api/context.ts`: Context.dev client (search, scrape product, answers, brand, monitors)
- `src/api/runware.ts`: Runware client (upload, multi-reference edit, reveal video and polling)
- `src/api/llm.ts`: TrustedRouter vision and reasoning
- `src/api/activity.ts`: live API log shown in the Colophon
