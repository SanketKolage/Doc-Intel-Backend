import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const normalizePineconeIndexName = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

const envSchema = z.object({
  PORT: z.string().default('5000'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CLIENT_URL: z.string().default('http://localhost:5173'),

  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),

  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 chars'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 chars'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),

  PASSWORD_RESET_SECRET: z.string().min(16, 'PASSWORD_RESET_SECRET must be at least 16 chars'),
  PASSWORD_RESET_EXPIRES_IN: z.string().default('1h'),

  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.string().optional().default('587'),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().optional().default('DocIntel <no-reply@docintel.app>'),

  AUTH_RATE_LIMIT_WINDOW_MS: z.string().default('900000'),
  AUTH_RATE_LIMIT_MAX: z.string().default('20'),

  // Vector DB
  PINECONE_API_KEY: z.string().optional().default(''),
  PINECONE_INDEX_NAME: z
    .string()
    .optional()
    .default('pados-documents')
    .transform((value) => normalizePineconeIndexName(value))
    .refine(
      (value) => value.length > 0 && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(value),
      'PINECONE_INDEX_NAME must contain only lowercase letters, numbers, and hyphens'
    ),

  // Embedding providers - all optional; embeddingService auto-detects whichever is configured
  OPENAI_API_KEY: z.string().optional().default(''),
  VOYAGE_API_KEY: z.string().optional().default(''),
  GEMINI_API_KEY: z.string().optional().default(''),
  OLLAMA_BASE_URL: z.string().optional().default('http://localhost:11434'),
  EMBEDDING_PROVIDER_OVERRIDE: z.string().optional().default(''),

  // Upload limits
  MAX_UPLOAD_SIZE_MB: z.string().default('25'),

  // Chat LLM providers - all optional; chatProviderService auto-detects whichever is configured
  ANTHROPIC_API_KEY: z.string().optional().default(''),
  CLAUDE_MODEL: z.string().optional().default('claude-sonnet-5'),
  OPENAI_CHAT_MODEL: z.string().optional().default('gpt-4o-mini'),
  GEMINI_CHAT_MODEL: z.string().optional().default('gemini-2.0-flash'),
  OLLAMA_CHAT_MODEL: z.string().optional().default('llama3.1'),
  CHAT_PROVIDER_OVERRIDE: z.string().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('❌ Invalid environment configuration:');
  // eslint-disable-next-line no-console
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  PORT: parseInt(parsed.data.PORT, 10),
  isProd: parsed.data.NODE_ENV === 'production',
  isDev: parsed.data.NODE_ENV === 'development',
  isTest: parsed.data.NODE_ENV === 'test',
  AUTH_RATE_LIMIT_WINDOW_MS: parseInt(parsed.data.AUTH_RATE_LIMIT_WINDOW_MS, 10),
  AUTH_RATE_LIMIT_MAX: parseInt(parsed.data.AUTH_RATE_LIMIT_MAX, 10),
  MAX_UPLOAD_SIZE_MB: parseInt(parsed.data.MAX_UPLOAD_SIZE_MB, 10),
};
