import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'node:http';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { and, asc, desc, eq, ilike, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  chatMessages,
  creditTransactions,
  generations,
  orangeMoneyPayments,
  orangeMoneySettings,
  promptEnhancements,
  providerConfigs,
  subscriptionPlans,
  supportTickets,
  users,
} from './src/db/schema.ts';
import {
  adjustUserCreditsAdmin,
  deductCreditsAtomic,
  getUserTransactions,
  refundCreditsAtomic,
} from './src/db/users.ts';
import { ensureCatalogSeeded } from './src/db/seed.ts';
import { requireAdmin, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  attachChatWebSocket,
  broadcastChatMessage,
  broadcastChatRead,
  getPresenceSnapshot,
  type SerializedChatMessage,
} from './server/chatWs.ts';
import {
  deleteMediaFile,
  detectImageMimeFromBytes,
  detectVideoMimeFromBytes,
  getMimeFromExt,
  readMediaBuffer,
  resolveSafeMediaPath,
  saveMediaBuffer,
  signMediaUrl,
  verifyMediaSignature,
  type MediaBucket,
} from './server/storage.ts';
import {
  calculateImageCreditCost,
  calculateVideoCreditCost,
  FREE_ACCESS_MODE,
  type GeneratedAssetRecord,
} from './server/pricing.ts';
import {
  enhancePromptWithAI,
  generateStoryboardWithAI,
  generateVideoScriptWithAI,
  PROMPT_STYLES,
} from './server/providers/promptAssistant.ts';
import { generateWithGoogleVeo } from './server/providers/googleVeoAdapter.ts';
import { generateWithGoogleImage } from './server/providers/googleImageAdapter.ts';
import {
  getProviderAvailability,
  isEnvKeyConfigured,
  pollKlingJob,
  pollLumaJob,
  pollRunwayJob,
  submitKlingJob,
  submitLumaJob,
  submitRunwayJob,
} from './server/providers/externalProviders.ts';

// Keep Vite server dynamic in dev so production avoids bundling Vite dev deps
const app = express();
app.set('trust proxy', 1);

app.use(express.json({ limit: '4mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
    if (!allowed.has(file.mimetype.toLowerCase())) {
      cb(new Error('Only JPG, JPEG, PNG, and WebP images are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const generationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many generation requests. Please wait a moment and try again.' },
});

const promptLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many prompt enhancement requests. Please pause briefly.' },
});

function serializeGeneration(row: typeof generations.$inferSelect) {
  let rawAssets: GeneratedAssetRecord[] = [];
  try {
    rawAssets = JSON.parse(row.outputFilesJson || '[]') as GeneratedAssetRecord[];
  } catch {
    rawAssets = [];
  }

  const assets = rawAssets.map((asset) => ({
    filename: asset.filename,
    mimeType: asset.mimeType,
    kind: asset.kind,
    label: asset.label ?? '',
    url: signMediaUrl('outputs', asset.filename),
    downloadUrl: `${signMediaUrl('outputs', asset.filename)}&download=1`,
  }));

  const sourceImageUrl = row.sourceImageFilename
    ? signMediaUrl('uploads', row.sourceImageFilename)
    : null;

  return {
    id: row.id,
    userId: row.userId,
    type: row.type,
    provider: row.provider,
    model: row.model,
    prompt: row.prompt,
    enhancedPrompt: row.enhancedPrompt,
    aspectRatio: row.aspectRatio,
    durationSec: row.durationSec,
    resolution: row.resolution,
    quality: row.quality,
    style: row.style,
    animationPreset: row.animationPreset,
    variations: row.variations,
    sourceImageUrl,
    assets,
    externalJobId: row.externalJobId,
    status: row.status,
    errorMessage: row.errorMessage,
    creditsCost: row.creditsCost,
    creditsRefunded: row.creditsRefunded,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
  };
}

async function failAndRefundGeneration(
  genId: number,
  userId: number,
  creditsCost: number,
  errorMessage: string,
) {
  try {
    const [existing] = await db
      .select()
      .from(generations)
      .where(eq(generations.id, genId))
      .limit(1);

    if (!existing || existing.status === 'failed' || existing.status === 'completed') {
      return;
    }

    const shouldRefund = !existing.creditsRefunded && creditsCost > 0;
    await db
      .update(generations)
      .set({
        status: 'failed',
        errorMessage,
        creditsRefunded: shouldRefund ? true : existing.creditsRefunded,
        completedAt: new Date(),
      })
      .where(eq(generations.id, genId));

    if (shouldRefund) {
      await refundCreditsAtomic(
        userId,
        creditsCost,
        `Automatic refund: failed job #${genId}`,
        genId,
      );
    }
  } catch (err) {
    console.error('Failed to mark generation failed & refund:', err);
  }
}

async function runVideoGenerationTask(params: {
  generationId: number;
  userId: number;
  providerId: string;
  model: string;
  prompt: string;
  aspectRatio: string;
  durationSec: number;
  resolution: string;
  variations: number;
  creditsCost: number;
  sourceImageBase64?: string;
  sourceImageMime?: string;
  animationPreset?: string;
}) {
  try {
    const jobInput = {
      prompt: params.prompt,
      model: params.model,
      aspectRatio: params.aspectRatio,
      durationSec: params.durationSec,
      resolution: params.resolution,
      sourceImageBase64: params.sourceImageBase64,
      sourceImageMime: params.sourceImageMime,
      animationPreset: params.animationPreset,
    };

    if (params.providerId === 'google_veo') {
      const count = Math.max(1, Math.min(2, params.variations));
      const allAssets: GeneratedAssetRecord[] = [];
      let lastExternalId: string | undefined;

      for (let i = 0; i < count; i++) {
        const result = await generateWithGoogleVeo(jobInput);
        allAssets.push(...result.assets);
        lastExternalId = result.externalJobId;
      }

      await db
        .update(generations)
        .set({
          status: 'completed',
          outputFilesJson: JSON.stringify(allAssets),
          externalJobId: lastExternalId ?? null,
          completedAt: new Date(),
        })
        .where(eq(generations.id, params.generationId));
      return;
    }

    let submitResult;
    if (params.providerId === 'runway') {
      submitResult = await submitRunwayJob(jobInput);
    } else if (params.providerId === 'luma') {
      submitResult = await submitLumaJob(jobInput);
    } else if (params.providerId === 'kling') {
      submitResult = await submitKlingJob(jobInput);
    } else {
      throw new Error(`Unsupported video provider: ${params.providerId}`);
    }

    await db
      .update(generations)
      .set({
        status: 'processing',
        externalJobId: submitResult.externalJobId ?? null,
      })
      .where(eq(generations.id, params.generationId));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Video generation failed.';
    console.error(`Video job #${params.generationId} failed:`, message);
    await failAndRefundGeneration(params.generationId, params.userId, params.creditsCost, message);
  }
}

async function runImageGenerationTask(params: {
  generationId: number;
  userId: number;
  model: string;
  prompt: string;
  aspectRatio: string;
  quality: string;
  style?: string;
  variations: number;
  creditsCost: number;
}) {
  try {
    const assets = await generateWithGoogleImage({
      prompt: params.prompt,
      model: params.model,
      aspectRatio: params.aspectRatio,
      quality: params.quality,
      style: params.style,
      variations: params.variations,
    });

    await db
      .update(generations)
      .set({
        status: 'completed',
        outputFilesJson: JSON.stringify(assets),
        completedAt: new Date(),
      })
      .where(eq(generations.id, params.generationId));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Image generation failed.';
    console.error(`Image job #${params.generationId} failed:`, message);
    await failAndRefundGeneration(params.generationId, params.userId, params.creditsCost, message);
  }
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// Public catalog (no secrets, only availability booleans)
app.get('/api/catalog', async (_req: Request, res: Response) => {
  try {
    await ensureCatalogSeeded();
    const plansRows = await db
      .select()
      .from(subscriptionPlans)
      .orderBy(subscriptionPlans.sortOrder);

    const providerRows = await db.select().from(providerConfigs);

    const plans = plansRows.map((p) => ({
      ...p,
      features: (() => {
        try {
          return JSON.parse(p.featuresJson) as string[];
        } catch {
          return [];
        }
      })(),
    }));

    const providers = providerRows.map((p) => {
      const avail = getProviderAvailability(p.id);
      return {
        id: p.id,
        name: p.name,
        modality: p.modality,
        description: p.description,
        isEnabled: p.isEnabled,
        configured: avail.configured,
        envKeyName: p.envKeyName,
        costMultiplier: p.costMultiplier,
        models: (() => {
          try {
            return JSON.parse(p.modelsJson) as Array<Record<string, unknown>>;
          } catch {
            return [];
          }
        })(),
      };
    });

    res.json({
      plans,
      providers,
      stripeConfigured: isEnvKeyConfigured('STRIPE_SECRET_KEY'),
      promptStyles: Object.entries(PROMPT_STYLES).map(([id, s]) => ({
        id,
        label: s.label,
      })),
    });
  } catch (error) {
    console.error('Failed to load catalog:', error);
    res.status(500).json({ error: 'Unable to load studio catalog.' });
  }
});

// Authenticated user profile & credits
app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureCatalogSeeded();
    const user = req.appUser!;
    const transactions = await getUserTransactions(user.id, 30);
    const [plan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, user.planId))
      .limit(1);

    res.json({
      user,
      plan: plan
        ? {
            ...plan,
            features: (() => {
              try {
                return JSON.parse(plan.featuresJson) as string[];
              } catch {
                return [];
              }
            })(),
          }
        : null,
      transactions,
    });
  } catch (error) {
    console.error('Failed to fetch user profile:', error);
    res.status(500).json({ error: 'Unable to load account profile.' });
  }
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    displayName: z.string().trim().min(1).max(80),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid display name (1–80 characters).' });
    return;
  }
  try {
    const [updated] = await db
      .update(users)
      .set({ displayName: parsed.data.displayName, updatedAt: new Date() })
      .where(eq(users.id, req.appUser!.id))
      .returning();
    res.json({ user: updated });
  } catch (error) {
    console.error('Profile update failed:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

// AI Prompt Assistant
app.post('/api/prompts/enhance', requireAuth, promptLimiter, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    prompt: z.string().trim().min(3).max(1500),
    style: z.string().trim().default('cinematic'),
    modality: z.enum(['video', 'image']).default('video'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a prompt (at least 3 characters) to enhance.' });
    return;
  }

  try {
    const enhanced = await enhancePromptWithAI(
      parsed.data.prompt,
      parsed.data.style,
      parsed.data.modality,
    );

    const [saved] = await db
      .insert(promptEnhancements)
      .values({
        userId: req.appUser!.id,
        originalPrompt: parsed.data.prompt,
        enhancedPrompt: enhanced,
        stylePreset: parsed.data.style,
      })
      .returning();

    res.json({
      enhancedPrompt: enhanced,
      record: saved,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Prompt enhancement failed.';
    res.status(500).json({ error: message });
  }
});

app.get('/api/prompts/history', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(promptEnhancements)
      .where(eq(promptEnhancements.userId, req.appUser!.id))
      .orderBy(desc(promptEnhancements.createdAt))
      .limit(40);
    res.json({ history: rows });
  } catch (error) {
    console.error('Prompt history fetch failed:', error);
    res.status(500).json({ error: 'Failed to load prompt history.' });
  }
});

// Free-tier AI Storyboard / Shot-List Director (gemini-helium, supports text or uploaded image)
app.post(
  '/api/storyboard/generate',
  requireAuth,
  promptLimiter,
  (req: Request, res: Response, next) => {
    if (req.is('multipart/form-data')) {
      upload.single('image')(req, res, (err: unknown) => {
        if (err) {
          const message = err instanceof Error ? err.message : 'Invalid file upload.';
          res.status(400).json({ error: message });
          return;
        }
        next();
      });
      return;
    }
    next();
  },
  async (req: AuthRequest, res: Response) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim();
      const durationSec = Math.max(5, Math.min(30, Number(req.body?.durationSec ?? 10) || 10));
      const aspectRatio = String(req.body?.aspectRatio ?? '16:9').trim();
      const style = String(req.body?.style ?? 'cinematic').trim();

      if (prompt.length < 3 || prompt.length > 2000) {
        res.status(400).json({ error: 'Please enter a scene idea (3–2000 characters).' });
        return;
      }

      let imageBase64: string | undefined;
      let imageMime: string | undefined;
      if (req.file?.buffer) {
        const detected = detectImageMimeFromBytes(req.file.buffer);
        if (!detected) {
          res.status(400).json({ error: 'Please upload a valid JPG, PNG, or WebP image.' });
          return;
        }
        imageBase64 = req.file.buffer.toString('base64');
        imageMime = detected.mime;
      }

      const storyboard = await generateStoryboardWithAI({
        prompt,
        durationSec,
        aspectRatio,
        style,
        imageBase64,
        imageMime,
      });

      res.json({ storyboard });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to generate storyboard.';
      res.status(500).json({ error: message });
    }
  },
);

