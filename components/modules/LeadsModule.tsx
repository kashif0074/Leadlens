"use client";

import { useMemo, useState } from "react";
import { Layers, Upload } from "lucide-react";
import type { AppModule, Campaign, Lead } from "../../types";
import LeadManagementView from "../leads/LeadManagementView";
import {
  CsvImportModal,
  REQUIRED_CSV_FORMAT_MESSAGE,
  validateAndParseCsv,
} from "./CampaignsModule";

interface LeadsModuleProps {
  leads: Lead[];
  campaigns?: Campaign[];
  activeCampaignId?: string;
  connectedEmail?: string;
  initialSelectedIds?: string[];
  onSendMail?: (selectedLeads: Lead[]) => void;
  onNavigate?: (module: AppModule) => void;
  onImportCsvLeads?: (leads: Lead[]) => void;
}

export default function LeadsModule({
  leads,
  campaigns: _campaigns,
  activeCampaignId,
  connectedEmail: _connectedEmail,
  initialSelectedIds,
  onSendMail,
  onNavigate: _onNavigate,
  onImportCsvLeads,
}: LeadsModuleProps) {
  const [feedback, setFeedback] = useState("");
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvError, setCsvError] = useState("");
  const [csvParsedPreview, setCsvParsedPreview] = useState<Lead[]>([]);

  const handleCsvFileUpload = (file: File) => {
    setCsvError("");
    setCsvParsedPreview([]);

    const fileName = file.name.toLowerCase();
    if (!fileName.endsWith(".csv")) {
      setCsvError(REQUIRED_CSV_FORMAT_MESSAGE);
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = (e.target?.result as string) || "";
      const result = validateAndParseCsv(file, content);
      if (!result.valid || !result.leads.length) {
        setCsvError(result.errorMessage || REQUIRED_CSV_FORMAT_MESSAGE);
        setCsvParsedPreview([]);
      } else {
        setCsvError("");
        setCsvParsedPreview(result.leads);
      }
    };
    reader.onerror = () => {
      setCsvError(REQUIRED_CSV_FORMAT_MESSAGE);
      setCsvParsedPreview([]);
    };
    reader.readAsText(file);
  };

  const handleApplyCsvImport = () => {
    if (!csvParsedPreview.length) return;
    const imported = [...csvParsedPreview];
    setShowCsvModal(false);
    setCsvParsedPreview([]);
    onImportCsvLeads?.(imported);
  };

  // Group connected leads by their associated campaign
  const campaignGroups = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number }>();

    for (const lead of leads) {
      const cid = lead.campaignId || "unassigned";
      const cname = lead.campaignName || "General Campaign";
      const existing = map.get(cid);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(cid, { id: cid, name: cname, count: 1 });
      }
    }

    return Array.from(map.values());
  }, [leads]);

  // Campaign filter selection (defaults to activeCampaignId if present, else "all")
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(() => {
    if (activeCampaignId && leads.some((l) => l.campaignId === activeCampaignId)) {
      return activeCampaignId;
    }
    return "all";
  });
  const [manualCampaignSelection, setManualCampaignSelection] = useState<{
    activeCampaignId: string;
    leads: Lead[];
    selectedCampaignId: string;
  } | null>(null);

  const hasActiveCampaign = Boolean(
    activeCampaignId && leads.some((lead) => lead.campaignId === activeCampaignId),
  );
  const selectedCampaignExists =
    selectedCampaignId === "all" ||
    leads.some((lead) => (lead.campaignId || "unassigned") === selectedCampaignId);
  const hasManualSelectionForCurrentCampaign =
    manualCampaignSelection?.activeCampaignId === (activeCampaignId || "") &&
    manualCampaignSelection.leads === leads;
  const effectiveSelectedCampaignId = hasManualSelectionForCurrentCampaign
    ? manualCampaignSelection.selectedCampaignId
    : activeCampaignId && hasActiveCampaign
      ? activeCampaignId
      : selectedCampaignExists
        ? selectedCampaignId
        : "all";

  const selectCampaign = (campaignId: string) => {
    setSelectedCampaignId(campaignId);
    setManualCampaignSelection({
      activeCampaignId: activeCampaignId || "",
      leads,
      selectedCampaignId: campaignId,
    });
  };

  // Filter leads to the active campaign tab
  const visibleLeads = useMemo(() => {
    if (effectiveSelectedCampaignId === "all") return leads;
    return leads.filter((l) => (l.campaignId || "unassigned") === effectiveSelectedCampaignId);
  }, [leads, effectiveSelectedCampaignId]);

  const currentCampaignGroup = campaignGroups.find((g) => g.id === effectiveSelectedCampaignId);

  const [leadSelection, setLeadSelection] = useState<{
    ids: Set<string>;
    visibleLeads: Lead[] | null;
  }>(() => ({
    ids: new Set(initialSelectedIds && initialSelectedIds.length > 0 ? initialSelectedIds : visibleLeads.map((l) => l.id)),
    visibleLeads: null,
  }));
  const selectedIds = leadSelection.ids;
  const effectiveSelectedIds = useMemo(() => {
    if (leadSelection.visibleLeads === visibleLeads || visibleLeads.length === 0) {
      return selectedIds;
    }

    const visibleIdSet = new Set(visibleLeads.map((lead) => lead.id));
    const hasVisibleSelection = [...selectedIds].some((id) => visibleIdSet.has(id));
    return hasVisibleSelection
      ? selectedIds
      : new Set([...selectedIds, ...visibleLeads.map((lead) => lead.id)]);
  }, [leadSelection.visibleLeads, selectedIds, visibleLeads]);

  const toggleLead = (id: string) => {
    const next = new Set(effectiveSelectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setLeadSelection({ ids: next, visibleLeads });
  };

  const handleContinue = () => {
    const selectedLeads = visibleLeads.filter((lead) => effectiveSelectedIds.has(lead.id));
    if (!selectedLeads.length) {
      setFeedback("Select at least one lead before continuing.");
      return;
    }
    setFeedback("");
    onSendMail?.(selectedLeads);
  };

  return (
    <div className="w-full space-y-4">
      {/* Campaign Separation & Filter Bar */}
      {campaignGroups.length > 0 && (
        <div className="surface rounded-2xl border border-line bg-white p-4 shadow-2xs">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-soft text-green shadow-2xs">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-ink">
                    {effectiveSelectedCampaignId === "all"
                      ? "All Campaign Leads"
                      : currentCampaignGroup?.name || "Campaign Leads"}
                  </h2>
                  <span className="inline-flex items-center rounded-full bg-green px-2 py-0.5 text-[11px] font-bold text-white shadow-2xs">
                    {visibleLeads.length} {visibleLeads.length === 1 ? "lead" : "leads"}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-muted">
                  {effectiveSelectedCampaignId === "all"
                    ? `Displaying connected leads across ${campaignGroups.length} distinct campaign${campaignGroups.length === 1 ? "" : "s"}.`
                    : `Filtered to leads connected from "${currentCampaignGroup?.name}".`}
                </p>
              </div>
            </div>

            {/* Campaign Filter Tabs & Import CSV Action */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1 lg:pt-0">
              <button
                type="button"
                onClick={() => selectCampaign("all")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  effectiveSelectedCampaignId === "all"
                    ? "bg-green text-white shadow-xs"
                    : "bg-canvas text-muted hover:bg-mist hover:text-ink border border-line"
                }`}
              >
                <span>All Campaigns</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                    effectiveSelectedCampaignId === "all" ? "bg-white/20 text-white" : "bg-mist text-ink"
                  }`}
                >
                  {leads.length}
                </span>
              </button>

              {campaignGroups.map((group) => {
                const isSelected = effectiveSelectedCampaignId === group.id;
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => selectCampaign(group.id)}
                    className={`inline-flex max-w-[200px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                      isSelected
                        ? "bg-green text-white shadow-xs"
                        : "bg-canvas text-muted hover:bg-mist hover:text-ink border border-line"
                    }`}
                    title={group.name}
                  >
                    <span className="truncate">{group.name}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold shrink-0 ${
                        isSelected ? "bg-white/20 text-white" : "bg-mist text-ink"
                      }`}
                    >
                      {group.count}
                    </span>
                  </button>
                );
              })}

              {onImportCsvLeads && (
                <button
                  type="button"
                  onClick={() => setShowCsvModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 py-1.5 text-xs font-bold text-ink shadow-2xs hover:bg-mist hover:text-green transition-all cursor-pointer ml-1"
                >
                  <Upload className="h-3.5 w-3.5 text-green" />
                  <span>Import CSV</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* User feedback alert */}
      {feedback && (
        <div
          className="flex items-center justify-between rounded-2xl border border-gold/30 bg-gold-soft/60 p-4 text-sm font-medium text-ink shadow-2xs animate-in fade-in duration-200"
          role="status"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback("")}
            className="cursor-pointer text-xs font-bold text-muted hover:text-ink"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Empty State when no leads are connected */}
      {leads.length === 0 && (
        <div className="surface rounded-3xl border border-line bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-green-soft text-green shadow-2xs">
            <Upload className="h-6 w-6 text-green" />
          </div>
          <h2 className="mt-4 font-serif text-2xl font-bold text-ink">No leads connected yet</h2>
          <p className="mx-auto mt-2 max-w-md text-xs text-muted">
            Import a CSV file to automatically add leads to this screen, or launch an AI campaign and click &quot;Add to Connect&quot;.
          </p>
          {onImportCsvLeads && (
            <div className="mt-5 flex justify-center">
              <button
                type="button"
                onClick={() => setShowCsvModal(true)}
                className="btn btn-primary inline-flex items-center gap-2 text-xs cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                <span>Import CSV</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Leads Management Table & Filtering */}
      {leads.length > 0 && (
        <LeadManagementView
          leads={visibleLeads}
          selectedLeadIds={effectiveSelectedIds}
          onToggleLead={toggleLead}
          onSelectAll={(ids = visibleLeads.map((lead) => lead.id)) =>
            setLeadSelection({ ids: new Set(ids), visibleLeads })
          }
          onClearAll={() => setLeadSelection({ ids: new Set(), visibleLeads })}
          onContinue={handleContinue}
          continueLabel={
            effectiveSelectedCampaignId === "all"
              ? "Review campaign setup"
              : `Review ${currentCampaignGroup?.name ? `"${currentCampaignGroup.name}"` : "campaign"} setup`
          }
          showFilters={true}
          readOnly={false}
        />
      )}

      {/* CSV Import Modal */}
      {showCsvModal && (
        <CsvImportModal
          onClose={() => {
            setShowCsvModal(false);
            setCsvError("");
            setCsvParsedPreview([]);
          }}
          onUploadFile={handleCsvFileUpload}
          onApply={handleApplyCsvImport}
          previewLeads={csvParsedPreview}
          error={csvError}
        />
      )}
    </div>
  );
}
