import { useId, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSeoApiKeyStatus } from "@/serverFunctions/config";
import { toast } from "sonner";
import {
  decodeKeywordPlannerFile,
  parseKeywordImport,
} from "@/shared/keyword-planner-import";
import type { SavedKeywordMetric } from "@/types/schemas/keywords";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/client/components/ui/dialog";
import { fmtInt, Spinner, Switch } from "@/client/components/optic";
import {
  refreshSavedKeywordMetrics,
  saveKeywords,
} from "@/serverFunctions/keywords";

/** saveKeywords takes at most this many keywords per call. */
const SAVE_CHUNK_SIZE = 500;

/** Most keywords one import takes; stats for them are fetched in one call. */
const MAX_IMPORT_KEYWORDS = 2000;

/** Paste a list of keywords into this project's saved keywords. */
export function ImportKeywordsDialog({
  projectId,
  canFetchStats,
  onClose,
}: {
  projectId: string;
  canFetchStats?: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const provider = useQuery({
    queryKey: ["seoApiKeyStatus"],
    queryFn: () => getSeoApiKeyStatus(),
    enabled: canFetchStats === undefined,
  });
  const allowPaidEnrichment =
    canFetchStats ?? provider.data?.configured === true;
  const [text, setText] = useState("");
  const [tag, setTag] = useState("");
  const [fetchStats, setFetchStats] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const listId = useId();
  const tagId = useId();
  const statsId = useId();
  const statsNoteId = useId();

  const importMutation = useMutation({
    mutationFn: async (input: {
      keywords: string[];
      metrics: SavedKeywordMetric[];
      tag: string | null;
      fetchStats: boolean;
    }) => {
      const savedKeywordIds: string[] = [];
      for (let i = 0; i < input.keywords.length; i += SAVE_CHUNK_SIZE) {
        const result = await saveKeywords({
          data: {
            projectId,
            keywords: input.keywords.slice(i, i + SAVE_CHUNK_SIZE),
            metrics: input.metrics.slice(i, i + SAVE_CHUNK_SIZE),
            tags: input.tag ? [input.tag] : undefined,
          },
        });
        savedKeywordIds.push(...result.savedKeywordIds);
      }
      if (input.fetchStats && savedKeywordIds.length > 0) {
        await refreshSavedKeywordMetrics({
          data: { projectId, savedKeywordIds },
        });
      }
      return savedKeywordIds.length;
    },
    onError: () =>
      toast.error(
        "Import did not finish. Saved rows can be imported again safely.",
      ),
    onSuccess: (count) => {
      onClose();
      toast.success(`Imported ${count} keyword${count === 1 ? "" : "s"}`);
    },
    // Saved chunks stay saved when a later step fails, so refresh either way.
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ["savedKeywords", projectId] }),
  });
  const pending = importMutation.isPending;

  const { keywords, metrics, isPlanner, skipped, error } = useMemo(
    () => parseKeywordImport(text),
    [text],
  );
  const tooMany = keywords.length > MAX_IMPORT_KEYWORDS;
  const canImport =
    !pending && keywords.length > 0 && !tooMany && !error && !fileError;
  const noun = keywords.length === 1 ? "keyword" : "keywords";

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent
        className="o-area-saved-keywords o-sk-dialog gap-0 p-0 sm:max-w-lg"
        showCloseButton={false}
      >
        <div className="o-sk-dialog-head">
          <DialogTitle className="o-sk-dialog-title">
            Import keywords
          </DialogTitle>
          <DialogDescription className="o-dialog-body">
            Upload or paste a Google Keyword Planner export to save its volume,
            competition and monthly history. Plain keyword lists also work. They
            are saved for this project’s country and language.
          </DialogDescription>
        </div>
        <div className="o-sk-form">
          <div className="o-sk-form-field">
            <label className="o-sk-label" htmlFor={listId}>
              Keywords
            </label>
            <input
              type="file"
              accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
              aria-label="Upload keyword export"
              disabled={pending}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                setFileError(null);
                if (file.size > 10 * 1024 * 1024) {
                  setFileError("Choose a keyword file smaller than 10 MB.");
                  return;
                }
                try {
                  setText(decodeKeywordPlannerFile(await file.arrayBuffer()));
                  setFileName(file.name);
                } catch {
                  setFileError("Could not read the keyword export.");
                }
              }}
            />
            {fileName ? <p className="o-sk-field-hint">{fileName}</p> : null}
            <textarea
              id={listId}
              className="o-sk-textarea"
              rows={8}
              value={text}
              disabled={pending}
              onChange={(event) => {
                setText(event.target.value);
                setFileName(null);
                setFileError(null);
              }}
              placeholder={"best running shoes\nrunning shoes for flat feet"}
            />
            <p
              className={tooMany ? "o-sk-field-hint o-bad" : "o-sk-field-hint"}
              aria-live="polite"
            >
              {tooMany
                ? `${fmtInt(keywords.length)} keywords. Import up to ${fmtInt(MAX_IMPORT_KEYWORDS)} at a time.`
                : keywords.length === 0
                  ? "Duplicates and a “keyword” header row are skipped."
                  : `${fmtInt(keywords.length)} ${noun} to import`}
            </p>
          </div>
          <div className="o-sk-form-field">
            <label className="o-sk-label" htmlFor={tagId}>
              Tag <span className="o-sk-optional">optional</span>
            </label>
            <span className="o-field">
              <input
                id={tagId}
                value={tag}
                maxLength={64}
                onChange={(event) => setTag(event.target.value)}
                placeholder="Client list"
              />
            </span>
          </div>
          {error || fileError ? (
            <p className="o-sk-field-hint o-bad" role="alert">
              {error ?? fileError}
            </p>
          ) : null}
          {isPlanner ? (
            <div className="space-y-2">
              <p className="o-sk-field-hint" aria-live="polite">
                Keyword Planner detected. {fmtInt(metrics.length)} metric rows.{" "}
                {skipped > 0
                  ? `${fmtInt(skipped)} blank or duplicate rows skipped. `
                  : ""}
                No paid requests will be made. Confirm the export matches this
                project's market; imported metrics replace the saved metric
                snapshot for these keywords.
              </p>
              {metrics.length > 0 ? (
                <div className="o-panel p-3">
                  <p className="o-panel-title">Preview</p>
                  {metrics[0].planner?.dateRange ? (
                    <p className="o-sk-field-hint">
                      {metrics[0].planner.dateRange}
                    </p>
                  ) : null}
                  {metrics.slice(0, 3).map((metric) => (
                    <div
                      key={metric.keyword}
                      className="flex justify-between gap-3 py-1"
                    >
                      <span>{metric.keyword}</span>
                      <span>
                        {metric.searchVolume != null
                          ? fmtInt(metric.searchVolume)
                          : metric.planner?.volumeRange
                            ? `${fmtInt(metric.planner.volumeRange.min)}–${fmtInt(metric.planner.volumeRange.max)}`
                            : "–"}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : allowPaidEnrichment ? (
            <div className="o-toggle-row o-sk-toggle">
              <label htmlFor={statsId}>
                <b>Fetch volume, difficulty and CPC now</b>
                <small id={statsNoteId}>
                  {fetchStats
                    ? "Uses credits for each keyword."
                    : "They’re saved without numbers until you update stats."}
                </small>
              </label>
              <Switch
                id={statsId}
                checked={fetchStats}
                onCheckedChange={setFetchStats}
                aria-describedby={statsNoteId}
              />
            </div>
          ) : (
            <p className="o-sk-field-hint">
              Importing keyword lists is free. Upload a Keyword Planner export
              to include search volume and other metrics.
            </p>
          )}
        </div>
        <div className="o-dialog-actions o-sk-dialog-foot">
          <button
            type="button"
            className="o-btn o-btn-quiet"
            disabled={pending}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="o-btn o-btn-primary"
            disabled={!canImport}
            onClick={() =>
              importMutation.mutate({
                keywords,
                metrics,
                tag: tag.trim() || null,
                fetchStats: !isPlanner && allowPaidEnrichment && fetchStats,
              })
            }
          >
            {pending ? <Spinner size="xs" /> : null}
            {pending
              ? "Importing"
              : keywords.length > 0 && !tooMany
                ? `Import ${fmtInt(keywords.length)} ${noun}`
                : "Import"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
