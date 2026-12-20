# Andaaz Se 🍲

**Dadi's recipes, measured for you.**

Upload a video of someone cooking while they talk in Hindi or Hinglish. Andaaz Se gives back a recipe a
first-time cook can actually follow: ingredients with amounts, ordered steps, *what to look for* at each step,
and a timestamp on every step that jumps the video to that exact moment.

## The problem

Our grandmothers and mothers cook *andaaz se*, by feel. "Thoda sa ghee daalo, jab tak rang badal jaye tab tak
bhuno." For someone cooking alone for the first time (a student in a hostel, someone who just moved out),
that's impossible to follow. The knowledge is in the video, but it's split between what she *says* ("thoda
sa") and what she *does* (the hand gesture, the colour of the suji). Transcripts alone lose the second half.

## What it does

- **Exact-ish ingredients.** "Thoda sa ghee" becomes **about 3 tbsp ghee**, together with the original phrase,
  a confidence level (*clearly shown / estimated / rough guess*), and a **▶ Watch how much** button that plays
  the 5-second clip it came from.
- **Steps with visual cues.** "Jab tak rang badal jaye" becomes *Look for: suji turns light golden and smells
  nutty*.
- **Clickable timestamps.** Every step jumps the video to the moment it was shown, and the step that's playing
  is highlighted.
- **Her own words.** Each step keeps the cook's original quote.
- **Honest about gaps.** Anything the video doesn't show clearly is listed under *What we're not sure about*.

## Architecture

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
| **Amazon Transcribe** | Hindi speech to text with **word-level timestamps**, which is what lets us line words up with frames. |
| **Amazon Bedrock** | Claude models: Haiku for the per-moment vision, Sonnet for writing the recipe. We use the India (`in.*`) inference profiles so data stays in ap-south-1. |
| **Strands Agents** | AWS's open-source agent framework. It runs the recipe writer with tools and a validate-and-retry loop. |
| **Amazon DynamoDB** | Job status (`EXTRACTING → TRANSCRIBING → FINDING_MOMENTS → WATCHING → WRITING → DONE`) and the final recipe. The UI polls it to show live progress. |
| **AWS Amplify** | Hosts the React frontend and redeploys on every push. |

Everything runs in **ap-south-1 (Mumbai)**.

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

**Mock mode.** Set `MOCK_AI=1` in `backend/.env` to skip Transcribe and Bedrock and return a clearly labelled
sample recipe. This is useful for working on the UI. The recipe page shows a banner whenever mock data is
shown.

**Docker.** `docker build -t andaaz-se backend` gives you an image with ffmpeg included. On EC2, give the
instance an IAM role and leave `AWS_PROFILE` unset.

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
- **Cost and time.** We cap videos at 20 moments (40 frames). A 3-minute video takes about 1–3 minutes to
  process.

## AI tools used

- **Claude Code** (Anthropic, model Claude Opus 5.5) helped plan the architecture, set up the AWS CLI and
  Agent Toolkit, write the backend, agent and frontend code, and draft this README.
- **Claude models on Amazon Bedrock** (Haiku and Sonnet) run inside the product itself, as described above.

## Team

_Add team member names here._
