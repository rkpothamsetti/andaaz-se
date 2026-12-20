import { useEffect, useRef, useState } from 'react'
import { getRecipe } from './api.js'
import Icon from './icons.jsx'
import CookMode from './CookMode.jsx'
import { useTimers } from './timers.jsx'
import { CONFIDENCE, findMinutes, fmtTime, prettyAmount, scaleAmount } from './kitchen.js'

const STAGES = [
  ['UPLOADED', 'Video received', 'upload'],
  ['EXTRACTING', 'Opening the video', 'play'],
  ['TRANSCRIBING', 'Listening to dadi', 'ear'],
  ['FINDING_MOMENTS', 'Matching words to the pan', 'swap'],
  ['WATCHING', 'Watching the kadhai', 'eye'],
  ['WRITING', 'Writing it down for you', 'chef'],
]
const CLIP_SECONDS = 5

// Show "she said ..." only when her phrase tells you something the ingredient name doesn't.
const words = (s) => (s || '').toLowerCase().match(/[a-z\u0900-\u097f]+/g) || []
const addsInfo = (ing) => {
  if (!ing.original_phrase) return false
  const name = words(ing.name)
  const stem = (w) => w.replace(/(ies|es|s)$/, '')
  return words(ing.original_phrase).some((w) => !name.some((n) => stem(n) === stem(w) || n.startsWith(w) || w.startsWith(n)))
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
  if (!job) return <div className="center-screen"><div className="spinner" /></div>
  if (job.status === 'FAILED') return <Problem msg={job.error} onNew={onNew} />
  if (job.status !== 'DONE') return <Progress status={job.status} />
  return <RecipeView job={job} />
}

