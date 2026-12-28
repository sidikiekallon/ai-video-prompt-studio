import { getGeminiClient, formatGeminiError } from './geminiClient.ts';

export const PROMPT_STYLES: Record<string, { label: string; guidance: string }> = {
  cinematic: {
    label: 'Cinematic Film',
    guidance:
      'Describe camera framing (wide, medium-wide, tracking, anamorphic lens), natural/motivated lighting, atmospheric depth, shallow depth of field, subtle film grain, emotional tone, and smooth realistic subject motion.',
  },
  realistic: {
    label: 'Realistic Photography',
    guidance:
      'Focus on authentic real-world lighting, natural textures, true-to-life skin and fabric detail, candid camera placement, Leica/35mm optical characteristics, and grounded physics.',
  },
  documentary: {
    label: 'Documentary',
    guidance:
      'Emphasize handheld observational camera style, natural available daylight, unscripted authentic expressions, environmental storytelling, and intimate depth.',
  },
  music_video: {
    label: 'Music Video',
    guidance:
      'Use rhythmic camera movement, expressive lighting contrasts, dynamic color palette, stylish choreography or attitude, slow-motion accents, and bold editorial framing.',
  },
  romantic: {
    label: 'Romantic Storytelling',
    guidance:
      'Use warm intimate lighting, gentle dolly or gliding movement, subtle lens bloom, tender micro-expressions, soft foreground bokeh, and poetic pacing.',
  },
  action: {
    label: 'Action Scene',
    guidance:
      'Craft kinetic tracking camera motion, crisp motion cues, environmental debris/sparks/wind, dramatic contrast lighting, and escalating physical intensity.',
  },
  comedy: {
    label: 'Comedy',
    guidance:
      'Highlight clear timing, bright legible lighting, expressive reactions, snappy camera framing or whip-pans, and playful visual contrast.',
  },
  horror: {
    label: 'Horror & Suspense',
    guidance:
      'Build tension with negative space, low-key chiaroscuro lighting, slow creeping camera push-in, subtle atmospheric fog, eerie sound-implied movement, and restraint.',
  },
  advertisement: {
    label: 'Advertisement',
    guidance:
      'Stage sleek commercial lighting, macro texture highlights, hero subject framing, clean uncluttered backdrops, crisp reflections, and aspirational polish.',
  },
  social_media: {
    label: 'Social Media Reel',
    guidance:
      'Open with an immediate visual hook, punchy subject framing suited to vertical screens, energetic camera transition cues, vibrant natural color, and crisp clarity.',
  },
};

export async function enhancePromptWithAI(
  rawPrompt: string,
  styleKey: string,
  modality: 'video' | 'image' = 'video',
): Promise<string> {
  const style = PROMPT_STYLES[styleKey] ?? PROMPT_STYLES['cinematic'];
  const ai = getGeminiClient();

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `You are a veteran film director and cinematographer writing production-ready prompts for AI ${modality} generation. Rewrite the user's simple idea into ONE rich, vivid, concrete paragraph (55 to 95 words). Follow this style direction: ${style.guidance}. Output ONLY the enhanced prompt text with no quotes, no preamble, no bullet points, and no markdown.`,
      input: `Expand this ${modality} prompt in "${style.label}" style: ${rawPrompt.trim()}`,
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new Error('The AI prompt assistant returned an empty response.');
    }
    return text;
  } catch (err) {
    throw new Error(formatGeminiError(err), { cause: err });
  }
}

export interface StoryboardResult {
  title: string;
  logline: string;
  lighting: string;
  soundDesign: string;
  shots: Array<{
    shotNumber: number;
    durationSec: number;
    framing: string;
    cameraMove: string;
    action: string;
    prompt: string;
  }>;
}

export async function generateStoryboardWithAI(params: {
  prompt: string;
  durationSec: number;
  aspectRatio: string;
  style?: string;
  imageBase64?: string;
  imageMime?: string;
}): Promise<StoryboardResult> {
  const ai = getGeminiClient();
  const styleLabel =
    PROMPT_STYLES[params.style ?? 'cinematic']?.label ?? 'Cinematic Film';
  const shotCount = params.durationSec >= 15 ? 4 : params.durationSec >= 10 ? 3 : 2;

  const textInstruction = `Create a concise, production-ready ${shotCount}-shot video storyboard and camera direction plan for a ${params.durationSec}s (${params.aspectRatio}) sequence in "${styleLabel}" style. Concept: ${params.prompt.trim()}`;

  const input =
    params.imageBase64 && params.imageMime
      ? [
          {
            type: 'image' as const,
            mime_type: params.imageMime,
            data: params.imageBase64,
          },
          {
            type: 'text' as const,
            text: `${textInstruction} Analyze the attached reference frame carefully and preserve the subject's identity, wardrobe, and environment across every shot.`,
          },
        ]
      : textInstruction;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a film director creating concise, practical shot lists and ready-to-paste video prompts. Return valid JSON matching the requested schema.',
      input,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            logline: { type: 'string' },
            lighting: { type: 'string' },
            soundDesign: { type: 'string' },
            shots: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  shotNumber: { type: 'integer' },
                  durationSec: { type: 'integer' },
                  framing: { type: 'string' },
                  cameraMove: { type: 'string' },
                  action: { type: 'string' },
                  prompt: { type: 'string' },
                },
                required: [
                  'shotNumber',
                  'durationSec',
                  'framing',
                  'cameraMove',
                  'action',
                  'prompt',
                ],
              },
            },
          },
          required: ['title', 'logline', 'lighting', 'soundDesign', 'shots'],
        },
      },
      store: false,
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      throw new Error('The AI director returned an empty storyboard.');
    }
    return JSON.parse(raw) as StoryboardResult;
  } catch (err) {
    throw new Error(formatGeminiError(err), { cause: err });
  }
}

