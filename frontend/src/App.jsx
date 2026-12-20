import { useEffect, useState } from 'react'
import Upload from './Upload.jsx'
import Recipe from './Recipe.jsx'
import { TimerProvider } from './timers.jsx'

// The job id lives in the URL (?job=...) so a finished recipe can be shared or reloaded.
const readJob = () => new URLSearchParams(window.location.search).get('job')

export default function App() {
  const [jobId, setJobId] = useState(readJob)

  useEffect(() => {
    const onPop = () => setJobId(readJob())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const open = (id) => {
    window.history.pushState({}, '', id ? `?job=${id}` : window.location.pathname)
    setJobId(id)
    window.scrollTo({ top: 0 })
  }

  return (
    <TimerProvider>
      <div className="app">
        <header className="nav">
          <div className="nav-inner">
            <button className="brand" onClick={() => open(null)} aria-label="Andaaz Se home">
              <img src="/logo.png" alt="" width="23" height="42" />
              <span className="wordmark">Andaaz <em>Se</em></span>
            </button>
            <nav className="nav-links">
              {!jobId && <a href="#how">How it works</a>}
              {!jobId && <a href="#dictionary">Dictionary</a>}
              {jobId && <button className="btn btn-outline btn-sm" onClick={() => open(null)}>New recipe</button>}
            </nav>
          </div>
        </header>
        <main>{jobId ? <Recipe jobId={jobId} onNew={() => open(null)} /> : <Upload onJob={open} />}</main>
        <footer className="foot">
          <img src="/logo.png" alt="" width="14" height="26" />
          <span>Andaaz Se · built on AWS: S3 · Lambda · DynamoDB · Amplify</span>
        </footer>
      </div>
    </TimerProvider>
  )
}
