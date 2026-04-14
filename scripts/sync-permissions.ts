#!/usr/bin/env node
// ================================
// CLI Script: Sync Permissions
// ================================
// Usage: npx ts-node scripts/sync-permissions.ts
// Or: npm run sync-permissions

import { config } from "dotenv";
config({ path: ".env" });
config({ path: ".env.local", override: true });

import { syncPermissions, validatePermissionsFile } from "../src/services/syncService";
import { disconnectRedis } from "../src/lib/redis";

async function main() {
  console.log("🔄 Starting permissions sync...\n");

  // Validate first
  console.log("📋 Validating permissions.yaml...");
  const validation = validatePermissionsFile();

  if (!validation.valid) {
    console.error("❌ Validation failed:");
    for (const error of validation.errors) {
      console.error(`   - ${error}`);
    }
    process.exit(1);
  }

  console.log("✅ Validation passed\n");

  // Sync to Redis
  console.log("📤 Syncing to Redis...");
  const status = await syncPermissions();

  if (!status.success) {
    console.error(`❌ Sync failed: ${status.error}`);
    await disconnectRedis();
    process.exit(1);
  }

  console.log("\n✅ Sync completed successfully!");
  console.log(`   - Version: ${status.version}`);
  console.log(`   - Roles: ${status.rolesCount}`);
  console.log(`   - User overrides: ${status.usersCount}`);
  console.log(`   - Synced at: ${status.lastSyncAt.toISOString()}`);

  await disconnectRedis();
  process.exit(0);
}

main().catch(async (error) => {
  console.error("❌ Unexpected error:", error);
  await disconnectRedis();
  process.exit(1);
});
