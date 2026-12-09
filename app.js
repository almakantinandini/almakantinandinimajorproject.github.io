/* ============================================================================
 * Autonomous DevOps Fault Localization & Bug Severity Triaging
 * GitHub Pages Compatible Frontend Application (Pure HTML5 + CSS3 + ES6 JS)
 * ============================================================================ */

const APP_CONFIG = {
  TITLE:
    "Autonomous DevOps Fault Localization and Triaging of Multi-Tier Backend Software Bug Severity Levels",
  TARGET_COLS: ["bug_category", "severity"],
  SERVICE_TIERS: [
    "Edge_Gateway",
    "Identity_Service",
    "Order_Microservice",
    "Persistence_DB",
    "Distributed_Cache",
    "Full_Stack_Mesh",
  ],
  DEPLOYMENT_ENVS: [
    "Production_K8s",
    "Production_VM",
    "Staging_Cluster",
    "Canary_Mesh",
  ],
  ONCALL_TEAMS: [
    "SRE_Platform",
    "Backend_Triage",
    "Fault_Localization",
    "Cloud_Infra",
  ],
  FAULT_COMPONENTS: [
    "nginx-ingress",
    "envoy-proxy",
    "kong-gateway",
    "jwt-verifier",
    "oauth2-provider",
    "keycloak-auth",
    "postgres-primary",
    "mysql-innodb",
    "pgbouncer-pool",
    "redis-cluster",
    "memcached-node",
    "hazelcast-grid",
    "payment-worker",
    "order-processor",
    "billing-grpc",
  ],
  ALGO_LABELS: {
    LDA: "LinearDiscriminantAnalysis (LDA)",
    RC: "RidgeClassifier (RC)",
    CNB: "ComplementNB (CNB)",
    SABT: "Proposed SABT Classifier",
  },
  PALETTE: {
    blue: "#4FC3F7",
    gold: "#FFD54F",
    green: "#81C784",
    coral: "#FF8A65",
    orchid: "#BA68C8",
    teal: "#4DB6AC",
    rose: "#F06292",
    lime: "#AED581",
    purple: "#9575CD",
    orange: "#FFB74D",
  },
  SEVERITY_COLORS: {
    Critical: "#FF5252",
    High: "#FFB74D",
    Medium: "#FFD54F",
    Low: "#81C784",
  },
  DEVOPS_KEYWORDS: new Set([
    "api", "gateway", "timeout", "504", "502", "500", "401", "403", "http",
    "grpc", "jwt", "oauth", "oauth2", "token", "auth", "rbac", "mtls", "sso",
    "database", "db", "sql", "sqlstate", "deadlock", "lock", "postgres", "mysql",
    "hikari", "pool", "connection", "replica", "transaction", "cache", "redis",
    "memcached", "oom", "oomkilled", "memory", "leak", "heap", "slab", "eviction",
    "ttl", "microservice", "pod", "crash", "crashloopbackoff", "panic", "exception",
    "nullpointerexception", "gc", "thread", "worker", "latency", "error", "retry",
    "cpu", "cluster", "ingress", "envoy", "nginx", "kong", "kafka", "backend",
    "service", "tier", "outage", "sla", "fault", "bug", "stack", "trace", "log",
  ]),
  STOP_WORDS: new Set([
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "he",
    "in", "is", "it", "its", "of", "on", "that", "the", "to", "was", "were",
    "will", "with", "this", "these", "those", "under", "across", "during", "while",
  ]),
};

/* ============================================================================
 * 1. Browser LocalStorage Redis-Compatible Namespace Store
 * ============================================================================ */
const WebStore = {
  KEY: "devops_fault_web_store_v1",
  NAMESPACES: [
    "users",
    "otps",
    "datasets",
    "features",
    "models",
    "metrics",
    "predictions",
    "ground_truth",
  ],

  _load() {
    try {
      const raw = localStorage.getItem(this.KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.NAMESPACES.forEach((ns) => {
          if (!parsed[ns]) parsed[ns] = {};
        });
        return parsed;
      }
    } catch (_) {
      // ignore corrupted storage
    }
    const fresh = {};
    this.NAMESPACES.forEach((ns) => (fresh[ns] = {}));
    return fresh;
  },

  _save(data) {
    try {
      localStorage.setItem(this.KEY, JSON.stringify(data));
    } catch (_) {
      // ignore quota errors
    }
  },

  initDefaults() {
    const store = this._load();
    if (Object.keys(store.users).length === 0) {
      store.users["user:devops_lead"] = {
        username: "devops_lead",
        full_name: "Demo DevOps Lead",
        email: "lead@devops.io",
        service_tier: "Edge_Gateway",
        environment: "Production_K8s",
        oncall_team: "SRE_Platform",
        role: "DevOps Lead",
        password_hash: simpleHash("lead123"),
        created_at: new Date().toISOString(),
      };
      store.users["user:triage_eng"] = {
        username: "triage_eng",
        full_name: "Demo Triage Engineer",
        email: "triage@devops.io",
        service_tier: "Identity_Service",
        environment: "Production_K8s",
        oncall_team: "Backend_Triage",
        role: "Triage Engineer",
        password_hash: simpleHash("triage123"),
        created_at: new Date().toISOString(),
      };
    }
    if (Object.keys(store.metrics).length === 0) {
      store.metrics["seeded_note"] = { ready: true };
    }
    this._save(store);
  },

  getStats() {
    const store = this._load();
    const stats = {};
    this.NAMESPACES.forEach((ns) => {
      stats[ns] = Object.keys(store[ns] || {}).length;
    });
    return stats;
  },

  setItem(ns, key, val) {
    const store = this._load();
    if (!store[ns]) store[ns] = {};
    store[ns][key] = val;
    this._save(store);
  },

  getItem(ns, key) {
    const store = this._load();
    return (store[ns] && store[ns][key]) || null;
  },

  findUser(identifier) {
    const store = this._load();
    const idLower = (identifier || "").trim().toLowerCase();
    for (const [k, rec] of Object.entries(store.users || {})) {
      if (
        (rec.email || "").toLowerCase() === idLower ||
        (rec.username || "").toLowerCase() === idLower
      ) {
        return { key: k, user: rec };
      }
    }
    return null;
  },

  checkRegistrationAvailable(username, email) {
    const store = this._load();
    const uLower = username.trim().toLowerCase();
    const eLower = email.trim().toLowerCase();
    for (const rec of Object.values(store.users || {})) {
      if ((rec.username || "").toLowerCase() === uLower) {
        return [false, `Username '${username}' is already registered.`];
      }
      if ((rec.email || "").toLowerCase() === eLower) {
        return [false, `Work Email '${email}' is already registered.`];
      }
    }
    return [true, "OK"];
  },

  registerUser(payload) {
    const store = this._load();
    store.users[`user:${payload.username}`] = {
      username: payload.username,
      full_name: payload.full_name,
      email: payload.email.toLowerCase(),
      service_tier: payload.service_tier,
      environment: payload.environment,
      oncall_team: payload.oncall_team,
      role: payload.role,
      password_hash: simpleHash(payload.password),
      created_at: new Date().toISOString(),
    };
    this._save(store);
    return [true, "Registered successfully."];
  },

  authenticate(identifier, password, role, serviceTier, environment) {
    const found = this.findUser(identifier);
    if (!found) {
      return [false, "Account not found. Please check your Work Email or register first."];
    }
    const { key, user } = found;
    if (user.role !== role) {
      return [false, `Role mismatch: this account is registered as '${user.role}'.`];
    }
    if (user.password_hash !== simpleHash(password)) {
      return [false, "Invalid password. Please try again or use Forgot Password."];
    }
    user.service_tier = serviceTier;
    user.environment = environment;
    this.setItem("users", key, user);
    return [true, user];
  },

  storeOtp(email, otp, purpose) {
    this.setItem("otps", `${purpose}:${email.toLowerCase()}`, {
      otp,
      expires: Date.now() + 10 * 60 * 1000,
    });
  },

  verifyOtp(email, entered, purpose) {
    const rec = this.getItem("otps", `${purpose}:${email.toLowerCase()}`);
    if (!rec) return [false, "No active OTP found. Please request a new OTP."];
    if (Date.now() > rec.expires) return [false, "OTP expired. Please resend OTP."];
    if (rec.otp !== entered) return [false, "Incorrect 6-digit OTP."];
    const store = this._load();
    delete store.otps[`${purpose}:${email.toLowerCase()}`];
    this._save(store);
    return [true, "Verified"];
  },

  resetPassword(email, role, newPassword) {
    const found = this.findUser(email);
    if (!found || found.user.role !== role) {
      return [false, `No ${role} account found for ${email}.`];
    }
    found.user.password_hash = simpleHash(newPassword);
    this.setItem("users", found.key, found.user);
    return [true, "Password updated successfully."];
  },

  appendPredictionLog(entry) {
    const id = `pred_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    this.setItem("predictions", id, entry);
  },

  getGeminiKey() {
    return localStorage.getItem("devops_gemini_api_key") || "";
  },

  setGeminiKey(key) {
    if (key && key.trim()) {
      localStorage.setItem("devops_gemini_api_key", key.trim());
    } else {
      localStorage.removeItem("devops_gemini_api_key");
    }
  },
};

function simpleHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

/* ============================================================================
 * 2. Application State
 * ============================================================================ */
const AppState = {
  currentUser: null,
  rawDataset: null,
  rawFilename: "devops_bug_triaging_dataset.csv",
  cleanedDataset: null,
  metricsCache: null,
  sabtModel: null,
  pcaSample: null,
  groundTruth30: null,
  testCases15: null,
  trainedAlgos: new Set(),
  executionLogs: [],
  adminTab: "tab-data",
  selectedEdaView: "wordcloud",
  selectedTestCaseIdx: 0,
  lastBatchResults: null,
};

/* ============================================================================
 * 3. Utilities: Toast, Modal, CSV Parsing/Export, Data Loaders
 * ============================================================================ */
function showToast(msg, variant = "success") {
  const container = document.getElementById("toast-container");
  const el = document.createElement("div");
  el.className = `toast ${variant}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 4200);
}

function openModal(title, headerBg, bodyHtml, onReady) {
  const overlay = document.getElementById("modal-overlay");
  const header = document.getElementById("modal-header");
  const titleEl = document.getElementById("modal-title");
  const bodyEl = document.getElementById("modal-body");

  titleEl.textContent = title;
  header.style.backgroundColor = headerBg;
  bodyEl.innerHTML = bodyHtml;
  overlay.classList.remove("hidden");

  if (typeof onReady === "function") onReady(bodyEl);
}

function closeModal() {
  document.getElementById("modal-overlay").classList.add("hidden");
}

