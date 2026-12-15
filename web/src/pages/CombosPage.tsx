import { useMemo, useRef, useState } from "react";
import {
  GitBranch,
  Plus,
  Trash2,
  Play,
  ArrowRight,
  X,
  Pencil,
  ChevronUp,
  ChevronDown,
  Copy,
  Check,
} from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
  Button,
  Input,
  Select,
  Switch,
  PageHeader,
  EmptyState,
} from "@/components/ui/primitives";
import { ProviderIcon } from "@/components/ProviderIcon";
import {
  apiDelete,
  apiPost,
  type ComboItem,
  type CredentialItem,
} from "@/lib/api";
import { cn } from "@/lib/utils";

interface StepDraft {
  provider: string;
  model: string;
  weight: string;
  fallback_only: boolean;
  connection_id?: string | null;
}

const DEFAULT_STEPS: StepDraft[] = [
  { provider: "agy-acp", model: "claude-sonnet-4-6", weight: "1", fallback_only: false },
  { provider: "groq", model: "openai/gpt-oss-120b", weight: "1", fallback_only: true },
];

export function CombosPage({
  combos,
  credentials = [],
  strategies,
  isDark,
  onRefresh,
  onToast,
}: {
  combos: ComboItem[];
  credentials?: CredentialItem[];
  strategies: string[];
  isDark: boolean;
  onRefresh: () => void;
  onToast: (msg: string, tone?: "success" | "error" | "info") => void;
}) {
  const editorRef = useRef<HTMLDivElement>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [strategy, setStrategy] = useState(strategies[0] || "priority");
  const [enabled, setEnabled] = useState(true);
  const [steps, setSteps] = useState<StepDraft[]>(DEFAULT_STEPS);
  const [saving, setSaving] = useState(false);

  const [simModel, setSimModel] = useState(() => combos[0]?.name || "combo-pecut");
  const [simStrat, setSimStrat] = useState("");
  const [simResult, setSimResult] = useState<any>(null);

  // Build provider & per-provider model autocomplete lists from configured credentials + existing combos
  const providerSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const c of credentials) {
      if (c.provider) set.add(c.provider);
    }
    for (const combo of combos) {
      for (const s of combo.models || []) {
        if (s.provider) set.add(s.provider);
      }
    }
    return Array.from(set).sort();
  }, [credentials, combos]);

  const modelsByProvider = useMemo(() => {
    const map = new Map<string, Set<string>>();
    const add = (p: string, m: string) => {
      if (!p || !m) return;
      let s = map.get(p);
      if (!s) {
        s = new Set<string>();
        map.set(p, s);
      }
      s.add(m);
    };
    for (const c of credentials as any[]) {
      const list: string[] = Array.isArray(c.models) ? c.models : [];
      for (const m of list) add(c.provider, m);
      const synced: string[] = Array.isArray(c.provider_specific_json?.synced_models)
        ? c.provider_specific_json.synced_models
        : [];
      for (const m of synced) add(c.provider, m);
    }
    for (const combo of combos) {
      for (const s of combo.models || []) {
        add(s.provider, s.model);
      }
    }
    return map;
  }, [credentials, combos]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setStrategy(strategies[0] || "priority");
    setEnabled(true);
    setSteps(DEFAULT_STEPS);
  };

  const startEdit = (combo: ComboItem) => {
    setEditingId(combo.id);
    setName(combo.name);
    setStrategy(combo.strategy || "priority");
    setEnabled(combo.enabled !== false);
    setSteps(
      (combo.models || []).length > 0
        ? combo.models.map((m) => ({
            provider: m.provider || "",
            model: m.model || "",
            weight: String(m.weight ?? 1),
            fallback_only: !!m.fallback_only,
            connection_id: m.connection_id ?? null,
          }))
        : [{ provider: "", model: "", weight: "1", fallback_only: false }]
    );
    editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const duplicateCombo = (combo: ComboItem) => {
    setEditingId(null);
    setName(`${combo.name}-copy`);
    setStrategy(combo.strategy || "priority");
    setEnabled(true);
    setSteps(
      (combo.models || []).map((m) => ({
        provider: m.provider || "",
        model: m.model || "",
        weight: String(m.weight ?? 1),
        fallback_only: !!m.fallback_only,
        connection_id: m.connection_id ?? null,
      }))
    );
    editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    onToast(`Loaded copy of "${combo.name}" into editor`, "info");
  };

  const moveStep = (idx: number, dir: -1 | 1) => {
    setSteps((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const saveCombo = async () => {
    if (!name.trim()) {
      onToast("Combo name is required", "error");
      return;
    }
    const models = steps
      .map((s) => ({
        provider: s.provider.trim(),
        model: s.model.trim(),
        weight: Number.parseFloat(s.weight) || 1.0,
        fallback_only: !!s.fallback_only,
        ...(s.connection_id ? { connection_id: s.connection_id } : {}),
      }))
      .filter((s) => s.provider && s.model);
    if (!models.length) {
      onToast("Add at least one target step", "error");
      return;
    }
    setSaving(true);
    const payload: Record<string, any> = {
      name: name.trim(),
      strategy,
      enabled,
      models,
    };
    if (editingId) {
      payload.id = editingId;
    }
    const r = await apiPost("/api/combos", payload);
    setSaving(false);
    if (r.ok) {
      const wasEditing = !!editingId;
      resetForm();
      onToast(wasEditing ? `Combo "${name.trim()}" updated` : `Combo "${name.trim()}" created`, "success");
      onRefresh();
    } else {
      onToast(r.error || "Failed to save combo", "error");
    }
  };

  const toggleComboEnabled = async (combo: ComboItem) => {
    const nextEnabled = combo.enabled === false;
    const r = await apiPost("/api/combos", {
      id: combo.id,
      name: combo.name,
      strategy: combo.strategy || "priority",
      auto_strategy: combo.auto_strategy || "rules",
      config: combo.config || {},
      enabled: nextEnabled,
      models: combo.models || [],
    });
    if (r.ok) {
      onToast(
        `Combo "${combo.name}" ${nextEnabled ? "enabled" : "disabled"}`,
        "info"
      );
      onRefresh();
    } else {
      onToast(r.error || "Failed to toggle combo", "error");
    }
  };

  const delCombo = async (combo: ComboItem) => {
    const r = await apiDelete(`/api/combos/${encodeURIComponent(combo.id)}`);
    if (r.ok) {
      if (editingId === combo.id) resetForm();
      onToast(`Combo "${combo.name}" deleted`, "info");
      onRefresh();
    } else {
      onToast(r.error || "Failed to delete combo", "error");
    }
  };

  const runSimulate = async (overrideModel?: string) => {
    const target = (overrideModel ?? simModel).trim();
    if (!target) return;
    if (overrideModel !== undefined) setSimModel(overrideModel);
    const body: any = { model: target };
    if (simStrat) body.strategy = simStrat;
    const r = await apiPost("/api/combos/simulate", body);
    if (r.ok) setSimResult(r.data);
    else onToast(r.error || "Simulation failed", "error");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Combos & Smart Routing"
        description="Chain providers with automatic failover, round-robin, latency-aware, cost-optimized, or weighted routing across 22 strategies."
        badge={<Badge variant="accent">{strategies.length || 22} strategies</Badge>}
      />

      {/* Shared provider datalist */}
      <datalist id="combo-provider-suggestions">
        {providerSuggestions.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>

      <div ref={editorRef} className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Combo Builder / Editor */}
        <Card className={cn(editingId && "border-accent/50")}>
          <CardHeader>
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-accent-ink" />
              <CardTitle>
                {editingId ? `Edit Combo: ${name || "Untitled"}` : "Create Routing Combo"}
              </CardTitle>
            </div>
            <div className="flex items-center gap-2">
              {editingId && (
                <Badge variant="accent">Editing</Badge>
              )}
              {editingId && (
                <Button variant="ghost" size="sm" onClick={resetForm}>
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-fg">Combo Name</label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="coding-fast-fallback"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-fg">Routing Strategy</label>
                <Select
                  value={strategy}
                  onChange={(e) => setStrategy(e.target.value)}
                  className="w-full"
                >
                  {(strategies.length
                    ? strategies
                    : ["priority", "round-robin", "weighted", "least-latency", "cost-optimized"]
                  ).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-medium text-fg">
                  Fallback / Target Chain ({steps.length})
                </div>
                <div className="flex items-center gap-2 text-xs text-fg-muted">
                  <span>Enabled</span>
                  <Switch checked={enabled} onChange={setEnabled} />
                </div>
              </div>

              <div className="space-y-2">
                {steps.map((s, idx) => {
                  const modelListId = `combo-models-${idx}`;
                  const modelOptions = Array.from(
                    modelsByProvider.get(s.provider.trim()) || []
                  );
                  return (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-surface-subtle/35 p-2 sm:flex-nowrap"
                    >
                      <div className="flex flex-col">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveStep(idx, -1)}
                          title="Move up"
                          className="rounded p-0.5 text-fg-muted hover:bg-surface-muted hover:text-fg disabled:opacity-25 cursor-pointer"
                        >
                          <ChevronUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === steps.length - 1}
                          onClick={() => moveStep(idx, 1)}
                          title="Move down"
                          className="rounded p-0.5 text-fg-muted hover:bg-surface-muted hover:text-fg disabled:opacity-25 cursor-pointer"
                        >
                          <ChevronDown className="h-3 w-3" />
                        </button>
                      </div>

                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-surface">
                        <ProviderIcon providerId={s.provider || "openai"} size={16} isDark={isDark} />
                      </div>

                      <Input
                        list="combo-provider-suggestions"
                        value={s.provider}
                        onChange={(e) =>
                          setSteps((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? { ...x, provider: e.target.value, connection_id: null }
                                : x
                            )
                          )
                        }
                        placeholder="provider"
                        className="h-8 w-28 font-mono text-xs"
                      />

                      <Input
                        list={modelOptions.length ? modelListId : undefined}
                        value={s.model}
                        onChange={(e) =>
                          setSteps((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, model: e.target.value } : x))
                          )
                        }
                        placeholder="model-id"
                        className="h-8 min-w-[140px] flex-1 font-mono text-xs"
                      />
                      {modelOptions.length > 0 && (
                        <datalist id={modelListId}>
                          {modelOptions.map((m) => (
                            <option key={m} value={m} />
                          ))}
                        </datalist>
                      )}

                      <Input
                        type="number"
                        step="0.5"
                        min="0.1"
                        value={s.weight}
                        onChange={(e) =>
                          setSteps((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, weight: e.target.value } : x))
                          )
                        }
                        className="h-8 w-14 font-mono text-xs"
                        title="Weight"
                      />

                      <button
                        type="button"
                        onClick={() =>
                          setSteps((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, fallback_only: !x.fallback_only } : x
                            )
                          )
                        }
                        title="Toggle Primary vs Fallback-Only tier"
                        className={cn(
                          "h-8 shrink-0 rounded-md border px-2 font-mono text-[10px] font-medium transition-colors cursor-pointer",
                          s.fallback_only
                            ? "border-warning/40 bg-warning-bg text-warning"
                            : "border-border bg-surface text-fg-muted hover:text-fg"
                        )}
                      >
                        {s.fallback_only ? "Fallback" : "Primary"}
                      </button>

                      <Button
                        variant="ghost"
                        size="icon"
                        title="Remove step"
                        onClick={() => setSteps((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <Button
                variant="default"
                size="sm"
                onClick={() =>
                  setSteps((prev) => [
                    ...prev,
                    {
                      provider: providerSuggestions[0] || "openai",
                      model: "",
                      weight: "1",
                      fallback_only: prev.length > 0,
                    },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Add Target Step
              </Button>
              <Button variant="primary" size="sm" disabled={saving} onClick={saveCombo}>
                <Check className="h-3.5 w-3.5" />
                {saving
                  ? "Saving..."
                  : editingId
                  ? "Update Combo"
                  : "Save Combo"}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Route Simulator */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Play className="h-4 w-4 text-success" />
              <CardTitle>Route Simulator (Dry-Run)</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Input
                value={simModel}
                onChange={(e) => setSimModel(e.target.value)}
                placeholder="model or combo name"
                className="flex-1 font-mono text-xs"
              />
              <Select
                value={simStrat}
                onChange={(e) => setSimStrat(e.target.value)}
                className="w-40 text-xs"
              >
                <option value="">Default strategy</option>
                {strategies.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
              <Button variant="primary" size="sm" onClick={() => void runSimulate()}>
                Simulate
              </Button>
            </div>

            {!simResult ? (
              <EmptyState
                title="No simulation run yet"
                description="Enter any model ID or combo name to preview exact candidate order and circuit breaker health."
              />
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <Badge variant="accent">strategy: {simResult.strategy}</Badge>
                  <Badge variant="default">
                    {(simResult.candidates || []).length} candidate(s)
                  </Badge>
                </div>
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-subtle text-fg-muted">
                      <tr>
                        <th className="px-3 py-2 font-medium">#</th>
                        <th className="px-3 py-2 font-medium">Target</th>
                        <th className="px-3 py-2 font-medium">Weight</th>
                        <th className="px-3 py-2 font-medium">Breaker</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {(simResult.candidates || []).slice(0, 10).map((c: any, i: number) => (
                        <tr key={i}>
                          <td className="px-3 py-2 font-mono text-fg-muted">{i + 1}</td>
                          <td className="px-3 py-2 font-mono text-fg">
                            {c.provider}/{c.model}
                          </td>
                          <td className="px-3 py-2 font-mono">{Number(c.weight).toFixed(1)}</td>
                          <td className="px-3 py-2">
                            <Badge variant={c.breaker_open ? "danger" : "success"}>
                              {c.breaker_open ? "OPEN" : "CLOSED"}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Active Combos List */}
      <Card>
        <CardHeader>
          <CardTitle>Active Combos</CardTitle>
          <Badge variant="default">{combos.length}</Badge>
        </CardHeader>
        <CardContent>
          {combos.length === 0 ? (
            <EmptyState
              title="No combos configured yet"
              description="Create a combo above to automatically load-balance or failover between multiple providers."
            />
          ) : (
            <div className="space-y-3">
              {combos.map((c) => {
                const isEditing = editingId === c.id;
                const isEnabled = c.enabled !== false;
                return (
                  <div
                    key={c.id}
                    className={cn(
                      "flex flex-col justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center transition-colors",
                      isEditing
                        ? "border-accent bg-accent-subtle/40"
                        : "border-border bg-surface-subtle/40",
                      !isEnabled && "opacity-65"
                    )}
                  >
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-fg">{c.name}</span>
                        <Badge variant="accent">{c.strategy}</Badge>
                        {!isEnabled && <Badge variant="outline">Disabled</Badge>}
                        {isEditing && <Badge variant="success">Editing</Badge>}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(c.models || []).map((m, idx) => (
                          <div key={idx} className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs text-fg",
                                m.fallback_only
                                  ? "border-warning/35 bg-warning-bg/50"
                                  : "border-border bg-surface"
                              )}
                              title={m.fallback_only ? "Fallback tier" : "Primary tier"}
                            >
                              <ProviderIcon providerId={m.provider} size={14} isDark={isDark} />
                              {m.provider}/{m.model}
                            </span>
                            {idx < c.models.length - 1 && (
                              <ArrowRight className="h-3.5 w-3.5 text-fg-muted" />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <Switch
                        checked={isEnabled}
                        onChange={() => void toggleComboEnabled(c)}
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Simulate route"
                        onClick={() => void runSimulate(c.name)}
                      >
                        <Play className="h-3.5 w-3.5 text-success" />
                      </Button>
                      <Button
                        variant="default"
                        size="sm"
                        onClick={() => startEdit(c)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Duplicate combo"
                        onClick={() => duplicateCombo(c)}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => void delCombo(c)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
