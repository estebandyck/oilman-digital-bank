import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

export function QrCode({ value, label }: { value: string; label: string }) {
  const [src, setSrc] = useState('')

  useEffect(() => {
    let cancelled = false
    QRCode.toDataURL(value, {
      margin: 1,
      width: 220,
      color: { dark: '#1a1408', light: '#f6efe2' },
    }).then((url) => {
      if (!cancelled) setSrc(url)
    })
    return () => {
      cancelled = true
    }
  }, [value])

  if (!src) return <div className="qr-placeholder">Preparing QR code…</div>
  return <img className="qr-image" src={src} alt={label} data-testid="room-qr" />
}
