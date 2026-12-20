# Khusboo Aane Tak

> Record your dadi cooking gajar ka halwa. **Khusboo Aane Tak** turns her running commentary into a recipe a first-timer can follow—and stays **honest about every *"thoda sa"*** instead of inventing numbers.

Built for the **WeMakeDevs × AWS "Build for Winter" Hackathon**.

---

## What It Is

Family recipes are usually passed down through voice cues—*"thoda sa ghee"*, *"ek katori doodh"*, *"jab khushboo aaye"*—not spreadsheets. Normal AI tools hallucinate quantities, the dish fails, and the memory is lost.

**Khusboo Aane Tak** keeps dadi's words, keeps her sensory cues (**Look / Smell / Sound / Touch**), marks uncertain quantities openly, and lets you cook **hands-free** with voice commands and an animated **2D Step Visualizer**.

### Key Features
- **Honest quantity labels:** Every ingredient is marked **Said** (green), **Calibrated** (amber), or **Estimated** (grey) with a **How we decide** explanation popover.
- **Ask Dadi Calibration:** Answer vague phrases once (or share open questions on WhatsApp). Both the **ingredient list and the step instructions** update live, and calibrations are saved in browser memory for future recipes.
- **Hands-Free Two-Stage Cook-Along:** Reads each step aloud, waits for `"Ho gaya"`, then reads the **Check before moving on** sensory cues and waits for `"Haan"` / `"Yes"` (or `"Nahi"` / `"No"`). Includes a built-in step timer and **Hear dadi** audio clip playback.
- **2D Step Visualizer:** Animated SVG showing a hand, the **kadhai** (with flame/steam), and the bowl/container with the **exact dynamic quantity and ingredient name** printed on it—switching cleanly per step in English or Hindi.
- **Full Bilingual Toggle (`English / हिंदी`):** Switches the entire UI, steps, cues, read-aloud voice, and visualizer labels globally.
- **Kitchen Helpers:** Scale servings (`0.5× / 1× / 2×`), printable heirloom recipe card (`@media print`), and **Your Saved Recipes** on the Home dashboard.
- **Zero-Friction Sample Recipe:** Click **Try the sample recipe** (`#/r/sample-halwa`) to explore everything without recording audio.

---

## Architecture

![Khusboo Aane Tak Architecture](docs/architecture.svg)

```text
Browser (React + Vite on AWS Amplify Hosting)
   │  HTTPS JSON (Lambda Function URL)
   │  Direct Audio PUT (Presigned S3 URL)
   ▼
AWS Lambda  (Python 3.12, single-file API: backend/lambda_function.py)
   ├── Amazon S3            (private audio storage + presigned GET/PUT)
   ├── Amazon DynamoDB      (andaaz-recipes: ingredients, steps, cues, calibration)
   ├── Groq Whisper (Free)  (whisper-large-v3-turbo: Hindi/Hinglish + word timings)
   └── Gemini / Groq (Free) (gemini-2.5-flash + llama-3.3-70b fallback: JSON extraction)

Cook-Along Voice (in Browser, $0):
   └── Web Speech API (speechSynthesis for Read Aloud + SpeechRecognition for commands)
```

> **Design rule:** *The AI model chooses language and judgement; deterministic code chooses numbers and clip timings.*

---

## AWS & AI Services Used

| Service | Role |
|---|---|
| **AWS Amplify Hosting** | Hosts the React + Vite frontend with a public HTTPS URL |
| **AWS Lambda (+ Function URL)** | Single-file Python 3.12 backend API (path routing, resolver, clip alignment) |
| **Amazon S3** | Private audio bucket with SigV4 presigned PUT/GET URLs |
| **Amazon DynamoDB** | On-demand table (`andaaz-recipes`) storing recipes, timings, and calibrations |
| **AWS IAM & CloudWatch** | Least-privilege Lambda execution role and logs |
| **Groq Whisper (Free Tier)** | Speech-to-text for Hindi / Hinglish / English with word-level timestamps |
| **Google Gemini + Groq Llama (Free Tier)** | Extracts structured bilingual recipes and sensory cues (auto-fallback on 503/429) |
| **Browser Web Speech API** | Zero-cost hands-free voice commands and English/Hindi read-aloud |

---

## Repo Structure