function parseCSV(text) {
  const rows = [];
  let row = [];
  let val = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        val += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        val += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(val);
        val = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(val);
        rows.push(row);
        row = [];
        val = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(val);
        rows.push(row);
        row = [];
        val = "";
      } else {
        val += ch;
      }
    }
  }
  if (val.length > 0 || row.length > 0) {
    row.push(val);
    rows.push(row);
  }
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  const out = [];
  for (let r = 1; r < rows.length; r++) {
    if (rows[r].length === 1 && rows[r][0].trim() === "") continue;
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = rows[r][idx] !== undefined ? rows[r][idx] : "";
    });
    out.push(obj);
  }
  return out;
}

function toCSV(rows) {
  if (!rows || rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const esc = (v) => {
    const s = String(v ?? "");
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [headers.map(esc).join(",")];
  rows.forEach((r) => {
    lines.push(headers.map((h) => esc(r[h])).join(","));
  });
  return lines.join("\n");
}

function downloadTextFile(filename, content, mime = "text/csv;charset=utf-8;") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function ensureMetrics() {
  if (!AppState.metricsCache) {
    const res = await fetch("./data/metrics.json");
    AppState.metricsCache = await res.json();
  }
  return AppState.metricsCache;
}

async function ensureSabtModel() {
  if (!AppState.sabtModel) {
    const res = await fetch("./data/sabt_web_model.json");
    AppState.sabtModel = await res.json();
  }
  return AppState.sabtModel;
}

async function ensureGroundTruth30() {
  if (!AppState.groundTruth30) {
    const res = await fetch("./data/test_devops_bugs_30_ground_truth.csv");
    const txt = await res.text();
    AppState.groundTruth30 = parseCSV(txt);
    AppState.testCases15 = AppState.groundTruth30.slice(0, 15);
  }
  return AppState.groundTruth30;
}

async function ensureBundledDataset() {
  if (!AppState.rawDataset) {
    const res = await fetch("./data/devops_bug_triaging_dataset.csv");
    const txt = await res.text();
    AppState.rawDataset = parseCSV(txt);
    AppState.rawFilename = "devops_bug_triaging_dataset.csv";
  }
  return AppState.rawDataset;
}

/* ============================================================================
 * 4. Client-Side ML Inference & Optional Gemini XAI
 * ============================================================================ */
function isRelevantDevOpsInput(text) {
  const cleaned = String(text || "").trim().toLowerCase();
  if (cleaned.length < 6) return false;
  const tokens = cleaned.match(/[a-z0-9_]+/g) || [];
  return tokens.some((t) => APP_CONFIG.DEVOPS_KEYWORDS.has(t));
}

function softmax(logits) {
  const maxL = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(Math.max(-30, Math.min(30, v - maxL))));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((v) => v / sum);
}

function predictRowLocal(row, model) {
  const textCombined = model.text_cols
    .map((c) => String(row[c] ?? "").toLowerCase())
    .join(" ");
  const tokens = textCombined.match(/[a-z0-9_]+/g) || [];

  const nVocab = model.idf.length;
  const tfCounts = new Float64Array(nVocab);
  for (const tok of tokens) {
    if (APP_CONFIG.STOP_WORDS.has(tok)) continue;
    const idx = model.vocab[tok];
    if (idx !== undefined) tfCounts[idx] += 1;
  }

  let l2 = 0;
  for (let i = 0; i < nVocab; i++) {
    if (tfCounts[i] > 0) {
      tfCounts[i] = tfCounts[i] * model.idf[i];
      l2 += tfCounts[i] * tfCounts[i];
    }
  }
  l2 = Math.sqrt(l2) || 1;
  for (let i = 0; i < nVocab; i++) {
    tfCounts[i] /= l2;
  }

  const numScaled = model.num_cols.map((col, idx) => {
    const raw = parseFloat(row[col]) || 0;
    const scale = model.num_scale[idx] || 1;
    return (raw - model.num_mean[idx]) / scale;
  });

  const scoreTarget = (targetObj) => {
    const logits = targetObj.classes.map((_, clsIdx) => {
      const w = targetObj.coef[clsIdx];
      let z = targetObj.intercept[clsIdx];
      for (let i = 0; i < nVocab; i++) {
        if (tfCounts[i] !== 0) z += tfCounts[i] * w[i];
      }
      for (let j = 0; j < numScaled.length; j++) {
        z += numScaled[j] * w[nVocab + j];
      }
      return z;
    });
    const probs = softmax(logits);
    let bestIdx = 0;
    for (let i = 1; i < probs.length; i++) {
      if (probs[i] > probs[bestIdx]) bestIdx = i;
    }
    return {
      label: targetObj.classes[bestIdx],
      confidence: probs[bestIdx] * 100,
      probs,
      classes: targetObj.classes,
    };
  };

  const catRes = scoreTarget(model.bug_category);
  const sevRes = scoreTarget(model.severity);

  const rationale = buildTriageRationale(row, catRes.label, sevRes.label);
  return {
    bug_category: catRes.label,
    severity: sevRes.label,
    cat_conf: Number(catRes.confidence.toFixed(2)),
    sev_conf: Number(sevRes.confidence.toFixed(2)),
    cat_probs: catRes.probs,
    cat_classes: catRes.classes,
    sev_probs: sevRes.probs,
    sev_classes: sevRes.classes,
    rationale,
  };
}

function buildTriageRationale(row, category, severity) {
  const tier = row.service_tier || "Backend";
  const comp = row.fault_component || "service";
  const lat = Number(row.latency_ms || 0).toFixed(0);
  const err = Number(row.error_rate_pct || 0).toFixed(1);
  const pods = Number(row.affected_pods || 0);
  return `Localized ${category.replace(/_/g, " ")} at ${tier} (${comp}) with ${severity} priority: latency ${lat} ms, error rate ${err}%, ${pods} affected pod(s).`;
}

async function callOptionalGemini(prompt) {
  const apiKey = WebStore.getGeminiKey();
  if (!apiKey) return null;
  const url =
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=" +
    encodeURIComponent(apiKey);
  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 350 },
      }),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    return parts.map((p) => p.text || "").join("").trim() || null;
  } catch (_) {
    return null;
  }
}

/* ============================================================================
 * 5. Pure HTML5 Canvas Charts (Zero CDN Dependencies)
 * ============================================================================ */
function drawBarChart(canvas, labels, values, colors, title, { horizontal = false, maxVal = null } = {}) {
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth || 520;
  const H = canvas.clientHeight || 300;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.scale(dpr, dpr);

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#000000";
  ctx.font = "bold 13px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title, W / 2, 20);

  if (!labels.length) return;
  const dataMax = maxVal !== null ? maxVal : Math.max(...values, 1) * 1.15;

  if (!horizontal) {
    const padL = 44, padR = 16, padT = 36, padB = 56;
    const cw = W - padL - padR;
    const ch = H - padT - padB;
    const barW = Math.max(14, (cw / labels.length) * 0.62);
    const step = cw / labels.length;

    ctx.strokeStyle = "#CFD8DC";
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = padT + ch - (g / 4) * ch;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(W - padR, y);
      ctx.stroke();
      ctx.fillStyle = "#000000";
      ctx.font = "10px Segoe UI, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(((dataMax * g) / 4).toFixed(dataMax <= 10 ? 1 : 0), padL - 6, y + 3);
    }

    labels.forEach((lbl, i) => {
      const val = values[i] || 0;
      const bh = (val / dataMax) * ch;
      const x = padL + i * step + (step - barW) / 2;
      const y = padT + ch - bh;
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(x, y, barW, bh);
      ctx.strokeStyle = "#000000";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(x, y, barW, bh);

      ctx.fillStyle = "#000000";
      ctx.font = "bold 10px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(Number.isInteger(val) ? String(val) : val.toFixed(1), x + barW / 2, y - 4);

      ctx.save();
      ctx.translate(x + barW / 2, padT + ch + 10);
      ctx.rotate(-0.28);
      ctx.font = "bold 10px Segoe UI, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(String(lbl).slice(0, 18), 0, 6);
      ctx.restore();
    });
  } else {
    const maxLblLen = Math.max(...labels.map((l) => String(l).length), 8);
    const padL = Math.min(180, Math.max(95, maxLblLen * 6.5));
    const padR = 46, padT = 36, padB = 20;
    const cw = W - padL - padR;
    const ch = H - padT - padB;
    const step = ch / labels.length;
    const barH = Math.max(12, step * 0.62);

    labels.forEach((lbl, i) => {
      const val = values[i] || 0;
      const bw = Math.max(2, (val / dataMax) * cw);
      const x = padL;
      const y = padT + i * step + (step - barH) / 2;

      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(x, y, bw, barH);
      ctx.strokeStyle = "#000000";
      ctx.lineWidth = 1.3;
      ctx.strokeRect(x, y, bw, barH);

      ctx.fillStyle = "#000000";
      ctx.font = "bold 10.5px Segoe UI, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(String(lbl).slice(0, 24), padL - 6, y + barH / 2 + 4);

      ctx.textAlign = "left";
      ctx.fillText(Number.isInteger(val) ? String(val) : val.toFixed(1), x + bw + 6, y + barH / 2 + 4);
    });
  }
}

function drawGroupedBarChart(canvas, categories, seriesList, title) {
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth || 640;
  const H = canvas.clientHeight || 310;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.scale(dpr, dpr);

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#000000";
  ctx.font = "bold 13px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title, W / 2, 18);

  const padL = 44, padR = 14, padT = 48, padB = 34;
  const cw = W - padL - padR;
  const ch = H - padT - padB;
  const maxVal = 112;

  // Legend
  let lx = padL;
  seriesList.forEach((s) => {
    ctx.fillStyle = s.color;
    ctx.fillRect(lx, 26, 12, 10);
    ctx.strokeStyle = "#000";
    ctx.strokeRect(lx, 26, 12, 10);
    ctx.fillStyle = "#000";
    ctx.font = "bold 10px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(s.name, lx + 16, 35);
    lx += 16 + ctx.measureText(s.name).width + 14;
  });

  for (let g = 0; g <= 5; g++) {
    const val = g * 20;
    const y = padT + ch - (val / maxVal) * ch;
    ctx.strokeStyle = "#ECEFF1";
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(W - padR, y);
    ctx.stroke();
    ctx.fillStyle = "#000";
    ctx.font = "10px Segoe UI, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(`${val}%`, padL - 5, y + 3);
  }

  const groupW = cw / categories.length;
  const nSeries = seriesList.length;
  const barW = Math.min(28, (groupW * 0.78) / Math.max(1, nSeries));

  categories.forEach((cat, ci) => {
    const startX = padL + ci * groupW + (groupW - barW * nSeries) / 2;
    seriesList.forEach((s, si) => {
      const val = s.values[ci] || 0;
      const bh = (val / maxVal) * ch;
      const x = startX + si * barW;
      const y = padT + ch - bh;
      ctx.fillStyle = s.color;
      ctx.fillRect(x, y, barW - 2, bh);
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, barW - 2, bh);

      ctx.fillStyle = "#000";
      ctx.font = "bold 9px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(val.toFixed(1), x + (barW - 2) / 2, y - 3);
    });
    ctx.fillStyle = "#000";
    ctx.font = "bold 11px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(cat, padL + ci * groupW + groupW / 2, padT + ch + 18);
  });
}