// Free-tier AI Video Script & Visual Direction (gemini-helium)
app.post(
  '/api/video/script',
  requireAuth,
  promptLimiter,
  (req: Request, res: Response, next) => {
    if (req.is('multipart/form-data')) {
      upload.single('image')(req, res, (err: unknown) => {
        if (err) {
          const message = err instanceof Error ? err.message : 'Invalid file upload.';
          res.status(400).json({ error: message });
          return;
        }
        next();
      });
      return;
    }
    next();
  },
  async (req: AuthRequest, res: Response) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim();
      const durationSec = Math.max(5, Math.min(30, Number(req.body?.durationSec ?? 10) || 10));
      const aspectRatio = String(req.body?.aspectRatio ?? '16:9').trim();
      const style = String(req.body?.style ?? 'cinematic').trim();

      if (prompt.length < 3 || prompt.length > 2000) {
        res.status(400).json({ error: 'Please enter a scene prompt (3–2000 characters).' });
        return;
      }

      let imageBase64: string | undefined;
      let imageMime: string | undefined;
      if (req.file?.buffer) {
        const detected = detectImageMimeFromBytes(req.file.buffer);
        if (!detected) {
          res.status(400).json({ error: 'Please upload a valid JPG, PNG, or WebP image.' });
          return;
        }
        imageBase64 = req.file.buffer.toString('base64');
        imageMime = detected.mime;
      }

      const script = await generateVideoScriptWithAI({
        prompt,
        durationSec,
        aspectRatio,
        style,
        imageBase64,
        imageMime,
      });

      res.json({ script });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to generate video script.';
      res.status(500).json({ error: message });
    }
  },
);

const videoBlobUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 40 * 1024 * 1024 },
});

