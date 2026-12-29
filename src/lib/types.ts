export type StudioView =
  | 'dashboard'
  | 'text_to_video'
  | 'image_to_video'
  | 'editor'
  | 'image_studio'
  | 'prompt_assistant'
  | 'gallery'
  | 'history'
  | 'billing'
  | 'admin'
  | 'chat'
  | 'settings';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  role: 'user' | 'admin' | string;
  planId: string;
  credits: number;
  totalCreditsUsed: number;
  isSuspended: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  audience: string;
  priceMonthlyUsd: number;
  creditsPerMonth: number;
  maxResolution: string;
  maxDurationSec: number;
  maxVariations: number;
  features: string[];
  stripePriceId: string | null;
  sortOrder: number;
}

export interface ProviderModelInfo {
  id: string;
  name: string;
  description: string;
  maxDurationSec?: number;
  resolutions?: string[];
  qualities?: string[];
  aspectRatios?: string[];
  supportsImageToVideo?: boolean;
}

export interface ProviderInfo {
  id: string;
  name: string;
  modality: 'video' | 'image';
  description: string;
  isEnabled: boolean;
  configured: boolean;
  envKeyName: string;
  costMultiplier: number;
  models: ProviderModelInfo[];
}

export interface CatalogData {
  plans: SubscriptionPlan[];
  providers: ProviderInfo[];
  stripeConfigured: boolean;
  promptStyles: Array<{ id: string; label: string }>;
}

export interface GeneratedAsset {
  filename: string;
  mimeType: string;
  kind: 'video' | 'image';
  label: string;
  url: string;
  downloadUrl: string;
}

export interface GenerationItem {
  id: number;
  userId: number;
  userEmail?: string;
  type: 'text_to_video' | 'image_to_video' | 'text_to_image';
  provider: string;
  model: string;
  prompt: string;
  enhancedPrompt: string | null;
  aspectRatio: string;
  durationSec: number | null;
  resolution: string;
  quality: string | null;
  style: string | null;
  animationPreset: string | null;
  variations: number;
  sourceImageUrl: string | null;
  assets: GeneratedAsset[];
  externalJobId: string | null;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  errorMessage: string | null;
  creditsCost: number;
  creditsRefunded: boolean;
  createdAt: string;
  completedAt: string | null;
}

export interface CreditTransaction {
  id: number;
  userId: number;
  generationId: number | null;
  amount: number;
  reason: string;
  balanceAfter: number;
  createdAt: string;
}

export interface PromptEnhancementRecord {
  id: number;
  originalPrompt: string;
  enhancedPrompt: string;
  stylePreset: string;
  createdAt: string;
}

export interface SupportTicket {
  id: number;
  userId: number;
  userEmail?: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  createdAt: string;
}

export interface SendToImageToVideoPayload {
  sourceGenerationId?: number;
  sourceAssetFilename?: string;
  previewUrl: string;
  promptHint?: string;
  sampleAssetPath?: string;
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

export interface VideoScriptShot {
  shotNumber: number;
  durationSec: number;
  framing: string;
  cameraMove: VideoCameraMove;
  action: string;
  caption: string;
  prompt: string;
  transition: VideoTransition;
}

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
  shots: VideoScriptShot[];
}

export interface OrangeMoneyConfig {
  isEnabled: boolean;
  phoneNumber: string;
  accountName: string;
  currency: string;
  exchangeNote: string;
  instructions: string;
  planPricesLocal: Record<string, string>;
  updatedAt?: string;
}

export interface OrangeMoneyPayment {
  id: number;
  userId: number;
  userEmail?: string;
  userDisplayName?: string;
  planId: string;
  planName?: string;
  amountUsd: number;
  amountLocal: string;
  creditsToGrant: number;
  senderPhone: string;
  transactionRef: string;
  userNote: string;
  adminNote: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedAt: string | null;
  createdAt: string;
}

export interface ChatMessage {
  id: number;
  clientUserId: number;
  senderUserId: number | null;
  senderRole: 'user' | 'admin';
  body: string;
  isReadByAdmin: boolean;
  isReadByUser: boolean;
  createdAt: string;
}

export interface ChatThreadSummary {
  userId: number;
  email: string;
  displayName: string;
  avatarUrl: string;
  planId: string;
  credits: number;
  online: boolean;
  unreadCount: number;
  lastMessage: ChatMessage | null;
  createdAt: string;
}
