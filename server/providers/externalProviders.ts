import type { VideoJobInput, VideoProviderResult } from './googleVeoAdapter.ts';
import { saveMediaBuffer } from '../storage.ts';

export type ProviderStatusMap = Record<
  string,
  { configured: boolean; envKeyName: string; providerLabel: string }
>;

export function isEnvKeyConfigured(envKeyName: string): boolean {
  const val = process.env[envKeyName];
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('MY_')) return false;
  return true;
}

export function getProviderAvailability(providerId: string): {
  configured: boolean;
  envKeyName: string;
  providerLabel: string;
} {
  switch (providerId) {
    case 'google_veo':
      return {
        configured: isEnvKeyConfigured('GEMINI_API_KEY'),
        envKeyName: 'GEMINI_API_KEY',
        providerLabel: 'Google Veo / Omni Flash',
      };
    case 'google_image':
      return {
        configured: isEnvKeyConfigured('GEMINI_API_KEY'),
        envKeyName: 'GEMINI_API_KEY',
        providerLabel: 'Google Studio Image',
      };
    case 'runway':
      return {
        configured: isEnvKeyConfigured('RUNWAY_API_KEY'),
        envKeyName: 'RUNWAY_API_KEY',
        providerLabel: 'Runway',
      };
    case 'luma':
      return {
        configured: isEnvKeyConfigured('LUMA_API_KEY'),
        envKeyName: 'LUMA_API_KEY',
        providerLabel: 'Luma AI',
      };
    case 'kling':
      return {
        configured: isEnvKeyConfigured('KLING_API_KEY'),
        envKeyName: 'KLING_API_KEY',
        providerLabel: 'Kling AI',
      };
    default:
      return { configured: false, envKeyName: 'UNKNOWN', providerLabel: providerId };
  }
}

export async function submitRunwayJob(input: VideoJobInput): Promise<VideoProviderResult> {
  const apiKey = process.env['RUNWAY_API_KEY'];
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      'Runway is not configured on the server. Add RUNWAY_API_KEY in server environment secrets or choose Google Veo / Omni Flash.',
    );
  }

  const ratioMap: Record<string, string> = {
    '16:9': '1280:720',
    '9:16': '720:1280',
    '1:1': '960:960',
  };
  const endpoint = input.sourceImageBase64
    ? 'https://api.dev.runwayml.com/v1/image_to_video'
    : 'https://api.dev.runwayml.com/v1/text_to_video';

  const body: Record<string, unknown> = {
    model: input.model || 'gen4_turbo',
    promptText: input.prompt,
    ratio: ratioMap[input.aspectRatio] ?? '1280:720',
    duration: Math.min(10, Math.max(5, input.durationSec || 5)),
  };

  if (input.sourceImageBase64 && input.sourceImageMime) {
    body['promptImage'] = `data:${input.sourceImageMime};base64,${input.sourceImageBase64}`;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'X-Runway-Version': '2024-11-06',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Runway API error (HTTP ${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as { id?: string };
  if (!data.id) {
    throw new Error('Runway API did not return a valid task ID.');
  }

  return { status: 'processing', externalJobId: data.id, assets: [] };
}

export async function pollRunwayJob(
  externalJobId: string,
): Promise<{ status: 'processing' | 'completed' | 'failed'; error?: string; assets?: VideoProviderResult['assets'] }> {
  const apiKey = process.env['RUNWAY_API_KEY'];
  if (!apiKey) {
    return { status: 'failed', error: 'RUNWAY_API_KEY is not configured.' };
  }
  const res = await fetch(`https://api.dev.runwayml.com/v1/tasks/${encodeURIComponent(externalJobId)}`, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'X-Runway-Version': '2024-11-06',
    },
  });
  if (!res.ok) {
    return { status: 'failed', error: `Runway status check failed (HTTP ${res.status}).` };
  }
  const data = (await res.json()) as { status?: string; output?: string[]; failure?: string };
  if (data.status === 'SUCCEEDED' && data.output?.[0]) {
    const videoUrl = data.output[0];
    const parsed = new URL(videoUrl);
    if (parsed.protocol !== 'https:') {
      return { status: 'failed', error: 'Invalid Runway media URL protocol.' };
    }
    const vidRes = await fetch(parsed);
    if (!vidRes.ok) {
      return { status: 'failed', error: 'Could not retrieve finished Runway video.' };
    }
    const buffer = Buffer.from(await vidRes.arrayBuffer());
    const filename = saveMediaBuffer('outputs', buffer, 'mp4', 'smk_runway');
    return {
      status: 'completed',
      assets: [{ filename, mimeType: 'video/mp4', kind: 'video', label: 'Runway MP4' }],
    };
  }
  if (data.status === 'FAILED' || data.status === 'CANCELLED') {
    return { status: 'failed', error: data.failure || 'Runway generation failed.' };
  }
  return { status: 'processing' };
}