// Save a client-rendered free animatic video into the user's My Creations library
app.post(
  '/api/video/save',
  requireAuth,
  generationLimiter,
  (req: Request, res: Response, next) => {
    videoBlobUpload.single('video')(req, res, (err: unknown) => {
      if (err) {
        const message = err instanceof Error ? err.message : 'Invalid video upload.';
        res.status(400).json({ error: message });
        return;
      }
      next();
    });
  },
  async (req: AuthRequest, res: Response) => {
    try {
      const user = req.appUser!;
      const file = req.file;
      if (!file || !file.buffer || file.buffer.length < 64) {
        res.status(400).json({ error: 'Missing rendered video file.' });
        return;
      }

      const detected = detectVideoMimeFromBytes(file.buffer);
      if (!detected) {
        res.status(400).json({ error: 'Only valid WebM or MP4 video files can be saved.' });
        return;
      }

      const prompt = String(req.body?.prompt ?? '').trim().slice(0, 2000);
      const enhancedPrompt = req.body?.enhancedPrompt
        ? String(req.body.enhancedPrompt).trim().slice(0, 3000)
        : null;
      const aspectRatioRaw = String(req.body?.aspectRatio ?? '16:9').trim();
      const aspectRatio = ['16:9', '9:16', '1:1', '4:5'].includes(aspectRatioRaw)
        ? aspectRatioRaw
        : '16:9';
      const durationSec = Math.max(3, Math.min(30, Math.round(Number(req.body?.durationSec ?? 10) || 10)));
      const resolutionRaw = String(req.body?.resolution ?? '720p').trim();
      const resolution = ['480p', '720p', '1080p'].includes(resolutionRaw)
        ? resolutionRaw
        : '720p';
      const style = String(req.body?.style ?? 'cinematic').trim().slice(0, 100);
      const modeRaw = String(req.body?.mode ?? 'text_to_video').trim();
      const genType = modeRaw === 'image_to_video' ? 'image_to_video' : 'text_to_video';

      if (!prompt) {
        res.status(400).json({ error: 'Prompt is required to save the video.' });
        return;
      }

      const filename = saveMediaBuffer('outputs', file.buffer, detected.ext, 'smk_free');
      const assets: GeneratedAssetRecord[] = [
        {
          filename,
          mimeType: detected.mime,
          kind: 'video',
          label: `${aspectRatio} · ${durationSec}s · ${resolution} (${detected.ext.toUpperCase()})`,
        },
      ];

      const [job] = await db
        .insert(generations)
        .values({
          userId: user.id,
          type: genType,
          provider: 'smk_free_studio',
          model: 'SMK Animatic Engine',
          prompt,
          enhancedPrompt,
          aspectRatio,
          durationSec,
          resolution,
          style,
          variations: 1,
          outputFilesJson: JSON.stringify(assets),
          status: 'completed',
          creditsCost: 0,
          completedAt: new Date(),
        })
        .returning();

      res.status(201).json({
        generation: serializeGeneration(job),
        creditsRemaining: user.credits,
      });
    } catch (error) {
      console.error('Save free video failed:', error);
      res.status(500).json({ error: 'Unable to save video to your library.' });
    }
  },
);

// Text-to-Video Generation
app.post('/api/generations/text-to-video', requireAuth, generationLimiter, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    prompt: z.string().trim().min(5).max(2000),
    enhancedPrompt: z.string().trim().max(3000).optional(),
    provider: z.string().trim().default('google_veo'),
    model: z.string().trim().default('gemini-omni-1.2-flash'),
    aspectRatio: z.enum(['16:9', '9:16', '1:1', '4:5']).default('16:9'),
    durationSec: z.number().int().min(3).max(30).default(5),
    resolution: z.enum(['480p', '720p', '1080p', '4K']).default('720p'),
    variations: z.number().int().min(1).max(2).default(1),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please check your prompt and video settings.' });
    return;
  }

  try {
    await ensureCatalogSeeded();
    const user = req.appUser!;
    const data = parsed.data;

    const [providerRow] = await db
      .select()
      .from(providerConfigs)
      .where(eq(providerConfigs.id, data.provider))
      .limit(1);

    if (!providerRow || !providerRow.isEnabled) {
      res.status(400).json({ error: 'The selected video provider is currently disabled.' });
      return;
    }

    const avail = getProviderAvailability(data.provider);
    if (!avail.configured) {
      res.status(503).json({
        error: `${providerRow.name} is not configured on the server (${providerRow.envKeyName} is missing). Please configure the key in Settings > Secrets or select an active provider.`,
      });
      return;
    }

    const cost = calculateVideoCreditCost({
      durationSec: data.durationSec,
      resolution: data.resolution,
      variations: data.variations,
      costMultiplierPct: providerRow.costMultiplier,
    });

    const [job] = await db
      .insert(generations)
      .values({
        userId: user.id,
        type: 'text_to_video',
        provider: data.provider,
        model: data.model,
        prompt: data.prompt,
        enhancedPrompt: data.enhancedPrompt || null,
        aspectRatio: data.aspectRatio,
        durationSec: data.durationSec,
        resolution: data.resolution,
        variations: data.variations,
        status: 'processing',
        creditsCost: cost,
      })
      .returning();

    let balanceAfter = user.credits;
    if (!FREE_ACCESS_MODE && cost > 0) {
      const deduction = await deductCreditsAtomic(
        user.id,
        cost,
        `Text-to-Video (${data.durationSec}s · ${data.resolution})`,
        job.id,
      );

      if (!deduction.ok) {
        await db.delete(generations).where(eq(generations.id, job.id));
        res.status(402).json({
          error: `Insufficient credits. This video requires ${cost} credits, and you have ${deduction.balance} remaining.`,
        });
        return;
      }
      balanceAfter = deduction.balanceAfter;
    }

    const effectivePrompt = data.enhancedPrompt?.trim() || data.prompt;
    void runVideoGenerationTask({
      generationId: job.id,
      userId: user.id,
      providerId: data.provider,
      model: data.model,
      prompt: effectivePrompt,
      aspectRatio: data.aspectRatio,
      durationSec: data.durationSec,
      resolution: data.resolution,
      variations: data.variations,
      creditsCost: cost,
    });

    res.status(202).json({
      generation: serializeGeneration(job),
      creditsRemaining: balanceAfter,
    });
  } catch (error) {
    console.error('Text-to-Video error:', error);
    res.status(500).json({ error: 'Unable to start video generation.' });
  }
});

