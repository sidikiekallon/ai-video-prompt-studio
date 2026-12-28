import { getGeminiClient, formatGeminiError, hasGeminiKey } from './geminiClient.ts';
import { saveMediaBuffer } from '../storage.ts';
import type { GeneratedAssetRecord } from '../pricing.ts';

export interface ImageJobInput {
  prompt: string;
  model: string;
  aspectRatio: string;
  quality: string;
  style?: string;
  variations: number;
}

const VALID_IMAGE_RATIOS = new Set(['1:1', '16:9', '9:16', '4:5', '4:3', '3:4', '2:3', '3:2']);

export async function generateWithGoogleImage(
  input: ImageJobInput,
): Promise<GeneratedAssetRecord[]> {
  if (!hasGeminiKey()) {
    throw new Error(
      'GEMINI_API_KEY is missing. Configure your Gemini API key in Settings > Secrets to generate images.',
    );
  }

  const ai = getGeminiClient();
  const model =
    input.model === 'gemini-nano-banana-3'
      ? 'gemini-nano-banana-3'
      : 'gemini-3.1-flash-lite-image';
  const aspectRatio = VALID_IMAGE_RATIOS.has(input.aspectRatio)
    ? input.aspectRatio
    : '1:1';
  const variations = Math.max(1, Math.min(4, Math.round(input.variations || 1)));
  const imageSize =
    model === 'gemini-nano-banana-3' && ['1K', '2K', '4K'].includes(input.quality)
      ? (input.quality as '1K' | '2K' | '4K')
      : undefined;

  const finalPrompt = input.style && input.style !== 'none'
    ? `${input.prompt.trim()}. Visual style: ${input.style}.`
    : input.prompt.trim();

  const assets: GeneratedAssetRecord[] = [];

  try {
    const tasks = Array.from({ length: variations }, async (_, idx) => {
      const responseFormat: {
        type: 'image';
        aspect_ratio: string;
        image_size?: '1K' | '2K' | '4K';
      } = {
        type: 'image',
        aspect_ratio: aspectRatio,
      };
      if (imageSize) {
        responseFormat.image_size = imageSize;
      }

      const interaction = await ai.interactions.create({
        model,
        input: finalPrompt,
        response_format: responseFormat,
        store: false,
      });

      const img = interaction.output_image;
      if (!img?.data) {
        throw new Error(`Image variation ${idx + 1} returned no output data.`);
      }

      const mimeType = img.mime_type || 'image/png';
      const ext = mimeType.includes('jpeg')
        ? 'jpg'
        : mimeType.includes('webp')
          ? 'webp'
          : 'png';
      const buffer = Buffer.from(img.data, 'base64');
      const filename = saveMediaBuffer('outputs', buffer, ext, 'smk_img');

      return {
        filename,
        mimeType,
        kind: 'image' as const,
        label: `Variation ${idx + 1} · ${aspectRatio}${imageSize ? ` · ${imageSize}` : ''}`,
      };
    });

    const settled = await Promise.all(tasks);
    assets.push(...settled);
    return assets;
  } catch (err) {
    throw new Error(formatGeminiError(err), { cause: err });
  }
}