export async function submitLumaJob(input: VideoJobInput): Promise<VideoProviderResult> {
  const apiKey = process.env['LUMA_API_KEY'];
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      'Luma AI is not configured on the server. Add LUMA_API_KEY in server environment secrets or choose Google Veo / Omni Flash.',
    );
  }

  const body: Record<string, unknown> = {
    prompt: input.prompt,
    model: input.model || 'ray-2',
    aspect_ratio: input.aspectRatio || '16:9',
    resolution: input.resolution === '1080p' ? '1080p' : '720p',
    duration: input.durationSec >= 9 ? '9s' : '5s',
  };

  if (input.sourceImageBase64 && input.sourceImageMime) {
    body['keyframes'] = {
      frame0: {
        type: 'image',
        url: `data:${input.sourceImageMime};base64,${input.sourceImageBase64}`,
      },
    };
  }

  const res = await fetch('https://api.lumalabs.ai/dream-machine/v1/generations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Luma AI API error (HTTP ${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as { id?: string };
  if (!data.id) {
    throw new Error('Luma AI did not return a generation ID.');
  }

  return { status: 'processing', externalJobId: data.id, assets: [] };
}

export async function pollLumaJob(
  externalJobId: string,
): Promise<{ status: 'processing' | 'completed' | 'failed'; error?: string; assets?: VideoProviderResult['assets'] }> {
  const apiKey = process.env['LUMA_API_KEY'];
  if (!apiKey) {
    return { status: 'failed', error: 'LUMA_API_KEY is not configured.' };
  }
  const res = await fetch(
    `https://api.lumalabs.ai/dream-machine/v1/generations/${encodeURIComponent(externalJobId)}`,
    { headers: { Authorization: `Bearer ${apiKey}` } },
  );
  if (!res.ok) {
    return { status: 'failed', error: `Luma status check failed (HTTP ${res.status}).` };
  }
  const data = (await res.json()) as {
    state?: string;
    failure_reason?: string;
    assets?: { video?: string };
  };
  if (data.state === 'completed' && data.assets?.video) {
    const parsed = new URL(data.assets.video);
    if (parsed.protocol !== 'https:') {
      return { status: 'failed', error: 'Invalid Luma video URL protocol.' };
    }
    const vidRes = await fetch(parsed);
    if (!vidRes.ok) {
      return { status: 'failed', error: 'Could not retrieve finished Luma video.' };
    }
    const buffer = Buffer.from(await vidRes.arrayBuffer());
    const filename = saveMediaBuffer('outputs', buffer, 'mp4', 'smk_luma');
    return {
      status: 'completed',
      assets: [{ filename, mimeType: 'video/mp4', kind: 'video', label: 'Luma MP4' }],
    };
  }
  if (data.state === 'failed') {
    return { status: 'failed', error: data.failure_reason || 'Luma AI generation failed.' };
  }
  return { status: 'processing' };
}

export async function submitKlingJob(input: VideoJobInput): Promise<VideoProviderResult> {
  const apiKey = process.env['KLING_API_KEY'];
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      'Kling AI is not configured on the server. Add KLING_API_KEY in server environment secrets or choose Google Veo / Omni Flash.',
    );
  }

  const endpoint = input.sourceImageBase64
    ? 'https://api.klingai.com/v1/videos/image2video'
    : 'https://api.klingai.com/v1/videos/text2video';

  const body: Record<string, unknown> = {
    model_name: input.model || 'kling-v2-master',
    prompt: input.prompt,
    duration: input.durationSec >= 10 ? '10' : '5',
    aspect_ratio: input.aspectRatio || '16:9',
  };
  if (input.sourceImageBase64) {
    body['image'] = input.sourceImageBase64;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Kling AI API error (HTTP ${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as { data?: { task_id?: string } };
  const taskId = data.data?.task_id;
  if (!taskId) {
    throw new Error('Kling AI did not return a valid task ID.');
  }
  return { status: 'processing', externalJobId: taskId, assets: [] };
}

export async function pollKlingJob(
  externalJobId: string,
): Promise<{ status: 'processing' | 'completed' | 'failed'; error?: string; assets?: VideoProviderResult['assets'] }> {
  const apiKey = process.env['KLING_API_KEY'];
  if (!apiKey) {
    return { status: 'failed', error: 'KLING_API_KEY is not configured.' };
  }
  const res = await fetch(
    `https://api.klingai.com/v1/videos/text2video/${encodeURIComponent(externalJobId)}`,
    { headers: { Authorization: `Bearer ${apiKey}` } },
  );
  if (!res.ok) {
    return { status: 'failed', error: `Kling status check failed (HTTP ${res.status}).` };
  }
  const data = (await res.json()) as {
    data?: {
      task_status?: string;
      task_status_msg?: string;
      task_result?: { videos?: Array<{ url?: string }> };
    };
  };
  const task = data.data;
  if (task?.task_status === 'succeed' && task.task_result?.videos?.[0]?.url) {
    const parsed = new URL(task.task_result.videos[0].url);
    if (parsed.protocol !== 'https:') {
      return { status: 'failed', error: 'Invalid Kling video URL protocol.' };
    }
    const vidRes = await fetch(parsed);
    if (!vidRes.ok) {
      return { status: 'failed', error: 'Could not retrieve finished Kling video.' };
    }
    const buffer = Buffer.from(await vidRes.arrayBuffer());
    const filename = saveMediaBuffer('outputs', buffer, 'mp4', 'smk_kling');
    return {
      status: 'completed',
      assets: [{ filename, mimeType: 'video/mp4', kind: 'video', label: 'Kling MP4' }],
    };
  }
  if (task?.task_status === 'failed') {
    return { status: 'failed', error: task.task_status_msg || 'Kling AI generation failed.' };
  }
  return { status: 'processing' };
}
