import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(root, 'src', 'data');
const fallbackDir = path.join(dataDir, 'fallback');
const hasRealData =
  fs.existsSync(path.join(dataDir, 'factions-v3', 'space-marines.json')) &&
  fs.existsSync(path.join(dataDir, 'chapterOverlays.json'));

/** @type {import('next').NextConfig} */
const nextConfig = {
  webpack(config) {
    config.resolve.alias['@openforge-data'] = hasRealData ? dataDir : fallbackDir;
    return config;
  },
};

export default nextConfig;