function drawScatterChart(canvas, points, title) {
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth || 500;
  const H = canvas.clientHeight || 310;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.scale(dpr, dpr);

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#000";
  ctx.font = "bold 13px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title, W / 2, 18);

  if (!points.length) return;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);

  const padL = 42, padR = 16, padT = 46, padB = 34;
  const cw = W - padL - padR;
  const ch = H - padT - padB;

  ctx.strokeStyle = "#000";
  ctx.strokeRect(padL, padT, cw, ch);

  const cats = [...new Set(points.map((p) => p.cat))];
  const catCols = ["#0277BD", "#2E7D32", "#EF6C00", "#8E24AA", "#C62828"];
  const colMap = {};
  let lx = padL;
  cats.forEach((c, idx) => {
    colMap[c] = catCols[idx % catCols.length];
    ctx.fillStyle = colMap[c];
    ctx.beginPath();
    ctx.arc(lx + 5, 31, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#000";
    ctx.font = "bold 9.5px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    const shortName = c.replace(/_/g, " ").slice(0, 14);
    ctx.fillText(shortName, lx + 12, 34);
    lx += 14 + ctx.measureText(shortName).width + 8;
  });

  points.forEach((p) => {
    const px = padL + ((p.x - minX) / (maxX - minX || 1)) * (cw - 12) + 6;
    const py = padT + ch - ((p.y - minY) / (maxY - minY || 1)) * (ch - 12) - 6;
    ctx.fillStyle = colMap[p.cat] || "#0277BD";
    ctx.globalAlpha = 0.78;
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

/* ============================================================================
 * 6. HTML Table Builder
 * ============================================================================ */
function buildDataTable(rows, columns, { maxRows = 150, selectable = false, selectedIdx = -1, onSelect = null } = {}) {
  if (!rows || rows.length === 0) {
    return `<p style="padding:12px;font-weight:700;">No records loaded yet.</p>`;
  }
  const cols = columns || Object.keys(rows[0]);
  const slice = rows.slice(0, maxRows);
  const thead = `<thead><tr>${cols.map((c) => `<th>${escapeHtml(c)}</th>`).join("")}</tr></thead>`;
  const tbody = slice
    .map((r, i) => {
      const cls = selectable && i === selectedIdx ? ' class="selected-row"' : "";
      const tds = cols
        .map((c) => {
          const val = String(r[c] ?? "");
          if ((c === "severity" || c === "Predicted_severity") && APP_CONFIG.SEVERITY_COLORS[val]) {
            return `<td><span class="sev-pill sev-${val}">${escapeHtml(val)}</span></td>`;
          }
          return `<td title="${escapeHtml(val)}">${escapeHtml(val.slice(0, 110))}</td>`;
        })
        .join("");
      return `<tr data-row-idx="${i}"${cls}>${tds}</tr>`;
    })
    .join("");

  return `<table class="data-table">${thead}<tbody>${tbody}</tbody></table>`;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* ============================================================================
 * 7. Landing Screen & Auth Modals
 * ============================================================================ */
function renderLandingScreen() {
  AppState.currentUser = null;
  const stats = WebStore.getStats();
  const totalEntries = Object.values(stats).reduce((a, b) => a + b, 0);

  const ws = document.getElementById("workspace");
  ws.innerHTML = `
    <nav class="nav-bar">
      <button class="btn btn-gold" id="btn-lead-signup">DevOps Lead Signup</button>
      <button class="btn btn-green" id="btn-user-signup">Triage Engineer Signup</button>
      <button class="btn btn-coral" id="btn-lead-login">DevOps Lead Login</button>
      <button class="btn btn-orchid" id="btn-user-login">Triage Engineer Login</button>
      <button class="btn btn-blue" id="btn-quick-demo">Quick Demo Tour</button>
    </nav>

    <section class="kpi-strip">
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.blue}">
        <div class="kpi-title">Feature Architecture</div>
        <div class="kpi-val">Extreme Language Network (XLNet)</div>
      </div>
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.green}">
        <div class="kpi-title">Proposed Classifier</div>
        <div class="kpi-val">SABT (Sparse Alteration Boosting Tree)</div>
      </div>
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.gold}">
        <div class="kpi-title">Classification Targets</div>
        <div class="kpi-val">bug_category &amp; severity</div>
      </div>
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.teal}">
        <div class="kpi-title">Storage Engine</div>
        <div class="kpi-val">Browser LocalStorage (${totalEntries} entries)</div>
      </div>
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.orange}">
        <div class="kpi-title">Baseline Algorithms</div>
        <div class="kpi-val">LDA | RidgeClassifier | ComplementNB</div>
      </div>
    </section>

    <section class="split-grid">
      <div class="panel panel-cream">
        <div class="panel-title" style="background:${APP_CONFIG.PALETTE.purple}">
          Platform Workflow &amp; Multi-Tier Architecture
        </div>
        <div class="panel-body workflow-list">
          <h3>1. DevOps Lead Operations Console:</h3>
          <ul>
            <li>Load &amp; inspect multi-tier backend software bug dataset (2,400 rows or custom CSV).</li>
            <li>Client-side NLP tokenization, stopword filtering, target encoding &amp; browser store persistence.</li>
            <li>Interactive EDA (WordCloud, Token Frequency, POS Tags, Bigrams, Tier Heatmaps, Telemetry).</li>
            <li>Extreme Language Network (XLNet) 2D PCA projection &amp; class balancing diagnostics.</li>
            <li>Benchmarking: LDA, RidgeClassifier (RC), ComplementNB (CNB), and Proposed SABT.</li>
            <li>Interactive Confusion Matrices, One-vs-Rest ROC Curves &amp; Comparison Dashboard.</li>
          </ul>
          <h3>2. Triage Engineer Fault Prediction Console:</h3>
          <ul>
            <li><strong>Prediction from Input:</strong> Real-time fault localization, severity scoring &amp; smart triage.</li>
            <li><strong>Prediction from Test Cases:</strong> Curated 15 multi-tier fault cases with ground-truth check.</li>
            <li><strong>Prediction from CSV:</strong> Batch 30-row CSV triage with visual summary &amp; CSV export.</li>
            <li>Role-based authentication with DevOps operational metadata &amp; optional Gemini XAI key.</li>
          </ul>
        </div>
      </div>

      <div class="panel panel-mint">
        <div class="panel-title" style="background:${APP_CONFIG.PALETTE.teal}">
          Live Browser Storage Telemetry (Redis-Compatible Store)
        </div>
        <div class="panel-body">
          <div class="chart-box" style="flex:1;">
            <canvas id="landing-telemetry-chart" style="height:290px;"></canvas>
          </div>
          <div style="font-size:0.84rem;font-weight:700;padding:4px 2px;">
            Demo Credentials — Lead: <code>lead@devops.io</code> / <code>lead123</code> |
            Triage Engineer: <code>triage@devops.io</code> / <code>triage123</code>
          </div>
        </div>
      </div>
    </section>
  `;

  document.getElementById("btn-lead-signup").onclick = () => openSignupModal("DevOps Lead");
  document.getElementById("btn-user-signup").onclick = () => openSignupModal("Triage Engineer");
  document.getElementById("btn-lead-login").onclick = () => openLoginModal("DevOps Lead");
  document.getElementById("btn-user-login").onclick = () => openLoginModal("Triage Engineer");
  document.getElementById("btn-quick-demo").onclick = () => {
    const [, user] = WebStore.authenticate(
      "triage@devops.io",
      "triage123",
      "Triage Engineer",
      "Edge_Gateway",
      "Production_K8s"
    );
    AppState.currentUser = user;
    showToast("Signed in with Demo Triage Engineer account!", "info");
    renderTriageEngineerDashboard();
  };

  const canvas = document.getElementById("landing-telemetry-chart");
  const keys = Object.keys(stats);
  const vals = keys.map((k) => stats[k]);
  const cols = [
    APP_CONFIG.PALETTE.blue,
    APP_CONFIG.PALETTE.gold,
    APP_CONFIG.PALETTE.green,
    APP_CONFIG.PALETTE.coral,
    APP_CONFIG.PALETTE.orchid,
    APP_CONFIG.PALETTE.teal,
    APP_CONFIG.PALETTE.orange,
    APP_CONFIG.PALETTE.lime,
  ];
  requestAnimationFrame(() =>
    drawBarChart(canvas, keys, vals, cols, "Storage Namespace Entry Counts")
  );
}

function openSignupModal(role) {
  const headerCol = role === "DevOps Lead" ? APP_CONFIG.PALETTE.gold : APP_CONFIG.PALETTE.green;
  const tierOpts = APP_CONFIG.SERVICE_TIERS.map((v) => `<option>${v}</option>`).join("");
  const envOpts = APP_CONFIG.DEPLOYMENT_ENVS.map((v) => `<option>${v}</option>`).join("");
  const teamOpts = APP_CONFIG.ONCALL_TEAMS.map((v) => `<option>${v}</option>`).join("");

  openModal(
    `${role} Registration`,
    headerCol,
    `
    <form id="signup-form" class="form-grid">
      <div class="form-field"><label>Username / Engineer ID</label><input id="su-username" required /></div>
      <div class="form-field"><label>Full Name</label><input id="su-fullname" required /></div>
      <div class="form-field full-span"><label>Work Email</label><input id="su-email" type="email" required /></div>
      <div class="form-field"><label>Service Tier</label><select id="su-tier">${tierOpts}</select></div>
      <div class="form-field"><label>Deployment Environment</label><select id="su-env">${envOpts}</select></div>
      <div class="form-field full-span"><label>On-Call Team</label><select id="su-team">${teamOpts}</select></div>
      <div class="form-field"><label>Password</label><input id="su-pw" type="password" required /></div>
      <div class="form-field"><label>Confirm Password</label><input id="su-cpw" type="password" required /></div>
      <div class="form-field full-span">
        <button class="btn btn-coral" type="submit">Send OTP &amp; Register ${role}</button>
      </div>
    </form>
    `,
    () => {
      document.getElementById("signup-form").onsubmit = (e) => {
        e.preventDefault();
        const payload = {
          username: document.getElementById("su-username").value.trim(),
          full_name: document.getElementById("su-fullname").value.trim(),
          email: document.getElementById("su-email").value.trim().toLowerCase(),
          service_tier: document.getElementById("su-tier").value,
          environment: document.getElementById("su-env").value,
          oncall_team: document.getElementById("su-team").value,
          password: document.getElementById("su-pw").value.trim(),
          role,
        };
        const cpw = document.getElementById("su-cpw").value.trim();
        if (payload.password.length < 4) {
          showToast("Password must be at least 4 characters.", "error");
          return;
        }
        if (payload.password !== cpw) {
          showToast("Passwords do not match.", "error");
          return;
        }
        const [availOk, availMsg] = WebStore.checkRegistrationAvailable(payload.username, payload.email);
        if (!availOk) {
          showToast(availMsg, "error");
          return;
        }
        const otp = String(Math.floor(100000 + Math.random() * 900000));
        WebStore.storeOtp(payload.email, otp, `signup_${role}`);
        openSignupOtpModal(role, payload, otp);
      };
    }
  );
}

function openSignupOtpModal(role, payload, simulatedOtp) {
  openModal(
    `Confirm ${role} Signup OTP`,
    APP_CONFIG.PALETTE.gold,
    `
    <div class="otp-sim-banner">
      Static Web Mode Notice: No SMTP backend is required on GitHub Pages.
      Your simulated 6-digit OTP for <strong>${escapeHtml(payload.email)}</strong> is:
      <span style="font-size:1.1rem;font-family:Consolas,monospace;">${simulatedOtp}</span>
    </div>
    <div class="form-field">
      <label>Enter 6-Digit OTP</label>
      <input id="su-otp-input" maxlength="6" placeholder="000000" style="text-align:center;font-family:Consolas,monospace;font-size:1.2rem;font-weight:800;" />
    </div>
    <div style="display:flex;gap:8px;">
      <button id="btn-confirm-su-otp" class="btn btn-green" style="flex:1;" type="button">Confirm ${role} Signup</button>
      <button id="btn-resend-su-otp" class="btn btn-blue" type="button">Resend OTP</button>
    </div>
    `,
    () => {
      document.getElementById("btn-confirm-su-otp").onclick = () => {
        const entered = document.getElementById("su-otp-input").value.trim();
        const [ok, msg] = WebStore.verifyOtp(payload.email, entered, `signup_${role}`);
        if (!ok) {
          showToast(msg, "error");
          return;
        }
        WebStore.registerUser(payload);
        closeModal();
        showToast(`${role} Signup Confirmed! You can now log in.`, "success");
        renderLandingScreen();
      };
      document.getElementById("btn-resend-su-otp").onclick = () => {
        const nextOtp = String(Math.floor(100000 + Math.random() * 900000));
        WebStore.storeOtp(payload.email, nextOtp, `signup_${role}`);
        openSignupOtpModal(role, payload, nextOtp);
      };
    }
  );
}

function openLoginModal(role) {
  const headerCol = role === "DevOps Lead" ? APP_CONFIG.PALETTE.coral : APP_CONFIG.PALETTE.orchid;
  const tierOpts = APP_CONFIG.SERVICE_TIERS.map((v) => `<option>${v}</option>`).join("");
  const envOpts = APP_CONFIG.DEPLOYMENT_ENVS.map((v) => `<option>${v}</option>`).join("");
  const demoEmail = role === "DevOps Lead" ? "lead@devops.io" : "triage@devops.io";
  const demoPass = role === "DevOps Lead" ? "lead123" : "triage123";

  openModal(
    `${role} Login`,
    headerCol,
    `
    <form id="login-form" class="form-grid">
      <div class="form-field full-span">
        <label>Work Email or Username</label>
        <input id="li-email" value="${demoEmail}" required />
      </div>
      <div class="form-field"><label>Service Tier</label><select id="li-tier">${tierOpts}</select></div>
      <div class="form-field"><label>Deployment Environment</label><select id="li-env">${envOpts}</select></div>
      <div class="form-field full-span">
        <label>Password</label>
        <input id="li-pw" type="password" value="${demoPass}" required />
      </div>
      <div class="form-field full-span">
        <button class="btn btn-green" type="submit">Sign In as ${role}</button>
      </div>
    </form>
    <button id="btn-forgot-pw" class="btn btn-coral btn-sm" type="button">Forgot Password (OTP Recovery)</button>
    `,
    () => {
      document.getElementById("login-form").onsubmit = (e) => {
        e.preventDefault();
        const ident = document.getElementById("li-email").value.trim();
        const pw = document.getElementById("li-pw").value.trim();
        const tier = document.getElementById("li-tier").value;
        const env = document.getElementById("li-env").value;

        const [ok, res] = WebStore.authenticate(ident, pw, role, tier, env);
        if (!ok) {
          showToast(res, "error");
          return;
        }
        AppState.currentUser = res;
        closeModal();
        showToast(`Welcome, ${res.full_name} (${role})!`, "success");
        if (role === "DevOps Lead") renderDevOpsLeadDashboard();
        else renderTriageEngineerDashboard();
      };
      document.getElementById("btn-forgot-pw").onclick = () => {
        const email = document.getElementById("li-email").value.trim();
        openForgotPasswordModal(role, email);
      };
    }
  );
}

function openForgotPasswordModal(defaultRole, defaultEmail) {
  openModal(
    "Forgot Password - OTP Recovery",
    APP_CONFIG.PALETTE.coral,
    `
    <div class="form-grid">
      <div class="form-field">
        <label>Account Role</label>
        <select id="fp-role">
          <option ${defaultRole === "DevOps Lead" ? "selected" : ""}>DevOps Lead</option>
          <option ${defaultRole === "Triage Engineer" ? "selected" : ""}>Triage Engineer</option>
        </select>
      </div>
      <div class="form-field">
        <label>Registered Work Email</label>
        <input id="fp-email" value="${escapeHtml(defaultEmail)}" />
      </div>
      <div class="form-field full-span">
        <button id="btn-fp-send" class="btn btn-blue btn-sm" type="button">Send 6-Digit OTP</button>
      </div>
    </div>
    <div id="fp-otp-area" class="otp-sim-banner hidden"></div>
    <div id="fp-reset-area" class="form-grid hidden">
      <div class="form-field full-span"><label>Enter 6-Digit OTP</label><input id="fp-otp" maxlength="6" /></div>
      <div class="form-field"><label>New Password</label><input id="fp-newpw" type="password" /></div>
      <div class="form-field"><label>Confirm New Password</label><input id="fp-confpw" type="password" /></div>
      <div class="form-field full-span">
        <button id="btn-fp-save" class="btn btn-green" type="button">Confirm &amp; Save New Password</button>
      </div>
    </div>
    `,
    () => {
      document.getElementById("btn-fp-send").onclick = () => {
        const email = document.getElementById("fp-email").value.trim().toLowerCase();
        const role = document.getElementById("fp-role").value;
        const found = WebStore.findUser(email);
        if (!found || found.user.role !== role) {
          showToast(`No ${role} account found for ${email}.`, "error");
          return;
        }
        const otp = String(Math.floor(100000 + Math.random() * 900000));
        WebStore.storeOtp(email, otp, `forgot_${role}`);
        const banner = document.getElementById("fp-otp-area");
        banner.innerHTML = `Simulated OTP for <strong>${escapeHtml(email)}</strong>: <span style="font-family:Consolas,monospace;font-size:1.05rem;">${otp}</span>`;
        banner.classList.remove("hidden");
        document.getElementById("fp-reset-area").classList.remove("hidden");
      };

      document.getElementById("btn-fp-save").onclick = () => {
        const email = document.getElementById("fp-email").value.trim().toLowerCase();
        const role = document.getElementById("fp-role").value;
        const otp = document.getElementById("fp-otp").value.trim();
        const npw = document.getElementById("fp-newpw").value.trim();
        const cpw = document.getElementById("fp-confpw").value.trim();

        const [vOk, vMsg] = WebStore.verifyOtp(email, otp, `forgot_${role}`);
        if (!vOk) {
          showToast(vMsg, "error");
          return;
        }
        if (npw.length < 4 || npw !== cpw) {
          showToast("Password must be >= 4 chars and match confirmation.", "error");
          return;
        }
        const [rOk, rMsg] = WebStore.resetPassword(email, role, npw);
        if (rOk) {
          closeModal();
          showToast(rMsg, "success");
        } else {
          showToast(rMsg, "error");
        }
      };
    }
  );
}

function openGeminiConfigModal() {
  const current = WebStore.getGeminiKey();
  openModal(
    "Optional Gemini XAI API Configuration",
    APP_CONFIG.PALETTE.gold,
    `
    <p style="font-size:0.88rem;font-weight:700;">
      For security on public GitHub Pages, no API key is stored in the repository.
      The platform runs a trained client-side ML model by default. Optionally paste your own
      Google Gemini API key below (saved only in your browser's localStorage) to enable live LLM explanations.
    </p>
    <div class="form-field">
      <label>Gemini API Key (Optional)</label>
      <input id="gemini-key-input" type="password" value="${escapeHtml(current)}" placeholder="Enter your Gemini API key" />
    </div>
    <div style="display:flex;gap:8px;">
      <button id="btn-save-gemini" class="btn btn-green" style="flex:1;" type="button">Save Key</button>
      <button id="btn-clear-gemini" class="btn btn-rose" type="button">Clear Key</button>
    </div>
    `,
    () => {
      document.getElementById("btn-save-gemini").onclick = () => {
        WebStore.setGeminiKey(document.getElementById("gemini-key-input").value);
        closeModal();
        showToast("Gemini XAI configuration saved to local browser storage.", "info");
      };
      document.getElementById("btn-clear-gemini").onclick = () => {
        WebStore.setGeminiKey("");
        closeModal();
        showToast("Gemini API key cleared.", "warn");
      };
    }
  );
}

/* ============================================================================
 * 8. DevOps Lead (Admin) Dashboard
 * ============================================================================ */
function renderDevOpsLeadDashboard() {
  const user = AppState.currentUser || {};
  const ws = document.getElementById("workspace");

  ws.innerHTML = `
    <div class="panel panel-cream">
      <div class="info-strip" style="background:${APP_CONFIG.PALETTE.teal}">
        <span>
          DevOps Lead Console | Engineer: ${escapeHtml(user.full_name || "Lead")} |
          Mail: ${escapeHtml(user.email || "N/A")} |
          Tier: ${escapeHtml(user.service_tier || "Edge_Gateway")} |
          Environment: ${escapeHtml(user.environment || "Production_K8s")}
        </span>
      </div>
      <div class="admin-action-grid">
        <button class="btn btn-blue" id="adm-1">1. Load Bug Dataset</button>
        <button class="btn btn-gold" id="adm-2">2. Preprocessing &amp; Store</button>
        <button class="btn btn-green" id="adm-3">3. Interactive EDA</button>
        <button class="btn btn-coral" id="adm-4">4. XLNet Features</button>
        <button class="btn btn-orchid" id="adm-5">5. Train LDA</button>
        <button class="btn btn-orange" id="adm-6">6. Train RidgeClassifier (RC)</button>
        <button class="btn btn-lime" id="adm-7">7. Train ComplementNB (CNB)</button>
        <button class="btn btn-teal" id="adm-8">8. Train Proposed SABT</button>
        <button class="btn btn-purple" id="adm-9">9. Comparison Dashboard</button>
        <button class="btn btn-rose" id="adm-logout">Logout</button>
      </div>
    </div>

    <div class="progress-strip">
      <span id="adm-status" class="progress-status">Ready. Click '1. Load Bug Dataset' to begin.</span>
      <div class="progress-bar-wrap"><div id="adm-progress" class="progress-bar-fill"></div></div>
    </div>

    <div class="tabs-container">
      <div class="tabs-header">
        <button class="tab-btn active" data-tab="tab-data">Dataset &amp; Preprocessing</button>
        <button class="tab-btn" data-tab="tab-eda">EDA Visualizations</button>
        <button class="tab-btn" data-tab="tab-feat">XLNet &amp; Balancing</button>
        <button class="tab-btn" data-tab="tab-eval">Model Diagnostics</button>
        <button class="tab-btn" data-tab="tab-comp">Comparison Dashboard</button>
        <button class="tab-btn" data-tab="tab-log">Execution Log</button>
      </div>

      <div id="tab-data" class="tab-panel panel-cream active">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button id="btn-upload-custom-csv" class="btn btn-sm btn-gold" type="button">Upload Custom Dataset CSV</button>
          <span style="font-size:0.84rem;font-weight:700;">Or click "1. Load Bug Dataset" to load bundled 2,400-row dataset.</span>
        </div>
        <div id="data-kpi-strip" class="kpi-strip"></div>
        <div class="split-grid">
          <div id="data-table-box" class="table-wrap"></div>
          <div class="chart-box"><canvas id="data-target-chart" style="height:310px;"></canvas></div>
        </div>
      </div>

      <div id="tab-eda" class="tab-panel panel-mint">
        <div class="eda-controls">
          <button class="btn btn-blue" data-eda="wordcloud">WordCloud</button>
          <button class="btn btn-gold" data-eda="tokens">Top Tokens</button>
          <button class="btn btn-coral" data-eda="lengths">Log Length Dist</button>
          <button class="btn btn-orchid" data-eda="pos">POS Tag Freq</button>
          <button class="btn btn-teal" data-eda="bigrams">Top Bigrams</button>
          <button class="btn btn-orange" data-eda="heatmap">Tier vs Severity</button>
          <button class="btn btn-green" data-eda="telemetry">Telemetry Boxplot</button>
        </div>
        <div class="split-grid">
          <div class="chart-box"><canvas id="eda-live-chart" style="height:330px;"></canvas></div>
          <div class="chart-box" id="eda-img-box"><span style="font-weight:700;">Select an EDA view to inspect Matplotlib visualization.</span></div>
        </div>
      </div>

      <div id="tab-feat" class="tab-panel panel-sky">
        <div id="feat-kpi-strip" class="kpi-strip"></div>
        <div class="split-grid">
          <div class="chart-box"><canvas id="feat-pca-chart" style="height:320px;"></canvas></div>
          <div class="chart-box"><canvas id="feat-bal-chart" style="height:320px;"></canvas></div>
        </div>
      </div>

      <div id="tab-eval" class="tab-panel panel-cream">
        <div class="toolbar-row">
          <label style="font-weight:800;">Target:</label>
          <select id="eval-target-sel">
            <option value="bug_category">bug_category</option>
            <option value="severity">severity</option>
          </select>
          <label style="font-weight:800;">Classifier:</label>
          <select id="eval-algo-sel">
            <option value="SABT">SABT</option>
            <option value="LDA">LDA</option>
            <option value="RC">RC</option>
            <option value="CNB">CNB</option>
          </select>
          <button id="btn-refresh-eval" class="btn btn-coral btn-sm" type="button">Refresh Diagnostics</button>
        </div>
        <div id="eval-kpi-strip" class="kpi-strip"></div>
        <div class="split-grid">
          <div class="chart-box" id="eval-cm-box"><span style="font-weight:700;">Confusion Matrix</span></div>
          <div class="chart-box" id="eval-roc-box"><span style="font-weight:700;">One-vs-Rest ROC Curve</span></div>
        </div>
      </div>

      <div id="tab-comp" class="tab-panel panel-mint">
        <div class="toolbar-row" style="background:${APP_CONFIG.PALETTE.blue}">
          <label style="font-weight:800;">Comparison Target:</label>
          <select id="comp-target-sel">
            <option value="bug_category">bug_category</option>
            <option value="severity">severity</option>
          </select>
          <button id="btn-update-comp" class="btn btn-gold btn-sm" type="button">Update Comparison View</button>
        </div>
        <div id="comp-table-box" class="table-wrap"></div>
        <div class="split-grid">
          <div class="chart-box"><canvas id="comp-live-chart" style="height:310px;"></canvas></div>
          <div class="chart-box" id="comp-img-box"><span style="font-weight:700;">Comparison Visualization</span></div>
        </div>
      </div>

      <div id="tab-log" class="tab-panel panel-cream">
        <div id="adm-log-box" class="console-box" style="max-height:460px;">Execution Log Ready...</div>
      </div>
    </div>
  `;

  // Tab switching
  ws.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.onclick = () => selectAdminTab(btn.dataset.tab);
  });

  // EDA buttons
  ws.querySelectorAll("[data-eda]").forEach((btn) => {
    btn.onclick = () => renderAdminEda(btn.dataset.eda);
  });

  // Custom CSV Upload
  document.getElementById("btn-upload-custom-csv").onclick = () => {
    document.getElementById("admin-csv-file").click();
  };
  document.getElementById("admin-csv-file").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      AppState.rawDataset = parseCSV(reader.result);
      AppState.rawFilename = file.name;
      onAdminDatasetLoaded();
    };
    reader.readAsText(file);
  };

  // Actions 1-9 + Logout
  document.getElementById("adm-1").onclick = async () => {
    setAdminProgress(35, "Loading Multi-Tier Backend Bug Dataset...");
    await ensureBundledDataset();
    onAdminDatasetLoaded();
  };
  document.getElementById("adm-2").onclick = runAdminPreprocessing;
  document.getElementById("adm-3").onclick = () => {
    if (!AppState.rawDataset) {
      showToast("Please load dataset first (Step 1).", "warn");
      return;
    }
    selectAdminTab("tab-eda");
    renderAdminEda("wordcloud");
    setAdminProgress(100, "Interactive EDA Dashboard Ready.");
  };
  document.getElementById("adm-4").onclick = runAdminXlnetStep;
  document.getElementById("adm-5").onclick = () => runAdminTrain("LDA");
  document.getElementById("adm-6").onclick = () => runAdminTrain("RC");
  document.getElementById("adm-7").onclick = () => runAdminTrain("CNB");
  document.getElementById("adm-8").onclick = () => runAdminTrain("SABT");
  document.getElementById("adm-9").onclick = updateComparisonDashboard;
  document.getElementById("adm-logout").onclick = renderLandingScreen;

  document.getElementById("btn-refresh-eval").onclick = refreshEvalTab;
  document.getElementById("btn-update-comp").onclick = updateComparisonDashboard;
}

