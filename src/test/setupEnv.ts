// Runs before any test file/module import. Provides the minimum env vars
// config/env.ts requires so tests never depend on a real .env file or exit
// the process. Real values (DB, API keys) are never needed for the pure-logic
// tests this project currently has — anything hitting Mongo/Pinecone/LLM APIs
// isn't unit-tested here and would need integration-test infrastructure.
process.env.MONGODB_URI = process.env.MONGODB_URI ?? 'mongodb://localhost:27017/pados_test';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET ?? 'test-access-secret-please-change-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET ?? 'test-refresh-secret-please-change-1234567890';
process.env.PASSWORD_RESET_SECRET = process.env.PASSWORD_RESET_SECRET ?? 'test-reset-secret-please-change-1234567890';
process.env.NODE_ENV = process.env.NODE_ENV ?? 'test';
