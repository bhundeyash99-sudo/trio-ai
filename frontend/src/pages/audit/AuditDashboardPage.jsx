import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  GitBranch,
  GitCompare,
  Globe,
  Loader2,
  Play,
  ShieldCheck
} from 'lucide-react';
import { auditApi, getStoredAuditSession, saveAuditSession } from '../../services/auditApi.js';
import { AuditAuthBanner, AuditAuthGate } from '../../components/audit/AuditAuthGate.jsx';

const AUDIT_CATEGORIES = [
  { id: 'SECURITY', label: 'Security (20 pts)' },
  { id: 'PERFORMANCE', label: 'Performance (15 pts)' },
  { id: 'CODE_QUALITY', label: 'Code Quality (15 pts)' },
  { id: 'API_ENGINEERING', label: 'API Engineering (10 pts)' },
  { id: 'DATABASE_ENGINEERING', label: 'Database (10 pts)' },
  { id: 'RELIABILITY_LOAD', label: 'Reliability & Load (10 pts)' },
  { id: 'TESTING_QA', label: 'Testing & QA (10 pts)' },
  { id: 'ACCESSIBILITY_UX', label: 'Accessibility (5 pts)' },
  { id: 'SEO_BEST_PRACTICES', label: 'SEO & Best Practices (5 pts)' }
];

const MODES = [
  { id: 'LIVE_WEBSITE', label: 'Mode A: Live Website Audit', desc: 'URL headers, DOM, performance, links, SEO & passive checks' },
  { id: 'SOURCE_CODE', label: 'Mode B: Source Code Audit', desc: 'Git repo or ZIP upload: secrets, SQLi, APIs, DB schemas, tests' },
  { id: 'FULL_PRODUCTION', label: 'Mode C: Full Production Audit', desc: 'Combined live target inspection + source code & AI review' }
];