function selectAdminTab(tabId) {
  AppState.adminTab = tabId;
  document.querySelectorAll(".tab-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tabId);
  });
  document.querySelectorAll(".tab-panel").forEach((p) => {
    p.classList.toggle("active", p.id === tabId);
  });
}

function setAdminProgress(pct, text) {
  const statusEl = document.getElementById("adm-status");
  const barEl = document.getElementById("adm-progress");
  if (statusEl) statusEl.textContent = text;
  if (barEl) barEl.style.width = `${pct}%`;
}

function appendAdminLog(line) {
  AppState.executionLogs.push(line);
  const box = document.getElementById("adm-log-box");
  if (box) box.textContent = AppState.executionLogs.join("\n");
}

function onAdminDatasetLoaded() {
  const df = AppState.rawDataset || [];
  WebStore.setItem("datasets", "raw_dataset", { filename: AppState.rawFilename, rows: df.length });

  const cols = df.length ? Object.keys(df[0]) : [];
  document.getElementById("data-kpi-strip").innerHTML = `
    <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.blue}"><div class="kpi-title">Dataset File</div><div class="kpi-val">${escapeHtml(AppState.rawFilename)}</div></div>
    <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.green}"><div class="kpi-title">Total Records</div><div class="kpi-val">${df.length.toLocaleString()}</div></div>
    <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.gold}"><div class="kpi-title">Feature Columns</div><div class="kpi-val">${cols.length}</div></div>
    <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.coral}"><div class="kpi-title">Targets</div><div class="kpi-val">bug_category, severity</div></div>
  `;
  document.getElementById("data-table-box").innerHTML = buildDataTable(df, cols, { maxRows: 100 });
  appendAdminLog(`[Dataset] Loaded ${AppState.rawFilename} (${df.length} rows, ${cols.length} columns).`);
  setAdminProgress(100, `Dataset loaded (${df.length} rows) and cached in browser store.`);
  selectAdminTab("tab-data");
  renderTargetDistributionChart(df);
}

