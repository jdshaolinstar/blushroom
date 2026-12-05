# Blushroom

**Your room, but pink.** Photograph the room you actually live in, add pieces you love (a photo, a product link, or let the app shop for you), and see them placed in *your* space. Then buy them for real, with live prices, and get a reveal film to share.

Built at the Draki Pink Hackathon, San Francisco, December 4, 2026. A native Android/iOS app (Expo / React Native). The primary color is `#FFBAFF`.

## Try it

- **Android APK (install directly):** https://expo.dev/artifacts/eas/O0nx6FLhftK0l1qWaESz_Bf_HfFHju4N1nWKk3eqDUc.apk
- **Expo build page:** https://expo.dev/accounts/hololoop-team/projects/blushroom/builds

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
