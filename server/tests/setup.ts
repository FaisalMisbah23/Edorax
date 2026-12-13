import "dotenv/config";

// Vitest sets NODE_ENV=test before this file runs; src/config/env.ts picks up
// .env from the server directory. Point TEST_DATABASE_URL at a scratch database to
// keep integration tests away from your development data.
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}

// Tests exercise the no-delivery paths and must never contact real providers.
process.env.AUTH_RESEND_KEY = "";
process.env.OPENROUTER_API_KEY = "";
process.env.GEMINI_API_KEY = "";
process.env.VOICE_TTS_PROVIDER = "none";
process.env.JOBS_ENABLED = "false";
// Hosted shell labs are off; their tests point the parsed env at a fake Labs API.
process.env.CC_LABS_URL = "";
process.env.CC_LABS_KEY = "";
// A fixed test-only key so learner AI keys can be stored; tests that need the
// "not set up" path clear it on the parsed env.
process.env.AI_KEY_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