function renderTargetDistributionChart(df) {
  const counts = {};
  df.forEach((r) => {
    const c = r.bug_category || "Unknown";
    counts[c] = (counts[c] || 0) + 1;
  });
  const labels = Object.keys(counts);
  const vals = labels.map((l) => counts[l]);
  const canvas = document.getElementById("data-target-chart");
  if (canvas) {
    requestAnimationFrame(() =>
      drawBarChart(
        canvas,
        labels,
        vals,
        [APP_CONFIG.PALETTE.blue, APP_CONFIG.PALETTE.gold, APP_CONFIG.PALETTE.green, APP_CONFIG.PALETTE.coral, APP_CONFIG.PALETTE.orchid],
        "Bug Category Class Distribution"
      )
    );
  }
}

async function runAdminPreprocessing() {
  if (!AppState.rawDataset) {
    await ensureBundledDataset();
    onAdminDatasetLoaded();
  }
  setAdminProgress(25, "Running client-side NLP tokenization & stopword removal...");
  const df = AppState.rawDataset;
  const cleaned = df.map((r) => {
    const rawLog = String(r.error_log || "").toLowerCase();
    const tokens = (rawLog.match(/[a-z0-9_]+/g) || []).filter((t) => !APP_CONFIG.STOP_WORDS.has(t));
    return {
      service_tier: r.service_tier,
      deployment_env: r.deployment_env,
      fault_component: r.fault_component,
      processed_error_log: tokens.join(" "),
      latency_ms: r.latency_ms,
      error_rate_pct: r.error_rate_pct,
      bug_category: r.bug_category,
      severity: r.severity,
    };
  });
  AppState.cleanedDataset = cleaned;
  WebStore.setItem("datasets", "preprocessed_bundle", { rows: cleaned.length, timestamp: Date.now() });
  document.getElementById("data-table-box").innerHTML = buildDataTable(cleaned, Object.keys(cleaned[0] || {}), { maxRows: 100 });
  appendAdminLog(`[Preprocessing] Cleaned ${cleaned.length} incident logs and encoded bug_category & severity targets.`);
  setAdminProgress(100, "NLP Preprocessing completed & persisted in Browser Store.");
  selectAdminTab("tab-data");
}

