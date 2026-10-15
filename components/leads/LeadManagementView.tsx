"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import type { Lead } from "../../types";
import { leadDomain, getLeadFunction, getLeadHeadquarters, getLeadLinkedInUrl } from "../../lib/leadDisplay";
import {
  Search,
  SlidersHorizontal,
  MapPin,
  Building2,
  Users,
  ArrowRight,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  X,
  Layers,
  Award,
  Mail,
  Globe,
  ExternalLink,
} from "lucide-react";

function getInitials(name: string): string {
  if (!name) return "L";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface LeadManagementViewProps {
  leads: Lead[];
  selectedLeadIds: Set<string>;
  onToggleLead: (id: string) => void;
  onSelectAll: (ids?: string[]) => void;
  onClearAll?: () => void;
  onAddToConnect?: (leads?: Lead[]) => void;
  onContinue: () => void;
  continueLabel?: string;
  showContinue?: boolean;
  showFilters?: boolean;
  readOnly?: boolean;
  campaignSetupScreen?: boolean;
}

type SortKey = "match" | "name" | "company";

interface FilterOption {
  value: string;
  count: number;
}

function FilterTypeahead({
  options,
  search,
  onSearchChange,
  selected,
  onToggle,
  placeholder,
}: {
  options: FilterOption[];
  search: string;
  onSearchChange: (value: string) => void;
  selected: Set<string>;
  onToggle: (value: string) => void;
  placeholder: string;
}) {
  const query = search.trim().toLowerCase();
  const matches =
    query.length > 0
      ? options.filter((opt) => opt.value.toLowerCase().includes(query))
      : [];

  return (
    <div className="space-y-2">
      {selected.size > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {Array.from(selected).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => onToggle(value)}
              className="inline-flex max-w-full items-center gap-1 rounded-full bg-green px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-2xs transition-transform hover:scale-[1.02] cursor-pointer"
            >
              <span className="truncate">{value}</span>
              <X className="h-2.5 w-2.5 shrink-0 opacity-80 hover:opacity-100" />
            </button>
          ))}
        </div>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted/70" />
        <input
          type="search"
          placeholder={placeholder}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          autoComplete="off"
          className="w-full rounded-xl border border-line bg-canvas py-2 pl-8 pr-7 text-xs text-ink placeholder:text-muted/60 focus:border-green focus:bg-white focus:outline-none transition-colors"
        />
        {search && (
          <button
            type="button"
            onClick={() => onSearchChange("")}
            className="absolute right-2.5 top-2.5 text-muted hover:text-ink cursor-pointer p-0.5 rounded-full hover:bg-mist"
            aria-label="Clear search"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {query.length > 0 && (
        <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
          {matches.map((opt) => {
            const isChecked = selected.has(opt.value);
            return (
              <label
                key={opt.value}
                className="flex items-center justify-between gap-2 rounded-lg p-1.5 hover:bg-mist/80 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => onToggle(opt.value)}
                    className="h-3.5 w-3.5 rounded border-line text-green accent-green cursor-pointer shrink-0"
                  />
                  <span className="text-xs text-ink truncate font-medium">{opt.value}</span>
                </div>
                <span className="rounded-full bg-mist border border-line/70 px-2 py-0.5 text-[10px] font-semibold text-muted shrink-0">
                  {opt.count}
                </span>
              </label>
            );
          })}
          {matches.length === 0 && (
            <p className="text-[11px] text-muted/80 italic py-1 px-1">No matching options</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function LeadManagementView({
  leads,
  selectedLeadIds,
  onToggleLead,
  onSelectAll,
  onClearAll,
  onAddToConnect,
  onContinue,
  continueLabel = "Continue",
  showContinue = true,
  showFilters = true,
  readOnly = false,
  campaignSetupScreen = false,
}: LeadManagementViewProps) {
  // Sort state
  const [selectedSort, setSelectedSort] = useState<SortKey>("match");

  // The 5 Required Filter States (Multi-select)
  const [selectedIndustries, setSelectedIndustries] = useState<Set<string>>(new Set());
  const [selectedGeographies, setSelectedGeographies] = useState<Set<string>>(new Set());
  const [selectedSeniorities, setSelectedSeniorities] = useState<Set<string>>(new Set());
  const [selectedFunctions, setSelectedFunctions] = useState<Set<string>>(new Set());
  const [selectedHeadquarters, setSelectedHeadquarters] = useState<Set<string>>(new Set());

  // In-filter search query states
  const [industrySearch, setIndustrySearch] = useState("");
  const [geographySearch, setGeographySearch] = useState("");
  const [senioritySearch, setSenioritySearch] = useState("");
  const [functionSearch, setFunctionSearch] = useState("");
  const [hqSearch, setHqSearch] = useState("");

  // Accordion open/close states
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    industry: true,
    geography: true,
    seniority: true,
    function: true,
    headquarters: true,
  });

  // Mobile / drawer state
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [activeDrawerLead, setActiveDrawerLead] = useState<Lead | null>(null);

  const hasCampaigns = useMemo(() => leads.some((l) => Boolean(l.campaignName)), [leads]);

  // Hover Popover State
  const [hoveredLead, setHoveredLead] = useState<Lead | null>(null);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number } | null>(null);
  const hoverTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const handleRowMouseEnter = (lead: Lead, event: React.MouseEvent<HTMLTableRowElement>) => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
    const target = event.currentTarget;
    const rect = target.getBoundingClientRect();
    const popoverWidth = 420;
    const popoverEstimatedHeight = 280;

    // Horizontal placement with viewport clamping
    let left = rect.left + 50;
    if (left + popoverWidth > window.innerWidth - 20) {
      left = window.innerWidth - popoverWidth - 20;
    }
    if (left < 16) left = 16;

    // Vertical placement: flip above if close to bottom
    const spaceBelow = window.innerHeight - rect.bottom;
    let top: number;
    if (spaceBelow >= popoverEstimatedHeight + 10 || spaceBelow >= rect.top) {
      top = rect.bottom + 8;
      if (top + popoverEstimatedHeight > window.innerHeight - 10) {
        top = Math.max(10, window.innerHeight - popoverEstimatedHeight - 10);
      }
    } else {
      top = Math.max(10, rect.top - popoverEstimatedHeight - 8);
    }

    setPopoverPos({ top, left });
    setHoveredLead(lead);
  };

  const handleRowMouseLeave = () => {
    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    hoverTimeoutRef.current = setTimeout(() => {
      setHoveredLead(null);
      setPopoverPos(null);
    }, 120);
  };

  // Dismiss popover on scroll to prevent detached overlays
  useEffect(() => {
    const handleScroll = () => {
      setHoveredLead(null);
      setPopoverPos(null);
    };
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      window.removeEventListener("scroll", handleScroll, true);
      if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    };
  }, []);

  // Toggle filter section collapse
  const toggleSection = (section: string) => {
    setOpenSections((current) => ({
      ...current,
      [section]: !current[section],
    }));
  };

  // Helper to toggle item in a Set
  const toggleSetItem = (set: Set<string>, setFn: (newSet: Set<string>) => void, item: string) => {
    const next = new Set(set);
    if (next.has(item)) next.delete(item);
    else next.add(item);
    setFn(next);
  };

  // Compute Supported Filter Options Strictly from Actual Loaded Leads
  // 1. Industry Options
  const availableIndustries = useMemo<FilterOption[]>(() => {
    const counts = new Map<string, number>();
    for (const lead of leads) {
      if (lead.industry) {
        counts.set(lead.industry, (counts.get(lead.industry) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  }, [leads]);

  // 2. Geography Options (Country & Region)
  const availableGeographies = useMemo<FilterOption[]>(() => {
    const counts = new Map<string, number>();
    for (const lead of leads) {
      if (lead.country) {
        counts.set(lead.country, (counts.get(lead.country) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  }, [leads]);

  // 3. Seniority Level Options
  const availableSeniorities = useMemo<FilterOption[]>(() => {
    const counts = new Map<string, number>();
    for (const lead of leads) {
      if (lead.role) {
        counts.set(lead.role, (counts.get(lead.role) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  }, [leads]);

  // 4. Function Options
  const availableFunctions = useMemo<FilterOption[]>(() => {
    const counts = new Map<string, number>();
    for (const lead of leads) {
      const fn = getLeadFunction(lead);
      if (fn) {
        counts.set(fn, (counts.get(fn) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  }, [leads]);

  // 5. Company Headquarters Options
  const availableHeadquarters = useMemo<FilterOption[]>(() => {
    const counts = new Map<string, number>();
    for (const lead of leads) {
      const hq = getLeadHeadquarters(lead);
      if (hq) {
        counts.set(hq, (counts.get(hq) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  }, [leads]);

  // Reset all filters
  const resetFilters = () => {
    setSelectedSort("match");
    setSelectedIndustries(new Set());
    setSelectedGeographies(new Set());
    setSelectedSeniorities(new Set());
    setSelectedFunctions(new Set());
    setSelectedHeadquarters(new Set());
    setIndustrySearch("");
    setGeographySearch("");
    setSenioritySearch("");
    setFunctionSearch("");
    setHqSearch("");
  };

  // Immediate filtering of leads using all active filter dimensions
  const filteredLeads = useMemo(() => {
    if (readOnly) return leads;
    if (!showFilters) {
      return [...leads].sort((a, b) => b.matchScore - a.matchScore);
    }

    return leads
      .filter((lead) => {
        // 1. Industry (Multi-select)
        if (selectedIndustries.size > 0 && !selectedIndustries.has(lead.industry)) {
          return false;
        }

        // 2. Geography (Multi-select)
        if (selectedGeographies.size > 0) {
          const matchesGeo =
            selectedGeographies.has(lead.country) ||
            selectedGeographies.has(lead.location) ||
            Array.from(selectedGeographies).some((geo) =>
              lead.location.toLowerCase().includes(geo.toLowerCase()) ||
              lead.country.toLowerCase().includes(geo.toLowerCase()),
            );
          if (!matchesGeo) return false;
        }

        // 3. Seniority Level (Multi-select)
        if (selectedSeniorities.size > 0 && !selectedSeniorities.has(lead.role)) {
          return false;
        }

        // 4. Function (Multi-select)
        if (selectedFunctions.size > 0) {
          const fn = getLeadFunction(lead);
          if (!selectedFunctions.has(fn)) return false;
        }

        // 5. Company Headquarters (Multi-select)
        if (selectedHeadquarters.size > 0) {
          const hq = getLeadHeadquarters(lead);
          const matchesHq =
            selectedHeadquarters.has(hq) ||
            Array.from(selectedHeadquarters).some((selectedHq) =>
              hq.toLowerCase().includes(selectedHq.toLowerCase()) ||
              (lead.companyHeadquarters &&
                lead.companyHeadquarters.toLowerCase().includes(selectedHq.toLowerCase())),
            );
          if (!matchesHq) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (selectedSort === "name") return a.name.localeCompare(b.name);
        if (selectedSort === "company") return a.company.localeCompare(b.company);
        return b.matchScore - a.matchScore;
      });
  }, [
    leads,
    readOnly,
    showFilters,
    selectedIndustries,
    selectedGeographies,
    selectedSeniorities,
    selectedFunctions,
    selectedHeadquarters,
    selectedSort,
  ]);

  // Active filter chips for easy one-click removal
  const activeFilters = useMemo(() => {
    const chips: { id: string; category: string; label: string; onRemove: () => void }[] = [];

    selectedIndustries.forEach((val) => {
      chips.push({
        id: `ind-${val}`,
        category: "Industry",
        label: val,
        onRemove: () => toggleSetItem(selectedIndustries, setSelectedIndustries, val),
      });
    });

    selectedGeographies.forEach((val) => {
      chips.push({
        id: `geo-${val}`,
        category: "Geography",
        label: val,
        onRemove: () => toggleSetItem(selectedGeographies, setSelectedGeographies, val),
      });
    });

    selectedSeniorities.forEach((val) => {
      chips.push({
        id: `sen-${val}`,
        category: "Seniority",
        label: val,
        onRemove: () => toggleSetItem(selectedSeniorities, setSelectedSeniorities, val),
      });
    });

    selectedFunctions.forEach((val) => {
      chips.push({
        id: `fn-${val}`,
        category: "Function",
        label: val,
        onRemove: () => toggleSetItem(selectedFunctions, setSelectedFunctions, val),
      });
    });

    selectedHeadquarters.forEach((val) => {
      chips.push({
        id: `hq-${val}`,
        category: "HQ",
        label: val,
        onRemove: () => toggleSetItem(selectedHeadquarters, setSelectedHeadquarters, val),
      });
    });

    return chips;
  }, [
    selectedIndustries,
    selectedGeographies,
    selectedSeniorities,
    selectedFunctions,
    selectedHeadquarters,
  ]);

  const filteredIds = filteredLeads.map((lead) => lead.id);
  const allFilteredSelected =
    filteredLeads.length > 0 && filteredLeads.every((lead) => selectedLeadIds.has(lead.id));

  // Total active filter categories count
  const totalActiveFilterCategories =
    (selectedIndustries.size > 0 ? 1 : 0) +
    (selectedGeographies.size > 0 ? 1 : 0) +
    (selectedSeniorities.size > 0 ? 1 : 0) +
    (selectedFunctions.size > 0 ? 1 : 0) +
    (selectedHeadquarters.size > 0 ? 1 : 0);

  return (
    <div className={`${campaignSetupScreen ? "w-full min-w-0" : ""} space-y-3.5 text-ink`}>
      {/* Active Filter Chips Bar (rendered cleanly when filters are active) */}
      {showFilters && activeFilters.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white/80 p-2.5 sm:px-4 sm:py-2.5 shadow-2xs backdrop-blur-xs">
          <span className="text-xs font-semibold text-muted">Active filters:</span>
          {activeFilters.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={chip.onRemove}
              className="inline-flex items-center gap-1.5 rounded-full border border-green/25 bg-green-soft px-2.5 py-0.5 text-xs font-medium text-green-dark hover:border-green/40 hover:bg-green-soft/80 transition-all cursor-pointer shadow-2xs"
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-green-dark/80">
                {chip.category}:
              </span>
              <span>{chip.label}</span>
              <X className="h-3 w-3 hover:text-ink" />
            </button>
          ))}
          <button
            type="button"
            onClick={resetFilters}
            className="flex items-center gap-1 text-xs font-bold text-green hover:text-green-dark hover:underline cursor-pointer ml-auto transition-colors"
          >
            <RotateCcw className="h-3 w-3" />
            Clear all filters
          </button>
        </div>
      )}

      {/* Layout Grid: Sidebar Filters & Leads Table (starts cleanly at top) */}
      <div
        className={
          showFilters
            ? (campaignSetupScreen
                ? "grid w-full min-w-0 gap-5 lg:grid-cols-[minmax(15rem,18rem)_minmax(0,1fr)]"
                : "flex flex-col items-start gap-5 lg:flex-row")
            : "w-full min-w-0"
        }
      >
        {/* ========================================================= */}
        {/* FILTER SIDEBAR                                            */}
        {/* ========================================================= */}
        {showFilters && (
          <aside
            className={`${filtersOpen ? "block" : "hidden"} w-full shrink-0 space-y-3.5 rounded-3xl border border-line bg-white p-5 text-xs shadow-xs lg:sticky lg:top-4 lg:max-h-[calc(100vh-5rem)] lg:overflow-y-auto ${
              campaignSetupScreen ? "lg:block" : "lg:block lg:w-80"
            }`}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-line/80 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-ink">
                <SlidersHorizontal className="h-4 w-4 text-green" />
                <span>Filters</span>
                {totalActiveFilterCategories > 0 && (
                  <span className="rounded-full bg-green text-white px-2 py-0.5 text-[10px] font-bold">
                    {totalActiveFilterCategories} active
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={resetFilters}
                className="flex cursor-pointer items-center gap-1 text-[11px] font-bold text-green hover:text-green-dark hover:underline transition-colors"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            </div>

            {/* ========================================================= */}
            {/* 1. INDUSTRY FILTER                                        */}
            {/* ========================================================= */}
            <div className="space-y-2 border-b border-line/70 pb-3.5">
              <button
                type="button"
                onClick={() => toggleSection("industry")}
                className="flex w-full items-center justify-between text-left font-bold text-ink cursor-pointer hover:text-green transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Users className="h-3.5 w-3.5 text-green" />
                  <span>Industry</span>
                  {selectedIndustries.size > 0 && (
                    <span className="rounded-full bg-green text-white px-1.5 py-0.2 text-[10px] font-bold">
                      {selectedIndustries.size}
                    </span>
                  )}
                </div>
                {openSections.industry ? (
                  <ChevronUp className="h-3.5 w-3.5 text-muted" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-muted" />
                )}
              </button>

              {openSections.industry && (
                <div className="space-y-2 pt-1">
                  <FilterTypeahead
                    options={availableIndustries}
                    search={industrySearch}
                    onSearchChange={setIndustrySearch}
                    selected={selectedIndustries}
                    onToggle={(value) =>
                      toggleSetItem(selectedIndustries, setSelectedIndustries, value)
                    }
                    placeholder="Search industries..."
                  />
                </div>
              )}
            </div>

            {/* ========================================================= */}
            {/* 2. GEOGRAPHY FILTER                                       */}
            {/* ========================================================= */}
            <div className="space-y-2 border-b border-line/70 pb-3.5">
              <button
                type="button"
                onClick={() => toggleSection("geography")}
                className="flex w-full items-center justify-between text-left font-bold text-ink cursor-pointer hover:text-green transition-colors"
              >
                <div className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 text-green" />
                  <span>Geography</span>
                  {selectedGeographies.size > 0 && (
                    <span className="rounded-full bg-green text-white px-1.5 py-0.2 text-[10px] font-bold">
                      {selectedGeographies.size}
                    </span>
                  )}
                </div>
                {openSections.geography ? (
                  <ChevronUp className="h-3.5 w-3.5 text-muted" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-muted" />
                )}
              </button>

              {openSections.geography && (
                <div className="space-y-2 pt-1">
                  <FilterTypeahead
                    options={availableGeographies}
                    search={geographySearch}
                    onSearchChange={setGeographySearch}
                    selected={selectedGeographies}
                    onToggle={(value) =>
                      toggleSetItem(selectedGeographies, setSelectedGeographies, value)
                    }
                    placeholder="Search countries / regions..."
                  />
                </div>
              )}
            </div>

            {/* ========================================================= */}
            {/* 3. SENIORITY LEVEL FILTER                                 */}
            {/* ========================================================= */}
            <div className="space-y-2 border-b border-line/70 pb-3.5">
              <button
                type="button"
                onClick={() => toggleSection("seniority")}
                className="flex w-full items-center justify-between text-left font-bold text-ink cursor-pointer hover:text-green transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Award className="h-3.5 w-3.5 text-green" />
                  <span>Seniority Level</span>
                  {selectedSeniorities.size > 0 && (
                    <span className="rounded-full bg-green text-white px-1.5 py-0.2 text-[10px] font-bold">
                      {selectedSeniorities.size}
                    </span>
                  )}
                </div>
                {openSections.seniority ? (
                  <ChevronUp className="h-3.5 w-3.5 text-muted" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-muted" />
                )}
              </button>

              {openSections.seniority && (
                <div className="space-y-2 pt-1">
                  <FilterTypeahead
                    options={availableSeniorities}
                    search={senioritySearch}
                    onSearchChange={setSenioritySearch}
                    selected={selectedSeniorities}
                    onToggle={(value) =>
                      toggleSetItem(selectedSeniorities, setSelectedSeniorities, value)
                    }
                    placeholder="Search seniority levels..."
                  />
                </div>
              )}
            </div>

            {/* ========================================================= */}
            {/* 4. FUNCTION FILTER                                        */}
            {/* ========================================================= */}
            <div className="space-y-2 border-b border-line/70 pb-3.5">
              <button
                type="button"
                onClick={() => toggleSection("function")}
                className="flex w-full items-center justify-between text-left font-bold text-ink cursor-pointer hover:text-green transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Layers className="h-3.5 w-3.5 text-green" />
                  <span>Function</span>
                  {selectedFunctions.size > 0 && (
                    <span className="rounded-full bg-green text-white px-1.5 py-0.2 text-[10px] font-bold">
                      {selectedFunctions.size}
                    </span>
                  )}
                </div>
                {openSections.function ? (
                  <ChevronUp className="h-3.5 w-3.5 text-muted" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-muted" />
                )}
              </button>

              {openSections.function && (
                <div className="space-y-2 pt-1">
                  <FilterTypeahead
                    options={availableFunctions}
                    search={functionSearch}
                    onSearchChange={setFunctionSearch}
                    selected={selectedFunctions}
                    onToggle={(value) =>
                      toggleSetItem(selectedFunctions, setSelectedFunctions, value)
                    }
                    placeholder="Search functions / departments..."
                  />
                </div>
              )}
            </div>

            {/* ========================================================= */}
            {/* 5. COMPANY HEADQUARTERS FILTER                            */}
            {/* ========================================================= */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => toggleSection("headquarters")}
                className="flex w-full items-center justify-between text-left font-bold text-ink cursor-pointer hover:text-green transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Building2 className="h-3.5 w-3.5 text-green" />
                  <span>Company Headquarters</span>
                  {selectedHeadquarters.size > 0 && (
                    <span className="rounded-full bg-green text-white px-1.5 py-0.2 text-[10px] font-bold">
                      {selectedHeadquarters.size}
                    </span>
                  )}
                </div>
                {openSections.headquarters ? (
                  <ChevronUp className="h-3.5 w-3.5 text-muted" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-muted" />
                )}
              </button>

              {openSections.headquarters && (
                <div className="space-y-2 pt-1">
                  <FilterTypeahead
                    options={availableHeadquarters}
                    search={hqSearch}
                    onSearchChange={setHqSearch}
                    selected={selectedHeadquarters}
                    onToggle={(value) =>
                      toggleSetItem(selectedHeadquarters, setSelectedHeadquarters, value)
                    }
                    placeholder="Search headquarters..."
                  />
                </div>
              )}
            </div>
          </aside>
        )}

        {/* ========================================================= */}
        {/* LEADS TABLE & CONTROLS                                    */}
        {/* ========================================================= */}
        <div className="flex min-w-0 w-full flex-1 flex-col overflow-hidden rounded-3xl border border-line bg-white shadow-xs">
          {/* Table Top Header & Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-canvas/80 px-4 py-2.5 sm:px-5 text-xs text-muted backdrop-blur-xs min-h-[48px]">
            <div className="flex items-center gap-2">
              <span>
                Showing <strong className="font-bold text-ink">{filteredLeads.length}</strong> of{" "}
                <strong className="font-bold text-ink">{leads.length}</strong> loaded prospects
              </span>
              {showFilters && filteredLeads.length !== leads.length && (
                <span className="rounded-full bg-green-soft border border-green/20 px-2.5 py-0.5 text-[10px] font-bold text-green">
                  Filtered
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {/* Mobile Filter Toggle */}
              {showFilters && (
                <button
                  type="button"
                  className="btn btn-secondary lg:hidden cursor-pointer shrink-0 !min-h-[34px] !py-1.5 !px-2.5 text-xs"
                  onClick={() => setFiltersOpen((value) => !value)}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-green" />
                  <span>Filters</span>
                  {activeFilters.length > 0 && (
                    <span className="rounded-full bg-green text-white px-1.5 py-0.2 text-[10px] font-bold">
                      {activeFilters.length}
                    </span>
                  )}
                </button>
              )}

              {/* Sort Selector */}
              <select
                value={selectedSort}
                onChange={(event) => setSelectedSort(event.target.value as SortKey)}
                className="rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink shadow-2xs focus:border-green focus:outline-none cursor-pointer transition-colors"
              >
                <option value="match">Sort: Best match</option>
                <option value="name">Sort: Lead name</option>
                <option value="company">Sort: Company</option>
              </select>
            </div>
          </div>

          {/* Table Container */}
          <div className="overflow-x-auto w-full">
            <table className="w-full min-w-[960px] border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-line bg-mist/70 backdrop-blur-md text-[11px] font-bold uppercase tracking-wider text-muted/90">
                <tr>
                  {!readOnly && (
                    <th className="w-12 py-3.5 pl-4 pr-2 text-center">
                      <div className="flex items-center justify-center">
                        <input
                          type="checkbox"
                          checked={allFilteredSelected}
                          onChange={() => {
                            if (allFilteredSelected) {
                              onSelectAll(
                                [...selectedLeadIds].filter((id) => !filteredIds.includes(id)),
                              );
                              return;
                            }
                            onSelectAll([...new Set([...selectedLeadIds, ...filteredIds])]);
                          }}
                          disabled={!filteredLeads.length}
                          className="h-4 w-4 rounded border-line text-green accent-green cursor-pointer transition-transform hover:scale-105"
                          aria-label="Select all visible leads"
                        />
                      </div>
                    </th>
                  )}
                  <th className="py-3.5 px-4 font-bold text-ink/80">Person</th>
                  <th className="py-3.5 px-4 font-bold text-ink/80">Role</th>
                  <th className="py-3.5 px-4 font-bold text-ink/80">Company</th>
                  {hasCampaigns && (
                    <th className="py-3.5 px-4 font-bold text-ink/80">Campaign</th>
                  )}
                  <th className="py-3.5 px-4 font-bold text-ink/80">Email</th>
                  <th className="py-3.5 px-4 font-bold text-ink/80">LinkedIn Profile</th>
                  <th className="py-3.5 px-4 font-bold text-ink/80">Industry</th>
                  <th className="py-3.5 px-4 font-bold text-ink/80">Location</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60 bg-white">
                {filteredLeads.map((lead) => {
                  const checked = !readOnly && selectedLeadIds.has(lead.id);
                  const initials = getInitials(lead.name);
                  const linkedinUrl = readOnly ? lead.linkedinUrl : getLeadLinkedInUrl(lead);

                  return (
                    <tr
                      key={lead.id}
                      onMouseEnter={readOnly ? undefined : (e) => handleRowMouseEnter(lead, e)}
                      onMouseLeave={readOnly ? undefined : handleRowMouseLeave}
                      className={`group relative transition-colors duration-150 ${
                        readOnly
                          ? "bg-white"
                          : checked
                            ? "bg-green-soft/35 hover:bg-green-soft/55"
                            : "bg-white hover:bg-mist/40"
                      }`}
                    >
                      {!readOnly && (
                        <td
                          className="w-12 py-3.5 pl-4 pr-2 text-center relative"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {checked && (
                            <div className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-green" />
                          )}
                          <div className="flex items-center justify-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => onToggleLead(lead.id)}
                              className="h-4 w-4 rounded border-line text-green accent-green cursor-pointer transition-transform hover:scale-105"
                              aria-label={`Select ${lead.name}`}
                            />
                          </div>
                        </td>
                      )}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-green-soft to-sage border border-green/20 font-bold text-xs text-green-dark shadow-2xs group-hover:border-green/40 group-hover:scale-105 transition-all">
                            {initials}
                          </div>
                          <span className="font-semibold text-sm text-ink group-hover:text-green transition-colors">
                            {lead.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-mist/80 text-ink/90 border border-line/60 shadow-2xs">
                          {lead.jobTitle || lead.role}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-canvas border border-line/60 text-green-dark/70 shadow-2xs">
                            <Building2 className="h-3 w-3" />
                          </div>
                          <span className="font-medium text-xs sm:text-sm text-ink truncate">
                            {lead.company}
                          </span>
                        </div>
                      </td>
                      {hasCampaigns && (
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-green-soft px-2.5 py-0.5 text-xs font-semibold text-green-dark border border-green/20 shadow-2xs">
                            <Layers className="h-3 w-3 text-green shrink-0" />
                            <span className="max-w-[150px] truncate">{lead.campaignName || "General Campaign"}</span>
                          </span>
                        </td>
                      )}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted/90 font-mono bg-canvas/80 px-2.5 py-1 rounded-lg border border-line/60 group-hover:border-green/30 group-hover:bg-green-soft/30 group-hover:text-ink transition-all">
                          <Mail className="h-3 w-3 text-muted/60 shrink-0 group-hover:text-green transition-colors" />
                          <span>{lead.email}</span>
                        </span>
                      </td>
                      <td
                        className="py-3.5 px-4 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {linkedinUrl ? (
                          <a
                            href={linkedinUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#0a66c2]/25 bg-[#0a66c2]/5 px-2.5 py-1 text-[11px] font-semibold text-[#0a66c2] hover:border-[#0a66c2]/50 hover:bg-[#0a66c2]/15 transition-all shadow-2xs"
                            title={`View ${lead.name} on LinkedIn`}
                          >
                            <svg className="h-3.5 w-3.5 fill-[#0a66c2] shrink-0" viewBox="0 0 24 24">
                              <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 10.9v8.37H9.25V10.9H6.46M7.86 6.54a1.64 1.64 0 1 0 0 3.27 1.64 1.64 0 0 0 0-3.27Z" />
                            </svg>
                            <span>LinkedIn</span>
                            <ExternalLink className="h-2.5 w-2.5 opacity-60 text-muted" />
                          </a>
                        ) : (
                          <span className="text-xs text-muted">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted font-medium bg-canvas border border-line/80 px-2.5 py-1 rounded-full shadow-2xs">
                          <span className="h-1.5 w-1.5 rounded-full bg-green/70 shrink-0" />
                          <span>{lead.industry}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 text-xs text-muted font-medium">
                          <MapPin className="h-3.5 w-3.5 text-gold shrink-0" />
                          <span>{lead.location}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Empty State */}
          {filteredLeads.length === 0 && (
            <div className="px-6 py-16 text-center text-sm text-muted">
              <p className="font-medium">
                {leads.length === 0
                  ? "No leads are loaded yet. Generate a campaign brief to populate this list."
                  : "No leads match the current filters."}
              </p>
              {showFilters && leads.length > 0 && (
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="btn btn-secondary text-xs cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-green" />
                    <span>Reset all filters</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Bottom Table Actions */}
          <div className="flex flex-col gap-4 border-t border-line bg-canvas/80 p-4 sm:flex-row sm:items-center sm:justify-end sm:p-5 backdrop-blur-xs">
            {readOnly ? (
              <div className="flex w-full flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <p className="text-sm font-medium text-muted">
                  {leads.length} imported {leads.length === 1 ? "record" : "records"}
                </p>
                {showContinue && (
                  <button
                    type="button"
                    onClick={onContinue}
                    disabled={selectedLeadIds.size === 0}
                    className="btn btn-primary text-xs cursor-pointer flex items-center gap-2"
                  >
                    <span>{continueLabel}</span>
                    <ArrowRight className="h-4 w-4 text-gold" />
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-end gap-3 w-full">
                <button
                  type="button"
                  onClick={() => {
                    if (onAddToConnect) {
                      onAddToConnect(leads);
                    } else {
                      onSelectAll([...new Set([...selectedLeadIds, ...filteredIds])]);
                    }
                  }}
                  className="btn btn-secondary text-xs cursor-pointer"
                >
                  Add to Connect
                </button>
                <button
                  type="button"
                  onClick={() => onSelectAll(leads.map((lead) => lead.id))}
                  className="btn btn-secondary text-xs cursor-pointer"
                >
                  Select All
                </button>
                {onClearAll && (
                  <button
                    type="button"
                    onClick={onClearAll}
                    className="btn btn-secondary text-xs cursor-pointer"
                  >
                    Clear Selection
                  </button>
                )}
                {showContinue && (
                  <button
                    type="button"
                    onClick={onContinue}
                    disabled={selectedLeadIds.size === 0}
                    className="btn btn-primary text-xs cursor-pointer flex items-center gap-2"
                  >
                    <span>{continueLabel}</span>
                    <ArrowRight className="h-4 w-4 text-gold" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* LEAD DETAILS INSPECT DRAWER                               */}
      {/* ========================================================= */}
      {activeDrawerLead && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-ink/30 backdrop-blur-xs transition-opacity"
          onClick={() => setActiveDrawerLead(null)}
        >
          <aside
            className="flex h-full w-full max-w-md flex-col justify-between overflow-y-auto bg-white p-6 shadow-2xl sm:p-8"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="space-y-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold tracking-wider text-green uppercase">
                    Prospect Profile
                  </span>
                  <h2 className="mt-1 font-serif text-2xl font-bold text-ink">
                    {activeDrawerLead.name}
                  </h2>
                  <p className="mt-0.5 text-sm text-muted">
                    {activeDrawerLead.jobTitle} · {activeDrawerLead.company}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveDrawerLead(null)}
                  className="icon-btn cursor-pointer"
                  aria-label="Close details"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* 5 Core Attributes Badges */}
              <div className="rounded-2xl border border-line bg-canvas p-4 space-y-3">
                <div className="text-xs font-bold text-ink uppercase tracking-wider">
                  Target Dimensions
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-white p-2.5 border border-line">
                    <div className="text-[10px] text-muted font-bold uppercase">Industry</div>
                    <div className="font-semibold text-ink mt-0.5">
                      {activeDrawerLead.industry}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white p-2.5 border border-line">
                    <div className="text-[10px] text-muted font-bold uppercase">Seniority Level</div>
                    <div className="font-semibold text-ink mt-0.5">
                      {activeDrawerLead.role}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white p-2.5 border border-line">
                    <div className="text-[10px] text-muted font-bold uppercase">Function</div>
                    <div className="font-semibold text-ink mt-0.5">
                      {getLeadFunction(activeDrawerLead)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white p-2.5 border border-line">
                    <div className="text-[10px] text-muted font-bold uppercase">Geography</div>
                    <div className="font-semibold text-ink mt-0.5">
                      {activeDrawerLead.country}
                    </div>
                  </div>
                  <div className="col-span-2 rounded-xl bg-white p-2.5 border border-line">
                    <div className="text-[10px] text-muted font-bold uppercase">
                      Company Headquarters
                    </div>
                    <div className="font-semibold text-ink mt-0.5">
                      {getLeadHeadquarters(activeDrawerLead)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Additional Tags */}
              <div className="flex flex-wrap gap-2">
                <span className="chip">{leadDomain(activeDrawerLead) || "No domain"}</span>
                <span className="chip">{activeDrawerLead.location}</span>
                <span className="status good">{activeDrawerLead.verificationTag}</span>
                <span className="rounded-full bg-green-soft px-3 py-1 text-xs font-bold text-green">
                  {activeDrawerLead.matchScore}% Fit
                </span>
              </div>

              {/* Why This Lead Matches */}
              <div>
                <h3 className="text-xs font-bold tracking-wider text-ink uppercase">
                  Audience Fit & Background
                </h3>
                <p className="mt-2 rounded-2xl border border-line bg-canvas p-4 text-xs sm:text-sm leading-relaxed text-ink">
                  {activeDrawerLead.matchReason}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveDrawerLead(null)}
              className="btn btn-primary mt-6 w-full cursor-pointer"
            >
              Back to selection
            </button>
          </aside>
        </div>
      )}

      {/* ========================================================= */}
      {/* CLEAN LEAD & COMPANY DETAILS HOVER POPOVER                */}
      {/* ========================================================= */}
      {hoveredLead && popoverPos && (
        <div
          className="fixed z-50 pointer-events-none transition-all duration-150 ease-out animate-in fade-in zoom-in-95"
          style={{
            top: `${popoverPos.top}px`,
            left: `${popoverPos.left}px`,
            width: "420px",
            maxWidth: "calc(100vw - 32px)",
          }}
        >
          <div className="rounded-3xl border border-line/90 bg-white/98 shadow-[0_20px_60px_rgba(0,43,39,0.18)] backdrop-blur-xl p-5 text-ink text-xs space-y-3.5 ring-1 ring-black/5">
            {/* Dark Green Brand Header - Lead & Company Identity */}
            <div className="rounded-2xl bg-gradient-to-r from-green-dark via-green to-green-dark p-4 text-white shadow-sm flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 border border-white/25 font-serif font-bold text-base text-white shadow-inner">
                {getInitials(hoveredLead.name)}
              </div>
              <div className="min-w-0">
                <h3 className="font-serif text-lg font-bold text-white tracking-tight truncate">
                  {hoveredLead.name}
                </h3>
                <p className="text-xs text-sage font-medium truncate mt-0.5">
                  {hoveredLead.jobTitle} · {hoveredLead.company}
                </p>
              </div>
            </div>

            {/* Lead & Company Attributes Grid */}
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              {/* Email Address */}
              <div className="col-span-2 rounded-xl bg-canvas p-2.5 border border-line/80">
                <div className="text-[10px] font-bold text-muted uppercase flex items-center gap-1">
                  <Mail className="h-3 w-3 text-muted" /> Email Address
                </div>
                <div className="font-mono text-xs text-ink font-semibold mt-1 truncate">
                  {hoveredLead.email}
                </div>
              </div>

              {/* Role Level */}
              <div className="rounded-xl bg-canvas p-2.5 border border-line/80">
                <div className="text-[10px] font-bold text-muted uppercase flex items-center gap-1">
                  <Award className="h-3 w-3 text-green" /> Seniority Level
                </div>
                <div className="font-semibold text-ink mt-1 truncate">
                  {hoveredLead.role || "Executive"}
                </div>
              </div>

              {/* Function */}
              <div className="rounded-xl bg-canvas p-2.5 border border-line/80">
                <div className="text-[10px] font-bold text-muted uppercase flex items-center gap-1">
                  <Layers className="h-3 w-3 text-green" /> Function
                </div>
                <div className="font-semibold text-ink mt-1 truncate">
                  {getLeadFunction(hoveredLead)}
                </div>
              </div>

              {/* Company & Domain */}
              <div className="rounded-xl bg-canvas p-2.5 border border-line/80">
                <div className="text-[10px] font-bold text-muted uppercase flex items-center gap-1">
                  <Building2 className="h-3 w-3 text-green" /> Company & Size
                </div>
                <div className="font-semibold text-ink mt-1 truncate">
                  {hoveredLead.company}
                </div>
                <div className="text-[10px] text-muted mt-0.5 truncate flex items-center gap-1">
                  <Globe className="h-2.5 w-2.5 text-muted/70" />
                  <span>{hoveredLead.companySize} employees · {leadDomain(hoveredLead) || "Website"}</span>
                </div>
              </div>

              {/* Industry */}
              <div className="rounded-xl bg-canvas p-2.5 border border-line/80">
                <div className="text-[10px] font-bold text-muted uppercase flex items-center gap-1">
                  <Users className="h-3 w-3 text-green" /> Industry
                </div>
                <div className="font-semibold text-ink mt-1 truncate">
                  {hoveredLead.industry}
                </div>
              </div>

              {/* HQ & Location */}
              <div className="col-span-2 rounded-xl bg-canvas p-2.5 border border-line/80">
                <div className="text-[10px] font-bold text-muted uppercase flex items-center gap-1">
                  <MapPin className="h-3 w-3 text-green" /> Headquarters & Location
                </div>
                <div className="flex items-center justify-between gap-2 mt-1">
                  <span className="font-semibold text-ink truncate">
                    {hoveredLead.location}
                  </span>
                  <span className="text-[10px] text-muted shrink-0">
                    HQ: {getLeadHeadquarters(hoveredLead)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
