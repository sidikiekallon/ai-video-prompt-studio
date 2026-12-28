import { GoogleGenAI } from '@google/genai';

let _defaultAi: GoogleGenAI | null = null;
let _mediaBetaAi: GoogleGenAI | null = null;

export function hasGeminiKey(): boolean {
  const key = process.env['GEMINI_API_KEY'];
  return Boolean(key && key.trim() && key !== 'MY_GEMINI_API_KEY');
}

export function getGeminiClient(): GoogleGenAI {
  if (!hasGeminiKey()) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.',
    );
  }
  if (!_defaultAi) {
    _defaultAi = new GoogleGenAI({
      apiKey: process.env['GEMINI_API_KEY'],
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return _defaultAi;
}

export function getMediaBetaClient(): GoogleGenAI {
  if (!hasGeminiKey()) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.',
    );
  }
  if (!_mediaBetaAi) {
    _mediaBetaAi = new GoogleGenAI({
      apiKey: process.env['GEMINI_API_KEY'],
      apiVersion: 'v1beta',
      httpOptions: {
        timeout: 300_000,
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return _mediaBetaAi;
}

export function formatGeminiError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('PERMISSION_DENIED') || message.includes('403') || message.includes('API_KEY_INVALID')) {
    return 'API key authentication failed. Please check your key in Settings > Secrets.';
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return 'The AI assistant reached a temporary rate limit. Please wait a moment and try again.';
  }
  if (message.includes('PROHIBITED_CONTENT') || message.includes('SAFETY')) {
    return 'This prompt or image triggered content safety filters. Please adjust your description and try again.';
  }
  if (message.includes('NOT_FOUND') || message.includes('404')) {
    return 'The requested AI model endpoint is currently unavailable.';
  }
  return message.length > 280 ? `${message.slice(0, 280)}...` : message;
}