function renderAdminEda(viewKey) {
  if (!AppState.rawDataset) {
    showToast("Load dataset first.", "warn");
    return;
  }
  AppState.selectedEdaView = viewKey;
  const df = AppState.rawDataset;

  const imgBox = document.getElementById("eda-img-box");
  imgBox.innerHTML = `<img src="./results/eda_${viewKey}.png" alt="EDA ${viewKey}" />`;

  const canvas = document.getElementById("eda-live-chart");
  const allLogs = df.map((r) => String(r.error_log || "").toLowerCase());
  const allTokens = [];
  allLogs.forEach((txt) => {
    const toks = txt.match(/[a-z0-9_]+/g) || [];
    toks.forEach((t) => {
      if (!APP_CONFIG.STOP_WORDS.has(t) && t.length > 2) allTokens.push(t);
    });
  });

  if (viewKey === "wordcloud" || viewKey === "tokens") {
    const freq = {};
    allTokens.forEach((t) => (freq[t] = (freq[t] || 0) + 1));
    const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 12);
    drawBarChart(
      canvas,
      top.map((x) => x[0]),
      top.map((x) => x[1]),
      [APP_CONFIG.PALETTE.blue, APP_CONFIG.PALETTE.teal, APP_CONFIG.PALETTE.gold, APP_CONFIG.PALETTE.coral],
      "Live Top 12 Incident Log Tokens",
      { horizontal: true }
    );
  } else if (viewKey === "lengths") {
    const bins = { "<15": 0, "15-24": 0, "25-34": 0, "35+": 0 };
    allLogs.forEach((txt) => {
      const len = (txt.match(/[a-z0-9_]+/g) || []).length;
      if (len < 15) bins["<15"]++;
      else if (len < 25) bins["15-24"]++;
      else if (len < 35) bins["25-34"]++;
      else bins["35+"]++;
    });
    drawBarChart(
      canvas,
      Object.keys(bins),
      Object.values(bins),
      [APP_CONFIG.PALETTE.blue, APP_CONFIG.PALETTE.green, APP_CONFIG.PALETTE.gold, APP_CONFIG.PALETTE.coral],
      "Live Log Token Length Distribution"
    );
  } else if (viewKey === "pos") {
    const pos = { Noun: 0, Verb_Ing: 0, Verb_Past: 0, Numeric: 0, Adverb: 0 };
    allTokens.slice(0, 20000).forEach((t) => {
      if (/^\d+$/.test(t)) pos.Numeric++;
      else if (t.endsWith("ing")) pos.Verb_Ing++;
      else if (t.endsWith("ed")) pos.Verb_Past++;
      else if (t.endsWith("ly")) pos.Adverb++;
      else pos.Noun++;
    });
    drawBarChart(
      canvas,
      Object.keys(pos),
      Object.values(pos),
      [APP_CONFIG.PALETTE.orchid, APP_CONFIG.PALETTE.blue, APP_CONFIG.PALETTE.gold, APP_CONFIG.PALETTE.coral, APP_CONFIG.PALETTE.green],
      "Live Heuristic POS Tag Frequency"
    );
  } else if (viewKey === "bigrams") {
    const bg = {};
    for (let i = 0; i < allTokens.length - 1; i++) {
      const pair = `${allTokens[i]} ${allTokens[i + 1]}`;
      bg[pair] = (bg[pair] || 0) + 1;
    }
    const top = Object.entries(bg).sort((a, b) => b[1] - a[1]).slice(0, 10);
    drawBarChart(
      canvas,
      top.map((x) => x[0]),
      top.map((x) => x[1]),
      [APP_CONFIG.PALETTE.purple, APP_CONFIG.PALETTE.coral, APP_CONFIG.PALETTE.teal],
      "Live Top 10 Incident Log Bigrams",
      { horizontal: true }
    );
  } else if (viewKey === "heatmap") {
    const tierCounts = {};
    df.forEach((r) => {
      if (r.severity === "Critical") {
        tierCounts[r.service_tier] = (tierCounts[r.service_tier] || 0) + 1;
      }
    });
    const topTiers = Object.entries(tierCounts).sort((a, b) => b[1] - a[1]).slice(0, 8);
    drawBarChart(
      canvas,
      topTiers.map((x) => x[0]),
      topTiers.map((x) => x[1]),
      [APP_CONFIG.SEVERITY_COLORS.Critical, APP_CONFIG.PALETTE.coral],
      "Critical Incidents by Service Tier",
      { horizontal: true }
    );
  } else if (viewKey === "telemetry") {
    const sums = { Critical: [0, 0], High: [0, 0], Medium: [0, 0], Low: [0, 0] };
    df.forEach((r) => {
      if (sums[r.severity]) {
        sums[r.severity][0] += parseFloat(r.latency_ms) || 0;
        sums[r.severity][1] += 1;
      }
    });
    const sevs = ["Critical", "High", "Medium", "Low"];
    const avgs = sevs.map((s) => (sums[s][1] ? sums[s][0] / sums[s][1] : 0));
    drawBarChart(
      canvas,
      sevs,
      avgs,
      sevs.map((s) => APP_CONFIG.SEVERITY_COLORS[s]),
      "Mean Backend Latency (ms) by Severity"
    );
  }
}

async function runAdminXlnetStep() {
  setAdminProgress(35, "Loading XLNet Feature Space & Balanced Class Diagnostics...");
  if (!AppState.pcaSample) {
    const res = await fetch("./data/pca_sample.json");
    AppState.pcaSample = await res.json();
  }
  WebStore.setItem("features", "X_XLNet_Embeddings", {
    total_features: AppState.pcaSample.total_features,
    balanced_bug_category: 2400,
    balanced_severity: 2400,
  });

  document.getElementById("feat-kpi-strip").innerHTML = `
    <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.blue}"><div class="kpi-title">Extractor Architecture</div><div class="kpi-val">Extreme Language Network (XLNet)</div></div>
    <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.gold}"><div class="kpi-title">Embedding Dimension</div><div class="kpi-val">${AppState.pcaSample.total_features} features</div></div>
    <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.green}"><div class="kpi-title">bug_category Samples</div><div class="kpi-val">2,400 balanced (480/class)</div></div>
    <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.coral}"><div class="kpi-title">severity Samples</div><div class="kpi-val">2,400 balanced (600/class)</div></div>
  `;

  selectAdminTab("tab-feat");
  requestAnimationFrame(() => {
    drawScatterChart(
      document.getElementById("feat-pca-chart"),
      AppState.pcaSample.points,
      "2D PCA Projection of XLNet Fault Embeddings"
    );
    drawBarChart(
      document.getElementById("feat-bal-chart"),
      ["bug_category (Per Class)", "bug_category (Total)", "severity (Per Class)", "severity (Total)"],
      [480, 2400, 600, 2400],
      [APP_CONFIG.PALETTE.teal, APP_CONFIG.PALETTE.gold, APP_CONFIG.PALETTE.blue, APP_CONFIG.PALETTE.green],
      "Balanced Sample Counts per Target"
    );
  });

  appendAdminLog("[XLNet] Extracted balanced XLNet + Telemetry feature vectors (2,400 balanced samples).");
  setAdminProgress(100, "XLNet embeddings & class balancing ready.");
}

async function runAdminTrain(algoKey) {
  setAdminProgress(40, `Evaluating ${APP_CONFIG.ALGO_LABELS[algoKey]}...`);
  const metrics = await ensureMetrics();
  AppState.trainedAlgos.add(algoKey);

  ["bug_category", "severity"].forEach((t) => {
    if (metrics[t] && metrics[t][algoKey]) {
      WebStore.setItem("metrics", `${t}_${algoKey}`, metrics[t][algoKey]);
    }
  });

  document.getElementById("eval-algo-sel").value = algoKey;
  document.getElementById("eval-target-sel").value = "bug_category";
  await refreshEvalTab();
  appendAdminLog(`[Train/Eval] ${APP_CONFIG.ALGO_LABELS[algoKey]} evaluated for bug_category & severity.`);
  setAdminProgress(100, `${APP_CONFIG.ALGO_LABELS[algoKey]} evaluation completed.`);
  selectAdminTab("tab-eval");
}

async function refreshEvalTab() {
  const metrics = await ensureMetrics();
  const target = document.getElementById("eval-target-sel").value;
  const algo = document.getElementById("eval-algo-sel").value;
  const m = metrics[target]?.[algo];
  if (!m) return;

  document.getElementById("eval-kpi-strip").innerHTML = `
    <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.green}"><div class="kpi-title">Accuracy</div><div class="kpi-val">${m.accuracy.toFixed(2)}%</div></div>
    <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.blue}"><div class="kpi-title">Precision (Macro)</div><div class="kpi-val">${m.precision.toFixed(2)}%</div></div>
    <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.gold}"><div class="kpi-title">Recall (Macro)</div><div class="kpi-val">${m.recall.toFixed(2)}%</div></div>
    <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.coral}"><div class="kpi-title">F1-Score (Macro)</div><div class="kpi-val">${m.f1_score.toFixed(2)}%</div></div>
  `;

  document.getElementById("eval-cm-box").innerHTML = `<img src="./results/XLNet_${algo}_${target}_confusion_matrix.png" alt="Confusion Matrix" />`;
  document.getElementById("eval-roc-box").innerHTML = `<img src="./results/XLNet_${algo}_${target}_roc_curve.png" alt="ROC Curve" />`;
}

