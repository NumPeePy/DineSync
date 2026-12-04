import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { Camera, Download, Printer, QrCode, Smartphone, Upload, Wifi, X } from 'lucide-react';
import type { WifiSecurityType } from '../utils/wifiQr';

export const QrCodeGraphic: React.FC<{
  value: string;
  size?: number;
  downloadFilename?: string;
  title?: string;
  subtitle?: string;
  hideActions?: boolean;
}> = ({
  value,
  size = 180,
  downloadFilename = 'dinesync-qr.png',
  title,
  subtitle,
  hideActions = false,
}) => {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!value) {
      setDataUrl(null);
      return;
    }
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      color: {
        dark: '#141614',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) {
          setDataUrl(url);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'QR generation failed.');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  const handlePrint = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  return (
    <div className="flex flex-col items-center gap-2">
      {error ? (
        <div className="rounded-xl bg-coral-tint p-3 text-xs text-coral-accent">
          {error}
        </div>
      ) : dataUrl ? (
        <div className="qr-quiet-zone rounded-2xl border border-subtle-outline p-2.5 shadow-xs">
          <img
            src={dataUrl}
            alt={title || 'QR Code'}
            style={{ width: size, height: size }}
            className="block rounded-lg"
          />
          {title && (
            <p className="mt-1.5 text-center font-display text-xs font-bold text-[#222522]">
              {title}
            </p>
          )}
          {subtitle && <p className="text-center text-[10px] text-[#5c605c]">{subtitle}</p>}
        </div>
      ) : (
        <div
          style={{ width: size, height: size }}
          className="flex items-center justify-center rounded-2xl bg-surface-muted text-ink-muted"
        >
          <QrCode className="h-8 w-8 animate-pulse" />
        </div>
      )}

      {dataUrl && !hideActions && (
        <div className="no-print flex flex-wrap items-center justify-center gap-2">
          <a
            href={dataUrl}
            download={downloadFilename}
            className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-surface-border bg-surface-card px-3 py-1.5 text-xs font-semibold text-ink-primary hover:bg-surface-muted"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download PNG</span>
          </a>
          <button
            type="button"
            onClick={handlePrint}
            className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-surface-border bg-surface-card px-3 py-1.5 text-xs font-semibold text-ink-primary hover:bg-surface-muted"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print</span>
          </button>
        </div>
      )}
    </div>
  );
};