// Image-to-Video Generation (supports multipart upload OR owned generated image ref)
app.post(
  '/api/generations/image-to-video',
  requireAuth,
  generationLimiter,
  (req: Request, res: Response, next) => {
    upload.single('image')(req, res, (err: unknown) => {
      if (err) {
        const message = err instanceof Error ? err.message : 'Invalid file upload.';
        res.status(400).json({ error: message });
        return;
      }
      next();
    });
  },
  async (req: AuthRequest, res: Response) => {
    try {
      await ensureCatalogSeeded();
      const user = req.appUser!;
      const prompt = String(req.body?.prompt ?? '').trim();
      const provider = String(req.body?.provider ?? 'google_veo').trim();
      const model = String(req.body?.model ?? 'gemini-omni-1.2-flash').trim();
      const aspectRatio = String(req.body?.aspectRatio ?? '16:9').trim();
      const durationSec = Math.max(3, Math.min(30, Number(req.body?.durationSec ?? 5) || 5));
      const resolution = String(req.body?.resolution ?? '720p').trim();
      const animationPreset = String(req.body?.animationPreset ?? '').trim();
      const sourceGenerationId = req.body?.sourceGenerationId
        ? Number(req.body.sourceGenerationId)
        : null;
      const sourceAssetFilename = req.body?.sourceAssetFilename
        ? String(req.body.sourceAssetFilename).trim()
        : null;

      if (prompt.length < 3 || prompt.length > 2000) {
        res.status(400).json({ error: 'Please enter an animation prompt (3–2000 characters).' });
        return;
      }

      let imageBuffer: Buffer | null = null;
      let imageMime = '';
      let savedUploadFilename: string | null = null;

      if (req.file && req.file.buffer) {
        const detected = detectImageMimeFromBytes(req.file.buffer);
        if (!detected) {
          res.status(400).json({
            error: 'Uploaded file is not a valid JPG, PNG, or WebP image.',
          });
          return;
        }
        imageBuffer = req.file.buffer;
        imageMime = detected.mime;
        savedUploadFilename = saveMediaBuffer('uploads', imageBuffer, detected.ext, 'smk_src');
      } else if (sourceGenerationId && sourceAssetFilename) {
        const [owned] = await db
          .select()
          .from(generations)
          .where(and(eq(generations.id, sourceGenerationId), eq(generations.userId, user.id)))
          .limit(1);

        if (!owned) {
          res.status(404).json({ error: 'Source creation not found in your library.' });
          return;
        }
        const buf = readMediaBuffer('outputs', sourceAssetFilename);
        if (!buf) {
          res.status(404).json({ error: 'Source image file could not be read.' });
          return;
        }
        const detected = detectImageMimeFromBytes(buf);
        if (!detected) {
          res.status(400).json({ error: 'Source asset is not a supported image format.' });
          return;
        }
        imageBuffer = buf;
        imageMime = detected.mime;
        savedUploadFilename = saveMediaBuffer('uploads', buf, detected.ext, 'smk_src');
      } else {
        res.status(400).json({ error: 'Please upload a JPG, PNG, or WebP image to animate.' });
        return;
      }

      const [providerRow] = await db
        .select()
        .from(providerConfigs)
        .where(eq(providerConfigs.id, provider))
        .limit(1);

      if (!providerRow || !providerRow.isEnabled) {
        if (savedUploadFilename) deleteMediaFile('uploads', savedUploadFilename);
        res.status(400).json({ error: 'The selected video provider is currently disabled.' });
        return;
      }

      const avail = getProviderAvailability(provider);
      if (!avail.configured) {
        if (savedUploadFilename) deleteMediaFile('uploads', savedUploadFilename);
        res.status(503).json({
          error: `${providerRow.name} is not configured on the server (${providerRow.envKeyName} is missing). Please configure the key in Settings > Secrets or choose Google Veo / Omni Flash.`,
        });
        return;
      }

      const cost = calculateVideoCreditCost({
        durationSec,
        resolution,
        variations: 1,
        costMultiplierPct: providerRow.costMultiplier,
      });

      const [job] = await db
        .insert(generations)
        .values({
          userId: user.id,
          type: 'image_to_video',
          provider,
          model,
          prompt,
          aspectRatio: ['16:9', '9:16', '1:1', '4:5'].includes(aspectRatio) ? aspectRatio : '16:9',
          durationSec,
          resolution: ['480p', '720p', '1080p', '4K'].includes(resolution) ? resolution : '720p',
          animationPreset: animationPreset || null,
          variations: 1,
          sourceImageFilename: savedUploadFilename,
          status: 'processing',
          creditsCost: cost,
        })
        .returning();

      let balanceAfter = user.credits;
      if (!FREE_ACCESS_MODE && cost > 0) {
        const deduction = await deductCreditsAtomic(
          user.id,
          cost,
          `Image-to-Video (${durationSec}s · ${resolution})`,
          job.id,
        );

        if (!deduction.ok) {
          await db.delete(generations).where(eq(generations.id, job.id));
          if (savedUploadFilename) deleteMediaFile('uploads', savedUploadFilename);
          res.status(402).json({
            error: `Insufficient credits. This animation requires ${cost} credits, and you have ${deduction.balance} remaining.`,
          });
          return;
        }
        balanceAfter = deduction.balanceAfter;
      }

      void runVideoGenerationTask({
        generationId: job.id,
        userId: user.id,
        providerId: provider,
        model,
        prompt,
        aspectRatio,
        durationSec,
        resolution,
        variations: 1,
        creditsCost: cost,
        sourceImageBase64: imageBuffer.toString('base64'),
        sourceImageMime: imageMime,
        animationPreset: animationPreset || undefined,
      });

      res.status(202).json({
        generation: serializeGeneration(job),
        creditsRemaining: balanceAfter,
      });
    } catch (error) {
      console.error('Image-to-Video error:', error);
      res.status(500).json({ error: 'Unable to start image-to-video generation.' });
    }
  },
);

// AI Image Generation
app.post('/api/generations/text-to-image', requireAuth, generationLimiter, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    prompt: z.string().trim().min(3).max(2000),
    model: z
      .enum(['gemini-3.1-flash-lite-image', 'gemini-nano-banana-3'])
      .default('gemini-3.1-flash-lite-image'),
    aspectRatio: z
      .enum(['1:1', '16:9', '9:16', '4:5', '4:3', '3:4'])
      .default('16:9'),
    quality: z.enum(['1K', '2K', '4K']).default('1K'),
    style: z.string().trim().max(100).default('none'),
    variations: z.number().int().min(1).max(4).default(1),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please check your image prompt and settings.' });
    return;
  }

  try {
    await ensureCatalogSeeded();
    const user = req.appUser!;
    const data = parsed.data;

    const [providerRow] = await db
      .select()
      .from(providerConfigs)
      .where(eq(providerConfigs.id, 'google_image'))
      .limit(1);

    const avail = getProviderAvailability('google_image');
    if (!avail.configured) {
      res.status(503).json({
        error: 'Google Studio Image is not configured on the server (GEMINI_API_KEY is missing).',
      });
      return;
    }

    const cost = calculateImageCreditCost({
      quality: data.quality,
      variations: data.variations,
      model: data.model,
      costMultiplierPct: providerRow?.costMultiplier ?? 100,
    });

    const [job] = await db
      .insert(generations)
      .values({
        userId: user.id,
        type: 'text_to_image',
        provider: 'google_image',
        model: data.model,
        prompt: data.prompt,
        aspectRatio: data.aspectRatio,
        resolution: data.quality,
        quality: data.quality,
        style: data.style,
        variations: data.variations,
        status: 'processing',
        creditsCost: cost,
      })
      .returning();

    let balanceAfter = user.credits;
    if (!FREE_ACCESS_MODE && cost > 0) {
      const deduction = await deductCreditsAtomic(
        user.id,
        cost,
        `AI Image Generation (${data.variations}× ${data.quality})`,
        job.id,
      );

      if (!deduction.ok) {
        await db.delete(generations).where(eq(generations.id, job.id));
        res.status(402).json({
          error: `Insufficient credits. This generation requires ${cost} credits, and you have ${deduction.balance} remaining.`,
        });
        return;
      }
      balanceAfter = deduction.balanceAfter;
    }

    void runImageGenerationTask({
      generationId: job.id,
      userId: user.id,
      model: data.model,
      prompt: data.prompt,
      aspectRatio: data.aspectRatio,
      quality: data.quality,
      style: data.style,
      variations: data.variations,
      creditsCost: cost,
    });

    res.status(202).json({
      generation: serializeGeneration(job),
      creditsRemaining: balanceAfter,
    });
  } catch (error) {
    console.error('Image generation error:', error);
    res.status(500).json({ error: 'Unable to start image generation.' });
  }
});

// List user creations / history
app.get('/api/generations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.appUser!;
    const typeFilter = typeof req.query['type'] === 'string' ? req.query['type'] : '';
    const statusFilter = typeof req.query['status'] === 'string' ? req.query['status'] : '';
    const search = typeof req.query['search'] === 'string' ? req.query['search'].trim() : '';

    const conditions = [eq(generations.userId, user.id)];
    if (['text_to_video', 'image_to_video', 'text_to_image'].includes(typeFilter)) {
      conditions.push(eq(generations.type, typeFilter));
    }
    if (['queued', 'processing', 'completed', 'failed'].includes(statusFilter)) {
      conditions.push(eq(generations.status, statusFilter));
    }
    if (search) {
      conditions.push(
        or(ilike(generations.prompt, `%${search}%`), ilike(generations.model, `%${search}%`))!,
      );
    }

    const rows = await db
      .select()
      .from(generations)
      .where(and(...conditions))
      .orderBy(desc(generations.createdAt))
      .limit(100);

    res.json({ generations: rows.map(serializeGeneration) });
  } catch (error) {
    console.error('Failed to list generations:', error);
    res.status(500).json({ error: 'Unable to load your creations.' });
  }
});

