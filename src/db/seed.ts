import { db } from './index.ts';
import { providerConfigs, subscriptionPlans } from './schema.ts';

export const DEFAULT_PLANS = [
  {
    id: 'free',
    name: 'Free',
    audience: 'For exploring the studio',
    priceMonthlyUsd: 0,
    creditsPerMonth: 6000,
    maxResolution: '720p',
    maxDurationSec: 5,
    maxVariations: 1,
    featuresJson: JSON.stringify([
      '6,000 starter studio credits',
      'Up to 720p video resolution',
      '5-second video generations',
      'AI Prompt Assistant included',
      'Personal creations library',
    ]),
    stripePriceId: null,
    sortOrder: 0,
  },
  {
    id: 'basic',
    name: 'Basic',
    audience: 'For solo creators',
    priceMonthlyUsd: 19,
    creditsPerMonth: 600,
    maxResolution: '1080p',
    maxDurationSec: 10,
    maxVariations: 2,
    featuresJson: JSON.stringify([
      '600 monthly studio credits',
      'Up to 1080p video resolution',
      'Up to 10-second clips',
      'Image-to-Video animation',
      'Priority queue processing',
    ]),
    stripePriceId: null,
    sortOrder: 1,
  },
  {
    id: 'pro',
    name: 'Pro',
    audience: 'For filmmakers and agencies',
    priceMonthlyUsd: 49,
    creditsPerMonth: 2000,
    maxResolution: '4K',
    maxDurationSec: 15,
    maxVariations: 4,
    featuresJson: JSON.stringify([
      '2,000 monthly studio credits',
      '4K output where supported',
      'Up to 15-second clips',
      'Up to 4 parallel variations',
      'Multi-provider model access',
    ]),
    stripePriceId: null,
    sortOrder: 2,
  },
  {
    id: 'premium',
    name: 'Premium',
    audience: 'For production studios',
    priceMonthlyUsd: 129,
    creditsPerMonth: 6500,
    maxResolution: '4K',
    maxDurationSec: 30,
    maxVariations: 4,
    featuresJson: JSON.stringify([
      '6,500 monthly studio credits',
      '4K cinema mastering',
      'Extended clips up to 30s (provider permitting)',
      'Full provider adapter routing',
      'Dedicated studio support',
    ]),
    stripePriceId: null,
    sortOrder: 3,
  },
];

export const DEFAULT_PROVIDERS = [
  {
    id: 'google_veo',
    name: 'Google Veo / Omni Flash',
    modality: 'video',
    description: 'Native cinematic text-to-video and image-to-video generation powered by Omni Flash.',
    isEnabled: true,
    envKeyName: 'GEMINI_API_KEY',
    modelsJson: JSON.stringify([
      {
        id: 'gemini-omni-1.2-flash',
        name: 'Veo Omni Flash',
        description: 'Text-to-Video and Image-to-Video up to 15s and 4K',
        maxDurationSec: 15,
        resolutions: ['480p', '720p', '1080p', '4K'],
        aspectRatios: ['16:9', '9:16'],
        supportsImageToVideo: true,
      },
    ]),
    costMultiplier: 100,
  },
  {
    id: 'google_image',
    name: 'Google Studio Image',
    modality: 'image',
    description: 'High-fidelity image synthesis for keyframes, storyboards, and artwork.',
    isEnabled: true,
    envKeyName: 'GEMINI_API_KEY',
    modelsJson: JSON.stringify([
      {
        id: 'gemini-3.1-flash-lite-image',
        name: 'Studio Flash Image',
        description: 'Fast photorealistic & stylized image generation',
        qualities: ['1K'],
        aspectRatios: ['1:1', '16:9', '9:16', '4:5', '4:3', '3:4'],
      },
      {
        id: 'gemini-nano-banana-3',
        name: 'Studio Pro Image',
        description: 'High-resolution rendering supporting 1K, 2K, and 4K',
        qualities: ['1K', '2K', '4K'],
        aspectRatios: ['1:1', '16:9', '9:16', '4:5', '4:3', '3:4'],
      },
    ]),
    costMultiplier: 100,
  },
  {
    id: 'runway',
    name: 'Runway',
    modality: 'video',
    description: 'Runway Gen-4 Turbo & Gen-3 Alpha API adapter for camera-controlled cinema clips.',
    isEnabled: true,
    envKeyName: 'RUNWAY_API_KEY',
    modelsJson: JSON.stringify([
      {
        id: 'gen4_turbo',
        name: 'Runway Gen-4 Turbo',
        description: 'Fast image-to-video and text-to-video generation',
        maxDurationSec: 10,
        resolutions: ['720p', '1080p'],
        aspectRatios: ['16:9', '9:16', '1:1'],
        supportsImageToVideo: true,
      },
      {
        id: 'gen3a_turbo',
        name: 'Runway Gen-3 Alpha Turbo',
        description: 'Expressive cinematic motion synthesis',
        maxDurationSec: 10,
        resolutions: ['720p'],
        aspectRatios: ['16:9', '9:16'],
        supportsImageToVideo: true,
      },
    ]),
    costMultiplier: 120,
  },
  {
    id: 'luma',
    name: 'Luma AI',
    modality: 'video',
    description: 'Luma Dream Machine Ray 2 API adapter for fluid physics and lighting.',
    isEnabled: true,
    envKeyName: 'LUMA_API_KEY',
    modelsJson: JSON.stringify([
      {
        id: 'ray-2',
        name: 'Luma Ray 2',
        description: 'Natural motion, coherent camera movement, up to 1080p',
        maxDurationSec: 9,
        resolutions: ['720p', '1080p'],
        aspectRatios: ['16:9', '9:16', '1:1', '4:3'],
        supportsImageToVideo: true,
      },
    ]),
    costMultiplier: 115,
  },
  {
    id: 'kling',
    name: 'Kling AI',
    modality: 'video',
    description: 'Kling 1.6 / 2.0 API adapter for human motion, dancing, and long sequences.',
    isEnabled: true,
    envKeyName: 'KLING_API_KEY',
    modelsJson: JSON.stringify([
      {
        id: 'kling-v2-master',
        name: 'Kling 2.0 Master',
        description: 'High-fidelity character motion and facial expressions',
        maxDurationSec: 10,
        resolutions: ['720p', '1080p'],
        aspectRatios: ['16:9', '9:16', '1:1'],
        supportsImageToVideo: true,
      },
      {
        id: 'kling-v1-6',
        name: 'Kling 1.6 Pro',
        description: 'Balanced motion consistency for action and portraits',
        maxDurationSec: 10,
        resolutions: ['720p', '1080p'],
        aspectRatios: ['16:9', '9:16', '1:1'],
        supportsImageToVideo: true,
      },
    ]),
    costMultiplier: 125,
  },
];

let seedPromise: Promise<void> | null = null;

export function ensureCatalogSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        for (const plan of DEFAULT_PLANS) {
          await db
            .insert(subscriptionPlans)
            .values(plan)
            .onConflictDoNothing({ target: subscriptionPlans.id });
        }
        for (const provider of DEFAULT_PROVIDERS) {
          await db
            .insert(providerConfigs)
            .values(provider)
            .onConflictDoNothing({ target: providerConfigs.id });
        }
      } catch (err) {
        // Reset seedPromise so a subsequent request can retry after transient errors
        seedPromise = null;
        console.error('Catalog seeding failed:', err);
      }
    })();
  }
  return seedPromise;
}
