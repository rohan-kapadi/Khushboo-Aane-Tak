# Khusboo Aane Tak — 3-Minute Demo Video Script

**Target length:** 2:50 – 2:58 (strictly under 3:00)
**Tone:** Warm, clear, confident, story-first.
**Before hitting record:**
- Open the **live Amplify URL** (or `localhost:5173`) in a clean browser window.
- Pre-open tabs in order:
  1. **Tab 1:** Khusboo Aane Tak Home (`#/`)
  2. **Tab 2:** AWS Console — Lambda (`andaaz-api` + Function URL)
  3. **Tab 3:** AWS Console — S3 (`andaaz-se-rohan-2026`)
  4. **Tab 4:** AWS Console — DynamoDB (`andaaz-recipes` → Explore items)
- Reset `sample-halwa` (or keep a real recorded recipe ready in **Your Saved Recipes**) so you can show calibration live.
- Turn on system audio if you want viewers to hear **Read aloud** / **Hear dadi**.

---

## Scene-by-Scene Script

### 0:00 – 0:20 · Hook (The Problem)
**Screen:** Start on Tab 1 — **Home page (`#/`)** with the warm winter UI visible.

**Say:**
> "Every winter, I watch my dadi make gajar ka halwa. I ask her for the recipe, and she says: *'thoda sa ghee, ek katori doodh, jab khushboo aaye.'*
> Normal AI tools turn that voice note into fake, guessed numbers. You cook it, it fails, and the family recipe gets lost.
> Meet **Khusboo Aane Tak** — an app that turns dadi's voice into a recipe you can actually follow, and stays **honest about every 'thoda sa'**."

---

### 0:20 – 0:50 · Home, Upload & Language Toggle
**Screen:**
1. Slowly hover over **Record dadi**, **Upload audio**, and **Your Saved Recipes**.
2. Toggle **English → हिंदी → English** in the top header so viewers see the whole UI switch live.
3. Click **Try the sample recipe** (or upload a short clip if you want to show **Processing** → `Uploaded / Transcribing / Understanding / Ready`).

**Say:**
> "You can record dadi right in the browser, upload an audio file, or reopen past recordings from **Your Saved Recipes**.
> And with one toggle at the top, the entire app switches between **English** and **हिंदी**.
> Let's jump straight into **Dadi's Winter Gajar Ka Halwa** — pre-seeded so anyone can try it immediately."

*(Optional 5-second cut if showing live upload: click through the 4-step **Processing** screen and speed that clip up 3× in editing.)*

---

### 0:50 – 1:35 · Recipe Page & "Ask Dadi" Calibration
**Screen:** **Recipe page (`#/r/sample-halwa`)**
1. Point cursor at the **Ingredients** list showing green **Said**, amber **Calibrated**, and grey **Estimated** chips.
2. Click **How we decide** briefly, then close it.
3. Click **Ask dadi** next to `Desi ghee` (or `Sugar`) so it scrolls straight to the question.
4. Type `2` + select `tbsp` → click **Save**. Show the green confirmation banner, the chip turning **Calibrated**, and the **Step text** updating with `2 tbsp`!
5. Hover over **Share questions** (WhatsApp) and **Scale servings (`0.5× / 1× / 2×`)** + **Print recipe card**.

**Say:**
> "Every quantity shows where it came from: **Said** in green when dadi stated a number, **Calibrated** in amber when confirmed, and **Estimated** in grey when it's just a starter guess.
> Never trust a guess? Tap **Ask dadi**, enter her real measurement — say, *2 tablespoons of ghee* — and hit **Save**.
> Instantly, the ingredient flips to **Calibrated**, the step instructions update too, and her measurement is saved in **Calibration Memory** for future recipes. You can even tap **Share questions** to send open questions to dadi on WhatsApp, scale servings, or print an heirloom recipe card."

---

### 1:35 – 2:20 · Hands-Free Cook-Along + 2D Step Visualizer
**Screen:** Click **Start cooking** → **Cook-along page (`#/cook/sample-halwa`)**
1. Pause 2 seconds on Step 1's **2D Visualizer** (grating carrots, `1 kg` / `Carrots` printed on the bowl).
2. Switch **English → हिंदी** briefly or leave on English to show **`गाजर`** / **`Carrots`** right on the bowl.
3. Turn ON **Hands-free voice** (say **"Ho gaya"** out loud, OR tap **Ho gaya** so it highlights **Check before moving on**).
4. Let it read the sensory cue card (`Look / Smell / Sound / Touch`).
5. Say **"Yes"** (or tap **Yes, next step**) to advance to **Step 2** — show the **kadhai** with flame, steam, and the hand pouring **`2 tbsp / Ghee`**!
6. Click **+2 min** briefly on the built-in **Step Timer**. (If showing a real recording with audio clips, click **Hear dadi** for 2 seconds.)

**Say:**
> "When you're actually cooking with ghee on your hands, you shouldn't have to touch your phone.
> **Cook-along mode** gives you a **2D step visualizer** showing the hand, the kadhai, and the exact ingredient and quantity written right on the bowl — updating live with dadi's calibrated amounts.
> It reads each step aloud in English or Hindi, waits for you to say **'Ho gaya'**, then reads the **sensory check** — what to look, smell, hear, or touch — and moves to the next step only when you say **'Haan'** or **'Yes'**. There's even a built-in step timer and **Hear dadi** to replay her actual voice."

---

### 2:20 – 2:45 · Where AWS Fits (Architecture + Console)
**Screen:**
1. Flash your architecture slide or `README.md` diagram for ~5 seconds.
2. Quick 3–5 second cuts through:
   - **Tab 2:** AWS **Lambda** (`andaaz-api` + Function URL)
   - **Tab 3:** Amazon **S3** (`andaaz-se-rohan-2026` audio folder)
   - **Tab 4:** Amazon **DynamoDB** (`andaaz-recipes` item with `ingredients`, `steps`, `cues`, `calibration`)

**Say:**
> "Under the hood, **Khusboo Aane Tak** runs on **AWS**:
> - **AWS Amplify Hosting** serves the React frontend.
> - A single **AWS Lambda Function URL** orchestrates the entire backend.
> - **Amazon S3** stores dadi's audio recordings privately with presigned URLs.
> - **Amazon DynamoDB** stores structured recipes, word timings, and calibrations.
> - Paired with free-tier **Groq Whisper** for Hindi/Hinglish word-level transcription, **Google Gemini** with automatic **Groq Llama** fallback for extraction, and the browser's **Web Speech API** for zero-cost hands-free voice — keeping the whole stack completely free to run."

---

### 2:45 – 3:00 · Closing
**Screen:** Return to **Tab 1** (`#/r/sample-halwa` or **Cook-along** Step 3/4 showing the pouring bowl).

**Say:**
> "Khusboo Aane Tak is for anyone missing home, cooking a family recipe for the first time, and wanting to keep dadi's voice and honesty alive.
> Try the live link and sample recipe right now — no sign-up required. Thank you!"

---

## Quick Tips Before Uploading
- Keep voiceover steady and clear — no need to rush!
- Record at **1080p** with browser zoom at **100%–110%** so labels on the bowl and confidence chips are easy to read.
- Upload to YouTube as **Unlisted**, then test the video link and your Amplify app link in an **incognito window**.