// Poll single generation job status
app.get('/api/generations/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number.parseInt(String(req.params['id']), 10);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid generation ID.' });
    return;
  }

  try {
    const user = req.appUser!;
    const [row] = await db
      .select()
      .from(generations)
      .where(
        user.role === 'admin'
          ? eq(generations.id, id)
          : and(eq(generations.id, id), eq(generations.userId, user.id)),
      )
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Generation not found.' });
      return;
    }

    // Real upstream polling for external async providers
    if (row.status === 'processing' && row.externalJobId) {
      let pollRes:
        | { status: 'processing' | 'completed' | 'failed'; error?: string; assets?: GeneratedAssetRecord[] }
        | null = null;

      if (row.provider === 'runway') {
        pollRes = await pollRunwayJob(row.externalJobId);
      } else if (row.provider === 'luma') {
        pollRes = await pollLumaJob(row.externalJobId);
      } else if (row.provider === 'kling') {
        pollRes = await pollKlingJob(row.externalJobId);
      }

      if (pollRes?.status === 'completed' && pollRes.assets) {
        const [updated] = await db
          .update(generations)
          .set({
            status: 'completed',
            outputFilesJson: JSON.stringify(pollRes.assets),
            completedAt: new Date(),
          })
          .where(eq(generations.id, row.id))
          .returning();
        res.json({ generation: serializeGeneration(updated) });
        return;
      }

      if (pollRes?.status === 'failed') {
        await failAndRefundGeneration(
          row.id,
          row.userId,
          row.creditsCost,
          pollRes.error || 'External provider job failed.',
        );
        const [updated] = await db
          .select()
          .from(generations)
          .where(eq(generations.id, row.id))
          .limit(1);
        res.json({ generation: serializeGeneration(updated!) });
        return;
      }
    }

    res.json({ generation: serializeGeneration(row) });
  } catch (error) {
    console.error('Failed to get generation:', error);
    res.status(500).json({ error: 'Unable to check generation status.' });
  }
});

// Delete generation & files
app.delete('/api/generations/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number.parseInt(String(req.params['id']), 10);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid generation ID.' });
    return;
  }

  try {
    const user = req.appUser!;
    const [row] = await db
      .select()
      .from(generations)
      .where(
        user.role === 'admin'
          ? eq(generations.id, id)
          : and(eq(generations.id, id), eq(generations.userId, user.id)),
      )
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Generation not found.' });
      return;
    }

    try {
      const assets = JSON.parse(row.outputFilesJson || '[]') as GeneratedAssetRecord[];
      for (const a of assets) {
        if (a.filename) deleteMediaFile('outputs', a.filename);
      }
    } catch {
      // ignore parse errors
    }

    if (row.sourceImageFilename) {
      deleteMediaFile('uploads', row.sourceImageFilename);
    }

    await db.delete(generations).where(eq(generations.id, row.id));
    res.json({ deleted: true, id: row.id });
  } catch (error) {
    console.error('Delete generation failed:', error);
    res.status(500).json({ error: 'Unable to delete creation.' });
  }
});

// Signed media delivery with range support for MP4 streaming
app.get('/api/media/:bucket/:filename', (req: Request, res: Response) => {
  const bucketRaw = String(req.params['bucket']);
  if (bucketRaw !== 'uploads' && bucketRaw !== 'outputs') {
    res.status(400).json({ error: 'Invalid media bucket.' });
    return;
  }
  const bucket = bucketRaw as MediaBucket;
  const filename = String(req.params['filename']);
  const expires = typeof req.query['expires'] === 'string' ? req.query['expires'] : '';
  const sig = typeof req.query['sig'] === 'string' ? req.query['sig'] : '';
  const isDownload = req.query['download'] === '1';

  if (!verifyMediaSignature(bucket, filename, expires, sig)) {
    res.status(403).json({ error: 'Media link expired or unauthorized.' });
    return;
  }

  let filePath: string;
  try {
    filePath = resolveSafeMediaPath(bucket, filename);
  } catch {
    res.status(400).json({ error: 'Invalid media path.' });
    return;
  }

  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Media file not found.' });
    return;
  }

  const stat = fs.statSync(filePath);
  const mime = getMimeFromExt(filename);
  const safeDownloadName = path.basename(filename);

  res.setHeader('Content-Type', mime);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  if (isDownload) {
    res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
  }

  const range = req.headers.range;
  if (range && mime.startsWith('video/')) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match) {
      const start = match[1] ? Number.parseInt(match[1], 10) : 0;
      const end = match[2] ? Number.parseInt(match[2], 10) : stat.size - 1;
      if (start >= 0 && end < stat.size && start <= end) {
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
        res.setHeader('Content-Length', end - start + 1);
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
    }
  }

  res.setHeader('Content-Length', stat.size);
  fs.createReadStream(filePath).pipe(res);
});

// Stripe billing checkout hook (real structure, never fakes payment)
app.post('/api/billing/checkout', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    planId: z.enum(['basic', 'pro', 'premium']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid subscription plan.' });
    return;
  }

  if (!isEnvKeyConfigured('STRIPE_SECRET_KEY')) {
    res.status(503).json({
      error:
        'Stripe payments are not yet configured. Add STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in your server environment secrets to activate live subscriptions.',
      configurationRequired: true,
    });
    return;
  }

  res.status(501).json({
    error:
      'Stripe SDK checkout session creation requires configuring Stripe price IDs for each subscription plan.',
  });
});

// ---------------- ORANGE MONEY PAYMENT FLOW ----------------

const DEFAULT_OM_INSTRUCTIONS =
  'Send the exact amount to our Orange Money number, then enter your sender phone number and the Transaction ID from your confirmation SMS for verification.';

async function getOrCreateOrangeMoneyConfig() {
  const [existing] = await db
    .select()
    .from(orangeMoneySettings)
    .where(eq(orangeMoneySettings.id, 1))
    .limit(1);

  if (existing) {
    let planPricesLocal: Record<string, string> = {};
    try {
      const parsed = JSON.parse(existing.planPricesLocalJson || '{}') as Record<string, unknown>;
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string') planPricesLocal[k] = v;
      }
    } catch {
      planPricesLocal = {};
    }
    return {
      isEnabled: existing.isEnabled,
      phoneNumber: existing.phoneNumber,
      accountName: existing.accountName,
      currency: existing.currency,
      exchangeNote: existing.exchangeNote,
      instructions: existing.instructions,
      planPricesLocal,
      updatedAt: existing.updatedAt.toISOString(),
    };
  }

  const [created] = await db
    .insert(orangeMoneySettings)
    .values({
      id: 1,
      isEnabled: false,
      phoneNumber: '',
      accountName: '',
      currency: 'SLE',
      exchangeNote: '',
      instructions: DEFAULT_OM_INSTRUCTIONS,
      planPricesLocalJson: '{}',
    })
    .onConflictDoNothing()
    .returning();

  return {
    isEnabled: created?.isEnabled ?? false,
    phoneNumber: created?.phoneNumber ?? '',
    accountName: created?.accountName ?? '',
    currency: created?.currency ?? 'SLE',
    exchangeNote: created?.exchangeNote ?? '',
    instructions: created?.instructions ?? DEFAULT_OM_INSTRUCTIONS,
    planPricesLocal: {},
    updatedAt: (created?.updatedAt ?? new Date()).toISOString(),
  };
}

app.get('/api/orange-money/config', async (_req: Request, res: Response) => {
  try {
    const config = await getOrCreateOrangeMoneyConfig();
    res.json({ config });
  } catch (error) {
    console.error('Orange Money config fetch failed:', error);
    res.status(500).json({ error: 'Unable to load Orange Money payment details.' });
  }
});

app.get('/api/orange-money/requests', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        payment: orangeMoneyPayments,
        planName: subscriptionPlans.name,
      })
      .from(orangeMoneyPayments)
      .leftJoin(subscriptionPlans, eq(orangeMoneyPayments.planId, subscriptionPlans.id))
      .where(eq(orangeMoneyPayments.userId, req.appUser!.id))
      .orderBy(desc(orangeMoneyPayments.createdAt))
      .limit(50);

    res.json({
      payments: rows.map((r) => ({
        ...r.payment,
        planName: r.planName ?? r.payment.planId,
      })),
    });
  } catch (error) {
    console.error('Orange Money user requests fetch failed:', error);
    res.status(500).json({ error: 'Unable to load your payment submissions.' });
  }
});

