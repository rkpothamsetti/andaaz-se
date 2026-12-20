<p align="center"><img src="frontend/public/logo.png" alt="Andaaz Se logo" height="120"></p>

# Andaaz Se

**Turn "thoda sa" into exact measurements.**

Upload a video of someone cooking while they talk in Hindi or Hinglish. Andaaz Se gives back a recipe a
first-time cook can actually follow: ingredients with real amounts, ordered steps, *what to look for* at each
step, and a timestamp on every step that jumps the video to that exact moment.

**Live app:** https://main.d26u3kh2bmhyel.amplifyapp.com

## The problem

Our grandmothers and mothers cook *andaaz se*, by feel. "Thoda sa ghee daalo, jab tak rang badal jaye tab tak
bhuno." For someone cooking alone for the first time (a student in a hostel, someone who just moved out),
that's impossible to follow. The knowledge is in the video, but it's split between what she *says* ("thoda
sa") and what she *does* (the hand gesture, the colour of the suji). Transcripts alone lose the second half.

## What it does

**Upload → recipe**
- **Drag-and-drop upload** straight to Amazon S3, with a live progress card while it works ("Listening to
  dadi… Watching the kadhai… Writing it down for you"). A 1-minute video takes about 1–2 minutes.
- **Bilingual title**, such as *Chicken Bhuna Masala / चिकन भूना मसाला*, plus a summary, servings and total time.

**"Andaaz, decoded": the core feature**
- Every vague phrase is paired with an amount: *she said* "thoda sa paani" → *you add* **½ cup**.
- Each amount carries a confidence badge: **Exact match** (she said it), **Estimated** (read from the spoon,
  hand or container on screen), or **Rough guess**.
- A **▶ Watch how much** button plays just the 5-second clip it came from, then pauses, so you can judge for
  yourself.

**Ingredients**
- **Servings scaler (1x / 2x / 4x).** It handles fractions and ranges, and moves to a bigger unit when that
  reads better: "½ cup" ×2 → "1 cup", "2-3 pieces" ×2 → "4-6 pieces", "500 g" ×4 → "2 kg", "3 tbsp" ×4 →
  "¾ cup".
- Tick-off checkboxes, a **Copy shopping list** button, and her original phrase wherever it adds meaning.

**Steps**
- Every step has a **clickable timestamp**, and the step currently playing in the video is highlighted.
- A heat tag (low / medium / high / flame off).
- A green **Look for** cue: "jab tak rang badal jaye" becomes *Look for: suji turns light golden and smells
  nutty*.
- Her original words, so nothing is lost in translation.
- **Auto timers.** If a step says "cook for 2 minutes", a one-tap timer appears. It floats in the corner, then
  beeps and vibrates when done.

**Cook Mode** (full screen, for when you're at the stove)
- First a "Gather everything" checklist, then one big, readable step per screen with its timer and a
  **Watch her do it** clip.
- Arrow keys or big Back/Next buttons, and the **Screen Wake Lock** keeps the phone from sleeping.

**Honest about gaps.** Anything the video doesn't show clearly is listed under *What we're not sure about*.

**The andaaz dictionary.** The landing page has a strip of common phrases with their typical values (chutki
bhar ≈ ⅛ tsp, ek mutthi ≈ ¼ cup). For your own recipe, the app estimates from what the video actually shows.

## Design

The brand kit sets the look: warm, home-kitchen colours with a clean, modern layout.

| Token | Value | Used for |
|---|---|---|
| Terracotta | `#C84B11` | primary buttons, accents, step numbers |
| Saffron | `#F4A216` | highlights, "Estimated" badges, timers |
| Cream | `#FDF8F0` | page background |
| Curry-leaf green | `#1B4332` | "Look for" cues, "Exact match", ticked items |
| Charcoal | `#1E1E1E` | text, 1.5 px card outlines, hard offset shadows |

Fonts: **Plus Jakarta Sans** (headings), **Inter** (body and amounts), **Tiro Devanagari Hindi** (Hindi
titles). The icons are hand-made inline SVG line icons (`frontend/src/icons.jsx`), and the logo appears in
the nav bar, the favicon, the loading screen (where it stirs) and Cook Mode. The layout is responsive down to
phone width; on phones the video stays pinned at the top while you scroll the ingredients.

## Architecture

> **Current status (20 Dec 2026):** our new AWS project is still waiting for account verification, so
> Amazon Bedrock and Amazon Transcribe are blocked for now (we have a support case open). While we wait, the
> AI step runs on **Google Gemini**, which watches the whole video, audio included, in one call. Everything
> else runs on AWS. The Bedrock + Transcribe + Strands pipeline is fully written and stays behind one
> setting (`AI_PROVIDER=bedrock`), ready to switch on as soon as access is granted.

**What's deployed now (`AI_PROVIDER=gemini`):**

```mermaid
flowchart LR
    subgraph Browser["Browser: React + Vite on AWS Amplify Hosting"]
        UP[Upload page]
        RV[Recipe page<br/>decoded pairs, scaler, timers]
        CM[Cook Mode<br/>wake lock]
    end
    UP -- "1. POST /upload-url" --> API
    UP -- "2. PUT video (presigned)" --> S3[(Amazon S3<br/>videos + recipe JSON<br/>30-day expiry)]
    UP -- "3. POST /process/id" --> API
    subgraph Lambda["AWS Lambda: andaaz-se-api (Function URL)"]
        API[API handler]
        W[Pipeline worker]
    end
    API -- "async self-invoke" --> W
    W -- "download video" --> S3
    W -- "Files API: whole video, audio included" --> G[Gemini<br/>model fallback list]
    G -- "recipe JSON + timestamped transcript" --> W
    W -- "validate; one auto-fix retry" --> W
    W -- "status + recipe" --> DB[(Amazon DynamoDB<br/>recipes table)]
    RV -- "4. poll GET /recipe/id" --> API
    API --> DB
    API -- "presigned GET for playback" --> S3
```

How a job moves: `UPLOADED → EXTRACTING → TRANSCRIBING → WATCHING → DONE` (or `FAILED`). The UI maps each
status to a friendly stage.

- **One Gemini call watches and listens.** The worker uploads the video through Gemini's Files API, waits for
  it to become `ACTIVE`, and asks for the recipe as strict JSON together with a timestamped transcript.
- **Model fallback.** `GEMINI_MODEL` is a comma-separated list (for example
  `gemini-3.5-flash,gemini-2.5-flash`). If a model returns 404/429/500/503, the worker retries once, then
  moves to the next model.
- **Shared validation.** Every provider's output goes through `pipeline/recipe_check.py`: timestamps inside
  the video and in order, a confidence on every amount, no empty steps. If the recipe fails, the model gets
  one fix-it prompt with the exact errors.
- **No servers to manage.** One Lambda function serves the API and also runs the worker (it invokes itself
  asynchronously), so the browser never waits on a long request.

**The full AWS AI pipeline (`AI_PROVIDER=bedrock`, written and waiting for account access):**

```mermaid
flowchart LR
    B[Browser<br/>React on Amplify] -- presigned PUT --> S3[(Amazon S3<br/>video, audio, frames)]
    B -- REST --> API[FastAPI backend]
    API --> FF[ffmpeg<br/>audio + frames]
    FF --> S3
    API --> TR[Amazon Transcribe<br/>hi-IN words + timestamps]
    TR --> S3
    API --> M[Moments<br/>speech segment + frames at that second]
    M --> V[Bedrock: Claude Haiku<br/>describe each moment - vision]
    V --> AG[Strands Agent on Bedrock<br/>Claude Sonnet writes the recipe]
    AG -- save_recipe tool --> DB[(Amazon DynamoDB<br/>jobs + recipes)]
    B -- poll status / recipe --> API
```

**The key idea: "moments".** Transcribe gives us every word with its start and end time. We split the speech
into segments (on sentence ends and pauses over 0.8 s), then grab two video frames for each segment, one from
the middle and one from the end. Each moment pairs *what she said* with *what the pan looked like at that
second*. Long silent stretches get camera-only moments, because cooks often work without talking.

**Two stages instead of one giant prompt:**
1. **Watch** (Claude Haiku, vision, run in parallel). For each moment it describes the action, the ingredients
   added, the visual cue, and an estimate for any vague amount based on the hand, spoon or container in the
   frame, with a confidence level and the evidence. It also cleans up transcription errors using the cooking
   context.
2. **Write** (a Strands agent on Claude Sonnet). The agent reads the described moments through a
   `get_moments` tool and saves the recipe through a `save_recipe` tool. The save tool **validates** the
   recipe (timestamps inside the video and in order, a confidence on every amount, no empty steps) and returns
   the errors, so the agent fixes its own mistakes before anything reaches the user.

## Where AWS fits

| Service | Job |
|---|---|
| **Amazon S3** | The browser uploads the video straight to S3 with a presigned URL, so large files never pass through our server. S3 also stores the audio, transcript, frames and intermediate JSON. A lifecycle rule deletes everything after 30 days. |
| **Amazon Transcribe** *(pending account access)* | Hindi speech to text with **word-level timestamps**, which is what lets us line words up with frames. |
| **Amazon Bedrock** *(pending account access)* | Claude models: Haiku for the per-moment vision, Sonnet for writing the recipe. We use the India (`in.*`) inference profiles so data stays in ap-south-1. |
| **Strands Agents** | AWS's open-source agent framework. It runs the recipe writer with tools and a validate-and-retry loop. |
| **Amazon DynamoDB** | Job status (Gemini: `EXTRACTING → TRANSCRIBING → WATCHING → DONE`; Bedrock adds `FINDING_MOMENTS` and `WRITING`) and the final recipe. The UI polls it to show live progress. |
| **AWS Lambda** | The whole backend: an API behind a Function URL, plus the processing worker, which the API starts with an asynchronous invoke so the browser never waits. It runs under a least-privilege IAM role that can only touch this bucket, this table and its own logs. |
| **AWS Amplify Hosting** | Hosts the React frontend (manual zip deploys via `scripts/deploy_frontend.py`), with an SPA rewrite rule so `?job=` links work. |

Everything runs in **ap-south-1 (Mumbai)**.

## Project structure

```
andaaz-se/
├── backend/
│   ├── lambda_handler.py      # Lambda Function URL API + async worker entry point
│   ├── app.py                 # the same API as FastAPI, for local dev
│   ├── config.py, store.py    # settings; S3 + DynamoDB helpers
│   ├── pipeline/
│   │   ├── run.py             # dispatcher: AI_PROVIDER = gemini | bedrock | mock
│   │   ├── gemini.py          # whole-video recipe via Gemini (current)
│   │   ├── recipe_check.py    # shared validation used by every provider
│   │   ├── media.py, transcribe.py, moments.py, agent.py   # Bedrock pipeline (ready)
│   ├── fixtures/sample_recipe.json   # mock-mode recipe
│   └── scripts/
│       ├── deploy_frontend.py # zip frontend/dist → Amplify manual deployment
│       ├── set_ai_provider.py # push provider + Gemini key to Lambda env (never prints it)
│       └── check_gemini.py    # list models your key can use
└── frontend/
    ├── public/logo.png, favicon.png
    └── src/
        ├── App.jsx            # nav, footer, routing by ?job=
        ├── Upload.jsx         # landing page, upload, how it works, dictionary
        ├── Recipe.jsx         # progress card, recipe view, decoded pairs
        ├── CookMode.jsx       # full-screen step-by-step mode
        ├── timers.jsx         # floating kitchen timers
        ├── kitchen.js         # amount scaling, unit tidying, minute detection
        ├── icons.jsx, styles.css, api.js
```

## Run it locally

Prerequisites: Python 3.12+, Node 20+, ffmpeg, the AWS CLI signed in (`aws login`), an S3 bucket, and a
DynamoDB table `recipes` with partition key `jobId` (String).

```bash
# backend
cd backend
cp .env.example .env          # set BUCKET (and FFMPEG_DIR if ffmpeg isn't on PATH)
python -m venv .venv && .venv/Scripts/activate      # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --reload --port 8000

# frontend (second terminal)
cd frontend
cp .env.example .env          # VITE_API_URL=http://localhost:8000
npm install && npm run dev    # open http://localhost:5173
```

Process a video from the command line, without the UI:

```bash
cd backend && python -m pipeline.run path/to/video.mp4
```

**AI provider.** Set `AI_PROVIDER` in `backend/.env` to `gemini` (also set `GEMINI_API_KEY`), `bedrock`, or `mock`.

**Mock mode.** Set `MOCK_AI=1` in `backend/.env` to skip Transcribe and Bedrock and return a clearly labelled
sample recipe. This is useful for working on the UI. The recipe page shows a banner whenever mock data is
shown.

**Docker.** `docker build -t andaaz-se backend` gives you an image with ffmpeg included. On EC2, give the
instance an IAM role and leave `AWS_PROFILE` unset.

## Deploying to AWS (Lambda + Amplify)

- **Backend:** the Lambda function `andaaz-se-api` (Python 3.12) in ap-south-1. Its handler is
  `lambda_handler.handler` and it's served through a Function URL whose CORS only allows the Amplify domain
  and localhost. The package contains `config.py`, `store.py`, `lambda_handler.py`, the `pipeline/` files
  (`run`, `media`, `gemini`, `recipe_check`), `fixtures/`, and `google-genai` + `python-dotenv` built for
  manylinux.
- **Gemini key:** put `GEMINI_API_KEY` in `backend/.env`, then run `python scripts/set_ai_provider.py gemini`.
  This copies the key into the Lambda environment without printing it. Run `python scripts/check_gemini.py`
  to list the models your key can use.
- **Frontend:** `frontend/.env.production` points at the Function URL. Build, then deploy with the script,
  which zips `dist/`, creates an Amplify manual deployment, uploads it and waits for the result:

  ```bash
  cd frontend && npm run build
  cd ../backend && python scripts/deploy_frontend.py ../frontend/dist
  ```

  Pushing to GitHub does **not** redeploy the site; run the script.

## API

| Route | What it does |
|---|---|
| `POST /upload-url` | Returns `{jobId, uploadUrl}`. The browser PUTs the video to `uploadUrl`. |
| `POST /process/{jobId}` | Starts the pipeline in the background. |
| `GET /recipe/{jobId}` | Returns `{status, recipe?, videoUrl?, error?}`. Poll this until the status is `DONE`. |

## Limitations

- **Mixing Hindi and English in one sentence.** Transcribe picks one language per stretch of speech, so
  Hinglish within a sentence comes out imperfect. The vision stage corrects a lot of this from context, but
  not everything.
- **Estimates are estimates.** "Ek mutthi" depends on whose hand it is. That's why every vague amount shows
  its confidence and a clip, so you can judge for yourself.
- **Angle and lighting matter.** Overhead, well-lit video gives the best results.
- **Cost and time.** A 1-minute video takes about 1–2 minutes with Gemini. In the Bedrock pipeline we cap
  videos at 20 moments (40 frames).
- **Shared AI quota.** The public demo uses one Gemini key, so heavy traffic can hit its rate limits (the model
  fallback list helps).
- **Wake lock.** Keeping the screen on depends on browser support; most mobile browsers have it.
- **Use footage you have rights to.** Upload your own cooking videos or ones you have permission to use. We
  deliberately don't fetch videos from social media links.

## AI tools used

- **Claude Code** (Anthropic, model Claude Opus 5.5) helped plan the architecture, set up the AWS CLI and
  Agent Toolkit, write the backend, agent and frontend code, design the UI from our brand kit, test the app
  end to end in a browser, deploy to Lambda and Amplify, and draft this README.
- **Inside the product:** Google Gemini is the current AI step. Claude models on Amazon Bedrock (Haiku and
  Sonnet, via Strands Agents) are the planned AI step once our account gets access.

## Team

_Add team member names here._
