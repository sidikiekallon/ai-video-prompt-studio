export const STUDIO_MEDIA = {
  heroReel: '/src/assets/images/studio_hero_reel_1798454988880.jpg',
  portrait: '/src/assets/images/preset_cinematic_portrait_1798454988084.jpg',
  oceanAerial: '/src/assets/images/preset_ocean_aerial_1798454989048.jpg',
  luxuryProduct: '/src/assets/images/preset_product_luxury_1798454989076.jpg',
  urbanDancer: '/src/assets/images/preset_urban_dancer_1798454989103.jpg',
} as const;

export const ANIMATION_PRESETS = [
  {
    id: 'Natural facial movement',
    label: 'Natural facial movement',
    hint: 'Subtle breathing, blinking, gentle eye contact, and natural head tilt.',
  },
  {
    id: 'Walking and running',
    label: 'Walking and running',
    hint: 'Smooth stride motion with realistic fabric sway and ground contact.',
  },
  {
    id: 'Dancing',
    label: 'Dancing',
    hint: 'Fluid choreographed body rhythm with expressive arm and garment movement.',
  },
  {
    id: 'Talking',
    label: 'Talking',
    hint: 'Natural lip movement, expressive eyebrows, and conversational gestures.',
  },
  {
    id: 'Camera zoom',
    label: 'Camera zoom',
    hint: 'Smooth optical push-in toward the subject with crisp depth separation.',
  },
  {
    id: 'Camera tracking',
    label: 'Camera tracking',
    hint: 'Steady lateral gimbal tracking shot revealing surrounding environment.',
  },
  {
    id: 'Cinematic camera movement',
    label: 'Cinematic camera movement',
    hint: 'Sweeping dolly arc with shallow depth of field and dramatic parallax.',
  },
  {
    id: 'Background animation',
    label: 'Background animation',
    hint: 'Moving clouds, drifting mist, flickering lights, and subtle ambient traffic.',
  },
  {
    id: 'Environmental movement',
    label: 'Environmental movement',
    hint: 'Wind moving through hair and clothing, falling rain, or shimmering water.',
  },
  {
    id: 'Emotional expressions',
    label: 'Emotional expressions',
    hint: 'Gradual shift from quiet contemplation to warmth, awe, or resolve.',
  },
];

export const IMAGE_STYLES = [
  { id: 'none', label: 'Natural (Default)' },
  { id: 'Cinematic 35mm film still', label: 'Cinematic Film' },
  { id: 'Photorealistic editorial photography', label: 'Editorial Photo' },
  { id: 'Commercial luxury studio photography', label: 'Commercial Product' },
  { id: 'Architectural photography at twilight', label: 'Architectural' },
  { id: 'High-contrast monochrome film photography', label: 'Monochrome' },
  { id: 'Concept art matte painting', label: 'Concept Art' },
  { id: '3D studio render with soft global illumination', label: '3D Render' },
  { id: 'Documentary street photography', label: 'Documentary' },
];

export const SHOWCASE_TEMPLATES = [
  {
    id: 'rain-city',
    title: 'Nocturnal Rain Tracking',
    category: 'Text to Video',
    aspect: '16:9',
    duration: '10s',
    image: STUDIO_MEDIA.heroReel,
    prompt:
      'A cinematic medium-wide tracking shot of a lone traveler walking slowly down a rain-soaked modern city avenue at night. Indigo and soft violet reflections shimmer across wet asphalt, atmospheric mist, shallow depth of field, 35mm anamorphic film grain.',
  },
  {
    id: 'director-stage',
    title: 'Soundstage Rim Portrait',
    category: 'Image to Video',
    aspect: '3:4',
    duration: '5s',
    image: STUDIO_MEDIA.portrait,
    prompt:
      'Slow cinematic push-in toward a poised woman standing inside a cavernous dark soundstage. Soft cool cobalt rim light illuminates her coat and hair while faint atmospheric haze drifts slowly across the background.',
  },
  {
    id: 'basalt-coast',
    title: 'Atlantic Basalt Aerial',
    category: 'Text to Video',
    aspect: '16:9',
    duration: '10s',
    image: STUDIO_MEDIA.oceanAerial,
    prompt:
      'Sweeping aerial drone flight along towering volcanic basalt sea cliffs at blue hour twilight. Deep slate-blue ocean swells crash against rock sending fine white spray upward under moody overcast skies.',
  },
  {
    id: 'obsidian-watch',
    title: 'Obsidian Macro Commercial',
    category: 'AI Image',
    aspect: '1:1',
    duration: 'Still',
    image: STUDIO_MEDIA.luxuryProduct,
    prompt:
      'Luxury macro commercial shot of a matte black titanium chronograph watch resting on wet dark slate, razor-thin cool blue and silver rim lighting, delicate water droplets, dark charcoal studio backdrop.',
  },
];

export function estimateVideoCredits(_params: {
  durationSec: number;
  resolution: string;
  variations: number;
  costMultiplierPct?: number;
}): number {
  return 0;
}

export function estimateImageCredits(_params: {
  quality: string;
  variations: number;
  model: string;
  costMultiplierPct?: number;
}): number {
  return 0;
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTypeLabel(type: string): string {
  if (type === 'text_to_video') return 'Text to Video';
  if (type === 'image_to_video') return 'Image to Video';
  if (type === 'text_to_image') return 'AI Image';
  return type;
}
