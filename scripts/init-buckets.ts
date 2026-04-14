#!/usr/bin/env node
// ================================
// CLI Script: Initialize S3 Buckets
// ================================
// Usage: npx ts-node scripts/init-buckets.ts
// Or: npm run init-buckets

import { config } from "dotenv";
config({ path: ".env" });
config({ path: ".env.local", override: true });

import { initializeBuckets } from "../src/services/s3Service";

async function main() {
  console.log("🪣 Initializing S3 buckets...\n");

  try {
    await initializeBuckets();
    console.log("\n✅ All buckets initialized successfully!");
  } catch (error) {
    console.error("❌ Failed to initialize buckets:", error);
    process.exit(1);
  }
}

main();