export type VideoBackdrop =
  | 'city_night'
  | 'ocean'
  | 'mountains'
  | 'forest'
  | 'desert'
  | 'space'
  | 'studio'
  | 'abstract';

export type VideoAtmosphere =
  | 'rain'
  | 'snow'
  | 'embers'
  | 'dust'
  | 'bokeh'
  | 'speedlines'
  | 'stars'
  | 'mist'
  | 'none';

export type VideoCameraMove =
  | 'pan_left'
  | 'pan_right'
  | 'zoom_in'
  | 'zoom_out'
  | 'tilt_up'
  | 'tilt_down'
  | 'dolly'
  | 'static';

export type VideoTransition = 'crossfade' | 'dip_black' | 'cut';

export interface VideoScriptResult {
  title: string;
  logline: string;
  lighting: string;
  soundDesign: string;
  mood: 'nocturnal' | 'warm' | 'dramatic' | 'serene' | 'energetic' | 'suspense';
  backdrop: VideoBackdrop;
  atmosphere: VideoAtmosphere;
  palette: {
    bgTop: string;
    bgBottom: string;
    primary: string;
    accent: string;
    glow: string;
    text: string;
  };
  shots: Array<{
    shotNumber: number;
    durationSec: number;
    framing: string;
    cameraMove: VideoCameraMove;
    action: string;
    caption: string;
    prompt: string;
    transition: VideoTransition;
  }>;
}

const VALID_BACKDROPS: VideoBackdrop[] = [
  'city_night',
  'ocean',
  'mountains',
  'forest',
  'desert',
  'space',
  'studio',
  'abstract',
];
const VALID_ATMOSPHERES: VideoAtmosphere[] = [
  'rain',
  'snow',
  'embers',
  'dust',
  'bokeh',
  'speedlines',
  'stars',
  'mist',
  'none',
];
const VALID_MOVES: VideoCameraMove[] = [
  'pan_left',
  'pan_right',
  'zoom_in',
  'zoom_out',
  'tilt_up',
  'tilt_down',
  'dolly',
  'static',
];
const VALID_TRANSITIONS: VideoTransition[] = ['crossfade', 'dip_black', 'cut'];
const VALID_MOODS: VideoScriptResult['mood'][] = [
  'nocturnal',
  'warm',
  'dramatic',
  'serene',
  'energetic',
  'suspense',
];

