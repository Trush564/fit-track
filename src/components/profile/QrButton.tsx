import { useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Button } from '../ui/Button.tsx'

export function QrButton() {
  const [open, setOpen] = useState(false)
  const url = window.location.origin

  return (
    <div className="stack">
      <p className="hint">
        Код веде на адресу цього сайту. Його зручно відкрити камерою телефона або ноутбука. У код не
        потрапляють пароль і ключі входу.
      </p>
      <Button variant="secondary" onClick={() => setOpen((value) => !value)}>
        {open ? 'Сховати QR-код' : 'Показати QR-код сайту'}
      </Button>
      {open ? (
        <div className="stack">
          <div className="qr-pad">
            <QRCodeSVG value={url} size={196} level="M" />
          </div>
          <p className="hint break-all">{url}</p>
        </div>
      ) : null}
    </div>
  )
}
