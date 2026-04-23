# SceneFlow

SceneFlow is a Next.js demo app for generating short-form video concepts and supporting media.

## Features

- Script generation
- Voiceover audio
- Scene images
- WaveSpeed AI video clips

## Local Development

1. Install dependencies:

```bash
npm install
```

2. Create a local env file:

```bash
cp .env.example .env.local
```

3. Add your Gemini API key to `.env.local`.

4. Start the app:

```bash
npm run dev
```

Open `http://localhost:3000`.

## Environment Variables

Required for server-side script generation and Gemini TTS:

```bash
GEMINI_API_KEY=your_gemini_api_key_here
```

Optional keys are entered in the app settings UI and stored in browser local storage:

- OpenAI
- ElevenLabs
- fal.ai
- WaveSpeed

## Deploying To Vercel

1. Push this project to a GitHub repository.
2. Import the repository into Vercel.
3. Add `GEMINI_API_KEY` in the Vercel project environment variables.
4. Deploy.

Because this app uses Next.js route handlers in `app/api/*`, it should be hosted on a platform that supports Next.js server functions. Vercel is the easiest fit.

## Git Note

This project folder currently appears to sit inside a larger Git repository rooted at `/Users/chandreshkanyal`. Before pushing, make sure SceneFlow is in its own dedicated Git repository so you do not accidentally publish unrelated files from your machine.
