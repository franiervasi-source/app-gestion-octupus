import 'reflect-metadata';
import { randomBytes } from 'node:crypto';

// Los tests usan su propia base (TEST_DATABASE_URL), que se borra y se recrea en cada corrida.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://octupus:octupus@localhost:5432/octupus_test';
process.env.SESSION_SECRET ??= randomBytes(32).toString('hex');
process.env.MFA_ENCRYPTION_KEY ??= randomBytes(32).toString('base64');
