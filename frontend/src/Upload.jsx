import { useRef, useState } from 'react'
import { getUploadUrl, putToS3, startProcessing } from './api.js'
import Icon from './icons.jsx'

const MAX_MB = 500

// Typical values; the app estimates from what the video actually shows.
const DICTIONARY = [
  ['Chutki bhar', 'a pinch', '≈ ⅛ tsp'],
  ['Thoda sa', 'a little', '≈ ½ – 1 tsp'],
  ['Ek chammach', 'one spoon', '≈ 1 tbsp'],
  ['Ek mutthi', 'a fistful', '≈ ¼ cup'],
  ['Katori bhar', 'a bowlful', '≈ 150 ml'],
  ['Swad anusar', 'to taste', 'salt ≈ ¾ tsp / 2 servings'],
  ['Jab tak rang badal jaye', 'till the colour changes', '→ a visual cue'],
]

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
    if (f.size > MAX_MB * 1024 * 1024) return setError(`That video is over ${MAX_MB} MB. Try a shorter clip.`)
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

  const busy = progress !== null

  return (
    <div className="landing">
      <section className="hero wrap">
        <div className="hero-copy">
          <span className="eyebrow"><Icon name="spoon" size={16} /> For first-time cooks</span>
          <h1>
            Turn <span className="hl">“thoda sa”</span> into exact measurements.
          </h1>
          <p className="lede">
            Upload a video of someone cooking while they talk in Hindi or Hinglish. Get a recipe you can actually
            follow: real amounts, step-by-step cues, and timestamps that jump to the moment she showed it.
          </p>

          <div
            className={`drop ${drag ? 'is-drag' : ''} ${file ? 'has-file' : ''}`}
            onClick={() => !busy && input.current.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]) }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !busy && input.current.click()}
          >
            <input ref={input} type="file" accept="video/*" hidden onChange={(e) => pick(e.target.files[0])} />
            <span className="drop-icon"><Icon name={file ? 'play' : 'upload'} size={22} /></span>
            <span className="drop-text">
              {file ? (
                <><strong>{file.name}</strong><small>{(file.size / 1024 / 1024).toFixed(1)} MB · click to change</small></>
              ) : (
                <><strong>Drop a cooking video here</strong><small>or click to browse · mp4, mov, webm · up to {MAX_MB} MB</small></>
              )}
            </span>
          </div>

          {busy && (
            <div className="bar" aria-live="polite">
              <div style={{ width: `${Math.round(progress * 100)}%` }} />
              <span>{progress < 1 ? `Uploading… ${Math.round(progress * 100)}%` : 'Starting the kitchen…'}</span>
            </div>
          )}
          {error && <p className="error">{error}</p>}

          <button className="btn btn-primary btn-lg" disabled={!file || busy} onClick={go}>
            Make it a recipe <Icon name="arrow" size={18} />
          </button>
          <p className="fine">Your video stays private and is deleted after 30 days.</p>
        </div>

        <div className="hero-visual" aria-hidden="true">
          <div className="phone">
            <div className="phone-notch" />
            <div className="phone-video">
              <img src="/logo.png" alt="" className="phone-logo" />
              <span className="phone-play"><Icon name="play" size={22} /></span>
              <div className="phone-scrub"><i /></div>
            </div>
            <div className="mini-pair">
              <div className="said-card">
                <small>she said</small>
                <b>“Thoda sa haldi”</b>
              </div>
              <Icon name="arrow" size={22} className="pair-arrow" />
              <div className="exact-card">
                <small>you add</small>
                <b>¼ tsp</b>
                <Icon name="spoon" size={22} />
              </div>
            </div>
            <div className="mini-step">
              <span className="num">3</span>
              <div>
                <b>Roast suji on low flame</b>
                <small><Icon name="eye" size={13} /> until light golden and nutty</small>
              </div>
              <span className="ts">1:12</span>
            </div>
          </div>
          <div className="float-badge b1"><span className="dot conf-high" /> Exact match</div>
          <div className="float-badge b2"><Icon name="clock" size={14} /> Jumps to 1:12</div>
        </div>
      </section>

      <section id="how" className="how wrap">
        <h2 className="section-title">How it works</h2>
        <div className="how-grid">
          {[
            ['ear', 'We listen', 'Every word she says, and exactly when she says it. Hindi, English, or both in one sentence.'],
            ['eye', 'We watch the pan', 'At that same second we look at the spoon, the hand and the colour of the masala.'],
            ['scale', 'We measure', '“Thoda sa” becomes a real amount, with how sure we are and a clip so you can check.'],
          ].map(([icon, title, text], i) => (
            <div className="card how-card" key={title}>
              <span className="how-icon"><Icon name={icon} size={24} /></span>
              <span className="how-n">0{i + 1}</span>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="dictionary" className="dict wrap">
        <div className="dict-head">
          <h2 className="section-title">The andaaz dictionary</h2>
          <p className="muted">Typical values. For your recipe we estimate from what the video actually shows.</p>
        </div>
        <div className="dict-strip">
          {DICTIONARY.map(([hi, en, val]) => (
            <div className="dict-card" key={hi}>
              <b>“{hi}”</b>
              <small>{en}</small>
              <span className="dict-val">{val}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
