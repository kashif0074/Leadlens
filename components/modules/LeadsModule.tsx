"use client";

import { useState } from "react";
import type { Lead } from "../../types";
import LeadManagementView from "../leads/LeadManagementView";

interface LeadsModuleProps {
  leads: Lead[];
  connectedEmail?: string;
  initialSelectedIds?: string[];
  onSendMail?: (selectedLeads: Lead[]) => void;
}

export default function LeadsModule({
  leads,
  connectedEmail: _connectedEmail,
  initialSelectedIds,
  onSendMail,
}: LeadsModuleProps) {
  const importedOnly = leads.length > 0 && leads.every((lead) => lead.importSource === "csv");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(initialSelectedIds && initialSelectedIds.length > 0 ? initialSelectedIds : leads.map((l) => l.id)),
  );
  const [feedback, setFeedback] = useState("");

  const toggleLead = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const handleContinue = () => {
    const selectedLeads = leads.filter((lead) => selectedIds.has(lead.id));
    if (!selectedLeads.length) {
      setFeedback("Select at least one lead before continuing.");
      return;
    }
    setFeedback("");
    onSendMail?.(selectedLeads);
  };

  return (
    <div className="w-full space-y-4">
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
        leads={leads}
        selectedLeadIds={selectedIds}
        onToggleLead={toggleLead}
        onSelectAll={(ids = leads.map((lead) => lead.id)) => setSelectedIds(new Set(ids))}
        onClearAll={() => setSelectedIds(new Set())}
        onContinue={handleContinue}
        continueLabel="Review campaign setup"
        showFilters={!importedOnly}
        readOnly={importedOnly}
      />
    </div>
  );
}
