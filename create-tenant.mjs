#!/usr/bin/env node
// Private tenant provisioning script for Qahwa Hub.
//
// Public self-registration is DISABLED (POST /auth/register returns 404).
// New business accounts are created only by the platform operator using this script.
//
// Usage:
//   node create-tenant.mjs "Ahmed Hassan" "owner@cafe.com" "Password123!" "Coffee Corner"
//   node create-tenant.mjs                # interactive prompts for each field
//
// Creates in one operation: OWNER user (bcrypt-hashed password) + tenant
// (TRIAL status, 14-day trialEndsAt, PROFESSIONAL plan) + "Main Branch" (isMain).
// Requires backend/node_modules (@prisma/client, bcryptjs) and backend/.env (DATABASE_URL).

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import readline from 'node:readline/promises';

const require = createRequire(import.meta.url);
const { PrismaClient, Role, SubscriptionStatus } = require('./backend/node_modules/@prisma/client');
const bcrypt = require('./backend/node_modules/bcryptjs');

const root = path.dirname(fileURLToPath(import.meta.url));

// DATABASE_URL from backend/.env (simple parse, no dotenv dependency)
const envFile = readFileSync(path.join(root, 'backend', '.env'), 'utf8');
const dbUrl = envFile.match(/^DATABASE_URL=(.*)$/m)?.[1]?.trim().replace(/^["']|["']$/g, '');
if (!dbUrl) {
  console.error('DATABASE_URL not found in backend/.env');
  process.exit(1);
}
process.env.DATABASE_URL = dbUrl;

const prisma = new PrismaClient();
const TRIAL_DAYS = 14;

async function prompt(label) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const value = await rl.question(label);
  rl.close();
  return value.trim();
}

async function main() {
  let [fullName, email, password, businessName] = process.argv.slice(2);
  fullName ||= await prompt('Owner full name: ');
  email ||= await prompt('Owner email: ');
  password ||= await prompt('Password (min 8 chars): ');
  businessName ||= await prompt('Business name: ');

  // Same validation rules the old public endpoint enforced
  const errors = [];
  if (fullName.length < 2 || fullName.length > 100) errors.push('Full name must be 2-100 characters');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Email is not valid');
  if (password.length < 8 || password.length > 100) errors.push('Password must be 8-100 characters');
  if (businessName.length < 2 || businessName.length > 100) errors.push('Business name must be 2-100 characters');
  if (errors.length) {
    console.error('Invalid input: ' + errors.join('; '));
    process.exit(1);
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.error(`An account with this email already exists: ${email}`);
    process.exit(1);
  }

  const professionalPlan = await prisma.plan.findUnique({ where: { code: 'PROFESSIONAL' } });

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await bcrypt.hash(password, 10),
      fullName,
      memberships: {
        create: {
          role: Role.OWNER,
          tenant: {
            create: {
              businessName,
              subscriptionStatus: SubscriptionStatus.TRIAL,
              trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000),
              planId: professionalPlan?.id,
              branches: { create: { name: 'Main Branch', isMain: true } },
            },
          },
        },
      },
    },
    include: { memberships: { include: { tenant: true } } },
  });

  const m = user.memberships[0];
  console.log('Tenant created successfully:');
  console.log(`  Owner:   ${user.fullName} <${user.email}>`);
  console.log(`  Tenant:  ${m.tenant.businessName} (id: ${m.tenantId})`);
  console.log(`  Plan:    ${professionalPlan?.name ?? 'PROFESSIONAL'} · TRIAL until ${m.tenant.trialEndsAt.toISOString().slice(0, 10)}`);
}

main()
  .catch((e) => {
    console.error(e.message ?? e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());