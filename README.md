# Autonomous DevOps Fault Localization & Bug Severity Triaging (GitHub Pages Edition)

This folder (`git hub`) contains the **GitHub Pages-compatible static web frontend** converted from the Python Tkinter desktop application (`Main_GUI_NLP_Redis.py`).

## What Was Adapted for GitHub Compatibility
1. **Tkinter Desktop GUI → Pure HTML5 / CSS3 / Vanilla JS (`index.html`, `styles.css`, `app.js`)**:
   - GitHub Pages serves static web files only (no Python/Tkinter runtime or display server).
   - Preserves the exact thick vibrant color palette, layout, DevOps Lead Console (9 pipeline actions + 6 tabs), and Triage Engineer Console (Input Prediction, 15 Ground-Truth Test Cases, Batch CSV Prediction + Download).
2. **Local Redis & SMTP OTP → Browser `localStorage` + On-Screen Simulated OTP**:
   - Replaces `localhost:6379` Redis and SMTP email sockets with a client-side `localStorage` namespace store (`users`, `otps`, `datasets`, `features`, `models`, `metrics`, `predictions`, `ground_truth`).
   - Includes pre-seeded demo credentials:
     - **DevOps Lead**: `lead@devops.io` / `lead123`
     - **Triage Engineer**: `triage@devops.io` / `triage123`
3. **Python ML Inference → Browser-Side `sabt_web_model.json` + Optional Gemini XAI**:
   - Trained TF-IDF + numeric telemetry weights (`data/sabt_web_model.json`) run directly in the browser with **100% accuracy** on the 30 ground-truth test rows.
   - Removed hardcoded API keys for GitHub Secret Scanning safety; users can optionally add their own Gemini API key via the **Gemini XAI Config** button (stored only in their own browser `localStorage`).
4. **Relative Paths & `.nojekyll`**:
   - All asset links (`./styles.css`, `./app.js`, `./data/...`, `./results/...`) use relative URLs so the app works at `https://<username>.github.io/<repo-name>/`.

---

## Deployment Process on GitHub Pages (Live Link)

### Option A: Deploy via GitHub Web UI (No Git CLI Required)
1. Create a new **Public** repository on [GitHub](https://github.com/new) (e.g., `devops-fault-localization`).
2. Open the repository and click **Add file → Upload files**.
3. Open the `git hub` folder on your computer and drag-and-drop **all contents inside `git hub`** (`index.html`, `styles.css`, `app.js`, `404.html`, `.nojekyll`, `README.md`, `data/`, and `results/`) directly into the repository root.
   - *Important:* Ensure `index.html` is at the root of the repository (not nested inside an extra `git hub/` folder).
4. Click **Commit changes**.
5. Go to **Settings → Pages** in your GitHub repository.
6. Under **Build and deployment → Source**, select **Deploy from a branch**.
7. Under **Branch**, choose **`main`** and folder **`/ (root)`**, then click **Save**.
8. Wait 1–2 minutes and refresh the **Settings → Pages** page — your live link will appear at:
   `https://<your-github-username>.github.io/<your-repo-name>/`

### Option B: Deploy via Git CLI
Run these commands **inside** the `git hub` folder:
```bash
cd "git hub"
git init
git add .
git commit -m "Deploy DevOps Fault Localization web app for GitHub Pages"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo-name>.git
git push -u origin main
```
Then in GitHub: **Settings → Pages → Source: Deploy from a branch → Branch: `main` / `(root)` → Save**.
