import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { UploadSimpleIcon } from "@phosphor-icons/react";
import {
  PageFrame,
  PageHead,
  SectionMessage,
  Spinner,
} from "@/client/components/optic";
import { useReadOnly } from "@/client/features/team/readOnly";
import { ImportKeywordsDialog } from "@/client/features/saved-keywords/ImportKeywordsDialog";
import { getSeoApiKeyStatus } from "@/serverFunctions/config";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { KeywordResearchPage } from "@/client/features/keywords/page/KeywordResearchPage";
import {
  isResultLimit,
  normalizeKeywordMode,
  normalizeLegacyKeywordSearch,
  normalizeSortDir,
  normalizeSortField,
} from "@/client/features/keywords/keywordSearchParams";
import { keywordsSearchSchema } from "@/types/schemas/keywords";
import { pageHead } from "@/client/lib/pageHead";
import { currencyQueryOptions } from "@/client/features/settings/currencyQueries";
import { queryClient } from "@/client/tanstack-db/queryClient";

export const Route = createFileRoute("/_app/p/$projectId/keywords")({
  head: () => pageHead("Keyword Research"),
  validateSearch: keywordsSearchSchema,
  // The project switcher keeps this page; filter drafts must not follow.
  remountDeps: ({ params }) => params.projectId,
  beforeLoad: ({ params, search }) => {
    const { normalized, changed } = normalizeLegacyKeywordSearch(search);
    if (!changed) return;

    throw redirect({
      to: "/p/$projectId/keywords",
      params: { projectId: params.projectId },
      search: normalized,
      replace: true,
    });
  },
  // CPC shows in the user's currency (see useMoney).
  loader: () => queryClient.ensureQueryData(currencyQueryOptions()),
  component: KeywordResearchPageRoute,
});

function KeywordResearchPageRoute() {
  const { projectId } = Route.useParams();
  const search = Route.useSearch();
  const provider = useQuery({
    queryKey: ["seoApiKeyStatus"],
    queryFn: () => getSeoApiKeyStatus(),
  });
  const readOnly = useReadOnly();
  const [importOpen, setImportOpen] = useState(false);

  const {
    q: keywordInput = "",
    loc: locationCode,
    kLimit: resultLimit = 150,
    mode: keywordMode = "auto",
    sort: sortField = "searchVolume",
    order: sortDir = "desc",
  } = search;
  if (provider.isPending)
    return (
      <PageFrame head={<PageHead title="Keyword Research" />}>
        <Spinner />
      </PageFrame>
    );
  if (!provider.data?.configured)
    return (
      <PageFrame
        head={
          <PageHead
            title="Keyword Research"
            description="Import keyword demand and discover the searches driving your site."
          />
        }
      >
        <section className="o-panel o-thick o-cast">
          <SectionMessage
            size="page"
            icon={UploadSimpleIcon}
            title="Research with first-party data"
            actions={
              <>
                {!readOnly ? (
                  <button
                    className="o-btn o-btn-primary"
                    type="button"
                    onClick={() => setImportOpen(true)}
                  >
                    Import Keyword Planner export
                  </button>
                ) : null}
                <Link
                  className="o-btn o-btn-secondary"
                  to="/p/$projectId/saved"
                  params={{ projectId }}
                >
                  Saved keywords
                </Link>
                <Link
                  className="o-btn o-btn-quiet"
                  to="/p/$projectId/search-performance"
                  params={{ projectId }}
                >
                  Search Console queries
                </Link>
              </>
            }
          >
            Bring search volume, competition, bids and monthly trends from your
            own Keyword Planner file. Connect Search Console to discover and
            monitor actual searches to your site.
          </SectionMessage>
        </section>
        {importOpen ? (
          <ImportKeywordsDialog
            projectId={projectId}
            canFetchStats={false}
            onClose={() => setImportOpen(false)}
          />
        ) : null}
      </PageFrame>
    );
  return (
    <KeywordResearchPage
      projectId={projectId}
      keywordInput={keywordInput}
      locationCode={locationCode}
      locationName={search.locName}
      resultLimit={isResultLimit(resultLimit) ? resultLimit : 150}
      keywordMode={normalizeKeywordMode(keywordMode)}
      clickstream={search.cs ?? false}
      groupKeywords={search.grp ?? false}
      sortField={normalizeSortField(sortField)}
      sortDir={normalizeSortDir(sortDir)}
    />
  );
}
