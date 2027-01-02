import { MemberCertificate, QualificationCourse } from '../types';

/**
 * Determine whether a member certificate entry represents an actually issued
 * qualification rather than an in-training / pinned / assigned goal.
 */
export function isCertificateIssued(
  cert: Pick<MemberCertificate, 'isIssued' | 'status' | 'issuedAt'> | null | undefined
): boolean {
  if (!cert) return false;
  if (typeof cert.isIssued === 'boolean') {
    return cert.isIssued;
  }
  return Boolean(cert.issuedAt) || String(cert.status || '').toLowerCase() === 'issued';
}

export interface AirframeQualificationOptions {
  /** Qualifications that award this airframe and that the member does not hold yet. */
  issuable: QualificationCourse[];
  /** True when the airframe can only become qualified by changing its status directly. */
  canMarkQualified: boolean;
}

/**
 * Work out how a member becomes qualified on an airframe: by being issued a
 * qualification that awards it, or by a plain status change when none applies.
 */
export function resolveAirframeQualificationOptions(
  airframeId: number,
  courses: QualificationCourse[],
  certificates?: MemberCertificate[] | null
): AirframeQualificationOptions {
  const issuedIds = new Set(
    (certificates || []).filter((cert) => isCertificateIssued(cert)).map((cert) => cert.id)
  );
  const awarding = courses.filter(
    (course) =>
      course.awardsCampaignAirframe &&
      (course.airframeId === airframeId || (course.airframeIds || []).includes(airframeId))
  );
  const issuable = awarding.filter((course) => !issuedIds.has(course.id));

  return {
    issuable,
    canMarkQualified: awarding.length === 0 || issuable.length < awarding.length,
  };
}

/**
 * Partition member certificates into earned (issued) qualifications vs
 * unissued (in-training / pinned / assigned) entries.
 */
export function partitionMemberCertificates(
  certificates?: MemberCertificate[] | null
): { issued: MemberCertificate[]; inTraining: MemberCertificate[] } {
  const issued: MemberCertificate[] = [];
  const inTraining: MemberCertificate[] = [];

  for (const cert of certificates || []) {
    if (isCertificateIssued(cert)) {
      issued.push(cert);
    } else {
      inTraining.push(cert);
    }
  }

  return { issued, inTraining };
}

/**
 * Normalize a raw API certificate record into a strongly-typed MemberCertificate,
 * ensuring unissued / in-training records never default to `isIssued: true`.
 */
export function normalizeMemberCertificate(
  cert: Record<string, unknown>,
  idx = 0
): MemberCertificate {
  const rawIsIssued = cert.isIssued ?? cert.is_issued;
  const rawIssuedAt = (cert.issuedAt ?? cert.issued_at ?? undefined) as string | undefined;
  const rawStatus =
    typeof cert.status === 'string' && cert.status.trim()
      ? cert.status.trim().toLowerCase()
      : rawIsIssued === false
      ? 'in_progress'
      : rawIssuedAt
      ? 'issued'
      : 'in_progress';
  const isIssued =
    typeof rawIsIssued === 'boolean'
      ? rawIsIssued
      : Boolean(rawIssuedAt) || rawStatus === 'issued';

  const airframe = String(cert.airframe || '');
  const airframes = Array.isArray(cert.airframes)
    ? cert.airframes.map((a) => String(a || '')).filter(Boolean)
    : airframe
    ? [airframe]
    : [];

  return {
    id: Number(cert.id || idx + 1),
    code: String(cert.code || ''),
    name: String(cert.name || 'Certificate'),
    slug: String(cert.slug || ''),
    description: String(cert.description || ''),
    requirements: Array.isArray(cert.requirements)
      ? cert.requirements.map((r: any) => ({
          skill: String(r?.skill || ''),
          benchmarks: String(r?.benchmarks || ''),
        }))
      : [],
    xpValue: Number(cert.xpValue ?? cert.xp_value ?? 0),
    airframe,
    airframeAbbreviation: (cert.airframeAbbreviation || cert.airframe_abbreviation) as
      | string
      | undefined,
    airframes,
    awardedRole: (cert.awardedRole || cert.awarded_role) as string | undefined,
    awardsCampaignAirframe: Boolean(
      cert.awardsCampaignAirframe ?? cert.awards_campaign_airframe ?? false
    ),
    status: rawStatus,
    isIssued,
    progress: (cert.progress as number | null | undefined) ?? null,
    startedAt: (cert.startedAt || cert.started_at) as string | undefined,
    completedAt: (cert.completedAt || cert.completed_at) as string | undefined,
    issuedAt: rawIssuedAt,
    issuedBy: (cert.issuedBy || cert.issued_by) as string | undefined,
  };
}
