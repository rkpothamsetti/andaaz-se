const API = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

async function json(res) {
  if (!res.ok) {
    let msg = res.statusText
    try { msg = (await res.json()).detail || msg } catch {}
    throw new Error(msg)
  }
  return res.json()
}

export const getUploadUrl = (file) =>
  fetch(`${API}/upload-url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename: file.name, contentType: file.type || 'video/mp4' }),
  }).then(json)

// XHR (not fetch) so we get upload progress for big videos.
export const putToS3 = (url, file, onProgress) =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.setRequestHeader('Content-Type', file.type || 'video/mp4')
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total)
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)))
    xhr.onerror = () => reject(new Error('Upload failed - check your connection'))
    xhr.send(file)
  })

export const startProcessing = (jobId) => fetch(`${API}/process/${jobId}`, { method: 'POST' }).then(json)
export const getRecipe = (jobId) => fetch(`${API}/recipe/${jobId}`).then(json)