function Progress({ status }) {
  const idx = Math.max(0, STAGES.findIndex(([s]) => s === status))
  return (
    <section className="progress wrap">
      <div className="progress-card card">
        <img src="/logo.png" alt="" className="progress-logo" />
        <h2>{STAGES[idx][1]}…</h2>
        <p className="muted">Usually about a minute. Keep this tab open, the recipe appears here.</p>
        <ol className="stages">
          {STAGES.map(([s, label, icon], i) => (
            <li key={s} className={i < idx ? 'done' : i === idx ? 'now' : ''}>
              <span className="stage-dot">{i < idx ? <Icon name="check" size={14} /> : <Icon name={icon} size={14} />}</span>
              {label}
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function Problem({ msg, onNew }) {
  return (
    <section className="progress wrap">
      <div className="progress-card card">
        <h2>That one didn't cook</h2>
        <p className="error">{msg}</p>
        <button className="btn btn-primary" onClick={onNew}>Try another video</button>
      </div>
    </section>
  )
}

function RecipeView({ job }) {
  const r = job.recipe
  const video = useRef()
  const stopAt = useRef(null)
  const [now, setNow] = useState(0)
  const [factor, setFactor] = useState(1)
  const [have, setHave] = useState({})
  const [cooking, setCooking] = useState(false)
  const [copied, setCopied] = useState(false)
  const timers = useTimers()

  const jump = (t, clip = false) => {
    const v = video.current
    if (!v || typeof t !== 'number') return
    v.currentTime = Math.max(0, clip ? t - 1 : t)
    stopAt.current = clip ? t + CLIP_SECONDS : null
    v.play()
    if (window.innerWidth < 900) v.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  const onTime = () => {
    const v = video.current
    setNow(v.currentTime)
    if (stopAt.current && v.currentTime >= stopAt.current) { v.pause(); stopAt.current = null }
  }

  const active = r.steps.reduce((acc, s, i) => (now >= (s.timestamp ?? 0) - 0.5 ? i : acc), -1)
  const amount = (a) => scaleAmount(prettyAmount(a), factor)
  const vague = r.ingredients.filter((i) => i.original_phrase && i.confidence !== 'high')

  const copyList = async () => {
    const lines = r.ingredients.map((i) => `• ${amount(i.amount)} ${i.name}`)
    const text = `${r.title}${factor > 1 ? ` (x${factor})` : ''}\n${lines.join('\n')}\n\nvia Andaaz Se`
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch {}
  }

  return (
    <section className="recipe wrap">
      {job.mock && (
        <div className="banner">Sample recipe (mock mode). AI was switched off, so this is placeholder data, not read from your video.</div>
      )}

      <header className="recipe-head">
        <div>
          <span className="eyebrow"><Icon name="chef" size={16} /> Recipe from your video</span>
          <h1>{r.title}{r.title_local && <span className="local">{r.title_local}</span>}</h1>
          {r.summary && <p className="lede">{r.summary}</p>}
          <div className="chips">
            {r.servings && <span className="chip">Serves {r.servings}{factor > 1 ? ` × ${factor}` : ''}</span>}
            {r.total_time_minutes && <span className="chip"><Icon name="clock" size={14} /> ~{r.total_time_minutes} min</span>}
            <span className="chip">{r.ingredients.length} ingredients</span>
            <span className="chip">{r.steps.length} steps</span>
          </div>
        </div>
        <div className="head-actions">
          <div className="seg" role="group" aria-label="Scale servings">
            {[1, 2, 4].map((f) => (
              <button key={f} className={factor === f ? 'on' : ''} onClick={() => setFactor(f)}>{f}x</button>
            ))}
          </div>
          <button className="btn btn-primary" onClick={() => setCooking(true)}>
            <Icon name="chef" size={18} /> Start Cook Mode
          </button>
        </div>
      </header>

      <div className="cols">
        <aside className="left">
          <div className="video-card">
            <video ref={video} src={job.videoUrl} controls playsInline preload="metadata" onTimeUpdate={onTime} />
          </div>
          <p className="muted small center"><Icon name="clock" size={13} /> Tap any time to watch that moment</p>

          {vague.length > 0 && (
            <div className="card decoded">
              <h3><Icon name="swap" size={18} /> Andaaz, decoded</h3>
              {vague.map((ing, i) => (
                <div className="pair" key={i}>
                  <div className="said-card">
                    <small>she said</small>
                    <b>“{ing.original_phrase}”</b>
                  </div>
                  <Icon name="arrow" size={20} className="pair-arrow" />
                  <div className="exact-card">
                    <small>{CONFIDENCE[ing.confidence]?.label || 'Estimated'}</small>
                    <b>{amount(ing.amount)}</b>
                    {typeof ing.timestamp === 'number' && (
                      <button className="link-btn" onClick={() => jump(ing.timestamp, true)}>
                        <Icon name="play" size={12} /> Watch how much
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>

        <div className="right">
          <div className="section-row">
            <h2>Ingredients</h2>
            <button className="btn btn-ghost btn-sm" onClick={copyList}>
              <Icon name={copied ? 'check' : 'copy'} size={16} /> {copied ? 'Copied' : 'Copy shopping list'}
            </button>
          </div>
          <ul className="ingredients card">
            {r.ingredients.map((ing, i) => {
              const c = CONFIDENCE[ing.confidence] || CONFIDENCE.medium
              return (
                <li key={i} className={have[i] ? 'have' : ''}>
                  <label className="check">
                    <input type="checkbox" checked={!!have[i]} onChange={() => setHave((h) => ({ ...h, [i]: !h[i] }))} />
                    <span className="box"><Icon name="check" size={14} /></span>
                  </label>
                  <div className="ing-body">
                    <div className="ing-line">
                      <span className="amount">{amount(ing.amount)}</span>
                      <span className="name">{ing.name}</span>
                    </div>
                    {addsInfo(ing) && (
                      <div className="said">she said <i>“{ing.original_phrase}”</i></div>
                    )}
                    {ing.note && <div className="note">{ing.note}</div>}
                  </div>
                  <div className="ing-side">
                    <span className={`conf ${c.cls}`}><span className="dot" />{c.label}</span>
                    {ing.confidence !== 'high' && typeof ing.timestamp === 'number' && (
                      <button className="ts" onClick={() => jump(ing.timestamp, true)} title="Watch how much">
                        <Icon name="play" size={11} /> {fmtTime(ing.timestamp)}
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>

          <h2>Steps</h2>
          <ol className="steps">
            {r.steps.map((s, i) => {
              const mins = findMinutes(`${s.instruction} ${s.visual_cue || ''}`)
              return (
                <li key={i} className={`card step ${i === active ? 'active' : ''}`}>
                  <div className="step-head">
                    <span className="num">{s.n ?? i + 1}</span>
                    <p>{s.instruction}</p>
                    {typeof s.timestamp === 'number' && (
                      <button className="ts" onClick={() => jump(s.timestamp)} title="Watch this step">
                        <Icon name="play" size={11} /> {fmtTime(s.timestamp)}
                      </button>
                    )}
                  </div>
                  <div className="step-body">
                    <div className="tags">
                      {s.heat && s.heat !== 'unknown' && (
                        <span className={`tag heat-${s.heat}`}><Icon name="flame" size={13} /> {s.heat === 'off' ? 'flame off' : `${s.heat} flame`}</span>
                      )}
                      {mins && (
                        <button className="tag tag-btn" onClick={() => timers.start(`Step ${s.n ?? i + 1}`, mins)}>
                          <Icon name="timer" size={13} /> Start {mins >= 1 ? `${mins} min` : `${Math.round(mins * 60)} sec`} timer
                        </button>
                      )}
                    </div>
                    {s.visual_cue && <div className="cue"><Icon name="eye" size={16} /><span><b>Look for</b> {s.visual_cue}</span></div>}
                    {s.dadi_says && <blockquote className="dadi">{s.dadi_says}</blockquote>}
                    {s.tip && <div className="tip"><Icon name="bulb" size={16} /> {s.tip}</div>}
                  </div>
                </li>
              )
            })}
          </ol>

          {r.tips?.length > 0 && (
            <div className="card tips">
              <h3><Icon name="bulb" size={18} /> Dadi's tips</h3>
              <ul>{r.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>
            </div>
          )}
          {r.uncertainties?.length > 0 && (
            <div className="card unsure">
              <h3>What we're not sure about</h3>
              <ul>{r.uncertainties.map((t, i) => <li key={i}>{t}</li>)}</ul>
            </div>
          )}
        </div>
      </div>

      {cooking && <CookMode recipe={r} videoUrl={job.videoUrl} factor={factor} onClose={() => setCooking(false)} />}
    </section>
  )
}
