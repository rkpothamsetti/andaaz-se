"""Build output -> Amplify Hosting (manual deployment). Run from backend/:
    python scripts/deploy_frontend.py ../frontend/dist
"""
import io
import sys
import time
import urllib.request
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import store  # noqa: E402

APP_ID, BRANCH = "d26u3kh2bmhyel", "main"
dist = Path(sys.argv[1] if len(sys.argv) > 1 else "../frontend/dist").resolve()

buf = io.BytesIO()
with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
    for p in dist.rglob("*"):
        if p.is_file():
            z.write(p, p.relative_to(dist).as_posix())

amp = store.session.client("amplify")
dep = amp.create_deployment(appId=APP_ID, branchName=BRANCH)
req = urllib.request.Request(dep["zipUploadUrl"], data=buf.getvalue(), method="PUT")
urllib.request.urlopen(req).read()
amp.start_deployment(appId=APP_ID, branchName=BRANCH, jobId=dep["jobId"])
while True:
    st = amp.get_job(appId=APP_ID, branchName=BRANCH, jobId=dep["jobId"])["job"]["summary"]["status"]
    if st in ("SUCCEED", "FAILED", "CANCELLED"):
        break
    time.sleep(3)
print(f"deploy {dep['jobId']}: {st} -> https://{BRANCH}.{APP_ID}.amplifyapp.com")
