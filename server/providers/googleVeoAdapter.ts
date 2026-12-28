import { getMediaBetaClient, formatGeminiError, hasGeminiKey } from './geminiClient.ts';
import { saveMediaBuffer } from '../storage.ts';
import type { GeneratedAssetRecord } from '../pricing.ts';

export interface VideoJobInput {
  prompt: string;
  model: string;
  aspectRatio: string;
  durationSec: number;
  resolution: string;
  sourceImageBase64?: string;
  sourceImageMime?: string;
  animationPreset?: string;
}

export interface VideoProviderResult {
  status: 'completed' | 'processing';
  externalJobId?: string;
  assets: GeneratedAssetRecord[];
}

export function normalizeVideoAspectRatio(ratio: string): '16:9' | '9:16' {
  if (ratio === '9:16' || ratio === '4:5') return '9:16';
  return '16:9';
}

export function normalizeVideoResolution(
  resolution: string,
): '360p' | '720p' | '1080p' | '4k' {
  const lower = resolution.toLowerCase();
  if (lower === '480p' || lower === '360p') return '360p';
  if (lower === '1080p') return '1080p';
  if (lower === '4k') return '4k';
  return '720p';
}

export function clampOmniDuration(durationSec: number): string {
  const clamped = Math.max(3, Math.min(15, Math.round(durationSec || 5)));
  return `${clamped}s`;
}

export async function generateWithGoogleVeo(input: VideoJobInput): Promise<VideoProviderResult> {
  if (!hasGeminiKey()) {
    throw new Error(
      'GEMINI_API_KEY is missing. Configure your Gemini API key in Settings > Secrets to generate videos.',
    );
  }

  const ai = getMediaBetaClient();
  const aspectRatio = normalizeVideoAspectRatio(input.aspectRatio);
  const resolution = normalizeVideoResolution(input.resolution);
  const duration = clampOmniDuration(input.durationSec);

  const fullPrompt = input.animationPreset
    ? `${input.prompt.trim()} Motion focus: ${input.animationPreset}. Preserve the original subject identity, clothing, and visual details faithfully.`
    : input.prompt.trim();

  const interactionInput =
    input.sourceImageBase64 && input.sourceImageMime
      ? [
          {
            type: 'image' as const,
            mime_type: input.sourceImageMime,
            data: input.sourceImageBase64,
          },
          {
            type: 'text' as const,
            text: fullPrompt,
          },
        ]
      : fullPrompt;

  try {
    const interaction = await ai.interactions.create(
      {
        model: 'gemini-omni-1.2-flash',
        input: interactionInput,
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: aspectRatio,
          duration,
          resolution,
        },
      },
      { timeout: 300_000 },
    );

    const videoPart = interaction.output_video;
    let videoBuffer: Buffer;

    if (videoPart?.data) {
      videoBuffer = Buffer.from(videoPart.data, 'base64');
    } else if (videoPart?.uri) {
      const parsedUri = new URL(videoPart.uri);
      if (
        parsedUri.protocol !== 'https:' ||
        parsedUri.hostname !== 'generativelanguage.googleapis.com'
      ) {
        throw new Error(`Unexpected video output host: ${parsedUri.origin}`);
      }
      const upstream = await fetch(parsedUri, {
        headers: { 'x-goog-api-key': process.env['GEMINI_API_KEY'] ?? '' },
      });
      if (!upstream.ok) {
        throw new Error(`Failed to download generated video (HTTP ${upstream.status}).`);
      }
      videoBuffer = Buffer.from(await upstream.arrayBuffer());
    } else {
      throw new Error(
        `No video output was returned (status: ${interaction.status ?? 'unknown'}). Please refine your prompt and try again.`,
      );
    }

    const filename = saveMediaBuffer('outputs', videoBuffer, 'mp4', 'smk_vid');
    return {
      status: 'completed',
      externalJobId: interaction.id,
      assets: [
        {
          filename,
          mimeType: videoPart?.mime_type || 'video/mp4',
          kind: 'video',
          label: `${aspectRatio} · ${duration} · ${resolution.toUpperCase()}`,
        },
      ],
    };
  } catch (err) {
    throw new Error(formatGeminiError(err), { cause: err });
  }
}
