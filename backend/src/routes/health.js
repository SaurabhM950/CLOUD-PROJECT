import { execSync } from 'node:child_process';
import { Router } from 'express';
import { SYSTEM_CONFIG, getPublicSystemConfig } from '../config/systemConfig.js';

let cachedCommit = null;

function resolveGitCommit() {
  if (cachedCommit) return cachedCommit;

  const envCommit =
    process.env.RENDER_GIT_COMMIT ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    process.env.GIT_COMMIT;

  if (envCommit && envCommit.trim()) {
    cachedCommit = envCommit.trim().slice(0, 7);
    return cachedCommit;
  }

  try {
    cachedCommit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    cachedCommit = 'dev';
  }
  return cachedCommit;
}

export function createHealthRouter() {
  const router = Router();

  // Mandatory Cloud Hackathon 2026 health endpoint
  router.get('/health', (_req, res) => {
    res.json({
      roll_no: process.env.ROLL_NO || 'YOUR_ROLL_NO',
      problem: SYSTEM_CONFIG.PROBLEM_NUMBER,
      commit: resolveGitCommit(),
    });
  });

  // Public system parameters endpoint so frontend always reflects the single config file
  router.get('/api/config', (_req, res) => {
    res.json(getPublicSystemConfig());
  });

  return router;
}