```text
├── README.md
├── project.md              # Product spec & data model
├── phases.md               # Step-by-step build & deploy guide
├── script.md               # 3-minute demo video script
├── backend/
│   ├── lambda_function.py  # Single-file Lambda API (stdlib + boto3)
│   ├── sample_recipe.json  # Pre-seeded sample recipe (sample-halwa)
│   ├── seed_sample.py      # Optional CLI script to seed DynamoDB
│   └── policy.json         # IAM inline policy template
├── frontend/
│   ├── index.html          # Google Fonts (Poppins + Noto Sans Devanagari)
│   ├── amplify.yml         # AWS Amplify build spec (dist/)
│   ├── .env.example        # VITE_API_URL=
│   └── src/
│       ├── api.js          # Lambda API client
│       ├── savedRecipes.js # localStorage helper for Saved Recipes
│       ├── pages/          # Home, Processing, Recipe, CookAlong
│       └── components/     # StepVisualizer, AskDadiPanel, CueChip, ConfidenceChip
└── docs/
    └── architecture.svg    # Presentation-ready SVG architecture diagram
```

---

## How to Deploy (from `phases.md`)

### 1. AWS Backend (`ap-south-1` Mumbai)
1. **S3 Bucket:** Create a private bucket (Block all public access **ON**) and add the CORS rule allowing `PUT`, `GET`, `HEAD` from `*`.
2. **DynamoDB Table:** Create table `andaaz-recipes` with partition key `recipeId` (String) and **On-demand** capacity.
3. **Free AI Keys:**
   - Get a free `GROQ_API_KEY` from [console.groq.com](https://console.groq.com/) (Whisper + Llama fallback).
   - Get a free `GEMINI_API_KEY` from [aistudio.google.com](https://aistudio.google.com/) (recipe JSON extraction).
4. **AWS Lambda (`andaaz-api`):**
   - Runtime: **Python 3.12**, Memory: **512 MB**, Timeout: **1 min**.
   - Environment variables: `BUCKET`, `TABLE=andaaz-recipes`, `GROQ_API_KEY`, `GEMINI_API_KEY`.
   - Attach the IAM inline policy from [backend/policy.json](backend/policy.json) (replace `YOUR_BUCKET` and `YOUR_ACCOUNT_ID`).
   - Create a **Function URL** (`Auth: NONE`, CORS enabled **only** on the Function URL).
   - Paste [backend/lambda_function.py](backend/lambda_function.py) and click **Deploy**.
5. **Seed Sample Recipe:** Add [backend/sample_recipe.json](backend/sample_recipe.json) into `andaaz-recipes` with `recipeId = "sample-halwa"` (via DynamoDB Console JSON view or `python backend/seed_sample.py`).

### 2. Frontend on AWS Amplify Hosting
1. Push this repo to GitHub.
2. In **AWS Amplify → Create new app → Host your web app → GitHub**, select this repo and branch `main`.
3. Set **App root directory** to `frontend` (uses [frontend/amplify.yml](frontend/amplify.yml), output directory `dist`).
4. Add environment variable **`VITE_API_URL`** = your Lambda Function URL (no trailing slash).
5. Click **Save and deploy**.

### 3. Run Locally
```bash
cd frontend
cp .env.example .env   # set VITE_API_URL to your Lambda Function URL
npm install
npm run dev
```

---

## Limitations
- **No user accounts:** Recipes are private by unguessable link ID (`#/r/<recipeId>`), and **Your Saved Recipes** / **Calibration Memory** are stored in the browser's `localStorage`.
- **Browser voice support:** Hands-free `SpeechRecognition` works best in Chrome/Edge; other browsers can still tap **Ho gaya** / **Read aloud**.
- **Audio limits:** Recordings are capped at ~5 minutes / 10 MB to keep processing fast and free.
- **Not nutrition or medical advice:** Quantities marked **Estimated** are starter guesses until confirmed with dadi.
- **AWS Free Plan:** Uses only Free Plan–eligible AWS services (Amplify, Lambda, S3, DynamoDB, IAM/CloudWatch) paired with free-tier Groq/Gemini APIs so it runs at \$0.

---

## Docs for Demo Video
- **[docs/architecture.svg](docs/architecture.svg)** — open directly in a browser tab at 100% zoom (or take a screenshot to save as `docs/architecture.png`) when recording the architecture walkthrough.
- **[script.md](script.md)** — full timed 3-minute demo script.