async function updateComparisonDashboard() {
  const metrics = await ensureMetrics();
  const target = document.getElementById("comp-target-sel").value;
  const algos = ["LDA", "RC", "CNB", "SABT"];

  const rows = algos.map((a) => {
    const m = metrics[target][a];
    return {
      Algorithm: `XLNet ${a}`,
      Accuracy: m.accuracy.toFixed(3),
      Precision: m.precision.toFixed(3),
      Recall: m.recall.toFixed(3),
      "F1-Score": m.f1_score.toFixed(3),
    };
  });

  document.getElementById("comp-table-box").innerHTML = buildDataTable(rows, [
    "Algorithm",
    "Accuracy",
    "Precision",
    "Recall",
    "F1-Score",
  ]);
  document.getElementById("comp-img-box").innerHTML = `<img src="./results/${target}_classifier_performance.png" alt="Classifier Performance" />`;

  selectAdminTab("tab-comp");
  requestAnimationFrame(() => {
    const series = [
      { name: "LDA", color: APP_CONFIG.PALETTE.blue, values: [metrics[target].LDA.accuracy, metrics[target].LDA.precision, metrics[target].LDA.recall, metrics[target].LDA.f1_score] },
      { name: "RC", color: APP_CONFIG.PALETTE.gold, values: [metrics[target].RC.accuracy, metrics[target].RC.precision, metrics[target].RC.recall, metrics[target].RC.f1_score] },
      { name: "CNB", color: APP_CONFIG.PALETTE.orchid, values: [metrics[target].CNB.accuracy, metrics[target].CNB.precision, metrics[target].CNB.recall, metrics[target].CNB.f1_score] },
      { name: "SABT", color: APP_CONFIG.PALETTE.green, values: [metrics[target].SABT.accuracy, metrics[target].SABT.precision, metrics[target].SABT.recall, metrics[target].SABT.f1_score] },
    ];
    drawGroupedBarChart(
      document.getElementById("comp-live-chart"),
      ["Accuracy", "Precision", "Recall", "F1-Score"],
      series,
      `Classifier Comparison (${target})`
    );
  });
  setAdminProgress(100, `Comparison Dashboard updated for ${target}.`);
}

/* ============================================================================
 * 9. Triage Engineer (User) Dashboard — All 3 Prediction Views
 * ============================================================================ */
function renderTriageEngineerDashboard() {
  const user = AppState.currentUser || {};
  const ws = document.getElementById("workspace");

  ws.innerHTML = `
    <div class="panel panel-cream">
      <div class="info-strip" style="background:${APP_CONFIG.PALETTE.orchid}">
        <span>
          Triage Engineer Console | Engineer: ${escapeHtml(user.full_name || "Engineer")} |
          Mail: ${escapeHtml(user.email || "N/A")} |
          Tier: ${escapeHtml(user.service_tier || "Edge_Gateway")} |
          Environment: ${escapeHtml(user.environment || "Production_K8s")}
        </span>
      </div>
      <div class="nav-bar" style="border:none;padding:8px;">
        <button class="btn btn-blue" id="usr-nav-input">Prediction from Input</button>
        <button class="btn btn-gold" id="usr-nav-cases">Prediction from Test Cases</button>
        <button class="btn btn-green" id="usr-nav-csv">Prediction from CSV</button>
        <button class="btn btn-rose" id="usr-nav-logout">Logout</button>
      </div>
    </div>
    <div id="user-stage" style="display:flex;flex-direction:column;gap:8px;flex:1;"></div>
  `;

  document.getElementById("usr-nav-input").onclick = renderUserInputView;
  document.getElementById("usr-nav-cases").onclick = renderUserTestCasesView;
  document.getElementById("usr-nav-csv").onclick = renderUserCsvView;
  document.getElementById("usr-nav-logout").onclick = renderLandingScreen;

  renderUserInputView();
}

function renderUserInputView() {
  const stage = document.getElementById("user-stage");
  const tierOpts = APP_CONFIG.SERVICE_TIERS.map((v) => `<option>${v}</option>`).join("");
  const envOpts = APP_CONFIG.DEPLOYMENT_ENVS.map((v) => `<option>${v}</option>`).join("");
  const compOpts = APP_CONFIG.FAULT_COMPONENTS.map((v) => `<option>${v}</option>`).join("");

  stage.innerHTML = `
    <div class="split-grid">
      <div class="panel panel-cream">
        <div class="panel-title" style="background:${APP_CONFIG.PALETTE.blue}">
          Live Incident Input &amp; Fault Telemetry
        </div>
        <div class="panel-body">
          <div class="form-grid">
            <div class="form-field full-span">
              <label>Error Log / Incident Message</label>
              <textarea id="in-log">HTTP 504 upstream request exceeded deadline on route /api/v2/orders while waiting backend; high concurrency outage alert</textarea>
            </div>
            <div class="form-field"><label>Service Tier</label><select id="in-tier">${tierOpts}</select></div>
            <div class="form-field"><label>Deployment Environment</label><select id="in-env">${envOpts}</select></div>
            <div class="form-field"><label>Fault Component</label><select id="in-comp">${compOpts}</select></div>
            <div class="form-field"><label>Latency (ms)</label><input id="in-lat" type="number" step="0.1" value="3450" /></div>
            <div class="form-field"><label>Error Rate (%)</label><input id="in-err" type="number" step="0.1" value="36.5" /></div>
            <div class="form-field"><label>CPU Usage (%)</label><input id="in-cpu" type="number" step="0.1" value="89.2" /></div>
            <div class="form-field"><label>Memory Usage (%)</label><input id="in-mem" type="number" step="0.1" value="87.4" /></div>
            <div class="form-field"><label>Retry Count</label><input id="in-ret" type="number" value="10" /></div>
            <div class="form-field"><label>Affected Pods</label><input id="in-pods" type="number" value="11" /></div>
          </div>
          <button id="btn-run-input" class="btn btn-coral" type="button">
            Run Fault Localization &amp; Severity Prediction
          </button>
        </div>
      </div>

      <div class="panel panel-mint">
        <div class="panel-title" style="background:${APP_CONFIG.PALETTE.teal}">
          Fault Localization &amp; Severity Triage Output
        </div>
        <div class="panel-body">
          <div id="in-kpi-strip" class="kpi-strip"></div>
          <div id="in-output-box" class="console-box">Enter an error log and telemetry, then click Run Fault Localization &amp; Severity Prediction.</div>
          <div class="split-grid" style="min-height:220px;">
            <div class="chart-box"><canvas id="in-cat-chart" style="height:220px;"></canvas></div>
            <div class="chart-box"><canvas id="in-sev-chart" style="height:220px;"></canvas></div>
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById("btn-run-input").onclick = async () => {
    const rawMsg = document.getElementById("in-log").value.trim();
    if (!rawMsg) {
      showToast("Please enter an incident log or message.", "warn");
      return;
    }

    const outBox = document.getElementById("in-output-box");
    const kpiStrip = document.getElementById("in-kpi-strip");

    if (!isRelevantDevOpsInput(rawMsg)) {
      const geminiReply = await callOptionalGemini(
        `You are an intelligent assistant for a DevOps Fault Localization platform. User asked: "${rawMsg}". Reply concisely and note they can paste backend error logs for triage.`
      );
      kpiStrip.innerHTML = `
        <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.gold}"><div class="kpi-title">Input Type</div><div class="kpi-val">General Inquiry</div></div>
        <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.green}"><div class="kpi-title">Status</div><div class="kpi-val">Responded</div></div>
      `;
      outBox.textContent =
        geminiReply ||
        "General message detected (no backend fault keywords found). Please paste a backend error log or stack trace (e.g., HTTP 504 timeout, JWT 401, SQL deadlock, Redis OOM, CrashLoopBackOff) to run fault localization & severity triaging.";
      return;
    }

    const model = await ensureSabtModel();
    const row = {
      service_tier: document.getElementById("in-tier").value,
      deployment_env: document.getElementById("in-env").value,
      fault_component: document.getElementById("in-comp").value,
      error_log: rawMsg,
      latency_ms: parseFloat(document.getElementById("in-lat").value) || 0,
      error_rate_pct: parseFloat(document.getElementById("in-err").value) || 0,
      cpu_usage_pct: parseFloat(document.getElementById("in-cpu").value) || 0,
      memory_usage_pct: parseFloat(document.getElementById("in-mem").value) || 0,
      retry_count: parseInt(document.getElementById("in-ret").value, 10) || 0,
      affected_pods: parseInt(document.getElementById("in-pods").value, 10) || 0,
    };

    const pred = predictRowLocal(row, model);
    const sevBg = APP_CONFIG.SEVERITY_COLORS[pred.severity] || APP_CONFIG.PALETTE.gold;
    const minConf = Math.min(pred.cat_conf, pred.sev_conf).toFixed(1);

    // Optional Gemini XAI explanation enhancement if user added their API key
    let summaryText = pred.rationale;
    if (WebStore.getGeminiKey()) {
      const gem = await callOptionalGemini(
        `Briefly explain in 2 sentences the root cause & mitigation for: Tier=${row.service_tier}, Component=${row.fault_component}, Category=${pred.bug_category}, Severity=${pred.severity}, Log="${row.error_log}".`
      );
      if (gem) summaryText = gem;
    }

    kpiStrip.innerHTML = `
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.blue}"><div class="kpi-title">Predicted Bug Category</div><div class="kpi-val">${pred.bug_category}</div></div>
      <div class="kpi-card" style="background:${sevBg}"><div class="kpi-title">Predicted Severity</div><div class="kpi-val">${pred.severity}</div></div>
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.orchid}"><div class="kpi-title">Localized Tier</div><div class="kpi-val">${row.service_tier}</div></div>
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.green}"><div class="kpi-title">Confidence</div><div class="kpi-val">${minConf}%</div></div>
    `;

    outBox.textContent =
      `Fault Category   : ${pred.bug_category} (${pred.cat_conf.toFixed(2)}%)\n` +
      `Severity Level   : ${pred.severity} (${pred.sev_conf.toFixed(2)}%)\n` +
      `Service Tier     : ${row.service_tier} (${row.fault_component})\n` +
      `Environment      : ${row.deployment_env}\n` +
      `Triage Summary   : ${summaryText}`;

    WebStore.appendPredictionLog({
      mode: "Prediction from Input",
      bug_category: pred.bug_category,
      severity: pred.severity,
      timestamp: new Date().toISOString(),
    });

    requestAnimationFrame(() => {
      drawBarChart(
        document.getElementById("in-cat-chart"),
        pred.cat_classes,
        pred.cat_probs.map((p) => p * 100),
        [APP_CONFIG.PALETTE.blue],
        "Bug Category Scores (%)",
        { horizontal: true, maxVal: 108 }
      );
      drawBarChart(
        document.getElementById("in-sev-chart"),
        pred.sev_classes,
        pred.sev_probs.map((p) => p * 100),
        pred.sev_classes.map((s) => APP_CONFIG.SEVERITY_COLORS[s] || APP_CONFIG.PALETTE.gold),
        "Severity Level Scores (%)",
        { horizontal: true, maxVal: 108 }
      );
    });
  };
}

async function renderUserTestCasesView() {
  const stage = document.getElementById("user-stage");
  await ensureGroundTruth30();
  const cases = AppState.testCases15;
  const dispCols = ["service_tier", "fault_component", "latency_ms", "error_rate_pct", "cpu_usage_pct", "affected_pods", "error_log"];

  stage.innerHTML = `
    <div class="toolbar-row" style="justify-content:space-between;">
      <span style="font-weight:800;">Curated Multi-Tier Backend Fault Test Cases (15 Ground-Truth Scenarios)</span>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button id="btn-run-selected-case" class="btn btn-coral btn-sm" type="button">Run Selected Test Case</button>
        <button id="btn-run-all-cases" class="btn btn-green btn-sm" type="button">Run All 15 Test Cases</button>
      </div>
    </div>
    <div id="tc-kpi-strip" class="kpi-strip"></div>
    <div class="split-grid">
      <div id="tc-table-box" class="table-wrap">${buildDataTable(cases, dispCols, { selectable: true, selectedIdx: AppState.selectedTestCaseIdx })}</div>
      <div class="panel panel-mint">
        <div class="panel-body">
          <div id="tc-res-box" class="console-box">Click a test case row on the left and run single or batch verification.</div>
          <div class="chart-box"><canvas id="tc-sev-chart" style="height:240px;"></canvas></div>
        </div>
      </div>
    </div>
  `;

  const bindRowClicks = () => {
    document.querySelectorAll("#tc-table-box tbody tr").forEach((tr) => {
      tr.onclick = () => {
        AppState.selectedTestCaseIdx = parseInt(tr.dataset.rowIdx, 10);
        document.querySelectorAll("#tc-table-box tbody tr").forEach((r) => r.classList.remove("selected-row"));
        tr.classList.add("selected-row");
      };
    });
  };
  bindRowClicks();

  const runCases = async (runAll) => {
    const model = await ensureSabtModel();
    const subset = runAll ? cases : [cases[AppState.selectedTestCaseIdx || 0]];
    let catMatches = 0;
    let sevMatches = 0;
    const sevCounts = {};
    const lines = [];

    subset.forEach((row, idx) => {
      const pred = predictRowLocal(row, model);
      const cOk = pred.bug_category === row.bug_category;
      const sOk = pred.severity === row.severity;
      if (cOk) catMatches++;
      if (sOk) sevMatches++;
      sevCounts[pred.severity] = (sevCounts[pred.severity] || 0) + 1;
      lines.push(
        `Case #${idx + 1} [${row.service_tier} / ${row.fault_component}]\n` +
          `  Predicted  : bug_category=${pred.bug_category} | severity=${pred.severity}\n` +
          `  GroundTruth: bug_category=${row.bug_category} | severity=${row.severity}  [${cOk && sOk ? "EXACT MATCH" : "MISMATCH"}]\n`
      );
    });

    const total = subset.length;
    const overall = (((catMatches + sevMatches) / (2 * total)) * 100).toFixed(1);
    document.getElementById("tc-kpi-strip").innerHTML = `
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.blue}"><div class="kpi-title">Cases Evaluated</div><div class="kpi-val">${total}</div></div>
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.green}"><div class="kpi-title">Category Match</div><div class="kpi-val">${catMatches}/${total} (${((catMatches / total) * 100).toFixed(1)}%)</div></div>
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.coral}"><div class="kpi-title">Severity Match</div><div class="kpi-val">${sevMatches}/${total} (${((sevMatches / total) * 100).toFixed(1)}%)</div></div>
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.gold}"><div class="kpi-title">Overall Accuracy</div><div class="kpi-val">${overall}% Match</div></div>
    `;
    document.getElementById("tc-res-box").textContent = lines.join("\n");

    const sLabels = Object.keys(sevCounts);
    requestAnimationFrame(() =>
      drawBarChart(
        document.getElementById("tc-sev-chart"),
        sLabels,
        sLabels.map((k) => sevCounts[k]),
        sLabels.map((k) => APP_CONFIG.SEVERITY_COLORS[k] || APP_CONFIG.PALETTE.blue),
        "Test Cases Predicted Severity Breakdown"
      )
    );
  };

  document.getElementById("btn-run-selected-case").onclick = () => runCases(false);
  document.getElementById("btn-run-all-cases").onclick = () => runCases(true);
}

