import React, { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { openExternalUrl } from '../services/tauriBridge';
import { CampaignMissionModal } from '../views/campaigns/CampaignMissionModal';

/**
 * App-level host for the campaign mission briefing popup.
 *
 * Renders CampaignMissionModal whenever `selectedCampaignMissionId` resolves to a
 * mission in the loaded campaigns list. Because the open state lives in AppContext
 * and this host is mounted at App level (next to FloatingWindowHost), the briefing
 * window persists across page/tab navigation and behaves like the other floating
 * windows (dock minimize, resize, maximize).
 */
export const CampaignMissionBriefingHost: React.FC = () => {
  const {
    selectedCampaignMissionId,
    setSelectedCampaignMissionId,
    selectedCampaignMissionSection,
    setSelectedCampaignMissionSection,
    campaignsList,
    setSelectedCampaignId,
    setMapFocusMissionId,
    setActiveCampaignSubTab,
    setPendingMapAorDraw,
    canViewSection,
  } = useApp();

  const inspectedMissionContext = useMemo(() => {
    if (!selectedCampaignMissionId) return null;
    for (const camp of campaignsList) {
      if (!camp.isActive) continue;
      const match = camp.missions.find((m) => m.id === selectedCampaignMissionId);
      if (match) {
        return { campaign: camp, mission: match };
      }
    }
    return null;
  }, [campaignsList, selectedCampaignMissionId]);

  if (!inspectedMissionContext) return null;

  const canViewCampaignMap = canViewSection('campaign_map');

  return (
    <CampaignMissionModal
      campaign={inspectedMissionContext.campaign}
      mission={inspectedMissionContext.mission}
      initialSection={selectedCampaignMissionSection}
      onClose={() => {
        setSelectedCampaignMissionId(null);
        setSelectedCampaignMissionSection('overview');
      }}
      onOpenExternal={(url) => {
        if (url) openExternalUrl(url);
      }}
      onOpenOnMap={(missionId) => {
        if (!canViewCampaignMap) return;
        setSelectedCampaignId(inspectedMissionContext.campaign.id);
        setMapFocusMissionId(missionId);
        setActiveCampaignSubTab('map');
      }}
      onDrawAorOnMainMap={
        canViewCampaignMap
          ? (req) => {
              setSelectedCampaignMissionId(null);
              setSelectedCampaignId(inspectedMissionContext.campaign.id);
              setPendingMapAorDraw(req);
              setActiveCampaignSubTab('map');
            }
          : undefined
      }
    />
  );
};