app.post(
  '/api/orange-money/requests',
  requireAuth,
  promptLimiter,
  async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      planId: z.enum(['basic', 'pro', 'premium']),
      senderPhone: z
        .string()
        .trim()
        .min(6)
        .max(24)
        .regex(/^[+\d\s\-()]+$/, 'Enter a valid phone number.'),
      transactionRef: z
        .string()
        .trim()
        .min(4)
        .max(80)
        .regex(/^[A-Za-z0-9._\-/ ]+$/, 'Transaction ID contains invalid characters.'),
      userNote: z.string().trim().max(300).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please check your Orange Money payment details.',
      });
      return;
    }

    try {
      const config = await getOrCreateOrangeMoneyConfig();
      if (!config.isEnabled || !config.phoneNumber.trim()) {
        res.status(503).json({
          error:
            'Orange Money payments are not active yet. The studio administrator needs to configure their receiving number first.',
        });
        return;
      }

      const [plan] = await db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.id, parsed.data.planId))
        .limit(1);

      if (!plan) {
        res.status(404).json({ error: 'Selected subscription plan was not found.' });
        return;
      }

      const normalizedRef = parsed.data.transactionRef.replace(/\s+/g, ' ').toUpperCase();
      const [duplicate] = await db
        .select({ id: orangeMoneyPayments.id })
        .from(orangeMoneyPayments)
        .where(eq(orangeMoneyPayments.transactionRef, normalizedRef))
        .limit(1);

      if (duplicate) {
        res.status(409).json({
          error: 'This Transaction ID has already been submitted. Please double-check your SMS receipt.',
        });
        return;
      }

      const amountLocal = config.planPricesLocal[plan.id] || '';
      const [created] = await db
        .insert(orangeMoneyPayments)
        .values({
          userId: req.appUser!.id,
          planId: plan.id,
          amountUsd: plan.priceMonthlyUsd,
          amountLocal,
          creditsToGrant: plan.creditsPerMonth,
          senderPhone: parsed.data.senderPhone,
          transactionRef: normalizedRef,
          userNote: parsed.data.userNote ?? '',
          status: 'pending',
        })
        .returning();

      res.status(201).json({
        payment: {
          ...created,
          planName: plan.name,
        },
      });
    } catch (error: unknown) {
      const pgCode =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (pgCode === '23505') {
        res.status(409).json({
          error: 'This Transaction ID has already been submitted.',
        });
        return;
      }
      console.error('Orange Money request submit failed:', error);
      res.status(500).json({ error: 'Unable to submit Orange Money payment verification.' });
    }
  },
);

app.get(
  '/api/admin/orange-money',
  requireAuth,
  requireAdmin,
  async (_req: AuthRequest, res: Response) => {
    try {
      const config = await getOrCreateOrangeMoneyConfig();
      const rows = await db
        .select({
          payment: orangeMoneyPayments,
          userEmail: users.email,
          userDisplayName: users.displayName,
          planName: subscriptionPlans.name,
        })
        .from(orangeMoneyPayments)
        .innerJoin(users, eq(orangeMoneyPayments.userId, users.id))
        .leftJoin(subscriptionPlans, eq(orangeMoneyPayments.planId, subscriptionPlans.id))
        .orderBy(desc(orangeMoneyPayments.createdAt))
        .limit(200);

      res.json({
        config,
        payments: rows.map((r) => ({
          ...r.payment,
          userEmail: r.userEmail,
          userDisplayName: r.userDisplayName,
          planName: r.planName ?? r.payment.planId,
        })),
      });
    } catch (error) {
      console.error('Admin Orange Money fetch failed:', error);
      res.status(500).json({ error: 'Failed to load Orange Money settings and payments.' });
    }
  },
);

app.patch(
  '/api/admin/orange-money/config',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      isEnabled: z.boolean(),
      phoneNumber: z.string().trim().max(32),
      accountName: z.string().trim().max(100),
      currency: z.string().trim().min(2).max(12),
      exchangeNote: z.string().trim().max(180).optional(),
      instructions: z.string().trim().min(5).max(500),
      planPricesLocal: z
        .object({
          basic: z.string().trim().max(40).optional(),
          pro: z.string().trim().max(40).optional(),
          premium: z.string().trim().max(40).optional(),
        })
        .optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid Orange Money configuration.',
      });
      return;
    }

    if (parsed.data.isEnabled && !parsed.data.phoneNumber.trim()) {
      res.status(400).json({
        error: 'Enter your Orange Money receiving phone number before enabling payments.',
      });
      return;
    }

    try {
      await getOrCreateOrangeMoneyConfig();
      const pricesJson = JSON.stringify({
        basic: parsed.data.planPricesLocal?.basic ?? '',
        pro: parsed.data.planPricesLocal?.pro ?? '',
        premium: parsed.data.planPricesLocal?.premium ?? '',
      });

      const [updated] = await db
        .update(orangeMoneySettings)
        .set({
          isEnabled: parsed.data.isEnabled,
          phoneNumber: parsed.data.phoneNumber,
          accountName: parsed.data.accountName,
          currency: parsed.data.currency.toUpperCase(),
          exchangeNote: parsed.data.exchangeNote ?? '',
          instructions: parsed.data.instructions,
          planPricesLocalJson: pricesJson,
          updatedAt: new Date(),
        })
        .where(eq(orangeMoneySettings.id, 1))
        .returning();

      res.json({
        config: {
          isEnabled: updated.isEnabled,
          phoneNumber: updated.phoneNumber,
          accountName: updated.accountName,
          currency: updated.currency,
          exchangeNote: updated.exchangeNote,
          instructions: updated.instructions,
          planPricesLocal: JSON.parse(updated.planPricesLocalJson) as Record<string, string>,
          updatedAt: updated.updatedAt.toISOString(),
        },
      });
    } catch (error) {
      console.error('Admin Orange Money config update failed:', error);
      res.status(500).json({ error: 'Unable to save Orange Money configuration.' });
    }
  },
);

app.patch(
  '/api/admin/orange-money/requests/:id',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    const paymentId = Number.parseInt(String(req.params['id']), 10);
    if (!Number.isFinite(paymentId) || paymentId <= 0) {
      res.status(400).json({ error: 'Invalid payment request ID.' });
      return;
    }

    const schema = z.object({
      action: z.enum(['approve', 'reject']),
      adminNote: z.string().trim().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid review action.' });
      return;
    }

    try {
      const result = await db.transaction(async (tx) => {
        const nextStatus = parsed.data.action === 'approve' ? 'approved' : 'rejected';
        const [locked] = await tx
          .update(orangeMoneyPayments)
          .set({
            status: nextStatus,
            adminNote: parsed.data.adminNote ?? '',
            reviewedBy: req.appUser!.id,
            reviewedAt: new Date(),
          })
          .where(
            and(
              eq(orangeMoneyPayments.id, paymentId),
              eq(orangeMoneyPayments.status, 'pending'),
            ),
          )
          .returning();

        if (!locked) {
          return { ok: false as const, status: 409, error: 'Payment was already reviewed or not found.' };
        }

        if (nextStatus === 'approved') {
          const [updatedUser] = await tx
            .update(users)
            .set({
              credits: sql`${users.credits} + ${locked.creditsToGrant}`,
              planId: locked.planId,
              updatedAt: new Date(),
            })
            .where(eq(users.id, locked.userId))
            .returning();

          if (updatedUser) {
            await tx.insert(creditTransactions).values({
              userId: locked.userId,
              amount: locked.creditsToGrant,
              reason: `Orange Money payment approved (${locked.transactionRef} · ${locked.planId})`,
              balanceAfter: updatedUser.credits,
            });
          }
        }

        return { ok: true as const, payment: locked };
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.json({ payment: result.payment });
    } catch (error) {
      console.error('Admin Orange Money review failed:', error);
      res.status(500).json({ error: 'Unable to process payment review.' });
    }
  },
);

// Support tickets
app.get('/api/support/tickets', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.userId, req.appUser!.id))
      .orderBy(desc(supportTickets.createdAt))
      .limit(20);
    res.json({ tickets: rows });
  } catch (error) {
    console.error('Tickets fetch failed:', error);
    res.status(500).json({ error: 'Unable to load support requests.' });
  }
});

