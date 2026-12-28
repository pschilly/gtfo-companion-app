import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, CircleNotch, ClipboardText, Plus, Trash, WarningCircle } from '@phosphor-icons/react';
import { FloatingModalWindow } from './FloatingModalWindow';
import {
  EvaluationTemplateMetric,
  updateDefaultEvaluationTemplate,
} from '../services/qualificationService';

interface DefaultEvaluationTemplateModalProps {
  isOpen: boolean;
  initialMetrics: EvaluationTemplateMetric[];
  apiBaseUrl: string;
  token?: string;
  onClose: () => void;
  onSaved: (saved: EvaluationTemplateMetric[]) => void;
}

export const DefaultEvaluationTemplateModal: React.FC<DefaultEvaluationTemplateModalProps> = ({
  isOpen,
  initialMetrics,
  apiBaseUrl,
  token,
  onClose,
  onSaved,
}) => {
  const [metrics, setMetrics] = useState<
    Array<{ id: string; category: string; metric: string; required: boolean }>
  >([]);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setMetrics(
      (initialMetrics || []).map((m, idx) => ({
        id: m.id || `metric_${idx + 1}`,
        category: m.category || '',
        metric: m.metric || '',
        required: m.required !== false,
      }))
    );
  }, [isOpen, initialMetrics]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = metrics
      .map((m, idx) => ({
        id: m.id || `metric_${idx + 1}`,
        category: m.category.trim() || null,
        metric: m.metric.trim(),
        required: m.required,
      }))
      .filter((m) => m.metric.length > 0);

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await updateDefaultEvaluationTemplate(apiBaseUrl, cleaned, token);
      onSaved(res.default_evaluation_template || cleaned);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save default evaluation template.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const moveMetric = (idx: number, direction: -1 | 1) => {
    setMetrics((prev) => {
      const target = idx + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  return (
    <FloatingModalWindow
      isOpen={isOpen}
      onClose={onClose}
      onSubmit={handleSubmit}
      closeDisabled={isSaving}
      title="Default Evaluation Template"
      subtitle="Applies automatically to every qualification without its own custom evaluation metrics"
      icon={<ClipboardText className="w-5 h-5 text-sky-400" weight="duotone" />}
      defaultWidth={680}
      defaultHeight={560}
      minWidth={440}
      minHeight={360}
    >
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
            <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-stone-400">
            Each metric renders with{' '}
            <span className="font-mono text-stone-300">[N/A, 1, 2 | 3, 4]</span> ratings and a
            remarks line when filing an Instructor Evaluation.
          </p>
          <button
            type="button"
            onClick={() =>
              setMetrics((prev) => [
                ...prev,
                {
                  id: `metric_${Date.now()}_${prev.length + 1}`,
                  category: '',
                  metric: '',
                  required: true,
                },
              ])
            }
            className="h-8 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Metric</span>
          </button>
        </div>

        {metrics.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-stone-800 bg-stone-950/40 text-center text-xs text-stone-500">
            No default metrics configured. Qualifications without custom metrics will fall back to
            their required skills.
          </div>
        ) : (
          <div className="space-y-2">
            <datalist id="default-eval-template-categories">
              {Array.from(
                new Set(metrics.map((m) => m.category.trim()).filter(Boolean))
              ).map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
            {metrics.map((item, idx) => (
              <div
                key={item.id || idx}
                className="p-2.5 rounded-xl bg-stone-950/70 border border-stone-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
              >
                <span className="text-[11px] font-mono font-bold text-stone-400 tabular-nums sm:w-7 sm:text-right shrink-0 select-none">
                  #{idx + 1}
                </span>
                <input
                  type="text"
                  list="default-eval-template-categories"
                  value={item.category}
                  onChange={(e) =>
                    setMetrics((prev) =>
                      prev.map((m, i) => (i === idx ? { ...m, category: e.target.value } : m))
                    )
                  }
                  placeholder="Category (e.g. Pre-Flight)"
                  className="sm:w-44 h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-sky-500/50"
                />
                <input
                  type="text"
                  required
                  value={item.metric}
                  onChange={(e) =>
                    setMetrics((prev) =>
                      prev.map((m, i) => (i === idx ? { ...m, metric: e.target.value } : m))
                    )
                  }
                  placeholder={`Metric #${idx + 1} description`}
                  className="flex-1 h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-sky-500/50"
                />
                <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveMetric(idx, -1)}
                    className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                    title="Move up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === metrics.length - 1}
                    onClick={() => moveMetric(idx, 1)}
                    className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                    title="Move down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetrics((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 rounded-lg bg-stone-900 hover:bg-red-500/20 text-stone-400 hover:text-red-300 cursor-pointer"
                    title="Remove metric"
                  >
                    <Trash className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="pt-3 border-t border-stone-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="h-9 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isSaving && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
            <span>Save Default Template</span>
          </button>
        </div>
      </div>
    </FloatingModalWindow>
  );
};
