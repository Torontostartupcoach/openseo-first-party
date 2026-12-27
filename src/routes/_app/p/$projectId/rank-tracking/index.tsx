import { getSeoApiKeyStatus } from "@/serverFunctions/config";
import { PageFrame, PageHead } from "@/client/components/optic";
import { DailyKeywordUpdates } from "@/client/features/saved-keywords/DailyKeywordUpdates";
import { SavedKeywordPerformance } from "@/client/features/saved-keywords/SavedKeywordPerformance";
import { queryClient as appQueryClient } from "@/client/tanstack-db/queryClient";
import { rankSummariesQueryOptions } from "@/client/features/rank-tracking/queries";
import { useState } from "react";
import {
  createFileRoute,
  Link,
  stripSearchParams,
  useNavigate,
} from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { TrackerListPage } from "@/client/features/rank-tracking/optic/TrackerListPage";
import { TrackerFormDialog } from "@/client/features/rank-tracking/optic/TrackerFormDialog";
import { rankTrackingListSearchSchema } from "@/types/schemas/rank-tracking-search";

export const Route = createFileRoute("/_app/p/$projectId/rank-tracking/")({
  validateSearch: rankTrackingListSearchSchema,
  // The project switcher keeps this page; a pending search must not follow.
  remountDeps: ({ params }) => params.projectId,
  search: {
    middlewares: [stripSearchParams({ q: "" })],
  },
  loader: ({ params }) => {
    void appQueryClient.prefetchQuery(
      rankSummariesQueryOptions(params.projectId),
    );
  },
  component: RankTrackingIndex,
});

function RankTrackingIndex() {
  const { projectId } = Route.useParams();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const queryClient = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);
  const [liveTracking, setLiveTracking] = useState(false);
  const providerQuery = useQuery({
    queryKey: ["seoApiKeyStatus"],
    queryFn: () => getSeoApiKeyStatus(),
  });
  const hasLiveProvider = providerQuery.data?.serpConfigured === true;

  const invalidateConfigs = () => {
    void queryClient.invalidateQueries({
      queryKey: ["rankTrackingConfigs", projectId],
    });
    void queryClient.invalidateQueries({
      queryKey: ["rankTrackingConfigSummaries", projectId],
    });
  };

  if (!liveTracking || !hasLiveProvider)
    return (
      <PageFrame
        head={
          <PageHead
            title="Rank Tracking"
            description="Track observed positions and search traffic for your saved keywords."
            actions={
              <>
                <Link
                  to="/p/$projectId/saved"
                  params={{ projectId }}
                  className="o-btn o-btn-secondary"
                >
                  Manage keywords
                </Link>
                {hasLiveProvider ? (
                  <button
                    type="button"
                    className="o-btn o-btn-quiet"
                    onClick={() => setLiveTracking(true)}
                  >
                    Live SERP trackers
                  </button>
                ) : null}
              </>
            }
          />
        }
      >
        <DailyKeywordUpdates projectId={projectId} />
        <SavedKeywordPerformance projectId={projectId} />
      </PageFrame>
    );

  return (
    <>
      <TrackerListPage
        projectId={projectId}
        search={search}
        onSearchChange={(next) => {
          void navigate({
            from: Route.fullPath,
            search: next,
            replace: true,
          });
        }}
        onAddDomain={() => setShowAdd(true)}
      />
      {showAdd ? (
        <TrackerFormDialog
          projectId={projectId}
          existingConfig={null}
          onClose={() => setShowAdd(false)}
          onConfigCreated={invalidateConfigs}
          onSaved={(createdConfigId) => {
            setShowAdd(false);
            invalidateConfigs();
            if (createdConfigId) {
              void navigate({
                to: "/p/$projectId/rank-tracking/$configId",
                params: { projectId, configId: createdConfigId },
              });
            }
          }}
        />
      ) : null}
    </>
  );
}