app.post('/api/support/tickets', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    subject: z.string().trim().min(3).max(140),
    message: z.string().trim().min(10).max(2000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please include a subject and message (at least 10 characters).' });
    return;
  }
  try {
    const [created] = await db
      .insert(supportTickets)
      .values({
        userId: req.appUser!.id,
        subject: parsed.data.subject,
        message: parsed.data.message,
      })
      .returning();
    res.status(201).json({ ticket: created });
  } catch (error) {
    console.error('Create ticket failed:', error);
    res.status(500).json({ error: 'Unable to submit support request.' });
  }
});

// ---------------- ADMIN ROUTES ----------------

app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const [userStats] = await db
      .select({
        totalUsers: sql<number>`count(*)::int`,
        totalCreditsUsed: sql<number>`coalesce(sum(${users.totalCreditsUsed}), 0)::int`,
        suspendedUsers: sql<number>`count(*) filter (where ${users.isSuspended} = true)::int`,
      })
      .from(users);

    const [genStats] = await db
      .select({
        totalJobs: sql<number>`count(*)::int`,
        completedJobs: sql<number>`count(*) filter (where ${generations.status} = 'completed')::int`,
        processingJobs: sql<number>`count(*) filter (where ${generations.status} = 'processing')::int`,
        failedJobs: sql<number>`count(*) filter (where ${generations.status} = 'failed')::int`,
      })
      .from(generations);

    const providerBreakdown = await db
      .select({
        provider: generations.provider,
        count: sql<number>`count(*)::int`,
        credits: sql<number>`coalesce(sum(${generations.creditsCost}), 0)::int`,
      })
      .from(generations)
      .groupBy(generations.provider);

    res.json({
      users: userStats,
      jobs: genStats,
      providerBreakdown,
    });
  } catch (error) {
    console.error('Admin overview failed:', error);
    res.status(500).json({ error: 'Failed to load admin overview.' });
  }
});

app.get('/api/admin/users', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(users)
      .orderBy(desc(users.createdAt))
      .limit(200);
    res.json({ users: rows });
  } catch (error) {
    console.error('Admin users fetch failed:', error);
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  const targetId = Number.parseInt(String(req.params['id']), 10);
  if (!Number.isFinite(targetId) || targetId <= 0) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }

  const schema = z.object({
    creditDelta: z.number().int().min(-100000).max(100000).optional(),
    creditReason: z.string().trim().max(120).optional(),
    planId: z.enum(['free', 'basic', 'pro', 'premium']).optional(),
    role: z.enum(['user', 'admin']).optional(),
    isSuspended: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid account update payload.' });
    return;
  }

  try {
    let updatedUser = null;
    if (typeof parsed.data.creditDelta === 'number' && parsed.data.creditDelta !== 0) {
      updatedUser = await adjustUserCreditsAdmin(
        targetId,
        parsed.data.creditDelta,
        parsed.data.creditReason || 'Administrator credit adjustment',
      );
    }

    const patch: {
      planId?: string;
      role?: string;
      isSuspended?: boolean;
      updatedAt: Date;
    } = { updatedAt: new Date() };
    if (parsed.data.planId !== undefined) patch.planId = parsed.data.planId;
    if (parsed.data.role !== undefined) patch.role = parsed.data.role;
    if (parsed.data.isSuspended !== undefined) patch.isSuspended = parsed.data.isSuspended;

    if (Object.keys(patch).length > 1) {
      const [u] = await db
        .update(users)
        .set(patch)
        .where(eq(users.id, targetId))
        .returning();
      updatedUser = u ?? updatedUser;
    }

    if (!updatedUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: updatedUser });
  } catch (error) {
    console.error('Admin update user failed:', error);
    res.status(500).json({ error: 'Failed to update user.' });
  }
});

app.get('/api/admin/generations', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const status = typeof req.query['status'] === 'string' ? req.query['status'] : '';
    const rows = await db
      .select({
        gen: generations,
        userEmail: users.email,
      })
      .from(generations)
      .innerJoin(users, eq(generations.userId, users.id))
      .where(
        ['processing', 'completed', 'failed', 'queued'].includes(status)
          ? eq(generations.status, status)
          : undefined,
      )
      .orderBy(desc(generations.createdAt))
      .limit(150);

    res.json({
      generations: rows.map((r) => ({
        ...serializeGeneration(r.gen),
        userEmail: r.userEmail,
      })),
    });
  } catch (error) {
    console.error('Admin generations fetch failed:', error);
    res.status(500).json({ error: 'Failed to load generation jobs.' });
  }
});

app.patch('/api/admin/providers/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  const providerId = String(req.params['id']);
  const schema = z.object({
    isEnabled: z.boolean().optional(),
    costMultiplier: z.number().int().min(50).max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid provider configuration update.' });
    return;
  }

  try {
    const [updated] = await db
      .update(providerConfigs)
      .set({
        ...(parsed.data.isEnabled !== undefined ? { isEnabled: parsed.data.isEnabled } : {}),
        ...(parsed.data.costMultiplier !== undefined
          ? { costMultiplier: parsed.data.costMultiplier }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(providerConfigs.id, providerId))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }
    res.json({ provider: updated });
  } catch (error) {
    console.error('Admin provider update failed:', error);
    res.status(500).json({ error: 'Failed to update provider.' });
  }
});

app.patch('/api/admin/plans/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  const planId = String(req.params['id']);
  const schema = z.object({
    priceMonthlyUsd: z.number().int().min(0).max(10000).optional(),
    creditsPerMonth: z.number().int().min(0).max(1000000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid plan update.' });
    return;
  }
  try {
    const [updated] = await db
      .update(subscriptionPlans)
      .set({
        ...(parsed.data.priceMonthlyUsd !== undefined
          ? { priceMonthlyUsd: parsed.data.priceMonthlyUsd }
          : {}),
        ...(parsed.data.creditsPerMonth !== undefined
          ? { creditsPerMonth: parsed.data.creditsPerMonth }
          : {}),
      })
      .where(eq(subscriptionPlans.id, planId))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    res.json({ plan: updated });
  } catch (error) {
    console.error('Admin plan update failed:', error);
    res.status(500).json({ error: 'Failed to update subscription plan.' });
  }
});

app.get('/api/admin/tickets', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        ticket: supportTickets,
        userEmail: users.email,
      })
      .from(supportTickets)
      .innerJoin(users, eq(supportTickets.userId, users.id))
      .orderBy(desc(supportTickets.createdAt))
      .limit(100);
    res.json({
      tickets: rows.map((r) => ({ ...r.ticket, userEmail: r.userEmail })),
    });
  } catch (error) {
    console.error('Admin tickets fetch failed:', error);
    res.status(500).json({ error: 'Failed to load support tickets.' });
  }
});

app.patch('/api/admin/tickets/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number.parseInt(String(req.params['id']), 10);
  const schema = z.object({ status: z.enum(['open', 'in_progress', 'resolved']) });
  const parsed = schema.safeParse(req.body);
  if (!Number.isFinite(id) || !parsed.success) {
    res.status(400).json({ error: 'Invalid ticket update.' });
    return;
  }
  try {
    const [updated] = await db
      .update(supportTickets)
      .set({ status: parsed.data.status })
      .where(eq(supportTickets.id, id))
      .returning();
    res.json({ ticket: updated });
  } catch (error) {
    console.error('Update ticket failed:', error);
    res.status(500).json({ error: 'Failed to update ticket status.' });
  }
});

