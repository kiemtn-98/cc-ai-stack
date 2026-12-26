import { defineConfig } from 'prisma/config';
import './src/env';

export default defineConfig({
  // The whole folder, so a module can bring its models in a file of its own.
  schema: 'prisma',
  migrations: { path: 'prisma/migrations' },
  // The placeholder lets "prisma generate" run without a database.
  datasource: { url: process.env.DATABASE_URL ?? 'postgresql://placeholder@localhost:5432/placeholder' },
});