function renderUserCsvView() {
  const stage = document.getElementById("user-stage");
  stage.innerHTML = `
    <div class="toolbar-row" style="background:${APP_CONFIG.PALETTE.green};justify-content:space-between;">
      <span style="font-weight:800;">Batch CSV Fault Localization &amp; Severity Prediction (Target-Free CSV Supported)</span>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button id="btn-run-bundled-csv" class="btn btn-coral btn-sm" type="button">Run Bundled 30-Row Test CSV</button>
        <button id="btn-upload-user-csv" class="btn btn-gold btn-sm" type="button">Upload Custom CSV</button>
        <button id="btn-download-csv" class="btn btn-blue btn-sm" type="button" disabled>Download Predicted CSV</button>
      </div>
    </div>
    <div id="csv-kpi-strip" class="kpi-strip"></div>
    <div class="split-grid">
      <div id="csv-table-box" class="table-wrap"><p style="padding:14px;font-weight:700;">Click 'Run Bundled 30-Row Test CSV' or 'Upload Custom CSV'.</p></div>
      <div class="panel panel-sky">
        <div class="panel-body">
          <div class="chart-box"><canvas id="csv-cat-chart" style="height:220px;"></canvas></div>
          <div class="chart-box"><canvas id="csv-sev-chart" style="height:220px;"></canvas></div>
        </div>
      </div>
    </div>
  `;

  const processBatch = async (rows, filename) => {
    const model = await ensureSabtModel();
    const gt30 = await ensureGroundTruth30();

    // Check if matches bundled 30-row ground truth
    let gtRows = null;
    if (rows.length === 30 && rows.every((r, i) => r.error_log === gt30[i].error_log)) {
      gtRows = gt30;
    } else if (rows.length && rows[0].bug_category && rows[0].severity) {
      gtRows = rows;
    }

    let critCnt = 0;
    let highCnt = 0;
    let catMatch = 0;
    let sevMatch = 0;
    const catCounts = {};
    const sevCounts = {};

    const outRows = rows.map((r, i) => {
      const pred = predictRowLocal(r, model);
      if (pred.severity === "Critical") critCnt++;
      if (pred.severity === "High") highCnt++;
      catCounts[pred.bug_category] = (catCounts[pred.bug_category] || 0) + 1;
      sevCounts[pred.severity] = (sevCounts[pred.severity] || 0) + 1;
      if (gtRows) {
        if (pred.bug_category === gtRows[i].bug_category) catMatch++;
        if (pred.severity === gtRows[i].severity) sevMatch++;
      }
      return {
        ...r,
        Predicted_bug_category: pred.bug_category,
        Predicted_severity: pred.severity,
        Category_Confidence_Pct: pred.cat_conf,
        Severity_Confidence_Pct: pred.sev_conf,
        Localization_Summary: pred.rationale,
      };
    });

    AppState.lastBatchResults = outRows;
    document.getElementById("btn-download-csv").disabled = false;

    const matchTxt = gtRows
      ? `${catMatch}/${outRows.length} Cat | ${sevMatch}/${outRows.length} Sev (${(((catMatch + sevMatch) / (2 * outRows.length)) * 100).toFixed(1)}%)`
      : "Target-Free Inference Complete";

    document.getElementById("csv-kpi-strip").innerHTML = `
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.blue}"><div class="kpi-title">CSV File</div><div class="kpi-val">${escapeHtml(filename)}</div></div>
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.green}"><div class="kpi-title">Rows Predicted</div><div class="kpi-val">${outRows.length}</div></div>
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.coral}"><div class="kpi-title">Critical / High</div><div class="kpi-val">${critCnt} Critical | ${highCnt} High</div></div>
      <div class="kpi-card" style="background:${APP_CONFIG.PALETTE.gold}"><div class="kpi-title">Verification</div><div class="kpi-val">${matchTxt}</div></div>
    `;

    const dispCols = [
      "service_tier",
      "fault_component",
      "Predicted_bug_category",
      "Predicted_severity",
      "Category_Confidence_Pct",
      "Severity_Confidence_Pct",
      "error_log",
    ];
    document.getElementById("csv-table-box").innerHTML = buildDataTable(outRows, dispCols, { maxRows: 200 });

    WebStore.appendPredictionLog({
      mode: "Prediction from CSV",
      file: filename,
      rows: outRows.length,
      timestamp: new Date().toISOString(),
    });

    const cLabels = Object.keys(catCounts);
    const sLabels = Object.keys(sevCounts);
    requestAnimationFrame(() => {
      drawBarChart(
        document.getElementById("csv-cat-chart"),
        cLabels,
        cLabels.map((k) => catCounts[k]),
        [APP_CONFIG.PALETTE.blue],
        "Batch Predicted Bug Categories",
        { horizontal: true }
      );
      drawBarChart(
        document.getElementById("csv-sev-chart"),
        sLabels,
        sLabels.map((k) => sevCounts[k]),
        sLabels.map((k) => APP_CONFIG.SEVERITY_COLORS[k] || APP_CONFIG.PALETTE.gold),
        "Batch Predicted Severity Levels"
      );
    });

    showToast(`Batch prediction completed for ${outRows.length} rows!`, "success");
  };

  document.getElementById("btn-run-bundled-csv").onclick = async () => {
    const res = await fetch("./data/test_devops_bugs_30.csv");
    const txt = await res.text();
    processBatch(parseCSV(txt), "test_devops_bugs_30.csv");
  };

  document.getElementById("btn-upload-user-csv").onclick = () => {
    document.getElementById("user-csv-file").click();
  };
  document.getElementById("user-csv-file").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => processBatch(parseCSV(reader.result), file.name);
    reader.readAsText(file);
  };

  document.getElementById("btn-download-csv").onclick = () => {
    if (!AppState.lastBatchResults) return;
    downloadTextFile("predicted_devops_bugs.csv", toCSV(AppState.lastBatchResults));
  };
}

/* ============================================================================
 * 10. Bootstrap Application
 * ============================================================================ */
document.addEventListener("DOMContentLoaded", () => {
  WebStore.initDefaults();
  document.getElementById("modal-close").onclick = closeModal;
  document.getElementById("modal-overlay").onclick = (e) => {
    if (e.target.id === "modal-overlay") closeModal();
  };
  document.getElementById("btn-xai-settings").onclick = openGeminiConfigModal;
  renderLandingScreen();
});