export function AuditDashboardPage() {
  const navigate = useNavigate();
  const [session, setSession] = useState(() => getStoredAuditSession());
  const [audits, setAudits] = useState([]);
  const [loadingList, setLoadingList] = useState(false);

  const [projectName, setProjectName] = useState('');
  const [mode, setMode] = useState('LIVE_WEBSITE');
  const [targetUrl, setTargetUrl] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [zipFileName, setZipFileName] = useState('');
  const [zipBase64, setZipBase64] = useState('');
  const [selectedCategories, setSelectedCategories] = useState(AUDIT_CATEGORIES.map((c) => c.id));
  const [includeAiReview, setIncludeAiReview] = useState(true);
  const [activeSecurityAuthorized, setActiveSecurityAuthorized] = useState(false);
  const [loadEnabled, setLoadEnabled] = useState(false);
  const [loadAuthorized, setLoadAuthorized] = useState(false);
  const [loadProfile, setLoadProfile] = useState('BASELINE');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!session?.token) return;
    setLoadingList(true);
    auditApi
      .listAudits()
      .then((res) => setAudits(res.audits || []))
      .catch((err) => {
        if (err.status === 401) {
          saveAuditSession(null);
          setSession(null);
        } else {
          setError(err.message);
        }
      })
      .finally(() => setLoadingList(false));
  }, [session?.token]);

  const handleZipChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('ZIP archive exceeds 10 MB browser upload limit.');
      return;
    }
    setError('');
    setZipFileName(file.name);
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    setZipBase64(btoa(binary));
  };

  const toggleCategory = (catId) => {
    setSelectedCategories((prev) =>
      prev.includes(catId) ? prev.filter((c) => c !== catId) : [...prev, catId]
    );
  };

  const handleStartAudit = async (e) => {
    e.preventDefault();
    if (selectedCategories.length === 0) {
      setError('Select at least one audit category.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await auditApi.createAudit({
        projectName: projectName || undefined,
        mode,
        targetUrl: targetUrl.trim(),
        repoUrl: repoUrl.trim(),
        zipBase64: zipBase64 || undefined,
        selectedCategories,
        options: {
          includeAiReview,
          activeSecurityAuthorized,
          loadTest: {
            enabled: loadEnabled,
            authorizedConfirmed: loadAuthorized,
            profile: loadProfile
          }
        }
      });
      navigate(`/audits/${res.runId}`);
    } catch (err) {
      setError(err.message || 'Could not start engineering audit.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!session?.token) {
    return (
      <div className="space-y-6 py-4">
        <AuditAuthGate onAuthenticated={setSession} />
      </div>
    );
  }

  const showUrl = mode === 'LIVE_WEBSITE' || mode === 'FULL_PRODUCTION';
  const showSource = mode === 'SOURCE_CODE' || mode === 'FULL_PRODUCTION';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Universal Website Engineering Audit Engine
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Evidence-based 100-point engineering scoring across security, performance, APIs, databases, load, code quality, and accessibility.
          </p>
        </div>

        <Link
          to="/audits/compare"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#101727] dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Compare Audits</span>
        </Link>
      </div>

      <AuditAuthBanner session={session} onSessionChange={setSession} />

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Audit Launcher Form */}
        <form
          onSubmit={handleStartAudit}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#101727] lg:col-span-2"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Launch New Assessment
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Choose live scanning, sandboxed source code analysis, or full combined production audit.
            </p>
          </div>

          {/* Audit Mode Cards */}
          <div className="grid gap-3 sm:grid-cols-3" role="group" aria-label="Audit mode selection">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={mode === m.id}
                onClick={() => setMode(m.id)}
                className={`rounded-xl border p-3.5 text-left transition-colors ${
                  mode === m.id
                    ? 'border-violet-500 bg-violet-50 dark:bg-violet-500/15'
                    : 'border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0b111d] dark:hover:border-slate-700'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{m.label}</div>
                <div className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-400">{m.desc}</div>
              </button>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="audit-project-name" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Project / Target Name (Optional)
              </label>
              <input
                id="audit-project-name"
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="e.g. SaaS Production App"
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
              />
            </div>

            {showUrl && (
              <div className="sm:col-span-2">
                <label htmlFor="audit-target-url" className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <Globe className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                  <span>Public Website URL (SSRF-protected)</span>
                </label>
                <input
                  id="audit-target-url"
                  type="url"
                  required={showUrl}
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
                />
              </div>
            )}

            {showSource && (
              <>
                <div>
                  <label htmlFor="audit-repo-url" className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <GitBranch className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                    <span>Public Git Repository URL</span>
                  </label>
                  <input
                    id="audit-repo-url"
                    type="url"
                    value={repoUrl}
                    onChange={(e) => setRepoUrl(e.target.value)}
                    placeholder="https://github.com/org/repo"
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="audit-zip-upload" className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <Archive className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                    <span>Or Upload ZIP Archive (&lt;10MB)</span>
                  </label>
                  <input
                    id="audit-zip-upload"
                    type="file"
                    accept=".zip,application/zip"
                    onChange={handleZipChange}
                    className="block w-full text-xs text-slate-600 file:mr-2.5 file:rounded-md file:border file:border-slate-300 file:bg-slate-50 file:px-2.5 file:py-1.5 file:text-xs file:font-medium dark:text-slate-400 dark:file:border-slate-700 dark:file:bg-[#0b111d] dark:file:text-slate-200"
                  />
                  {zipFileName && (
                    <span className="mt-1 block text-[11px] text-emerald-700 dark:text-emerald-300">
                      Ready: {zipFileName}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Categories Selection */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Audit Categories ({selectedCategories.length}/9 active)
              </span>
              <button
                type="button"
                onClick={() => setSelectedCategories(AUDIT_CATEGORIES.map((c) => c.id))}
                className="text-[11px] font-medium text-violet-600 hover:underline dark:text-violet-400"
              >
                Select All
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {AUDIT_CATEGORIES.map((cat) => (
                <label
                  key={cat.id}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-800 dark:border-slate-800 dark:bg-[#0b111d] dark:text-slate-200"
                >
                  <input
                    type="checkbox"
                    checked={selectedCategories.includes(cat.id)}
                    onChange={() => toggleCategory(cat.id)}
                    className="h-3.5 w-3.5 accent-violet-600"
                  />
                  <span className="truncate">{cat.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Safety Controls & Options */}
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-[#0b111d]">
            <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={includeAiReview}
                onChange={(e) => setIncludeAiReview(e.target.checked)}
                className="h-3.5 w-3.5 accent-violet-600"
              />
              <span>Include Gemini AI architectural explanation & fix roadmap (if API key configured)</span>
            </label>

            {showUrl && (
              <>
                <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={activeSecurityAuthorized}
                    onChange={(e) => setActiveSecurityAuthorized(e.target.checked)}
                    className="h-3.5 w-3.5 accent-violet-600"
                  />
                  <span>Authorize non-destructive live file exposure probes (/.env, /.git/HEAD)</span>
                </label>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={loadEnabled}
                      onChange={(e) => setLoadEnabled(e.target.checked)}
                      className="h-3.5 w-3.5 accent-violet-600"
                    />
                    <span>Enable Controlled Load Test</span>
                  </label>
                  {loadEnabled && (
                    <select
                      aria-label="Load testing profile"
                      value={loadProfile}
                      onChange={(e) => setLoadProfile(e.target.value)}
                      className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-[#101727]"
                    >
                      <option value="BASELINE">Profile A: Baseline (3 VUs)</option>
                      <option value="NORMAL">Profile B: Normal Load (8 VUs)</option>
                      <option value="STRESS">Profile C: Stress (20 VUs)</option>
                      <option value="SPIKE">Profile D: Spike (25 VUs)</option>
                      <option value="SOAK">Profile E: Soak (10 VUs)</option>
                    </select>
                  )}
                </div>

                {loadEnabled && (
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                    <input
                      type="checkbox"
                      checked={loadAuthorized}
                      onChange={(e) => setLoadAuthorized(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 accent-amber-600"
                    />
                    <span>
                      <strong>Production Authorization Confirmation:</strong> I own or am authorized to load test this target under bounded concurrency.
                    </span>
                  </label>
                )}
              </>
            )}
          </div>

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-violet-600 px-5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
            <span>{submitting ? 'Launching Audit...' : 'Start Full Engineering Audit'}</span>
          </button>
        </form>

        {/* Audit History Panel */}
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#101727]">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Audit History</h2>
            <span className="text-xs text-slate-500">{audits.length} run(s)</span>
          </div>

          {loadingList ? (
            <div className="py-8 text-center text-xs text-slate-500">Loading history...</div>
          ) : audits.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800">
              <ShieldCheck className="mx-auto mb-2 h-6 w-6 text-slate-400" aria-hidden="true" />
              No engineering audits run yet. Submit a URL or repository to generate an evidence-based report.
            </div>
          ) : (
            <div className="space-y-2.5">
              {audits.map((a) => (
                <Link
                  key={a.id}
                  to={`/audits/${a.id}`}
                  className="block rounded-xl border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:border-violet-400 dark:border-slate-800 dark:bg-[#0b111d] dark:hover:border-violet-500/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {a.projectName || a.targetUrl || a.id}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {a.mode} · {a.status}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-sm font-bold text-violet-700 dark:text-violet-300">
                        {a.verifiedScore === null ? 'N/A' : `${a.verifiedScore}`}
                      </div>
                      <div className="text-[10px] text-slate-500">{a.assessmentCoveragePct}% cov</div>
                    </div>
                  </div>
                  {a.criticalSecurityAlert && (
                    <div className="mt-2 rounded bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800 dark:bg-rose-500/20 dark:text-rose-200">
                      Critical Security Alert
                    </div>
                  )}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
