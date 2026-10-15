"use client";

import { useEffect, useMemo, useState } from "react";
import { Layers } from "lucide-react";
import type { AppModule, Campaign, Lead } from "../../types";
import LeadManagementView from "../leads/LeadManagementView";

interface LeadsModuleProps {
  leads: Lead[];
  campaigns?: Campaign[];
  activeCampaignId?: string;
  connectedEmail?: string;
  initialSelectedIds?: string[];
  onSendMail?: (selectedLeads: Lead[]) => void;
  onNavigate?: (module: AppModule) => void;
}

export default function LeadsModule({
  leads,
  campaigns: _campaigns,
  activeCampaignId,
  connectedEmail: _connectedEmail,
  initialSelectedIds,
  onSendMail,
  onNavigate: _onNavigate,
}: LeadsModuleProps) {
  const importedOnly = leads.length > 0 && leads.every((lead) => lead.importSource === "csv");
  const [feedback, setFeedback] = useState("");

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

  // When a campaign is newly added or activeCampaignId changes, switch to it
  useEffect(() => {
    if (activeCampaignId && leads.some((l) => l.campaignId === activeCampaignId)) {
      setSelectedCampaignId(activeCampaignId);
    }
  }, [activeCampaignId, leads]);

  // If selected campaign no longer exists in leads and is not "all", fallback to "all"
  useEffect(() => {
    if (selectedCampaignId !== "all" && !leads.some((l) => (l.campaignId || "unassigned") === selectedCampaignId)) {
      setSelectedCampaignId("all");
    }
  }, [leads, selectedCampaignId]);

  // Filter leads to the active campaign tab
  const visibleLeads = useMemo(() => {
    if (selectedCampaignId === "all") return leads;
    return leads.filter((l) => (l.campaignId || "unassigned") === selectedCampaignId);
  }, [leads, selectedCampaignId]);

  const currentCampaignGroup = campaignGroups.find((g) => g.id === selectedCampaignId);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(initialSelectedIds && initialSelectedIds.length > 0 ? initialSelectedIds : visibleLeads.map((l) => l.id)),
  );

  // When visible leads change (e.g. switching campaign tab), ensure selection reflects visible leads
  useEffect(() => {
    if (visibleLeads.length > 0) {
      setSelectedIds((prev) => {
        const visibleIdSet = new Set(visibleLeads.map((l) => l.id));
        const hasAnySelected = [...prev].some((id) => visibleIdSet.has(id));
        if (!hasAnySelected) {
          return new Set([...prev, ...visibleLeads.map((l) => l.id)]);
        }
        return prev;
      });
    }
  }, [visibleLeads]);

  const toggleLead = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const handleContinue = () => {
    const selectedLeads = visibleLeads.filter((lead) => selectedIds.has(lead.id));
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
                    {selectedCampaignId === "all"
                      ? "All Campaign Leads"
                      : currentCampaignGroup?.name || "Campaign Leads"}
                  </h2>
                  <span className="inline-flex items-center rounded-full bg-green px-2 py-0.5 text-[11px] font-bold text-white shadow-2xs">
                    {visibleLeads.length} {visibleLeads.length === 1 ? "lead" : "leads"}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-muted">
                  {selectedCampaignId === "all"
                    ? `Displaying connected leads across ${campaignGroups.length} distinct campaign${campaignGroups.length === 1 ? "" : "s"}.`
                    : `Filtered to leads connected from "${currentCampaignGroup?.name}".`}
                </p>
              </div>
            </div>

            {/* Campaign Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1 lg:pt-0">
              <button
                type="button"
                onClick={() => setSelectedCampaignId("all")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  selectedCampaignId === "all"
                    ? "bg-green text-white shadow-xs"
                    : "bg-canvas text-muted hover:bg-mist hover:text-ink border border-line"
                }`}
              >
                <span>All Campaigns</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                    selectedCampaignId === "all" ? "bg-white/20 text-white" : "bg-mist text-ink"
                  }`}
                >
                  {leads.length}
                </span>
              </button>

              {campaignGroups.map((group) => {
                const isSelected = selectedCampaignId === group.id;
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => setSelectedCampaignId(group.id)}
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

      {/* Leads Management Table & Filtering */}
      <LeadManagementView
        leads={visibleLeads}
        selectedLeadIds={selectedIds}
        onToggleLead={toggleLead}
        onSelectAll={(ids = visibleLeads.map((lead) => lead.id)) => setSelectedIds(new Set(ids))}
        onClearAll={() => setSelectedIds(new Set())}
        onContinue={handleContinue}
        continueLabel={
          selectedCampaignId === "all"
            ? "Review campaign setup"
            : `Review ${currentCampaignGroup?.name ? `"${currentCampaignGroup.name}"` : "campaign"} setup`
        }
        showFilters={!importedOnly}
        readOnly={importedOnly}
      />
    </div>
  );
}
