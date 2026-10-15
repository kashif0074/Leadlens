"use client";

import { useEffect, useMemo, useState, useCallback } from "react";
import { useSession, signIn } from "next-auth/react";
import { ArrowLeft, ArrowRight, Loader2, Check, AlertCircle, RotateCcw, Mail, Lock, Eye, EyeOff } from "lucide-react";
import { leadDomain } from "../../lib/leadDisplay";
import type { Lead } from "../../types";
import LeadLensLogo from "../common/LeadLensLogo";

export interface LeadGenerationContext {
  prompt: string;
  selectedLeadIds: string[];
  selectedLeads: Lead[];
  allLeads: Lead[];
  connectedEmail: string;
  provider: string;
  companyDomain?: string;
}

interface LeadGenerationModuleProps {
  prompt: string;
  initialLeads?: Lead[];
  onConnectionComplete: (context: LeadGenerationContext) => void;
  onBackToLanding?: () => void;
}

const MAX_PREVIEW_LEADS = 8;
const INITIAL_VISIBLE_LEADS = 3;

export default function LeadGenerationModule({
  prompt,
  initialLeads,
  onConnectionComplete,
  onBackToLanding,
}: LeadGenerationModuleProps) {
  const { status } = useSession();
  const [loading, setLoading] = useState(!initialLeads || initialLeads.length === 0);
  const [allGeneratedLeads, setAllGeneratedLeads] = useState<Lead[]>(() => initialLeads || []);
  const [revealedAll, setRevealedAll] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [error, setError] = useState("");
  const [, setLoadingStep] = useState(0);

  // Manual auth form states
  const [manualEmail, setManualEmail] = useState("");
  const [manualPassword, setManualPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [manualError, setManualError] = useState("");
  const [manualNotice, setManualNotice] = useState("");

  // Selected leads: initialized to first 3 leads
  const [selected, setSelected] = useState<Set<string>>(() =>
    new Set((initialLeads || []).slice(0, 3).map((lead) => lead.id)),
  );

  const loadingSteps = useMemo(() => [
    "Extracting ICP and search criteria with Groq AI...",
    "Discovering active businesses via Geoapify...",
    "Verifying official company domains...",
    "Verifying decision-maker emails & deliverability...",
    "Scoring leads and applying compliance checks...",
  ], []);

  // Fetch real leads from the backend lead generation pipeline
  const fetchLeads = useCallback(async (promptText: string) => {
    if (!promptText || promptText.trim().length < 6) return;

    setLoading(true);
    setError("");
    setLoadingStep(0);

    const stepInterval = setInterval(() => {
      setLoadingStep((prev) => (prev < loadingSteps.length - 1 ? prev + 1 : prev));
    }, 2500);

    try {
      const response = await fetch("/api/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: promptText,
          limit: 8,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to generate leads for this campaign.");
      }

      const receivedLeads: Lead[] = Array.isArray(data.leads) ? data.leads : [];
      if (!receivedLeads.length) {
        throw new Error("No verified leads could be generated for this criteria. Please try a broader prompt.");
      }

      setAllGeneratedLeads(receivedLeads);
      setSelected(new Set(receivedLeads.slice(0, 3).map((l) => l.id)));
    } catch (err) {
      console.error("[LeadGenerationModule] Discovery error:", err);
      setError(err instanceof Error ? err.message : "Unable to generate leads. Please try again.");
    } finally {
      clearInterval(stepInterval);
      setLoading(false);
    }
  }, [loadingSteps]);

  useEffect(() => {
    if (!initialLeads || initialLeads.length === 0) {
      const timer = window.setTimeout(() => {
        void fetchLeads(prompt);
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [prompt, initialLeads, fetchLeads]);

  const previewLeads = useMemo(
    () => allGeneratedLeads.slice(0, MAX_PREVIEW_LEADS),
    [allGeneratedLeads],
  );

  const visibleLeads = useMemo(
    () => (revealedAll ? previewLeads : previewLeads.slice(0, INITIAL_VISIBLE_LEADS)),
    [revealedAll, previewLeads],
  );
  const visibleSelectedCount = visibleLeads.filter((lead) => selected.has(lead.id)).length;

  const toggle = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleShowMoreLeads = () => {
    setRevealedAll(true);
    setSelected((current) => {
      const next = new Set(current);
      previewLeads.forEach((lead) => next.add(lead.id));
      return next;
    });
  };

  const handleProceedAuthenticated = () => {
    const selectedLeads = allGeneratedLeads.filter((lead) => selected.has(lead.id));
    if (!selectedLeads.length) {
      setError("Please select at least one lead.");
      return;
    }

    onConnectionComplete({
      prompt,
      selectedLeadIds: selectedLeads.map((lead) => lead.id),
      selectedLeads,
      allLeads: allGeneratedLeads,
      connectedEmail: "",
      provider: "",
    });
  };

  const handleGoogleSignIn = async () => {
    try {
      setIsSigningIn(true);
      setError("");

      const selectedLeads = allGeneratedLeads.filter((lead) => selected.has(lead.id));

      const pendingContext = {
        prompt,
        selectedLeadIds: selectedLeads.map((lead) => lead.id),
        selectedLeads,
        allLeads: allGeneratedLeads,
      };

      if (typeof window !== "undefined") {
        window.localStorage.setItem("leadlens-pending-onboarding", JSON.stringify(pendingContext));
      }

      await signIn("google", {
        callbackUrl: "/dashboard?continue=onboarding",
      });
    } catch (err) {
      setIsSigningIn(false);
      setError(err instanceof Error ? err.message : "Unable to initialize Google sign-in. Please try again.");
    }
  };

  const handleCloseAuthModal = () => {
    setShowAuthModal(false);
    setManualError("");
    setManualNotice("");
  };

  const handleManualAuth = (e: React.FormEvent) => {
    e.preventDefault();
    setManualError("");
    setManualNotice("");

    if (!manualEmail.trim()) {
      setManualError("Please enter your email address.");
      return;
    }
    if (!manualPassword) {
      setManualError("Please enter your password.");
      return;
    }

    setManualNotice(
      isSignUp
        ? "Direct email sign-up is not configured on this workspace. Please use 'Continue with Google' above to get started instantly."
        : "Direct email and password sign-in is not configured on this workspace. Please use 'Continue with Google' above to access your workspace."
    );
  };

  // Loading State
  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas px-4 sm:px-6">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-green-soft text-green shadow-2xs">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      </main>
    );
  }

  // Error State with Retry
  if (error && allGeneratedLeads.length === 0) {
    return (
      <main className="min-h-screen bg-canvas px-4 py-8 sm:px-6 flex flex-col items-center justify-center">
        <div className="mx-auto w-full max-w-md text-center bg-white rounded-3xl border border-red-200 p-8 shadow-xs">
          <div className="flex justify-center mb-4 text-red-500">
            <AlertCircle className="h-10 w-10" />
          </div>
          <h2 className="font-serif text-xl font-bold text-ink">Lead Discovery Notice</h2>
          <p className="mt-2 text-xs text-muted leading-relaxed">{error}</p>

          <div className="mt-6 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => fetchLeads(prompt)}
              className="btn btn-primary text-xs py-2.5 px-4 cursor-pointer flex items-center justify-center gap-2"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Retry Lead Generation</span>
            </button>
            {onBackToLanding && (
              <button
                type="button"
                onClick={onBackToLanding}
                className="btn btn-secondary text-xs py-2 px-4 cursor-pointer"
              >
                Back to Landing
              </button>
            )}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-canvas px-4 py-6 sm:px-6 sm:py-8 flex flex-col justify-center">
      <div className="mx-auto w-full max-w-4xl">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <LeadLensLogo variant="sm" />
            <div>
              <h1 className="font-serif text-xl sm:text-2xl font-bold text-ink">
                Matching Leads
              </h1>
              <p className="text-xs text-muted">
                {revealedAll
                  ? `All ${visibleLeads.length} leads unlocked`
                  : `Showing ${visibleLeads.length} of ${previewLeads.length} matching leads`}
              </p>
            </div>
          </div>
          {onBackToLanding && (
            <button
              type="button"
              onClick={onBackToLanding}
              className="btn btn-secondary text-xs cursor-pointer py-1.5 px-3"
            >
              <ArrowLeft className="h-3 w-3" /> Back
            </button>
          )}
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* Lead Cards Container */}
        <div className="space-y-2.5">
          {visibleLeads.map((lead) => {
            const isChecked = selected.has(lead.id);
            return (
              <div
                key={lead.id}
                className={`flex items-center justify-between gap-3 rounded-2xl border p-3 sm:px-4 sm:py-3 transition-all ${
                  isChecked
                    ? "border-green/40 bg-white shadow-xs"
                    : "border-line bg-white/70 hover:bg-white"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggle(lead.id)}
                    aria-label={`Select ${lead.name}`}
                    className="h-4 w-4 shrink-0 rounded accent-green cursor-pointer"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-ink truncate">{lead.name}</span>
                      <span className="text-[11px] text-muted truncate">· {lead.jobTitle}</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted truncate mt-0.5">
                      <span className="font-medium text-ink truncate">{lead.company}</span>
                      <span>·</span>
                      <span className="truncate">{lead.location}</span>
                      <span>·</span>
                      <span className="truncate">{leadDomain(lead)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="rounded-full bg-mist px-2.5 py-0.5 text-xs font-bold text-ink">
                    {lead.matchScore}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Actions */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-2">
          <p className="text-xs text-muted">
            {visibleSelectedCount} of {visibleLeads.length} leads selected
          </p>

          <div className="flex items-center gap-2">
            {!revealedAll && previewLeads.length > INITIAL_VISIBLE_LEADS ? (
              <button
                type="button"
                onClick={handleShowMoreLeads}
                className="btn btn-primary text-xs sm:text-sm py-2 px-4 cursor-pointer flex items-center gap-2 shadow-xs"
              >
                <span>Show More Leads</span>
                <ArrowRight className="h-4 w-4 text-gold" />
              </button>
            ) : (
              <div className="flex items-center gap-2">
                {revealedAll && previewLeads.length > INITIAL_VISIBLE_LEADS && (
                  <button
                    type="button"
                    onClick={() => setRevealedAll(false)}
                    className="btn btn-secondary text-xs sm:text-sm py-2 px-3 cursor-pointer"
                  >
                    Show Less
                  </button>
                )}
                {status === "authenticated" ? (
                  <button
                    type="button"
                    onClick={handleProceedAuthenticated}
                    className="btn btn-primary text-xs sm:text-sm py-2 px-4 cursor-pointer flex items-center gap-2 shadow-xs"
                  >
                    <span>Continue to Campaign Setup</span>
                    <ArrowRight className="h-4 w-4 text-gold" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowAuthModal(true)}
                    className="btn btn-primary text-xs sm:text-sm py-2 px-4 cursor-pointer flex items-center gap-2 shadow-xs"
                  >
                    <span>Sign in to Continue</span>
                    <ArrowRight className="h-4 w-4 text-gold" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Authentication Modal */}
      {showAuthModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 backdrop-blur-xs p-4"
          onClick={handleCloseAuthModal}
        >
          <div
            className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-3xl border border-line bg-white p-7 sm:p-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <LeadLensLogo variant="nav" />
              <button
                type="button"
                onClick={handleCloseAuthModal}
                className="text-xs font-semibold text-muted hover:text-ink cursor-pointer transition-colors"
              >
                Close
              </button>
            </div>

            <div className="mt-6">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-green-soft px-3 py-1 text-xs font-bold text-green">
                <Check className="h-3.5 w-3.5" />
                <span>All {visibleLeads.length} leads unlocked</span>
              </div>
              <h2 className="mt-3 font-serif text-2xl font-bold tracking-tight text-ink">
                Sign in to continue
              </h2>
              <p className="mt-1.5 text-xs text-muted leading-relaxed">
                Connect your Google account to save your campaign, unlock the full outreach sequence, and enter your workspace.
              </p>
            </div>

            {error && (
              <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                {error}
              </p>
            )}

            <div className="mt-6 space-y-4">
              {/* Google Sign In */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isSigningIn}
                className="flex w-full items-center justify-center gap-3 rounded-2xl border border-[#D8E2E1] bg-white px-5 py-3.5 text-sm font-semibold text-ink shadow-xs transition-all hover:border-ink hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                {isSigningIn ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-green" />
                    <span>Connecting to Google...</span>
                  </>
                ) : (
                  <>
                    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </>
                )}
              </button>

              {/* Clear Divider */}
              <div className="relative flex items-center justify-center py-1">
                <div className="w-full border-t border-line" />
                <span className="absolute bg-white px-3 text-xs font-medium text-muted">
                  or continue with email
                </span>
              </div>

              {/* Manual Form Notice / Error */}
              {manualError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 leading-relaxed">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                  <span>{manualError}</span>
                </div>
              )}

              {manualNotice && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 leading-relaxed">
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                  <span>{manualNotice}</span>
                </div>
              )}

              {/* Manual Email & Password Sign In */}
              <form onSubmit={handleManualAuth} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">
                    Email address
                  </label>
                  <div className="relative">
                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-muted">
                      <Mail className="h-4 w-4" />
                    </div>
                    <input
                      type="email"
                      value={manualEmail}
                      onChange={(e) => {
                        setManualEmail(e.target.value);
                        if (manualError) setManualError("");
                      }}
                      placeholder="name@company.com"
                      required
                      className="w-full rounded-xl border border-line bg-white py-2.5 pl-10 pr-3.5 text-xs text-ink placeholder:text-muted/60 focus:border-green focus:outline-none focus:ring-2 focus:ring-green/15 transition-all"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-ink">
                      Password
                    </label>
                    {!isSignUp && (
                      <button
                        type="button"
                        onClick={() => {
                          setManualNotice("Password recovery is managed directly through your Google account.");
                        }}
                        className="text-[11px] font-medium text-muted hover:text-green cursor-pointer transition-colors"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-muted">
                      <Lock className="h-4 w-4" />
                    </div>
                    <input
                      type={showPassword ? "text" : "password"}
                      value={manualPassword}
                      onChange={(e) => {
                        setManualPassword(e.target.value);
                        if (manualError) setManualError("");
                      }}
                      placeholder="Enter your password"
                      required
                      className="w-full rounded-xl border border-line bg-white py-2.5 pl-10 pr-10 text-xs text-ink placeholder:text-muted/60 focus:border-green focus:outline-none focus:ring-2 focus:ring-green/15 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-muted hover:text-ink cursor-pointer transition-colors"
                      tabIndex={-1}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn btn-primary w-full rounded-2xl py-3 text-sm font-bold shadow-xs cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>{isSignUp ? "Sign Up" : "Sign In"}</span>
                </button>

                <div className="text-center pt-1">
                  <p className="text-xs text-muted">
                    {isSignUp ? "Already have an account?" : "Don't have an account?"}{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setIsSignUp(!isSignUp);
                        setManualError("");
                        setManualNotice("");
                      }}
                      className="font-bold text-green hover:underline cursor-pointer"
                    >
                      {isSignUp ? "Sign In" : "Sign Up"}
                    </button>
                  </p>
                </div>
              </form>

              {/* Review Leads */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleCloseAuthModal}
                  className="w-full rounded-2xl py-2 text-center text-xs font-semibold text-muted hover:text-ink cursor-pointer transition-colors"
                >
                  Review leads
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
