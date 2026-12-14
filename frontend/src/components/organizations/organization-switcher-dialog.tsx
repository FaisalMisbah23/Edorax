"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  ArrowRight,
  Building2,
  Check,
  GraduationCap,
  Search,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLE_LABEL } from "@/lib/organizations";
import type { MyOrganization } from "@/shared/api/organizations";

type TypeFilter = "ALL" | "EDUCATION" | "COMPANY";

export function orgCoverSrc(type: MyOrganization["type"]): string {
  return type === "COMPANY"
    ? "/images/org/corporate-training-hero.jpg"
    : "/images/org/educator-academy-hero.jpg";
}

export function OrganizationSwitcherDialog(props: {
  open: boolean;
  onClose: () => void;
  organizations: MyOrganization[];
  activeOrganizationId: string | null;
  onSelectOrganization: (org: MyOrganization) => void;
  onViewAllOrganizations: () => void;
}) {
  if (!props.open) return null;
  return <OrganizationSwitcherDialogBody {...props} />;
}

function OrganizationSwitcherDialogBody({
  onClose,
  organizations,
  activeOrganizationId,
  onSelectOrganization,
  onViewAllOrganizations,
}: {
  open: boolean;
  onClose: () => void;
  organizations: MyOrganization[];
  activeOrganizationId: string | null;
  onSelectOrganization: (org: MyOrganization) => void;
  onViewAllOrganizations: () => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<TypeFilter>("ALL");
  const [highlightIndex, setHighlightIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const counts = useMemo(() => {
    let education = 0;
    let company = 0;
    for (const org of organizations) {
      if (org.type === "COMPANY") company += 1;
      else education += 1;
    }
    return { all: organizations.length, education, company };
  }, [organizations]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = organizations.filter((org) => {
      if (filter === "EDUCATION" && org.type !== "EDUCATION") return false;
      if (filter === "COMPANY" && org.type !== "COMPANY") return false;
      if (!q) return true;
      return (
        org.name.toLowerCase().includes(q) ||
        org.type.toLowerCase().includes(q) ||
        org.role.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (a.id === activeOrganizationId) return -1;
      if (b.id === activeOrganizationId) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [organizations, query, filter, activeOrganizationId]);

  const safeHighlightIndex =
    filtered.length === 0 ? 0 : Math.min(highlightIndex, filtered.length - 1);

  useEffect(() => {
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      `[data-org-index="${safeHighlightIndex}"]`
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [safeHighlightIndex]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        setHighlightIndex((prev) =>
          filtered.length === 0 ? 0 : (prev + 1) % filtered.length
        );
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setHighlightIndex((prev) =>
          filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length
        );
      } else if (event.key === "Enter" && filtered[safeHighlightIndex]) {
        event.preventDefault();
        onSelectOrganization(filtered[safeHighlightIndex]);
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filtered, safeHighlightIndex, onClose, onSelectOrganization]);

  const showFilters = counts.education > 0 && counts.company > 0;
  const filterTabs: { id: TypeFilter; label: string; count: number }[] = [
    { id: "ALL", label: "All", count: counts.all },
    { id: "EDUCATION", label: "Education", count: counts.education },
    { id: "COMPANY", label: "Company", count: counts.company },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-foreground/30 px-4 pt-[10vh] backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Switch organization"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-xl border border-border bg-card shadow-xl">
        {/* Search header */}
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3.5">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setHighlightIndex(0);
            }}
            placeholder="Search organizations by name or type..."
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
            aria-label="Search organizations"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setHighlightIndex(0);
                inputRef.current?.focus();
              }}
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-border px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Esc
          </button>
        </div>

        {/* Filter pills */}
        {showFilters ? (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-muted/25 px-4 py-2">
            {filterTabs.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setFilter(tab.id);
                    setHighlightIndex(0);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                    active
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "tabular-nums text-[10px]",
                      active ? "text-background/80" : "text-muted-foreground"
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}

        {/* Organization list with thumbnails */}
        <div ref={listRef} className="max-h-[min(26rem,58dvh)] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <p className="text-sm font-medium text-foreground">
                {organizations.length === 0 ? "No organizations yet" : "No matching organizations"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {organizations.length === 0
                  ? "Create or join an organization to get started."
                  : `Nothing matched "${query.trim() || filter.toLowerCase()}".`}
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              {filtered.map((org, idx) => {
                const isCurrent = org.id === activeOrganizationId;
                const isHighlighted = idx === safeHighlightIndex;
                const isCompany = org.type === "COMPANY";

                return (
                  <button
                    key={org.id}
                    type="button"
                    data-org-index={idx}
                    onMouseEnter={() => setHighlightIndex(idx)}
                    onClick={() => {
                      onSelectOrganization(org);
                      onClose();
                    }}
                    className={cn(
                      "group flex w-full items-center gap-3.5 rounded-lg border px-2.5 py-2 text-left outline-none transition-colors",
                      isHighlighted
                        ? "border-border bg-muted/80 text-foreground"
                        : "border-transparent bg-transparent text-foreground hover:bg-muted/40"
                    )}
                  >
                    <span className="relative h-12 w-20 shrink-0 overflow-hidden rounded-md border border-border bg-muted">
                      <Image
                        unoptimized
                        src={orgCoverSrc(org.type)}
                        alt=""
                        fill
                        sizes="80px"
                        className="object-cover"
                      />
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-foreground">
                          {org.name}
                        </span>
                        {isCurrent ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                            <Check className="size-2.5" aria-hidden />
                            Current
                          </span>
                        ) : (
                          <span className="shrink-0 rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {isCompany ? "Company" : "Education"}
                          </span>
                        )}
                      </span>

                      <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Users className="size-3" aria-hidden />
                          {org.memberCount} {org.memberCount === 1 ? "member" : "members"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          {isCompany ? (
                            <Building2 className="size-3" aria-hidden />
                          ) : (
                            <GraduationCap className="size-3" aria-hidden />
                          )}
                          {org.classCount}{" "}
                          {isCompany
                            ? org.classCount === 1
                              ? "team"
                              : "teams"
                            : org.classCount === 1
                              ? "class"
                              : "classes"}
                        </span>
                        <span>{ROLE_LABEL[org.role]}</span>
                      </span>
                    </span>

                    <ArrowRight
                      className={cn(
                        "size-4 shrink-0 transition-opacity",
                        isHighlighted ? "text-primary opacity-100" : "opacity-0"
                      )}
                      aria-hidden
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
          <button
            type="button"
            onClick={() => {
              onViewAllOrganizations();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium text-foreground transition-colors hover:bg-muted"
          >
            <Building2 className="size-3.5 text-muted-foreground" aria-hidden />
            All organizations ({organizations.length})
          </button>
          <span className="hidden items-center gap-2 text-[11px] sm:inline-flex">
            <span>↑↓ move</span>
            <span>·</span>
            <span>↵ open</span>
            <span>·</span>
            <span>esc close</span>
          </span>
        </div>
      </div>
    </div>
  );
}
