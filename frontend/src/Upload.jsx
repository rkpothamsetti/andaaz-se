import { useRef, useState } from 'react'
import { getUploadUrl, putToS3, startProcessing } from './api.js'

const MAX_MB = 500

export default function Upload({ onJob }) {
  const [file, setFile] = useState(null)
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const [drag, setDrag] = useState(false)
  const input = useRef()

  const pick = (f) => {
    setError('')
    if (!f) return
    if (!f.type.startsWith('video/')) return setError('Please choose a video file (mp4, mov or webm).')
    if (f.size > MAX_MB * 1024 * 1024) return setError(`That video is over ${MAX_MB} MB - try a shorter clip.`)
    setFile(f)
  }

  const go = async () => {
    try {
      setError('')
      setProgress(0)
      const { jobId, uploadUrl } = await getUploadUrl(file)
      await putToS3(uploadUrl, file, setProgress)
      await startProcessing(jobId)
      onJob(jobId)
    } catch (e) {
      setError(e.message)
      setProgress(null)
    }
  }

  return (
    <section className="upload">
      <h1>
        "Thoda sa ghee, jab tak rang badal jaye…"
        <span>We turn it into a recipe you can actually follow.</span>
      </h1>
      <p className="lede">
        Upload a video of someone cooking while talking in Hindi or Hinglish. You get exact-ish
        ingredients, step-by-step instructions with what to look for, and timestamps that jump to the
        moment she showed it.
      </p>

      <div
        className={`drop ${drag ? 'drag' : ''} ${file ? 'has-file' : ''}`}
        onClick={() => progress === null && input.current.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]) }}
      >
        <input ref={input} type="file" accept="video/*" hidden onChange={(e) => pick(e.target.files[0])} />
        {file ? (
          <>
            <div className="file-icon">🎬</div>
            <strong>{file.name}</strong>
            <small>{(file.size / 1024 / 1024).toFixed(1)} MB</small>
          </>
        ) : (
          <>
            <div className="file-icon">⬆️</div>
            <strong>Drop a cooking video here</strong>
            <small>or click to choose · mp4, mov, webm · up to {MAX_MB} MB</small>
          </>
        )}
      </div>

      {progress !== null && (
        <div className="bar">
          <div style={{ width: `${Math.round(progress * 100)}%` }} />
          <span>{progress < 1 ? `Uploading… ${Math.round(progress * 100)}%` : 'Starting…'}</span>
        </div>
      )}
      {error && <p className="error">{error}</p>}

      <button className="primary" disabled={!file || progress !== null} onClick={go}>
        Make it a recipe
      </button>

      <ul className="how">
        <li><b>1</b> We listen to every word and when it was said.</li>
        <li><b>2</b> We look at the pan at that exact second.</li>
        <li><b>3</b> "Thoda sa" becomes an estimate - with how sure we are and a clip to check.</li>
      </ul>
    </section>
  )
}