// ---------------------------------------------------------------------------
// Real-Time Client <-> Studio Owner Chat API (persisted in Cloud SQL + WS)
// ---------------------------------------------------------------------------
function serializeChatMessage(row: typeof chatMessages.$inferSelect): SerializedChatMessage {
  return {
    id: row.id,
    clientUserId: row.clientUserId,
    senderUserId: row.senderUserId,
    senderRole: row.senderRole === 'admin' ? 'admin' : 'user',
    body: row.body,
    isReadByAdmin: row.isReadByAdmin,
    isReadByUser: row.isReadByUser,
    createdAt: row.createdAt.toISOString(),
  };
}

const chatMessageBodySchema = z.object({
  body: z.string().trim().min(1, 'Message cannot be empty.').max(2000, 'Message is too long (max 2,000 characters).'),
});

app.get('/api/chat/unread', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.appUser!;
    if (user.role === 'admin') {
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(chatMessages)
        .where(and(eq(chatMessages.senderRole, 'user'), eq(chatMessages.isReadByAdmin, false)));
      res.json({ unreadCount: row?.count ?? 0 });
      return;
    }
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(chatMessages)
      .where(
        and(
          eq(chatMessages.clientUserId, user.id),
          eq(chatMessages.senderRole, 'admin'),
          eq(chatMessages.isReadByUser, false),
        ),
      );
    res.json({ unreadCount: row?.count ?? 0 });
  } catch (error) {
    console.error('Chat unread count failed:', error);
    res.status(500).json({ error: 'Failed to load unread messages count.' });
  }
});

app.get('/api/chat/messages', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.appUser!.id;
    await db
      .update(chatMessages)
      .set({ isReadByUser: true })
      .where(
        and(
          eq(chatMessages.clientUserId, userId),
          eq(chatMessages.senderRole, 'admin'),
          eq(chatMessages.isReadByUser, false),
        ),
      );
    broadcastChatRead({ clientUserId: userId, readerRole: 'user' });

    const rows = await db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.clientUserId, userId))
      .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id))
      .limit(300);

    const presence = getPresenceSnapshot();
    res.json({
      messages: rows.map(serializeChatMessage),
      adminOnline: presence.adminOnline,
    });
  } catch (error) {
    console.error('Fetch chat messages failed:', error);
    res.status(500).json({ error: 'Failed to load messages.' });
  }
});

app.post('/api/chat/messages', requireAuth, promptLimiter, async (req: AuthRequest, res: Response) => {
  const parsed = chatMessageBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message.' });
    return;
  }
  try {
    const user = req.appUser!;
    const [inserted] = await db
      .insert(chatMessages)
      .values({
        clientUserId: user.id,
        senderUserId: user.id,
        senderRole: 'user',
        body: parsed.data.body,
        isReadByAdmin: false,
        isReadByUser: true,
      })
      .returning();

    const serialized = serializeChatMessage(inserted);
    broadcastChatMessage(serialized);
    res.status(201).json({ message: serialized });
  } catch (error) {
    console.error('Send client chat message failed:', error);
    res.status(500).json({ error: 'Failed to send message.' });
  }
});

app.get('/api/admin/chat/threads', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const clientRows = await db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        planId: users.planId,
        credits: users.credits,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(ne(users.role, 'admin'))
      .orderBy(desc(users.createdAt))
      .limit(200);

    const allMessages = await db
      .select()
      .from(chatMessages)
      .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
      .limit(2000);

    const lastMessageByClient = new Map<number, SerializedChatMessage>();
    const unreadByClient = new Map<number, number>();

    for (const row of allMessages) {
      if (!lastMessageByClient.has(row.clientUserId)) {
        lastMessageByClient.set(row.clientUserId, serializeChatMessage(row));
      }
      if (row.senderRole === 'user' && !row.isReadByAdmin) {
        unreadByClient.set(row.clientUserId, (unreadByClient.get(row.clientUserId) ?? 0) + 1);
      }
    }

    const onlineSet = new Set(getPresenceSnapshot().onlineClientIds);

    const threads = clientRows
      .map((client) => ({
        userId: client.id,
        email: client.email,
        displayName: client.displayName || client.email.split('@')[0] || 'Client',
        avatarUrl: client.avatarUrl,
        planId: client.planId,
        credits: client.credits,
        online: onlineSet.has(client.id),
        unreadCount: unreadByClient.get(client.id) ?? 0,
        lastMessage: lastMessageByClient.get(client.id) ?? null,
        createdAt: client.createdAt.toISOString(),
      }))
      .sort((a, b) => {
        if (b.unreadCount !== a.unreadCount) return b.unreadCount - a.unreadCount;
        const aTime = a.lastMessage ? Date.parse(a.lastMessage.createdAt) : 0;
        const bTime = b.lastMessage ? Date.parse(b.lastMessage.createdAt) : 0;
        if (bTime !== aTime) return bTime - aTime;
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      });

    res.json({ threads });
  } catch (error) {
    console.error('Admin chat threads fetch failed:', error);
    res.status(500).json({ error: 'Failed to load client conversations.' });
  }
});

app.get(
  '/api/admin/chat/threads/:userId/messages',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    const clientUserId = Number.parseInt(String(req.params['userId']), 10);
    if (!Number.isFinite(clientUserId) || clientUserId <= 0) {
      res.status(400).json({ error: 'Invalid client ID.' });
      return;
    }
    try {
      const [client] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, clientUserId))
        .limit(1);
      if (!client) {
        res.status(404).json({ error: 'Client not found.' });
        return;
      }

      await db
        .update(chatMessages)
        .set({ isReadByAdmin: true })
        .where(
          and(
            eq(chatMessages.clientUserId, clientUserId),
            eq(chatMessages.senderRole, 'user'),
            eq(chatMessages.isReadByAdmin, false),
          ),
        );
      broadcastChatRead({ clientUserId, readerRole: 'admin' });

      const rows = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.clientUserId, clientUserId))
        .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id))
        .limit(300);

      res.json({
        messages: rows.map(serializeChatMessage),
        online: getPresenceSnapshot().onlineClientIds.includes(clientUserId),
      });
    } catch (error) {
      console.error('Admin fetch thread messages failed:', error);
      res.status(500).json({ error: 'Failed to load conversation messages.' });
    }
  },
);

app.post(
  '/api/admin/chat/threads/:userId/messages',
  requireAuth,
  requireAdmin,
  promptLimiter,
  async (req: AuthRequest, res: Response) => {
    const clientUserId = Number.parseInt(String(req.params['userId']), 10);
    if (!Number.isFinite(clientUserId) || clientUserId <= 0) {
      res.status(400).json({ error: 'Invalid client ID.' });
      return;
    }
    const parsed = chatMessageBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message.' });
      return;
    }
    try {
      const [client] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, clientUserId))
        .limit(1);
      if (!client) {
        res.status(404).json({ error: 'Client not found.' });
        return;
      }

      const [inserted] = await db
        .insert(chatMessages)
        .values({
          clientUserId,
          senderUserId: req.appUser!.id,
          senderRole: 'admin',
          body: parsed.data.body,
          isReadByAdmin: true,
          isReadByUser: false,
        })
        .returning();

      const serialized = serializeChatMessage(inserted);
      broadcastChatMessage(serialized);
      res.status(201).json({ message: serialized });
    } catch (error) {
      console.error('Admin send chat message failed:', error);
      res.status(500).json({ error: 'Failed to send reply.' });
    }
  },
);

async function startServer() {
  const port = Number(process.env['PORT'] ?? 3000);
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    process.env['DISABLE_HMR'] = 'true';
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`const sheetsMap = new Map();
let lastInsertedStyle;
function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
class ErrorOverlay {}
export { ErrorOverlay, createHotContext, injectQuery, removeStyle, updateStyle };
`);
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.use('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const cleanHtml = transformed.replace(
          /<script\s+type="module"\s+src="\/@vite\/client"><\/script>\s*/i,
          '',
        );
        res.status(200).setHeader('Content-Type', 'text/html').end(cleanHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  attachChatWebSocket(server);

  server.listen(port, '0.0.0.0', () => {
    console.log(`SMK AI Studio server running on http://0.0.0.0:${port}`);
  });
}

void startServer();
