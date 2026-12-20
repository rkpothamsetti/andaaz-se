import { useEffect, useState } from 'react'
import Upload from './Upload.jsx'
import Recipe from './Recipe.jsx'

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
  }

  return (
    <div className="app">
      <header className="top">
        <button className="brand" onClick={() => open(null)}>
          <span className="logo">🍲</span>
          <span>
            <strong>Andaaz Se</strong>
            <small>dadi's recipes, measured for you</small>
          </span>
        </button>
      </header>
      <main>{jobId ? <Recipe jobId={jobId} onNew={() => open(null)} /> : <Upload onJob={open} />}</main>
      <footer>Built on AWS · S3 · Transcribe · Bedrock · Strands Agents · DynamoDB · Amplify</footer>
    </div>
  )
}
