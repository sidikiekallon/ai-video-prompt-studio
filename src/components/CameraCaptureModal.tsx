import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Grid3x3,
  Loader2,
  RotateCcw,
  SwitchCamera,
  Upload,
  X,
} from 'lucide-react';

interface CameraCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCapture: (file: File) => void;
  title?: string;
}

export function CameraCaptureModal({
  open,
  onClose,
  onCapture,
  title = 'Take a Photo',
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraRef = useRef<HTMLInputElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [starting, setStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [showGrid, setShowGrid] = useState(true);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const clearPreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setCapturedFile(null);
    setCapturedUrl(null);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setStarting(true);
      setCameraError('');

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStarting(false);
        setCameraError(
          'Live camera preview is not supported in this browser. Use the button below to open your device camera.',
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        setCameraError(
          'Could not access the camera. Allow camera permission in your browser, or use the button below to open your phone camera.',
        );
      } finally {
        setStarting(false);
      }
    },
    [stopStream],
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      clearPreview();
      setCameraError('');
      return;
    }
    if (!capturedUrl) {
      void startCamera(facingMode);
    }
    return () => {
      stopStream();
    };
  }, [open, facingMode, capturedUrl, startCamera, stopStream, clearPreview]);

  useEffect(() => {
    return () => {
      stopStream();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, [stopStream]);

  function handleSnap() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError('Camera frame is not ready yet. Please wait a moment and try again.');
      return;
    }
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    ctx.restore();

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCameraError('Could not capture photo. Please try again.');
          return;
        }
        const file = new File([blob], `camera-photo-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        const url = URL.createObjectURL(blob);
        previewUrlRef.current = url;
        stopStream();
        setCapturedFile(file);
        setCapturedUrl(url);
      },
      'image/jpeg',
      0.92,
    );
  }

  function handleRetake() {
    clearPreview();
    setCameraError('');
  }

  function handleUsePhoto() {
    if (!capturedFile) return;
    const file = capturedFile;
    stopStream();
    clearPreview();
    onCapture(file);
    onClose();
  }

  function handleNativePicked(file: File | undefined) {
    if (!file) return;
    stopStream();
    clearPreview();
    onCapture(file);
    onClose();
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-[#232736] bg-[#0B0D12] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[#1E212B] bg-[#0E1016] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center">
              <Camera className="h-4 w-4 text-indigo-300" />
            </div>
            <div>
              <h2 className="font-display text-sm sm:text-base font-semibold text-white">
                {title}
              </h2>
              <p className="text-[11px] text-slate-400">
                Capture a photo directly for your video or motion project
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera"
            className="h-8 w-8 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative aspect-[4/3] sm:aspect-video bg-black flex items-center justify-center overflow-hidden">
          {capturedUrl ? (
            <img
              src={capturedUrl}
              alt="Captured preview"
              className="h-full w-full object-contain bg-black"
            />
          ) : cameraError ? (
            <div className="px-6 text-center max-w-md space-y-3">
              <AlertCircle className="h-8 w-8 text-amber-400 mx-auto" />
              <p className="text-sm text-slate-200 leading-relaxed">{cameraError}</p>
              <button
                type="button"
                onClick={() => nativeCameraRef.current?.click()}
                className="accent-btn h-10 px-5 rounded-xl text-xs font-medium text-white inline-flex items-center gap-2 cursor-pointer"
              >
                <Camera className="h-4 w-4" />
                <span>Open Device Camera</span>
              </button>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover ${
                  facingMode === 'user' ? 'scale-x-[-1]' : ''
                }`}
              />
              {showGrid && !starting && (
                <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                  <div className="border-r border-b border-white/15" />
                  <div className="border-r border-b border-white/15" />
                  <div className="border-b border-white/15" />
                  <div className="border-r border-b border-white/15" />
                  <div className="border-r border-b border-white/15" />
                  <div className="border-b border-white/15" />
                  <div className="border-r border-white/15" />
                  <div className="border-r border-white/15" />
                  <div />
                </div>
              )}
              {starting && (
                <div className="absolute inset-0 bg-black/60 flex items-center justify-center gap-2 text-xs text-slate-200">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Starting camera…</span>
                </div>
              )}
            </>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </div>

        <div className="px-5 py-4 border-t border-[#1E212B] bg-[#0E1016] flex flex-wrap items-center justify-between gap-3">
          {capturedUrl ? (
            <>
              <button
                type="button"
                onClick={handleRetake}
                className="h-10 px-4 rounded-xl border border-[#2A2F42] text-xs font-medium text-slate-200 hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Retake</span>
              </button>
              <button
                type="button"
                onClick={handleUsePhoto}
                className="accent-btn h-10 px-5 rounded-xl text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="h-4 w-4" />
                <span>Use This Photo</span>
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setFacingMode((prev) =>
                      prev === 'environment' ? 'user' : 'environment',
                    )
                  }
                  className="h-9 px-3 rounded-lg border border-[#2A2F42] text-xs text-slate-200 hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer"
                  title="Switch camera"
                >
                  <SwitchCamera className="h-4 w-4" />
                  <span className="hidden sm:inline">Flip</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowGrid((prev) => !prev)}
                  className={`h-9 px-3 rounded-lg border text-xs inline-flex items-center gap-1.5 cursor-pointer ${
                    showGrid
                      ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-200'
                      : 'border-[#2A2F42] text-slate-300 hover:bg-white/5'
                  }`}
                  title="Toggle framing grid"
                >
                  <Grid3x3 className="h-4 w-4" />
                  <span className="hidden sm:inline">Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => nativeCameraRef.current?.click()}
                  className="h-9 px-3 rounded-lg border border-[#2A2F42] text-xs text-slate-300 hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer"
                  title="Use phone camera app"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Phone App</span>
                </button>
              </div>

              <button
                type="button"
                disabled={starting || Boolean(cameraError)}
                onClick={handleSnap}
                className="accent-btn h-10 px-5 rounded-xl text-xs font-medium text-white inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <Camera className="h-4 w-4" />
                <span>Capture Photo</span>
              </button>
            </>
          )}

          <input
            ref={nativeCameraRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="hidden"
            onChange={(e) => handleNativePicked(e.target.files?.[0])}
          />
        </div>
      </div>
    </div>
  );
}
