import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import Icon from './icons.jsx'
import { fmtTime } from './kitchen.js'

const Ctx = createContext(null)
export const useTimers = () => useContext(Ctx)

function beep() {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)()
    ;[0, 0.35, 0.7].forEach((t) => {
      const o = ac.createOscillator(), g = ac.createGain()
      o.frequency.value = 880
      o.connect(g); g.connect(ac.destination)
      g.gain.setValueAtTime(0.0001, ac.currentTime + t)
      g.gain.exponentialRampToValueAtTime(0.3, ac.currentTime + t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.25)
      o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.3)
    })
  } catch {}
}

export function TimerProvider({ children }) {
  const [timers, setTimers] = useState([])
  const [, tick] = useState(0)

  useEffect(() => {
    if (!timers.length) return
    const id = setInterval(() => {
      tick((n) => n + 1)
      setTimers((ts) => ts.map((t) => {
        if (!t.done && Date.now() >= t.endsAt) { beep(); navigator.vibrate?.([300, 150, 300]); return { ...t, done: true } }
        return t
      }))
    }, 500)
    return () => clearInterval(id)
  }, [timers.length])

  const start = useCallback((label, minutes) => {
    setTimers((ts) => [...ts, { id: Date.now(), label, endsAt: Date.now() + minutes * 60000, done: false }])
  }, [])
  const remove = (id) => setTimers((ts) => ts.filter((t) => t.id !== id))

  return (
    <Ctx.Provider value={{ start }}>
      {children}
      {timers.length > 0 && (
        <div className="timers" role="status">
          {timers.map((t) => (
            <div key={t.id} className={`timer ${t.done ? 'ring' : ''}`}>
              <Icon name="timer" size={18} />
              <div>
                <strong>{t.done ? 'Done!' : fmtTime((t.endsAt - Date.now()) / 1000)}</strong>
                <small>{t.label}</small>
              </div>
              <button className="icon-btn" onClick={() => remove(t.id)} aria-label="Dismiss timer"><Icon name="x" size={16} /></button>
            </div>
          ))}
        </div>
      )}
    </Ctx.Provider>
  )
}
