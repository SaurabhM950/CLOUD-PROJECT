import { useState } from 'react';
import {
  Cloud,
  ShieldCheck,
  HardDrive,
  Clock,
  Layers,
  AlertCircle,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export function AuthPage() {
  const { applySession, systemConfig } = useAuth();
  const [mode, setMode] = useState('login'); // 'login' | 'signup' | 'join'
  const [form, setForm] = useState({
    tenantName: '',
    inviteCode: '',
    name: '',
    email: '',
    password: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function updateField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');

    try {
      let data;
      if (mode === 'login') {
        data = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: { email: form.email, password: form.password },
        });
      } else if (mode === 'signup') {
        data = await apiRequest('/api/auth/signup', {
          method: 'POST',
          body: {
            tenantName: form.tenantName,
            name: form.name,
            email: form.email,
            password: form.password,
          },
        });
      } else {
        data = await apiRequest('/api/auth/join', {
          method: 'POST',
          body: {
            inviteCode: form.inviteCode.trim().toUpperCase(),
            name: form.name,
            email: form.email,
            password: form.password,
          },
        });
      }
      applySession(data);
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const tabs = [
    { id: 'login', label: 'Sign In' },
    { id: 'signup', label: 'Sign Up' },
    { id: 'join', label: 'Join Invite' },
  ];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50">
      {/* Left Hero Panel */}
      <div className="lg:w-[46%] bg-slate-900 text-white p-8 sm:p-12 lg:p-14 flex flex-col justify-between relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-20 pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, #6366f1 0%, transparent 45%), radial-gradient(circle at 80% 80%, #0ea5e9 0%, transparent 45%)',
          }}
        />

        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-sky-400 flex items-center justify-center shadow-lg">
              <Cloud className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">CampusDrive</h1>
              <p className="text-xs text-slate-400">Multi-Tenant SaaS File Vault</p>
            </div>
          </div>

          <div className="mt-10 lg:mt-14 space-y-5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-3 py-1 text-xs font-medium text-emerald-200">
              <Sparkles className="w-3.5 h-3.5" />
              Enterprise-Grade Cloud Storage
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold leading-tight tracking-tight bg-gradient-to-r from-white via-sky-100 to-indigo-200 bg-clip-text text-transparent">
              Your team’s private<br />
              cloud file vault.
            </h2>
            <p className="text-slate-300 text-sm sm:text-base leading-relaxed max-w-md">
              Isolated workspaces backed by real cloud object storage, strict storage quotas,
              automatic file versioning, SHA-256 deduplication, and expiring share links.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 mt-10 max-w-md">
            <FeatureBadge icon={HardDrive} label={`${systemConfig.quotaMB} MB / tenant`} sub="Measured quota" />
            <FeatureBadge icon={Layers} label={`${systemConfig.maxVersionsKept} versions kept`} sub="Auto-cleanup" />
            <FeatureBadge icon={Clock} label={`${systemConfig.shareLinkExpiryMinutes}-min links`} sub="HTTP 410 expiry" />
            <FeatureBadge icon={ShieldCheck} label="Zero local disk" sub="Stateless PaaS" />
          </div>
        </div>

        <div className="relative z-10 mt-10 pt-6 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>Allowed: {systemConfig.allowedTypes.join(', ')}</span>
          <span>Encrypted &amp; Tenant Isolated</span>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-200/50 overflow-hidden">
            <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/70 p-1.5 gap-1">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setMode(t.id);
                    setError('');
                  }}
                  className={`rounded-lg py-2 text-xs sm:text-sm font-semibold transition-all ${
                    mode === t.id
                      ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="p-6 sm:p-7 space-y-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {mode === 'login' && 'Welcome back'}
                  {mode === 'signup' && 'Create a club / dept vault'}
                  {mode === 'join' && 'Join with invite code'}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {mode === 'login' && 'Sign in to access your tenant’s private cloud vault.'}
                  {mode === 'signup' && 'You will become the workspace owner and get an invite code.'}
                  {mode === 'join' && 'Enter the 8-character code shared by your workspace owner.'}
                </p>
              </div>

              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Club / Department Name
                  </label>
                  <input
                    type="text"
                    required
                    value={form.tenantName}
                    onChange={(e) => updateField('tenantName', e.target.value)}
                    placeholder="e.g., GDG ABES or CSE Department"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
              )}

              {mode === 'join' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Invite Code
                  </label>
                  <input
                    type="text"
                    required
                    value={form.inviteCode}
                    onChange={(e) => updateField('inviteCode', e.target.value.toUpperCase())}
                    placeholder="e.g., AB7K9P2Q"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono uppercase tracking-widest focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
              )}

              {mode !== 'login' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => updateField('name', e.target.value)}
                    placeholder="Your full name"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  placeholder="student@abes.ac.in"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={form.password}
                  onChange={(e) => updateField('password', e.target.value)}
                  placeholder={mode === 'login' ? 'Enter password' : 'Minimum 6 characters'}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2.5 text-xs text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors"
              >
                {submitting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    Please wait...
                  </>
                ) : (
                  <>
                    {mode === 'login' && 'Sign In to Vault'}
                    {mode === 'signup' && 'Create Workspace'}
                    {mode === 'join' && 'Join Workspace'}
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

function FeatureBadge({ icon: Icon, label, sub }) {
  return (
    <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 backdrop-blur-xs">
      <Icon className="w-4 h-4 text-sky-300 mb-2" />
      <div className="text-sm font-semibold text-white">{label}</div>
      <div className="text-[11px] text-slate-400">{sub}</div>
    </div>
  );
}
