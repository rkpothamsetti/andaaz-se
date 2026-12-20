import { useEffect, useRef, useState } from 'react'
import Icon from './icons.jsx'
import { useTimers } from './timers.jsx'
import { findMinutes, fmtTime, prettyAmount, scaleAmount } from './kitchen.js'

/** Full-screen, big-text, hands-free mode. Page 0 = gather ingredients, then one page per step. */
export default function CookMode({ recipe, videoUrl, factor, onClose }) {
  const [page, setPage] = useState(0)
  const [have, setHave] = useState({})
  const [awake, setAwake] = useState(false)
  const video = useRef()
  const stopAt = useRef(null)
  const timers = useTimers()
  const total = recipe.steps.length + 1
  const step = page > 0 ? recipe.steps[page - 1] : null

  // Keep the screen on while cooking (messy hands can't tap the phone).
  useEffect(() => {
    let lock = null
    const grab = async () => {
      try { lock = await navigator.wakeLock?.request('screen'); setAwake(!!lock) } catch { setAwake(false) }
    }
    grab()
    const onVis = () => document.visibilityState === 'visible' && grab()
    document.addEventListener('visibilitychange', onVis)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      document.body.style.overflow = ''
      lock?.release?.()
    }
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight') setPage((p) => Math.min(total - 1, p + 1))
      if (e.key === 'ArrowLeft') setPage((p) => Math.max(0, p - 1))
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [total, onClose])

  // Park the video at the start of each step.
  useEffect(() => {
    const v = video.current
    if (v && step && typeof step.timestamp === 'number') { v.pause(); v.currentTime = step.timestamp }
  }, [page])

  const watch = () => {
    const v = video.current
    if (!v || !step) return
    v.currentTime = step.timestamp ?? 0
    stopAt.current = step.end_timestamp ?? (step.timestamp ?? 0) + 8
    v.play()
  }
  const onTime = () => {
    const v = video.current
    if (stopAt.current && v.currentTime >= stopAt.current) { v.pause(); stopAt.current = null }
  }

  const mins = step && findMinutes(`${step.instruction} ${step.visual_cue || ''}`)

  return (
    <div className="cook" role="dialog" aria-modal="true" aria-label="Cook mode">
      <div className="cook-top">
        <div className="cook-title">
          <img src="/logo.png" alt="" width="17" height="32" />
          <span>{recipe.title}</span>
        </div>
        <span className={`awake ${awake ? 'on' : ''}`}>{awake ? 'Screen stays on' : 'Screen may sleep'}</span>
        <button className="icon-btn" onClick={onClose} aria-label="Exit cook mode"><Icon name="x" size={22} /></button>
      </div>

      <div className="cook-progress"><i style={{ width: `${((page + 1) / total) * 100}%` }} /></div>

      <div className="cook-body">
        {page === 0 ? (
          <div className="cook-page">
            <span className="cook-count">Before you start</span>
            <h2 className="cook-big">Gather everything</h2>
            <ul className="cook-ings">
              {recipe.ingredients.map((ing, i) => (
                <li key={i} className={have[i] ? 'have' : ''} onClick={() => setHave((h) => ({ ...h, [i]: !h[i] }))}>
                  <span className="box">{have[i] && <Icon name="check" size={18} />}</span>
                  <span><b>{scaleAmount(prettyAmount(ing.amount), factor)}</b> {ing.name}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="cook-page cook-step">
            <div className="cook-text">
              <span className="cook-count">Step {page} of {recipe.steps.length}</span>
              <h2 className={`cook-big ${step.instruction.length > 110 ? 'long' : ''}`}>{step.instruction}</h2>
              {step.visual_cue && <div className="cue big"><Icon name="eye" size={22} /><span><b>Look for</b> {step.visual_cue}</span></div>}
              {step.dadi_says && <blockquote className="dadi big">{step.dadi_says}</blockquote>}
              <div className="cook-actions">
                {mins && (
                  <button className="btn btn-saffron btn-lg" onClick={() => timers.start(`Step ${page}`, mins)}>
                    <Icon name="timer" size={20} /> {mins >= 1 ? `${mins} min` : `${Math.round(mins * 60)} sec`} timer
                  </button>
                )}
                {typeof step.timestamp === 'number' && (
                  <button className="btn btn-outline btn-lg" onClick={watch}>
                    <Icon name="play" size={18} /> Watch her do it ({fmtTime(step.timestamp)})
                  </button>
                )}
              </div>
            </div>
            <div className="cook-video">
              <video ref={video} src={videoUrl} playsInline preload="metadata" onTimeUpdate={onTime} controls />
            </div>
          </div>
        )}
      </div>

      <div className="cook-nav">
        <button className="btn btn-outline btn-lg" disabled={page === 0} onClick={() => setPage(page - 1)}>
          <Icon name="left" size={20} /> Back
        </button>
        {page < total - 1 ? (
          <button className="btn btn-primary btn-lg" onClick={() => setPage(page + 1)}>
            {page === 0 ? 'Start cooking' : 'Next step'} <Icon name="right" size={20} />
          </button>
        ) : (
          <button className="btn btn-green btn-lg" onClick={onClose}>
            <Icon name="check" size={20} /> Done, enjoy!
          </button>
        )}
      </div>
    </div>
  )
}