function safeHex(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

export async function generateVideoScriptWithAI(params: {
  prompt: string;
  durationSec: number;
  aspectRatio: string;
  style?: string;
  imageBase64?: string;
  imageMime?: string;
}): Promise<VideoScriptResult> {
  const ai = getGeminiClient();
  const styleLabel =
    PROMPT_STYLES[params.style ?? 'cinematic']?.label ?? 'Cinematic Film';
  const targetDuration = Math.max(5, Math.min(30, Math.round(params.durationSec || 10)));
  const shotCount = targetDuration >= 25 ? 5 : targetDuration >= 15 ? 4 : targetDuration >= 10 ? 3 : 2;

  const textInstruction = `Design a cohesive ${shotCount}-shot animated cinema sequence script totaling exactly ${targetDuration} seconds (${params.aspectRatio}) in "${styleLabel}" style for: ${params.prompt.trim()}. Choose the closest visual backdrop, atmospheric particles, rich dark-cinema hex color palette (strong contrast so light text reads clearly), mood, smooth camera moves, short poetic subtitle captions (4-10 words each), transitions, and a copy-ready cinematic prompt per shot.`;

  const input =
    params.imageBase64 && params.imageMime
      ? [
          {
            type: 'image' as const,
            mime_type: params.imageMime,
            data: params.imageBase64,
          },
          {
            type: 'text' as const,
            text: `${textInstruction} Match the color palette, mood, atmosphere, and camera direction to the attached reference image.`,
          },
        ]
      : textInstruction;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are an award-winning film director and motion designer outputting structured JSON for a real-time cinematic video compositor. Pick hex colors (#RRGGBB) with rich cinema depth and clear readability.',
      input,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            logline: { type: 'string' },
            lighting: { type: 'string' },
            soundDesign: { type: 'string' },
            mood: {
              type: 'string',
              enum: VALID_MOODS,
            },
            backdrop: {
              type: 'string',
              enum: VALID_BACKDROPS,
            },
            atmosphere: {
              type: 'string',
              enum: VALID_ATMOSPHERES,
            },
            palette: {
              type: 'object',
              properties: {
                bgTop: { type: 'string' },
                bgBottom: { type: 'string' },
                primary: { type: 'string' },
                accent: { type: 'string' },
                glow: { type: 'string' },
                text: { type: 'string' },
              },
              required: ['bgTop', 'bgBottom', 'primary', 'accent', 'glow', 'text'],
            },
            shots: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  shotNumber: { type: 'integer' },
                  durationSec: { type: 'number' },
                  framing: { type: 'string' },
                  cameraMove: { type: 'string', enum: VALID_MOVES },
                  action: { type: 'string' },
                  caption: { type: 'string' },
                  prompt: { type: 'string' },
                  transition: { type: 'string', enum: VALID_TRANSITIONS },
                },
                required: [
                  'shotNumber',
                  'durationSec',
                  'framing',
                  'cameraMove',
                  'action',
                  'caption',
                  'prompt',
                  'transition',
                ],
              },
            },
          },
          required: [
            'title',
            'logline',
            'lighting',
            'soundDesign',
            'mood',
            'backdrop',
            'atmosphere',
            'palette',
            'shots',
          ],
        },
      },
      store: false,
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      throw new Error('The AI video director returned an empty script.');
    }

    const parsed = JSON.parse(raw) as Partial<VideoScriptResult>;
    const rawShots = Array.isArray(parsed.shots) && parsed.shots.length > 0 ? parsed.shots : [];
    const perShotDefault = targetDuration / Math.max(1, rawShots.length || shotCount);
    const totalRaw = rawShots.reduce(
      (sum, s) => sum + (Number.isFinite(Number(s?.durationSec)) && Number(s?.durationSec) > 0 ? Number(s.durationSec) : perShotDefault),
      0,
    );

    const normalizedShots = rawShots.map((s, idx) => {
      const rawDur =
        Number.isFinite(Number(s?.durationSec)) && Number(s?.durationSec) > 0
          ? Number(s.durationSec)
          : perShotDefault;
      const scaled = totalRaw > 0 ? (rawDur / totalRaw) * targetDuration : perShotDefault;
      return {
        shotNumber: idx + 1,
        durationSec: Math.max(1.5, Number(scaled.toFixed(2))),
        framing: String(s?.framing || 'Wide Shot'),
        cameraMove: VALID_MOVES.includes(s?.cameraMove as VideoCameraMove)
          ? (s.cameraMove as VideoCameraMove)
          : idx % 2 === 0
            ? 'zoom_in'
            : 'pan_right',
        action: String(s?.action || params.prompt.trim()),
        caption: String(s?.caption || '').slice(0, 110),
        prompt: String(s?.prompt || params.prompt.trim()),
        transition: VALID_TRANSITIONS.includes(s?.transition as VideoTransition)
          ? (s.transition as VideoTransition)
          : 'crossfade',
      };
    });

    // Ensure exact total duration matches requested target
    if (normalizedShots.length > 0) {
      const sumExceptLast = normalizedShots
        .slice(0, -1)
        .reduce((acc, sh) => acc + sh.durationSec, 0);
      normalizedShots[normalizedShots.length - 1].durationSec = Math.max(
        1.5,
        Number((targetDuration - sumExceptLast).toFixed(2)),
      );
    } else {
      normalizedShots.push({
        shotNumber: 1,
        durationSec: targetDuration,
        framing: 'Medium Wide',
        cameraMove: 'dolly',
        action: params.prompt.trim(),
        caption: params.prompt.trim().slice(0, 80),
        prompt: params.prompt.trim(),
        transition: 'crossfade',
      });
    }

    return {
      title: String(parsed.title || 'Untitled Sequence').slice(0, 90),
      logline: String(parsed.logline || params.prompt.trim()),
      lighting: String(parsed.lighting || 'Motivated cinematic lighting'),
      soundDesign: String(parsed.soundDesign || 'Subtle ambient soundscape'),
      mood: VALID_MOODS.includes(parsed.mood as VideoScriptResult['mood'])
        ? (parsed.mood as VideoScriptResult['mood'])
        : 'nocturnal',
      backdrop: VALID_BACKDROPS.includes(parsed.backdrop as VideoBackdrop)
        ? (parsed.backdrop as VideoBackdrop)
        : 'city_night',
      atmosphere: VALID_ATMOSPHERES.includes(parsed.atmosphere as VideoAtmosphere)
        ? (parsed.atmosphere as VideoAtmosphere)
        : 'bokeh',
      palette: {
        bgTop: safeHex(parsed.palette?.bgTop, '#090D1F'),
        bgBottom: safeHex(parsed.palette?.bgBottom, '#121831'),
        primary: safeHex(parsed.palette?.primary, '#4F46E5'),
        accent: safeHex(parsed.palette?.accent, '#38BDF8'),
        glow: safeHex(parsed.palette?.glow, '#818CF8'),
        text: safeHex(parsed.palette?.text, '#F8FAFC'),
      },
      shots: normalizedShots,
    };
  } catch (err) {
    throw new Error(formatGeminiError(err), { cause: err });
  }
}