export const CombinedTabletopSign: React.FC<{
  restaurantName: string;
  branchName: string;
  tableCode: string;
  zone: string;
  seats: number;
  wifiSsid: string;
  wifiSecurity: WifiSecurityType;
  wifiPassword: string;
  wifiQrPayload: string;
  tableJoinUrl: string;
}> = ({
  restaurantName,
  branchName,
  tableCode,
  zone,
  seats,
  wifiSsid,
  wifiSecurity,
  wifiPassword,
  wifiQrPayload,
  tableJoinUrl,
}) => {
  const [compositeUrl, setCompositeUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function renderComposite() {
      try {
        const [wifiQrUrl, tableQrUrl] = await Promise.all([
          QRCode.toDataURL(wifiQrPayload, {
            width: 340,
            margin: 2,
            color: { dark: '#141614', light: '#FFFFFF' },
            errorCorrectionLevel: 'M',
          }),
          QRCode.toDataURL(tableJoinUrl, {
            width: 340,
            margin: 2,
            color: { dark: '#141614', light: '#FFFFFF' },
            errorCorrectionLevel: 'M',
          }),
        ]);

        const loadImg = (src: string) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = src;
          });

        const [img1, img2] = await Promise.all([loadImg(wifiQrUrl), loadImg(tableQrUrl)]);

        const canvas = document.createElement('canvas');
        canvas.width = 1040;
        canvas.height = 700;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Warm ivory card background for clean tabletop printing
        ctx.fillStyle = '#F7F5F0';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Charcoal header banner
        ctx.fillStyle = '#222522';
        ctx.fillRect(0, 0, canvas.width, 136);

        ctx.fillStyle = '#FF795E';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText('DINESYNC · TWO-STEP TABLE CHECK-IN', 48, 48);

        ctx.fillStyle = '#F7F5F0';
        ctx.font = 'bold 36px sans-serif';
        ctx.fillText(`${restaurantName} — Table ${tableCode}`, 48, 94);

        ctx.fillStyle = '#B8BCB6';
        ctx.font = '18px sans-serif';
        ctx.fillText(`${branchName} · ${zone} · ${seats} Seats`, 48, 120);

        // Two white cards side-by-side
        const drawPanel = (x: number, accent: string, stepLabel: string, heading: string) => {
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#D8D4CA';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(x, 168, 456, 460, 24);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = accent;
          ctx.font = 'bold 17px sans-serif';
          ctx.fillText(stepLabel, x + 28, 210);

          ctx.fillStyle = '#222522';
          ctx.font = 'bold 24px sans-serif';
          ctx.fillText(heading, x + 28, 244);
        };

        drawPanel(48, '#2E6B29', 'STEP 1 · CONNECT WI-FI FIRST', '1. Scan Guest Wi-Fi QR');
        ctx.drawImage(img1, 136, 268, 280, 280);
        ctx.fillStyle = '#222522';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText(`Network: ${wifiSsid}`, 76, 574);
        ctx.fillStyle = '#5C605C';
        ctx.font = '15px sans-serif';
        ctx.fillText(
          wifiSecurity === 'nopass'
            ? 'Open network (confirm join prompt in phone OS)'
            : `Security: ${wifiSecurity} · Password: ${wifiPassword}`,
          76,
          600
        );

        drawPanel(536, '#B83B22', 'STEP 2 · OPEN DINESYNC', `2. Scan Table ${tableCode} QR`);
        ctx.drawImage(img2, 624, 268, 280, 280);
        ctx.fillStyle = '#222522';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText(`Table ${tableCode} · Shared Menu & Arcade`, 564, 574);
        ctx.fillStyle = '#5C605C';
        ctx.font = '15px sans-serif';
        ctx.fillText('Scan with your camera after Wi-Fi connects', 564, 600);

        ctx.fillStyle = '#5C605C';
        ctx.font = '14px sans-serif';
        ctx.fillText(
          'Note: Your phone camera & OS confirm Wi-Fi access in Step 1; then scan Step 2 to open DineSync for your table.',
          48,
          666
        );

        if (active) {
          setCompositeUrl(canvas.toDataURL('image/png'));
        }
      } catch {
        // ignore canvas error
      }
    }
    renderComposite();
    return () => {
      active = false;
    };
  }, [
    restaurantName,
    branchName,
    tableCode,
    zone,
    seats,
    wifiSsid,
    wifiSecurity,
    wifiPassword,
    wifiQrPayload,
    tableJoinUrl,
  ]);

  return (
    <div className="print-only-card space-y-4 rounded-3xl border border-surface-border bg-surface-card p-4 shadow-sm sm:p-5">
      <div className="rounded-2xl border border-surface-border bg-surface-banner p-4 text-ink-banner">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-coral-orange">
              Combined Two-Step Tabletop Sign
            </p>
            <h4 className="font-display text-lg font-bold">
              {restaurantName} · Table {tableCode}
            </h4>
            <p className="text-xs text-ink-banner-muted">
              {branchName} · {zone} · {seats} Seats
            </p>
          </div>
          {compositeUrl && (
            <div className="no-print flex flex-wrap gap-2">
              <a
                href={compositeUrl}
                download={`urbanfork-table-${tableCode}-tent-sign.png`}
                className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-coral-orange px-3.5 py-2 text-xs font-bold text-white hover:bg-coral-orange/90"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Combined Sign PNG</span>
              </a>
              <button
                type="button"
                onClick={() => typeof window !== 'undefined' && window.print?.()}
                className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-ink-banner hover:bg-white/20"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print Tent Sign</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col items-center rounded-2xl border border-fresh-green/40 bg-surface-muted/70 p-4 text-center">
          <div className="mb-2 flex items-center gap-1.5 rounded-lg bg-green-tint px-2.5 py-1 text-xs font-bold text-green-accent">
            <Wifi className="h-3.5 w-3.5" />
            <span>STEP 1 · Connect to Guest Wi-Fi</span>
          </div>
          <p className="mb-3 text-xs text-ink-muted">
            Scan with your phone&apos;s native camera and confirm joining the Wi-Fi prompt in your OS.
          </p>
          <QrCodeGraphic
            value={wifiQrPayload}
            size={156}
            downloadFilename={`urbanfork-wifi-${wifiSsid}-qr.png`}
            title={`Wi-Fi: ${wifiSsid}`}
            subtitle={
              wifiSecurity === 'nopass'
                ? 'Open network (No password)'
                : `${wifiSecurity} · Pass: ${wifiPassword}`
            }
          />
        </div>

        <div className="flex flex-col items-center rounded-2xl border border-coral-orange/45 bg-surface-muted/70 p-4 text-center">
          <div className="mb-2 flex items-center gap-1.5 rounded-lg bg-coral-tint px-2.5 py-1 text-xs font-bold text-coral-accent">
            <Smartphone className="h-3.5 w-3.5" />
            <span>STEP 2 · Open DineSync Table {tableCode}</span>
          </div>
          <p className="mb-3 text-xs text-ink-muted">
            Once connected to Wi-Fi, scan this unique Table QR to check in, order food, and play!
          </p>
          <QrCodeGraphic
            value={tableJoinUrl}
            size={156}
            downloadFilename={`urbanfork-table-${tableCode}-qr.png`}
            title={`Table ${tableCode} Check-In`}
            subtitle={`${zone} · Unique revocable token`}
          />
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-ink-muted">
        How this works: Your phone camera and operating system handle the Wi-Fi connection in Step 1—the browser never claims silent or automatic Wi-Fi control. Step 2 opens your table&apos;s live DineSync session.
      </p>
    </div>
  );
};

export const TableQrScannerPanel: React.FC<{
  onDecoded: (rawText: string) => void;
  onCancel?: () => void;
}> = ({ onDecoded, onCancel }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera API is not available in this browser. Use QR image upload or paste the table link below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);

      const scanFrame = () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, imgData.width, imgData.height);
            if (code?.data) {
              stopCamera();
              onDecoded(code.data);
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      };

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => undefined);
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      });
    } catch (err) {
      stopCamera();
      setCameraError(
        err instanceof Error
          ? `Camera unavailable (${err.message}). Upload a QR image or paste the join URL below.`
          : 'Camera permission denied. Upload a QR image or paste the join URL below.'
      );
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setCameraError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(data.data, data.width, data.height);
        if (decoded?.data) {
          onDecoded(decoded.data);
        } else {
          setCameraError('Could not detect a valid QR code in that image.');
        }
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setCameraError('Could not read the selected image.');
    };
    img.src = objectUrl;
  };

  return (
    <div className="space-y-3 rounded-2xl border border-surface-border bg-surface-muted/80 p-3.5 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-ink-primary">Scan or Enter Table QR</p>
        <div className="flex flex-wrap gap-1.5">
          {!cameraActive ? (
            <button
              type="button"
              onClick={startCamera}
              className="flex min-h-[36px] items-center gap-1 rounded-xl bg-deep-charcoal px-3 py-1.5 text-xs font-bold text-warm-ivory hover:bg-charcoal-elevated"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Use Camera</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCamera}
              className="flex min-h-[36px] items-center gap-1 rounded-xl bg-coral-orange px-3 py-1.5 text-xs font-bold text-white"
            >
              <X className="h-3.5 w-3.5" />
              <span>Stop Camera</span>
            </button>
          )}

          <label className="flex min-h-[36px] cursor-pointer items-center gap-1 rounded-xl border border-surface-border bg-surface-card px-3 py-1.5 text-xs font-semibold text-ink-primary hover:bg-surface-elevated">
            <Upload className="h-3.5 w-3.5" />
            <span>QR Image</span>
            <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
          </label>
        </div>
      </div>

      {cameraActive && (
        <div className="relative overflow-hidden rounded-xl bg-black">
          <video ref={videoRef} playsInline muted className="h-44 w-full object-cover" />
          <canvas ref={canvasRef} className="hidden" />
        </div>
      )}

      {cameraError && (
        <p className="rounded-xl bg-coral-tint px-3 py-2 text-xs font-medium text-coral-accent">
          {cameraError}
        </p>
      )}

      <div className="flex gap-2">
        <input
          type="text"
          value={manualInput}
          onChange={(e) => setManualInput(e.target.value)}
          placeholder="Paste /join/... URL or table QR token"
          className="min-w-0 flex-1 rounded-xl border border-surface-border bg-surface-input px-3 py-2 text-xs text-ink-primary placeholder:text-ink-muted outline-none focus:border-coral-orange"
        />
        <button
          type="button"
          onClick={() => manualInput.trim() && onDecoded(manualInput.trim())}
          className="shrink-0 rounded-xl bg-coral-orange px-3.5 py-2 text-xs font-bold text-white hover:bg-coral-orange/90"
        >
          Join
        </button>
      </div>

      {onCancel && (
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onCancel();
          }}
          className="text-xs font-semibold text-ink-muted underline"
        >
          Close scanner
        </button>
      )}
    </div>
  );
};
