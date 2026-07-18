import React, { useRef, useState, useCallback } from 'react';

/**
 * ScanToDocument
 * ---------------------------------------------------------------------------
 * 1. Opens the device camera (webcam or phone) via getUserMedia.
 * 2. Captures a frame to <canvas>, sends it to /api/ocr/scan for
 *    flattening + shadow removal + OCR (server-side, e.g. Tesseract/Vision API).
 * 3. Renders the returned markdown in an editable <textarea>-based document.
 * 4. "Insert Image" lets the user embed any picture at the exact cursor
 *    position inside that markdown document.
 * ---------------------------------------------------------------------------
 */
export default function ScanToDocument({ onSave }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const editorRef = useRef(null);
  const fileInputRef = useRef(null);

  const [streaming, setStreaming] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [docMarkdown, setDocMarkdown] = useState('');
  const [error, setError] = useState(null);

  const startCamera = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setStreaming(true);
    } catch (err) {
      setError('Could not access the camera. Please check browser permissions.');
    }
  }, []);

  const stopCamera = useCallback(() => {
    const stream = videoRef.current?.srcObject;
    stream?.getTracks().forEach((track) => track.stop());
    setStreaming(false);
  }, []);

  const captureAndScan = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);

    setProcessing(true);
    setError(null);
    try {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
      const formData = new FormData();
      formData.append('page', blob, 'scan.jpg');

      // Server flattens perspective, removes shadow, runs OCR, returns markdown.
      const response = await fetch('/api/ocr/scan', { method: 'POST', body: formData });
      if (!response.ok) throw new Error('OCR service error');
      const { markdown } = await response.json();

      setDocMarkdown((prev) => (prev ? `${prev}\n\n${markdown}` : markdown));
      stopCamera();
    } catch (err) {
      setError('Could not process the scan. Please try again with better lighting.');
    } finally {
      setProcessing(false);
    }
  }, [stopCamera]);

  /** Inserts an uploaded image's markdown reference at the current cursor position. */
  const handleInsertImageClick = () => fileInputRef.current?.click();

  const handleImageChosen = useCallback(async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setProcessing(true);
    try {
      const formData = new FormData();
      formData.append('image', file);
      const response = await fetch('/api/documents/upload-image', { method: 'POST', body: formData });
      if (!response.ok) throw new Error('Upload failed');
      const { url } = await response.json();

      const textarea = editorRef.current;
      const cursorPos = textarea?.selectionStart ?? docMarkdown.length;
      const insertion = `\n![diagram](${url})\n`;
      const updated = docMarkdown.slice(0, cursorPos) + insertion + docMarkdown.slice(cursorPos);
      setDocMarkdown(updated);

      // Restore focus + cursor right after the inserted image reference.
      requestAnimationFrame(() => {
        textarea?.focus();
        const newPos = cursorPos + insertion.length;
        textarea?.setSelectionRange(newPos, newPos);
      });
    } catch (err) {
      setError('Could not insert the image. Please try again.');
    } finally {
      setProcessing(false);
      e.target.value = '';
    }
  }, [docMarkdown]);

  return (
    <div className="glass-panel" style={{ padding: 20, display: 'grid', gap: 16 }}>
      <h3 style={{ fontFamily: 'var(--font-display)', margin: 0 }}>Scan to Document</h3>

      {!streaming && (
        <button onClick={startCamera} style={primaryButtonStyle}>
          📷 Open Camera
        </button>
      )}

      {streaming && (
        <div style={{ display: 'grid', gap: 10 }}>
          <video ref={videoRef} style={{ width: '100%', borderRadius: 'var(--radius-md)' }} muted playsInline />
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={captureAndScan} disabled={processing} style={primaryButtonStyle}>
              {processing ? 'Scanning…' : '✅ Capture & Scan Page'}
            </button>
            <button onClick={stopCamera} style={secondaryButtonStyle}>Cancel</button>
          </div>
        </div>
      )}

      <canvas ref={canvasRef} style={{ display: 'none' }} />

      {error && <p style={{ color: 'var(--alert-red)', fontSize: 13 }}>{error}</p>}

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <label style={{ fontSize: 13, color: 'var(--text-muted)' }}>Formatted Document</label>
          <button onClick={handleInsertImageClick} style={secondaryButtonStyle}>🖼️ Insert Image</button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageChosen}
            style={{ display: 'none' }}
          />
        </div>
        <textarea
          ref={editorRef}
          value={docMarkdown}
          onChange={(e) => setDocMarkdown(e.target.value)}
          placeholder="Your scanned & OCR'd notes will appear here — editable, with images insertable at your cursor."
          rows={14}
          style={{
            width: '100%',
            resize: 'vertical',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--glass-border)',
            background: 'var(--bg-surface)',
            color: 'var(--text-primary)',
            padding: 14,
            fontFamily: 'var(--font-mono)',
            fontSize: 13,
            lineHeight: 1.6,
          }}
        />
      </div>

      <button onClick={() => onSave?.(docMarkdown)} style={primaryButtonStyle}>💾 Save Document</button>
    </div>
  );
}

const primaryButtonStyle = {
  background: 'var(--marigold)',
  color: 'var(--ink-navy)',
  border: 'none',
  borderRadius: 'var(--radius-sm)',
  padding: '10px 16px',
  fontWeight: 600,
  cursor: 'pointer',
  transition: 'transform var(--dur-fast) var(--ease-fluid)',
};

const secondaryButtonStyle = {
  background: 'transparent',
  color: 'var(--text-primary)',
  border: '1px solid var(--glass-border)',
  borderRadius: 'var(--radius-sm)',
  padding: '10px 16px',
  fontWeight: 500,
  cursor: 'pointer',
};
