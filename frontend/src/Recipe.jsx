import { useEffect, useRef, useState } from 'react'
import { getRecipe } from './api.js'

const STAGES = [
  ['UPLOADED', 'Video received'],
  ['EXTRACTING', 'Separating her voice from the sizzle…'],
  ['TRANSCRIBING', 'Listening to dadi…'],
  ['FINDING_MOMENTS', 'Matching her words to the pan…'],
  ['WATCHING', 'Watching the kadhai…'],
  ['WRITING', 'Writing it down for a first-timer…'],
]
const CLIP_SECONDS = 5

const fmt = (s) => {
  s = Math.max(0, Math.floor(s || 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export default function Recipe({ jobId, onNew }) {
  const [job, setJob] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let stop = false
    let timer
    const poll = async () => {
      try {
        const j = await getRecipe(jobId)
        if (stop) return
        setJob(j)
        if (j.status !== 'DONE' && j.status !== 'FAILED') timer = setTimeout(poll, 2000)
      } catch (e) {
        if (!stop) setError(e.message)
      }
    }
    poll()
    return () => { stop = true; clearTimeout(timer) }
  }, [jobId])

  if (error) return <Problem msg={error} onNew={onNew} />
  if (!job) return <p className="muted center">Loading…</p>
  if (job.status === 'FAILED') return <Problem msg={job.error} onNew={onNew} />
  if (job.status !== 'DONE') return <Progress status={job.status} />
  return <RecipeView job={job} onNew={onNew} />
}

function Progress({ status }) {
  const idx = Math.max(0, STAGES.findIndex(([s]) => s === status))
  return (
    <section className="progress">
      <div className="pot">🍲</div>
      <h2>{STAGES[idx][1]}</h2>
      <p className="muted">This usually takes 1–3 minutes. You can keep this tab open.</p>
      <ol>
        {STAGES.map(([s, label], i) => (
          <li key={s} className={i < idx ? 'done' : i === idx ? 'now' : ''}>{label}</li>
        ))}
      </ol>
    </section>
  )
}

function Problem({ msg, onNew }) {
  return (
    <section className="progress">
      <h2>Something went wrong</h2>
      <p className="error">{msg}</p>
      <button className="primary" onClick={onNew}>Try another video</button>
    </section>
  )
}

function RecipeView({ job, onNew }) {
  const r = job.recipe
  const video = useRef()
  const stopAt = useRef(null)
  const [now, setNow] = useState(0)

  const jump = (t, clip = false) => {
    const v = video.current
    if (!v || typeof t !== 'number') return
    v.currentTime = Math.max(0, clip ? t - 1 : t)
    stopAt.current = clip ? t + CLIP_SECONDS : null
    v.play()
    v.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  const onTime = () => {
    const v = video.current
    setNow(v.currentTime)
    if (stopAt.current && v.currentTime >= stopAt.current) {
      v.pause()
      stopAt.current = null
    }
  }

  // highlight the step that is playing right now
  const active = r.steps.reduce((acc, s, i) => (now >= s.timestamp - 0.5 ? i : acc), -1)

  return (
    <section className="recipe">
      {job.mock && (
        <div className="banner">
          Sample recipe (mock mode): AI services were off, so this recipe is placeholder data, not read from your video.
        </div>
      )}
      <div className="cols">
        <div className="left">
          <video ref={video} src={job.videoUrl} controls playsInline onTimeUpdate={onTime} />
          <p className="muted small">Click any ⏱ time to see that moment.</p>
        </div>

        <div className="right">
          <h1>{r.title} {r.title_local && <span className="local">{r.title_local}</span>}</h1>
          {r.summary && <p className="lede">{r.summary}</p>}
          <div className="meta">
            {r.servings && <span>🍽 Serves {r.servings}</span>}
            {r.total_time_minutes && <span>⏲ ~{r.total_time_minutes} min</span>}
            <span>📋 {r.steps.length} steps</span>
          </div>

          <h2>Ingredients</h2>
          <ul className="ingredients">
            {r.ingredients.map((ing, i) => (
              <li key={i}>
                <div className="ing-main">
                  <span className="amount">{ing.amount}</span> <span className="name">{ing.name}</span>
                  <Confidence level={ing.confidence} />
                </div>
                {ing.original_phrase && <div className="said">she said: <i>"{ing.original_phrase}"</i></div>}
                {ing.note && <div className="note">{ing.note}</div>}
                {ing.confidence !== 'high' && typeof ing.timestamp === 'number' && (
                  <button className="watch" onClick={() => jump(ing.timestamp, true)}>
                    ▶ Watch how much ({fmt(ing.timestamp)})
                  </button>
                )}
              </li>
            ))}
          </ul>

          <h2>Steps</h2>
          <ol className="steps">
            {r.steps.map((s, i) => (
              <li key={i} className={i === active ? 'active' : ''}>
                <div className="step-head">
                  <span className="num">{s.n ?? i + 1}</span>
                  <p>{s.instruction}</p>
                  <button className="ts" onClick={() => jump(s.timestamp)} title="Watch this step">
                    ⏱ {fmt(s.timestamp)}
                  </button>
                </div>
                {s.heat && s.heat !== 'unknown' && <span className={`heat heat-${s.heat}`}>🔥 {s.heat} flame</span>}
                {s.visual_cue && <div className="cue"><b>Look for:</b> {s.visual_cue}</div>}
                {s.dadi_says && <div className="dadi">“{s.dadi_says}”</div>}
                {s.tip && <div className="note">💡 {s.tip}</div>}
              </li>
            ))}
          </ol>

          {r.tips?.length > 0 && (
            <>
              <h2>Dadi's tips</h2>
              <ul className="plain">{r.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>
            </>
          )}
          {r.uncertainties?.length > 0 && (
            <div className="unsure">
              <h3>What we're not sure about</h3>
              <ul className="plain">{r.uncertainties.map((t, i) => <li key={i}>{t}</li>)}</ul>
            </div>
          )}
          <button className="secondary" onClick={onNew}>Make another recipe</button>
        </div>
      </div>
    </section>
  )
}

function Confidence({ level }) {
  const label = { high: 'clearly shown', medium: 'estimated', low: 'rough guess' }[level] || level
  return <span className={`conf conf-${level}`} title="How sure we are about this amount">{label}</span>
}
