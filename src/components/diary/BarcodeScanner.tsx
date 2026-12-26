import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '../ui/Button.tsx'
import { Modal } from '../ui/Modal.tsx'
import { TextField } from '../ui/TextField.tsx'

type Detected = { rawValue?: string }
type Detector = { detect: (source: CanvasImageSource) => Promise<Detected[]> }

function createDetector(): Detector | null {
  const scope = window as unknown as {
    BarcodeDetector?: new (options: { formats: string[] }) => Detector
  }
  if (!scope.BarcodeDetector) return null
  return new scope.BarcodeDetector({
    formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'],
  })
}

export function BarcodeScanner({
  onClose,
  onCode,
}: {
  onClose: () => void
  onCode: (code: string) => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const onCodeRef = useRef(onCode)
  onCodeRef.current = onCode
  const [manual, setManual] = useState('')
  const [message, setMessage] = useState('Наведіть камеру на штрихкод або введіть цифри під ним.')

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | null = null
    let timer = 0
    const detector = createDetector()

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMessage('Камера недоступна в цьому браузері. Введіть код вручну.')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
        })
        if (stopped || !videoRef.current) return
        videoRef.current.srcObject = stream
        await videoRef.current.play()
        if (!detector) {
          setMessage('Браузер не вміє читати штрихкод з відео. Введіть цифри вручну.')
          return
        }
        const tick = async () => {
          if (stopped || !videoRef.current) return
          try {
            const found = await detector.detect(videoRef.current)
            const digits = found[0]?.rawValue?.replace(/\D/g, '') ?? ''
            if (digits.length >= 8) {
              onCodeRef.current(digits)
              return
            }
          } catch {
            // Наступний кадр може вже бути придатним для розпізнавання.
          }
          timer = window.setTimeout(() => void tick(), 300)
        }
        void tick()
      } catch {
        setMessage('Немає доступу до камери. Можна ввести код вручну.')
      }
    }

    void start()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  function submit(event: FormEvent) {
    event.preventDefault()
    const digits = manual.replace(/\D/g, '')
    if (digits.length < 8) {
      setMessage('Потрібно щонайменше 8 цифр.')
      return
    }
    onCode(digits)
  }

  return (
    <Modal title="Сканер штрихкоду" onClose={onClose}>
      <div className="stack">
        <video ref={videoRef} className="scanner" muted playsInline />
        <p className="hint">{message}</p>
        <form className="stack" onSubmit={submit}>
          <TextField
            label="Цифри штрихкоду"
            inputMode="numeric"
            value={manual}
            onChange={(event) => setManual(event.target.value)}
          />
          <Button type="submit">Знайти в Open Food Facts</Button>
        </form>
      </div>
    </Modal>
  )
}
